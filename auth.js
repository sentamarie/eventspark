/**
 * EventSpark accounts and sessions (demo only).
 *
 * Accounts and sessions are stored in the browser. Passwords are obfuscated
 * with a non-cryptographic hash, which stops casual plain-text inspection but
 * is NOT real security: anyone who can run JavaScript on this page can read or
 * bypass the account store. A production build needs server-side accounts,
 * password hashing, and session cookies.
 *
 * Roles:
 *   admin — every page, plus staff-account management.
 *   staff — check-in desk and own account page only.
 */
(function (global) {
    'use strict';

    var SESSION_KEY = 'eventspark_admin_session';
    var ACCOUNTS_KEY = 'eventspark_accounts';
    var SEED_ACCOUNTS = Object.freeze([
        Object.freeze({
            email: 'admin@eventspark.co.ke',
            password: 'admin123',
            name: 'EventSpark Admin',
            role: 'admin'
        }),
        Object.freeze({
            email: 'staff@eventspark.co.ke',
            password: 'staff123',
            name: 'Event Staff',
            role: 'staff'
        })
    ]);
    var HOMES = Object.freeze({
        admin: 'index.html',
        staff: 'check-in.html'
    });
    var EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    var PAGE_PATTERN = /^(index\.html|event\.html|organizer\.html|tickets\.html|check-in\.html|account\.html)(\?[^#]*)?$/;
    var SESSION_TTL = 12 * 60 * 60 * 1000;          // 12 hours in this tab
    var REMEMBER_TTL = 30 * 24 * 60 * 60 * 1000;    // 30 days on this device
    var PASSWORD_MIN = 8;

    function storage(name) {
        try {
            return global[name] || null;
        } catch (error) {
            return null;
        }
    }

    function normalizeEmail(value) {
        return String(value || '').trim().toLowerCase();
    }

    /**
     * Demo-only password obfuscation. Deliberately not presented as secure.
     */
    function hashPassword(password, email) {
        var input = normalizeEmail(email) + '\n' + String(password || '');
        var hash = 2166136261;
        for (var i = 0; i < input.length; i += 1) {
            hash ^= input.charCodeAt(i);
            hash = Math.imul(hash, 16777619);
        }
        return (hash >>> 0).toString(16);
    }

    function accountForSeed(seed) {
        var now = new Date().toISOString();
        return {
            email: seed.email,
            name: seed.name,
            role: seed.role,
            passwordHash: hashPassword(seed.password, seed.email),
            createdAt: now,
            updatedAt: now
        };
    }

    function normalizeAccount(account) {
        if (!account || typeof account.email !== 'string') return null;
        var email = normalizeEmail(account.email);
        if (!EMAIL_PATTERN.test(email)) return null;
        var role = account.role === 'admin' ? 'admin' : 'staff';
        var now = new Date().toISOString();
        return {
            email: email,
            name: String(account.name || '').trim() ||
                (role === 'admin' ? 'EventSpark Admin' : 'Event Staff'),
            role: role,
            passwordHash: typeof account.passwordHash === 'string' ? account.passwordHash : '',
            createdAt: typeof account.createdAt === 'string' ? account.createdAt : now,
            updatedAt: typeof account.updatedAt === 'string' ? account.updatedAt : now
        };
    }

    function readAccounts() {
        var store = storage('localStorage');
        if (!store) return null;
        try {
            var raw = store.getItem(ACCOUNTS_KEY);
            if (!raw) return null;
            var parsed = JSON.parse(raw);
            if (!Array.isArray(parsed)) return null;
            var accounts = [];
            for (var i = 0; i < parsed.length; i += 1) {
                var account = normalizeAccount(parsed[i]);
                if (account) accounts.push(account);
            }
            return accounts;
        } catch (error) {
            return null;
        }
    }

    function saveAccounts(accounts) {
        var store = storage('localStorage');
        if (!store) return false;
        try {
            store.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
            return true;
        } catch (error) {
            return false;
        }
    }

    /**
     * Loads the account store, creating the two demo accounts on first use.
     * The admin account is always restored if it somehow disappears; deleted
     * staff accounts are never re-created automatically.
     */
    function ensureAccounts() {
        var accounts = readAccounts();
        var changed = false;

        if (!accounts || accounts.length === 0) {
            accounts = SEED_ACCOUNTS.map(accountForSeed);
            changed = true;
        }

        if (!accounts.some(function (account) { return account.role === 'admin'; })) {
            accounts.unshift(accountForSeed(SEED_ACCOUNTS[0]));
            changed = true;
        }

        if (changed) saveAccounts(accounts);
        return accounts;
    }

    function findAccountIndex(email, accounts) {
        email = normalizeEmail(email);
        for (var i = 0; i < accounts.length; i += 1) {
            if (accounts[i].email === email) return i;
        }
        return -1;
    }

    function findAccount(email, accounts) {
        var list = accounts || ensureAccounts();
        var index = findAccountIndex(email, list);
        return index === -1 ? null : list[index];
    }

    function publicAccount(account) {
        return {
            email: account.email,
            name: account.name,
            role: account.role,
            createdAt: account.createdAt,
            updatedAt: account.updatedAt
        };
    }

    function readSessionFrom(store) {
        if (!store) return null;
        try {
            var raw = store.getItem(SESSION_KEY);
            if (!raw) return null;
            var session = JSON.parse(raw);
            if (!session || typeof session.email !== 'string') return null;
            if (session.expiresAt && Date.now() >= session.expiresAt) {
                store.removeItem(SESSION_KEY);
                return null;
            }
            session.email = normalizeEmail(session.email);
            return session;
        } catch (error) {
            return null;
        }
    }

    function clearSessions() {
        ['localStorage', 'sessionStorage'].forEach(function (name) {
            var store = storage(name);
            try {
                if (store) store.removeItem(SESSION_KEY);
            } catch (error) {
                /* ignore blocked storage */
            }
        });
    }

    function getSession() {
        var session = readSessionFrom(storage('localStorage')) ||
            readSessionFrom(storage('sessionStorage'));
        if (!session) return null;

        // A session without a matching account is no longer valid: this covers
        // staff accounts deleted by an administrator.
        var account = findAccount(session.email);
        if (!account) {
            clearSessions();
            return null;
        }

        session.role = account.role;
        session.name = account.name;
        return session;
    }

    function homeFor(role) {
        return HOMES[role] || 'check-in.html';
    }

    function safeNext(raw) {
        if (!raw) return null;
        raw = String(raw);
        return PAGE_PATTERN.test(raw) ? raw : null;
    }

    function destinationFor(role, raw) {
        var next = safeNext(raw);
        if (role === 'admin') return next || 'index.html';
        if (!next) return 'check-in.html';
        if (next.indexOf('check-in.html') === 0 || next.indexOf('account.html') === 0) {
            return next;
        }
        return 'check-in.html';
    }

    function validateNewPassword(password) {
        if (!password) {
            return { ok: false, error: 'Enter a new password.' };
        }
        if (String(password).length < PASSWORD_MIN) {
            return {
                ok: false,
                error: 'Use at least ' + PASSWORD_MIN + ' characters.'
            };
        }
        if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
            return {
                ok: false,
                error: 'Include at least one letter and one number.'
            };
        }
        return { ok: true };
    }

    function signIn(email, password, remember) {
        email = normalizeEmail(email);
        password = String(password || '');

        if (!email || !password) {
            return { ok: false, field: 'email', error: 'Enter your email and password.' };
        }
        if (!EMAIL_PATTERN.test(email)) {
            return { ok: false, field: 'email', error: 'Enter a valid email address.' };
        }

        var account = findAccount(email);
        if (!account ||
            !account.passwordHash ||
            account.passwordHash !== hashPassword(password, email)) {
            return {
                ok: false,
                field: 'password',
                error: 'That email and password don\u2019t match. Try the demo accounts below.'
            };
        }

        var now = Date.now();
        var session = {
            email: account.email,
            name: account.name,
            role: account.role,
            createdAt: new Date(now).toISOString(),
            expiresAt: now + (remember ? REMEMBER_TTL : SESSION_TTL)
        };
        var target = storage(remember ? 'localStorage' : 'sessionStorage');
        var other = storage(remember ? 'sessionStorage' : 'localStorage');

        try {
            if (!target) throw new Error('Storage unavailable');
            target.setItem(SESSION_KEY, JSON.stringify(session));
            if (other) other.removeItem(SESSION_KEY);
        } catch (error) {
            return {
                ok: false,
                field: 'form',
                error: 'Your browser blocked local storage, so sign-in could not be saved.'
            };
        }

        return { ok: true, session: session };
    }

    function signOut() {
        clearSessions();
    }

    /**
     * Who is signed in, including role and profile fields.
     */
    function getCurrentAccount() {
        var session = getSession();
        if (!session) return null;
        var account = findAccount(session.email);
        return account ? publicAccount(account) : null;
    }

    function isAdmin() {
        var session = getSession();
        return Boolean(session && session.role === 'admin');
    }

    function listAccounts() {
        return ensureAccounts()
            .map(publicAccount)
            .sort(function (a, b) {
                if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
                return a.name.localeCompare(b.name);
            });
    }

    function listStaff() {
        return listAccounts().filter(function (account) {
            return account.role === 'staff';
        });
    }

    /**
     * Demo hints are only returned for seeded accounts whose password is still
     * the factory default. Changed passwords and newly created accounts are
     * never printed on the sign-in page.
     */
    function demoAccounts() {
        var accounts = ensureAccounts();
        return SEED_ACCOUNTS.filter(function (seed) {
            var account = findAccount(seed.email, accounts);
            return Boolean(account) &&
                account.role === seed.role &&
                account.passwordHash === hashPassword(seed.password, seed.email);
        }).map(function (seed) {
            return {
                email: seed.email,
                password: seed.password,
                name: seed.name,
                role: seed.role
            };
        });
    }

    function changePassword(currentPassword, newPassword) {
        var session = getSession();
        if (!session) {
            return { ok: false, error: 'Your session has expired. Sign in again.' };
        }

        var accounts = ensureAccounts();
        var index = findAccountIndex(session.email, accounts);
        if (index === -1) {
            return { ok: false, error: 'This account no longer exists.' };
        }
        var account = accounts[index];

        if (account.passwordHash !== hashPassword(currentPassword, account.email)) {
            return {
                ok: false,
                field: 'current',
                error: 'Your current password is incorrect.'
            };
        }
        if (currentPassword === newPassword) {
            return {
                ok: false,
                field: 'new',
                error: 'Choose a password different from your current one.'
            };
        }
        var validation = validateNewPassword(newPassword);
        if (!validation.ok) {
            return { ok: false, field: 'new', error: validation.error };
        }

        account.passwordHash = hashPassword(newPassword, account.email);
        account.updatedAt = new Date().toISOString();
        if (!saveAccounts(accounts)) {
            return {
                ok: false,
                error: 'Your browser blocked local storage, so the password was not changed.'
            };
        }

        return { ok: true };
    }

    function createStaff(name, email, password) {
        var session = getSession();
        if (!session || session.role !== 'admin') {
            return { ok: false, error: 'Only administrators can create staff accounts.' };
        }

        name = String(name || '').trim();
        email = normalizeEmail(email);
        password = String(password || '');

        if (name.length < 2) {
            return { ok: false, field: 'name', error: 'Enter the staff member\u2019s name.' };
        }
        if (!EMAIL_PATTERN.test(email)) {
            return { ok: false, field: 'email', error: 'Enter a valid email address.' };
        }
        var validation = validateNewPassword(password);
        if (!validation.ok) {
            return { ok: false, field: 'password', error: validation.error };
        }

        var accounts = ensureAccounts();
        if (findAccountIndex(email, accounts) !== -1) {
            return {
                ok: false,
                field: 'email',
                error: 'An account with that email already exists.'
            };
        }

        var now = new Date().toISOString();
        accounts.push({
            email: email,
            name: name,
            role: 'staff',
            passwordHash: hashPassword(password, email),
            createdAt: now,
            updatedAt: now
        });

        if (!saveAccounts(accounts)) {
            return {
                ok: false,
                error: 'Your browser blocked local storage, so the account was not created.'
            };
        }

        return { ok: true, account: publicAccount(findAccount(email, accounts)) };
    }

    function deleteStaff(email) {
        var session = getSession();
        if (!session || session.role !== 'admin') {
            return { ok: false, error: 'Only administrators can delete staff accounts.' };
        }

        email = normalizeEmail(email);
        var accounts = ensureAccounts();
        var index = findAccountIndex(email, accounts);
        if (index === -1) {
            return { ok: false, error: 'That staff account no longer exists.' };
        }
        if (accounts[index].role !== 'staff') {
            return { ok: false, error: 'Administrator accounts cannot be deleted here.' };
        }

        accounts.splice(index, 1);
        if (!saveAccounts(accounts)) {
            return {
                ok: false,
                error: 'Your browser blocked local storage, so the account was not deleted.'
            };
        }

        return { ok: true };
    }

    function requireAuth(requiredRole) {
        var session = getSession();
        if (!session) {
            var page = global.location.pathname.split('/').pop() || 'index.html';
            if (!/\.html?$/i.test(page)) page = 'index.html';
            var next = page + (global.location.search || '');
            global.location.replace('login.html?next=' + encodeURIComponent(next));
            return false;
        }

        if (!requiredRole) return true;

        var allowed = Array.isArray(requiredRole) ? requiredRole : [requiredRole];
        if (allowed.indexOf(session.role) !== -1) return true;

        global.location.replace(homeFor(session.role));
        return false;
    }

    if (global.document && global.document.addEventListener) {
        global.document.addEventListener('click', function (event) {
            var trigger = event.target.closest ? event.target.closest('[data-signout]') : null;
            if (!trigger) return;
            event.preventDefault();
            signOut();
            global.location.replace('login.html');
        });
    }

    global.EventSparkAuth = Object.freeze({
        getSession: getSession,
        getCurrentAccount: getCurrentAccount,
        isAuthenticated: function () { return getSession() !== null; },
        isAdmin: isAdmin,
        signIn: signIn,
        signOut: signOut,
        requireAuth: requireAuth,
        homeFor: homeFor,
        destinationFor: destinationFor,
        listAccounts: listAccounts,
        listStaff: listStaff,
        demoAccounts: demoAccounts,
        changePassword: changePassword,
        createStaff: createStaff,
        deleteStaff: deleteStaff
    });
})(window);
