/**
 * js/ux-features.js - UX Enhancements (always on since v2.9.3)
 * The toggles panel ("UI Customization Controls") was removed in v2.9.3.
 * v2.9.9 removed live calculation and the per-field radios: the modern
 * theme, quick tenor chips and mobile summary bar are simply part of
 * the app, the grouped Solve-for pills above the form are the single
 * solver control, and results only change on Calculate (or Enter).
 * The data-ux-* attributes below gate ux-modern.css and are set
 * unconditionally.
 */

(function () {
    'use strict';

    // UX Manager API (kept minimal: apply + re-localize only)
    const UXManager = {
        applyAll: function () {
            applyFeatureModernTheme();
            applyFeatureQuickTenorChips();
            applyFeatureMobileBottomBar();
            // v2.9.22 (Stage 7): field steppers and back-to-top are
            // applied here too (they were only applied in initUX, so a
            // future caller of applyAll() expecting "all UX" silently
            // got a partial setup). Both are self-guarded.
            applyFeatureFieldSteppers();
            applyFeatureBackToTop();
        },
        reLocalize: function () {
            // Update localized labels without removing pre-rendered containers to prevent layout shift
            applyFeatureQuickTenorChips();
            updateMobileBottomBarLabels();
        }
    };

    /* -------------------------------------------------------------------------
       FEATURE 1: MODERN THEME & DE-AI-IFICATION
       ------------------------------------------------------------------------- */
    function applyFeatureModernTheme() {
        // Always on since v2.9.3 (toggles removed)
        document.documentElement.setAttribute('data-ux-modern', 'true');
    }

    /* v2.9.9: live recalculation removed — results change only on an
       explicit commit (Calculate button or Enter). Tenor chips commit via
       window.commitCalculation() (app.js): calculate when the form is
       complete, otherwise just mark the shown result stale. */

    /* -------------------------------------------------------------------------
       FEATURE 3: QUICK TENOR STEPPER CHIPS
       ------------------------------------------------------------------------- */
    function isQuarterlyBasis() {
        const freqEl = document.getElementById('installment-freq');
        return !!(freqEl && freqEl.value === '3');
    }

    function applyFeatureQuickTenorChips() {
        // Always on since v2.9.3 (toggles removed)
        let container = document.getElementById('ux-tenor-chips-wrapper');

        const periodGroup = document.getElementById('group-period');
        if (!periodGroup) return;

        if (!container) {
            container = document.createElement('div');
            container.id = 'ux-tenor-chips-wrapper';
            container.className = 'ux-tenor-chips-container';
            periodGroup.parentNode.insertBefore(container, periodGroup.nextSibling);
        } else {
            container.style.display = '';
        }

        const isQ = isQuarterlyBasis();
        const lang = document.documentElement.lang || 'en';
        const isAr = lang === 'ar';

        // 10 tenors covering 1 to 10 years (increments of 12 months / 4 quarters) shown across all screen sizes
        // Monthly: [12, 24, 36, 48, 60, 72, 84, 96, 108, 120]
        // Quarterly: [4, 8, 12, 16, 20, 24, 28, 32, 36, 40]
        const tenors = isQ
            ? [4, 8, 12, 16, 20, 24, 28, 32, 36, 40]
            : [12, 24, 36, 48, 60, 72, 84, 96, 108, 120];

        const suffix = isQ
            ? (isAr ? 'ر' : 'q')
            : (isAr ? 'ش' : 'm');

        const unitName = isQ
            ? (isAr ? 'أرباع' : 'quarters')
            : (isAr ? 'شهر' : 'months');

        const existingChips = container.querySelectorAll('.ux-tenor-chip');

        if (existingChips.length === tenors.length) {
            // In-place update: ZERO DOM node recreation, ZERO height collapse, ZERO layout shift
            existingChips.forEach((chip, idx) => {
                const val = tenors[idx];
                const newText = val + suffix;
                if (chip.textContent !== newText) {
                    chip.textContent = newText;
                }
                chip.dataset.tenor = String(val);
                const years = isQ ? (val / 4) : (val / 12);
                chip.title = `${val} ${unitName} (${years} ${isAr ? 'سنوات' : 'yrs'})`;

                if (!chip.__ux_bound) {
                    bindTenorChip(chip, val);
                }
            });
        } else {
            container.innerHTML = '';
            tenors.forEach(val => {
                const chip = document.createElement('button');
                chip.type = 'button';
                chip.className = 'ux-tenor-chip';
                chip.textContent = val + suffix;
                chip.dataset.tenor = String(val);

                const years = isQ ? (val / 4) : (val / 12);
                chip.title = `${val} ${unitName} (${years} ${isAr ? 'سنوات' : 'yrs'})`;

                bindTenorChip(chip, val);
                container.appendChild(chip);
            });
        }

        // Sync active state
        const periodInput = document.getElementById('loan-period');
        if (periodInput) {
            updateActiveTenorChip(parseInt(periodInput.value, 10));
        }
    }

    /**
     * v2.9.28 (§7): the tenor-chip click binding, shared by the in-place
     * update branch and the recreate branch (the handler was byte-identical
     * in both). Sets chip.__ux_bound = true; the in-place branch keeps its
     * guard so re-renders never double-bind.
     */
    function bindTenorChip(chip, val) {
        chip.__ux_bound = true;
        chip.addEventListener('click', () => {
            const periodInput = document.getElementById('loan-period');
            if (periodInput) {
                periodInput.value = val;
                periodInput.dispatchEvent(new Event('input', { bubbles: true }));
                updateActiveTenorChip(val);
                window.updateLoanEndDateHint();
                // Round 30: no live recalc — results change on Calculate only.
            }
        });
    }

    function updateActiveTenorChip(currentVal) {
        const chips = document.querySelectorAll('.ux-tenor-chip');
        chips.forEach(chip => {
            const t = parseInt(chip.dataset.tenor, 10);
            chip.classList.toggle('is-active', t === currentVal);
        });
    }

    /* -------------------------------------------------------------------------
       v2.9.10: FIELD STEPPERS — small +/- buttons inside each core input
       group, so the user can nudge a value and feel the difference without
       clearing and retyping. Steps: amount/installment +/-100, rate
       +/-0.25, period +/-1 month. A step is a committed choice like a
       tenor chip: it recalculates when the form is complete, otherwise
       it just marks the shown result stale. The target field's steppers
       are hidden by CSS (.input-group.active-target .stepper-btn).
       ------------------------------------------------------------------------- */
    const STEPPER_INPUTS = { amount: 'loan-amount', rate: 'interest-rate', period: 'loan-period', installment: 'monthly-installment' };
    function applyFeatureFieldSteppers() {
        if (document.__ux_steppers_bound) return;
        document.__ux_steppers_bound = true;

        // One step, shared by a tap, a keyboard press, and each tick
        // of a long-press repeat.
        const stepButton = (btn, withHaptic) => {
            const key = btn.dataset.stepFor;
            const step = parseFloat(btn.dataset.step);
            const input = document.getElementById(STEPPER_INPUTS[key] || '');
            if (!input || input.readOnly || isNaN(step)) return false;
            const raw = (input.value || '').replace(/٬/g, '').replace(/٫/g, '.').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[^0-9.]/g, '');
            let cur = parseFloat(raw);
            if (isNaN(cur)) cur = 0;
            let next = cur + step;
            if (key === 'period') {
                const freq = document.getElementById('installment-freq')?.value || '1';
                const maxPeriod = freq === '3' ? 200 : 600;
                next = Math.round(next);
                next = Math.max(1, Math.min(maxPeriod, next));
            } else if (key === 'rate') {
                next = Math.round(next * 100) / 100;
                next = Math.max(0, Math.min(100, next));
            } else if (key === 'installment') {
                // v2.9.16 (#13): an installment carries cents — stepping
                // 8333.33 must give 8433.33, not snap to 8433 and
                // silently discard the cents.
                next = Math.round(next * 100) / 100;
                next = Math.max(0, next);
            } else {
                next = Math.round(next);
                next = Math.max(0, next);
            }
            // Keep the 2-decimal display the field normally has (the
            // solver writes the rate with toFixed(2) and the installment
            // with displayFmt) — String(9) would show "9" instead of
            // "9.00" while stepping, so the field looks inconsistent.
            input.value = (key === 'rate' || key === 'installment') ? next.toFixed(2) : String(next);
            input.dispatchEvent(new Event('input', { bubbles: true }));
            if (key === 'period') window.updateLoanEndDateHint();
            // Round 30: no live recalc — results change on Calculate only.
            if (withHaptic) haptic('light');
            return true;
        };

        // Buttons currently repeating (a Set, so two fingers on two
        // buttons do not clobber each other).
        const repeating = new Set();
        const stopRepeat = (btn) => {
            if (btn && btn._repeatTimer) { clearTimeout(btn._repeatTimer); btn._repeatTimer = null; }
            repeating.delete(btn);
        };
        const stopAllRepeats = () => { [...repeating].forEach(stopRepeat); };
        // The timestamp of the last pointer contact, refreshed on press
        // and on release: the click that follows a pointer tap is
        // skipped, because the press already stepped.
        const notePointer = (btn) => { btn._ptrDownAt = Date.now(); };

        // v2.9.15: press-and-hold. One step immediately, then — after a
        // short pause — repeat faster and faster until released.
        document.addEventListener('pointerdown', (e) => {
            const btn = e.target && e.target.closest ? e.target.closest('.stepper-btn') : null;
            if (!btn || btn.disabled) return;
            notePointer(btn);
            stepButton(btn, true);
            let interval = 160;
            const tick = () => {
                stepButton(btn, false);
                notePointer(btn);
                interval = Math.max(40, interval * 0.88);
                btn._repeatTimer = setTimeout(tick, interval);
            };
            btn._repeatTimer = setTimeout(tick, 400);
            repeating.add(btn);
        });
        document.addEventListener('pointerup', (e) => {
            [...repeating].forEach(notePointer);
            stopAllRepeats();
        });
        document.addEventListener('pointercancel', () => stopAllRepeats());
        // A long press on a phone can summon the context menu — never on a stepper.
        document.addEventListener('contextmenu', (e) => {
            const btn = e.target && e.target.closest ? e.target.closest('.stepper-btn') : null;
            if (btn) e.preventDefault();
        });

        // Tap / keyboard: one step. A click that follows a pointer press
        // is skipped — the press already stepped.
        document.addEventListener('click', (e) => {
            const btn = e.target && e.target.closest ? e.target.closest('.stepper-btn') : null;
            if (!btn) return;
            if (btn._ptrDownAt && Date.now() - btn._ptrDownAt < 300) return;
            stepButton(btn, true);
        });
    }

    /* -------------------------------------------------------------------------
       v2.9.10: FLOATING BACK-TO-TOP — mobile only. The form is long on a
       phone, so a small labelled pill appears once the user has scrolled
       down and takes them back to the top. It is deliberately a labelled
       pill sitting ABOVE the bottom bar (not a bare up-arrow), so it
       cannot be confused with the bar's "Details ↑" button, which
       scrolls to the summary card instead.
       ------------------------------------------------------------------------- */
    function applyFeatureBackToTop() {
        const btn = document.getElementById('back-to-top');
        if (!btn || btn.__ux_bound) return;
        btn.__ux_bound = true;
        // v2.10.3: the v2.9.31 summary-hide rule is GONE. Hiding the
        // pill while the summary card was in view confused users (it
        // appeared and disappeared for no visible reason), so the pill
        // now shows whenever the user has scrolled down on a phone.
        // It fades to 40% when idle instead (see armIdle below).
        // v2.10.4: the 13rem phone bottom padding added in v2.10.3
        // is removed (user feedback: it pushed the schedule up and
        // added dead scroll space) — the idle fade is enough, so the
        // pill may overlap the last schedule rows at max scroll;
        // the pb-24 on <main> still clears the bottom bar.
        // v2.10.3: idle fade — after 2.5s without scroll/touch/pointer
        // input the visible pill dims to 40% (CSS .is-idle). Opacity
        // only: it stays tappable, and the 0.25s transition animates
        // the fade (the prefers-reduced-motion rule already covers it).
        let idleTimer = null;
        const armIdle = () => {
            if (idleTimer) clearTimeout(idleTimer);
            idleTimer = setTimeout(() => btn.classList.add('is-idle'), 2500);
        };
        const disarmIdle = () => {
            if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
            btn.classList.remove('is-idle');
        };
        const update = () => {
            const show = window.scrollY > 600 && window.innerWidth < 1024;
            btn.classList.toggle('is-visible', show);
            if (show) armIdle(); else disarmIdle();
        };
        // Any input restarts the idle countdown while the pill is up.
        const poke = () => { if (btn.classList.contains('is-visible')) { disarmIdle(); armIdle(); } };
        btn.addEventListener('click', () => {
            window.scrollTo({ top: 0, behavior: 'smooth' });
            haptic('light');
        });
        window.addEventListener('scroll', update, { passive: true });
        window.addEventListener('resize', update, { passive: true });
        window.addEventListener('pointerdown', poke, { passive: true });
        window.addEventListener('touchstart', poke, { passive: true });
        window.addEventListener('click', poke, { passive: true });
        update();
    }

    /* -------------------------------------------------------------------------
       FEATURE 4: MOBILE FLOATING BOTTOM SUMMARY BAR
       ------------------------------------------------------------------------- */
    function applyFeatureMobileBottomBar() {
        // Always on since v2.9.3 (toggles removed)
        let bar = document.getElementById('ux-mobile-bottom-bar');

        document.documentElement.setAttribute('data-ux-bottom-bar', 'true');

        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'ux-mobile-bottom-bar';
            bar.className = 'ux-mobile-bottom-bar';

            const isAr = document.documentElement.lang === 'ar';
            const isQ = isQuarterlyBasis();
            const instTitle = isQ
                ? (isAr ? 'القسط الربع سنوي' : 'Quarterly Inst.')
                : (isAr ? 'القسط الشهري' : 'Monthly Inst.');
            const detailsText = isAr ? 'التفاصيل ↑' : 'Details ↑';

            bar.innerHTML = `
                <div>
                    <span class="ux-bar-inst-label">${instTitle}</span>
                    <div id="ux-bar-inst-val" class="ux-bar-inst-val">-</div>
                </div>
                <button type="button" id="ux-bar-scroll-btn" class="ux-bar-action-btn">
                    <span>${detailsText}</span>
                </button>
            `;

            document.body.appendChild(bar);

            const scrollBtn = bar.querySelector('#ux-bar-scroll-btn');
            if (scrollBtn) {
                scrollBtn.addEventListener('click', () => {
                    const summary = document.getElementById('summary-section');
                    if (summary) {
                        summary.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }
                });
            }
            window.addEventListener('scroll', updateBarScrollBtn, { passive: true });
            window.addEventListener('resize', updateBarScrollBtn, { passive: true });
            updateBarScrollBtn();

            // Hide bottom bar when summary card is already in view (on mobile)
            const summarySec = document.getElementById('summary-section');
            if (summarySec && 'IntersectionObserver' in window) {
                const observer = new IntersectionObserver((entries) => {
                    entries.forEach(entry => {
                        bar.style.opacity = entry.isIntersecting ? '0' : '1';
                        bar.style.pointerEvents = entry.isIntersecting ? 'none' : 'auto';
                    });
                }, { threshold: 0.2 });
                observer.observe(summarySec);
            }
        } else {
            bar.style.display = ''; // Defers strictly to CSS media query (@media max-width: 1023px)
        }

        updateMobileBottomBarLabels();
        updateMobileBottomBarValues();
    }

    function updateMobileBottomBarLabels() {
        const bar = document.getElementById('ux-mobile-bottom-bar');
        if (!bar) return;
        const isAr = document.documentElement.lang === 'ar';
        const isQ = isQuarterlyBasis();
        const labelEl = bar.querySelector('.ux-bar-inst-label');
        if (labelEl) {
            labelEl.textContent = isQ
                ? (isAr ? 'القسط الربع سنوي' : 'Quarterly Inst.')
                : (isAr ? 'القسط الشهري' : 'Monthly Inst.');
        }
        updateBarScrollBtn();
    }

    /* v2.9.31: the scroll button's arrow points AT the summary — down
       when the summary is below the viewport, up when it is above.
       A fixed "↑" was misleading at the top of the form, where the
       tap scrolled the user DOWN to the summary. */
    function updateBarScrollBtn() {
        const btn = document.getElementById('ux-bar-scroll-btn');
        const summary = document.getElementById('summary-section');
        if (!btn || !summary) return;
        const span = btn.querySelector('span');
        if (!span) return;
        const isAr = document.documentElement.lang === 'ar';
        const label = isAr ? 'التفاصيل' : 'Details';
        const r = summary.getBoundingClientRect();
        span.textContent = r.top > window.innerHeight ? `${label} \u2193` : `${label} \u2191`;
    }

    function updateMobileBottomBarValues() {
        const barVal = document.getElementById('ux-bar-inst-val');
        if (!barVal) return;

        // v2.9.32: the hero is always the installment now; the std row is gone.
        const mainInst = document.getElementById('summary-hero-value') || document.getElementById('monthly-installment');
        if (mainInst && mainInst.textContent && mainInst.textContent.trim() !== '-') {
            barVal.textContent = mainInst.textContent.trim();
        } else if (mainInst && mainInst.value && mainInst.value.trim()) {
            barVal.textContent = mainInst.value.trim();
        } else {
            barVal.textContent = '-';
        }
    }
    // v2.9.32: expose it — app.js (commitCalculation + appCalculate) calls
    // this by name; inside this IIFE it was invisible there, so the bar's
    // installment value never refreshed and stayed '-'.
    // --- Cross-file seam (Phase 2, v2.9.40): ux-features.js window.*
    // exposures live here in one block.
    window.UXManager = UXManager;
    window.updateMobileBottomBarValues = updateMobileBottomBarValues;

    /* v2.9.9: the Solve-for pills above the form are the single solver
       control (the radios live inside the pill labels). */

    /* -------------------------------------------------------------------------
       SEGMENTED WORKFLOW NAVIGATION (DISABLED)
       ------------------------------------------------------------------------- */

    /* v2.9.3: UI Customization Controls panel removed - all modern
       enhancements are now always on (see file header). */

    /* -------------------------------------------------------------------------
       BOOTSTRAP & MUTATION MONITORING
       ------------------------------------------------------------------------- */
    function initUX() {
        UXManager.applyAll();

        applyFeatureFieldSteppers();
        applyFeatureBackToTop();

        // v2.9.23 (#55): the bottom bar is synced at the end of
        // commitCalculation now (every recalculation path), so the
        // guessed 80ms timeout on the Calculate button is removed.

        // Listen for period input changes to sync active tenor chip
        const periodInput = document.getElementById('loan-period');
        if (periodInput) {
            periodInput.addEventListener('input', () => {
                updateActiveTenorChip(parseInt(periodInput.value, 10));
            });
        }

        // Listen for installment frequency / accrual basis changes (Monthly vs Quarterly)
        const freqSelect = document.getElementById('installment-freq');
        if (freqSelect) {
            freqSelect.addEventListener('change', () => {
                applyFeatureQuickTenorChips();
                updateMobileBottomBarLabels();
            });
        }

        const colMonthlyBtn = document.getElementById('col-basis-monthly-btn');
        const colQuarterlyBtn = document.getElementById('col-basis-quarterly-btn');
        [colMonthlyBtn, colQuarterlyBtn].forEach(btn => {
            if (btn) {
                btn.addEventListener('click', () => {
                    setTimeout(() => {
                        applyFeatureQuickTenorChips();
                        updateMobileBottomBarLabels();
                    }, 60);
                });
            }
        });

        // Watch for language changes on <html> to dynamically re-localize UX components
        if ('MutationObserver' in window) {
            let lastObservedLang = document.documentElement.lang;
            let lastObservedDir = document.documentElement.dir;
            const langObserver = new MutationObserver(() => {
                const curLang = document.documentElement.lang;
                const curDir = document.documentElement.dir;
                if (curLang !== lastObservedLang || curDir !== lastObservedDir) {
                    lastObservedLang = curLang;
                    lastObservedDir = curDir;
                    UXManager.reLocalize();
                }
            });
            langObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['lang', 'dir'] });
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initUX);
    } else {
        initUX();
    }

})();
