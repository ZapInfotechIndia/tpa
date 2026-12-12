const db = require('../database/db');

const checkDuplicates = (data) => {
  const duplicates = [];
  
  // 1. Exact UHID Match
  if (data.uhid) {
    const uhidMatch = db.all("SELECT * FROM patients WHERE uhid = ?", data.uhid);
    if (uhidMatch.length > 0) duplicates.push({ type: 'UHID', data: uhidMatch });
  }

  // 2. IPD + Year match
  if (data.ipd_number && data.ipd_year) {
    const ipdMatch = db.all("SELECT * FROM admissions WHERE ipd_number = ? AND ipd_year = ?", data.ipd_number, data.ipd_year);
    if (ipdMatch.length > 0) duplicates.push({ type: 'IPD', data: ipdMatch });
  }

  // 3. Insured Card ID Match
  if (data.insured_card_id) {
    const cardMatch = db.all("SELECT * FROM patients WHERE insured_card_id = ?", data.insured_card_id);
    if (cardMatch.length > 0) duplicates.push({ type: 'CARD', data: cardMatch });
  }

  // 4. Policy + Name + DOB Match
  if (data.policy_number && data.first_name && data.dob) {
    const policyMatch = db.all("SELECT * FROM patients WHERE policy_number = ? AND first_name = ? AND dob = ?", data.policy_number, data.first_name, data.dob);
    if (policyMatch.length > 0) duplicates.push({ type: 'POLICY', data: policyMatch });
  }

  return duplicates;
};

module.exports = { checkDuplicates };
