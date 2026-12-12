const { GoogleGenerativeAI } = require('@google/generative-ai');
const express = require('express');
const router = express.Router();
const db = require('../database/db');
const { v4: uuidv4 } = require('uuid');
const aiHelper = require('../services/aiHelper');

// Middleware to ensure user is authenticated
function requireAuth(req, res, next) {
    if (!req.session || !req.session.userId) {
        return res.status(401).json({ success: false, message: 'Unauthorized' });
    }
    next();
}

// Middleware to ensure AI is globally enabled and user has consented
function requireAiEnabled(req, res, next) {
    const configRow = db.get("SELECT value FROM system_config WHERE key = 'AI_MODE_ENABLED'");
    const globalEnabled = configRow ? configRow.value === 'true' : false;

    if (!globalEnabled) {
        return res.status(403).json({ success: false, message: 'AI Mode is globally disabled.' });
    }

    const consentRow = db.get(`
        SELECT consent_status 
        FROM ai_consent_logs 
        WHERE user_id = ? 
        ORDER BY timestamp DESC LIMIT 1
    `, req.session.userId);

    const userConsented = consentRow ? consentRow.consent_status === 'GRANTED' : false;

    if (!userConsented) {
        return res.status(403).json({ success: false, message: 'AI Consent not granted.' });
    }

    next();
}

router.use(requireAuth);

router.get('/status', (req, res) => {
    try {
        const configRow = db.get("SELECT value FROM system_config WHERE key = 'AI_MODE_ENABLED'");
        const globalEnabled = configRow ? configRow.value === 'true' : false;
        const consentRow = db.get(`SELECT consent_status FROM ai_consent_logs WHERE user_id = ? ORDER BY timestamp DESC LIMIT 1`, req.session.userId);
        const userConsented = consentRow ? consentRow.consent_status === 'GRANTED' : false;
        res.json({
            success: true,
            globalEnabled: globalEnabled,
            userConsented: userConsented,
            isActive: globalEnabled && userConsented
        });
    } catch (err) {
        res.status(500).json({ success: false, message: 'Database error' });
    }
});

router.post('/consent', (req, res) => {
    try {
        const ipAddress = req.ip || req.connection.remoteAddress;
        db.run(`INSERT INTO ai_consent_logs (user_id, consent_status, ip_address) VALUES (?, 'GRANTED', ?)`, req.session.userId, ipAddress);
        db.run(`INSERT INTO system_config (key, value) VALUES ('AI_MODE_ENABLED', 'true') ON CONFLICT(key) DO UPDATE SET value = 'true', updated_at = CURRENT_TIMESTAMP`);
        req.audit && req.audit('UPDATE', 'AI_CONFIG', null, 'User granted AI consent and enabled AI Mode');
        res.json({ success: true, message: 'AI Mode enabled successfully' });
    } catch (err) {
        res.status(500).json({ success: false, message: 'Failed to record consent' });
    }
});

router.post('/disable', (req, res) => {
    try {
        const ipAddress = req.ip || req.connection.remoteAddress;
        db.run(`INSERT INTO ai_consent_logs (user_id, consent_status, ip_address) VALUES (?, 'REVOKED', ?)`, req.session.userId, ipAddress);
        db.run(`INSERT INTO system_config (key, value) VALUES ('AI_MODE_ENABLED', 'false') ON CONFLICT(key) DO UPDATE SET value = 'false', updated_at = CURRENT_TIMESTAMP`);
        req.audit && req.audit('UPDATE', 'AI_CONFIG', null, 'User disabled AI Mode');
        res.json({ success: true, message: 'AI Mode disabled' });
    } catch (err) {
        res.status(500).json({ success: false, message: 'Failed to disable AI Mode' });
    }
});

// AI PROCESSING LOGIC
router.post('/task/generate', requireAiEnabled, async (req, res) => {
    try {
        const { admission_id, task_type, document_ids } = req.body;
        
        const adm = db.get(`
            SELECT a.*, p.first_name, p.last_name, p.gender, p.age_years, p.uhid, 
                   i.name as insurer_name, d.name as doctor_name
            FROM admissions a
            JOIN patients p ON a.patient_id = p.patient_id
            JOIN insurers i ON a.insurer_id = i.insurer_id
            JOIN doctors d ON a.doctor_id = d.doctor_id
            WHERE a.admission_id = ?`, admission_id);
            
        if (!adm) return res.status(404).json({ success: false, message: 'Admission not found' });

        const setting = db.get("SELECT setting_value FROM system_settings WHERE setting_key = 'gemini_api_key'");
        let apiKey = setting ? setting.setting_value : null;

        if (!apiKey || apiKey.trim() === '') {
            return res.json({ success: false, message: 'System Admin has not configured the AI API Key.' });
        }

        const genAI = new GoogleGenerativeAI(apiKey);

        let fileParts = [];
        let docNames = [];
        if (document_ids && document_ids.length > 0) {
            const placeholders = document_ids.map(() => '?').join(',');
            const docs = db.all(`SELECT file_path, original_filename FROM documents WHERE document_id IN (${placeholders})`, ...document_ids);
            const fs = require('fs');
            const path = require('path');
            
            for (const doc of docs) {
                if (fs.existsSync(doc.file_path)) {
                    const ext = path.extname(doc.file_path).toLowerCase();
                    let mimeType = null;
                    if (ext === '.pdf') mimeType = 'application/pdf';
                    else if (ext === '.jpg' || ext === '.jpeg') mimeType = 'image/jpeg';
                    else if (ext === '.png') mimeType = 'image/png';
                    
                    if (mimeType) {
                        docNames.push(doc.original_filename);
                        fileParts.push({
                            inlineData: {
                                data: fs.readFileSync(doc.file_path).toString('base64'),
                                mimeType
                            }
                        });
                    } else if (ext === '.doc' || ext === '.docx' || ext === '.txt') {
                        try {
                            const textContent = fs.readFileSync(doc.file_path, 'utf8');
                            docNames.push(doc.original_filename);
                            fileParts.push(`\n[Attached Document: ${doc.original_filename}]\n${textContent.substring(0, 10000)}\n`);
                        } catch (e) {}
                    }
                }
            }
        }

        if (fileParts.length === 0 && document_ids.length > 0) {
            return res.json({ success: false, message: 'Could not read any supported image or PDF from the selected files.' });
        }

        const prompt = `You are an expert medical AI assisting an Indian Hospital TPA Desk.
The user wants you to generate a "${task_type}".
Patient Context:
Name: ${adm.first_name} ${adm.last_name}
Age/Gender: ${adm.age_years} / ${adm.gender}
IPD: ${adm.ipd_number}
UHID: ${adm.uhid}
Insurer: ${adm.insurer_name}
Doctor: Dr. ${adm.doctor_name}
Admission Date: ${adm.admission_date}
Discharge Date: ${adm.discharge_date || 'Pending'}
Diagnosis: ${adm.diagnosis || 'Pending'}
Treatment Line: ${adm.treatment_line || 'Pending'}

Please study the attached documents (${docNames.join(', ')}) and draft the ${task_type}. 
Output the response in clean, professional HTML format (without markdown code blocks). Use headings (<h3>), paragraphs (<p>), bold (<strong>), and lists (<ul><li>) where appropriate to make it look like a formal medical document or official response. Do not use <html> or <body> tags, just the inner HTML.`;

        const result = await aiHelper.generateContentWithFallback(genAI, [prompt, ...fileParts], 'gemini-3.5-flash-lite');
        let draftHtml = result.response.text();
        draftHtml = draftHtml.replace(/\`\`\`html/g, '').replace(/\`\`\`/g, '').trim();

        res.json({ success: true, draftHtml });
    } catch (err) {
        console.error(err);
        res.status(500).json({ success: false, message: 'AI generation failed: ' + err.message });
    }
});

const fileStorage = require('../services/fileStorage');

router.post('/task/save', requireAiEnabled, (req, res) => {
    try {
        const { admission_id, task_type, content, htmlContent, patient_id } = req.body;
        
        const admission = db.get("SELECT a.*, p.uhid FROM admissions a JOIN patients p ON a.patient_id = p.patient_id WHERE a.admission_id = ?", admission_id);
        if (!admission) return res.status(404).json({ success: false, message: 'Admission not found' });
        
        // Save as MS Word compatible HTML (.doc)
        const docId = uuidv4();
        const fileName = `${task_type} - AI Draft.doc`;
        const wordContent = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'><head><meta charset='utf-8'><title>AI Draft</title></head><body>${htmlContent}</body></html>`;
        
        const fs = require('fs');
        const path = require('path');
        const categoryDir = path.join(fileStorage.getPatientPath(admission.uhid, admission.ipd_number, admission.ipd_year), task_type.replace(/ /g, ''));
        if (!fs.existsSync(categoryDir)) {
            fs.mkdirSync(categoryDir, { recursive: true });
        }
        
        const filePath = require('path').join(categoryDir, fileName);
        fs.writeFileSync(filePath, wordContent, 'utf8');

        db.run(`
            INSERT INTO documents (
                document_id, admission_id, category, original_filename, stored_filename, 
                file_path, file_size, mime_type, uploaded_by
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, docId, admission_id, task_type, fileName, fileName, filePath, wordContent.length, 'application/msword', req.session.userId);

        // Also track this task in ai_tasks
        const taskId = uuidv4();
        db.run(`
            INSERT INTO ai_tasks (
                task_id, patient_id, admission_id, task_type, status, created_by
            ) VALUES (?, ?, ?, ?, 'COMPLETED', ?)
        `, taskId, patient_id, admission_id, task_type, req.session.userId);

        req.audit && req.audit('CREATE', 'AI_DOCUMENT', docId, `Saved AI Draft for ${task_type}`);
        
        res.json({ success: true, message: 'Saved successfully' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ success: false, message: 'Failed to save document' });
    }
});


require('./ai_scanner')(router, db);

// PHASE 3: Patient Data Reconciliation & Extraction Engine
router.post('/task/reconcile', requireAiEnabled, async (req, res) => {
    try {
        const { admission_id, document_ids } = req.body;
        
        // Fetch existing structured data
        const existingAdm = db.get(`
            SELECT a.ipd_number, (p.first_name || ' ' || p.last_name) as patient_name, i.name as insurer_name, p.insured_card_id as member_id 
            FROM admissions a
            JOIN patients p ON a.patient_id = p.patient_id
            JOIN insurers i ON a.insurer_id = i.insurer_id
            WHERE a.admission_id = ?`, admission_id);

        if (!existingAdm) return res.status(404).json({ success: false, message: 'Admission not found' });

        // Get Master API Key
        const setting = db.get("SELECT setting_value FROM system_settings WHERE setting_key = 'gemini_api_key'");
        let apiKey = setting ? setting.setting_value : null;

        if (!apiKey || apiKey.trim() === '') {
            return res.json({ success: false, message: 'System Admin has not configured the AI API Key.' });
        }

        const genAI = new GoogleGenerativeAI(apiKey);
        const model = genAI.getGenerativeModel({ model: "gemini-3.5-flash-lite" });

        // Fetch documents
        let fileParts = [];
        if (document_ids && document_ids.length > 0) {
            const placeholders = document_ids.map(() => '?').join(',');
            const docs = db.all(`SELECT file_path, original_filename FROM documents WHERE document_id IN (${placeholders})`, ...document_ids);
            
            const fs = require('fs');
            const path = require('path');
            
            for (const doc of docs) {
                if (fs.existsSync(doc.file_path)) {
                    const ext = path.extname(doc.file_path).toLowerCase();
                    let mimeType = 'application/pdf';
                    if (ext === '.jpg' || ext === '.jpeg') mimeType = 'image/jpeg';
                    else if (ext === '.png') mimeType = 'image/png';
                    
                    fileParts.push({
                        inlineData: {
                            data: fs.readFileSync(doc.file_path).toString('base64'),
                            mimeType
                        }
                    });
                }
            }
        }

        if (fileParts.length === 0) {
            return res.json({ success: false, message: 'No valid documents found for reconciliation' });
        }

        const prompt = `You are an AI for a hospital TPA desk. Perform Identity Reconciliation.
The existing admission record in the system has:
Patient Name: ${existingAdm.patient_name}
Insurer: ${existingAdm.insurer_name}
Member ID: ${existingAdm.member_id}

Compare this with the attached documents. Output a JSON object exactly like this:
{
  "PatientName": { "value": "Found Name", "source": "Document Name", "page": 1, "match": true/false },
  "Insurer": { "value": "Found Insurer", "source": "Document Name", "page": 1, "match": true/false },
  "MemberID": { "value": "Found ID", "source": "Document Name", "page": 1, "match": true/false }
}
Output ONLY raw JSON. No markdown.`;

        const result = await aiHelper.generateContentWithRetry(model, [prompt, ...fileParts]);
        let text = result.response.text().replace(/\^\s*\n/gm, '');
        text = text.replace(/\^\s*\r\n/gm, '');
        text = text.replace(/\`\`\`json/g, '').replace(/\`\`\`/g, '').trim();
        const extracted = JSON.parse(text);

        let isConflict = false;
        Object.keys(extracted).forEach(k => {
            if (extracted[k].match === false) {
                isConflict = true;
                extracted[k].value += ' (Mismatch)';
            }
        });

        res.json({
            success: true,
            matchStatus: isConflict ? 'CONFLICT' : 'MATCHED',
            message: isConflict ? 'Conflicts found. Operator verification required.' : 'Details matched.',
            extracted
        });
    } catch (e) {
        console.error(e);
        res.json({ success: false, message: 'AI processing failed: ' + e.message });
    }
});

module.exports = router;
