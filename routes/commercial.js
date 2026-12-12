'use strict';

const express = require('express');
const router = express.Router();
const commercialService = require('../services/commercialService');
const { getPublicKey } = require('../backend/licenseServer');

// Public commercial status (used by login, activation, and header badge)
router.get('/status', (req, res) => {
  try {
    const status = commercialService.getCommercialStatus();
    res.json({ success: true, data: status });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get('/public-key', (req, res) => {
  try {
    res.type('text/plain').send(getPublicKey());
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post('/send-otp', (req, res) => {
  try {
    const { phone, email } = req.body || {};
    const result = commercialService.sendOtp({ phone, email });
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

router.post('/activate-trial', async (req, res) => {
  try {
    const {
      hospitalName,
      ownerName,
      phone,
      email,
      address,
      otp,
      eulaAccepted,
      deviceId
    } = req.body || {};

    const result = await commercialService.activateTrial({
      hospitalName,
      ownerName,
      phone,
      email,
      address,
      otp,
      eulaAccepted,
      deviceId,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

router.post('/activate-key', (req, res) => {
  try {
    const { licenseKey, eulaAccepted, deviceId } = req.body || {};
    const result = commercialService.activateLicenseKey({
      licenseKey,
      eulaAccepted,
      deviceId,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

router.post('/register-seat', (req, res) => {
  try {
    const { deviceId, deviceLabel } = req.body || {};
    const result = commercialService.checkAndRegisterSeat({
      deviceId,
      deviceLabel,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent']
    });
    if (!result.allowed) {
      return res.status(403).json({ success: false, ...result });
    }
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.post('/create-payment', async (req, res) => {
  try {
    const { planTier, hospitalName, phone, email } = req.body || {};
    const order = await commercialService.createPaymentOrder({ planTier, hospitalName, phone, email });
    res.json(order);
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

router.post('/simulate-payment-success', (req, res) => {
  try {
    const { response, xVerify } = req.body || {};
    const result = commercialService.processPhonePeCallback({ base64Response: response, xVerify });
    res.status(result.statusCode || 200).json(result);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
