/**
 * js/app.js - Main Application Logic
 * Fixed: Radio button integration, Safe number parsing, Race conditions
 */

(function () { // Wrap in IIFE to prevent global variable collisions


    // --- Constants ---
    // APP_VERSION is now loaded from version.js (global scope)


    const Z_INDEX = {
        OVERLAY: 99999,
        MODAL: 9999,
        TOAST: 100
    };

    // Note: Export and print utilities are maintained in js/export.js (ExportManager)

    // v2.9.51 (F2/7b): the schedule is a result object, not a bare array.
    // rows: the installment rows (byte-identical to the old bare array).
    // freq / principal / periodMonths: the inputs the rows were generated
    // from, so a reader can prove the schedule belongs to the current
    // inputs. generatedAt: ISO timestamp of the generation (null when
    // there is no schedule). version: APP_VERSION at generation time.
    function createScheduleResult(rows, meta) {
        return {
            rows,
            freq: meta?.freq ?? null,
            principal: meta?.principal ?? null,
            periodMonths: meta?.periodMonths ?? null,
            generatedAt: meta?.generatedAt ?? null,
            version: APP_VERSION
        };
    }

    // --- Local State & Utils ---
    const AppState = {
        activeKey: 'installment', // Default
        loanType: 'unsecured',
        lang: localStorage.getItem('language') || (navigator.language.startsWith('ar') ? 'ar' : 'en'),
        theme: localStorage.getItem('theme') || 'system',
        lastRes: null,
        // v2.9.19 (F3): stale is a boolean state, not just a CSS class.
        // markResultStale() sets it; clearResultStale() clears it.
        isStale: false,
        // v2.9.53 (SS-stale): same idea for the self-sufficient solution —
        // set when an SS input changes after an SS calculation, cleared on
        // SS recalculation / reset. The loan flag is untouched.
        ssStale: false,
        // v2.9.50 (F6): date-field validity, keyed by input id — written by
        // dateinput.js through the LoanCalcApp seam, read in appCalculate
        // and reset. Not a DOM expando on the input element.
        dateValid: {},
        schedule: createScheduleResult([])
    };

    /**
     * Dispatch polite screen-reader announcements to dedicated live regions
     */
    function announceLiveStatus(regionId, message) {
        if (!message) return;
        const liveRegion = document.getElementById(regionId);
        if (!liveRegion) return;
        liveRegion.textContent = '';
        setTimeout(() => {
            liveRegion.textContent = message;
        }, 50);
    }

    // Use global fmt from logic.js if available, else fallback
    const displayFmt = (n) => fmt(n);


    // v2.9.18 (#32): set an element's text only if it exists. The success
    // path used to dereference getElementById(...).textContent directly, so
    // a missing element threw and the whole calculation display died.
// v2.9.23 (Stage 8): the hero period carries its unit — a bare number
// is ambiguous (with quarterly frequency N is quarters, not months).
function periodWithUnit(n, freq) {
    if (n == null || n === '') return n;
    const unit = (freq === 3) ? t(AppState.lang, 'quartersUnit') : t(AppState.lang, 'monthsUnit');
    return `${n} ${unit}`;
}

function setText(id, value) {
        const el = document.getElementById(id);
        if (el) el.textContent = value;
    };

    // [STEP 1] Define Core Keys
    const CORE_KEYS = ['amount', 'rate', 'period', 'installment'];

    // DOM Elements Cache
    let formInputs = {};
    let inputGroups = {};
    let errorLabels = {};
    let dateInputs = {};

    // v2.9.19 (F4): one function owns the solve-for target. It sets the
    // state, checks the radio (the visible truth), and refreshes the
    // fields — so the three reconciliations that used to re-read the
    // radio in updateInputState, appCalculate and the pill handler are
    // gone. Callers change the target only through this.
    function setActiveKey(key) {
        AppState.activeKey = key;
        const radio = document.querySelector(`input[name="calc-target"][value="${key}"]`);
        if (radio) radio.checked = true;
        updateInputState(inputGroups, formInputs, errorLabels, AppState.activeKey, AppState.lang);
    }
    let themeOptionsCache = null;
    let langOptionsCache = null;

    // --- Initialization ---
    window.addEventListener('load', () => {
        if ('scrollRestoration' in history) {
            history.scrollRestoration = 'manual';
        }
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });

        // 1. Initialize DOM Cache securely
        formInputs = {
            amount: document.getElementById('loan-amount'),
            rate: document.getElementById('interest-rate'),
            period: document.getElementById('loan-period'),
            installment: document.getElementById('monthly-installment')
        };
        inputGroups = {
            amount: document.getElementById('group-amount'),
            rate: document.getElementById('group-rate'),
            period: document.getElementById('group-period'),
            installment: document.getElementById('group-installment')
        };
        errorLabels = {
            amount: document.getElementById('error-amount'),
            rate: document.getElementById('error-rate'),
            period: document.getElementById('error-period'),
            installment: document.getElementById('error-installment')
        };
        dateInputs = {
            startDisplay: document.getElementById('start-date-display'),
            startNative: document.getElementById('start-date-native'),
            firstDisplay: document.getElementById('first-inst-date-display'),
            firstNative: document.getElementById('first-inst-date-native')
        };

        // Safety Check
        if (!formInputs.amount) return;

        // 2. Initialize PWA & UI (Safe Call)
        initPWA();
        initOfflineIndicator();
        if (BackHandler.init) BackHandler.init();

        // 2.3 Prevent pinch-to-zoom on phones only (even if the browser
        // ignores the viewport meta). Desktop zoom stays enabled - see
        // the conditional viewport meta in index.html.
        const isZoomLockedDevice = () => window.matchMedia('(pointer: coarse)').matches && window.innerWidth < 900;
        document.addEventListener('touchmove', (e) => {
            if (e.touches.length > 1 && isZoomLockedDevice()) e.preventDefault();
        }, { passive: false });
        document.addEventListener('gesturestart', (e) => { if (isZoomLockedDevice()) e.preventDefault(); });
        document.addEventListener('gesturechange', (e) => { if (isZoomLockedDevice()) e.preventDefault(); });

        // 2.5 Set About modal version from centralized constant
        const versionDisplay = document.getElementById('app-version-display');
        if (versionDisplay) versionDisplay.textContent = 'Version ' + APP_VERSION;

        setTimeout(() => { document.body.classList.remove('preload'); }, 150);

        // 3. Load Preferences
        AppState.lang = localStorage.getItem('language') || (navigator.language.startsWith('ar') ? 'ar' : 'en');
        AppState.theme = localStorage.getItem('theme') || 'system';

        // 4. Set Initial Date if empty
        if (dateInputs.startNative && !dateInputs.startNative.value) {
            const today = new Date();
            // Use local date components to avoid UTC off-by-one (valueAsDate uses UTC)
            const todayISO = formatISODate(today);
            seedDateField(today, dateInputs.startNative, dateInputs.startDisplay);

            // Also set first installment date: 5th of second month after booking date
            if (dateInputs.firstNative) {
                const firstInstDate = getFirstInstallmentDate(today, 1);
                seedDateField(firstInstDate, dateInputs.firstNative, dateInputs.firstDisplay);
                // Seed min so constraint is enforced immediately (today cannot be overridden)
                dateInputs.firstNative.min = todayISO;
            }
        }

        // 5. Initialize Theme & Lang
        initTheme(AppState.lastRes);
        updateLangUI(AppState.lang);

        // 6. INITIALIZE RADIO STATE
        const checkedRadio = document.querySelector('input[name="calc-target"]:checked');
        setActiveKey(checkedRadio ? checkedRadio.value : AppState.activeKey);
        // v2.9.11: the hero label must reflect the restored target from
        // the first paint (its data-lang-key covers the default only).
        updateSummaryHero();

        updateThemeMenuState(AppState.theme);

        // 7. Setup Event Listeners
        setupEventListeners();
        setupMobileKeyboard();
        LoanTypeManager.setLoanType('unsecured', { immediate: true });

        // Proactive loan end date hint updates on date or period changes
        ['input', 'change'].forEach(evt => {
            if (dateInputs.startDisplay) dateInputs.startDisplay.addEventListener(evt, updateLoanEndDateHint);
            if (dateInputs.startNative) dateInputs.startNative.addEventListener(evt, updateLoanEndDateHint);
            if (dateInputs.firstNative) dateInputs.firstNative.addEventListener(evt, updateLoanEndDateHint);
            if (formInputs.period) formInputs.period.addEventListener(evt, updateLoanEndDateHint);
        });
        updateLoanEndDateHint();

        // 8. Initialize Gestures
        // v2.9.19 (F7): initSwipeToClose() is deleted — modals.js owns
        // swipe-to-dismiss now (one system, lifecycle-aware, with the
        // drag-follow visual ported into it).

        // 9. Handle Shared Data
        handleSharedData();

        document.body.classList.add('lang-ready');
    });

    // --- Helper Logic ---

    // --- Collateral Management (Delegated to js/collaterals.js) ---
    const renderCollaterals = (id) => CollateralManager.render(id);
    const recalcCollateralMetrics = (auto) => CollateralManager.recalc(auto);
    const updateCollateralWarnings = () => CollateralManager.updateWarnings();
    const updateCollateralCashflow = () => CollateralManager.updateCashflow();
    const updateMaxLoanChip = () => (CollateralManager.updateMaxLoanChip ? CollateralManager.updateMaxLoanChip() : CollateralManager.updateSelfCoveringChip());
    const applyMaxLoanAmount = () => CollateralManager.applyMaxLoanAmount();
    const applySelfCoveringLoanAmount = () => CollateralManager.applySelfCoveringLoanAmount();


    function getNextEditableCoreInput(currentEl) {
        let foundCurrent = false;
        for (let i = 0; i < CORE_KEYS.length; i++) {
            const k = CORE_KEYS[i];
            if (k === AppState.activeKey) continue;
            const input = formInputs[k];
            if (!input || input.hasAttribute('readonly')) continue;
            if (foundCurrent) return input;
            if (input === currentEl) foundCurrent = true;
        }
        return null;
    }

    function coreInputsFilled() {
        for (let i = 0; i < CORE_KEYS.length; i++) {
            const k = CORE_KEYS[i];
            if (k === AppState.activeKey) continue;
            const input = formInputs[k];
            if (!input || input.value.trim() === '') return false;
        }
        return true;
    }

    function updateSummaryView(isAdvanced) {
        const std = document.getElementById('std-installments-view');
        const adv = document.getElementById('adv-installments-view');
        if (!std || !adv) return;

        if (isAdvanced) {
            std.classList.remove('expanded');
            adv.classList.add('expanded');
        } else {
            adv.classList.remove('expanded');
            std.classList.add('expanded');
        }
    }

    function showFirstTimeTutorial(lang) {
        // Versioned key - increment version to show updated tooltip to all users
        const TOOLTIP_VERSION = 'v3';
        const TOOLTIP_KEY = `tutorialTooltipShown_${TOOLTIP_VERSION}`;

        // Check if already shown for this version
        if (localStorage.getItem(TOOLTIP_KEY)) return;

        // Never trigger if any modal or date picker is currently open
        if (ScrollLock.isAnyModalOrPickerOpen()) return;
        const openModals = document.querySelectorAll('.modal:not(.pointer-events-none)');
        if (openModals.length > 0) return;

        // Wait a bit for the page to settle
        setTimeout(() => {
            if (ScrollLock.isAnyModalOrPickerOpen()) return;
            const openModalsNow = document.querySelectorAll('.modal:not(.pointer-events-none)');
            if (openModalsNow.length > 0) return;
            if (document.querySelector('.tutorial-tooltip')) return;


            // v2.9.9: the tooltip attaches to the Solve-for pill group and
            // sits below it (the centred top arrow points up at the group).
            let attachTo = null;
            let arrowClass = 'from-top';

            const solveGroup = document.getElementById('solve-for-group');
            if (!solveGroup) return;
            attachTo = solveGroup;

            // Create tooltip element
            const tooltip = document.createElement('div');
            tooltip.className = `tutorial-tooltip pulse ${arrowClass}`;
            
            const contentDiv = document.createElement('div');
            contentDiv.style.cssText = 'display: flex; align-items: flex-start; gap: 8px;';

            // Clean modern icon
            const infoIcon = document.createElement('div');
            infoIcon.innerHTML = `<svg class="flex-shrink-0 text-blue-400" style="width: 18px; height: 18px; margin-top: 1px;" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>`;
            contentDiv.appendChild(infoIcon.firstElementChild);

            const textSpan = document.createElement('span');
            textSpan.textContent = t(AppState.lang, 'tutorialTooltipSolver');
            contentDiv.appendChild(textSpan);

            const dismissBtn = document.createElement('button');
            dismissBtn.type = 'button';
            dismissBtn.className = 'tutorial-tooltip-btn';
            dismissBtn.id = 'dismiss-tutorial';
            dismissBtn.textContent = t(AppState.lang, 'gotIt');

            tooltip.appendChild(contentDiv);
            tooltip.appendChild(dismissBtn);

            // Position below the Solve-for pills (base arrow points up)
            attachTo.style.position = 'relative';
            attachTo.style.overflow = 'visible';
            tooltip.style.top = 'calc(100% + 10px)';
            tooltip.style.transform = 'none';
            tooltip.style.left = '0';
            tooltip.style.right = '0';
            tooltip.style.marginInline = 'auto';
            attachTo.appendChild(tooltip);

            // Dismiss handler
            const dismissTooltip = () => {
                if (tooltip._autoDismissTimer) {
                    clearTimeout(tooltip._autoDismissTimer);
                    tooltip._autoDismissTimer = null;
                }
                tooltip.classList.remove('pulse');
                tooltip.classList.add('is-dismissing');
                localStorage.setItem(TOOLTIP_KEY, 'true');
                haptic('light');
                setTimeout(() => {
                    if (tooltip.parentElement) tooltip.remove();
                }, 250);
            };

            if (dismissBtn) {
                dismissBtn.addEventListener('click', dismissTooltip);
            }

            // Dismiss on any radio button click
            document.querySelectorAll('input[name="calc-target"]').forEach(radio => {
                radio.addEventListener('change', dismissTooltip, { once: true });
            });

            // Auto-dismiss after 15 seconds of viewing the form
            tooltip._autoDismissTimer = setTimeout(() => {
                if (tooltip.parentElement) dismissTooltip();
            }, 15000);
        }, 800);
    }

    function updateLoanEndDateHint() {
        const hintValEl = document.getElementById('loan-end-date-val');
        const summaryEndDateEl = document.getElementById('summary-end-date');
        if (!hintValEl && !summaryEndDateEl) return;

        // 1. If a schedule was generated for the CURRENT inputs, use its
        //    exact last installment date. Otherwise fall through to the
        //    proactive computation below, so the hint follows the period
        //    (and start date / frequency) as the user edits it, instead
        //    of staying stuck on the last calculation's end date.
        //    (Advanced mode with a first-installment date is never trusted
        //    from the schedule: that date is not stored in lastRes.)
        const periodNow = parseInt(document.getElementById('loan-period')?.value, 10);
        const freqNow = parseInt(document.getElementById('installment-freq')?.value, 10) || 1;
        const startNow = document.getElementById('start-date-native')?.value || '';
        const firstDateSet = document.getElementById('first-inst-date-native')?.value;
        const isAdvNow = document.getElementById('advanced-toggle')?.checked || false;
        const scheduleMatches = !!(AppState.lastRes && AppState.lastRes.targetKey
            && periodNow === AppState.lastRes.N
            && freqNow === (AppState.lastRes.freq || 1)
            && startNow === (AppState.lastRes.startDate || ''));
        if (AppState.schedule && AppState.schedule.rows && AppState.schedule.rows.length > 0 && scheduleMatches && !(isAdvNow && firstDateSet)) {
            const lastRow = AppState.schedule.rows[AppState.schedule.rows.length - 1];
            if (lastRow && lastRow.rawDate) {
                const endFormatted = formatDisplayDate(lastRow.rawDate);
                if (hintValEl) hintValEl.textContent = endFormatted;
                if (summaryEndDateEl) {
                    const prefix = t(AppState.lang, 'summaryEndDatePrefix') || (AppState.lang === 'ar' ? 'الانتهاء: ' : 'Ends: ');
                    summaryEndDateEl.textContent = prefix + endFormatted;
                }
                return;
            }
        }

        // 2. Otherwise calculate proactively from Start Date + Period
        const startNative = document.getElementById('start-date-native')?.value;
        const startDisplay = document.getElementById('start-date-display')?.value;
        const periodVal = parseInt(document.getElementById('loan-period')?.value, 10);
        const freq = parseInt(document.getElementById('installment-freq')?.value, 10) || 1;

        let baseDate = null;
        if (startNative) {
            baseDate = parseISODate(startNative);
        } else if (startDisplay && startDisplay.length === 10) {
            baseDate = parseDisplayDate(startDisplay);
        }

        if (baseDate && !isNaN(baseDate.getTime()) && periodVal > 0) {
            const isAdvanced = document.getElementById('advanced-toggle')?.checked || false;
            let finalDate;
            if (isAdvanced) {
                const firstNative = document.getElementById('first-inst-date-native')?.value;
                let m1Date = null;
                if (firstNative) {
                    m1Date = parseISODate(firstNative);
                }
                if (m1Date && !isNaN(m1Date.getTime())) {
                    finalDate = addMonthsClamped(m1Date, (periodVal - 1) * freq);
                } else {
                    finalDate = addMonthsClamped(baseDate, periodVal * freq);
                }
            } else {
                finalDate = addMonthsClamped(baseDate, periodVal * freq);
            }

            const endFormatted = formatDisplayDate(finalDate);
            if (hintValEl) hintValEl.textContent = endFormatted;
            if (summaryEndDateEl) {
                const prefix = t(AppState.lang, 'summaryEndDatePrefix') || (AppState.lang === 'ar' ? 'الانتهاء: ' : 'Ends: ');
                summaryEndDateEl.textContent = prefix + endFormatted;
            }
        } else {
            if (hintValEl) hintValEl.textContent = '-';
            if (summaryEndDateEl) summaryEndDateEl.textContent = '';
        }
    }

    // --- Menu helpers + dropdown keyboard nav live in js/menus.js (Phase 3a, v2.9.42) ---

    function animateToggleBounce(toggleElement) {
        const knob = toggleElement?.parentElement?.querySelector('.m3-switch-track, div');
        if (knob) {
            knob.classList.remove('animate-toggle-bounce');
            void knob.offsetWidth; // Force reflow
            knob.classList.add('animate-toggle-bounce');
        }
    }

    // --- Event Listeners Setup (Modularized) ---

    // Theme & language menu listeners live in js/menus.js (Phase 3a, v2.9.42).

    function setupCalculationTargetListeners() {
        LoanTypeManager.setupLoanTypeListeners();

        // Initialize Multi-Collateral Manager
        if (CollateralManager.init) {
            CollateralManager.init({
                getLang: () => AppState.lang,
                getLoanType: () => AppState.loanType,
                getFormInputs: () => formInputs,
                getLastResult: () => AppState.lastRes,
                onRecalcRequired: () => { if (coreInputsFilled()) appCalculate(); },
                validateInput: (key) => validateInput(key),
                onBasisChanged: (basis) => {
                    const freqSel = document.getElementById('installment-freq');
                    const targetFreq = basis === 'quarterly' ? '3' : '1';
                    if (freqSel && freqSel.value !== targetFreq) {
                        freqSel.value = targetFreq;
                        freqSel.dispatchEvent(new Event('change'));
                    }
                }
            });
        }


        // --- SOLVE-FOR PILL LISTENER ---
        document.querySelectorAll('input[name="calc-target"]').forEach(radio => {
            radio.addEventListener('change', (e) => {
                setActiveKey(e.target.value);
                // Clear errors on mode switch
                Object.values(errorLabels).forEach(el => el.classList.add('hidden'));
                // v2.9.9: switching the target never recalculates — the shown
                // result belongs to the old target, so mark it stale.
                markResultStale();
                // v2.9.10: the hero now asks the new question; its answer
                // is unknown until the next Calculate.
                updateSummaryHero();
                haptic('light');
            });
        });

        Object.keys(formInputs).forEach(key => {
            const input = formInputs[key];
            if (!input) return;

            input.addEventListener('input', () => {
                if (key === 'amount' || key === 'installment') {
                    formatCurrencyInput(input);
                    if (key === 'amount'  && CollateralManager.updateHold) {
                        CollateralManager.updateHold();
                    }
                } else if (key === 'period') {
                    validatePeriodInput(input);
                } else if (key === 'rate') {
                    validateRateInput(input);
                }
                validateInput(key);
                // Refresh chip when rate or period changes (self-covering formula depends on them)
                if (key === 'rate' || key === 'period') updateMaxLoanChip();
                // Round 10 (#2): the cashflow card (incl. the
                // covered-by-interest amount) refreshes live as the
                // inputs complete — no Calculate needed to read it.
                if (key === 'amount' || key === 'installment' || key === 'rate' || key === 'period') updateCollateralCashflow();
                // v2.9.11: any edit dims the shown result (it no longer
                // matches the inputs) — but the banner stays hidden
                // while typing; it appears on change, below.
                markResultStale(false);
            });

            input.addEventListener('change', () => {
                // The field is committed (blur/Enter) — now the banner
                // may explain why the summary is dimmed.
                markResultStale();
            });

            input.addEventListener('blur', () => {
                // v2.9.9: blur never changes the target. Clearing a field
                // just leaves it empty — the target only changes via the
                // Solve-for pills above the form.
                if (input.value.trim() !== '') {
                    validateInput(key);
                    if (key === 'rate') formatRateInputBlur(input);
                }
            });

            // v2.9.9: the target field is read-only — focusing it explains
            // how to edit it instead of silently flipping the target.
            input.addEventListener('focus', () => {
                if (key === AppState.activeKey) {
                    showToast(t(AppState.lang, 'changeSolveForHint'), 'normal');
                }
            });
        });

        // TD Rate - validation for percentage input (numbers only, max 100%)
        // v2.9.28 (§8a fix): the input is id="td2-rate" — the old
        // "td-rate" lookup returned null and the guard below silently
        // skipped the binding, so this field had no validation at all.
        const tdRateInput = document.getElementById('td2-rate');
        const tdRateGroup = document.getElementById('group-td2-rate');
        const tdRateError = document.getElementById('error-td2-rate');
        if (tdRateInput && tdRateGroup) {
            bindPercentCap(tdRateInput, { group: tdRateGroup, errorEl: tdRateError, errorId: 'error-td2-rate', getLang: () => AppState.lang });
        }

        // TD Amount
        const tdAmount = document.getElementById('td-amount');
        if (tdAmount) tdAmount.addEventListener('input', (e) => { formatCurrencyInput(e.target); });

        // Admin Fees
        const adminInput = document.getElementById('admin-fees');
        if (adminInput) {
            bindPercentCap(adminInput, { useTitle: true, getLang: () => AppState.lang });
        }

        // Stamp Rate - validation for percentage input
        const stampRateInput = document.getElementById('stamp-rate');
        if (stampRateInput) {
            bindPercentCap(stampRateInput, { useTitle: true, getLang: () => AppState.lang });
        }

        // DBR inputs (round 8): money amounts — comma-format like the loan
        // amount field, and any edit dims the shown result (same as the
        // core fields). They are optional and never feed the loan math.
        const updateDbrAllowedHint = () => {
            const hint = document.getElementById('dbr-allowed-hint');
            if (!hint) return;
            const income = safeParseFloat(document.getElementById('dbr-income')?.value) || 0;
            const obligations = safeParseFloat(document.getElementById('dbr-obligations')?.value) || 0;
            if (income <= 0) { hint.classList.add('hidden'); return; }
            const allowed = income * 0.5 - obligations;
            hint.textContent = allowed > 0
                ? t(AppState.lang, 'dbrAllowedHint').replace('{amount}', Math.floor(allowed).toLocaleString('en-US'))
                : t(AppState.lang, 'dbrAllowedNone');
            hint.classList.toggle('text-red-500', allowed <= 0);
            hint.classList.remove('hidden');
        };
        window.updateDbrAllowedHint = updateDbrAllowedHint;
        ['dbr-income', 'dbr-obligations'].forEach(id => {
            const el = document.getElementById(id);
            if (!el) return;
            el.addEventListener('input', () => { formatCurrencyInput(el); markResultStale(false); updateDbrAllowedHint(); });
            el.addEventListener('change', () => { markResultStale(); });
        });
        updateDbrAllowedHint();
    }

    function setupDateInputListeners() {
        if (dateInputs.startDisplay && dateInputs.startNative) {
            initDateInput(dateInputs.startDisplay, dateInputs.startNative);

            // Additional handler for auto-calculating first payment date
            dateInputs.startNative.addEventListener('change', (e) => {
                if (e.target.value && dateInputs.firstNative) {
                    const date = parseISODate(e.target.value);
                    if (!date) return;

                    // Always auto-fill: 5th of second month after booking date
                    const firstInstDate = getFirstInstallmentDate(date, 1);
                    dateInputs.firstNative.value = formatISODate(firstInstDate);
                    dateInputs.firstNative.dispatchEvent(new Event('change'));

                    // Enforce constraint: first installment cannot be before booking date
                    dateInputs.firstNative.min = e.target.value;
                }
            });

            // Date picker button click handler
            const startPickerBtn = document.getElementById('start-date-picker-btn');
            if (startPickerBtn) {
                startPickerBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    haptic('light');
                    openDatePickerFor(dateInputs.startDisplay, dateInputs.startNative, AppState.lang, { launcher: startPickerBtn });
                });
            }
        }

        if (dateInputs.firstDisplay && dateInputs.firstNative) {
            // Seed min constraint from already-filled grant date before initDateInput runs
            if (dateInputs.startNative && dateInputs.startNative.value) {
                dateInputs.firstNative.min = dateInputs.startNative.value;
            }
            initDateInput(dateInputs.firstDisplay, dateInputs.firstNative);

            // Date picker button click handler
            const firstPickerBtn = document.getElementById('first-inst-date-picker-btn');
            if (firstPickerBtn) {
                firstPickerBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    haptic('light');
                    // Pass booking date as minDate so pre-grant dates are greyed out.
                    // normalizeConstraint expects a Date object or DD/MM/YYYY string (not ISO).
                    const grantDateISO = dateInputs.startNative ? dateInputs.startNative.value : '';
                    const minDateObj = grantDateISO ? new Date(grantDateISO + 'T00:00:00') : null;
                    const opts = { launcher: firstPickerBtn };
                    if (minDateObj) opts.minDate = minDateObj;
                    openDatePickerFor(dateInputs.firstDisplay, dateInputs.firstNative, AppState.lang, opts);
                });
            }
        }
    }

    function setupModeToggleListeners() {
        const advToggle = document.getElementById('advanced-toggle');
        if (advToggle) {
            advToggle.addEventListener('change', (e) => {
                const advancedSection = document.getElementById('advanced-section');
                const dateLabel = document.getElementById('date-label');
                haptic('medium');

                // Visual toggle bounce animation
                animateToggleBounce(e.target);

                if (e.target.checked) {
                    // Update label immediately when opening
                    if (dateLabel) dateLabel.textContent = t(AppState.lang, "bookingDateLabel");
                    advancedSection.classList.remove('max-h-0', 'opacity-0');
                    advancedSection.style.maxHeight = (advancedSection.scrollHeight + 40) + 'px';
                    advancedSection.classList.add('opacity-100');
                    updateLangUI(AppState.lang);
                    requestAnimationFrame(() => {
                        autoFitAllInputs(advancedSection);
                    });
                } else {
                    // Collapse smoothly with real scrollHeight
                    advancedSection.style.maxHeight = advancedSection.scrollHeight + 'px';
                    advancedSection.offsetHeight; // Force reflow for instant smooth collapse
                    advancedSection.classList.add('max-h-0', 'opacity-0');
                    advancedSection.style.maxHeight = '0px';
                    advancedSection.classList.remove('opacity-100');
                    updateLangUI(AppState.lang);
                }

                updateSummaryView(e.target.checked);
                
                if (e.target.checked) {
                    // When toggling ON: Do NOT recalculate. Close schedule if open so user doesn't see stale results.
                    closeScheduleUI();
                } else {
                    // When toggling OFF: Recalculate immediately with basic terms.
                    if (coreInputsFilled()) appCalculate();
                }
            });
        }

        // Self-Sufficient module (selfsufficient.js)
        initSelfSufficient(AppState, dateInputs, formInputs, animateToggleBounce, appCalculate);

        // Early Settlement module (earlysettlement.js)
        initEarlySettlement(AppState, formInputs, animateToggleBounce, formatDisplayDate);

        // Export module (export.js)
        initExport(AppState, dateInputs);
    }

    function setupActionButtonsListeners() {
        // Main Buttons
        const calcBtn = document.getElementById('calculate-button');
        if (calcBtn) calcBtn.addEventListener('click', () => {
            haptic('light');
            appCalculate();
        });

        const resetBtn = document.getElementById('reset-button');
        if (resetBtn) resetBtn.addEventListener('click', () => {
            haptic('medium');
            resetLoanDetails(false);
        });

        const globalResetBtn = document.getElementById('global-reset-btn');
        if (globalResetBtn) globalResetBtn.addEventListener('click', () => {
            haptic('heavy');
            resetApp();
        });

        // Schedule & Export
        const schedBtn = document.getElementById('schedule-button');
        if (schedBtn) schedBtn.addEventListener('click', () => {
            haptic('light');
            const isAdv = document.getElementById('advanced-toggle')?.checked;
            const schedCont = document.getElementById('schedule-container');
            // Round 10 (#7): explicit synchronous state (see ui.js) —
            // the hidden class only lands after the close animation.
            if (schedCont.dataset.open !== '1') {
                showScheduleUI(AppState.schedule.rows, AppState.lang, true, isAdv);
            } else {
                closeScheduleUI();
            }
        });

        const closeSchedBtn = document.getElementById('close-schedule-btn');
        if (closeSchedBtn) closeSchedBtn.addEventListener('click', () => { haptic('light'); closeScheduleUI(); });

        const pdfBtn = document.getElementById('export-pdf-button');
        if (pdfBtn) pdfBtn.addEventListener('click', () => {
            haptic('medium');
            window.printReport();
        });

        const xlsxBtn = document.getElementById('export-xlsx-button');
        if (xlsxBtn) xlsxBtn.addEventListener('click', () => {
            haptic('medium');
            window.exportExcel();
        });

        // Modals
        setupModalListeners();

        // Updates (v2.10.3: the manual check now calls
        // registration.update() via ui.js AppUpdate.check and reports
        // honestly in the About modal, replacing the old checkUpdates
        // flow that unregistered the worker and wiped the caches).
        const updateBtn = document.getElementById('force-update-btn');
        if (updateBtn) updateBtn.addEventListener('click', () => { haptic('light'); if (window.AppUpdate) window.AppUpdate.check(); });

        // Install (Delegated to js/pwa-install.js)
        setupInstallListeners(() => AppState.lang);

        // Keyboard
        document.addEventListener('keydown', handleKeyboard);

        // Copy Summary Listener
        const copySummaryBtn = document.getElementById('copy-summary-btn');
        if (copySummaryBtn) {
            copySummaryBtn.addEventListener('click', () => {
                haptic('light');
                if (!AppState.lastRes || !AppState.lastRes.P) {
                    showToast(t(AppState.lang, 'noCalcToShare'), "error");
                    return;
                }

                const res = AppState.lastRes;
                const freq = res.freq || 1;
                const periodUnit = freq === 3
                    ? t(AppState.lang, 'quartersUnitWord')
                    : t(AppState.lang, 'monthsUnitWord');

                // v2.9.31: copied text follows the same client-first order
                // as the summary card — installment, total, amount, period,
                // breakdown, total interest, flat rate, reducing rate last.
                let text = `*${t(AppState.lang, 'appTitle')} - ${t(AppState.lang, 'summaryTitle')}*\n`;
                text += `-------------------\n`;
                // v2.9.52 (F3, warn-only): the copied summary carries the
                // stale marker right under its header, so a stale copy can
                // never be pasted as current.
                if (AppState.isStale) text += `${t(AppState.lang, 'staleExportWarning')}\n`;
                const isAdvanced = document.getElementById('advanced-toggle').checked;
                const heroLabel = freq === 3
                    ? t(AppState.lang, 'quarterlyInstallmentLabel')
                    : t(AppState.lang, 'monthlyInstallmentLabel');
                text += `${heroLabel}: ${displayFmt(res.M)}\n`;
                if (res.dbr) {
                    text += `${t(AppState.lang, 'dbrRowLabel')}: ${res.dbr.pct.toFixed(2)}% (${t(AppState.lang, res.dbr.over ? 'dbrOverLimit' : 'dbrWithinLimit')})\n`;
                }
                text += `${t(AppState.lang, 'totalSumLabel')}: ${displayFmt(res.P + res.TI)}\n`;
                text += `${t(AppState.lang, 'loanAmountLabel')}: ${displayFmt(res.P)}\n`;
                text += `${t(AppState.lang, 'loanPeriodLabel')}: ${res.N}${periodUnit}\n`;
                const endVal = document.getElementById('loan-end-date-val')?.textContent;
                if (endVal && endVal !== '-') {
                    text += `${t(AppState.lang, 'loanEndDateLabel')} ${endVal}\n`;
                }

                if (isAdvanced) {
                    // v2.9.16 (#14): build the date from split parts like
                    // everywhere else — new Date('2026-01-05') parses as
                    // UTC midnight and shifts a day west of UTC.
                    let firstDate = '-';
                    if (dateInputs.firstNative.value) {
                        firstDate = formatDisplayDate(parseISODate(dateInputs.firstNative.value));
                    }
                    const adminVal = safeParseFloat(document.getElementById('admin-fees').value) || 0;
                    const fees = (res.P * adminVal) / 100;
                    const netLoan = res.P - fees;
                    // v2.9.16 (#14): read the value from the result, not
                    // by re-parsing a display string (Arabic digits or a
                    // different grouping would silently become NaN -> 0).
                    const m1_Payment = (AppState.lastRes && AppState.lastRes.m1_Payment) || 0;

                    text += `${t(AppState.lang, 'firstInstAmountLabel')}: ${displayFmt(m1_Payment)} (${firstDate})\n`;
                    text += `${t(AppState.lang, 'adminFeesLabel')}: ${displayFmt(fees)}\n`;
                    text += `${t(AppState.lang, 'netLoanLabel')}: ${displayFmt(netLoan)}\n`;
                }

                if (res.finalPayment && Math.abs(res.finalPayment - res.M) >= 0.01) {
                    text += `${t(AppState.lang, 'finalInstAmountLabel')}: ${displayFmt(res.finalPayment)}\n`;
                }

                text += `-------------------\n`;
                text += `${t(AppState.lang, 'totalInterestLabel')}: ${displayFmt(res.TI)}\n`;
                text += `${t(AppState.lang, 'flatRateLabel')}: ${res.FR}%\n`;
                text += `${t(AppState.lang, 'interestRateLabel')}: ${res.R.toFixed(2)}%`;

                if (navigator.share && /Mobi|Android/i.test(navigator.userAgent)) {
                    navigator.share({ title: t(AppState.lang, 'summaryTitle'), text: text }).catch(console.error);
                } else {
                    navigator.clipboard.writeText(text).then(() => {
                        // v2.9.52 (F3, warn-only): warn instead of the
                        // success toast when the copied numbers are stale.
                        if (AppState.isStale) showToast(t(AppState.lang, 'staleExportWarning'), 'warning');
                        else showToast(t(AppState.lang, 'toastSummaryCopied'));
                    }).catch(() => showToast(t(AppState.lang, 'failedToCopy'), "error"));
                }
            });
        }
    }

    function setupEventListeners() {
        MenuManager.setupThemeListeners();
        MenuManager.setupLanguageListeners();
        setupCalculationTargetListeners();
        setupDateInputListeners();
        setupModeToggleListeners();
        LoanTypeManager.setupFrequencyListeners();
        setupActionButtonsListeners();
    }

    // --- Core Logic Wrappers ---

    // Round 8 (DBR, display-only): the debt burden ratio is (this loan's
    // monthly installment + the client's existing monthly obligations)
    // divided by their net monthly income. The row shows only when an
    // income is filled; it never changes the math and never blocks a
    // calculation. The cap is 50% (Central Bank instructions for
    // unsecured loans; 40% is for real-estate finance). For quarterly
    // frequency the burden is the monthly share (M / 3), not the
    // quarterly installment the hero shows. The result is stored on
    // lastRes so Copy can carry it (Print gets it from the summary DOM).
    const DBR_CAP_PCT = 50;
    function updateDbrRow() {
        const row = document.getElementById('dbr-row');
        if (!row) return;
        const res = AppState.lastRes;
        // Round 10 (#4): DBR applies to unsecured loans only — the
        // fields hide with the type (loan-type.js) and the summary
        // row never shows for a secured loan.
        if (AppState.loanType === 'secured') {
            row.classList.add('hidden');
            if (res) res.dbr = null;
            return;
        }
        const income = safeParseFloat(document.getElementById('dbr-income')?.value) || 0;
        if (!res || !res.P || income <= 0) {
            row.classList.add('hidden');
            if (res) res.dbr = null;
            return;
        }
        const obligations = safeParseFloat(document.getElementById('dbr-obligations')?.value) || 0;
        const monthlyM = (res.freq === 3) ? res.M / 3 : res.M;
        const pct = ((monthlyM + obligations) / income) * 100;
        const over = pct > DBR_CAP_PCT;
        res.dbr = { pct, over };
        const valueEl = document.getElementById('summary-dbr-value');
        const statusEl = document.getElementById('summary-dbr-status');
        const warnEl = document.getElementById('summary-dbr-warning');
        if (valueEl) {
            valueEl.textContent = pct.toFixed(2) + '%';
            valueEl.classList.toggle('dbr-ok', !over);
            valueEl.classList.toggle('dbr-over', over);
        }
        if (statusEl) {
            statusEl.textContent = t(AppState.lang, over ? 'dbrOverLimit' : 'dbrWithinLimit');
            statusEl.classList.toggle('dbr-ok', !over);
            statusEl.classList.toggle('dbr-over', over);
        }
        if (warnEl) warnEl.classList.toggle('hidden', !over);
        row.classList.remove('hidden');
    }

    function updateSummaryDynamicTexts(lang) {
        if (!AppState.lastRes || !AppState.lastRes.P) return;
        const res = AppState.lastRes;
        const M = res.M;
        const N = res.N;
        const finalPayment = res.finalPayment !== undefined ? res.finalPayment : M;
        const finalDiff = Math.round((finalPayment - M) * 100) / 100;

        const finalInstContainer = document.getElementById('summary-final-inst-container');
        const finalInstEl = document.getElementById('summary-final-inst');
        const finalInstNote = document.getElementById('summary-final-inst-note');

        if (finalInstContainer && finalInstEl) {
            if (Math.abs(finalDiff) >= 0.01) {
                finalInstContainer.classList.remove('hidden');
                finalInstEl.textContent = displayFmt(finalPayment);
                if (finalInstNote) {
                    if (Math.abs(finalDiff) <= 1.00) {
                        const diffStr = (finalDiff > 0 ? '+' : '') + finalDiff.toFixed(2);
                        finalInstNote.textContent = t(lang, 'roundingNotice').replace('{diff}', `${diffStr} ${lang === 'ar' ? 'ج.م' : 'EGP'}`);
                        finalInstNote.classList.remove('hidden');
                    } else {
                        finalInstNote.textContent = '';
                        finalInstNote.classList.add('hidden');
                    }
                }
            } else {
                finalInstContainer.classList.add('hidden');
            }
        }

        const periodReconcileCard = document.getElementById('period-reconcile-card');
        const periodReconcileText = document.getElementById('period-reconcile-text');
        const periodEqualizeBtnText = document.getElementById('period-equalize-btn-text');
        if (periodReconcileCard && periodReconcileText && periodEqualizeBtnText) {
            if (AppState.activeKey === 'period' && res.isFractional && res.equalM) {
                periodReconcileCard.classList.remove('hidden');
                const regularCount = Math.max(1, N - 1);
                periodReconcileText.textContent = t(lang, 'partialInstNotice')
                    .replace('{count}', regularCount)
                    .replace('{regular}', displayFmt(M))
                    .replace('{final}', displayFmt(finalPayment));

                periodEqualizeBtnText.textContent = t(lang, 'switchToEqualBtn')
                    .replace('{count}', N)
                    .replace('{amount}', displayFmt(res.equalM));
            } else {
                periodReconcileCard.classList.add('hidden');
            }
        }

        const targetReconcileCard = document.getElementById('target-reconcile-card');
        const targetReconcileText = document.getElementById('target-reconcile-text');
        if (targetReconcileCard && targetReconcileText) {
            const hasDiff = res.targetM !== undefined && res.diffM !== undefined && Math.abs(res.diffM) >= 0.01;
            if (hasDiff && (AppState.activeKey === 'rate' || AppState.activeKey === 'amount')) {
                targetReconcileCard.classList.remove('hidden');
                const diffStr = (res.diffM > 0 ? '+' : '') + res.diffM.toFixed(2) + ' ' + (lang === 'ar' ? 'ج.م' : 'EGP');
                if (AppState.activeKey === 'rate') {
                    targetReconcileText.textContent = t(lang, 'targetReconcileRate')
                        .replace('{rate}', res.R.toFixed(2))
                        .replace('{installment}', displayFmt(res.M))
                        .replace('{diff}', diffStr)
                        .replace('{target}', displayFmt(res.targetM));
                } else {
                    targetReconcileText.textContent = t(lang, 'targetReconcileAmount')
                        .replace('{amount}', Math.round(res.P).toLocaleString('en-US'))
                        .replace('{installment}', displayFmt(res.M))
                        .replace('{diff}', diffStr)
                        .replace('{target}', displayFmt(res.targetM));
                }
            } else {
                targetReconcileCard.classList.add('hidden');
            }
        }

        updateDbrRow();
    }

    function setLang(l) {
        AppState.lang = l;
        localStorage.setItem('language', l);
        updateLangUI(l);
        haptic('medium');
        Object.keys(formInputs).forEach(key => validateInput(key));

        // Update tutorial tooltip if visible (translate and reposition)
        const tutorialTooltip = document.querySelector('.tutorial-tooltip');
        if (tutorialTooltip) {
            const textSpan = tutorialTooltip.querySelector('span');
            const btnEl = tutorialTooltip.querySelector('.tutorial-tooltip-btn');
            // v2.9.19 (F18): the tooltip was created with the
            // 'tutorialTooltipSolver' key — setLang used the stale
            // 'tutorialTooltip' key, so the text could be wrong. And the
            // hardcoded 48px left/right overwrote the centred
            // below-group positioning from showFirstTimeTutorial, so the
            // positioning is left alone now.
            if (textSpan) textSpan.textContent = t(l, 'tutorialTooltipSolver');
            if (btnEl) btnEl.textContent = t(l, 'gotIt');
        }

        // REFRESH DYNAMIC VALUES
        renderCollaterals();
        updateCollateralWarnings();
        // v2.9.28 (§13e): re-derive the cashflow badge on language switch
        // so it follows the language without clobbering deficit state.
        updateCollateralCashflow();
        window.renderSsCd1List();
        const p = parseInt(document.getElementById('ss-loan-period')?.value) || 36;
        window.updateTenorAdvisoryAndMatchButton(p);
        window.ssUpdateFirstInstDateDisplay();
        window.refreshSelfSufficientLang(l);
        if (AppState.lastRes && AppState.lastRes.P) {
            const freq = AppState.lastRes.freq || 1;
            setText('summary-period', periodWithUnit(AppState.lastRes.N, AppState.lastRes.freq || 1));

            const isAdvancedMode = document.getElementById('advanced-toggle')?.checked || false;
            showScheduleUI(AppState.schedule.rows, AppState.lang, false, isAdvancedMode);
            drawChart(AppState.lastRes.P, AppState.lastRes.TI, AppState.lang);
            updateSummaryDynamicTexts(l);
        }
        updateLoanEndDateHint();
    }

    function validateInput(key, showEmptyError = false) {
        if (key === AppState.activeKey) return true;
        if (!formInputs[key]) return true;

        let valStr = formInputs[key].value;
        let val = safeParseFloat(valStr);

        let errMsg = t(AppState.lang, 'invalidValue');
        let isValid = true;

        if (valStr.trim() === '') {
            isValid = false;
            if (key === 'amount') errMsg = t(AppState.lang, 'invalidAmount');
            else if (key === 'rate') errMsg = t(AppState.lang, 'invalidRate');
            else if (key === 'period') errMsg = t(AppState.lang, 'invalidPeriod');
            else errMsg = t(AppState.lang, 'invalidValue');
        } else if (isNaN(val) || val < 0 || (val === 0 && key !== 'rate')) {
            // v2.9.16 (#4): a 0% rate is legitimate — calculateLoan
            // handles i === 0 and solving for rate can produce R = 0,
            // which the app itself writes into the rate field. Only
            // the rate may be zero; amount/installment/period must be > 0.
            isValid = false;
            if (key === 'amount') errMsg = t(AppState.lang, 'invalidAmount');
            else if (key === 'rate') errMsg = t(AppState.lang, 'invalidRate');
            else if (key === 'period') errMsg = t(AppState.lang, 'invalidPeriod');
            else errMsg = t(AppState.lang, 'invalidValue');
        } else if (key === 'amount') {
            // v2.9.16 (#6): the formatter itself produces "1000.00",
            // so a '.' alone is not an error — only a real fraction is.
            if (val % 1 !== 0) {
                isValid = false;
                errMsg = t(AppState.lang, 'wholeNumbersOnly');
            } else if (val > 999999999999) {
                isValid = false;
                errMsg = t(AppState.lang, 'valueTooLarge');
            }
        } else if (key === 'installment') {
            if (val > 999999999) {
                isValid = false;
                errMsg = t(AppState.lang, 'valueTooLarge');
            }
        } else if (key === 'rate') {
            if (val > 100) {
                isValid = false;
                errMsg = t(AppState.lang, 'maxRate');
            }
        } else if (key === 'period') {
            // v2.9.16 (#5): a fractional period is an error, not a
            // silent truncation — validatePeriodInput keeps the '.' so
            // the user sees "12.5" and this message, instead of the
            // field quietly becoming 125.
            if (val % 1 !== 0) {
                isValid = false;
                errMsg = t(AppState.lang, 'wholeNumbersOnly');
            }
            const freqVal = document.getElementById('installment-freq')?.value || '1';
            const maxPeriod = freqVal === '3' ? 200 : 600;
            if (val > maxPeriod) {
                isValid = false;
                errMsg = freqVal === '3'
                    ? t(AppState.lang, 'maxPeriodQuarters')
                    : t(AppState.lang, 'maxPeriodMonths');
            }
        }

        if (inputGroups[key] && errorLabels[key]) {
            if (!isValid && (valStr.trim() !== '' || showEmptyError)) {
                inputGroups[key].classList.add('error-state');
                errorLabels[key].textContent = errMsg;
                errorLabels[key].classList.remove('hidden');
                if (formInputs[key]) {
                    formInputs[key].setAttribute('aria-invalid', 'true');
                    formInputs[key].setAttribute('aria-describedby', `error-${key}`);
                }
            } else {
                inputGroups[key].classList.remove('error-state');
                errorLabels[key].classList.add('hidden');
                if (formInputs[key]) {
                    formInputs[key].removeAttribute('aria-invalid');
                    formInputs[key].removeAttribute('aria-describedby');
                }
            }
        }

        updateCollateralWarnings();
        return isValid;
    }

    // v2.9.22 (Stage 7): one updateMenuState — updateThemeMenuState and
    // updateLangMenuState had identical bodies, only the cache and the
    // dataset key differed. The cache lives on the function per selector.
    function updateMenuState(selector, dataKey, activeValue) {
        const cacheProp = '_cache_' + selector.replace(/[^a-z]/gi, '');
        if (!updateMenuState[cacheProp]) {
            updateMenuState[cacheProp] = Array.from(document.querySelectorAll(selector)).map(btn => ({
                btn,
                val: btn.dataset[dataKey],
                check: btn.querySelector('.check-icon')
            }));
        }
        updateMenuState[cacheProp].forEach(({ btn, val, check }) => {
            const isSelected = val === activeValue;
            btn.setAttribute('aria-checked', isSelected ? 'true' : 'false');
            btn.setAttribute('aria-selected', isSelected ? 'true' : 'false');
            if (isSelected) {
                btn.classList.add('bg-indigo-50', 'dark:bg-indigo-900/20', 'text-indigo-700', 'dark:text-indigo-300');
                if (check) check.classList.remove('hidden');
            } else {
                btn.classList.remove('bg-indigo-50', 'dark:bg-indigo-900/20', 'text-indigo-700', 'dark:text-indigo-300');
                if (check) check.classList.add('hidden');
            }
        });
    }
    function updateThemeMenuState(activeTheme) {
        updateMenuState('.theme-option', 'themeValue', activeTheme);
    }
    function updateLangMenuState(activeLang) {
        updateMenuState('.lang-option', 'langValue', activeLang);
    }

    // v2.9.9: stale-result marking. The shown result belongs to the inputs
    // as they were at the last Calculate; any later edit (or a Solve-for
    // switch) marks it stale until the user commits with Calculate/Enter.
    // v2.9.11: stale marking, split in two. While the user is typing the
    // summary dims quietly (the shown result no longer matches the
    // inputs) but no warning banner pops up mid-keystroke; the banner
    // only appears once the field is committed (change) or the target
    // is switched — a committed choice, not typing.
    // v2.9.19 (F1): the "no result" sentinel is now null (it used to be
    // {}, which is truthy — the v2.9.14 guard had to test for a real
    // result via typeof lastRes.P. With null, the plain falsy test works.
    function markResultStale(showBanner = true) {
        if (!AppState.lastRes) return;
        AppState.isStale = true;
        const summary = document.getElementById('summary-section');
        if (summary) summary.classList.add('result-stale');
        const bar = document.getElementById('ux-mobile-bottom-bar');
        if (bar) bar.classList.add('result-stale');
        if (!showBanner) return;
        const banner = document.getElementById('stale-result-card');
        if (banner) banner.classList.remove('hidden');
    }

    function clearResultStale() {
        AppState.isStale = false;
        const banner = document.getElementById('stale-result-card');
        if (banner) banner.classList.add('hidden');
        const summary = document.getElementById('summary-section');
        if (summary) summary.classList.remove('result-stale');
        const bar = document.getElementById('ux-mobile-bottom-bar');
        if (bar) bar.classList.remove('result-stale');
    }

    // v2.9.53 (SS-stale, warn-only): mirrors markResultStale for the
    // self-sufficient solution. The flag lives here in AppState so the
    // offer module reads it through the LoanCalcApp seam exactly like
    // the loan flag; selfsufficient.js marks it (guarded on a live
    // solution — only the SS module can see one) and clears it on
    // recalculation / reset. Unlike the loan marker, the banner shows
    // on the first edit: SS inputs have no separate commit step, and
    // the section is a deliberate secondary calculation.
    function markSsResultStale(showBanner = true) {
        AppState.ssStale = true;
        const results = document.getElementById('self-sufficient-results');
        if (results) results.classList.add('result-stale');
        if (!showBanner) return;
        const banner = document.getElementById('ss-stale-result-card');
        if (banner) banner.classList.remove('hidden');
    }

    function clearSsResultStale() {
        AppState.ssStale = false;
        const banner = document.getElementById('ss-stale-result-card');
        if (banner) banner.classList.add('hidden');
        const results = document.getElementById('self-sufficient-results');
        if (results) results.classList.remove('result-stale');
    }

    // v2.9.31: summary hero — ALWAYS the installment, first and biggest.
    // Fixed client-first order: the hero never spotlights the solved
    // quantity (a solved rate printed first reads as the headline to a
    // client who thinks in flat rate). The solved value still shows in
    // its own row below, and its form field carries the auto badge.
    function updateSummaryHero() {
        const labelEl = document.getElementById('summary-hero-label');
        const valueEl = document.getElementById('summary-hero-value');
        if (!labelEl || !valueEl) return;
        const freq = parseInt(document.getElementById('installment-freq')?.value, 10) || 1;
        labelEl.textContent = t(AppState.lang, freq === 3 ? 'quarterlyInstallmentLabel' : 'monthlyInstallmentLabel');
        const res = AppState.lastRes;
        if (!res) { valueEl.textContent = '-'; return; }
        valueEl.textContent = displayFmt(res.M);
    }
    window.addEventListener('languageUpdated', updateSummaryHero);

    /**
     * v2.9.28 (§4): moved here from earlysettlement.js — it touches no
     * early-settlement internals, only the ES + SS results panels and
     * their error elements, and all three call sites are in appCalculate.
     * On a main-calculation error with a subsidiary toggle on, hide that
     * subsidiary's results and show its error; with the toggle off, hide
     * the error. Uses setPanelVisible (ui.js) for both halves.
     */
    // Round 2 (#11): the ES/SS toggles are gone; in tab mode the sections
    // are always on. _esInTabs/_ssInTabs live inside their modules' IIFEs
    // and are NOT globals — ask the tab bar directly (tabs.js owns it).
    const betaTabsOn = () => !!(typeof window.__betaTabsActive === 'function' && window.__betaTabsActive());
    function updateSubsidiaryErrors() {
        const esToggle = document.getElementById('early-settlement-toggle');
        const esResults = document.getElementById('settlement-results');
        const esError = document.getElementById('error-early-settlement');

        if (betaTabsOn() || (esToggle && esToggle.checked)) {
            if (esResults) setPanelVisible(esResults, false);
            if (esError) esError.classList.remove('hidden');
        } else {
            if (esError) esError.classList.add('hidden');
        }

        const ssToggle = document.getElementById('self-sufficient-toggle');
        const ssResults = document.getElementById('self-sufficient-results');
        const ssError = document.getElementById('error-self-sufficient');

        if (betaTabsOn() || (ssToggle && ssToggle.checked)) {
            if (ssResults) setPanelVisible(ssResults, false, { mode: 'inline' });
            if (ssError) ssError.classList.remove('hidden');
        } else {
            if (ssError) ssError.classList.add('hidden');
        }
    }

    // Target key -> form-field label key (used by the missing-fields toast).
    const FIELD_LABEL_KEYS = { amount: 'loanAmountLabel', rate: 'interestRateLabel', period: 'loanPeriodLabel', installment: 'monthlyInstallmentLabel' };

    function appCalculate() {
        // v2.9.11: the checked radio is the target the user sees
        // selected. Reconcile before solving so a diverged state can
        // never solve for the wrong field.
        const checkedRadio = document.querySelector('input[name="calc-target"]:checked');
        if (checkedRadio && checkedRadio.value !== AppState.activeKey) {
            setActiveKey(checkedRadio.value);
        }
        // v2.9.15: an empty field is not an error to shake about — say
        // plainly WHICH fields are missing and keep the old result
        // (marked stale). The toast names them, and each empty field
        // gets its red error state so the user can see it at a glance.
        const missingKeys = CORE_KEYS.filter(key => key !== AppState.activeKey && (!formInputs[key] || formInputs[key].value.trim() === ''));
        if (missingKeys.length > 0) {
            missingKeys.forEach(key => { validateInput(key, true); });
            const names = missingKeys.map(key => t(AppState.lang, FIELD_LABEL_KEYS[key] || key)).join(AppState.lang === 'ar' ? '، ' : ', ');
            showToast(t(AppState.lang, 'fillRequiredFields').replace('{fields}', names), 'error');
            haptic('error');
            markResultStale();
            return;
        }

        let isValid = true;
        CORE_KEYS.forEach(key => {
            if (key === AppState.activeKey) return;
            if (!validateInput(key, true)) isValid = false;
        });

        if (!isValid) {
            showToast(t(AppState.lang, 'errorCheckInputs'), 'error');
            haptic('error');

            // Visual shake animation for inputs with errors
            Object.keys(inputGroups).forEach(key => {
                if (inputGroups[key].classList.contains('error-state')) {
                    inputGroups[key].classList.remove('animate-shake');
                    void inputGroups[key].offsetWidth; // Force reflow
                    inputGroups[key].classList.add('animate-shake');
                }
            });
            updateSubsidiaryErrors();
            return;
        }

        // Block calculation in Secured mode if any collateral has Redemption Value > Nominal Value
        if (AppState.loanType === 'secured'  && CollateralManager.hasRedemptionErrors && CollateralManager.hasRedemptionErrors()) {
            showToast(t(AppState.lang, 'errorRedemptionExceedsNominal'), 'error');
            haptic('error');
            document.querySelectorAll('#collaterals-list .error-state').forEach(el => {
                const grp = el.closest('.input-group') || el;
                grp.classList.remove('animate-shake');
                void grp.offsetWidth;
                grp.classList.add('animate-shake');
            });
            updateSubsidiaryErrors();
            return;
        }



        const isAdvanced = document.getElementById('advanced-toggle').checked;

        // Block calculation when first installment date is invalid or before the booking date.
        // Check both the native value (for arrow-key nav) AND the display field's red-state
        // (which persists when the typed value failed validation but nativeInput kept its last good value).
        if (isAdvanced) {
            // v2.9.50 (F6): validity is AppState.dateValid (keyed by input
            // id, written by the date validator), not the 'text-red-500'
            // presentation class.
            const firstDateInvalid =
                AppState.dateValid[dateInputs.firstDisplay.id] === false ||
                (dateInputs.firstNative.value && dateInputs.startNative.value &&
                    dateInputs.firstNative.value < dateInputs.startNative.value);
            if (firstDateInvalid) {
                showToast(t(AppState.lang, 'errorFirstInstBeforeBooking'), 'error');
                haptic('error');
                dateInputs.firstDisplay.classList.add('text-red-500');
                AppState.dateValid[dateInputs.firstDisplay.id] = false;
                return;
            }
        }
        const freq = parseInt(document.getElementById('installment-freq').value) || 1;

        const calcResult = calculateLoan({
            amount: formInputs.amount.value,
            rate: formInputs.rate.value,
            period: formInputs.period.value,
            installment: formInputs.installment.value
        }, AppState.activeKey, freq);

        if (calcResult.valid) {
            const { P, R, N, M } = calcResult;

            if (AppState.activeKey === 'period') formInputs.period.value = N;
            else if (AppState.activeKey === 'installment') formInputs.installment.value = displayFmt(M);
            else if (AppState.activeKey === 'rate') formInputs.rate.value = R.toFixed(2);
            else if (AppState.activeKey === 'amount') formInputs.amount.value = Math.round(P).toLocaleString('en-US');

            let bookingDate = new Date();
            if (dateInputs.startNative.value) {
                bookingDate = parseISODate(dateInputs.startNative.value) || new Date();
            }

            let m1_Date;
            if (freq === 3) {
                // v2.9.17 (#16): the quarterly rule is the 5th of the
                // fourth month after booking (see getNextQuarterlyDate's
                // doc + tests) — NOT the Mar/Jun/Sep/Dec quarter months
                // this comment used to claim. The old comment was wrong
                // and contradicted the doc, the code and the tests.
                m1_Date = getNextQuarterlyDate(bookingDate);
            } else if (isAdvanced && dateInputs.firstNative.value) {
                m1_Date = parseISODate(dateInputs.firstNative.value);
            } else {
                // v2.9.17 (#17): addMonthsClamped, not raw setMonth —
                // a 31 Jan booking must land on 28 Feb, not roll
                // over to 3 Mar.
                // F12 (§7.1): this is the SCHEDULE rule (same day-of-month,
                // one month later), NOT the field-default rule (5th of the
                // 2nd month, getFirstInstallmentDate). The two M1 rules
                // differ on purpose — do not merge them.
                m1_Date = addMonthsClamped(bookingDate, 1);
            }

            // Get stamp rate if in advanced mode
            const stampRateInput = document.getElementById('stamp-rate');
            const stampRate = isAdvanced && stampRateInput ? (parseFloat(stampRateInput.value) || 0) : 0;

            const schedResult = generateSchedule({ P, R, N, M }, { bookingDate, m1_Date, isAdvanced }, stampRate, freq);

            // v2.9.51 (F2/7b): the schedule is a result object, not a bare
            // array. rows carry the installments (byte-identical to the old
            // bare array); freq / principal / periodMonths / generatedAt /
            // version let a reader prove the rows belong to the current
            // inputs. lastRes still carries the same inputs for the summary
            // — the two agree by construction.
            AppState.schedule = createScheduleResult(schedResult.schedule, {
                freq,
                principal: P,
                periodMonths: N * freq,
                generatedAt: new Date().toISOString()
            });
            const totalActualInterest = schedResult.totalActualInterest;
            const totalStamp = schedResult.totalStamp || 0;
            const finalTotalPayment = P + totalActualInterest;
            const totalMonths = N * freq; // Convert periods to months for flat rate
            const finalFlatRate = (totalMonths > 0 && P > 0) ? ((totalActualInterest / P) / (totalMonths / 12) * 100).toFixed(2) : '0';

            // SAVED m1_Payment HERE
            AppState.lastRes = {
                P, R, N, M,
                targetKey: AppState.activeKey,
                FR: finalFlatRate,
                TI: totalActualInterest,
                startDate: dateInputs.startNative.value,
                m1_Payment: schedResult.m1_Payment,
                finalPayment: schedResult.finalPayment,
                equalM: calcResult.equalM,
                isFractional: calcResult.isFractional,
                exactN: calcResult.exactN,
                targetM: calcResult.targetM,
                diffM: calcResult.diffM,
                totalStamp: totalStamp,
                freq: freq
            };

            clearResultStale();
            updateSummaryHero();
            // v2.9.32: sync the mobile bottom bar here too — the Calculate
            // button calls appCalculate() directly (not commitCalculation),
            // so the bar's installment value was never refreshed on Calculate.
            updateMobileBottomBarValues();

            document.querySelectorAll('.rate-display').forEach(el => { el.textContent = R.toFixed(2) + '%'; });
            setText('summary-principal', displayFmt(P));
            setText('total-interest', displayFmt(totalActualInterest));
            setText('total-sum', displayFmt(finalTotalPayment));

            document.querySelectorAll('.flat-rate-display').forEach(el => el.textContent = finalFlatRate + '%');
            const chartWrapper = document.getElementById('chart-collapsible-wrapper');
            if (chartWrapper) {
                chartWrapper.classList.add('expanded');
            }
            const chartEmptyState = document.getElementById('chart-empty-state');
            if (chartEmptyState) chartEmptyState.classList.add('hidden');

            setText('summary-period', periodWithUnit(N, freq));

            if (isAdvanced || freq === 3) {
                setText('summary-first-inst', displayFmt(schedResult.m1_Payment));

                // Use the actual m1_Date (not the input field) for display
                setText('summary-first-date', formatDisplayDate(m1_Date));

                const adminFeesVal = safeParseFloat(document.getElementById('admin-fees')?.value) || 0;
                const fees = (P * adminFeesVal) / 100;
                setText('summary-admin-fees', displayFmt(fees));
                setText('summary-net-loan', displayFmt(P - fees));

                // Update admin fees label to show percentage
                const adminFeesLabel = document.getElementById('summary-admin-fees-label');
                if (adminFeesLabel) {
                    const baseLabel = t(AppState.lang, 'adminFeesLabel').replace(/ \(\d+\.?\d*%\)$/, '').replace(' (%)', '');
                    adminFeesLabel.textContent = adminFeesVal > 0 ? `${baseLabel} (${adminFeesVal}%)` : baseLabel;
                }

                // Update total stamp display
                const totalStampEl = document.getElementById('summary-total-stamp');
                if (totalStampEl) {
                    totalStampEl.textContent = totalStamp > 0 ? displayFmt(totalStamp) : '-';
                }
            }

            // Handle Final Installment Disclosure & Period Equalization Banner
            updateSummaryDynamicTexts(AppState.lang);
            updateLoanEndDateHint();

            const periodEqualizeBtn = document.getElementById('period-equalize-btn');
            if (periodEqualizeBtn && !periodEqualizeBtn._boundClick) {
                periodEqualizeBtn._boundClick = true;
                periodEqualizeBtn.addEventListener('click', () => {
                    // v2.9.50 (F4): switch the target through setActiveKey,
                    // the single writer of the solve-for radios.
                    setActiveKey('installment');
                    if (AppState.lastRes && AppState.lastRes.equalM) {
                        formInputs.installment.value = displayFmt(AppState.lastRes.equalM);
                    }
                    appCalculate();
                });
            }

            updateSelfSufficient(false);
            updateCollateralCashflow();
            updateMaxLoanChip();

            // Generate and display Calculation Fingerprint
            const fingerprintInputs = {
                amount: P,
                rate: R,
                period: N,
                freq: freq,
                // v2.9.18 (#8): the solved target is part of the
                // fingerprint — a rate solve and an installment solve
                // of the same numbers are different calculations.
                target: AppState.activeKey,
                // Use native ISO dates for stable canonicalization (avoid locale/format issues)
                startDate: dateInputs.startNative?.value || '',
                // Include other cost factors for audit
                adminFees: safeParseFloat(document.getElementById('admin-fees')?.value) || 0,
                stampRate: safeParseFloat(document.getElementById('stamp-rate')?.value) || 0,
                firstInstDate: dateInputs.firstNative?.value || ''
            };
            const fingerprint = generateFingerprint(fingerprintInputs, APP_VERSION);
            const fingerprintEl = document.getElementById('fingerprint-value');
            const fingerprintContainer = document.getElementById('calculation-fingerprint');
            if (fingerprintEl) fingerprintEl.textContent = fingerprint;
            if (fingerprintContainer) fingerprintContainer.classList.remove('hidden');

            drawChart(P, totalActualInterest, AppState.lang);


            document.getElementById('schedule-button').disabled = false;
            document.getElementById('export-pdf-button').disabled = false;
            document.getElementById('export-xlsx-button').disabled = false;
            document.getElementById('save-button').disabled = false;

            haptic('success');
            showToast(t(AppState.lang, 'calcSuccess'), 'success');

            // Visual success animation - pulse the calculate button
            const calcBtn = document.getElementById('calculate-button');
            if (calcBtn) {
                calcBtn.classList.remove('animate-button-success');
                void calcBtn.offsetWidth; // Force reflow
                calcBtn.classList.add('animate-button-success');
            }

            // Visual success animation - glow the result field
            const resultGroup = inputGroups[AppState.activeKey];
            if (resultGroup) {
                resultGroup.classList.remove('animate-result-glow');
                void resultGroup.offsetWidth; // Force reflow
                resultGroup.classList.add('animate-result-glow');
            }

            // Visual success animation - pulse the summary section
            const summarySection = document.getElementById('summary-section');
            if (summarySection) {
                summarySection.classList.remove('animate-success-pulse');
                void summarySection.offsetWidth; // Force reflow
                summarySection.classList.add('animate-success-pulse');

                // Smart auto-scroll to loan summary if not already in comfortable view.
                // Works seamlessly across mobile (stacked below fold) and PC/tablet
                // (e.g. when secured loan details or extra options pushed calculate button down).
                // NOTE: Do not auto-scroll during silent live keystroke calculation or while user is actively typing.
                const isUserTyping = document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA' || document.activeElement.tagName === 'SELECT');
                if (!isUserTyping) {
                    setTimeout(() => {
                        const stillTyping = document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA' || document.activeElement.tagName === 'SELECT');
                        if (stillTyping) return;
                        const rect = summarySection.getBoundingClientRect();
                        // Navbar height is 64px (h-16). If rect.top < 68, the summary header is obscured or scrolled off top.
                        // If rect.top > 140, the summary header is pushed down below comfortable view.
                        if (rect.top < 68 || rect.top > 140) {
                            const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                            summarySection.scrollIntoView({
                                behavior: prefersReducedMotion ? 'auto' : 'smooth',
                                block: 'start'
                            });
                        }
                    }, 120);
                }
            }

            if (CollateralManager.updateHold) {
                CollateralManager.updateHold();
            }

            showScheduleUI(AppState.schedule.rows, AppState.lang, false, isAdvanced);

            // Reset subsidiary calculators to ensure results are fresh
            const esResults = document.getElementById('settlement-results');
            if (esResults) {
                setPanelVisible(esResults, false);
            }
            const ssResults = document.getElementById('self-sufficient-results');
            if (ssResults && !updateSelfSufficient._fromSolver) {
                setPanelVisible(ssResults, false, { mode: 'inline' });
            }

            // Hide errors too
            const esError = document.getElementById('error-early-settlement');
            if (esError) esError.classList.add('hidden');
            const ssError = document.getElementById('error-self-sufficient');
            if (ssError) ssError.classList.add('hidden');

            syncEarlySettlementConstraints();
            // Round 2 (#11): ES is always on in tab mode — no toggle to ask.
            updateEarlySettlement(false);
            // Beta tabs: refresh the ES tab's gated state (no-loan notice / month clamp).
            if (typeof window.refreshEsTab === 'function') window.refreshEsTab();
        } else {
            showToast(t(AppState.lang, 'errorCalculationFailed'), 'error');
            updateSubsidiaryErrors();
        }
    }

    // updateEarlySettlement, updateSubsidiaryErrors, updateSelfSufficient
    // are now global functions in earlysettlement.js and selfsufficient.js

    /**
     * Clears main loan calculation state, summary display, chart, and schedule UI.
     */
    function clearMainCalculationResults() {
        // v2.9.19 (F1): the "no result" sentinel is null, not {}.
        AppState.lastRes = null;
        AppState.schedule = createScheduleResult([]);

        ['summary-principal', 'total-interest', 'total-sum', 'summary-period', 'summary-first-date', 'summary-end-date'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.textContent = '-';
        });
        updateLoanEndDateHint();
        document.querySelectorAll('.flat-rate-display').forEach(el => el.textContent = '-');
        document.querySelectorAll('.rate-display').forEach(el => el.textContent = '-');
        ['summary-first-inst', 'summary-admin-fees', 'summary-net-loan', 'summary-total-stamp', 'summary-final-inst'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.textContent = '-';
        });
        const adminFeesLabel = document.getElementById('summary-admin-fees-label');
        if (adminFeesLabel) {
            adminFeesLabel.textContent = t(AppState.lang, 'adminFeesLabel').replace(/ \(\d+\.?\d*%\)$/, '').replace(' (%)', '');
        }
        const finalContainer = document.getElementById('summary-final-inst-container');
        if (finalContainer) finalContainer.classList.add('hidden');
        const dbrRow = document.getElementById('dbr-row');
        if (dbrRow) dbrRow.classList.add('hidden');
        const reconcileCard = document.getElementById('period-reconcile-card');
        if (reconcileCard) reconcileCard.classList.add('hidden');
        const targetReconcile = document.getElementById('target-reconcile-card');
        if (targetReconcile) targetReconcile.classList.add('hidden');

        const chartEmptyState = document.getElementById('chart-empty-state');
        const chartWrapper = document.getElementById('chart-collapsible-wrapper');
        const destroyActiveChart = () => {
            if (ChartEngine.getInstance) {
                const inst = ChartEngine.getInstance();
                if (inst && typeof inst.destroy === 'function') inst.destroy();
            }
            // v2.9.18 (#26): the old `chartInst` block is deleted — it read
            // ui.js's stray null shadow, never the real instance (which
            // ChartEngine.getInstance() above already destroys).
            if (chartEmptyState) chartEmptyState.classList.remove('hidden');
        };

        if (chartWrapper && chartWrapper.classList.contains('expanded')) {
            chartWrapper.classList.remove('expanded');
            setTimeout(() => {
                if (chartWrapper && !chartWrapper.classList.contains('expanded')) {
                    destroyActiveChart();
                }
            }, 500);
        } else {
            destroyActiveChart();
        }

        closeScheduleUI();

        const schedBtn = document.getElementById('schedule-button');
        if (schedBtn) {
            schedBtn.classList.remove('schedule-btn-active');
            schedBtn.classList.add('schedule-btn-inactive');
            schedBtn.disabled = true;
        }
        document.getElementById('save-button').disabled = true;
        document.getElementById('export-pdf-button').disabled = true;
        document.getElementById('export-xlsx-button').disabled = true;

        // Reset Calculation Fingerprint
        const fingerprintContainer = document.getElementById('calculation-fingerprint');
        if (fingerprintContainer) fingerprintContainer.classList.add('hidden');
        const fingerprintEl = document.getElementById('fingerprint-value');
        if (fingerprintEl) fingerprintEl.textContent = '-';
        updateSummaryHero();
    }

    /**
     * Resets only the Loan Details section (and its dependent summary/schedule)
     * without closing or wiping the Early Settlement or Self-Sufficient sections.
     */
    function resetLoanDetails(silent = false) {
        Object.values(formInputs).forEach(i => {
            if (i) i.value = '';
        });

        const today = new Date();
        const todayISO = formatISODate(today);
        if (dateInputs.startNative) {
            dateInputs.startNative.value = todayISO;
            dateInputs.startNative.dispatchEvent(new Event('change'));
        }
        if (dateInputs.firstDisplay) {
            dateInputs.firstDisplay.classList.remove('text-red-500');
            AppState.dateValid[dateInputs.firstDisplay.id] = true;
        }

        const advToggle = document.getElementById('advanced-toggle');
        if (advToggle) {
            advToggle.checked = false;
            advToggle.dispatchEvent(new Event('change'));
        }

        updateSummaryView(false);

        // Reset Collaterals state properly via CollateralManager
        if (CollateralManager.reset) {
            CollateralManager.reset();
        }

        // Reset Loan Type to unsecured and Admin Fees to 3%
        LoanTypeManager.setLoanType('unsecured', { skipRecalc: true, skipConversion: true });

        // Reset stamp rate
        const stampRateInput = document.getElementById('stamp-rate');
        if (stampRateInput) stampRateInput.value = '0.2';

        // Reset DBR inputs (round 8)
        ['dbr-income', 'dbr-obligations'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = '';
        });

        // Reset radio button state (v2.9.50, F4: through setActiveKey,
        // the single writer of the solve-for radios)
        setActiveKey('installment');
        clearResultStale();

        Object.values(errorLabels).forEach(e => {
            if (e) e.classList.add('hidden');
        });
        Object.values(inputGroups).forEach(g => {
            if (g) g.classList.remove('error-state');
        });

        const wAmount = document.getElementById('warning-loan-amount');
        const wRate = document.getElementById('warning-loan-rate');
        if (wAmount) wAmount.classList.add('hidden');
        if (wRate) wRate.classList.add('hidden');

        clearMainCalculationResults();

        // Sync Early Settlement constraints with cleared schedule (without collapsing ES section)
        syncEarlySettlementConstraints();
        const esResults = document.getElementById('settlement-results');
        if (esResults) {
            setPanelVisible(esResults, false);
        }

        if (!silent) {
            showToast(t(AppState.lang, 'toastSectionReset'), 'info');
        }
    }

    /**
     * Global reset: resets Loan Details, Self-Sufficient Mode, and Early Settlement Simulator.
     */
    function resetApp() {
        resetLoanDetails(true);
        resetSelfSufficient(false);
        resetEarlySettlement(false);
        showToast(t(AppState.lang, 'toastAllReset'), 'info');
    }

    // --- Modal Logic ---
    function setupModalListeners() {
        // History Modal & Storage Management (Delegated to js/history.js)
        if (HistoryManager.init) {
            HistoryManager.init({
                getLang: () => AppState.lang,
                onRestore: (item) => {
                    // Round 12 (#10): an SS entry restores into the SS
                    // tab and recalculates its offer; a loan entry
                    // restores into the calculator as before.
                    if (item.kind === 'ss') {
                        if (window.switchAppTab) window.switchAppTab('ss');
                        setSelfSufficientState(item.ssInputs || null);
                        return;
                    }
                    if (window.switchAppTab) window.switchAppTab('calculator');
                    // v2.9.50 (F4): restore the target through setActiveKey,
                    // the single writer of the solve-for radios.
                    setActiveKey(item.activeKey || 'installment');
                    formInputs.amount.value = item.values.amount;
                    formInputs.rate.value = item.values.rate;
                    formInputs.period.value = item.values.period;
                    formInputs.installment.value = item.values.installment;

                    // Restore frequency BEFORE dates (affects date logic) without converting already-saved period
                    const freqSel = document.getElementById('installment-freq');
                    if (freqSel) {
                        // v2.9.19 (F5): restore the saved frequency without
                        // converting the already-saved period.
                        LoanTypeManager.setFrequency(item.values.freq || '1', { convertPeriod: false });
                    }
                    if (item.values.startDate && dateInputs.startNative) {
                        dateInputs.startNative.value = item.values.startDate;
                        dateInputs.startNative.dispatchEvent(new Event('change'));
                    }

                    // Restore advanced options if saved
                    const advancedToggle = document.getElementById('advanced-toggle');
                    if (item.values.isAdvanced && advancedToggle) {
                        advancedToggle.checked = true;
                        advancedToggle.dispatchEvent(new Event('change'));

                        // Restore first installment date
                        if (item.values.firstInstDate && dateInputs.firstNative) {
                            dateInputs.firstNative.value = item.values.firstInstDate;
                            dateInputs.firstNative.dispatchEvent(new Event('change'));
                        }

                        // Restore admin fees
                        const adminFeesInput = document.getElementById('admin-fees');
                        if (adminFeesInput && item.values.adminFees) {
                            adminFeesInput.value = item.values.adminFees;
                        }

                        // Restore stamp rate
                        const stampRateInput = document.getElementById('stamp-rate');
                        if (stampRateInput && item.values.stampRate) {
                            stampRateInput.value = item.values.stampRate;
                        }

                        // Restore DBR inputs (round 8)
                        const dbrIncomeInput = document.getElementById('dbr-income');
                        if (dbrIncomeInput && item.values.dbrIncome) {
                            dbrIncomeInput.value = item.values.dbrIncome;
                        }
                        const dbrObligationsInput = document.getElementById('dbr-obligations');
                        if (dbrObligationsInput && item.values.dbrObligations) {
                            dbrObligationsInput.value = item.values.dbrObligations;
                        }
                    } else if (advancedToggle) {
                        advancedToggle.checked = false;
                        advancedToggle.dispatchEvent(new Event('change'));
                    }

                    // Restore Loan Type & Collaterals
                    if (item.values && item.values.loanType) {
                        if (item.values.collateralAccrualBasis  && CollateralManager.setAccrualBasis) {
                            CollateralManager.setAccrualBasis(item.values.collateralAccrualBasis);
                        }
                        if (item.values.collaterals && Array.isArray(item.values.collaterals)) {
                            CollateralManager.setRaw(item.values.collaterals);
                        }
                        LoanTypeManager.setLoanType(item.values.loanType, { skipRecalc: true, skipConversion: true });
                    }

                    appCalculate();

                    // Restore Self-Sufficient Mode & Early Settlement states if present
                    setSelfSufficientState(item.values ? item.values.selfSufficient : null);
                    setEarlySettlementState(item.values ? item.values.earlySettlement : null);
                },
                onSave: () => {
                    // Round 12 (#10): Save saves what the active tab
                    // shows — the SS offer on the SS tab, the loan
                    // elsewhere — and says so; never a silent no-op.
                    const activeTab = window.getActiveAppTab ? window.getActiveAppTab() : 'calculator';
                    if (activeTab === 'ss') {
                        const sol = window.SelfSufficientOfferContext ? window.SelfSufficientOfferContext.getLastSolution() : null;
                        if (!sol || !(sol.grossLoan > 0)) {
                            showToast(t(AppState.lang, 'saveNeedSsCalc'), 'warning');
                            return;
                        }
                        const inputs = window.SelfSufficientOfferContext.getLastInputs() || {};
                        HistoryManager.save({
                            id: 'calc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
                            date: new Date().toISOString(),
                            kind: 'ss',
                            ssInputs: getSelfSufficientState(),
                            ssSummary: {
                                grossLoan: sol.grossLoan,
                                td2: sol.td2,
                                installment: sol.installment,
                                monthlySurplus: sol.monthlySurplus,
                                netBenefit: sol.netBenefit,
                                effectiveRate: sol.effectiveRate,
                                loanRate: inputs.loanRate,
                                term: inputs.loanPeriod
                            }
                        });
                        showToast(t(AppState.lang, 'saveSuccessSs'));
                        return;
                    }
                    if (!AppState.lastRes || !AppState.lastRes.P) {
                        showToast(t(AppState.lang, 'saveNeedLoanCalc'), 'warning');
                        return;
                    }
                    try {
                        const isAdvanced = document.getElementById('advanced-toggle')?.checked || false;
                        const entry = {
                            id: 'calc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
                            date: new Date().toISOString(),
                            kind: 'loan',
                            activeKey: AppState.activeKey,
                            values: {
                                amount: formInputs.amount.value,
                                rate: formInputs.rate.value,
                                period: formInputs.period.value,
                                installment: formInputs.installment.value,
                                freq: document.getElementById('installment-freq')?.value || '1',
                                startDate: dateInputs.startNative?.value || '',
                                loanType: AppState.loanType,
                                collaterals: CollateralManager.getRaw(),
                                collateralAccrualBasis: CollateralManager.getAccrualBasis ? CollateralManager.getAccrualBasis() : 'monthly',
                                isAdvanced: isAdvanced,
                                firstInstDate: dateInputs.firstNative?.value || '',
                                adminFees: document.getElementById('admin-fees')?.value || '',
                                stampRate: document.getElementById('stamp-rate')?.value || '',
                                dbrIncome: document.getElementById('dbr-income')?.value || '',
                                dbrObligations: document.getElementById('dbr-obligations')?.value || '',
                                earlySettlement: getEarlySettlementState(),
                                selfSufficient: getSelfSufficientState()},
                            res: AppState.lastRes
                        };
                        HistoryManager.save(entry);
                        showToast(t(AppState.lang, 'saveSuccess'));
                    } catch (e) {
                        showToast(t(AppState.lang, 'storageFull'), 'error');
                    }
                }
            });
        }

        // i-Score Codes Directory Modal
        const iscoreModal = document.getElementById('iscore-modal');
        const iscoreBtn = document.getElementById('iscore-dir-btn');
        const iscoreCloseBtn = document.getElementById('close-iscore');
        if (iscoreModal && iscoreBtn) {
            iscoreBtn.addEventListener('click', () => {
                haptic('light');
                toggleModal(iscoreModal, true, { backdropClose: true });
                if (window.IScoreDirectory) {
                    window.IScoreDirectory.onOpen();
                }
            });
            if (iscoreCloseBtn) {
                iscoreCloseBtn.addEventListener('click', () => {
                    haptic('light');
                    toggleModal(iscoreModal, false);
                });
            }
        }

        // About Modal
        const aboutModal = document.getElementById('about-modal');
        if (aboutModal) {
            document.getElementById('about-btn').addEventListener('click', () => { haptic('light'); toggleModal(aboutModal, true, { backdropClose: true }); });
            document.getElementById('close-about').addEventListener('click', () => { haptic('light'); toggleModal(aboutModal, false); });


            document.getElementById('share-btn').addEventListener('click', async () => {
                haptic('medium');
                // Use clean URL without hash or query params for sharing
                const shareUrl = window.location.origin + window.location.pathname;

                if (navigator.share) {
                    try { await navigator.share({ title: t(AppState.lang, 'shareTitle'), text: t(AppState.lang, 'shareText'), url: shareUrl }); } catch (err) { /* User cancelled or share failed - no action needed */ }
                } else {
                    try { await navigator.clipboard.writeText(shareUrl); showToast(t(AppState.lang, 'toastLinkCopied')); } catch (err) { showToast(t(AppState.lang, 'copyFailed')); }
                }
            });

            // Legal Modal (v2.10.13: Privacy Policy + Terms of Use, opened from About).
            const legalModal = document.getElementById('legal-modal');
            if (legalModal) {
                const openLegal = (kind) => {
                    haptic('light');
                    const legalTitle = document.getElementById('legal-modal-title');
                    const legalPrivacy = document.getElementById('legal-privacy');
                    const legalTerms = document.getElementById('legal-terms');
                    if (legalTitle) legalTitle.textContent = t(AppState.lang, kind === 'terms' ? 'termsOfUseTitle' : 'privacyPolicyTitle');
                    if (legalPrivacy) legalPrivacy.classList.toggle('hidden', kind !== 'privacy');
                    if (legalTerms) legalTerms.classList.toggle('hidden', kind !== 'terms');
                    if (aboutModal && !aboutModal.classList.contains('pointer-events-none')) {
                        toggleModal(aboutModal, false);
                    }
                    toggleModal(legalModal, true, { backdropClose: true });
                };
                const privacyBtn = document.getElementById('open-privacy-btn');
                const termsBtn = document.getElementById('open-terms-btn');
                if (privacyBtn) privacyBtn.addEventListener('click', () => openLegal('privacy'));
                if (termsBtn) termsBtn.addEventListener('click', () => openLegal('terms'));
                const closeLegalBtn = document.getElementById('close-legal');
                if (closeLegalBtn) closeLegalBtn.addEventListener('click', () => { haptic('light'); toggleModal(legalModal, false); });
                const backLegalBtn = document.getElementById('back-legal');
                if (backLegalBtn) backLegalBtn.addEventListener('click', () => {
                    haptic('light');
                    toggleModal(legalModal, false);
                    if (aboutModal) toggleModal(aboutModal, true, { backdropClose: true });
                });
                const yearEl = document.getElementById('copyright-year');
                if (yearEl) yearEl.textContent = new Date().getFullYear();
            }
        }

        // App Guide Modal (v2.9.13: the "What's New" tab and the
        // auto-popup on version change are gone — the guide opens only
        // when the user asks for it, from the About section).
        const whatsNewModal = document.getElementById('whats-new-modal');
        if (whatsNewModal) {
            const closeWhatsNewBtn = document.getElementById('close-whats-new');
            const whatsNewGotItBtn = document.getElementById('btn-whats-new-got-it');
            const openWhatsNewBtn = document.getElementById('open-whats-new-btn');

            const dismissWhatsNew = () => {
                haptic('light');
                if (whatsNewModal && !whatsNewModal.classList.contains('pointer-events-none')) {
                    toggleModal(whatsNewModal, false);
                }

                // Fail-safe: ensure scroll is restored after exit transition
                setTimeout(() => {
                    if (!ScrollLock.isAnyModalOrPickerOpen()) {
                        ScrollLock.forceUnlock();
                    }
                }, 350);

                // Show first-time tutorial now that the user has closed the guide modal and is on the calculator
                setTimeout(() => {
                    showFirstTimeTutorial(AppState.lang);
                }, 500);
            };

            if (closeWhatsNewBtn) closeWhatsNewBtn.addEventListener('click', dismissWhatsNew);
            if (whatsNewGotItBtn) whatsNewGotItBtn.addEventListener('click', dismissWhatsNew);

            // v2.9.50 (Phase 8): this modal keeps its own backdrop handler —
            // dismissWhatsNew() also runs a scroll fail-safe and the
            // first-time tutorial, so the plain backdropClose option
            // (toggleModal) does not cover it.
            whatsNewModal.addEventListener('click', (e) => {
                if (e.target === whatsNewModal || e.target.classList.contains('modal-overlay')) {
                    dismissWhatsNew();
                }
            });

            if (openWhatsNewBtn) {
                openWhatsNewBtn.addEventListener('click', () => {
                    haptic('light');
                    if (aboutModal && !aboutModal.classList.contains('pointer-events-none')) {
                        toggleModal(aboutModal, false);
                    }
                    toggleModal(whatsNewModal, true);
                });
            }

            // v2.9.13: no auto-popup on launch any more — the guide opens
            // only when the user asks for it (from the About section).
            // The first-time tutorial still triggers on its own (it has
            // a once-per-version guard, and it never fires while a
            // modal or picker is open).
            setTimeout(() => {
                showFirstTimeTutorial(AppState.lang);
            }, 800);
        }
    }

    // Note: buildPrintReportHtmlDocument, printReport, and exportExcel are implemented in js/export.js (ExportManager)

    // --- Toast Logic ---
    // Note: showToast() and hideToast() are defined in ui.js and globally available

    function handleSharedData() {
        // Parse URL params for ?amount=...&rate=...
        const urlParams = new URLSearchParams(window.location.search);
        if (urlParams.has('amount')) {
            formInputs.amount.value = urlParams.get('amount');
            if (urlParams.has('rate')) formInputs.rate.value = urlParams.get('rate');
            if (urlParams.has('period')) formInputs.period.value = urlParams.get('period');

            // Allow inputs to trigger formatting events if needed
            Object.values(formInputs).forEach(input => input.dispatchEvent(new Event('input')));

            appCalculate();

            // Clear URL
            window.history.replaceState({}, document.title, window.location.pathname);
        }
    }

    // --- Install & Keyboard ---
    // Note: PWA install listeners & prompt capture are maintained in js/pwa-install.js

    function setupMobileKeyboard() {
        CORE_KEYS.forEach(key => { if (formInputs[key]) formInputs[key].setAttribute('enterkeyhint', 'go'); });
    }

    function handleKeyboard(e) {
        if (e.key === 'Escape') {
            // Skip if date picker is open - it handles its own Escape key
            if (isDatePickerOpen()) return;

            // Close dropdown menus
            const themeMenu = document.getElementById('theme-menu');
            const langMenu = document.getElementById('lang-menu');
            if (MenuManager.isMenuOpen(themeMenu)) MenuManager.closeMenu(themeMenu);
            if (MenuManager.isMenuOpen(langMenu)) MenuManager.closeMenu(langMenu);

            const aboutModal = document.getElementById('about-modal');
            const legalModal = document.getElementById('legal-modal');
            const historyModal = document.getElementById('history-modal');
            const whatsNewModal = document.getElementById('whats-new-modal');
            const schedContainer = document.getElementById('schedule-container');

            if (whatsNewModal && !whatsNewModal.classList.contains('pointer-events-none')) toggleModal(whatsNewModal, false);
            else if (aboutModal && !aboutModal.classList.contains('pointer-events-none')) toggleModal(aboutModal, false);
            else if (legalModal && !legalModal.classList.contains('pointer-events-none')) toggleModal(legalModal, false);
            else if (historyModal && !historyModal.classList.contains('pointer-events-none')) toggleModal(historyModal, false);
            else if (schedContainer && !schedContainer.classList.contains('hidden')) closeScheduleUI();
        }

        if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
            const el = e.target;

            // Check for Context-Specific Actions
            if (el.closest('#early-settlement-section')) {
                e.preventDefault();
                el.blur();
                haptic('light');
                updateEarlySettlement(true);
                return;
            }

            if (el.closest('#self-sufficient-section')) {
                e.preventDefault();
                el.blur();
                haptic('light');
                updateSelfSufficient(true);
                return;
            }

            if (window.innerWidth < 1024 || el.getAttribute('enterkeyhint') === 'go') {
                e.preventDefault();
                if (coreInputsFilled()) { el.blur(); appCalculate(); }
                else {
                    const nextInput = getNextEditableCoreInput(el);
                    if (nextInput) nextInput.focus();
                }
                return;
            }
            const nextInput = getNextEditableCoreInput(el);
            if (nextInput) { e.preventDefault(); nextInput.focus(); return; }
            if (coreInputsFilled()) { e.preventDefault(); el.blur(); appCalculate(); }
        }
    }


    // --- Cross-file seam (Phase 2, v2.9.40): app.js window.* exposures live
    // here in one block at the end of the IIFE. (The frozen debug facade
    // window.LoanCalc that used to sit above was deleted in v2.9.51 at the
    // user's decision — zero callers; see DEVELOPMENT.md §4.5.)
    // Multi-collateral system state (delegated to js/collaterals.js)
    window.getCollaterals = () => (CollateralManager.get());
    window.setMainCollateralsFromCd1 = (cd1List) => {
        CollateralManager.setFromCd1(cd1List);
    };
    window.updateLoanEndDateHint = updateLoanEndDateHint;
    // Commit bridge for controls that make a complete, deliberate choice
    // (e.g. tenor chips): calculate when the form is complete, otherwise
    // just mark the shown result stale.
    window.commitCalculation = function () {
        if (coreInputsFilled()) appCalculate();
        else markResultStale();
        // v2.9.23 (#55): sync the mobile bottom bar here, so tenor-chip
        // and stepper recalculations (which call commitCalculation
        // directly) update it too — it used to update only on the
        // Calculate button, via a guessed 80ms timeout.
        updateMobileBottomBarValues();
    };
    window.updateSubsidiaryErrors = updateSubsidiaryErrors;

    // Phase 3a (v2.9.42): the menus module (js/menus.js) needs AppState
    // read/write access plus setLang and the menu-state updaters, which
    // are IIFE-private here. One namespace object (the same shape the
    // Phase 3b loan-type split extends, v2.9.45) — NOT window.AppState.
    window.LoanCalcApp = {
        getState: () => AppState,
        setLang,
        updateThemeMenuState,
        updateLangMenuState,
        // Phase 3b (v2.9.45): the loan-type/frequency machine
        // (js/loan-type.js) reaches these through the accessors below —
        // the same lazy-dereference shape as getState/setLang.
        getFormInputs: () => formInputs,
        getDateInputs: () => dateInputs,
        getCoreKeys: () => CORE_KEYS,
        validateInput,
        coreInputsFilled,
        appCalculate,
        updateSummaryHero,
        // Phase 8 (v2.9.50, F6): date-field validity — dateinput.js writes
        // it here (AppState.dateValid, keyed by input id); app.js reads it.
        setDateValid: (id, valid) => { AppState.dateValid[id] = valid; },
        getDateValid: (id) => AppState.dateValid[id],
        // v2.9.53 (SS-stale): selfsufficient.js marks/clears the SS flag
        // here; ss-offer.js reads it through getState().
        markSsResultStale,
        clearSsResultStale
    };

})(); // End IIFE
