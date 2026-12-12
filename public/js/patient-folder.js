/**
 * patient-folder.js — Master Patient Record View & Document Helper
 * Live API connection for patient details, file explorer integration, email helper,
 * pre-auth PDF generation, document uploading/previewing, payments, and reconsiderations.
 */

document.addEventListener('DOMContentLoaded', async () => {
    const urlParams = new URLSearchParams(window.location.search);
    const admissionId = urlParams.get('id');
    const mode = urlParams.get('mode');
    const action = urlParams.get('action');

    if (!admissionId) {
        showToast('No patient admission ID provided.', 'error');
        setTimeout(() => { window.location.href = 'dashboard.html'; }, 1500);
        return;
    }

    let currentAdmission = null;
    let currentDocuments = [];

    // Setup NEXT Button for Workflow if action is discharge or settlement
    const btnWorkflowNext = document.getElementById('btnWorkflowNext');
    if (btnWorkflowNext && (action === 'discharge' || action === 'settlement')) {
        btnWorkflowNext.style.display = 'inline-flex';
        btnWorkflowNext.addEventListener('click', () => {
            if (action === 'discharge') {
                window.location.href = `discharge.html?openId=${encodeURIComponent(admissionId)}`;
            } else if (action === 'settlement') {
                window.location.href = `settlement.html?openId=${encodeURIComponent(admissionId)}`;
            }
        });
    }

    // 1. Tab Switching
    document.querySelectorAll('.tab-item').forEach(tab => {
        tab.addEventListener('click', (e) => {
            document.querySelectorAll('.tab-item').forEach(t => t.classList.remove('active'));
            document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
            
            e.target.classList.add('active');
            const targetId = e.target.dataset.target;
            const targetEl = document.getElementById(targetId);
            if (targetEl) targetEl.classList.add('active');
        });
    });

    if (mode === 'query_reply' || mode === 'discharge' || action === 'discharge' || action === 'settlement') {
        setTimeout(() => {
            const docTabBtn = document.querySelector('[data-target="tab-docs"]');
            if (docTabBtn) docTabBtn.click();

            const uploadCat = document.getElementById('uploadCategory');
            const commType = document.getElementById('submitCommType');
            
            if (mode === 'query_reply') {
                if (uploadCat) uploadCat.value = 'QueryReply';
                if (commType) commType.value = 'QUERY_REPLY';
            }
            if (mode === 'discharge' || action === 'discharge') {
                if (uploadCat) uploadCat.value = 'Discharge';
                if (commType) commType.value = 'DISCHARGE';
            }
            if (action === 'settlement') {
                if (uploadCat) uploadCat.value = 'Settlement';
                if (commType) commType.value = 'SETTLEMENT';
            }
        }, 100);
    }

    // 2. Fetch Master Admission Record
    async function loadPatientRecord() {
        try {
            const res = await apiGet(`/admissions/${admissionId}`);
            if (!res.success || !res.data) throw new Error('Patient record not found');

            currentAdmission = res.data;
            const adm = currentAdmission;
            const pat = adm.patient || {};
            const doc = adm.doctor || {};
            const ins = adm.insurer || {};
            const clin = adm.clinical || {};
            const costs = adm.costs || {};
            const dis = adm.discharge || {};
            const set = adm.settlement || {};
            const payments = adm.payments || [];
            const recons = adm.reconsiderations || [];

            // Header info
            document.getElementById('pf-name').textContent = `${pat.first_name || ''} ${pat.middle_name || ''} ${pat.last_name || ''}`.trim() || 'Patient Record';
            document.getElementById('pf-uhid').textContent = pat.uhid || '-';
            const pfIpd = document.getElementById('pf-ipd');
            if (adm.ipd_number && adm.ipd_number.startsWith('TEM.IPD')) {
                pfIpd.innerHTML = `<span style="color: #ef4444;">${adm.ipd_number}</span> <button title="Update Permanent IPD" style="background:none; border:none; cursor:pointer; font-size:14px; margin-left:5px; padding: 2px;" onclick="window.openUpdateIpdModal('${adm.admission_id}', '${adm.ipd_number}')">&#9998;</button>`;
            } else {
                pfIpd.textContent = adm.ipd_number || '-';
            }
            document.getElementById('pf-ins').textContent = ins.name || 'Direct';
            document.getElementById('pf-policy').textContent = pat.policy_number || '-';

            // Header portal display
            const pfPortalWrap = document.getElementById('pf-portal-wrap');
            const pfPortal = document.getElementById('pf-portal');
            if (pfPortalWrap && pfPortal) {
                if (ins.portal_url) {
                    let pUrl = ins.portal_url.trim();
                    let fullUrl = (pUrl.startsWith('http://') || pUrl.startsWith('https://')) ? pUrl : 'http://' + pUrl;
                    pfPortal.innerHTML = `<a href="${fullUrl}" target="_blank" style="color: #2563eb; text-decoration: underline; font-weight: 600;">${pUrl} ↗</a>`;
                    pfPortalWrap.style.display = 'inline-block';
                } else {
                    pfPortalWrap.style.display = 'none';
                }
            }

            // Left sidebar TPA Card
            const sideTpaCard = document.getElementById('side-tpa-card');
            if (sideTpaCard) {
                if (ins.name || ins.portal_url || ins.portal_email) {
                    sideTpaCard.style.display = 'block';
                    const sideName = document.getElementById('side-tpa-name');
                    if (sideName) sideName.textContent = ins.name || '-';
                    const sidePortal = document.getElementById('side-tpa-portal');
                    if (sidePortal) {
                        if (ins.portal_url) {
                            let pUrl = ins.portal_url.trim();
                            let fullUrl = (pUrl.startsWith('http://') || pUrl.startsWith('https://')) ? pUrl : 'http://' + pUrl;
                            sidePortal.innerHTML = `<a href="${fullUrl}" target="_blank" style="color: #2563eb; text-decoration: underline; font-weight: 500;">${pUrl}</a>`;
                        } else {
                            sidePortal.innerHTML = '<span class="text-muted" style="font-style:italic;">Not set in Admin</span>';
                        }
                    }
                    const sideEmail = document.getElementById('side-tpa-email');
                    if (sideEmail) {
                        if (ins.portal_email) {
                            sideEmail.innerHTML = `<a href="mailto:${ins.portal_email}" style="color: #2563eb;">${ins.portal_email}</a>`;
                        } else {
                            sideEmail.innerHTML = '<span class="text-muted" style="font-style:italic;">Not set in Admin</span>';
                        }
                    }
                    const notesRow = document.getElementById('side-tpa-notes-row');
                    const sideNotes = document.getElementById('side-tpa-notes');
                    if (notesRow && sideNotes) {
                        if (ins.submission_notes) {
                            notesRow.style.display = 'flex';
                            sideNotes.textContent = ins.submission_notes;
                        } else {
                            notesRow.style.display = 'none';
                        }
                    }
                } else {
                    sideTpaCard.style.display = 'none';
                }
            }

            // Direct portal button in doc tab
            const btnDirectPortal = document.getElementById('btnDirectPortal');
            if (btnDirectPortal) {
                if (ins.portal_url) {
                    btnDirectPortal.style.display = 'inline-flex';
                    btnDirectPortal.title = `Open ${ins.name} Portal (${ins.portal_url})`;
                } else {
                    btnDirectPortal.style.display = 'none';
                }
            }

            // Hide EDIT PREAUTH button if Discharge is completed (or beyond)
            const btnGenPreAuth = document.getElementById('btnGeneratePreAuth');
            if (btnGenPreAuth) {
                const postDischargeStatuses = [
                    'DISCHARGED', 'SETTLEMENT_PENDING', 'SETTLEMENT_SUBMITTED',
                    'PAYMENT_PENDING', 'PARTIAL_PAYMENT', 'PAYMENT_RECEIVED',
                    'RECONSIDERATION_PENDING', 'CLOSED'
                ];
                // Check if status is post-discharge or if discharge final bill exists
                const isDischarged = postDischargeStatuses.includes(adm.current_status) || (adm.discharge && adm.discharge.final_bill_amount > 0);
                
                if (isDischarged) {
                    btnGenPreAuth.style.display = 'none';
                } else {
                    btnGenPreAuth.style.display = 'inline-block';
                }
            }
            
            const statusEl = document.getElementById('pf-status');
            statusEl.textContent = adm.current_status || 'ADMITTED';
            statusEl.className = `badge ${getStatusBadgeClass(adm.current_status)}`;
            const totalRec = payments.reduce((sum, p) => sum + (Number(p.received_amount) || 0), 0);
            const totalDed = payments.reduce((sum, p) => sum + (Number(p.deduction) || 0), 0);
            const expTotal = costs.total_cost || 0;
            const finalBill = dis.final_bill_amount || 0;
            const approved = set.approved_amount || 0;
            const target = approved > 0 ? approved : (finalBill > 0 ? finalBill : expTotal);
            const remaining = Math.max(0, target - totalRec - totalDed);
            window.currentRemainingBalance = remaining;

            // Hide the Record Payment button if fully paid or closed
            const btnAddPayment = document.getElementById('btnAddPaymentBtn');
            if (btnAddPayment) {
                if (adm.current_status === 'CLOSED' || adm.current_status === 'PAYMENT_RECEIVED' || (target > 0 && remaining <= 0)) {
                    btnAddPayment.style.display = 'none';
                } else {
                    btnAddPayment.style.display = 'inline-flex';
                }
            }

            document.getElementById('side-adm-date').textContent = formatDate(adm.admission_date);
            document.getElementById('side-dis-date').textContent = formatDate(dis.discharge_date);

            const btnEditDisSide = document.getElementById('btnEditDisDateSidebar');
            if (btnEditDisSide) {
                if (dis && dis.discharge_date) {
                    btnEditDisSide.style.display = 'inline-block';
                    btnEditDisSide.onclick = async (e) => {
                        e.stopPropagation();
                        const cur = formatDate(dis.discharge_date);
                        const newDate = prompt('Update Actual Discharge Date (DD/MM/YYYY):', cur);
                        if (!newDate) return;
                        const norm = parseAndNormalizeDate(newDate);
                        if (!norm) {
                            showToast('Invalid date format. Use DD/MM/YYYY or YYYY-MM-DD.', 'error');
                            return;
                        }
                        try {
                            await apiPut(`/discharge/${admissionId}`, { discharge_date: norm });
                            showToast('✅ Discharge Date updated to ' + formatDate(norm), 'success');
                            await loadPatientRecord();
                        } catch (err) {
                            showToast('Failed to update Discharge Date: ' + err.message, 'error');
                        }
                    };
                } else {
                    btnEditDisSide.style.display = 'none';
                }
            }
            document.getElementById('side-exp-total').textContent = formatINR(expTotal);
            document.getElementById('side-final-bill').textContent = formatINR(finalBill);
            document.getElementById('side-approved').textContent = formatINR(approved);
            document.getElementById('side-received').textContent = formatINR(totalRec);
            document.getElementById('side-remaining').textContent = formatINR(remaining);

            // Contact & Demographics (Sidebar)
            document.getElementById('side-pat-contact').textContent = pat.contact || '-';
            if (document.getElementById('side-pat-occupation')) document.getElementById('side-pat-occupation').textContent = pat.occupation || '-';
            if (document.getElementById('side-pat-address')) document.getElementById('side-pat-address').textContent = pat.address || '-';
            document.getElementById('side-att-name').textContent = pat.attendant_name || '-';
            document.getElementById('side-att-contact').textContent = pat.attendant_contact || '-';
            document.getElementById('side-card-id').textContent = pat.insured_card_id || '-';

            // Overview Tab
            document.getElementById('det-diag').textContent = clin.diagnosis || clin.illness_name || '-';
            document.getElementById('det-treat').textContent = clin.treatment_line || '-';
            document.getElementById('det-icd').textContent = clin.icd10_code || '-';
            document.getElementById('det-doc').textContent = doc.name || '-';
            document.getElementById('det-doc-reg').textContent = doc.registration_number || '-';
            document.getElementById('det-room').textContent = adm.room_type || '-';

            // Cost breakdown
            const costGrid = document.getElementById('costBreakdownGrid');
            costGrid.innerHTML = `
                <div><div class="text-sm text-muted">Room Rent</div><div class="font-semibold">${formatINR(costs.room_rent)}</div></div>
                <div><div class="text-sm text-muted">ICU Charges</div><div class="font-semibold">${formatINR(costs.icu_charges)}</div></div>
                <div><div class="text-sm text-muted">Diagnostics</div><div class="font-semibold">${formatINR(costs.investigation)}</div></div>
                <div><div class="text-sm text-muted">OT Charges</div><div class="font-semibold">${formatINR(costs.ot_charges)}</div></div>
                <div><div class="text-sm text-muted">Professional Fees</div><div class="font-semibold">${formatINR(costs.professional_fees)}</div></div>
                <div><div class="text-sm text-muted">Medicines</div><div class="font-semibold">${formatINR(costs.medicines)}</div></div>
                <div><div class="text-sm text-muted">Other Expenses</div><div class="font-semibold">${formatINR(costs.other_expenses)}</div></div>
                <div><div class="text-sm text-muted">Package Charges</div><div class="font-semibold">${formatINR(costs.package_charges)}</div></div>
            `;

            // Update Stepper
            updateStepper(adm.current_status);

            // Payments Tab
            renderPaymentsTab(payments);

            // Reconsiderations Tab
            renderReconsTab(recons);

            // Load documents
            await loadDocuments();

        } catch (err) {
            console.error('Error loading patient record:', err);
            showToast('Failed to load patient record.', 'error');
        }
    }

    function getStatusBadgeClass(status) {
        if (!status) return 'badge-secondary';
        if (status.includes('ACTIVE') || status.includes('GENERATED')) return 'badge-active';
        if (status.includes('RECEIVED') || status.includes('RESOLVED') || status === 'CLOSED') return 'badge-success';
        if (status.includes('PENDING') || status.includes('PARTIAL')) return 'badge-warning';
        return 'badge-secondary';
    }

    function updateStepper(status) {
        const steps = ['ADMITTED', 'PREAUTH', 'ACTIVE', 'DISCHARGE', 'SETTLEMENT', 'PAYMENT', 'CLOSED'];
        const statusMap = {
            'ADMITTED': 0,
            'PREAUTH_PENDING': 1,
            'PREAUTH_GENERATED': 1,
            'ADMISSION_ACTIVE': 2,
            'DISCHARGE_PENDING': 3,
            'DISCHARGED': 3,
            'SETTLEMENT_PENDING': 4,
            'SETTLEMENT_SUBMITTED': 4,
            'PAYMENT_PENDING': 5,
            'PARTIAL_PAYMENT': 5,
            'PAYMENT_RECEIVED': 5,
            'RECONSIDERATION_PENDING': 5,
            'RECONSIDERATION_RESOLVED': 5,
            'CLOSED': 6
        };

        const activeIdx = statusMap[status] !== undefined ? statusMap[status] : 0;
        steps.forEach((st, idx) => {
            const el = document.getElementById(`step-${st}`);
            if (el) {
                el.className = 'step';
                if (idx < activeIdx) el.classList.add('completed');
                else if (idx === activeIdx) el.classList.add('active');
            }
        });
    }

    // 3. Document Management & Email Helper Logic
    async function loadDocuments() {
        const tbody = document.getElementById('docTbody');
        try {
            const res = await apiGet(`/documents/${admissionId}`);
            currentDocuments = (res && res.data) ? res.data : [];

            if (currentDocuments.length === 0) {
                tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted" style="padding: 24px;">No documents uploaded yet. Click "➕ Upload Document" or "📄 Generate Pre-Auth PDF".</td></tr>';
                updateDocSelectionButtons();
                return;
            }

            tbody.innerHTML = currentDocuments.map(doc => `
                <tr>
                    <td><input type="checkbox" class="doc-chk" data-id="${doc.document_id}" data-path="${escapeAttr(doc.file_path)}" data-name="${escapeAttr(doc.original_filename)}"></td>
                    <td class="font-semibold text-primary">📄 ${doc.original_filename}</td>
                    <td><span class="badge badge-secondary">${doc.category || 'General'}</span></td>
                    <td>${formatDate(doc.upload_date)}</td>
                    <td class="text-sm text-muted">${formatBytes(doc.file_size)}</td>
                    <td>
                        <div class="flex gap-2">
                            <a href="/api/documents/${doc.document_id}/download" class="btn btn-sm btn-secondary" target="_blank" download>Download</a>
                            <a href="/api/documents/${doc.document_id}/preview" class="btn btn-sm btn-ghost" target="_blank">Preview</a>
                            <a href="/api/documents/${doc.document_id}/preview?print=1" class="btn btn-sm btn-outline" target="_blank" title="Print document">🖨️ Print</a>
<button type="button" class="btn btn-sm btn-danger btn-delete-doc" style="background:#dc3545;color:white;border:none;border-radius:4px;padding:4px 8px;font-size:12px;cursor:pointer;" data-id="${doc.document_id}">Delete</button>
</div>
                    </td>
                </tr>
            `).join('');

            attachDocCheckboxListeners();
            document.querySelectorAll('.btn-delete-doc').forEach(btn => {
                btn.addEventListener('click', async (e) => {
                    const docId = e.target.getAttribute('data-id');
                    if(confirm('Are you sure you want to delete this document?')) {
                        try {
                            const res = await apiFetch('/api/documents/' + docId, { method: 'DELETE' });
                            if(res.ok) {
                                await loadDocuments();
                            } else {
                                alert('Error deleting document');
                            }
                        } catch(err) {
                            alert(err.message);
                        }
                    }
                });
            });
            if (typeof loadAiDocuments === "function") { loadAiDocuments(currentDocuments); }
        } catch (err) {
            console.error('Error loading documents:', err);
            tbody.innerHTML = '<tr><td colspan="6" class="text-center text-danger" style="padding: 24px;">Failed to load documents.</td></tr>';
        }
    }

    function escapeAttr(str) {
        if (!str) return '';
        return String(str).replace(/"/g, '&quot;');
    }

    function formatBytes(bytes) {
        if (!bytes || bytes === 0) return '0 B';
        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
    }

    function attachDocCheckboxListeners() {
        const selectAll = document.getElementById('selectAllDocs');
        const checkboxes = document.querySelectorAll('.doc-chk');

        if (selectAll) {
            selectAll.onchange = (e) => {
                checkboxes.forEach(c => c.checked = e.target.checked);
                updateDocSelectionButtons();
            };
        }

        checkboxes.forEach(c => {
            c.onchange = () => updateDocSelectionButtons();
        });

        updateDocSelectionButtons();
    }

    function updateDocSelectionButtons() {
        const checkboxes = document.querySelectorAll('.doc-chk');
        const anyChecked = Array.from(checkboxes).some(c => c.checked);
        const btnCopy = document.getElementById('btnCopyPaths');
        const btnEmail = document.getElementById('btnPrepareEmail');

        if (btnCopy) btnCopy.disabled = !anyChecked;
        if (btnEmail) btnEmail.disabled = !anyChecked;
    }

    // 4. Open Local Folder via Windows Explorer
    document.getElementById('btnOpenFolder').addEventListener('click', async () => {
        try {
            showToast('📂 Opening Windows File Explorer...', 'info');
            await apiPost(`/documents/open-folder/${admissionId}`, {});
            showToast('Windows Explorer launched for patient folder.', 'success');
        } catch (err) {
            showToast('Could not open folder on host machine: ' + err.message, 'error');
        }
    });

    // 5. Copy Selected Document Local Paths
    document.getElementById('btnCopyPaths').addEventListener('click', async () => {
        const checked = Array.from(document.querySelectorAll('.doc-chk:checked'));
        const ids = checked.map(c => c.dataset.id);
        if (ids.length === 0) return;

        try {
            const res = await apiPost(`/documents/copy-paths/${admissionId}`, { documentIds: ids });
            const paths = (res && res.data) ? res.data : [];
            await navigator.clipboard.writeText(paths.join('\n'));
            showToast(`📋 Copied ${paths.length} file path(s) to clipboard!`, 'success');
        } catch (err) {
            showToast('Failed to copy file paths: ' + err.message, 'error');
        }
    });

    // 6. Submit TPA / Prepare Email Action
    document.getElementById('btnPrepareEmail').addEventListener('click', () => {
        const checked = Array.from(document.querySelectorAll('.doc-chk:checked'));
        if (checked.length === 0) {
            showToast('Please select at least one document using the checkbox.', 'warning');
            return;
        }

        const ins = (currentAdmission && currentAdmission.insurer) ? currentAdmission.insurer : {};
        const portalTarget = ins.portal_url || ins.ip_address;
        const banner = document.getElementById('portalInfoBanner');
        const urlDisplay = document.getElementById('portalUrlDisplay');
        const btnLaunch = document.getElementById('btnLaunchPortal');

        if (banner) banner.style.display = 'block';
        if (portalTarget) {
            let fullUrl = (portalTarget.startsWith('http://') || portalTarget.startsWith('https://')) ? portalTarget : 'http://' + portalTarget;
            if (urlDisplay) urlDisplay.innerHTML = `<a href="${fullUrl}" target="_blank" style="color:#1d4ed8; text-decoration:underline; font-weight:600;">${portalTarget} ↗</a>`;
            if (btnLaunch) {
                btnLaunch.style.display = 'flex';
                btnLaunch.disabled = false;
                btnLaunch.style.opacity = '1';
                btnLaunch.style.pointerEvents = 'auto';
            }
        } else {
            if (urlDisplay) {
                urlDisplay.innerHTML = `<span style="color:#dc2626;">⚠️ Portal URL not set for ${ins.name || 'this TPA'}.</span> <a href="admin/insurers.html" target="_blank" style="color:#2563eb; text-decoration:underline; margin-left:6px; font-weight:600;">Set in Admin Panel ↗</a>`;
            }
            if (btnLaunch) {
                btnLaunch.style.display = 'flex';
                btnLaunch.disabled = true;
                btnLaunch.style.opacity = '0.5';
                btnLaunch.style.pointerEvents = 'none';
            }
        }

        const modal = document.getElementById('submitTpaModal');
        if (modal) {
            modal.classList.add('active');
        } else {
            initiateEmailSubmission();
        }
    });

    // 6.a Email Submission Logic
    window.initiateEmailSubmission = async () => {
        const checked = Array.from(document.querySelectorAll('.doc-chk:checked'));
        const ids = checked.map(c => c.dataset.id);
        if (ids.length === 0) {
            showToast('Please select at least one document.', 'warning');
            return;
        }

        const commType = document.getElementById('submitCommType')?.value || 'PREAUTH';

        try {
            if (window.closeSubmitTpaModal) window.closeSubmitTpaModal(); else { const el = document.getElementById('submitTpaModal'); if (el) el.classList.remove('active'); };
            const res = await apiPost(`/documents/prepare-email/${admissionId}`, { documentIds: ids });
            
            // Create communication log
            await apiPost(`/submission-config/logs`, {
                patient_id: currentAdmission.patient_id,
                uhid: currentAdmission.uhid,
                ipd_number: currentAdmission.ipd_number,
                insurer_id: currentAdmission.insurer_id,
                submission_mode: 'EMAIL',
                communication_type: commType,
                document_ids: JSON.stringify(ids)
            }).catch(() => {});

            const emailData = res.data || {};
            await loadCommunicationHistory().catch(() => {});
            const paths = (emailData.attachments || []).map(a => a.file_path);
            const folderPath = emailData.folderPath || '';
            window.currentEmailFolderPath = folderPath;

            const folderPathEl = document.getElementById('emailPatientFolderPath');
            if (folderPathEl) {
                folderPathEl.textContent = folderPath || 'C:\\HospitalTPA\\storage\\patients\\...';
            }

            const listDiv = document.getElementById('emailDocList');
            if (listDiv) {
                const attachments = emailData.attachments || [];
                if (attachments.length > 0) {
                    listDiv.innerHTML = attachments.map(a => `
                        <div data-path="${a.file_path}" style="display:flex; justify-content:space-between; align-items:center; background:#fff; border:1px solid #e2e8f0; border-radius:6px; padding:6px 10px; margin-bottom:6px; font-family:sans-serif;">
                            <div style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:75%;">
                                <div style="font-weight:600; color:#1e293b; font-size:13px; display:flex; align-items:center; gap:6px;">
                                    <span>📄</span> <span>${a.original_filename}</span>
                                    ${a.category ? `<span style="font-size:10px; background:#e0f2fe; color:#0369a1; padding:1px 6px; border-radius:4px; font-weight:500;">${a.category}</span>` : ''}
                                </div>
                                <div style="font-size:11px; color:#64748b; font-family:monospace; margin-top:2px; overflow:hidden; text-overflow:ellipsis;">${a.file_path}</div>
                            </div>
                            <button type="button" class="btn btn-sm btn-secondary" onclick="copySingleDocPath('${a.file_path.replace(/\\/g, '\\\\')}')" style="padding:2px 8px; font-size:11px; white-space:nowrap;">📋 Copy Path</button>
                        </div>
                    `).join('');
                } else {
                    listDiv.innerHTML = '<div class="text-muted p-2">No documents selected</div>';
                }
            }

            const patName = document.getElementById('pf-name').textContent;
            const ipd = document.getElementById('pf-ipd').textContent;
            const insName = document.getElementById('pf-ins').textContent;
            const uhid = document.getElementById('pf-uhid').textContent;
            const ins = (currentAdmission && currentAdmission.insurer) ? currentAdmission.insurer : {};

            const emailRecipientEl = document.getElementById('emailRecipient');
            if (emailRecipientEl) {
                emailRecipientEl.value = ins.portal_email || '';
            }

            // Auto-open patient's folder in Windows Explorer so files are immediately accessible to attach
            apiPost(`/documents/open-folder/${admissionId}`, {}).catch(() => {});

            const body = `Dear ${insName} Claims Desk,

Please find attached the required medical and pre-authorisation documents for the following patient:

Patient Name   : ${patName}
UHID           : ${uhid}
IPD Number     : ${ipd}
Insurance/TPA  : ${insName}

Attached Documents:
${(emailData.attachments || []).map(a => ' - ' + a.original_filename).join('\n')}

Kindly process this request at the earliest.

Regards,
TPA Desk Coordinator
Hospital Cashless Management System`;

            const emailBodyEl = document.getElementById('emailBodyContent');
            if (emailBodyEl) emailBodyEl.value = body;

            // Display TPA Portal in Email Modal if configured
            const emailModalPortalBanner = document.getElementById('emailModalPortalBanner');
            const emailModalPortalDisplay = document.getElementById('emailModalPortalDisplay');
            const portalTarget = ins.portal_url || ins.ip_address;
            if (emailModalPortalBanner && emailModalPortalDisplay) {
                if (portalTarget) {
                    let fullUrl = (portalTarget.startsWith('http://') || portalTarget.startsWith('https://')) ? portalTarget : 'http://' + portalTarget;
                    emailModalPortalBanner.style.display = 'block';
                    emailModalPortalDisplay.innerHTML = `<a href="${fullUrl}" target="_blank" style="color:#1d4ed8; text-decoration:underline; font-weight:600; margin-left:4px;">${portalTarget} ↗</a>`;
                } else {
                    emailModalPortalBanner.style.display = 'none';
                }
            }

            const emailModal = document.getElementById('emailModal');
            if (emailModal) emailModal.classList.add('active');

            // Auto-copy for immediate pasting in email file picker
            if (paths.length === 1) {
                await navigator.clipboard.writeText(paths[0]).catch(() => {});
            } else if (folderPath) {
                await navigator.clipboard.writeText(folderPath).catch(() => {});
            }
            showToast(`✉️ Email draft prepared for ${insName}. Patient folder opened & path copied to clipboard!`, 'success');
        } catch (err) {
            showToast('Failed to prepare email: ' + err.message, 'error');
        }
    };

    // 6.b Portal Submission Logic
    window.initiatePortalSubmission = async () => {
        const checked = Array.from(document.querySelectorAll('.doc-chk:checked'));
        const ids = checked.map(c => c.dataset.id);
        const commType = document.getElementById('submitCommType')?.value || 'PREAUTH';
        const ins = (currentAdmission && currentAdmission.insurer) ? currentAdmission.insurer : {};
        const portalTarget = ins.portal_url || ins.ip_address;

        try {
            if (window.closeSubmitTpaModal) window.closeSubmitTpaModal(); else { const el = document.getElementById('submitTpaModal'); if (el) el.classList.remove('active'); };
            if (window.closeEmailModal) window.closeEmailModal();

            if (!portalTarget) {
                showToast('Portal URL or IP address is not configured for this Insurance/TPA. Please configure in Admin Panel.', 'warning');
                return;
            }

            let targetUrl = portalTarget.trim();
            if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
                targetUrl = 'http://' + targetUrl;
            }
            window.lastPortalTargetUrl = targetUrl;

            // 1. Automatically launch the Patient Folder in Windows Explorer!
            let folderPath = '';
            try {
                const folderRes = await apiPost(`/documents/open-folder/${admissionId}`, {});
                if (folderRes && folderRes.data && folderRes.data.folderPath) {
                    folderPath = folderRes.data.folderPath;
                }
            } catch(e) {
                console.warn('Could not launch Windows Explorer folder:', e);
            }

            // 2. Fetch Selected Document Paths if any were checked
            let selectedFilePaths = [];
            if (ids.length > 0) {
                try {
                    const pathRes = await apiPost(`/documents/copy-paths/${admissionId}`, { documentIds: ids });
                    if (pathRes && pathRes.data && Array.isArray(pathRes.data)) {
                        selectedFilePaths = pathRes.data;
                    }
                } catch(e) {}
            }

            // 3. Prepare Auto-Clipboard Content:
            // Prefer selected files path for immediate Ctrl+V in browser file picker!
            // If no specific documents checked, copy the folder path!
            let clipToCopy = '';
            if (selectedFilePaths.length > 0) {
                clipToCopy = selectedFilePaths.map(p => `"${p}"`).join(' ');
            } else if (folderPath) {
                clipToCopy = folderPath;
            }

            if (clipToCopy) {
                await navigator.clipboard.writeText(clipToCopy).catch(() => {});
            }

            // 4. Populate Portal Helper Modal
            const helperFolderPath = document.getElementById('portalHelperFolderPath');
            if (helperFolderPath) helperFolderPath.textContent = folderPath || 'C:\\HospitalTPA\\storage\\patients\\...';

            const helperPatDetails = document.getElementById('portalHelperPatientDetails');
            const clipText = `UHID: ${currentAdmission.uhid} | IPD: ${currentAdmission.ipd_number} | Policy: ${currentAdmission.patient?.policy_number || ''}`;
            if (helperPatDetails) helperPatDetails.textContent = clipText;

            const selectedWrap = document.getElementById('portalHelperSelectedDocsWrap');
            const selectedPathsEl = document.getElementById('portalHelperSelectedPaths');
            if (selectedWrap && selectedPathsEl) {
                if (selectedFilePaths.length > 0) {
                    selectedWrap.style.display = 'block';
                    selectedPathsEl.innerHTML = selectedFilePaths.map(p => `<div>${p}</div>`).join('');
                } else {
                    selectedWrap.style.display = 'none';
                }
            }

            // 5. Log the portal submission
            await apiPost(`/submission-config/logs`, {
                patient_id: currentAdmission.patient_id,
                uhid: currentAdmission.uhid,
                ipd_number: currentAdmission.ipd_number,
                insurer_id: currentAdmission.insurer_id,
                submission_mode: 'PORTAL',
                communication_type: commType,
                document_ids: JSON.stringify(ids)
            }).catch(() => {});

            await loadCommunicationHistory().catch(() => {});

            // 6. Open Portal in new tab
            window.open(targetUrl, '_blank');

            // 7. Show Portal Helper Modal
            const helperModal = document.getElementById('portalHelperModal');
            if (helperModal) helperModal.classList.add('active');

            showToast(`🌐 Opening ${ins.name || 'TPA'} Portal & 📂 Patient folder opened in Windows Explorer!`, 'success');

        } catch (err) {
            showToast('Failed to launch portal submission: ' + err.message, 'error');
        }
    };

    // 7. EDIT PREAUTH / Repeat Admission Workflow
    const btnGenPreAuth = document.getElementById('btnGeneratePreAuth');
    if (btnGenPreAuth) {
        btnGenPreAuth.addEventListener('click', () => {
            window.location.href = `admission.html?edit_preauth=1&admission_id=${encodeURIComponent(admissionId)}`;
        });
    }

    // 8. Upload Document Modal Logic
    let currentUploadFile = null;

    function handleFileSelect(e) {
        if (e.target.files && e.target.files.length > 0) {
            currentUploadFile = e.target.files[0];
            const nameDiv = document.getElementById('selectedFileName');
            nameDiv.textContent = 'Selected: ' + currentUploadFile.name;
            nameDiv.style.display = 'block';
        }
    }

    document.getElementById('uploadFileInput').addEventListener('change', handleFileSelect);
    document.getElementById('cameraFileInput').addEventListener('change', handleFileSelect);

    document.getElementById('btnUploadDoc').addEventListener('click', () => {
        document.getElementById('uploadFileInput').value = '';
        document.getElementById('cameraFileInput').value = '';
        currentUploadFile = null;
        document.getElementById('selectedFileName').style.display = 'none';
        document.getElementById('uploadDocModal').classList.add('active');
    });

    document.getElementById('btnConfirmUpload').addEventListener('click', async () => {
        const category = document.getElementById('uploadCategory').value;

        if (!currentUploadFile) {
            showToast('Please select a file to upload.', 'warning');
            return;
        }

        const formData = new FormData();
        formData.append('file', currentUploadFile);
        formData.append('category', category);

        const btn = document.getElementById('btnConfirmUpload');
        btn.disabled = true;
        btn.textContent = 'Uploading...';

        try {
            await apiUpload(`/documents/${admissionId}`, formData);
            showToast('✅ Document uploaded successfully!', 'success');
            if (window.closeUploadModal) window.closeUploadModal(); else document.getElementById('uploadDocModal').classList.remove('active');
            await loadDocuments();
        } catch (err) {
            showToast('Failed to upload document: ' + err.message, 'error');
        } finally {
            btn.disabled = false;
            btn.textContent = 'Upload File';
        }
    });

    // 9. Payment Tab & Modal Logic
    function renderPaymentsTab(payments) {
        const tbody = document.getElementById('payTbody');
        if (!payments || payments.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted" style="padding: 24px;">No payments recorded yet. Click "➕ Record Payment" to log settlement receipts.</td></tr>';
            return;
        }

        tbody.innerHTML = payments.map(p => `
            <tr>
                <td>${formatDate(p.payment_date)}</td>
                <td class="font-semibold text-success">${formatINR(p.received_amount)}</td>
                <td>${formatINR(p.tds)}</td>
                <td class="text-danger">${formatINR(p.deduction)}</td>
                <td class="font-mono font-semibold">${p.utr_number || '-'}</td>
                <td class="text-muted text-sm">${p.remarks || '-'}</td>
            </tr>
        `).join('');
    }

    
    document.getElementById('modalPayReceived').addEventListener('input', autoCalcDeduction);
    document.getElementById('modalPayTds').addEventListener('input', autoCalcDeduction);
    
    function autoCalcDeduction() {
        const target = window.currentRemainingBalance || 0;
        const rec = parseFloat(document.getElementById('modalPayReceived').value) || 0;
        const tds = parseFloat(document.getElementById('modalPayTds').value) || 0;
        
        const errorMsgDiv = document.getElementById('paymentErrorMsg');
        const saveBtn = document.getElementById('btnConfirmPayment');
        const reconBtn = document.getElementById('btnPaymentReconsideration');
        const dedInput = document.getElementById('modalPayDed');
        
        if (target <= 0 && (rec > 0 || tds > 0)) {
            dedInput.value = '0.00';
            saveBtn.disabled = true;
            errorMsgDiv.textContent = 'Error: Balance is 0. No further payments can be recorded.';
            errorMsgDiv.style.display = 'block';
            return;
        }

        let ded = target - rec - tds;
        
        if (ded < 0) {
            errorMsgDiv.textContent = 'Error: Received + TDS cannot exceed the Billed/Approved Amount (₹' + target + ').';
            errorMsgDiv.style.display = 'block';
            saveBtn.disabled = true;
            reconBtn.style.display = 'none';
            dedInput.value = '0.00';
        } else {
            errorMsgDiv.style.display = 'none';
            saveBtn.disabled = false;
            dedInput.value = ded.toFixed(2);
            
            // Show Reconsideration button if there is a shortfall
            if (ded > 0) {
                reconBtn.style.display = 'inline-block';
            } else {
                reconBtn.style.display = 'none';
            }
        }
    }

    document.getElementById('btnPaymentReconsideration').addEventListener('click', async () => {
        const ded = parseFloat(document.getElementById('modalPayDed').value) || 0;
        if (ded <= 0) return;
        
        const reason = prompt('Initiating Reconsideration for Shortfall (₹' + ded + ').\nPlease enter a reason:');
        if (!reason) return;
        
        try {
            const btn = document.getElementById('btnPaymentReconsideration');
            btn.disabled = true;
            btn.textContent = 'Initiating...';
            
            const res = await apiPost('/reconsideration/' + admissionId, {
                reason: reason,
                amount_requested: ded,
                documents_submitted: 'Shortfall from Payment Entry',
                remarks: 'Auto-initiated from Payment Entry screen'
            });
            
            showToast('Claim moved to Reconsideration', 'success');
            if (window.closeAddPaymentModal) window.closeAddPaymentModal(); else { const el = document.getElementById('addPaymentModal'); if (el) el.classList.remove('active'); };
            await loadPatientRecord(); // Refresh UI
            
            // Also dispatch custom event for global update
            window.dispatchEvent(new CustomEvent('GlobalStatusUpdate', { detail: { admissionId, status: 'RECONSIDERATION_PENDING' } }));
        } catch (err) {
            showToast('Failed to initiate reconsideration: ' + err.message, 'error');
            const btn = document.getElementById('btnPaymentReconsideration');
            btn.disabled = false;
            btn.textContent = 'Initiate Reconsideration';
        }
    });

    document.getElementById('btnAddPaymentBtn').addEventListener('click', async () => {

        // WORKFLOW GUARD: Check if Payment (Step 5) is allowed before opening modal
        if (typeof WorkflowGuard !== 'undefined') {
            const canProceed = await WorkflowGuard.check(admissionId, 5);
            if (!canProceed) return; // Guard already showed popup
        }

        document.getElementById('modalPayReceived').value = '';
        document.getElementById('modalPayTds').value = '0';
        document.getElementById('modalPayDed').value = '0';
        document.getElementById('modalPayDate').value = new Date().toISOString().split('T')[0];
        document.getElementById('modalPayUtr').value = '';
        document.getElementById('modalPayRemarks').value = '';
        document.getElementById('addPaymentModal').classList.add('active');
    });

    document.getElementById('btnConfirmPayment').addEventListener('click', async () => {
        const rec = parseFloat(document.getElementById('modalPayReceived').value);
        const tds = parseFloat(document.getElementById('modalPayTds').value) || 0;
        const ded = parseFloat(document.getElementById('modalPayDed').value) || 0;
        const date = document.getElementById('modalPayDate').value;
        const utr = document.getElementById('modalPayUtr').value.trim();
        const remarks = document.getElementById('modalPayRemarks').value.trim();

        if (isNaN(rec) || rec < 0 || !date || !utr) {
            showToast('Please provide Received Amount, Date, and UTR number.', 'warning');
            return;
        }

        const target = window.currentRemainingBalance || 0;
        if ((rec + tds + ded) > target && target >= 0) {
            alert('Total Received + TDS + Deduction amount (' + (rec + tds + ded) + ') cannot exceed the remaining balance (' + target + ').');
            return;
        }

        const currentDisDate = (window.currentAdmissionRecord && window.currentAdmissionRecord.discharge) ? window.currentAdmissionRecord.discharge.discharge_date : null;
        const normPay = parseAndNormalizeDate(date) || date;
        const normDis = currentDisDate ? (parseAndNormalizeDate(currentDisDate) || currentDisDate) : null;
        if (normDis && normPay && normPay < normDis) {
            const confirmFix = confirm(`Receiving Date (${formatDate(date)}) cannot be earlier than Discharge Date (${formatDate(currentDisDate)}).\n\nWould you like to correct the Discharge Date to ${formatDate(date)} now?`);
            if (confirmFix) {
                try {
                    await apiPut(`/discharge/${admissionId}`, { discharge_date: normPay });
                    showToast('Discharge Date updated to ' + formatDate(normPay), 'info');
                } catch (e) {
                    showToast('Failed to update Discharge Date: ' + e.message, 'error');
                    return;
                }
            } else {
                showToast(`Receiving Date (${formatDate(date)}) cannot be earlier than Discharge Date (${formatDate(currentDisDate)}).`, 'error');
                return;
            }
        }

        const btn = document.getElementById('btnConfirmPayment');
        btn.disabled = true;
        btn.textContent = 'Saving...';

        try {
            await apiPost(`/payment/${admissionId}`, {
                received_amount: rec,
                tds,
                deduction: ded,
                payment_date: date,
                utr_number: utr,
                remarks
            });
            showToast('✅ Payment recorded successfully!', 'success');
            if (window.closeAddPaymentModal) window.closeAddPaymentModal(); else { const el = document.getElementById('addPaymentModal'); if (el) el.classList.remove('active'); };
            await loadPatientRecord();
        } catch (err) {
            if (err && err.payload && err.payload.workflowBlocked && typeof WorkflowGuard !== 'undefined') {
                if (window.closeAddPaymentModal) window.closeAddPaymentModal(); else { const el = document.getElementById('addPaymentModal'); if (el) el.classList.remove('active'); };
                WorkflowGuard.checkFromApiError(err.payload, admissionId);
            } else {
                showToast('Failed to record payment: ' + err.message, 'error');
            }
        } finally {
            btn.disabled = false;
            btn.textContent = 'Confirm Payment';
        }
    });

    // 10. Reconsiderations Tab & Modal Logic
    function renderReconsTab(recons) {
        const tbody = document.getElementById('reconTbody');
        if (!recons || recons.length === 0) {
              const btnNew = document.getElementById('btnNewReconBtn');
              if (btnNew) btnNew.style.display = 'inline-flex';

            tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted" style="padding: 24px;">No reconsideration tasks for this patient. Click "➕ Initiate Reconsideration" if claim was under-approved.</td></tr>';
            return;
          }
          const btnNew = document.getElementById('btnNewReconBtn');
          if (btnNew) btnNew.style.display = 'none';

        tbody.innerHTML = recons.map(r => `
            <tr>
                <td>${formatDate(r.created_date)}</td>
                <td class="font-semibold">${r.reason}</td>
                <td>${formatINR(r.amount_requested)}</td>
                <td><span class="badge ${r.resolution_status === 'RESOLVED' ? 'badge-success' : 'badge-warning'}">${r.resolution_status}</span></td>
                <td class="text-success font-semibold">${formatINR(r.amount_approved || 0)}</td>
                <td>${r.action || '-'}</td>
            </tr>
        `).join('');
    }

    document.getElementById('btnNewReconBtn').addEventListener('click', () => {
        document.getElementById('modalReconReason').value = '';
        document.getElementById('modalReconAmt').value = '';
        document.getElementById('modalReconRemarks').value = '';
        document.getElementById('initReconModal').classList.add('active');
    });

    document.getElementById('btnConfirmRecon').addEventListener('click', async () => {
        const reason = document.getElementById('modalReconReason').value.trim();
        const amt = parseFloat(document.getElementById('modalReconAmt').value) || 0;
        const remarks = document.getElementById('modalReconRemarks').value.trim();

        if (!reason) {
            showToast('Reason for reconsideration is required.', 'warning');
            return;
        }

        try {
            await apiPost(`/reconsideration/${admissionId}`, {
                reason,
                amount_requested: amt,
                remarks
            });
            showToast('✅ Reconsideration task initiated!', 'success');
            if (window.closeInitReconModal) window.closeInitReconModal(); else { const el = document.getElementById('initReconModal'); if (el) el.classList.remove('active'); };
            await loadPatientRecord();
            if (typeof window.loadPendingBadges === 'function') {
                window.loadPendingBadges();
            }
        } catch (err) {
            showToast('Failed to initiate reconsideration: ' + err.message, 'error');
        }
    });

    // 8. Fetch Communication History
    async function loadCommunicationHistory() {
        try {
            const res = await apiGet(`/submission-config/logs/admission/${admissionId}`);
            const tbody = document.getElementById('historyTbody');
            const list = res.data || [];
            
            if (list.length === 0) {
                tbody.innerHTML = '<tr><td colspan="4" class="text-center text-muted">No communication history found.</td></tr>';
                return;
            }

            tbody.innerHTML = list.map(log => `
                <tr>
                    <td>${formatDate(log.created_at)}</td>
                    <td><span class="badge badge-secondary">${log.communication_type}</span></td>
                    <td>${log.submission_mode}</td>
                    <td><span class="badge ${log.status === 'PENDING' ? 'badge-warning' : (log.status === 'SUCCESS' ? 'badge-success' : 'badge-secondary')}">${log.status}</span></td>
                </tr>
            `).join('');
        } catch (err) {
            console.error('Error loading history:', err);
        }
    }

    // Initial load
    await loadPatientRecord();
    await loadCommunicationHistory();

// --- AI Integration Logic ---
    async function loadAiDocuments(docs) {
        const container = document.getElementById('aiDocumentSelector');
        if (!docs || docs.length === 0) {
            container.innerHTML = '<p class="text-sm text-muted">No documents available.</p>';
            return;
        }
        let html = '';
        docs.forEach(d => {
            const displayName = d.original_filename || d.stored_filename || 'Document';
            html += `
                <label style="display:flex; align-items:center; gap:8px; margin-bottom:8px; cursor:pointer;">
                    <input type="checkbox" class="ai-doc-cb" value="${d.document_id}">
                    <span class="text-sm">${d.category} - <span class="text-muted">${displayName}</span></span>
                </label>
            `;
        });
        container.innerHTML = html;
    }

    // Call this inside loadPatientDetails, right after renderDocumentsList(docs)
    // We will patch the JS to inject loadAiDocuments(docs) below renderDocumentsList(docs)

    const btnGenerateAi = document.getElementById('btnGenerateAi');
    const aiResultArea = document.getElementById('aiResultArea');
    const aiDraftEditor = document.getElementById('aiDraftEditor');
    const btnDiscardAi = document.getElementById('btnDiscardAi');
    const btnSaveAiDraft = document.getElementById('btnSaveAiDraft');

    if (btnGenerateAi) {
        btnGenerateAi.addEventListener('click', async () => {
            const task = document.getElementById('aiTaskSelect').value;
            if (!task) {
                showToast('Please select an AI task', 'warning');
                return;
            }

            const cbs = document.querySelectorAll('.ai-doc-cb:checked');
            const selectedDocIds = Array.from(cbs).map(cb => cb.value);

            if (selectedDocIds.length === 0) {
                showToast('Please select at least one source document for AI context', 'warning');
                return;
            }

            btnGenerateAi.disabled = true;
            btnGenerateAi.textContent = 'Analyzing Documents & Generating...';
            showToast('AI is studying the selected documents. This might take a few moments...', 'info');

            try {
                const res = await apiPost('/ai/task/generate', {
                    admission_id: currentAdmission.admission_id,
                    task_type: task,
                    document_ids: selectedDocIds
                });

                if (res && res.success) {
                    aiDraftEditor.innerHTML = res.draftHtml;
                    aiResultArea.style.display = 'block';
                    showToast('AI Draft Generated!', 'success');
                } else {
                    showToast(res.message || 'AI Generation Failed', 'error');
                }
            } catch (err) {
                console.error(err);
                if (err.message && err.message.includes('Unauthorized')) {
                    showToast('Session expired', 'error');
                } else if (err.status === 403 || (err.message && err.message.includes('not enabled'))) {
                    showToast('AI Mode is not enabled. Please enable it from the top menu first.', 'error');
                } else {
                    showToast('AI Error: ' + (err.message || err.toString()), 'error');
                }
            } finally {
                btnGenerateAi.disabled = false;
                btnGenerateAi.textContent = 'Generate AI Draft';
            }
        });
    }

    if (btnDiscardAi) {
        btnDiscardAi.addEventListener('click', () => {
            if (confirm('Discard this AI draft?')) {
                aiResultArea.style.display = 'none';
                aiDraftEditor.innerHTML = '';
            }
        });
    }

    if (btnSaveAiDraft) {
        btnSaveAiDraft.addEventListener('click', async () => {
            const task = document.getElementById('aiTaskSelect').value;
            const content = aiDraftEditor.innerText;
            const htmlContent = aiDraftEditor.innerHTML;

            btnSaveAiDraft.disabled = true;
            btnSaveAiDraft.textContent = 'Saving...';

            try {
                const res = await apiPost('/ai/task/save', {
                    admission_id: currentAdmission.admission_id,
                    patient_id: currentAdmission.patient.patient_id,
                    task_type: task,
                    content: content,
                    htmlContent: htmlContent
                });

                if (res && res.success) {
                    showToast('AI Draft saved to Patient Folder', 'success');
                    aiResultArea.style.display = 'none';
                    aiDraftEditor.innerHTML = '';
                    
                    // Reload docs
                    await loadPatientRecord(); 
                    
                    // Switch to docs tab
                    document.querySelector('[data-target="tab-docs"]').click();
                } else {
                    showToast(res.message || 'Failed to save', 'error');
                }
            } catch (err) {
                console.error(err);
                showToast('Error saving AI draft', 'error');
            } finally {
                btnSaveAiDraft.disabled = false;
                btnSaveAiDraft.textContent = 'Save to Patient Folder';
            }
        });
    }


    
});
