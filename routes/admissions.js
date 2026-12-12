const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const db = require('../database/db');
const { requireAuth } = require('../middleware/auth');
const { auditMiddleware } = require('../middleware/audit');
const { ensurePatientFolders, getPatientPath } = require('../services/fileStorage');
const { checkDuplicates } = require('../services/duplicateCheck');
const { getWorkflowStatus } = require('../middleware/workflowGuard');

router.use(requireAuth, auditMiddleware);

function parseAndNormalizeDate(inputStr) {
  if (!inputStr || typeof inputStr !== 'string') return inputStr || '';
  const str = inputStr.trim();
  if (!str || str === 'NA' || str === 'null') return '';

  let year, month, day;

  // Case 1: DD/MM/YYYY or DD-MM-YYYY
  const ddmmyyyyMatch = str.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  if (ddmmyyyyMatch) {
    day = parseInt(ddmmyyyyMatch[1], 10);
    month = parseInt(ddmmyyyyMatch[2], 10);
    year = parseInt(ddmmyyyyMatch[3], 10);
  } else {
    // Case 2: YYYY-MM-DD or YYYY/MM/DD
    const isoMatch = str.match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})/);
    if (isoMatch) {
      year = parseInt(isoMatch[1], 10);
      month = parseInt(isoMatch[2], 10);
      day = parseInt(isoMatch[3], 10);
    } else {
      return str;
    }
  }

  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return str;
  const daysInMonth = new Date(year, month, 0).getDate();
  if (day > daysInMonth) return str;

  const yStr = String(year);
  const mStr = String(month).padStart(2, '0');
  const dStr = String(day).padStart(2, '0');

  return `${yStr}-${mStr}-${dStr}`;
}

/**
 * Normalizes input body so both camelCase form IDs and snake_case API fields work seamlessly.
 */
function normalizeAdmissionPayload(body) {
  const b = body || {};
  
  const rawAdmDate = b.admission_date || b.admDate || '';
  const normAdmDate = parseAndNormalizeDate(rawAdmDate);

  // Determine IPD year (from admission date or current calendar year)
  let ipdYear = parseInt(b.ipd_year || b.ipdYear);
  if (!ipdYear && normAdmDate) {
    const parts = normAdmDate.split('-');
    if (parts.length === 3) ipdYear = parseInt(parts[0]);
  }
  if (!ipdYear) ipdYear = new Date().getFullYear();

  // Age calculations
  let ageYears = b.age_years != null ? parseInt(b.age_years) : (b.patAgeYears != null ? parseInt(b.patAgeYears) : null);
  let ageMonths = b.age_months != null ? parseInt(b.age_months) : (b.patAgeMonths != null ? parseInt(b.patAgeMonths) : 0);

  return {
    is_planned_temp: b.isPlannedTemp === true || b.isPlannedTemp === 'true',
    // Insurer / Doctor
    insurer_id: b.insurer_id || b.insurerSelect || null,
    doctor_id: b.doctor_id || b.docSelect || null,
    
    // Patient Identification
    uhid: (b.uhid || b.patUhid || '').trim().toUpperCase(),
    ipd_number: (b.ipd_number || b.patIpdNumber || '').trim().toUpperCase(),
    ipd_year: ipdYear,
    attendant_name: (b.attendant_name || b.patAttendantName || '').trim(),
    attendant_contact: (b.attendant_contact || b.patAttendantContact || '').trim(),
    
    // Patient Details
    patient_first_name: (b.patient_first_name || b.first_name || b.patFirstName || '').trim(),
    patient_middle_name: (b.patient_middle_name || b.middle_name || b.patMiddleName || '').trim(),
    patient_last_name: (b.patient_last_name || b.last_name || b.patLastName || '').trim(),
    gender: b.gender || b.patGender || '',
    dob: parseAndNormalizeDate(b.dob || b.patDob || ''),
    age_years: isNaN(ageYears) ? null : ageYears,
    age_months: isNaN(ageMonths) ? 0 : ageMonths,
    contact: (b.contact || b.patContact || '').trim(),
    insured_card_id: (b.insured_card_id || b.patInsuredId || b.patInsuredCardId || '').trim(),
    policy_number: (b.policy_number || b.patPolicyNo || b.patPolicyNumber || '').trim(),
    corporate_name: (b.corporate_name || b.patCorporateName || '').trim(),
    employee_id: (b.employee_id || b.patEmpId || b.patEmployeeId || '').trim(),
    other_insurance: (b.other_insurance === 'Yes' || b.other_insurance === true || b.other_insurance === 1 || b.patOtherIns === 'Yes' || b.patOtherMediclaim === 'Yes') ? 1 : 0,
    other_insurance_details: (b.other_insurance_details || b.patOtherInsDetails || b.patOtherMediclaimDetails || '').trim(),
    family_physician: (b.family_physician === 'Yes' || b.family_physician === true || b.family_physician === 1 || b.patFamPhysician === 'Yes' || b.patFamilyPhysician === 'Yes') ? 1 : 0,
    family_physician_details: (b.family_physician_details || b.patFamPhysicianDetails || b.patFamilyPhysicianDetails || '').trim(),
    address: (b.address || b.patAddress || b.patient_address || '').trim(),
    occupation: (b.occupation || b.patOccupation || b.patient_occupation || '').trim(),
    
    // Claim details
    claim_number: (b.claim_number || b.clmNumber || '').trim(),
    tpa_code: (b.tpa_code || '').trim(),
    insurer_code: (b.insurer_code || '').trim(),

    // Clinical Details
    illness_name: (b.illness_name || b.clinIllness || b.cliIllnessName || '').trim(),
    presenting_complaints: (b.presenting_complaints || b.clinComplaints || b.cliComplaints || '').trim(),
    diagnosis: (b.diagnosis || b.clinDiagnosis || b.cliDiagnosis || '').trim(),
    duration_days: parseInt(b.duration_days || b.clinDuration || b.cliDurationDays) || null,
    first_consult_date: parseAndNormalizeDate(b.first_consult_date || b.clinFirstConsult || b.cliFirstConsultDate || ''),
    past_history: (b.past_history || b.clinPastHistory || b.cliPastHistory || '').trim(),
    icd10_code: (b.icd10_code || b.clinIcdCode || b.cliIcd10 || '').trim().toUpperCase(),
    treatment_line: b.treatment_line || b.clinTreatmentLine || b.cliTreatmentLine || '',
    invest_details: (b.invest_details || b.clinInvestDetails || b.cliDetails || '').trim(),
    drug_route: (b.drug_route || b.clinDrugRoute || b.cliRoute || '').trim(),
    surgery_name: (b.surgery_name || b.clinSurgeryName || b.clinSurgeryDetails || b.cliSurgeryName || '').trim(),
    icd_pcs_code: (b.icd_pcs_code || b.clinIcdPcs || b.cliIcdPcs || '').trim().toUpperCase(),
    other_treatment_details: (b.other_treatment_details || b.clinOtherTreatments || b.cliOtherTreatments || '').trim(),

    // Injury / Maternity
    injury_occurred: (b.injury_occurred || b.injOccur || '').trim(),
    is_rta: (b.is_rta === 'Yes' || b.is_rta === 1 || b.injRta === 'Yes') ? 1 : 0,
    injury_date: parseAndNormalizeDate(b.injury_date || b.injDate || ''),
    reported_police: (b.reported_police === 'Yes' || b.reported_police === 1 || b.injPolice === 'Yes') ? 1 : 0,
    fir_number: (b.fir_number || b.injFirNo || '').trim(),
    substance_abuse: (b.substance_abuse === 'Yes' || b.substance_abuse === 1 || b.injAbuse === 'Yes') ? 1 : 0,
    test_conducted: (b.test_conducted === 'Yes' || b.test_conducted === 1 || b.injTest === 'Yes') ? 1 : 0,
    is_maternity: (b.is_maternity === 'Yes' || b.is_maternity === 1 || b.is_maternity === true || b.matIsMaternity === 'Yes') ? 1 : 0,
    mat_g: (b.is_maternity === 'No' || b.matIsMaternity === 'No') ? '' : (b.mat_g || b.matG || '').trim(),
    mat_p: (b.is_maternity === 'No' || b.matIsMaternity === 'No') ? '' : (b.mat_p || b.matP || '').trim(),
    mat_l: (b.is_maternity === 'No' || b.matIsMaternity === 'No') ? '' : (b.mat_l || b.matL || '').trim(),
    mat_a: (b.is_maternity === 'No' || b.matIsMaternity === 'No') ? '' : (b.mat_a || b.matA || '').trim(),
    expected_delivery_date: (b.is_maternity === 'No' || b.matIsMaternity === 'No') ? null : parseAndNormalizeDate(b.expected_delivery_date || b.matEdd || b.matDeliveryDate || ''),

    // Admission Details
    admission_date: parseAndNormalizeDate(b.admission_date || b.admDate || ''),
    admission_time: b.admission_time || b.admTime || '',
    admission_type: b.admission_type || b.admType || '',
    expected_days: parseInt(b.expected_days || b.admDays) || null,
    room_type: (b.room_type || b.admRoomType || '').trim(),

    // Expected Costs
    room_rent: Math.max(0, parseFloat(b.room_rent || b.costRoom) || 0),
    investigation: Math.max(0, parseFloat(b.investigation || b.costInvest) || 0),
    icu_charges: Math.max(0, parseFloat(b.icu_charges || b.costIcu) || 0),
    ot_charges: Math.max(0, parseFloat(b.ot_charges || b.costOt) || 0),
    professional_fees: Math.max(0, parseFloat(b.professional_fees || b.costProf) || 0),
    medicines: Math.max(0, parseFloat(b.medicines || b.costMeds) || 0),
    other_expenses: Math.max(0, parseFloat(b.other_expenses || b.costOther) || 0),
    package_charges: Math.max(0, parseFloat(b.package_charges || b.costPackage) || 0),

    // Chronic Illness
    diabetes_since: b.diabetes_since || b.histDiabetes || null,
    heart_disease_since: b.heart_disease_since || b.histHeart || null,
    hypertension_since: b.hypertension_since || b.histHyperT || null,
    hyperlipidemia_since: b.hyperlipidemia_since || b.histHyperL || null,
    osteoarthritis_since: b.osteoarthritis_since || b.histOsteo || null,
    asthma_since: b.asthma_since || b.histAsthma || null,
    cancer_since: b.cancer_since || b.histCancer || null,
    substance_abuse_since: b.substance_abuse_since || b.histAbuse || null,
    hiv_since: b.hiv_since || b.histHiv || null,
    other_ailment_details: (b.other_ailment_details || b.histOther || '').trim()
  };
}

/**
 * Server-side validation engine. Returns { valid: boolean, errors: { [fieldId]: string } }
 */
function validateAdmissionData(p, isUpdate = false, existingAdmissionId = null) {
  const errors = {};
  const todayStr = new Date().toISOString().split('T')[0];

  // 1. Mandatory Core Identification
  if (!p.insurer_id) errors.insurerSelect = 'Please select an Insurance Company or TPA';
  if (!p.uhid) errors.patUhid = 'UHID is required';
  if (!p.ipd_number && !p.is_planned_temp) errors.patIpdNumber = 'IPD Number is required';
  if (!p.attendant_name) errors.patAttendantName = 'Attendant Name is required';
  if (!p.attendant_contact) {
    errors.patAttendantContact = 'Attendant Contact is required';
  } else if (!/^[0-9]{10}$/.test(p.attendant_contact)) {
    errors.patAttendantContact = 'Attendant Contact Number must be exactly 10 digits';
  }

  // 2. Patient Details
  if (!p.patient_first_name) {
    errors.patFirstName = 'Patient First Name is required';
  } else if (!/^[a-zA-Z\s]+$/.test(p.patient_first_name)) {
    errors.patFirstName = 'Patient First Name can contain alphabets and spaces only';
  }

  if (p.patient_last_name && !/^[a-zA-Z\\s]+$/.test(p.patient_last_name)) {
    errors.patLastName = 'Patient Surname / Last Name can contain alphabets and spaces only';
  }

  if (p.patient_middle_name && !/^[a-zA-Z\s]+$/.test(p.patient_middle_name)) {
    errors.patMiddleName = 'Patient Middle Name can contain alphabets and spaces only';
  }

  if (!['Male', 'Female', 'Other'].includes(p.gender)) errors.patGender = 'Please select a valid Gender (Male, Female, or Other)';
  
  if (!p.dob) {
    errors.patDob = 'Date of Birth is required';
  } else if (p.dob > todayStr) {
    errors.patDob = 'Date of Birth cannot be in the future';
  }

  if (p.age_years == null || p.age_years < 0) errors.patAgeYears = 'Valid Age (Years) is required';

  if (!p.contact) {
    errors.patContact = 'Patient Contact Number is required';
  } else if (!/^[0-9]{10}$/.test(p.contact)) {
    errors.patContact = 'Patient Contact Number must be exactly 10 digits';
  }

  if (!p.insured_card_id) errors.patInsuredId = 'Insured Card ID Number is required';
  if (!p.policy_number) errors.patPolicyNo = 'Policy Number / Corporate Name is required';

  if (p.other_insurance === 1 && (!p.other_insurance_details || p.other_insurance_details === 'NA')) {
    errors.patOtherInsDetails = 'Please provide details of other health insurance';
  }

  if (p.family_physician === 1 && (!p.family_physician_details || p.family_physician_details === 'NA')) {
    errors.patFamPhysicianDetails = 'Please provide Name & Contact of Family Physician';
  }

  // 3. Treating Doctor
  if (!p.doctor_id) {
    errors.docSelect = 'Please select a Treating Doctor';
  } else {
    const doc = db.get("SELECT doctor_id FROM doctors WHERE doctor_id = ? AND is_active = 1", p.doctor_id);
    if (!doc) errors.docSelect = 'Selected doctor is invalid or inactive';
  }

  // 4. Clinical Details
  if (!p.illness_name) errors.clinIllness = 'Name of Illness / Disease is required';
  if (!p.diagnosis) errors.clinDiagnosis = 'Provisional Diagnosis is required';
  if (!p.duration_days || p.duration_days <= 0) errors.clinDuration = 'Duration of Ailment must be greater than 0 days';

  if (!p.first_consult_date) {
    errors.clinFirstConsult = 'Date of First Consultation is required';
  } else if (p.admission_date && p.first_consult_date > p.admission_date) {
    errors.clinFirstConsult = 'First Consultation Date cannot be after the Admission Date';
  }

  // if (!p.icd10_code) errors.clinIcdCode = 'ICD-10 Code is required';
  
  const validTreatments = ['Medical Management', 'Surgical Management', 'Intensive Care', 'Investigation', 'Non allopathic treatment', 'Naturopathy', 'AYUSH', 'Other'];
  if (!validTreatments.includes(p.treatment_line)) errors.clinTreatmentLine = 'Please select a valid Proposed Line of Treatment';

  if ((p.treatment_line === 'Medical Management' || p.treatment_line === 'Investigation') && !p.invest_details && !p.drug_route) {
    // Recommended info for TPA
  }
  if (p.treatment_line === 'Surgical Management' && !p.surgery_name) {
    errors.clinSurgeryDetails = 'Surgery Name & Code required for surgical treatment';
  }

  // 5. Injury / Accident / Maternity
  if (p.reported_police === 1 && !p.fir_number) {
    errors.injFirNo = 'FIR Number is required when reported to police';
  }
  if (p.injury_date && p.admission_date && p.injury_date > p.admission_date) {
    errors.injDate = 'Date of Injury cannot be after Admission Date';
  }

  // 6. Admission Details
  if (!p.admission_date) {
    errors.admDate = 'Date of Admission is required';
  } else {
    const minAllowed = new Date();
    minAllowed.setDate(minAllowed.getDate() - 7);
    const minAllowedStr = minAllowed.toISOString().split('T')[0];
    if (p.admission_date < minAllowedStr) {
      errors.admDate = 'Admission Date cannot be more than 7 days in the past';
    }
  }
  if (!p.admission_time) errors.admTime = 'Time of Admission is required';
  if (!['Emergency', 'Planned'].includes(p.admission_type)) errors.admType = 'Please select Admission Type (Emergency or Planned)';
  if (!p.expected_days || p.expected_days < 1) errors.admDays = 'Expected Stay must be at least 1 day';
  if (!p.room_type) errors.admRoomType = 'Room Type is required';

  // 7. Uniqueness / Collision check
  const ipdYear = p.ipd_year || (p.admission_date ? new Date(p.admission_date).getFullYear() : new Date().getFullYear());
  if (!isUpdate) {
    const existingIpd = db.get("SELECT admission_id FROM admissions WHERE ipd_number = ? AND ipd_year = ?", p.ipd_number, ipdYear);
    if (existingIpd) {
      errors.patIpdNumber = `IPD Number "${p.ipd_number}" is already used for year ${ipdYear}`;
    }
  } else if (existingAdmissionId) {
    const existingIpd = db.get("SELECT admission_id FROM admissions WHERE ipd_number = ? AND ipd_year = ? AND admission_id != ?", p.ipd_number, ipdYear, existingAdmissionId);
    if (existingIpd) {
      errors.patIpdNumber = `IPD Number "${p.ipd_number}" is already used by another admission in year ${ipdYear}`;
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors
  };
}

// ---------------------------------------------------------------------------
// ENDPOINTS
// ---------------------------------------------------------------------------

// 0. Patient Lookup by UHID (Auto-fills returning patient details while keeping new IPD blank)
router.get('/patient-lookup', (req, res) => {
  const rawUhid = (req.query.uhid || '').trim();
  if (!rawUhid) {
    return res.status(400).json({ success: false, error: 'UHID_REQUIRED', message: 'UHID is required' });
  }

  const patient = db.get("SELECT * FROM patients WHERE uhid = ? COLLATE NOCASE", rawUhid);
  if (!patient) {
    return res.json({ success: true, found: false, message: 'No existing patient found with this UHID' });
  }

  // Fetch the most recent admission history (chronic illness, clinical details, past history, doctor, insurer)
  const lastAdmission = db.get(`
    SELECT a.admission_id, a.admission_date, a.ipd_number, a.ipd_year, a.doctor_id, a.insurer_id,
           chr.diabetes_since, chr.heart_disease_since, chr.hypertension_since,
           chr.hyperlipidemia_since, chr.osteoarthritis_since, chr.asthma_since,
           chr.cancer_since, chr.substance_abuse_since, chr.hiv_since, chr.other_ailment_details,
           cl.past_history
    FROM admissions a
    LEFT JOIN chronic_illness chr ON chr.admission_id = a.admission_id
    LEFT JOIN clinical_details cl ON cl.admission_id = a.admission_id
    WHERE a.patient_id = ?
    ORDER BY a.admission_date DESC, a.ipd_year DESC LIMIT 1
  `, patient.patient_id);

  res.json({
    success: true,
    found: true,
    data: {
      patient,
      lastAdmission: lastAdmission || null
    }
  });
});

// 1. Duplicate check endpoint
router.get('/duplicate-check', (req, res) => {
  const duplicates = checkDuplicates(req.query);
  res.json({ success: true, data: duplicates });
});

// 2. Create Admission
router.post('/', (req, res) => {
  try {
    const p = normalizeAdmissionPayload(req.body);
    const validation = validateAdmissionData(p, false);

    if (!validation.valid) {
      return res.status(422).json({
        success: false,
        error: 'VALIDATION_ERROR',
        message: 'Please complete all required and valid fields',
        fields: validation.errors
      });
    }

    const admissionId = db.transaction(() => {
      // Find or create patient record by UHID
      let patient = db.get("SELECT patient_id FROM patients WHERE uhid = ?", p.uhid);
      let patientId = patient ? patient.patient_id : uuidv4();

      if (!patient) {
        db.run(`
          INSERT INTO patients (
            patient_id, uhid, first_name, middle_name, last_name, gender, dob, 
            age_years, age_months, contact, attendant_name, attendant_contact, 
            insured_card_id, policy_number, corporate_name, employee_id, 
            other_insurance, other_insurance_details, family_physician, family_physician_details,
            address, occupation, created_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, patientId, p.uhid, p.patient_first_name, p.patient_middle_name, p.patient_last_name, p.gender, p.dob,
           p.age_years, p.age_months, p.contact, p.attendant_name, p.attendant_contact,
           p.insured_card_id, p.policy_number, p.corporate_name, p.employee_id,
           p.other_insurance, p.other_insurance_details, p.family_physician, p.family_physician_details,
           p.address, p.occupation, req.session.userId);
      } else {
        // Update existing patient details
        db.run(`
          UPDATE patients SET 
            first_name = ?, middle_name = ?, last_name = ?, gender = ?, dob = ?,
            age_years = ?, age_months = ?, contact = ?, attendant_name = ?, attendant_contact = ?,
            insured_card_id = ?, policy_number = ?, corporate_name = ?, employee_id = ?,
            other_insurance = ?, other_insurance_details = ?, family_physician = ?, family_physician_details = ?,
            address = ?, occupation = ?
          WHERE patient_id = ?
        `, p.patient_first_name, p.patient_middle_name, p.patient_last_name, p.gender, p.dob,
           p.age_years, p.age_months, p.contact, p.attendant_name, p.attendant_contact,
           p.insured_card_id, p.policy_number, p.corporate_name, p.employee_id,
           p.other_insurance, p.other_insurance_details, p.family_physician, p.family_physician_details,
           p.address, p.occupation, patientId);
      }

      // Create admission record
      const newAdmId = uuidv4();
      let finalIpdNumber = p.ipd_number;
      if (!finalIpdNumber && p.is_planned_temp) {
          finalIpdNumber = `TEM.IPD ${Math.floor(1000 + Math.random() * 9000)}`;
      }

      db.run(`
        INSERT INTO admissions (
          admission_id, patient_id, doctor_id, insurer_id, created_by, ipd_number, ipd_year,
          admission_date, admission_time, admission_type, expected_days, room_type, current_status, original_temp_ipd
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ADMITTED', ?)
      `, newAdmId, patientId, p.doctor_id, p.insurer_id, req.session.userId, finalIpdNumber, p.ipd_year,
         p.admission_date, p.admission_time, p.admission_type, p.expected_days, p.room_type, (!p.ipd_number && p.is_planned_temp) ? finalIpdNumber : null);

      // Create claim record
      db.run(`
        INSERT INTO claims (claim_id, admission_id, insurer_id, claim_number, tpa_code, insurer_code)
        VALUES (?, ?, ?, ?, ?, ?)
      `, uuidv4(), newAdmId, p.insurer_id, p.claim_number || null, p.tpa_code || null, p.insurer_code || null);

      // Create clinical details
      db.run(`
        INSERT INTO clinical_details (
          clinical_id, admission_id, illness_name, presenting_complaints, diagnosis, 
          duration_days, first_consult_date, past_history, icd10_code, treatment_line, 
          invest_details, drug_route, surgery_name, icd_pcs_code, other_treatment_details
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, uuidv4(), newAdmId, p.illness_name, p.presenting_complaints, p.diagnosis,
         p.duration_days, p.first_consult_date, p.past_history, p.icd10_code, p.treatment_line,
         p.invest_details, p.drug_route, p.surgery_name, p.icd_pcs_code, p.other_treatment_details);

      // Create injury details
      db.run(`
        INSERT INTO injury_details (
          injury_id, admission_id, injury_occurred, is_rta, injury_date, reported_police, 
          fir_number, substance_abuse, test_conducted, mat_g, mat_p, mat_l, mat_a, expected_delivery_date
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, uuidv4(), newAdmId, p.injury_occurred, p.is_rta, p.injury_date || null, p.reported_police,
         p.fir_number, p.substance_abuse, p.test_conducted, p.mat_g, p.mat_p, p.mat_l, p.mat_a, p.expected_delivery_date || null);

      // Calculate total cost automatically on server
      const totalCost = p.room_rent + p.investigation + p.icu_charges + p.ot_charges +
                        p.professional_fees + p.medicines + p.other_expenses + p.package_charges;

      db.run(`
        INSERT INTO expected_costs (
          cost_id, admission_id, room_rent, investigation, icu_charges, ot_charges, 
          professional_fees, medicines, other_expenses, package_charges, total_cost
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, uuidv4(), newAdmId, p.room_rent, p.investigation, p.icu_charges, p.ot_charges,
         p.professional_fees, p.medicines, p.other_expenses, p.package_charges, totalCost);

      // Create chronic illness
      db.run(`
        INSERT INTO chronic_illness (
          chronic_id, admission_id, diabetes_since, heart_disease_since, hypertension_since, 
          hyperlipidemia_since, osteoarthritis_since, asthma_since, cancer_since, 
          substance_abuse_since, hiv_since, other_ailment_details
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, uuidv4(), newAdmId, p.diabetes_since, p.heart_disease_since, p.hypertension_since,
         p.hyperlipidemia_since, p.osteoarthritis_since, p.asthma_since, p.cancer_since,
         p.substance_abuse_since, p.hiv_since, p.other_ailment_details);

      // Prepare file storage folders
      try {
        ensurePatientFolders(p.uhid, p.ipd_number, p.ipd_year);
      } catch (e) {
        console.warn('Storage folder init notice:', e.message);
      }

      return newAdmId;
    });

    req.audit('CREATE', 'Admission', admissionId, `Created admission ${p.ipd_number} for patient ${p.uhid}`);
      const dbIpd = db.get('SELECT ipd_number, ipd_year FROM admissions WHERE admission_id = ?', admissionId);
      
    // Transfer files from Scanner folder if provided
    if (req.body.scannerFolder) {
        try {
            const path = require('path');
            const fsLib = require('fs');
            const { v4: uuidv4 } = require('uuid');
            
            const fileStorage = require('../services/fileStorage');
            const universalDir = fileStorage.getUniversalScannerDir();
            const sourceDir = path.join(universalDir, req.body.scannerFolder);
            
            if (fsLib.existsSync(sourceDir)) {
                // Ensure target folders exist
                ensurePatientFolders(p.uhid, dbIpd.ipd_number, dbIpd.ipd_year);
                
                const targetDir = path.join(getPatientPath(p.uhid, dbIpd.ipd_number, dbIpd.ipd_year), 'Admission');
                const files = fsLib.readdirSync(sourceDir);
                
                for (const file of files) {
                    const srcFile = path.join(sourceDir, file);
                    const destFile = path.join(targetDir, file);
                    if (fsLib.statSync(srcFile).isFile()) {
                        fsLib.copyFileSync(srcFile, destFile);
                        
                        const docId = uuidv4();
                        const existingDoc = db.get("SELECT document_id FROM documents WHERE admission_id = ? AND original_filename = ? AND is_deleted = 0", admissionId, file);
                        if (!existingDoc) {
                            db.run(`
                                INSERT INTO documents (document_id, admission_id, original_filename, stored_filename, file_path, file_size, mime_type, category, uploaded_by, is_deleted)
                                VALUES (?, ?, ?, ?, ?, ?, ?, 'Admission', ?, 0)
                            `, docId, admissionId, file, file, destFile, fsLib.statSync(destFile).size, 'application/pdf', req.session.userId);
                        }
                    }
                }
                
                req.audit('UPDATE', 'Document', admissionId, `Transferred scanner files from folder ${req.body.scannerFolder}`);
            }
        } catch(transferErr) {
            console.error('Error transferring scanner files:', transferErr);
        }
    }

      res.status(201).json({ success: true, data: { admissionId, ipdNumber: dbIpd.ipd_number, uhid: p.uhid } });
  } catch (error) {
    console.error('Admission creation error:', error);
    res.status(500).json({ success: false, error: 'SERVER_ERROR', message: error.message });
  }
});

// 3. List Admissions with Search & Pagination
router.get('/', (req, res) => {
  const { q, status, insurer_id, date_from, date_to, page = 1, limit = 50 } = req.query;
  let where = ['1=1'];
  let params = [];

  if (q && q.trim()) {
    const term = `%${q.trim()}%`;
    where.push(`(p.first_name LIKE ? OR p.last_name LIKE ? OR p.uhid LIKE ? OR a.ipd_number LIKE ? OR p.contact LIKE ? OR p.insured_card_id LIKE ? OR c.claim_number LIKE ?)`);
    params.push(term, term, term, term, term, term, term);
  }
  if (status) { where.push(`a.current_status = ?`); params.push(status); }
  if (insurer_id) { where.push(`a.insurer_id = ?`); params.push(insurer_id); }
  if (date_from) { where.push(`a.admission_date >= ?`); params.push(date_from); }
  if (date_to) { where.push(`a.admission_date <= ?`); params.push(date_to); }

  const offset = (parseInt(page) - 1) * parseInt(limit);
  const total = db.get(`
    SELECT COUNT(*) as cnt 
    FROM admissions a 
    JOIN patients p ON a.patient_id = p.patient_id 
    LEFT JOIN claims c ON a.admission_id = c.admission_id
    WHERE ${where.join(' AND ')}
  `, ...params);

  const admissions = db.all(`
    SELECT a.admission_id, a.ipd_number, a.ipd_year, a.admission_date, a.admission_time,
           a.admission_type, a.current_status, a.room_type, a.expected_days,
           p.first_name, p.last_name, p.uhid, p.contact, p.insured_card_id,
           c.claim_number,
           d.name as doctor_name, i.name as insurer_name, i.type as insurer_type
    FROM admissions a
    JOIN patients p ON a.patient_id = p.patient_id
    LEFT JOIN claims c ON a.admission_id = c.admission_id
    JOIN doctors d ON a.doctor_id = d.doctor_id
    JOIN insurers i ON a.insurer_id = i.insurer_id
    WHERE ${where.join(' AND ')}
    ORDER BY a.admission_date DESC, a.status_updated_at DESC
    LIMIT ? OFFSET ?
  `, ...params, parseInt(limit), offset);

  res.json({ 
    success: true, 
    data: admissions, 
    total: total ? total.cnt : 0, 
    page: parseInt(page), 
    limit: parseInt(limit) 
  });
});

// GET /api/admissions/:id/workflow-status — Full workflow state
// IMPORTANT: Must be before /:id to avoid route shadowing
router.get('/:id/workflow-status', (req, res) => {
  const status = getWorkflowStatus(db, req.params.id);
  if (!status) {
    return res.status(404).json({ success: false, error: 'Admission not found.' });
  }
  res.json({ success: true, data: status });
});

// 4. Get Full Single Admission Record
router.get('/:id', (req, res) => {
  const admission = db.get("SELECT * FROM admissions WHERE admission_id = ?", req.params.id);
  if (!admission) return res.status(404).json({ success: false, error: 'Admission not found' });
  
  const patient = db.get("SELECT * FROM patients WHERE patient_id = ?", admission.patient_id);
  const claim = db.get("SELECT * FROM claims WHERE admission_id = ?", admission.admission_id);
  const clinical = db.get("SELECT * FROM clinical_details WHERE admission_id = ?", admission.admission_id);
  const injury = db.get("SELECT * FROM injury_details WHERE admission_id = ?", admission.admission_id);
  const costs = db.get("SELECT * FROM expected_costs WHERE admission_id = ?", admission.admission_id);
  const chronic = db.get("SELECT * FROM chronic_illness WHERE admission_id = ?", admission.admission_id);
  const doctor = db.get("SELECT * FROM doctors WHERE doctor_id = ?", admission.doctor_id);
  const insurer = db.get("SELECT * FROM insurers WHERE insurer_id = ?", admission.insurer_id);
  const discharge = db.get("SELECT * FROM discharges WHERE admission_id = ?", admission.admission_id);
  const settlement = db.get("SELECT * FROM settlements WHERE admission_id = ?", admission.admission_id);
  const payments = db.all("SELECT * FROM payments WHERE admission_id = ? ORDER BY processed_at ASC", admission.admission_id);
  const reconsiderations = db.all("SELECT * FROM reconsiderations WHERE admission_id = ? ORDER BY created_date ASC", admission.admission_id);

  res.json({
    success: true,
    data: {
      ...admission,
      patient, claim, clinical, injury, costs, chronic, doctor, insurer,
      discharge, settlement, payments, reconsiderations
    }
  });
});

// 5. Update Admission
router.put('/:id', (req, res) => {
  try {
    const admission = db.get('SELECT * FROM admissions WHERE admission_id = ?', req.params.id);
    if (!admission) return res.status(404).json({ success: false, error: 'Admission not found' });

    const p = normalizeAdmissionPayload(req.body);
    const validation = validateAdmissionData(p, true, req.params.id);

    if (!validation.valid) {
      return res.status(422).json({
        success: false,
        error: 'VALIDATION_ERROR',
        message: 'Please complete all required and valid fields',
        fields: validation.errors
      });
    }

    db.transaction(() => {
      // Update core admission
      db.run(`
        UPDATE admissions SET 
          doctor_id = ?, insurer_id = ?, ipd_number = ?, ipd_year = ?,
          admission_date = ?, admission_time = ?, admission_type = ?, 
          expected_days = ?, room_type = ?, status_updated_at = CURRENT_TIMESTAMP
        WHERE admission_id = ?
      `, p.doctor_id, p.insurer_id, p.ipd_number, p.ipd_year,
         p.admission_date, p.admission_time, p.admission_type,
         p.expected_days, p.room_type, req.params.id);

      // Update patient
      db.run(`
        UPDATE patients SET 
          first_name = ?, middle_name = ?, last_name = ?, gender = ?, dob = ?, 
          age_years = ?, age_months = ?, contact = ?, attendant_name = ?, attendant_contact = ?, 
          insured_card_id = ?, policy_number = ?, corporate_name = ?, employee_id = ?, 
          other_insurance = ?, other_insurance_details = ?, family_physician = ?, family_physician_details = ?
        WHERE patient_id = ?
      `, p.patient_first_name, p.patient_middle_name, p.patient_last_name, p.gender, p.dob,
         p.age_years, p.age_months, p.contact, p.attendant_name, p.attendant_contact,
         p.insured_card_id, p.policy_number, p.corporate_name, p.employee_id,
         p.other_insurance, p.other_insurance_details, p.family_physician, p.family_physician_details, admission.patient_id);

      // Update clinical details
      db.run(`
        UPDATE clinical_details SET 
          illness_name = ?, presenting_complaints = ?, diagnosis = ?, duration_days = ?, 
          first_consult_date = ?, past_history = ?, icd10_code = ?, treatment_line = ?, 
          invest_details = ?, drug_route = ?, surgery_name = ?, icd_pcs_code = ?, other_treatment_details = ?
        WHERE admission_id = ?
      `, p.illness_name, p.presenting_complaints, p.diagnosis, p.duration_days,
         p.first_consult_date, p.past_history, p.icd10_code, p.treatment_line,
         p.invest_details, p.drug_route, p.surgery_name, p.icd_pcs_code, p.other_treatment_details, req.params.id);

      // Recalculate and update costs
      const totalCost = p.room_rent + p.investigation + p.icu_charges + p.ot_charges +
                        p.professional_fees + p.medicines + p.other_expenses + p.package_charges;

      db.run(`
        UPDATE expected_costs SET 
          room_rent = ?, investigation = ?, icu_charges = ?, ot_charges = ?, 
          professional_fees = ?, medicines = ?, other_expenses = ?, package_charges = ?, total_cost = ?
        WHERE admission_id = ?
      `, p.room_rent, p.investigation, p.icu_charges, p.ot_charges,
         p.professional_fees, p.medicines, p.other_expenses, p.package_charges, totalCost, req.params.id);

      // Update injury
      db.run(`
        UPDATE injury_details SET 
          injury_occurred = ?, is_rta = ?, injury_date = ?, reported_police = ?, 
          fir_number = ?, substance_abuse = ?, test_conducted = ?, mat_g = ?, mat_p = ?, mat_l = ?, mat_a = ?, expected_delivery_date = ?
        WHERE admission_id = ?
      `, p.injury_occurred, p.is_rta, p.injury_date || null, p.reported_police,
         p.fir_number, p.substance_abuse, p.test_conducted, p.mat_g, p.mat_p, p.mat_l, p.mat_a, p.expected_delivery_date || null, req.params.id);

      // Update chronic
      db.run(`
        UPDATE chronic_illness SET 
          diabetes_since = ?, heart_disease_since = ?, hypertension_since = ?, 
          hyperlipidemia_since = ?, osteoarthritis_since = ?, asthma_since = ?, cancer_since = ?, 
          substance_abuse_since = ?, hiv_since = ?, other_ailment_details = ?
        WHERE admission_id = ?
      `, p.diabetes_since, p.heart_disease_since, p.hypertension_since, p.hyperlipidemia_since,
         p.osteoarthritis_since, p.asthma_since, p.cancer_since, p.substance_abuse_since,
         p.hiv_since, p.other_ailment_details, req.params.id);
    });

    req.audit('UPDATE', 'Admission', req.params.id, `Updated admission record ${p.ipd_number}`);
    res.json({ success: true, message: 'Admission record updated successfully' });
  } catch (error) {
    console.error('Admission update error:', error);
    res.status(500).json({ success: false, error: 'SERVER_ERROR', message: error.message });
  }
});

// 6. Strict State Transition Endpoint
const VALID_TRANSITIONS = {
  'ADMITTED': ['PREAUTH_PENDING', 'ADMISSION_ACTIVE', 'DISCHARGE_PENDING'],
  'PREAUTH_PENDING': ['PREAUTH_GENERATED', 'ADMISSION_ACTIVE'],
  'PREAUTH_GENERATED': ['ADMISSION_ACTIVE', 'DISCHARGE_PENDING'],
  'ADMISSION_ACTIVE': ['DISCHARGE_PENDING'],
  'DISCHARGE_PENDING': ['DISCHARGED'],
  'DISCHARGED': ['SETTLEMENT_PENDING'],
  'SETTLEMENT_PENDING': ['SETTLEMENT_SUBMITTED', 'PAYMENT_PENDING'],
  'SETTLEMENT_SUBMITTED': ['PAYMENT_PENDING'],
  'PAYMENT_PENDING': ['PARTIAL_PAYMENT', 'PAYMENT_RECEIVED', 'RECONSIDERATION_PENDING'],
  'PARTIAL_PAYMENT': ['PARTIAL_PAYMENT', 'PAYMENT_RECEIVED', 'RECONSIDERATION_PENDING'],
  'PAYMENT_RECEIVED': ['RECONSIDERATION_PENDING', 'CLOSED'],
  'RECONSIDERATION_PENDING': ['RECONSIDERATION_RESOLVED'],
  'RECONSIDERATION_RESOLVED': ['PAYMENT_PENDING', 'CLOSED'],
  'CLOSED': []
};

router.patch('/:id/status', (req, res) => {
  const { status } = req.body;
  if (!status) return res.status(400).json({ success: false, error: 'Target status is required' });

  const admission = db.get("SELECT current_status FROM admissions WHERE admission_id = ?", req.params.id);
  if (!admission) return res.status(404).json({ success: false, error: 'Admission not found' });

  const current = admission.current_status || 'ADMITTED';
  const allowed = VALID_TRANSITIONS[current] || [];

  if (req.session.role !== 'ADMIN' && !allowed.includes(status)) {
    return res.status(400).json({
      success: false,
      error: 'INVALID_TRANSITION',
      message: `Cannot transition status from ${current} to ${status}. Allowed: ${allowed.join(', ')}`
    });
  }

  db.run(
    "UPDATE admissions SET current_status = ?, status_updated_at = CURRENT_TIMESTAMP, status_updated_by = ? WHERE admission_id = ?",
    status, req.session.userId, req.params.id
  );
  req.audit('UPDATE', 'AdmissionStatus', req.params.id, `Status changed from ${current} to ${status}`);
  res.json({ success: true, current_status: status });
});

// Update IPD Number (Resolve TEM.IPD)
router.put('/:id/ipd', (req, res) => {
  if (!req.session.userId) return res.status(401).json({ success: false, error: 'UNAUTHORIZED' });
  const { new_ipd_number } = req.body;
  if (!new_ipd_number || new_ipd_number.trim() === '') return res.status(400).json({ success: false, error: 'MISSING_IPD' });

  try {
    const admission = db.get('SELECT * FROM admissions WHERE admission_id = ?', req.params.id);
    if (!admission) return res.status(404).json({ success: false, error: 'NOT_FOUND' });

    db.transaction(() => {
        db.run('UPDATE admissions SET ipd_number = ? WHERE admission_id = ?', new_ipd_number, req.params.id);
        // Also update any communication records to maintain integrity
        db.run('UPDATE insurance_communications SET ipd_number = ? WHERE ipd_number = ?', new_ipd_number, admission.ipd_number);
    });

    res.json({ success: true, ipd_number: new_ipd_number });
  } catch(e) {
    res.status(500).json({ success: false, error: 'SERVER_ERROR' });
  }
});

module.exports = router;







