'use strict';

const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const STORAGE_BASE = process.env.STORAGE_BASE || path.join(DATA_DIR, 'storage');

module.exports = {
  PORT: parseInt(process.env.PORT, 10) || 3000,
  DATA_DIR,
  DB_PATH: process.env.DB_PATH || path.join(DATA_DIR, 'db', 'hospital_tpa.db'),
  STORAGE_BASE,
  UNIVERSAL_SCANNER_DIR: process.env.UNIVERSAL_SCANNER_DIR || path.join(STORAGE_BASE, 'universal_scanner'),
  KEYS_DIR: process.env.KEYS_DIR || path.join(DATA_DIR, 'keys'),
  BACKUPS_DIR: process.env.BACKUPS_DIR || path.join(DATA_DIR, 'backups'),
  SESSION_SECRET: process.env.SESSION_SECRET || 'tpa-mitra-commercial-session-secret-change-in-prod-2026',
  SESSION_TIMEOUT: parseInt(process.env.SESSION_TIMEOUT, 10) || 1800000, // 30 minutes
  MAX_FILE_SIZE: 26214400, // 25 MB
  ALLOWED_EXTENSIONS: ['pdf', 'jpg', 'jpeg', 'png'],
  ALLOWED_MIMETYPES: ['application/pdf', 'image/jpeg', 'image/png'],

  // Commercial & Cloud Configuration
  DEVELOPER_PASSWORD: process.env.DEVELOPER_PASSWORD || 'DevMaster@2026',
  DEVELOPER_PIN: process.env.DEVELOPER_PIN || '246810',
  OTP_TEST_MODE: process.env.OTP_TEST_MODE !== 'false',
  TRIAL_DAYS: parseInt(process.env.TRIAL_DAYS, 10) || 30,
  DEFAULT_TRIAL_SEATS: parseInt(process.env.DEFAULT_TRIAL_SEATS, 10) || 2,
  PUBLIC_URL: process.env.PUBLIC_URL || '',
  GOOGLE_SHEETS_WEBHOOK_URL: process.env.GOOGLE_SHEETS_WEBHOOK_URL || '',
  PHONEPE_SALT_KEY: process.env.PHONEPE_SALT_KEY || 'tpa-mitra-phonepe-sandbox-salt-key',
  PHONEPE_SALT_INDEX: process.env.PHONEPE_SALT_INDEX || '1',
  REQUIRE_LICENSE_ACTIVATION: process.env.REQUIRE_LICENSE_ACTIVATION !== 'false'
};
