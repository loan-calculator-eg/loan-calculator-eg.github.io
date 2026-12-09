// js/tabs.js — Beta 2.10.14: tab navigation for the PWA.
// One navigation model on both sizes, one shared loan state:
//   - mobile (<1024px): the single #app-tab-bar is a fixed bottom bar.
//   - desktop (>=1024px): the SAME bar is a sticky top bar under the header.
// Three tabs only: calculator / early settlement / self-sufficient.
// i-Score is NOT a tab — it stays in the header as before.
// The ES/SS cards live in #input-section in the markup and are moved at
// runtime into their tab panels (their IDs and event wiring are untouched —
// every module looks them up by ID). The calculator tab keeps the
// two-column layout with the pinned summary exactly as in v2.10.13.
// Classic script, defer-loaded before app.js.
(function () {
    'use strict';

    var TABS = ['calculator', 'es', 'ss'];
    var activeTab = 'calculator';

    /** Beta tab mode is on when the tab panels exist in the markup. */
    function isTabMode() { return !!document.getElementById('tab-es'); }
    window.__betaTabsActive = isTabMode;

    function getActiveAppTab() { return activeTab; }
    window.getActiveAppTab = getActiveAppTab;

    /** Does a calculated loan exist? AppState.schedule is the source of
        truth (exposed via LoanCalcApp.getState); the schedule button is
        the DOM fallback — it is enabled only after a successful calc. */
    function hasCalculatedLoan() {
        try {
            var st = window.LoanCalcApp && window.LoanCalcApp.getState
                ? window.LoanCalcApp.getState() : null;
            if (st && st.schedule && st.schedule.rows) return st.schedule.rows.length > 0;
        } catch (e) { /* fall through to the DOM signal */ }
        var btn = document.getElementById('schedule-button');
        return !!(btn && !btn.disabled);
    }

    /** Refresh the ES tab's gated state: no-loan notice vs controls. */
    function refreshEsTab() {
        var noLoan = document.getElementById('es-no-loan');
        var controls = document.getElementById('es-controls');
        var hasLoan = hasCalculatedLoan();
        if (noLoan) noLoan.classList.toggle('hidden', hasLoan);
        if (controls) controls.classList.toggle('es-controls-disabled', !hasLoan);
        if (hasLoan) {
            if (typeof window.syncEsMonthFromSchedule === 'function') window.syncEsMonthFromSchedule();
            if (typeof window.updateEarlySettlement === 'function') window.updateEarlySettlement(false);
        }
    }
    window.refreshEsTab = refreshEsTab;

    function switchAppTab(name) {
        if (TABS.indexOf(name) === -1) return;
        activeTab = name;
        document.documentElement.setAttribute('data-app-tab', name);
        TABS.forEach(function (t) {
            var panel = document.querySelector('[data-app-tab-panel="' + t + '"]');
            if (panel) panel.classList.toggle('hidden', t !== name);
        });
        document.querySelectorAll('.app-tab-btn').forEach(function (btn) {
            var on = btn.getAttribute('data-tab') === name;
            btn.classList.toggle('is-active', on);
            btn.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        window.scrollTo(0, 0);
        if (name === 'es') refreshEsTab();
    }
    window.switchAppTab = switchAppTab;

    /** Move the ES/SS cards out of #input-section into their tab slots. */
    function moveToolCards() {
        var esSlot = document.getElementById('tab-es-slot');
        var ssSlot = document.getElementById('tab-ss-slot');
        // Round 2 (#11): the toggles are gone — anchor on the sections.
        var esSection = document.getElementById('early-settlement-section');
        var ssSection = document.getElementById('self-sufficient-section');
        if (esSlot && esSection) {
            var esCard = esSection.closest('.rounded-xl');
            if (esCard && esCard.parentElement !== esSlot) esSlot.appendChild(esCard);
        }
        if (ssSlot && ssSection) {
            var ssCard = ssSection.closest('.rounded-xl');
            if (ssCard && ssCard.parentElement !== ssSlot) ssSlot.appendChild(ssCard);
        }
    }

    function initTabs() {
        moveToolCards();
        document.querySelectorAll('.app-tab-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                if (typeof haptic === 'function') haptic('light');
                switchAppTab(btn.getAttribute('data-tab'));
            });
        });
        var goBtn = document.getElementById('es-go-to-calculator');
        if (goBtn) goBtn.addEventListener('click', function () {
            if (typeof haptic === 'function') haptic('light');
            switchAppTab('calculator');
            var amount = document.getElementById('loan-amount');
            if (amount) amount.focus({ preventScroll: true });
        });
        document.documentElement.setAttribute('data-app-tab', activeTab);
    }

    // Deferred scripts run after parsing, so the DOM is ready here.
    initTabs();
})();
