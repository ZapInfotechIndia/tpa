const express = require('express');
const router = express.Router();
const os = require('os');
const { v4: uuidv4 } = require('uuid');
const QRCode = require('qrcode');
const multer = require('multer');
const fs = require('fs');
const path = require('path');

const fileStorage = require('../services/fileStorage');
const config = require('../config');

const activeSessions = {};

const universalDir = fileStorage.getUniversalScannerDir();

const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        const folderName = req.body.folderName;
        if (!folderName) return cb(new Error('Folder name is required'), null);
        
        const targetDir = path.join(universalDir, folderName);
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

router.get('/ip', (req, res) => {
    // ... not needed but keeping for compat
});

router.post('/session/create', async (req, res) => {
    const { folderName } = req.body;
    if (!folderName) return res.status(400).json({ success: false, message: 'Folder name is required' });

    const sessionId = uuidv4();
    activeSessions[sessionId] = {
        status: 'waiting',
        folderName,
        timestamp: Date.now()
    };

    let baseUrl = config.PUBLIC_URL ? config.PUBLIC_URL.replace(/\/+$/, '') : '';
    if (!baseUrl) {
        const reqHost = req.get('host') || '';
        const isLocalHost = !reqHost || reqHost.startsWith('localhost') || reqHost.startsWith('127.0.0.1');
        if (!isLocalHost) {
            baseUrl = `${req.protocol}://${reqHost}`;
        } else {
            const interfaces = os.networkInterfaces();
            let localIp = 'localhost';
            for (const name of Object.keys(interfaces)) {
                for (const iface of interfaces[name]) {
                    if (iface.family === 'IPv4' && !iface.internal) {
                        localIp = iface.address;
                        if (localIp.startsWith('192.168.') || localIp.startsWith('10.') || localIp.startsWith('172.')) {
                            break;
                        }
                    }
                }
            }
            baseUrl = `http://${localIp}:${config.PORT}`;
        }
    }
    
    const url = `${baseUrl}/mobile-upload.html?session=${sessionId}&folder=${encodeURIComponent(folderName)}`;
    
    try {
        const qrBase64 = await QRCode.toDataURL(url, { width: 300, margin: 2 });
        res.json({ success: true, sessionId, qrBase64, url });
    } catch(err) {
        res.status(500).json({ success: false, message: 'QR Generation failed' });
    }
});

router.get('/session/:sessionId/status', (req, res) => {
    const { sessionId } = req.params;
    const session = activeSessions[sessionId];
    if (!session) {
        return res.status(404).json({ success: false, message: 'Session not found or expired' });
    }
    res.json({ success: true, status: session.status, folderName: session.folderName });
});

// Dedicated upload endpoint for mobile that bypasses Auth but requires valid Session ID
router.post('/session/:sessionId/upload', upload.single('file'), (req, res) => {
    const { sessionId } = req.params;
    
    // Allow upload even if session doesn't exist? No, protect it
    if (!activeSessions[sessionId]) {
        return res.status(401).json({ success: false, message: 'Invalid or expired session' });
    }

    try {
        // Mark session as completed
        activeSessions[sessionId].status = 'completed';
        res.json({ success: true, message: 'File uploaded successfully', fileName: req.file.originalname });
    } catch (e) {
        res.status(500).json({ success: false, message: e.message });
    }
});

setInterval(() => {
    const now = Date.now();
    for (const [id, session] of Object.entries(activeSessions)) {
        if (now - session.timestamp > 30 * 60 * 1000) {
            delete activeSessions[id];
        }
    }
}, 5 * 60 * 1000);

module.exports = router;
