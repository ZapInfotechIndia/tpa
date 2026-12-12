const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const db = require('../database/db');
const { requireAuth } = require('../middleware/auth');
const { auditMiddleware } = require('../middleware/audit');
const { checkWorkflowStep } = require('../middleware/workflowGuard');

router.use(requireAuth, auditMiddleware);

// GET /api/payment/pending — List all admissions in PAYMENT_PENDING or PARTIAL_PAYMENT
router.get('/pending', (req, res) => {
  const list = db.all(`
    SELECT a.admission_id, a.ipd_number, a.ipd_year, a.current_status, a.admission_date,
           p.first_name, p.last_name, p.uhid, p.contact,
           i.name as insurer_name, i.type as insurer_type,
           COALESCE(d.final_bill_amount, c.total_cost, 0) as bill_amount,
           COALESCE(s.approved_amount, 0) as approved_amount,
           d.discharge_date,
           COALESCE((SELECT SUM(received_amount) FROM payments WHERE admission_id = a.admission_id), 0) as received_amount,
           COALESCE((SELECT SUM(tds) FROM payments WHERE admission_id = a.admission_id), 0) as total_tds,
           COALESCE((SELECT SUM(deduction) FROM payments WHERE admission_id = a.admission_id), 0) as total_deduction
    FROM admissions a
    JOIN patients p ON a.patient_id = p.patient_id
    JOIN insurers i ON a.insurer_id = i.insurer_id
    LEFT JOIN discharges d ON a.admission_id = d.admission_id
    LEFT JOIN expected_costs c ON a.admission_id = c.admission_id
    LEFT JOIN settlements s ON a.admission_id = s.admission_id
    WHERE a.current_status IN ('PAYMENT_PENDING', 'PARTIAL_PAYMENT')
    ORDER BY CASE a.current_status
      WHEN 'PAYMENT_PENDING' THEN 1
      WHEN 'PARTIAL_PAYMENT' THEN 2
      ELSE 3
    END, a.status_updated_at DESC
  `);

  const formatted = list.map(row => {
    const remaining = Math.max(0, (row.approved_amount || row.bill_amount) - row.received_amount - row.total_tds - row.total_deduction);
    return {
      ...row,
      remaining_amount: remaining
    };
  });

  res.json({ success: true, data: formatted });
});

// GET /api/payment/:admissionId — Get all payments and summary for an admission
router.get('/:admissionId', (req, res) => {
  const admission = db.get(`
    SELECT a.admission_id, a.ipd_number, a.current_status,
           p.first_name, p.last_name, p.uhid,
           i.name as insurer_name,
           d.discharge_date,
           COALESCE(d.final_bill_amount, c.total_cost, 0) as bill_amount,
           COALESCE(s.approved_amount, 0) as approved_amount
    FROM admissions a
    JOIN patients p ON a.patient_id = p.patient_id
    JOIN insurers i ON a.insurer_id = i.insurer_id
    LEFT JOIN discharges d ON a.admission_id = d.admission_id
    LEFT JOIN expected_costs c ON a.admission_id = c.admission_id
    LEFT JOIN settlements s ON a.admission_id = s.admission_id
    WHERE a.admission_id = ?
  `, req.params.admissionId);

  if (!admission) return res.status(404).json({ success: false, error: 'Admission not found' });

  const payments = db.all("SELECT * FROM payments WHERE admission_id = ? ORDER BY processed_at ASC", req.params.admissionId);
  const totalReceived = payments.reduce((sum, p) => sum + (Number(p.received_amount) || 0), 0);
  const totalTds = payments.reduce((sum, p) => sum + (Number(p.tds) || 0), 0);
  const totalDeduction = payments.reduce((sum, p) => sum + (Number(p.deduction) || 0), 0);
  const target = admission.approved_amount > 0 ? admission.approved_amount : admission.bill_amount;
  const remaining = Math.max(0, target - totalReceived - totalTds - totalDeduction);

  res.json({
    success: true,
    data: {
      admission,
      payments,
      summary: {
        target_amount: target,
        total_received: totalReceived,
        total_tds: totalTds,
        total_deduction: totalDeduction,
        remaining_amount: remaining,
        is_complete: remaining <= 0 && payments.length > 0
      }
    }
  });
});

// POST /api/payment/:admissionId - Add a payment record (supports multiple / partial payments)
router.post('/:admissionId', (req, res) => {
  const { received_amount, tds, deduction, utr_number, payment_date, remarks, needs_reconsideration } = req.body;
  
  if (received_amount == null || !payment_date || !utr_number || String(utr_number).trim() === '') {
    return res.status(400).json({ 
      success: false, 
      error: 'Received Amount, Payment Date, and UTR/Transaction ID are mandatory for recording payment.' 
    });
  }

  // WORKFLOW GUARD: Step 5 (Payment) requires Step 4 (Settlement) to be completed
  const guard = checkWorkflowStep(db, req.params.admissionId, 5);
  if (!guard.allowed) {
    return res.status(422).json({
      success: false,
      workflowBlocked: true,
      pendingStep: guard.pendingStep,
      pendingStepName: guard.pendingStepName,
      error: guard.message || `Step ${guard.pendingStep} (${guard.pendingStepName}) must be completed before Payment can be recorded.`
    });
  }

  // Validate Receiving Date >= Discharge Date
  const discharge = db.get("SELECT discharge_date FROM discharges WHERE admission_id = ?", req.params.admissionId);
  const normPayDate = db.normalizeDate(payment_date);
  const normDisDate = discharge && discharge.discharge_date ? db.normalizeDate(discharge.discharge_date) : null;
  if (normDisDate && normPayDate && normPayDate < normDisDate) {
    return res.status(422).json({ 
      success: false, 
      error: `Receiving Date (${payment_date}) cannot be earlier than Discharge Date (${discharge.discharge_date}).` 
    });
  }

  const recAmt = Math.max(0, parseFloat(received_amount) || 0);
  const tdsAmt = Math.max(0, parseFloat(tds) || 0);
  const dedAmt = Math.max(0, parseFloat(deduction) || 0);

  const admission = db.get(`
    SELECT a.admission_id, a.current_status,
           COALESCE(d.final_bill_amount, c.total_cost, 0) as bill_amount,
           COALESCE(s.approved_amount, 0) as approved_amount
    FROM admissions a
    LEFT JOIN discharges d ON a.admission_id = d.admission_id
    LEFT JOIN expected_costs c ON a.admission_id = c.admission_id
    LEFT JOIN settlements s ON a.admission_id = s.admission_id
    WHERE a.admission_id = ?
  `, req.params.admissionId);

  if (!admission) return res.status(404).json({ success: false, error: 'Admission not found' });

  const paymentId = uuidv4();

  db.transaction(() => {
    db.run(`
      INSERT INTO payments (
        payment_id, admission_id, bill_amount, received_amount, tds, deduction, 
        utr_number, payment_date, remarks, processed_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, paymentId, req.params.admissionId, admission.bill_amount, recAmt, tdsAmt, dedAmt, 
       String(utr_number).trim(), normPayDate || payment_date, remarks || null, req.session.userId);

    // Recompute total received
    const sumRow = db.get(`
      SELECT SUM(received_amount) as total_rec, SUM(tds) as total_tds, SUM(deduction) as total_ded 
      FROM payments WHERE admission_id = ?
    `, req.params.admissionId);

    const totalRec = sumRow ? (sumRow.total_rec || 0) : 0;
    const totalTds = sumRow ? (sumRow.total_tds || 0) : 0;
    const totalDed = sumRow ? (sumRow.total_ded || 0) : 0;
    const target = admission.approved_amount > 0 ? admission.approved_amount : admission.bill_amount;
    
    let newStatus = '';
    const isComplete = (totalRec + totalTds + totalDed) >= target && target > 0;

    if (needs_reconsideration === 'YES') {
      newStatus = 'RECONSIDERATION_PENDING';
      const reconId = uuidv4();
      db.run(`
        INSERT INTO reconsiderations (recon_id, admission_id, reason, created_by)
        VALUES (?, ?, ?, ?)
      `, reconId, req.params.admissionId, 'Triggered from Payment due to Deductions', req.session.userId);
    } else {
      newStatus = isComplete ? 'PAYMENT_RECEIVED' : 'PARTIAL_PAYMENT';
    }

    db.run(`
      UPDATE admissions 
      SET current_status = ?, status_updated_at = CURRENT_TIMESTAMP, status_updated_by = ? 
      WHERE admission_id = ?
    `, newStatus, req.session.userId, req.params.admissionId);
  });
  
  req.audit('CREATE', 'Payment', paymentId, `Recorded payment of ₹${recAmt} (UTR: ${utr_number})`);
  res.json({ success: true, data: { paymentId } });
});

// PUT /api/payment/:paymentId — Update an existing payment
router.put('/:paymentId', (req, res) => {
  const { received_amount, tds, deduction, utr_number, payment_date, remarks } = req.body;
  const existing = db.get("SELECT * FROM payments WHERE payment_id = ?", req.params.paymentId);
  if (!existing) return res.status(404).json({ success: false, error: 'Payment record not found' });

  const discharge = db.get("SELECT discharge_date FROM discharges WHERE admission_id = ?", existing.admission_id);
  const targetDate = payment_date || existing.payment_date;
  const normTargetDate = db.normalizeDate(targetDate);
  const normDisDate = discharge && discharge.discharge_date ? db.normalizeDate(discharge.discharge_date) : null;
  if (normDisDate && normTargetDate && normTargetDate < normDisDate) {
    return res.status(422).json({ 
      success: false, 
      error: `Receiving Date (${targetDate}) cannot be earlier than Discharge Date (${discharge.discharge_date}).` 
    });
  }

  const recAmt = received_amount != null ? Math.max(0, parseFloat(received_amount)) : existing.received_amount;
  const tdsAmt = tds != null ? Math.max(0, parseFloat(tds)) : existing.tds;
  const dedAmt = deduction != null ? Math.max(0, parseFloat(deduction)) : existing.deduction;

  db.transaction(() => {
    db.run(`
      UPDATE payments 
      SET received_amount = ?, tds = ?, deduction = ?, utr_number = ?, payment_date = ?, remarks = ?, processed_by = ?, processed_at = CURRENT_TIMESTAMP
      WHERE payment_id = ?
    `, recAmt, tdsAmt, dedAmt, utr_number || existing.utr_number, normTargetDate || targetDate, remarks || existing.remarks, req.session.userId, req.params.paymentId);

    // Recalculate status for admission
    const admission = db.get(`
      SELECT a.admission_id, COALESCE(d.final_bill_amount, c.total_cost, 0) as bill_amount, COALESCE(s.approved_amount, 0) as approved_amount
      FROM admissions a
      LEFT JOIN discharges d ON a.admission_id = d.admission_id
      LEFT JOIN expected_costs c ON a.admission_id = c.admission_id
      LEFT JOIN settlements s ON a.admission_id = s.admission_id
      WHERE a.admission_id = ?
    `, existing.admission_id);

    if (admission) {
      const sumRow = db.get(`
        SELECT SUM(received_amount) as total_rec, SUM(tds) as total_tds, SUM(deduction) as total_ded 
        FROM payments WHERE admission_id = ?
      `, existing.admission_id);
      const totalRec = sumRow ? (sumRow.total_rec || 0) : 0;
      const totalTds = sumRow ? (sumRow.total_tds || 0) : 0;
      const totalDed = sumRow ? (sumRow.total_ded || 0) : 0;
      const target = admission.approved_amount > 0 ? admission.approved_amount : admission.bill_amount;
      const newStatus = ((totalRec + totalTds + totalDed) >= target && target > 0) ? 'PAYMENT_RECEIVED' : 'PARTIAL_PAYMENT';

      db.run("UPDATE admissions SET current_status = ?, status_updated_at = CURRENT_TIMESTAMP, status_updated_by = ? WHERE admission_id = ?", newStatus, req.session.userId, existing.admission_id);
    }
  });

  req.audit('UPDATE', 'Payment', req.params.paymentId, 'Updated payment record');
  res.json({ success: true });
});

module.exports = router;
