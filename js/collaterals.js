/**
 * js/collaterals.js - Multi-Collateral System & Cashflow Analysis Module
 * Handles secured loan certificate-of-deposit (CD) cards, dynamic validation,
 * collateral metrics, and self-covering loan amount calculations.
 * Fully compatible with vanilla desktop file:// and offline PWA environments.
 */

(function () {
    // Multi-collateral system state
    let collaterals = [
        { id: 1, amount: '', redemption: '', rate: '' }
    ];
    let nextCollateralId = 2;
    let collateralAccrualBasis = 'monthly'; // 'monthly' | 'quarterly'

    let _options = {
        getLang: () => document.documentElement.lang || 'en',
        getLoanType: () => 'unsecured',
        getFormInputs: () => ({}),
        getLastResult: () => ({}),
        onRecalcRequired: () => {},
        validateInput: (key) => {},
        onBasisChanged: (basis) => {}
    };

    /**
     * Dispatch polite screen-reader announcements to dedicated live regions
     */
    function announceCollateralStatus(message) {
        if (!message) return;
        const liveRegion = document.getElementById('collateral-live-region');
        if (!liveRegion) return;
        liveRegion.textContent = '';
        setTimeout(() => {
            liveRegion.textContent = message;
        }, 50);
    }

    const safeEscapeHtml = (str) => escapeHtml(str);

    const displayFmt = (n) => fmt(n);

    /**
     * Get clean array of collateral objects with parsed numbers
     * @returns {Array<{amount: number, redemption: number, rate: number}>}
     */
    function getCollaterals() {
        return collaterals.map(c => ({
            amount: (safeParseFloat(c.amount)) || 0,
            redemption: (safeParseFloat(c.redemption)) || 0,
            rate: (safeParseFloat(c.rate)) || 0,
            accrualBasis: collateralAccrualBasis
        }));
    }

    /**
     * Set collaterals from CD1 list (Self-Sufficient bridge)
     * @param {Array} cd1List
     */
    function setMainCollateralsFromCd1(cd1List) {
        if (!Array.isArray(cd1List) || cd1List.length === 0) return;
        collaterals = cd1List.map((c, idx) => {
            const rawAmt = safeParseFloat(c.amount);
            const rawRed = safeParseFloat(c.redemption);
            const rawRate = safeParseFloat(c.rate);
            return {
                id: idx + 1,
                amount: !isNaN(rawAmt) && rawAmt > 0 ? (fmt(rawAmt)) : '',
                redemption: !isNaN(rawRed) && rawRed > 0 ? (fmt(rawRed)) : '',
                rate: !isNaN(rawRate) && rawRate > 0 ? (rawRate % 1 === 0 ? rawRate.toFixed(1) : String(rawRate)) : ''
            };
        });
        nextCollateralId = collaterals.length + 1;
        renderCollaterals();
        recalcCollateralMetrics(false);
    }

    /**
     * Render collateral cards in DOM
     * @param {number|null} newIdToAnimate
     */
    function renderCollaterals(newIdToAnimate = null) {
        const listEl = document.getElementById('collaterals-list');
        if (!listEl) return;

        const lang = _options.getLang();
        listEl.innerHTML = '';
        const fragment = document.createDocumentFragment();

        collaterals.forEach((col, index) => {
            const row = document.createElement('div');
            row.id = `col-row-${col.id}`;
            row.className = `p-2.5 sm:p-3 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 space-y-2.5 transition-all shadow-sm ${col.id === newIdToAnimate ? 'item-enter' : ''}`;

            const colIndex = index + 1;
            const badgePrefix = (t(lang, 'collateralBadge')) || 'CD';
            const colLabel = safeEscapeHtml(`${badgePrefix} #${colIndex}`);
            const colItemName = safeEscapeHtml(`${t(lang, 'collateralItemLabel')} ${colIndex}`);

            row.innerHTML = `
                <!-- Card Header: Title & Action Button -->
                <div class="flex items-center justify-between pb-1.5 border-b border-indigo-100 dark:border-indigo-900/50">
                    <div class="flex items-center gap-1.5 min-w-0">
                        <span class="text-xs font-bold text-indigo-900 dark:text-indigo-200" id="col-label-${col.id}">${colLabel}</span>
                    </div>
                    <div>
                        ${collaterals.length > 1 ? `
                        <button type="button" class="col-remove-btn flex items-center gap-1 text-[11px] font-medium text-gray-400 hover:text-red-500 dark:hover:text-red-400 py-0.5 px-1.5 rounded transition-colors" data-id="${col.id}" data-col-index="${colIndex}" data-lang-title="removeCollateralBtn" data-lang-aria-label="removeCollateralBtn" title="${t(lang, 'removeCollateralBtn')} (${colItemName})" aria-label="${t(lang, 'removeCollateralBtn')} (${colItemName})">
                            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                            <span>${t(lang, 'removeCollateralBtn')}</span>
                        </button>
                        ` : `
                        <button type="button" class="col-clear-btn flex items-center gap-1 text-[11px] font-medium text-gray-400 hover:text-amber-500 dark:hover:text-amber-400 py-0.5 px-1.5 rounded transition-colors" data-id="${col.id}" data-col-index="${colIndex}" data-lang-title="clearCollateralBtn" data-lang-aria-label="clearCollateralBtn" title="${t(lang, 'clearCollateralBtn')} (${colItemName})" aria-label="${t(lang, 'clearCollateralBtn')} (${colItemName})">
                            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><use href="#icon-x"/></svg>
                            <span>${t(lang, 'clearCollateralBtn')}</span>
                        </button>
                        `}
                    </div>
                </div>

                <!-- Inputs Row: 3 Columns with Dedicated Field Labels -->
                <div class="grid grid-cols-12 gap-2 items-end">
                    <div class="col-span-5 min-w-0">
                        <label class="block text-[10.5px] sm:text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1 whitespace-nowrap truncate" data-lang-key="colHeaderNominal" data-lang-title="collateralNominalLabel" title="${t(lang, 'collateralNominalLabel')}">${t(lang, 'colHeaderNominal')}</label>
                        <div class="input-group py-1 px-1.5">
                            <input type="text" dir="ltr" inputmode="decimal" class="text-input text-xs sm:text-sm font-semibold select-text col-amount-input autofit-input p-0 text-center tracking-tight" data-id="${col.id}" data-col-index="${colIndex}" data-autofit="true" data-autofit-max="14" data-autofit-min="10" data-lang-aria-label="collateralNominalLabel" data-lang-title="collateralNominalLabel" placeholder="100,000" aria-label="${t(lang, 'collateralNominalLabel')} (${colItemName})" title="${t(lang, 'collateralNominalLabel')} (${colItemName})">
                        </div>
                    </div>
                    <div class="col-span-4 min-w-0">
                        <label class="block text-[10.5px] sm:text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1 whitespace-nowrap truncate" data-lang-key="colHeaderRedemption" data-lang-title="collateralRedemptionLabel" title="${t(lang, 'collateralRedemptionLabel')}">${t(lang, 'colHeaderRedemption')}</label>
                        <div class="input-group py-1 px-1.5">
                            <input type="text" dir="ltr" inputmode="decimal" class="text-input text-xs sm:text-sm font-semibold select-text col-redemption-input autofit-input p-0 text-center tracking-tight" data-id="${col.id}" data-col-index="${colIndex}" data-autofit="true" data-autofit-max="14" data-autofit-min="10" data-lang-aria-label="collateralRedemptionLabel" data-lang-title="collateralRedemptionLabel" placeholder="90,000" aria-label="${t(lang, 'collateralRedemptionLabel')} (${colItemName})" title="${t(lang, 'collateralRedemptionLabel')} (${colItemName})">
                        </div>
                    </div>
                    <div class="col-span-3 min-w-0">
                        <label class="block text-[10.5px] sm:text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1 whitespace-nowrap truncate" data-lang-key="colHeaderRate" data-lang-title="collateralRateLabel" title="${t(lang, 'collateralRateLabel')}">${t(lang, 'colHeaderRate')}</label>
                        <div class="input-group py-1 px-1.5">
                            <input type="text" dir="ltr" inputmode="decimal" class="text-input text-xs sm:text-sm font-semibold select-text col-rate-input autofit-input p-0 text-center tracking-tight" data-id="${col.id}" data-col-index="${colIndex}" data-autofit="true" data-autofit-max="14" data-autofit-min="10" data-lang-aria-label="collateralRateLabel" data-lang-title="collateralRateLabel" placeholder="19.0" aria-label="${t(lang, 'collateralRateLabel')} (${colItemName})" title="${t(lang, 'collateralRateLabel')} (${colItemName})">
                        </div>
                    </div>
                </div>
                <p id="col-redemption-visible-error-${col.id}" class="text-[11px] font-medium text-red-500 dark:text-red-400 hidden pt-0.5 leading-snug"></p>
                <span id="col-amount-error-${col.id}" class="sr-only" role="alert"></span>
                <span id="col-redemption-error-${col.id}" class="sr-only" role="alert"></span>
                <span id="col-rate-error-${col.id}" class="sr-only" role="alert"></span>
            `;

            const amountInput = row.querySelector('.col-amount-input');
            const redemptionInput = row.querySelector('.col-redemption-input');
            const rateInput = row.querySelector('.col-rate-input');
            const removeBtn = row.querySelector('.col-remove-btn');
            const clearBtn = row.querySelector('.col-clear-btn');

            if (amountInput) {
                amountInput.value = col.amount || '';
                autoFitInputText(amountInput, 14, 10);
            }
            if (redemptionInput) {
                redemptionInput.value = col.redemption || '';
                autoFitInputText(redemptionInput, 14, 10);
            }
            if (rateInput) {
                rateInput.value = col.rate || '';
                autoFitInputText(rateInput, 14, 10);
            }

            const validateColRedemption = () => {
                const a = safeParseFloat(amountInput?.value);
                const red = safeParseFloat(redemptionInput?.value);
                const grp = redemptionInput?.parentElement;
                const errEl = row.querySelector(`#col-redemption-error-${col.id}`);
                const visErrEl = row.querySelector(`#col-redemption-visible-error-${col.id}`);
                const msg = t(lang, 'errorRedemptionExceedsNominal');
                if (!isNaN(a) && a > 0 && !isNaN(red) && red > a) {
                    if (grp) grp.classList.add('error-state');
                    if (redemptionInput) {
                        redemptionInput.setAttribute('aria-invalid', 'true');
                        redemptionInput.setAttribute('aria-describedby', `col-redemption-error-${col.id}`);
                        redemptionInput.title = msg;
                    }
                    if (errEl) errEl.textContent = `${colItemName}: ${msg}`;
                    if (visErrEl) {
                        visErrEl.textContent = msg;
                        visErrEl.classList.remove('hidden');
                    }
                } else {
                    if (grp) grp.classList.remove('error-state');
                    if (redemptionInput) {
                        redemptionInput.removeAttribute('aria-invalid');
                        redemptionInput.removeAttribute('aria-describedby');
                        redemptionInput.title = `${t(lang, 'collateralRedemptionLabel')} (${colItemName})`;
                    }
                    if (errEl) errEl.textContent = '';
                    if (visErrEl) {
                        visErrEl.textContent = '';
                        visErrEl.classList.add('hidden');
                    }
                }
            };

            const validateColRate = () => {
                const r = safeParseFloat(rateInput?.value);
                const grp = rateInput?.parentElement;
                const errEl = row.querySelector(`#col-rate-error-${col.id}`);
                // v2.9.28 (§11): a negative rate is invalid too (reachable
                // only via programmatic sets — validateRateInput strips '-'
                // from typed input — so this is defence-in-depth).
                if (!isNaN(r) && (r > 100 || r < 0)) {
                    const tooHigh = r > 100;
                    if (grp) grp.classList.add('error-state');
                    if (rateInput) {
                        rateInput.setAttribute('aria-invalid', 'true');
                        rateInput.setAttribute('aria-describedby', `col-rate-error-${col.id}`);
                        rateInput.title = t(lang, tooHigh ? 'maxRate' : 'minRate');
                    }
                    if (errEl) errEl.textContent = `${colItemName}: ${t(lang, tooHigh ? 'maxRate' : 'minRate')}`;
                } else {
                    if (grp) grp.classList.remove('error-state');
                    if (rateInput) {
                        rateInput.removeAttribute('aria-invalid');
                        rateInput.removeAttribute('aria-describedby');
                        rateInput.title = `${t(lang, 'collateralRateLabel')} (${colItemName})`;
                    }
                    if (errEl) errEl.textContent = '';
                }
            };

            // v2.9.28 (§11): validate the rendered value too — render sets
            // rateInput.value from the data (history restore, SS auto-fill)
            // without dispatching input, so a bad stored rate showed no error.
            validateColRate();

            if (amountInput) {
                amountInput.addEventListener('input', (e) => {
                    formatCurrencyInput(e.target);
                    col.amount = e.target.value;
                    validateColRedemption();
                    recalcCollateralMetrics();
                    autoFitInputText(e.target, 14, 10);
                });
            }

            if (redemptionInput) {
                redemptionInput.addEventListener('input', (e) => {
                    formatCurrencyInput(e.target);
                    col.redemption = e.target.value;
                    validateColRedemption();
                    recalcCollateralMetrics();
                    autoFitInputText(e.target, 14, 10);
                });
            }

            if (rateInput) {
                rateInput.addEventListener('input', (e) => {
                    validateRateInput(e.target);
                    col.rate = e.target.value;
                    validateColRate();
                    recalcCollateralMetrics(true);
                    autoFitInputText(e.target, 14, 10);
                });
                rateInput.addEventListener('blur', (e) => {
                    formatRateInputBlur(e.target);
                    col.rate = e.target.value;
                    validateColRate();
                    recalcCollateralMetrics();
                    autoFitInputText(e.target, 14, 10);
                });
            }

            if (removeBtn) {
                removeBtn.addEventListener('click', () => {
                    haptic('light');
                    row.classList.remove('item-enter');
                    row.classList.add('item-exit');
                    setTimeout(() => {
                        collaterals = collaterals.filter(c => c.id !== col.id);
                        renderCollaterals();
                        recalcCollateralMetrics();
                        announceCollateralStatus((t(lang, 'collateralRemoved')).replace('{index}', colIndex));
                    }, 240);
                });
            }

            if (clearBtn) {
                clearBtn.addEventListener('click', () => {
                    haptic('light');
                    col.amount = '';
                    col.redemption = '';
                    col.rate = '';
                    if (amountInput) {
                        amountInput.value = '';
                        autoFitInputText(amountInput, 12, 9.5);
                    }
                    if (redemptionInput) {
                        redemptionInput.value = '';
                        autoFitInputText(redemptionInput, 12, 9.5);
                    }
                    if (rateInput) {
                        rateInput.value = '';
                        autoFitInputText(rateInput, 12, 9.5);
                    }
                    validateColRedemption();
                    validateColRate();
                    recalcCollateralMetrics();
                });
            }

            fragment.appendChild(row);
        });

        listEl.appendChild(fragment);
        recalcCollateralMetrics();
    }

    /**
     * Unified collateral summary calculations
     * @param {Array} colList
     * @returns {Object} Calculated summary metrics
     */
    function getCollateralSummary(colList) {
        let totalCollateral = 0;
        let maxRate = 0;
        let totalPeriodicCdReturn = 0;
        let hasCollateral = false;
        let totalMaxLoan = 0;

        const divisor = collateralAccrualBasis === 'quarterly' ? 400 : 1200;

        if (Array.isArray(colList)) {
            colList.forEach(c => {
                const a = (safeParseFloat(c.amount)) || 0;
                const r = (safeParseFloat(c.rate)) || 0;
                const red = safeParseFloat(c.redemption);
                if (a > 0) {
                    totalCollateral += a;
                    hasCollateral = true;
                    // Rule: 90% of nominal value or redemption value, whichever is lower
                    const colMax = (red !== undefined && red !== null && !isNaN(red) && red > 0)
                        ? Math.min(a * 0.90, red)
                        : a * 0.90;
                    totalMaxLoan += colMax;
                }
                if (r > maxRate) {
                    maxRate = r;
                }
                if (a > 0 && r > 0) {
                    // Periodic return: monthly = (a * r) / 1200; quarterly = (a * r) / 400 = (a * r%) / 4
                    totalPeriodicCdReturn += (a * r) / divisor;
                }
            });
        }

        const MAX_SECURED_LOAN = 100000000;
        const maxLoan = Math.min(totalMaxLoan, MAX_SECURED_LOAN);
        const minRate = maxRate > 0 ? maxRate + 2 : 0;

        return {
            totalCollateral,
            maxRate,
            totalPeriodicCdReturn,
            accrualBasis: collateralAccrualBasis,
            hasCollateral,
            maxLoan,
            minRate
        };
    }

    /**
     * Recalculates collateral summary HUD and triggers updates
     * @param {boolean} autoFillRate
     */
    function recalcCollateralMetrics(autoFillRate = false) {
        if (_options.getLoanType() !== 'secured') return;

        const { totalCollateral, maxLoan, minRate } = getCollateralSummary(collaterals);

        const totalColEl = document.getElementById('summary-total-collateral');
        const maxLoanEl = document.getElementById('summary-max-loan');
        const minRateEl = document.getElementById('summary-min-rate');

        const fitSummarySpan = (el, text) => {
            if (!el) return;
            el.textContent = text;
            if (text.length >= 14) {
                el.style.fontSize = '9px';
                el.style.letterSpacing = '-0.04em';
            } else if (text.length >= 11) {
                el.style.fontSize = '10.5px';
                el.style.letterSpacing = '-0.02em';
            } else {
                el.style.fontSize = '';
                el.style.letterSpacing = '';
            }
        };

        fitSummarySpan(totalColEl, totalCollateral > 0 ? displayFmt(totalCollateral) : '-');
        fitSummarySpan(maxLoanEl, maxLoan > 0 ? displayFmt(maxLoan) : '-');
        fitSummarySpan(minRateEl, minRate > 0 ? minRate.toFixed(2) + '%' : '-');

        const formInputs = _options.getFormInputs();
        if (autoFillRate && minRate > 0 && formInputs.rate) {
            formInputs.rate.value = minRate.toFixed(2);
            if (typeof _options.validateInput === 'function') _options.validateInput('rate');
        }

        updateCollateralWarnings();
        updateCollateralCashflow();
        updateMaxLoanChip();
        updateCollateralHoldAmount();
    }

    /**
     * Updates the required collateral hold / block amount (مبلغ الحظر المطلوب).
     * Rule: When 1 collateral is used, calculate:
     *   Effective Rate = min(0.90, Redemption / Nominal)
     *   Max Loan = min(Nominal * 0.90, Redemption)
     *   Capped Loan = min(Current Loan Amount, Max Loan)
     *   Hold Amount = min(Nominal, ceil(Capped Loan / (Effective Rate * 1000)) * 1000)
     * When multiple collaterals (> 1) or none (0) are used, the hold amount hint is hidden.
     */
    /**
     * v2.9.28 (§8c): the collateral hold amount, extracted from the three
     * copies of the same 4-line formula (collaterals.js +
     * selfsufficient.js x2). Pure extraction — no arithmetic change.
     * Returns null when the inputs cannot produce a hold (callers treat
     * null as "hide the hold row", their behaviour when guards fail).
     */
    function calculateHoldAmount(nominal, redemption, loanAmount) {
        const n = Number(nominal) || 0, rawR = Number(redemption) || 0;
        const r = rawR > 0 ? rawR : n * 0.90;
        if (n <= 0 || r <= 0 || !(loanAmount > 0)) return null;
        const effRate = Math.min(0.90, r / n);
        if (effRate <= 0) return null;
        const maxLoan = Math.min(n * 0.90, r);
        const cappedLoan = Math.min(loanAmount, maxLoan);
        return Math.min(n, Math.ceil(cappedLoan / (effRate * 1000)) * 1000);
    }

    function updateCollateralHoldAmount() {
        const holdHint = document.getElementById('collateral-hold-hint');
        const holdAmountEl = document.getElementById('collateral-hold-amount');
        if (!holdHint) return;

        if (_options.getLoanType() !== 'secured') {
            holdHint.classList.add('hidden');
            return;
        }

        const validCols = collaterals.filter(c => {
            const amt = (safeParseFloat(c.amount)) || 0;
            return amt > 0;
        });

        // Exactly one collateral required; hide if multiple or zero
        if (validCols.length !== 1) {
            holdHint.classList.add('hidden');
            return;
        }

        const col = validCols[0];
        const n = (safeParseFloat(col.amount)) || 0;
        const rawR = (safeParseFloat(col.redemption)) || 0;
        const r = rawR > 0 ? rawR : (n * 0.90);

        if (n <= 0 || r <= 0) {
            holdHint.classList.add('hidden');
            return;
        }

        const formInputs = _options.getFormInputs();
        let loanAmount = 0;
        if (formInputs.amount && formInputs.amount.value) {
            loanAmount = (safeParseFloat(formInputs.amount.value)) || 0;
        }
        if ((!loanAmount || isNaN(loanAmount) || loanAmount <= 0) && typeof _options.getLastResult === 'function') {
            const lastRes = _options.getLastResult();
            if (lastRes && lastRes.P) {
                loanAmount = Number(lastRes.P) || 0;
            }
        }

        if (loanAmount <= 0) {
            holdHint.classList.add('hidden');
            return;
        }

        const hold = calculateHoldAmount(n, r, loanAmount);
        if (hold === null) {
            holdHint.classList.add('hidden');
            return;
        }

        if (holdAmountEl) {
            holdAmountEl.textContent = displayFmt(hold);
        }
        holdHint.classList.remove('hidden');
    }

    function updateCollateralWarnings() {
        const wAmount = document.getElementById('warning-loan-amount');
        const wRate = document.getElementById('warning-loan-rate');

        if (_options.getLoanType() !== 'secured') {
            if (wAmount) wAmount.classList.add('hidden');
            if (wRate) wRate.classList.add('hidden');
            return;
        }

        const { totalCollateral, maxLoan: maxAllowedLoan, minRate: minRequiredRate, maxRate } = getCollateralSummary(collaterals);
        const formInputs = _options.getFormInputs();
        const lang = _options.getLang();

        const enteredAmount = (safeParseFloat(formInputs.amount?.value)) || 0;
        const enteredRate = (safeParseFloat(formInputs.rate?.value)) || 0;

        if (wAmount) {
            if (totalCollateral > 0 && enteredAmount > maxAllowedLoan) {
                const span = wAmount.querySelector('.warning-text');
                if (span) {
                    span.textContent = t(lang, 'warningExceeds90Collateral').replace('{max}', displayFmt(maxAllowedLoan));
                }
                wAmount.classList.remove('hidden');
            } else {
                wAmount.classList.add('hidden');
            }
        }

        if (wRate) {
            if (maxRate > 0 && enteredRate > 0 && enteredRate < minRequiredRate) {
                const span = wRate.querySelector('.warning-text');
                if (span) {
                    span.textContent = t(lang, 'warningBelowMinRate').replace('{min}', minRequiredRate.toFixed(2));
                }
                wRate.classList.remove('hidden');
            } else {
                wRate.classList.add('hidden');
            }
        }

        updateCollateralHoldAmount();
    }

    function updateCollateralCashflow() {
        const card = document.getElementById('collateral-cashflow-card');
        if (!card) return;

        if (_options.getLoanType() !== 'secured') {
            card.classList.add('hidden');
            return;
        }

        const { totalPeriodicCdReturn, hasCollateral, accrualBasis } = getCollateralSummary(collaterals);
        const formInputs = _options.getFormInputs();
        const lastRes = _options.getLastResult();
        const lang = _options.getLang();

        // v2.9.23 (Stage 8): only trust lastRes.M when it matches the
        // current inputs (same guard as the loan end-date hint). Without
        // it, editing the loan after calculating showed a surplus/deficit
        // for the OLD installment. A stale result falls back to the
        // form's installment field.
        const periodNow = parseInt(document.getElementById('loan-period')?.value, 10);
        const freqNow = parseInt(document.getElementById('installment-freq')?.value, 10) || 1;
        const startNow = document.getElementById('start-date-native')?.value || '';
        const resMatches = !!(lastRes && lastRes.P
            && periodNow === lastRes.N
            && freqNow === (lastRes.freq || 1)
            && startNow === (lastRes.startDate || ''));
        const lastM = (resMatches ? lastRes.M : 0) || (safeParseFloat(formInputs.installment?.value)) || 0;
        const isQuarterly = accrualBasis === 'quarterly';
        const periodicInstallment = lastM; // Installment is already per-period (monthly or quarterly)

        // Round 10 (#2): the card (and its covered-by-interest amount)
        // shows as soon as the inputs complete — collaterals + rate +
        // period — without waiting for the first Calculate, so the
        // user can read/use that amount while filling the form. Before
        // an installment exists, the installment/net boxes dash out.
        const selfP = calculateSelfCoveringLoanAmount();
        if (!hasCollateral || (periodicInstallment <= 0 && selfP <= 0)) {
            card.classList.add('hidden');
            return;
        }
        const hasInstallment = periodicInstallment > 0;

        let netDiff = totalPeriodicCdReturn - periodicInstallment;
        if (Math.abs(netDiff) < 0.005) {
            netDiff = 0;
        }
        const isSurplus = netDiff >= 0;

        const cdReturnEl = document.getElementById('cashflow-cd-return');
        const loanInstEl = document.getElementById('cashflow-loan-inst');
        const netDiffEl = document.getElementById('cashflow-net-diff');
        const badgeEl = document.getElementById('cashflow-badge');
        const diffBoxEl = document.getElementById('cashflow-diff-box');
        const explainEl = document.getElementById('cashflow-explain');

        // Dynamic labels based on monthly vs quarterly basis
        const cdLabelEl = document.getElementById('cashflow-cd-return-label');
        const loanInstLabelEl = document.getElementById('cashflow-loan-inst-label');

        if (cdLabelEl) {
            const cdKey = isQuarterly ? 'cdQuarterlyReturnLabel' : 'cdMonthlyReturnLabel';
            cdLabelEl.textContent = t(lang, cdKey);
            cdLabelEl.setAttribute('data-lang-key', cdKey);
        }
        if (loanInstLabelEl) {
            const loanKey = isQuarterly ? 'loanInstallmentQuarterlyLabel' : 'loanInstallmentMonthlyLabel';
            loanInstLabelEl.textContent = t(lang, loanKey);
            loanInstLabelEl.setAttribute('data-lang-key', loanKey);
        }

        if (cdReturnEl) cdReturnEl.textContent = '+' + displayFmt(totalPeriodicCdReturn);
        if (loanInstEl) loanInstEl.textContent = hasInstallment ? '-' + displayFmt(periodicInstallment) : '—';
        if (netDiffEl) {
            netDiffEl.textContent = hasInstallment ? (isSurplus ? '+' : '') + displayFmt(netDiff) : '—';
            netDiffEl.className = !hasInstallment
                ? 'font-black text-gray-400 dark:text-gray-500 text-xs sm:text-sm select-text'
                : isSurplus
                ? 'font-black text-emerald-700 dark:text-emerald-300 text-xs sm:text-sm select-text'
                : 'font-black text-red-600 dark:text-red-400 text-xs sm:text-sm select-text';
        }

        if (diffBoxEl) {
            diffBoxEl.className = !hasInstallment
                ? 'border border-gray-200 dark:border-gray-700 p-1.5 rounded-lg flex flex-col justify-between min-h-[44px]'
                : isSurplus
                ? 'bg-emerald-50/80 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 p-1.5 rounded-lg flex flex-col justify-between min-h-[44px]'
                : 'cashflow-diff-deficit border p-1.5 rounded-lg flex flex-col justify-between min-h-[44px]';
        }

        if (badgeEl) {
            badgeEl.textContent = isSurplus ? t(lang, 'cashflowSurplusBadge') : t(lang, 'cashflowDeficitBadge');
            badgeEl.className = isSurplus
                ? 'text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300'
                : 'cashflow-badge-deficit text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap';
            badgeEl.classList.toggle('hidden', !hasInstallment);
        }

        if (explainEl) {
            explainEl.textContent = isSurplus
                ? t(lang, 'cashflowSurplusExplain')
                : t(lang, 'cashflowDeficitExplain');
            explainEl.classList.toggle('hidden', !hasInstallment);
        }

        // Self-covering reference loan amount (selfP computed above)
        const selfRow = document.getElementById('cashflow-self-covering-row');
        const selfAmtEl = document.getElementById('cashflow-self-covering-amount');
        if (selfRow && selfAmtEl && selfP > 0) {
            selfAmtEl.textContent = selfP.toLocaleString('en-US') + ' EGP';
            selfRow.classList.remove('hidden');
        } else if (selfRow) {
            selfRow.classList.add('hidden');
        }

        card.classList.remove('hidden');
    }

    /**
     * Calculates the loan amount P at which CD returns cover the loan installment
     * @returns {number} Integer self-covering principal
     */
    function calculateSelfCoveringLoanAmount() {
        if (_options.getLoanType() !== 'secured') return 0;

        const { totalPeriodicCdReturn } = getCollateralSummary(collaterals);
        if (totalPeriodicCdReturn <= 0) return 0;

        const formInputs = _options.getFormInputs();
        const rateVal = safeParseFloat(formInputs.rate?.value);
        const periodVal = parseInt(formInputs.period?.value, 10);
        const freqVal = collateralAccrualBasis === 'quarterly' ? 3 : 1;

        if (isNaN(rateVal) || rateVal < 0 || isNaN(periodVal) || periodVal <= 0) return 0;

        // Target periodic installment equals total periodic CD return
        const mTarget = totalPeriodicCdReturn;
        const i = (rateVal / 100) * (freqVal / 12);

        const pExact = (i === 0)
            ? (mTarget * periodVal)
            : (mTarget * (Math.pow(1 + i, periodVal) - 1) / (i * Math.pow(1 + i, periodVal)));

        if (!isFinite(pExact) || pExact <= 0) return 0;

        let pInt = Math.floor(pExact);

        const getM = (pCandidate) => {
            const rawM = (i === 0)
                ? (pCandidate / periodVal)
                : (pCandidate * i * Math.pow(1 + i, periodVal) / (Math.pow(1 + i, periodVal) - 1));
            return round2(rawM);
        };

        while (pInt > 0 && (getM(pInt) - totalPeriodicCdReturn > 0.0049)) {
            pInt--;
        }

        return pInt > 0 ? pInt : 0;
    }

    function updateMaxLoanChip() {
        const chipContainer = document.getElementById('max-loan-chip-container') || document.getElementById('self-covering-chip-container');
        const chipVal = document.getElementById('max-loan-chip-val') || document.getElementById('self-covering-chip-val');
        if (!chipContainer || !chipVal) return;

        if (_options.getLoanType() !== 'secured') {
            chipContainer.classList.add('hidden');
            return;
        }

        const { maxLoan } = getCollateralSummary(collaterals);
        if (maxLoan > 0) {
            chipVal.textContent = Math.floor(maxLoan).toLocaleString('en-US') + ' ' + (_options.getLang() === 'ar' ? 'ج.م' : 'EGP');
            chipContainer.classList.remove('hidden');
        } else {
            chipContainer.classList.add('hidden');
        }
    }

    // Shared tail for "apply a computed loan amount to the form": set the
    // amount field, re-validate it, switch solve-for to installment, and
    // ask the app to recalculate. Used by both applyMaxLoanAmount and
    // applySelfCoveringLoanAmount (was a duplicated ~12-line block).
    function applyLoanAmountValue(pVal) {
        const formInputs = _options.getFormInputs();
        if (!formInputs.amount) return false;

        haptic('medium');

        formInputs.amount.value = pVal.toLocaleString('en-US');
        formInputs.amount.dispatchEvent(new Event('input', { bubbles: true }));
        if (typeof _options.validateInput === 'function') _options.validateInput('amount');

        const instRadio = document.querySelector('input[name="calc-target"][value="installment"]');
        if (instRadio && !instRadio.checked) {
            // v2.9.50 (F4): the checked state is set by setActiveKey, reached
            // through the pill 'change' listener — no direct write here.
            instRadio.dispatchEvent(new Event('change', { bubbles: true }));
        }

        if (typeof _options.onRecalcRequired === 'function') {
            _options.onRecalcRequired();
        }
        return true;
    }

    function applyMaxLoanAmount() {
        const { maxLoan } = getCollateralSummary(collaterals);
        if (maxLoan <= 0) return;
        applyLoanAmountValue(Math.floor(maxLoan));
    }

    function applySelfCoveringLoanAmount() {
        const p = calculateSelfCoveringLoanAmount();
        if (p <= 0) return;
        applyLoanAmountValue(p);
    }

    /**
     * Initialize collateral buttons and events
     * @param {Object} options
     */
    function initCollaterals(options = {}) {
        _options = Object.assign(_options, options);

        const addColBtn = document.getElementById('add-collateral-btn');
        if (addColBtn) {
            addColBtn.addEventListener('click', () => {
                haptic('light');
                const newId = nextCollateralId++;
                collaterals.push({ id: newId, amount: '', redemption: '', rate: '' });
                renderCollaterals(newId);
                const lang = _options.getLang();
                announceCollateralStatus((t(lang, 'collateralAdded')).replace('{index}', collaterals.length));
            });
        }

        const clearColBtn = document.getElementById('clear-collateral-btn');
        if (clearColBtn) {
            clearColBtn.addEventListener('click', () => {
                haptic('medium');
                collaterals = [{ id: 1, amount: '', redemption: '', rate: '' }];
                nextCollateralId = 2;
                renderCollaterals();
                recalcCollateralMetrics();
                const lang = _options.getLang();
                announceCollateralStatus(t(lang, 'collateralsCleared'));
            });
        }

        const applySelfBtn = document.getElementById('apply-self-covering-btn');
        if (applySelfBtn) {
            applySelfBtn.addEventListener('click', () => applySelfCoveringLoanAmount());
        }

        const maxChip = document.getElementById('max-loan-chip') || document.getElementById('self-covering-chip');
        if (maxChip) {
            maxChip.addEventListener('click', () => applyMaxLoanAmount());
        }

        // Global Collateral Interest Accrual Basis Buttons
        const monthlyBasisBtn = document.getElementById('col-basis-monthly-btn');
        const quarterlyBasisBtn = document.getElementById('col-basis-quarterly-btn');

        const updateBasisButtonsUI = (basis) => {
            if (monthlyBasisBtn && quarterlyBasisBtn) {
                if (basis === 'quarterly') {
                    quarterlyBasisBtn.className = 'col-basis-btn py-1 px-2.5 rounded-md text-[11px] sm:text-xs font-bold transition-all shadow-xs bg-white dark:bg-gray-700 text-indigo-600 dark:text-indigo-300';
                    monthlyBasisBtn.className = 'col-basis-btn py-1 px-2.5 rounded-md text-[11px] sm:text-xs font-semibold transition-all text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white';
                } else {
                    monthlyBasisBtn.className = 'col-basis-btn py-1 px-2.5 rounded-md text-[11px] sm:text-xs font-bold transition-all shadow-xs bg-white dark:bg-gray-700 text-indigo-600 dark:text-indigo-300';
                    quarterlyBasisBtn.className = 'col-basis-btn py-1 px-2.5 rounded-md text-[11px] sm:text-xs font-semibold transition-all text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white';
                }
            }
        };

        const setAccrualBasis = (basis, triggerCallback = true) => {
            if (basis !== 'quarterly' && basis !== 'monthly') basis = 'monthly';
            if (collateralAccrualBasis === basis) return;
            collateralAccrualBasis = basis;
            updateBasisButtonsUI(collateralAccrualBasis);
            recalcCollateralMetrics();
            if (triggerCallback && typeof _options.onBasisChanged === 'function') {
                _options.onBasisChanged(collateralAccrualBasis);
            }
        };

        if (monthlyBasisBtn) {
            monthlyBasisBtn.addEventListener('click', () => {
                haptic('light');
                setAccrualBasis('monthly');
            });
        }
        if (quarterlyBasisBtn) {
            quarterlyBasisBtn.addEventListener('click', () => {
                haptic('light');
                setAccrualBasis('quarterly');
            });
        }

        updateBasisButtonsUI(collateralAccrualBasis);

        // v2.9.28 (§13e): the cashflow badge's initial text comes from JS,
        // not hardcoded HTML — a fresh AR load must not read "Surplus".
        // Surplus is the default state (matches the emerald styling); the
        // real state is written by updateCollateralCashflow whenever the
        // card becomes visible.
        const badgeEl = document.getElementById('cashflow-badge');
        if (badgeEl) badgeEl.textContent = t(_options.getLang(), 'cashflowSurplusBadge');
    }

    function setAccrualBasisExternal(basis) {
        if (basis !== 'quarterly' && basis !== 'monthly') basis = 'monthly';
        collateralAccrualBasis = basis;
        const monthlyBasisBtn = document.getElementById('col-basis-monthly-btn');
        const quarterlyBasisBtn = document.getElementById('col-basis-quarterly-btn');
        if (monthlyBasisBtn && quarterlyBasisBtn) {
            if (basis === 'quarterly') {
                quarterlyBasisBtn.className = 'col-basis-btn py-1 px-2.5 rounded-md text-[11px] sm:text-xs font-bold transition-all shadow-xs bg-white dark:bg-gray-700 text-indigo-600 dark:text-indigo-300';
                monthlyBasisBtn.className = 'col-basis-btn py-1 px-2.5 rounded-md text-[11px] sm:text-xs font-semibold transition-all text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white';
            } else {
                monthlyBasisBtn.className = 'col-basis-btn py-1 px-2.5 rounded-md text-[11px] sm:text-xs font-bold transition-all shadow-xs bg-white dark:bg-gray-700 text-indigo-600 dark:text-indigo-300';
                quarterlyBasisBtn.className = 'col-basis-btn py-1 px-2.5 rounded-md text-[11px] sm:text-xs font-semibold transition-all text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white';
            }
        }
        recalcCollateralMetrics();
        if (typeof _options.onBasisChanged === 'function') {
            _options.onBasisChanged(collateralAccrualBasis);
        }
    }

    function hasCollateralRedemptionErrors() {
        return collaterals.some(c => {
            const a = safeParseFloat(c.amount);
            const red = safeParseFloat(c.redemption);
            return !isNaN(a) && a > 0 && !isNaN(red) && red > a;
        });
    }

    function resetCollateralsState() {
        collaterals = [{ id: 1, amount: '', redemption: '', rate: '' }];
        nextCollateralId = 2;
        setAccrualBasisExternal('monthly');
        renderCollaterals();
        recalcCollateralMetrics(false);
    }

    // Export module to global scope
    window.CollateralManager = {
        get: getCollaterals,
        getRaw: () => collaterals,
        getAccrualBasis: () => collateralAccrualBasis,
        setAccrualBasis: setAccrualBasisExternal,
        hasRedemptionErrors: hasCollateralRedemptionErrors,
        reset: resetCollateralsState,
        setRaw: (newList) => {
            if (Array.isArray(newList)) {
                collaterals = newList;
                nextCollateralId = collaterals.length + 1;
                renderCollaterals();
                recalcCollateralMetrics(false);
            }
        },
        setFromCd1: setMainCollateralsFromCd1,
        render: renderCollaterals,
        recalc: recalcCollateralMetrics,
        updateWarnings: updateCollateralWarnings,
        updateCashflow: updateCollateralCashflow,
        updateMaxLoanChip: updateMaxLoanChip,
        updateSelfCoveringChip: updateMaxLoanChip,
        updateHold: updateCollateralHoldAmount,
        applyMaxLoanAmount: applyMaxLoanAmount,
        applySelfCoveringLoanAmount: applySelfCoveringLoanAmount,
        init: initCollaterals
    };

    // Backward-compatible global bindings
    window.renderCollaterals = renderCollaterals;
    window.recalcCollateralMetrics = recalcCollateralMetrics;
    window.updateCollateralWarnings = updateCollateralWarnings;
    window.updateCollateralCashflow = updateCollateralCashflow;
    window.updateMaxLoanChip = updateMaxLoanChip;
    window.updateSelfCoveringChip = updateMaxLoanChip;
    window.updateCollateralHoldAmount = updateCollateralHoldAmount;
    window.calculateHoldAmount = calculateHoldAmount;
    window.applyMaxLoanAmount = applyMaxLoanAmount;
    window.applySelfCoveringLoanAmount = applySelfCoveringLoanAmount;
    window.getCollateralAccrualBasis = () => collateralAccrualBasis;
    window.setCollateralAccrualBasis = setAccrualBasisExternal;
})();
