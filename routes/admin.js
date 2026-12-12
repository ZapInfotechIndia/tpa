const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const fs = require('fs');
const db = require('../database/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { auditMiddleware } = require('../middleware/audit');

router.use(requireAuth, requireAdmin, auditMiddleware);

// Hospital settings
router.get('/hospital', (req, res) => {
  const hospital = db.get("SELECT * FROM hospitals LIMIT 1");
  res.json({ success: true, data: hospital });
});

router.put('/hospital', (req, res) => {
  const { name, location, phone, fax, rohini_id, hospital_code, address, other_identifiers } = req.body;
  const existing = db.get("SELECT * FROM hospitals LIMIT 1");
  db.run(`
    UPDATE hospitals SET name = ?, location = ?, phone = ?, fax = ?, rohini_id = ?, hospital_code = ?, address = ?, other_identifiers = ?
    WHERE hospital_id = ?
  `, name, location, phone, fax, rohini_id, hospital_code, address, other_identifiers, existing.hospital_id);
  req.audit('UPDATE', 'Hospital', existing.hospital_id, 'Updated hospital settings');
  res.json({ success: true });
});

// Doctors
router.get('/doctors', (req, res) => {
  const q = req.query.q || '';
  const doctors = db.all("SELECT * FROM doctors WHERE name LIKE ? ORDER BY name", `%${q}%`);
  res.json({ success: true, data: doctors });
});

router.post('/doctors', (req, res) => {
  const { name, qualification, contact, state, state_code, registration_number, other_info } = req.body;
  const id = uuidv4();
  db.run(`
    INSERT INTO doctors (doctor_id, name, qualification, contact, state, state_code, registration_number, other_info)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `, id, name, qualification, contact, state, state_code, registration_number, other_info);
  req.audit('CREATE', 'Doctor', id, 'Created new doctor');
  res.json({ success: true, data: { id } });
});

router.put('/doctors/:id', (req, res) => {
  const { name, qualification, contact, state, state_code, registration_number, other_info, is_active } = req.body;
  db.run(`
    UPDATE doctors SET name = ?, qualification = ?, contact = ?, state = ?, state_code = ?, registration_number = ?, other_info = ?, is_active = ?
    WHERE doctor_id = ?
  `, name, qualification, contact, state, state_code, registration_number, other_info, is_active, req.params.id);
  req.audit('UPDATE', 'Doctor', req.params.id, 'Updated doctor');
  res.json({ success: true });
});

router.delete('/doctors/:id', (req, res) => {
  db.run("UPDATE doctors SET is_active = 0 WHERE doctor_id = ?", req.params.id);
  req.audit('DELETE', 'Doctor', req.params.id, 'Soft deleted doctor');
  res.json({ success: true });
});

router.get('/doctors/search', (req, res) => {
  const q = req.query.q || '';
  const doctors = db.all("SELECT doctor_id, name, registration_number FROM doctors WHERE name LIKE ? AND is_active = 1 LIMIT 50", `%${q}%`);
  res.json({ success: true, data: doctors });
});

// Insurers
router.get('/insurers', (req, res) => {
  const insurers = db.all("SELECT * FROM insurers ORDER BY name");
  res.json({ success: true, data: insurers });
});

function normalizeInsurerType(type) {
  if (!type) return 'INSURANCE';
  const upper = String(type).toUpperCase();
  if (upper.includes('TPA')) return 'TPA';
  if (upper.includes('GOVT') || upper.includes('SCHEME') || upper.includes('PMJAY')) return 'GOVT';
  if (upper.includes('INSUR') || upper.includes('PRIVATE') || upper.includes('PUBLIC')) return 'INSURANCE';
  if (['TPA', 'INSURANCE', 'GOVT', 'OTHER'].includes(upper)) return upper;
  return 'OTHER';
}

router.post('/insurers', (req, res) => {
  const { name, type, empanelment_id, custom_fields, portal_url, portal_email, submission_notes } = req.body;
  const id = uuidv4();
  const normalizedType = normalizeInsurerType(type);
  db.run(`
    INSERT INTO insurers (insurer_id, name, type, empanelment_id, custom_fields, portal_url, portal_email, submission_notes, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, id, name, normalizedType, empanelment_id, custom_fields, portal_url || null, portal_email || null, submission_notes || null, req.session.userId);

  // Permanent Guardrail: Auto-link any matching form templates so templates never get orphaned
  if (name && name.trim()) {
    const cleanName = name.trim();
    const firstWord = cleanName.split(' ')[0];
    db.run(`
      UPDATE form_templates 
      SET insurer_id = ? 
      WHERE (insurer_id IS NULL OR insurer_id NOT IN (SELECT insurer_id FROM insurers WHERE is_active = 1))
        AND (template_name LIKE ? OR template_name LIKE ?)
    `, id, `%${cleanName}%`, `%${firstWord}%`);
  }

  // Permanent Guardrail: If no template is linked, auto-create and map a Pre-Auth template so it is immediately active across the system!
  const linkedTpl = db.get("SELECT template_id FROM form_templates WHERE insurer_id = ? AND is_active = 1", id);
  if (!linkedTpl && name && name.trim()) {
    const genericTpl = db.get("SELECT * FROM form_templates WHERE template_id = 'a7891234-bcde-4567-8901-abcdef123456'");
    if (genericTpl && fs.existsSync(genericTpl.original_pdf_path)) {
      const newTplId = uuidv4();
      const tplName = `${name.trim()} Pre-Auth Form`;
      db.run(`
        INSERT INTO form_templates (template_id, insurer_id, template_name, version, original_pdf_path, is_active, is_fillable, upload_date, uploaded_by, mapping_status)
        VALUES (?, ?, ?, '1.0', ?, 1, 0, datetime('now'), ?, 'MAPPED')
      `, newTplId, id, tplName, genericTpl.original_pdf_path, req.session.userId || null);

      const genericMappings = db.all("SELECT * FROM form_mappings WHERE template_id = ?", genericTpl.template_id);
      for (const m of genericMappings) {
        db.run(`
          INSERT INTO form_mappings (
            mapping_id, template_id, master_field_name, page_number,
            x_percent, y_percent, width_percent, height_percent,
            font_size, font_weight, alignment, field_type
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
          uuidv4(), newTplId, m.master_field_name, m.page_number,
          m.x_percent, m.y_percent, m.width_percent, m.height_percent,
          m.font_size, m.font_weight, m.alignment, m.field_type || 'text'
        );
      }
    }
  }

  req.audit('CREATE', 'Insurer', id, 'Created new insurer');
  res.json({ success: true, data: { id } });
});

router.put('/insurers/:id', (req, res) => {
  const { name, type, empanelment_id, custom_fields, is_active, portal_url, portal_email, submission_notes } = req.body;
  const normalizedType = normalizeInsurerType(type);
  db.run(`
    UPDATE insurers SET name = ?, type = ?, empanelment_id = ?, custom_fields = ?, is_active = ?,
      portal_url = ?, portal_email = ?, submission_notes = ?
    WHERE insurer_id = ?
  `, name, normalizedType, empanelment_id, custom_fields, is_active,
     portal_url || null, portal_email || null, submission_notes || null, req.params.id);

  // Permanent Guardrail: Keep matching form templates synced
  if (name && name.trim()) {
    const cleanName = name.trim();
    const firstWord = cleanName.split(' ')[0];
    db.run(`
      UPDATE form_templates 
      SET insurer_id = ? 
      WHERE (template_name LIKE ? OR template_name LIKE ?)
    `, req.params.id, `%${cleanName}%`, `%${firstWord}%`);
  }

  req.audit('UPDATE', 'Insurer', req.params.id, 'Updated insurer');
  res.json({ success: true });
});

router.delete('/insurers/:id', (req, res) => {
  const insurer = db.get("SELECT * FROM insurers WHERE insurer_id = ?", req.params.id);
  if (!insurer) return res.status(404).json({ success: false, error: 'Insurance Company not found' });

  // Check dependencies
  const admCount = db.get("SELECT COUNT(*) as count FROM admissions WHERE insurer_id = ?", req.params.id)?.count || 0;
  const tariffCount = db.get("SELECT COUNT(*) as count FROM tariff_documents WHERE insurer_id = ?", req.params.id)?.count || 0;
  const templateCount = db.get("SELECT COUNT(*) as count FROM form_templates WHERE insurer_id = ?", req.params.id)?.count || 0;

  const totalDeps = admCount + tariffCount + templateCount;

  if (totalDeps > 0) {
    // Soft delete / deactivate to preserve historical patient admissions and tariff files
    db.run("UPDATE insurers SET is_active = 0 WHERE insurer_id = ?", req.params.id);
    req.audit('DELETE', 'Insurer', req.params.id, `Deactivated insurer ${insurer.name} (has ${admCount} admissions, ${tariffCount} tariffs, ${templateCount} templates)`);
    return res.json({
      success: true,
      message: `Insurance Company "${insurer.name}" has existing linked records (${admCount} admissions, ${tariffCount} tariffs, ${templateCount} templates). It has been safely deactivated.`
    });
  }

  // Hard delete if no records depend on it
  db.run("DELETE FROM insurers WHERE insurer_id = ?", req.params.id);
  req.audit('DELETE', 'Insurer', req.params.id, `Deleted insurer ${insurer.name}`);
  res.json({ success: true, message: `Insurance Company "${insurer.name}" deleted successfully.` });
});

router.get('/insurers/search', (req, res) => {
  const q = req.query.q || '';
  const insurers = db.all("SELECT insurer_id, name, type FROM insurers WHERE name LIKE ? AND is_active = 1 LIMIT 50", `%${q}%`);
  res.json({ success: true, data: insurers });
});

// Operators
router.get('/operators', (req, res) => {
  const operators = db.all("SELECT user_id, username, role, full_name, operator_code, is_active, created_at, last_login, failed_attempts, locked_until FROM users");
  res.json({ success: true, data: operators });
});

router.post('/operators', async (req, res) => {
  try {
    const { username, password, role, full_name, operator_code } = req.body;
    const existing = db.get("SELECT username FROM users WHERE username = ?", username);
    if (existing) return res.status(400).json({ success: false, error: 'Username already exists' });
    
    const hash = await bcrypt.hash(password, 12);
    const id = uuidv4();
    db.run(`
      INSERT INTO users (user_id, username, password_hash, role, full_name, operator_code)
      VALUES (?, ?, ?, ?, ?, ?)
    `, id, username, hash, role || 'OPERATOR', full_name, operator_code);
    req.audit('CREATE', 'User', id, `Created new ${role || 'OPERATOR'}`);
    res.json({ success: true, data: { id } });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.put('/operators/:id', (req, res) => {
  const { full_name, operator_code, is_active, role } = req.body;
  db.run(`
    UPDATE users SET full_name = ?, operator_code = ?, is_active = ?, role = ?
    WHERE user_id = ?
  `, full_name, operator_code, is_active, role, req.params.id);
  req.audit('UPDATE', 'User', req.params.id, 'Updated operator details');
  res.json({ success: true });
});

router.put('/operators/:id/reset-password', async (req, res) => {
  try {
    const { newPassword } = req.body;
    const hash = await bcrypt.hash(newPassword, 12);
    db.run("UPDATE users SET password_hash = ?, failed_attempts = 0, locked_until = NULL WHERE user_id = ?", hash, req.params.id);
    req.audit('UPDATE', 'User', req.params.id, 'Admin reset user password');
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.delete('/operators/:id', (req, res) => {
  db.run("UPDATE users SET is_active = 0 WHERE user_id = ?", req.params.id);
  req.audit('DELETE', 'User', req.params.id, 'Deactivated user');
  res.json({ success: true });
});

// Audit Logs
router.get('/audit', (req, res) => {
  const { user_id, action_type, date_from, date_to } = req.query;
  let where = ['1=1'];
  let params = [];

  if (user_id) { where.push("l.user_id = ?"); params.push(user_id); }
  if (action_type) { where.push("l.action_type = ?"); params.push(action_type); }
  if (date_from) { where.push("l.created_at >= ?"); params.push(date_from); }
  if (date_to) { where.push("l.created_at <= ?"); params.push(date_to + ' 23:59:59'); }

  const whereClause = where.join(' AND ');

  // Total count for pagination
  const countRow = db.get(`
    SELECT COUNT(*) as total FROM audit_logs l WHERE ${whereClause}
  `, ...params);
  const totalRecords = countRow ? countRow.total : 0;

  let limit = parseInt(req.query.limit, 10);
  if (isNaN(limit) || limit <= 0) limit = 25;
  let page = parseInt(req.query.page, 10);
  if (isNaN(page) || page < 1) page = 1;
  const totalPages = Math.ceil(totalRecords / limit) || 1;
  if (page > totalPages) page = totalPages;
  const offset = (page - 1) * limit;

  const logs = db.all(`
    SELECT l.*, u.username, u.full_name
    FROM audit_logs l
    LEFT JOIN users u ON l.user_id = u.user_id
    WHERE ${whereClause}
    ORDER BY l.created_at DESC 
    LIMIT ? OFFSET ?
  `, ...params, limit, offset);

  res.json({
    success: true,
    data: logs,
    pagination: {
      total: totalRecords,
      page,
      limit,
      totalPages,
      showingStart: totalRecords === 0 ? 0 : offset + 1,
      showingEnd: Math.min(offset + limit, totalRecords)
    }
  });
});

router.get('/audit/export', async (req, res) => {
  try {
    const excel = require('exceljs');
    const logs = db.all(`
      SELECT l.created_at as "Date/Time", COALESCE(u.username, 'System') as "User",
             l.action_type as "Action", l.entity_type as "Entity",
             l.entity_id as "Entity ID", l.description as "Description",
             l.ip_address as "IP Address"
      FROM audit_logs l
      LEFT JOIN users u ON l.user_id = u.user_id
      ORDER BY l.created_at DESC
      LIMIT 5000
    `);

    const workbook = new excel.Workbook();
    const worksheet = workbook.addWorksheet('Audit Logs');
    if (logs.length > 0) {
      worksheet.columns = Object.keys(logs[0]).map(k => ({ header: k, key: k, width: 22 }));
      worksheet.addRows(logs);
    }

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="audit_logs.xlsx"');
    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Database Backup
router.get('/backup', (req, res) => {
  const config = require('../config');
  const fs = require('fs');
  const path = require('path');
  
  if (!fs.existsSync(config.DB_PATH)) {
    return res.status(404).json({ success: false, error: 'Database file not found' });
  }

  const filename = `hospital_tpa_backup_${new Date().toISOString().replace(/[:.]/g, '-')}.db`;
  res.download(config.DB_PATH, filename);
});

module.exports = router;
