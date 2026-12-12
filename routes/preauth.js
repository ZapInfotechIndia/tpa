const express = require('express');
const router = express.Router();
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');
const db = require('../database/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { auditMiddleware } = require('../middleware/audit');
const { generatePreAuth, generateFallbackPDF } = require('../services/pdfEngine');
const fileStorage = require('../services/fileStorage');
const path = require('path');
const fs = require('fs');

const upload = multer({ dest: path.join(require('os').tmpdir(), 'hptpa_templates') });

router.use(requireAuth, auditMiddleware);

// 1. List active templates (Admin)
router.get('/templates', requireAdmin, (req, res) => {
  const templates = db.all(`
    SELECT t.*, i.name as insurer_name 
    FROM form_templates t 
    LEFT JOIN insurers i ON t.insurer_id = i.insurer_id
    WHERE t.is_active = 1
    ORDER BY t.upload_date DESC
  `);
  res.json({ success: true, data: templates });
});

// 2. Upload template PDF (Admin)
router.post('/templates', requireAdmin, upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, error: 'PDF file required' });
  const { insurer_id, template_name, version } = req.body;
  
  const templatesDir = path.join(fileStorage.getStorageBase(), 'templates');
  if (!fs.existsSync(templatesDir)) {
    fs.mkdirSync(templatesDir, { recursive: true });
  }
  
  const destFilename = fileStorage.sanitizeFilename(req.file.originalname);
  const destPath = path.join(templatesDir, destFilename);
  
  fs.copyFileSync(req.file.path, destPath);
  fs.unlinkSync(req.file.path);

  const templateId = uuidv4();
  db.run(`
    INSERT INTO form_templates (template_id, insurer_id, template_name, version, original_pdf_path, uploaded_by, mapping_status)
    VALUES (?, ?, ?, ?, ?, ?, 'UNMAPPED')
  `, templateId, insurer_id || null, template_name || req.file.originalname, version || '1.0', destPath, req.session.userId);

  req.audit('CREATE', 'Template', templateId, `Uploaded pre-auth template: ${template_name}`);
  res.json({ success: true, data: { templateId } });
});

// 3. Get single template & mappings
router.get('/templates/:id', requireAdmin, (req, res) => {
  const template = db.get("SELECT * FROM form_templates WHERE template_id = ?", req.params.id);
  if (!template) return res.status(404).json({ success: false, error: 'Template not found' });
  const mappings = db.all("SELECT * FROM form_mappings WHERE template_id = ?", req.params.id);
  res.json({ success: true, data: { ...template, mappings } });
});

// 4. Save template mappings
router.post('/templates/:id/mappings', requireAdmin, (req, res) => {
  const { mappings } = req.body;
  if (!mappings || !Array.isArray(mappings)) {
    return res.status(400).json({ success: false, error: 'Mappings array required' });
  }
  
  db.transaction(() => {
    db.run("DELETE FROM form_mappings WHERE template_id = ?", req.params.id);
    const insert = db.db.prepare(`
      INSERT INTO form_mappings (mapping_id, template_id, master_field_name, page_number, x_percent, y_percent, width_percent, height_percent, font_size, font_weight, alignment)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    
    for (const m of mappings) {
      insert.run(
        uuidv4(), req.params.id, m.master_field_name, 
        m.page_number || 1, m.x_percent || 0, m.y_percent || 0,
        m.width_percent || 0, m.height_percent || 0,
        m.font_size || 12, m.font_weight || 'bold', m.alignment || 'left'
      );
    }
    
    db.run("UPDATE form_templates SET mapping_status = 'MAPPED' WHERE template_id = ?", req.params.id);
  });
  
  req.audit('UPDATE', 'TemplateMapping', req.params.id, `Updated ${mappings.length} template mappings`);
  res.json({ success: true, message: 'Template mappings saved successfully' });
});

// 4b. Update template metadata (Admin)
router.put('/templates/:id', requireAdmin, (req, res) => {
  const { template_name, insurer_id, version } = req.body;
  const template = db.get("SELECT * FROM form_templates WHERE template_id = ?", req.params.id);
  if (!template) return res.status(404).json({ success: false, error: 'Template not found' });

  db.run(`
    UPDATE form_templates 
    SET template_name = ?, insurer_id = ?, version = ? 
    WHERE template_id = ?
  `, template_name || template.template_name, insurer_id || null, version || template.version, req.params.id);

  req.audit('UPDATE', 'Template', req.params.id, `Updated template details for ${template_name || template.template_name}`);
  res.json({ success: true, message: 'Template updated successfully.' });
});

// 4c. Delete template (Admin)
router.delete('/templates/:id', requireAdmin, (req, res) => {
  const template = db.get("SELECT * FROM form_templates WHERE template_id = ?", req.params.id);
  if (!template) return res.status(404).json({ success: false, error: 'Template not found' });

  // Check if this template is referenced by generated preauthorizations
  const usedInPreauth = db.get("SELECT COUNT(*) as count FROM preauthorizations WHERE template_id = ?", req.params.id);
  if (usedInPreauth && usedInPreauth.count > 0) {
    // Soft delete: deactivate so historical preauthorizations remain valid
    db.run("UPDATE form_templates SET is_active = 0 WHERE template_id = ?", req.params.id);
    req.audit('DELETE', 'Template', req.params.id, `Deactivated template ${template.template_name} (used by ${usedInPreauth.count} records)`);
    return res.json({ success: true, message: `Template "${template.template_name}" is linked to existing records and has been safely deactivated.` });
  }

  // Hard delete template and its mappings if not used by preauth records
  db.transaction(() => {
    db.run("DELETE FROM form_mappings WHERE template_id = ?", req.params.id);
    db.run("DELETE FROM form_templates WHERE template_id = ?", req.params.id);
  });

  if (template.original_pdf_path && fs.existsSync(template.original_pdf_path)) {
    try { fs.unlinkSync(template.original_pdf_path); } catch (e) {}
  }

  req.audit('DELETE', 'Template', req.params.id, `Deleted template ${template.template_name}`);
  res.json({ success: true, message: `Preauth Template "${template.template_name}" deleted successfully.` });
});

// 5. Generate Pre-Authorization PDF for an Admission
router.post('/generate/:admissionId', async (req, res) => {
  try {
    const admission = db.get(`
      SELECT a.*, p.*, c.*, cl.*, inj.*, ec.*, chr.*,
             d.name as doctor_name, d.qualification as doctor_qualification, d.registration_number as doctor_reg_no, d.contact as doctor_contact,
             i.name as insurer_name, i.type as insurer_type, i.empanelment_id,
             h.name as hospital_name, h.rohini_id, h.phone as hospital_phone, h.address as hospital_address, h.location as hospital_location, h.hospital_code, a.insurer_id as insurer_id
      FROM admissions a
      JOIN patients p ON a.patient_id = p.patient_id
      LEFT JOIN claims c ON a.admission_id = c.admission_id
      LEFT JOIN clinical_details cl ON a.admission_id = cl.admission_id
      LEFT JOIN injury_details inj ON a.admission_id = inj.admission_id
      LEFT JOIN expected_costs ec ON a.admission_id = ec.admission_id
      LEFT JOIN chronic_illness chr ON a.admission_id = chr.admission_id
      JOIN doctors d ON a.doctor_id = d.doctor_id
      JOIN insurers i ON a.insurer_id = i.insurer_id
      LEFT JOIN hospitals h ON h.is_active = 1
      WHERE a.admission_id = ?
    `, req.params.admissionId);
    
    if (!admission) return res.status(404).json({ success: false, error: 'Admission not found' });
    
    // Check if an existing preauth exists for version tracking
    const existingPreauth = db.get(
      "SELECT * FROM preauthorizations WHERE admission_id = ? AND is_current = 1 ORDER BY generated_at DESC LIMIT 1",
      admission.admission_id
    );
    const newVersion = existingPreauth ? (Number(existingPreauth.version_number) || 1) + 1 : 1;

    // Strict template selection: Find active mapped template specifically for the selected insurer
    let template = db.get(`
      SELECT * FROM form_templates 
      WHERE insurer_id = ? AND is_active = 1 AND mapping_status IN ('MAPPED', 'LOCKED', 'DRAFT') 
      ORDER BY CASE WHEN mapping_status = 'LOCKED' THEN 1 WHEN mapping_status = 'MAPPED' THEN 2 ELSE 3 END, upload_date DESC 
      LIMIT 1
    `, admission.insurer_id);

    // If no insurer_id match, try fuzzy matching by insurer name
    if (!template && admission.insurer_name) {
      const cleanName = admission.insurer_name.trim();
      const firstWord = cleanName.split(' ')[0];
      template = db.get(`
        SELECT * FROM form_templates 
        WHERE is_active = 1 AND mapping_status IN ('MAPPED', 'LOCKED', 'DRAFT')
          AND (template_name LIKE ? OR template_name LIKE ?)
        ORDER BY CASE WHEN mapping_status = 'LOCKED' THEN 1 WHEN mapping_status = 'MAPPED' THEN 2 ELSE 3 END, upload_date DESC 
        LIMIT 1
      `, `%${cleanName}%`, `%${firstWord}%`);
    }

    // If still no insurer-specific template, fallback to generic / standard Part-C template
    if (!template) {
      template = db.get(`
        SELECT * FROM form_templates 
        WHERE (insurer_id IS NULL OR insurer_id = '' OR template_id = 'a7891234-bcde-4567-8901-abcdef123456' OR template_name LIKE '%Standard Cashless Pre-Auth%') 
          AND is_active = 1 AND mapping_status IN ('MAPPED', 'LOCKED', 'DRAFT') 
        ORDER BY CASE WHEN template_id = 'a7891234-bcde-4567-8901-abcdef123456' THEN 1 WHEN mapping_status = 'LOCKED' THEN 2 WHEN mapping_status = 'MAPPED' THEN 3 ELSE 4 END, upload_date DESC 
        LIMIT 1
      `);
    }

    function formatDDMMYYYY(val) {
      if (val == null) return '';
      const str = String(val).trim();
      if (!str || str === 'NA' || str === 'null') return '';
      const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
      if (isoMatch) {
        return `${isoMatch[3].padStart(2, '0')}/${isoMatch[2].padStart(2, '0')}/${isoMatch[1]}`;
      }
      return str;
    }

    // Build comprehensive enriched data dictionary with all synonyms
    const fullName = `${admission.first_name || ''} ${admission.middle_name || ''} ${admission.last_name || ''}`.replace(/\s+/g, ' ').trim();
    
    // Check if maternity is active
    const hasMaternity = Boolean(admission.mat_g || admission.mat_p || admission.mat_l || admission.mat_a || admission.expected_delivery_date);
    const matG = hasMaternity ? String(admission.mat_g || '') : '';
    const matP = hasMaternity ? String(admission.mat_p || '') : '';
    const matL = hasMaternity ? String(admission.mat_l || '') : '';
    const matA = hasMaternity ? String(admission.mat_a || '') : '';
    const matDeliveryDate = hasMaternity ? formatDDMMYYYY(admission.expected_delivery_date) : '';

    // Hospital Empanelment ID (Hospital ID) strictly from Admin Empanelment ID
    const hospitalEmpanelmentId = (admission.empanelment_id && String(admission.empanelment_id).trim())
      ? String(admission.empanelment_id).trim()
      : '';

    // ROHINI ID strictly from hospital master record
    const hospitalRohiniId = (admission.rohini_id && String(admission.rohini_id).trim())
      ? String(admission.rohini_id).trim()
      : '';

    const patientAddress = admission.address || '';

    const enrichedData = {
      ...admission,
      patient_name: fullName,
      pat_name: fullName,
      full_name: fullName,
      patient_full_name: fullName,
      patient_id: admission.uhid,
      pat_uhid: admission.uhid,
      uhid: admission.uhid,
      ipd_number: admission.ipd_number,
      ipd_no: admission.ipd_number,
      ipd: admission.ipd_number,
      age: `${admission.age_years || 0} Yrs`,
      age_years: `${admission.age_years || 0} Yrs`,
      gender: admission.gender || '',
      sex: admission.gender || '',
      dob: formatDDMMYYYY(admission.dob),
      address: patientAddress,
      patient_address: patientAddress,
      pat_address: patientAddress,
      current_address: patientAddress,
      occupation: admission.occupation || '',
      patient_occupation: admission.occupation || '',
      pat_occupation: admission.occupation || '',
      contact: admission.contact || '',
      contact_number: admission.contact || '',
      phone: admission.contact || '',
      mobile: admission.contact || '',
      attendant_name: admission.attendant_name || '',
      attendant_contact: admission.attendant_contact || '',
      attendant_phone: admission.attendant_contact || '',
      other_mediclaim_yes: admission.other_insurance ? 'X' : '',
      other_mediclaim_no: admission.other_insurance ? '' : 'X',
      other_mediclaim_company: admission.other_insurance_details || '',
      family_physician_yes: admission.family_physician ? 'X' : '',
      family_physician_no: admission.family_physician ? '' : 'X',
      family_physician_name: admission.family_physician_details || '',
      insurer_name: admission.insurer_name || '',
      insurance_company: admission.insurer_name || '',
      tpa: admission.insurer_type === 'TPA' ? admission.insurer_name : (admission.tpa_name || admission.insurer_name),
      tpa_name: admission.insurer_type === 'TPA' ? admission.insurer_name : (admission.tpa_name || admission.insurer_name),
      policy_number: admission.policy_number || '',
      policy_no: admission.policy_number || '',
      insured_card_id: admission.insured_card_id || '',
      card_id: admission.insured_card_id || '',
      corporate_name: admission.corporate_name || '',
      employee_id: admission.employee_id || '',
      other_insurance: admission.other_insurance === 1 ? 'Yes' : (admission.other_insurance === 0 ? 'No' : ''),
      other_insurance_details: admission.other_insurance_details || '',
      family_physician: admission.family_physician === 1 ? 'Yes' : (admission.family_physician === 0 ? 'No' : ''),
      family_physician_details: admission.family_physician_details || '',
      admission_date: formatDDMMYYYY(admission.admission_date),
      doa: formatDDMMYYYY(admission.admission_date),
      admission_time: admission.admission_time || '',
      toa: admission.admission_time || '',
      admission_type: admission.admission_type || '',
      expected_days: `${admission.expected_days || 1} Days`,
      stay_days: `${admission.expected_days || 1} Days`,
      room_type: admission.room_type || '',
      room_category: admission.room_type || '',
      doctor_name: admission.doctor_name || '',
      treating_doctor: admission.doctor_name || '',
      doctor_qualification: admission.doctor_qualification || '',
      doctor_qual: admission.doctor_qualification || '',
      doctor_reg_no: admission.doctor_reg_no || '',
      doctor_contact: admission.doctor_contact || '',
      illness_name: admission.illness_name || '',
      diagnosis: admission.diagnosis || admission.illness_name || '',
      provisional_diagnosis: admission.diagnosis || admission.illness_name || '',
      icd10_code: admission.icd10_code || '',
      icd_code: admission.icd10_code || '',
      first_consult_date: formatDDMMYYYY(admission.first_consult_date),
      treatment_line: admission.treatment_line || '',
      treatment: admission.treatment_line || '',
      surgery_name: admission.surgery_name || '',
      icd_pcs_code: admission.icd_pcs_code || '',
      
      // Injury & Accident
      is_rta: admission.is_rta === 1 ? 'Yes' : (admission.is_rta === 0 ? 'No' : ''),
      injury_occurred: admission.injury_occurred || '',
      injury_date: formatDDMMYYYY(admission.injury_date),
      reported_police: admission.reported_police === 1 ? 'Yes' : (admission.reported_police === 0 ? 'No' : ''),
      fir_number: admission.fir_number || '',

      // Maternity & GPLA Status
      is_maternity: hasMaternity ? 'Yes' : 'No',
      maternity_status: hasMaternity ? 'Yes' : 'No',
      mat_g: matG,
      mat_p: matP,
      mat_l: matL,
      mat_a: matA,
      gpla_g: matG,
      gpla_p: matP,
      gpla_l: matL,
      gpla_a: matA,
      gpla: hasMaternity ? `G:${matG} P:${matP} L:${matL} A:${matA}` : '',
      delivery_date: matDeliveryDate,
      expected_delivery_date: matDeliveryDate,
      date_of_delivery: matDeliveryDate,
      lmp_date: matDeliveryDate,

      // Chronic Illness Timeline
      diabetes_since: admission.diabetes_since || '',
      heart_disease_since: admission.heart_disease_since || '',
      hypertension_since: admission.hypertension_since || '',
      hyperlipidemia_since: admission.hyperlipidemia_since || '',
      osteoarthritis_since: admission.osteoarthritis_since || '',
      asthma_since: admission.asthma_since || '',
      cancer_since: admission.cancer_since || '',
      substance_abuse_since: admission.substance_abuse_since || '',
      hiv_since: admission.hiv_since || '',
      other_ailment_details: admission.other_ailment_details || '',
      hist_diabetes: admission.diabetes_since || '',
      hist_heart: admission.heart_disease_since || '',
      hist_hyper_t: admission.hypertension_since || '',
      hist_hyper_l: admission.hyperlipidemia_since || '',
      hist_osteo: admission.osteoarthritis_since || '',
      hist_asthma: admission.asthma_since || '',
      hist_cancer: admission.cancer_since || '',
      hist_abuse: admission.substance_abuse_since || '',
      hist_hiv: admission.hiv_since || '',
      hist_other: admission.other_ailment_details || '',

      // Declarations & Signatures
      declaration_patient_name: fullName,
      declaration_contact: admission.contact || '',
      declaration_doctor_name: admission.doctor_name || '',
      declaration_date: formatDDMMYYYY(admission.admission_date),
      declaration_time: admission.admission_time || '',
      declaration_hospital_date: formatDDMMYYYY(admission.admission_date),
      declaration_hospital_time: admission.admission_time || '',

      // Financials
      room_rent: `Rs. ${admission.room_rent || 0}`,
      investigation: `Rs. ${admission.investigation || 0}`,
      icu_charges: `Rs. ${admission.icu_charges || 0}`,
      ot_charges: `Rs. ${admission.ot_charges || 0}`,
      professional_fees: `Rs. ${admission.professional_fees || 0}`,
      medicines: `Rs. ${admission.medicines || 0}`,
      other_expenses: `Rs. ${admission.other_expenses || 0}`,
      package_charges: `Rs. ${admission.package_charges || 0}`,
      total_cost: `Rs. ${admission.total_cost || 0}`,
      estimated_amount: `Rs. ${admission.total_cost || 0}`,
      expected_cost: `Rs. ${admission.total_cost || 0}`,

      // Hospital Identifiers & Empanelment ID
      hospital_name: admission.hospital_name || 'Hospital Name',
      rohini_id: hospitalRohiniId,
      hospital_id: hospitalEmpanelmentId,
      empanelment_id: hospitalEmpanelmentId,
      tpa_hospital_id: hospitalEmpanelmentId,
      tpa_id: hospitalEmpanelmentId,
      hospital_code: hospitalEmpanelmentId,
      hospital_address: admission.hospital_address || '',
      hospital_location: admission.hospital_location || admission.hospital_address || '',
      hospital_email: (db.get("SELECT email FROM commercial_license WHERE id = 1")?.email) || '',
      hospital_phone: admission.hospital_phone || ''
    };

    const timestamp = Date.now();
    const cleanPatName = (fullName || 'Patient').replace(/[^a-zA-Z0-9]/g, '_');
    const cleanIpd = String(admission.ipd_number || 'IPD').replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = `PreAuth_${cleanPatName}_${cleanIpd}_${timestamp}.pdf`;
    const destPath = fileStorage.getFilePath(admission.uhid, admission.ipd_number, admission.ipd_year, 'PreAuthorization', filename);

    let templateId = null;
    const resolvedTplPath = template ? fileStorage.resolveTemplatePath(template.original_pdf_path) : null;
    if (template && resolvedTplPath && fs.existsSync(resolvedTplPath)) {
      const mappings = db.all("SELECT * FROM form_mappings WHERE template_id = ?", template.template_id);
      await generatePreAuth(enrichedData, resolvedTplPath, mappings, destPath);
      templateId = template.template_id;
    } else {
      // Fallback clean professional Pre-Auth form
      await generateFallbackPDF(enrichedData, destPath);
    }
    
    const preauthId = uuidv4();
    db.transaction(() => {
      // Archive previous preauths for this admission
      db.run("UPDATE preauthorizations SET is_current = 0 WHERE admission_id = ?", admission.admission_id);

      db.run(`
        INSERT INTO preauthorizations (preauth_id, admission_id, template_id, pdf_path, is_current, version_number, generated_by)
        VALUES (?, ?, ?, ?, 1, ?, ?)
      `, preauthId, admission.admission_id, templateId, destPath, newVersion, req.session.userId);
      
      // Auto-register in documents table
      const stat = fs.statSync(destPath);
      db.run(`
        INSERT INTO documents (document_id, admission_id, category, original_filename, stored_filename, file_path, file_size, mime_type, uploaded_by)
        VALUES (?, ?, 'PreAuthorization', ?, ?, ?, ?, 'application/pdf', ?)
      `, uuidv4(), admission.admission_id, filename, filename, destPath, stat.size, req.session.userId);

      // Advance status
      db.run(
        "UPDATE admissions SET current_status = 'PREAUTH_GENERATED', status_updated_at = CURRENT_TIMESTAMP WHERE admission_id = ? AND current_status IN ('ADMITTED', 'PREAUTH_PENDING')",
        admission.admission_id
      );
    });

    req.audit('CREATE', 'PreAuth', preauthId, `Generated Pre-Auth PDF (v${newVersion}) for IPD ${admission.ipd_number}`);
    res.json({ 
      success: true, 
      message: 'Preauth request generated successfully and saved in the patient folder.',
      data: { 
        preauthId, 
        filename, 
        path: destPath,
        version: newVersion,
        templateUsed: template ? template.template_name : 'Standard Fallback Form'
      } 
    });
  } catch (error) {
    console.error('Pre-Auth PDF generation error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// 6. Get Pre-Auth records for an admission
router.get('/:admissionId', (req, res) => {
  const preauths = db.all("SELECT * FROM preauthorizations WHERE admission_id = ? ORDER BY generated_at DESC", req.params.admissionId);
  res.json({ success: true, data: preauths });
});

// 7. Inline View Pre-Auth PDF (Stream with application/pdf, optional ?print=1 auto-trigger)
router.get('/view/:preauthId', async (req, res) => {
  const preauth = db.get("SELECT * FROM preauthorizations WHERE preauth_id = ?", req.params.preauthId);
  const rawPath = preauth ? (fs.existsSync(preauth.pdf_path) ? preauth.pdf_path : fileStorage.resolveTemplatePath(preauth.pdf_path)) : null;
  if (!preauth || !rawPath || !fs.existsSync(rawPath)) {
    return res.status(404).json({ success: false, error: 'Pre-Auth PDF file not found' });
  }
  const resolvedPdfPath = rawPath;

  // Auto-launch native print dialog if ?print=1 is requested
  if (req.query.print === '1') {
    try {
      const { PDFDocument, PDFName } = require('pdf-lib');
      const existingPdfBytes = fs.readFileSync(resolvedPdfPath);
      const pdfDoc = await PDFDocument.load(existingPdfBytes, { ignoreEncryption: true });
      const actionDict = pdfDoc.context.obj({
        S: 'JavaScript',
        JS: 'print({bUI: true, bSilent: false, bShrinkToFit: true});'
      });
      pdfDoc.catalog.set(PDFName.of('OpenAction'), actionDict);
      const pdfBytes = await pdfDoc.save({ useObjectStreams: false });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'inline; filename="' + path.basename(resolvedPdfPath) + '"');
      return res.send(Buffer.from(pdfBytes));
    } catch (e) {
      console.error('Error injecting print OpenAction:', e);
    }
  }

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'inline; filename="' + path.basename(resolvedPdfPath) + '"');
  const stream = fs.createReadStream(resolvedPdfPath);
  stream.pipe(res);
});

// 8. Download Pre-Auth PDF
router.get('/download/:preauthId', (req, res) => {
  const preauth = db.get("SELECT * FROM preauthorizations WHERE preauth_id = ?", req.params.preauthId);
  const rawPath = preauth ? (fs.existsSync(preauth.pdf_path) ? preauth.pdf_path : fileStorage.resolveTemplatePath(preauth.pdf_path)) : null;
  if (!preauth || !rawPath || !fs.existsSync(rawPath)) {
    return res.status(404).json({ success: false, error: 'Pre-Auth PDF file not found' });
  }
  const resolvedPdfPath = rawPath;
  res.download(resolvedPdfPath);
});

module.exports = router;
