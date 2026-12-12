'use strict';

const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');
const QRCode = require('qrcode');
const db = require('../database/db');
const config = require('../config');
const { generateHWID } = require('../db/hwid');
const { generateLicenseToken } = require('../backend/licenseServer');
const { validateOfflineLicense } = require('../db/licenseValidator');

function getInstanceHWID() {
  return generateHWID();
}

function getLatestAnnouncement() {
  try {
    return db.get("SELECT announcement_id, version, title, message, severity, created_at FROM app_announcements WHERE is_active = 1 ORDER BY created_at DESC LIMIT 1") || null;
  } catch (e) {
    return null;
  }
}

function getCommercialStatus() {
  const row = db.get("SELECT * FROM commercial_license WHERE id = 1") || {};
  const seatsCountRow = db.get("SELECT COUNT(*) as cnt FROM registered_seats WHERE status = 'ACTIVE'");
  const activeSeats = seatsCountRow ? seatsCountRow.cnt : 0;
  const hwid = getInstanceHWID();

  let status = row.status || 'UNACTIVATED';
  let planTier = row.plan_tier || 'UNACTIVATED';
  let maxSeats = row.max_seats || config.DEFAULT_TRIAL_SEATS;
  let expiresAt = row.expires_at || null;
  let daysRemaining = 0;
  let isActivated = false;
  let validationReason = null;

  if (row.license_key) {
    const check = validateOfflineLicense(row.license_key, config.DB_PATH, false);
    if (check.valid) {
      isActivated = true;
      status = check.tier === 'TRIAL' ? 'TRIAL' : 'ACTIVE';
      planTier = check.tier || planTier;
      maxSeats = check.maxSeats || maxSeats;
      expiresAt = check.expiresAt || expiresAt;
      daysRemaining = check.daysRemaining;
    } else {
      validationReason = check.reason;
      status = check.reason === 'LICENSE_EXPIRED' ? 'EXPIRED' : 'UNACTIVATED';
      isActivated = false;
    }
  } else if (expiresAt && (status === 'TRIAL' || status === 'ACTIVE')) {
    const expMs = new Date(expiresAt).getTime();
    const diff = expMs - Date.now();
    if (diff > 0) {
      isActivated = true;
      daysRemaining = Math.ceil(diff / (1000 * 60 * 60 * 24));
    } else {
      status = 'EXPIRED';
      isActivated = false;
    }
  }

  // If license checking is explicitly bypassed via env (e.g. internal self-host)
  if (!config.REQUIRE_LICENSE_ACTIVATION && !isActivated) {
    isActivated = true;
    status = 'ACTIVE';
    planTier = 'SELF_HOSTED';
    daysRemaining = 3650;
  }

  return {
    isActivated,
    status,
    planTier,
    validationReason,
    hospitalName: row.hospital_name || '',
    ownerName: row.owner_name || '',
    phone: row.phone || '',
    email: row.email || '',
    address: row.address || '',
    eulaAccepted: Boolean(row.eula_accepted),
    otpVerified: Boolean(row.otp_verified),
    maxSeats,
    activeSeats,
    expiresAt,
    daysRemaining,
    hwid,
    otpTestMode: config.OTP_TEST_MODE,
    requireActivation: config.REQUIRE_LICENSE_ACTIVATION,
    announcement: getLatestAnnouncement()
  };
}

function sendOtp({ phone, email }) {
  if (!phone || !/^\d{10,15}$/.test(String(phone).replace(/\D/g, ''))) {
    throw new Error('Please enter a valid 10-digit mobile number.');
  }
  const cleanPhone = String(phone).replace(/\D/g, '').slice(-10);
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

  db.run(
    "INSERT INTO otp_verifications (id, phone, email, otp_code, expires_at, verified) VALUES (?, ?, ?, ?, ?, 0)",
    uuidv4(), cleanPhone, email || '', code, expiresAt
  );

  console.log(`[OTP] Generated verification OTP for ${cleanPhone}: ${code}`);

  return {
    success: true,
    message: config.OTP_TEST_MODE
      ? `Test Mode OTP sent to ${cleanPhone}: ${code}`
      : `Verification OTP sent to ${cleanPhone}`,
    otpPreview: config.OTP_TEST_MODE ? code : undefined
  };
}

function verifyOtpCode(phone, otp) {
  const cleanPhone = String(phone || '').replace(/\D/g, '').slice(-10);
  if (!cleanPhone || !otp) return false;

  const record = db.get(
    "SELECT * FROM otp_verifications WHERE phone = ? ORDER BY created_at DESC LIMIT 1",
    cleanPhone
  );
  if (!record) return false;
  if (String(record.otp_code).trim() !== String(otp).trim()) return false;
  if (new Date(record.expires_at).getTime() < Date.now()) return false;

  db.run("UPDATE otp_verifications SET verified = 1 WHERE id = ?", record.id);
  return true;
}

async function forwardLeadToGoogleSheets(payload) {
  if (!config.GOOGLE_SHEETS_WEBHOOK_URL) return;
  try {
    await fetch(config.GOOGLE_SHEETS_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, timestamp: new Date().toISOString() })
    });
  } catch (e) {
    console.warn('[Onboarding] Google Sheets webhook warning:', e.message);
  }
}

function checkAndRegisterSeat({ deviceId, deviceLabel, ipAddress, userAgent }) {
  const status = getCommercialStatus();
  if (!status.isActivated) {
    return { allowed: false, code: 'LICENSE_INACTIVE', message: 'Software license is not active.' };
  }

  const fingerprint = (deviceId && String(deviceId).trim()) || crypto
    .createHash('sha256')
    .update(`${ipAddress || 'unknown'}-${userAgent || 'browser'}`)
    .digest('hex')
    .slice(0, 24);

  const existingSeat = db.get("SELECT * FROM registered_seats WHERE device_fingerprint = ?", fingerprint);
  if (existingSeat) {
    if (existingSeat.status !== 'ACTIVE') {
      return { allowed: false, code: 'SEAT_REVOKED', message: 'This terminal seat has been revoked by administrator.' };
    }
    db.run("UPDATE registered_seats SET last_seen = CURRENT_TIMESTAMP, ip_address = ?, user_agent = ? WHERE seat_id = ?",
      ipAddress || existingSeat.ip_address, userAgent || existingSeat.user_agent, existingSeat.seat_id);
    return { allowed: true, seatId: existingSeat.seat_id, activeSeats: status.activeSeats, maxSeats: status.maxSeats };
  }

  const activeCount = db.get("SELECT COUNT(*) as cnt FROM registered_seats WHERE status = 'ACTIVE'").cnt;
  if (activeCount >= status.maxSeats) {
    return {
      allowed: false,
      code: 'SEATS_EXCEEDED',
      message: `Seat limit exceeded (${activeCount}/${status.maxSeats} machines registered). Contact Developer or upgrade plan for additional seats.`,
      activeSeats: activeCount,
      maxSeats: status.maxSeats
    };
  }

  const seatId = uuidv4();
  db.run(
    "INSERT INTO registered_seats (seat_id, device_fingerprint, device_label, ip_address, user_agent, status) VALUES (?, ?, ?, ?, ?, 'ACTIVE')",
    seatId, fingerprint, deviceLabel || 'Authorized Terminal', ipAddress || '', (userAgent || '').slice(0, 250)
  );

  return { allowed: true, seatId, activeSeats: activeCount + 1, maxSeats: status.maxSeats };
}

async function activateTrial({ hospitalName, ownerName, phone, email, address, otp, eulaAccepted, deviceId, ipAddress, userAgent }) {
  if (!eulaAccepted) {
    throw new Error('You must accept the EULA & Local Data Responsibility consent to continue.');
  }
  if (!hospitalName || !hospitalName.trim()) {
    throw new Error('Hospital / Clinic Name is required.');
  }
  if (!phone || !email) {
    throw new Error('Mobile Number and Email ID are required.');
  }

  const isOtpOk = verifyOtpCode(phone, otp);
  if (!isOtpOk) {
    throw new Error('Invalid or expired OTP. Please request a fresh OTP and verify.');
  }

  const cleanPhone = String(phone).replace(/\D/g, '').slice(-10);
  const hwid = getInstanceHWID();
  const trialDays = config.TRIAL_DAYS;
  const maxSeats = config.DEFAULT_TRIAL_SEATS;
  const token = generateLicenseToken({
    hospitalName: hospitalName.trim(),
    hwid,
    tier: 'TRIAL',
    maxSeats,
    validityDays: trialDays
  });

  const nowIso = new Date().toISOString();
  const expIso = new Date(Date.now() + trialDays * 24 * 60 * 60 * 1000).toISOString();

  db.transaction(() => {
    db.run(`
      INSERT INTO commercial_license (
        id, license_key, hospital_name, owner_name, phone, email, address,
        eula_accepted, eula_accepted_at, otp_verified, hwid, plan_tier,
        max_seats, trial_started_at, expires_at, status, updated_at
      ) VALUES (1, ?, ?, ?, ?, ?, ?, 1, ?, 1, ?, 'TRIAL', ?, ?, ?, 'TRIAL', CURRENT_TIMESTAMP)
      ON CONFLICT(id) DO UPDATE SET
        license_key = excluded.license_key,
        hospital_name = excluded.hospital_name,
        owner_name = excluded.owner_name,
        phone = excluded.phone,
        email = excluded.email,
        address = excluded.address,
        eula_accepted = 1,
        eula_accepted_at = excluded.eula_accepted_at,
        otp_verified = 1,
        hwid = excluded.hwid,
        plan_tier = 'TRIAL',
        max_seats = excluded.max_seats,
        trial_started_at = excluded.trial_started_at,
        expires_at = excluded.expires_at,
        status = 'TRIAL',
        updated_at = CURRENT_TIMESTAMP
    `, token, hospitalName.trim(), (ownerName || '').trim(), cleanPhone, email.trim(), (address || '').trim(), nowIso, hwid, maxSeats, nowIso, expIso);

    // Sync registered Hospital details into main hospitals table
    const existingHosp = db.get("SELECT hospital_id FROM hospitals LIMIT 1");
    if (existingHosp) {
      db.run(
        "UPDATE hospitals SET name = ?, phone = ?, address = ?, location = ? WHERE hospital_id = ?",
        hospitalName.trim(), cleanPhone, (address || '').trim(), (address || '').trim() || 'India', existingHosp.hospital_id
      );
    }
  });

  checkAndRegisterSeat({ deviceId, deviceLabel: 'Primary Admin Browser', ipAddress, userAgent });

  // Non-blocking Google Sheets CRM lead sync
  forwardLeadToGoogleSheets({
    event: 'TRIAL_ACTIVATED',
    hospitalName: hospitalName.trim(),
    ownerName: (ownerName || '').trim(),
    phone: cleanPhone,
    email: email.trim(),
    address: (address || '').trim(),
    hwid,
    expiresAt: expIso
  });

  return {
    success: true,
    licenseKey: token,
    status: getCommercialStatus()
  };
}

function activateLicenseKey({ licenseKey, eulaAccepted, deviceId, ipAddress, userAgent }) {
  if (!licenseKey || !licenseKey.trim()) {
    throw new Error('Please paste a valid License Key token.');
  }

  const check = validateOfflineLicense(licenseKey.trim(), config.DB_PATH, false);
  if (!check.valid) {
    throw new Error(`License validation failed: ${check.reason}`);
  }

  const hwid = getInstanceHWID();
  const hospName = check.hospitalName || 'Licensed Hospital';

  db.transaction(() => {
    db.run(`
      INSERT INTO commercial_license (
        id, license_key, hospital_name, eula_accepted, eula_accepted_at,
        hwid, plan_tier, max_seats, expires_at, status, updated_at
      ) VALUES (1, ?, ?, ?, CURRENT_TIMESTAMP, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(id) DO UPDATE SET
        license_key = excluded.license_key,
        hospital_name = COALESCE(NULLIF(excluded.hospital_name, ''), commercial_license.hospital_name),
        eula_accepted = CASE WHEN excluded.eula_accepted = 1 THEN 1 ELSE commercial_license.eula_accepted END,
        hwid = excluded.hwid,
        plan_tier = excluded.plan_tier,
        max_seats = excluded.max_seats,
        expires_at = excluded.expires_at,
        status = excluded.status,
        updated_at = CURRENT_TIMESTAMP
    `,
    licenseKey.trim(),
    hospName,
    eulaAccepted ? 1 : 1,
    hwid,
    check.tier || 'PRO',
    check.maxSeats || 5,
    check.expiresAt,
    check.tier === 'TRIAL' ? 'TRIAL' : 'ACTIVE');

    if (hospName && hospName !== 'Hospital Instance') {
      const existingHosp = db.get("SELECT hospital_id, name FROM hospitals LIMIT 1");
      if (existingHosp && (!existingHosp.name || existingHosp.name === 'Demo Multi-Specialty Hospital')) {
        db.run("UPDATE hospitals SET name = ? WHERE hospital_id = ?", hospName, existingHosp.hospital_id);
      }
    }
  });

  checkAndRegisterSeat({ deviceId, deviceLabel: 'Licensed Terminal', ipAddress, userAgent });

  return {
    success: true,
    status: getCommercialStatus()
  };
}

async function createPaymentOrder({ planTier = 'PRO', hospitalName, phone, email }) {
  const plans = {
    PRO: { tier: 'PRO', maxSeats: 5, validityDays: 365, amountInr: 9999 },
    ENTERPRISE: { tier: 'ENTERPRISE', maxSeats: 20, validityDays: 365, amountInr: 24999 }
  };
  const selected = plans[String(planTier).toUpperCase()] || plans.PRO;
  const current = getCommercialStatus();
  const txId = `TXN_${Date.now()}_${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const hName = hospitalName || current.hospitalName || 'Hospital Customer';

  db.run(`
    INSERT INTO payment_transactions (transaction_id, hospital_name, phone, email, hwid, plan_tier, max_seats, validity_days, amount_inr, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')
  `, txId, hName, phone || current.phone || '', email || current.email || '', current.hwid, selected.tier, selected.maxSeats, selected.validityDays, selected.amountInr);

  const upiUri = `upi://pay?pa=tpamitra@upi&pn=TPA%20Mitra%20Commercial&tr=${txId}&tn=${encodeURIComponent(selected.tier + ' License')}&am=${selected.amountInr}&cu=INR`;
  const qrDataUrl = await QRCode.toDataURL(upiUri, { width: 240, margin: 2 });

  // Prepare deterministic PhonePe-compatible test webhook payload so Cloud testers can simulate callback cleanly
  const webhookPayloadObj = {
    success: true,
    code: 'PAYMENT_SUCCESS',
    data: {
      merchantTransactionId: txId,
      transactionId: 'PG_' + txId,
      amount: selected.amountInr * 100,
      state: 'COMPLETED'
    }
  };
  const base64Response = Buffer.from(JSON.stringify(webhookPayloadObj)).toString('base64');
  const checksum = crypto
    .createHash('sha256')
    .update(base64Response + '/v3/webhook' + config.PHONEPE_SALT_KEY)
    .digest('hex') + '###' + config.PHONEPE_SALT_INDEX;

  return {
    success: true,
    transactionId: txId,
    plan: selected,
    qrDataUrl,
    upiUri,
    testCallbackPayload: {
      response: base64Response,
      xVerify: checksum
    }
  };
}

function processPhonePeCallback({ base64Response, xVerify }) {
  if (!base64Response || !xVerify) {
    return { statusCode: 400, success: false, error: 'Missing payload or X-VERIFY checksum header' };
  }

  const checksumData = base64Response + '/v3/webhook' + config.PHONEPE_SALT_KEY;
  const calculatedChecksum = crypto.createHash('sha256').update(checksumData).digest('hex') + '###' + config.PHONEPE_SALT_INDEX;

  if (calculatedChecksum !== xVerify) {
    return { statusCode: 403, success: false, error: 'Invalid X-VERIFY signature checksum' };
  }

  const payload = JSON.parse(Buffer.from(base64Response, 'base64').toString('utf8'));
  const merchantTransactionId = payload && payload.data && payload.data.merchantTransactionId;
  if (!merchantTransactionId) {
    return { statusCode: 400, success: false, error: 'Missing merchantTransactionId' };
  }

  const txRecord = db.get("SELECT * FROM payment_transactions WHERE transaction_id = ?", merchantTransactionId);
  if (!txRecord) {
    return { statusCode: 404, success: false, error: 'Transaction record not found' };
  }

  // Replay-attack prevention
  if (txRecord.status === 'SUCCESS') {
    return {
      statusCode: 200,
      success: true,
      alreadyProcessed: true,
      licenseKey: txRecord.issued_token,
      status: getCommercialStatus()
    };
  }

  if (payload.code === 'PAYMENT_SUCCESS') {
    const newLicenseToken = generateLicenseToken({
      hospitalName: txRecord.hospital_name || 'Licensed Hospital',
      hwid: txRecord.hwid || getInstanceHWID(),
      tier: txRecord.plan_tier || 'PRO',
      maxSeats: txRecord.max_seats || 5,
      validityDays: txRecord.validity_days || 365
    });

    const check = validateOfflineLicense(newLicenseToken, config.DB_PATH, false);

    db.transaction(() => {
      db.run(
        "UPDATE payment_transactions SET status = 'SUCCESS', gateway_ref = ?, issued_token = ?, updated_at = CURRENT_TIMESTAMP WHERE transaction_id = ?",
        payload.data.transactionId || '', newLicenseToken, merchantTransactionId
      );

      db.run(`
        UPDATE commercial_license SET
          license_key = ?,
          plan_tier = ?,
          max_seats = ?,
          expires_at = ?,
          status = 'ACTIVE',
          updated_at = CURRENT_TIMESTAMP
        WHERE id = 1
      `, newLicenseToken, txRecord.plan_tier || 'PRO', txRecord.max_seats || 5, check.expiresAt);
    });

    return {
      statusCode: 200,
      success: true,
      licenseKey: newLicenseToken,
      status: getCommercialStatus()
    };
  }

  db.run("UPDATE payment_transactions SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE transaction_id = ?", payload.code || 'FAILED', merchantTransactionId);
  return { statusCode: 200, success: false, code: payload.code };
}

module.exports = {
  getInstanceHWID,
  getCommercialStatus,
  sendOtp,
  verifyOtpCode,
  activateTrial,
  activateLicenseKey,
  checkAndRegisterSeat,
  createPaymentOrder,
  processPhonePeCallback
};
