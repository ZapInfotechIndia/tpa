'use strict';

const jwt = require('jsonwebtoken');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('../config');

function normalizePem(val) {
  if (!val) return null;
  return val.includes('\\n') ? val.replace(/\\n/g, '\n') : val;
}

/**
 * Loads RS256 keypair from environment variables or persistent keys directory.
 * Automatically generates a secure 2048-bit RSA keypair on first run if none exists.
 */
function ensureKeyPair() {
  const envPriv = normalizePem(process.env.JWT_PRIVATE_KEY);
  const envPub = normalizePem(process.env.JWT_PUBLIC_KEY);
  if (envPriv && envPub) {
    return { privateKey: envPriv, publicKey: envPub };
  }

  const keysDir = config.KEYS_DIR || path.join(__dirname, '..', 'data', 'keys');
  if (!fs.existsSync(keysDir)) {
    fs.mkdirSync(keysDir, { recursive: true });
  }

  const privPath = path.join(keysDir, 'private.key');
  const pubPath = path.join(keysDir, 'public.key');

  if (fs.existsSync(privPath) && fs.existsSync(pubPath)) {
    return {
      privateKey: fs.readFileSync(privPath, 'utf8'),
      publicKey: fs.readFileSync(pubPath, 'utf8')
    };
  }

  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
  });

  fs.writeFileSync(privPath, privateKey, { mode: 0o600 });
  fs.writeFileSync(pubPath, publicKey, { mode: 0o644 });
  console.log('[LicenseServer] Generated new RS256 licensing keypair in', keysDir);

  return { privateKey, publicKey };
}

function getPublicKey() {
  return ensureKeyPair().publicKey;
}

function getPrivateKey() {
  return ensureKeyPair().privateKey;
}

/**
 * Generates a valid RS256 signed JWT license token.
 */
function generateLicenseToken({ hospitalName, hwid = 'CLOUD-INSTANCE', tier = 'TRIAL', maxSeats = 2, validityDays = 30 }) {
  const now = Math.floor(Date.now() / 1000);
  const exp = now + (Number(validityDays || 30) * 24 * 60 * 60);

  const payload = {
    iss: 'TPAMitraLicensing',
    sub: 'license_auth',
    hospitalName: hospitalName || 'Hospital Instance',
    hwid,
    tier,
    maxSeats: Number(maxSeats) || 1,
    nbf: now - 60, // allow minor clock skew
    exp
  };

  return jwt.sign(payload, getPrivateKey(), { algorithm: 'RS256' });
}

module.exports = { generateLicenseToken, getPublicKey, getPrivateKey, ensureKeyPair };
