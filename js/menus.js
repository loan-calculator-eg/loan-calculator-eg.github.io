/**
 * js/menus.js - Theme & language menus (Phase 3a, v2.9.42)
 *
 * Moved verbatim from js/app.js (Menu Helpers + theme/language menu
 * listeners). Behaviour is identical; only the seam changed (see below).
 *
 * Seam: this file loads after ui.js and before app.js. It does no DOM
 * work at load time — setupThemeListeners / setupLanguageListeners are
 * called from app.js setupEventListeners() (through window.MenuManager)
 * after app.js has run. AppState access goes through window.LoanCalcApp
 * (defined in app.js's end block); appState() dereferences it lazily at
 * call time, never at load. applyTheme / hideToast / showToast / haptic /
 * t are bare globals from ui.js / translations.js, which load earlier.
 */

(function () { // IIFE — classic script, no modules (file:// CORS)

    // --- Menu state access (Phase 3a seam) ---
    const appState = () => window.LoanCalcApp.getState();

    // Menu open/close class sets (moved from js/app.js).
    const MENU_CLASSES = {
        VISIBLE: ['visible', 'opacity-100', 'scale-100', 'translate-y-0', 'pointer-events-auto'],
        HIDDEN: ['invisible', 'opacity-0', 'scale-95', '-translate-y-2', 'pointer-events-none']
    };

    // Overlay z-index for the theme crossfade fallback (mirrors
    // Z_INDEX.OVERLAY in js/app.js).
    const OVERLAY_Z_INDEX = 99999;

    // --- Menu Helpers ---
    function openMenu(menu) {
        if (!menu) return;
        menu.classList.remove(...MENU_CLASSES.HIDDEN);
        menu.classList.add(...MENU_CLASSES.VISIBLE);
        const trigger = menu.parentElement?.querySelector('[aria-haspopup]');
        if (trigger) trigger.setAttribute('aria-expanded', 'true');
    }

    function closeMenu(menu) {
        if (!menu) return;
        menu.classList.remove(...MENU_CLASSES.VISIBLE);
        menu.classList.add(...MENU_CLASSES.HIDDEN);
        const trigger = menu.parentElement?.querySelector('[aria-haspopup]');
        if (trigger) trigger.setAttribute('aria-expanded', 'false');
    }

    function isMenuOpen(menu) {
        return menu && !menu.classList.contains('invisible');
    }

    /**
     * Reusable W3C ARIA listbox & menu keyboard navigation helper
     */
    function setupDropdownKeyboardNav({
        triggerEl,
        menuEl,
        getOptions,
        isOpen,
        open,
        close,
        onSelect
    }) {
        if (!triggerEl || !menuEl) return;

        let activeIndex = -1;

        const clearActive = (opts) => {
            opts.forEach(opt => {
                opt.classList.remove('active-option');
                opt.tabIndex = -1;
            });
        };

        const setActive = (opts, index) => {
            if (opts.length === 0) return;
            clearActive(opts);
            if (index < 0) index = 0;
            if (index >= opts.length) index = opts.length - 1;
            activeIndex = index;
            const activeOpt = opts[activeIndex];
            if (activeOpt) {
                activeOpt.classList.add('active-option');
                activeOpt.tabIndex = 0;
                activeOpt.focus();
            }
        };

        const findMatchByChar = (opts, char, startIdx) => {
            const lower = char.toLowerCase();
            const len = opts.length;
            for (let i = 0; i < len; i++) {
                const idx = (startIdx + i) % len;
                const optText = opts[idx].textContent.trim().toLowerCase();
                if (optText.startsWith(lower)) {
                    return idx;
                }
            }
            return -1;
        };

        // Trigger keyboard navigation
        triggerEl.addEventListener('keydown', (e) => {
            const opts = getOptions();
            if (['ArrowDown', 'ArrowUp', 'Enter', ' ', 'Spacebar'].includes(e.key)) {
                e.preventDefault();
                if (!isOpen()) {
                    open();
                    let targetIdx = opts.findIndex(o => o.getAttribute('aria-selected') === 'true' || o.getAttribute('aria-checked') === 'true' || o.classList.contains('text-indigo-700') || o.classList.contains('dark:text-indigo-300'));
                    if (targetIdx === -1) targetIdx = 0;
                    if (e.key === 'ArrowUp') targetIdx = opts.length - 1;
                    setTimeout(() => setActive(opts, targetIdx), 50);
                } else {
                    close();
                }
            } else if (e.key === 'Escape' && isOpen()) {
                e.preventDefault();
                close();
                triggerEl.focus();
            } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== ' ') {
                if (!isOpen()) open();
                const match = findMatchByChar(opts, e.key, (activeIndex + 1) % opts.length);
                if (match !== -1) {
                    e.preventDefault();
                    setTimeout(() => setActive(opts, match), 50);
                }
            }
        });

        // Menu items keyboard navigation
        menuEl.addEventListener('keydown', (e) => {
            const opts = getOptions();
            if (opts.length === 0) return;

            if (e.key === 'ArrowDown') {
                e.preventDefault();
                const nextIdx = (activeIndex + 1) % opts.length;
                setActive(opts, nextIdx);
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                const prevIdx = (activeIndex - 1 + opts.length) % opts.length;
                setActive(opts, prevIdx);
            } else if (e.key === 'Home') {
                e.preventDefault();
                setActive(opts, 0);
            } else if (e.key === 'End') {
                e.preventDefault();
                setActive(opts, opts.length - 1);
            } else if (['Enter', ' ', 'Spacebar'].includes(e.key)) {
                e.preventDefault();
                if (activeIndex >= 0 && activeIndex < opts.length) {
                    const chosen = opts[activeIndex];
                    close();
                    triggerEl.focus();
                    if (onSelect) onSelect(chosen);
                    else chosen.click();
                }
            } else if (e.key === 'Escape') {
                e.preventDefault();
                close();
                triggerEl.focus();
            } else if (e.key === 'Tab') {
                close();
            } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== ' ') {
                const match = findMatchByChar(opts, e.key, (activeIndex + 1) % opts.length);
                if (match !== -1) {
                    e.preventDefault();
                    setActive(opts, match);
                }
            }
        });
    }

    // --- Theme & Language Menu Listeners ---

    function setupThemeListeners() {
        const themeBtn = document.getElementById('theme-toggle');
        const themeMenu = document.getElementById('theme-menu');
        const themeOptions = document.querySelectorAll('.theme-option');

        if (themeBtn && themeMenu) {
            themeBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                hideToast();
                haptic('light');

                // Close lang menu if open
                const langMenu = document.getElementById('lang-menu');
                if (isMenuOpen(langMenu)) closeMenu(langMenu);

                if (!isMenuOpen(themeMenu)) {
                    openMenu(themeMenu);
                    window.LoanCalcApp.updateThemeMenuState(appState().theme);
                } else {
                    closeMenu(themeMenu);
                }
            });

            document.addEventListener('click', (e) => {
                if (isMenuOpen(themeMenu) && !themeBtn.contains(e.target) && !themeMenu.contains(e.target)) {
                    closeMenu(themeMenu);
                }
            });
        }

        themeOptions.forEach(btn => {
            btn.addEventListener('click', (e) => {
                const newTheme = btn.dataset.themeValue;
                if (newTheme === appState().theme) {
                    closeMenu(themeMenu);
                    return;
                }

                const sysDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
                const isCurrentDark = appState().theme === 'dark' || (appState().theme === 'system' && sysDark);
                const isNewDark = newTheme === 'dark' || (newTheme === 'system' && sysDark);
                const isReverse = isCurrentDark && !isNewDark;

                const finalize = () => {
                    haptic('medium');
                    const label = t(appState().lang, appState().theme === 'system' ? 'themeSystem' : (appState().theme === 'dark' ? 'themeDark' : 'themeLight'));
                    showToast(label);
                };

                // Close the menu instantly before starting view transition (keeps it out of screenshots)
                themeMenu.style.transition = 'none';
                closeMenu(themeMenu);
                void themeMenu.offsetHeight;
                themeMenu.style.transition = '';

                if (!document.startViewTransition) {
                    // Crossfade fallback for Safari/iOS
                    const overlay = document.createElement('div');
                    const oldBg = isCurrentDark ? '#020617' : '#f9fafb';
                    overlay.style.cssText = `
                        position: fixed; inset: 0; z-index: ${OVERLAY_Z_INDEX};
                        pointer-events: none; background: ${oldBg};
                        opacity: 1; transition: opacity 0.3s ease-in-out;
                    `;
                    document.body.appendChild(overlay);
                    void overlay.offsetHeight;
                    appState().theme = newTheme;
                    localStorage.setItem('theme', appState().theme);
                    applyTheme(appState().theme, appState().lastRes, false);
                    window.LoanCalcApp.updateThemeMenuState(appState().theme);
                    requestAnimationFrame(() => {
                        overlay.style.opacity = '0';
                        overlay.addEventListener('transitionend', () => overlay.remove(), { once: true });
                    });
                    finalize();
                } else {
                    try {
                        const rect = themeBtn.getBoundingClientRect();
                        const x = rect.left + rect.width / 2;
                        const y = rect.top + rect.height / 2;
                        const endRadius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
                        const docEl = document.documentElement;

                        docEl.style.setProperty('--vt-x', `${x}px`);
                        docEl.style.setProperty('--vt-y', `${y}px`);
                        docEl.style.setProperty('--vt-radius', `${endRadius}px`);

                        docEl.classList.add('view-transition-active');

                        // Pass skipChart=true to avoid DOM churn during snapshot
                        // Pass skipMetaTheme=true to synchronize status bar with transition.ready
                        const transition = document.startViewTransition(() => {
                            appState().theme = newTheme;
                            localStorage.setItem('theme', appState().theme);
                            applyTheme(appState().theme, appState().lastRes, true, true);
                            window.LoanCalcApp.updateThemeMenuState(appState().theme);
                        });

                        const updateStatusColor = () => {
                            const metaColor = document.getElementById('meta-theme-color');
                            if (metaColor) {
                                metaColor.setAttribute('content', isNewDark ? '#020617' : '#f9fafb');
                            }
                        };

                        if (transition && transition.ready) {
                            transition.ready.then(updateStatusColor).catch(updateStatusColor);
                        } else {
                            updateStatusColor();
                        }

                        transition.finished.then(() => {
                            docEl.classList.remove('view-transition-active');
                            docEl.style.removeProperty('--vt-x');
                            docEl.style.removeProperty('--vt-y');
                            docEl.style.removeProperty('--vt-radius');
                            finalize();
                        });

                    } catch (err) {
                        appState().theme = newTheme;
                        localStorage.setItem('theme', appState().theme);
                        applyTheme(appState().theme, appState().lastRes, false);
                        window.LoanCalcApp.updateThemeMenuState(appState().theme);
                        finalize();
                    }
                }
            });
        });

        setupDropdownKeyboardNav({
            triggerEl: themeBtn,
            menuEl: themeMenu,
            getOptions: () => Array.from(document.querySelectorAll('.theme-option')),
            isOpen: () => isMenuOpen(themeMenu),
            open: () => {
                const langMenu = document.getElementById('lang-menu');
                if (isMenuOpen(langMenu)) closeMenu(langMenu);
                openMenu(themeMenu);
                window.LoanCalcApp.updateThemeMenuState(appState().theme);
            },
            close: () => closeMenu(themeMenu),
            onSelect: (btn) => btn.click()
        });
    }

    function setupLanguageListeners() {
        const langBtn = document.getElementById('lang-toggle');
        const langMenu = document.getElementById('lang-menu');
        const langOptions = document.querySelectorAll('.lang-option');

        if (langBtn && langMenu) {
            langBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                hideToast();
                haptic('light');

                // Close theme menu if open
                const themeMenu = document.getElementById('theme-menu');
                if (isMenuOpen(themeMenu)) closeMenu(themeMenu);

                if (!isMenuOpen(langMenu)) {
                    openMenu(langMenu);
                    window.LoanCalcApp.updateLangMenuState(appState().lang);
                } else {
                    closeMenu(langMenu);
                }
            });

            document.addEventListener('click', (e) => {
                if (isMenuOpen(langMenu) && !langBtn.contains(e.target) && !langMenu.contains(e.target)) {
                    closeMenu(langMenu);
                }
            });
        }

        langOptions.forEach(btn => {
            btn.addEventListener('click', () => {
                const newLang = btn.dataset.langValue;
                if (newLang === appState().lang) {
                    closeMenu(langMenu);
                    return;
                }
                haptic('medium');
                window.LoanCalcApp.setLang(newLang);
                window.LoanCalcApp.updateLangMenuState(newLang);
                closeMenu(langMenu);
            });
        });

        setupDropdownKeyboardNav({
            triggerEl: langBtn,
            menuEl: langMenu,
            getOptions: () => Array.from(document.querySelectorAll('.lang-option')),
            isOpen: () => isMenuOpen(langMenu),
            open: () => {
                const themeMenu = document.getElementById('theme-menu');
                if (isMenuOpen(themeMenu)) closeMenu(themeMenu);
                openMenu(langMenu);
                window.LoanCalcApp.updateLangMenuState(appState().lang);
            },
            close: () => closeMenu(langMenu),
            onSelect: (btn) => btn.click()
        });
    }

    // --- Cross-file seam (Phase 3a, v2.9.42): one exposures block. ---
    // app.js calls these through MenuManager (setupEventListeners, the
    // frequency-collapse path, and the Escape handler).
    window.MenuManager = {
        openMenu,
        closeMenu,
        isMenuOpen,
        setupDropdownKeyboardNav,
        setupThemeListeners,
        setupLanguageListeners
    };

})(); // End IIFE
