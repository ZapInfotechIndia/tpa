'use strict';

const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
const fs = require('fs');
const path = require('path');

function formatDateToDDMMYYYY(val) {
  if (val == null) return '';
  const str = String(val).trim();
  if (!str || str === 'NA' || str === 'null') return '';
  // Check ISO format YYYY-MM-DD
  const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const y = isoMatch[1];
    const m = isoMatch[2].padStart(2, '0');
    const d = isoMatch[3].padStart(2, '0');
    return `${d}/${m}/${y}`;
  }
  return str;
}

/**
 * Draw a clean, scalable vector checkmark (✓) at center coordinates (cx, cy).
 * Completely bypasses font encoding limits of standard PDF fonts.
 */
function drawCheckmark(page, cx, cy, size = 9, color = rgb(0.05, 0.05, 0.05)) {
  const w = size;
  const h = size;
  page.drawLine({
    start: { x: cx - w * 0.38, y: cy },
    end: { x: cx - w * 0.05, y: cy - h * 0.35 },
    thickness: 1.8,
    color
  });
  page.drawLine({
    start: { x: cx - w * 0.05, y: cy - h * 0.35 },
    end: { x: cx + w * 0.42, y: cy + h * 0.42 },
    thickness: 1.8,
    color
  });
}

/**
 * Overlay data onto an existing PDF template (scanned or non-fillable or fillable).
 */
const generatePreAuth = async (admissionData, templatePath, mappings, outputPath) => {
  if (!templatePath || !fs.existsSync(templatePath)) {
    throw new Error(`Pre-Auth Template file not found on disk: ${templatePath}`);
  }
  
  if (!mappings || mappings.length === 0) {
    throw new Error('Template has no field coordinate mappings configured.');
  }

  const existingPdfBytes = fs.readFileSync(templatePath);
  const pdfDoc = await PDFDocument.load(existingPdfBytes, { ignoreEncryption: true });
  
  const helveticaFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const helveticaBoldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  
  // Try fillable fields first if present
  try {
    const form = pdfDoc.getForm();
    if (form) {
      const fields = form.getFields();
      for (const field of fields) {
        const fieldName = field.getName();
        if (admissionData[fieldName] != null) {
          try {
            const textField = form.getTextField(fieldName);
            let val = admissionData[fieldName];
            if (typeof val === 'string' && /^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(val)) {
              val = formatDateToDDMMYYYY(val);
            }
            textField.setText(String(val));
          } catch (e) {
            // Field might not be a text field, continue
          }
        }
      }
    }
  } catch (e) {
    // Non-fillable/flat PDF — coordinate overlay will handle it
  }

  const pages = pdfDoc.getPages();
  
  for (const mapping of mappings) {
    if (mapping.page_number <= 0 || mapping.page_number > pages.length) continue;
    
    const page = pages[mapping.page_number - 1];
    const { width, height } = page.getSize();
    
    let x = (mapping.x_percent / 100) * width;
    let y = height - ((mapping.y_percent / 100) * height); // PDF-lib y-axis is from bottom
    
    const fontSize = mapping.font_size || 12;
    const font = (mapping.font_weight === 'normal') ? helveticaFont : helveticaBoldFont;
    
    const fieldKey = mapping.master_field_name;
    let rawVal = admissionData[fieldKey];
    if (rawVal == null) {
      const lowerKey = String(fieldKey).toLowerCase();
      rawVal = admissionData[lowerKey];
      if (rawVal == null) {
        rawVal = admissionData[lowerKey.replace(/[\s-_]/g, '')];
      }
    }

    // Synonym & Semantic Fallbacks
    if (rawVal == null || rawVal === '') {
      if (/^(hospital_id|empanelment_id|tpa_hospital_id|tpa_id|hospital_code)$/i.test(fieldKey)) {
        rawVal = admissionData.empanelment_id || admissionData.hospital_id || admissionData.tpa_hospital_id || admissionData.tpa_id || admissionData.hospital_code || '';
      } else if (/^(rohini_id|hospital_rohini_id|rohini_code)$/i.test(fieldKey)) {
        rawVal = admissionData.rohini_id || admissionData.hospital_rohini_id || '';
      } else if (/^(address|patient_address|pat_address|current_address)$/i.test(fieldKey)) {
        rawVal = admissionData.address || admissionData.patient_address || admissionData.current_address;
      } else if (/^(occupation|patient_occupation|pat_occupation|job_occupation)$/i.test(fieldKey)) {
        rawVal = admissionData.occupation || admissionData.patient_occupation || admissionData.pat_occupation;
      } else if (/^(gpla|gpla_status|maternity_gpla)$/i.test(fieldKey)) {
        rawVal = admissionData.gpla || (admissionData.mat_g ? `G:${admissionData.mat_g} P:${admissionData.mat_p || 0} L:${admissionData.mat_l || 0} A:${admissionData.mat_a || 0}` : '');
      } else if (/^(delivery_date|expected_delivery_date|lmp_date|date_of_delivery)$/i.test(fieldKey)) {
        rawVal = admissionData.delivery_date || admissionData.expected_delivery_date || admissionData.lmp_date;
      } else if (/^(is_maternity|maternity_case|maternity_status)$/i.test(fieldKey)) {
        rawVal = admissionData.is_maternity || (admissionData.mat_g ? 'Yes' : 'No');
      } else if (/^(doctor_name|treating_doctor)$/i.test(fieldKey)) {
        rawVal = admissionData.doctor_name || admissionData.treating_doctor;
      } else if (/^(doctor_qualification|doctor_qual)$/i.test(fieldKey)) {
        rawVal = admissionData.doctor_qualification || admissionData.doctor_qual;
      } else if (/^(doctor_reg_no|doctor_reg|registration_number)$/i.test(fieldKey)) {
        rawVal = admissionData.doctor_reg_no || admissionData.registration_number;
      } else if (/^(patient_name|pat_name|full_name|patient_full_name|name)$/i.test(fieldKey)) {
        rawVal = admissionData.patient_name || admissionData.pat_name || admissionData.full_name || `${admissionData.first_name || ''} ${admissionData.last_name || ''}`.trim();
      } else if (/^(declaration_patient_name|patient_signature_name)$/i.test(fieldKey)) {
        rawVal = admissionData.declaration_patient_name || admissionData.patient_name || admissionData.full_name;
      } else if (/^(declaration_doctor_name|hospital_doctor_signature)$/i.test(fieldKey)) {
        rawVal = admissionData.declaration_doctor_name || admissionData.doctor_name;
      }
    }
          
    let text = rawVal != null ? String(rawVal).trim() : '';
    if (!text) continue;

    // Strict Date Formatting: If value is an ISO date string or field name is a date, format to DD/MM/YYYY
    if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(text) || /(date|dob)/i.test(fieldKey)) {
      text = formatDateToDDMMYYYY(text);
    }
    if (!text) continue;

    // Check if value indicates a checkmark
    const isTickValue = text === '✓' || text === '✔' || text === 'true' || text === 'TRUE';
    const isCheckboxMapping = mapping.field_type === 'checkbox';

    // Smart Checkbox & Alignment Placement for Standard Part-C / IRDAI Templates
    const isPartCTpl = /partc|generic|indusind|ericson|akna|health assist/i.test(templatePath) ||
                       (templatePath && templatePath.includes('Generic_PartC_Revised_PreAuth_Tpl'));
    if (isPartCTpl) {
      if (fieldKey === 'gender' && mapping.page_number === 1) {
        const g = String(rawVal).toLowerCase();
        let cx = (36.8 / 100) * width; // Male
        if (g.includes('fem')) {
          cx = (48.0 / 100) * width;
        } else if (g.includes('third')) {
          cx = (61.6 / 100) * width;
        }
        const cy = height - ((38.0 / 100) * height);
        drawCheckmark(page, cx, cy, 9);
        continue;
      } else if (fieldKey === 'other_insurance' && mapping.page_number === 1) {
        const isYes = String(rawVal) === '1' || String(rawVal).toLowerCase() === 'yes';
        const cx = isYes ? (60.8 / 100) * width : (72.2 / 100) * width;
        const cy = height - ((51.8 / 100) * height);
        drawCheckmark(page, cx, cy, 9);
        continue;
      } else if (fieldKey === 'family_physician' && mapping.page_number === 1) {
        const isYes = String(rawVal) === '1' || String(rawVal).toLowerCase() === 'yes';
        const cx = isYes ? (48.6 / 100) * width : (68.2 / 100) * width;
        const cy = height - ((59.5 / 100) * height);
        drawCheckmark(page, cx, cy, 9);
        continue;
      } else if ((fieldKey === 'address' || fieldKey === 'patient_address' || fieldKey === 'current_address') && mapping.page_number === 1) {
        const addr = String(rawVal).trim();
        if (addr.length > 55) {
          let splitIdx = addr.lastIndexOf(' ', 55);
          if (splitIdx === -1) splitIdx = 55;
          const l1 = addr.substring(0, splitIdx).trim();
          const l2 = addr.substring(splitIdx).trim();
          const y1 = height - ((68.5 / 100) * height) + 1.5;
          const y2 = height - ((70.0 / 100) * height) + 1.5;
          page.drawText(l1, { x: (46.5 / 100) * width, y: y1, size: 8.5, font, color: rgb(0.05, 0.05, 0.05) });
          page.drawText(l2, { x: (46.5 / 100) * width, y: y2, size: 8.5, font, color: rgb(0.05, 0.05, 0.05) });
          continue;
        }
      } else if (fieldKey === 'admission_type' && mapping.page_number === 2) {
        const admType = String(rawVal).toLowerCase();
        const cx = admType.includes('emerg') ? (72.1 / 100) * width : (84.5 / 100) * width;
        const cy = height - ((80.0 / 100) * height);
        drawCheckmark(page, cx, cy, 9);
        continue;
      } else if (fieldKey === 'treatment_line' && mapping.page_number === 2) {
        const t = String(rawVal).toLowerCase();
        const cx = (56.4 / 100) * width;
        let cy = height - ((25.0 / 100) * height); // Medical Management
        if (t.includes('surg')) {
          cy = height - ((26.7 / 100) * height);
        } else if (t.includes('intens')) {
          cy = height - ((28.4 / 100) * height);
        } else if (t.includes('invest')) {
          cy = height - ((30.1 / 100) * height);
        } else if (t.includes('non')) {
          cy = height - ((31.8 / 100) * height);
        }
        drawCheckmark(page, cx, cy, 8.5);
        continue;
      } else if (fieldKey === 'is_rta' && mapping.page_number === 2) {
        const isYes = String(rawVal) === '1' || String(rawVal).toLowerCase() === 'yes';
        const cx = isYes ? (70.8 / 100) * width : (81.3 / 100) * width;
        const cy = height - ((55.2 / 100) * height);
        drawCheckmark(page, cx, cy, 9);
        continue;
      } else if (fieldKey === 'reported_police' && mapping.page_number === 2) {
        const isYes = String(rawVal) === '1' || String(rawVal).toLowerCase() === 'yes';
        const cx = isYes ? (71.1 / 100) * width : (81.3 / 100) * width;
        const cy = height - ((58.3 / 100) * height);
        drawCheckmark(page, cx, cy, 9);
        continue;
      } else if ((fieldKey === 'mat_g' || fieldKey === 'gpla') && mapping.page_number === 2) {
        if (admissionData.mat_g != null && String(admissionData.mat_g).trim() !== '') {
          const cy = height - ((66.4 / 100) * height) - 4;
          page.drawText(String(admissionData.mat_g), { x: (52.3 / 100) * width - 3, y: cy, size: 10, font: helveticaBoldFont, color: rgb(0.05, 0.05, 0.05) });
          page.drawText(String(admissionData.mat_p || '0'), { x: (61.6 / 100) * width - 3, y: cy, size: 10, font: helveticaBoldFont, color: rgb(0.05, 0.05, 0.05) });
          page.drawText(String(admissionData.mat_l || '0'), { x: (71.6 / 100) * width - 3, y: cy, size: 10, font: helveticaBoldFont, color: rgb(0.05, 0.05, 0.05) });
          page.drawText(String(admissionData.mat_a || '0'), { x: (81.9 / 100) * width - 3, y: cy, size: 10, font: helveticaBoldFont, color: rgb(0.05, 0.05, 0.05) });
          continue;
        }
      }
    }

    // Generic Checkbox Handling: If mapped as checkbox or value is a tick mark, draw vector checkmark
    if (isCheckboxMapping || isTickValue) {
      drawCheckmark(page, x, y, fontSize || 9);
      continue;
    }

    // Sanitize non-WinAnsi Unicode characters to avoid pdf-lib encoding crash
    text = text.replace(/[\u2713\u2714\u221A\u25A0\u2022]/g, '');
    if (!text.trim()) continue;

    let drawFontSize = fontSize;
    if (fieldKey === 'illness_name' || fieldKey === 'provisional_diagnosis' || fieldKey === 'diagnosis') {
      if (text.length > 45) {
        drawFontSize = 8.5;
      }
    }

    const textWidth = font.widthOfTextAtSize(text, drawFontSize);
    
    // Alignment adjustment
    if (mapping.alignment === 'center') {
      x = x - (textWidth / 2);
    } else if (mapping.alignment === 'right') {
      x = x - textWidth;
    }
    
    // Baseline calculation: Part-C calibrated baseline sits cleanly on dotted lines
    const baselineY = isPartCTpl ? (y + 1.5) : (y - drawFontSize + 2);

    page.drawText(text, {
      x,
      y: baselineY,
      size: drawFontSize,
      font,
      color: rgb(0.05, 0.05, 0.05)
    });
  }

  // Extra Part-C Declarations on Page 4 if present
  const isPartCTpl = /partc|generic|indusind|ericson|akna|health assist/i.test(templatePath) ||
                     (templatePath && templatePath.includes('Generic_PartC_Revised_PreAuth_Tpl'));
  if (isPartCTpl && pages.length >= 4) {
    const p4 = pages[3];
    const { width: w4, height: h4 } = p4.getSize();
    const getY4 = (pct) => h4 - ((pct / 100) * h4) + 1.5;
    const getX4 = (pct) => (pct / 100) * w4;
    const declDate = admissionData.declaration_date || formatDateToDDMMYYYY(admissionData.admission_date);
    const declTime = admissionData.declaration_time || admissionData.admission_time || '';
    if (declDate) {
      p4.drawText(declDate, { x: getX4(21.5), y: getY4(39.5), size: 10, font: helveticaFont, color: rgb(0.05, 0.05, 0.05) });
      p4.drawText(declDate, { x: getX4(16.0), y: getY4(90.5), size: 10, font: helveticaFont, color: rgb(0.05, 0.05, 0.05) });
    }
    if (declTime) {
      p4.drawText(declTime, { x: getX4(57.5), y: getY4(39.5), size: 10, font: helveticaFont, color: rgb(0.05, 0.05, 0.05) });
      p4.drawText(declTime, { x: getX4(29.5), y: getY4(90.5), size: 10, font: helveticaFont, color: rgb(0.05, 0.05, 0.05) });
    }
  }
  
  const destDir = path.dirname(outputPath);
  if (!fs.existsSync(destDir)) {
    fs.mkdirSync(destDir, { recursive: true });
  }

  const pdfBytes = await pdfDoc.save();
  fs.writeFileSync(outputPath, pdfBytes);
  return outputPath;
};

/**
 * Generates a clean, professional Pre-Authorization Request PDF if no custom insurer template is mapped.
 */
const generateFallbackPDF = async (admissionData, outputPath) => {
  const pdfDoc = await PDFDocument.create();
  let page = pdfDoc.addPage([595.28, 841.89]); // A4 Size
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  
  const { width, height } = page.getSize();
  let y = height - 40;

  function checkPageBreak(needed = 30) {
    if (y < needed + 40) {
      page = pdfDoc.addPage([595.28, 841.89]);
      y = height - 40;
    }
  }

  // Header Banner
  page.drawRectangle({
    x: 40,
    y: y - 25,
    width: width - 80,
    height: 35,
    color: rgb(0.12, 0.28, 0.53)
  });
  page.drawText('REQUEST FOR CASHLESS HOSPITALISATION PRE-AUTHORIZATION', {
    x: 55,
    y: y - 12,
    size: 13,
    font: boldFont,
    color: rgb(1, 1, 1)
  });
  y -= 45;

  // Hospital Info Row
  const hospName = admissionData.hospital_name || 'HOSPITAL TPA DESK';
  const rohini = admissionData.rohini_id || 'ROHINI ID: NA';
  page.drawText(`${hospName} | ${rohini}`, { x: 40, y, size: 10, font: boldFont, color: rgb(0.2, 0.2, 0.2) });
  y -= 20;

  function renderSectionHeader(title) {
    checkPageBreak(40);
    page.drawRectangle({ x: 40, y: y - 4, width: width - 80, height: 18, color: rgb(0.92, 0.94, 0.97) });
    page.drawText(title.toUpperCase(), { x: 45, y, size: 10, font: boldFont, color: rgb(0.1, 0.2, 0.4) });
    y -= 22;
  }

  function renderRow(col1Label, col1Val, col2Label, col2Val) {
    checkPageBreak(25);
    page.drawText(`${col1Label}:`, { x: 45, y, size: 9, font: boldFont, color: rgb(0.3, 0.3, 0.3) });
    page.drawText(String(col1Val || '-'), { x: 160, y, size: 9, font, color: rgb(0, 0, 0) });

    if (col2Label) {
      page.drawText(`${col2Label}:`, { x: 310, y, size: 9, font: boldFont, color: rgb(0.3, 0.3, 0.3) });
      page.drawText(String(col2Val || '-'), { x: 420, y, size: 9, font, color: rgb(0, 0, 0) });
    }
    y -= 16;
  }

  function formatDateToDDMMYYYY(val) {
    if (val == null) return '-';
    const str = String(val).trim();
    if (!str || str === 'NA' || str === 'null') return '-';
    const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (isoMatch) {
      const y = isoMatch[1];
      const m = isoMatch[2].padStart(2, '0');
      const d = isoMatch[3].padStart(2, '0');
      return `${d}/${m}/${y}`;
    }
    return str;
  }

  // 1. Patient & Insurance Details
  renderSectionHeader('1. Patient & Policy Identification');
  renderRow('UHID', admissionData.uhid, 'IPD Number', admissionData.ipd_number);
  renderRow('Patient Name', `${admissionData.first_name || ''} ${admissionData.last_name || ''}`.trim(), 'Gender / Age', `${admissionData.gender || '-'} / ${admissionData.age_years || 0} Yrs`);
  renderRow('Date of Birth', formatDateToDDMMYYYY(admissionData.dob), 'Contact Number', admissionData.contact);
  renderRow('Attendant Name', admissionData.attendant_name, 'Attendant Contact', admissionData.attendant_contact);
  renderRow('Insurer / TPA', admissionData.insurer_name, 'Policy Number', admissionData.policy_number);
  renderRow('Insured Card ID', admissionData.insured_card_id, 'Corporate / Emp ID', `${admissionData.corporate_name || '-'} / ${admissionData.employee_id || '-'}`);
  y -= 8;

  // 2. Admission Details
  renderSectionHeader('2. Admission Information');
  renderRow('Date of Admission', formatDateToDDMMYYYY(admissionData.admission_date), 'Time of Admission', admissionData.admission_time);
  renderRow('Admission Type', admissionData.admission_type, 'Expected Stay', `${admissionData.expected_days || 1} Days`);
  renderRow('Room Category', admissionData.room_type, 'Treating Doctor', admissionData.doctor_name);
  renderRow('Doctor Qualification', admissionData.doctor_qualification, 'Doctor Reg. No.', admissionData.doctor_reg_no);
  y -= 8;

  // 3. Clinical & Medical Details
  renderSectionHeader('3. Clinical Details & Proposed Treatment');
  renderRow('Name of Illness', admissionData.illness_name, 'Duration of Illness', `${admissionData.duration_days || '-'} Days`);
  renderRow('Provisional Diagnosis', admissionData.diagnosis, 'ICD-10 Code', admissionData.icd10_code);
  renderRow('First Consult Date', formatDateToDDMMYYYY(admissionData.first_consult_date), 'Line of Treatment', admissionData.treatment_line);
  if (admissionData.treatment_line === 'Surgical Management') {
    renderRow('Surgery Name', admissionData.surgery_name, 'ICD-PCS Code', admissionData.icd_pcs_code);
  }
  if (admissionData.invest_details || admissionData.drug_route) {
    renderRow('Investigation Details', admissionData.invest_details, 'Drug Route', admissionData.drug_route);
  }
  y -= 8;

  // 4. Expected Costs Breakdown
  renderSectionHeader('4. Expected Cost Breakdown (INR)');
  renderRow('Room Rent + Nursing', `Rs. ${admissionData.room_rent || 0}`, 'ICU Charges', `Rs. ${admissionData.icu_charges || 0}`);
  renderRow('Investigation / Diagnostics', `Rs. ${admissionData.investigation || 0}`, 'OT Charges', `Rs. ${admissionData.ot_charges || 0}`);
  renderRow('Professional / Surgeon Fees', `Rs. ${admissionData.professional_fees || 0}`, 'Medicines & Implants', `Rs. ${admissionData.medicines || 0}`);
  renderRow('Other Hospital Expenses', `Rs. ${admissionData.other_expenses || 0}`, 'Package Charges', `Rs. ${admissionData.package_charges || 0}`);
  
  // Total Cost Highlight Box
  checkPageBreak(30);
  page.drawRectangle({ x: 40, y: y - 6, width: width - 80, height: 22, color: rgb(0.85, 0.92, 0.85) });
  page.drawText(`TOTAL EXPECTED EXPENSES: Rs. ${admissionData.total_cost || 0}`, {
    x: 45, y: y + 2, size: 10, font: boldFont, color: rgb(0.08, 0.45, 0.15)
  });
  y -= 30;

  // 5. Declaration & Signature
  renderSectionHeader('5. Hospital & Doctor Declaration');
  page.drawText('We confirm that the information provided above is true and accurate to the best of our medical records.', {
    x: 45, y, size: 8, font, color: rgb(0.3, 0.3, 0.3)
  });
  y -= 40;

  page.drawText('_______________________________', { x: 45, y, size: 9, font });
  page.drawText('_______________________________', { x: 340, y, size: 9, font });
  y -= 14;
  page.drawText('Treating Doctor Signature & Seal', { x: 45, y, size: 8, font: boldFont });
  page.drawText('Hospital TPA Desk Authorized Signatory', { x: 340, y, size: 8, font: boldFont });

  const destDir = path.dirname(outputPath);
  if (!fs.existsSync(destDir)) {
    fs.mkdirSync(destDir, { recursive: true });
  }

  const pdfBytes = await pdfDoc.save();
  fs.writeFileSync(outputPath, pdfBytes);
  return outputPath;
};

module.exports = { generatePreAuth, generateFallbackPDF };
