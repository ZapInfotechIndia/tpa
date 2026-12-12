-- Full Hospital TPA Desk Schema (UTF-8)

CREATE TABLE IF NOT EXISTS users (
  user_id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT CHECK (role IN ('OPERATOR','ADMIN')),
  full_name TEXT,
  operator_code TEXT,
  is_active INTEGER DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  last_login DATETIME,
  failed_attempts INTEGER DEFAULT 0,
  locked_until DATETIME
);

CREATE TABLE IF NOT EXISTS hospitals (
  hospital_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  location TEXT,
  phone TEXT,
  fax TEXT,
  rohini_id TEXT,
  hospital_code TEXT,
  address TEXT,
  other_identifiers TEXT,
  is_active INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS doctors (
  doctor_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  qualification TEXT,
  contact TEXT,
  state TEXT,
  state_code TEXT,
  registration_number TEXT,
  other_info TEXT,
  is_active INTEGER DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS insurers (
  insurer_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT CHECK (type IN ('TPA','INSURANCE','GOVT','OTHER')),
  empanelment_id TEXT,
  is_active INTEGER DEFAULT 1,
  custom_fields TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  created_by TEXT
, portal_url TEXT, portal_email TEXT, submission_notes TEXT);

CREATE TABLE IF NOT EXISTS patients (
  patient_id TEXT PRIMARY KEY,
  uhid TEXT UNIQUE NOT NULL,
  first_name TEXT NOT NULL,
  middle_name TEXT,
  last_name TEXT,
  gender TEXT CHECK (gender IN ('Male','Female','Other')),
  dob TEXT,
  age_years INTEGER,
  age_months INTEGER,
  contact TEXT,
  attendant_name TEXT,
  attendant_contact TEXT,
  insured_card_id TEXT,
  policy_number TEXT,
  corporate_name TEXT,
  employee_id TEXT,
  other_insurance INTEGER DEFAULT 0,
  other_insurance_details TEXT,
  family_physician INTEGER DEFAULT 0,
  family_physician_details TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  created_by TEXT
, address TEXT, occupation TEXT);

CREATE TABLE IF NOT EXISTS admissions (
  admission_id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL,
  doctor_id TEXT NOT NULL,
  insurer_id TEXT NOT NULL,
  created_by TEXT,
  ipd_number TEXT NOT NULL,
  ipd_year INTEGER NOT NULL,
  admission_date TEXT NOT NULL,
  admission_time TEXT NOT NULL,
  admission_type TEXT CHECK (admission_type IN ('Emergency','Planned')),
  expected_days INTEGER,
  room_type TEXT,
  current_status TEXT DEFAULT 'ADMITTED',
  status_updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  status_updated_by TEXT, original_temp_ipd TEXT,
  FOREIGN KEY (patient_id) REFERENCES patients(patient_id),
  FOREIGN KEY (doctor_id) REFERENCES doctors(doctor_id),
  FOREIGN KEY (insurer_id) REFERENCES insurers(insurer_id),
  FOREIGN KEY (created_by) REFERENCES users(user_id)
);

CREATE TABLE IF NOT EXISTS claims (
  claim_id TEXT PRIMARY KEY,
  admission_id TEXT UNIQUE NOT NULL,
  insurer_id TEXT NOT NULL,
  claim_number TEXT,
  preauth_number TEXT,
  tpa_code TEXT,
  insurer_code TEXT,
  custom_fields TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (admission_id) REFERENCES admissions(admission_id),
  FOREIGN KEY (insurer_id) REFERENCES insurers(insurer_id)
);

CREATE TABLE IF NOT EXISTS clinical_details (
  clinical_id TEXT PRIMARY KEY,
  admission_id TEXT UNIQUE NOT NULL,
  illness_name TEXT,
  presenting_complaints TEXT,
  diagnosis TEXT,
  duration_days INTEGER,
  first_consult_date TEXT,
  past_history TEXT,
  icd10_code TEXT,
  treatment_line TEXT,
  invest_details TEXT,
  drug_route TEXT,
  surgery_name TEXT,
  icd_pcs_code TEXT,
  other_treatment_details TEXT,
  FOREIGN KEY (admission_id) REFERENCES admissions(admission_id)
);

CREATE TABLE IF NOT EXISTS injury_details (
  injury_id TEXT PRIMARY KEY,
  admission_id TEXT UNIQUE NOT NULL,
  injury_occurred TEXT,
  is_rta INTEGER,
  injury_date TEXT,
  reported_police INTEGER,
  fir_number TEXT,
  substance_abuse INTEGER,
  test_conducted INTEGER,
  mat_g TEXT,
  mat_p TEXT,
  mat_l TEXT,
  mat_a TEXT,
  expected_delivery_date TEXT,
  FOREIGN KEY (admission_id) REFERENCES admissions(admission_id)
);

CREATE TABLE IF NOT EXISTS expected_costs (
  cost_id TEXT PRIMARY KEY,
  admission_id TEXT UNIQUE NOT NULL,
  room_rent REAL DEFAULT 0,
  investigation REAL DEFAULT 0,
  icu_charges REAL DEFAULT 0,
  ot_charges REAL DEFAULT 0,
  professional_fees REAL DEFAULT 0,
  medicines REAL DEFAULT 0,
  other_expenses REAL DEFAULT 0,
  package_charges REAL DEFAULT 0,
  total_cost REAL DEFAULT 0,
  FOREIGN KEY (admission_id) REFERENCES admissions(admission_id)
);

CREATE TABLE IF NOT EXISTS chronic_illness (
  chronic_id TEXT PRIMARY KEY,
  admission_id TEXT UNIQUE NOT NULL,
  diabetes_since TEXT,
  heart_disease_since TEXT,
  hypertension_since TEXT,
  hyperlipidemia_since TEXT,
  osteoarthritis_since TEXT,
  asthma_since TEXT,
  cancer_since TEXT,
  substance_abuse_since TEXT,
  hiv_since TEXT,
  other_ailment_details TEXT,
  FOREIGN KEY (admission_id) REFERENCES admissions(admission_id)
);

CREATE TABLE IF NOT EXISTS preauthorizations (
  preauth_id TEXT PRIMARY KEY,
  admission_id TEXT NOT NULL,
  template_id TEXT,
  generated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  pdf_path TEXT,
  is_current INTEGER DEFAULT 1,
  version_number INTEGER DEFAULT 1,
  generated_by TEXT,
  FOREIGN KEY (admission_id) REFERENCES admissions(admission_id),
  FOREIGN KEY (generated_by) REFERENCES users(user_id)
);

CREATE TABLE IF NOT EXISTS form_templates (
  template_id TEXT PRIMARY KEY,
  insurer_id TEXT,
  template_name TEXT,
  version TEXT,
  original_pdf_path TEXT,
  is_active INTEGER DEFAULT 1,
  is_fillable INTEGER DEFAULT 0,
  upload_date DATETIME DEFAULT CURRENT_TIMESTAMP,
  uploaded_by TEXT,
  mapping_status TEXT DEFAULT 'UNMAPPED',
  FOREIGN KEY (insurer_id) REFERENCES insurers(insurer_id),
  FOREIGN KEY (uploaded_by) REFERENCES users(user_id)
);

CREATE TABLE IF NOT EXISTS form_mappings (
  mapping_id TEXT PRIMARY KEY,
  template_id TEXT NOT NULL,
  master_field_name TEXT NOT NULL,
  page_number INTEGER NOT NULL,
  x_percent REAL,
  y_percent REAL,
  width_percent REAL,
  height_percent REAL,
  font_size INTEGER DEFAULT 12,
  font_weight TEXT DEFAULT 'bold',
  alignment TEXT DEFAULT 'left',
  field_type TEXT DEFAULT 'text',
  FOREIGN KEY (template_id) REFERENCES form_templates(template_id)
);

CREATE TABLE IF NOT EXISTS documents (
  document_id TEXT PRIMARY KEY,
  admission_id TEXT NOT NULL,
  category TEXT NOT NULL,
  original_filename TEXT,
  stored_filename TEXT,
  file_path TEXT,
  file_size INTEGER,
  mime_type TEXT,
  upload_date DATETIME DEFAULT CURRENT_TIMESTAMP,
  uploaded_by TEXT,
  is_deleted INTEGER DEFAULT 0,
  deleted_by TEXT,
  deleted_at DATETIME,
  checksum TEXT,
  FOREIGN KEY (admission_id) REFERENCES admissions(admission_id),
  FOREIGN KEY (uploaded_by) REFERENCES users(user_id)
);

CREATE TABLE IF NOT EXISTS discharges (
  discharge_id TEXT PRIMARY KEY,
  admission_id TEXT UNIQUE NOT NULL,
  discharge_date TEXT,
  bill_number TEXT,
  final_bill_amount REAL,
  discharge_summary_path TEXT,
  remarks TEXT,
  status TEXT DEFAULT 'PENDING',
  processed_by TEXT,
  processed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (admission_id) REFERENCES admissions(admission_id),
  FOREIGN KEY (processed_by) REFERENCES users(user_id)
);

CREATE TABLE IF NOT EXISTS settlements (
  settlement_id TEXT PRIMARY KEY,
  admission_id TEXT UNIQUE NOT NULL,
  approved_amount REAL,
  paper_upload_date TEXT,
  upload_proof_path TEXT,
  settlement_status TEXT DEFAULT 'PENDING',
  submitted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  remarks TEXT,
  processed_by TEXT,
  FOREIGN KEY (admission_id) REFERENCES admissions(admission_id),
  FOREIGN KEY (processed_by) REFERENCES users(user_id)
);

CREATE TABLE IF NOT EXISTS payments (
  payment_id TEXT PRIMARY KEY,
  admission_id TEXT NOT NULL,
  bill_amount REAL,
  received_amount REAL,
  tds REAL DEFAULT 0,
  deduction REAL DEFAULT 0,
  utr_number TEXT,
  payment_date TEXT,
  payment_status TEXT DEFAULT 'PENDING',
  screenshot_path TEXT,
  remarks TEXT,
  processed_by TEXT,
  processed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (admission_id) REFERENCES admissions(admission_id),
  FOREIGN KEY (processed_by) REFERENCES users(user_id)
);

CREATE TABLE IF NOT EXISTS reconsiderations (
  recon_id TEXT PRIMARY KEY,
  admission_id TEXT NOT NULL,
  reason TEXT,
  amount_requested REAL,
  amount_approved REAL,
  action TEXT,
  documents_submitted TEXT,
  resolution_status TEXT DEFAULT 'PENDING',
  created_date DATETIME DEFAULT CURRENT_TIMESTAMP,
  resolved_date DATETIME,
  resolved_by TEXT,
  remarks TEXT,
  created_by TEXT, reopen_discharge INTEGER DEFAULT 0, reopen_settlement INTEGER DEFAULT 0, reopen_payment INTEGER DEFAULT 0,
  FOREIGN KEY (admission_id) REFERENCES admissions(admission_id),
  FOREIGN KEY (resolved_by) REFERENCES users(user_id),
  FOREIGN KEY (created_by) REFERENCES users(user_id)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  log_id TEXT PRIMARY KEY,
  user_id TEXT,
  action_type TEXT,
  entity_type TEXT,
  entity_id TEXT,
  description TEXT,
  previous_value TEXT,
  new_value TEXT,
  ip_address TEXT,
  user_agent TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(user_id)
);

CREATE TABLE IF NOT EXISTS system_settings (
  setting_key TEXT PRIMARY KEY,
  setting_value TEXT,
  setting_type TEXT,
  updated_by TEXT,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS tariff_documents (
  tariff_id TEXT PRIMARY KEY,
  insurer_id TEXT NOT NULL,
  title TEXT,
  file_name TEXT NOT NULL,
  original_name TEXT NOT NULL,
  file_type TEXT CHECK (file_type IN ('PDF', 'EXCEL')),
  file_size INTEGER NOT NULL,
  file_path TEXT NOT NULL,
  is_active INTEGER DEFAULT 1,
  upload_date DATETIME DEFAULT CURRENT_TIMESTAMP,
  uploaded_by TEXT,
  FOREIGN KEY (insurer_id) REFERENCES insurers(insurer_id),
  FOREIGN KEY (uploaded_by) REFERENCES users(user_id)
);

CREATE TABLE IF NOT EXISTS preauth_master_registry (
      form_id TEXT PRIMARY KEY,
      company_name TEXT NOT NULL,
      tpa_name TEXT,
      pdf_filename TEXT NOT NULL,
      mapping_source TEXT NOT NULL,
      mapping_status TEXT NOT NULL CHECK (mapping_status IN ('DRAFT', 'VERIFIED', 'LOCKED')),
      field_count INTEGER NOT NULL,
      version TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (form_id) REFERENCES form_templates(template_id)
    );

CREATE TABLE IF NOT EXISTS email_configurations (
    config_id TEXT PRIMARY KEY,
    insurer_id TEXT NOT NULL,
    recipient_email TEXT NOT NULL,
    cc_email TEXT,
    bcc_email TEXT,
    subject_template TEXT,
    body_template TEXT,
    is_active INTEGER DEFAULT 1,
    remarks TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (insurer_id) REFERENCES insurers(insurer_id)
);

CREATE TABLE IF NOT EXISTS portal_master (
    portal_id TEXT PRIMARY KEY,
    insurer_id TEXT NOT NULL,
    portal_name TEXT NOT NULL,
    portal_url TEXT,
    login_url TEXT,
    browser_type TEXT DEFAULT 'chromium',
    portal_type TEXT,
    mapping_status TEXT DEFAULT 'PENDING',
    portal_version TEXT,
    is_active INTEGER DEFAULT 1,
    remarks TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (insurer_id) REFERENCES insurers(insurer_id)
);

CREATE TABLE IF NOT EXISTS portal_network_config (
    network_id TEXT PRIMARY KEY,
    portal_id TEXT NOT NULL,
    location_name TEXT NOT NULL,
    ip_address TEXT,
    port TEXT,
    protocol TEXT DEFAULT 'HTTPS',
    is_active INTEGER DEFAULT 1,
    remarks TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (portal_id) REFERENCES portal_master(portal_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS portal_submission_logs (
    submission_id TEXT PRIMARY KEY,
    patient_id TEXT,
    uhid TEXT,
    ipd_number TEXT,
    insurer_id TEXT,
    submission_type TEXT CHECK (submission_type IN ('EMAIL', 'PORTAL')),
    portal_id TEXT,
    submission_status TEXT DEFAULT 'READY',
    error_message TEXT,
    reference_number TEXT,
    operator_id TEXT,
    started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    completed_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (patient_id) REFERENCES patients(patient_id),
    FOREIGN KEY (insurer_id) REFERENCES insurers(insurer_id),
    FOREIGN KEY (portal_id) REFERENCES portal_master(portal_id),
    FOREIGN KEY (operator_id) REFERENCES users(user_id)
);

CREATE TABLE IF NOT EXISTS system_config (
        key TEXT PRIMARY KEY,
        value TEXT,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS ai_consent_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        consent_status TEXT,
        ip_address TEXT,
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS ai_tasks (
        task_id TEXT PRIMARY KEY,
        patient_id INTEGER,
        admission_id TEXT,
        document_id INTEGER,
        task_type TEXT, 
        status TEXT, 
        result_data TEXT, 
        created_by INTEGER,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS ai_extractions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        admission_id TEXT,
        document_id INTEGER,
        field_category TEXT, -- 'Patient', 'Insurance', 'Financial', 'Clinical'
        field_name TEXT, -- 'PatientName', 'MemberID', 'Diagnosis'
        extracted_value TEXT,
        source_document_name TEXT,
        page_number INTEGER,
        confidence_score REAL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

CREATE TABLE IF NOT EXISTS insurance_communications (id INTEGER PRIMARY KEY AUTOINCREMENT, patient_id TEXT, uhid TEXT, ipd_number TEXT, insurer_id TEXT, submission_mode TEXT, communication_type TEXT, document_ids TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP);

CREATE UNIQUE INDEX IF NOT EXISTS idx_admission_ipd ON admissions(ipd_year, ipd_number);

