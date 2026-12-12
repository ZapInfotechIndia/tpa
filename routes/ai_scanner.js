const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const { GoogleGenerativeAI } = require("@google/generative-ai");
const { exec } = require('child_process');
const multer = require('multer');
const aiHelper = require('../services/aiHelper');

const fileStorage = require('../services/fileStorage');

module.exports = function(router, db) {
    const universalDir = fileStorage.getUniversalScannerDir();

    const storage = multer.diskStorage({
        destination: function (req, file, cb) {
            const folderName = req.body.folderName || req.query.folderName;
            if (!folderName) return cb(new Error('Folder name is required'), null);
            const safeFolder = path.basename(folderName.trim());
            const targetDir = path.join(universalDir, safeFolder);
            if (!fs.existsSync(targetDir)) {
                fs.mkdirSync(targetDir, { recursive: true });
            }
            cb(null, targetDir);
        },
        filename: function (req, file, cb) {
            cb(null, file.originalname);
        }
    });
    const upload = multer({ storage: storage });

    router.get('/scanner/check-folder', (req, res) => {
        try {
            const folderName = req.query.name;
            if (!folderName) return res.json({ exists: false });
            const targetDir = path.join(universalDir, folderName);
            res.json({ exists: fs.existsSync(targetDir) });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.post('/scanner/launch', (req, res) => {
        try {
            if (process.platform === 'win32') {
                exec('start wiaacmgr || start microsoft.windows.scan:', () => {
                    console.log('Scanner launch attempted');
                });
                return res.json({ success: true, message: 'Scanner launch initiated' });
            }
            res.json({ success: false, message: 'Direct hardware scanner launch is available on Windows desktop. On Cloud/Web, please use Upload PC or Mobile QR upload.' });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.post('/scanner/save', (req, res) => {
        try {
            const { folderName, fileName } = req.body;
            if (!folderName) return res.status(400).json({ success: false, message: 'Folder name required' });
            
            const targetDir = path.join(universalDir, folderName);
            if (!fs.existsSync(targetDir)) {
                fs.mkdirSync(targetDir, { recursive: true });
            }
            
            const finalFileName = fileName ? fileName : `Scanned_Doc_\${Date.now()}.pdf`;
            fs.writeFileSync(path.join(targetDir, finalFileName), 'Mock Scanned PDF Content');
            
            res.json({ success: true, folderName, fileName: finalFileName });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });
    
    router.post('/scanner/upload', (req, res) => {
        upload.any()(req, res, (err) => {
            if (err) {
                console.error('Multer upload error:', err);
                return res.status(400).json({ success: false, message: err.message || 'File upload error' });
            }
            const uploadedFiles = req.files || (req.file ? [req.file] : []);
            if (uploadedFiles.length === 0) {
                return res.status(400).json({ success: false, message: 'No files uploaded' });
            }
            res.json({
                success: true,
                message: `${uploadedFiles.length} file(s) uploaded successfully`,
                fileName: uploadedFiles[0].originalname,
                files: uploadedFiles.map(f => f.originalname)
            });
        });
    });
    
    router.post('/scanner/create-folder', (req, res) => {
        try {
            const { folderName } = req.body;
            if (!folderName) return res.status(400).json({ success: false, message: 'Folder name required' });
            const targetDir = path.join(universalDir, folderName);
            if (!fs.existsSync(targetDir)) {
                fs.mkdirSync(targetDir, { recursive: true });
            }
            res.json({ success: true });
        } catch(e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/scanner/folders', (req, res) => {
        try {
            if (!fs.existsSync(universalDir)) return res.json({ success: true, folders: [] });
            const folders = fs.readdirSync(universalDir, { withFileTypes: true })
                .filter(dirent => dirent.isDirectory())
                .map(dirent => dirent.name);
            res.json({ success: true, folders });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/scanner/folders/:folderName/files', (req, res) => {
        try {
            const folderName = req.params.folderName;
            const targetDir = path.join(universalDir, folderName);
            if (!fs.existsSync(targetDir)) return res.json({ success: true, files: [] });
            
            const files = fs.readdirSync(targetDir, { withFileTypes: true })
                .filter(dirent => dirent.isFile())
                .map(dirent => ({ name: dirent.name, path: path.join(folderName, dirent.name) }));
            res.json({ success: true, files });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.post('/scanner/explorer/delete', (req, res) => {
        try {
            const { type, path: targetPath } = req.body;
            if (!targetPath || typeof targetPath !== 'string' || !targetPath.trim() || targetPath.trim() === '.' || targetPath.trim() === '/') {
                return res.status(400).json({ success: false, message: 'Valid path is required' });
            }
            const safePath = path.normalize(targetPath.trim()).replace(/^(\.\.[\/\\])+/, '');
            const fullPath = path.resolve(universalDir, safePath);
            const rel = path.relative(universalDir, fullPath);
            
            if (!rel || rel.startsWith('..') || path.isAbsolute(rel) || fullPath === universalDir) {
                return res.status(403).json({ success: false, message: 'Forbidden: Cannot delete root directory' });
            }

            if (fs.existsSync(fullPath)) {
                if (type === 'folder') {
                    fs.rmSync(fullPath, { recursive: true, force: true });
                } else {
                    fs.unlinkSync(fullPath);
                }
                return res.json({ success: true, message: `${type === 'folder' ? 'Folder' : 'File'} deleted successfully` });
            }
            res.json({ success: true, message: 'Item already deleted or not found' });
        } catch (e) {
            console.error('Delete error in /scanner/explorer/delete:', e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.delete('/scanner/folders/:folderName', (req, res) => {
        try {
            const folderName = req.params.folderName;
            if (!folderName || typeof folderName !== 'string' || !folderName.trim()) {
                return res.status(400).json({ success: false, message: 'Folder name is required' });
            }
            const safeFolder = path.basename(folderName.trim());
            const targetDir = path.join(universalDir, safeFolder);
            if (fs.existsSync(targetDir)) {
                fs.rmSync(targetDir, { recursive: true, force: true });
            }
            res.json({ success: true, message: 'Folder deleted successfully' });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.post('/scanner/transfer', (req, res) => {
        try {
            const { admission_id, folderName } = req.body;
            if (!admission_id || !folderName) {
                return res.status(400).json({ success: false, message: 'Missing parameters' });
            }
            const sourceDir = path.join(universalDir, folderName);
            const targetDir = path.join(__dirname, '../.user_uploaded', admission_id);
            
            if (fs.existsSync(sourceDir)) {
                if (!fs.existsSync(targetDir)) {
                    fs.mkdirSync(targetDir, { recursive: true });
                }
                const files = fs.readdirSync(sourceDir);
                for (const file of files) {
                    const srcFile = path.join(sourceDir, file);
                    const destFile = path.join(targetDir, file);
                    fs.copyFileSync(srcFile, destFile);
                    const docId = uuidv4();
                    db.run(`
                        INSERT INTO documents (document_id, admission_id, original_filename, stored_filename, category, uploaded_by)
                        VALUES (?, ?, ?, ?, 'AI_SCANNED', 'system')
                    `, docId, admission_id, file, file);
                }
            }
            res.json({ success: true, message: 'Files transferred successfully' });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.post('/scanner/autofill', async (req, res) => {
        let apiKey = null;
        try {
            const { folderName, fileNames, targetInsurer } = req.body;
            
            // Fetch Master API Key from DB
            try {
                const setting = db.get("SELECT setting_value FROM system_settings WHERE setting_key = 'gemini_api_key'");
                if (setting) apiKey = setting.setting_value;
            } catch(dbErr) {
                console.error("Error reading API key from DB:", dbErr);
            }

            if (!apiKey || apiKey.trim() === '') {
                return res.json({ success: true, data: getFallbackData(), realAi: false, message: 'System Admin has not configured the AI API Key. Using dummy data.' });
            }

            const genAI = new GoogleGenerativeAI(apiKey);
            const model = genAI.getGenerativeModel({ model: "gemini-3.5-flash-lite" });
            
            const targetDir = path.join(universalDir, folderName);
            
            const fileParts = [];
            for (const f of fileNames) {
                const filePath = path.join(targetDir, f);
                if (fs.existsSync(filePath)) {
                    const ext = path.extname(f).toLowerCase();
                    let mimeType = 'application/pdf';
                    if (ext === '.jpg' || ext === '.jpeg') mimeType = 'image/jpeg';
                    else if (ext === '.png') mimeType = 'image/png';
                    else if (ext === '.webp') mimeType = 'image/webp';
                    
                    const data = fs.readFileSync(filePath).toString('base64');
                    fileParts.push({
                        inlineData: {
                            data: data,
                            mimeType: mimeType
                        }
                    });
                }
            }
            
            if (fileParts.length === 0) {
                return res.status(400).json({ success: false, message: 'Could not read any of the selected files' });
            }

            const prompt = `You are a medical data extraction AI for an Indian Hospital TPA Desk.
Target Insurance Company/TPA: ${targetInsurer || 'Any'}
Study the attached documents and extract the relevant information into a precise JSON object matching exactly these keys (these correspond to HTML input IDs):
- patFirstName (string)
- patLastName (string)
- patGender (Male/Female/Other)
- patDob (string, ONLY YYYY-MM-DD format, if available)
  - patAgeYears (number)
- patContact (10 digits string)
- patAttendantName (string)
- patAttendantContact (10 digits string)
- patAddress (string)
- patUhid (string, if available)
- patIpdNumber (string, if available)
- patInsuredId (string, member ID)
- patPolicyNo (string, Policy/Corporate name)
- clinIllness (string, Presenting complaints / Illness)
- clinDiagnosis (string, Provisional/Final Diagnosis. If multiple, separate by commas)
- clinDuration (number, duration of ailment in days)

DO NOT EXTRACT EXPENSES OR COSTS (No Room, Invest, Meds, etc.). Just leave them out or null.
If you cannot find a value, use null or an empty string. Output ONLY raw JSON, no markdown formatting blocks.`;

            const result = await aiHelper.generateContentWithRetry(model, [prompt, ...fileParts]);
            let text = result.response.text();
            text = text.replace(/\\`\\`\\`json/g, '').replace(/\\`\\`\\`/g, '').trim();
            
            try {
                const extractedData = JSON.parse(text);
                res.json({ success: true, data: extractedData, realAi: true });
            } catch(jsonErr) {
                res.status(500).json({ success: false, message: 'AI returned invalid data format' });
            }
        } catch (e) {
                if (apiKey) {
                    res.status(500).json({ success: false, message: e.message });
                } else {
                    res.json({ success: true, data: getFallbackData(), realAi: false, message: 'API failed: ' + e.message + '. Using fallback data.' });
                }
            }
    });

    function getFallbackData() {
        return {
            patFirstName: "Rahul",
            patLastName: "Sharma",
            patGender: "Male",
            patDob: "1985-06-15",
            patAgeYears: 41,
            patContact: "9876543210",
            patAttendantName: "Priya Sharma",
            patAttendantContact: "9876543211",
            patAddress: "123, MG Road, Mumbai",
            patUhid: "UHID-12345",
            patIpdNumber: "IPD-67890",
            patInsuredId: "INS-111222",
            patPolicyNo: "POL-333444",
            clinIllness: "Fever and Cough",
            clinDiagnosis: "Viral Infection",
            clinTreatmentLine: "Conservative Management",
            costRoom: 2500,
            costInvest: 1500,
            costMeds: 800
        };
    }
};
