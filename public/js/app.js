
function getFolderDeleteConfirmMessage(folderName) {
    const lang = localStorage.getItem('sys_lang') || 'en';
    const dict = {
        'hi': `क्या आप "${folderName}" फोल्डर और इसके सभी दस्तावेज़ों को हटाना चाहते हैं?`,
        'mr': `तुम्हाला खात्री आहे की तुम्हाला "${folderName}" हे फोल्डर आणि त्यातील सर्व सामग्री हटवायची आहे?`,
        'gu': `શું તમે ખાતરીપૂર્વક "${folderName}" ફોલ્ડર અને તેની તમામ સામગ્રી કાઢી નાખવા માંગો છો?`,
        'bn': `আপনি কি "${folderName}" ফোল্ডার এবং এর ভিতরের সব কিছু মুছে ফেলতে চান?`,
        'pa': `ਕੀ ਤੁਸੀਂ ਸੱਚਮੁੱਚ "${folderName}" ਫੋਲਡਰ ਅਤੇ ਇਸਦੀ ਸਾਰੀ ਸਮੱਗਰੀ ਨੂੰ ਮਿਟਾਉਣਾ ਚਾਹੁੰਦੇ ਹੋ?`,
        'te': `మీరు "${folderName}" ఫోల్డర్ మరియు అందులోని ఫైళ్ళను ఖచ్చితంగా తొలగించాలనుకుంటున్నారా?`,
        'ta': `"${folderName}" கோப்புறையையும் அதிலுள்ள அனைத்து கோப்புகளையும் நிச்சயமாக நீக்க விரும்புகிறீர்களா?`,
        'ur': `کیا آپ واقعی "${folderName}" فولڈر اور اس کی تمام فائلیں حذف کرنا چاہتے ہیں؟`,
        'kn': `ನೀವು "${folderName}" ಫೋಲ್ಡರ್ ಮತ್ತು ಅದರಲ್ಲಿರುವ ಎಲ್ಲಾ ಫೈಲ್‌ಗಳನ್ನು ಅಳಿಸಲು ಖಚಿತವಾಗಿ ಬಯಸುವಿರಾ?`,
        'ml': `"${folderName}" എന്ന ഫോൾഡറും അതിലെ എല്ലാ ഫയലുകളും നീക്കം ചെയ്യണമെന്ന് ഉറപ്പാണോ?`,
        'or': `ଆପଣ "${folderName}" ଫୋଲ୍ଡର ଏବଂ ଏହାର ସମସ୍ତ ତଥ୍ୟ ବିଲୋପ କରିବାକୁ ନିଶ୍ଚିତ କି?`,
        'as': `আপুনি "${folderName}" ফোল্ডাৰ আৰু ইয়াৰ সকলো বিষয়বস্তু মচি পেলাবলৈ নিশ্চিতনে?`,
        'ks': `کیا تُہۍ چھِوا یژھان "${folderName}" فولڈر تہٕ اَمچ سٲری چیٖز مِٹاوٕنؠ؟`,
        'mai': `की अहाँ "${folderName}" फोल्डर आ एकर सब सामग्री केँ हटाबय चाहैत छी?`,
        'sd': `ڇا توھان واقعي "${folderName}" فولڊر ۽ ان جو سڄو مواد ختم ڪرڻ چاھيو ٿا؟`,
        'en': `Are you sure you want to delete folder "${folderName}" and all files in it?`
    };
    return dict[lang] || `Are you sure you want to delete folder "${folderName}" and all files in it?`;
}

function getFileDeleteConfirmMessage(fileName) {
    const lang = localStorage.getItem('sys_lang') || 'en';
    const dict = {
        'hi': `क्या आप वाकई "${fileName}" फ़ाइल को हटाना चाहते हैं?`,
        'mr': `तुम्हाला नक्की "${fileName}" ही फाईल डिलीट करायची आहे का?`,
        'gu': `શું તમે ખાતરીપૂર્વક "${fileName}" ફાઇલ કાઢી નાખવા માંગો છો?`,
        'bn': `আপনি কি নিশ্চিত যে আপনি "${fileName}" ফাইলটি মুছে ফেলতে চান?`,
        'pa': `ਕੀ ਤੁਸੀਂ ਸੱਚਮੁੱਚ "${fileName}" ਫਾਈਲ ਨੂੰ ਮਿਟਾਉਣਾ ਚਾਹੁੰਦੇ ਹੋ?`,
        'te': `మీరు "${fileName}" ఫైల్‌ను ఖచ్చితంగా తొలగించాలనుకుంటున్నారా?`,
        'ta': `"${fileName}" கோப்பை நிச்சயமாக நீக்க விரும்புகிறீர்களா?`,
        'ur': `کیا آپ واقعی "${fileName}" فائل حذف کرنا چاہتے ہیں؟`,
        'kn': `ನೀವು "${fileName}" ಫೈಲ್ ಅನ್ನು ಅಳಿಸಲು ಖಚಿತವಾಗಿ ಬಯಸುವಿರಾ?`,
        'ml': `"${fileName}" എന്ന ഫയൽ നീക്കം ചെയ്യണമെന്ന് ഉറപ്പാണോ?`,
        'or': `ଆପଣ ନିଶ୍ଚିତ କି ଆପଣ "${fileName}" ଫାଇଲ୍ ବିଲୋପ କରିବାକୁ ଚାହୁଁଛନ୍ତି?`,
        'as': `আপুনি "${fileName}" ফাইলটো মচি পেলাবলৈ নিশ্চিতনে?`,
        'ks': `کیا تُہۍ چھِوا یژھان "${fileName}" فٲیِل مِٹاوٕنؠ؟`,
        'mai': `की अहाँ "${fileName}" फाइल केँ हटाबय चाहैत छी?`,
        'sd': `ڇا توھان واقعي "${fileName}" فائل ختم ڪرڻ چاھيو ٿا؟`,
        'en': `Are you sure you want to delete file "${fileName}"?`
    };
    return dict[lang] || `Are you sure you want to delete file "${fileName}"?`;
}

function getNewFolderPromptMessage() {
    const lang = localStorage.getItem('sys_lang') || 'en';
    const dict = {
        'hi': 'नए फोल्डर का नाम दर्ज करें:',
        'mr': 'नवीन फोल्डरचे नाव प्रविष्ट करा:',
        'gu': 'નવા ફોલ્ડરનું નામ દાખલ કરો:',
        'bn': 'নতুন ফোল্ডারের নাম লিখুন:',
        'pa': 'ਨਵੇਂ ਫੋਲਡਰ ਦਾ ਨਾਮ ਦਰਜ ਕਰੋ:',
        'te': 'కొత్త ఫోల్డర్ పేరును నమోదు చేయండి:',
        'ta': 'புதிய கோப்புறையின் பெயரை உள்ளிடவும்:',
        'ur': 'نئے فولڈر کا نام درج کریں:',
        'en': 'Enter new folder name:'
    };
    return dict[lang] || 'Enter new folder name:';
}

function getFolderDeletedToast(folderName) {
    const lang = localStorage.getItem('sys_lang') || 'en';
    const dict = {
        'hi': `फोल्डर "${folderName}" सफलतापूर्वक हटा दिया गया`,
        'mr': `"${folderName}" फोल्डर यशस्वीरित्या हटवले`,
        'gu': `"${folderName}" ફોલ્ડર સફળતાપૂર્વક કાઢી નાખવામાં આવ્યું`,
        'bn': `"${folderName}" ফোল্ডার সফলভাবে মুছে ফেলা হয়েছে`,
        'pa': `"${folderName}" ਫੋਲਡਰ ਸਫਲਤਾਪੂਰਵਕ ਮਿਟਾ ਦਿੱਤਾ ਗਿਆ`,
        'en': `Folder "${folderName}" deleted successfully`
    };
    return dict[lang] || `Folder "${folderName}" deleted successfully`;
}

function getFileDeletedToast(fileName) {
    const lang = localStorage.getItem('sys_lang') || 'en';
    const dict = {
        'hi': `फ़ाइल "${fileName}" सफलतापूर्वक हटा दी गई`,
        'mr': `"${fileName}" फाईल यशस्वीरित्या हटवली`,
        'gu': `"${fileName}" ફાઇલ સફળતાપૂર્વક કાઢી નાખવામાં આવી`,
        'bn': `"${fileName}" ফাইল সফলভাবে মুছে ফেলা হয়েছে`,
        'pa': `"${fileName}" ਫਾਈਲ ਸਫਲਤਾਪੂਰਵਕ ਮਿਟਾ ਦਿੱਤੀ ਗਈ`,
        'en': `File "${fileName}" deleted successfully`
    };
    return dict[lang] || `File "${fileName}" deleted successfully`;
}

/**
 * app.js — Shared app shell for all pages (except login)
 * Session-based authentication via HttpOnly cookies
 */

document.addEventListener('DOMContentLoaded', async () => {
    const isLoginPage = window.location.pathname === '/' || window.location.pathname === '/index.html';

    if (isLoginPage) {
        // If already logged in, redirect to dashboard
        try {
            const res = await fetch('/api/auth/me', { credentials: 'include' });
            if (res.ok) {
                const data = await res.json();
                if (data && data.success) {
                    const target = (data.data && data.data.destination) ? ('/' + data.data.destination.replace(/^\//, '')) : '/dashboard.html';
                    window.location.href = target;
                    return;
                }
            }
        } catch (e) { /* not logged in, stay on login page */ }
        return;
    }

    // For all other pages: verify session & permissions
    try {
        const res = await fetch('/api/auth/me', { credentials: 'include' });
        if (!res.ok) {
            window.location.href = '/index.html';
            return;
        }
        const data = await res.json();
        const user = data.data;

        if (!user || !user.user_id) {
            window.location.href = '/index.html';
            return;
        }

        // Store display info
        localStorage.setItem('userFullName', user.full_name || user.username);
        localStorage.setItem('userRole', user.role);
        localStorage.setItem('userId', user.user_id);

        // Security check: Operator attempting to access Admin pages
        if (window.location.pathname.startsWith('/admin') && user.role !== 'ADMIN') {
            window.location.href = '/dashboard.html';
            return;
        }

        renderSidebar(user.role);
        setupHeader(user);
        loadPendingBadges();
    setInterval(loadPendingBadges, 30000); // Live update counters

        // Session timeout warning: warn 5 minutes before expiry
        setupSessionWarning();

    } catch (e) {
        window.location.href = '/index.html';
    }
});

function renderSidebar(role) {
    role = role || localStorage.getItem('userRole') || 'OPERATOR';
    const currentPath = window.location.pathname;

    const navItems = [
        { path: '/dashboard.html', name: 'Dashboard', icon: '📊' },
        { path: '/admission.html', name: 'New Admission', icon: '➕' },
        { path: '/search.html', name: 'Search Records', icon: '🔍' },
        { path: '/pending.html', name: 'Pending', icon: '⏳', badge: 'total' },
        { path: '/discharge.html', name: 'Discharge', icon: '🏥', badge: 'discharge' },
        { path: '/settlement.html', name: 'Settlement', icon: '📝', badge: 'settlement' },
        { path: '/payment.html', name: 'Payment', icon: '₹', badge: 'payment' },
        { path: '/reconsideration.html', name: 'Reconsideration', icon: '🔄', badge: 'reconsideration' },
        { path: '/register.html', name: 'Master Register', icon: '📋' },
        { path: '/reports.html', name: 'Reports', icon: '📈' },
    ];

    if (role === 'ADMIN') {
        navItems.push({ path: '/admin/index.html', name: 'Admin Panel', icon: '⚙️' });
        navItems.push({ path: '/settings.html', name: 'System Settings', icon: '&#9881;' });
    }

    const navContainer = document.querySelector('.sidebar-nav');
    if (!navContainer) return;

    navContainer.innerHTML = navItems.map(item => {
        let isActive = currentPath === item.path || currentPath.endsWith(item.path);
        if (item.path === '/admin/index.html' && currentPath.startsWith('/admin')) {
            isActive = true;
        }
        return `
        <a href="${item.path}" class="nav-item${isActive ? ' active' : ''}">
            <div class="nav-label">
                <span class="nav-icon">${item.icon}</span>
                <span>${item.name}</span>
            </div>
            ${item.badge ? `<span class="pending-badge" id="badge-${item.badge}" style="display:none">0</span>` : ''}
        </a>`;
    }).join('');
}

async function loadPendingBadges() {
    try {
        const res = await fetch('/api/reports/pending-counters', { credentials: 'include' });
        if (!res.ok) return;
        const data = await res.json();
        const counts = data.data;

        ['total', 'discharge', 'settlement', 'payment', 'reconsideration'].forEach(key => {
            const el = document.getElementById(`badge-${key}`);
            if (el) {
                const val = counts[key] || 0;
                if (val > 0) {
                    el.textContent = val > 99 ? '99+' : val;
                    el.style.display = 'inline-flex';
                } else {
                    el.style.display = 'none';
                }
            }
        });
    } catch (err) {
        console.warn('Could not load pending badges:', err.message);
    }
}

function setupHeader(user) {
    const userDisplay = document.getElementById('header-user-name');
    if (userDisplay) {
        userDisplay.textContent = (user && user.full_name) || localStorage.getItem('userFullName') || 'User';
    }

    const logoutBtn = document.getElementById('logout-btn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', async () => {
            try {
                await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
            } catch (e) { /* ignore */ }
            localStorage.clear();
            window.location.href = '/index.html';
        });
    }
}

function setupSessionWarning() {
    const WARNING_MS = 25 * 60 * 1000;
    setTimeout(() => {
        if (typeof showToast === 'function') {
            showToast('⚠️ Your session will expire in 5 minutes. Save your work.', 'warning');
        }
    }, WARNING_MS);
}

// Global exports
window.renderSidebar = renderSidebar;
window.loadPendingBadges = loadPendingBadges;
window.renderPaginationControls = renderPaginationControls;

function renderPaginationControls(containerId, pagination, onPageChange, onLimitChange) {
    const container = document.getElementById(containerId);
    if (!container) return;

    if (!pagination || pagination.total === 0) {
        container.innerHTML = '';
        container.style.display = 'none';
        return;
    }

    container.style.display = 'block';

    const { total, page, limit, totalPages, showingStart, showingEnd } = pagination;

    const pages = [];
    if (totalPages <= 7) {
        for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
        pages.push(1);
        if (page > 3) pages.push('...');
        const start = Math.max(2, page - 1);
        const end = Math.min(totalPages - 1, page + 1);
        for (let i = start; i <= end; i++) {
            if (!pages.includes(i)) pages.push(i);
        }
        if (page < totalPages - 2) pages.push('...');
        if (!pages.includes(totalPages)) pages.push(totalPages);
    }

    const prevDisabled = page <= 1 ? 'disabled' : '';
    const nextDisabled = page >= totalPages ? 'disabled' : '';

    const limitOptions = [10, 25, 50, 100].map(opt => 
        `<option value="${opt}" ${opt === limit ? 'selected' : ''}>${opt}</option>`
    ).join('');

    const pageButtonsHtml = pages.map(p => {
        if (p === '...') {
            return `<span style="padding:4px 8px; color:var(--text-muted); font-size:13px;">...</span>`;
        }
        const isActive = p === page;
        const btnClass = isActive ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm';
        return `<button type="button" class="${btnClass}" style="min-width:32px; padding:4px 8px;" onclick="window._onPaginationPageChange('${containerId}', ${p})">${p}</button>`;
    }).join('');

    window[`_pagination_page_cb_${containerId}`] = onPageChange;
    window[`_pagination_limit_cb_${containerId}`] = onLimitChange;

    window._onPaginationPageChange = (cId, targetPage) => {
        const cb = window[`_pagination_page_cb_${cId}`];
        if (typeof cb === 'function') cb(targetPage);
    };

    window._onPaginationLimitChange = (cId, targetLimit) => {
        const cb = window[`_pagination_limit_cb_${cId}`];
        if (typeof cb === 'function') cb(targetLimit);
    };

    container.innerHTML = `
        <div class="pagination-bar" style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px; margin-top:16px; padding:12px 16px; background:var(--surface-2); border:1px solid var(--border); border-radius:6px;">
            <div class="pagination-info" style="font-size:13px; color:var(--text-secondary);">
                Showing <strong style="color:var(--text-primary);">${showingStart}–${showingEnd}</strong> of <strong style="color:var(--text-primary);">${total}</strong> records
            </div>
            <div class="pagination-controls" style="display:flex; align-items:center; gap:16px;">
                <div class="page-size-selector" style="display:flex; align-items:center; gap:6px; font-size:13px; color:var(--text-secondary);">
                    <span>Show:</span>
                    <select class="form-control" style="padding:3px 8px; font-size:13px; border-radius:4px; border:1px solid var(--border);" onchange="window._onPaginationLimitChange('${containerId}', parseInt(this.value, 10))">
                        ${limitOptions}
                    </select>
                    <span>per page</span>
                </div>
                <div class="pagination-buttons" style="display:flex; align-items:center; gap:4px;">
                    <button type="button" class="btn btn-secondary btn-sm" ${prevDisabled} title="First Page" onclick="window._onPaginationPageChange('${containerId}', 1)">⏮</button>
                    <button type="button" class="btn btn-secondary btn-sm" ${prevDisabled} title="Previous Page" onclick="window._onPaginationPageChange('${containerId}', ${page - 1})">◀ Prev</button>
                    ${pageButtonsHtml}
                    <button type="button" class="btn btn-secondary btn-sm" ${nextDisabled} title="Next Page" onclick="window._onPaginationPageChange('${containerId}', ${page + 1})">Next ▶</button>
                    <button type="button" class="btn btn-secondary btn-sm" ${nextDisabled} title="Last Page" onclick="window._onPaginationPageChange('${containerId}', ${totalPages})">⏭</button>
                </div>
            </div>
        </div>
    `;
}



// GLOBAL UPDATE IPD MODAL
window.openUpdateIpdModal = function(admissionId, currentIpd) {
    let modal = document.getElementById('globalIpdModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'globalIpdModal';
        modal.className = 'modal';
        modal.innerHTML = `
            <div class="modal-content" style="max-width:400px">
                <div class="modal-header">
                    <h2 class="modal-title">Update Permanent IPD</h2>
                    <span class="close-modal" onclick="document.getElementById('globalIpdModal').style.display='none'">&times;</span>
                </div>
                <div class="modal-body">
                    <div class="field mb-4">
                        <label>Permanent IPD Number</label>
                        <input type="text" id="globalIpdInput" class="input-full" placeholder="Enter IPD Number">
                    </div>
                    <button id="globalIpdSubmitBtn" class="btn btn-primary w-full">Update IPD</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
    }
    document.getElementById('globalIpdInput').value = '';
    modal.style.display = 'flex';

    document.getElementById('globalIpdSubmitBtn').onclick = async () => {
        const newIpd = document.getElementById('globalIpdInput').value.trim();
        if (!newIpd) return alert('IPD number is required.');
        try {
            const res = await window.apiRequest(`/admissions/${admissionId}/ipd`, 'PUT', { new_ipd_number: newIpd });
            if (res.success) {
                location.reload();
            } else {
                alert('Failed to update IPD: ' + (res.message || res.error));
            }
        } catch (e) {
            alert('Error updating IPD.');
        }
    };
};



    // AI Mode Toggle & Consent Integration
    async function initAiToggle() {
        const headerUser = document.querySelector('.header-user');
        if (!headerUser) return;

        
        // Language Selector Injection
        if (!document.getElementById('lang-selector')) {
            const langSelect = document.createElement('select');
            langSelect.id = 'lang-selector';
            langSelect.className = 'form-control';
            langSelect.style.cssText = 'height: 32px; font-size: 13px; margin-right: 15px; width: 120px;';
            const langs = [
                {code: 'en', name: 'English'},
                {code: 'hi', name: 'Hindi (हिन्दी)'},
                {code: 'bn', name: 'Bengali (বাংলা)'},
                {code: 'te', name: 'Telugu (తెలుగు)'},
                {code: 'mr', name: 'Marathi (मराठी)'},
                {code: 'ta', name: 'Tamil (தமிழ்)'},
                {code: 'ur', name: 'Urdu (اردو)'},
                {code: 'gu', name: 'Gujarati (ગુજરાતી)'},
                {code: 'ml', name: 'Malayalam (മലയാളം)'},
                {code: 'kn', name: 'Kannada (ಕನ್ನಡ)'},
                {code: 'or', name: 'Odia (ଓଡ଼ିଆ)'},
                {code: 'pa', name: 'Punjabi (ਪੰਜਾਬੀ)'},
                {code: 'as', name: 'Assamese (অসমীয়া)'},
                {code: 'ks', name: 'Kashmiri (कॉशुर)'},
                {code: 'mai', name: 'Maithili (मैथिली)'},
                {code: 'sd', name: 'Sindhi (سنڌي)'}
            ];
            const current = localStorage.getItem('sys_lang') || 'en';
            langs.forEach(l => {
                const opt = document.createElement('option');
                opt.value = l.code;
                opt.textContent = l.name;
                if (l.code === current) opt.selected = true;
                langSelect.appendChild(opt);
            });
            langSelect.addEventListener('change', (e) => {
                localStorage.setItem('sys_lang', e.target.value);
                location.reload();
            });
            headerUser.insertBefore(langSelect, headerUser.firstChild);
        }

        // Inject AI Controls Container
        const aiControls = document.createElement('div');
        aiControls.className = 'ai-controls';
        aiControls.style.display = 'flex';
        aiControls.style.alignItems = 'center';
        aiControls.style.gap = '8px';
        aiControls.style.marginRight = '15px';
        
        aiControls.innerHTML = `
            <button id="ai-explorer-btn" class="btn btn-sm" style="height: 32px; font-weight: 600; padding: 0 12px; background: #f3f4f6; border: 1px solid #d1d5db; color: #374151;">
                &#128194; Universal Folder
            </button>
            <a href="/activation.html" id="commercial-license-pill" title="Manage License &amp; Plan" style="display:none; font-size:11px; font-weight:700; padding:4px 10px; border-radius:999px; text-decoration:none; background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe;">License</a>
        `;
        headerUser.insertBefore(aiControls, headerUser.firstChild);

        // Fetch Commercial License Status & Announcement
        fetch('/api/commercial/status', { credentials: 'include' })
            .then(r => r.json())
            .then(json => {
                if (!json || !json.success || !json.data) return;
                const d = json.data;
                if (!d.isActivated && d.requireActivation) {
                    window.location.href = '/activation.html';
                    return;
                }
                const pill = document.getElementById('commercial-license-pill');
                if (pill) {
                    pill.style.display = 'inline-block';
                    pill.textContent = `${d.planTier} (${d.daysRemaining}d)`;
                    if (d.planTier === 'TRIAL') {
                        pill.style.background = '#fef3c7';
                        pill.style.color = '#92400e';
                        pill.style.borderColor = '#fcd34d';
                    }
                }
                if (d.announcement && d.announcement.title) {
                    const mainContent = document.querySelector('.main-content');
                    if (mainContent && !document.getElementById('devAnnouncementBar')) {
                        const bar = document.createElement('div');
                        bar.id = 'devAnnouncementBar';
                        bar.style.cssText = 'background:#eff6ff; border-bottom:1px solid #bfdbfe; color:#1e3a8a; padding:8px 18px; font-size:13px; display:flex; justify-content:space-between; align-items:center;';
                        bar.innerHTML = `<span>📢 <strong>${d.announcement.version ? 'v' + d.announcement.version + ' - ' : ''}${d.announcement.title}:</strong> ${d.announcement.message}</span><button onclick="this.parentElement.remove()" style="background:none;border:none;cursor:pointer;font-weight:bold;color:#1e3a8a;">&times;</button>`;
                        mainContent.insertBefore(bar, mainContent.children[1] || null);
                    }
                }
            }).catch(() => {});
        
        const expBtn = document.getElementById('ai-explorer-btn');

        // Explorer Modal HTML
        const explorerModalHtml = `
            <div class="modal-overlay" id="aiExplorerModal">
                <div class="modal-dialog" style="max-width: 650px;">
                    <div class="modal-header">
                        <h3 style="margin: 0; display: flex; align-items: center; gap: 8px;">
                            <span>📁</span> Universal Folder Explorer
                        </h3>
                        <button class="close-btn" onclick="document.getElementById('aiExplorerModal').classList.remove('active')">&times;</button>
                    </div>
                    <div class="modal-body">
                        <div style="margin-bottom: 12px; display: flex; gap: 8px; flex-wrap: wrap; align-items: center;">
                            <button class="btn btn-sm btn-primary" id="btnExplorerNewFolder">+ New Folder</button>
                            <input type="file" id="explorerUploadInput" style="display: none" multiple>
                            
                            <button class="btn btn-sm" id="btnExplorerAiProcess" style="background: #8b5cf6; color: white; display: none;">🤖 Process with AI (New Admission)</button>
                            <button class="btn btn-sm btn-secondary" id="btnExplorerUpload" disabled>⇪ Upload PC</button>
                            <button class="btn btn-sm btn-danger" id="btnExplorerDeleteFolder" style="display: none; background: #dc2626; color: white; border: none; padding: 0 10px; height: 31px; align-items: center; gap: 4px;" title="Delete Selected Folder">&#128465; Delete Folder</button>
                        </div>
                        <div style="display: flex; gap: 15px;">
                            <div style="flex: 1; border: 1px solid #ddd; border-radius: 6px; padding: 10px; height: 320px; overflow-y: auto; background: #fafafa;" id="explorer-folders">
                                <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #eee; padding-bottom: 5px; margin-bottom: 8px;">
                                    <strong>Folders</strong>
                                    <span style="font-size: 11px; color: #6b7280;">Click to open</span>
                                </div>
                                <ul id="explorer-folder-list" style="list-style: none; padding-left: 0; margin-top: 5px;"></ul>
                            </div>
                            <div style="flex: 1; border: 1px solid #ddd; border-radius: 6px; padding: 10px; height: 320px; overflow-y: auto; position: relative; background: #fff;" id="explorer-files">
                                <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #eee; padding-bottom: 5px; margin-bottom: 8px;">
                                    <strong>Files in Selected Folder</strong>
                                    <label style="cursor: pointer; display: none; align-items: center; gap: 5px; background: #f3f4f6; padding: 2px 6px; border-radius: 4px; font-size: 11px;" id="explorer-select-all-container">
                                        <input type="checkbox" id="explorer-select-all" checked> Select All
                                    </label>
                                </div>
                                <ul id="explorer-file-list" style="list-style: none; padding-left: 0; margin-top: 0;"></ul>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;

        if (!document.getElementById('aiExplorerModal')) {
            document.body.insertAdjacentHTML('beforeend', explorerModalHtml);
        }

        expBtn.onclick = async () => {
            document.getElementById('aiExplorerModal').classList.add('active');
            
            const folderList = document.getElementById('explorer-folder-list');
            const fileList = document.getElementById('explorer-file-list');
            const btnDeleteFolder = document.getElementById('btnExplorerDeleteFolder');
            let currentSelectedFolder = null;

            if (btnDeleteFolder) btnDeleteFolder.style.display = 'none';
            document.getElementById('btnExplorerUpload').disabled = true;
            fileList.innerHTML = '<li style="color:#888; padding: 10px; font-size: 12px;">Select a folder on the left to view files.</li>';
            
            document.getElementById('btnExplorerNewFolder').onclick = async () => {
                const name = prompt(getNewFolderPromptMessage());
                if (name && name.trim()) {
                    const res = await apiPost('/ai/scanner/create-folder', { folderName: name.trim() });
                    if (res && res.success === false) {
                        alert(res.message);
                    } else {
                        loadExplorerFolders();
                    }
                }
            };
            
            document.getElementById('btnExplorerUpload').onclick = () => {
                if (!currentSelectedFolder) return alert("Select a folder first");
                document.getElementById('explorerUploadInput').click();
            };

            async function confirmAndDeleteFolder(folderName) {
                if (!folderName) return;
                const msg = getFolderDeleteConfirmMessage(folderName);
                if (!confirm(msg)) return;

                try {
                    const res = await apiPost('/ai/scanner/explorer/delete', { type: 'folder', path: folderName });
                    if (res && res.success) {
                        if (typeof showToast === 'function') {
                            showToast(getFolderDeletedToast(folderName), 'success');
                        }
                        if (currentSelectedFolder === folderName) {
                            currentSelectedFolder = null;
                            document.getElementById('btnExplorerUpload').disabled = true;
                            if (btnDeleteFolder) btnDeleteFolder.style.display = 'none';
                            fileList.innerHTML = '<li style="color:#888; padding: 10px; font-size: 12px;">' + (typeof getT === 'function' ? getT('Select a folder on the left to view files.') : 'Select a folder on the left to view files.') + '</li>';
                            const selectAllContainer = document.getElementById('explorer-select-all-container');
                            if (selectAllContainer) selectAllContainer.style.display = 'none';
                        }
                        await loadExplorerFolders();
                    } else {
                        alert((res && res.message) || 'Failed to delete folder');
                    }
                } catch (err) {
                    console.error('Delete folder error:', err);
                    alert('Error deleting folder: ' + (err.message || 'Server error'));
                }
            }

            if (btnDeleteFolder) {
                btnDeleteFolder.onclick = async () => {
                    if (!currentSelectedFolder) return alert("Select a folder first.");
                    await confirmAndDeleteFolder(currentSelectedFolder);
                };
            }
            
            

const uploadFilesToFolder = async (files) => {
        if (!currentSelectedFolder) return alert("Select a folder first");
        if (!files || files.length === 0) return;
        
        const uploadBtn = document.getElementById('btnExplorerUpload');
        if (uploadBtn) {
            uploadBtn.disabled = true;
            uploadBtn.textContent = '⏳ Uploading...';
        }

        const formData = new FormData();
        formData.append('folderName', currentSelectedFolder);
        for (let i = 0; i < files.length; i++) {
            formData.append('files', files[i]);
            formData.append('file', files[i]); // support both single and array keys
        }
        
        try {
            const url = '/api/ai/scanner/upload?folderName=' + encodeURIComponent(currentSelectedFolder);
            const res = await fetch(url, {
                method: 'POST',
                headers: {
                    'Authorization': 'Bearer ' + (localStorage.getItem('token') || '')
                },
                body: formData
            });
            const data = await res.json();
            if (data && data.success) {
                if (typeof showToast === 'function') {
                    showToast('✅ ' + (data.message || 'Files uploaded successfully!'), 'success');
                }
                loadFolderFiles(currentSelectedFolder);
            } else {
                alert(data.message || 'Upload failed');
            }
        } catch (err) {
            console.error('Upload error:', err);
            alert('Upload failed: ' + (err.message || 'Network error'));
        } finally {
            if (uploadBtn) {
                uploadBtn.disabled = false;
                uploadBtn.textContent = '⇪ Upload PC';
            }
        }
    };

    document.getElementById('explorerUploadInput').onchange = (e) => {
        if (e.target.files && e.target.files.length > 0) {
            uploadFilesToFolder(e.target.files);
        }
        e.target.value = '';
    };

    // Drag and Drop support for files pane
    const explorerFilesPane = document.getElementById('explorer-files');
    if (explorerFilesPane) {
        explorerFilesPane.ondragover = (ev) => {
            ev.preventDefault();
            if (currentSelectedFolder) {
                explorerFilesPane.style.borderColor = '#8b5cf6';
                explorerFilesPane.style.background = '#f5f3ff';
            }
        };
        explorerFilesPane.ondragleave = (ev) => {
            ev.preventDefault();
            explorerFilesPane.style.borderColor = '#ddd';
            explorerFilesPane.style.background = '#fff';
        };
        explorerFilesPane.ondrop = (ev) => {
            ev.preventDefault();
            explorerFilesPane.style.borderColor = '#ddd';
            explorerFilesPane.style.background = '#fff';
            if (!currentSelectedFolder) return alert("Select a folder first");
            if (ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files.length > 0) {
                uploadFilesToFolder(ev.dataTransfer.files);
            }
        };
    }

    async function loadExplorerFolders() {
        try {
            const res = await apiGet('/ai/scanner/folders');
            const folderList = document.getElementById('explorer-folder-list');
            if (folderList) folderList.innerHTML = '';
            if (res && res.folders && folderList) {
                if (res.folders.length === 0) {
                    folderList.innerHTML = '<li style="color:#888; font-size:12px; padding:10px;">No folders found.<br>Click <b>+ New Folder</b> to create one.</li>';
                    return;
                }
                res.folders.forEach(f => {
                    const li = document.createElement('li');
                    li.style.cursor = 'pointer';
                    li.style.padding = '6px 8px';
                    li.style.borderBottom = '1px solid #f0f0f0';
                    li.style.borderRadius = '4px';
                    li.style.marginBottom = '2px';
                    li.style.display = 'flex';
                    li.style.justifyContent = 'space-between';
                    li.style.alignItems = 'center';
                    li.style.transition = 'background 0.15s ease';
                    
                    li.innerHTML = `
                        <span class="folder-name-label" style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; padding-right: 6px; font-weight: 500;" title="${f}">📁 ${f}</span>
                        <button type="button" class="btn-delete-uf-folder" title="Delete Folder ${f}" style="background: transparent; color: #dc2626; border: 1px solid #fca5a5; padding: 1px 6px; font-size: 11px; border-radius: 4px; cursor: pointer; display: flex; align-items: center; justify-content: center; line-height: 1;" onmouseover="this.style.background='#dc2626';this.style.color='#fff';" onmouseout="this.style.background='transparent';this.style.color='#dc2626';">&#128465;</button>
                    `;

                    li.onclick = () => {
                        Array.from(folderList.children).forEach(c => c.style.background = 'transparent');
                        li.style.background = '#e0e7ff';
                        currentSelectedFolder = f;
                        document.getElementById('btnExplorerUpload').disabled = false;
                        if (btnDeleteFolder) {
                            btnDeleteFolder.style.display = 'inline-flex';
                            btnDeleteFolder.title = `Delete folder "${f}"`;
                        }
                        loadFolderFiles(f);
                    };

                    const delBtn = li.querySelector('.btn-delete-uf-folder');
                    if (delBtn) {
                        delBtn.onclick = async (ev) => {
                            ev.stopPropagation();
                            await confirmAndDeleteFolder(f);
                        };
                    }

                    if (currentSelectedFolder === f) {
                        li.style.background = '#e0e7ff';
                    }

                    folderList.appendChild(li);
                });
            }
        } catch(e) { console.error('Load explorer folders error:', e); }
    }
    
    async function loadFolderFiles(folder) {
        try {
            const res = await apiGet(`/ai/scanner/folders/${encodeURIComponent(folder)}/files`);
            fileList.innerHTML = '';
            const selectAllContainer = document.getElementById('explorer-select-all-container');
            
            if (res && res.files && res.files.length > 0) {
                selectAllContainer.style.display = 'flex';
                const selectAllCb = document.getElementById('explorer-select-all');
                selectAllCb.checked = true;
                
                res.files.forEach(f => {
                    const fileName = typeof f === 'string' ? f : f.name;
                    const li = document.createElement('li');
                    li.style.padding = '5px 8px';
                    li.style.borderBottom = '1px solid #f0f0f0';
                    li.style.display = 'flex';
                    li.style.justifyContent = 'space-between';
                    li.style.alignItems = 'center';
                    li.style.borderRadius = '4px';
                    li.style.marginBottom = '2px';

                    li.innerHTML = `
                        <label style="display: flex; align-items: center; gap: 8px; cursor: pointer; flex: 1; margin: 0; overflow: hidden;">
                            <input type="checkbox" class="explorer-file-cb" value="${fileName}" checked>
                            <span style="word-break: break-all; flex: 1; text-overflow: ellipsis; overflow: hidden; white-space: nowrap;" title="${fileName}">&#128196; ${fileName}</span>
                        </label>
                        <button type="button" class="btn-delete-uf-file" data-file="${fileName}" style="background: transparent; color: #dc2626; border: 1px solid #fca5a5; padding: 1px 6px; font-size: 11px; border-radius: 4px; cursor: pointer; margin-left: 8px; display: flex; align-items: center; justify-content: center; line-height: 1;" onmouseover="this.style.background='#dc2626';this.style.color='#fff';" onmouseout="this.style.background='transparent';this.style.color='#dc2626';" title="Delete File">&#128465;</button>
                    `;

                    const delBtn = li.querySelector('.btn-delete-uf-file');
                    if (delBtn) {
                        delBtn.onclick = async (ev) => {
                            ev.stopPropagation();
                            if (confirm(getFileDeleteConfirmMessage(fileName))) {
                                try {
                                    const delRes = await apiPost('/ai/scanner/explorer/delete', { type: 'file', path: currentSelectedFolder + '/' + fileName });
                                    if (delRes && delRes.success) {
                                        if (typeof showToast === 'function') {
                                            showToast(getFileDeletedToast(fileName), 'success');
                                        }
                                    }
                                    loadFolderFiles(currentSelectedFolder);
                                } catch(err) {
                                    alert('Error deleting file: ' + err.message);
                                }
                            }
                        };
                    }
                    fileList.appendChild(li);
                });
                
                selectAllCb.onchange = (e) => {
                    const isChecked = e.target.checked;
                    document.querySelectorAll('.explorer-file-cb').forEach(cb => {
                        cb.checked = isChecked;
                    });
                };
            } else {
                selectAllContainer.style.display = 'none';
                fileList.innerHTML = '<li style="color:#888; padding: 10px; font-size: 12px;">No files found. Upload files using the button above.</li>';
            }
        } catch(e) { console.error('Load folder files error:', e); }
    }
    
    const btnAiProcess = document.getElementById('btnExplorerAiProcess');
            if (window.location.pathname.includes('admission.html')) {
                btnAiProcess.style.display = 'inline-block';
                btnAiProcess.onclick = () => {
                    if (!currentSelectedFolder) return alert("Please select a folder.");
                    const checkedBoxes = document.querySelectorAll('.explorer-file-cb:checked');
                    if (checkedBoxes.length === 0) return alert("Please select at least one file to process.");
                    
                    const selectedFiles = Array.from(checkedBoxes).map(cb => cb.value);
                    document.getElementById('aiExplorerModal').classList.remove('active');
                    
                    if (typeof window.triggerAiAutofill === 'function') {
                        window.triggerAiAutofill(currentSelectedFolder, selectedFiles);
                    }
                };
            } else {
                btnAiProcess.style.display = 'none';
            }
            
            loadExplorerFolders();
        };
    }
    
    setTimeout(initAiToggle, 500);


