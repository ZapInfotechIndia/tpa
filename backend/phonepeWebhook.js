'use strict';

const express = require('express');
const commercialService = require('../services/commercialService');

const router = express.Router();

/**
 * PhonePe Server-to-Server (S2S) Webhook Listener
 * Validates X-VERIFY SHA256 checksum, enforces replay-attack protection,
 * and issues an RS256 license token on PAYMENT_SUCCESS.
 */
router.post('/phonepe/webhook', (req, res) => {
  try {
    const base64Response = req.body && req.body.response;
    const xVerify = req.headers['x-verify'];

    const result = commercialService.processPhonePeCallback({ base64Response, xVerify });
    if (!result.success && result.statusCode !== 200) {
      return res.status(result.statusCode).json({ success: false, error: result.error });
    }
    res.status(200).json(result);
  } catch (err) {
    console.error('[PhonePe Webhook] Error:', err);
    res.status(500).json({ success: false, error: 'Webhook Processing Failed' });
  }
});

module.exports = router;
