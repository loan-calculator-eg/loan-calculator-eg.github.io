// js/earlysettlement.js - Early Settlement Calculator
// Extracted from app.js for isolation — all early settlement UI logic lives here.

(function () {
    'use strict';

    /* ================= EARLY SETTLEMENT MODULE ================= */

    /**
     * Module-level references set during init.
     * These bridge the app.js IIFE scope to this module.
     */
    let _esAppState = null;
    let _esFormInputs = null;
    let _esFormatDate = null;
    let _esMonth = 12; // settlement month (1-based) shown by the month stepper

    /** Beta tabs: the ES/SS sections live in tabs, not behind toggles. */
    function _esInTabs() {
        return !!(typeof window.__betaTabsActive === 'function' && window.__betaTabsActive());
    }

/* ================= EARLY SETTLEMENT MONTH STEPPER (Beta 2.10.14) ================= */

/**
 * The schedule rows for the current loan, or null when there is none.
 */
function _esRows() {
    return (_esAppState && _esAppState.schedule && _esAppState.schedule.rows) || null;
}

/**
 * Default settlement month: 12 when the term allows, else the middle of
 * the term (the Flutter app's rule).
 */
function _esDefaultMonth(n) {
    return (n - 1 >= 12) ? 12 : Math.max(1, Math.round(n / 2));
}

function renderEsMonthLine(m, n, date) {
    const line = document.getElementById('es-month-line');
    if (line) line.textContent = t(_esAppState.lang, 'esMonthOf').replace('{m}', String(m)).replace('{n}', String(n));
    const dateEl = document.getElementById('es-month-date');
    if (dateEl && date) dateEl.textContent = typeof _esFormatDate === 'function' ? _esFormatDate(date) : formatDisplayDate(date);
    const dec = document.getElementById('es-month-dec');
    const inc = document.getElementById('es-month-inc');
    if (dec) dec.disabled = (m <= 1);
    if (inc) inc.disabled = (m >= n - 1);
}

/**
 * Set the settlement month (1..N-1) and write the corresponding installment
 * date into the native date input the engine reads (and the visible display,
 * round 2 #12). The settlement lands on an installment date, so accrued
 * interest is 0 — the Flutter behaviour (an arbitrary typed/picked date
 * keeps its own accrued interest instead).
 */
function setEsMonth(m) {
    const rows = _esRows();
    const native = document.getElementById('settlement-date-native');
    if (!rows || rows.length < 2 || !native) return;
    const n = rows.length;
    m = Math.max(1, Math.min(n - 1, m));
    _esMonth = m;
    const d = rows[m - 1].rawDate;
    native.value = formatISODate(d);
    // Round 2 (#12): the visible date display follows the stepper too.
    const display = document.getElementById('settlement-date-display');
    if (display && typeof _esFormatDate === 'function') {
        display.value = _esFormatDate(d);
        display.dataset.iso = native.value;
        display.classList.remove('text-red-500');
    }
    renderEsMonthLine(m, n, d);
}

/**
 * Align the month stepper with the current schedule + stored date: when the
 * stored date is an installment date it selects that month; otherwise (a
 * restored arbitrary date, or a recalculated schedule whose dates shifted)
 * it keeps the date when it is inside the permitted range and shows the
 * month it falls in, and falls back to the default month when it is out
 * of range. Never changes the date itself except for the out-of-range
 * fallback.
 */
function syncEsMonthFromSchedule() {
    const rows = _esRows();
    const native = document.getElementById('settlement-date-native');
    if (!rows || rows.length < 2 || !native || !native.value) return;
    const n = rows.length;
    let m = -1;
    for (let i = 0; i < n; i++) {
        if (rows[i].rawDate && formatISODate(rows[i].rawDate) === native.value) { m = i + 1; break; }
    }
    if (m !== -1) { setEsMonth(m); return; }
    const sNum = dateNum(parseISODate(native.value));
    const firstNum = dateNum(rows[0].rawDate);
    const lastNum = dateNum(rows[n - 1].rawDate);
    if (sNum < firstNum || sNum >= lastNum) { setEsMonth(_esDefaultMonth(n)); return; }
    let paid = 0;
    for (let j = 0; j < n; j++) { if (dateNum(rows[j].rawDate) <= sNum) paid = j + 1; else break; }
    m = Math.max(1, Math.min(n - 1, paid || 1));
    _esMonth = m;
    renderEsMonthLine(m, n, parseISODate(native.value));
}
window.syncEsMonthFromSchedule = syncEsMonthFromSchedule;

/**
 * Helper to get the active loan period (start date and maturity date).
 * @returns {{ startDate: Date, endDate: Date }|null}
 */
function getLoanPeriod() {
    if (!_esAppState || !_esAppState.schedule || !_esAppState.schedule.rows || _esAppState.schedule.rows.length === 0) {
        return null;
    }
    const schedule = _esAppState.schedule.rows;
    let startDate = null;

    // 1. Try reading start date from start-date-native or AppState.lastRes
    const startNative = document.getElementById('start-date-native');
    if (startNative && startNative.value) {
        startDate = parseISODate(startNative.value);
    } else if (_esAppState.lastRes && _esAppState.lastRes.startDate) {
        startDate = parseISODate(_esAppState.lastRes.startDate);
    }

    if (!startDate && schedule[0]?.rawDate) {
        const freq = _esAppState.lastRes?.freq || 1;
        // v2.9.17 (#23): addMonthsClamped, not raw setMonth — a 31 Mar
        // first installment minus 1 month is 28 Feb, not 3 Mar.
        startDate = addMonthsClamped(new Date(schedule[0].rawDate), -freq);
    }

    const firstInstallmentDate = schedule[0]?.rawDate || null;
    const endDate = schedule[schedule.length - 1].rawDate;

    return { startDate, firstInstallmentDate, endDate };
}



/**
 * Configure settlement date input min/max constraints and default values based on loan period.
 * Under banking regulations, early settlement is prohibited before the first installment maturity (M1).
 */
function syncEarlySettlementConstraints() {
    const settlementDateNative = document.getElementById('settlement-date-native');
    const settlementDateDisplay = document.getElementById('settlement-date-display');
    if (!settlementDateNative) return;

    const period = getLoanPeriod();
    if (!period || !period.firstInstallmentDate) return;

    // Banking regulation constraint: Earliest permitted settlement date is first installment maturity
    const minISO = formatISODate(period.firstInstallmentDate);
    // Early settlement must occur before final installment maturity
    const maxSettlementDate = new Date(period.endDate.getFullYear(), period.endDate.getMonth(), period.endDate.getDate() - 1);
    const validMax = maxSettlementDate >= period.firstInstallmentDate ? maxSettlementDate : period.firstInstallmentDate;
    const endISO = formatISODate(validMax);

    settlementDateNative.min = minISO;
    settlementDateNative.max = endISO;
    settlementDateNative.dataset.minErrorKey = 'errorSettlementPreM1Prohibited';
    settlementDateNative.dataset.maxErrorKey = 'errorSettlementDateOutOfRange';

    const curVal = settlementDateNative.value;
    if (!curVal || curVal < minISO || curVal > endISO) {
        const today = new Date();
        const todayISO = formatISODate(today);
        let defaultDate = today;
        if (todayISO < minISO || todayISO > endISO) {
            defaultDate = period.firstInstallmentDate;
        }
        // Beta 2.10.14: when a schedule exists, seed the settlement date
        // to the default month's installment date (month 12 when the term
        // allows, else the middle of the term — the Flutter rule) instead
        // of today/M1, so the month stepper opens on the default month
        // rather than month 1 after every fresh calculation.
        const rows = _esRows();
        if (rows && rows.length >= 2) {
            const dm = _esDefaultMonth(rows.length);
            if (rows[dm - 1] && rows[dm - 1].rawDate) defaultDate = rows[dm - 1].rawDate;
        }

        settlementDateNative.value = formatISODate(defaultDate);
        if (settlementDateDisplay && typeof _esFormatDate === 'function') {
            settlementDateDisplay.value = _esFormatDate(defaultDate);
            settlementDateDisplay.dataset.iso = settlementDateNative.value;
            settlementDateDisplay.classList.remove('text-red-500');
        }
    }
}

/**
 * Initialize early settlement mode: wire toggle, date picker, fee input,
 * and calc button. Must be called once from app.js setupEventListeners.
 *
 * @param {Object} appState - AppState from app.js
 * @param {Object} formInputs - formInputs from app.js
 * @param {Function} animateToggleBounce - bounce animation helper
 * @param {Function} formatDateFn - formatDate helper from app.js
 */
function initEarlySettlement(appState, formInputs, animateToggleBounce, formatDateFn) {
    _esAppState = appState;
    _esFormInputs = formInputs;
    _esFormatDate = formatDateFn;

    // Round 2 (#11): no toggle any more — the section is always open
    // (the tab IS the section), with no height cap (the old 800px cap
    // clipped the results — round 2 #15).
    const earlySettlementSection = document.getElementById('early-settlement-section');
    const settlementDateNative = document.getElementById('settlement-date-native');
    const settlementFeeInput = document.getElementById('early-settlement-fee');

    if (earlySettlementSection) {
        earlySettlementSection.classList.remove('max-h-0', 'opacity-0');
        earlySettlementSection.style.maxHeight = 'none';
        earlySettlementSection.classList.add('opacity-100');
        syncEarlySettlementConstraints();
        syncEsMonthFromSchedule();
    }

    // --- Settlement date field (round 2 #12): visible display + picker,
    // restored. Typed dates validate through initDateInput and dispatch a
    // native change (dateinput.js), picked dates dispatch one through
    // openDatePickerFor — both flow into syncEsMonthFromSchedule below. ---
    const settlementDateDisplay = document.getElementById('settlement-date-display');
    const settlementDatePickerBtn = document.getElementById('settlement-date-picker-btn');
    if (settlementDateNative) {
        syncEarlySettlementConstraints();
        if (settlementDateDisplay) {
            initDateInput(settlementDateDisplay, settlementDateNative);
            settlementDateDisplay.dataset.iso = settlementDateNative.value;
        }
        settlementDateNative.addEventListener('change', () => syncEsMonthFromSchedule());
    }
    if (settlementDatePickerBtn && settlementDateDisplay && settlementDateNative) {
        settlementDatePickerBtn.addEventListener('click', (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            haptic('light');
            const period = getLoanPeriod();
            const opts = { launcher: settlementDatePickerBtn };
            if (period && period.firstInstallmentDate) {
                opts.minDate = period.firstInstallmentDate;
                const maxD = new Date(period.endDate.getFullYear(), period.endDate.getMonth(), period.endDate.getDate() - 1);
                opts.maxDate = maxD >= period.firstInstallmentDate ? maxD : period.firstInstallmentDate;
            }
            openDatePickerFor(settlementDateDisplay, settlementDateNative, _esAppState?.lang || 'en', opts);
        });
    }

    // --- Month stepper: - / month+date / + with long-press repeat (mirrors
    // the ux-features stepper timing: one step at once, repeat from 400ms,
    // interval 160ms -> 40ms accelerating x0.88). The pointerdown is
    // stopped so the generic stepper delegation never starts its own
    // no-op repeat on these buttons; the click after a press is skipped
    // because the press already stepped. ---
    const esMonthDecBtn = document.getElementById('es-month-dec');
    const esMonthIncBtn = document.getElementById('es-month-inc');
    const stepEsMonth = (delta) => {
        setEsMonth(_esMonth + delta);
        haptic('light');
    };
    const bindEsMonthBtn = (btn, delta) => {
        if (!btn || btn.__es_bound) return;
        btn.__es_bound = true;
        let timer = null;
        let interval = 160;
        const stop = () => { if (timer) { clearTimeout(timer); timer = null; } };
        btn.addEventListener('pointerdown', (e) => {
            e.stopPropagation();
            stepEsMonth(delta);
            btn._ptrDownAt = Date.now();
            interval = 160;
            const tick = () => {
                stepEsMonth(delta);
                btn._ptrDownAt = Date.now();
                interval = Math.max(40, interval * 0.88);
                timer = setTimeout(tick, interval);
            };
            timer = setTimeout(tick, 400);
        });
        ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => btn.addEventListener(ev, stop));
        btn.addEventListener('contextmenu', (e) => e.preventDefault());
        btn.addEventListener('click', () => {
            if (btn._ptrDownAt && Date.now() - btn._ptrDownAt < 300) return;
            stepEsMonth(delta);
        });
    };
    bindEsMonthBtn(esMonthDecBtn, -1);
    bindEsMonthBtn(esMonthIncBtn, 1);

    // --- Calculate Button ---
    const esCalcBtn = document.getElementById('early-settlement-calc-btn');
    if (esCalcBtn) {
        esCalcBtn.addEventListener('click', () => {
            haptic('light');
            updateEarlySettlement(true);
            // Round 11 (#14): on mobile the details sit below the
            // form — bring them into view after Calculate.
            if (window.innerWidth < 1024) {
                const p = document.getElementById('settlement-results');
                if (p && p.classList.contains('opacity-100')) {
                    setTimeout(() => p.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350);
                }
            }
        });
    }

    // --- Section Reset Button ---
    const esResetBtn = document.getElementById('early-settlement-reset-btn');
    if (esResetBtn) {
        esResetBtn.addEventListener('click', () => {
            haptic('medium');
            resetEarlySettlement(true);
            if (_esAppState) {
                showToast(t(_esAppState.lang, 'toastSectionReset'));
            }
        });
    }

    // --- Settlement fee input handler - with max 100% validation ---
    if (settlementFeeInput) {
        settlementFeeInput.addEventListener('input', () => {
            validateRateInput(settlementFeeInput);
            const val = parseFloat(settlementFeeInput.value);
            if (!isNaN(val) && (val > 100 || val < 0)) settlementFeeInput.parentElement.classList.add('error-state');
            else settlementFeeInput.parentElement.classList.remove('error-state');
        });
        settlementFeeInput.addEventListener('blur', () => {
            formatRateInputBlur(settlementFeeInput);
        });
    }
}

/**
 * Core early settlement calculation and UI update.
 * Called on calc button press.
 *
 * @param {boolean} showError - Whether to show error messages
 */
function updateEarlySettlement(showError = false) {
    const resultsPanel = document.getElementById('settlement-results');
    const settlementDateNative = document.getElementById('settlement-date-native');
    const settlementFeeInput = document.getElementById('early-settlement-fee');

    const errorEl = document.getElementById('error-early-settlement');

    if (!resultsPanel) return;

    if (showError && errorEl) errorEl.classList.add('hidden'); // Reset error state

    // 1. Check if we have a valid main loan calculation (schedule exists)
    if (!_esAppState.schedule || !_esAppState.schedule.rows || _esAppState.schedule.rows.length === 0) {
        setPanelVisible(resultsPanel, false);
        if (errorEl && showError) {
            // Show specific 'Loan not calculated' error
            errorEl.textContent = t(_esAppState.lang, 'errorLoanNotCalculated');
            errorEl.classList.remove('hidden');
        }
        return;
    }

    // 2. Check if local inputs are valid
    // Fees must be filled (can be 0, but not empty)
    const feeVal = settlementFeeInput?.value.trim();
    if (!settlementDateNative?.value || feeVal === '' || feeVal === undefined) {
        setPanelVisible(resultsPanel, false);
        if (errorEl && showError) {
            // Show standard 'Check inputs' error
            errorEl.textContent = t(_esAppState.lang, 'errorCheckInputs');
            errorEl.classList.remove('hidden');
        }
        return;
    }

    if (errorEl) errorEl.classList.add('hidden');

    const settlementDate = parseISODate(settlementDateNative.value);
    if (!settlementDate) return;

    // 3. Validate settlement date: strictly on or after first installment (M1) and before maturity
    const period = getLoanPeriod();
    if (period) {
        const sNum = dateNum(settlementDate);
        const m1Num = period.firstInstallmentDate ? dateNum(period.firstInstallmentDate) : dateNum(period.startDate);
        const endNum = dateNum(period.endDate);

        if (sNum < m1Num) {
            setPanelVisible(resultsPanel, false);
            if (errorEl && showError) {
                errorEl.textContent = t(_esAppState.lang, 'errorSettlementPreM1Prohibited');
                errorEl.classList.remove('hidden');
            }
            return;
        }

        if (sNum >= endNum) {
            setPanelVisible(resultsPanel, false);
            if (errorEl && showError) {
                errorEl.textContent = t(_esAppState.lang, 'errorSettlementDateOutOfRange');
                errorEl.classList.remove('hidden');
            }
            return;
        }
    }

    // Get fee percentage
    const feePercentage = parseFloat((settlementFeeInput?.value || '0').replace(/,/g, '')) || 0;

    // Get annual rate
    const annualRate = parseFloat((_esFormInputs.rate?.value || '0').replace(/,/g, '')) || 0;

    // Get stamp rate
    const stampRateInput = document.getElementById('stamp-rate');
    const stampRate = parseFloat((stampRateInput?.value || '0').replace(/,/g, '')) || 0;

    // Calculate


    // v2.9.19 (F2): pass the frequency explicitly (lastRes carries it).
    const freq = (_esAppState && _esAppState.lastRes && _esAppState.lastRes.freq) || 1;
    const result = calculateEarlySettlement(_esAppState.schedule.rows, settlementDate, feePercentage, annualRate, stampRate, period ? period.startDate : null, freq);

    if (!result.valid) {
        setPanelVisible(resultsPanel, false);
        if (errorEl && showError) {
            const errKey = result.error === 'pre_m1_prohibited' ? 'errorSettlementPreM1Prohibited'
                : result.error === 'invalid_fee' ? 'errorSettlementFeeInvalid'
                : 'errorSettlementDateOutOfRange';
            errorEl.textContent = t(_esAppState.lang, errKey);
            errorEl.classList.remove('hidden');
        }
        return;
    }

    // Update UI - animate in
    setPanelVisible(resultsPanel, true);

    // Beta 2.10.14: Flutter-style derived values, summed from the schedule
    // rows (the engine returns only balance/fee/accrued/stamp/total).
    // Row money values are numbers (toCurrency returns a Number).
    const rows = _esAppState.schedule.rows;
    let totalInterest = 0, interestPaid = 0, totalPaid = 0;
    for (let i = 0; i < rows.length; i++) {
        totalInterest += rows[i].int || 0;
        if (i < result.lastPaidInstallment) {
            interestPaid += rows[i].int || 0;
            totalPaid += rows[i].inst || 0;
        }
    }
    const interestSaved = totalInterest - interestPaid;

    // Last paid installment
    const lastPaidEl = document.getElementById('settlement-last-paid');
    if (lastPaidEl) {
        if (result.lastPaidDate) {
            lastPaidEl.textContent = `#${result.lastPaidInstallment} (${_esFormatDate(result.lastPaidDate)})`;
        } else {
            lastPaidEl.textContent = '-';
        }
    }

    // Principal balance (the hero value in the Flutter layout)
    const principalEl = document.getElementById('settlement-principal');
    if (principalEl) {
        principalEl.textContent = fmt(result.principalBalance);
    }

    // Interest saved (green) — total interest minus interest already paid
    const savedEl = document.getElementById('settlement-interest-saved');
    if (savedEl) savedEl.textContent = fmt(interestSaved);

    // Total paid so far (installments up to the last paid one)
    const paidEl = document.getElementById('settlement-total-paid');
    if (paidEl) paidEl.textContent = fmt(totalPaid);

    // Remaining installments
    const remEl = document.getElementById('settlement-remaining-inst');
    if (remEl) remEl.textContent = String(result.remainingInstallments);

    // Fee
    const feeEl = document.getElementById('settlement-fee');
    if (feeEl) {
        feeEl.textContent = fmt(result.fee);
    }

    // Accrued interest with days
    const daysEl = document.getElementById('settlement-days');
    if (daysEl) {
        daysEl.textContent = `(${result.daysElapsed} ${t(_esAppState.lang, 'days')})`;
    }

    const interestEl = document.getElementById('settlement-interest');
    if (interestEl) {
        interestEl.textContent = fmt(result.accruedInterest);
    }

    // Settlement before stamp = principal + fee + accrued interest
    const beforeStamp = result.principalBalance + result.fee + result.accruedInterest;
    const beforeStampEl = document.getElementById('settlement-before-stamp');
    if (beforeStampEl) {
        beforeStampEl.textContent = fmt(beforeStamp);
    }


    // Stamp on settlement amount row
    const stampOnTotalEl = document.getElementById('settlement-stamp-on-total');
    const stampOnTotalRow = document.getElementById('settlement-stamp-total-row');
    if (stampOnTotalEl && stampOnTotalRow) {
        if (result.settlementStamp > 0) {
            stampOnTotalEl.textContent = fmt(result.settlementStamp);
            stampOnTotalRow.classList.remove('hidden');
        } else {
            stampOnTotalRow.classList.add('hidden');
        }
    }

    // Total (with stamp)
    const totalEl = document.getElementById('settlement-total');
    if (totalEl) {
        totalEl.textContent = fmt(result.totalSettlement);
    }

    // Keep the month line aligned with the date this calculation used
    // (matters after a history restore with an arbitrary date).
    syncEsMonthFromSchedule();

    // Round 2 (#15): re-fit after every fill — the stamp row may have
    // unhidden after setPanelVisible measured the panel's height.
    if (resultsPanel && !resultsPanel.classList.contains('max-h-0') && resultsPanel.scrollHeight > 0) {
        resultsPanel.style.maxHeight = resultsPanel.scrollHeight + 'px';
    }
}

/**
 * Show subsidiary error messages when main calculation fails.
 * Called from appCalculate() on error path.
 */

/**
 * Reset early settlement fields and UI to default state.
 * Called from resetApp in app.js or from the section reset button.
 *
 * @param {boolean} [keepExpanded=false] - If true, keeps the toggle open while clearing fields
 */
function resetEarlySettlement(keepExpanded = false) {
    // Round 2 (#11): no toggle any more — the section never collapses.

    const feeInput = document.getElementById('early-settlement-fee');
    if (feeInput) {
        feeInput.value = '';
        feeInput.parentElement?.classList.remove('error-state');
    }

    // Re-seed settlement date to today (or valid min/max range if loan schedule exists)
    const settlementDateDisplay = document.getElementById('settlement-date-display');
    const settlementDateNative = document.getElementById('settlement-date-native');
    if (settlementDateNative) {
        const today = new Date();
        settlementDateNative.value = formatISODate(today);
        if (settlementDateDisplay) {
            settlementDateDisplay.value = typeof _esFormatDate === 'function' ? _esFormatDate(today) : formatDisplayDate(today);
            settlementDateDisplay.classList.remove('text-red-500');
            delete settlementDateDisplay.dataset.errorKey;
        }
        settlementDateNative.removeAttribute('min');
        settlementDateNative.removeAttribute('max');
        syncEarlySettlementConstraints();
        syncEsMonthFromSchedule();
    }

    const resultsPanel = document.getElementById('settlement-results');
    if (resultsPanel) {
        setPanelVisible(resultsPanel, false);
    }

    const errorEl = document.getElementById('error-early-settlement');
    if (errorEl) errorEl.classList.add('hidden');

    ['settlement-last-paid', 'settlement-principal', 'settlement-fee',
        'settlement-interest', 'settlement-before-stamp', 'settlement-stamp-on-total',
        'settlement-total', 'settlement-interest-saved', 'settlement-total-paid',
        'settlement-remaining-inst'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.textContent = '-';
        });
    const daysEl = document.getElementById('settlement-days');
    if (daysEl) daysEl.textContent = `(0 ${t(_esAppState?.lang || 'en', 'days')})`;
    const stampRow = document.getElementById('settlement-stamp-total-row');
    if (stampRow) stampRow.classList.add('hidden');
}

function getEarlySettlementState() {
    const feeInput = document.getElementById('early-settlement-fee');
    const dateNative = document.getElementById('settlement-date-native');
    return {
        // Round 2 (#11): no toggle — the section is always on in tab mode.
        enabled: _esInTabs(),
        fee: feeInput ? feeInput.value : '',
        dateISO: dateNative ? dateNative.value : ''
    };
}

function setEarlySettlementState(state) {
    if (!state) {
        resetEarlySettlement(false);
        return;
    }
    const feeInput = document.getElementById('early-settlement-fee');
    const dateNative = document.getElementById('settlement-date-native');
    const dateDisplay = document.getElementById('settlement-date-display');

    if (feeInput) feeInput.value = state.fee || '';
    if (state.dateISO && dateNative) {
        dateNative.value = state.dateISO;
        const parsed = parseISODate(state.dateISO);
        if (parsed && dateDisplay) {
            dateDisplay.value = typeof _esFormatDate === 'function' ? _esFormatDate(parsed) : state.dateISO;
            dateDisplay.classList.remove('text-red-500');
        }
    }

    if (state.enabled && (state.fee || state.dateISO)) {
        updateEarlySettlement(false);
    } else if (!state.enabled) {
    }
}

    // Public API exposure
    window.syncEarlySettlementConstraints = syncEarlySettlementConstraints;
    window.initEarlySettlement = initEarlySettlement;
    window.updateEarlySettlement = updateEarlySettlement;
    window.resetEarlySettlement = resetEarlySettlement;
    window.getEarlySettlementState = getEarlySettlementState;
    window.setEarlySettlementState = setEarlySettlementState;

    window.EarlySettlementManager = {
        init: initEarlySettlement,
        update: updateEarlySettlement,
        syncConstraints: syncEarlySettlementConstraints,
        reset: resetEarlySettlement,
        getState: getEarlySettlementState,
        setState: setEarlySettlementState
    };
})();
