-- commercial_schema.sql (Commercial Licensing, Onboarding, Multi-Seat, Payments & Announcements)

CREATE TABLE IF NOT EXISTS commercial_license (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  license_key TEXT,
  hospital_name TEXT,
  owner_name TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  eula_accepted INTEGER DEFAULT 0,
  eula_accepted_at DATETIME,
  otp_verified INTEGER DEFAULT 0,
  hwid TEXT,
  plan_tier TEXT DEFAULT 'UNACTIVATED',
  max_seats INTEGER DEFAULT 2,
  trial_started_at DATETIME,
  expires_at DATETIME,
  status TEXT DEFAULT 'UNACTIVATED',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS otp_verifications (
  id TEXT PRIMARY KEY,
  phone TEXT,
  email TEXT,
  otp_code TEXT NOT NULL,
  expires_at DATETIME NOT NULL,
  verified INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS registered_seats (
  seat_id TEXT PRIMARY KEY,
  device_fingerprint TEXT UNIQUE NOT NULL,
  device_label TEXT,
  ip_address TEXT,
  user_agent TEXT,
  status TEXT DEFAULT 'ACTIVE',
  first_seen DATETIME DEFAULT CURRENT_TIMESTAMP,
  last_seen DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS payment_transactions (
  transaction_id TEXT PRIMARY KEY,
  hospital_name TEXT,
  phone TEXT,
  email TEXT,
  hwid TEXT,
  plan_tier TEXT DEFAULT 'PRO',
  max_seats INTEGER DEFAULT 5,
  validity_days INTEGER DEFAULT 365,
  amount_inr REAL DEFAULT 9999,
  status TEXT DEFAULT 'PENDING',
  gateway TEXT DEFAULT 'PHONEPE',
  gateway_ref TEXT,
  issued_token TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS app_announcements (
  announcement_id TEXT PRIMARY KEY,
  version TEXT,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  severity TEXT DEFAULT 'info',
  is_active INTEGER DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  migrated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
