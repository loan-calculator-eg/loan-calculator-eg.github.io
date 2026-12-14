// js/ui.js - Core UI Shell, Theme, Localization, Toasts & Amortization Schedule
// Subsystems extracted for clean modularity:
//   - Modals & ScrollLock: js/modals.js
//   - SVG Doughnut Chart: js/chart.js
//   - Input Masking & Auto-fit: js/formatters.js

// js/ui.js - User Interface Functions & Theme Logic
// Fixed: Radio button logic, Translation fallbacks, Chart safety

// Centralized translations are in js/translations.js
// Fallback if translations.js is not loaded
if (typeof t !== 'function') {
    window.t = function (lang, key) {
        if (typeof txt !== 'undefined' && txt[lang] && txt[lang][key]) return txt[lang][key];
        return key;
    };
}

// v2.9.18 (#26): the stray `let chartInst = null` is deleted. The real
// chart instance lives inside chart.js's IIFE and is reached via
// ChartEngine.getInstance(); this null shadowed it, so app.js's destroy
// never ran.
let toastTimer = null;
// v2.9.18 (#27): the pending "hide the toast" timer. hideToast's 300ms
// timeout used to be untracked, so it could hide a freshly shown toast.
let toastHideTimer = null;

// Debug mode flag - set to true during development
const DEBUG_MODE = false;

// Flag to prevent double reloads
let isReloading = false;

// v2.10.3: the SW registration, kept so the periodic + foreground
// checks and the manual About check can call registration.update().
let swRegistration = null;

function initPWA() {
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('./sw.js')
            .then(reg => {
                if (DEBUG_MODE) console.log('SW registered');

                // Listen for new service worker updates
                reg.addEventListener('updatefound', () => {
                    const newWorker = reg.installing;
                    if (newWorker) {
                        newWorker.addEventListener('statechange', () => {
                            // When new SW is installed and waiting, show update prompt
                            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                                showUpdateBanner();
                            }
                        });
                    }
                });

                // v2.10.3: keep the registration for the periodic +
                // foreground checks and the manual About check.
                swRegistration = reg;
                startPeriodicUpdateCheck();
            })
            .catch(err => { if (DEBUG_MODE) console.warn('SW registration failed:', err); });

        // Also listen for controller changes (new SW took over)
        navigator.serviceWorker.addEventListener('controllerchange', () => {
            // A new service worker has taken control, reload for clean state
            if (!isReloading) {
                isReloading = true;
                window.location.reload();
            }
        });
    }
}

// v2.10.3: update detection while the app stays open. Before this,
// initPWA registered the worker once per load and only the browser's
// own (up-to-24h, navigation-time) check could find a new version —
// a PWA left open never saw one, and there was no manual check.
// (a) every 60 minutes, (b) whenever the tab comes back to the
// foreground. Both are silent: if a new worker is found, the
// updatefound listener above shows the update banner; nothing is
// reported when there is nothing new.
let swUpdateTimer = null;
function startPeriodicUpdateCheck() {
    if (swUpdateTimer !== null) return;
    swUpdateTimer = setInterval(() => { refreshServiceWorker(); }, 60 * 60 * 1000);
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) refreshServiceWorker();
    });
}
function refreshServiceWorker() {
    if (!swRegistration || typeof swRegistration.update !== 'function') return;
    swRegistration.update().catch(() => {});
}

// v2.10.3: manual update check (About modal -> "Check for Updates").
// Calls registration.update() and reports honestly in the modal's
// #update-status line: "checking" while it runs (the button also
// spins), "a new version is available" when a new worker is found
// (the update banner appears too), "you're on the latest version"
// only when the check actually ran and found nothing. file:// has no
// service worker at all, so there the status says the check isn't
// available instead of claiming anything.
async function checkForAppUpdate(regOverride) {
    const statusEl = document.getElementById('update-status');
    const btn = document.getElementById('force-update-btn');
    const lang = document.documentElement.lang || 'en';
    const setStatus = (key) => {
        const msg = t(lang, key);
        if (statusEl) statusEl.textContent = msg;
    };
    if (!navigator.onLine) { setStatus('updateOffline'); return 'offline'; }
    const reg = regOverride || swRegistration;
    if (!reg || typeof reg.update !== 'function') { setStatus('updateUnavailable'); return 'unavailable'; }
    setStatus('updateCheck');
    const icon = btn ? btn.querySelector('svg') : null;
    if (icon) icon.classList.add('spin-icon');
    if (btn) btn.disabled = true;
    let found = false;
    const onFound = () => { found = true; };
    if (typeof reg.addEventListener === 'function') reg.addEventListener('updatefound', onFound);
    try {
        if (reg.waiting) found = true;
        await reg.update();
        // updatefound fires asynchronously; give the new worker a short
        // grace window to appear before reporting "latest".
        await new Promise(r => setTimeout(r, 1500));
        if (found || reg.installing || reg.waiting) {
            setStatus('updateAvailable');
            return 'available';
        }
        setStatus('updateLatest');
        return 'latest';
    } catch (err) {
        if (DEBUG_MODE) console.warn('[PWA] update check failed:', err);
        setStatus('updateFail');
        return 'failed';
    } finally {
        if (icon) icon.classList.remove('spin-icon');
        if (btn) btn.disabled = false;
        if (typeof reg.removeEventListener === 'function') reg.removeEventListener('updatefound', onFound);
    }
}

// Show "New version available" banner
function showUpdateBanner() {
    // Don't show if already visible
    if (document.getElementById('update-banner')) return;

    const lang = document.documentElement.lang || 'en';
    const message = lang === 'ar' ? 'يتوفر إصدار جديد' : 'New version available';
    const btnText = lang === 'ar' ? 'تحديث' : 'Refresh';

    const banner = document.createElement('div');
    banner.id = 'update-banner';
    banner.className = 'fixed bottom-4 left-4 right-4 md:left-auto md:right-4 md:w-80 bg-indigo-600 text-white px-4 py-3 rounded-lg shadow-xl z-50 flex items-center justify-between gap-3 animate-slide-up';
    banner.innerHTML = `
        <div class="flex items-center gap-2">
            <svg class="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"></path>
            </svg>
            <span class="text-sm font-medium">${escapeHtml(message)}</span>
        </div>
        <button id="update-refresh-btn" class="px-3 py-1 bg-white text-indigo-600 text-sm font-bold rounded hover:bg-indigo-50 transition-colors flex-shrink-0">
            ${escapeHtml(btnText)}
        </button>
    `;
    document.body.appendChild(banner);

    document.getElementById('update-refresh-btn').addEventListener('click', () => {
        // v2.9.20 (#37): reload ONLY after controllerchange fires — the
        // old code reloaded on a 500ms timer regardless, so if the
        // SKIP_WAITING message was dropped the reload re-served the old
        // waiting worker and the banner looped forever. The
        // controllerchange listener (above) already reloads when the new
        // worker takes over. The fallback below RE-POSTS the message
        // instead of reloading blindly, and logs when there is no
        // waiting worker to tell.
        const postSkipWaiting = () => {
            if (!navigator.serviceWorker.controller) return false;
            return navigator.serviceWorker.ready.then(reg => {
                if (reg.waiting) {
                    reg.waiting.postMessage({ type: 'SKIP_WAITING' });
                    return true;
                }
                console.warn('[PWA] Refresh clicked but no waiting worker found — already up to date?');
                return false;
            });
        };
        postSkipWaiting();
        // If the new worker has not taken over after 3s, the message
        // was probably dropped — post it once more. Never reload here:
        // a reload before controllerchange just re-serves the old code.
        setTimeout(() => {
            if (!isReloading) postSkipWaiting();
        }, 3000);
    });
}

function initOfflineIndicator() {
    const badge = document.getElementById('offline-badge');
    if (!badge) return;

    const updateStatus = () => {
        if (navigator.onLine) {
            badge.classList.add('hidden');
            badge.classList.remove('flex');
        } else {
            badge.classList.remove('hidden');
            badge.classList.add('flex');
        }
    };

    // Initial check
    updateStatus();

    // Listen for online/offline events
    window.addEventListener('online', updateStatus);
    window.addEventListener('offline', updateStatus);
}

/* ================= ADAPTIVE HAPTIC FEEDBACK ================= */

/**
 * Adaptive Haptic Feedback Utility
 * Detects device capability and adjusts vibration patterns automatically
 * 
 * Usage: haptic('success') or haptic() for default light tap
 * Check support: haptic.isSupported
 */
const haptic = (() => {
    const isSupported = 'vibrate' in navigator;

    // v2.9.19 (F11): the "premium tier" detection is gone — ~40 lines of
    // UA regexes plus RAM/core guessing that rotted with every new phone
    // model and misclassified budget phones as premium. One short pattern
    // set is indistinguishable in practice.
    const patterns = {
        light: 10,
        medium: 30,
        heavy: 50,
        success: [30, 50, 30],
        error: [50, 100, 50, 100]
    };

    // Main haptic function
    const fn = (type = 'light') => {
        if (!isSupported) return;
        navigator.vibrate(patterns[type] || patterns.light);
    };

    // Expose properties
    fn.isSupported = isSupported;

    return fn;
})();

function ensureDropdownFocusStyles() {
    const triggers = ['#freq-trigger', '#theme-toggle', '#lang-toggle'];
    triggers.forEach(selector => {
        const el = document.querySelector(selector);
        if (el) {
            el.classList.add('focus-visible:outline-none', 'focus-visible:ring-2', 'focus-visible:ring-indigo-500', 'dark:focus-visible:ring-indigo-400');
            if (selector === '#freq-trigger') {
                el.classList.add('focus-visible:ring-offset-1', 'dark:focus-visible:ring-offset-gray-900', 'rounded-lg');
            } else {
                el.classList.add('focus-visible:ring-offset-2', 'dark:focus-visible:ring-offset-gray-900');
            }
        }
    });
}

let systemThemeListenerAttached = false;
function setupSystemThemeListener() {
    if (systemThemeListenerAttached) return;
    systemThemeListenerAttached = true;

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleSystemThemeChange = () => {
        const currentTheme = localStorage.getItem('theme') || 'system';
        if (currentTheme === 'system') {
            const lastRes = typeof AppState !== 'undefined' ? AppState.lastRes : null;
            applyTheme('system', lastRes);
            if (typeof updateThemeMenuState === 'function') {
                updateThemeMenuState('system');
            }
        }
    };

    if (typeof mediaQuery.addEventListener === 'function') {
        mediaQuery.addEventListener('change', handleSystemThemeChange);
    } else if (typeof mediaQuery.addListener === 'function') {
        mediaQuery.addListener(handleSystemThemeChange);
    }

    // Re-sync on app resume / window focus if system theme was changed in OS settings
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) handleSystemThemeChange();
    });
    window.addEventListener('focus', handleSystemThemeChange);
}

let orientationListenerAttached = false;
function setupOrientationListener() {
    if (orientationListenerAttached) return;
    orientationListenerAttached = true;

    const updateOrientation = () => {
        const screenIsLandscape = (screen.orientation && typeof screen.orientation.type === 'string')
            ? screen.orientation.type.startsWith('landscape')
            : false;
        const isLandscape = screenIsLandscape || window.matchMedia('(orientation: landscape)').matches || 
            (window.innerWidth > window.innerHeight && window.innerWidth >= 480);
        const orientation = isLandscape ? 'landscape' : 'portrait';
        document.documentElement.setAttribute('data-orientation', orientation);
        document.documentElement.classList.toggle('landscape', isLandscape);
        document.documentElement.classList.toggle('portrait', !isLandscape);

        // Redraw chart if active to adapt to new orientation canvas width
        if (typeof AppState !== 'undefined' && AppState.lastRes && AppState.lastRes.P) {
            drawChart(AppState.lastRes.P, AppState.lastRes.TI, document.documentElement.lang, false);
        }
    };

    updateOrientation();

    // Unlock runtime orientation lock if present
    if (screen.orientation && typeof screen.orientation.unlock === 'function') {
        try {
            screen.orientation.unlock().catch(() => {});
        } catch (_) {}
    }

    if (screen.orientation && typeof screen.orientation.addEventListener === 'function') {
        screen.orientation.addEventListener('change', updateOrientation);
    }

    const orientationQuery = window.matchMedia('(orientation: landscape)');
    if (typeof orientationQuery.addEventListener === 'function') {
        orientationQuery.addEventListener('change', updateOrientation);
    } else if (typeof orientationQuery.addListener === 'function') {
        orientationQuery.addListener(updateOrientation);
    }

    window.addEventListener('orientationchange', () => {
        setTimeout(updateOrientation, 50);
        setTimeout(updateOrientation, 250);
    }, { passive: true });

    let resizeTimer = null;
    window.addEventListener('resize', () => {
        if (resizeTimer) clearTimeout(resizeTimer);
        resizeTimer = setTimeout(updateOrientation, 100);
    }, { passive: true });
}

function initTheme(lastRes) {
    const savedTheme = localStorage.getItem('theme') || 'system';
    applyTheme(savedTheme, lastRes);
    ensureDropdownFocusStyles();
    setupSystemThemeListener();
    setupOrientationListener();
}

function applyTheme(themeMode, lastRes, skipChart = false, skipMetaTheme = false) {
    const isSystemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const shouldBeDark = themeMode === 'dark' || (themeMode === 'system' && isSystemDark);

    document.documentElement.setAttribute('data-theme', themeMode);

    if (shouldBeDark) {
        document.documentElement.classList.add('dark');
        if (!skipMetaTheme) {
            document.getElementById('meta-theme-color')?.setAttribute('content', '#020617');
        }
    } else {
        document.documentElement.classList.remove('dark');
        if (!skipMetaTheme) {
            document.getElementById('meta-theme-color')?.setAttribute('content', '#f9fafb');
        }
    }

    if (!skipChart && lastRes && lastRes.P) {
        drawChart(lastRes.P, lastRes.TI, document.documentElement.lang, false);
    }
}

/**
 * Updates all UI text elements based on selected language
 * @param {string} lang - Language code ('en' or 'ar')
 */
function updateLangUI(lang) {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.title = t(lang, 'appTitle');

    document.querySelectorAll('[data-lang-key]').forEach(e => {
        if (e.dataset.langKey === 'iosMsg') {
            // v2.9.21 (#41): iosMsg is a real key now, with a {icon}
            // placeholder for the share glyph.
            // v2.9.31: the real iOS Share glyph (SF Symbol square.and.arrow.up).
            const shareIcon = `<svg class="w-5 h-5 inline text-blue-400 mx-1" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16.5v-13" /><path d="M8 7.5 12 3.5l4 4" /><rect x="4.5" y="10" width="15" height="10.5" rx="2.5" /></svg>`;
            e.innerHTML = t(lang, 'iosMsg').replace('{icon}', shareIcon);
        }
        else if (e.dataset.langKey === 'scheduleButton') {
            // Use correct key based on whether schedule is currently visible
            const schedCont = document.getElementById('schedule-container');
            const isShowing = schedCont && schedCont.dataset.open === '1';
            e.textContent = t(lang, isShowing ? 'scheduleButtonHide' : 'scheduleButton');
        }
        else {
            e.textContent = t(lang, e.dataset.langKey);
        }
    });

    // v2.9.6: placeholders with data-lang-placeholder (e.g. the i-Score
    // search box) were never translated, so they stayed Arabic in EN mode.
    document.querySelectorAll('[data-lang-placeholder]').forEach(e => {
        e.placeholder = t(lang, e.dataset.langPlaceholder);
    });

    const inputIds = ['loan-amount', 'interest-rate', 'loan-period', 'monthly-installment', 'early-settlement-fee', 'admin-fees', 'stamp-rate', 'td-rate', 'td-amount', 'td2-rate', 'ss-loan-rate', 'ss-loan-period', 'ss-admin-fees', 'ss-stamp-rate'];
    inputIds.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            const isReadOnly = el.hasAttribute('readonly');
            // v2.9.21 (#39): inputs carrying an example placeholder keep
            // it (19.0 / 21.0 / 36 / 1 / 0.2) instead of the generic text.
            if (!isReadOnly && el.hasAttribute('data-example-placeholder')) return;
            // Round 14 (#1): readonly fields keep '' — the floating
            // label names the installment field, no "Result" text inside.
            el.placeholder = isReadOnly ? ' ' : t(lang, 'inputPlaceholder');
        }
    });

    const startDateDisplay = document.getElementById('start-date-display');
    const firstInstDateDisplay = document.getElementById('first-inst-date-display');
    if (startDateDisplay) startDateDisplay.placeholder = "DD/MM/YYYY";
    if (firstInstDateDisplay) firstInstDateDisplay.placeholder = "DD/MM/YYYY";

    const installSpan = document.getElementById('install-button')?.querySelector('span');
    if (installSpan) installSpan.textContent = t(lang, 'installApp');

    // Tooltips for existing elements
    document.querySelectorAll('[data-lang-title]').forEach(e => {
        const key = e.dataset.langTitle;
        if (e.hasAttribute('data-col-index')) {
            const idx = e.dataset.colIndex;
            e.title = `${t(lang, key)} (${t(lang, 'collateralItemLabel')} ${idx})`;
        } else {
            e.title = t(lang, key);
        }
    });

    document.querySelectorAll('[data-lang-aria-label]').forEach(e => {
        const key = e.dataset.langAriaLabel;
        if (e.hasAttribute('data-col-index')) {
            const idx = e.dataset.colIndex;
            e.setAttribute('aria-label', `${t(lang, key)} (${t(lang, 'collateralItemLabel')} ${idx})`);
        } else {
            e.setAttribute('aria-label', t(lang, key));
        }
    });

    // Tooltips for new Radio Buttons
    document.querySelectorAll('input[type="radio"][name="calc-target"]').forEach(radio => {
        radio.title = t(lang, 'calcField');
    });

    // Info icon tooltips (js/tooltip.js reads data-tooltip and live-updates if visible)
    document.querySelectorAll('[data-lang-tooltip]').forEach(el => {
        const key = el.dataset.langTooltip;
        el.dataset.tooltip = t(lang, key);
        if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
        if (!el.hasAttribute('role')) el.setAttribute('role', 'button');
    });

    // Dispatch event so other components can apply dynamic text formatting (e.g. adding (Months)/(Quarters))
    window.dispatchEvent(new CustomEvent('languageUpdated', { detail: { lang } }));
}

/**
 * Shows a toast notification message
 * @param {string} message - Message to display
 * @param {string} [type='normal'] - Toast type ('normal', 'error', 'success', 'info' or 'warning')
 */
function showToast(message, type = 'normal') {
    const msgBox = document.getElementById('message-box');
    if (!msgBox) return;

    if (toastTimer) {
        clearTimeout(toastTimer);
        toastTimer = null;
    }

    // v2.9.18 (#27): a pending hide from the previous toast must not
    // kill this fresh one.
    if (toastHideTimer) {
        clearTimeout(toastHideTimer);
        toastHideTimer = null;
    }

    msgBox.textContent = message;

    // v2.9.50 (Phase 8, F9): colours come ONLY from the .toast-* classes
    // (app.css) — the inline backgroundColor/borderColor branches that
    // duplicated them are gone, as is the duplicate zIndex (z-[100] in
    // baseClasses below already sets it) and the inline color (the class
    // rules and text-white already set #ffffff). The class rules carry the
    // same values in both themes, including the dark 'normal' pair.

    const baseClasses = 'fixed top-24 left-0 right-0 mx-auto w-fit max-w-[90vw] z-[100] px-6 py-3 rounded-lg text-white font-medium shadow-2xl text-sm text-center transition duration-300 ease-out transform';

    let colorClasses;
    if (type === 'error') {
        colorClasses = 'toast-error border-2 font-bold';
    } else if (type === 'success') {
        colorClasses = 'toast-success border';
    } else if (type === 'info') {
        colorClasses = 'toast-info border';
    } else if (type === 'warning') {
        // v2.9.52 (F3, warn-only): the stale-export warning is amber —
        // distinct from info blue, success green and error red.
        colorClasses = 'toast-warning border';
    } else {
        colorClasses = 'toast-normal border border-gray-700 dark:border-gray-600';
    }

    // Start state: hidden above, fully transparent
    msgBox.className = `${baseClasses} ${colorClasses} opacity-0 -translate-y-3`;
    msgBox.classList.remove('hidden');

    // Round 2 (#7): no padding compensation — the toast is fixed and
    // viewport-centred, and scrollbar-gutter: stable keeps the gutter
    // reserved while a modal locks the scroll, so it cannot shift.
    msgBox.style.paddingRight = '';
    msgBox.style.paddingLeft = '';

    void msgBox.offsetWidth; // Force reflow

    // End state: in position, fully visible
    msgBox.classList.remove('opacity-0', '-translate-y-3');
    msgBox.classList.add('opacity-100', 'translate-y-0');

    toastTimer = setTimeout(() => {
        hideToast();
    }, 4000);
}

/**
 * Hides the toast notification immediately
 */
function hideToast() {
    const msgBox = document.getElementById('message-box');
    if (!msgBox) return;

    if (toastTimer) {
        clearTimeout(toastTimer);
        toastTimer = null;
    }

    msgBox.classList.remove('opacity-100', 'translate-y-0');
    msgBox.classList.add('opacity-0', '-translate-y-3');

    // v2.9.18 (#27): track the hide timer so a fresh showToast can
    // cancel it (see above).
    if (toastHideTimer) clearTimeout(toastHideTimer);
    toastHideTimer = setTimeout(() => {
        toastHideTimer = null;
        msgBox.classList.add('hidden');
    }, 300);
}

// Helper to dismiss all stamp tooltips
/**
 * v2.9.28 (§8b): the one way to show/hide a results panel (early
 * settlement + self-sufficient). Two modes, because the panels were built
 * differently: 'classes' toggles opacity-0/max-h-0 vs opacity-100 +
 * measured maxHeight; 'inline' toggles the opacity classes + inline
 * style.maxHeight (measured, default '1000px' fallback). Round 2 (#15):
 * both modes size to the content's scrollHeight — the old classes cap of
 * max-h-96 (384px) clipped the tall ES results, and the inline 1000px
 * was a guess. When the panel is hidden inside a closed tab its
 * scrollHeight reads 0, so the fixed fallback is used and the caller
 * re-fits on tab switch (refreshEsTab re-runs the ES update).
 */
function setPanelVisible(el, visible, opts = {}) {
    if (!el) return;
    if (opts.mode === 'inline') {
        if (visible) {
            el.classList.remove('opacity-0');
            el.classList.add('opacity-100');
            el.style.maxHeight = (el.scrollHeight > 0 ? el.scrollHeight + 'px' : (opts.showHeight || '1000px'));
        } else {
            el.classList.add('opacity-0');
            el.classList.remove('opacity-100');
            el.style.maxHeight = '0';
        }
        return;
    }
    if (visible) {
        el.classList.remove('opacity-0', 'max-h-0', 'hidden', 'max-h-96');
        el.classList.add('opacity-100');
        el.style.maxHeight = el.scrollHeight > 0 ? el.scrollHeight + 'px' : '1000px';
    } else {
        el.classList.add('opacity-0', 'max-h-0');
        el.classList.remove('opacity-100', 'max-h-96', 'hidden');
        el.style.maxHeight = '0';
    }
}

function dismissStampTooltips() {
    const tooltips = document.querySelectorAll('.stamp-tooltip');
    tooltips.forEach(tooltip => {
        tooltip.style.opacity = '0';
        tooltip.style.transform = tooltip.style.transform.replace('scale(1)', 'scale(0.8)');
        setTimeout(() => tooltip.remove(), 200);
    });
}

// Add global listeners for tooltip dismissal
window.addEventListener('scroll', dismissStampTooltips, { capture: true, passive: true });
window.addEventListener('touchstart', (e) => {
    if (!e.target.closest('.stamp-row')) dismissStampTooltips();
}, { passive: true });
window.addEventListener('wheel', dismissStampTooltips, { passive: true });



function escapeHtml(str) {
    if (str == null) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// Note: renderHistoryList and HistoryManager are maintained in js/history.js

// Round 10 (#7): schedule open/close timers, so a state change can
// cancel the previous animation's leftovers instead of letting a
// stale timeout undo the new state.
let _schedShowTimer = null;
let _schedCloseTimer = null;

function showScheduleUI(scheduleData, language, autoOpen, isAdvanced = false) {
    const schedBody = document.getElementById('schedule-body');
    const schedCont = document.getElementById('schedule-container');
    const schedHead = document.querySelector('#schedule-container thead tr');
    if (!schedBody || !schedCont) return;

    // Check if any rows have stamps
    const hasAnyStamps = scheduleData.some(r => r.hasStamp && r.stamp > 0);

    // Dynamically add/remove stamp column header
    const existingStampHeader = schedHead?.querySelector('[data-stamp-col]');
    if (hasAnyStamps && !existingStampHeader && schedHead) {
        // Insert stamp header after Date column (2nd column)
        const dateCol = schedHead.children[1];
        if (dateCol) {
            const stampHeader = document.createElement('th');
            stampHeader.setAttribute('scope', 'col');
            stampHeader.setAttribute('data-lang-key', 'colStamp');
            stampHeader.setAttribute('data-stamp-col', 'true');
            stampHeader.className = 'hidden sm:table-cell py-3 text-right text-xs font-bold uppercase tracking-wider text-purple-700 dark:text-purple-400 whitespace-nowrap';
            stampHeader.textContent = t(language, 'colStamp');
            dateCol.after(stampHeader);
        }
    } else if (!hasAnyStamps && existingStampHeader) {
        existingStampHeader.remove();
    } else if (hasAnyStamps && existingStampHeader) {
        // Update translation if language changed
        existingStampHeader.textContent = t(language, 'colStamp');
    }

    const rows = [];
    const len = scheduleData.length;

    for (let i = 0; i < len; i++) {
        const r = scheduleData[i];
        const locale = language === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US';

        // Show full date (DD/MM/YYYY) in advanced mode, otherwise just month/year
        let dateStr;
        if (isAdvanced) {
            dateStr = formatDisplayDate(r.rawDate);
        } else {
            dateStr = r.rawDate.toLocaleDateString(locale, { month: language === 'ar' ? 'long' : 'short', year: 'numeric' });
        }

        // Row styling
        let rowClass = 'hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors';
        let dataAttr = '';

        // Generate stamp cell content (only if stamps exist in schedule)
        const hasStampThisRow = r.hasStamp && r.stamp > 0;
        let stampCell = '';
        if (hasAnyStamps) {
            if (hasStampThisRow) {
                stampCell = `<td class="hidden sm:table-cell py-2 text-right font-medium text-purple-600 dark:text-purple-400 text-xs">${fmt(r.stamp)}</td>`;
                rowClass = 'stamp-row cursor-pointer';
                dataAttr = `data-stamp="${fmt(r.stamp)}"`;
            } else {
                stampCell = `<td class="hidden sm:table-cell py-2 text-right text-gray-300 dark:text-gray-600 text-xs">-</td>`;
            }
        }

        rows.push(`
        <tr class="${rowClass}" ${dataAttr}>
            <td class="py-2 text-center text-gray-500 dark:text-gray-400 whitespace-nowrap">${r.m}</td>
            <td class="py-2 text-right text-gray-500 dark:text-gray-400 whitespace-nowrap" dir="ltr">${dateStr}</td>
            ${stampCell}
            <td class="hidden sm:table-cell py-2 text-right font-medium text-gray-900 dark:text-gray-100 whitespace-nowrap">${fmt(r.bal)}</td>
            <td class="py-2 text-right text-gray-500 dark:text-gray-400 whitespace-nowrap">${fmt(r.int)}</td>
            <td class="py-2 text-right text-gray-500 dark:text-gray-400 whitespace-nowrap">${fmt(r.prin)}</td>
            <td class="py-2 text-right font-medium text-gray-900 dark:text-gray-100 whitespace-nowrap ltr:pr-2 sm:ltr:pr-4 rtl:pl-2 sm:rtl:pl-4">${fmt(r.rem)}</td>
        </tr>`);
    }

    // Cancel any previous pending chunk rendering
    if (schedBody._chunkRaf) {
        cancelAnimationFrame(schedBody._chunkRaf);
        schedBody._chunkRaf = null;
    }

    const CHUNK_SIZE = 40;
    if (rows.length <= CHUNK_SIZE) {
        schedBody.innerHTML = rows.join('');
        schedBody._flushChunking = null;
    } else {
        // Fast synchronous initial chunk for immediate paint without main-thread blocking (INP optimization)
        schedBody.innerHTML = rows.slice(0, CHUNK_SIZE).join('');
        let currentIdx = CHUNK_SIZE;

        const appendNextChunk = () => {
            if (currentIdx >= rows.length) {
                schedBody._chunkRaf = null;
                schedBody._flushChunking = null;
                return;
            }
            const chunkEnd = Math.min(currentIdx + CHUNK_SIZE, rows.length);
            const chunkHtml = rows.slice(currentIdx, chunkEnd).join('');
            schedBody.insertAdjacentHTML('beforeend', chunkHtml);
            currentIdx = chunkEnd;

            if (currentIdx < rows.length) {
                schedBody._chunkRaf = requestAnimationFrame(appendNextChunk);
            } else {
                schedBody._chunkRaf = null;
                schedBody._flushChunking = null;
            }
        };

        // Flush remaining rows synchronously (e.g. before PDF/print export)
        schedBody._flushChunking = () => {
            if (schedBody._chunkRaf) {
                cancelAnimationFrame(schedBody._chunkRaf);
                schedBody._chunkRaf = null;
            }
            if (currentIdx < rows.length) {
                const remainingHtml = rows.slice(currentIdx).join('');
                schedBody.insertAdjacentHTML('beforeend', remainingHtml);
                currentIdx = rows.length;
            }
            schedBody._flushChunking = null;
        };

        schedBody._chunkRaf = requestAnimationFrame(appendNextChunk);
    }

    // Delegated click handler for stamp rows (mobile tooltip - only when stamp column is hidden)
    if (!schedBody._stampListenerAttached) {
        schedBody._stampListenerAttached = true;
        schedBody.addEventListener('click', function (e) {
            const row = e.target.closest('tr[data-stamp]');
            if (!row || !schedBody.contains(row)) return;

            // Only show tooltip on mobile portrait when stamp column is hidden
            if (window.matchMedia('(min-width: 640px)').matches || window.matchMedia('(orientation: landscape)').matches || document.documentElement.getAttribute('data-orientation') === 'landscape') {
                return;
            }

            // Remove any existing tooltip
            const existingTooltip = document.querySelector('.stamp-tooltip');
            if (existingTooltip) existingTooltip.remove();

            // Get stamp value
            const stampValue = row.dataset.stamp;
            const currentLang = document.documentElement.lang || 'en';
            const stampLabel = t(currentLang, 'colStamp');

            // Get row position
            const rect = row.getBoundingClientRect();

            // Create tooltip safely without innerHTML
            const tooltip = document.createElement('div');
            tooltip.className = 'stamp-tooltip';
            const labelSpan = document.createElement('span');
            labelSpan.style.opacity = '0.8';
            labelSpan.textContent = stampLabel + ': ';
            const valSpan = document.createElement('span');
            valSpan.style.fontWeight = 'bold';
            valSpan.textContent = stampValue || '';
            tooltip.appendChild(labelSpan);
            tooltip.appendChild(valSpan);

            // Position the tooltip dynamically, clamped to the viewport
            // (v2.9.23, #54). The old code centred it on the cell with
            // no clamping, so near the left/right edge or the top of the
            // screen the bubble overflowed — the failure mode tooltip.js
            // was written to fix. Flip below the cell when there is no
            // room above.
            document.body.appendChild(tooltip);
            const tw = tooltip.offsetWidth || 0;
            const th = tooltip.offsetHeight || 0;
            let tipLeft = rect.left + rect.width / 2;
            tipLeft = Math.max(8 + tw / 2, Math.min(window.innerWidth - 8 - tw / 2, tipLeft));
            let tipTop = rect.top - 8;
            let flipBelow = false;
            if (tipTop - th < 8) { tipTop = rect.bottom + 8; flipBelow = true; }
            tooltip.style.left = `${tipLeft}px`;
            tooltip.style.top = `${tipTop}px`;
            tooltip.classList.toggle('stamp-tooltip-below', flipBelow);

            // Add arrow pointer
            const arrow = document.createElement('div');
            arrow.className = 'stamp-tooltip-arrow';
            tooltip.appendChild(arrow);

            // Trigger animation
            requestAnimationFrame(() => {
                tooltip.classList.add('show');
            });

            // Haptic feedback
            haptic('light');

            // Auto-remove after 2s
            setTimeout(() => {
                tooltip.classList.remove('show');
                setTimeout(() => tooltip.remove(), 200);
            }, 2000);
        });
    }

    if (autoOpen) {
        // Round 10 (#7): explicit synchronous open state — the toggle
        // and the button label read dataset.open, never the hidden
        // class (which only lands at the end of the close animation,
        // so the label used to lie mid-collapse).
        schedCont.dataset.open = '1';
        if (_schedCloseTimer) { clearTimeout(_schedCloseTimer); _schedCloseTimer = null; }
        schedCont.classList.remove('hidden');
        // Initial state before animation
        schedCont.style.maxHeight = '0px';
        schedCont.style.opacity = '0';
        schedCont.style.transform = 'translateY(-8px)';
        schedCont.style.transition = 'max-height 0.35s ease-out, opacity 0.3s ease-out, transform 0.3s ease-out';
        void schedCont.offsetHeight; // Force reflow

        // Animate to full content height
        requestAnimationFrame(() => {
            const targetHeight = Math.max(schedCont.scrollHeight, 350);
            schedCont.style.maxHeight = (targetHeight + 80) + 'px';
            schedCont.style.opacity = '1';
            schedCont.style.transform = 'translateY(0)';
            schedCont.classList.remove('opacity-0');
            schedCont.classList.add('opacity-100');
        });
        
        _schedShowTimer = setTimeout(() => {
            _schedShowTimer = null;
            schedCont.style.maxHeight = 'none'; // Allow dynamic resizing
            schedCont.style.transition = ''; // Clean up inline transition
        }, 420);

        // Auto-scroll smoothly to schedule table
        setTimeout(() => {
            schedCont.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 120);

        // Update button to "Hide Schedule" state using dedicated high-contrast classes
        const schedBtn = document.getElementById('schedule-button');
        if (schedBtn) {
            const label = schedBtn.querySelector('[data-lang-key]');
            if (label) label.textContent = t(language, 'scheduleButtonHide');
            schedBtn.classList.remove('schedule-btn-inactive', 'bg-cyan-600', 'hover:bg-cyan-700', 'text-white');
            schedBtn.classList.add('schedule-btn-active');
        }

        // Register with BackHandler for Android back button support
        BackHandler.push('schedule-container', () => {
            closeScheduleUI();
        });
    }
}

function closeScheduleUI() {
    const schedCont = document.getElementById('schedule-container');
    // Round 10 (#7): see showScheduleUI — state is explicit and
    // synchronous; a second close during the collapse is a no-op.
    if (!schedCont || schedCont.dataset.open !== '1') return;
    schedCont.dataset.open = '0';
    if (_schedShowTimer) { clearTimeout(_schedShowTimer); _schedShowTimer = null; }

    if (document.activeElement && document.activeElement.tagName === 'INPUT') {
        document.activeElement.blur();
    }

    // Set starting height for smooth collapse
    schedCont.style.maxHeight = schedCont.scrollHeight + 'px';
    schedCont.style.opacity = '1';
    schedCont.style.transform = 'translateY(0)';
    schedCont.style.transition = 'max-height 0.3s ease-out, opacity 0.25s ease-out, transform 0.25s ease-out';
    void schedCont.offsetHeight; // Force reflow

    // Clean up after animation completes
    const onEnd = (e) => {
        // A child's transitionend bubbles up — only the container's
        // own collapse ends the close.
        if (e && e.target !== schedCont) return;
        if (_schedCloseTimer) { clearTimeout(_schedCloseTimer); _schedCloseTimer = null; }
        schedCont.removeEventListener('transitionend', onEnd);
        schedCont.classList.add('hidden');
        schedCont.style.maxHeight = '';
        schedCont.style.opacity = '';
        schedCont.style.transform = '';
        schedCont.style.transition = '';
    };
    schedCont.addEventListener('transitionend', onEnd);

    // Fallback timeout in case transitionend doesn't fire
    _schedCloseTimer = setTimeout(() => {
        _schedCloseTimer = null;
        if (!schedCont.classList.contains('hidden')) {
            onEnd();
        }
    }, 400);

    requestAnimationFrame(() => {
        schedCont.style.maxHeight = '0px';
        schedCont.style.opacity = '0';
        schedCont.style.transform = 'translateY(-8px)';
        schedCont.classList.remove('opacity-100');
        schedCont.classList.add('opacity-0');
    });

    // Reset schedule button to "Show Schedule" state
    const schedBtn = document.getElementById('schedule-button');
    if (schedBtn) {
        const lang = document.documentElement.lang || 'en';
        const label = schedBtn.querySelector('[data-lang-key]');
        if (label) label.textContent = t(lang, 'scheduleButton');
        schedBtn.classList.remove('schedule-btn-active', 'bg-cyan-100', 'dark:bg-cyan-900/30', 'text-cyan-700', 'dark:text-cyan-300', 'border', 'border-cyan-300', 'dark:border-cyan-700', 'hover:bg-cyan-200', 'dark:hover:bg-cyan-900/50');
        schedBtn.classList.add('schedule-btn-inactive');
    }

    // Unregister from BackHandler
    BackHandler.pop('schedule-container');
}


// v2.9.50 (Phase 8): the M3 switch thumbs are byte-identical in all three
// switches, so they live once in <template id="tpl-m3-switch-thumb"> and
// are cloned in at load. Runs at script execution (deferred — the DOM is
// parsed); the thumb circle itself is CSS, so the switch renders even
// before the clone — only the tiny inner icons pop in.
(function fillSwitchThumbs() {
    const tpl = document.getElementById('tpl-m3-switch-thumb');
    if (!tpl) return;
    document.querySelectorAll('.m3-switch-thumb').forEach((thumb) => {
        if (thumb.childElementCount === 0) thumb.appendChild(tpl.content.cloneNode(true));
    });
})();

// Early localization pass: translates DOM immediately upon parsing rather than waiting for window.load
// This completely eliminates the Flash of Untranslated Content (FOUC) and blank text in Arabic layout
(function earlyLocalization() {
    const apply = () => {
        try {
            const savedLang = localStorage.getItem('language') || (navigator.language.startsWith('ar') ? 'ar' : 'en');
            updateLangUI(savedLang);
            if (document.body) {
                document.body.classList.add('lang-ready');
            }
        } catch (e) {
            console.warn('[EarlyLocalization] Failed to apply language early', e);
        }
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', apply, { once: true });
    } else {
        apply();
    }
})();
// --- Cross-file seam (Phase 2, v2.9.40): ui.js window.* exposures live
// here in one block at the end of the file. (ui.js has no single IIFE;
// the window.t fallback near the top stays where it is -- it is the
// load-bearing guard fallback, not a plain exposure.)
// v2.9.22 (Stage 7): expose the dev switch on window so the t()
// fallback can show a visible marker for a missing key in dev.
window.DEBUG_MODE = DEBUG_MODE;
// v2.9.18 (#25): `const haptic` is a global lexical binding, not a
// window property — but modals.js, pwa-install.js and iscore-directory.js
// all check `typeof window.haptic === 'function'`, so their haptics were
// silently dead. Expose it.
window.haptic = haptic;
window.setPanelVisible = setPanelVisible;
window.escapeHtml = escapeHtml;
// v2.10.3: PWA update seam — the About modal's manual check (wired in
// app.js) and tests reach the stored registration through here.
window.AppUpdate = {
    check: checkForAppUpdate,
    getRegistration: () => swRegistration
};


/* Round 17: fieldset/legend notch for floating labels. The fieldset
   overlays the field and draws its outline; the legend (same text as
   the label, invisible) opens a real gap in the top border where
   the floated label sits — no background patch, no gradient split.
   Dynamic rows (collaterals, SS certificates) are picked up by the
   observer; legend text follows the label across language switches. */
function applyFloatNotch(group) {
    if (!group || group.querySelector(':scope > .float-notch')) return;
    const label = group.querySelector(':scope > .float-label');
    if (!label) return;
    const fs = document.createElement('fieldset');
    fs.className = 'float-notch';
    fs.setAttribute('aria-hidden', 'true');
    const legend = document.createElement('legend');
    const span = document.createElement('span');
    span.textContent = (label.querySelector(':scope > span') || label).textContent.trim();
    legend.appendChild(span);
    fs.appendChild(legend);
    group.insertBefore(fs, group.firstChild);
    new MutationObserver(() => { span.textContent = (label.querySelector(':scope > span') || label).textContent.trim(); })
        .observe(label, { characterData: true, childList: true, subtree: true });
    // Round 37: when the calculated badge shows inside the label, the
    // legend gap must span label + badge, else the border runs behind
    // the badge. Width only — closed/open max-width still governs.
    const badge = label.querySelector('.calc-badge');
    if (badge) {
        const syncLegendWidth = () => {
            legend.style.width = badge.classList.contains('hidden') ? '' : (label.offsetWidth + 8) + 'px';
        };
        syncLegendWidth();
        if (typeof ResizeObserver !== 'undefined') new ResizeObserver(syncLegendWidth).observe(label);
        new MutationObserver(syncLegendWidth).observe(badge, { attributes: true, attributeFilter: ['class'] });
    }
}
function applyFloatNotches(root) {
    (root || document).querySelectorAll('.input-group.float-field').forEach(applyFloatNotch);
}
window.applyFloatNotches = applyFloatNotches;
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => applyFloatNotches());
} else {
    applyFloatNotches();
}
new MutationObserver((mutations) => {
    for (const m of mutations) {
        for (const node of m.addedNodes) {
            if (node.nodeType !== 1) continue;
            if (node.classList && node.classList.contains('float-field')) applyFloatNotch(node);
            else if (node.querySelectorAll) applyFloatNotches(node);
        }
    }
}).observe(document.documentElement, { childList: true, subtree: true });

/* Round 19: with the on-screen keyboard open the bottom tab bar
   gets out of the way (it rides up over the field otherwise). */
// Round 20: hide bottom tabs only while the keyboard is ACTUALLY
// open (visual viewport shrunk), not merely while a field has focus —
// closing the keyboard manually must bring the tabs back.
var maxInnerHeight = Math.max(window.innerHeight, window.screen ? window.screen.height : 0);
function syncKbOpen() {
    // interactive-widget=resizes-content shrinks the layout viewport
    // itself, so compare against the tallest height seen, not the
    // visual viewport (they shrink together and the tabs would ride
    // above the keyboard).
    if (window.innerHeight > maxInnerHeight) maxInnerHeight = window.innerHeight;
    var kb = maxInnerHeight - window.innerHeight > 150;
    document.documentElement.classList.toggle('kb-open', kb);
}
window.addEventListener('resize', syncKbOpen);
if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncKbOpen);
}
document.addEventListener('focusin', function () { setTimeout(syncKbOpen, 300); });
document.addEventListener('focusout', function () { setTimeout(syncKbOpen, 300); });
new MutationObserver(() => {
    if (typeof window.updateDbrAllowedHint === 'function') window.updateDbrAllowedHint();
}).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
