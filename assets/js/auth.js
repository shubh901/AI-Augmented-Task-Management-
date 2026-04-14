/**
 * auth.js
 * ─────────────────────────────────────────────
 * Handles all authentication logic:
 *  - Login (POST credentials to API, store token)
 *  - Logout (clear token, redirect to login)
 *  - Session checking (redirect if not logged in)
 *
 * The auth token is stored in localStorage under the key 'authToken'.
 * All other JS files call getAuthToken() from this file to get the token
 * for their API requests.
 */

// Key used to store the session in localStorage
const SESSION_KEY = 'shardeen_session';

// Login API endpoint
const USER_LOGIN_API = "https://api.alloy.shardeen.com/api/v1.0/app/user-manager/login";

// Temporary variable to hold the token during login (before storing to localStorage)
let token;

// ─────────────────────────────────────────────
// AUTH HELPERS
// ─────────────────────────────────────────────

/**
 * isAuthenticated()
 * Returns true if the user has a valid auth token stored.
 * Used to decide whether to redirect to login or dashboard.
 *
 * @returns {boolean} true if logged in, false otherwise
 */
function isAuthenticated() {
    return !!getAuthToken(); // !! converts the token string to a boolean
}

/**
 * getAuthToken()
 * Retrieves the stored auth token from localStorage.
 * Called by every other JS file that makes authenticated API requests.
 *
 * @returns {string|null} The JWT token string, or null if not logged in
 */
function getAuthToken() {
    return localStorage.getItem('authToken');
}

// ─────────────────────────────────────────────
// LOGIN
// ─────────────────────────────────────────────

/**
 * handleLogin(e)
 * Called when the login form is submitted.
 * Sends the username and password to the API.
 * On success: stores the token and redirects to the dashboard.
 * On failure: shows an alert.
 *
 * @param {Event} e - The form submit event
 */
async function handleLogin(e) {
    e.preventDefault(); // Stop the browser from doing a full page reload

    const usernameInput = document.getElementById('username');
    const passwordInput = document.getElementById('password');

    const username = usernameInput.value.trim();
    const password = passwordInput.value.trim();

    if (username && password) {
        try {
            // POST credentials to the login API
            const response = await fetch(USER_LOGIN_API, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    userName: username,
                    password: password
                })
            });

            if (response.ok) {
                const data = await response.json();
                console.log('Login success:', data);

                // Extract the token from the response
                // The API returns: { data: { token: "..." } }
                // 2. Extract token
                // API returns: { data: { token: "...", user: {...} }, message: "..." }
                token = data.data.token || '';

                if (token) {
                    // Success! Store the token.
                    localStorage.setItem('authToken', token);
                    localStorage.setItem('currentUser', JSON.stringify(data.data.user || {}));

                    // Redirect to dashboard
                    window.location.href = 'dashboard.html';
                } else {
                    // Login "succeeded" (200 OK) but no token was returned — treat as failure
                    alert('Login failed: No token received from server.');
                    localStorage.removeItem('authToken'); // Ensure we don't store garbage
                }

            } else {
                const errorText = await response.text();
                console.error('Login failed:', errorText);
                alert('Invalid username or password.');
            }
        } catch (error) {
            console.error('Network Error:', error);
            alert('Network error. Please check your connection.');
        }
    } else {
        alert('Please enter valid credentials.');
    }
}

// ─────────────────────────────────────────────
// LOGOUT
// ─────────────────────────────────────────────

/**
 * logout()
 * Clears the stored auth token and redirects the user to the login page.
 * Called when the user clicks the "Logout" button.
 */
function logout() {
    localStorage.removeItem('authToken'); // Delete the token from storage
    window.location.href = 'index.html'; // Send user back to login page
}

// ─────────────────────────────────────────────
// PAGE LOAD — SESSION GUARD & EVENT LISTENERS
// ─────────────────────────────────────────────

/**
 * Runs when the page finishes loading.
 * 1. Checks if the user should be on this page (session guard).
 * 2. Attaches event listeners to login form, forgot password, and logout button.
 */
document.addEventListener('DOMContentLoaded', () => {

    // ── Session Guard ──
    // If the user is already logged in and visits the login page → send them to dashboard
    const isLoginPage = window.location.pathname.endsWith('index.html') || window.location.pathname.endsWith('/');
    if (isLoginPage && isAuthenticated()) {
        window.location.href = 'dashboard.html';
    }

    // If the user is NOT logged in and tries to visit the dashboard → send them to login
    const isDashboard = window.location.pathname.endsWith('dashboard.html');
    if (isDashboard && !isAuthenticated()) {
        window.location.href = 'index.html';
    }

    // ── Login Form ──
    const loginForm = document.getElementById('loginForm');
    if (loginForm) {
        loginForm.addEventListener('submit', handleLogin);
    }

    // ── Forgot Password ──
    // No self-service reset — user must contact admin
    const forgotPasswordLink = document.getElementById('forgotPasswordLink');
    if (forgotPasswordLink) {
        forgotPasswordLink.addEventListener('click', (e) => {
            e.preventDefault();
            alert('Please contact your administrator to reset your password.');
        });
    }

    // ── Logout Button ──
    // Present on dashboard and other pages via the sidebar
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', (e) => {
            e.preventDefault();
            logout();
        });
    }
});
