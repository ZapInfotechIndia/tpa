'use strict';

const { DatabaseSync } = require('node:sqlite');
const fs = require('fs');
const path = require('path');
const config = require('../config');

// Ensure core persistent directories exist
[
  path.dirname(config.DB_PATH),
  config.STORAGE_BASE,
  config.UNIVERSAL_SCANNER_DIR,
  config.KEYS_DIR,
  config.BACKUPS_DIR,
  path.join(config.STORAGE_BASE, 'templates'),
  path.join(config.STORAGE_BASE, 'tariffs'),
  path.join(config.STORAGE_BASE, 'patients')
].forEach(dir => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

// Auto-backup existing DB before startup migrations (retain max 7 backups)
if (fs.existsSync(config.DB_PATH)) {
  try {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupFile = path.join(config.BACKUPS_DIR, `hospital_tpa_backup_${timestamp}.db`);
    fs.copyFileSync(config.DB_PATH, backupFile);
    const backups = fs.readdirSync(config.BACKUPS_DIR)
      .filter(f => f.startsWith('hospital_tpa_backup_') && f.endsWith('.db'))
      .sort();
    if (backups.length > 7) {
      for (const old of backups.slice(0, backups.length - 7)) {
        fs.unlinkSync(path.join(config.BACKUPS_DIR, old));
      }
    }
  } catch (e) {
    console.warn('[DB Backup] Non-fatal backup warning:', e.message);
  }
}

// Open SQLite database
const db = new DatabaseSync(config.DB_PATH);

// Performance & integrity PRAGMAs
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');
db.exec('PRAGMA synchronous = NORMAL');
db.exec('PRAGMA cache_size = 10000');
db.exec('PRAGMA temp_store = MEMORY');

// Initialize base & commercial schemas
const schemaPath = path.join(__dirname, 'schema.sql');
if (fs.existsSync(schemaPath)) {
  db.exec(fs.readFileSync(schemaPath, 'utf8'));
}

const commercialSchemaPath = path.join(__dirname, 'commercial_schema.sql');
if (fs.existsSync(commercialSchemaPath)) {
  db.exec(fs.readFileSync(commercialSchemaPath, 'utf8'));
}

// Record initial migration checkpoint (also used for anti-clock tampering checks)
try {
  const mig = db.prepare('SELECT MAX(version) as v FROM schema_migrations').get();
  if (!mig || !mig.v) {
    db.prepare('INSERT OR IGNORE INTO schema_migrations (version) VALUES (1)').run();
  }
} catch (e) {
  // Ignore if table unavailable
}

function wrapParams(params) {
  return params.map(p => (p === undefined ? null : p));
}

function normalizeDate(str) {
  if (!str) return null;
  const s = String(str).trim();
  if (!s || s === 'NA' || s === 'null' || s === '-') return null;
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }
  const ddmmyyyyMatch = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (ddmmyyyyMatch) {
    return `${ddmmyyyyMatch[3]}-${ddmmyyyyMatch[2].padStart(2, '0')}-${ddmmyyyyMatch[1].padStart(2, '0')}`;
  }
  return s;
}

module.exports = {
  normalizeDate,

  get(sql, ...params) {
    const stmt = db.prepare(sql);
    return stmt.get(...wrapParams(params));
  },

  all(sql, ...params) {
    const stmt = db.prepare(sql);
    return stmt.all(...wrapParams(params));
  },

  run(sql, ...params) {
    const stmt = db.prepare(sql);
    return stmt.run(...wrapParams(params));
  },

  transaction(fn) {
    db.exec('BEGIN');
    let result;
    try {
      result = fn();
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    return result;
  },

  db,

  close() {
    db.close();
  }
};
