/**
 * js/pwa-install.js - PWA Installation & Banner Coordination
 * Manages beforeinstallprompt capture, floating install button,
 * About modal install button, and iOS Home Screen install guide.
 */

(function () {
    'use strict';

    let deferredPrompt = null;

    // Capture beforeinstallprompt IMMEDIATELY (before window.load)
    // so the event is never missed regardless of script timing.
    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredPrompt = e;
        const instBtn = document.getElementById('install-button');
        if (instBtn) instBtn.classList.remove('hidden');
    });

    /** Mark the app as installed and hide both install buttons */
    function markAppInstalled() {
        deferredPrompt = null;
        localStorage.setItem('pwaInstalled', '1');
        const instBtn = document.getElementById('install-button');
        const aboutInstBtn = document.getElementById('about-install-btn');
        if (instBtn) instBtn.classList.add('hidden');
        if (aboutInstBtn) aboutInstBtn.classList.add('hidden');
    }

    function setupInstallListeners(getLangFn) {
        // v2.9.23 (Stage 8): re-check display-mode: standalone on load
        // rather than trusting the pwaInstalled flag alone — uninstalling
        // the PWA never cleared the flag, so both install buttons stayed
        // hidden permanently after an uninstall.
        const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
        if (isStandalone) localStorage.setItem('pwaInstalled', '1');
        else if (localStorage.getItem('pwaInstalled') === '1' && !isStandalone) {
            // Not in standalone mode and no beforeinstallprompt seen —
            // the flag may be stale (uninstalled); clear it so the
            // install buttons can reappear.
            localStorage.removeItem('pwaInstalled');
        }
        // iPadOS 13+ reports as Macintosh, so the UA test missed iPads.
        const isIos = (/iPhone|iPad|iPod/.test(navigator.userAgent) && !window.MSStream) ||
            (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform));
        const wasInstalled = localStorage.getItem('pwaInstalled') === '1';

        // If beforeinstallprompt already fired before load, show the floating button now
        const instBtn = document.getElementById('install-button');
        if (instBtn && deferredPrompt) instBtn.classList.remove('hidden');

        // Floating install button click handler
        if (instBtn) {
            instBtn.addEventListener('click', async () => {
                window.haptic('medium');
                if (!deferredPrompt) return;
                deferredPrompt.prompt();
                const choice = await deferredPrompt.userChoice;
                // Only remember the install if the user accepted. Dismissing
                // must NOT set pwaInstalled, or the buttons hide forever.
                if (choice && choice.outcome === 'accepted') markAppInstalled();
                else deferredPrompt = null;
            });
        }

        // --- About modal install button ---
        // Show only if: not standalone AND not already installed AND not remembered as installed
        const aboutInstBtn = document.getElementById('about-install-btn');
        if (aboutInstBtn && !isStandalone && !wasInstalled) {
            aboutInstBtn.classList.remove('hidden');

            aboutInstBtn.addEventListener('click', async () => {
                window.haptic('medium');

                // 1. If we have a deferred prompt, use it directly
                if (deferredPrompt) {
                    deferredPrompt.prompt();
                    const choice = await deferredPrompt.userChoice;
                    if (choice && choice.outcome === 'accepted') markAppInstalled();
                    else deferredPrompt = null;
                    return;
                }

                // 2. iOS → show the iOS install instructions banner
                if (isIos) {
                    const iosMsg = document.getElementById('ios-install-message');
                    if (iosMsg) iosMsg.classList.remove('hidden');
                    // Close the about modal so the user can see the banner
                    const aboutModal = document.getElementById('about-modal');
                    if (aboutModal && !aboutModal.classList.contains('pointer-events-none')) {
                        // v2.9.23 (Stage 8): pass false explicitly — a
                        // bare toggle() would OPEN the modal if it
                        // were somehow already closed.
                        window.toggleModal(aboutModal, false);
                    }
                    return;
                }

                // 3. Other browsers → show manual hint toast
                const currentLang = typeof getLangFn === 'function' ? getLangFn() : (localStorage.getItem('language') || 'en');
                window.showToast(window.t(currentLang, 'installManualHint'));
            });
        }

        // --- iOS auto-banner ---
        // v2.9.23 (Stage 8): the banner had no dismissal persistence —
        // a user who closed it saw it again on every visit. A dismissal
        // flag is stored now.
        if (isIos && !isStandalone && localStorage.getItem('iosBannerDismissed') !== '1') {
            const iosMsg = document.getElementById('ios-install-message');
            if (iosMsg) iosMsg.classList.remove('hidden');
            const closeIos = document.getElementById('close-ios-msg');
            if (closeIos) {
                closeIos.addEventListener('click', () => {
                    window.haptic('light');
                    iosMsg.classList.add('hidden');
                    localStorage.setItem('iosBannerDismissed', '1');
                });
            }
        }

        // --- Safety net: hide install buttons on appinstalled / standalone change ---
        window.addEventListener('appinstalled', () => markAppInstalled());

        window.matchMedia('(display-mode: standalone)').addEventListener('change', (e) => {
            if (e.matches) markAppInstalled();
        });
    }

    // Public API exposure
    window.setupInstallListeners = setupInstallListeners;
    window.markAppInstalled = markAppInstalled;
    window.PwaInstall = {
        setup: setupInstallListeners,
        markInstalled: markAppInstalled
    };
})();
