'use strict';

const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const db = require('../database/db');
const config = require('../config');
const commercialService = require('../services/commercialService');
const { generateLicenseToken } = require('../backend/licenseServer');

function requireDeveloper(req, res, next) {
  if (!req.session || !req.session.isDeveloper) {
    return res.status(401).json({ success: false, error: 'Developer authentication required' });
  }
  next();
}

router.post('/login', (req, res) => {
  const { password, pin } = req.body || {};
  if (password !== config.DEVELOPER_PASSWORD) {
    return res.status(401).json({ success: false, message: 'Invalid Developer Password' });
  }
  if (config.DEVELOPER_PIN && pin !== config.DEVELOPER_PIN) {
    return res.status(401).json({ success: false, message: 'Invalid 2FA Security PIN' });
  }
  req.session.isDeveloper = true;
  res.json({ success: true, message: 'Developer access granted' });
});

router.post('/logout', (req, res) => {
  if (req.session) req.session.isDeveloper = false;
  res.json({ success: true });
});

router.get('/me', (req, res) => {
  res.json({ success: true, isDeveloper: Boolean(req.session && req.session.isDeveloper) });
});

router.get('/overview', requireDeveloper, (req, res) => {
  const license = commercialService.getCommercialStatus();
  const seats = db.all("SELECT * FROM registered_seats ORDER BY first_seen DESC");
  const transactions = db.all("SELECT * FROM payment_transactions ORDER BY created_at DESC LIMIT 25");
  const announcements = db.all("SELECT * FROM app_announcements ORDER BY created_at DESC LIMIT 10");
  res.json({
    success: true,
    data: { license, seats, transactions, announcements }
  });
});

router.post('/issue-license', requireDeveloper, (req, res) => {
  try {
    const { hospitalName, hwid, tier = 'PRO', maxSeats = 5, validityDays = 365, applyImmediately = true } = req.body || {};
    const targetHwid = (hwid && hwid.trim()) || commercialService.getInstanceHWID();
    const token = generateLicenseToken({
      hospitalName: (hospitalName && hospitalName.trim()) || 'Authorized Hospital',
      hwid: targetHwid,
      tier,
      maxSeats: Number(maxSeats) || 5,
      validityDays: Number(validityDays) || 365
    });

    if (applyImmediately) {
      commercialService.activateLicenseKey({ licenseKey: token, eulaAccepted: true });
    }

    res.json({
      success: true,
      licenseKey: token,
      applied: Boolean(applyImmediately),
      status: commercialService.getCommercialStatus()
    });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

router.post('/seats/:seatId/revoke', requireDeveloper, (req, res) => {
  db.run("UPDATE registered_seats SET status = 'REVOKED' WHERE seat_id = ?", req.params.seatId);
  res.json({ success: true, message: 'Device seat revoked' });
});

router.post('/seats/:seatId/restore', requireDeveloper, (req, res) => {
  db.run("UPDATE registered_seats SET status = 'ACTIVE' WHERE seat_id = ?", req.params.seatId);
  res.json({ success: true, message: 'Device seat restored' });
});

router.post('/announcement', requireDeveloper, (req, res) => {
  const { version = '2.0.0', title, message, severity = 'update' } = req.body || {};
  if (!title || !message) {
    return res.status(400).json({ success: false, message: 'Title and message are required' });
  }
  const id = uuidv4();
  db.run("UPDATE app_announcements SET is_active = 0");
  db.run(
    "INSERT INTO app_announcements (announcement_id, version, title, message, severity, is_active) VALUES (?, ?, ?, ?, ?, 1)",
    id, version, title, message, severity
  );
  res.json({ success: true, announcementId: id });
});

router.post('/announcement/clear', requireDeveloper, (req, res) => {
  db.run("UPDATE app_announcements SET is_active = 0");
  res.json({ success: true });
});

module.exports = router;
