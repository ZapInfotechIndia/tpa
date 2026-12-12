const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const db = require('../database/db');
const { requireAuth } = require('../middleware/auth');
const { loginLimiter } = require('../middleware/rateLimit');
const { auditMiddleware } = require('../middleware/audit');
const { resolveLandingContext } = require('../services/landingResolver');
const commercialService = require('../services/commercialService');
const config = require('../config');

router.use(auditMiddleware);

router.post('/login', loginLimiter, async (req, res) => {
  try {
    const { username, password, deviceId, deviceLabel } = req.body;
    if (!username || !password) return res.status(400).json({ success: false, error: 'Username and password required' });

    if (config.REQUIRE_LICENSE_ACTIVATION) {
      const licStatus = commercialService.getCommercialStatus();
      if (!licStatus.isActivated) {
        return res.status(402).json({
          success: false,
          code: 'LICENSE_REQUIRED',
          error: 'Software license is not activated or has expired. Please activate via Onboarding.'
        });
      }
      const seatCheck = commercialService.checkAndRegisterSeat({
        deviceId,
        deviceLabel: deviceLabel || `Operator (${username})`,
        ipAddress: req.ip,
        userAgent: req.headers['user-agent']
      });
      if (!seatCheck.allowed) {
        return res.status(403).json({
          success: false,
          code: seatCheck.code || 'SEATS_EXCEEDED',
          error: seatCheck.message
        });
      }
    }

    const user = db.get("SELECT * FROM users WHERE username = ?", username);
    if (!user) return res.status(401).json({ success: false, error: 'Invalid credentials' });
    
    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      return res.status(423).json({ success: false, error: 'Account locked due to too many failed attempts. Try again in 15 minutes.' });
    }
    
    if (user.is_active === 0) {
      return res.status(401).json({ success: false, error: 'Account deactivated' });
    }

    const match = await bcrypt.compare(password, user.password_hash);
    
    if (!match) {
      const attempts = user.failed_attempts + 1;
      let lockedUntil = null;
      if (attempts >= 5) {
        lockedUntil = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      }
      db.run("UPDATE users SET failed_attempts = ?, locked_until = ? WHERE user_id = ?", attempts, lockedUntil, user.user_id);
      return res.status(401).json({ success: false, error: 'Invalid credentials' });
    }

    db.run("UPDATE users SET last_login = CURRENT_TIMESTAMP, failed_attempts = 0, locked_until = NULL WHERE user_id = ?", user.user_id);
    
    req.session.userId = user.user_id;
    req.session.username = user.username;
    req.session.role = user.role;
    req.session.fullName = user.full_name;

    req.audit('LOGIN', 'User', user.user_id, 'User logged in');

    // Resolve Default Landing context (IP Priority 1 -> Email Priority 2 -> Default)
    const landing = resolveLandingContext(req, {
      username: user.username,
      email: user.email || (user.username.includes('@') ? user.username : null)
    });

    res.json({
      success: true,
      data: {
        user_id: user.user_id,
        username: user.username,
        role: user.role,
        full_name: user.full_name,
        destination: landing.destination,
        resolved_insurer_id: landing.insurer_id,
        resolution_method: landing.method,
        conflict: landing.conflict,
        conflict_reason: landing.conflict_reason
      }
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, error: 'Server error' });
  }
});

router.post('/logout', requireAuth, (req, res) => {
  req.audit('LOGOUT', 'User', req.session.userId, 'User logged out');
  req.session.destroy(err => {
    if (err) return res.status(500).json({ success: false, error: 'Could not log out' });
    res.json({ success: true });
  });
});

router.get('/me', requireAuth, (req, res) => {
  const user = db.get("SELECT * FROM users WHERE user_id = ?", req.session.userId);
  const landing = resolveLandingContext(req, {
    username: req.session.username,
    email: (user && user.email) || (req.session.username && req.session.username.includes('@') ? req.session.username : null)
  });

  res.json({
    success: true,
    data: {
      user_id: req.session.userId,
      username: req.session.username,
      role: req.session.role,
      full_name: req.session.fullName,
      destination: landing.destination,
      resolved_insurer_id: landing.insurer_id,
      resolution_method: landing.method,
      conflict: landing.conflict,
      conflict_reason: landing.conflict_reason
    }
  });
});

router.post('/change-password', requireAuth, async (req, res) => {
  try {
    const { oldPassword, newPassword } = req.body;
    const user = db.get("SELECT * FROM users WHERE user_id = ?", req.session.userId);
    
    const match = await bcrypt.compare(oldPassword, user.password_hash);
    if (!match) return res.status(400).json({ success: false, error: 'Incorrect old password' });
    
    const hash = await bcrypt.hash(newPassword, 12);
    db.run("UPDATE users SET password_hash = ? WHERE user_id = ?", hash, user.user_id);
    
    req.audit('UPDATE', 'User', user.user_id, 'User changed password');
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, error: 'Server error' });
  }
});

module.exports = router;
