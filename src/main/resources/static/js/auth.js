/* ============================================================================
   auth.js — token storage and role gating

   Reads/writes the JWT and user profile through localStorage keys defined
   in config.js. Provides isLoggedIn / getRole / logout helpers used by
   the page bootstrap of every authenticated page.

   The JWT expiry is stored alongside the token so isLoggedIn() can return
   false the moment the token would be rejected by the server, instead of
   waiting for the first 401 to redirect.
   ============================================================================ */

(function () {
    'use strict';

    const TOKEN_KEY = window.APP_CONFIG.TOKEN_STORAGE_KEY;
    const USER_KEY  = window.APP_CONFIG.USER_STORAGE_KEY;
    const EXP_KEY   = TOKEN_KEY + '-exp';

    /** Persist the result of API.login / API.register. */
    function saveSession(authResponse) {
        localStorage.setItem(TOKEN_KEY, authResponse.token);
        localStorage.setItem(USER_KEY,  JSON.stringify(authResponse.user));
        if (authResponse.expiresAt) {
            localStorage.setItem(EXP_KEY, authResponse.expiresAt);
        }
    }

    function clearSession() {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
        localStorage.removeItem(EXP_KEY);
    }

    function getUser() {
        const raw = localStorage.getItem(USER_KEY);
        try { return raw ? JSON.parse(raw) : null; } catch { return null; }
    }

    /**
     * Logged in iff a token is stored AND, if we know the expiry, it
     * hasn't passed. Filters out the dead-token state proactively.
     */
    function isLoggedIn() {
        if (!localStorage.getItem(TOKEN_KEY)) return false;
        const exp = localStorage.getItem(EXP_KEY);
        if (exp && new Date(exp).getTime() <= Date.now()) {
            clearSession();
            return false;
        }
        return true;
    }

    function isAdmin() {
        const u = getUser();
        return u && u.role === 'ADMIN';
    }

    function logout() {
        clearSession();
        window.location.href = 'login.html';
    }

    /**
     * Guard a page: if not logged in, redirect to login. Call at the
     * top of every authenticated page's inline script.
     */
    function requireAuth() {
        if (!isLoggedIn()) {
            window.location.replace('login.html');
        }
    }

    window.Auth = {
        saveSession, clearSession, getUser, isLoggedIn, isAdmin, logout, requireAuth,
    };
})();
