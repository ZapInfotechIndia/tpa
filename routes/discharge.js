const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const db = require('../database/db');
const { requireAuth } = require('../middleware/auth');
const { auditMiddleware } = require('../middleware/audit');
const { checkWorkflowStep } = require('../middleware/workflowGuard');

router.use(requireAuth, auditMiddleware);

// GET /api/discharge/pending — List all admissions awaiting discharge
router.get('/pending', (req, res) => {
  const list = db.all(`
    SELECT a.admission_id, a.ipd_number, a.ipd_year, a.admission_date, a.expected_days, a.current_status,
           p.first_name, p.last_name, p.uhid, p.contact,
           i.name as insurer_name, i.type as insurer_type,
           c.total_cost as expected_cost
    FROM admissions a
    JOIN patients p ON a.patient_id = p.patient_id
    JOIN insurers i ON a.insurer_id = i.insurer_id
    LEFT JOIN expected_costs c ON a.admission_id = c.admission_id
    WHERE a.current_status IN ('DISCHARGE_PENDING', 'ADMISSION_ACTIVE', 'PREAUTH_GENERATED', 'ADMITTED')
    ORDER BY a.admission_date ASC
  `);
  res.json({ success: true, data: list });
});

// GET /api/discharge/:admissionId — Get discharge record
router.get('/:admissionId', (req, res) => {
  const discharge = db.get(`
    SELECT d.*, a.ipd_number, a.admission_date, p.first_name, p.last_name, p.uhid, i.name as insurer_name, c.total_cost
    FROM discharges d
    JOIN admissions a ON d.admission_id = a.admission_id
    JOIN patients p ON a.patient_id = p.patient_id
    JOIN insurers i ON a.insurer_id = i.insurer_id
    LEFT JOIN expected_costs c ON a.admission_id = c.admission_id
    WHERE d.admission_id = ?
  `, req.params.admissionId);
  res.json({ success: true, data: discharge || null });
});

// POST /api/discharge/:admissionId — Process discharge
router.post('/:admissionId', (req, res) => {
  const { discharge_date, bill_number, final_bill_amount, remarks, actual_admission_date } = req.body;
  
  if (!discharge_date || !bill_number || final_bill_amount == null) {
    return res.status(400).json({ success: false, error: 'Discharge Date, Bill Number, and Final Bill Amount are required.' });
  }

  const existingBill = db.get("SELECT admission_id FROM discharges WHERE bill_number = ? AND admission_id != ?", String(bill_number).trim(), req.params.admissionId);
  if (existingBill) {
    return res.status(400).json({ success: false, error: 'Bill Number already exists. Please use a unique Bill Number.' });
  }

  const guard = checkWorkflowStep(db, req.params.admissionId, 3);
  if (!guard.allowed) {
    return res.status(422).json({
      success: false,
      workflowBlocked: true,
      pendingStep: guard.pendingStep,
      pendingStepName: guard.pendingStepName,
      error: guard.message || `Step ${guard.pendingStep} (${guard.pendingStepName}) must be completed before Discharge can be processed.`
    });
  }

  const admission = db.get("SELECT * FROM admissions WHERE admission_id = ?", req.params.admissionId);
  if (!admission) return res.status(404).json({ success: false, error: 'Admission not found' });

  const normDisDate = db.normalizeDate(discharge_date);
  const normAdmDate = actual_admission_date ? db.normalizeDate(actual_admission_date) : null;
  const finalAdmDate = normAdmDate || db.normalizeDate(admission.admission_date);

  if (normDisDate && finalAdmDate && normDisDate < finalAdmDate) {
    return res.status(400).json({ success: false, error: 'Discharge Date cannot be before the Admission Date.' });
  }

  const dischargeAmt = Math.max(0, parseFloat(final_bill_amount) || 0);

  db.transaction(() => {
    if (normAdmDate && normAdmDate !== admission.admission_date) {
      db.run("UPDATE admissions SET admission_date = ? WHERE admission_id = ?", normAdmDate, req.params.admissionId);
    }

    db.run(`
      INSERT INTO discharges (discharge_id, admission_id, discharge_date, bill_number, final_bill_amount, remarks, status, processed_by)
      VALUES (?, ?, ?, ?, ?, ?, 'PROCESSED', ?)
      ON CONFLICT(admission_id) DO UPDATE SET
        discharge_date = excluded.discharge_date,
        bill_number = excluded.bill_number,
        final_bill_amount = excluded.final_bill_amount,
        remarks = excluded.remarks,
        processed_by = excluded.processed_by,
        processed_at = CURRENT_TIMESTAMP
    `, uuidv4(), req.params.admissionId, normDisDate, String(bill_number).trim(), dischargeAmt, remarks || null, req.session.userId);
    
    db.run(
      "UPDATE admissions SET current_status = 'SETTLEMENT_PENDING', status_updated_at = CURRENT_TIMESTAMP, status_updated_by = ? WHERE admission_id = ?",
      req.session.userId, req.params.admissionId
    );
  });
  
  req.audit('PROCESS', 'Discharge', req.params.admissionId, `Discharged patient with final bill ₹${dischargeAmt} (Bill #${bill_number})`);
  res.json({ success: true, message: 'Discharge processed. Case transitioned to Settlement Pending.' });
});

// PUT /api/discharge/:admissionId — Update discharge details
router.put('/:admissionId', (req, res) => {
  const { discharge_date, bill_number, final_bill_amount, remarks, actual_admission_date } = req.body;
  const existing = db.get("SELECT * FROM discharges WHERE admission_id = ?", req.params.admissionId);
  if (!existing) return res.status(404).json({ success: false, error: 'Discharge record not found' });
  
  if (bill_number) {
    const existingBill = db.get("SELECT admission_id FROM discharges WHERE bill_number = ? AND admission_id != ?", String(bill_number).trim(), req.params.admissionId);
    if (existingBill) {
      return res.status(400).json({ success: false, error: 'Bill Number already exists. Please use a unique Bill Number.' });
    }
  }

  const finalDisDate = discharge_date ? db.normalizeDate(discharge_date) : existing.discharge_date;
  const finalBillNo = bill_number !== undefined ? String(bill_number).trim() : existing.bill_number;
  const finalBillAmt = final_bill_amount !== undefined ? Math.max(0, parseFloat(final_bill_amount) || 0) : existing.final_bill_amount;
  const finalRemarks = remarks !== undefined ? remarks : existing.remarks;

  db.transaction(() => {
    if (actual_admission_date) {
      const normAdm = db.normalizeDate(actual_admission_date);
      if (normAdm) {
        db.run("UPDATE admissions SET admission_date = ? WHERE admission_id = ?", normAdm, req.params.admissionId);
      }
    }

    db.run(`
      UPDATE discharges SET 
        discharge_date = ?, bill_number = ?, final_bill_amount = ?, remarks = ?, processed_by = ?, processed_at = CURRENT_TIMESTAMP
      WHERE admission_id = ?
    `, finalDisDate, finalBillNo, finalBillAmt, finalRemarks, req.session.userId, req.params.admissionId);
  });

  req.audit('UPDATE', 'Discharge', req.params.admissionId, `Updated discharge details (Date: ${finalDisDate})`);
  res.json({ success: true, message: 'Discharge details updated.' });
});

module.exports = router;
