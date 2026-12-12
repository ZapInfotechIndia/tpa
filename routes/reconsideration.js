const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const db = require('../database/db');
const { requireAuth } = require('../middleware/auth');
const { auditMiddleware } = require('../middleware/audit');

router.use(requireAuth, auditMiddleware);

// GET /api/reconsideration/pending — List admissions with pending reconsideration
router.get('/pending', (req, res) => {
  const list = db.all(`
    SELECT r.recon_id, r.admission_id, r.reason, r.amount_requested, r.amount_approved,
           r.action, r.resolution_status, r.created_date, r.remarks,
           a.ipd_number, a.ipd_year, a.current_status,
           p.first_name, p.last_name, p.uhid,
           c.claim_number,
           i.name as insurer_name
    FROM reconsiderations r
    JOIN admissions a ON r.admission_id = a.admission_id
    JOIN patients p ON a.patient_id = p.patient_id
    LEFT JOIN claims c ON a.admission_id = c.admission_id
    JOIN insurers i ON a.insurer_id = i.insurer_id
    WHERE r.resolution_status = 'PENDING' OR a.current_status = 'RECONSIDERATION_PENDING'
    ORDER BY r.created_date ASC
  `);
  res.json({ success: true, data: list });
});

// GET /api/reconsideration/:admissionId — Get all reconsiderations for an admission
router.get('/:admissionId', (req, res) => {
  const recons = db.all(`
    SELECT r.*, u.full_name as resolved_by_name, u2.full_name as created_by_name
    FROM reconsiderations r
    LEFT JOIN users u ON r.resolved_by = u.user_id
    LEFT JOIN users u2 ON r.created_by = u2.user_id
    WHERE r.admission_id = ? 
    ORDER BY r.created_date ASC
  `, req.params.admissionId);
  res.json({ success: true, data: recons });
});

// POST /api/reconsideration/:admissionId — Create reconsideration
router.post('/:admissionId', (req, res) => {
  const { reason, amount_requested, documents_submitted, remarks } = req.body;
  
  if (!reason || reason === 'NA' || String(reason).trim() === '') {
    return res.status(400).json({ success: false, error: 'A meaningful reason is required to initiate reconsideration.' });
  }

  const amtReq = Math.max(0, parseFloat(amount_requested) || 0);
  const reconId = uuidv4();

  db.transaction(() => {
    db.run(`
      INSERT INTO reconsiderations (
        recon_id, admission_id, reason, amount_requested, documents_submitted, remarks, 
        resolution_status, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?)
    `, reconId, req.params.admissionId, String(reason).trim(), amtReq, documents_submitted || null, remarks || null, req.session.userId);
    
    db.run(
      "UPDATE admissions SET current_status = 'RECONSIDERATION_PENDING', status_updated_at = CURRENT_TIMESTAMP, status_updated_by = ? WHERE admission_id = ?",
      req.session.userId, req.params.admissionId
    );
  });
  
  req.audit('CREATE', 'Reconsideration', reconId, `Initiated reconsideration: ${reason} (Amount: ₹${amtReq})`);
  res.json({ success: true, data: { reconId } });
});

// PUT /api/reconsideration/:reconId/resolve — Resolve reconsideration
router.put('/:reconId/resolve', (req, res) => {
  const { amount_approved, action, remarks } = req.body;
  
  if (!action || String(action).trim() === '') {
    return res.status(400).json({ success: false, error: 'Resolution action is required.' });
  }

  const amtApp = Math.max(0, parseFloat(amount_approved) || 0);

  const recon = db.get("SELECT admission_id FROM reconsiderations WHERE recon_id = ?", req.params.reconId);
  if (!recon) return res.status(404).json({ success: false, error: 'Reconsideration record not found' });

  db.transaction(() => {
    db.run(`
      UPDATE reconsiderations SET 
        amount_approved = ?, action = ?, remarks = ?, resolution_status = 'RESOLVED', 
        resolved_date = CURRENT_TIMESTAMP, resolved_by = ?
      WHERE recon_id = ?
    `, amtApp, String(action).trim(), remarks || null, req.session.userId, req.params.reconId);
    
    // Check if there are any other pending reconsiderations for this admission
    const remainingPending = db.get("SELECT COUNT(*) as cnt FROM reconsiderations WHERE admission_id = ? AND resolution_status = 'PENDING'", recon.admission_id);
    
    if (!remainingPending || remainingPending.cnt === 0) {
      // Transition admission status: if action is approved => PAYMENT_PENDING for additional settlement/payment, otherwise check payment completion
      const paymentSummary = db.get(`
        SELECT COALESCE(SUM(received_amount), 0) as total_received,
               COALESCE(d.final_bill_amount, 0) as final_bill
        FROM admissions a
        LEFT JOIN payments p ON a.admission_id = p.admission_id
        LEFT JOIN discharges d ON a.admission_id = d.admission_id
        WHERE a.admission_id = ?
      `, recon.admission_id);

      const isFullyPaid = paymentSummary && paymentSummary.total_received >= paymentSummary.final_bill && paymentSummary.final_bill > 0;
      const nextStatus = isFullyPaid ? 'CLOSED' : 'PAYMENT_PENDING';

      db.run("UPDATE admissions SET current_status = ?, status_updated_at = CURRENT_TIMESTAMP, status_updated_by = ? WHERE admission_id = ?", nextStatus, req.session.userId, recon.admission_id);
    }
  });
  
  req.audit('RESOLVE', 'Reconsideration', req.params.reconId, `Resolved reconsideration: ${action} (Approved: ₹${amtApp})`);
  res.json({ success: true, message: 'Reconsideration resolved successfully.' });
});

module.exports = router;
