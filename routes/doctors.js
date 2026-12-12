const express = require('express');
const router = express.Router();
const db = require('../database/db');
const { requireAuth } = require('../middleware/auth');

router.use(requireAuth);

router.get('/', (req, res) => {
  const doctors = db.all("SELECT doctor_id, name, registration_number, qualification, contact, state, state_code FROM doctors WHERE is_active = 1 ORDER BY name");
  res.json({ success: true, data: doctors });
});

router.get('/:id', (req, res) => {
  const doctor = db.get("SELECT * FROM doctors WHERE doctor_id = ?", req.params.id);
  if (!doctor) return res.status(404).json({ success: false, error: 'Not found' });
  res.json({ success: true, data: doctor });
});

module.exports = router;
