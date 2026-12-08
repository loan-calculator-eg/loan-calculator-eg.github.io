// js/dateinput.js - Date Input Logic (Windows Calculator Style)
// PROTECTED: Do NOT modify unless explicitly requested.
// Extracted from ui.js for isolation — all date input behavior lives here.

/* ================= DATE INPUT - WINDOWS CALCULATOR STYLE ================= */
/* Key behaviors:
 * 1. Slashes are static and cannot be removed (format always DD/MM/YYYY)
 * 2. Click on segment highlights it; typing replaces entire segment
 * 3. DD/MM auto-advance to next segment when 2 digits filled
 * 4. Arrow left/right add leading zero if needed, then move to adjacent segment
 * 5. Backspace clears current segment first, then moves to previous
 */

/* Date primitives (validation, ISO/display format, segments) live in
 * js/date-utils.js (audit F12, v2.9.25). This file keeps only the
 * date-input widget: the handleDate* handlers + initDateInput. */

/* --- Segment Navigation with Leading Zero --- */

/**
 * Navigate between date segments with arrow keys
 * Adds leading zero to current segment before moving
 */
function handleDateLateralArrow(e, input) {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return false;

    const cursor = input.selectionStart;
    const currentSeg = dateGetSegmentByCursor(cursor, input.value);
    const segments = dateParseSegments(input.value);

    // Pad current segment with leading zero if it has 1 digit (DD/MM only)
    let needsUpdate = false;
    if (currentSeg.type === 'day' && segments.day.length === 1) {
        segments.day = datePadSegment(segments.day, 2);
        needsUpdate = true;
    } else if (currentSeg.type === 'month' && segments.month.length === 1) {
        segments.month = datePadSegment(segments.month, 2);
        needsUpdate = true;
    }

    // Determine target segment index — resolved AFTER rebuild so offsets are always fresh.
    // Previously newSeg was computed from the OLD value then applied to the NEW value;
    // when padding added a digit ("5" → "05") all slash positions shifted by +1,
    // making the stored start/end land one char off the digit.
    let newSegIndex = null;
    if (e.key === 'ArrowRight') {
        if (currentSeg.type === 'day') newSegIndex = 1;
        else if (currentSeg.type === 'month') newSegIndex = 2;
    } else {
        if (currentSeg.type === 'year') newSegIndex = 1;
        else if (currentSeg.type === 'month') newSegIndex = 0;
    }

    if (newSegIndex !== null || needsUpdate) {
        e.preventDefault();

        // Rebuild first — padding may change slash positions
        if (needsUpdate) {
            input.value = dateBuildValue(segments.day, segments.month, segments.year, true);
        }

        if (newSegIndex !== null) {
            // Resolve newSeg NOW, after the value has been updated
            const newSeg = dateGetSegmentByIndex(newSegIndex, input.value);
            input.setSelectionRange(newSeg.start, newSeg.end);
        } else {
            // Padding only, no navigation — re-select same segment with fresh offsets
            const currentIdx = currentSeg.type === 'year' ? 2 : (currentSeg.type === 'month' ? 1 : 0);
            const refSeg = dateGetSegmentByIndex(currentIdx, input.value);
            input.setSelectionRange(refSeg.start, refSeg.end);
        }
        return true;
    }

    return false;
}

/* --- Backspace Handler --- */

/**
 * Handle backspace: 
 * - Clear entire current segment
 * - Move to previous segment (if available)
 * Windows Calculator style: backspace always clears whole segment
 */
function handleDateBackspace(e, input) {
    if (e.key !== 'Backspace') return false;

    e.preventDefault();

    const cursor = input.selectionStart;
    const currentSeg = dateGetSegmentByCursor(cursor, input.value);
    const segments = dateParseSegments(input.value);

    // Get current segment content
    let segContent = '';
    if (currentSeg.type === 'day') segContent = segments.day;
    else if (currentSeg.type === 'month') segContent = segments.month;
    else segContent = segments.year;

    // First Backspace: clear the segment, but STAY on it.
    // (Second Backspace on an already-empty segment moves to previous.)
    if (segContent.length > 0) {
        if (currentSeg.type === 'day') segments.day = '';
        else if (currentSeg.type === 'month') segments.month = '';
        else segments.year = '';

        input.value = dateBuildValue(segments.day, segments.month, segments.year, true);

        // Re-select the same (now-empty) segment — do NOT jump back
        const currentIdx = currentSeg.type === 'year' ? 2 : (currentSeg.type === 'month' ? 1 : 0);
        const refSeg = dateGetSegmentByIndex(currentIdx, input.value);
        input.setSelectionRange(refSeg.start, refSeg.end);
        return true;
    }

    // Segment is already empty — move to previous segment
    let prevSeg = null;
    if (currentSeg.type === 'year') prevSeg = dateGetSegmentByIndex(1, input.value);
    else if (currentSeg.type === 'month') prevSeg = dateGetSegmentByIndex(0, input.value);

    if (prevSeg) {
        input.setSelectionRange(prevSeg.start, prevSeg.end);
    }
    return true;
}

/* --- Digit Input Handler --- */

/**
 * Handle digit input with segment replacement behavior
 */
function handleDateDigitInput(e, input, nativeInput, errorCallback) {
    // Only handle digit keys
    if (!/^\d$/.test(e.key)) return false;

    e.preventDefault();

    const cursor = input.selectionStart;
    const selEnd = input.selectionEnd;
    const currentSeg = dateGetSegmentByCursor(cursor, input.value);
    const segments = dateParseSegments(input.value);

    // Get current segment content
    let segContent = '';
    if (currentSeg.type === 'day') segContent = segments.day;
    else if (currentSeg.type === 'month') segContent = segments.month;
    else segContent = segments.year;

    // Determine if segment is fully selected (replace mode)
    const isFullySelected = (cursor === currentSeg.start && selEnd === currentSeg.end);
    const isAtSegmentEnd = (segContent.length >= currentSeg.maxLen);

    let newContent;
    if (isFullySelected || isAtSegmentEnd) {
        // Replace entire segment with new digit
        newContent = e.key;
    } else {
        // Append to segment (up to max length)
        newContent = (segContent + e.key).slice(0, currentSeg.maxLen);
    }

    // Update segment
    if (currentSeg.type === 'day') segments.day = newContent;
    else if (currentSeg.type === 'month') segments.month = newContent;
    else segments.year = newContent;

    input.value = dateBuildValue(segments.day, segments.month, segments.year, true);

    // Auto-advance logic
    const shouldAdvance = (currentSeg.type === 'day' && segments.day.length === 2) ||
        (currentSeg.type === 'month' && segments.month.length === 2);

    if (shouldAdvance) {
        // Move to next segment and select it
        let nextSeg = null;
        if (currentSeg.type === 'day') nextSeg = dateGetSegmentByIndex(1, input.value);
        else if (currentSeg.type === 'month') nextSeg = dateGetSegmentByIndex(2, input.value);

        if (nextSeg) {
            requestAnimationFrame(() => {
                input.setSelectionRange(nextSeg.start, nextSeg.end);
            });
        }
    } else {
        // Position cursor after the entered digit
        const newCursor = currentSeg.start + newContent.length;
        requestAnimationFrame(() => {
            input.setSelectionRange(newCursor, newCursor);
        });
    }

    // Validate if complete
    validateDateInputAndSync(input, nativeInput, errorCallback, true);

    return true;
}

/* --- Validation & Sync --- */

// v2.9.50 (F6): validity is AppState state (AppState.dateValid, keyed by
// input id), not a DOM expando on the input — written through the
// LoanCalcApp seam, like the other cross-file calls (menus.js precedent:
// dereferenced at call time, when app.js has always loaded).
function setDateValidity(input, valid) {
    if (input && input.id) window.LoanCalcApp.setDateValid(input.id, valid);
}

function validateDateInputAndSync(input, nativeInput, errorCallback, silent = false) {
    const segments = dateParseSegments(input.value);

    // Check if all segments are complete
    if (segments.day.length !== 2 || segments.month.length !== 2 || segments.year.length !== 4) {
        input.classList.remove('text-red-500');
        setDateValidity(input, true);
        return false;
    }

    const d = Number.parseInt(segments.day, 10);
    const m = Number.parseInt(segments.month, 10);
    const y = Number.parseInt(segments.year, 10);

    const lang = document.documentElement.lang || 'en';

    if (!d || !m || !y || y < 1000) {
        input.classList.add('text-red-500');
        setDateValidity(input, false);
        if (errorCallback && !silent) errorCallback(t(lang, 'errorInvalidDate'));
        return false;
    }

    if (!dateIsValid(d, m, y)) {
        input.classList.add('text-red-500');
        setDateValidity(input, false);
        if (errorCallback && !silent) errorCallback(t(lang, 'errorDateDoesNotExist'));
        return false;
    }

    const iso = dateToISO(d, m, y);

    if (!dateIsWithinRange(iso)) {
        input.classList.add('text-red-500');
        setDateValidity(input, false);
        if (errorCallback && !silent) errorCallback(t(lang, 'errorDateOutOfRange'));
        return false;
    }

    // Also respect the input-specific min/max (e.g. first installment >= booking date)
    if (nativeInput.min && iso < nativeInput.min) {
        input.classList.add('text-red-500');
        setDateValidity(input, false);
        const errKey = nativeInput.dataset.minErrorKey || 'errorFirstInstBeforeBooking';
        if (errorCallback && !silent) errorCallback(t(lang, errKey));
        return false;
    }
    if (nativeInput.max && iso > nativeInput.max) {
        input.classList.add('text-red-500');
        setDateValidity(input, false);
        const errKey = nativeInput.dataset.maxErrorKey || 'errorDateOutOfRange';
        if (errorCallback && !silent) errorCallback(t(lang, errKey));
        return false;
    }

    // Valid! Sync to native input
    input.classList.remove('text-red-500');
    setDateValidity(input, true);
    input.dataset.iso = iso;
    nativeInput.value = iso;
    nativeInput.dispatchEvent(new Event('change'));
    return true;
}

/* --- Arrow Key Increment (Up/Down) --- */

function handleDateArrowKey(e, input, nativeInput) {
    if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return false;

    let iso = input.dataset.iso;

    if (!iso) {
        const segments = dateParseSegments(input.value);
        if (segments.day.length === 2 && segments.month.length === 2 && segments.year.length === 4) {
            const d = Number.parseInt(segments.day, 10);
            const m = Number.parseInt(segments.month, 10);
            const y = Number.parseInt(segments.year, 10);
            if (dateIsValid(d, m, y)) {
                iso = dateToISO(d, m, y);
                input.dataset.iso = iso;
                nativeInput.value = iso;
            }
        }
    }

    if (!iso) return false;

    e.preventDefault();

    const delta = e.key === 'ArrowUp' ? 1 : -1;
    const cursor = input.selectionStart;
    const seg = dateGetSegmentByCursor(cursor, input.value);

    // Parse current date from ISO string directly (avoids UTC-offset issues)
    const _parsed = parseISODate(iso);
    if (!_parsed) return false;
    const curY = _parsed.getFullYear(), curM = _parsed.getMonth() + 1, curD = _parsed.getDate();

    let newY = curY, newM = curM, newD = curD;

    if (seg.type === 'day') {
        // JS Date handles cross-month overflow correctly for day increments
        const d = new Date(curY, curM - 1, curD + delta);
        newY = d.getFullYear();
        newM = d.getMonth() + 1;
        newD = d.getDate();
    } else if (seg.type === 'month') {
        // Land on the 1st of the target month first, then clamp the day.
        // Avoids the JS Date rollover: e.g. Jan 31 + 1 month ≠ Mar 3.
        const tmp = new Date(curY, (curM - 1) + delta, 1);
        newY = tmp.getFullYear();
        newM = tmp.getMonth() + 1;
        const maxDay = new Date(newY, newM, 0).getDate(); // last day of target month
        newD = Math.min(curD, maxDay);
    } else {
        newY = curY + delta;
        // Clamp day: handles Feb 29 in leap year → non-leap year
        const maxDay = new Date(newY, newM, 0).getDate();
        newD = Math.min(curD, maxDay);
    }

    const newISO = dateToISO(newD, newM, newY);
    if (!dateIsWithinRange(newISO)) return true;
    // Respect the input-specific min/max (e.g. first installment >= booking date)
    if (nativeInput.min && newISO < nativeInput.min) return true;
    if (nativeInput.max && newISO > nativeInput.max) return true;

    input.value = dateBuildValue(
        datePadSegment(String(newD), 2),
        datePadSegment(String(newM), 2),
        String(newY),
        true
    );
    input.dataset.iso = newISO;
    nativeInput.value = newISO;
    // Fire 'change' on nativeInput so the open date picker calendar re-renders live.
    // (Typing already does this via validateDateInputAndSync; arrow keys need to match.)
    nativeInput.dispatchEvent(new Event('change'));

    // Re-derive seg from the updated value so the highlight stays on the right segment.
    // Note: the 'change' handler in initDateInput may also rebuild input.value, so we
    // read input.value *after* the dispatch to get the freshest offsets.
    const refreshedSeg = dateGetSegmentByCursor(cursor, input.value);
    input.setSelectionRange(refreshedSeg.start, refreshedSeg.end);
    return true;
}

/* --- Segment Selection Handlers --- */

function handleDateFocus(input) {
    const segments = dateParseSegments(input.value);

    // Show placeholders for empty segments
    if (!segments.day && !segments.month && !segments.year) {
        input.value = dateBuildValue('', '', '', true); // DD/MM/YYYY
        requestAnimationFrame(() => {
            const firstSeg = dateGetSegmentByIndex(0, input.value);
            input.setSelectionRange(firstSeg.start, firstSeg.end);
        });
        return;
    }

    // If value has some content, show with placeholders for empty parts
    input.value = dateBuildValue(segments.day, segments.month, segments.year, true);

    requestAnimationFrame(() => {
        const seg = dateGetSegmentByCursor(input.selectionStart || 0, input.value);
        input.setSelectionRange(seg.start, seg.end);
    });
}

function handleDateClick(input) {
    // Auto-pad incomplete segments before switching (like arrow key behavior)
    const segments = dateParseSegments(input.value);
    let needsUpdate = false;

    if (segments.day.length === 1) {
        segments.day = datePadSegment(segments.day, 2);
        needsUpdate = true;
    }
    if (segments.month.length === 1) {
        segments.month = datePadSegment(segments.month, 2);
        needsUpdate = true;
    }

    if (needsUpdate) {
        input.value = dateBuildValue(segments.day, segments.month, segments.year, true);
    }

    requestAnimationFrame(() => {
        const seg = dateGetSegmentByCursor(input.selectionStart, input.value);
        input.setSelectionRange(seg.start, seg.end);
    });
}

function handleDateDblClick(e, input) {
    e.preventDefault();
    const seg = dateGetSegmentByCursor(input.selectionStart, input.value);
    input.setSelectionRange(seg.start, seg.end);
}

/* --- Blur Handler with Auto-Padding --- */

function handleDateBlur(input, nativeInput, errorCallback) {
    const segments = dateParseSegments(input.value);

    // Auto-pad incomplete segments with leading zeros
    if (segments.day.length === 1) segments.day = datePadSegment(segments.day, 2);
    if (segments.month.length === 1) segments.month = datePadSegment(segments.month, 2);

    // Update display with placeholders for empty segments
    input.value = dateBuildValue(segments.day, segments.month, segments.year, true);
    autoFitInputText(input);

    validateDateInputAndSync(input, nativeInput, errorCallback);
}

/* --- Main Initialization Function --- */

function initDateInput(displayInput, nativeInput) {
    if (!displayInput || !nativeInput) return;

    // Only set min/max from global config if the caller hasn't already set
    // picker-specific constraints (e.g. first installment must be after grant date).
    if (!nativeInput.min) nativeInput.min = DATE_MIN_ISO;
    if (!nativeInput.max) nativeInput.max = DATE_MAX_ISO;

    let isComposing = false;

    displayInput.addEventListener('compositionstart', () => {
        isComposing = true;
    });

    displayInput.addEventListener('compositionend', () => {
        isComposing = false;
    });

    // Keydown: handle all special keys and digit input
    displayInput.addEventListener('keydown', (e) => {
        if (isComposing) return;

        // Enter key
        if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            handleDateBlur(displayInput, nativeInput, (msg) => showToast(msg, 'error'));
            displayInput.blur();
            return;
        }

        // Tab: pad current segment before leaving
        if (e.key === 'Tab') {
            const cursor = displayInput.selectionStart;
            const currentSeg = dateGetSegmentByCursor(cursor, displayInput.value);
            const segments = dateParseSegments(displayInput.value);

            if (currentSeg.type === 'day' && segments.day.length === 1) {
                segments.day = datePadSegment(segments.day, 2);
                displayInput.value = dateBuildValue(segments.day, segments.month, segments.year);
            } else if (currentSeg.type === 'month' && segments.month.length === 1) {
                segments.month = datePadSegment(segments.month, 2);
                displayInput.value = dateBuildValue(segments.day, segments.month, segments.year);
            }
            return; // Let default tab behavior continue
        }

        // Backspace
        if (handleDateBackspace(e, displayInput)) {
            validateDateInputAndSync(displayInput, nativeInput, null, true);
            return;
        }

        // Left/Right arrows (with leading zero padding)
        if (handleDateLateralArrow(e, displayInput)) {
            return;
        }

        // Up/Down arrows (increment/decrement)
        if (handleDateArrowKey(e, displayInput, nativeInput)) {
            return;
        }

        // Digit input
        if (handleDateDigitInput(e, displayInput, nativeInput, (msg) => showToast(msg, 'error'))) {
            return;
        }

        // Block all other keys except navigation
        if (!['Home', 'End', 'Delete'].includes(e.key) && !e.ctrlKey && !e.metaKey) {
            e.preventDefault();
        }
    });

    // Prevent ALL default input behaviour — everything is handled in keydown.
    // Blocking deleteContentBackward here prevents the browser from also deleting
    // a character after our keydown handler already did so (double-processing).
    displayInput.addEventListener('beforeinput', (e) => {
        if (isComposing) return;
        e.preventDefault();
    });

    // Blur validation with auto-padding
    displayInput.addEventListener('blur', () => {
        handleDateBlur(displayInput, nativeInput, (msg) => showToast(msg, 'error'));
    });

    // Focus: select appropriate segment
    displayInput.addEventListener('focus', () => handleDateFocus(displayInput));

    // Click: select clicked segment
    displayInput.addEventListener('click', () => handleDateClick(displayInput));

    // Double-click: select segment
    displayInput.addEventListener('dblclick', (e) => handleDateDblClick(e, displayInput));

    // Native picker sync
    nativeInput.addEventListener('change', () => {
        if (!nativeInput.value) {
            displayInput.value = '';
            displayInput.dataset.iso = '';
            autoFitInputText(displayInput);
            return;
        }

        // v2.9.24 (F13): dateBuildValue is plain now — no LRM in the value.
        const _parsed = parseISODate(nativeInput.value);
        if (_parsed) displayInput.value = formatDisplayDate(_parsed);
        displayInput.dataset.iso = nativeInput.value;
        displayInput.classList.remove('text-red-500');
        autoFitInputText(displayInput);
    });

    autoFitInputText(displayInput);
}

