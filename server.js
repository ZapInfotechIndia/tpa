'use strict';

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');
const session = require('express-session');
const MemoryStore = require('memorystore')(session);
const path = require('path');
const fs = require('fs');
const config = require('./config');
const { apiLimiter } = require('./middleware/rateLimit');
const db = require('./database/db');

const app = express();

// Essential for Cloud platforms (Render, Railway, Fly.io, Cloudflare, Nginx)
app.set('trust proxy', 1);

// --- Security & parsing middleware ---
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      scriptSrcAttr: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
      imgSrc: ["'self'", "data:", "blob:"],
      connectSrc: ["'self'"]
    }
  }
}));

app.use(cors({
  origin: (origin, callback) => callback(null, true),
  credentials: true
}));
app.use(morgan('dev'));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// --- Session store ---
app.use(session({
  store: new MemoryStore({
    checkPeriod: config.SESSION_TIMEOUT
  }),
  secret: config.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: {
    maxAge: config.SESSION_TIMEOUT,
    httpOnly: true,
    sameSite: 'lax',
    secure: 'auto'
  }
}));

// --- Rate limiting ---
app.use('/api', apiLimiter);

// --- Health Check for Cloud Load Balancers ---
app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    service: 'hospital-tpa-commercial',
    timestamp: new Date().toISOString()
  });
});

// --- Commercial & Developer Routes ---
const commercialRoutes     = require('./routes/commercial');
const developerRoutes      = require('./routes/developer');
const phonepeWebhookRouter = require('./backend/phonepeWebhook');

app.use('/api/commercial', commercialRoutes);
app.use('/api/developer',  developerRoutes);
app.use('/api/webhooks',   phonepeWebhookRouter);

// --- Core Hospital TPA Desk Routes ---
const authRoutes             = require('./routes/auth');
const adminRoutes            = require('./routes/admin');
const submissionConfigRoutes = require('./routes/submission_config');
const admissionsRoutes       = require('./routes/admissions');
const doctorsRoutes          = require('./routes/doctors');
const documentsRoutes        = require('./routes/documents');
const dischargeRoutes        = require('./routes/discharge');
const settlementRoutes       = require('./routes/settlement');
const paymentRoutes          = require('./routes/payment');
const reconsiderationRoutes  = require('./routes/reconsideration');
const registerRoutes         = require('./routes/register');
const reportsRoutes          = require('./routes/reports');
const preauthRoutes          = require('./routes/preauth');
const insurersRoutes         = require('./routes/insurers');
const tariffsRoutes          = require('./routes/tariffs');
const aiRoutes               = require('./routes/ai');
const settingsRoutes         = require('./routes/settings');
const translateRoutes        = require('./routes/translate');
const mobileUploadRoutes     = require('./routes/mobile_upload');

app.use('/api/auth',              authRoutes);
app.use('/api/admin',             adminRoutes);
app.use('/api/submission-config', submissionConfigRoutes);
app.use('/api/admissions',        admissionsRoutes);
app.use('/api/doctors',           doctorsRoutes);
app.use('/api/insurers',          insurersRoutes);
app.use('/api/tariffs',           tariffsRoutes);
app.use('/api/documents',         documentsRoutes);
app.use('/api/discharge',         dischargeRoutes);
app.use('/api/settlement',        settlementRoutes);
app.use('/api/payment',           paymentRoutes);
app.use('/api/reconsideration',   reconsiderationRoutes);
app.use('/api/register',          registerRoutes);
app.use('/api/reports',           reportsRoutes);
app.use('/api/preauth',           preauthRoutes);
app.use('/api/ai',                aiRoutes);
app.use('/api/settings',          settingsRoutes);
app.use('/api/translate',         translateRoutes);
app.use('/api/mobile-upload',     mobileUploadRoutes);

// --- Static frontend with dynamic cache-busting ---
const BOOT_VERSION = Date.now().toString();

app.get('*.html', (req, res, next) => {
  const filePath = path.join(__dirname, 'public', req.path);
  if (!fs.existsSync(filePath)) return next();
  let html = fs.readFileSync(filePath, 'utf8');
  html = html.replace(/\?v=\d+/g, '?v=' + BOOT_VERSION);
  res.set({
    'Content-Type': 'text/html; charset=UTF-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
    'Pragma': 'no-cache',
    'Expires': '0'
  });
  res.send(html);
});

app.use(express.static(path.join(__dirname, 'public'), {
  etag: false,
  lastModified: false,
  setHeaders: (res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }
}));

// Root / SPA fallback
app.get('*', (req, res) => {
  if (!req.path.startsWith('/api')) {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
  } else {
    res.status(404).json({ success: false, error: 'API endpoint not found' });
  }
});

// --- Global error handler ---
app.use((err, req, res, next) => {
  console.error('[Server Error]', err.stack || err.message);
  res.status(500).json({ success: false, error: 'Internal server error' });
});

// --- Start server (await seeding first) ---
const seedDatabase = require('./database/seed');

async function start(customPort = null) {
  try {
    await seedDatabase;
    console.log('[DB] Commercial & TPA database ready at:', config.DB_PATH);
  } catch (err) {
    console.error('[DB] Seed error (non-fatal):', err.message);
  }

  const listenPort = customPort || config.PORT;
  const server = app.listen(listenPort, '0.0.0.0', () => {
    console.log('');
    console.log('  =======================================================');
    console.log(`  TPA Mitra Commercial  ->  http://0.0.0.0:${listenPort}`);
    console.log('  Default App Login     ->  admin / Admin@1234');
    console.log('  Onboarding Screen     ->  /activation.html');
    console.log('  Developer Console     ->  /developer.html');
    console.log('  =======================================================');
    console.log('');
  });

  process.on('SIGINT', () => {
    console.log('\n[Server] Shutting down...');
    server.close(() => {
      db.close();
      process.exit(0);
    });
  });

  process.on('SIGTERM', () => {
    console.log('\n[Server] SIGTERM received, shutting down...');
    server.close(() => {
      db.close();
      process.exit(0);
    });
  });

  return server;
}

if (require.main === module) {
  start().catch(err => {
    console.error('[Server] Fatal startup error:', err);
    process.exit(1);
  });
}

module.exports = { app, start };
