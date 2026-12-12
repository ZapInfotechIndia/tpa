const fs = require('fs');
const path = require('path');
const config = require('../config');
const { spawn } = require('child_process');
const db = require('../database/db');

const getStorageBase = () => {
  try {
    const setting = db.get("SELECT setting_value FROM system_settings WHERE setting_key = 'storage_base_path'");
    if (setting && setting.setting_value && !(process.platform !== 'win32' && /^[a-zA-Z]:\\/.test(setting.setting_value))) {
      return setting.setting_value;
    }
  } catch (e) {}
  return config.STORAGE_BASE;
};

const getUniversalScannerDir = () => {
  const dir = config.UNIVERSAL_SCANNER_DIR || path.join(getStorageBase(), 'universal_scanner');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
};

const resolveTemplatePath = (tplPath) => {
  if (!tplPath) return null;
  if (fs.existsSync(tplPath)) return tplPath;
  const basename = path.basename(String(tplPath).replace(/\\/g, '/'));
  const inStorage = path.join(getStorageBase(), 'templates', basename);
  if (fs.existsSync(inStorage)) return inStorage;
  const inSeed = path.join(__dirname, '..', 'seed_data', 'templates', basename);
  if (fs.existsSync(inSeed)) return inSeed;
  return tplPath;
};

const getPatientPath = (uhid, ipdNumber, year) => {
  let patName = 'Unknown';
  if (uhid) {
    const pat = db.get("SELECT first_name, last_name FROM patients WHERE uhid = ? OR patient_id = ?", uhid, uhid);
    if (pat) {
      patName = ((pat.first_name || '') + ' ' + (pat.last_name || '')).trim();
    }
  }
  const folderName = (ipdNumber + ' - ' + patName).replace(/[^a-zA-Z0-9 _-]/g, '');
  return path.join(getStorageBase(), 'patients', folderName);
};

const ensurePatientFolders = (uhid, ipdNumber, year) => {
  const basePath = getPatientPath(uhid, ipdNumber, year);
  const folders = [
    'Admission', 'PreAuthorization', 'Clinical', 'Investigation',
    'Discharge', 'Settlement', 'Payment', 'Reconsideration', 'Other'
  ];
  
  folders.forEach(folder => {
    const dir = path.join(basePath, folder);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  });
  return basePath;
};

const ensurePatientFoldersAsync = async (uhid, ipdNumber, year) => {
  const basePath = getPatientPath(uhid, ipdNumber, year);
  const folders = [
    'Admission', 'PreAuthorization', 'Clinical', 'Investigation',
    'Discharge', 'Settlement', 'Payment', 'Reconsideration', 'Other'
  ];
  
  for (const folder of folders) {
    const dir = path.join(basePath, folder);
    await fs.promises.mkdir(dir, { recursive: true }).catch(() => {});
  }
  return basePath;
};

const getFilePath = (uhid, ipdNumber, year, category, filename) => {
  return path.join(getPatientPath(uhid, ipdNumber, year), category, filename);
};

const sanitizeFilename = (original) => {
  const ext = path.extname(original);
  const basename = path.basename(original, ext).replace(/[^a-zA-Z0-9_\\-]/g, '_');
  return basename + '_' + Date.now() + ext;
};

const validateFileType = (mimetype, originalname) => {
  const ext = path.extname(originalname).toLowerCase().slice(1);
  const isValidExt = config.ALLOWED_EXTENSIONS.includes(ext);
  const isValidMime = config.ALLOWED_MIMETYPES.includes(mimetype);
  return isValidExt && isValidMime;
};

const getRelativePath = (fullPath) => {
  return path.relative(getStorageBase(), fullPath);
};

const openFolderInExplorer = (targetPath) => {
  if (process.platform === 'win32') {
    try {
      if (fs.existsSync(targetPath)) {
        const stat = fs.statSync(targetPath);
        if (stat.isFile()) {
          spawn('explorer.exe', [`/select,${targetPath}`], { detached: true });
          return;
        }
      } else {
        fs.mkdirSync(targetPath, { recursive: true });
      }
      spawn('explorer.exe', [targetPath], { detached: true });
    } catch (e) {
      spawn('explorer.exe', [targetPath], { detached: true });
    }
  }
};

module.exports = {
  getStorageBase,
  getUniversalScannerDir,
  resolveTemplatePath,
  getPatientPath,
  ensurePatientFolders,
  ensurePatientFoldersAsync,
  getFilePath,
  sanitizeFilename,
  validateFileType,
  getRelativePath,
  openFolderInExplorer
};
