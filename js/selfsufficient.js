// js/selfsufficient.js - Self-Sufficient TD Doubling Mode
// Extracted from app.js for isolation — all self-sufficient UI logic lives here.

(function () {
    'use strict';

    /* ================= SELF-SUFFICIENT MODULE ================= */

    /**
     * Module-level references set during init.
     * These bridge the app.js IIFE scope to this module.
     */
    let _ssAppState = null;
    let _ssDateInputs = null;
    let _ssFormInputs = null;
    let _ssAppCalculate = null;
    let _ssLastSolution = null;
    let _ssLastInputs = null;

    /** Beta tabs: the ES/SS sections live in tabs, not behind toggles. */
    function _ssInTabs() {
        return !!(typeof window.__betaTabsActive === 'function' && window.__betaTabsActive());
    }

    function getSsLang() {
        return _ssAppState?.lang || document.documentElement.lang || localStorage.getItem('language') || 'en';
    }

    // v2.9.53 (SS-stale, warn-only): the SS solution goes stale when an SS
    // input changes after a solution exists. The flag lives in AppState
    // (app.js) and is exposed through the LoanCalcApp seam; the guard here
    // keeps it unset while there is no solution to go stale. Called only
    // from listeners that do NOT recalculate live — date changes and the
    // clear/match actions call updateSelfSufficient() and so refresh the
    // solution instead.
    function markSsStaleIfSolved() {
        const app = window.LoanCalcApp;
        if (_ssLastSolution && app && app.markSsResultStale) app.markSsResultStale();
    }
    function clearSsStale() {
        const app = window.LoanCalcApp;
        if (app && app.clearSsResultStale) app.clearSsResultStale();
    }

    function refreshSelfSufficientLang(lang) {
        if (!lang) lang = getSsLang();
        if (_ssAppState) _ssAppState.lang = lang;
        const vsLabel = t(lang, 'vsLabel');
        const effEl = document.getElementById('ss-effective-rate-display');
        if (effEl) {
            const maxRate = _ssLastSolution?.maxCd1Rate ?? _ssLastInputs?.maxCd1Rate;
            if (_ssLastSolution && _ssLastSolution.effectiveRate !== undefined && maxRate !== undefined) {
                effEl.textContent = `${_ssLastSolution.effectiveRate.toFixed(2)}%  (${vsLabel} ${maxRate.toFixed(2)}%)`;
            } else if (effEl.textContent && effEl.textContent !== '-') {
                const m = effEl.textContent.match(/([0-9.]+%\s*)\([^0-9.]*([0-9.]+%\))/);
                if (m) {
                    effEl.textContent = `${m[1]} (${vsLabel} ${m[2]}`;
                }
            }
        }
    }

    window.addEventListener('languageUpdated', (e) => {
        refreshSelfSufficientLang(e.detail?.lang);
    });

/**
 * Compute the CD interest accrual start date from a booking date.
 * Rule: advance by 1 day (bookingDate + 1 day).
 * Egyptian banking weekend adjustment: Friday (5) -> Sunday (+2), Saturday (6) -> Sunday (+1).
 *
 * @param {Date} bookingDate
 * @returns {Date}
 */
function ssAccrualStartDate(bookingDate) {
    if (!bookingDate) bookingDate = new Date();
    const next = new Date(bookingDate);
    next.setDate(next.getDate() + 1);
    if (next.getDay() === 5) next.setDate(next.getDate() + 2);
    else if (next.getDay() === 6) next.setDate(next.getDate() + 1);
    return next;
}

/**
 * Compute the default CD interest coupon payment date from a booking date.
 * Rule: First monthly interest coupon is paid exactly 1 month after accrual starts.
 *
 * @param {Date} bookingDate
 * @returns {Date}
 */
function ssDefaultCdInterestDate(bookingDate) {
    const accrual = ssAccrualStartDate(bookingDate);
    return addMonthsClamped(accrual, 1);
}

/**
 * Compute the default CD maturity date from a booking date.
 * Default is 3 years (36 full months) from the interest accrual start date.
 *
 * @param {Date} bookingDate
 * @param {Date} [cdInterestDate]
 * @returns {Date}
 */
function ssDefaultCdMaturityDate(bookingDate, cdInterestDate = null) {
    if (!bookingDate) bookingDate = new Date();
    const accrual = ssAccrualStartDate(bookingDate);
    const targetDay = (cdInterestDate && typeof cdInterestDate.getDate === 'function')
        ? cdInterestDate.getDate()
        : accrual.getDate();
    const targetBase = new Date(accrual.getFullYear(), accrual.getMonth(), targetDay);
    if (targetBase.getMonth() !== accrual.getMonth()) targetBase.setDate(0);
    const mat = addMonthsClamped(targetBase, 36);
    return mat;
}

/**
 * Calculate remaining full months between booking date and maturity date.
 *
 * @param {Date} bookingDate
 * @param {Date} maturityDate
 * @returns {number}
 */
function ssCalculateRemainingMonths(bookingDate, maturityDate) {
    if (!bookingDate || !maturityDate) return 0;
    const bk = new Date(bookingDate);
    const mat = new Date(maturityDate);
    let months = (mat.getFullYear() - bk.getFullYear()) * 12 + (mat.getMonth() - bk.getMonth());
    if (months <= 0) return 0;

    // Use addMonthsClamped (from logic.js) or fallback to test if maturityDate reaches the full month
    const clampedTarget = addMonthsClamped(bk, months);

    if (mat < clampedTarget) {
        months -= 1;
    }
    return Math.max(0, months);
}

/**
 * Update the remaining tenor badge on a CD1 card element.
 *
 * @param {Object} cd
 * @param {HTMLElement} cardEl
 */
function updateRemainingBadge(cd, cardEl) {
    if (!cardEl) return;
    const badge = cardEl.querySelector('.ss-cd-remaining-badge');
    if (!badge) return;
    const bkISO = document.getElementById('ss-booking-date-native')?.value;
    const bkDate = parseISODate(bkISO) || new Date();
    const matDate = parseISODate(cd.maturityISO);
    const lang = getSsLang();
    if (matDate && bkDate) {
        const months = ssCalculateRemainingMonths(bkDate, matDate);
        badge.textContent = t(lang, 'remainingTenorLabel').replace('{n}', months);
        badge.classList.remove('hidden');
    } else {
        badge.classList.add('hidden');
    }
}

/**
 * Update Quick Match button and Tenor Advisory banner based on CD1 maturities and loan period.
 *
 * @param {number} loanPeriod
 */
// v2.9.28 (§3): memoised key for the advisory banner — the rendered
// state is fully determined by loanPeriod, minMaturity, hasCandidates
// and lang (bkISO is in the key because minMaturity derives from bkDate).
let _lastAdvisoryKey = null;

function updateTenorAdvisoryAndMatchButton(loanPeriod) {
    const bkISO = document.getElementById('ss-booking-date-native')?.value;
    const bkDate = parseISODate(bkISO) || new Date();

    // Keep Loan End Date display synchronized (cheap — one text write —
    // so it still runs on memoised calls).
    ssUpdateLoanEndDateDisplay(bkDate, loanPeriod);

    const candidateTenors = ssCd1List
        .map(c => {
            const matDate = parseISODate(c.maturityISO);
            return matDate ? ssCalculateRemainingMonths(bkDate, matDate) : null;
        })
        .filter(m => m !== null && m > 0);

    const matchBtn = document.getElementById('ss-match-cd1-btn');
    const matchText = document.getElementById('ss-match-cd1-text');
    const advisoryBox = document.getElementById('ss-tenor-advisory');
    const advisoryIcon = document.getElementById('ss-tenor-advisory-icon');
    const advisoryText = document.getElementById('ss-tenor-advisory-text');
    const lang = getSsLang();
    const hasCandidates = candidateTenors.length > 0;
    const minMaturity = hasCandidates ? Math.min(...candidateTenors) : null;

    const advisoryKey = [bkISO, loanPeriod, minMaturity, hasCandidates, lang].join('|');
    if (advisoryKey === _lastAdvisoryKey) return;
    _lastAdvisoryKey = advisoryKey;

    if (hasCandidates) {
        if (matchBtn && matchText) {
            matchBtn.classList.remove('hidden');
            matchText.textContent = t(lang, 'matchCd1TenorBtn').replace('{n}', minMaturity);
        }

        if (advisoryBox && advisoryIcon && advisoryText && loanPeriod > 0) {
            advisoryBox.classList.remove('hidden');
            if (loanPeriod > minMaturity) {
                // Advisory warning style
                advisoryBox.className = 'col-span-2 p-2.5 rounded-lg text-xs leading-snug border transition-all bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800/60 text-amber-800 dark:text-amber-300';
                advisoryIcon.innerHTML = '<svg class="w-4 h-4 flex-shrink-0 text-amber-600 dark:text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>';
                advisoryText.className = 'font-medium text-amber-900 dark:text-amber-200';
                advisoryText.textContent = t(lang, 'advisoryMaturityExceeded')
                    .replace(/{loan}/g, loanPeriod)
                    .replace(/{cd}/g, minMaturity);
            } else {
                // Reassurance horizon style
                advisoryBox.className = 'col-span-2 p-2.5 rounded-lg text-xs leading-snug border transition-all bg-green-50 dark:bg-green-950/40 border-green-300 dark:border-green-800/60 text-green-800 dark:text-green-300';
                advisoryIcon.innerHTML = '<svg class="w-4 h-4 flex-shrink-0 text-green-600 dark:text-green-400" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><use href="#icon-check"/></svg>';
                advisoryText.className = 'font-medium text-green-900 dark:text-green-200';
                advisoryText.textContent = t(lang, 'reassuranceMaturityMatched');
            }
        }
    } else {
        if (matchBtn) matchBtn.classList.add('hidden');
        if (advisoryBox) advisoryBox.classList.add('hidden');
    }
}

/**
 * Seed and display an SS CD-interest date field from a Date object.
 * @param {Date}   dateObj
 * @param {HTMLElement} nativeEl
 * @param {HTMLElement} displayEl
 */


/**
 * Initialize self-sufficient mode: wire toggle, calc button, auto-populate
 * fields, and set defaults. Must be called once from app.js setupEventListeners.
 *
 * @param {Object} appState - AppState from app.js
 * @param {Object} dateInputs - dateInputs from app.js
 * @param {Object} formInputs - formInputs from app.js
 * @param {Function} animateToggleBounce - bounce animation helper
 * @param {Function} appCalculateFn - the appCalculate function for use after solver
 */
/**
 * Derive the first installment date: 5th of second month after booking date.
 * A quarterly loan instead uses the quarterly date (5th of the fourth
 * month after booking) — the same helper the main app uses.
 * @param {Date} bookingDate
 * @param {number} [freq=1] - Installment frequency in months (1=monthly, 3=quarterly)
 * @returns {Date}
 */

/**
 * Update the visible First Installment Date display in the Loan Terms card.
 * @param {Date} [bookingDate]
 */
function ssUpdateFirstInstDateDisplay(bookingDate) {
    const displayEl = document.getElementById('ss-first-inst-date-display');
    if (!displayEl) return;
    if (!bookingDate) {
        const ssBDNative = document.getElementById('ss-booking-date-native');
        bookingDate = parseISODate(ssBDNative?.value) || new Date();
    }
    const freq = parseInt(document.getElementById('installment-freq')?.value) || 1;
    const m1 = getFirstInstallmentDate(bookingDate, freq);
    displayEl.textContent = formatDisplayDate(m1);
}

/**
 * Calculate the loan end date (final installment date).
 * @param {Date} [bookingDate]
 * @param {number} [loanPeriod]
 * @param {number} [freq=1]
 * @returns {Date|null}
 */
function ssCalculateLoanEndDate(bookingDate, loanPeriod, freq = 1) {
    if (!bookingDate) {
        const ssBDNative = document.getElementById('ss-booking-date-native');
        bookingDate = parseISODate(ssBDNative?.value) || new Date();
    }
    const p = (typeof loanPeriod === 'number' && loanPeriod > 0)
        ? loanPeriod
        : (parseInt(document.getElementById('ss-loan-period')?.value) || 0);
    if (!p || p <= 0) return null;
    const m1 = getFirstInstallmentDate(bookingDate, freq);
    if (!m1) return null;
    // F12: addMonthsClamped is behaviour-identical to the inline setMonth +
    // setDate(0) rollover guard (Jan 31 + 11 months -> Feb 28, not Mar 3).
    return addMonthsClamped(m1, (p - 1) * freq);
}

/**
 * Update the visible Loan End Date display in the Loan Terms card.
 * @param {Date} [bookingDate]
 * @param {number} [loanPeriod]
 */
function ssUpdateLoanEndDateDisplay(bookingDate, loanPeriod) {
    const displayEl = document.getElementById('ss-loan-end-date-display');
    if (!displayEl) return;
    const endDate = ssCalculateLoanEndDate(bookingDate, loanPeriod);
    if (endDate) {
        displayEl.textContent = formatDisplayDate(endDate);
    } else {
        displayEl.textContent = '-';
    }
}

/**
 * Auto-fill loan rate to highest CD1 rate + 2.0% unless manually overridden.
 */
function ssAutoFillLoanRate() {
    if (ssLoanRateManuallyEdited) return;
    const loanRateInput = document.getElementById('ss-loan-rate');
    if (!loanRateInput) return;

    const cd1Rates = ssCd1List
        .map(c => safeParseFloat(c.rate))
        .filter(r => !isNaN(r) && r > 0);

    if (cd1Rates.length === 0) {
        loanRateInput.value = '';
        return;
    }
    const maxCd1 = Math.max(...cd1Rates);
    const suggestedRate = maxCd1 + 2.0;
    loanRateInput.value = suggestedRate.toFixed(2);
}

let ssCd1List = [
    { id: 1, amount: '', redemption: '', rate: '', dateISO: '', maturityISO: '' }
];
let nextSsCd1Id = 2;
let ssLoanRateManuallyEdited = false;

function renderSsCd1List(newIdToAnimate = null) {
    const listEl = document.getElementById('ss-cd1-list');
    if (!listEl) return;

    const lang = getSsLang();
    const bkISO = document.getElementById('ss-booking-date-native')?.value;
    const bkDate = parseISODate(bkISO) || new Date();

    listEl.innerHTML = '';
    ssCd1List.forEach((cd, index) => {
        const row = document.createElement('div');
        row.id = `ss-cd1-card-${cd.id}`;
        row.className = `ss-cd-card p-2.5 bg-white dark:bg-gray-900 rounded-lg border border-green-200 dark:border-green-900/60 shadow-xs transition-all space-y-2.5 ${cd.id === newIdToAnimate ? 'item-enter' : ''}`;

        const rawLabel = lang === 'ar' ? `شهادة ${index + 1}` : `Certificate #${index + 1}`;
        const cdLabel = escapeHtml(rawLabel);

        row.innerHTML = `
            <!-- Card Header: Title & Action Button -->
            <div class="flex items-center justify-between pb-1.5 border-b border-green-100 dark:border-green-900/40">
                <div class="flex items-center gap-2">
                    <span class="text-xs font-bold text-green-900 dark:text-green-200">${cdLabel}</span>
                    <span class="ss-cd-remaining-badge hidden text-[10px] font-bold px-1.5 py-0.5 rounded bg-green-100 dark:bg-green-900/70 text-green-800 dark:text-green-300 text-center whitespace-nowrap"></span>
                </div>
                <div>
                    ${ssCd1List.length > 1 ? `
                    <button type="button" class="ss-cd-remove-btn flex items-center gap-1 text-[11px] font-medium text-gray-400 hover:text-red-500 dark:hover:text-red-400 py-0.5 px-1.5 rounded transition-colors" data-id="${cd.id}" title="${t(lang, 'removeCollateralBtn')}" aria-label="${t(lang, 'removeCollateralBtn')}">
                        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                        <span>${t(lang, 'removeCollateralBtn')}</span>
                    </button>
                    ` : `
                    <button type="button" class="ss-cd-clear-btn flex items-center gap-1 text-[11px] font-medium text-gray-400 hover:text-amber-500 dark:hover:text-amber-400 py-0.5 px-1.5 rounded transition-colors" data-id="${cd.id}" title="${t(lang, 'clearCollateralBtn')}" aria-label="${t(lang, 'clearCollateralBtn')}">
                        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><use href="#icon-x"/></svg>
                        <span>${t(lang, 'clearCollateralBtn')}</span>
                    </button>
                    `}
                </div>
            </div>

            <!-- Row 1: Core Financial Values with Dedicated Field Labels -->
            <div class="grid grid-cols-12 gap-2 items-end">
                <div class="col-span-5 min-w-0">
                    <label class="block text-[10.5px] sm:text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1 whitespace-nowrap truncate" data-lang-key="colHeaderNominal" data-lang-title="collateralNominalLabel" title="${t(lang, 'collateralNominalLabel')}">${t(lang, 'colHeaderNominal')}</label>
                    <div class="input-group h-10 px-2 flex items-center">
                        <input type="text" inputmode="decimal" class="text-input text-xs sm:text-sm font-semibold select-text ss-cd-amount autofit-input p-0 text-center tracking-tight" data-id="${cd.id}" data-autofit="true" data-autofit-max="14" data-autofit-min="10.5" placeholder="100,000" aria-label="${t(lang, 'collateralNominalLabel')}" title="${t(lang, 'collateralNominalLabel')}">
                    </div>
                </div>
                <div class="col-span-4 min-w-0">
                    <label class="block text-[10.5px] sm:text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1 whitespace-nowrap truncate" data-lang-key="colHeaderRedemption" data-lang-title="collateralRedemptionLabel" title="${t(lang, 'collateralRedemptionLabel')}">${t(lang, 'colHeaderRedemption')}</label>
                    <div class="input-group h-10 px-2 flex items-center">
                        <input type="text" inputmode="decimal" class="text-input text-xs sm:text-sm font-semibold select-text ss-cd-redemption autofit-input p-0 text-center tracking-tight" data-id="${cd.id}" data-autofit="true" data-autofit-max="14" data-autofit-min="10.5" placeholder="90,000" aria-label="${t(lang, 'collateralRedemptionLabel')}" title="${t(lang, 'collateralRedemptionLabel')}">
                    </div>
                </div>
                <div class="col-span-3 min-w-0">
                    <label class="block text-[10.5px] sm:text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1 whitespace-nowrap truncate" data-lang-key="colHeaderRate" data-lang-title="collateralRateLabel" title="${t(lang, 'collateralRateLabel')}">${t(lang, 'colHeaderRate')}</label>
                    <div class="input-group h-10 px-2 flex items-center">
                        <input type="text" inputmode="decimal" class="text-input text-xs sm:text-sm font-semibold select-text ss-cd-rate autofit-input p-0 text-center tracking-tight" data-id="${cd.id}" data-autofit="true" data-autofit-max="14" data-autofit-min="10.5" placeholder="19.0" aria-label="${t(lang, 'colHeaderRate')}" title="${t(lang, 'colHeaderRate')}">
                    </div>
                </div>
            </div>
            <p id="ss-cd-redemption-error-${cd.id}" class="text-[11px] font-medium text-red-500 dark:text-red-400 hidden pt-0.5 leading-snug" role="alert"></p>

            <!-- Row 2: Date Fields with Dedicated Field Labels -->
            <div class="pt-2 border-t border-green-100/80 dark:border-green-900/40 grid grid-cols-12 gap-2 items-end">
                <div class="col-span-6">
                    <label class="block text-[10.5px] sm:text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1 whitespace-nowrap truncate" data-lang-key="maturityDateLabel">${t(lang, 'maturityDateLabel')}</label>
                    <div class="input-group relative h-10 px-2 flex items-center" title="${t(lang, 'maturityDateLabel')}">
                        <input type="text" inputmode="numeric" dir="ltr" class="text-input text-xs sm:text-sm font-medium flex-1 min-w-0 select-text z-10 ss-cd-maturity-display autofit-input p-0 w-full tracking-tight" data-id="${cd.id}" data-autofit="true" data-autofit-max="13" data-autofit-min="10" placeholder="DD/MM/YYYY" maxlength="10" autocomplete="off" aria-label="${t(lang, 'maturityDateLabel')}" title="${t(lang, 'maturityDateLabel')}">
                        <button type="button" class="ss-cd-maturity-picker-btn absolute end-1 top-1 bottom-1 w-8 flex items-center justify-center cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700 rounded-md z-20 transition-colors" data-id="${cd.id}" aria-label="Open maturity date picker">
                            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" class="text-gray-400 pointer-events-none" aria-hidden="true">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                            </svg>
                            <input type="date" class="ss-cd-maturity-native absolute inset-0 opacity-0 w-full h-full pointer-events-none" tabindex="-1" data-id="${cd.id}">
                        </button>
                    </div>
                </div>
                <div class="col-span-6">
                    <label class="block text-[10.5px] sm:text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1 whitespace-nowrap truncate" data-lang-key="nextCouponDateLabel">${t(lang, 'nextCouponDateLabel')}</label>
                    <div class="input-group relative h-10 px-2 flex items-center" title="${t(lang, 'nextCouponDateLabel')}">
                        <input type="text" inputmode="numeric" dir="ltr" class="text-input text-xs sm:text-sm font-medium flex-1 min-w-0 select-text z-10 ss-cd-date-display autofit-input p-0 w-full tracking-tight" data-id="${cd.id}" data-autofit="true" data-autofit-max="13" data-autofit-min="10" placeholder="DD/MM/YYYY" maxlength="10" autocomplete="off" aria-label="${t(lang, 'nextCouponDateLabel')}" title="${t(lang, 'nextCouponDateLabel')}">
                        <button type="button" class="ss-cd-picker-btn absolute end-1 top-1 bottom-1 w-8 flex items-center justify-center cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700 rounded-md z-20 transition-colors" data-id="${cd.id}" aria-label="Open date picker">
                            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" class="text-gray-400 pointer-events-none" aria-hidden="true">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                            </svg>
                            <input type="date" class="ss-cd-date-native absolute inset-0 opacity-0 w-full h-full pointer-events-none" tabindex="-1" data-id="${cd.id}">
                        </button>
                    </div>
                </div>
            </div>
        `;

        const amountInput = row.querySelector('.ss-cd-amount');
        const redemptionInput = row.querySelector('.ss-cd-redemption');
        const rateInput = row.querySelector('.ss-cd-rate');
        const dateDisplay = row.querySelector('.ss-cd-date-display');
        const dateNative = row.querySelector('.ss-cd-date-native');
        const pickerBtn = row.querySelector('.ss-cd-picker-btn');
        const matDisplay = row.querySelector('.ss-cd-maturity-display');
        const matNative = row.querySelector('.ss-cd-maturity-native');
        const matPickerBtn = row.querySelector('.ss-cd-maturity-picker-btn');
        const removeBtn = row.querySelector('.ss-cd-remove-btn');
        const clearBtn = row.querySelector('.ss-cd-clear-btn');

        if (amountInput) amountInput.value = cd.amount || '';
        if (redemptionInput) redemptionInput.value = cd.redemption || '';
        if (rateInput) rateInput.value = cd.rate || '';

        const validateSsCdRedemption = () => {
            const a = safeParseFloat(amountInput?.value);
            const red = safeParseFloat(redemptionInput?.value);
            const grp = redemptionInput?.parentElement;
            const errEl = row.querySelector(`#ss-cd-redemption-error-${cd.id}`);
            const msg = t(getSsLang(), 'errorRedemptionExceedsNominal');
            if (!isNaN(a) && a > 0 && !isNaN(red) && red > a) {
                if (grp) grp.classList.add('error-state');
                if (redemptionInput) {
                    redemptionInput.setAttribute('aria-invalid', 'true');
                    redemptionInput.setAttribute('aria-describedby', `ss-cd-redemption-error-${cd.id}`);
                    redemptionInput.title = msg;
                }
                if (errEl) {
                    errEl.textContent = msg;
                    errEl.classList.remove('hidden');
                }
                return false;
            } else {
                if (grp) grp.classList.remove('error-state');
                if (redemptionInput) {
                    redemptionInput.removeAttribute('aria-invalid');
                    redemptionInput.removeAttribute('aria-describedby');
                    redemptionInput.title = t(getSsLang(), 'collateralRedemptionLabel');
                }
                if (errEl) {
                    errEl.textContent = '';
                    errEl.classList.add('hidden');
                }
                return true;
            }
        };

        validateSsCdRedemption();

        const adjustAmountFontSize = (input) => {
            if (!input) return;
            autoFitInputText(input, 14, 10.5);
        };

        // Seed Next Coupon date if available
        if (cd.dateISO && dateNative) seedDateField(parseISODate(cd.dateISO), dateNative, dateDisplay);

        // Seed Maturity date if available
        if (cd.maturityISO && matNative) seedDateField(parseISODate(cd.maturityISO), matNative, matDisplay);

        // Initial badge update
        updateRemainingBadge(cd, row);

        if (amountInput) {
            adjustAmountFontSize(amountInput);
            amountInput.addEventListener('input', (e) => {
                formatCurrencyInput(e.target);
                adjustAmountFontSize(e.target);
                cd.amount = e.target.value;
                validateSsCdRedemption();
                markSsStaleIfSolved();
                const p = parseInt(document.getElementById('ss-loan-period')?.value) || 36;
                updateTenorAdvisoryAndMatchButton(p);
            });
        }

        if (redemptionInput) {
            adjustAmountFontSize(redemptionInput);
            redemptionInput.addEventListener('input', (e) => {
                formatCurrencyInput(e.target);
                adjustAmountFontSize(e.target);
                cd.redemption = e.target.value;
                validateSsCdRedemption();
                markSsStaleIfSolved();
            });
        }

        if (rateInput) {
            adjustAmountFontSize(rateInput);
            rateInput.addEventListener('input', (e) => {
                validateRateInput(e.target);
                adjustAmountFontSize(e.target);
                cd.rate = e.target.value;
                ssAutoFillLoanRate();
                markSsStaleIfSolved();
            });
            rateInput.addEventListener('blur', (e) => {
                formatRateInputBlur(e.target);
                adjustAmountFontSize(e.target);
                cd.rate = e.target.value;
                ssAutoFillLoanRate();
                markSsStaleIfSolved();
            });
        }

        const syncInterestDateFromMaturityDate = (maturityIsoStr) => {
            if (!maturityIsoStr) return;
            const mDay = parseISODate(maturityIsoStr)?.getDate();
            if (!mDay) return;

            const bkISO = document.getElementById('ss-booking-date-native')?.value;
            const bkDate = parseISODate(bkISO) || new Date();

            const accrual = ssAccrualStartDate(bkDate);
            let target = new Date(accrual.getFullYear(), accrual.getMonth(), mDay);
            if (target.getMonth() !== accrual.getMonth()) target.setDate(0);

            // If coupon day is on or before accrual date, coupon falls in the following month
            if (target <= accrual) {
                target = addMonthsClamped(new Date(accrual.getFullYear(), accrual.getMonth(), mDay), 1);
            }

            cd.dateISO = formatISODate(target);
            seedDateField(target, dateNative, dateDisplay);
            updateSelfSufficient();
        };

        if (matDisplay && matNative) {
            initDateInput(matDisplay, matNative);
            matNative.addEventListener('change', () => {
                cd.maturityISO = matNative.value;
                syncInterestDateFromMaturityDate(cd.maturityISO);
                updateRemainingBadge(cd, row);
                const p = parseInt(document.getElementById('ss-loan-period')?.value) || 36;
                updateTenorAdvisoryAndMatchButton(p);
            });
        }

        if (matPickerBtn && matDisplay && matNative) {
            matPickerBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                haptic('light');
                // v2.9.50 (Phase 8): the matNative 'change' listener above
                // does the maturity sync — the helper's dispatch runs it.
                openDatePickerFor(matDisplay, matNative, getSsLang(), { launcher: matPickerBtn });
            });
        }

        if (dateDisplay && dateNative) {
            initDateInput(dateDisplay, dateNative);
            dateNative.addEventListener('change', () => {
                cd.dateISO = dateNative.value;
                updateSelfSufficient();
            });
        }

        if (pickerBtn && dateDisplay && dateNative) {
            pickerBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                haptic('light');
                // v2.9.50 (Phase 8): the dateNative 'change' listener above
                // does the date sync — the helper's dispatch runs it.
                openDatePickerFor(dateDisplay, dateNative, getSsLang(), { launcher: pickerBtn });
            });
        }

        if (removeBtn) {
            removeBtn.addEventListener('click', () => {
                haptic('light');
                row.classList.remove('item-enter');
                row.classList.add('item-exit');
                setTimeout(() => {
                    ssCd1List = ssCd1List.filter(c => c.id !== cd.id);
                    renderSsCd1List();
                    const p = parseInt(document.getElementById('ss-loan-period')?.value) || 36;
                    updateTenorAdvisoryAndMatchButton(p);
                    ssAutoFillLoanRate();
                    markSsStaleIfSolved();
                }, 240);
            });
        }

        if (clearBtn) {
            clearBtn.addEventListener('click', () => {
                haptic('light');
                cd.amount = '';
                cd.redemption = '';
                cd.rate = '';

                // Reset dates to defaults from booking date
                const bkISO = document.getElementById('ss-booking-date-native')?.value;
                const bkDate = parseISODate(bkISO) || new Date();
                const defaultDate = bkDate ? ssDefaultCdInterestDate(bkDate) : new Date();
                const defaultMat = bkDate ? ssDefaultCdMaturityDate(bkDate, defaultDate) : new Date();
                cd.dateISO = formatISODate(defaultDate);
                cd.maturityISO = formatISODate(defaultMat);

                renderSsCd1List();
                const p = parseInt(document.getElementById('ss-loan-period')?.value) || 36;
                updateTenorAdvisoryAndMatchButton(p);
                ssAutoFillLoanRate();
                updateSelfSufficient();
            });
        }

        listEl.appendChild(row);
    });

    autoFitAllInputs(listEl);
}

/**
 * Initialize self-sufficient mode: wire toggle, calc button, auto-populate
 * fields, and set defaults. Must be called once from app.js setupEventListeners.
 */
function initSelfSufficient(appState, dateInputs, formInputs, animateToggleBounce, appCalculateFn) {
    _ssAppState = appState;
    _ssDateInputs = dateInputs;
    _ssFormInputs = formInputs;
    _ssAppCalculate = appCalculateFn;

    // --- Toggle expand/collapse ---
    const ssToggle = document.getElementById('self-sufficient-toggle');
    if (ssToggle) {
        const ssSection = document.getElementById('self-sufficient-section');
        ssToggle.addEventListener('change', (e) => {
            // Beta tabs: the switch is hidden and stays checked — the tab IS
            // the section, so an uncheck is refused and the section stays open.
            if (_ssInTabs() && !e.target.checked) {
                e.target.checked = true;
                return;
            }
            haptic('medium');
            animateToggleBounce(e.target);

            if (e.target.checked) {
                // 1. Ensure loan type is secured (as SS mode requires secured collateral)
                window.setLoanType('secured', { immediate: true });

                // 2. Expand immediately with 300ms animation (identical to early-settlement & advanced-section)
                ssSection.classList.remove('max-h-0', 'opacity-0');
                const targetHeight = Math.max(ssSection.scrollHeight, 900);
                ssSection.style.maxHeight = (targetHeight + 200) + 'px';
                ssSection.classList.add('opacity-100');
                requestAnimationFrame(() => {
                    autoFitAllInputs(ssSection);
                });

                // Allow dynamic growth after transition completes without setting 'none' (which breaks close transitions)
                setTimeout(() => {
                    if (ssToggle.checked) {
                        ssSection.style.maxHeight = '4000px';
                    }
                }, 350);

                // 3. Smoothly scroll directly to the Self-Sufficient mode card & input fields
                const targetCard = ssSection.closest('.rounded-xl') || ssSection;
                const doScroll = () => {
                    const navEl = document.querySelector('nav');
                    const navH = navEl ? navEl.offsetHeight : 64;
                    const toastEl = document.getElementById('message-box');
                    const toastVisible = toastEl && !toastEl.classList.contains('hidden') && toastEl.classList.contains('opacity-100');
                    const toastBottom = toastVisible ? toastEl.getBoundingClientRect().bottom + 8 : 0;
                    const clearance = Math.max(navH + 12, toastBottom);

                    const targetTop = targetCard.getBoundingClientRect().top + (window.pageYOffset || document.documentElement.scrollTop);
                    const scrollDest = Math.max(0, targetTop - clearance);

                    targetCard.style.scrollMarginTop = clearance + 'px';
                    window.scrollTo({ top: scrollDest, behavior: 'smooth' });
                };

                // Trigger scroll immediately and re-anchor as layout finishes rendering
                requestAnimationFrame(doScroll);
                setTimeout(doScroll, 100);
                setTimeout(doScroll, 320);
            } else {
                // Smooth Close Animation:
                // Lock exact scrollHeight in pixels so CSS can interpolate down to 0
                ssSection.style.maxHeight = ssSection.scrollHeight + 'px';
                void ssSection.offsetHeight; // Force reflow
                ssSection.classList.add('max-h-0', 'opacity-0');
                ssSection.style.maxHeight = '0px';
                ssSection.classList.remove('opacity-100');
            }
        });
        // Beta tabs: the section is always open — expand it at init, with
        // no loan-type change and no scroll (those belong to the write-back).
        if (_ssInTabs() && ssToggle.checked) {
            ssSection.classList.remove('max-h-0', 'opacity-0');
            ssSection.style.maxHeight = '4000px';
            ssSection.classList.add('opacity-100');
        }
    }

    // --- Calc button ---
    const ssCalcBtn = document.getElementById('self-sufficient-calc-btn');
    if (ssCalcBtn) {
        ssCalcBtn.addEventListener('click', () => {
            haptic('light');
            updateSelfSufficient(true);
        });
    }

    // --- Section Reset button ---
    const ssResetBtn = document.getElementById('self-sufficient-reset-btn');
    if (ssResetBtn) {
        ssResetBtn.addEventListener('click', () => {
            haptic('medium');
            resetSelfSufficient(true);
            showToast(t(getSsLang(), 'toastSectionReset'), 'info');
        });
    }

    // --- Offer Action Buttons (Copy & Print) ---
    const ssCopyBtn = document.getElementById('ss-copy-btn');
    if (ssCopyBtn) {
        ssCopyBtn.addEventListener('click', () => {
            haptic('light');
            window.copySelfSufficientOffer();
        });
    }

    const ssPrintBtn = document.getElementById('ss-print-btn');
    if (ssPrintBtn) {
        ssPrintBtn.addEventListener('click', () => {
            haptic('light');
            window.printSelfSufficientOffer();
        });
    }

    // --- Add CD1 Button ---
    const addCd1Btn = document.getElementById('ss-add-cd-btn');
    if (addCd1Btn) {
        addCd1Btn.addEventListener('click', () => {
            haptic('light');
            const bkISO = document.getElementById('ss-booking-date-native')?.value;
            const bkDate = parseISODate(bkISO) || new Date();
            const defaultDate = bkDate ? ssDefaultCdInterestDate(bkDate) : new Date();
            const defaultMat = bkDate ? ssDefaultCdMaturityDate(bkDate, defaultDate) : new Date();

            const newId = nextSsCd1Id++;
            ssCd1List.push({
                id: newId,
                amount: '',
                redemption: '',
                rate: '',
                dateISO: formatISODate(defaultDate),
                maturityISO: formatISODate(defaultMat)
            });
            renderSsCd1List(newId);
            const p = parseInt(document.getElementById('ss-loan-period')?.value) || 36;
            updateTenorAdvisoryAndMatchButton(p);
            markSsStaleIfSolved();
        });
    }

    // --- Clear All CD1 Button ---
    const clearCd1Btn = document.getElementById('ss-clear-cd-btn');
    if (clearCd1Btn) {
        clearCd1Btn.addEventListener('click', () => {
            haptic('medium');
            const bkISO = document.getElementById('ss-booking-date-native')?.value;
            const bkDate = parseISODate(bkISO) || new Date();
            const defaultDate = bkDate ? ssDefaultCdInterestDate(bkDate) : new Date();
            const defaultMat = bkDate ? ssDefaultCdMaturityDate(bkDate, defaultDate) : new Date();

            ssCd1List = [{
                id: 1,
                amount: '',
                redemption: '',
                rate: '',
                dateISO: formatISODate(defaultDate),
                maturityISO: formatISODate(defaultMat)
            }];
            nextSsCd1Id = 2;
            renderSsCd1List();
            const p = parseInt(document.getElementById('ss-loan-period')?.value) || 36;
            updateTenorAdvisoryAndMatchButton(p);
            ssAutoFillLoanRate();
            updateSelfSufficient();
        });
    }

    // Track manual edits on CD2 Rate and Loan Rate
    const ssTd2RateInput = document.getElementById('td2-rate');
    if (ssTd2RateInput) {
        ssTd2RateInput.addEventListener('input', () => {
            markSsStaleIfSolved();
        });
    }
    const ssLoanRateInput = document.getElementById('ss-loan-rate');
    if (ssLoanRateInput) {
        ssLoanRateInput.addEventListener('input', (e) => {
            if (!e.target.value || e.target.value.trim() === '') {
                ssLoanRateManuallyEdited = false;
                ssAutoFillLoanRate();
            } else {
                ssLoanRateManuallyEdited = true;
            }
            markSsStaleIfSolved();
        });
    }

    // --- Set defaults: Period, Admin Fees, Stamp Rate ---
    const ssLoanPeriodInput = document.getElementById('ss-loan-period');
    const ssAdminFeesInput = document.getElementById('ss-admin-fees');
    const ssStampRateInput = document.getElementById('ss-stamp-rate');
    if (ssLoanPeriodInput && !ssLoanPeriodInput.value) ssLoanPeriodInput.value = '36';
    // v2.9.53 (SS-stale): these three have no other listeners.
    if (ssLoanPeriodInput) ssLoanPeriodInput.addEventListener('input', markSsStaleIfSolved);
    if (ssAdminFeesInput) ssAdminFeesInput.addEventListener('input', markSsStaleIfSolved);
    if (ssStampRateInput) ssStampRateInput.addEventListener('input', markSsStaleIfSolved);
    if (ssAdminFeesInput && !ssAdminFeesInput.value) ssAdminFeesInput.value = '1';
    if (ssStampRateInput && !ssStampRateInput.value) ssStampRateInput.value = '0.2';

    if (ssLoanPeriodInput) {
        ssLoanPeriodInput.addEventListener('input', () => {
            const p = parseInt(ssLoanPeriodInput.value) || 0;
            updateTenorAdvisoryAndMatchButton(p);
        });
    }

    // --- Quick Match CD1 Tenor Button ---
    const matchCd1Btn = document.getElementById('ss-match-cd1-btn');
    if (matchCd1Btn) {
        matchCd1Btn.addEventListener('click', () => {
            haptic('light');
            const bkISO = document.getElementById('ss-booking-date-native')?.value;
            const bkDate = parseISODate(bkISO) || new Date();

            const candidateTenors = ssCd1List
                .map(c => {
                    const matDate = parseISODate(c.maturityISO);
                    return matDate ? ssCalculateRemainingMonths(bkDate, matDate) : null;
                })
                .filter(m => m !== null && m > 0);

            if (candidateTenors.length > 0) {
                const minMaturity = Math.min(...candidateTenors);
                const periodInput = document.getElementById('ss-loan-period');
                if (periodInput) {
                    periodInput.value = String(minMaturity);
                    updateTenorAdvisoryAndMatchButton(minMaturity);
                    updateSelfSufficient();
                }
            }
        });
    }

    // --- SS Booking Date: seed with today, wire text input & picker ---
    const ssBDDisplay = document.getElementById('ss-booking-date-display');
    const ssBDNative  = document.getElementById('ss-booking-date-native');

    if (ssBDNative && !ssBDNative.value) seedDateField(new Date(), ssBDNative, ssBDDisplay);

    if (ssBDDisplay && ssBDNative) {
        initDateInput(ssBDDisplay, ssBDNative);
    }

    const ssBDPickerBtn = document.getElementById('ss-booking-date-picker-btn');
    if (ssBDPickerBtn && ssBDDisplay && ssBDNative) {
        ssBDPickerBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            haptic('light');
            openDatePickerFor(ssBDDisplay, ssBDNative, getSsLang(), { launcher: ssBDPickerBtn });
        });
    }

    // --- CD₂ Interest Date field ---
    const ssCD2Display = document.getElementById('ss-cd2-interest-date-display');
    const ssCD2Native  = document.getElementById('ss-cd2-interest-date-native');

    function seedCd2DateFromBooking(bkDate) {
        const cdDate = ssDefaultCdInterestDate(bkDate);
        if (ssCD2Native && !ssCD2Native.value) seedDateField(cdDate, ssCD2Native, ssCD2Display);
    }

    if (ssBDNative && ssBDNative.value) {
        const bd = parseISODate(ssBDNative.value);
        if (bd) seedCd2DateFromBooking(bd);
    }

    if (ssBDNative) {
        ssBDNative.addEventListener('change', () => {
            const bd = parseISODate(ssBDNative.value);
            if (!bd) return;
            const cdDate = ssDefaultCdInterestDate(bd);
            seedDateField(cdDate, ssCD2Native, ssCD2Display);

            const matDate = ssDefaultCdMaturityDate(bd, cdDate);

            // Also re-seed unedited CD1 dates
            ssCd1List.forEach(c => {
                if (!c.dateISO || c.dateISO === '') c.dateISO = formatISODate(cdDate);
                if (!c.maturityISO || c.maturityISO === '') c.maturityISO = formatISODate(matDate);
            });
            renderSsCd1List();
            const p = parseInt(document.getElementById('ss-loan-period')?.value) || 36;
            updateTenorAdvisoryAndMatchButton(p);
            ssUpdateFirstInstDateDisplay(bd);
            markSsStaleIfSolved();
        });
    }

    if (ssCD2Display && ssCD2Native) initDateInput(ssCD2Display, ssCD2Native);

    const ssCD2PickerBtn = document.getElementById('ss-cd2-interest-date-picker-btn');
    if (ssCD2PickerBtn && ssCD2Display && ssCD2Native) {
        ssCD2PickerBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            haptic('light');
            openDatePickerFor(ssCD2Display, ssCD2Native, getSsLang(), { launcher: ssCD2PickerBtn });
        });
    }
    // v2.9.53 (SS-stale): the CD2 date has no change listener of its own.
    if (ssCD2Native) ssCD2Native.addEventListener('change', markSsStaleIfSolved);

    // Initial render of CD1 list with default dates
    const initialBkDate = parseISODate(ssBDNative?.value) || new Date();
    const initialCdDate = initialBkDate ? ssDefaultCdInterestDate(initialBkDate) : new Date();
    ssCd1List[0].dateISO = formatISODate(initialCdDate);

    const initialMatDate = initialBkDate ? ssDefaultCdMaturityDate(initialBkDate, initialCdDate) : new Date();
    ssCd1List[0].maturityISO = formatISODate(initialMatDate);

    renderSsCd1List();
    updateTenorAdvisoryAndMatchButton(36);
    ssUpdateFirstInstDateDisplay(initialBkDate);
    ssAutoFillLoanRate();
}

/**
 * Core self-sufficient calculation and UI update.
 */
function updateSelfSufficient(showError = false) {
    // v2.9.18 (#31): guard the toggle read — a missing element used to throw.
    const ssToggleEl = document.getElementById('self-sufficient-toggle');
    if (!ssToggleEl || !ssToggleEl.checked) return;
    if (updateSelfSufficient._fromSolver) return;

    const ssResults = document.getElementById('self-sufficient-results');
    const ssError = document.getElementById('error-self-sufficient');
    const td2RateInput = document.getElementById('td2-rate');
    const ssLoanRateInput = document.getElementById('ss-loan-rate');
    const ssLoanPeriodInput = document.getElementById('ss-loan-period');

    const td2R = safeParseFloat(td2RateInput?.value);
    const loanRate = safeParseFloat(ssLoanRateInput?.value);
    const loanPeriod = parseInt(ssLoanPeriodInput?.value) || 0;

    // Update tenor advisory and match button for current period
    updateTenorAdvisoryAndMatchButton(loanPeriod);

    // 0. Block calculation if any CD1 has Redemption Value > Nominal Value
    const hasRedemptionError = ssCd1List.some(c => {
        const nom = safeParseFloat(c.amount) || 0;
        const red = safeParseFloat(c.redemption) || 0;
        return nom > 0 && red > nom;
    });

    if (hasRedemptionError) {
        _ssLastSolution = null;
        _ssLastInputs = null;
        clearSsStale();
        if (ssResults) {
            setPanelVisible(ssResults, false, { mode: 'inline' });
        }
        if (showError) {
            if (ssError) {
                ssError.textContent = t(getSsLang(), 'errorRedemptionExceedsNominal');
                ssError.classList.remove('hidden');
            }
            haptic('error');
            document.querySelectorAll('#ss-cd1-list .error-state').forEach(el => {
                const grp = el.closest('.input-group') || el;
                grp.classList.remove('animate-shake');
                void grp.offsetWidth;
                grp.classList.add('animate-shake');
            });
        }
        return;
    }

    // 1. Validate CD1 collaterals
    const validCd1s = ssCd1List
        .map(c => ({
            amount: safeParseFloat(c.amount) || 0,
            redemption: safeParseFloat(c.redemption) || 0,
            rate: safeParseFloat(c.rate) || 0,
            date: parseISODate(c.dateISO)
        }))
        .filter(c => c.amount > 0 && c.rate > 0);

    if (validCd1s.length === 0 || isNaN(loanRate) || loanRate <= 0 || isNaN(loanPeriod) || loanPeriod <= 0 || isNaN(td2R) || td2R <= 0) {
        _ssLastSolution = null;
        _ssLastInputs = null;
        clearSsStale();
        if (ssResults) {
            setPanelVisible(ssResults, false, { mode: 'inline' });
        }
        const holdRow = document.getElementById('ss-hold-amount-row');
        if (holdRow) holdRow.classList.add('hidden');
        if (showError && ssError) {
            ssError.textContent = t(getSsLang(), 'errorCheckInputs');
            ssError.classList.remove('hidden');
        }
        return;
    }

    const maxCd1Rate = Math.max(...validCd1s.map(c => c.rate));

    // 2. Build dates
    // v2.9.19 (F14): self-sufficient is advanced-only BY DESIGN — the
    // function forces the advanced toggle on (step 5 below), because the
    // solver needs stamp rate / admin fees / the first-installment date.
    // This used to be a silent `const isAdvanced = true;` with no
    // explanation; the invariant is now stated here.
    const isAdvanced = true;
    let bookingDate = new Date();
    const ssBDNative = document.getElementById('ss-booking-date-native');
    if (ssBDNative && ssBDNative.value) {
        bookingDate = parseISODate(ssBDNative.value) || new Date();
    }

    // v2.9.17 (#12): freq is read before m1_Date so a quarterly loan
    // gets the quarterly first-installment date.
    const freq = parseInt(document.getElementById('installment-freq')?.value) || 1;
    const m1_Date = getFirstInstallmentDate(bookingDate, freq);

    const stampRate = parseFloat(document.getElementById('ss-stamp-rate').value) || 0;
    const adminFees = parseFloat(document.getElementById('ss-admin-fees').value) || 0;

    // 3. Call solver with multi-CD1 array


    const cd1FirstDate = validCd1s[0]?.date || null;
    const cd2FirstDate = parseISODate(document.getElementById('ss-cd2-interest-date-native')?.value);

    const solution = solveTdLoan(
        validCd1s, maxCd1Rate, loanRate, loanPeriod,
        { bookingDate, m1_Date, isAdvanced },
        stampRate, adminFees, td2R, freq,
        cd1FirstDate, cd2FirstDate
    );

    // Check the collateral limit FIRST: solveTdLoan now returns
    // valid:false (with exceedsCollateralLimit:true) when the only
    // self-sufficient solution exceeds 90% of collateral. The specific
    // 90%-limit message must win over the generic "no solution" one.
    if (solution.exceedsCollateralLimit) {
        _ssLastSolution = null;
        _ssLastInputs = null;
        clearSsStale();
        if (ssResults) {
            setPanelVisible(ssResults, false, { mode: 'inline' });
        }
        const holdRow = document.getElementById('ss-hold-amount-row');
        if (holdRow) holdRow.classList.add('hidden');
        if (showError && ssError) {
            const rawMsg = t(getSsLang(), 'ssErrorExceeds90Collateral');
            const msg = rawMsg
                .replace('{max}', fmt(solution.maxAllowedLoan))
                .replace('{gross}', fmt(solution.grossLoan));
            ssError.textContent = msg;
            ssError.classList.remove('hidden');
        }
        return;
    }

    if (!solution.valid) {
        _ssLastSolution = null;
        _ssLastInputs = null;
        clearSsStale();
        if (ssResults) {
            setPanelVisible(ssResults, false, { mode: 'inline' });
        }
        const holdRow = document.getElementById('ss-hold-amount-row');
        if (holdRow) holdRow.classList.add('hidden');
        if (showError && ssError) {
            ssError.textContent = t(getSsLang(), 'ssErrorNoSolution');
            ssError.classList.remove('hidden');
        }
        return;
    }

    // 4. Save state & Display results
    solution.maxCd1Rate = maxCd1Rate;
    _ssLastSolution = solution;
    _ssLastInputs = {
        validCd1s,
        maxCd1Rate,
        loanRate,
        loanPeriod,
        td2R,
        bookingDate,
        freq
    };
    clearSsStale();

    if (ssResults) {
        setPanelVisible(ssResults, true, { mode: 'inline' });
    }
    if (ssError) ssError.classList.add('hidden');

    // v2.9.18 (#31): set a result display's text only if it exists.
    const setSsText = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.textContent = value;
    };

    setSsText('ss-gross-loan-display', fmt(solution.grossLoan));

    // Collateral Hold Amount for single CD1
    const holdRow = document.getElementById('ss-hold-amount-row');
    const holdDisplay = document.getElementById('ss-hold-amount-display');
    if (holdRow && holdDisplay) {
        if (validCd1s.length === 1 && solution.grossLoan > 0) {
            const cd = validCd1s[0];
            const n = cd.amount;
            const r = cd.redemption > 0 ? cd.redemption : (n * 0.90);
            const hold = calculateHoldAmount(n, r, solution.grossLoan);
            holdDisplay.textContent = fmt(hold);
            holdRow.classList.remove('hidden');
        } else {
            holdDisplay.textContent = '-';
            holdRow.classList.add('hidden');
        }
    }

    setSsText('ss-td2-display', fmt(solution.td2));
    setSsText('ss-term-display', loanPeriod + t(getSsLang(), 'monthsUnitWord'));
    setSsText('ss-admin-fees-display', fmt(solution.adminFeesAmount));


    setSsText('ss-monthly-interest-display', fmt(solution.monthlyTdInterest));
    setSsText('ss-installment-display', fmt(solution.installment));

    const surplusEl = document.getElementById('ss-monthly-surplus-display');
    if (surplusEl) {
        surplusEl.textContent = fmt(solution.monthlySurplus);
        surplusEl.className = `ss-offer-hero-value select-text ${solution.monthlySurplus >= 0 ? 'text-green-600' : 'text-red-600'}`;
    }

    const bufferRow = document.getElementById('ss-first-inst-buffer-row');
    const bufferDisplay = document.getElementById('ss-first-inst-buffer-display');
    if (bufferRow && bufferDisplay) {
        const buf = solution.firstInstBuffer || 0;
        if (buf > 0) {
            bufferDisplay.textContent = fmt(buf);
            bufferRow.classList.remove('hidden');
        } else {
            bufferDisplay.textContent = '-';
            bufferRow.classList.add('hidden');
        }
    }

    document.getElementById('ss-total-stamp-display').textContent = fmt(solution.totalStamp);
    document.getElementById('ss-total-tds-display').textContent = fmt(solution.totalTdsAtEnd);
    document.getElementById('ss-simple-alt-display').textContent = fmt(solution.simpleInterestAlt);

    setSsText('ss-total-funds-display', fmt(solution.totalTdsAtEnd + solution.monthlySurplus * loanPeriod));

    const benefitEl = document.getElementById('ss-net-benefit-display');
    benefitEl.textContent = fmt(solution.netBenefit);
    benefitEl.className = `ss-offer-card-hero-value select-text ${solution.netBenefit >= 0 ? 'text-green-600' : 'text-red-600'}`;

    const vsLabel = t(getSsLang(), 'vsLabel');
    document.getElementById('ss-effective-rate-display').textContent = solution.effectiveRate.toFixed(2) + '%  (' + vsLabel + ' ' + maxCd1Rate.toFixed(2) + '%)';

    // 5. Write the solution back into the main calculator when the user
    // clicked SS Calculate. Beta tabs: fill the form and jump to the
    // calculator tab WITHOUT auto-calculating (the Flutter rule) — the user
    // presses CALCULATE there. The filled fields fire input/change so the
    // shown summary is marked stale (dim + banner) instead of silently
    // showing the previous loan's numbers.
    if (showError) {
        // The SS solution needs a secured loan (the old toggle did this on
        // open; in tab mode the write-back does it).
        if (typeof window.setLoanType === 'function') {
            window.setLoanType('secured', { immediate: true });
        }
        _ssFormInputs.rate.value = String(loanRate);
        _ssFormInputs.period.value = String(loanPeriod);

        const ssBDNativeSync = document.getElementById('ss-booking-date-native');
        if (ssBDNativeSync && ssBDNativeSync.value && _ssDateInputs.startNative) {
            _ssDateInputs.startNative.value = ssBDNativeSync.value;
            _ssDateInputs.startNative.dispatchEvent(new Event('change'));
        }
        const currentAmount = safeParseFloat(_ssFormInputs.amount.value);
        if (currentAmount !== solution.grossLoan) {
            _ssFormInputs.amount.value = String(solution.grossLoan);
            formatCurrencyInput(_ssFormInputs.amount);
        }

        // Auto-fill CD1 into main collaterals table
        window.setMainCollateralsFromCd1(validCd1s);

        updateSelfSufficient._fromSolver = true;
        try {
            const mainAdminFees = document.getElementById('admin-fees');
            const mainStampRate = document.getElementById('stamp-rate');
            if (mainAdminFees) mainAdminFees.value = adminFees > 0 ? String(adminFees) : '';
            if (mainStampRate) mainStampRate.value = stampRate > 0 ? String(stampRate) : '';
            const advToggle = document.getElementById('advanced-toggle');
            if (advToggle && !advToggle.checked) {
                advToggle.checked = true;
                advToggle.dispatchEvent(new Event('change'));
            }
            // Beta tabs: NO auto-calculate — mark the shown summary stale
            // (the filled values no longer match it) and jump to the
            // calculator tab. Main mode keeps the old auto-calculate.
            if (_ssInTabs()) {
                [_ssFormInputs.amount, _ssFormInputs.rate, _ssFormInputs.period].forEach((el) => {
                    if (!el) return;
                    el.dispatchEvent(new Event('input', { bubbles: true }));
                    el.dispatchEvent(new Event('change', { bubbles: true }));
                });
                if (typeof window.switchAppTab === 'function') window.switchAppTab('calculator');
            } else {
                _ssAppCalculate();
            }
        } finally {
            updateSelfSufficient._fromSolver = false;
        }

        if (ssResults && !_ssInTabs()) {
            const doScroll = () => {
                const navEl = document.querySelector('nav');
                const navH  = navEl ? navEl.offsetHeight : 0;
                const toastEl = document.getElementById('message-box');
                const toastVisible = toastEl && !toastEl.classList.contains('hidden') && toastEl.classList.contains('opacity-100');
                const toastBottom = toastVisible ? toastEl.getBoundingClientRect().bottom + 8 : 0;
                const clearance = Math.max(navH + 8, toastBottom);
                const top = ssResults.getBoundingClientRect().top + window.scrollY - clearance;
                window.scrollTo({ top, behavior: 'smooth' });
            };
            setTimeout(doScroll, 300);
        }
    }
}

/**
 * Reset self-sufficient fields and UI to default state.
 * Called from resetApp in app.js or from the section reset button.
 */
function resetSelfSufficient(keepExpanded = false) {
    const ssTd2RateInput = document.getElementById('td2-rate');
    const ssLoanRateInput = document.getElementById('ss-loan-rate');
    const ssLoanPeriodInput = document.getElementById('ss-loan-period');
    const ssAdminFeesInput = document.getElementById('ss-admin-fees');
    const ssStampRateInput = document.getElementById('ss-stamp-rate');

    if (ssTd2RateInput) ssTd2RateInput.value = '';
    if (ssLoanRateInput) ssLoanRateInput.value = '';
    if (ssLoanPeriodInput) ssLoanPeriodInput.value = '36';
    if (ssAdminFeesInput) ssAdminFeesInput.value = '1';
    if (ssStampRateInput) ssStampRateInput.value = '0.2';

    ssLoanRateManuallyEdited = false;

    // Re-seed SS booking date with today
    const ssBDNative  = document.getElementById('ss-booking-date-native');
    const ssBDDisplay = document.getElementById('ss-booking-date-display');
    const today = new Date();
    seedDateField(today, ssBDNative, ssBDDisplay);

    // Re-seed CD2 interest date field from today's booking date
    const cdDate = ssDefaultCdInterestDate(today);
    seedDateField(cdDate, document.getElementById('ss-cd2-interest-date-native'), document.getElementById('ss-cd2-interest-date-display'));

    // Reset CD1 list to 1 empty item seeded with default dates
    const matDate = ssDefaultCdMaturityDate(today, cdDate);

    ssCd1List = [
        { id: 1, amount: '', redemption: '', rate: '', dateISO: formatISODate(cdDate), maturityISO: formatISODate(matDate) }
    ];
    nextSsCd1Id = 2;
    renderSsCd1List();
    ssUpdateFirstInstDateDisplay(today);
    ssAutoFillLoanRate();

    const matchBtn = document.getElementById('ss-match-cd1-btn');
    if (matchBtn) matchBtn.classList.add('hidden');
    const advisoryBox = document.getElementById('ss-tenor-advisory');
    if (advisoryBox) advisoryBox.classList.add('hidden');

    const ssResults = document.getElementById('self-sufficient-results');
    if (ssResults) {
        setPanelVisible(ssResults, false, { mode: 'inline' });
    }
    const ssError = document.getElementById('error-self-sufficient');
    if (ssError) ssError.classList.add('hidden');
    const holdRow = document.getElementById('ss-hold-amount-row');
    if (holdRow) holdRow.classList.add('hidden');

    const ssToggle = document.getElementById('self-sufficient-toggle');
    // Beta tabs: never collapse the section (the tab IS the section).
    if (!keepExpanded && ssToggle && ssToggle.checked && !_ssInTabs()) {
        ssToggle.checked = false;
        ssToggle.dispatchEvent(new Event('change'));
    }

    ['ss-gross-loan-display', 'ss-td2-display', 'ss-monthly-interest-display',
        'ss-installment-display', 'ss-monthly-surplus-display', 'ss-total-stamp-display',
        'ss-admin-fees-display', 'ss-total-tds-display', 'ss-simple-alt-display',
        'ss-net-benefit-display', 'ss-effective-rate-display', 'ss-term-display',
        'ss-total-funds-display', 'ss-first-inst-buffer-display'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.textContent = '-';
        });

    const bufferRow = document.getElementById('ss-first-inst-buffer-row');
    if (bufferRow) bufferRow.classList.add('hidden');

    _ssLastSolution = null;
    _ssLastInputs = null;
    clearSsStale();
}

// #8 Phase 5 (v2.9.47): the SS offer copy/HTML/print block
// (copySelfSufficientOffer, fallbackCopyText, generateSelfSufficientHtml,
// printSelfSufficientOffer) moved to js/ss-offer.js. It reads the live SS
// state only through window.SelfSufficientOfferContext (end block below).


function getSelfSufficientState() {
    const toggle = document.getElementById('self-sufficient-toggle');
    return {
        enabled: !!(toggle && toggle.checked),
        cd1List: ssCd1List.map(c => ({ ...c })),
        td2Rate: document.getElementById('td2-rate')?.value || '',
        cd2DateISO: document.getElementById('ss-cd2-interest-date-native')?.value || '',
        bookingDateISO: document.getElementById('ss-booking-date-native')?.value || '',
        loanRate: document.getElementById('ss-loan-rate')?.value || '',
        loanPeriod: document.getElementById('ss-loan-period')?.value || '36',
        adminFees: document.getElementById('ss-admin-fees')?.value || '1',
        stampRate: document.getElementById('ss-stamp-rate')?.value || '0.2'
    };
}

function setSelfSufficientState(state) {
    if (!state) {
        resetSelfSufficient(false);
        return;
    }
    const toggle = document.getElementById('self-sufficient-toggle');
    if (Array.isArray(state.cd1List) && state.cd1List.length > 0) {
        ssCd1List = state.cd1List.map((c, idx) => ({
            id: idx + 1,
            amount: c.amount != null ? String(c.amount) : '',
            redemption: c.redemption != null ? String(c.redemption) : '',
            rate: c.rate != null ? String(c.rate) : '',
            dateISO: c.dateISO || '',
            maturityISO: c.maturityISO || ''
        }));
        nextSsCd1Id = ssCd1List.length + 1;
    }

    const td2RateEl = document.getElementById('td2-rate');
    const loanRateEl = document.getElementById('ss-loan-rate');
    const loanPeriodEl = document.getElementById('ss-loan-period');
    const adminFeesEl = document.getElementById('ss-admin-fees');
    const stampRateEl = document.getElementById('ss-stamp-rate');

    if (td2RateEl) {
        td2RateEl.value = state.td2Rate || '';
    }
    if (loanRateEl) {
        loanRateEl.value = state.loanRate || '';
        ssLoanRateManuallyEdited = !!state.loanRate;
    }
    if (loanPeriodEl) loanPeriodEl.value = state.loanPeriod || '36';
    if (adminFeesEl) adminFeesEl.value = state.adminFees || '1';
    if (stampRateEl) stampRateEl.value = state.stampRate || '0.2';

    if (state.bookingDateISO) {
        const bd = parseISODate(state.bookingDateISO);
        if (bd) {
            seedDateField(bd, document.getElementById('ss-booking-date-native'), document.getElementById('ss-booking-date-display'));
            ssUpdateFirstInstDateDisplay(bd);
        }
    }
    if (state.cd2DateISO) {
        const cd2d = parseISODate(state.cd2DateISO);
        if (cd2d) {
            seedDateField(cd2d, document.getElementById('ss-cd2-interest-date-native'), document.getElementById('ss-cd2-interest-date-display'));
        }
    }

    renderSsCd1List();
    updateTenorAdvisoryAndMatchButton(parseInt(state.loanPeriod) || 36);

    if (toggle) {
        // Beta tabs: the section stays open — a restored "disabled" state
        // must not collapse it (there is no switch to reopen it).
        const shouldCheck = _ssInTabs() ? true : !!state.enabled;
        if (toggle.checked !== shouldCheck) {
            toggle.checked = shouldCheck;
            toggle.dispatchEvent(new Event('change'));
        }
    }
    if (state.enabled) {
        updateSelfSufficient(false);
    } else {
    }
}

// Expose globals for external module coordination
window.initSelfSufficient = initSelfSufficient;
window.renderSsCd1List = renderSsCd1List;
window.updateSelfSufficient = updateSelfSufficient;
window.refreshSelfSufficientLang = refreshSelfSufficientLang;
window.updateTenorAdvisoryAndMatchButton = updateTenorAdvisoryAndMatchButton;
window.ssUpdateFirstInstDateDisplay = ssUpdateFirstInstDateDisplay;
window.ssCalculateLoanEndDate = ssCalculateLoanEndDate;
window.ssUpdateLoanEndDateDisplay = ssUpdateLoanEndDateDisplay;
window.resetSelfSufficient = resetSelfSufficient;
window.getSelfSufficientState = getSelfSufficientState;
window.setSelfSufficientState = setSelfSufficientState;

// #8 Phase 5 (v2.9.47): live SS state for the offer module (js/ss-offer.js).
// Accessors, not a snapshot — _ssLastSolution/_ssLastInputs are replaced on
// every SS calculation, so the offer must read the current bindings.
window.SelfSufficientOfferContext = {
    getLastSolution: () => _ssLastSolution,
    getLastInputs: () => _ssLastInputs,
    getLang: getSsLang
};

window.SelfSufficientManager = {
    init: initSelfSufficient,
    update: updateSelfSufficient,
    refreshLang: refreshSelfSufficientLang,
    reset: resetSelfSufficient,
    renderCd1List: renderSsCd1List,
    copyOffer: (...args) => window.copySelfSufficientOffer(...args),
    printOffer: (...args) => window.printSelfSufficientOffer(...args),
    getState: getSelfSufficientState,
    setState: setSelfSufficientState
};
})();
