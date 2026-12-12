'use strict';

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { validateOfflineLicense } = require('./db/licenseValidator');
const { generateHWID } = require('./db/hwid');

let mainWindow;
let serverInstance;

async function createMainWindow(port, targetPage) {
  if (mainWindow) {
    mainWindow.loadURL(`http://127.0.0.1:${port}/${targetPage}`);
    return;
  }

  mainWindow = new BrowserWindow({
    width: 1366,
    height: 860,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  await mainWindow.loadURL(`http://127.0.0.1:${port}/${targetPage}`);
}

ipcMain.handle('get-hwid', () => generateHWID());

ipcMain.handle('activate-license', (event, token) => {
  try {
    const config = require('./config');
    const commercialService = require('./services/commercialService');
    const result = commercialService.activateLicenseKey({ licenseKey: token, eulaAccepted: true });
    if (result.success) {
      fs.writeFileSync(path.join(config.DATA_DIR, 'license.key'), token, 'utf8');
      return { success: true };
    }
    return { success: false, error: 'Activation failed' };
  } catch (err) {
    return { success: false, error: err.message || 'Activation failed' };
  }
});

ipcMain.handle('get-license-status', () => {
  const commercialService = require('./services/commercialService');
  return commercialService.getCommercialStatus();
});

app.whenReady().then(async () => {
  // Store local persistent DB & files inside Electron userData directory
  process.env.DATA_DIR = path.join(app.getPath('userData'), 'tpa-mitra-data');
  const { start } = require('./server');
  const commercialService = require('./services/commercialService');

  const port = process.env.PORT || 3000;
  serverInstance = await start(port);

  const status = commercialService.getCommercialStatus();
  const targetPage = (status.isActivated || !status.requireActivation) ? 'index.html' : 'activation.html';
  await createMainWindow(port, targetPage);
});

app.on('window-all-closed', () => {
  if (serverInstance) {
    try { serverInstance.close(); } catch (e) {}
  }
  if (process.platform !== 'darwin') app.quit();
});
