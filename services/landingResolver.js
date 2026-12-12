'use strict';

/**
 * services/landingResolver.js
 * 
 * Implements deterministic Default Landing resolution:
 *  - IP Address = Priority 1
 *  - Email ID   = Priority 2 (fallback)
 *  - If both match -> IP wins
 *  - If only IP match -> IP wins
 *  - If only Email match -> Email wins
 *  - If IP mismatch + Email match -> Email wins (fallback)
 *  - If neither matches -> Default application behavior (null context)
 *  - Duplicate mapping in same dimension -> Conflict detected (avoids arbitrary selection)
 */

const db = require('../database/db');

/**
 * Extracts and normalizes client IP from Node/Express request.
 * Strips IPv6-mapped IPv4 prefix (e.g. ::ffff:192.168.1.10 -> 192.168.1.10)
 * and normalizes IPv6 localhost (::1 -> 127.0.0.1).
 */
function normalizeClientIp(rawIp) {
  if (!rawIp) return '';
  let ip = String(rawIp).trim();

  // Strip IPv6-mapped IPv4 prefix
  if (ip.startsWith('::ffff:')) {
    ip = ip.substring(7);
  }

  // Normalize IPv6 localhost
  if (ip === '::1') {
    ip = '127.0.0.1';
  }

  return ip;
}

/**
 * Cleans and extracts pure IP/Host from stored portal_url.
 * If portal_url is a URL like 'http://192.168.1.50:8080/path', extracts '192.168.1.50'.
 * If portal_url is an IP string like '192.168.1.50', returns '192.168.1.50'.
 */
function extractIpOrHost(portalUrl) {
  if (!portalUrl) return '';
  let str = String(portalUrl).trim();
  try {
    if (/^[a-zA-Z]+:\/\//.test(str)) {
      const parsed = new URL(str);
      return normalizeClientIp(parsed.hostname);
    }
  } catch (e) {
    // continue
  }
  const hostMatch = str.match(/^([0-9a-fA-F:.]+)(?::\d+)?$/);
  if (hostMatch) {
    return normalizeClientIp(hostMatch[1]);
  }
  return normalizeClientIp(str);
}

/**
 * Normalizes email address (trim, lower case).
 */
function normalizeEmail(email) {
  if (!email) return '';
  return String(email).trim().toLowerCase();
}

/**
 * Resolves Default Landing context for an incoming request and user session.
 * 
 * @param {Object} req - Express request object (contains client IP and headers)
 * @param {Object} [userContext] - Optional user context object ({ email, username })
 * @returns {Object} Resolution result
 */
function resolveLandingContext(req, userContext = null) {
  // 1. Detect and normalize Client IP
  const rawClientIp = req.headers['x-forwarded-for']
    ? req.headers['x-forwarded-for'].split(',')[0].trim()
    : (req.socket && req.socket.remoteAddress) || req.ip || '';
  
  const clientIp = normalizeClientIp(rawClientIp);

  // 2. Detect and normalize User Email
  let userEmail = '';
  if (userContext) {
    userEmail = normalizeEmail(userContext.email || (userContext.username && userContext.username.includes('@') ? userContext.username : ''));
  } else if (req.session) {
    userEmail = normalizeEmail(req.session.email || (req.session.username && req.session.username.includes('@') ? req.session.username : ''));
  }

  // 3. Fetch active insurers with configured portal_url or portal_email
  const activeInsurers = db.all(
    "SELECT insurer_id, name, portal_url, portal_email FROM insurers WHERE is_active = 1 AND ((portal_url IS NOT NULL AND portal_url != '') OR (portal_email IS NOT NULL AND portal_email != ''))"
  );

  // -------------------------------------------------------------
  // STEP 1: Check IP matches (Priority 1)
  // -------------------------------------------------------------
  if (clientIp) {
    const ipMatches = [];
    for (const ins of activeInsurers) {
      if (ins.portal_url) {
        const configuredIp = extractIpOrHost(ins.portal_url);
        if (configuredIp && configuredIp === clientIp) {
          ipMatches.push(ins);
        }
      }
    }

    if (ipMatches.length === 1) {
      const match = ipMatches[0];
      console.log(`[LandingResolver] Resolution method: IP (Matched insurer: ${match.name})`);
      return {
        resolved: true,
        method: 'IP',
        insurer_id: match.insurer_id,
        insurer_name: match.name,
        destination: `dashboard.html?insurer_id=${encodeURIComponent(match.insurer_id)}`,
        conflict: false
      };
    } else if (ipMatches.length > 1) {
      console.warn(`[LandingResolver] Configuration conflict: Multiple insurers configured with IP ${clientIp}`);
      return {
        resolved: false,
        method: 'DEFAULT',
        insurer_id: null,
        insurer_name: null,
        destination: 'dashboard.html',
        conflict: true,
        conflict_reason: `Duplicate IP configuration detected (${ipMatches.length} matching insurers)`
      };
    }
  }

  // -------------------------------------------------------------
  // STEP 2: Check Email matches (Priority 2 / fallback)
  // -------------------------------------------------------------
  if (userEmail) {
    const emailMatches = [];
    for (const ins of activeInsurers) {
      if (ins.portal_email) {
        const configuredEmail = normalizeEmail(ins.portal_email);
        if (configuredEmail && configuredEmail === userEmail) {
          emailMatches.push(ins);
        }
      }
    }

    if (emailMatches.length === 1) {
      const match = emailMatches[0];
      console.log(`[LandingResolver] Resolution method: EMAIL (Fallback matched insurer: ${match.name})`);
      return {
        resolved: true,
        method: 'EMAIL',
        insurer_id: match.insurer_id,
        insurer_name: match.name,
        destination: `dashboard.html?insurer_id=${encodeURIComponent(match.insurer_id)}`,
        conflict: false
      };
    } else if (emailMatches.length > 1) {
      console.warn(`[LandingResolver] Configuration conflict: Multiple insurers configured with Email ${userEmail}`);
      return {
        resolved: false,
        method: 'DEFAULT',
        insurer_id: null,
        insurer_name: null,
        destination: 'dashboard.html',
        conflict: true,
        conflict_reason: `Duplicate Email configuration detected (${emailMatches.length} matching insurers)`
      };
    }
  }

  // -------------------------------------------------------------
  // STEP 3: Neither matches -> Default application behavior
  // -------------------------------------------------------------
  return {
    resolved: false,
    method: 'DEFAULT',
    insurer_id: null,
    insurer_name: null,
    destination: 'dashboard.html',
    conflict: false
  };
}

module.exports = {
  resolveLandingContext,
  normalizeClientIp,
  extractIpOrHost,
  normalizeEmail
};
