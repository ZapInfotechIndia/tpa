const express = require('express');
const router = express.Router();
const db = require('../database/db');
const { requireAuth } = require('../middleware/auth');

router.use(requireAuth);

router.get('/', (req, res) => {
    try {
        const settings = db.all("SELECT setting_key, setting_value FROM system_settings");
        const data = {};
        settings.forEach(s => data[s.setting_key] = s.setting_value);
        res.json({ success: true, data });
    } catch(e) {
        res.status(500).json({ success: false, message: e.message });
    }
});

router.post('/', (req, res) => {
    try {
        const { key, value } = req.body;
        db.run("INSERT INTO system_settings (setting_key, setting_value, setting_type, updated_by) VALUES (?, ?, 'TEXT', 'admin') ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value, updated_at=CURRENT_TIMESTAMP", key, value);
        res.json({ success: true, message: 'Saved successfully' });
    } catch(e) {
        res.status(500).json({ success: false, message: e.message });
    }
});

module.exports = router;
