/**
 * js/loan-type.js - Loan-type / frequency state machine (Phase 3b, v2.9.45)
 *
 * Moved verbatim from js/app.js (setLoanType, setFrequency,
 * _syncQuarterlyDate, _updateFreqLabels, _updateFreqBadgeText,
 * setupFrequencyListeners, plus the _freqState object and the two animation
 * timers). Behaviour is identical; only the seam changed (see below).
 *
 * Seam: this file loads after menus.js and before app.js. It does no DOM
 * work at load time — setupFrequencyListeners / setupLoanTypeListeners are
 * called from app.js setupEventListeners() / setupCalculationTargetListeners()
 * (through window.LoanTypeManager) after app.js has run. AppState,
 * formInputs, dateInputs, CORE_KEYS, validateInput, coreInputsFilled,
 * appCalculate and updateSummaryHero live in app.js's IIFE and are reached
 * only through window.LoanCalcApp (defined in app.js's end block); every
 * accessor below dereferences it lazily at call time, never at load.
 * CollateralManager, MenuManager, haptic, t, safeParseFloat and the
 * date-utils helpers are bare globals from earlier scripts.
 * renderCollaterals / recalcCollateralMetrics / updateCollateralWarnings /
 * updateCollateralCashflow / updateMaxLoanChip are the window.* bindings
 * from collaterals.js — verified identical to the app.js delegations they
 * replace here (updateMaxLoanChip's app.js fallback is dead: the
 * CollateralManager entry always exists).
 */

(function () { // IIFE — classic script, no modules (file:// CORS)

    // --- Loan-type/frequency seam (Phase 3b, v2.9.45) ---
    const appState = () => window.LoanCalcApp.getState();
    const getFormInputs = () => window.LoanCalcApp.getFormInputs();
    const getDateInputs = () => window.LoanCalcApp.getDateInputs();
    const getCoreKeys = () => window.LoanCalcApp.getCoreKeys();
    const validateInput = (...args) => window.LoanCalcApp.validateInput(...args);
    const coreInputsFilled = () => window.LoanCalcApp.coreInputsFilled();
    const appCalculate = () => window.LoanCalcApp.appCalculate();
    const updateSummaryHero = () => window.LoanCalcApp.updateSummaryHero();

    // v2.9.19 (F5): frequency-change state lives here (app state), not
    // on the DOM node as an expando and not in scattered closures.
    // lastFreq: the frequency before the current change (for conversion).
    // savedFirstInstDate: the monthly first-installment date, saved when
    // switching to quarterly so it can be restored on the way back.
    // savedPeriodMonths: the period in months before a monthly->quarterly
    // conversion, so switching back restores it EXACTLY (10 months used
    // to become 3 quarters = 9 months, and back to 9 — lossy).
    // skipConversion: set by callers that restore a saved frequency
    // (loan type, history) and must not convert the already-saved period.
    const _freqState = {
        lastFreq: 1,
        savedFirstInstDate: { native: '', display: '' },
        savedPeriodMonths: null,
        skipConversion: false
    };

    let freqAnimTimer = null;
    let collateralAnimTimer = null;

    function setLoanType(type, options = {}) {
        const prevType = appState().loanType;
        appState().loanType = type;

        // Round 10 (#3/#4): admin fees follow the loan type on a USER
        // switch — secured is typically 1%, unsecured varies by product
        // (0 / 1.5 / 3 ...), so the field is set to 1% for secured and
        // cleared for unsecured, never leaving the secured 1% sitting
        // on an unsecured loan; the toast asks the user to review the
        // fees. Programmatic switches (SS write-back, history restore,
        // reset) carry immediate/skipRecalc and must not override the
        // value they are about to restore. The DBR block is
        // unsecured-only, so its visibility follows the type on every
        // switch. Supersedes the v2.10.13 no-default rule in beta.
        const dbrContainer = document.getElementById('dbr-container');
        if (dbrContainer) dbrContainer.classList.toggle('hidden', type === 'secured');
        if (prevType !== type && !options.immediate && !options.skipRecalc) {
            const feeEl = document.getElementById('admin-fees');
            if (feeEl) feeEl.value = type === 'secured' ? '1' : '';
            if (window.showToast) window.showToast(t(appState().lang, 'adminFeesReviewToast'), 'info');
        }
        const unsecuredBtn = document.getElementById('loan-type-unsecured-btn');
        const securedBtn = document.getElementById('loan-type-secured-btn');
        const collateralSection = document.getElementById('collateral-section');
        const freqContainer = document.getElementById('frequency-container');
        const freqSel = document.getElementById('installment-freq');

        if (freqAnimTimer) {
            clearTimeout(freqAnimTimer);
            freqAnimTimer = null;
        }
        if (collateralAnimTimer) {
            clearTimeout(collateralAnimTimer);
            collateralAnimTimer = null;
        }

        if (type === 'secured') {
            if (unsecuredBtn) {
                unsecuredBtn.className = 'loan-type-btn py-2 px-3 rounded-md text-xs sm:text-sm font-semibold transition-all text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white';
            }
            if (securedBtn) {
                securedBtn.className = 'loan-type-btn py-2 px-3 rounded-md text-xs sm:text-sm font-semibold transition-all shadow-sm bg-white dark:bg-gray-700 text-indigo-600 dark:text-indigo-300';
            }
            if (collateralSection) {
                if (options.immediate) {
                    collateralSection.style.transition = 'none';
                    collateralSection.classList.remove('max-h-0', 'opacity-0');
                    collateralSection.style.maxHeight = '1200px';
                    collateralSection.classList.add('opacity-100');
                    void collateralSection.offsetHeight;
                    collateralAnimTimer = setTimeout(() => {
                        collateralSection.style.transition = '';
                    }, 500);
                } else {
                    collateralSection.classList.remove('max-h-0', 'opacity-0');
                    collateralSection.classList.add('opacity-100');
                    const targetHeight = Math.max(collateralSection.scrollHeight, 250);
                    collateralSection.style.maxHeight = targetHeight + 'px';
                    collateralAnimTimer = setTimeout(() => {
                        if (appState().loanType === 'secured') {
                            collateralSection.style.maxHeight = '1200px';
                        }
                    }, 350);
                }
            }
            if (freqContainer) {
                if (options.immediate) {
                    freqContainer.classList.remove('hidden');
                    freqContainer.style.maxHeight = '';
                    freqContainer.style.opacity = '';
                    freqContainer.style.marginTop = '';
                    freqContainer.style.marginBottom = '';
                    freqContainer.style.overflow = '';
                    freqContainer.style.transition = '';
                } else if (freqContainer.classList.contains('hidden')) {
                    // Smoothly expand frequency container in sync with collateral section
                    freqContainer.classList.remove('hidden');
                    freqContainer.style.overflow = 'hidden';
                    freqContainer.style.maxHeight = '0px';
                    freqContainer.style.opacity = '0';
                    freqContainer.style.marginTop = '0px';
                    freqContainer.style.marginBottom = '0px';
                    freqContainer.style.transition = 'none';
                    void freqContainer.offsetHeight; // Force reflow

                    const targetH = Math.max(freqContainer.scrollHeight, 70);
                    freqContainer.style.transition = 'max-height 300ms cubic-bezier(0.4, 0, 0.2, 1), opacity 300ms cubic-bezier(0.4, 0, 0.2, 1), margin-top 300ms cubic-bezier(0.4, 0, 0.2, 1), margin-bottom 300ms cubic-bezier(0.4, 0, 0.2, 1)';
                    freqContainer.style.maxHeight = targetH + 'px';
                    freqContainer.style.opacity = '1';
                    freqContainer.style.marginTop = '';
                    freqContainer.style.marginBottom = '';

                    freqAnimTimer = setTimeout(() => {
                        if (appState().loanType === 'secured') {
                            freqContainer.style.overflow = 'visible';
                            freqContainer.style.maxHeight = 'none';
                            freqContainer.style.transition = '';
                        }
                    }, 350);
                }
            }

            // Sync frequency with collateral basis
            const curBasis = CollateralManager.getAccrualBasis ? CollateralManager.getAccrualBasis() : 'monthly';
            const targetFreq = curBasis === 'quarterly' ? '3' : '1';
            if (freqSel && freqSel.value !== targetFreq) {
                // v2.9.19 (F5): go through setFrequency; no expando, no
                // hand-dispatched 'change'.
                _freqState.skipConversion = !!options.skipConversion;
                setFrequency(targetFreq, { convertPeriod: !options.skipConversion });
                _freqState.skipConversion = false;
            }

            // v2.10.13: no admin-fees default was filled on loan-type switch.
            // Round 10 (beta) supersedes that: a user switch sets 1% for
            // secured and clears the field for unsecured (see the top of
            // setLoanType); empty still parses as 0.
            renderCollaterals();

            // Enforce minimum rate requirement (max CD rate + 2%) when switching to Secured tab
            if (!options.skipConversion  && CollateralManager.getSummary) {
                const summary = CollateralManager.getSummary();
                if (summary && summary.hasRate && summary.minRate > 0 && appState().activeKey !== 'rate' && getFormInputs().rate) {
                    const curRate = safeParseFloat(getFormInputs().rate.value);
                    if (isNaN(curRate) || curRate < summary.minRate) {
                        getFormInputs().rate.value = summary.minRate.toFixed(2);
                    }
                }
            }

            recalcCollateralMetrics(false);
            updateCollateralWarnings();
            updateCollateralCashflow();
            updateMaxLoanChip();

            if (!options.immediate && !options.skipRecalc && prevType !== type) {
                getCoreKeys().forEach(k => validateInput(k, false));
                if (coreInputsFilled()) {
                    appCalculate();
                }
            }
        } else {
            if (unsecuredBtn) {
                unsecuredBtn.className = 'loan-type-btn py-2 px-3 rounded-md text-xs sm:text-sm font-semibold transition-all shadow-sm bg-white dark:bg-gray-700 text-indigo-600 dark:text-indigo-300';
            }
            if (securedBtn) {
                securedBtn.className = 'loan-type-btn py-2 px-3 rounded-md text-xs sm:text-sm font-semibold transition-all text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white';
            }
            if (collateralSection) {
                if (options.immediate || collateralSection.classList.contains('max-h-0')) {
                    collateralSection.style.transition = 'none';
                    collateralSection.classList.add('max-h-0', 'opacity-0');
                    collateralSection.style.maxHeight = '0px';
                    collateralSection.classList.remove('opacity-100');
                    void collateralSection.offsetHeight;
                    collateralAnimTimer = setTimeout(() => {
                        collateralSection.style.transition = '';
                    }, 50);
                } else {
                    // Instantly lock current pixel height without transition so animation starts immediately from actual height
                    const currentH = collateralSection.getBoundingClientRect().height || collateralSection.scrollHeight;
                    collateralSection.style.transition = 'none';
                    collateralSection.style.maxHeight = currentH + 'px';
                    void collateralSection.offsetHeight; // Force reflow to commit current height

                    // Now animate down to 0 with explicit identical duration and cubic-bezier easing
                    collateralSection.style.transition = 'max-height 300ms cubic-bezier(0.4, 0, 0.2, 1), opacity 300ms cubic-bezier(0.4, 0, 0.2, 1)';
                    collateralSection.classList.add('max-h-0', 'opacity-0');
                    collateralSection.style.maxHeight = '0px';
                    collateralSection.classList.remove('opacity-100');

                    collateralAnimTimer = setTimeout(() => {
                        if (appState().loanType === 'unsecured') {
                            collateralSection.style.transition = '';
                        }
                    }, 320);
                }
            }
            const cashflowCard = document.getElementById('collateral-cashflow-card');
            if (cashflowCard) {
                if (options.immediate) {
                    cashflowCard.classList.add('hidden');
                } else {
                    setTimeout(() => {
                        if (appState().loanType === 'unsecured') {
                            cashflowCard.classList.add('hidden');
                        }
                    }, 300);
                }
            }

            // Close frequency dropdown if open before collapse
            const freqDropdown = document.getElementById('freq-dropdown');
            if (freqDropdown   && MenuManager.isMenuOpen(freqDropdown)) {
                MenuManager.closeMenu(freqDropdown);
                const freqChevron = document.getElementById('freq-chevron');
                if (freqChevron) freqChevron.style.transform = 'rotate(0deg)';
            }

            if (freqContainer) {
                if (options.immediate || freqContainer.classList.contains('hidden')) {
                    freqContainer.classList.add('hidden');
                    freqContainer.style.maxHeight = '';
                    freqContainer.style.opacity = '';
                    freqContainer.style.marginTop = '';
                    freqContainer.style.marginBottom = '';
                    freqContainer.style.overflow = '';
                    freqContainer.style.transition = '';
                } else {
                    // Smoothly collapse frequency container down to 0 in sync with collateralSection
                    const currentH = freqContainer.getBoundingClientRect().height || freqContainer.scrollHeight;
                    freqContainer.style.transition = 'none';
                    freqContainer.style.overflow = 'hidden';
                    freqContainer.style.maxHeight = currentH + 'px';
                    freqContainer.style.opacity = '1';
                    void freqContainer.offsetHeight; // Force reflow

                    freqContainer.style.transition = 'max-height 300ms cubic-bezier(0.4, 0, 0.2, 1), opacity 300ms cubic-bezier(0.4, 0, 0.2, 1), margin-top 300ms cubic-bezier(0.4, 0, 0.2, 1), margin-bottom 300ms cubic-bezier(0.4, 0, 0.2, 1)';

                    freqContainer.style.maxHeight = '0px';
                    freqContainer.style.opacity = '0';
                    freqContainer.style.marginTop = '0px';
                    freqContainer.style.marginBottom = '0px';

                    freqAnimTimer = setTimeout(() => {
                        if (appState().loanType === 'unsecured') {
                            freqContainer.classList.add('hidden');
                            freqContainer.style.maxHeight = '';
                            freqContainer.style.opacity = '';
                            freqContainer.style.marginTop = '';
                            freqContainer.style.marginBottom = '';
                            freqContainer.style.overflow = '';
                            freqContainer.style.transition = '';
                        }
                    }, 320);
                }
            }

            if (freqSel && freqSel.value !== '1') {
                // v2.9.19 (F5): go through setFrequency.
                _freqState.skipConversion = !!options.skipConversion;
                setFrequency('1', { convertPeriod: !options.skipConversion });
                _freqState.skipConversion = false;
            }
            // v2.10.13: no admin-fees default here either — see the note above
            // (supersedes the v2.9.19 (F19) '3' auto-fill).
            const wAmount = document.getElementById('warning-loan-amount');
            const wRate = document.getElementById('warning-loan-rate');
            if (wAmount) wAmount.classList.add('hidden');
            if (wRate) wRate.classList.add('hidden');

            const maxLoanChipContainer = document.getElementById('max-loan-chip-container');
            if (maxLoanChipContainer) maxLoanChipContainer.classList.add('hidden');
            const selfCoveringChipContainer = document.getElementById('self-covering-chip-container');
            if (selfCoveringChipContainer) selfCoveringChipContainer.classList.add('hidden');

            updateMaxLoanChip();

            if (!options.immediate && !options.skipRecalc && prevType !== type) {
                getCoreKeys().forEach(k => validateInput(k, false));
                if (coreInputsFilled()) {
                    appCalculate();
                }
            }
        }
    }

    // v2.9.19 (F5): one function owns a frequency change — the select,
    // the labels, the collateral basis, the first-installment date, the
    // period conversion and the recalc. The select's 'change' listener,
    // setLoanType and history restore all go through this; nobody sets
    // the expando flag or dispatches 'change' by hand any more.
    function setFrequency(freq, options = {}) {
        const freqSelect = document.getElementById('installment-freq');
        if (!freqSelect) return;
        const f = (freq === 3 || freq === '3') ? 3 : 1;
        const prevFreq = _freqState.lastFreq;
        const convertPeriod = options.convertPeriod !== false && !_freqState.skipConversion;
        freqSelect.value = String(f);

        // v2.9.16 (#9): two-way sync — the frequency also drives the
        // collateral accrual basis, so the cashflow math never compares
        // a monthly CD return against a quarterly installment (or vice
        // versa). Both sides are guarded, so this cannot loop.
        const wantBasis = f === 3 ? 'quarterly' : 'monthly';
        if (window.CollateralManager.getAccrualBasis() !== wantBasis) {
            window.CollateralManager.setAccrualBasis(wantBasis);
        }

        // Convert the period value when switching units. The conversion
        // is exact on the way back: the months value is saved before
        // converting to quarters, and restored instead of multiplying
        // back lossily — even if the quarters were edited meanwhile
        // (v2.9.49, F5: the quarterly field is a rounded view of the
        // months value, so an edit there cannot reconstruct the lost
        // remainder; 10 months -> 3 quarters, edited to 4, now comes
        // back as 10, not 12).
        if (convertPeriod && prevFreq !== f && getFormInputs().period && getFormInputs().period.value.trim() !== '') {
            const pVal = safeParseFloat(getFormInputs().period.value);
            if (!isNaN(pVal) && pVal > 0) {
                if (prevFreq === 1 && f === 3) {
                    _freqState.savedPeriodMonths = pVal;
                    getFormInputs().period.value = String(Math.max(1, Math.round(pVal / 3)));
                } else if (prevFreq === 3 && f === 1) {
                    const saved = _freqState.savedPeriodMonths;
                    // v2.9.49 (F5): the exact months are preserved even
                    // when the quarters were edited meanwhile — the
                    // quarterly field is a rounded view, so an edit
                    // there cannot reconstruct the lost remainder.
                    // 10 months -> 3 quarters, edited to 4, used to
                    // come back as 12; it now comes back as the saved
                    // 10. (The edit still drives calculations while in
                    // quarterly mode — only the way back restores the
                    // exact months. This changes the period ONLY in the
                    // previously-lossy edited case; the unedited
                    // round-trip already restored it.)
                    if (saved != null) {
                        getFormInputs().period.value = String(Math.round(saved));
                    } else {
                        getFormInputs().period.value = String(Math.round(pVal * 3));
                    }
                    _freqState.savedPeriodMonths = null;
                }
            }
        }
        _freqState.lastFreq = f;

        if (f === 3) {
            // Save the current monthly date before overwriting it.
            _freqState.savedFirstInstDate.native = getDateInputs().firstNative?.value || '';
            _freqState.savedFirstInstDate.display = getDateInputs().firstDisplay?.value || '';
            _syncQuarterlyDate();
        } else {
            // Restore the saved monthly date.
            if (getDateInputs().firstNative) getDateInputs().firstNative.value = _freqState.savedFirstInstDate.native;
            if (getDateInputs().firstDisplay) getDateInputs().firstDisplay.value = _freqState.savedFirstInstDate.display;
        }
        _updateFreqLabels();
        _updateFreqBadgeText();

        // v2.9.32: the hero label follows the frequency (the duplicated
        // std/regular rows are gone).
        updateSummaryHero();

        validateInput('period', false);
        if (convertPeriod && coreInputsFilled()) {
            appCalculate();
        }
    }

    // Quarterly first-installment date, from the booking date.
    function _syncQuarterlyDate() {
        let bookingDate = new Date();
        if (getDateInputs().startNative && getDateInputs().startNative.value) {
            bookingDate = parseISODate(getDateInputs().startNative.value) || new Date();
        }
        const qDate = getNextQuarterlyDate(bookingDate);
        if (getDateInputs().firstNative) getDateInputs().firstNative.value = formatISODate(qDate);
        // Keep the display value plain (no dateBuildValue) — this is the
        // #21 plain-value case; the segment math handles plain values.
        if (getDateInputs().firstDisplay) getDateInputs().firstDisplay.value = formatDisplayDate(qDate);
    }

    function _updateFreqLabels() {
        const freqSelect = document.getElementById('installment-freq');
        const f = parseInt(freqSelect?.value) || 1;
        const periodLabels = document.querySelectorAll('[data-lang-key="loanPeriodLabel"]');
        const instLabels = document.querySelectorAll('[data-lang-key="monthlyInstallmentLabel"]');
        periodLabels.forEach(periodLabel => {
            const base = t(appState().lang, 'loanPeriodBase');
            const unit = f === 3
                ? t(appState().lang, 'quartersUnitSuffix')
                : t(appState().lang, 'monthsUnitSuffix');
            periodLabel.textContent = base + unit;
        });
        instLabels.forEach(instLabel => {
            instLabel.textContent = f === 3
                ? t(appState().lang, 'quarterlyInstallmentLabel')
                : t(appState().lang, 'monthlyInstallmentLabel');
        });
    }

    function _updateFreqBadgeText() {
        const freqSelect = document.getElementById('installment-freq');
        const freqTriggerText = document.getElementById('freq-trigger-text');
        const val = freqSelect?.value || '1';
        if (freqTriggerText) {
            const isQ = val === '3';
            const key = isQ ? 'freqQuarterly' : 'freqMonthly';
            freqTriggerText.textContent = t(appState().lang, key);
            freqTriggerText.setAttribute('data-lang-key', key);
        }
    }

    function setupFrequencyListeners() {
        const freqSelect = document.getElementById('installment-freq');
        const freqTriggerText = document.getElementById('freq-trigger-text');
        if (freqSelect) {
            _freqState.lastFreq = parseInt(freqSelect.value) || 1;

            // v2.9.19 (F5): the handler is a thin wrapper — all of the
            // work lives in setFrequency().
            freqSelect.addEventListener('change', () => {
                setFrequency(parseInt(freqSelect.value) || 1);
            });

            // When booking date changes while quarterly, update the quarterly date
            if (getDateInputs().startNative) {
                getDateInputs().startNative.addEventListener('change', () => {
                    if (parseInt(freqSelect.value) === 3) _syncQuarterlyDate();
                });
            }
            if (getDateInputs().startDisplay) {
                getDateInputs().startDisplay.addEventListener('change', () => {
                    if (parseInt(freqSelect.value) === 3) {
                        // Small delay to let the native input sync first
                        setTimeout(_syncQuarterlyDate, 50);
                    }
                });
            }

            // Set initial labels
            _updateFreqLabels();
            _updateFreqBadgeText();

            // Refresh labels when language or UI updates wipe out the dynamic text
            window.addEventListener('languageUpdated', () => {
                _updateFreqLabels();
                _updateFreqBadgeText();
            });
        }
    }

    function setupLoanTypeListeners() {
        const unsecuredBtn = document.getElementById('loan-type-unsecured-btn');
        const securedBtn = document.getElementById('loan-type-secured-btn');
        if (unsecuredBtn) {
            unsecuredBtn.addEventListener('click', () => {
                haptic('light');
                setLoanType('unsecured');
                if (coreInputsFilled()) {
                    appCalculate();
                }
            });
        }
        if (securedBtn) {
            securedBtn.addEventListener('click', () => {
                haptic('light');
                setLoanType('secured');
                if (coreInputsFilled()) {
                    appCalculate();
                }
            });
        }
    }

    // --- Cross-file seam (Phase 3b, v2.9.45): one exposures block. ---
    // app.js calls these through LoanTypeManager (init, reset, history
    // restore, setupEventListeners). window.setLoanType keeps its pre-3b
    // contract for selfsufficient.js (forces secured when SS solves);
    // it moved here with the function.
    window.LoanTypeManager = {
        setLoanType,
        setFrequency,
        setupFrequencyListeners,
        setupLoanTypeListeners
    };
    window.setLoanType = setLoanType;

})(); // End IIFE
