/**
 * EventSpark theme (light/dark) — applies immediately to avoid flash.
 * Saves the choice to localStorage and respects prefers-color-scheme.
 */
(function (global) {
    'use strict';

    var THEME_KEY = 'eventspark_theme';
    var DEFAULT_THEME = 'light';

    function readStored() {
        try {
            return global.localStorage.getItem(THEME_KEY);
        } catch (error) {
            return null;
        }
    }

    function writeStored(value) {
        try {
            global.localStorage.setItem(THEME_KEY, value);
        } catch (error) {
            /* ignore blocked storage */
        }
    }

    function systemPrefersDark() {
        try {
            return global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches;
        } catch (error) {
            return false;
        }
    }

    function initialTheme() {
        var stored = readStored();
        if (stored === 'light' || stored === 'dark') return stored;
        return systemPrefersDark() ? 'dark' : DEFAULT_THEME;
    }

    function applyTheme(theme) {
        var root = global.document.documentElement;
        if (theme === 'dark') {
            root.setAttribute('data-theme', 'dark');
        } else {
            root.removeAttribute('data-theme');
        }
        writeStored(theme);
    }

    function toggleTheme() {
        var current = readStored() || (systemPrefersDark() ? 'dark' : DEFAULT_THEME);
        var next = current === 'dark' ? 'light' : 'dark';
        applyTheme(next);
    }

    function createToggle() {
        var btn = global.document.createElement('button');
        btn.type = 'button';
        btn.className = 'theme-toggle';
        btn.setAttribute('aria-label', 'Toggle light/dark mode');
        btn.setAttribute('aria-pressed', 'false');
        btn.innerHTML = '<svg class="icon-sun" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg><svg class="icon-moon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>';
        btn.addEventListener('click', toggleTheme);
        return btn;
    }

    function syncToggle(btn) {
        var isDark = global.document.documentElement.hasAttribute('data-theme');
        btn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
    }

    function init() {
        var theme = initialTheme();
        applyTheme(theme);

        if (global.document.readyState === 'loading') {
            global.document.addEventListener('DOMContentLoaded', function () {
                var btn = createToggle();
                var header = global.document.querySelector('.header');
                var nav = global.document.querySelector('.main-nav');
                if (nav && header) {
                    nav.appendChild(btn);
                } else if (header) {
                    header.appendChild(btn);
                }
                syncToggle(btn);
            });
        } else {
            var btn = createToggle();
            var header = global.document.querySelector('.header');
            var nav = global.document.querySelector('.main-nav');
            if (nav && header) {
                nav.appendChild(btn);
            } else if (header) {
                header.appendChild(btn);
            }
            syncToggle(btn);
        }
    }

    if (global.document) {
        init();
    }

    global.EventSparkTheme = Object.freeze({
        getTheme: function () { return readStored() || (systemPrefersDark() ? 'dark' : DEFAULT_THEME); },
        setTheme: applyTheme,
        toggle: toggleTheme,
        createToggle: createToggle,
        syncToggle: syncToggle
    });
})(window);
