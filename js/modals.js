/**
 * js/modals.js - In-App Modal Dialogs, ScrollLock & BackHandler
 * Handles modal transitions, backdrop dismiss, swipe-to-close, and background scroll locking.
 */

(function () {
    'use strict';

    /* ================= SCROLL LOCK UTILITY ================= */
    /**
     * Utility to prevent background scrolling when modals or pickers are open
     * without causing layout shifts from the scrollbar disappearing.
     */
    const ScrollLock = (() => {
        let lockCount = 0;
        let savedScrollY = 0;

        function isAnyModalOrPickerOpen() {
            const openModals = document.querySelectorAll('.modal:not(.pointer-events-none)');
            if (openModals.length > 0) return true;

            const mobileBackdrop = document.getElementById('mobile-picker-backdrop');
            if (mobileBackdrop && !mobileBackdrop.classList.contains('pointer-events-none') && !mobileBackdrop.classList.contains('opacity-0')) {
                return true;
            }
            const desktopPopover = document.getElementById('desktop-calendar-popover');
            if (desktopPopover && !desktopPopover.classList.contains('hidden')) {
                return true;
            }
            if (typeof window !== 'undefined'  && window.isDatePickerOpen()) {
                return true;
            }
            return false;
        }

        function isMobileOrTouch() {
            return window.innerWidth < 768 || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
        }

        // v2.9.22 (Stage 7): one scrollbar-width computation, shared with
        // ui.js (showToast inherits the modal's scrollbar padding). It
        // was recomputed in three places and had already drifted once.
        function getScrollbarWidth() {
            if (isMobileOrTouch()) return 0;
            const supportsScrollbarGutter = typeof CSS !== 'undefined' && CSS.supports && CSS.supports('scrollbar-gutter', 'stable');
            if (supportsScrollbarGutter) return 0;
            return Math.max(0, window.innerWidth - document.documentElement.clientWidth);
        }
        window.getScrollbarWidth = getScrollbarWidth;
        window.isTouchOrMobile = isMobileOrTouch;

        function release() {
            const wasMobile = document.body.style.position === 'fixed';
            lockCount = 0;
            document.documentElement.classList.remove('scroll-lock');
            document.body.classList.remove('scroll-lock');

            if (wasMobile) {
                // Temporarily disable smooth scrolling so scroll restoration is completely instant and silent
                const docEl = document.documentElement;
                const prevBehavior = docEl.style.scrollBehavior;
                docEl.style.scrollBehavior = 'auto';

                // Restore body from fixed positioning and recover saved scroll position
                document.body.style.position = '';
                document.body.style.top = '';
                document.body.style.left = '';
                document.body.style.right = '';
                document.body.style.width = '';
                window.scrollTo({ top: savedScrollY, left: 0, behavior: 'instant' });

                // Re-apply original scrollBehavior in the next animation frame
                requestAnimationFrame(() => {
                    docEl.style.scrollBehavior = prevBehavior;
                });
            }

            ['paddingRight', 'paddingLeft'].forEach(prop => {
                document.body.style[prop] = '';
                const nav = document.querySelector('nav');
                if (nav) nav.style[prop] = '';
                const updateBanner = document.getElementById('update-banner');
                if (updateBanner) updateBanner.style[prop] = '';
                const messageBox = document.getElementById('message-box');
                if (messageBox) messageBox.style[prop] = '';
                const mobileBackdrop = document.getElementById('mobile-picker-backdrop');
                if (mobileBackdrop) mobileBackdrop.style[prop] = '';
            });
        }

        function enable() {
            lockCount++;
            if (lockCount > 1 && document.body.classList.contains('scroll-lock')) return; // Already locked

            const docEl = document.documentElement;

            if (isMobileOrTouch()) {
                // Mobile: use position: fixed on body to freeze scroll without losing scroll position.
                // overflow: hidden on <html> alone can cause the viewport to jump to the top on mobile.
                savedScrollY = window.scrollY || window.pageYOffset || 0;
                document.body.style.position = 'fixed';
                document.body.style.top = `-${savedScrollY}px`;
                document.body.style.left = '0';
                document.body.style.right = '0';
                document.body.style.width = '100%';
            } else {
                // Desktop: scrollbar-gutter: stable (via CSS media query) handles gutter preservation.
                // For older browsers without scrollbar-gutter support, manually compensate padding.
                const scrollbarWidth = getScrollbarWidth();

                if (scrollbarWidth > 0) {
                    // v2.9.19 (F8): in RTL the scrollbar is on the LEFT,
                    // so the compensation goes on paddingLeft — the old
                    // code always used paddingRight and shifted content
                    // the wrong way. (release() already clears both sides.)
                    const padProp = document.documentElement.dir === 'rtl' ? 'paddingLeft' : 'paddingRight';
                    const pad = `${scrollbarWidth}px`;
                    document.body.style[padProp] = pad;
                    const nav = document.querySelector('nav');
                    if (nav) nav.style[padProp] = pad;
                    const updateBanner = document.getElementById('update-banner');
                    if (updateBanner) updateBanner.style[padProp] = pad;
                    const messageBox = document.getElementById('message-box');
                    if (messageBox && !messageBox.classList.contains('hidden')) {
                        messageBox.style[padProp] = pad;
                    }
                }
            }
            docEl.classList.add('scroll-lock');
            document.body.classList.add('scroll-lock');
        }

        function disable() {
            lockCount = Math.max(0, lockCount - 1);

            // Ground truth check: if no modal or picker is actually open in the DOM, release unconditionally
            if (!isAnyModalOrPickerOpen()) {
                release();
                return;
            }

            if (lockCount > 0) return; // Still locked by other active components
            release();
        }

        function forceUnlock() {
            release();
        }

        return { enable, disable, forceUnlock, isAnyModalOrPickerOpen };
    })();

    /* ================= IN-APP MODAL HANDLER ================= */
    /**
     * Manages in-app overlay state, Android back gesture/button, and Escape key dismissal.
     * Uses the standard CloseWatcher API to intercept Android back gestures cleanly
     * without history mutations (pushState) and without triggering predictive back exit glitches.
     */
    const BackHandler = (() => {
        // Stack of currently open modal identifiers
        const modalStack = [];

        // Map of modal IDs to their close functions
        const closeHandlers = {};

        // Map of modal IDs to their active CloseWatcher instances
        const closeWatchers = {};

        function push(modalId, closeHandler) {
            if (modalStack.includes(modalId)) return; // Already tracked
            modalStack.push(modalId);
            closeHandlers[modalId] = closeHandler;

            // Register native CloseWatcher for Android back gesture and Esc key
            if (typeof window !== 'undefined' && 'CloseWatcher' in window) {
                try {
                    const watcher = new CloseWatcher();
                    watcher.onclose = () => {
                        delete closeWatchers[modalId];
                        const handler = closeHandlers[modalId];
                        if (typeof handler === 'function') {
                            handler();
                        }
                    };
                    closeWatchers[modalId] = watcher;
                } catch (err) {
                    console.warn('[BackHandler] Could not create CloseWatcher:', err);
                }
            }
        }

        function pop(modalId) {
            const index = modalStack.indexOf(modalId);
            if (index === -1) return; // Not tracked
            modalStack.splice(index, 1);
            delete closeHandlers[modalId];

            // Destroy active CloseWatcher if closed via UI (e.g. 'X' button or backdrop)
            if (closeWatchers[modalId]) {
                try {
                    closeWatchers[modalId].destroy();
                } catch (_) {}
                delete closeWatchers[modalId];
            }
        }

        function isOpen(modalId) {
            return modalStack.includes(modalId);
        }

        // v2.9.18 (#28): whether ANY modal is open. The focus restore in
        // toggleModal must not run while another modal is on top.
        function isAnyOpen() {
            return modalStack.length > 0;
        }

        function closeTopModal() {
            if (modalStack.length === 0) return false;
            const topId = modalStack[modalStack.length - 1];
            const handler = closeHandlers[topId];
            if (typeof handler === 'function') {
                handler();
                return true;
            }
            return false;
        }

        function init() {
            // Fallback Escape key listener for environments without CloseWatcher
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape' && !('CloseWatcher' in window)) {
                    if (closeTopModal()) {
                        e.stopPropagation();
                    }
                }
            });
        }

        return { push, pop, isOpen, isAnyOpen, closeTopModal, init };
    })();

    /* ================= SWIPE DISMISS & MODAL TOGGLING ================= */
    // v2.9.18 (#29): the swipe cleanup lives on the modal itself, not in
    // one global slot. The old single slot meant a second modal opened
    // on top got NO swipe handler (the first modal's was still active),
    // and closing the first removed the only handler.
    function attachModalSwipeDismiss(modal) {
        if (modal._swipeCleanup) return;

        const container = modal.querySelector('.modal-container');
        if (!container) return;
        // v2.9.6: resolve the real scroll area lazily. The old code grabbed
        // the first .overflow-y-auto at attach time; the i-Score modal's list
        // had no such class (it scrolls via .iscore-scroll-area), so the
        // guard fell back to the container itself — whose scrollTop is always
        // 0 — and every downward swipe dismissed the modal, even mid-list.
        // Dropdown menus also carry .overflow-y-auto, so they are skipped.
        const getScrollable = () => {
            const dedicated = container.querySelector('.iscore-scroll-area');
            if (dedicated) return dedicated;
            const candidates = container.querySelectorAll('.overflow-y-auto');
            for (const el of candidates) {
                if (!el.closest('[role="listbox"]')) return el;
            }
            return container;
        };

        let startY = 0;
        let startX = 0;
        let currentY = 0;
        let isTrackingSwipe = false;
        let isDragging = false;

        const onTouchStart = (e) => {
            if (e.touches.length !== 1) return;
            // Only trigger pull-down if at top of scroll
            if (getScrollable().scrollTop > 0) return;

            startY = e.touches[0].clientY;
            startX = e.touches[0].clientX;
            currentY = startY;
            isTrackingSwipe = true;
            isDragging = false;
            container.style.transition = 'none';
        };

        // v2.9.19 (F7): drag-follow, ported from the deleted ui.js
        // initSwipeToClose() — the sheet follows the finger while it is
        // pulled down, instead of only vanishing on release.
        const onTouchMove = (e) => {
            if (!isTrackingSwipe) return;
            if (window.innerWidth >= 768) return;
            const scrollable = getScrollable();
            if (scrollable && scrollable.scrollTop > 0 && !isDragging) return;

            currentY = e.touches[0].clientY;
            const currentX = e.touches[0].clientX;
            const diff = currentY - startY;
            const diffX = Math.abs(currentX - startX);

            if (diff > 10 && diff > diffX * 1.2 && (!scrollable || scrollable.scrollTop <= 0)) {
                if (e.cancelable) e.preventDefault();
                isDragging = true;
                container.style.transform = `translateY(${diff}px)`;
            }
        };

        const onTouchEnd = (e) => {
            if (!isTrackingSwipe) return;
            if (getScrollable().scrollTop > 0) {
                isTrackingSwipe = false;
                isDragging = false;
                container.style.transition = '';
                container.style.transform = '';
                return;
            }
            const endY = e.changedTouches[0]?.clientY || 0;
            const endX = e.changedTouches[0]?.clientX || 0;
            const deltaY = endY - startY;
            const deltaX = Math.abs(endX - startX);

            // If pulled downward at least 120px and mostly vertical
            if (deltaY > 120 && deltaY > deltaX * 1.5) {
                container.style.transition = 'transform 0.3s ease-out';
                container.style.transform = 'translateY(100%)';
                window.haptic('light');
                toggleModal(modal, false);
                setTimeout(() => {
                    container.style.transform = '';
                    container.style.transition = '';
                }, 300);
            } else {
                container.style.transition = 'transform 0.3s ease-out';
                container.style.transform = '';
            }
            isTrackingSwipe = false;
            isDragging = false;
        };

        container.addEventListener('touchstart', onTouchStart, { passive: true });
        container.addEventListener('touchmove', onTouchMove, { passive: false });
        container.addEventListener('touchend', onTouchEnd, { passive: true });

        modal._swipeCleanup = () => {
            container.removeEventListener('touchstart', onTouchStart);
            container.removeEventListener('touchmove', onTouchMove);
            container.removeEventListener('touchend', onTouchEnd);
            container.style.transform = '';
            container.style.transition = '';
            modal._swipeCleanup = null;
        };
    }

    function removeModalSwipeDismiss(modal) {
        if (modal && modal._swipeCleanup) {
            modal._swipeCleanup();
        }
    }

    // v2.9.23 (Stage 8): focus helpers — move focus into the modal on
    // open (first focusable element, preferring the close button) and
    // trap Tab inside it until close.
    // v2.9.28 (§9b): a[href], not a bare [href] — the <use href="#icon-…"/>
    // icons inside modals are not focusable links; a bare [href] matched
    // them, focusModal then tried to focus an SVG <use> and failed silently
    // inside its try/catch, so focus never moved into the modal.
    const FOCUSABLE_SEL = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    function focusableIn(modal) {
        return Array.from(modal.querySelectorAll(FOCUSABLE_SEL)).filter(el => {
            if (el.offsetParent === null && el.tagName !== 'BODY') return false;
            const cs = window.getComputedStyle ? window.getComputedStyle(el) : null;
            return !cs || (cs.visibility !== 'hidden' && cs.display !== 'none');
        });
    }
    function focusModal(modal) {
        const els = focusableIn(modal);
        // Prefer the close button (first in most modals), else the first
        // focusable element, else the container itself.
        const closeBtn = modal.querySelector('[data-close-modal], .modal-close, [aria-label="Close"]');
        const target = (closeBtn && els.includes(closeBtn)) ? closeBtn : (els[0] || null);
        if (target) {
            try { target.focus({ preventScroll: true }); } catch (_) {}
        } else {
            const container = modal.querySelector('.modal-container');
            if (container) {
                if (!container.hasAttribute('tabindex')) container.setAttribute('tabindex', '-1');
                try { container.focus({ preventScroll: true }); } catch (_) {}
            }
        }
    }
    function attachFocusTrap(modal) {
        if (modal._focusTrapHandler) return;
        const handler = (e) => {
            if (e.key !== 'Tab') return;
            const els = focusableIn(modal);
            if (!els.length) return;
            const first = els[0];
            const last = els[els.length - 1];
            if (e.shiftKey && document.activeElement === first) {
                e.preventDefault();
                last.focus({ preventScroll: true });
            } else if (!e.shiftKey && document.activeElement === last) {
                e.preventDefault();
                first.focus({ preventScroll: true });
            }
        };
        modal._focusTrapHandler = handler;
        modal.addEventListener('keydown', handler);
    }
    function removeFocusTrap(modal) {
        if (modal._focusTrapHandler) {
            modal.removeEventListener('keydown', modal._focusTrapHandler);
            modal._focusTrapHandler = null;
        }
    }

    function toggleModal(modal, forceOpen, options) {
        if (!modal) return;
        const currentlyClosed = modal.classList.contains('pointer-events-none');
        const isOpening = typeof forceOpen === 'boolean' ? forceOpen : currentlyClosed;

        // Idempotency check: don't re-execute if already in the target state
        if (isOpening && !currentlyClosed) return;
        if (!isOpening && currentlyClosed) return;

        // v2.9.50 (Phase 8): backdropClose — one shared backdrop-dismiss
        // handler instead of a hand-written click listener per modal.
        // Registered once, the first time the modal opens with the option;
        // toggleModal is idempotent, so a click on an already-closed modal
        // is a no-op. (The guide modal keeps its own handler: its dismiss
        // also runs a scroll fail-safe and the first-time tutorial.)
        if (options && options.backdropClose && !modal._backdropCloseHandler) {
            modal._backdropCloseHandler = (e) => {
                if (e.target === modal || (e.target.classList && e.target.classList.contains('modal-overlay'))) {
                    window.haptic('light');
                    toggleModal(modal, false);
                }
            };
            modal.addEventListener('click', modal._backdropCloseHandler);
        }

        const modalId = modal.id || 'unknown-modal';

        // Clear any pending close timer for this specific modal
        if (modal._closeTimer) {
            clearTimeout(modal._closeTimer);
            modal._closeTimer = null;
        }

        if (isOpening) {
            // Capture active trigger element for WCAG focus restoration on close
            modal._triggerEl = document.activeElement;

            // Clean up any visible tutorial tooltip when opening a modal
            const existingTooltip = document.querySelector('.tutorial-tooltip');
            if (existingTooltip) {
                if (existingTooltip._autoDismissTimer) clearTimeout(existingTooltip._autoDismissTimer);
                existingTooltip.remove();
            }

            // Enable scroll lock first so layout padding is established before modal enters
            ScrollLock.enable();

            modal.classList.toggle('pointer-events-none', false);

            const overlay = modal.querySelector('.modal-overlay');
            if (overlay) overlay.classList.toggle('opacity-0', false);

            const container = modal.querySelector('.modal-container');
            if (container) {
                container.classList.toggle('translate-y-full', false);
                container.classList.toggle('md:opacity-0', false);
                container.classList.toggle('md:scale-95', false);
            }

            attachModalSwipeDismiss(modal);

            // v2.9.23 (Stage 8): move focus INTO the modal on open and
            // trap Tab inside it until close. toggleModal restored focus
            // on close but never moved it in, so keyboard users could
            // Tab out of an open modal into the background page.
            focusModal(modal);
            attachFocusTrap(modal);

            // Register with in-memory BackHandler
            BackHandler.push(modalId, () => toggleModal(modal, false));
        } else {
            modal.classList.toggle('pointer-events-none', true);

            const overlay = modal.querySelector('.modal-overlay');
            if (overlay) overlay.classList.toggle('opacity-0', true);

            const container = modal.querySelector('.modal-container');
            if (container) {
                container.classList.toggle('translate-y-full', true);
                container.classList.toggle('md:opacity-0', true);
                container.classList.toggle('md:scale-95', true);
            }

            removeModalSwipeDismiss(modal);
            removeFocusTrap(modal);

            // Unregister from in-memory BackHandler immediately
            BackHandler.pop(modalId);

            const trigger = modal._triggerEl;
            modal._triggerEl = null;

            modal._closeTimer = setTimeout(() => {
                modal._closeTimer = null;
                ScrollLock.disable();
                // v2.9.18 (#28): restore focus only when no modal remains
                // open — otherwise the focus lands on the trigger behind
                // the modal still on top.
                if (BackHandler.isAnyOpen()) return;
                // Restore keyboard focus to launcher element without triggering scroll jump
                if (trigger && typeof trigger.focus === 'function' && document.contains(trigger)) {
                    try { trigger.focus({ preventScroll: true }); } catch (_) {}
                }
            }, 400);
        }
    }

    // v2.9.50 (Phase 8): modal shells — the overlay and the drag handle
    // are byte-identical in all four modals, so they live once in
    // <template>s (index.html) and are cloned in at load. Safe at load:
    // modals are hidden until opened, so there is no first-paint risk,
    // and toggleModal only queries the overlay/container at open/close.
    (function buildModalShells() {
        const overlayTpl = document.getElementById('tpl-modal-overlay');
        const dragTpl = document.getElementById('tpl-modal-drag-handle');
        if (!overlayTpl || !dragTpl) return;
        document.querySelectorAll('.modal').forEach((modal) => {
            if (!modal.querySelector('.modal-overlay')) {
                modal.insertBefore(overlayTpl.content.firstElementChild.cloneNode(true), modal.firstChild);
            }
            const container = modal.querySelector('.modal-container');
            if (container && !container.querySelector('.modal-drag-handle')) {
                container.insertBefore(dragTpl.content.firstElementChild.cloneNode(true), container.firstChild);
            }
        });
    })();

    // Public API exposure on window
    window.ScrollLock = ScrollLock;
    window.BackHandler = BackHandler;
    window.toggleModal = toggleModal;
    window.ModalManager = {
        toggle: toggleModal,
        scrollLock: ScrollLock,
        backHandler: BackHandler
    };
})();
