// js/datepicker-desktop.js — Desktop calendar shell (split from js/datepicker.js,
// #8 Phase 4, v2.9.46). Owns the desktop calendar modal: creation, painting,
// listeners (incl. the Tab trap), open/close. The mobile picker, the openers
// (openDatePicker / openMobileHybridPicker / closePicker), GridController and
// the shared picker state stay in js/datepicker.js.
//
// Seam: this file reads everything it needs from datepicker.js through
// window.DatePickerDesktopContext (see the exposures block at the end of
// js/datepicker.js) — GridController by reference, the shared helpers by
// name, and the shared mutable state (selectedDate, currentLang, minDate,
// maxDate, onConfirmCallback, isPickerOpen, launcherElement) via the
// `state` accessors. The desktop shell never touches that state directly:
// in the moved code every bare state reference became `state.<name>`.
// Bare globals from earlier scripts (formatISODate, formatDisplayDate,
// parseISODate, parseDisplayDate, ScrollLock, BackHandler, haptic,
// autoFitAllInputs, initDateInput) are used as-is, as in datepicker.js.

(function () {
    'use strict';

    // A missing context must throw loudly at load, not silently degrade
    // (seam rule 3 — the v2.9.32 bottom-bar lesson).
    if (!window.DatePickerDesktopContext) {
        throw new Error('DatePickerDesktop: DatePickerDesktopContext is missing — js/datepicker.js must load first.');
    }
    const {
        GridController,
        trapTabKey,
        getTranslation,
        getMonthNames,
        getDayNamesFull,
        clampDateToRange,
        isDateInRange,
        resolveLauncherElement,
        restoreFocusToLauncher,
        YEAR_RANGE,
        state,
    } = window.DatePickerDesktopContext;

    // ═══════════════════════════════════════════════════════════════════════════
    // DESKTOP CALENDAR PICKER
    // ═══════════════════════════════════════════════════════════════════════════

    let desktopModal = null;
    let desktopAbortController = null;
    // v2.9.17 (#20): the one hidden native input initDateInput is bound
    // to, reused across opens. Re-creating it per open stacked a fresh
    // set of handlers on the shared display input (N opens = N sets).
    let desktopDateTempNative = null;

    function createDesktopCalendarModal() {
        const backdrop = document.createElement('div');
        backdrop.className = 'date-picker-backdrop';
        backdrop.id = 'desktop-calendar-backdrop';

        const modal = document.createElement('div');
        modal.className = 'desktop-calendar-modal';
        modal.id = 'desktop-calendar-modal';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-labelledby', 'desktop-calendar-title');

        // Force LTR layout for consistent UX - only text is translated, not layout
        modal.setAttribute('dir', 'ltr');

        modal.innerHTML = `
            <div class="desktop-calendar-header">
                <h2 id="desktop-calendar-title">${getTranslation('selectDate')}</h2>
                <button type="button" class="desktop-calendar-close" id="desktop-calendar-close" 
                        aria-label="${getTranslation('cancelDate')}">✕</button>
            </div>
            <div class="desktop-calendar-input-row">
                <input type="search" 
                       id="desktop-calendar-input" 
                       class="desktop-calendar-input" 
                       placeholder="DD/MM/YYYY"
                       maxlength="10"
                       autocomplete="off">
                <div id="desktop-calendar-error" class="desktop-calendar-error" aria-live="polite"></div>
            </div>
            <div class="desktop-calendar-nav">
                <button type="button" id="desktop-cal-prev" class="desktop-calendar-nav-btn" 
                        aria-label="${getTranslation('prevMonth')}">◀</button>
                <div class="dcal-select-wrapper" style="position:relative;">
                    <button type="button" id="dcal-month-trigger" class="dcal-custom-trigger" aria-label="Month">
                        <span id="dcal-month-text"></span>
                        <svg class="dcal-chevron" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/>
                        </svg>
                    </button>
                    <div id="dcal-month-dropdown" class="dcal-custom-dropdown hidden"></div>
                </div>
                <div class="dcal-select-wrapper" style="position:relative;">
                    <button type="button" id="dcal-year-trigger" class="dcal-custom-trigger" aria-label="Year">
                        <span id="dcal-year-text"></span>
                        <svg class="dcal-chevron" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/>
                        </svg>
                    </button>
                    <div id="dcal-year-dropdown" class="dcal-custom-dropdown hidden"></div>
                </div>
                <button type="button" id="desktop-cal-next" class="desktop-calendar-nav-btn" 
                        aria-label="${getTranslation('nextMonth')}">▶</button>
            </div>
            <div class="desktop-calendar-weekdays" id="desktop-cal-weekdays"></div>
            <div class="desktop-calendar-grid" id="desktop-cal-grid" role="grid" tabindex="0"></div>
            <div class="desktop-calendar-footer">
                <button type="button" class="desktop-calendar-btn today" id="desktop-cal-today">
                    ${getTranslation('todayDate')}
                </button>
                <div class="desktop-calendar-footer-right">
                    <button type="button" class="desktop-calendar-btn cancel" id="desktop-cal-cancel">
                        ${getTranslation('cancelDate')}
                    </button>
                    <button type="button" class="desktop-calendar-btn confirm" id="desktop-cal-confirm">
                        ${getTranslation('confirmDate')}
                    </button>
                </div>
            </div>
        `;

        backdrop.appendChild(modal);
        document.body.appendChild(backdrop);
        return backdrop;
    }

    function renderDesktopCalendar(direction = null) {
        if (!desktopModal) return;
        paintDesktopCalendar(GridController.computeGrid(), direction);
    }

    // Desktop shell painter: weekdays + dropdowns + view-swap grid animation.
    function paintDesktopCalendar(data, direction = null) {
        const monthNames = getMonthNames(state.currentLang);

        // Weekday headers
        const weekdaysEl = document.getElementById('desktop-cal-weekdays');
        let weekdaysHTML = '';
        for (let i = 0; i < 7; i++) {
            weekdaysHTML += `<div class="desktop-calendar-weekday">${data.weekdayLabels[i]}</div>`;
        }
        weekdaysEl.innerHTML = weekdaysHTML;

        // Month dropdown
        const monthDropdown = document.getElementById('dcal-month-dropdown');
        const monthText = document.getElementById('dcal-month-text');

        let monthDropdownHTML = '';

        monthNames.forEach((name, i) => {
            const isSelected = i === data.viewMonth;
            if (isSelected && monthText) monthText.textContent = name;
            monthDropdownHTML += `<div class="dcal-dropdown-option ${isSelected ? 'selected' : ''}" data-value="${i}">${name}</div>`;
        });
        if (monthDropdown) monthDropdown.innerHTML = monthDropdownHTML;

        // Year dropdown (dynamic based on min/max)
        const yearDropdown = document.getElementById('dcal-year-dropdown');
        const yearText = document.getElementById('dcal-year-text');

        const minYear = state.minDate ? state.minDate.getFullYear() : YEAR_RANGE[0];
        const maxYear = state.maxDate ? state.maxDate.getFullYear() : YEAR_RANGE[1];

        let yearDropdownHTML = '';

        for (let y = minYear; y <= maxYear; y++) {
            const isSelected = y === data.viewYear;
            if (isSelected && yearText) yearText.textContent = y;
            yearDropdownHTML += `<div class="dcal-dropdown-option ${isSelected ? 'selected' : ''}" data-value="${y}">${y}</div>`;
        }
        if (yearDropdown) yearDropdown.innerHTML = yearDropdownHTML;

        // Calendar grid
        const gridEl = document.getElementById('desktop-cal-grid');
        const cells = data.cells;
        const dayNamesFull = getDayNamesFull(state.currentLang);

        const nextView = document.createElement('div');
        nextView.className = 'desktop-calendar-view';

        let gridHTML = '';
        cells.forEach((cell, i) => {
            const classes = ['desktop-calendar-day'];
            if (!cell.isInMonth) classes.push('outside-month');
            if (cell.isToday) classes.push('today');
            if (cell.isSelected) classes.push('selected');
            if (cell.isDisabled) classes.push('disabled');

            const isActive = data.activeDate &&
                cell.date.getTime() === data.activeDate.getTime();
            if (isActive) classes.push('active');

            // Full date label for screen readers
            const dateLabel = `${dayNamesFull[cell.date.getDay()]}, ${cell.day} ${monthNames[cell.date.getMonth()]} ${cell.date.getFullYear()}`;

            gridHTML += `<div class="${classes.join(' ')}" 
                data-date="${formatISODate(cell.date)}"
                role="gridcell"
                tabindex="${isActive ? '0' : '-1'}"
                aria-label="${dateLabel}"
                aria-selected="${cell.isSelected}"
                ${cell.isDisabled ? 'aria-disabled="true"' : ''}>
                ${cell.day}
            </div>`;
        });
        nextView.innerHTML = gridHTML;

        // Animation logic
        // #10: Cleanup any zombie views from rapid clicking
        const views = gridEl.querySelectorAll('.desktop-calendar-view');
        let currentView = null;
        if (views.length > 0) {
            // Keep the last one (most recent) as current
            currentView = views[views.length - 1];
            // Remove others immediately
            for (let i = 0; i < views.length - 1; i++) {
                views[i].remove();
            }
            // Strip animation classes from survivor to ensure clean state
            currentView.className = 'desktop-calendar-view';
        }

        // Only animate if we have a current view and a valid direction ('prev' or 'next')
        if (currentView && direction && direction !== 'none') {
            gridEl.appendChild(nextView);

            // Prepare animation classes
            nextView.classList.add(`anim-${direction}-enter`);
            currentView.classList.add(`anim-${direction}-exit`);

            // Force reflow
            void nextView.offsetWidth;

            // Trigger animation
            requestAnimationFrame(() => {
                nextView.classList.add(`anim-${direction}-enter-active`);
                currentView.classList.add(`anim-${direction}-exit-active`);
            });

            // Cleanup after animation (250ms matches CSS)
            setTimeout(() => {
                // Check if currentView is still in DOM before removing (it might have been removed by a subsequent render)
                if (currentView.isConnected) {
                    currentView.remove();
                }
                if (nextView.isConnected) {
                    nextView.classList.remove(`anim-${direction}-enter`, `anim-${direction}-enter-active`);
                }
            }, 260);
        } else {
            gridEl.innerHTML = '';
            gridEl.appendChild(nextView);
        }

        // F15: disable nav buttons at the range edges (controller navState).
        const navPrevBtn = document.getElementById('desktop-cal-prev');
        const navNextBtn = document.getElementById('desktop-cal-next');
        if (navPrevBtn && navNextBtn) {
            navPrevBtn.disabled = !data.nav.canPrev;
            navNextBtn.disabled = !data.nav.canNext;
        }
    }

    function closeDesktopCalendar(confirmed) {
        if (!desktopModal || !state.isPickerOpen) return;

        desktopModal.classList.remove('visible');
        state.isPickerOpen = false;

        setTimeout(() => {
            ScrollLock.disable();
        }, 300);

        if (desktopAbortController) {
            desktopAbortController.abort();
            desktopAbortController = null;
        }

        if (confirmed && state.onConfirmCallback && state.selectedDate) {
            const finalDate = clampDateToRange(new Date(state.selectedDate));
            state.onConfirmCallback(finalDate);
            autoFitAllInputs();
        } else if (state.onConfirmCallback) {
            state.onConfirmCallback(null);
        }

        state.onConfirmCallback = null;

        restoreFocusToLauncher();
        state.minDate = null;
        state.maxDate = null;

        BackHandler.pop('date-picker');

        haptic('light');
    }

    function attachDesktopCalendarListeners(inputField, signal) {
        desktopModal.addEventListener('click', (e) => {
            if (e.target === desktopModal) {
                closeDesktopCalendar(false);
                return;
            }

            const monthDropdown = document.getElementById('dcal-month-dropdown');
            const monthTrigger = document.getElementById('dcal-month-trigger');
            const yearDropdown = document.getElementById('dcal-year-dropdown');
            const yearTrigger = document.getElementById('dcal-year-trigger');

            const openDropdown = (dropdown, trigger) => {
                dropdown.classList.remove('hidden');
                dropdown.style.opacity = '0';
                dropdown.style.transform = 'scaleY(0.95) translateY(-4px)';
                void dropdown.offsetHeight; // force reflow
                dropdown.style.opacity = '1';
                dropdown.style.transform = 'scaleY(1) translateY(0)';
                if (trigger) trigger.querySelector('.dcal-chevron').style.transform = 'rotate(180deg)';

                // Scroll selected into view
                const selected = dropdown.querySelector('.selected');
                if (selected) setTimeout(() => selected.scrollIntoView({ block: 'center' }), 10);
            };

            const closeDropdown = (dropdown, trigger) => {
                if (!dropdown || dropdown.classList.contains('hidden')) return;
                dropdown.style.opacity = '0';
                dropdown.style.transform = 'scaleY(0.95) translateY(-4px)';
                setTimeout(() => dropdown.classList.add('hidden'), 150);
                if (trigger) trigger.querySelector('.dcal-chevron').style.transform = '';
            };

            const isMonthTrigger = monthTrigger && (e.target === monthTrigger || monthTrigger.contains(e.target));
            const isYearTrigger = yearTrigger && (e.target === yearTrigger || yearTrigger.contains(e.target));

            // Close dropdowns if clicking outside
            if (!isMonthTrigger && !isYearTrigger) {
                closeDropdown(monthDropdown, monthTrigger);
                closeDropdown(yearDropdown, yearTrigger);
            }

            if (isMonthTrigger) {
                const isHidden = monthDropdown.classList.contains('hidden');
                closeDropdown(yearDropdown, yearTrigger); // Close the other one
                if (isHidden) {
                    openDropdown(monthDropdown, monthTrigger);
                } else {
                    closeDropdown(monthDropdown, monthTrigger);
                }
                return;
            }

            if (isYearTrigger) {
                const isHidden = yearDropdown.classList.contains('hidden');
                closeDropdown(monthDropdown, monthTrigger); // Close the other one
                if (isHidden) {
                    openDropdown(yearDropdown, yearTrigger);
                } else {
                    closeDropdown(yearDropdown, yearTrigger);
                }
                return;
            }

            // Option clicks
            const option = e.target.closest('.dcal-dropdown-option');
            if (option) {
                if (monthDropdown && monthDropdown.contains(option)) {
                    GridController.jumpTo(GridController.viewYear, Number.parseInt(option.dataset.value, 10));
                    renderDesktopCalendar('none');
                    closeDropdown(monthDropdown, monthTrigger);
                } else if (yearDropdown && yearDropdown.contains(option)) {
                    GridController.jumpTo(Number.parseInt(option.dataset.value, 10), GridController.viewMonth);
                    renderDesktopCalendar('none');
                    closeDropdown(yearDropdown, yearTrigger);
                }
            }
        }, { signal });

        document.getElementById('desktop-calendar-close').addEventListener('click', () => closeDesktopCalendar(false), { signal });
        document.getElementById('desktop-cal-cancel').addEventListener('click', () => closeDesktopCalendar(false), { signal });
        document.getElementById('desktop-cal-confirm').addEventListener('click', () => closeDesktopCalendar(true), { signal });

        document.getElementById('desktop-cal-today').addEventListener('click', () => {
            GridController.goToToday();
            // Set the display value (plain DD/MM/YYYY since v2.9.24 F13); also update dataset.iso
            inputField.value = formatDisplayDate(state.selectedDate);
            inputField.dataset.iso = formatISODate(state.selectedDate);
            document.getElementById('desktop-calendar-error').textContent = '';
            renderDesktopCalendar('none'); // No animation for 'today' button
        }, { signal });

        // Mousewheel navigation for calendar grid
        let mousewheelTimeout = null;
        document.getElementById('desktop-cal-grid').addEventListener('wheel', (e) => {
            e.preventDefault(); // Prevent page scrolling
            if (mousewheelTimeout) clearTimeout(mousewheelTimeout);

            mousewheelTimeout = setTimeout(() => {
                // Scroll down → next month, up → prev month (the controller
                // refuses at the range edges; navState disables the buttons).
                const direction = GridController.shiftMonth(e.deltaY > 0 ? 1 : -1);
                if (direction) renderDesktopCalendar(direction);
            }, 50); // 50ms debounce for smooth scrolling
        }, { signal });

        document.getElementById('desktop-cal-prev').addEventListener('click', () => {
            const direction = GridController.shiftMonth(-1);
            if (direction) renderDesktopCalendar(direction);
        }, { signal });

        document.getElementById('desktop-cal-next').addEventListener('click', () => {
            const direction = GridController.shiftMonth(1);
            if (direction) renderDesktopCalendar(direction);
        }, { signal });

        // Handle click and double-click on calendar days
        const gridContainer = document.getElementById('desktop-cal-grid');

        // Inline selection paint (no re-render — preserves the DOM node for
        // a following dblclick). Shared by the click handler and Space.
        const paintDesktopSelection = (dayEl) => {
            gridContainer.querySelectorAll('.desktop-calendar-day.selected').forEach(el => {
                el.classList.remove('selected');
                el.setAttribute('aria-selected', 'false');
            });
            dayEl.classList.add('selected');
            dayEl.setAttribute('aria-selected', 'true');
            // Sync the typed-input row with the new selection.
            inputField.value = formatDisplayDate(state.selectedDate);
            inputField.dataset.iso = formatISODate(state.selectedDate);
        };

        gridContainer.addEventListener('click', (e) => {
            const dayEl = e.target.closest('.desktop-calendar-day');
            if (!dayEl || dayEl.classList.contains('disabled')) return;

            const clickedDate = parseISODate(dayEl.dataset.date);
            if (!GridController.selectQuiet(clickedDate)) return;

            // Move the roving-focus marker to the clicked cell, then paint
            // the selection inline without re-rendering (preserves DOM for dblclick).
            gridContainer.querySelectorAll('.desktop-calendar-day.active').forEach(el => {
                el.classList.remove('active');
                el.setAttribute('tabindex', '-1');
            });
            dayEl.classList.add('active');
            dayEl.setAttribute('tabindex', '0');
            paintDesktopSelection(dayEl);
        }, { signal });

        // Double-click to confirm immediately
        gridContainer.addEventListener('dblclick', (e) => {
            const dayEl = e.target.closest('.desktop-calendar-day');
            if (!dayEl || dayEl.classList.contains('disabled')) return;
            if (GridController.selectQuiet(parseISODate(dayEl.dataset.date))) closeDesktopCalendar(true);
        }, { signal });

        const gridEl = document.getElementById('desktop-cal-grid');
        gridEl.addEventListener('keydown', (e) => {
            if (!GridController.activeDate) return;
            const resolved = GridController.resolveKey(e.key, e);
            if (resolved.action === 'none') return;
            e.preventDefault();
            // Escape is NOT resolved here — it bubbles to the modal-level
            // handler, which closes the picker (same as before: the old
            // grid-level Escape close and the modal-level close both ran).
            const base = GridController.activeDate || state.selectedDate;
            switch (resolved.action) {
                case 'move':
                case 'move-week': {
                    const move = resolved.action === 'move'
                        ? resolved
                        : { days: resolved.to === 'start' ? -base.getDay() : 6 - base.getDay(), months: 0, years: 0 };
                    const direction = GridController.moveActive(move);
                    if (direction !== false) {
                        renderDesktopCalendar(direction);
                        requestAnimationFrame(() => {
                            const activeCell = gridEl.querySelector('.desktop-calendar-day.active');
                            if (activeCell) activeCell.focus();
                        });
                    }
                    break;
                }
                case 'select': {
                    // Space selects the active cell without confirming (new
                    // on desktop); inline paint, no re-render (dblclick contract).
                    if (GridController.selectActive() !== false) {
                        const activeCell = gridEl.querySelector('.desktop-calendar-day.active');
                        if (activeCell) paintDesktopSelection(activeCell);
                    }
                    break;
                }
                case 'confirm':
                    if (GridController.selectActive() !== false) closeDesktopCalendar(true);
                    break;
            }
        }, { signal });

        // Use initDateInput if available for consistent date input behavior
        // Otherwise fall back to basic auto-slash formatting
        // v2.9.17 (#20): bind initDateInput ONCE, on first open, and
        // reuse the same hidden native input. Re-binding on every
        // open stacked a fresh set of keydown/beforeinput handlers
        // on the shared display input, each closing over a different
        // temp input. The per-open constraints are re-applied below.
        if (!desktopDateTempNative) {
            desktopDateTempNative = document.createElement('input');
            desktopDateTempNative.type = 'date';
            initDateInput(inputField, desktopDateTempNative);
        }
        const tempNativeInput = desktopDateTempNative;
        // Use local date components (not toISOString) to avoid UTC off-by-one in non-UTC timezones
        if (state.minDate) {
            tempNativeInput.min = formatISODate(state.minDate);
        }
        if (state.maxDate) {
            tempNativeInput.max = formatISODate(state.maxDate);
        }

        // Sync changes back to calendar (re-attached per open; the
        // signal aborts it on close so it never stacks on the
        // reused temp input).
        tempNativeInput.addEventListener('change', () => {
            if (tempNativeInput.value) {
                const parsed = parseISODate(tempNativeInput.value);
                if (parsed && isDateInRange(parsed.getFullYear(), parsed.getMonth(), parsed.getDate())) {
                    // No-op when the date is unchanged. The display input
                    // re-syncs the same value on blur (handleDateBlur),
                    // and after grid keyboard navigation that blur fires
                    // with the still-selected date: resetting the view
                    // here would silently discard the navigation and
                    // jump back to the selected month (F15).
                    if (state.selectedDate && parsed.getTime() === state.selectedDate.getTime()) return;
                    state.selectedDate = parsed;
                    GridController.resetFrom(parsed);
                    document.getElementById('desktop-calendar-error').textContent = '';
                    renderDesktopCalendar();
                }
            }
        }, { signal });

        inputField.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                const errorEl = document.getElementById('desktop-calendar-error');
                const parsed = parseDisplayDate(inputField.value);
                // #8: Show error instead of silently ignoring
                if (!parsed) {
                    errorEl.textContent = getTranslation('invalidDateHint');
                } else if (!isDateInRange(parsed.getFullYear(), parsed.getMonth(), parsed.getDate())) {
                    let hint = getTranslation('dateRangeHint');
                    if (state.minDate) hint = hint.replace('{min}', formatDisplayDate(state.minDate));
                    if (state.maxDate) hint = hint.replace('{max}', formatDisplayDate(state.maxDate));
                    errorEl.textContent = hint;
                } else {
                    state.selectedDate = parsed;
                    closeDesktopCalendar(true);
                }
            }
        }, { signal });

        // #1: Modal-level keydown handler for Escape + Tab focus trap
        const modalContent = desktopModal.querySelector('.desktop-calendar-modal');
        const focusableSelector = 'button:not([disabled]), select:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

        modalContent.addEventListener('keydown', (e) => {
            // Escape anywhere in modal closes it
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                closeDesktopCalendar(false);
                return;
            }

            // Tab focus trap
            if (e.key === 'Tab') {
                trapTabKey(e, modalContent, focusableSelector, el => {
                    return el.offsetParent !== null && !el.disabled && getComputedStyle(el).visibility !== 'hidden';
                });
            }
        }, { signal });
    }

    function openDesktopCalendar(inputEl, lang, callback, options = {}) {
        if (state.isPickerOpen) {
            console.warn('DatePicker: Already open');
            return;
        }

        state.currentLang = lang || 'en';
        state.onConfirmCallback = callback;
        state.launcherElement = resolveLauncherElement(inputEl, options);

        // #3 & #4: Normalize constraints to midnight, support Date or string
        state.minDate = normalizeConstraint(options.minDate);
        state.maxDate = normalizeConstraint(options.maxDate);

        let parsedDate = parseDisplayDate(inputEl?.value);
        state.selectedDate = parsedDate || new Date();
        state.selectedDate = clampDateToRange(state.selectedDate);

        GridController.resetFrom(state.selectedDate);

        if (!desktopModal) {
            desktopModal = createDesktopCalendarModal();
        } else {
            // Update text for current language (keep LTR layout always)
            document.getElementById('desktop-calendar-title').textContent = getTranslation('selectDate');
            document.getElementById('desktop-cal-today').textContent = getTranslation('todayDate');
            document.getElementById('desktop-cal-cancel').textContent = getTranslation('cancelDate');
            document.getElementById('desktop-cal-confirm').textContent = getTranslation('confirmDate');
            // Keep dir="ltr" for consistent layout
        }

        const inputField = document.getElementById('desktop-calendar-input');
        // Set initial value as plain DD/MM/YYYY (initDateInput not yet called)
        // but pre-populate dataset.iso so arrow keys work right after open.
        inputField.value = formatDisplayDate(state.selectedDate);
        inputField.dataset.iso = formatISODate(state.selectedDate);
        document.getElementById('desktop-calendar-error').textContent = '';

        renderDesktopCalendar(); // Initial render, no animation

        desktopAbortController = new AbortController();
        const signal = desktopAbortController.signal;

        attachDesktopCalendarListeners(inputField, signal);

        ScrollLock.enable();

        void desktopModal.offsetHeight;
        desktopModal.classList.add('visible');
        state.isPickerOpen = true;

        requestAnimationFrame(() => {
            try {
                inputField.focus({ preventScroll: true });
            } catch (_) {
                inputField.focus();
            }
        });

        BackHandler.push('date-picker', () => closeDesktopCalendar(false));

        haptic('light');
    }
    // Expose globally
    window.DatePickerDesktop = { open: openDesktopCalendar };

})();
