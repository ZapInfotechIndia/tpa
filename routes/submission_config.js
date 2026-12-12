const express = require('express');
const router = express.Router();
const db = require('../database/db');
const { requireAdmin, requireAuth } = require('../middleware/auth');
const { v4: uuidv4 } = require('uuid');

// --- Email Configurations ---
router.get('/email', requireAuth, (req, res) => {
    const configs = db.all("SELECT * FROM email_configurations");
    res.json({ success: true, data: configs });
});

router.post('/email', requireAdmin, (req, res) => {
    const { insurer_id, recipient_email, cc_email, bcc_email, subject_template, body_template, remarks } = req.body;
    const config_id = uuidv4();
    db.run(
        "INSERT INTO email_configurations (config_id, insurer_id, recipient_email, cc_email, bcc_email, subject_template, body_template, remarks) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        config_id, insurer_id, recipient_email, cc_email, bcc_email, subject_template, body_template, remarks
    );
    res.json({ success: true, data: { config_id } });
});

router.put('/email/:id', requireAdmin, (req, res) => {
    const { recipient_email, cc_email, bcc_email, subject_template, body_template, is_active, remarks } = req.body;
    db.run(
        "UPDATE email_configurations SET recipient_email = ?, cc_email = ?, bcc_email = ?, subject_template = ?, body_template = ?, is_active = ?, remarks = ?, updated_at = CURRENT_TIMESTAMP WHERE config_id = ?",
        recipient_email, cc_email, bcc_email, subject_template, body_template, is_active, remarks, req.params.id
    );
    res.json({ success: true });
});

router.delete('/email/:id', requireAdmin, (req, res) => {
    db.run("DELETE FROM email_configurations WHERE config_id = ?", req.params.id);
    res.json({ success: true });
});


// --- Portal Master ---
router.get('/portal', requireAuth, (req, res) => {
    const portals = db.all("SELECT * FROM portal_master");
    res.json({ success: true, data: portals });
});

router.get('/portal/insurer/:insurer_id', requireAuth, (req, res) => {
    const portal = db.get("SELECT * FROM portal_master WHERE insurer_id = ? AND is_active = 1", req.params.insurer_id);
    res.json({ success: true, data: portal || null });
});

router.post('/portal', requireAdmin, (req, res) => {
    const { insurer_id, portal_name, portal_url, login_url, browser_type, portal_type, remarks } = req.body;
    const portal_id = uuidv4();
    db.run(
        "INSERT INTO portal_master (portal_id, insurer_id, portal_name, portal_url, login_url, browser_type, portal_type, remarks) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        portal_id, insurer_id, portal_name, portal_url, login_url, browser_type, portal_type, remarks
    );
    res.json({ success: true, data: { portal_id } });
});

router.put('/portal/:id', requireAdmin, (req, res) => {
    const { portal_name, portal_url, login_url, browser_type, portal_type, is_active, remarks } = req.body;
    db.run(
        "UPDATE portal_master SET portal_name = ?, portal_url = ?, login_url = ?, browser_type = ?, portal_type = ?, is_active = ?, remarks = ?, updated_at = CURRENT_TIMESTAMP WHERE portal_id = ?",
        portal_name, portal_url, login_url, browser_type, portal_type, is_active, remarks, req.params.id
    );
    res.json({ success: true });
});

router.delete('/portal/:id', requireAdmin, (req, res) => {
    db.run("DELETE FROM portal_master WHERE portal_id = ?", req.params.id);
    res.json({ success: true });
});


// --- Portal Network / IP Config ---
router.get('/network', requireAuth, (req, res) => {
    const networks = db.all("SELECT * FROM portal_network_config");
    res.json({ success: true, data: networks });
});

router.post('/network', requireAdmin, (req, res) => {
    const { portal_id, location_name, ip_address, port, protocol, remarks } = req.body;
    const network_id = uuidv4();
    db.run(
        "INSERT INTO portal_network_config (network_id, portal_id, location_name, ip_address, port, protocol, remarks) VALUES (?, ?, ?, ?, ?, ?, ?)",
        network_id, portal_id, location_name, ip_address, port, protocol, remarks
    );
    res.json({ success: true, data: { network_id } });
});

router.put('/network/:id', requireAdmin, (req, res) => {
    const { location_name, ip_address, port, protocol, is_active, remarks } = req.body;
    db.run(
        "UPDATE portal_network_config SET location_name = ?, ip_address = ?, port = ?, protocol = ?, is_active = ?, remarks = ? WHERE network_id = ?",
        location_name, ip_address, port, protocol, is_active, remarks, req.params.id
    );
    res.json({ success: true });
});

router.delete('/network/:id', requireAdmin, (req, res) => {
    db.run("DELETE FROM portal_network_config WHERE network_id = ?", req.params.id);
    res.json({ success: true });
});


// --- Submission Logs (Communication History) ---
router.get('/logs', requireAuth, (req, res) => {
    const logs = db.all("SELECT * FROM insurance_communications ORDER BY created_at DESC");
    res.json({ success: true, data: logs });
});

router.get('/logs/admission/:id', requireAuth, (req, res) => {
    // Fetch logs for this IPD specifically
    const admission = db.get("SELECT p.uhid, a.ipd_number FROM admissions a JOIN patients p ON a.patient_id = p.patient_id WHERE a.admission_id = ?", req.params.id);
    if (!admission) return res.json({ success: false, error: 'Admission not found' });
    const logs = db.all("SELECT * FROM insurance_communications WHERE ipd_number = ? ORDER BY created_at DESC", admission.ipd_number);
    res.json({ success: true, data: logs });
});

router.post('/logs', requireAuth, (req, res) => {
    const { patient_id, uhid, ipd_number, insurer_id, submission_mode, communication_type, document_ids } = req.body;
    const result = db.run(
        "INSERT INTO insurance_communications (patient_id, uhid, ipd_number, insurer_id, submission_mode, communication_type, document_ids) VALUES (?, ?, ?, ?, ?, ?, ?)",
        patient_id, uhid, ipd_number, insurer_id, submission_mode, communication_type, document_ids
    );
    res.json({ success: true, data: { id: result.lastInsertRowid } });
});

router.put('/logs/:id', requireAuth, (req, res) => {
    const { status } = req.body;
    db.run(
        "UPDATE insurance_communications SET status = ? WHERE id = ?",
        status, req.params.id
    );
    res.json({ success: true });
});


module.exports = router;
