'use strict';

const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const db = require('./db');
const config = require('../config');

const seed = async () => {
  // 1. Default Admin User
  const adminExists = db.get("SELECT user_id FROM users WHERE username = 'admin'");
  if (!adminExists) {
    const passwordHash = await bcrypt.hash('Admin@1234', 12);
    db.run(
      "INSERT INTO users (user_id, username, password_hash, role, full_name, is_active) VALUES (?, ?, ?, ?, ?, ?)",
      uuidv4(), 'admin', passwordHash, 'ADMIN', 'System Admin', 1
    );
  }

  // 2. Default Hospital Record (updated automatically when hospital registers on activation)
  const hospitalExists = db.get("SELECT hospital_id FROM hospitals LIMIT 1");
  if (!hospitalExists) {
    db.run(
      "INSERT INTO hospitals (hospital_id, name, location, phone, rohini_id, hospital_code, address, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      uuidv4(),
      'Demo Multi-Specialty Hospital',
      'New Delhi',
      '9800000000',
      'ROHINI-DEMO-001',
      'HOSP-001',
      'Hospital Campus, India',
      1
    );
  }

  // 3. Copy bundled PDF templates into STORAGE_BASE/templates if missing
  const seedTemplatesDir = path.join(__dirname, '..', 'seed_data', 'templates');
  const destTemplatesDir = path.join(config.STORAGE_BASE, 'templates');
  if (fs.existsSync(seedTemplatesDir)) {
    if (!fs.existsSync(destTemplatesDir)) {
      fs.mkdirSync(destTemplatesDir, { recursive: true });
    }
    for (const file of fs.readdirSync(seedTemplatesDir)) {
      const destFile = path.join(destTemplatesDir, file);
      if (!fs.existsSync(destFile)) {
        fs.copyFileSync(path.join(seedTemplatesDir, file), destFile);
      }
    }
  }

  // 4. Load portable Insurers, Templates, Form Mappings & Registry Catalog
  const catalogPath = path.join(__dirname, '..', 'seed_data', 'seed_catalog.json');
  if (fs.existsSync(catalogPath)) {
    const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));

    const insurersCount = db.get("SELECT COUNT(*) as count FROM insurers").count;
    if (insurersCount === 0 && Array.isArray(catalog.insurers)) {
      const stmtIns = db.db.prepare(`
        INSERT OR IGNORE INTO insurers (insurer_id, name, type, empanelment_id, is_active, custom_fields, portal_url, portal_email, submission_notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      db.transaction(() => {
        for (const ins of catalog.insurers) {
          stmtIns.run(
            ins.insurer_id,
            ins.name,
            ins.type,
            ins.empanelment_id || '',
            ins.is_active != null ? ins.is_active : 1,
            ins.custom_fields || null,
            ins.portal_url || null,
            ins.portal_email || null,
            ins.submission_notes || null
          );
        }
      });
      console.log(`[Seed] Loaded ${catalog.insurers.length} insurers.`);
    }

    const tplCount = db.get("SELECT COUNT(*) as count FROM form_templates").count;
    if (tplCount === 0 && Array.isArray(catalog.form_templates)) {
      const stmtTpl = db.db.prepare(`
        INSERT OR IGNORE INTO form_templates (template_id, insurer_id, template_name, version, original_pdf_path, is_active, is_fillable, mapping_status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const stmtMap = db.db.prepare(`
        INSERT OR IGNORE INTO form_mappings (mapping_id, template_id, master_field_name, page_number, x_percent, y_percent, width_percent, height_percent, font_size, font_weight, alignment, field_type)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const stmtReg = db.db.prepare(`
        INSERT OR IGNORE INTO preauth_master_registry (form_id, company_name, tpa_name, pdf_filename, mapping_source, mapping_status, field_count, version)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);

      db.transaction(() => {
        for (const t of catalog.form_templates) {
          stmtTpl.run(
            t.template_id,
            t.insurer_id || null,
            t.template_name,
            t.version || '1.0',
            t.original_pdf_path,
            t.is_active != null ? t.is_active : 1,
            t.is_fillable || 0,
            t.mapping_status || 'MAPPED'
          );
        }
        if (Array.isArray(catalog.form_mappings)) {
          for (const m of catalog.form_mappings) {
            stmtMap.run(
              m.mapping_id,
              m.template_id,
              m.master_field_name,
              m.page_number || 1,
              m.x_percent || 0,
              m.y_percent || 0,
              m.width_percent || 0,
              m.height_percent || 0,
              m.font_size || 12,
              m.font_weight || 'bold',
              m.alignment || 'left',
              m.field_type || 'text'
            );
          }
        }
        if (Array.isArray(catalog.preauth_master_registry)) {
          for (const r of catalog.preauth_master_registry) {
            stmtReg.run(
              r.form_id,
              r.company_name,
              r.tpa_name || '',
              r.pdf_filename,
              r.mapping_source || 'seed_catalog',
              r.mapping_status || 'LOCKED',
              r.field_count || 0,
              r.version || '1.0'
            );
          }
        }
      });
      console.log(`[Seed] Loaded ${catalog.form_templates.length} pre-auth templates & ${catalog.form_mappings?.length || 0} mappings.`);
    }
  }

  // 5. Default Doctors (Demo starters)
  const doctorsCount = db.get("SELECT COUNT(*) as count FROM doctors").count;
  if (doctorsCount === 0) {
    const defaultDoctors = [
      { name: 'Dr. Rajesh Sharma', qualification: 'MS (General Surgery)', state_code: 'DL', registration_number: 'DMC-2012-4412', contact: '9811223344' },
      { name: 'Dr. Priya Patel', qualification: 'MD (General Medicine)', state_code: 'MH', registration_number: 'MMC-2015-8831', contact: '9822334455' },
      { name: 'Dr. Sunita Rao', qualification: 'MD, DGO (Obstetrics & Gynaecology)', state_code: 'KA', registration_number: 'KMC-2014-6652', contact: '9844556677' }
    ];

    const insertDoctor = db.db.prepare("INSERT INTO doctors (doctor_id, name, qualification, state_code, registration_number, contact, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)");
    db.transaction(() => {
      for (const doc of defaultDoctors) {
        insertDoctor.run(uuidv4(), doc.name, doc.qualification, doc.state_code, doc.registration_number, doc.contact);
      }
    });
  }

  // 6. Core System Settings (always portable, using config.STORAGE_BASE)
  const settingsCount = db.get("SELECT COUNT(*) as count FROM system_settings").count;
  if (settingsCount === 0) {
    const settings = [
      { key: 'storage_base_path', value: config.STORAGE_BASE },
      { key: 'session_timeout_minutes', value: '30' },
      { key: 'max_file_size_mb', value: '25' },
      { key: 'app_name', value: 'TPA Mitra Commercial' }
    ];
    if (process.env.GEMINI_API_KEY) {
      settings.push({ key: 'gemini_api_key', value: process.env.GEMINI_API_KEY });
    }
    const insertSetting = db.db.prepare("INSERT INTO system_settings (setting_key, setting_value, setting_type) VALUES (?, ?, 'core')");
    db.transaction(() => {
      for (const set of settings) {
        insertSetting.run(set.key, set.value);
      }
    });
  } else {
    // Keep storage_base_path synced with current environment DATA_DIR on cloud restarts
    db.run(
      "INSERT INTO system_settings (setting_key, setting_value, setting_type) VALUES ('storage_base_path', ?, 'core') ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value",
      config.STORAGE_BASE
    );
  }

  // 7. Commercial Singleton Row
  const commExists = db.get("SELECT id FROM commercial_license WHERE id = 1");
  if (!commExists) {
    db.run(
      "INSERT INTO commercial_license (id, plan_tier, max_seats, status) VALUES (1, 'UNACTIVATED', ?, 'UNACTIVATED')",
      config.DEFAULT_TRIAL_SEATS
    );
  }
};

module.exports = seed();
