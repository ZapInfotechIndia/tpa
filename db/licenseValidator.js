'use strict';

const jwt = require('jsonwebtoken');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { generateHWID } = require('./hwid');
const { getPublicKey } = require('../backend/licenseServer');

/**
 * Validates an offline/cloud RS256 JWT license.
 * @param {string} token - JWT Token
 * @param {string} [dbPath] - Optional explicit path to SQLite DB for anti-clock tampering check
 * @param {boolean} [enforceHwid] - Enforce exact HWID binding (disabled automatically for WILD/CLOUD tokens)
 */
function validateOfflineLicense(token, dbPath = null, enforceHwid = false) {
  if (!token) return { valid: false, reason: 'NO_LICENSE_FOUND' };

  try {
    const publicKey = getPublicKey();
    const decoded = jwt.verify(token.trim(), publicKey, { algorithms: ['RS256'] });
    const currentHWID = generateHWID();

    if (enforceHwid && decoded.hwid && decoded.hwid !== 'ANY' && decoded.hwid !== 'CLOUD-INSTANCE' && decoded.hwid !== currentHWID) {
      return { valid: false, reason: 'HWID_MISMATCH' };
    }

    const nowSeconds = Math.floor(Date.now() / 1000);
    if (decoded.exp && decoded.exp < nowSeconds) {
      return { valid: false, reason: 'LICENSE_EXPIRED', decoded };
    }
    if (decoded.nbf && decoded.nbf > nowSeconds) {
      return { valid: false, reason: 'LICENSE_NOT_YET_VALID' };
    }

    // Anti-clock tampering check against schema_migrations
    if (dbPath) {
      try {
        const db = new DatabaseSync(dbPath, { open: true });
        const result = db.prepare('SELECT MAX(migrated_at) as last_run FROM schema_migrations').get();
        db.close();
        if (result && result.last_run) {
          const lastRunSeconds = Math.floor(new Date(result.last_run).getTime() / 1000);
          if (!Number.isNaN(lastRunSeconds) && nowSeconds + 300 < lastRunSeconds) {
            return { valid: false, reason: 'SYSTEM_CLOCK_TAMPERED' };
          }
        }
      } catch (e) {
        // Ignore if DB not initialized yet
      }
    }

    const daysRemaining = decoded.exp ? Math.max(0, Math.ceil((decoded.exp - nowSeconds) / 86400)) : 365;

    return {
      valid: true,
      tier: decoded.tier || 'PRO',
      maxSeats: decoded.maxSeats || 1,
      hospitalName: decoded.hospitalName || 'Hospital Instance',
      expiresAt: decoded.exp ? new Date(decoded.exp * 1000).toISOString() : null,
      daysRemaining,
      decoded
    };
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return { valid: false, reason: 'LICENSE_EXPIRED' };
    }
    return { valid: false, reason: 'INVALID_SIGNATURE' };
  }
}

module.exports = { validateOfflineLicense };
