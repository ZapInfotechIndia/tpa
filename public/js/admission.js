/**
 * admission.js - Production Admission Form Logic
 * Fully wired to real backend endpoints with dynamic doctor/insurer loading,
 * live duplicate checks, conditional UI visibility, conditional NA auto-fill,
 * strict date restrictions, and server-side validation error mapping.
 */

document.addEventListener('DOMContentLoaded', async () => {
    async function initNewAdmissionDefaults() {
        const setupAddMoreBtn = (btnId, containerId, inputClass, placeholder, listId = null) => {
            const btn = document.getElementById(btnId);
            if (btn) {
                btn.addEventListener('click', () => {
                    const container = document.getElementById(containerId);
                    const div = document.createElement('div');
                    div.style.display = 'flex';
                    div.style.gap = '8px';
                    
                    const input = document.createElement('input');
                    input.type = 'text';
                    input.className = inputClass;
                    input.placeholder = placeholder;
                    input.style.flex = '1';
                    if (listId) input.setAttribute('list', listId);
                    
                    const removeBtn = document.createElement('button');
                    removeBtn.type = 'button';
                    removeBtn.className = 'btn btn-sm btn-outline';
                    removeBtn.innerHTML = '&times; Remove';
                    removeBtn.onclick = () => container.removeChild(div);
                    
                    div.appendChild(input);
                    div.appendChild(removeBtn);
                    container.appendChild(div);
                    input.focus();
                });
            }
        };

        setupAddMoreBtn('btnAddDiagnosis', 'diagnosisContainer', 'diagnosis-input', 'Diagnosis');
        setupAddMoreBtn('btnAddIcdCode', 'icdCodeContainer', 'icd-input', 'ICD 10 Code', 'icd10List');
        setupAddMoreBtn('btnAddSurgery', 'surgeryContainer', 'surgery-input', 'Surgery name and Code', 'icd10PcsList');
        setupAddMoreBtn('btnAddOtherTreatments', 'otherTreatmentsContainer', 'other-treatments-input', 'Other details');


        const urlParams = new URLSearchParams(window.location.search);
        if (urlParams.get('sourceAdmId')) return; 
        
        const today = new Date();
        const yyyy = today.getFullYear();
        const mm = String(today.getMonth() + 1).padStart(2, '0');
        const dd = String(today.getDate()).padStart(2, '0');
        const todayStr = `${yyyy}-${mm}-${dd}`;
        const nowHours = String(today.getHours()).padStart(2, '0');
        const nowMinutes = String(today.getMinutes()).padStart(2, '0');
        
        const admDateInput = document.getElementById('admDate');
        const admTimeInput = document.getElementById('admTime');
        
        const admTypeInput = document.getElementById('admType');
        
        // Removed auto-fill date to force manual entry
        // Removed auto-fill time to force manual entry
        
        
        if (admTypeInput) {
            admTypeInput.value = 'Emergency';
            const plannedOpt = admTypeInput.querySelector('option[value="Planned"]');
            if (plannedOpt) plannedOpt.disabled = true;
        }

        // --- NEW ADMISSION AI CHOICE MODAL ---
        let selectedScannerFolder = null;
        const choiceModal = document.getElementById('newAdmissionChoiceModal');
        const isAiAutofillUrl = new URLSearchParams(window.location.search).get('ai_autofill');
        if (choiceModal && isAiAutofillUrl !== '1') {
            choiceModal.classList.add('active');
            
            document.getElementById('closeAdmissionChoiceModal').onclick = () => choiceModal.classList.remove('active');
            document.getElementById('btnManualChoice').onclick = () => choiceModal.classList.remove('active');
            
                        document.getElementById('btnAutoFillChoice').onclick = () => {
                choiceModal.classList.remove('active');
                const btn = document.getElementById('ai-explorer-btn');
                if (btn) {
                    btn.click();
                } else {
                    alert("Universal Folder is still loading, please try again in a moment.");
                }
            };
        }

    }

    let doctorsMap = {};
    let insurersMap = {};
    let isSubmitting = false;
    let savedAdmissionId = null;
    const urlParams = new URLSearchParams(window.location.search);
    const isPlannedTemp = urlParams.get('planned') === 'true';
    if (isPlannedTemp) {
        const ipdInput = document.getElementById('patIpdNumber');
        if (ipdInput) {
            ipdInput.value = '';
            ipdInput.placeholder = 'Auto-generated TEMP.IPD';
            ipdInput.disabled = true;
            ipdInput.title = 'A temporary IPD will be generated automatically.';
            const lbl = ipdInput.previousElementSibling;
            if (lbl) lbl.textContent = 'Temporary IPD';
        }
        const typeInput = document.getElementById('admType');
        if (typeInput) {
            typeInput.value = 'Planned';
            typeInput.disabled = true;
        }
    }

    // 1. Load Base Hospital Profile from Server
    async function loadHospitalDetails() {
        try {
            const res = await apiGet('/admin/hospital').catch(() => null);
            if (res && res.data) {
                const h = res.data;
                const setVal = (id, val) => {
                    const el = document.getElementById(id);
                    if (el) { el.value = val || ''; el.setAttribute('readonly', true); }
                };
                setVal('hospName', h.name || 'City General Hospital');
                setVal('hospLocation', h.location || 'Main Campus');
                // Hospital ID comes exclusively from the selected Insurance's Hospital Empanelment Number (Admin)
                // Do NOT populate hospId with ROHINI ID. Leave blank until an insurer is selected.
                setVal('hospId', '');
                setVal('hospPhone', h.phone || '');
                setVal('hospFax', h.fax || '');
            } else {
                ['hospName', 'hospLocation', 'hospId', 'hospPhone', 'hospFax'].forEach(id => {
                    const el = document.getElementById(id);
                    if (el) el.setAttribute('readonly', true);
                });
            }
        } catch (e) {
            console.warn('Could not load hospital profile:', e);
        }
    }

    // Helper: Synchronize Hospital ID with selected Insurer's Empanelment Number (Admin -> Insurance Master)
    function syncHospitalEmpanelmentId(insurerId) {
        const hospIdInput = document.getElementById('hospId');
        if (!hospIdInput) return;

        if (!insurerId) {
            hospIdInput.value = '';
            return;
        }

        const insurer = insurersMap[insurerId];
        if (insurer && insurer.empanelment_id && String(insurer.empanelment_id).trim()) {
            hospIdInput.value = String(insurer.empanelment_id).trim();
        } else {
            // If no Hospital Empanelment ID is set in Admin, leave blank (no ROHINI ID fallback)
            hospIdInput.value = '';
        }
    }

    // 2. Load Insurers & TPAs Dropdown from Server
    async function loadInsurers() {
        const select = document.getElementById('insurerSelect');
        if (!select) return;

        try {
            const res = await apiGet('/insurers');
            if (res && res.data && res.data.length > 0) {
                const currentVal = select.value;
                insurersMap = {};
                res.data.forEach(ins => {
                    insurersMap[ins.insurer_id] = ins;
                });

                // Populate dynamically from DB sorted alphabetically by name
                const sorted = [...res.data].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
                select.innerHTML = '<option value="">-- Select Insurance/TPA --</option>' +
                    sorted.map(ins => `<option value="${ins.insurer_id}">${escapeHtml(ins.name)} (${ins.type || 'INSURANCE'})</option>`).join('');

                if (currentVal && insurersMap[currentVal]) {
                    select.value = currentVal;
                }

                // If an insurer was already selected, synchronize empanelment id
                if (select.value) {
                    syncHospitalEmpanelmentId(select.value);
                }
            }
        } catch (e) {
            console.warn('Could not load insurers:', e);
        }
    }

    // 3. Load Doctor Master Dropdown from Server
    async function loadDoctors() {
        const select = document.getElementById('docSelect');
        if (!select) return;

        try {
            const res = await apiGet('/doctors');
            if (res && res.data) {
                doctorsMap = {};
                res.data.forEach(d => { doctorsMap[d.doctor_id] = d; });

                select.innerHTML = '<option value="">-- Select Treating Doctor --</option>' +
                    res.data.map(d => `<option value="${d.doctor_id}">${d.name} (${d.qualification || 'MBBS'})</option>`).join('');
            }
        } catch (e) {
            console.warn('Could not load doctors:', e);
        }
    }

    // Auto-populate doctor details and contact phone on select
    const docSelect = document.getElementById('docSelect');
    if (docSelect) {
        docSelect.addEventListener('change', (e) => {
            const docId = e.target.value;
            const doc = doctorsMap[docId];
            if (doc) {
                document.getElementById('docName').value = doc.name || '';
                document.getElementById('docContact').value = doc.contact || '';
                document.getElementById('docQual').value = doc.qualification || '';
                document.getElementById('docRegNo').value = (doc.registration_number || '') + (doc.state_code ? ` (${doc.state_code})` : '');
            } else {
                document.getElementById('docName').value = '';
                document.getElementById('docContact').value = '';
                document.getElementById('docQual').value = '';
                document.getElementById('docRegNo').value = '';
            }
        });
    }

    // 4. Input-level restrictions (Patient Contact & Attendant Contact: digits only, max 10 digits)
    ['patContact', 'patAttendantContact'].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.maxLength = 10;
            el.addEventListener('input', (e) => {
                e.target.value = e.target.value.replace(/[^0-9]/g, '').slice(0, 10);
                const val = e.target.value;
                if (val.length < 10 && val.length > 0) {
                    setFieldError(id, 'Contact number must be exactly 10 digits');
                } else {
                    clearFieldError(id);
                }
            });
            el.addEventListener('blur', (e) => {
                const val = (e.target.value || '').trim();
                if (val && val.length !== 10) {
                    setFieldError(id, 'Contact number must be exactly 10 digits');
                }
            });
        }
    });

    ['patFirstName', 'patMiddleName', 'patLastName', 'patAttendantName'].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.addEventListener('input', (e) => {
                e.target.value = e.target.value.replace(/[^a-zA-Z\s]/g, '');
            });
        }
    });

        // 5. Admission Date Restriction (Cannot select date older than 7 days from current date)
    const admDateInput = document.getElementById('admDate');
    const admTimeInput = document.getElementById('admTime');
    const admTypeInput = document.getElementById('admType');

    function validateAdmissionDateTime() {
        const admDateInput = document.getElementById('admDate');
        const admTimeInput = document.getElementById('admTime');
        const admTypeInput = document.getElementById('admType');
        if (!admDateInput || !admTimeInput || !admTypeInput) return;
        
        const today = new Date();
        const yyyy = today.getFullYear();
        const mm = String(today.getMonth() + 1).padStart(2, '0');
        const dd = String(today.getDate()).padStart(2, '0');
        const todayStr = `${yyyy}-${mm}-${dd}`;
        
        const selectedDate = admDateInput.value;
        
        if (selectedDate) {
            const plannedOpt = admTypeInput.querySelector('option[value="Planned"]');
            const emergOpt = admTypeInput.querySelector('option[value="Emergency"]');
            
            // Re-enable both just in case
            if (plannedOpt) plannedOpt.disabled = false;
            if (emergOpt) emergOpt.disabled = false;

            if (selectedDate > todayStr) {
                admTypeInput.value = 'Planned';
            }
            
            const selectedTime = admTimeInput.value;
            if (selectedDate === todayStr && selectedTime) {
                const nowHours = String(today.getHours()).padStart(2, '0');
                const nowMinutes = String(today.getMinutes()).padStart(2, '0');
                const nowTime = `${nowHours}:${nowMinutes}`;
                
                // Allow past times today, just don't allow future times
                if (selectedTime > nowTime) {
                    admTimeInput.value = nowTime;
                }
            }        }
    }
    
    if (admDateInput) {
        const minDate = new Date();
        minDate.setDate(minDate.getDate() - 7);
        admDateInput.min = minDate.getFullYear() + '-' + String(minDate.getMonth()+1).padStart(2,'0') + '-' + String(minDate.getDate()).padStart(2,'0');
        admDateInput.addEventListener('change', validateAdmissionDateTime);
    }
    if (admTimeInput) {
        admTimeInput.addEventListener('change', validateAdmissionDateTime);
        admTimeInput.addEventListener('input', validateAdmissionDateTime);
    }

    // 6. Age Auto-Calculation from DOB (Handles DD/MM/YYYY, ISO, Leap Years, Future DOB guard)
    const patDob = document.getElementById('patDob');
    const patAgeYears = document.getElementById('patAgeYears');
    const patAgeMonths = document.getElementById('patAgeMonths');

    function calculateAgeFromDob(dobVal) {
        if (!patAgeYears || !patAgeMonths) return;

        if (!dobVal || typeof dobVal !== 'string' || !dobVal.trim()) {
            patAgeYears.value = '';
            patAgeMonths.value = '';
            return;
        }

        const normalized = parseAndNormalizeDate(dobVal);
        if (!normalized) {
            return; // Incomplete while typing
        }

        const [y, m, d] = normalized.split('-').map(Number);
        const dobDate = new Date(y, m - 1, d);
        const today = new Date();

        if (dobDate > today) {
            if (typeof showToast === 'function') {
                showToast('Date of Birth cannot be in the future', 'warning');
            }
            patAgeYears.value = '';
            patAgeMonths.value = '';
            return;
        }

        let ageYears = today.getFullYear() - y;
        let ageMonths = today.getMonth() - (m - 1);
        let ageDays = today.getDate() - d;

        if (ageDays < 0) {
            ageMonths--;
        }
        if (ageMonths < 0) {
            ageYears--;
            ageMonths += 12;
        }

        if (ageYears < 0) ageYears = 0;
        if (ageMonths < 0) ageMonths = 0;

        patAgeYears.value = ageYears;
        patAgeMonths.value = ageMonths;

        patAgeYears.dispatchEvent(new Event('input', { bubbles: true }));
        patAgeMonths.dispatchEvent(new Event('input', { bubbles: true }));
    }

    if (patDob) {
        patDob.addEventListener('input', (e) => calculateAgeFromDob(e.target.value));
        patDob.addEventListener('change', (e) => calculateAgeFromDob(e.target.value));
        patDob.addEventListener('blur', (e) => calculateAgeFromDob(e.target.value));
    }

    // 7. Dynamic Cost Auto-Calculation
    const costInputs = document.querySelectorAll('.cost-input');
    costInputs.forEach(input => {
        input.addEventListener('input', calculateTotalCost);
    });

    function calculateTotalCost() {
        let total = 0;
        costInputs.forEach(input => {
            const val = parseFloat(input.value) || 0;
            total += Math.max(0, val);
        });
        const totalEl = document.getElementById('costTotal');
        if (totalEl) totalEl.value = total;
    }

    // 8. Conditional Section Display Logic (Proposed Line of Treatment)
    const treatSelect = document.getElementById('clinTreatmentLine');
    if (treatSelect) {
        treatSelect.addEventListener('change', (e) => {
            const val = e.target.value;
            const isMedicalOrInvest = (val === 'Medical Management' || val === 'Investigation');
            const isSurgical = (val === 'Surgical Management');
            const isOther = (val === 'Non allopathic treatment' || val === 'Intensive Care' || val === 'Naturopathy' || val === 'AYUSH' || val === 'Other');

            const toggle = (id, show) => {
                const el = document.getElementById(id);
                if (el) el.style.display = show ? 'flex' : 'none';
            };

            toggle('wrap_clinInvestDetails', isMedicalOrInvest);
            toggle('wrap_clinDrugRoute', isMedicalOrInvest);
            toggle('wrap_clinSurgeryDetails', isSurgical);
            toggle('wrap_clinOtherTreatments', isOther);

            if (!isSurgical) {
                const surgEl = document.getElementById('clinSurgeryDetails');
                if (surgEl) {
                    surgEl.classList.remove('input-error', 'has-error');
                    const fieldParent = surgEl.closest('.field');
                    if (fieldParent) {
                        fieldParent.classList.remove('has-error');
                        const msg = fieldParent.querySelector('.field-error-msg');
                        if (msg) msg.remove();
                    }
                }
            }
        });
    }

    // 9. Conditional NA Auto-Fill: Other Mediclaim
    const otherIns = document.getElementById('patOtherIns');
    const otherInsDetails = document.getElementById('patOtherInsDetails');
    function syncOtherIns() {
        if (!otherIns || !otherInsDetails) return;
        if (otherIns.value === 'No') {
            otherInsDetails.value = 'NA';
            otherInsDetails.setAttribute('readonly', true);
        } else {
            if (otherInsDetails.value === 'NA') otherInsDetails.value = '';
            otherInsDetails.removeAttribute('readonly');
            otherInsDetails.required = true;
        }
    }
    if (otherIns) otherIns.addEventListener('change', syncOtherIns);
    syncOtherIns();

    // 10. Conditional NA Auto-Fill: Family Physician
    const famPhy = document.getElementById('patFamPhysician');
    const famPhyDetails = document.getElementById('patFamPhysicianDetails');
    function syncFamPhy() {
        if (!famPhy || !famPhyDetails) return;
        if (famPhy.value === 'No') {
            famPhyDetails.value = 'NA';
            famPhyDetails.setAttribute('readonly', true);
        } else {
            if (famPhyDetails.value === 'NA') famPhyDetails.value = '';
            famPhyDetails.removeAttribute('readonly');
            famPhyDetails.required = true;
        }
    }
    if (famPhy) famPhy.addEventListener('change', syncFamPhy);
    syncFamPhy();

    // 11. Conditional NA Auto-Fill: RTA Section
    const injRta = document.getElementById('injRta');
    const injOccur = document.getElementById('injOccur');
    const injPolice = document.getElementById('injPolice');
    const injFirNo = document.getElementById('injFirNo');
    const injDate = document.getElementById('injDate');
    const injAbuse = document.getElementById('injAbuse');
    const injTest = document.getElementById('injTest');

    function syncRta() {
        if (!injRta) return;
        const isNo = injRta.value === 'No';
        if (isNo) {
            if (injOccur) { injOccur.value = 'NA'; injOccur.setAttribute('readonly', true); }
            if (injPolice) { injPolice.value = 'No'; injPolice.disabled = true; }
            if (injFirNo) { injFirNo.value = 'NA'; injFirNo.setAttribute('readonly', true); }
            if (injDate) { injDate.value = ''; injDate.disabled = true; }
            if (injAbuse) { injAbuse.value = 'No'; injAbuse.disabled = true; }
            if (injTest) { injTest.value = 'No'; injTest.disabled = true; }
        } else if (injRta.value === 'Yes') {
            if (injOccur) { if (injOccur.value === 'NA') injOccur.value = ''; injOccur.removeAttribute('readonly'); }
            if (injPolice) { injPolice.disabled = false; }
            if (injFirNo) { if (injFirNo.value === 'NA') injFirNo.value = ''; injFirNo.removeAttribute('readonly'); }
            if (injDate) { injDate.disabled = false; }
            if (injAbuse) { injAbuse.disabled = false; }
            if (injTest) { injTest.disabled = false; }
        }
    }
    if (injRta) injRta.addEventListener('change', syncRta);

    // 11b. Conditional Maternity Section Display & GPLA Clean
    const matIsMaternity = document.getElementById('matIsMaternity');
    const wrapMatGpla = document.getElementById('wrap_matGpla');
    const wrapMatEdd = document.getElementById('wrap_matEdd');
    const matG = document.getElementById('matG');
    const matP = document.getElementById('matP');
    const matL = document.getElementById('matL');
    const matA = document.getElementById('matA');
    const matEdd = document.getElementById('matEdd');

    function syncMaternity() {
        if (!matIsMaternity) return;
        const isYes = matIsMaternity.value === 'Yes';
        if (wrapMatGpla) wrapMatGpla.style.display = isYes ? 'block' : 'none';
        if (wrapMatEdd) wrapMatEdd.style.display = isYes ? 'block' : 'none';
        
        if (!isYes) {
            if (matG) matG.value = '';
            if (matP) matP.value = '';
            if (matL) matL.value = '';
            if (matA) matA.value = '';
            if (matEdd) matEdd.value = '';
        }
    }
    if (matIsMaternity) matIsMaternity.addEventListener('change', syncMaternity);
    syncMaternity();

    // 12. Conditional NA Auto-Fill: Mandatory Past History of Chronic Illness
    const histHasChronic = document.getElementById('histHasChronic');
    const chronicInputs = [
        'histDiabetes', 'histHeart', 'histHyperT', 'histHyperL', 
        'histOsteo', 'histAsthma', 'histCancer', 'histAbuse', 'histHiv'
    ];
    const histOther = document.getElementById('histOther');

    function syncChronicHistory() {
        if (!histHasChronic) return;
        const isNo = histHasChronic.value === 'No';
        chronicInputs.forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                if (isNo) {
                    el.value = '';
                    el.disabled = true;
                } else {
                    el.disabled = false;
                }
            }
        });
        if (histOther) {
            if (isNo) {
                histOther.value = 'NA';
                histOther.setAttribute('readonly', true);
            } else {
                if (histOther.value === 'NA') histOther.value = '';
                histOther.removeAttribute('readonly');
            }
        }
    }
    if (histHasChronic) histHasChronic.addEventListener('change', syncChronicHistory);
    syncChronicHistory();

    // 13. UHID Auto-Fill for Returning Patients (Auto-fills Demographics & History, leaves new IPD blank)
    let isPatientAutofilled = false;

    async function handleUhidAutoFill(uhidVal) {
        const uhid = (uhidVal || document.getElementById('patUhid')?.value || '').trim();
        if (!uhid || uhid.length < 2) return false;

        try {
            const res = await apiGet('/admissions/patient-lookup', { uhid });
            if (res && res.success && res.found && res.data && res.data.patient) {
                const pat = res.data.patient;
                const lastAdm = res.data.lastAdmission;
                isPatientAutofilled = true;

                const setVal = (id, val) => {
                    const el = document.getElementById(id);
                    if (el && val != null && val !== '') {
                        el.value = val;
                        el.dispatchEvent(new Event('input', { bubbles: true }));
                        el.dispatchEvent(new Event('change', { bubbles: true }));
                        el.classList.remove('input-error', 'has-error');
                        const parent = el.closest('.field');
                        if (parent) {
                            parent.classList.remove('has-error');
                            const msg = parent.querySelector('.field-error-msg');
                            if (msg) msg.remove();
                        }
                    }
                };

                // Auto-fill Patient Demographics
                setVal('patFirstName', pat.first_name);
                setVal('patMiddleName', pat.middle_name || '');
                setVal('patLastName', pat.last_name || '');
                if (pat.gender) setVal('patGender', pat.gender);
                if (pat.dob) {
                    setVal('patDob', formatDate(pat.dob));
                    if (typeof calculateAgeFromDob === 'function') {
                        calculateAgeFromDob(pat.dob);
                    }
                }
                setVal('patContact', pat.contact);
                setVal('patAttendantName', pat.attendant_name);
                setVal('patAttendantContact', pat.attendant_contact);

                // Insurance / Identity
                setVal('patInsuredId', pat.insured_card_id);
                setVal('patPolicyNo', pat.policy_number);
                setVal('patCorporateName', pat.corporate_name);
                setVal('patEmpId', pat.employee_id);
                setVal('patOccupation', pat.occupation);
                setVal('patAddress', pat.address);

                if (pat.other_insurance) {
                    const otherInsEl = document.getElementById('patOtherIns');
                    if (otherInsEl) {
                        otherInsEl.value = 'Yes';
                        if (typeof syncOtherIns === 'function') syncOtherIns();
                    }
                    setVal('patOtherInsDetails', pat.other_insurance_details);
                }

                if (pat.family_physician) {
                    const docFamEl = document.getElementById('patFamPhysician');
                    if (docFamEl) {
                        docFamEl.value = 'Yes';
                        if (typeof syncPhysician === 'function') syncPhysician();
                    }
                    setVal('patFamPhysicianDetails', pat.family_physician_details);
                }

                // Auto-fill Chronic Illness history from previous records
                if (lastAdm) {
                    const hasAnyChronic = Boolean(
                        lastAdm.diabetes_since || lastAdm.heart_disease_since ||
                        lastAdm.hypertension_since || lastAdm.hyperlipidemia_since ||
                        lastAdm.osteoarthritis_since || lastAdm.asthma_since ||
                        lastAdm.cancer_since || lastAdm.substance_abuse_since ||
                        lastAdm.hiv_since || lastAdm.other_ailment_details
                    );
                    if (hasAnyChronic) {
                        const histSelect = document.getElementById('histHasChronic');
                        if (histSelect) {
                            histSelect.value = 'Yes';
                            if (typeof syncChronicHistory === 'function') syncChronicHistory();
                        }
                        if (lastAdm.diabetes_since) setVal('histDiabetes', lastAdm.diabetes_since);
                        if (lastAdm.heart_disease_since) setVal('histHeart', lastAdm.heart_disease_since);
                        if (lastAdm.hypertension_since) setVal('histHyperT', lastAdm.hypertension_since);
                        if (lastAdm.hyperlipidemia_since) setVal('histHyperL', lastAdm.hyperlipidemia_since);
                        if (lastAdm.osteoarthritis_since) setVal('histOsteo', lastAdm.osteoarthritis_since);
                        if (lastAdm.asthma_since) setVal('histAsthma', lastAdm.asthma_since);
                        if (lastAdm.cancer_since) setVal('histCancer', lastAdm.cancer_since);
                        if (lastAdm.substance_abuse_since) setVal('histAbuse', lastAdm.substance_abuse_since);
                        if (lastAdm.hiv_since) setVal('histHiv', lastAdm.hiv_since);
                        if (lastAdm.other_ailment_details) setVal('histOther', lastAdm.other_ailment_details);
                    }
                }

                // NOTE: DO NOT AUTO-FILL IPD NUMBER!
                // IPD Number is unique to every admission event.

                const warnPanel = document.getElementById('duplicateWarning');
                if (warnPanel) {
                    warnPanel.classList.remove('hard-error');
                    warnPanel.classList.add('active', 'patient-autofilled');
                    const fullName = `${pat.first_name || ''} ${pat.last_name || ''}`.trim();
                    warnPanel.innerHTML = `<strong>✅ Returning Patient Found (${escapeHtml(pat.uhid)}):</strong> Demographic &amp; insurance details for <strong>${escapeHtml(fullName)}</strong> have been auto-filled. Please enter the new <strong>IPD Number</strong> for this admission. All fields are editable.`;
                }

                if (typeof showToast === 'function') {
                    showToast(`Returning patient ${pat.first_name || ''} auto-filled. Enter new IPD number.`, 'success');
                }
                return true;
            } else {
                isPatientAutofilled = false;
                const warnPanel = document.getElementById('duplicateWarning');
                if (warnPanel && warnPanel.classList.contains('patient-autofilled')) {
                    warnPanel.classList.remove('active', 'patient-autofilled');
                }
            }
        } catch (err) {
            console.warn('Patient lookup notice:', err.message);
        }
        return false;
    }

    const uhidInput = document.getElementById('patUhid');
    if (uhidInput) {
        uhidInput.addEventListener('blur', () => handleUhidAutoFill());
        uhidInput.addEventListener('change', () => handleUhidAutoFill());
    }

    // 14. Live Backend Duplicate Detection on Blur (Soft Warning vs Hard Error)
    ['patIpdNumber', 'patInsuredId', 'patPolicyNo'].forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;

        el.addEventListener('blur', async () => {
            if (isPatientAutofilled && id !== 'patIpdNumber') return;

            const uhid = (document.getElementById('patUhid')?.value || '').trim();
            const ipd = (document.getElementById('patIpdNumber')?.value || '').trim();
            const cardId = (document.getElementById('patInsuredId')?.value || '').trim();
            const policyNo = (document.getElementById('patPolicyNo')?.value || '').trim();
            const fName = (document.getElementById('patFirstName')?.value || '').trim();
            const dob = document.getElementById('patDob')?.value || '';

            if (!uhid && !ipd && !cardId) return;

            try {
                const admDate = document.getElementById('admDate')?.value;
                const ipdYear = admDate ? new Date(admDate).getFullYear() : new Date().getFullYear();

                const res = await apiGet('/admissions/duplicate-check', {
                    uhid,
                    ipd_number: ipd,
                    ipd_year: ipdYear,
                    insured_card_id: cardId,
                    policy_number: policyNo,
                    first_name: fName,
                    dob
                });

                const warnPanel = document.getElementById('duplicateWarning');
                if (res && res.data && res.data.length > 0) {
                    const matchTypes = res.data.map(d => d.type).join(', ');
                    if (!isPatientAutofilled) {
                        warnPanel.classList.remove('hard-error', 'patient-autofilled');
                        warnPanel.innerHTML = `<strong>⚠️ Possible Existing Patient/Claim Found:</strong> Matches existing record on <strong>${escapeHtml(matchTypes)}</strong>. This is an informational notice — verify details before proceeding.`;
                        warnPanel.classList.add('active');
                    }
                } else if (!isPatientAutofilled) {
                    warnPanel.classList.remove('active', 'hard-error', 'patient-autofilled');
                }
            } catch (e) {
                // Silently ignore duplicate check network errors
            }
        });
    });

    // -----------------------------------------------------------------------
    // FIELD MAPPINGS & LABELS FOR VALIDATION & UI FEEDBACK
    // -----------------------------------------------------------------------
    const FIELD_ID_MAP = {
        'insurer_id': 'insurerSelect',
        'insurerSelect': 'insurerSelect',
        'doctor_id': 'docSelect',
        'docSelect': 'docSelect',
        'uhid': 'patUhid',
        'patUhid': 'patUhid',
        'ipd_number': 'patIpdNumber',
        'patIpdNumber': 'patIpdNumber',
        'attendant_name': 'patAttendantName',
        'patAttendantName': 'patAttendantName',
        'attendant_contact': 'patAttendantContact',
        'patAttendantContact': 'patAttendantContact',
        'patient_first_name': 'patFirstName',
        'first_name': 'patFirstName',
        'patFirstName': 'patFirstName',
        'patient_middle_name': 'patMiddleName',
        'middle_name': 'patMiddleName',
        'patMiddleName': 'patMiddleName',
        'patient_last_name': 'patLastName',
        'last_name': 'patLastName',
        'patLastName': 'patLastName',
        'gender': 'patGender',
        'patGender': 'patGender',
        'dob': 'patDob',
        'patDob': 'patDob',
        'age_years': 'patAgeYears',
        'patAgeYears': 'patAgeYears',
        'age_months': 'patAgeMonths',
        'patAgeMonths': 'patAgeMonths',
        'contact': 'patContact',
        'patContact': 'patContact',
        'insured_card_id': 'patInsuredId',
        'patInsuredId': 'patInsuredId',
        'policy_number': 'patPolicyNo',
        'patPolicyNo': 'patPolicyNo',
        'corporate_name': 'patCorporateName',
        'patCorporateName': 'patCorporateName',
        'employee_id': 'patEmpId',
        'patEmpId': 'patEmpId',
        'occupation': 'patOccupation',
        'patOccupation': 'patOccupation',
        'patient_occupation': 'patOccupation',
        'address': 'patAddress',
        'patAddress': 'patAddress',
        'patient_address': 'patAddress',
        'other_insurance': 'patOtherIns',
        'patOtherIns': 'patOtherIns',
        'other_insurance_details': 'patOtherInsDetails',
        'patOtherInsDetails': 'patOtherInsDetails',
        'family_physician': 'patFamPhysician',
        'patFamPhysician': 'patFamPhysician',
        'family_physician_details': 'patFamPhysicianDetails',
        'patFamPhysicianDetails': 'patFamPhysicianDetails',
        'illness_name': 'clinIllness',
        'clinIllness': 'clinIllness',
        'diagnosis': 'clinDiagnosis',
        'clinDiagnosis': 'clinDiagnosis',
        'duration_days': 'clinDuration',
        'clinDuration': 'clinDuration',
        'first_consult_date': 'clinFirstConsult',
        'clinFirstConsult': 'clinFirstConsult',
        'past_history': 'clinPastHistory',
        'clinPastHistory': 'clinPastHistory',
        'icd10_code': 'clinIcdCode',
        'clinIcdCode': 'clinIcdCode',
        'treatment_line': 'clinTreatmentLine',
        'clinTreatmentLine': 'clinTreatmentLine',
        'invest_details': 'clinInvestDetails',
        'clinInvestDetails': 'clinInvestDetails',
        'drug_route': 'clinDrugRoute',
        'clinDrugRoute': 'clinDrugRoute',
        'surgery_name': 'clinSurgeryDetails',
        'clinSurgeryName': 'clinSurgeryDetails',
        'clinSurgeryDetails': 'clinSurgeryDetails',
        'icd_pcs_code': 'clinIcdPcs',
        'clinIcdPcs': 'clinIcdPcs',
        'other_treatment_details': 'clinOtherTreatments',
        'clinOtherTreatments': 'clinOtherTreatments',
        'injury_occurred': 'injOccur',
        'injOccur': 'injOccur',
        'is_rta': 'injRta',
        'injRta': 'injRta',
        'injury_date': 'injDate',
        'injDate': 'injDate',
        'reported_police': 'injPolice',
        'injPolice': 'injPolice',
        'fir_number': 'injFirNo',
        'injFirNo': 'injFirNo',
        'substance_abuse': 'injAbuse',
        'injAbuse': 'injAbuse',
        'test_conducted': 'injTest',
        'injTest': 'injTest',
        'is_maternity': 'matIsMaternity',
        'matIsMaternity': 'matIsMaternity',
        'mat_g': 'matG',
        'matG': 'matG',
        'mat_p': 'matP',
        'matP': 'matP',
        'mat_l': 'matL',
        'matL': 'matL',
        'mat_a': 'matA',
        'matA': 'matA',
        'expected_delivery_date': 'matEdd',
        'matEdd': 'matEdd',
        'admission_date': 'admDate',
        'admDate': 'admDate',
        'admission_time': 'admTime',
        'admTime': 'admTime',
        'admission_type': 'admType',
        'admType': 'admType',
        'expected_days': 'admDays',
        'admDays': 'admDays',
        'room_type': 'admRoomType',
        'admRoomType': 'admRoomType',
        'room_rent': 'costRoom',
        'costRoom': 'costRoom',
        'investigation': 'costInvest',
        'costInvest': 'costInvest',
        'icu_charges': 'costIcu',
        'costIcu': 'costIcu',
        'ot_charges': 'costOt',
        'costOt': 'costOt',
        'professional_fees': 'costProf',
        'costProf': 'costProf',
        'medicines': 'costMeds',
        'costMeds': 'costMeds',
        'other_expenses': 'costOther',
        'costOther': 'costOther',
        'package_charges': 'costPackage',
        'costPackage': 'costPackage',
        'total_cost': 'costTotal',
        'costTotal': 'costTotal'
    };

    const FIELD_LABELS = {
        'insurerSelect': 'Insurance Company / TPA',
        'patUhid': 'UHID',
        'patIpdNumber': 'IPD Number',
        'patAttendantName': 'Attendant Name',
        'patAttendantContact': 'Attendant Contact',
        'patFirstName': 'First Name',
        'patMiddleName': 'Middle Name',
        'patLastName': 'Surname / Last Name',
        'patGender': 'Gender',
        'patDob': 'Date of Birth',
        'patAgeYears': 'Age (Years)',
        'patAgeMonths': 'Age (Months)',
        'patContact': 'Patient Contact Number',
        'patInsuredId': 'Insured Card ID Number',
        'patPolicyNo': 'Policy Number / Corporate Name',
        'patEmpId': 'Employee ID',
        'patOccupation': 'Occupation',
        'patAddress': 'Patient Address',
        'patOtherInsDetails': 'Other Insurance Details',
        'patFamPhysicianDetails': 'Family Physician Details',
        'docSelect': 'Treating Doctor',
        'clinIllness': 'Name of Illness / Disease',
        'clinDiagnosis': 'Provisional Diagnosis',
        'clinDuration': 'Duration of Present Ailment',
        'clinFirstConsult': 'First Consultation Date',
        'clinIcdCode': 'ICD-10 Code',
        'clinTreatmentLine': 'Proposed Line of Treatment',
        'clinSurgeryDetails': 'Surgery Name / Details',
        'clinSurgeryName': 'Surgery Name / Details',
        'clinIcdPcs': 'ICD-10 PCS Code',
        'injDate': 'Date of Injury',
        'injFirNo': 'FIR Number',
        'matG': 'Gravida (G)',
        'matP': 'Para (P)',
        'matL': 'Living (L)',
        'matA': 'Abortion (A)',
        'matEdd': 'Date of Delivery (EDD)',
        'admDate': 'Date of Admission',
        'admTime': 'Time of Admission',
        'admType': 'Admission Type',
        'admDays': 'Expected Days Stay',
        'admRoomType': 'Room Type',
        'costRoom': 'Room Rent',
        'costTotal': 'Total Expected Cost'
    };

    function clearAllFieldErrors() {
        document.querySelectorAll('.input-error, .has-error').forEach(el => {
            el.classList.remove('input-error', 'has-error');
        });
        document.querySelectorAll('.field-error-msg').forEach(el => el.remove());
        const summary = document.getElementById('errorSummary');
        if (summary) {
            summary.classList.remove('active');
            const list = document.getElementById('errorList');
            if (list) list.innerHTML = '';
        }
    }

    function setFieldError(fieldKey, message) {
        const domId = FIELD_ID_MAP[fieldKey] || fieldKey;
        const inputEl = document.getElementById(domId);
        if (!inputEl) return;

        inputEl.classList.add('input-error', 'has-error');
        const fieldContainer = inputEl.closest('.field');
        if (fieldContainer) {
            fieldContainer.classList.add('has-error');
            const existingMsg = fieldContainer.querySelector('.field-error-msg');
            if (existingMsg) existingMsg.remove();

            const msgDiv = document.createElement('div');
            msgDiv.className = 'field-error-msg';
            msgDiv.id = `err_msg_${domId}`;
            msgDiv.innerHTML = `<svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clip-rule="evenodd"></path></svg><span>${escapeHtml(typeof getT === 'function' ? getT(message) : message)}</span>`;
            fieldContainer.appendChild(msgDiv);
        }

        const clearHandler = () => {
            inputEl.classList.remove('input-error', 'has-error');
            if (fieldContainer) {
                fieldContainer.classList.remove('has-error');
                const existingMsg = fieldContainer.querySelector('.field-error-msg');
                if (existingMsg) existingMsg.remove();
            }
            if (!document.querySelector('.input-error, .has-error')) {
                const summary = document.getElementById('errorSummary');
                if (summary) summary.classList.remove('active');
            }
        };
        inputEl.addEventListener('input', clearHandler, { once: true });
        inputEl.addEventListener('change', clearHandler, { once: true });
    }

    function renderErrorSummary(title, errorItems) {
    const summary = document.getElementById("errorSummary");
    const list = document.getElementById("errorList");
    if (!summary || !list) return;

    list.innerHTML = "";
    const h3 = summary.querySelector("h3");
    if (h3) {
        const t = typeof getT === "function" ? getT(title) : title;
        h3.innerHTML = "<span style=\"font-size:1.1rem\">⚠️</span> " + escapeHtml(t);
    }

    let hint = summary.querySelector(".error-hint");
    if (!hint) {
        hint = document.createElement("div");
        hint.className = "error-hint";
        summary.insertBefore(hint, list);
    }
    hint.textContent = typeof getT === "function" ? getT("Please review and fix the highlighted fields below. Click any item to jump directly to it:") : "Please review and fix the highlighted fields below. Click any item to jump directly to it:";

    errorItems.forEach(({ fieldId, message }) => {
        const domId = FIELD_ID_MAP[fieldId] || fieldId;
        const label = FIELD_LABELS[domId] || domId;
        const li = document.createElement("li");
        const transLabel = typeof getT === "function" ? getT(label) : label;
        const transMsg = typeof getT === "function" ? getT(message) : message;
        li.innerHTML = "<span class=\"bullet-dot\"></span> <div><span class=\"field-name\">" + escapeHtml(transLabel) + ":</span> <span>" + escapeHtml(transMsg) + "</span></div>";
        li.onclick = () => {
                const el = document.getElementById(domId);
                if (el) {
                    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    el.focus();
                }
            };
            list.appendChild(li);
        });

        summary.classList.add('active');
    }

    function scrollToFirstError() {
        const firstErr = document.querySelector('.input-error, .has-error input, .has-error select, .has-error textarea');
        if (firstErr) {
            firstErr.scrollIntoView({ behavior: 'smooth', block: 'center' });
            firstErr.focus();
        } else {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    }

    // 14. Submit Admission Handler
    const submitBtn = document.getElementById('generateRequestBtn');
    if (submitBtn) {
        submitBtn.addEventListener('click', validateAndSubmit);
    }

    async function validateAndSubmit() {
        if (isSubmitting) return;

        // Requirement 6: ARE YOU SURE ? YES/NO
        if (!confirm("ARE YOU SURE?\nDo you want to generate the Pre-Auth request?")) {
            return;
        }

        // Clear all existing UI errors
        clearAllFieldErrors();

        // Read all form inputs
        const getVal = (id) => {
            if (id === 'clinDiagnosis') {
                const inputs = Array.from(document.querySelectorAll('.diagnosis-input'));
                return inputs.map(i => i.value.trim()).filter(v => v).join(', ');
            }
            return (document.getElementById(id)?.value || '').trim();
        };
        const getNum = (id) => parseFloat(document.getElementById(id)?.value) || 0;

        const payload = {
            scannerFolder: typeof selectedScannerFolder !== 'undefined' ? selectedScannerFolder : null,
            isPlannedTemp: getVal('admType') === 'Planned' && !getVal('patIpdNumber'),
            insurerSelect: getVal('insurerSelect'),
            patUhid: getVal('patUhid'),
            patIpdNumber: getVal('patIpdNumber'),
            patAttendantName: getVal('patAttendantName'),
            patAttendantContact: getVal('patAttendantContact'),
            
            patFirstName: getVal('patFirstName'),
            patMiddleName: getVal('patMiddleName'),
            patLastName: getVal('patLastName'),
            patGender: getVal('patGender'),
            patDob: getVal('patDob'),
            patAgeYears: parseInt(getVal('patAgeYears')),
            patAgeMonths: parseInt(getVal('patAgeMonths')) || 0,
            patContact: getVal('patContact'),
            patInsuredId: getVal('patInsuredId'),
            patPolicyNo: getVal('patPolicyNo'),
            patEmpId: getVal('patEmpId'),
            patOccupation: getVal('patOccupation'),
            patAddress: getVal('patAddress'),
            patOtherIns: getVal('patOtherIns'),
            patOtherInsDetails: getVal('patOtherInsDetails'),
            patFamPhysician: getVal('patFamPhysician'),
            patFamPhysicianDetails: getVal('patFamPhysicianDetails'),

            docSelect: getVal('docSelect'),
            
            clinIllness: getVal('clinIllness'),
            clinDiagnosis: getVal('clinDiagnosis'),
            clinDuration: parseInt(getVal('clinDuration')),
            clinFirstConsult: getVal('clinFirstConsult'),
            clinPastHistory: getVal('clinPastHistory'),
            clinIcdCode: getVal('clinIcdCode'),
            clinTreatmentLine: getVal('clinTreatmentLine'),
            clinInvestDetails: getVal('clinInvestDetails'),
            clinDrugRoute: getVal('clinDrugRoute'),
            clinSurgeryName: getVal('clinSurgeryDetails') || getVal('clinSurgeryName'),
            clinSurgeryDetails: getVal('clinSurgeryDetails') || getVal('clinSurgeryName'),
            clinIcdPcs: getVal('clinIcdPcs'),
            clinOtherTreatments: getVal('clinOtherTreatments'),

            injOccur: getVal('injOccur'),
            injRta: getVal('injRta'),
            injDate: getVal('injDate'),
            injPolice: getVal('injPolice'),
            injFirNo: getVal('injFirNo'),
            injAbuse: getVal('injAbuse'),
            matIsMaternity: getVal('matIsMaternity') || 'No',
            is_maternity: (getVal('matIsMaternity') === 'Yes') ? 1 : 0,
            matG: (getVal('matIsMaternity') === 'Yes') ? getVal('matG') : '',
            matP: (getVal('matIsMaternity') === 'Yes') ? getVal('matP') : '',
            matL: (getVal('matIsMaternity') === 'Yes') ? getVal('matL') : '',
            matA: (getVal('matIsMaternity') === 'Yes') ? getVal('matA') : '',
            matEdd: (getVal('matIsMaternity') === 'Yes') ? getVal('matEdd') : '',

            admDate: getVal('admDate'),
            admTime: getVal('admTime'),
            admType: getVal('admType'),
            admDays: parseInt(getVal('admDays')),
            admRoomType: getVal('admRoomType'),

            costRoom: getNum('costRoom'),
            costInvest: getNum('costInvest'),
            costIcu: getNum('costIcu'),
            costOt: getNum('costOt'),
            costProf: getNum('costProf'),
            costMeds: getNum('costMeds'),
            costOther: getNum('costOther'),
            costPackage: getNum('costPackage'),
            costTotal: getNum('costTotal'),

            histDiabetes: getVal('histDiabetes'),
            histHeart: getVal('histHeart'),
            histHyperT: getVal('histHyperT'),
            histHyperL: getVal('histHyperL'),
            histOsteo: getVal('histOsteo'),
            histAsthma: getVal('histAsthma'),
            histCancer: getVal('histCancer'),
            histAbuse: getVal('histAbuse'),
            histHiv: getVal('histHiv'),
            histOther: getVal('histOther')
        };

        // Client-side validation checks
        const clientErrors = [];
        const requireField = (id, label) => {
            const val = payload[id];
            if (val === undefined || val === null || String(val).trim() === '') {
                const msg = `${label} is required`;
                clientErrors.push({ fieldId: id, message: msg });
                setFieldError(id, msg);
            }
        };

        requireField('insurerSelect', 'Insurance Company / TPA');
        requireField('patUhid', 'UHID');
        if (getVal('admType') !== 'Planned') requireField('patIpdNumber', 'IPD Number');
        requireField('patAttendantName', 'Attendant Name');
        
        // Attendant Contact: Mandatory & Exactly 10 Digits
        if (!payload.patAttendantContact) {
            const msg = 'Attendant Contact is required';
            clientErrors.push({ fieldId: 'patAttendantContact', message: msg });
            setFieldError('patAttendantContact', msg);
        } else if (!/^[0-9]{10}$/.test(payload.patAttendantContact)) {
            const msg = 'Attendant Contact must be exactly 10 digits';
            clientErrors.push({ fieldId: 'patAttendantContact', message: msg });
            setFieldError('patAttendantContact', msg);
        }

        // Patient Names: Alphabets and spaces only
        if (!payload.patFirstName) {
            const msg = 'Patient First Name is required';
            clientErrors.push({ fieldId: 'patFirstName', message: msg });
            setFieldError('patFirstName', msg);
        } else if (!/^[a-zA-Z\s]+$/.test(payload.patFirstName)) {
            const msg = 'Patient First Name can contain alphabets and spaces only';
            clientErrors.push({ fieldId: 'patFirstName', message: msg });
            setFieldError('patFirstName', msg);
        }

        if (payload.patLastName && !/^[a-zA-Z\s]+$/.test(payload.patLastName)) {
            const msg = 'Patient Surname / Last Name can contain alphabets and spaces only';
            clientErrors.push({ fieldId: 'patLastName', message: msg });
            setFieldError('patLastName', msg);
        }

        if (payload.patMiddleName && !/^[a-zA-Z\s]+$/.test(payload.patMiddleName)) {
            const msg = 'Patient Middle Name can contain alphabets and spaces only';
            clientErrors.push({ fieldId: 'patMiddleName', message: msg });
            setFieldError('patMiddleName', msg);
        }

        requireField('patGender', 'Gender');
        
        // Date of Birth: Mandatory & DD/MM/YYYY Validation
        if (!payload.patDob) {
            const msg = 'Date of Birth is required';
            clientErrors.push({ fieldId: 'patDob', message: msg });
            setFieldError('patDob', msg);
        } else if (!parseAndNormalizeDate(payload.patDob)) {
            const msg = 'Date of Birth must be a valid date (DD/MM/YYYY)';
            clientErrors.push({ fieldId: 'patDob', message: msg });
            setFieldError('patDob', msg);
        }

        // Patient Contact: Mandatory & Exactly 10 Digits
        if (!payload.patContact) {
            const msg = 'Patient Contact Number is required';
            clientErrors.push({ fieldId: 'patContact', message: msg });
            setFieldError('patContact', msg);
        } else if (!/^[0-9]{10}$/.test(payload.patContact)) {
            const msg = 'Patient Contact Number must be exactly 10 digits';
            clientErrors.push({ fieldId: 'patContact', message: msg });
            setFieldError('patContact', msg);
        }
        requireField('patInsuredId', 'Insured Card ID Number');
        requireField('patPolicyNo', 'Policy Number / Corporate Name');
        requireField('docSelect', 'Treating Doctor');
        requireField('clinIllness', 'Name of Illness / Disease');
        requireField('clinDiagnosis', 'Provisional Diagnosis');
        requireField('clinDuration', 'Duration of Present Ailment');
        
        // First Consultation Date: Mandatory & DD/MM/YYYY Validation
        if (!payload.clinFirstConsult) {
            const msg = 'Date of First Consultation is required';
            clientErrors.push({ fieldId: 'clinFirstConsult', message: msg });
            setFieldError('clinFirstConsult', msg);
        } else if (!parseAndNormalizeDate(payload.clinFirstConsult)) {
            const msg = 'Date of First Consultation must be a valid date (DD/MM/YYYY)';
            clientErrors.push({ fieldId: 'clinFirstConsult', message: msg });
            setFieldError('clinFirstConsult', msg);
        }

        // requireField('clinIcdCode', 'ICD-10 Code'); // Optional now
        requireField('clinTreatmentLine', 'Proposed Line of Treatment');
        
        if (payload.clinTreatmentLine === 'Surgical Management' && !payload.clinSurgeryDetails && !payload.clinSurgeryName) {
            const msg = 'Surgery Name & Code is required for surgical treatment';
            clientErrors.push({ fieldId: 'clinSurgeryDetails', message: msg });
            setFieldError('clinSurgeryDetails', msg);
        }

        // Admission Date: Mandatory & 7-day past restriction & DD/MM/YYYY Validation
        if (!payload.admDate) {
            const msg = 'Date of Admission is required';
            clientErrors.push({ fieldId: 'admDate', message: msg });
            setFieldError('admDate', msg);
        } else {
            const normAdm = parseAndNormalizeDate(payload.admDate);
            if (!normAdm) {
                const msg = 'Date of Admission must be a valid date (DD/MM/YYYY)';
                clientErrors.push({ fieldId: 'admDate', message: msg });
                setFieldError('admDate', msg);
            } else {
                const minAllowed = new Date();
                minAllowed.setDate(minAllowed.getDate() - 7);
                const minAllowedStr = minAllowed.getFullYear() + '-' + String(minAllowed.getMonth()+1).padStart(2,'0') + '-' + String(minAllowed.getDate()).padStart(2,'0');
                if (normAdm < minAllowedStr) {
                    const msg = 'Admission Date cannot be more than 7 days in the past';
                    clientErrors.push({ fieldId: 'admDate', message: msg });
                    setFieldError('admDate', msg);
                }
            }
        }

        requireField('admTime', 'Time of Admission');
        const selectedDate = payload.admDate;
        const selectedTime = payload.admTime;
        if (selectedDate && selectedTime) {
            const today = new Date();
            const yyyy = today.getFullYear();
            const mm = String(today.getMonth() + 1).padStart(2, '0');
            const dd = String(today.getDate()).padStart(2, '0');
            const todayStr = `${yyyy}-${mm}-${dd}`;
            if (selectedDate === todayStr) {
                const nowHours = String(today.getHours()).padStart(2, '0');
                const nowMinutes = String(today.getMinutes()).padStart(2, '0');
                if (selectedTime > `${nowHours}:${nowMinutes}`) {
                    clientErrors.push({ fieldId: 'admTime', message: 'Future time is not allowed for current date' });
                    setFieldError('admTime', 'Future time is not allowed for current date');
                }
            }
        }
        requireField('admType', 'Admission Type');
        requireField('admDays', 'Expected Days Stay');
        requireField('admRoomType', 'Room Type');

        if (clientErrors.length > 0) {
            const count = clientErrors.length;
            renderErrorSummary(`Please fix the ${count} highlighted field${count > 1 ? 's' : ''} below:`, clientErrors);
            showToast(`⚠️ Please complete the ${count} highlighted mandatory fields before proceeding.`, 'warning');
            scrollToFirstError();
            return;
        }

        // Check for duplicate generation if already submitted
        if (savedAdmissionId) {
            if (!confirm('A Preauth form has already been generated for this request. Do you want to regenerate it?')) {
                return;
            }
        }

        // Send Real API Request to Backend
        isSubmitting = true;
        submitBtn.disabled = true;
        submitBtn.textContent = 'Saving Admission...';

        try {
            let admissionId = savedAdmissionId;
            let finalIpd = payload.patIpdNumber;
            if (!admissionId) {
                const res = await apiPost('/admissions', payload);
                if (!res.success || !res.data || !res.data.admissionId) {
                    throw new Error(res.message || 'Failed to save admission');
                }
                admissionId = res.data.admissionId;
                savedAdmissionId = admissionId;
                finalIpd = res.data.ipdNumber || finalIpd;
            } else {
                const res = await apiPut('/admissions/' + admissionId, payload);
                if (!res.success) {
                    throw new Error(res.message || 'Failed to update admission details');
                }
            }

            submitBtn.textContent = 'Generating Pre-Auth PDF...';
            showToast('✅ Admission saved! Auto-filling Pre-Auth Template...', 'info');

            // Generate Preauth PDF using selected insurer's template
            const preauthRes = await apiPost(`/preauth/generate/${admissionId}`, {});
            const preauthData = preauthRes.data || {};
            const preauthId = preauthData.preauthId;

            // Show dedicated Preauth Success & Print Modal
            const patFullName = `${payload.patFirstName || ''} ${payload.patMiddleName || ''} ${payload.patLastName || ''}`.replace(/\s+/g, ' ').trim();
            const insurerEl = document.getElementById('insurerSelect');
            const insurerName = insurerEl && insurerEl.selectedIndex >= 0 ? insurerEl.options[insurerEl.selectedIndex].text : '';

            document.getElementById('psModalPatName').textContent = `${patFullName} (IPD: ${finalIpd || '-'}, UHID: ${payload.patUhid || '-'})`;
            document.getElementById('psModalInfo').innerHTML = `<strong>Insurer:</strong> ${escapeHtml(insurerName)} &nbsp;|&nbsp; <strong>Template:</strong> ${escapeHtml(preauthData.templateUsed || 'Standard Form')} &nbsp;|&nbsp; <strong>File:</strong> ${escapeHtml(preauthData.filename || 'PreAuth.pdf')}`;

            if (preauthId) {
                document.getElementById('psPdfIframe').src = `/api/preauth/view/${preauthId}`;
            }

            document.getElementById('preauthSuccessModal').classList.add('active');
            showToast('Preauth request generated successfully and saved in the patient folder.', 'success');

            isSubmitting = false;
            submitBtn.disabled = false;
            submitBtn.textContent = 'Generate Request';

        } catch (err) {
            isSubmitting = false;
            submitBtn.disabled = false;
            submitBtn.textContent = 'Generate Request';

            const serverErrors = [];

            // Extract structured validation errors from ApiError or parsed JSON
            let fieldsObj = null;
            if (err && err.fields && typeof err.fields === 'object' && Object.keys(err.fields).length > 0) {
                fieldsObj = err.fields;
            } else if (err && err.payload && err.payload.fields) {
                fieldsObj = err.payload.fields;
            } else {
                try {
                    const parsed = JSON.parse(err.message);
                    if (parsed.fields) fieldsObj = parsed.fields;
                } catch(e) {
                    // Not JSON string
                }
            }

            if (fieldsObj && Object.keys(fieldsObj).length > 0) {
                Object.keys(fieldsObj).forEach(fieldKey => {
                    const errorMsg = fieldsObj[fieldKey];
                    serverErrors.push({ fieldId: fieldKey, message: errorMsg });
                    setFieldError(fieldKey, errorMsg);
                });

                const count = serverErrors.length;
                renderErrorSummary(`Submission Failed: Please correct the ${count} highlighted field${count > 1 ? 's' : ''}:`, serverErrors);
                showToast(`❌ Validation error: Please check the ${count} highlighted fields.`, 'error');

                // Check for duplicate collision in field errors
                if (fieldsObj.patIpdNumber && fieldsObj.patIpdNumber.toLowerCase().includes('already used')) {
                    const warnPanel = document.getElementById('duplicateWarning');
                    if (warnPanel) {
                        warnPanel.classList.add('active', 'hard-error');
                        warnPanel.innerHTML = `<strong>⛔ Duplicate IPD Conflict:</strong> ${escapeHtml(fieldsObj.patIpdNumber)}. Please change the IPD Number to proceed.`;
                    }
                }
            } else {
                // Generic or unformatted error message
                const rawMsg = err.message || 'An unexpected error occurred while saving the admission.';
                const isDuplicateError = rawMsg.toLowerCase().includes('duplicate') || rawMsg.toLowerCase().includes('already active');

                if (isDuplicateError) {
                    const warnPanel = document.getElementById('duplicateWarning');
                    if (warnPanel) {
                        warnPanel.classList.add('active', 'hard-error');
                        warnPanel.innerHTML = `<strong>⛔ Active Record Conflict:</strong> ${escapeHtml(rawMsg)}`;
                    }
                    setFieldError('patIpdNumber', rawMsg);
                }

                renderErrorSummary('Submission Error:', [{ fieldId: 'general', message: rawMsg }]);
                showToast(rawMsg, 'error');
            }

            scrollToFirstError();
        }
    }

    // 15. Tariff Viewer Modal Integration for New Admission
    async function openTariffModal() {
        const modal = document.getElementById('tariffViewerModal');
        const modalTitle = document.getElementById('tariffModalTitle');
        const modalSubtitle = document.getElementById('tariffModalSubtitle');
        const modalBody = document.getElementById('tariffModalBody');
        const modalFooterInfo = document.getElementById('tariffModalFooterInfo');

        if (!modal) return;

        const insurerSelect = document.getElementById('insurerSelect');
        const selectedInsurerId = insurerSelect ? insurerSelect.value : '';
        const selectedInsurerName = insurerSelect && insurerSelect.selectedIndex >= 0 
            ? insurerSelect.options[insurerSelect.selectedIndex].text 
            : '';

        modal.classList.add('active');

        if (!selectedInsurerId) {
            modalTitle.textContent = 'Agreed Tariff Master';
            modalSubtitle.textContent = 'Please select an Insurance Company or TPA';
            modalBody.innerHTML = `
                <div class="text-center" style="padding: 40px 20px;">
                    <div class="text-4xl mb-3">🛡️</div>
                    <h4 class="font-semibold text-lg">No Insurance Company Selected</h4>
                    <p class="text-muted mt-2" style="max-width: 500px; margin: 8px auto 0;">Please select an <strong>Insurance Company / TPA</strong> from the dropdown in the form above first to view its agreed tariff rates.</p>
                </div>
            `;
            modalFooterInfo.textContent = '';
            return;
        }
            modalTitle.textContent = `Agreed Tariff — ${selectedInsurerName}`;
        modalSubtitle.textContent = 'Showing active tariff schedules & agreed procedure rates';
        modalBody.innerHTML = '<div class="text-center text-muted" style="padding: 40px;">Fetching agreed tariff documents...</div>';

        try {
    // Prefill form for EDIT PREAUTH / Repeat Admission workflow OR Workflow Catch-up (openId)
    async function loadPreviousAdmissionForEditPreauth() {
        const editPreauth = urlParams.get('edit_preauth');
        const sourceAdmId = urlParams.get('admission_id');
        const openId = urlParams.get('openId');
        
        const targetAdmId = openId || sourceAdmId;
        if (!targetAdmId) return;

        if (openId) {
            savedAdmissionId = openId; // UPDATE EXISTING RECORD
        }

        try {
            const res = await apiGet(`/admissions/${targetAdmId}`);
            if (!res.success || !res.data) return;

            const adm = res.data;
            // ... (rest of the prefill logic would go here)
        } catch (e) {
            console.error('Failed to prefill admission:', e);
        }
    }

            const res = await apiGet(`/tariffs/insurer/${selectedInsurerId}`);
            const tariffs = (res && res.data && res.data.tariffs) ? res.data.tariffs : [];
            const insurerInfo = res.data.insurer;

            if (tariffs.length === 0) {
                modalBody.innerHTML = `
                    <div class="text-center" style="padding: 40px 20px;">
                        <div class="text-4xl mb-2">📋</div>
                        <h4 class="font-semibold text-lg text-secondary">No Tariff Documents Found</h4>
                        <div class="alert alert-warning text-center mt-3" style="max-width: 600px; margin: 16px auto; padding: 16px; border-radius: 8px;">
                            <strong>No tariff document available for the selected insurance company.</strong><br>
                            <span class="text-xs text-muted">Please contact Hospital Admin to upload agreed MOU / Package tariff rates for <strong>${escapeHtml(insurerInfo.name)}</strong>.</span>
                        </div>
                    </div>
                `;
                modalFooterInfo.textContent = `Insurance: ${insurerInfo.name} (${insurerInfo.type || 'Insurance'})`;
                return;
            }

            modalFooterInfo.textContent = `${tariffs.length} agreed tariff document(s) available for ${insurerInfo.name}`;

            let html = `
                <div class="mb-3 p-3 bg-info" style="background:#eff6ff; border:1px solid #bfdbfe; border-radius:6px; color:#1e40af; font-size:13px;">
                    <strong>Selected Insurance:</strong> ${escapeHtml(insurerInfo.name)} &nbsp;|&nbsp; <strong>Type:</strong> ${escapeHtml(insurerInfo.type || 'Insurance')} &nbsp;|&nbsp; <strong>Agreed Documents:</strong> ${tariffs.length}
                </div>
                <div class="table-wrapper">
                    <table class="data-table">
                        <thead>
                            <tr>
                                <th>Document Title / Category</th>
                                <th>Type</th>
                                <th>Original File</th>
                                <th>Size</th>
                                <th>Upload Date</th>
                                <th style="text-align:right;">Actions</th>
                            </tr>
                        </thead>
                        <tbody>
            `;

            tariffs.forEach(t => {
                const isPdf = t.file_type === 'PDF';
                const typeBadge = isPdf ? '<span class="badge" style="background:#fee2e2; color:#b91c1c; border:1px solid #fecaca; font-weight:600;">📄 PDF</span>' : '<span class="badge" style="background:#dcfce7; color:#15803d; border:1px solid #bbf7d0; font-weight:600;">📊 EXCEL</span>';
                const sizeKb = (t.file_size / 1024).toFixed(1) + ' KB';
                const dateStr = formatDate(t.upload_date);

                html += `
                    <tr>
                        <td class="font-semibold text-primary">${escapeHtml(t.title || t.original_name)}</td>
                        <td>${typeBadge}</td>
                        <td class="font-mono text-sm text-muted">${escapeHtml(t.original_name)}</td>
                        <td class="text-sm">${sizeKb}</td>
                        <td class="text-sm text-muted">${dateStr}</td>
                        <td style="text-align:right; white-space:nowrap;">
                            <button type="button" class="btn btn-sm btn-primary" onclick="viewTariffInModal('${t.tariff_id}', '${t.file_type}', '${escapeAttr(t.title || t.original_name)}', '${escapeAttr(t.original_name)}')">👁️ View</button>
                            <a class="btn btn-sm btn-secondary" href="/api/tariffs/download/${t.tariff_id}" download>⬇️ Download</a>
                        </td>
                    </tr>
                `;
            });

            html += `</tbody></table></div>`;
            modalBody.innerHTML = html;

        } catch (err) {
            console.error('Error loading insurer tariffs:', err);
            modalBody.innerHTML = `
                <div class="text-center text-danger" style="padding:32px;">
                    Failed to load tariff documents: ${escapeHtml(err.message)}
                </div>
            `;
        }
    }

    async function viewTariffInModal(tariffId, fileType, title, originalName) {
        const modalBody = document.getElementById('tariffModalBody');
        const modalSubtitle = document.getElementById('tariffModalSubtitle');
        modalSubtitle.textContent = `Viewing: ${title}`;

        if (fileType === 'PDF') {
            modalBody.innerHTML = `
                <div class="flex-between mb-2">
                    <button type="button" class="btn btn-sm btn-secondary" onclick="openTariffModal()">⬅️ Back to Tariff List</button>
                    <a class="btn btn-sm btn-primary" href="/api/tariffs/download/${tariffId}" download>⬇️ Download PDF (${escapeHtml(originalName)})</a>
                </div>
                <iframe src="/api/tariffs/view/${tariffId}" style="width:100%; height:550px; border:1px solid var(--line); border-radius:6px;" frameborder="0"></iframe>
            `;
        } else if (fileType === 'EXCEL') {
            modalBody.innerHTML = '<div class="text-center text-muted" style="padding:40px;">Parsing Excel workbook for table preview...</div>';

            try {
                const res = await apiGet(`/tariffs/preview-excel/${tariffId}`);
                if (!res.success || !res.data || !res.data.sheets || res.data.sheets.length === 0) {
                    modalBody.innerHTML = `
                        <div class="flex-between mb-3">
                            <button type="button" class="btn btn-sm btn-secondary" onclick="openTariffModal()">⬅️ Back to Tariff List</button>
                            <a class="btn btn-sm btn-primary" href="/api/tariffs/download/${tariffId}" download>⬇️ Download &amp; Open Excel (${escapeHtml(originalName)})</a>
                        </div>
                        <div class="text-center" style="padding:40px;">
                            <div class="text-3xl mb-2">📊</div>
                            <p>Excel workbook (${escapeHtml(originalName)}) is ready for download.</p>
                        </div>
                    `;
                    return;
                }

                const sheets = res.data.sheets;
                let tabsHtml = `
                    <div class="flex-between mb-3" style="flex-wrap:wrap; gap:8px;">
                        <div class="flex gap-2" style="overflow-x:auto;">
                            <button type="button" class="btn btn-sm btn-secondary" onclick="openTariffModal()">⬅️ Back</button>
                `;
                sheets.forEach((s, idx) => {
                    tabsHtml += `<button type="button" class="btn btn-sm ${idx === 0 ? 'btn-primary' : 'btn-ghost'}" id="sheet_tab_${idx}" onclick="switchModalSheet(${idx})">${escapeHtml(s.sheetName)} (${s.totalRows} rows)</button>`;
                });
                tabsHtml += `
                        </div>
                        <a class="btn btn-sm btn-primary" href="/api/tariffs/download/${tariffId}" download>⬇️ Download Excel</a>
                    </div>
                `;

                let sheetsHtml = '';
                sheets.forEach((s, idx) => {
                    sheetsHtml += `<div class="modal-sheet-panel" id="modal_sheet_${idx}" style="${idx === 0 ? '' : 'display:none;'}">`;
                    if (s.previewRows && s.previewRows.length > 0) {
                        sheetsHtml += '<div style="max-height:480px; overflow:auto; border:1px solid var(--line); border-radius:6px;"><table class="data-table" style="font-size:12px; font-family:monospace;">';
                        s.previewRows.forEach((row, rIdx) => {
                            const tag = rIdx === 0 ? 'th' : 'td';
                            sheetsHtml += '<tr>' + row.map(cell => `<${tag} style="padding:6px 10px; border:1px solid #e2e8f0; white-space:nowrap; ${rIdx === 0 ? 'background:#f8fafc; font-weight:bold;' : ''}">${escapeHtml(cell)}</${tag}>`).join('') + '</tr>';
                        });
                        sheetsHtml += '</table></div>';
                    } else {
                        sheetsHtml += '<div class="text-center text-muted" style="padding:24px;">No data in this worksheet.</div>';
                    }
                    sheetsHtml += '</div>';
                });

                modalBody.innerHTML = tabsHtml + sheetsHtml;
            } catch (err) {
                modalBody.innerHTML = `
                    <div class="flex-between mb-3">
                        <button type="button" class="btn btn-sm btn-secondary" onclick="openTariffModal()">⬅️ Back to Tariff List</button>
                        <a class="btn btn-sm btn-primary" href="/api/tariffs/download/${tariffId}" download>⬇️ Download &amp; Open Excel (${escapeHtml(originalName)})</a>
                    </div>
                    <div class="text-center text-danger" style="padding:32px;">
                        Could not generate inline preview for this Excel file (${escapeHtml(err.message)}). Please download the file to view.
                    </div>
                `;
            }
        }
    }

    function switchModalSheet(idx) {
        document.querySelectorAll('[id^="sheet_tab_"]').forEach((btn, i) => {
            if (i === idx) {
                btn.className = 'btn btn-sm btn-primary';
            } else {
                btn.className = 'btn btn-sm btn-ghost';
            }
        });
        document.querySelectorAll('.modal-sheet-panel').forEach((panel, i) => {
            panel.style.display = (i === idx) ? 'block' : 'none';
        });
    }

    function closeTariffModal() {
        const modal = document.getElementById('tariffViewerModal');
        if (modal) modal.classList.remove('active');
    }

    function escapeHtml(str) {
        if (!str) return '';
        return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function escapeAttr(str) {
        if (!str) return '';
        return String(str).replace(/'/g, "\\'").replace(/"/g, '&quot;');
    }

    // Dynamic Tariff Context & Hospital ID Synchronization on Insurance Selection Change
    const insurerDropdown = document.getElementById('insurerSelect');
    if (insurerDropdown) {
        insurerDropdown.addEventListener('change', (e) => {
            syncHospitalEmpanelmentId(e.target.value);
            const modal = document.getElementById('tariffViewerModal');
            if (modal && modal.classList.contains('active')) {
                openTariffModal();
            }
        });
    }

    function openPreauthPdfInNewTab() {
        const iframe = document.getElementById('psPdfIframe');
        const pdfUrl = (iframe && iframe.src && iframe.src !== 'about:blank') ? iframe.src : null;
        if (pdfUrl) {
            window.open(pdfUrl, '_blank');
        } else {
            showToast('Pre-Auth PDF is still loading...', 'warning');
        }
    }

    function printPreauthPDF() {
        const iframe = document.getElementById('psPdfIframe');
        const pdfUrl = (iframe && iframe.src && iframe.src !== 'about:blank') ? iframe.src : null;
        if (!pdfUrl) {
            showToast('Pre-Auth PDF is still loading...', 'warning');
            return;
        }
        // In Chrome/Edge, iframes embedding PDFs cannot print directly via script without sandbox/blank page issues.
        // Opening in new tab provides full native print & download fidelity.
        const separator = pdfUrl.includes('?') ? '&' : '?';
        const printUrl = pdfUrl.includes('print=1') ? pdfUrl : (pdfUrl + separator + 'print=1');
        const printWin = window.open(printUrl, '_blank');
        if (!printWin) {
            try {
                iframe.contentWindow.focus();
                iframe.contentWindow.print();
            } catch (e) {
                window.location.href = pdfUrl;
            }
        }
    }

    function goToPatientFolder() {
        if (savedAdmissionId) {
            const urlParams = new URLSearchParams(window.location.search);
            const returnTo = urlParams.get('returnTo');
            if (returnTo) {
                window.location.href = returnTo;
            } else {
                window.location.href = `patient-folder.html?id=${savedAdmissionId}`;
            }
        }
    }

    function closePreauthModal() {
        const modal = document.getElementById('preauthSuccessModal');
        if (modal) modal.classList.remove('active');
        goToPatientFolder();
    }

    window.openTariffModal = openTariffModal;
    window.closeTariffModal = closeTariffModal;
    window.viewTariffInModal = viewTariffInModal;
    window.switchModalSheet = switchModalSheet;
    window.calculateTotalCost = calculateTotalCost;
    window.openPreauthPdfInNewTab = openPreauthPdfInNewTab;
    window.printPreauthPDF = printPreauthPDF;
    window.goToPatientFolder = goToPatientFolder;
    window.closePreauthModal = closePreauthModal;
    window.validateAndSubmit = validateAndSubmit;

    // Prefill form for EDIT PREAUTH / Repeat Admission workflow OR Workflow Catch-up (openId)
    async function loadPreviousAdmissionForEditPreauth() {
        const editPreauth = urlParams.get('edit_preauth');
        const sourceAdmId = urlParams.get('admission_id');
        const openId = urlParams.get('openId');
        
        const targetAdmId = openId || sourceAdmId;
        if (!targetAdmId) return;

        if (openId || editPreauth) {
            savedAdmissionId = targetAdmId; // UPDATE EXISTING RECORD
        }

        try {
            const res = await apiGet(`/admissions/${targetAdmId}`);
            if (!res.success || !res.data) return;

            const adm = res.data;
            const pat = adm.patient || {};
            const doc = adm.doctor || {};
            const clin = adm.clinical || {};
            const inj = adm.injury || {};
            const costs = adm.costs || {};
            const chr = adm.chronic || {};

            isPatientAutofilled = true;

            const setVal = (id, val) => {
                const el = document.getElementById(id);
                if (el && val != null && val !== '') {
                    el.value = val;
                    el.dispatchEvent(new Event('input', { bubbles: true }));
                    el.dispatchEvent(new Event('change', { bubbles: true }));
                    el.classList.remove('input-error', 'has-error');
                    const parent = el.closest('.field');
                    if (parent) {
                        parent.classList.remove('has-error');
                        const msg = parent.querySelector('.field-error-msg');
                        if (msg) msg.remove();
                    }
                }
            };

            // 1. Insurer / TPA
            if (adm.insurer_id) setVal('insurerSelect', adm.insurer_id);

            // 2. Patient Identification
            setVal('patUhid', pat.uhid);
            setVal('patIpdNumber', adm.ipd_number);
            setVal('patAttendantName', pat.attendant_name);
            setVal('patAttendantContact', pat.attendant_contact);

            // 3. Patient Details
            setVal('patFirstName', pat.first_name);
            setVal('patMiddleName', pat.middle_name || '');
            setVal('patLastName', pat.last_name || '');
            if (pat.gender) setVal('patGender', pat.gender);
            if (pat.dob) {
                setVal('patDob', pat.dob);
                if (typeof calculateAgeFromDob === 'function') {
                    calculateAgeFromDob(pat.dob);
                }
            }
            if (pat.age_years != null) setVal('patAgeYears', pat.age_years);
            if (pat.age_months != null) setVal('patAgeMonths', pat.age_months);
            setVal('patContact', pat.contact);
            setVal('patInsuredId', pat.insured_card_id);
            setVal('patPolicyNo', pat.policy_number);
            setVal('patEmpId', pat.employee_id || '');
            setVal('patOccupation', pat.occupation || '');
            setVal('patAddress', pat.address || '');

            // Other insurance & family physician
            if (pat.other_insurance) {
                const otherInsEl = document.getElementById('patOtherIns');
                if (otherInsEl) {
                    otherInsEl.value = 'Yes';
                    if (typeof syncOtherIns === 'function') syncOtherIns();
                }
                setVal('patOtherInsDetails', pat.other_insurance_details);
            }
            if (pat.family_physician) {
                const famPhyEl = document.getElementById('patFamPhysician');
                if (famPhyEl) {
                    famPhyEl.value = 'Yes';
                    if (typeof syncFamPhy === 'function') syncFamPhy();
                }
                setVal('patFamPhysicianDetails', pat.family_physician_details);
            }

            // 4. Treating Doctor
            if (adm.doctor_id) {
                setVal('docSelect', adm.doctor_id);
            }

            // 5. Clinical Details
            setVal('clinIllness', clin.illness_name || '');
            setVal('clinDiagnosis', clin.diagnosis || '');
            setVal('clinDuration', clin.duration_days || '');
            setVal('clinFirstConsult', clin.first_consult_date || '');
            setVal('clinPastHistory', clin.past_history || '');
            setVal('clinIcdCode', clin.icd10_code || '');
            if (clin.treatment_line) {
                setVal('clinTreatmentLine', clin.treatment_line);
            }
            setVal('clinInvestDetails', clin.invest_details || '');
            setVal('clinDrugRoute', clin.drug_route || '');
            setVal('clinSurgeryDetails', clin.surgery_name || '');
            setVal('clinOtherTreatments', clin.other_treatment_details || '');

            // 6. Injury / Accident / Maternity Details
            setVal('injOccur', inj.injury_occurred || '');
            if (inj.is_rta) setVal('injRta', inj.is_rta);
            if (inj.injury_date) setVal('injDate', inj.injury_date);
            if (inj.reported_police) setVal('injPolice', inj.reported_police);
            setVal('injFirNo', inj.fir_number || '');
            if (inj.substance_abuse) setVal('injAbuse', inj.substance_abuse);
            if (inj.test_conducted) setVal('injTest', inj.test_conducted);

            const hasMat = (inj.mat_g || inj.mat_p || inj.mat_l || inj.mat_a || inj.expected_delivery_date);
            if (hasMat) {
                const matSel = document.getElementById('matIsMaternity');
                if (matSel) {
                    matSel.value = 'Yes';
                    if (typeof syncMaternity === 'function') syncMaternity();
                }
                setVal('matG', inj.mat_g || '');
                setVal('matP', inj.mat_p || '');
                setVal('matL', inj.mat_l || '');
                setVal('matA', inj.mat_a || '');
                if (inj.expected_delivery_date) setVal('matEdd', inj.expected_delivery_date);
            }

            // 7. Admission Details
            setVal('admDate', adm.admission_date || '');
            setVal('admTime', adm.admission_time || '');
            setVal('admType', adm.admission_type || 'Emergency');
            setVal('admDays', adm.expected_days || 3);
            setVal('admRoomType', adm.room_type || 'General Ward');

            // 8. Expected Costs
            setVal('costRoom', costs.room_rent || '');
            setVal('costInvest', costs.investigation || '');
            setVal('costIcu', costs.icu_charges || '');
            setVal('costOt', costs.ot_charges || '');
            setVal('costProf', costs.professional_fees || '');
            setVal('costMeds', costs.medicines || '');
            setVal('costOther', costs.other_expenses || '');
            setVal('costPackage', costs.package_charges || '');
            if (typeof calculateTotalCost === 'function') calculateTotalCost();

            // 9. Chronic Illness History
            const hasAnyChr = Boolean(
                chr.diabetes_since || chr.heart_disease_since ||
                chr.hypertension_since || chr.hyperlipidemia_since ||
                chr.osteoarthritis_since || chr.asthma_since ||
                chr.cancer_since || chr.substance_abuse_since ||
                chr.hiv_since || chr.other_ailment_details
            );
            if (hasAnyChr) {
                const histSel = document.getElementById('histHasChronic');
                if (histSel) {
                    histSel.value = 'Yes';
                    if (typeof syncChronicHistory === 'function') syncChronicHistory();
                }
                setVal('histDiabetes', chr.diabetes_since || '');
                setVal('histHeart', chr.heart_disease_since || '');
                setVal('histHyperT', chr.hypertension_since || '');
                setVal('histHyperL', chr.hyperlipidemia_since || '');
                setVal('histOsteo', chr.osteoarthritis_since || '');
                setVal('histAsthma', chr.asthma_since || '');
                setVal('histCancer', chr.cancer_since || '');
                setVal('histAbuse', chr.substance_abuse_since || '');
                setVal('histHiv', chr.hiv_since || '');
                setVal('histOther', chr.other_ailment_details || '');
            }

            // Notification Banner
            const warnPanel = document.getElementById('duplicateWarning');
            if (warnPanel) {
                warnPanel.classList.remove('hard-error');
                warnPanel.classList.add('active', 'patient-autofilled');
                const fullName = `${pat.first_name || ''} ${pat.last_name || ''}`.trim();
                warnPanel.innerHTML = `<strong>⚠️ Base Record Loaded (${escapeHtml(pat.uhid)}):</strong> Data prefilled from previous admission (IPD: ${escapeHtml(adm.ipd_number)}). Change IPD, Insurance, or clinical details as needed. A new admission transaction will be generated.`;
            }

            if (typeof showToast === 'function') {
                showToast(`Data prefilled from previous admission. All fields are editable.`, 'info');
            }
        } catch (e) {
            console.warn('Could not prefill previous admission data:', e);
        }
    }

    // Initialize dropdowns, hospital metadata, and previous admission prefilling
    await loadHospitalDetails();
    await loadInsurers();
    await loadDoctors();
    await loadPreviousAdmissionForEditPreauth();
    await initNewAdmissionDefaults();

    // DIRECT AI AUTOFILL FROM EXPLORER (After loading dropdowns)
    
    // GLOBAL EXPORT FOR UNIVERSAL FOLDER TO CALL
    window.triggerAiAutofill = (folder, files) => {
        // Show a prompt to select TPA before running AI
        const selectHtml = document.getElementById('insurerSelect').innerHTML;
        
        const overlay = document.createElement('div');
        overlay.className = 'modal-overlay active';
        overlay.style.zIndex = '99999';
        overlay.innerHTML = `
            <div class="modal-dialog" style="max-width: 500px;">
                <div class="modal-header">
                    <h3>🤖 AI Pre-Auth Generation</h3>
                </div>
                <div class="modal-body">
                    <p style="margin-bottom: 15px; color: #4b5563;">AI is ready to process the selected scanned files. Please specify the target Insurance Company / TPA so AI can adapt the data accordingly.</p>
                    <div class="form-group">
                        <label class="req">Select Insurance Company / TPA</label>
                        <select id="aiPromptInsurerSelect" class="form-control" style="width: 100%; padding: 8px;">
                            ${selectHtml}
                        </select>
                    </div>
                    <div style="margin-top: 20px; display: flex; justify-content: flex-end; gap: 10px;">
                        <button class="btn btn-primary" id="btnAiStartProcess">Start AI Processing</button>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);
        
        document.getElementById('btnAiStartProcess').onclick = () => {
            const selectedInsurer = document.getElementById('aiPromptInsurerSelect').value;
            if (!selectedInsurer) return alert("Please select an Insurance Company / TPA first.");
            
            // Copy selection to main form
            document.getElementById('insurerSelect').value = selectedInsurer;
            // trigger change to sync empanelment id
            document.getElementById('insurerSelect').dispatchEvent(new Event('change'));
            
            // Remove prompt and show loader
            document.body.removeChild(overlay);
            
            const loadingOverlay = document.createElement('div');
            loadingOverlay.innerHTML = '<div style="position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(255,255,255,0.8);z-index:99999;display:flex;justify-content:center;align-items:center;flex-direction:column;"><h2>⏳ AI is studying the documents...</h2><p>Please wait while we extract the data.</p></div>';
            document.body.appendChild(loadingOverlay);
            
            selectedScannerFolder = folder;
            
            apiPost('/ai/scanner/autofill', { folderName: folder, fileNames: files, targetInsurer: selectedInsurer })
                .then(res => {
                    document.body.removeChild(loadingOverlay);
                    if (res && res.data) {
                        const d = res.data;
                        Object.keys(d).forEach(id => {
                            const el = document.getElementById(id);
                            if (el && d[id] !== undefined && d[id] !== null) {
                                el.value = d[id];
                            }
                        });
                        if (window.showToast) {
                            if (res.realAi) {
                                window.showToast('🤖 AI successfully extracted data from your actual files!', 'success');
                            } else {
                                window.showToast('⚠️ ' + (res.message || 'Used dummy data (AI Key missing/invalid)'), 'warning');
                            }
                        } else {
                            if (res.realAi) {
                                alert('🤖 AI successfully extracted data from your actual files!');
                            } else {
                                alert('⚠️ ' + (res.message || 'Used dummy data (AI Key missing/invalid)'));
                            }
                        }
                        
                        const submitBtn = document.getElementById('generateRequestBtn');
                        if (submitBtn) submitBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }
                })
                .catch(err => {
                    document.body.removeChild(loadingOverlay);
                    console.error(err);
                    alert('AI Error: ' + (err.message || 'Error during AI auto-fill. Please try again.'));
                });
        };
    };
});
