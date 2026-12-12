// Global modal closing functions
window.closeSubmitTpaModal = function() {
    const el = document.getElementById('submitTpaModal');
    if (el) el.classList.remove('active');
};
window.closeEmailModal = function() {
    const el = document.getElementById('emailModal');
    if (el) el.classList.remove('active');
};
window.closeUploadModal = function() {
    const el = document.getElementById('uploadDocModal');
    if (el) el.classList.remove('active');
};
window.closeAddPaymentModal = function() {
    const el = document.getElementById('addPaymentModal');
    if (el) el.classList.remove('active');
};
window.closeInitReconModal = function() {
    const el = document.getElementById('initReconModal');
    if (el) el.classList.remove('active');
};
window.openUpdateIpdModal = function(admId, currentIpd) {
    const newIpd = prompt('Enter permanent IPD Number:', currentIpd);
    if (newIpd && newIpd.trim() !== '' && newIpd !== currentIpd) {
        // Implement the update logic or reload
        console.log('Update IPD requested', admId, newIpd);
        alert('IPD Update triggered for ' + newIpd);
    }
};

// Email Preparation Modal Helpers
window.copyEmailContent = function() {
    const textarea = document.getElementById('emailBodyContent');
    if (!textarea) return;
    const body = textarea.value;
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(body).then(() => {
            if (typeof showToast === 'function') {
                showToast('📋 Email body copied to clipboard!', 'success');
            } else {
                alert('Email body copied to clipboard!');
            }
        }).catch(() => {
            textarea.select();
            document.execCommand('copy');
            if (typeof showToast === 'function') {
                showToast('📋 Email body copied to clipboard!', 'success');
            } else {
                alert('Email body copied to clipboard!');
            }
        });
    } else {
        textarea.select();
        document.execCommand('copy');
        if (typeof showToast === 'function') {
            showToast('📋 Email body copied to clipboard!', 'success');
        } else {
            alert('Email body copied to clipboard!');
        }
    }
};

window.copyEmailPatientFolderPath = function() {
    const el = document.getElementById('emailPatientFolderPath');
    const folderPath = el ? el.textContent.trim() : (window.currentEmailFolderPath || '');
    if (!folderPath) {
        if (typeof showToast === 'function') showToast('Folder path not available', 'warning');
        return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(folderPath).then(() => {
            if (typeof showToast === 'function') showToast('📁 Folder Path copied! 📎 Attach दबाने पर Address bar में पेस्ट करें।', 'success');
        }).catch(() => {
            prompt('Patient Folder Path:', folderPath);
        });
    }
};

window.copySingleDocPath = function(filePath) {
    if (!filePath) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(filePath).then(() => {
            if (typeof showToast === 'function') showToast('📄 File path copied to clipboard! (Ctrl+V से File Name में पेस्ट करें)', 'success');
        });
    }
};

window.copyEmailPaths = function() {
    const listDiv = document.getElementById('emailDocList');
    if (!listDiv) return;
    const pathEls = listDiv.querySelectorAll('[data-path]');
    let paths = [];
    if (pathEls.length > 0) {
        paths = Array.from(pathEls).map(el => el.getAttribute('data-path')).filter(Boolean);
    } else {
        paths = Array.from(listDiv.querySelectorAll('div'))
            .map(d => d.textContent.trim())
            .filter(Boolean);
    }
        
    if (paths.length === 0) {
        if (typeof showToast === 'function') showToast('No document paths to copy', 'warning');
        return;
    }
    // If only 1 file is selected, copy without quotes for clean single file paste!
    const text = paths.length === 1 ? paths[0] : paths.map(p => `"${p}"`).join(' ');
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => {
            if (paths.length === 1) {
                if (typeof showToast === 'function') showToast('📋 File path copied! File Name में Ctrl+V करके Enter दबाएं।', 'success');
            } else {
                if (typeof showToast === 'function') showToast('📋 All file paths copied! (नोट: फोल्डर से Drag & Drop या Folder Path का उपयोग सबसे आसान है)', 'info');
            }
        }).catch(() => {
            if (typeof showToast === 'function') showToast('Could not copy file paths', 'error');
        });
    }
};

window.openMailClient = async function(provider = 'gmail') {
    const recipient = (document.getElementById('emailRecipient')?.value || '').trim();
    const body = document.getElementById('emailBodyContent')?.value || '';
    const patName = document.getElementById('pf-name')?.textContent?.trim() || '';
    const ipd = document.getElementById('pf-ipd')?.textContent?.trim() || '';
    const uhid = document.getElementById('pf-uhid')?.textContent?.trim() || '';
    
    let subject = 'TPA Claim Documents';
    if (patName || ipd) {
        const parts = [];
        if (patName) parts.push(patName);
        if (ipd && ipd !== '-') parts.push(`IPD: ${ipd}`);
        if (uhid && uhid !== '-') parts.push(`UHID: ${uhid}`);
        subject = `TPA Claim Documents - ${parts.join(' | ')}`;
    }

    // Auto-open patient's folder in Windows Explorer
    try {
        const urlParams = new URLSearchParams(window.location.search);
        const admissionId = urlParams.get('id');
        if (admissionId) {
            await apiPost(`/documents/open-folder/${admissionId}`, {}).catch(() => {});
        }
    } catch(e) {}

    // Auto-copy for attachment picker (if 1 file: copy single file path; if multiple: copy folder path)
    const listDiv = document.getElementById('emailDocList');
    if (listDiv && navigator.clipboard && navigator.clipboard.writeText) {
        const pathEls = listDiv.querySelectorAll('[data-path]');
        const paths = Array.from(pathEls).map(el => el.getAttribute('data-path')).filter(Boolean);
        const folderPath = document.getElementById('emailPatientFolderPath')?.textContent?.trim() || window.currentEmailFolderPath;
        if (paths.length === 1) {
            await navigator.clipboard.writeText(paths[0]).catch(() => {});
        } else if (folderPath) {
            await navigator.clipboard.writeText(folderPath).catch(() => {});
        }
    }

    if (provider === 'gmail') {
        const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(recipient)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
        window.open(gmailUrl, '_blank');
        if (typeof showToast === 'function') {
            showToast('🌐 Gmail खुल रहा है! नीचे टास्कबार पर 📁 फोल्डर भी खुला है — 📎 दबाकर फाइल अटैच करें!', 'info');
        }
        return;
    }

    // Default system mailto (Outlook / Thunderbird / Windows Mail)
    const mailtoUrl = `mailto:${encodeURIComponent(recipient)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    window.location.href = mailtoUrl;
    if (typeof showToast === 'function') {
        showToast('📧 मेल प्रोग्राम खुल रहा है! नीचे टास्कबार पर 📁 फोल्डर भी खुला है — फाइल अटैच करना न भूलें!', 'info');
    }
};

// Portal Helper Modal Handlers
window.closePortalHelperModal = function() {
    const el = document.getElementById('portalHelperModal');
    if (el) el.classList.remove('active');
};

window.copyPatientFolderPath = function() {
    const el = document.getElementById('portalHelperFolderPath');
    const path = el ? el.textContent.trim() : '';
    if (!path) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(path).then(() => {
            if (typeof showToast === 'function') showToast('📁 Folder path copied to clipboard!', 'success');
        }).catch(() => {
            alert('Folder path: ' + path);
        });
    }
};

window.copyPatientPortalDetails = function() {
    const el = document.getElementById('portalHelperPatientDetails');
    const text = el ? el.textContent.trim() : '';
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => {
            if (typeof showToast === 'function') showToast('📋 Patient details copied to clipboard!', 'success');
        });
    }
};

window.copyPortalSelectedPaths = function() {
    const el = document.getElementById('portalHelperSelectedPaths');
    if (!el) return;
    const paths = Array.from(el.querySelectorAll('div')).map(d => d.textContent.trim()).filter(Boolean);
    const text = paths.map(p => `"${p}"`).join(' ');
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => {
            if (typeof showToast === 'function') showToast('📄 Selected document paths copied!', 'success');
        });
    }
};

window.openPatientFolderDirectly = async function() {
    try {
        const urlParams = new URLSearchParams(window.location.search);
        const admissionId = urlParams.get('id');
        if (admissionId) {
            await apiPost(`/documents/open-folder/${admissionId}`, {});
            if (typeof showToast === 'function') showToast('📂 फोल्डर खुल गया है! स्क्रीन के नीचे टास्कबार पर 📁 पीले फोल्डर आइकॉन पर क्लिक करें।', 'success');
        }
    } catch(err) {
        if (typeof showToast === 'function') showToast('Could not open folder: ' + err.message, 'error');
    }
};

window.relaunchPortalTab = function() {
    if (window.lastPortalTargetUrl) {
        window.open(window.lastPortalTargetUrl, '_blank');
    } else {
        if (typeof showToast === 'function') showToast('Portal tab was already launched. Please switch to it in your browser.', 'info');
    }
};

