'use strict';

const { execSync } = require('child_process');
const crypto = require('crypto');
const os = require('os');
const fs = require('fs');
const path = require('path');

/**
 * Generates a deterministic SHA-256 hardware/instance fingerprint.
 * Works across Windows, Linux, macOS, and Cloud containers (Render/Railway/Docker).
 */
function generateHWID() {
  try {
    const platform = os.platform();
    let hwInfo = '';

    if (platform === 'win32') {
      try {
        const cpuId = execSync('wmic cpu get processorid', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().split('\n')[1]?.trim() || '';
        const baseBoard = execSync('wmic baseboard get serialnumber', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().split('\n')[1]?.trim() || '';
        const diskSerial = execSync('wmic diskdrive get serialnumber', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().split('\n')[1]?.trim() || '';
        if (cpuId || baseBoard || diskSerial) {
          hwInfo = `${cpuId}-${baseBoard}-${diskSerial}`;
        }
      } catch (e) {
        // Fallback below if wmic unavailable on newer Windows 11 builds
      }
    } else if (platform === 'linux') {
      const parts = [];
      for (const f of ['/etc/machine-id', '/sys/class/dmi/id/product_uuid']) {
        try {
          if (fs.existsSync(f)) parts.push(fs.readFileSync(f, 'utf8').trim());
        } catch (e) {}
      }
      if (parts.length > 0) hwInfo = parts.join('-');
    } else if (platform === 'darwin') {
      try {
        hwInfo = execSync("ioreg -rd1 -c IOPlatformExpertDevice | awk '/IOPlatformUUID/ { print $3 }'", { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
      } catch (e) {}
    }

    if (!hwInfo) {
      const cpus = os.cpus();
      const cpuModel = cpus && cpus[0] ? cpus[0].model : 'generic-cpu';
      hwInfo = `${os.hostname()}-${os.arch()}-${cpuModel}-${process.env.RENDER_SERVICE_ID || process.env.RAILWAY_SERVICE_ID || 'local'}`;
    }

    return crypto.createHash('sha256').update(hwInfo).digest('hex').slice(0, 32).toUpperCase();
  } catch (error) {
    const fallback = `${os.hostname()}-${os.arch()}`;
    return crypto.createHash('sha256').update(fallback).digest('hex').slice(0, 32).toUpperCase();
  }
}

module.exports = { generateHWID };
