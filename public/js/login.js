/**
 * login.js — Login Page Frontend Controller
 * Handles user authentication, credential submission, error feedback, and dashboard redirection.
 */

function getTpaDeviceId() {
    let id = localStorage.getItem('tpa_device_id');
    if (!id) {
        id = 'DEV-' + Math.random().toString(36).substring(2, 10).toUpperCase() + '-' + Date.now().toString(36).toUpperCase();
        localStorage.setItem('tpa_device_id', id);
    }
    return id;
}

document.addEventListener('DOMContentLoaded', async () => {
    // Check commercial license activation status first
    try {
        const commRes = await fetch('/api/commercial/status', { credentials: 'include' });
        if (commRes.ok) {
            const commJson = await commRes.json();
            const d = commJson.data;
            if (d) {
                if (!d.isActivated && d.requireActivation) {
                    window.location.href = 'activation.html';
                    return;
                }
                const licBox = document.getElementById('loginLicenseStatus');
                if (licBox) {
                    licBox.innerHTML = `<span style="background:#e0f2fe;color:#0369a1;padding:3px 10px;border-radius:999px;font-weight:600;">${d.planTier} (${d.daysRemaining}d left) &bull; Seats ${d.activeSeats}/${d.maxSeats}</span>`;
                }
            }
        }
    } catch (e) {}

    // Check if already authenticated
    try {
        const res = await fetch('/api/auth/me', { credentials: 'include' });
        if (res.ok) {
            const data = await res.json();
            if (data && data.success) {
                const target = (data.data && data.data.destination) ? data.data.destination : 'dashboard.html';
                window.location.href = target;
                return;
            }
        }
    } catch (e) {
        // Not logged in, stay on page
    }

    // Pre-fill last used username if available
    const lastUser = localStorage.getItem('lastUsername');
    if (lastUser) {
        const usernameInput = document.getElementById('username');
        if (usernameInput) usernameInput.value = lastUser;
    }

    const loginForm = document.getElementById('loginForm');
    if (!loginForm) return;

    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();

        const btn = loginForm.querySelector('button[type="submit"]');
        const errDiv = document.getElementById('loginError');
        const username = (document.getElementById('username')?.value || '').trim();
        const password = document.getElementById('password')?.value || '';

        if (!username || !password) {
            if (errDiv) {
                errDiv.textContent = 'Please enter both username and password.';
                errDiv.style.display = 'block';
            }
            return;
        }

        if (btn) {
            btn.disabled = true;
            btn.textContent = 'Signing in...';
        }
        if (errDiv) {
            errDiv.style.display = 'none';
            errDiv.textContent = '';
        }

        try {
            const res = await fetch('/api/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({ username, password, deviceId: getTpaDeviceId() })
            });

            const data = await res.json();

            if (res.status === 402 || (data && data.code === 'LICENSE_REQUIRED')) {
                window.location.href = 'activation.html';
                return;
            }

            if (res.ok && data.success && data.data) {
                // Persist session metadata for UI display
                localStorage.setItem('lastUsername', username);
                localStorage.setItem('userFullName', data.data.full_name || username);
                localStorage.setItem('userRole', data.data.role);
                localStorage.setItem('userId', data.data.user_id);

                // Redirect to resolved destination or main dashboard
                const target = (data.data && data.data.destination) ? data.data.destination : 'dashboard.html';
                window.location.href = target;
            } else if (res.status === 423) {
                if (errDiv) {
                    errDiv.textContent = 'Account is temporarily locked due to too many failed attempts. Please try again in 15 minutes.';
                    errDiv.style.display = 'block';
                }
            } else {
                if (errDiv) {
                    errDiv.textContent = data.error || 'Invalid username or password. Please try again.';
                    errDiv.style.display = 'block';
                }
            }
        } catch (err) {
            if (errDiv) {
                errDiv.textContent = 'Connection error. Please ensure the server is running.';
                errDiv.style.display = 'block';
            }
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.textContent = 'Sign In';
            }
        }
    });
});
