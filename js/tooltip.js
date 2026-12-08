// js/tooltip.js - Global, collision-aware tooltip engine
//
// WHY THIS EXISTS:
// Tooltips used to be CSS ::after pseudo-elements on each .info-icon, positioned
// with hard-coded offsets (left:0, right:-4.5rem, ...). A pseudo-element lives
// INSIDE its ancestors, so it got clipped by any card with overflow/rounded
// clipping, hidden under sibling stacking contexts, and pushed off-screen
// depending on where the icon happened to sit (LTR vs RTL, left vs right column).
//
// HOW THIS FIXES IT (for every [data-tooltip] element, current and future):
// 1. ONE tooltip element appended to <body> and promoted to the browser "top layer"
//    via the Popover API (fallback: position:fixed + max z-index). Nothing in the
//    page (overflow, transform, z-index) can clip or cover it.
// 2. Position is computed at show-time from the icon's real on-screen rect and
//    CLAMPED to the visible viewport (visualViewport aware, safe margins).
// 3. Auto-flips below the icon when there's not enough room above (incl. sticky nav).
// 4. The arrow follows the icon even when the bubble is shifted to stay on-screen.
// 5. Repositions on scroll / resize / pinch-zoom / keyboard, updates on language change.
//
// Usage: just put data-tooltip="text" on any element. No per-element classes needed.
(function () {
    'use strict';

    const SELECTOR = '[data-tooltip]';
    const VIEWPORT_MARGIN = 8;   // min distance from screen edges (px)
    const GAP = 8;               // distance between icon and bubble (px)
    const ARROW_INSET = 12;      // keep arrow away from bubble's rounded corners (px)
    const MAX_WIDTH = 280;       // preferred max bubble width (px)

    const supportsPopover = typeof HTMLElement !== 'undefined' &&
        Object.prototype.hasOwnProperty.call(HTMLElement.prototype, 'popover');

    let tipEl = null;
    let textEl = null;
    let anchor = null;      // element currently showing a tooltip
    let pinned = false;     // opened by click/tap (stays until dismissed)
    let rafId = 0;
    let attrObserver = null;

    const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));

    function ensureEl() {
        if (tipEl) return;
        tipEl = document.createElement('div');
        tipEl.id = 'app-tooltip';
        tipEl.className = 'app-tooltip';
        tipEl.setAttribute('role', 'tooltip');
        if (supportsPopover) tipEl.setAttribute('popover', 'manual');

        textEl = document.createElement('div');
        textEl.className = 'app-tooltip-text';

        const arrowEl = document.createElement('div');
        arrowEl.className = 'app-tooltip-arrow';

        tipEl.append(textEl, arrowEl);
        document.body.appendChild(tipEl);
    }

    // Bottom edge of any sticky/fixed header so we don't place the bubble under it
    // v2.9.28 (§5.1): the nav element and its sticky/fixed state are cached
    // at first use — getObstructedTop runs on every reposition while a tooltip
    // is open, and getComputedStyle on every frame is wasteful. Recomputed
    // only on resize/orientationchange (the nav is sticky/fixed from load and
    // never toggled by a class change). The rect's bottom stays live: the nav
    // height can change.
    let cachedNav = null;
    let cachedNavObstructs = false;
    let navCacheReady = false;

    function invalidateNavCache() {
        navCacheReady = false;
    }

    function getObstructedTop() {
        if (!navCacheReady) {
            cachedNav = document.querySelector('nav');
            const pos = cachedNav ? getComputedStyle(cachedNav).position : '';
            cachedNavObstructs = pos === 'sticky' || pos === 'fixed';
            navCacheReady = true;
        }
        if (!cachedNav || !cachedNavObstructs) return 0;
        return Math.max(0, cachedNav.getBoundingClientRect().bottom);
    }

    function position() {
        rafId = 0;
        if (!anchor || !tipEl) return;
        if (!anchor.isConnected) { hide(); return; }

        const r = anchor.getBoundingClientRect();
        // v2.9.10: a position:fixed bubble lives in the same frame as
        // getBoundingClientRect() (the visible viewport). The old code
        // added visualViewport.offsetTop/offsetLeft to the clamps, but
        // those offsets EQUAL the scroll position — so on a phone, where
        // the ℹ icons sit far down the page, the bubble was pushed down
        // (and sideways) by the scroll amount and landed off-screen or
        // clipped at the edge. Clamp in the visible frame instead.
        const vw = window.innerWidth || document.documentElement.clientWidth;
        const vh = window.innerHeight || document.documentElement.clientHeight;

        // Anchor hidden (display:none) or scrolled fully out of view -> dismiss
        if ((r.width === 0 && r.height === 0) || r.bottom < 0 || r.top > vh) {
            hide();
            return;
        }

        // Width: never wider than the visible screen minus margins
        const maxW = Math.max(120, Math.min(MAX_WIDTH, vw - VIEWPORT_MARGIN * 2));
        tipEl.style.maxWidth = maxW + 'px';
        tipEl.style.left = '0px';
        tipEl.style.top = '0px';

        const w = tipEl.offsetWidth;
        const h = tipEl.offsetHeight;

        // Vertical: prefer above, flip below if it doesn't fit (accounting for sticky nav)
        const topLimit = Math.max(VIEWPORT_MARGIN, getObstructedTop() + VIEWPORT_MARGIN);
        const bottomLimit = vh - VIEWPORT_MARGIN;
        const spaceAbove = r.top - GAP - topLimit;
        const spaceBelow = bottomLimit - (r.bottom + GAP);
        const placeBelow = spaceAbove < h && spaceBelow > spaceAbove;

        let top = placeBelow ? r.bottom + GAP : r.top - GAP - h;
        top = clamp(top, VIEWPORT_MARGIN, Math.max(VIEWPORT_MARGIN, bottomLimit - h));

        // Horizontal: center on icon, then clamp inside the visible viewport
        const iconCenterX = r.left + r.width / 2;
        const left = clamp(iconCenterX - w / 2, VIEWPORT_MARGIN, Math.max(VIEWPORT_MARGIN, vw - VIEWPORT_MARGIN - w));

        // Arrow keeps pointing at the icon even when bubble was shifted
        const arrowX = clamp(iconCenterX - left, ARROW_INSET, Math.max(ARROW_INSET, w - ARROW_INSET));

        tipEl.style.left = Math.round(left) + 'px';
        tipEl.style.top = Math.round(top) + 'px';
        tipEl.style.setProperty('--arrow-x', Math.round(arrowX) + 'px');
        tipEl.dataset.placement = placeBelow ? 'bottom' : 'top';
    }

    function schedulePosition() {
        if (!anchor || rafId) return;
        rafId = requestAnimationFrame(position);
    }

    function syncText() {
        if (!anchor) return;
        textEl.textContent = anchor.getAttribute('data-tooltip') || '';
        tipEl.setAttribute('dir', document.documentElement.getAttribute('dir') || 'ltr');
    }

    function show(el, pin) {
        const text = el.getAttribute('data-tooltip');
        // v2.9.28 (§5.3): an empty tooltip must hide the previous one,
        // not leave it visible.
        if (!text) { hide(); return; }
        ensureEl();

        if (anchor && anchor !== el) hide();
        anchor = el;
        pinned = !!pin;

        syncText();
        anchor.setAttribute('aria-describedby', 'app-tooltip');

        if (!tipEl.classList.contains('is-open')) {
            if (supportsPopover) {
                try { tipEl.showPopover(); } catch { /* already open */ }
            }
            tipEl.classList.add('is-open');
            tipEl.classList.remove('is-shown');
            position();
            // Re-measure once the bubble is actually shown: text wrapping
            // can change its width after the first layout pass.
            // v2.9.28 (§5.4): only re-measure for the element that was
            // shown — if the anchor changed between frames, positioning
            // for the old element would be wrong.
            const shownEl = el;
            requestAnimationFrame(() => {
                if (tipEl && anchor === shownEl) { tipEl.classList.add('is-shown'); position(); }
            });
        } else {
            position();
        }

        // position() may have dismissed the tooltip mid-show (anchor
        // hidden or scrolled out of view) — then there is nothing to
        // observe; without this guard observe(null) throws.
        if (!anchor) return;

        // Live-update text if language changes while visible
        if (attrObserver) attrObserver.disconnect();
        attrObserver = new MutationObserver(() => { syncText(); schedulePosition(); });
        attrObserver.observe(anchor, { attributes: true, attributeFilter: ['data-tooltip'] });
    }

    function hide() {
        if (attrObserver) { attrObserver.disconnect(); attrObserver = null; }
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
        if (anchor) anchor.removeAttribute('aria-describedby');
        anchor = null;
        pinned = false;
        if (!tipEl) return;
        tipEl.classList.remove('is-shown', 'is-open');
        if (supportsPopover) {
            try { tipEl.hidePopover(); } catch { /* already hidden */ }
        }
    }

    const closestTip = (target) => (target && target.closest ? target.closest(SELECTOR) : null);

    // --- Mouse hover (desktop) ---
    document.addEventListener('pointerover', (e) => {
        if (e.pointerType !== 'mouse') return;
        const el = closestTip(e.target);
        if (el && el !== anchor) show(el, false);
    });

    document.addEventListener('pointerout', (e) => {
        if (e.pointerType !== 'mouse' || !anchor || pinned) return;
        const el = closestTip(e.target);
        if (el === anchor && !anchor.contains(e.relatedTarget)) hide();
    });

    // --- Tap / click (mobile + desktop pin) ---
    // Dismiss on any press outside the current anchor (fires before scroll starts)
    document.addEventListener('pointerdown', (e) => {
        if (anchor && closestTip(e.target) !== anchor) hide();
    }, true);

    document.addEventListener('click', (e) => {
        const el = closestTip(e.target);
        if (!el) return;
        // v2.9.19 (F10): only preventDefault for non-interactive elements.
        // A real <button> or <a> carrying data-tooltip must still activate.
        if (!el.matches('button, a[href], input, textarea, select')) e.preventDefault(); // e.g. avoid focusing a <label>'s input
        if (anchor === el && pinned) hide();
        else show(el, true);
    });

    // --- Keyboard ---
    document.addEventListener('focusin', (e) => {
        const el = closestTip(e.target);
        if (!el) return;
        let keyboard = true;
        try { keyboard = el.matches(':focus-visible'); } catch (_) { /* old browsers */ }
        if (keyboard) show(el, false);
    });

    document.addEventListener('focusout', (e) => {
        if (anchor && e.target === anchor) hide();
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && anchor) { hide(); return; }
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const el = closestTip(e.target);
        // v2.9.19 (F10): a real <button> or <a> must keep its keyboard
        // activation — Enter/Space belong to the control, not the tooltip.
        if (!el || el.matches('input, textarea, select, button, a[href]')) return;
        e.preventDefault();
        if (anchor === el && pinned) hide();
        else show(el, true);
    });

    // --- Keep it glued to the icon ---
    window.addEventListener('scroll', schedulePosition, { capture: true, passive: true });
    window.addEventListener('resize', () => { invalidateNavCache(); schedulePosition(); }, { passive: true });
    window.addEventListener('orientationchange', () => { invalidateNavCache(); schedulePosition(); }, { passive: true });
    if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', schedulePosition, { passive: true });
        window.visualViewport.addEventListener('scroll', schedulePosition, { passive: true });
    }
    document.addEventListener('visibilitychange', () => { if (document.hidden) hide(); });

    window.AppTooltip = { show: (el) => show(el, true), hide, reposition: schedulePosition };
})();
