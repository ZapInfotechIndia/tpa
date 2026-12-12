# TPA Mitra Commercial — Cloud Upload & Test Guide

This folder (`hospital-tpa-commercial`) is a complete, cloud-ready commercial release of **Hospital TPA Desk (TPA Mitra)**.

## What Is Included
- **Full Updated Core App**: All latest modules from `hospital-tpa-desk` (Admissions, AI Universal Scanner with Folder Delete + Dynamic Language Dialogs, Pre-Auth PDF Engine with Vector Checkmarks + 36 Bundled Insurer Templates & 2,260 Mappings, Patient Folder with AI Document Studio using `gemini-3.5-flash-lite`, Discharge, Settlement, Payments, Reconsideration, Master Register, Admin Panel, System Settings).
- **Zero-PII Clean Seed**: All real patient records and private hospital API keys are stripped cleanly; a starter catalog of **59 Insurers & 36 Pre-Auth Templates** is automatically loaded into SQLite on first boot.
- **Commercial Onboarding & Licensing**:
  - `/activation.html`: EULA consent + Hospital Registration + Mobile OTP verification + **30-Day Free Trial** activation + **RS256 License Key** activation + **PhonePe / UPI QR Payment Simulator**.
  - `/developer.html`: Protected **Developer 2FA Console** (`DevMaster@2026` / PIN `246810`) to issue signed RS256 license keys, monitor/revoke device seats, inspect payment transactions, and broadcast software update notices.
- **Zero Native C++ Dependencies**: Uses Node.js 24 built-in `node:sqlite`, so `npm install` runs cleanly on any Linux/Docker cloud host without Python/node-gyp build errors.

## Cloud Deployment Options

### Option 1: Render.com (Recommended for Testing)
1. Push this `hospital-tpa-commercial` folder to a private GitHub repo (or use Docker).
2. On Render, choose **New -> Blueprint** (auto-reads `render.yaml`) OR **New -> Web Service**:
   - **Runtime:** Node (requires Node >= 22.5 / Node 24) or Docker (`Dockerfile`)
   - **Build Command:** `npm install --omit=dev`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
   - **Persistent Disk:** Mount `/app/data` (so SQLite DB, uploaded documents, and RSA keys persist across restarts).

### Option 2: Railway / Fly.io / VPS Docker
```bash
docker build -t tpa-mitra-commercial .
docker run -d -p 3000:3000 -v tpa_data:/app/data --name tpa-mitra tpa-mitra-commercial
```

## Quick Cloud Test Flow
1. Open your deployed URL (`https://your-app-url/`).
2. You will automatically land on **`/activation.html`** (EULA + Registration + OTP).
3. Tick the **I Agree** EULA checkbox, fill Hospital Name, Mobile Number, and Email -> click **Send OTP** (in `OTP_TEST_MODE=true`, the test OTP auto-displays & fills!).
4. Click **Accept EULA & Activate 30-Day Free Trial**.
5. Log in with default credentials: **`admin` / `Admin@1234`**.
6. Configure Gemini API Key in **System Settings** (`/settings.html`) to test AI Autofill & Document Studio.
7. Visit **`/developer.html`** (`DevMaster@2026` / PIN `246810`) to test issuing PRO/ENTERPRISE RS256 keys, multi-seat controls, and update broadcasts.
8. Also test upgrading via **Tab 2 (PhonePe Test Webhook)** inside `/activation.html`!
