const db = require('../database/db');

const getAllPendingCounts = () => {
  const discharge = db.get("SELECT COUNT(*) as count FROM admissions WHERE current_status IN ('DISCHARGE_PENDING', 'ADMISSION_ACTIVE', 'PREAUTH_GENERATED', 'ADMITTED')").count;
  const settlement = db.get("SELECT COUNT(*) as count FROM admissions WHERE current_status IN ('SETTLEMENT_PENDING', 'SETTLEMENT_SUBMITTED')").count;
  const payment = db.get("SELECT COUNT(*) as count FROM admissions WHERE current_status IN ('PAYMENT_PENDING', 'PARTIAL_PAYMENT')").count;
  const reconsideration = db.get("SELECT COUNT(DISTINCT a.admission_id) as count FROM admissions a LEFT JOIN reconsiderations r ON a.admission_id = r.admission_id WHERE r.resolution_status = 'PENDING' OR a.current_status = 'RECONSIDERATION_PENDING'").count;
  
  return {
    discharge,
    settlement,
    payment,
    reconsideration,
    total: discharge + settlement + payment + reconsideration
  };
};

module.exports = { getAllPendingCounts };
