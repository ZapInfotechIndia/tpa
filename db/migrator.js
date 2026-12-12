'use strict';

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

/**
 * Ensures a backup is created before migrating.
 * Keeps a maximum of 7 backups and prunes the rest.
 */
function createBackup(userDataPath, dbPath) {
  const backupDir = path.join(userDataPath, 'backups');
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }

  if (fs.existsSync(dbPath)) {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupFile = path.join(backupDir, `local_data_backup_${timestamp}.db`);
    fs.copyFileSync(dbPath, backupFile);

    const backups = fs.readdirSync(backupDir)
      .filter(f => f.startsWith('local_data_backup_') && f.endsWith('.db'))
      .sort();
    if (backups.length > 7) {
      for (const file of backups.slice(0, backups.length - 7)) {
        fs.unlinkSync(path.join(backupDir, file));
      }
    }
  }
}

/**
 * Initializes and migrates the SQLite database securely using built-in node:sqlite.
 */
function initAndMigrateDB(userDataPath) {
  const dbPath = path.join(userDataPath, 'local_data.db');
  createBackup(userDataPath, dbPath);

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      migrated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const row = db.prepare('SELECT MAX(version) as v FROM schema_migrations').get();
  const currentVersion = (row && row.v) || 0;

  const migrations = [
    {
      version: 1,
      up: (conn) => {
        conn.exec(`
          CREATE TABLE IF NOT EXISTS patients (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
          );
          CREATE TABLE IF NOT EXISTS config (
            key TEXT PRIMARY KEY,
            value TEXT
          );
        `);
      }
    }
  ];

  const pending = migrations.filter(m => m.version > currentVersion);
  if (pending.length > 0) {
    db.exec('BEGIN');
    try {
      for (const migration of pending) {
        migration.up(db);
        db.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run(migration.version);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  return db;
}

module.exports = { initAndMigrateDB, createBackup };
