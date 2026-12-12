const express = require('express');
const router = express.Router();
const db = require('../database/db');
const { requireAuth } = require('../middleware/auth');
const { getAllPendingCounts } = require('../services/pendingCounter');
const excel = require('exceljs');

router.use(requireAuth);

// 1. Pending counters
router.get('/pending-counters', (req, res) => {
  const counts = getAllPendingCounts();
  res.json({ success: true, data: counts });
});

// 2. Summary stats for Dashboard
router.get('/summary', (req, res) => {
  const todayAdmissions = db.get("SELECT COUNT(*) as count FROM admissions WHERE admission_date = date('now', 'localtime')").count || 0;
  const activePatients = db.get("SELECT COUNT(*) as count FROM admissions WHERE current_status NOT IN ('CLOSED', 'DISCHARGED')").count || 0;
  
  const finSummary = db.get(`
    SELECT 
      COALESCE(SUM(COALESCE(d.final_bill_amount, ec.total_cost, 0)), 0) as total_bill,
      COALESCE(SUM(s.approved_amount), 0) as total_approved,
      COALESCE((SELECT SUM(received_amount) FROM payments), 0) as total_received
    FROM admissions a
    LEFT JOIN discharges d ON a.admission_id = d.admission_id
    LEFT JOIN expected_costs ec ON a.admission_id = ec.admission_id
    LEFT JOIN settlements s ON a.admission_id = s.admission_id
  `);

  const pending = getAllPendingCounts();

  const recentAdmissions = db.all(`
    SELECT a.admission_id, a.ipd_number, a.admission_date, a.current_status,
           p.first_name, p.last_name, p.uhid,
           i.name as insurer_name
    FROM admissions a
    JOIN patients p ON a.patient_id = p.patient_id
    JOIN insurers i ON a.insurer_id = i.insurer_id
    ORDER BY a.admission_date DESC, a.status_updated_at DESC
    LIMIT 6
  `);
  
  res.json({ 
    success: true, 
    data: { 
      todayAdmissions, 
      activePatients,
      totalBill: finSummary ? finSummary.total_bill : 0,
      totalApproved: finSummary ? finSummary.total_approved : 0,
      totalReceived: finSummary ? finSummary.total_received : 0,
      recentAdmissions,
      ...pending 
    } 
  });
});

// 3. By Insurer Report
router.get('/by-insurer', (req, res) => {
  const { date_from, date_to } = req.query;
  let where = ['1=1'];
  let params = [];

  if (date_from) { where.push("a.admission_date >= ?"); params.push(date_from); }
  if (date_to) { where.push("a.admission_date <= ?"); params.push(date_to); }

  const data = db.all(`
    SELECT 
      i.name as insurer_name,
      i.type as insurer_type,
      COUNT(a.admission_id) as total_cases,
      COALESCE(SUM(COALESCE(d.final_bill_amount, ec.total_cost, 0)), 0) as total_bill,
      COALESCE(SUM(s.approved_amount), 0) as approved_amount,
      COALESCE((
        SELECT SUM(p.received_amount) 
        FROM payments p 
        JOIN admissions adm ON p.admission_id = adm.admission_id 
        WHERE adm.insurer_id = i.insurer_id
      ), 0) as received_amount
    FROM insurers i
    LEFT JOIN admissions a ON i.insurer_id = a.insurer_id AND ${where.join(' AND ')}
    LEFT JOIN discharges d ON a.admission_id = d.admission_id
    LEFT JOIN expected_costs ec ON a.admission_id = ec.admission_id
    LEFT JOIN settlements s ON a.admission_id = s.admission_id
    WHERE i.is_active = 1
    GROUP BY i.insurer_id
    HAVING total_cases > 0
    ORDER BY total_cases DESC, total_bill DESC
  `, ...params);

  const formatted = data.map(r => ({
    ...r,
    outstanding_amount: Math.max(0, (r.approved_amount || r.total_bill) - r.received_amount)
  }));

  res.json({ success: true, data: formatted });
});

// 4. By Doctor Report
router.get('/by-doctor', (req, res) => {
  const { date_from, date_to } = req.query;
  let where = ['1=1'];
  let params = [];

  if (date_from) { where.push("a.admission_date >= ?"); params.push(date_from); }
  if (date_to) { where.push("a.admission_date <= ?"); params.push(date_to); }

  const data = db.all(`
    SELECT 
      d.name as doctor_name,
      d.qualification,
      COUNT(a.admission_id) as total_cases,
      COALESCE(SUM(COALESCE(d2.final_bill_amount, ec.total_cost, 0)), 0) as total_bill
    FROM doctors d
    LEFT JOIN admissions a ON d.doctor_id = a.doctor_id AND ${where.join(' AND ')}
    LEFT JOIN discharges d2 ON a.admission_id = d2.admission_id
    LEFT JOIN expected_costs ec ON a.admission_id = ec.admission_id
    WHERE d.is_active = 1
    GROUP BY d.doctor_id
    HAVING total_cases > 0
    ORDER BY total_cases DESC
  `, ...params);

  res.json({ success: true, data });
});

// 5. Financial Summary Report
router.get('/financial', (req, res) => {
  const { date_from, date_to } = req.query;
  let where = ['1=1'];
  let params = [];

  if (date_from) { where.push("a.admission_date >= ?"); params.push(date_from); }
  if (date_to) { where.push("a.admission_date <= ?"); params.push(date_to); }

  const summary = db.get(`
    SELECT 
      COUNT(a.admission_id) as total_admissions,
      COALESCE(SUM(COALESCE(d.final_bill_amount, ec.total_cost, 0)), 0) as total_bill,
      COALESCE(SUM(s.approved_amount), 0) as total_approved,
      COALESCE((SELECT SUM(received_amount) FROM payments), 0) as total_received,
      COALESCE((SELECT SUM(tds) FROM payments), 0) as total_tds,
      COALESCE((SELECT SUM(deduction) FROM payments), 0) as total_deduction
    FROM admissions a
    LEFT JOIN discharges d ON a.admission_id = d.admission_id
    LEFT JOIN expected_costs ec ON a.admission_id = ec.admission_id
    LEFT JOIN settlements s ON a.admission_id = s.admission_id
    WHERE ${where.join(' AND ')}
  `, ...params);

  const outstanding = Math.max(0, (summary.total_approved || summary.total_bill) - summary.total_received - summary.total_deduction);

  res.json({
    success: true,
    data: {
      ...summary,
      outstanding
    }
  });
});

// 6. Export Reports (XLSX / CSV)
router.get('/export', async (req, res) => {
  try {
    const type = req.query.type || 'financial';
    const workbook = new excel.Workbook();
    const worksheet = workbook.addWorksheet('Report');

    if (type === 'by-insurer') {
      const resp = await new Promise((resolve) => {
        const fakeReq = { query: req.query };
        const fakeRes = { json: resolve };
        router.handle({ ...fakeReq, url: '/by-insurer', method: 'GET' }, fakeRes);
      });
      const data = resp.data || [];
      worksheet.columns = [
        { header: 'Insurer / TPA Name', key: 'insurer_name', width: 30 },
        { header: 'Type', key: 'insurer_type', width: 15 },
        { header: 'Total Cases', key: 'total_cases', width: 15 },
        { header: 'Total Billed (₹)', key: 'total_bill', width: 20 },
        { header: 'Approved Amount (₹)', key: 'approved_amount', width: 20 },
        { header: 'Received Amount (₹)', key: 'received_amount', width: 20 },
        { header: 'Outstanding (₹)', key: 'outstanding_amount', width: 20 }
      ];
      worksheet.addRows(data);
    } else if (type === 'by-doctor') {
      const data = db.all(`
        SELECT d.name as doctor_name, d.qualification, COUNT(a.admission_id) as total_cases,
               COALESCE(SUM(COALESCE(d2.final_bill_amount, ec.total_cost, 0)), 0) as total_bill
        FROM doctors d
        LEFT JOIN admissions a ON d.doctor_id = a.doctor_id
        LEFT JOIN discharges d2 ON a.admission_id = d2.admission_id
        LEFT JOIN expected_costs ec ON a.admission_id = ec.admission_id
        WHERE d.is_active = 1
        GROUP BY d.doctor_id
        HAVING total_cases > 0
        ORDER BY total_cases DESC
      `);
      worksheet.columns = [
        { header: 'Doctor Name', key: 'doctor_name', width: 30 },
        { header: 'Qualification', key: 'qualification', width: 25 },
        { header: 'Total Cases', key: 'total_cases', width: 15 },
        { header: 'Total Billed (₹)', key: 'total_bill', width: 20 }
      ];
      worksheet.addRows(data);
    }

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="report_${type}.xlsx"`);
    await workbook.xlsx.write(res);
    res.end();
  } catch (error) {
    console.error('Report export error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

module.exports = router;
