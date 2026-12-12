/**
 * icd_codes.js — Master Catalog of Standard ICD-10 Diagnosis & ICD-10 PCS Surgical Codes
 * Provides rich searchable datalists and auto-suggestions for TPA Mitra.
 */

(function () {
  'use strict';

  const ICD10_DIAGNOSES = [
    // Cardiovascular & Circulatory
    { code: 'I10', desc: 'Essential (primary) hypertension' },
    { code: 'I11.9', desc: 'Hypertensive heart disease without heart failure' },
    { code: 'I20.0', desc: 'Unstable angina' },
    { code: 'I20.9', desc: 'Angina pectoris, unspecified' },
    { code: 'I21.0', desc: 'ST elevation (STEMI) myocardial infarction of anterior wall' },
    { code: 'I21.1', desc: 'ST elevation (STEMI) myocardial infarction of inferior wall' },
    { code: 'I21.9', desc: 'Acute myocardial infarction, unspecified' },
    { code: 'I25.10', desc: 'Atherosclerotic heart disease of native coronary artery' },
    { code: 'I25.9', desc: 'Chronic ischaemic heart disease, unspecified' },
    { code: 'I48.0', desc: 'Paroxysmal atrial fibrillation' },
    { code: 'I48.91', desc: 'Unspecified atrial fibrillation' },
    { code: 'I50.9', desc: 'Heart failure, unspecified' },
    { code: 'I63.9', desc: 'Cerebral infarction (Ischemic Stroke), unspecified' },
    { code: 'I64', desc: 'Stroke, not specified as haemorrhage or infarction' },
    { code: 'I80.2', desc: 'Deep vein thrombosis (DVT) of lower extremity' },

    // Endocrine, Nutritional & Metabolic
    { code: 'E10.9', desc: 'Type 1 diabetes mellitus without complications' },
    { code: 'E11.9', desc: 'Type 2 diabetes mellitus without complications' },
    { code: 'E11.21', desc: 'Type 2 diabetes mellitus with diabetic nephropathy' },
    { code: 'E11.40', desc: 'Type 2 diabetes mellitus with diabetic neuropathy' },
    { code: 'E11.65', desc: 'Type 2 diabetes mellitus with hyperglycemia / uncontrolled' },
    { code: 'E03.9', desc: 'Hypothyroidism, unspecified' },
    { code: 'E05.90', desc: 'Thyrotoxicosis / Hyperthyroidism, unspecified' },
    { code: 'E78.0', desc: 'Pure hypercholesterolaemia' },
    { code: 'E78.5', desc: 'Hyperlipidaemia, unspecified' },
    { code: 'E86.0', desc: 'Dehydration / Volume depletion' },
    { code: 'E87.1', desc: 'Hypo-osmolality and hyponatraemia' },

    // Respiratory System
    { code: 'J18.9', desc: 'Pneumonia, unspecified organism' },
    { code: 'J15.9', desc: 'Bacterial pneumonia, unspecified' },
    { code: 'J20.9', desc: 'Acute bronchitis, unspecified' },
    { code: 'J44.0', desc: 'Chronic obstructive pulmonary disease (COPD) with acute lower respiratory infection' },
    { code: 'J44.1', desc: 'Chronic obstructive pulmonary disease (COPD) with acute exacerbation' },
    { code: 'J44.9', desc: 'Chronic obstructive pulmonary disease (COPD), unspecified' },
    { code: 'J45.909', desc: 'Unspecified asthma, uncomplicated' },
    { code: 'J45.901', desc: 'Unspecified asthma with (acute) exacerbation' },
    { code: 'J90', desc: 'Pleural effusion, not elsewhere classified' },
    { code: 'J96.00', desc: 'Acute respiratory failure, unspecified' },

    // Digestive System & Gastrointestinal
    { code: 'K21.9', desc: 'Gastro-oesophageal reflux disease without oesophagitis (GERD)' },
    { code: 'K25.9', desc: 'Gastric ulcer, unspecified as acute or chronic, without haemorrhage or perforation' },
    { code: 'K29.70', desc: 'Gastritis, unspecified, without bleeding' },
    { code: 'K35.80', desc: 'Acute appendicitis, unspecified' },
    { code: 'K35.3', desc: 'Acute appendicitis with localised peritonitis' },
    { code: 'K40.90', desc: 'Unilateral inguinal hernia, without obstruction or gangrene, not specified as recurrent' },
    { code: 'K40.91', desc: 'Unilateral inguinal hernia, recurrent' },
    { code: 'K42.9', desc: 'Umbilical hernia without obstruction or gangrene' },
    { code: 'K43.9', desc: 'Ventral / Incisional hernia without obstruction or gangrene' },
    { code: 'K80.00', desc: 'Calculus of gallbladder with acute cholecystitis without obstruction' },
    { code: 'K80.20', desc: 'Calculus of gallbladder without cholecystitis without obstruction (Gallstones / Cholelithiasis)' },
    { code: 'K85.90', desc: 'Acute pancreatitis, unspecified' },
    { code: 'K56.60', desc: 'Unspecified intestinal obstruction' },
    { code: 'K92.2', desc: 'Gastrointestinal haemorrhage, unspecified' },
    { code: 'A09', desc: 'Infectious gastroenteritis and colitis, unspecified (Acute Gastroenteritis / GE)' },

    // Genitourinary System & Renal
    { code: 'N17.9', desc: 'Acute kidney failure, unspecified' },
    { code: 'N18.9', desc: 'Chronic kidney disease, unspecified' },
    { code: 'N18.3', desc: 'Chronic kidney disease, stage 3' },
    { code: 'N18.5', desc: 'Chronic kidney disease, stage 5 / End stage renal disease' },
    { code: 'N20.0', desc: 'Calculus of kidney (Renal Stone / Nephrolithiasis)' },
    { code: 'N20.1', desc: 'Calculus of ureter (Ureteric Stone / Ureterolithiasis)' },
    { code: 'N39.0', desc: 'Urinary tract infection, site not specified (UTI)' },
    { code: 'N40.0', desc: 'Benign prostatic hyperplasia without lower urinary tract symptoms (BPH)' },
    { code: 'N40.1', desc: 'Benign prostatic hyperplasia with lower urinary tract symptoms' },

    // Musculoskeletal & Orthopaedics
    { code: 'M16.9', desc: 'Osteoarthritis of hip, unspecified' },
    { code: 'M17.0', desc: 'Bilateral primary osteoarthritis of knee' },
    { code: 'M17.11', desc: 'Unilateral primary osteoarthritis, right knee' },
    { code: 'M17.12', desc: 'Unilateral primary osteoarthritis, left knee' },
    { code: 'M17.9', desc: 'Osteoarthritis of knee, unspecified' },
    { code: 'M54.5', desc: 'Low back pain / Lumbar spondylosis' },
    { code: 'M51.26', desc: 'Other intervertebral disc displacement, lumbar region (PVID / Slip Disc)' },
    { code: 'M50.20', desc: 'Other cervical disc displacement, unspecified cervical region' },
    { code: 'M23.22', desc: 'Derangement of meniscus due to old tear or injury, right knee' },

    // Obstetrics, Gynaecology & Maternity
    { code: 'D25.0', desc: 'Submucous leiomyoma of uterus (Uterine Fibroid)' },
    { code: 'D25.1', desc: 'Intramural leiomyoma of uterus' },
    { code: 'D25.9', desc: 'Leiomyoma of uterus, unspecified (Fibroid Uterus)' },
    { code: 'N80.9', desc: 'Endometriosis, unspecified' },
    { code: 'N83.20', desc: 'Unspecified ovarian cyst' },
    { code: 'N92.0', desc: 'Excessive and frequent menstruation with regular cycle (Menorrhagia)' },
    { code: 'O80', desc: 'Single spontaneous delivery (Normal Vaginal Delivery)' },
    { code: 'O82', desc: 'Single delivery by caesarean section (LSCS Delivery)' },
    { code: 'O24.419', desc: 'Gestational diabetes mellitus in pregnancy, unspecified control' },
    { code: 'O13.9', desc: 'Gestational [pregnancy-induced] hypertension without significant proteinuria' },
    { code: 'O14.90', desc: 'Unspecified pre-eclampsia' },
    { code: 'O03.9', desc: 'Complete or unspecified spontaneous abortion (Miscarriage)' },
    { code: 'O00.9', desc: 'Ectopic pregnancy, unspecified' },

    // Injuries, Poisonings & Trauma (RTA / Accidents)
    { code: 'S06.0X0A', desc: 'Concussion without loss of consciousness, initial encounter' },
    { code: 'S06.9X0A', desc: 'Unspecified intracranial injury (Head Injury / RTA)' },
    { code: 'S72.001A', desc: 'Fracture of unspecified part of neck of right femur, initial encounter (Hip Fracture)' },
    { code: 'S72.301A', desc: 'Unspecified fracture of shaft of right femur' },
    { code: 'S82.201A', desc: 'Unspecified fracture of shaft of right tibia' },
    { code: 'S82.401A', desc: 'Unspecified fracture of shaft of right fibula' },
    { code: 'S52.501A', desc: 'Unspecified fracture of the lower end of right radius (Colles Fracture)' },
    { code: 'S42.001A', desc: 'Fracture of unspecified part of right clavicle' },
    { code: 'T14.8', desc: 'Other injury of unspecified body region (Polytrauma / Road Traffic Accident)' },
    { code: 'T14.90', desc: 'Injury, unspecified' },
    { code: 'T20.00XA', desc: 'Burn of unspecified degree of head, face, and neck, initial encounter' },
    { code: 'T30.0', desc: 'Burn of unspecified body region, unspecified degree' },

    // Infectious & Tropical Diseases
    { code: 'A01.00', desc: 'Typhoid fever, unspecified' },
    { code: 'A90', desc: 'Dengue fever [classical dengue]' },
    { code: 'A91', desc: 'Dengue haemorrhagic fever' },
    { code: 'B50.9', desc: 'Plasmodium falciparum malaria, unspecified' },
    { code: 'B51.9', desc: 'Plasmodium vivax malaria without complication' },
    { code: 'B54', desc: 'Unspecified malaria' },
    { code: 'A27.9', desc: 'Leptospirosis, unspecified' },
    { code: 'A08.4', desc: 'Viral intestinal infection, unspecified' },
    { code: 'B34.9', desc: 'Viral infection, unspecified (Acute Viral Pyrexia / Fever)' },
    { code: 'R50.9', desc: 'Fever, unspecified (PUO - Pyrexia of Unknown Origin)' },
    { code: 'A15.0', desc: 'Tuberculosis of lung' },

    // Neoplasms / Oncology
    { code: 'C50.911', desc: 'Malignant neoplasm of unspecified site of right female breast' },
    { code: 'C50.919', desc: 'Malignant neoplasm of unspecified site of unspecified female breast' },
    { code: 'C61', desc: 'Malignant neoplasm of prostate' },
    { code: 'C34.90', desc: 'Malignant neoplasm of unspecified part of unspecified bronchus or lung' },
    { code: 'C18.9', desc: 'Malignant neoplasm of colon, unspecified' },
    { code: 'C53.9', desc: 'Malignant neoplasm of cervix uteri, unspecified' },
    { code: 'D12.6', desc: 'Benign neoplasm of colon, unspecified' },

    // Eye, Ear, Nose & Throat (ENT / Ophthalmology)
    { code: 'H25.9', desc: 'Senile cataract, unspecified' },
    { code: 'H26.9', desc: 'Unspecified cataract' },
    { code: 'H40.9', desc: 'Unspecified glaucoma' },
    { code: 'J32.9', desc: 'Chronic sinusitis, unspecified' },
    { code: 'J35.0', desc: 'Chronic tonsillitis' },
    { code: 'J34.2', desc: 'Deviated nasal septum (DNS)' },
    { code: 'H66.90', desc: 'Otitis media, unspecified, unspecified ear (CSOM)' }
  ];

  const ICD10_PCS_PROCEDURES = [
    // General Surgery & Abdominal
    { code: '0DTJ4ZZ', desc: 'Laparoscopic Appendectomy (Resection of Appendix, Percutaneous Endoscopic)' },
    { code: '0DTJ0ZZ', desc: 'Open Appendectomy (Resection of Appendix, Open Approach)' },
    { code: '0FT44ZZ', desc: 'Laparoscopic Cholecystectomy (Resection of Gallbladder, Percutaneous Endoscopic)' },
    { code: '0FT40ZZ', desc: 'Open Cholecystectomy (Resection of Gallbladder, Open Approach)' },
    { code: '0YQ50ZZ', desc: 'Open Inguinal Hernia Repair (Repair Right Inguinal Region, Open Approach)' },
    { code: '0YQ60ZZ', desc: 'Open Left Inguinal Hernia Repair' },
    { code: '0YQ54ZZ', desc: 'Laparoscopic Inguinal Hernia Repair (TEP / TAPP)' },
    { code: '0WQF0ZZ', desc: 'Open Ventral / Incisional Hernioplasty / Mesh Repair' },
    { code: '0DB64ZX', desc: 'Upper GI Diagnostic Endoscopy / Gastroscopy' },
    { code: '0DJD8ZZ', desc: 'Colonoscopy with Biopsy' },
    { code: '0D504ZZ', desc: 'Fissurectomy / Lateral Internal Sphincterotomy' },
    { code: '0D704ZZ', desc: 'Hemorrhoidectomy (Piles Excision / Laser / Stapler)' },
    { code: '0D540ZZ', desc: 'Fistulectomy / Fistulotomy for Fistula in Ano' },

    // Obstetrics & Gynaecology
    { code: '0UTC0ZZ', desc: 'Total Abdominal Hysterectomy (TAH - Resection of Uterus, Open)' },
    { code: '0UTC4ZZ', desc: 'Total Laparoscopic Hysterectomy (TLH - Resection of Uterus, Laparoscopic)' },
    { code: '0UTC7ZZ', desc: 'Vaginal Hysterectomy (NDVH / TVH - Resection of Uterus, Via Natural Opening)' },
    { code: '0UB90ZZ', desc: 'Myomectomy (Excision of Uterine Fibroid, Open Approach)' },
    { code: '0UB94ZZ', desc: 'Laparoscopic Myomectomy (Excision of Uterine Fibroid, Laparoscopic)' },
    { code: '0UT70ZZ', desc: 'Ovarian Cystectomy / Oophorectomy (Open)' },
    { code: '0UT74ZZ', desc: 'Laparoscopic Ovarian Cystectomy' },
    { code: '10D00Z1', desc: 'Normal Vaginal Delivery (Extraction of Products of Conception with Episiotomy)' },
    { code: '10D00Z2', desc: 'Lower Segment Caesarean Section (LSCS Delivery, Open Approach)' },
    { code: '0UDB7ZX', desc: 'Dilatation and Curettage (D&C / Endometrial Biopsy)' },

    // Orthopaedics & Spine
    { code: '0SR9019', desc: 'Total Knee Arthroplasty / Replacement (TKR Right Knee, Cemented)' },
    { code: '0SR901A', desc: 'Total Knee Arthroplasty / Replacement (TKR Left Knee, Cemented)' },
    { code: '0SRB019', desc: 'Total Hip Arthroplasty / Replacement (THR Right Hip, Cemented)' },
    { code: '0SRB01A', desc: 'Total Hip Arthroplasty / Replacement (THR Left Hip, Cemented)' },
    { code: '0SG00ZJ', desc: 'Lumbar Discectomy / Microdiscectomy / Laminectomy' },
    { code: '0Y6N0Z0', desc: 'Open Reduction and Internal Fixation (ORIF) of Right Femur with Plate/Rod' },
    { code: '0Y6P0Z0', desc: 'Open Reduction and Internal Fixation (ORIF) of Left Femur' },
    { code: '0Y6H0Z0', desc: 'Open Reduction and Internal Fixation (ORIF) of Tibia' },
    { code: '0X6G0Z0', desc: 'Open Reduction and Internal Fixation (ORIF) of Radius / Ulna' },
    { code: '0SCB4ZZ', desc: 'Diagnostic / Therapeutic Knee Arthroscopy (ACL Reconstruction)' },

    // Cardiology & Cardiothoracic
    { code: '02703ZZ', desc: 'Percutaneous Transluminal Coronary Angioplasty (PTCA / Angioplasty with Stent)' },
    { code: '0210093', desc: 'Coronary Artery Bypass Graft (CABG x 3 Vessels, Open Approach)' },
    { code: '02HK33Z', desc: 'Permanent Cardiac Pacemaker Implantation (Dual Chamber)' },
    { code: '027034Z', desc: 'Coronary Angiography (CAG - Diagnostic)' },

    // Urology & Nephrology
    { code: '0TCB8ZZ', desc: 'Transurethral Resection of Prostate (TURP)' },
    { code: '0TC78ZZ', desc: 'Ureterorenoscopy (URS) with Holmium Laser Lithotripsy of Ureteric Calculus' },
    { code: '0TC68ZZ', desc: 'Percutaneous Nephrolithotomy (PCNL) for Kidney Stone' },
    { code: '0TC58ZZ', desc: 'Retrograde Intrarenal Surgery (RIRS) with Laser Lithotripsy' },
    { code: '0T768DZ', desc: 'Double J (DJ) Stent Insertion / Removal' },
    { code: '5A1D90Z', desc: 'Hemodialysis, Single Session / Acute' },
    { code: '0T130ZA', desc: 'Kidney Transplantation, Allogeneic' },

    // Ophthalmology & ENT
    { code: '08RJ3JZ', desc: 'Phacoemulsification with Foldable Intraocular Lens (IOL) Implantation (Cataract Surgery)' },
    { code: '09BN0ZZ', desc: 'Functional Endoscopic Sinus Surgery (FESS)' },
    { code: '097L0ZZ', desc: 'Submucous Resection / Septoplasty for Deviated Septum' },
    { code: '0C5P0ZZ', desc: 'Tonsillectomy / Adenotonsillectomy' },
    { code: '09Q50ZZ', desc: 'Tympanoplasty / Mastoidectomy' }
  ];

  // Helper to populate datalists in DOM
  function initIcdDatalists() {
    // 1. Populate ICD-10 Diagnosis Datalist
    let icd10List = document.getElementById('icd10List');
    if (!icd10List) {
      icd10List = document.createElement('datalist');
      icd10List.id = 'icd10List';
      document.body.appendChild(icd10List);
    }
    
    // Clear and rebuild
    icd10List.innerHTML = '';
    ICD10_DIAGNOSES.forEach(item => {
      const opt = document.createElement('option');
      opt.value = item.code;
      opt.textContent = `${item.code} — ${item.desc}`;
      opt.dataset.desc = item.desc;
      icd10List.appendChild(opt);
    });

    // 2. Populate ICD-10 PCS / Surgical Procedures Datalist
    let icdPcsList = document.getElementById('icd10PcsList');
    if (!icdPcsList) {
      icdPcsList = document.createElement('datalist');
      icdPcsList.id = 'icd10PcsList';
      document.body.appendChild(icdPcsList);
    }
    
    icdPcsList.innerHTML = '';
    ICD10_PCS_PROCEDURES.forEach(item => {
      const opt = document.createElement('option');
      opt.value = `${item.desc} (${item.code})`;
      opt.textContent = `${item.code} — ${item.desc}`;
      opt.dataset.code = item.code;
      opt.dataset.desc = item.desc;
      icdPcsList.appendChild(opt);
    });

    // Link datalists to inputs
    const icdInput = document.getElementById('clinIcdCode');
    if (icdInput) {
      icdInput.setAttribute('list', 'icd10List');
      icdInput.setAttribute('autocomplete', 'off');

      // Auto-suggest diagnosis description when an ICD code is picked
      icdInput.addEventListener('change', (e) => {
        const val = (e.target.value || '').trim().toUpperCase();
        const matched = ICD10_DIAGNOSES.find(d => d.code.toUpperCase() === val);
        if (matched) {
          const diagEl = document.getElementById('clinDiagnosis');
          if (diagEl && !diagEl.value.trim()) {
            diagEl.value = matched.desc;
            diagEl.dispatchEvent(new Event('input', { bubbles: true }));
          }
          const illnessEl = document.getElementById('clinIllness');
          if (illnessEl && !illnessEl.value.trim()) {
            illnessEl.value = matched.desc;
            illnessEl.dispatchEvent(new Event('input', { bubbles: true }));
          }
        }
      });
    }

    const surgInput = document.getElementById('clinSurgeryDetails');
    if (surgInput) {
      surgInput.setAttribute('list', 'icd10PcsList');
      surgInput.setAttribute('autocomplete', 'off');
    }
  }

  // Run on DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initIcdDatalists);
  } else {
    initIcdDatalists();
  }

  // Export globally
  window.ICD10_DIAGNOSES = ICD10_DIAGNOSES;
  window.ICD10_PCS_PROCEDURES = ICD10_PCS_PROCEDURES;
  window.initIcdDatalists = initIcdDatalists;
})();
