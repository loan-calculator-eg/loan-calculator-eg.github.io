/**
 * js/formatters.js - Input Masking, Formatting & Text Auto-Fit Engine
 * Handles real-time currency formatting, cursor preservation, rate/period validation,
 * calculation target state toggling, and canvas-based dynamic text fitting.
 */

(function () {
    'use strict';

function formatCurrencyInput(input) {
    if (!input) return;

    let selectionStart = 0;
    try {
        selectionStart = input.selectionStart || 0;
    } catch (e) {
        // Some input types (like number) don't support selectionStart
    }
    
    let oldVal = input.value;
    // Round 31: normalize Arabic-Indic digits/separators first
    // (same as safeParseFloat), else ١٠٠٠٠٠ strips to empty.
    let raw = oldVal.replace(/٬/g, '').replace(/٫/g, '.')
        .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
        .replace(/[^0-9.]/g, '');

    const parts = raw.split('.');
    if (parts.length > 2) raw = parts[0] + '.' + parts.slice(1).join('');

    let newVal = "";
    if (raw !== "") {
        const integerPart = parts[0];
        const decimalPart = parts.length > 1 ? "." + parts[1] : "";

        let formattedInt = "";
        if (integerPart) {
            // Strip leading zeros so e.g. deleting '1' from '1,000,000'
            // leaves '' (empty) instead of collapsing '000000' → 0.
            const stripped = integerPart.replace(/^0+/, '');
            if (stripped === '') {
                // All zeros — only show '0' when there IS a decimal part
                formattedInt = decimalPart ? '0' : '';
            } else {
                // Use Intl.NumberFormat to avoid ReDoS vulnerability (CWE-1333)
                // BigInt handles arbitrary precision for large loan amounts
                try {
                    formattedInt = new Intl.NumberFormat('en-US').format(BigInt(stripped));
                } catch (e) {
                    console.warn('Currency formatting error:', e);
                    formattedInt = stripped; // Fallback
                }
            }
        }

        newVal = formattedInt + decimalPart;

    }

    if (oldVal !== newVal) {
        input.value = newVal;
        restoreCursorPosition(input, oldVal, newVal, selectionStart);
    }
}

/**
 * Helper to restore cursor position after formatting
 */
function restoreCursorPosition(input, oldVal, newVal, selectionStart) {
    // If cursor was at the very end of old string, put it at the very end of new string
    if (selectionStart >= oldVal.length) {
        try {
            input.setSelectionRange(newVal.length, newVal.length);
        } catch (e) {}
        return;
    }

    // Number of commas before the cursor in the old string
    let oldCommas = (oldVal.slice(0, selectionStart).match(/,/g) || []).length;
    
    // We want the cursor to stay after the same number of non-comma characters.
    let targetNonCommas = selectionStart - oldCommas;
    
    let newPos = 0;
    let nonCommaCount = 0;
    while (newPos < newVal.length && nonCommaCount < targetNonCommas) {
        if (newVal[newPos] !== ',') {
            nonCommaCount++;
        }
        newPos++;
    }
    
    try { 
        input.setSelectionRange(newPos, newPos); 
    } catch (e) { 
        /* Ignore */ 
    }
}

function formatRateInputBlur(input) {
    if (!input) return;
    let val = input.value.trim();
    if (val === '') return;

    if (!isNaN(parseFloat(val))) {
        if (!val.includes('.')) {
            input.value = val + ".00";
        } else if (val.endsWith('.')) {
            input.value = val + "00";
        } else if (val.split('.')[1].length === 1) {
            input.value = val + "0";
        }
    }
}

function validatePeriodInput(input) {
    if (!input) return;
    // v2.9.16 (#5): keep a '.' the user typed instead of deleting it —
    // "12.5" must not silently become 125. A fractional period is
    // rejected by validateInput with a visible error.
    let val = input.value.replace(/٬/g, '').replace(/٫/g, '.').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[^0-9.]/g, '');
    const parts = val.split('.');
    if (parts.length > 2) val = parts[0] + '.' + parts.slice(1).join('');
    input.value = val;
}

function validateRateInput(input) {
    if (!input) return;
    let val = input.value.replace(/٬/g, '').replace(/٫/g, '.').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[^0-9.]/g, '');
    const parts = val.split('.');
    if (parts.length > 2) val = parts[0] + '.' + parts.slice(1).join('');
    val = val.replace(/^0+(?=\d)/, '');
    if (val.startsWith('.')) {
        val = '0' + val;
    }
    input.value = val;
}

/**
 * v2.9.28 (§8a): one percent-cap binding for the TD rate, admin-fees and
 * stamp-rate fields. Invalid = value > 100 or value < 0 (NaN/empty is
 * valid — emptiness is handled by validateInput elsewhere). Invalid shows
 * error-state on the group + aria-invalid; the message goes to the
 * dedicated error element (TD rate, when it exists) or to the input's
 * title (admin fees / stamp rate). getLang is evaluated at event time so
 * the message follows the current language.
 */
function bindPercentCap(input, opts = {}) {
    if (!input) return;
    const group = opts.group || input.parentElement;
    const errorEl = opts.errorEl || null;
    const errorId = opts.errorId || null;
    const useTitle = !!opts.useTitle;
    const getLang = typeof opts.getLang === 'function' ? opts.getLang : () => 'en';
    input.addEventListener('input', () => {
        validateRateInput(input);
        const val = parseFloat(input.value);
        const tooHigh = !isNaN(val) && val > 100;
        const tooLow = !isNaN(val) && val < 0;
        if (tooHigh || tooLow) {
            if (group) group.classList.add('error-state');
            input.setAttribute('aria-invalid', 'true');
            const msg = t(getLang(), tooHigh ? 'maxRate' : 'minRate');
            if (useTitle) {
                input.title = msg;
            } else if (errorEl) {
                errorEl.classList.remove('hidden');
                if (errorId) input.setAttribute('aria-describedby', errorId);
            }
        } else {
            if (group) group.classList.remove('error-state');
            input.removeAttribute('aria-invalid');
            input.removeAttribute('aria-describedby');
            if (useTitle) input.title = '';
            else if (errorEl) errorEl.classList.add('hidden');
        }
    });
    input.addEventListener('blur', () => { formatRateInputBlur(input); });
}

/* ================= DATE INPUT ================= */
/* All date primitives live in js/date-utils.js (audit F12, v2.9.25).
 * Do NOT add date-related functions here — edit date-utils.js instead. */

/**
 * Updates input field states based on active calculation target
 * @param {Object} inputGroups - DOM elements for input groups
 * @param {Object} inputs - Input field elements
 * @param {Object} errors - Error label elements
 * @param {string} activeKey - Currently active calculation key
 * @param {string} lang - Current language code
 */
function updateInputState(inputGroups, inputs, errors, activeKey, lang) {
    // v2.9.19 (F4): the reconciliation that used to live here is gone.
    // setActiveKey() in app.js is now the single owner of the target —
    // it sets the state AND the radio before calling this, so the two
    // can never diverge. This function just renders the given key.
    Object.keys(inputGroups).forEach(key => {
        if (!inputGroups[key]) return;

        inputGroups[key].classList.remove('error-state');
        if (errors[key]) errors[key].classList.add('hidden');

        // v2.9.50 (F4): the radios are owned by setActiveKey() in app.js —
        // it checks the radio BEFORE calling this, and it is the only
        // caller, so the render sync that used to live here (setting
        // .checked on every radio) was a second writer of the same state
        // and is gone. This function just renders the given key.
        if (key === activeKey) {
            inputGroups[key].classList.add('active-target');
            if (inputs[key]) {
                inputs[key].readOnly = true;
                // Round 14 (#1): no "Result" text inside the target
                // field — a single space keeps :placeholder-shown
                // tracking for the floating label.
                inputs[key].placeholder = ' ';
            }
        } else {
            inputGroups[key].classList.remove('active-target');
            if (inputs[key]) {
                inputs[key].readOnly = false;
                inputs[key].placeholder = t(lang, 'inputPlaceholder');
            }
        }

        // "Calculated" badge on the target field's label
        const badge = inputGroups[key].parentElement
            ? inputGroups[key].parentElement.querySelector(`[data-badge-for="${key}"]`)
            : null;
        if (badge) badge.classList.toggle('hidden', key !== activeKey);
    });

    // v2.9.11: the pill highlight comes from :has(input:checked) alone —
    // the radio is the single source of truth, so a second highlight
    // class (.is-selected) can never disagree with it and light a
    // second pill.
}
/**
 * Automatically adjusts the font size of an input element so that its text
 * (or placeholder if value is empty) fits inside its available width.
 * Maintains an accessible minimum font size floor (default 10.5px).
 *
 * @param {HTMLInputElement} input - The input element to adjust.
 * @param {number} [maxFontSize=13] - Maximum font size in px.
 * @param {number} [minFontSize=10.5] - Minimum font size floor in px.
 */
// v2.9.22 (Stage 7): one pair of auto-fit constants. The JSDoc said
// 10.5px, the code default said 10, and the event listener said 10.5 —
// three sources that had already drifted. 10.5 is the canonical floor
// (JSDoc + listener agree).
const AUTOFIT_MIN = 10.5, AUTOFIT_MAX = 13;

function autoFitInputText(input, maxFontSize = null, minFontSize = null) {
    if (!input || !(input instanceof HTMLElement)) return;

    const max = maxFontSize !== null ? maxFontSize : (parseFloat(input.dataset?.autofitMax) || AUTOFIT_MAX);
    const min = minFontSize !== null ? minFontSize : (parseFloat(input.dataset?.autofitMin) || AUTOFIT_MIN);

    const text = input.value || input.placeholder || '';
    if (!text) {
        const defaultSizeStr = `${max}px`;
        if (input.style.fontSize !== defaultSizeStr) {
            input.style.fontSize = defaultSizeStr;
        }
        return;
    }

    // Calculate available horizontal space inside the input
    const style = window.getComputedStyle(input);
    const pl = parseFloat(style.paddingLeft) || 0;
    const pr = parseFloat(style.paddingRight) || 0;
    const availWidth = input.clientWidth - pl - pr;

    if (availWidth <= 0) return;

    if (!autoFitInputText._ctx) {
        const canvas = document.createElement('canvas');
        autoFitInputText._ctx = canvas.getContext('2d');
    }

    const ctx = autoFitInputText._ctx;
    const fontFamily = style.fontFamily || 'Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    const fontWeight = style.fontWeight || '400';
    ctx.font = `${fontWeight} ${max}px ${fontFamily}`;

    const textWidth = ctx.measureText(text).width;
    const targetSize = (textWidth > availWidth)
        ? Math.max(min, Math.floor(max * (availWidth / textWidth) * 10) / 10)
        : max;
    const targetSizeStr = `${targetSize}px`;
    if (input.style.fontSize !== targetSizeStr) {
        input.style.fontSize = targetSizeStr;
    }
}

/**
 * Auto-fits all elements marked with .autofit-input or [data-autofit="true"].
 * @param {HTMLElement|Document} [scope=document]
 */
function autoFitAllInputs(scope = document) {
    if (!scope || typeof scope.querySelectorAll !== 'function') return;
    const inputs = scope.querySelectorAll('.autofit-input, [data-autofit="true"]');
    inputs.forEach(inp => {
        const max = parseFloat(inp.dataset.autofitMax) || 13;
        const min = parseFloat(inp.dataset.autofitMin) || 10;
        autoFitInputText(inp, max, min);
    });
}

// Event delegation for live typing in any autofit input
if (typeof document !== 'undefined') {
    document.addEventListener('input', (e) => {
        if (e.target && (e.target.classList.contains('autofit-input') || e.target.getAttribute('data-autofit') === 'true')) {
            const max = parseFloat(e.target.dataset.autofitMax) || AUTOFIT_MAX;
            const min = parseFloat(e.target.dataset.autofitMin) || AUTOFIT_MIN;
            autoFitInputText(e.target, max, min);
        }
    }, { passive: true });
}

// Debounced viewport resize listener for auto-fitting inputs
if (typeof window !== 'undefined') {
    window.addEventListener('resize', () => {
        if (window._autofitResizeTimer) cancelAnimationFrame(window._autofitResizeTimer);
        window._autofitResizeTimer = requestAnimationFrame(() => {
            autoFitAllInputs();
        });
    }, { passive: true });
}


    // Public API exposure
    window.formatCurrencyInput = formatCurrencyInput;
    window.formatRateInputBlur = formatRateInputBlur;
    window.validatePeriodInput = validatePeriodInput;
    window.validateRateInput = validateRateInput;
    window.updateInputState = updateInputState;
    window.autoFitInputText = autoFitInputText;
    window.autoFitAllInputs = autoFitAllInputs;
    window.bindPercentCap = bindPercentCap;

})();
