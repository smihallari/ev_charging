/* 
   auth.js fortoken storage and role gating 
*/

(function () {
    'use strict';

    const TOKEN_KEY = window.APP_CONFIG.TOKEN_STORAGE_KEY;
    const USER_KEY  = window.APP_CONFIG.USER_STORAGE_KEY;
    const EXP_KEY   = TOKEN_KEY + '-exp';

    // Persist the result of API.login / API.register 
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
 
    function requireAuth() {
        if (!isLoggedIn()) {
            window.location.replace('login.html');
        }
    }

    window.Auth = {
        saveSession, clearSession, getUser, isLoggedIn, isAdmin, logout, requireAuth,
    };
})();
