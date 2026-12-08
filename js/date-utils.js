/**
 * js/date-utils.js — One shared date module (audit F12, v2.9.25).
 *
 * Every date parse/format/validate/clamp primitive in the app lives here.
 * Top-level (NOT an IIFE) so all functions are window globals, exactly
 * like logic.js / dateinput.js. Loads between version.js and logic.js
 * (index.html), because logic.js calls dateNum / addMonthsClamped /
 * getNextQuarterlyDate.
 *
 * Conventions:
 * - ISO means local YYYY-MM-DD. Never construct a Date from an ISO
 *   *string* (new Date('2026-01-05') parses as UTC midnight and shifts a
 *   day west of UTC); parsers always use new Date(y, m-1, d).
 * - Display means DD/MM/YYYY, plain (no LRM since v2.9.24 F13).
 * - Strict parsers return null for rollover/garbage (never an Invalid
 *   Date object, never a rolled-over date).
 */

// --- Constants (were DATE_CONFIG in dateinput.js) ---
const DATE_MIN_ISO = '2000-01-01';
const DATE_MAX_ISO = '2099-12-31';

// --- Validation (moved verbatim from dateinput.js) ---

/**
 * Validate date with 1-based month (1 = January).
 * Prevents JavaScript Date rollover bugs.
 */
function dateIsValid(d, m, y) {
    const date = new Date(y, m - 1, d);
    return (
        date.getFullYear() === y &&
        date.getMonth() === m - 1 &&
        date.getDate() === d
    );
}

/**
 * Validate date with 0-based month (0 = January).
 * Prevents JavaScript Date rollover bugs.
 */
function dateIsValidZeroBased(year, month, day) {
    return dateIsValid(day, month + 1, year);
}

// --- ISO (YYYY-MM-DD), local, never UTC ---

/**
 * Components (1-based month) -> 'YYYY-MM-DD'. No validation, just pads.
 * Canonical name; dateToISO is kept as an alias for existing callers.
 */
function isoFromParts(y, m, d) {
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
function dateToISO(d, m, y) {
    return isoFromParts(y, m, d);
}

/**
 * Date -> 'YYYY-MM-DD' (local components, never toISOString()).
 * Invalid / null -> ''.
 */
function formatISODate(date) {
    if (!date || isNaN(date.getTime())) return '';
    return isoFromParts(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

/**
 * Strict ISO parser: 'YYYY-MM-DD' -> Date | null.
 * Rollover ('2026-02-31'), out-of-range months and garbage return null.
 * (The old _esParseDate / _ssParseNativeDate rolled over or returned an
 * Invalid Date object — both are bugs this fixes.)
 */
function parseISODate(str) {
    if (!str || typeof str !== 'string') return null;
    const s = str.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
    const y = parseInt(s.slice(0, 4), 10);
    const m = parseInt(s.slice(5, 7), 10);
    const d = parseInt(s.slice(8, 10), 10);
    if (!dateIsValid(d, m, y)) return null;
    return new Date(y, m - 1, d);
}

/**
 * Lexicographic ISO compare: -1 / 0 / 1. Valid 'YYYY-MM-DD' strings sort
 * chronologically, so this is identical to the old `new Date(a) - new Date(b)`
 * for all valid inputs — without the UTC-parse trap, and deterministic
 * (not NaN) for garbage.
 */
function compareISO(a, b) {
    if (a < b) return -1;
    if (a > b) return 1;
    return 0;
}
function dateCompareISO(a, b) {
    return compareISO(a, b);
}

function dateIsWithinRange(iso) {
    if (dateCompareISO(iso, DATE_MIN_ISO) < 0) return false;
    if (dateCompareISO(iso, DATE_MAX_ISO) > 0) return false;
    return true;
}

// --- Display (DD/MM/YYYY), plain since v2.9.24 (F13) ---

/**
 * Date -> 'DD/MM/YYYY'. Invalid / null -> ''.
 * Replaces logic.js getFormattedDate, app.js formatDate and datepicker.js
 * formatDDMMYYYY (all three had the same body).
 */
function formatDisplayDate(date) {
    if (!date || isNaN(date.getTime())) return '';
    const d = date.getDate().toString().padStart(2, '0');
    const m = (date.getMonth() + 1).toString().padStart(2, '0');
    const y = date.getFullYear();
    return `${d}/${m}/${y}`;
}

/**
 * Strict display parser: 'DD/MM/YYYY' -> Date | null.
 * Accepts 1-2 digit day/month (the old parseDDMMYYYYStrict did too);
 * year must be 1000-9999. Strips a stray LRM defensively — no producer
 * emits one any more (F13), but a pasted value could still carry one.
 */
function parseDisplayDate(str) {
    if (!str || typeof str !== 'string') return null;
    const clean = str.replace(/\u200E/g, '');
    const parts = clean.split('/');
    if (parts.length !== 3) return null;
    const d = Number.parseInt(parts[0], 10);
    const m = Number.parseInt(parts[1], 10) - 1;
    const y = Number.parseInt(parts[2], 10);
    if (Number.isNaN(d) || Number.isNaN(m) || Number.isNaN(y)) return null;
    if (y < 1000 || y > 9999) return null;
    if (!dateIsValidZeroBased(y, m, d)) return null;
    return new Date(y, m, d);
}

/**
 * Date -> 'DD/MM/YYYY HH:mm' (export footer). Invalid / null -> ''.
 */
function formatDateTime(date) {
    if (!date || isNaN(date.getTime())) return '';
    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');
    return `${formatDisplayDate(date)} ${hh}:${mm}`;
}

// --- Segments (moved verbatim from dateinput.js; plain since F13) ---

/**
 * Helper to parse slash positions from date string
 */
function dateFindSlashes(value) {
    if (!value) return null;
    const slash1 = value.indexOf('/');
    if (slash1 === -1) return null;
    const slash2 = value.lastIndexOf('/');
    return { slash1, slash2 };
}

/**
 * Get segment info by cursor position.
 * Offsets come from the slash positions only (plain values since F13;
 * this also handles the Arabic placeholder 'يوم/شهر/سنة' correctly).
 */
function dateGetSegmentByCursor(pos, value) {
    const slashes = dateFindSlashes(value);
    if (!slashes) return { start: 0, end: !value ? 0 : value.length, type: 'day', maxLen: 2 };

    const { slash1, slash2 } = slashes;

    if (pos <= slash1) {
        return { start: 0, end: slash1, type: 'day', maxLen: 2 };
    }
    if (pos <= slash2) {
        return { start: slash1 + 1, end: slash2, type: 'month', maxLen: 2 };
    }
    return { start: slash2 + 1, end: value.length, type: 'year', maxLen: 4 };
}

/**
 * Get segment by position index (0=day, 1=month, 2=year)
 */
function dateGetSegmentByIndex(index, value) {
    const slashes = dateFindSlashes(value);
    if (!slashes) return { start: 0, end: !value ? 0 : value.length, type: 'day', maxLen: 2 };

    const { slash1, slash2 } = slashes;

    if (index === 0) return { start: 0, end: slash1, type: 'day', maxLen: 2 };
    if (index === 1) return { start: slash1 + 1, end: slash2, type: 'month', maxLen: 2 };
    return { start: slash2 + 1, end: value.length, type: 'year', maxLen: 4 };
}

/**
 * Parse segments from display value.
 * Strips placeholder text (localized) treating them as empty.
 */
function dateParseSegments(value) {
    const parts = value.split('/');
    let day = (parts[0] || '').replace(/\D/g, '');
    let month = (parts[1] || '').replace(/\D/g, '');
    let year = (parts[2] || '').replace(/\D/g, '');

    return { day, month, year };
}

/**
 * Build display value from segments (static slashes).
 * Uses placeholder text for empty segments: localized IDs.
 * Plain since v2.9.24 (F13) — direction is a CSS concern, not the value.
 * The placeholder branch guards t() and document: the logic-test VM has
 * neither.
 */
function dateBuildValue(day, month, year, usePlaceholders = false) {
    if (usePlaceholders) {
        const hasDoc = typeof document !== 'undefined' && document.documentElement;
        const lang = hasDoc ? (document.documentElement.lang || 'en') : 'en';
        const tr = t;
        const displayDay = day || tr(lang, 'datePlaceholderDay');
        const displayMonth = month || tr(lang, 'datePlaceholderMonth');
        const displayYear = year || tr(lang, 'datePlaceholderYear');
        return `${displayDay}/${displayMonth}/${displayYear}`;
    }
    return `${day}/${month}/${year}`;
}

/**
 * Pad segment with leading zeros
 */
function datePadSegment(value, maxLen) {
    if (!value) return '';
    return String(value).padStart(maxLen, '0');
}

// --- Numeric key / comparison ---

// v2.9.22 (Stage 7): one yyyymmdd numeric date key (was computed inline
// in two places). Numeric comparison avoids timezone edge cases.
function dateNum(d) {
    return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

// --- Month arithmetic (moved verbatim from logic.js) ---

/**
 * Next quarterly installment date: the 5th of the 4th month after booking
 * (v2.9.17 #16 rule — NOT Mar/Jun/Sep/Dec quarter months).
 *
 * @param {Date} bookingDate
 * @returns {Date} Next quarterly installment date
 */
function getNextQuarterlyDate(bookingDate) {
    const day = 5; // fixed day
    return new Date(bookingDate.getFullYear(), bookingDate.getMonth() + 4, day);
}

/**
 * Helper to add N calendar months to a base date, clamping the day to the last valid
 * day of the target month (e.g. Jan 31 + 1 month -> Feb 28/29, Mar 31 + 1 month -> Apr 30).
 * Prevents native JS rollover bugs (e.g. Jan 31 -> Feb 31 -> Mar 3).
 *
 * @param {Date} baseDate
 * @param {number} monthsToAdd
 * @returns {Date}
 */
function addMonthsClamped(baseDate, monthsToAdd) {
    if (!baseDate) return new Date();
    const year = baseDate.getFullYear();
    const targetMonth = baseDate.getMonth() + monthsToAdd;
    const targetDay = baseDate.getDate();
    // Day 0 of next month is the last day of targetMonth
    const lastDayInTargetMonth = new Date(year, targetMonth + 1, 0).getDate();
    return new Date(year, targetMonth, Math.min(targetDay, lastDayInTargetMonth));
}

// --- First-installment rule (the FIELD-DEFAULT rule only) ---

/**
 * First-installment date for the *field default* (what the first-installment
 * input is seeded with): 5th of the 2nd month after booking (monthly) /
 * 5th of the 4th month (quarterly, via getNextQuarterlyDate).
 *
 * This is NOT the schedule rule: the non-advanced schedule starts one
 * month after booking on the same day-of-month (addMonthsClamped(booking, 1)).
 * Do not merge the two — see app.js's comment at the schedule site.
 */
function getFirstInstallmentDate(bookingDate, freq = 1) {
    if (freq === 3) return getNextQuarterlyDate(bookingDate);
    return new Date(bookingDate.getFullYear(), bookingDate.getMonth() + 2, 5);
}

// --- Constraints ---

/**
 * Normalize a constraint value (Date or 'DD/MM/YYYY' string) to a
 * local-midnight Date, or null. (Moved from datepicker.js.)
 */
function normalizeConstraint(value) {
    if (!value) return null;
    if (value instanceof Date) {
        if (isNaN(value.getTime())) return null;
        return new Date(value.getFullYear(), value.getMonth(), value.getDate());
    }
    if (typeof value === 'string') {
        return parseDisplayDate(value);
    }
    return null;
}

/**
 * Canonical name for datepicker's isValidDate (0-based month).
 * Delegates to dateIsValidZeroBased.
 */
function isValidDateParts(year, month, day) {
    return dateIsValidZeroBased(year, month, day);
}

// --- Field seeding ---

/**
 * Seed a date field pair: native input gets the ISO value, the display
 * input gets the plain DD/MM/YYYY value (via dateBuildValue), dataset.iso
 * is set, and autofit runs if present. (Consolidates _ssSeedCdDateField
 * and the hand-rolled seed blocks.)
 */
function seedDateField(dateObj, nativeEl, displayEl) {
    if (!dateObj || isNaN(dateObj.getTime())) return;
    const iso = formatISODate(dateObj);
    if (nativeEl) nativeEl.value = iso;
    if (displayEl) {
        const d = String(dateObj.getDate()).padStart(2, '0');
        const m = String(dateObj.getMonth() + 1).padStart(2, '0');
        const y = String(dateObj.getFullYear());
        displayEl.value = dateBuildValue(d, m, y, false);
        displayEl.dataset.iso = iso;
        displayEl.classList.remove('text-red-500');
        autoFitInputText(displayEl);
    }
}
