const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const db = require('../database/db');
const { requireAuth } = require('../middleware/auth');
const { auditMiddleware } = require('../middleware/audit');
const { checkWorkflowStep } = require('../middleware/workflowGuard');

router.use(requireAuth, auditMiddleware);

// GET /api/settlement/pending — List all admissions awaiting settlement
router.get('/pending', (req, res) => {
  const list = db.all(`
    SELECT a.admission_id, a.ipd_number, a.ipd_year, a.current_status,
           p.first_name, p.last_name, p.uhid,
           i.name as insurer_name, i.type as insurer_type,
           d.discharge_date, d.bill_number, d.final_bill_amount,
           s.approved_amount, s.paper_upload_date, s.settlement_status
    FROM admissions a
    JOIN patients p ON a.patient_id = p.patient_id
    JOIN insurers i ON a.insurer_id = i.insurer_id
    LEFT JOIN discharges d ON a.admission_id = d.admission_id
    LEFT JOIN settlements s ON a.admission_id = s.admission_id
    WHERE a.current_status IN ('SETTLEMENT_PENDING', 'SETTLEMENT_SUBMITTED')
    ORDER BY COALESCE(d.discharge_date, a.admission_date) ASC
  `);
  res.json({ success: true, data: list });
});

// GET /api/settlement/:admissionId — Get settlement record
router.get('/:admissionId', (req, res) => {
  const settlement = db.get(`
    SELECT s.*, a.ipd_number, p.first_name, p.last_name, p.uhid, i.name as insurer_name, d.final_bill_amount, d.discharge_date
    FROM settlements s
    JOIN admissions a ON s.admission_id = a.admission_id
    JOIN patients p ON a.patient_id = p.patient_id
    JOIN insurers i ON a.insurer_id = i.insurer_id
    LEFT JOIN discharges d ON a.admission_id = d.admission_id
    WHERE s.admission_id = ?
  `, req.params.admissionId);
  res.json({ success: true, data: settlement || null });
});

// POST /api/settlement/:admissionId — Submit settlement
router.post('/:admissionId', (req, res) => {
  const { approved_amount, paper_upload_date, remarks } = req.body;
  
  if (approved_amount == null || !paper_upload_date) {
    return res.status(400).json({ success: false, error: 'Approved Amount and Paper Upload Date are required.' });
  }

  // WORKFLOW GUARD: Step 4 (Settlement) requires Step 3 (Discharge) to be completed
  const guard = checkWorkflowStep(db, req.params.admissionId, 4);
  if (!guard.allowed) {
    return res.status(422).json({
      success: false,
      workflowBlocked: true,
      pendingStep: guard.pendingStep,
      pendingStepName: guard.pendingStepName,
      error: guard.message || `Step ${guard.pendingStep} (${guard.pendingStepName}) must be completed before Settlement can be submitted.`
    });
  }

  const appAmt = Math.max(0, parseFloat(approved_amount) || 0);
  const normUpDate = db.normalizeDate(paper_upload_date) || paper_upload_date;

  db.transaction(() => {
    db.run(`
      INSERT INTO settlements (settlement_id, admission_id, approved_amount, paper_upload_date, settlement_status, remarks, processed_by)
      VALUES (?, ?, ?, ?, 'SUBMITTED', ?, ?)
      ON CONFLICT(admission_id) DO UPDATE SET
        approved_amount = excluded.approved_amount,
        paper_upload_date = excluded.paper_upload_date,
        remarks = excluded.remarks,
        settlement_status = 'SUBMITTED',
        processed_by = excluded.processed_by,
        submitted_at = CURRENT_TIMESTAMP
    `, uuidv4(), req.params.admissionId, appAmt, normUpDate, remarks || null, req.session.userId);
    
    db.run(
      "UPDATE admissions SET current_status = 'PAYMENT_PENDING', status_updated_at = CURRENT_TIMESTAMP, status_updated_by = ? WHERE admission_id = ?",
      req.session.userId, req.params.admissionId
    );
  });
  
  req.audit('PROCESS', 'Settlement', req.params.admissionId, `Submitted settlement of ₹${appAmt}`);
  res.json({ success: true, message: 'Settlement submitted. Case transitioned to Payment Pending.' });
});

// PUT /api/settlement/:admissionId — Update settlement details
router.put('/:admissionId', (req, res) => {
  const { approved_amount, paper_upload_date, remarks } = req.body;
  const existing = db.get("SELECT * FROM settlements WHERE admission_id = ?", req.params.admissionId);
  if (!existing) return res.status(404).json({ success: false, error: 'Settlement record not found' });

  const finalAppAmt = approved_amount !== undefined ? Math.max(0, parseFloat(approved_amount) || 0) : existing.approved_amount;
  const finalUpDate = paper_upload_date ? (db.normalizeDate(paper_upload_date) || paper_upload_date) : existing.paper_upload_date;
  const finalRemarks = remarks !== undefined ? remarks : existing.remarks;

  db.run(`
    UPDATE settlements SET approved_amount = ?, paper_upload_date = ?, remarks = ?, processed_by = ?
    WHERE admission_id = ?
  `, finalAppAmt, finalUpDate, finalRemarks, req.session.userId, req.params.admissionId);
  req.audit('UPDATE', 'Settlement', req.params.admissionId, 'Updated settlement details');
  res.json({ success: true, message: 'Settlement details updated.' });
});

module.exports = router;
