const express = require('express');
const router = express.Router();
const excel = require('exceljs');
const db = require('../database/db');
const { requireAuth } = require('../middleware/auth');

router.use(requireAuth);

const getRegisterData = (filters = {}) => {
  let where = ['1=1'];
  let params = [];

  if (filters.q && filters.q.trim()) {
    const term = `%${filters.q.trim()}%`;
    where.push(`(p.first_name LIKE ? OR p.last_name LIKE ? OR a.ipd_number LIKE ? OR a.original_temp_ipd LIKE ? OR p.uhid LIKE ? OR c.claim_number LIKE ? OR i.name LIKE ?)`);
    params.push(term, term, term, term, term, term, term);
  }
  if (filters.status) {
    where.push(`a.current_status = ?`);
    params.push(filters.status);
  }
  if (filters.insurer_id) {
    where.push(`a.insurer_id = ?`);
    params.push(filters.insurer_id);
  }
  if (filters.date_from) {
    where.push(`a.admission_date >= ?`);
    params.push(filters.date_from);
  }
  if (filters.date_to) {
    where.push(`a.admission_date <= ?`);
    params.push(filters.date_to);
  }

  const whereClause = where.join(' AND ');

  // Total record count for pagination
  const countRow = db.get(`
    SELECT COUNT(*) as total
    FROM admissions a
    JOIN patients p ON a.patient_id = p.patient_id
    JOIN insurers i ON a.insurer_id = i.insurer_id
    LEFT JOIN claims c ON a.admission_id = c.admission_id
    WHERE ${whereClause}
  `, ...params);

  const totalRecords = countRow ? countRow.total : 0;

  // Handle export / full fetch requests
  if (filters.all === 'true') {
    const data = db.all(`
      SELECT 
        a.admission_id,
        a.ipd_number as "IPD Number",
        p.uhid as "UHID",
        p.first_name || ' ' || COALESCE(p.last_name, '') as "Patient Name",
        COALESCE(c.claim_number, '-') as "Claim Number",
        i.name as "Insurance Company",
        i.type as "TPA",
        COALESCE(p.insured_card_id, '-') as "Insurance ID",
        a.admission_date as "Date of Admission",
        COALESCE(d.discharge_date, '-') as "Date of Discharge",
        COALESCE(cl.treatment_line, '-') as "Treatment",
        COALESCE(d.final_bill_amount, ec.total_cost, 0) as "Total Bill",
        COALESCE(s.approved_amount, 0) as "Approved Amount",
        COALESCE(s.paper_upload_date, '-') as "Paper Upload Date",
        COALESCE((SELECT SUM(received_amount) FROM payments WHERE admission_id = a.admission_id), 0) as "Received Amount",
        COALESCE((SELECT SUM(tds) FROM payments WHERE admission_id = a.admission_id), 0) as "TDS",
        COALESCE((SELECT group_concat(utr_number, ', ') FROM payments WHERE admission_id = a.admission_id), '-') as "Transaction ID",
        COALESCE((SELECT group_concat(payment_date, ', ') FROM payments WHERE admission_id = a.admission_id), '-') as "Payment Date",
        (CASE WHEN s.approved_amount IS NOT NULL THEN (COALESCE(d.final_bill_amount, ec.total_cost, 0) - s.approved_amount) ELSE 0 END) + COALESCE((SELECT SUM(deduction) FROM payments WHERE admission_id = a.admission_id), 0) as "Deduction",
        COALESCE((SELECT group_concat(reason, ' | ') FROM reconsiderations WHERE admission_id = a.admission_id), 'NA') as "Reconsideration",
        COALESCE(d.remarks, s.remarks, '-') as "Remarks",
        a.current_status as "Current Status"
      FROM admissions a
      JOIN patients p ON a.patient_id = p.patient_id
      JOIN insurers i ON a.insurer_id = i.insurer_id
      LEFT JOIN claims c ON a.admission_id = c.admission_id
      LEFT JOIN discharges d ON a.admission_id = d.admission_id
      LEFT JOIN expected_costs ec ON a.admission_id = ec.admission_id
      LEFT JOIN clinical_details cl ON a.admission_id = cl.admission_id
      LEFT JOIN settlements s ON a.admission_id = s.admission_id
      WHERE ${whereClause}
      ORDER BY a.admission_date DESC, a.status_updated_at DESC
    `, ...params);

    return {
      data,
      pagination: {
        total: totalRecords,
        page: 1,
        limit: totalRecords,
        totalPages: 1,
        showingStart: totalRecords > 0 ? 1 : 0,
        showingEnd: totalRecords
      }
    };
  }

  let limit = parseInt(filters.limit, 10);
  if (isNaN(limit) || limit <= 0) limit = 25;

  let page = parseInt(filters.page, 10);
  if (isNaN(page) || page < 1) page = 1;

  const totalPages = Math.ceil(totalRecords / limit) || 1;
  if (page > totalPages) page = totalPages;

  const offset = (page - 1) * limit;
  const dataParams = [...params, limit, offset];

  const data = db.all(`
    SELECT 
      a.admission_id,
      a.ipd_number as "IPD Number",
      p.uhid as "UHID",
      p.first_name || ' ' || COALESCE(p.last_name, '') as "Patient Name",
      COALESCE(c.claim_number, '-') as "Claim Number",
      i.name as "Insurance Company",
      i.type as "TPA",
      COALESCE(p.insured_card_id, '-') as "Insurance ID",
      a.admission_date as "Date of Admission",
      COALESCE(d.discharge_date, '-') as "Date of Discharge",
      COALESCE(cl.treatment_line, '-') as "Treatment",
      COALESCE(d.final_bill_amount, ec.total_cost, 0) as "Total Bill",
      COALESCE(s.approved_amount, 0) as "Approved Amount",
      COALESCE(s.paper_upload_date, '-') as "Paper Upload Date",
      COALESCE((SELECT SUM(received_amount) FROM payments WHERE admission_id = a.admission_id), 0) as "Received Amount",
      COALESCE((SELECT SUM(tds) FROM payments WHERE admission_id = a.admission_id), 0) as "TDS",
      COALESCE((SELECT group_concat(utr_number, ', ') FROM payments WHERE admission_id = a.admission_id), '-') as "Transaction ID",
      COALESCE((SELECT group_concat(payment_date, ', ') FROM payments WHERE admission_id = a.admission_id), '-') as "Payment Date",
      (CASE WHEN s.approved_amount IS NOT NULL THEN (COALESCE(d.final_bill_amount, ec.total_cost, 0) - s.approved_amount) ELSE 0 END) + COALESCE((SELECT SUM(deduction) FROM payments WHERE admission_id = a.admission_id), 0) as "Deduction",
      COALESCE((SELECT group_concat(reason, ' | ') FROM reconsiderations WHERE admission_id = a.admission_id), 'NA') as "Reconsideration",
      COALESCE(d.remarks, s.remarks, '-') as "Remarks",
      a.current_status as "Current Status"
    FROM admissions a
    JOIN patients p ON a.patient_id = p.patient_id
    JOIN insurers i ON a.insurer_id = i.insurer_id
    LEFT JOIN claims c ON a.admission_id = c.admission_id
    LEFT JOIN discharges d ON a.admission_id = d.admission_id
    LEFT JOIN expected_costs ec ON a.admission_id = ec.admission_id
    LEFT JOIN clinical_details cl ON a.admission_id = cl.admission_id
    LEFT JOIN settlements s ON a.admission_id = s.admission_id
    WHERE ${whereClause}
    ORDER BY a.admission_date DESC, a.status_updated_at DESC
    LIMIT ? OFFSET ?
  `, ...dataParams);

  const showingStart = totalRecords === 0 ? 0 : offset + 1;
  const showingEnd = Math.min(offset + limit, totalRecords);

  return {
    data,
    pagination: {
      total: totalRecords,
      page,
      limit,
      totalPages,
      showingStart,
      showingEnd
    }
  };
};

// GET /api/register — Return register data with pagination
router.get('/', (req, res) => {
  const result = getRegisterData(req.query);
  res.json({ success: true, data: result.data, pagination: result.pagination });
});

// GET /api/register/export — Export as XLSX or CSV
router.get('/export', async (req, res) => {
  try {
    const result = getRegisterData({ ...req.query, all: 'true' });
    const data = result.data || [];
    const format = req.query.format === 'csv' ? 'csv' : 'xlsx';
    const workbook = new excel.Workbook();
    const worksheet = workbook.addWorksheet('Cashless Master Register');
    
    if (data.length > 0) {
      // Remove internal admission_id for clean export
      const exportCols = Object.keys(data[0]).filter(k => k !== 'admission_id');
      worksheet.columns = exportCols.map(key => ({ 
        header: key, 
        key: key, 
        width: Math.max(15, key.length + 4) 
      }));

      // Style header row
      worksheet.getRow(1).font = { bold: true };
      worksheet.getRow(1).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFE8EEF5' }
      };

      data.forEach(row => {
        const cleanRow = {};
        exportCols.forEach(k => cleanRow[k] = row[k]);
        worksheet.addRow(cleanRow);
      });
    }

    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="cashless_register.csv"');
      await workbook.csv.write(res);
    } else {
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="cashless_register.xlsx"');
      await workbook.xlsx.write(res);
    }
    res.end();
  } catch (error) {
    console.error('Register export error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Helper: Safely deletes patient admissions and all linked records / files on disk
 */
function deletePatientAdmissions(admissionIds) {
  if (!admissionIds || !Array.isArray(admissionIds) || admissionIds.length === 0) return 0;
  const fs = require('fs');

  let count = 0;
  db.transaction(() => {
    for (const admId of admissionIds) {
      const adm = db.get("SELECT * FROM admissions WHERE admission_id = ?", admId);
      if (!adm) continue;

      // Delete linked files from disk if exists
      const docs = db.all("SELECT file_path FROM documents WHERE admission_id = ?", admId);
      for (const d of docs) {
        if (d.file_path && fs.existsSync(d.file_path)) {
          try { fs.unlinkSync(d.file_path); } catch (e) {}
        }
      }
      const preauths = db.all("SELECT pdf_path FROM preauthorizations WHERE admission_id = ?", admId);
      for (const p of preauths) {
        if (p.pdf_path && fs.existsSync(p.pdf_path)) {
          try { fs.unlinkSync(p.pdf_path); } catch (e) {}
        }
      }

      // Delete database records across all linked tables
      db.run("DELETE FROM claims WHERE admission_id = ?", admId);
      db.run("DELETE FROM clinical_details WHERE admission_id = ?", admId);
      db.run("DELETE FROM injury_details WHERE admission_id = ?", admId);
      db.run("DELETE FROM expected_costs WHERE admission_id = ?", admId);
      db.run("DELETE FROM chronic_illness WHERE admission_id = ?", admId);
      db.run("DELETE FROM preauthorizations WHERE admission_id = ?", admId);
      db.run("DELETE FROM discharges WHERE admission_id = ?", admId);
      db.run("DELETE FROM settlements WHERE admission_id = ?", admId);
      db.run("DELETE FROM payments WHERE admission_id = ?", admId);
      db.run("DELETE FROM reconsiderations WHERE admission_id = ?", admId);
      db.run("DELETE FROM documents WHERE admission_id = ?", admId);
      db.run("DELETE FROM admissions WHERE admission_id = ?", admId);

      // Check if patient has any remaining admissions; if not, delete patient record
      const remainingAdms = db.get("SELECT admission_id FROM admissions WHERE patient_id = ?", adm.patient_id);
      if (!remainingAdms) {
        db.run("DELETE FROM patients WHERE patient_id = ?", adm.patient_id);
      }

      count++;
    }
  });

  return count;
}

// DELETE /api/register/:admissionId — Single Patient Delete (Admin Only)
router.delete('/:admissionId', (req, res) => {
  const role = (req.session && req.session.role) || (req.user && req.user.role);
  if (role !== 'ADMIN') {
    return res.status(403).json({ success: false, error: 'FORBIDDEN', message: 'Only Admin role is authorized to delete patient records.' });
  }
  const count = deletePatientAdmissions([req.params.admissionId]);
  if (count === 0) {
    return res.status(404).json({ success: false, error: 'NOT_FOUND', message: 'Patient record not found.' });
  }
  res.json({ success: true, message: 'Patient record deleted successfully.', deletedCount: count });
});

// POST /api/register/delete-bulk — Bulk Patient Delete (Admin Only)
router.post('/delete-bulk', (req, res) => {
  const role = (req.session && req.session.role) || (req.user && req.user.role);
  if (role !== 'ADMIN') {
    return res.status(403).json({ success: false, error: 'FORBIDDEN', message: 'Only Admin role is authorized to delete patient records.' });
  }
  const admissionIds = req.body.admission_ids || [];
  if (!Array.isArray(admissionIds) || admissionIds.length === 0) {
    return res.status(400).json({ success: false, error: 'INVALID_INPUT', message: 'Please select at least one patient record to delete.' });
  }
  const count = deletePatientAdmissions(admissionIds);
  res.json({ success: true, message: `Successfully deleted ${count} selected patient record(s).`, deletedCount: count });
});

module.exports = router;

