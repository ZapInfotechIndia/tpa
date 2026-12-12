const express = require('express');
const router = express.Router();
const db = require('../database/db');
const { requireAuth } = require('../middleware/auth');

router.use(requireAuth);

// GET /api/insurers — List all active insurers for dropdowns
router.get('/', (req, res) => {
  const insurers = db.all("SELECT insurer_id, name, type, empanelment_id FROM insurers WHERE is_active = 1 ORDER BY name ASC");
  res.json({ success: true, data: insurers });
});

// GET /api/insurers/:id — Get details of a single insurer
router.get('/:id', (req, res) => {
  const insurer = db.get("SELECT * FROM insurers WHERE insurer_id = ?", req.params.id);
  if (!insurer) return res.status(404).json({ success: false, error: 'Insurer not found' });
  res.json({ success: true, data: insurer });
});

module.exports = router;
