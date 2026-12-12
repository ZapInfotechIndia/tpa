/**
 * workflow.js — Universal Frontend Workflow Guard for TPA Mitra
 *
 * Provides WorkflowGuard object for all pages.
 * Usage:
 *   const canProceed = await WorkflowGuard.check(admissionId, requiredStep);
 *   if (!canProceed) return; // Guard already showed popup
 *
 * The popup is injected dynamically — no HTML changes needed per page.
 */

'use strict';

(function () {

  const STEP_NAMES = {
    1: 'Admission & Pre-Authorization',
    2: 'Query / Enhancement',
    3: 'Discharge',
    4: 'Settlement',
    5: 'Payment',
    6: 'Reconsideration'
  };

  const STEP_PAGES = {
    1: 'admission.html',
    3: 'discharge.html',
    4: 'settlement.html',
    5: 'payment.html',
  };

  // ── Popup DOM (injected once) ───────────────────────────────────────────────
  let _popupEl = null;
  let _pendingNavigateUrl = null;

  function _ensurePopupExists() {
    if (document.getElementById('_wfGuardPopup')) return;

    const div = document.createElement('div');
    div.id = '_wfGuardPopup';
    div.innerHTML = `
      <div id="_wfGuardOverlay" style="
        display:none; position:fixed; inset:0; background:rgba(0,0,0,0.55);
        z-index:99999; align-items:center; justify-content:center;">
        <div style="
          background:#fff; border-radius:12px; max-width:440px; width:92%;
          box-shadow:0 8px 32px rgba(0,0,0,0.22); overflow:hidden; font-family:inherit;">
          <div style="background:#ef4444; padding:18px 22px; display:flex; align-items:center; gap:12px;">
            <span style="font-size:24px;">⚠️</span>
            <h3 style="margin:0; color:#fff; font-size:17px; font-weight:700;">Workflow Pending</h3>
          </div>
          <div style="padding:22px 24px;">
            <p id="_wfGuardMsg" style="margin:0 0 8px; font-size:15px; color:#1e293b; line-height:1.6;"></p>
            <p id="_wfGuardStep" style="margin:0; font-size:13px; color:#64748b;"></p>
          </div>
          <div style="padding:14px 24px 20px; display:flex; justify-content:flex-end; gap:10px; border-top:1px solid #f1f5f9;">
            <button id="_wfGuardCancel" style="
              padding:9px 20px; border-radius:6px; border:1px solid #cbd5e1;
              background:#fff; color:#475569; font-size:14px; cursor:pointer; font-weight:500;">
              Cancel
            </button>
            <button id="_wfGuardGo" style="
              padding:9px 20px; border-radius:6px; border:none;
              background:#ef4444; color:#fff; font-size:14px; cursor:pointer; font-weight:600;
              display:flex; align-items:center; gap:6px;">
              Go to Pending Step ➡️
            </button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(div);
    _popupEl = document.getElementById('_wfGuardOverlay');

    document.getElementById('_wfGuardCancel').addEventListener('click', WorkflowGuard.dismiss);
    document.getElementById('_wfGuardGo').addEventListener('click', () => {
      const targetUrl = _pendingNavigateUrl;
      WorkflowGuard.dismiss();
      if (targetUrl) {
        window.location.href = targetUrl;
      }
    });

    // Click outside overlay to dismiss
    _popupEl.addEventListener('click', (e) => {
      if (e.target === _popupEl) WorkflowGuard.dismiss();
    });
  }

  // ── Public API ──────────────────────────────────────────────────────────────
  window.WorkflowGuard = {

    /**
     * check — Verify that the workflow prerequisites for `requiredStep` are met.
     * Returns true if allowed to proceed, false if blocked (popup shown automatically).
     *
     * @param {string} admissionId
     * @param {number} requiredStep  - The step being attempted (3=Discharge, 4=Settlement, 5=Payment)
     * @returns {Promise<boolean>}
     */
    check: async function (admissionId, requiredStep) {
      if (!admissionId) return true; // no admission ID = nothing to block
      try {
        const res = await fetch(`/api/admissions/${admissionId}/workflow-status`, {
          credentials: 'include'
        });
        if (!res.ok) return true; // network error = don't block UI

        const data = await res.json();
        if (!data.success || !data.data) return true;

        const wf = data.data;
        const steps = wf.steps || [];

        const targetStep = steps.find(s => s.step === requiredStep);
        // (Removed strict COMPLETED blocking as per user request)

        // Find the first non-optional pending prerequisite step before requiredStep
        const blocked = steps.find(s =>
          s.step < requiredStep &&
          !s.optional &&
          s.status !== 'COMPLETED'
        );

        if (!blocked) return true; // all prerequisites met

        // Build navigate URL
        let navigateTo = null;
        const page = STEP_PAGES[blocked.step];
        if (page) {
          const currentUrl = window.location.pathname + window.location.search;
          if (page === 'admission.html') {
            navigateTo = `${page}?edit_preauth=1&admission_id=${encodeURIComponent(admissionId)}&returnTo=${encodeURIComponent(currentUrl)}`;
          } else {
            navigateTo = `${page}?openId=${encodeURIComponent(admissionId)}&returnTo=${encodeURIComponent(currentUrl)}`;
          }
        }

        WorkflowGuard.showBlockPopup(blocked.step, blocked.name, navigateTo, requiredStep);
        return false;

      } catch (e) {
        console.warn('[WorkflowGuard] check failed (non-blocking):', e);
        return true; // fail-open — don't block UI on network errors
      }
    },

    /**
     * checkFromApiError — Handle a `workflowBlocked: true` response from a backend API call.
     * Call this when your apiPost/apiPut returns an error response with workflowBlocked.
     *
     * @param {object} errorBody  - Parsed error response body
     * @param {string} admissionId
     * @returns {boolean} true if it was a workflow block (popup shown), false otherwise
     */
    checkFromApiError: function (errorBody, admissionId) {
      if (!errorBody || !errorBody.workflowBlocked) return false;

      const pendingStep = errorBody.pendingStep;
      const pendingName = errorBody.pendingStepName || STEP_NAMES[pendingStep] || `Step ${pendingStep}`;
      const page = STEP_PAGES[pendingStep];
      let navigateTo = null;
      if (page && admissionId) {
        const currentUrl = window.location.pathname + window.location.search;
        if (page === 'admission.html') {
          navigateTo = `${page}?edit_preauth=1&admission_id=${encodeURIComponent(admissionId)}&returnTo=${encodeURIComponent(currentUrl)}`;
        } else {
          navigateTo = `${page}?openId=${encodeURIComponent(admissionId)}&returnTo=${encodeURIComponent(currentUrl)}`;
        }
      }

      WorkflowGuard.showBlockPopup(pendingStep, pendingName, navigateTo, null);
      return true;
    },

    /**
     * showBlockPopup — Show the blocking popup with the given pending step info.
     */
    showBlockPopup: function (pendingStep, pendingStepName, navigateTo, attemptedStep) {
      _ensurePopupExists();
      _pendingNavigateUrl = navigateTo;

      const attemptedName = STEP_NAMES[attemptedStep] || '';
      const msgEl = document.getElementById('_wfGuardMsg');
      const stepEl = document.getElementById('_wfGuardStep');

      if (msgEl) {
        msgEl.textContent = attemptedName
          ? `A prior step must be completed before processing "${attemptedName}".`
          : 'A prior step must be completed before performing this action.';
      }
      if (stepEl) {
        stepEl.textContent = `Pending Step: ${pendingStep}. ${pendingStepName}`;
      }

      const goBtn = document.getElementById('_wfGuardGo');
      if (goBtn) {
        goBtn.style.display = navigateTo ? 'flex' : 'none';
      }

      _popupEl = document.getElementById('_wfGuardOverlay');
      if (_popupEl) {
        _popupEl.style.display = 'flex';
        document.body.style.overflow = 'hidden';
      }
    },

    /**
     * dismiss — Close the blocking popup.
     */
    dismiss: function () {
      const overlay = document.getElementById('_wfGuardOverlay');
      if (overlay) overlay.style.display = 'none';
      document.body.style.overflow = '';
      _pendingNavigateUrl = null;
    },

    /**
     * showPageWarningBanner — Show a non-blocking info banner at the top of the page
     * when a prerequisite step is not yet completed (page-load check).
     *
     * @param {string} admissionId
     * @param {number} requiredStep  - Step this page processes
     * @param {string} bannerContainerId - ID of the element to inject the banner before
     */
    showPageWarningBanner: async function (admissionId, requiredStep, bannerContainerId) {
      if (!admissionId) return;
      try {
        const res = await fetch(`/api/admissions/${admissionId}/workflow-status`, {
          credentials: 'include'
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!data.success || !data.data) return;

        const wf = data.data;
        const steps = wf.steps || [];
        const blocked = steps.find(s =>
          s.step < requiredStep &&
          !s.optional &&
          s.status !== 'COMPLETED'
        );

        if (!blocked) return; // all prerequisites met — no banner needed

        const container = document.getElementById(bannerContainerId);
        if (!container) return;

        const page = STEP_PAGES[blocked.step];
        const navigateTo = page ? `${page}?openId=${encodeURIComponent(admissionId)}` : null;

        const banner = document.createElement('div');
        banner.id = '_wfPageBanner';
        banner.style.cssText = `
          background:#fff3cd; border:1px solid #ffc107; border-radius:8px;
          padding:14px 18px; margin-bottom:16px; display:flex;
          align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap;
        `;
        banner.innerHTML = `
          <div style="display:flex; align-items:center; gap:10px;">
            <span style="font-size:20px;">⚠️</span>
            <div>
              <div style="font-weight:600; color:#856404; font-size:14px;">Workflow Sequence Alert</div>
              <div style="font-size:13px; color:#664d03; margin-top:2px;">
                इस step को process करने से पहले <strong>Step ${blocked.step}: ${blocked.name}</strong> complete करना आवश्यक है।
              </div>
            </div>
          </div>
          ${navigateTo ? `<a href="${navigateTo}" style="
            background:#ffc107; color:#212529; padding:7px 16px; border-radius:6px;
            font-size:13px; font-weight:600; text-decoration:none; white-space:nowrap;">
            Go to ${blocked.name} ➡️
          </a>` : ''}
        `;

        container.parentNode.insertBefore(banner, container);
      } catch (e) {
        console.warn('[WorkflowGuard] showPageWarningBanner failed:', e);
      }
    }
  };

})();
