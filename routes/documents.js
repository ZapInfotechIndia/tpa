const express = require('express');
const router = express.Router();
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');
const db = require('../database/db');
const { requireAuth } = require('../middleware/auth');
const { auditMiddleware } = require('../middleware/audit');
const fileStorage = require('../services/fileStorage');
const fs = require('fs');
const path = require('path');
const config = require('../config');
const crypto = require('crypto');

const upload = multer({ 
  dest: path.join(require('os').tmpdir(), 'hptpa_uploads'),
  limits: { fileSize: config.MAX_FILE_SIZE }
});

router.use(requireAuth, auditMiddleware);

router.get('/:admissionId', (req, res) => {
  const docs = db.all("SELECT * FROM documents WHERE admission_id = ? AND is_deleted = 0 ORDER BY upload_date DESC", req.params.admissionId);
  res.json({ success: true, data: docs });
});

router.post('/:admissionId', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, error: 'No file uploaded' });
  
  try {
    const admission = db.get("SELECT a.*, p.uhid FROM admissions a JOIN patients p ON a.patient_id = p.patient_id WHERE a.admission_id = ?", req.params.admissionId);
    if (!admission) {
      await fs.promises.unlink(req.file.path).catch(() => {});
      return res.status(404).json({ success: false, error: 'Admission not found' });
    }

    if (!fileStorage.validateFileType(req.file.mimetype, req.file.originalname)) {
      await fs.promises.unlink(req.file.path).catch(() => {});
      return res.status(400).json({ success: false, error: 'Invalid file type' });
    }

    const category = req.body.category || 'Other';
    const storedFilename = fileStorage.sanitizeFilename(req.file.originalname);
    
    // Ensure patient folders AND category subfolder exist asynchronously
    await fileStorage.ensurePatientFoldersAsync(admission.uhid, admission.ipd_number, admission.ipd_year);
    const destPath = fileStorage.getFilePath(admission.uhid, admission.ipd_number, admission.ipd_year, category, storedFilename);
    
    // Also ensure the specific category directory exists
    const destDir = path.dirname(destPath);
    await fs.promises.mkdir(destDir, { recursive: true }).catch(() => {});
    
    // Calculate hash via stream to avoid buffering large files in memory
    const hash = crypto.createHash('sha256');
    const readStream = fs.createReadStream(req.file.path);
    const checksum = await new Promise((resolve, reject) => {
        readStream.on('data', chunk => hash.update(chunk));
        readStream.on('end', () => resolve(hash.digest('hex')));
        readStream.on('error', reject);
    });
    
    // Copy and unlink async
    await fs.promises.copyFile(req.file.path, destPath);
    await fs.promises.unlink(req.file.path).catch(() => {});

    const docId = uuidv4();
    db.run(`
      INSERT INTO documents (document_id, admission_id, category, original_filename, stored_filename, file_path, file_size, mime_type, uploaded_by, checksum)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, docId, admission.admission_id, category, req.file.originalname, storedFilename, destPath, req.file.size, req.file.mimetype, req.session.userId, checksum);

    req.audit('CREATE', 'Document', docId, 'Uploaded document');
    res.json({ success: true, data: { documentId: docId } });
  } catch (err) {
    console.error('[Upload Error]', err);
    // Clean up temp file if it still exists
    try { if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path); } catch(e) {}
    res.status(500).json({ success: false, error: 'Upload failed: ' + err.message });
  }
});

router.delete('/:documentId', (req, res) => {
  if (req.session.role !== 'ADMIN') return res.status(403).json({ success: false, error: 'Admin only' });
  db.run("UPDATE documents SET is_deleted = 1, deleted_by = ?, deleted_at = CURRENT_TIMESTAMP WHERE document_id = ?", req.session.userId, req.params.documentId);
  req.audit('DELETE', 'Document', req.params.documentId, 'Deleted document');
  res.json({ success: true });
});

router.get('/:documentId/download', (req, res) => {
  const doc = db.get("SELECT * FROM documents WHERE document_id = ? AND is_deleted = 0", req.params.documentId);
  if (!doc || !fs.existsSync(doc.file_path)) return res.status(404).json({ success: false, error: 'File not found' });
  res.download(doc.file_path, doc.original_filename);
});

router.get('/:documentId/preview', async (req, res) => {
  const doc = db.get("SELECT * FROM documents WHERE document_id = ? AND is_deleted = 0", req.params.documentId);
  if (!doc || !fs.existsSync(doc.file_path)) return res.status(404).json({ success: false, error: 'File not found' });

  // Auto-launch native print dialog for PDF documents if ?print=1 is requested
  if (req.query.print === '1' && (doc.mime_type === 'application/pdf' || doc.file_path.toLowerCase().endsWith('.pdf'))) {
    try {
      const { PDFDocument, PDFName } = require('pdf-lib');
      const existingPdfBytes = fs.readFileSync(doc.file_path);
      const pdfDoc = await PDFDocument.load(existingPdfBytes, { ignoreEncryption: true });
      const actionDict = pdfDoc.context.obj({
        S: 'JavaScript',
        JS: 'print({bUI: true, bSilent: false, bShrinkToFit: true});'
      });
      pdfDoc.catalog.set(PDFName.of('OpenAction'), actionDict);
      const pdfBytes = await pdfDoc.save({ useObjectStreams: false });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'inline; filename="' + path.basename(doc.file_path) + '"');
      return res.send(Buffer.from(pdfBytes));
    } catch (e) {
      console.error('Error injecting print OpenAction in document preview:', e);
    }
  }

  res.sendFile(path.resolve(doc.file_path));
});

function getPatientFolder(admission) {
  // 1. Check if an actual uploaded document exists for this admission and resolve its directory
  const latestDoc = db.get("SELECT file_path FROM documents WHERE admission_id = ? AND is_deleted = 0 ORDER BY upload_date DESC LIMIT 1", admission.admission_id);
  if (latestDoc && latestDoc.file_path && fs.existsSync(latestDoc.file_path)) {
    const dir = path.dirname(latestDoc.file_path);
    const parent = path.dirname(dir);
    const categoryFolders = ['admission', 'preauthorization', 'clinical', 'investigation', 'discharge', 'settlement', 'payment', 'reconsideration', 'other'];
    if (categoryFolders.includes(path.basename(dir).toLowerCase())) {
      return parent;
    }
    return dir;
  }

  // 2. Check standard patient path
  const stdPath = fileStorage.getPatientPath(admission.uhid || admission.patient_id, admission.ipd_number, admission.ipd_year);
  if (fs.existsSync(stdPath)) return stdPath;

  // 3. Check historical uhid/year path vs uhidDirect
  if (admission.uhid) {
    const uhidYear = path.join(fileStorage.getStorageBase(), 'patients', admission.uhid, String(admission.ipd_year || new Date().getFullYear()));
    const uhidDirect = path.join(fileStorage.getStorageBase(), 'patients', admission.uhid);
    if (fs.existsSync(uhidYear)) return uhidYear;
    if (fs.existsSync(uhidDirect)) return uhidDirect;
  }

  // 4. Ensure folders exist and return standard path
  fileStorage.ensurePatientFolders(admission.uhid || admission.patient_id, admission.ipd_number, admission.ipd_year);
  return stdPath;
}

router.post('/open-folder/:admissionId', (req, res) => {
  const admission = db.get("SELECT a.*, p.uhid, p.first_name, p.last_name FROM admissions a JOIN patients p ON a.patient_id = p.patient_id WHERE a.admission_id = ?", req.params.admissionId);
  if (!admission) return res.status(404).json({ success: false, error: 'Not found' });
  
  const targetFolder = getPatientFolder(admission);
  fileStorage.openFolderInExplorer(targetFolder);
  res.json({ success: true, data: { folderPath: targetFolder } });
});

router.post('/copy-paths/:admissionId', (req, res) => {
  const { documentIds } = req.body;
  if (!documentIds || !Array.isArray(documentIds)) return res.status(400).json({ success: false, error: 'documentIds array required' });
  
  const docs = db.all(`SELECT file_path FROM documents WHERE document_id IN (${documentIds.map(()=>'?').join(',')})`, ...documentIds);
  res.json({ success: true, data: docs.map(d => d.file_path) });
});

router.post('/prepare-email/:admissionId', (req, res) => {
  const { documentIds } = req.body;
  const docs = db.all(`SELECT document_id, original_filename, file_path, category, file_size FROM documents WHERE document_id IN (${(documentIds||[]).map(()=>'?').join(',')})`, ...(documentIds||[]));
  const admission = db.get("SELECT a.*, p.first_name, p.last_name, p.uhid FROM admissions a JOIN patients p ON a.patient_id = p.patient_id WHERE a.admission_id = ?", req.params.admissionId);
  if (!admission) return res.status(404).json({ success: false, error: 'Admission not found' });
  
  const targetFolder = getPatientFolder(admission);

  res.json({
    success: true,
    data: {
      subject: `Documents for IPD: ${admission.ipd_number} - ${admission.first_name} ${admission.last_name || ''}`,
      body: `Please find attached the documents for UHID: ${admission.uhid}, IPD: ${admission.ipd_number}`,
      folderPath: targetFolder,
      attachments: docs
    }
  });
});

module.exports = router;
