// js/datepicker.js - Hybrid date picker
// Mobile: calendar grid by default, tap the month/year header to switch to a scroll wheel.
// Desktop: calendar popup with typed input.
// v3.0 - Hybrid mobile picker (builds on v2.0: AbortController cleanup, accessibility, pointer events)

(function () {
    'use strict';

    // ═══════════════════════════════════════════════════════════════════════════
    // CONSTANTS & STATE
    // ═══════════════════════════════════════════════════════════════════════════

    const DEFAULT_ITEM_HEIGHT = 44; // Fallback if measurement fails
    const VISIBLE_ITEMS = 5;
    const YEAR_RANGE = [2000, 2099];

    // State variables
    let currentLang = 'en';
    let pickerModal = null;
    let onConfirmCallback = null;
    let selectedDate = new Date();
    let launcherElement = null; // #8: Track which element opened the picker
    let isPickerOpen = false;   // #8: Guard against double-open

    // #1 & #3: AbortController map + date constraints
    const columnAbortControllers = new Map();
    let minDate = null;
    let maxDate = null;

    // #5: Cached item heights per column
    const columnItemHeights = new Map();

    /**
     * Identifies the optimal element to receive restored focus on modal close.
     * Prefers explicit trigger buttons over form inputs to avoid triggering mobile keyboards.
     */
    function resolveLauncherElement(inputEl, options = {}) {
        if (options && options.launcher && typeof options.launcher.focus === 'function') {
            return options.launcher;
        }
        if (document.activeElement && (document.activeElement.tagName === 'BUTTON' || document.activeElement.getAttribute('role') === 'button')) {
            return document.activeElement;
        }
        if (inputEl && inputEl.parentElement) {
            const siblingBtn = inputEl.parentElement.querySelector('button');
            if (siblingBtn) return siblingBtn;
        }
        return inputEl;
    }

    /**
     * Restores focus safely on modal close without triggering mobile virtual keyboards.
     */
    function restoreFocusToLauncher() {
        if (!launcherElement) return;
        const target = launcherElement;
        launcherElement = null;

        const isInput = (typeof HTMLInputElement !== 'undefined' && target instanceof HTMLInputElement) ||
                        (typeof HTMLTextAreaElement !== 'undefined' && target instanceof HTMLTextAreaElement);
        const isTouchOrMobile = window.innerWidth < 768 || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

        // Never focus text/numeric inputs on touch/mobile devices as it opens the virtual keyboard
        if (isInput && isTouchOrMobile) {
            const siblingBtn = target.parentElement?.querySelector('button');
            if (siblingBtn && typeof siblingBtn.focus === 'function') {
                try { siblingBtn.focus({ preventScroll: true }); } catch (_) {}
            } else if (document.activeElement && typeof document.activeElement.blur === 'function') {
                document.activeElement.blur();
            }
            return;
        }

        if (typeof target.focus === 'function') {
            try {
                target.focus({ preventScroll: true });
            } catch (_) {
                target.focus();
            }
        }
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // TRANSLATION HELPERS
    // ═══════════════════════════════════════════════════════════════════════════

    function getMonthNames(lang) {
        if (txt[lang]?.monthNames) {
            return txt[lang].monthNames;
        }
        return lang === 'ar'
            ? ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"]
            : ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    }

    function getDayNamesShort(lang) {
        if (txt[lang]?.dayNamesShort) {
            return txt[lang].dayNamesShort;
        }
        return lang === 'ar'
            ? ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"]
            : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    }

    function getTranslation(key) {
        return t(currentLang, key);
    }

    function getDayNamesFull(lang) {
        if (txt[lang]?.dayNamesFull) {
            return txt[lang].dayNamesFull;
        }
        return lang === 'ar'
            ? ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"]
            : ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // SHARED UTILITIES (used by both desktop and mobile renderers)
    // ═══════════════════════════════════════════════════════════════════════════





    function isPointerFine() {
        return matchMedia('(pointer: fine)').matches &&
            !matchMedia('(pointer: coarse)').matches;
    }

    function getFirstDayOfWeek() {
        // Always start with Sunday (0) for consistent UX (correct for
        // Egypt); the parameter was ignored, so it is dropped.
        return 0;
    }


    // ═══════════════════════════════════════════════════════════════════════════
    // DATE UTILITIES
    // ═══════════════════════════════════════════════════════════════════════════

    function getDaysInMonth(year, month) {
        return new Date(year, month + 1, 0).getDate();
    }

    function getDayName(year, month, day) {
        const date = new Date(year, month, day);
        const dayIndex = date.getDay();
        return getDayNamesShort(currentLang)[dayIndex];
    }


    // #3: Check if a date is within min/max bounds
    function isDateInRange(year, month, day) {
        const date = new Date(year, month, day);
        if (minDate && date < minDate) return false;
        if (maxDate && date > maxDate) return false;
        return true;
    }

    // #3: Clamp date to min/max range
    function clampDateToRange(date) {
        if (minDate && date < minDate) return new Date(minDate);
        if (maxDate && date > maxDate) return new Date(maxDate);
        return date;
    }

    // #5: Dynamically measure item height
    function measureItemHeight(scrollEl) {
        const item = scrollEl.querySelector('.date-picker-item:not(.padding)');
        if (item) {
            const height = item.getBoundingClientRect().height;
            if (height > 0) return height;
        }
        return DEFAULT_ITEM_HEIGHT;
    }

    function getItemHeight(columnId) {
        return columnItemHeights.get(columnId) || DEFAULT_ITEM_HEIGHT;
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // MODAL CREATION
    // ═══════════════════════════════════════════════════════════════════════════

    function createPickerModal() {
        const backdrop = document.createElement('div');
        backdrop.className = 'date-picker-backdrop';
        backdrop.id = 'date-picker-backdrop';

        const modal = document.createElement('div');
        modal.className = 'date-picker-modal';
        modal.id = 'date-picker-modal';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-labelledby', 'date-picker-title');

        const isRTL = document.documentElement.dir === 'rtl';

        modal.innerHTML = `
            <div class="date-picker-drag-handle md:hidden" aria-hidden="true">
                <div class="w-12 h-1.5 bg-gray-300 dark:bg-gray-600 rounded-full mx-auto"></div>
            </div>
            <div class="date-picker-header">
                <button type="button" class="date-picker-btn cancel" id="date-picker-cancel">
                    ${getTranslation('cancelDate')}
                </button>
                <button type="button" class="date-picker-btn today" id="date-picker-today">
                    ${getTranslation('todayDate')}
                </button>
                <button type="button" class="date-picker-btn confirm" id="date-picker-confirm">
                    ${getTranslation('confirmDate')}
                </button>
            </div>
            <div class="date-picker-title-bar">
                <span class="date-picker-title" id="date-picker-title" aria-live="polite"></span>
            </div>
            <div class="mdp-nav" id="mdp-nav" data-view="calendar" dir="ltr">
                <button type="button" class="mdp-nav-btn" id="mdp-prev" aria-label="${getTranslation('prevMonth')}">
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>
                </button>
                <button type="button" class="mdp-view-toggle" id="mdp-view-toggle" aria-expanded="false" aria-label="${getTranslation('switchToWheel')}">
                    <span id="mdp-nav-text"></span>
                    <svg class="mdp-chevron" viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M7 10l5 5 5-5z"/></svg>
                </button>
                <button type="button" class="mdp-nav-btn" id="mdp-next" aria-label="${getTranslation('nextMonth')}">
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>
                </button>
            </div>
            <div class="date-picker-body">
                <div class="mdp-calendar-view" id="mdp-calendar-view" dir="ltr">
                    <div class="mdp-weekdays" id="mdp-weekdays"></div>
                    <div class="mdp-grid" id="mdp-grid" role="grid"></div>
                </div>
                <div class="mdp-wheel-view" id="mdp-wheel-view" hidden>
                    <div class="date-picker-highlight" aria-hidden="true"></div>
                    <div class="date-picker-columns ${isRTL ? 'rtl' : 'ltr'}">
                        <div class="date-picker-column" id="col-day" data-type="day" tabindex="0" role="listbox" aria-label="${getTranslation('lblDay')}">
                            <div class="date-picker-scroll" id="scroll-day"></div>
                        </div>
                        <div class="date-picker-column" id="col-month" data-type="month" tabindex="0" role="listbox" aria-label="${getTranslation('lblMonth')}">
                            <div class="date-picker-scroll" id="scroll-month"></div>
                        </div>
                        <div class="date-picker-column" id="col-year" data-type="year" tabindex="0" role="listbox" aria-label="${getTranslation('lblYear')}">
                            <div class="date-picker-scroll" id="scroll-year"></div>
                        </div>
                    </div>
                </div>
            </div>
        `;

        backdrop.appendChild(modal);
        document.body.appendChild(backdrop);

        // ─────────────────────────────────────────────────────────────────────
        // MODAL-LEVEL EVENT LISTENERS (permanent, attached once)
        // ─────────────────────────────────────────────────────────────────────

        backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop) closePicker(false);
        });

        // Prevent background scrolling while the mobile modal is open
        backdrop.addEventListener('touchmove', (e) => {
            if (e.target === backdrop) {
                if (e.cancelable) e.preventDefault();
                return;
            }
            const isScrollable = e.target.closest('.date-picker-column');
            if (!isScrollable && e.cancelable) {
                e.preventDefault();
            }
        }, { passive: false });

        document.getElementById('date-picker-cancel').addEventListener('click', () => closePicker(false));
        document.getElementById('date-picker-confirm').addEventListener('click', () => closePicker(true));
        document.getElementById('date-picker-today').addEventListener('click', () => {
            haptic('medium');
            selectToday();
        });

        // #4: Escape to close + focus trap
        modal.addEventListener('keydown', handleModalKeydown);

        // Swipe-to-close gesture handling
        setupSwipeToClose(modal);

        return backdrop;
    }

    // Shared Tab focus-trap: cycles focus within `container` between its
    // first and last focusable elements. The mobile sheet and the desktop
    // calendar each had their own copy (different selectors/filters).
    function trapTabKey(e, container, focusableSelector, isVisible) {
        const focusables = Array.from(container.querySelectorAll(focusableSelector))
            .filter(isVisible);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];

        if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
        }
    }

    // #4: Modal keyboard handler (Escape, Tab trap)
    function handleModalKeydown(e) {
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation(); // Prevent bubbling to app's global Escape handler
            closePicker(false);
            return;
        }

        // Focus trap: Tab cycles within modal
        if (e.key === 'Tab') {
            const modal = document.getElementById('date-picker-modal');
            trapTabKey(e, modal, 'button, [tabindex="0"]',
                el => !el.disabled && !el.closest('[hidden]'));
        }
    }

    function setupSwipeToClose(modal) {
        let swipeStartY = 0;
        let swipeCurrentY = 0;
        let isSwipeDragging = false;
        // F15 (audit §5): a boolean tracks whether a swipe is in progress.
        // The old `swipeStartY === 0` sentinel mistook a touch legitimately
        // starting at y=0 for "not tracking".
        let isTracking = false;

        const resetSwipe = () => {
            swipeStartY = 0;
            swipeCurrentY = 0;
            isSwipeDragging = false;
            isTracking = false;
            modal.style.transition = '';
            modal.style.transform = '';
        };

        modal.addEventListener('touchstart', (e) => {
            if (window.innerWidth >= 768) return;
            const target = e.target;
            const header = modal.querySelector('.date-picker-header');
            const dragHandle = modal.querySelector('.date-picker-drag-handle');
            if (!header.contains(target) && !dragHandle?.contains(target)) return;

            swipeStartY = e.touches[0].clientY;
            swipeCurrentY = swipeStartY;
            isSwipeDragging = false;
            isTracking = true;
            modal.style.transition = 'none';
        }, { passive: true });

        modal.addEventListener('touchmove', (e) => {
            if (window.innerWidth >= 768) return;
            if (!isTracking) return;

            swipeCurrentY = e.touches[0].clientY;
            const diff = swipeCurrentY - swipeStartY;

            if (diff > 25) {
                isSwipeDragging = true;
                if (e.cancelable) e.preventDefault();
                modal.style.transform = `translateY(${diff}px)`;
            }
        }, { passive: false });

        // F15 (audit §5): an interrupted touch (incoming call, alert,
        // gesture takeover) must reset the swipe state instead of leaving
        // a stale transform behind.
        modal.addEventListener('touchcancel', () => {
            if (window.innerWidth >= 768) return;
            resetSwipe();
        }, { passive: true });

        modal.addEventListener('touchend', () => {
            if (window.innerWidth >= 768) return;
            if (!isTracking) return;
            if (!isSwipeDragging) {
                resetSwipe();
                return;
            }

            const diff = swipeCurrentY - swipeStartY;

            if (diff > 100) {
                modal.style.transition = 'transform 0.3s ease-out';
                modal.style.transform = 'translateY(100%)';
                haptic('light');
                setTimeout(() => {
                    closePicker(false, true);
                    modal.style.transform = '';
                    modal.style.transition = '';
                }, 300);
            } else {
                modal.style.transition = 'transform 0.3s ease-out';
                modal.style.transform = '';
            }

            isSwipeDragging = false;
            isTracking = false;
            swipeStartY = 0;
        });
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // COLUMN POPULATION (with AbortController cleanup)
    // ═══════════════════════════════════════════════════════════════════════════

    // #1 & #6: Unified, leak-free column population
    function populateColumn(scrollEl, items, selectedIndex, onSelect, options = {}) {
        const columnEl = scrollEl.parentElement;
        const columnId = columnEl.id;

        // #1: Abort any existing listeners for this column
        if (columnAbortControllers.has(columnId)) {
            columnAbortControllers.get(columnId).abort();
        }
        const controller = new AbortController();
        columnAbortControllers.set(columnId, controller);
        const signal = controller.signal;

        // Clear content
        scrollEl.innerHTML = '';

        const fragment = document.createDocumentFragment();

        // Add padding items for scroll centering
        const paddingCount = Math.floor(VISIBLE_ITEMS / 2);

        for (let i = 0; i < paddingCount; i++) {
            const padItem = document.createElement('div');
            padItem.className = 'date-picker-item padding';
            fragment.appendChild(padItem);
        }

        // #4: Add items with proper ARIA semantics
        items.forEach((item, index) => {
            const itemEl = document.createElement('div');
            itemEl.className = 'date-picker-item';
            itemEl.textContent = item.label;
            itemEl.dataset.value = item.value;
            itemEl.dataset.index = index;
            itemEl.id = `${columnId}-option-${index}`;
            itemEl.setAttribute('role', 'option');
            itemEl.setAttribute('aria-selected', index === selectedIndex ? 'true' : 'false');

            // #3: Mark disabled items
            if (item.disabled) {
                itemEl.classList.add('disabled');
                itemEl.setAttribute('aria-disabled', 'true');
            }

            fragment.appendChild(itemEl);
        });

        for (let i = 0; i < paddingCount; i++) {
            const padItem = document.createElement('div');
            padItem.className = 'date-picker-item padding';
            fragment.appendChild(padItem);
        }

        scrollEl.appendChild(fragment);

        // #5: Measure actual item height & Align Scroll (Fix #1 & #2)
        // Ensure snap is enabled initially
        columnEl.style.scrollSnapType = 'y mandatory';
        columnEl.style.scrollBehavior = 'auto';

        requestAnimationFrame(() => {
            const measuredHeight = measureItemHeight(scrollEl);
            columnItemHeights.set(columnId, measuredHeight);
            // Precise alignment using valid height
            columnEl.scrollTop = selectedIndex * measuredHeight;
        });

        // ─────────────────────────────────────────────────────────────────────
        // INPUT-AWARE SNAPPING: Disable snap during active input, snap on idle
        // ─────────────────────────────────────────────────────────────────────

        let isInteracting = false;
        let idleSnapTimer = null;
        let keyboardTargetIndex = selectedIndex;
        let lastHapticIndex = selectedIndex;

        function beginInteraction() {
            isInteracting = true;
            clearTimeout(idleSnapTimer);
            // Disable snap while user is driving the scroll
            columnEl.style.scrollSnapType = 'none';
            columnEl.style.scrollBehavior = 'auto';
        }

        function endInteractionAndSnap() {
            if (signal.aborted) return;
            isInteracting = false;

            const h = getItemHeight(columnId);
            const rawIndex = Math.round(columnEl.scrollTop / h);
            let finalIndex = Math.max(0, Math.min(rawIndex, items.length - 1));

            // Skip disabled items (search nearest enabled)
            if (items[finalIndex]?.disabled) {
                let up = finalIndex - 1, down = finalIndex + 1, found = -1;
                while (up >= 0 || down < items.length) {
                    if (up >= 0 && !items[up].disabled) { found = up; break; }
                    if (down < items.length && !items[down].disabled) { found = down; break; }
                    up--; down++;
                }
                if (found !== -1) finalIndex = found;
            }

            // Update keyboard target
            keyboardTargetIndex = finalIndex;

            // Re-enable snap AFTER instant scroll (avoids animation fighting)
            columnEl.style.scrollBehavior = 'auto';
            columnEl.scrollTo({ top: finalIndex * h, behavior: 'auto' });
            columnEl.style.scrollSnapType = 'y mandatory';

            // Commit selection once
            if (onSelect && !items[finalIndex]?.disabled) {
                onSelect(items[finalIndex].value, finalIndex);
            }
        }

        function scheduleIdleSnap(delay = 140) {
            clearTimeout(idleSnapTimer);
            idleSnapTimer = setTimeout(endInteractionAndSnap, delay);
        }

        // ─────────────────────────────────────────────────────────────────────
        // POINTER EVENTS (replaces mouse events, unifies mouse+touch+stylus)
        // ─────────────────────────────────────────────────────────────────────

        let isDragging = false;
        let startY;
        let startScrollTop;
        let lastY;
        let lastTime = 0;

        columnEl.addEventListener('pointerdown', (e) => {
            if (e.button !== 0) return;

            beginInteraction();
            isDragging = true;
            startY = e.clientY;
            lastY = startY;
            lastTime = Date.now();
            startScrollTop = columnEl.scrollTop;

            columnEl.setPointerCapture(e.pointerId);
            columnEl.style.cursor = 'grabbing';
            columnEl.focus();

            e.preventDefault();
        }, { signal });

        columnEl.addEventListener('pointermove', (e) => {
            if (!isDragging) return;

            const y = e.clientY;
            const now = Date.now();

            const walk = (y - startY) * 1.5;
            columnEl.scrollTop = startScrollTop - walk;

            lastY = y;
            lastTime = now;
        }, { signal });

        columnEl.addEventListener('pointerup', (e) => {
            if (!isDragging) return;

            isDragging = false;
            columnEl.releasePointerCapture(e.pointerId);
            columnEl.style.cursor = 'grab';

            // One controlled snap (no inertia - cleaner UX)
            endInteractionAndSnap();
        }, { signal });

        columnEl.addEventListener('pointercancel', (e) => {
            if (isDragging) {
                isDragging = false;
                columnEl.releasePointerCapture(e.pointerId);
                columnEl.style.cursor = 'grab';
                endInteractionAndSnap();
            }
        }, { signal });

        // ─────────────────────────────────────────────────────────────────────
        // WHEEL EVENT HANDLER
        // ─────────────────────────────────────────────────────────────────────

        columnEl.addEventListener('wheel', (e) => {
            e.preventDefault();
            beginInteraction();

            const h = getItemHeight(columnId);
            const maxScroll = Math.max(0, (items.length - 1) * h);
            columnEl.scrollTop = Math.max(0, Math.min(columnEl.scrollTop + e.deltaY, maxScroll));

            scheduleIdleSnap(240); // Longer delay for trackpads
        }, { passive: false, signal });

        // ─────────────────────────────────────────────────────────────────────
        // KEYBOARD SUPPORT
        // ─────────────────────────────────────────────────────────────────────

        columnEl.addEventListener('keydown', (e) => {
            const h = getItemHeight(columnId);

            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                closePicker(false);
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                e.stopPropagation();
                keyboardTargetIndex = Math.max(0, keyboardTargetIndex - 1);
                columnEl.scrollTo({ top: keyboardTargetIndex * h, behavior: 'auto' });
                scheduleIdleSnap(200);
            } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                e.stopPropagation();
                keyboardTargetIndex = Math.min(items.length - 1, keyboardTargetIndex + 1);
                columnEl.scrollTo({ top: keyboardTargetIndex * h, behavior: 'auto' });
                scheduleIdleSnap(200);
            } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                e.preventDefault();
                e.stopPropagation();
                // RTL-aware navigation
                const isRTL = document.documentElement.dir === 'rtl';
                const goPrev = (e.key === 'ArrowLeft' && !isRTL) || (e.key === 'ArrowRight' && isRTL);
                const target = goPrev ? columnEl.previousElementSibling : columnEl.nextElementSibling;
                if (target && target.getAttribute('tabindex') === '0') target.focus();
            } else if (e.key === 'Enter') {
                e.preventDefault();
                e.stopPropagation();
                closePicker(true);
            }
        }, { signal });

        // Sync keyboardTargetIndex when scroll ends
        columnEl.addEventListener('scrollend', () => {
            const h = getItemHeight(columnId);
            keyboardTargetIndex = Math.round(columnEl.scrollTop / h);
        }, { signal });

        // ─────────────────────────────────────────────────────────────────────
        // SCROLL HANDLER (haptic + aria only; snap is handled by idle timer)
        // ─────────────────────────────────────────────────────────────────────

        columnEl.addEventListener('scroll', () => {
            const h = getItemHeight(columnId);
            const currentIndex = Math.round(columnEl.scrollTop / h);
            const clampedIndex = Math.max(0, Math.min(currentIndex, items.length - 1));

            // Haptic feedback when passing through a new item
            if (clampedIndex !== lastHapticIndex) {
                haptic('light');
                lastHapticIndex = clampedIndex;

                // Update aria-selected
                scrollEl.querySelectorAll('[role="option"]').forEach((opt, i) => {
                    opt.setAttribute('aria-selected', i === clampedIndex ? 'true' : 'false');
                });
                columnEl.setAttribute('aria-activedescendant', `${columnId}-option-${clampedIndex}`);
            }

            // Guard: do NOT snap while user is interacting
            if (isInteracting) return;

            // Safety snap for programmatic scrolls (e.g., initial load)
            scheduleIdleSnap(120);
        }, { passive: true, signal });
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // COLUMN UPDATE FUNCTIONS
    // ═══════════════════════════════════════════════════════════════════════════

    function updateDayColumn() {
        const year = selectedDate.getFullYear();
        const month = selectedDate.getMonth();
        const daysInMonth = getDaysInMonth(year, month);
        let currentDay = selectedDate.getDate();

        if (currentDay > daysInMonth) {
            currentDay = daysInMonth;
            selectedDate.setDate(currentDay);
        }

        const days = [];
        for (let d = 1; d <= daysInMonth; d++) {
            const isDisabled = !isDateInRange(year, month, d);
            days.push({
                label: datePadSegment(String(d), 2),
                value: d,
                disabled: isDisabled
            });
        }

        const scrollEl = document.getElementById('scroll-day');
        populateColumn(scrollEl, days, currentDay - 1, (value) => {
            selectedDate.setDate(value);
            updateTitle();
        });
    }

    function populateMonthColumn() {
        const monthNames = getMonthNames(currentLang);
        const year = selectedDate.getFullYear();

        const months = monthNames.map((name, i) => {
            // #3: Check if any day in this month is selectable
            let isDisabled = false;
            if (minDate || maxDate) {
                const monthStart = new Date(year, i, 1);
                const monthEnd = new Date(year, i + 1, 0);
                if (minDate && monthEnd < minDate) isDisabled = true;
                if (maxDate && monthStart > maxDate) isDisabled = true;
            }
            return { label: name, value: i, disabled: isDisabled };
        });

        const scrollEl = document.getElementById('scroll-month');
        populateColumn(scrollEl, months, selectedDate.getMonth(), (value) => {
            const currentDay = selectedDate.getDate();
            selectedDate.setDate(1);
            selectedDate.setMonth(value);
            const maxDays = getDaysInMonth(selectedDate.getFullYear(), selectedDate.getMonth());
            selectedDate.setDate(Math.min(currentDay, maxDays));

            // Fix #8: Smart clamp day to valid range
            selectedDate = clampDateToRange(selectedDate);

            updateDayColumn();
            updateTitle();
        });
    }

    function populateYearColumn() {
        const years = [];
        for (let y = YEAR_RANGE[0]; y <= YEAR_RANGE[1]; y++) {
            // #3: Check if this year has any selectable dates
            let isDisabled = false;
            if (minDate || maxDate) {
                const yearStart = new Date(y, 0, 1);
                const yearEnd = new Date(y, 11, 31);
                if (minDate && yearEnd < minDate) isDisabled = true;
                if (maxDate && yearStart > maxDate) isDisabled = true;
            }
            years.push({ label: String(y), value: y, disabled: isDisabled });
        }

        const currentYearIndex = selectedDate.getFullYear() - YEAR_RANGE[0];

        const scrollEl = document.getElementById('scroll-year');
        populateColumn(scrollEl, years, currentYearIndex, (value) => {
            const currentDay = selectedDate.getDate();
            selectedDate.setDate(1);
            selectedDate.setFullYear(value);
            const maxDays = getDaysInMonth(selectedDate.getFullYear(), selectedDate.getMonth());
            selectedDate.setDate(Math.min(currentDay, maxDays));

            // Fix #8: Smart clamp day to valid range
            selectedDate = clampDateToRange(selectedDate);

            updateDayColumn();
            updateTitle();
        });
    }

    function updateTitle() {
        const titleEl = document.getElementById('date-picker-title');
        if (titleEl) {
            const y = selectedDate.getFullYear();
            const dayName = getDayName(y, selectedDate.getMonth(), selectedDate.getDate());
            titleEl.textContent = `${dayName}, ${formatDisplayDate(selectedDate)}`;
        }
        updateMobileNavLabel();
    }

    function selectToday() {
        GridController.goToToday();

        if (mobileView === 'wheel') {
            populateYearColumn();
            populateMonthColumn();
            updateDayColumn();
        } else {
            renderMobileCalendar();
        }
        updateTitle();
        if (mobileView !== 'wheel') focusActiveMobileTarget();
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // MOBILE HYBRID PICKER - calendar grid view + wheel view
    // ═══════════════════════════════════════════════════════════════════════════

    let mobileView = 'calendar';          // 'calendar' | 'wheel'
    let mobileCalAbort = null;            // AbortController for grid/nav listeners

    function isSameDay(a, b) {
        return !!a && !!b &&
            a.getFullYear() === b.getFullYear() &&
            a.getMonth() === b.getMonth() &&
            a.getDate() === b.getDate();
    }

    // Thin shell entry: the controller owns the grid model; this only paints it.
    function renderMobileCalendar(direction = null) {
        paintMobileCalendar(GridController.computeGrid(), direction);
    }

    function paintMobileCalendar(data, direction = null) {
        const gridEl = document.getElementById('mdp-grid');
        const weekdaysEl = document.getElementById('mdp-weekdays');
        if (!gridEl || !weekdaysEl) return;

        const monthNames = getMonthNames(currentLang);
        const dayNamesFull = getDayNamesFull(currentLang);

        let weekdaysHTML = '';
        for (let i = 0; i < 7; i++) {
            weekdaysHTML += `<div class="mdp-weekday" aria-hidden="true">${data.weekdayLabels[i]}</div>`;
        }
        weekdaysEl.innerHTML = weekdaysHTML;

        const cells = data.cells;

        // Ensure exactly one cell is tabbable: the active one, else selected, else first enabled in-month day
        let tabbableIndex = cells.findIndex(c => isSameDay(c.date, data.activeDate));
        if (tabbableIndex === -1) tabbableIndex = cells.findIndex(c => c.isSelected);
        if (tabbableIndex === -1) tabbableIndex = cells.findIndex(c => c.isInMonth && !c.isDisabled);

        let html = '';
        cells.forEach((cell, i) => {
            const classes = ['mdp-day'];
            if (!cell.isInMonth) classes.push('outside-month');
            if (cell.isToday) classes.push('today');
            if (cell.isSelected) classes.push('selected');
            if (cell.isDisabled) classes.push('disabled');
            const label = `${dayNamesFull[cell.date.getDay()]}, ${cell.day} ${monthNames[cell.date.getMonth()]} ${cell.date.getFullYear()}`;
            html += `<div class="${classes.join(' ')}" role="gridcell"
                data-date="${formatISODate(cell.date)}"
                tabindex="${i === tabbableIndex ? '0' : '-1'}"
                aria-label="${label}"
                aria-selected="${cell.isSelected}"
                ${cell.isDisabled ? 'aria-disabled="true"' : ''}>${cell.day}</div>`;
        });
        gridEl.innerHTML = html;

        // Subtle slide animation when changing month (CSS honours prefers-reduced-motion)
        gridEl.classList.remove('mdp-slide-next', 'mdp-slide-prev');
        if (direction === 'next' || direction === 'prev') {
            void gridEl.offsetWidth; // restart animation
            gridEl.classList.add(`mdp-slide-${direction}`);
        }

        updateMobileNavLabel();
    }

    function updateMobileNavLabel() {
        const textEl = document.getElementById('mdp-nav-text');
        const toggleEl = document.getElementById('mdp-view-toggle');
        const navEl = document.getElementById('mdp-nav');
        if (!textEl || !toggleEl || !navEl) return;

        const monthNames = getMonthNames(currentLang);
        const isWheel = mobileView === 'wheel';
        const y = isWheel ? selectedDate.getFullYear() : GridController.viewYear;
        const m = isWheel ? selectedDate.getMonth() : GridController.viewMonth;

        textEl.textContent = `${monthNames[m]} ${y}`;
        toggleEl.setAttribute('aria-expanded', isWheel ? 'true' : 'false');
        toggleEl.setAttribute('aria-label', getTranslation(isWheel ? 'switchToCalendar' : 'switchToWheel'));
        navEl.dataset.view = isWheel ? 'wheel' : 'calendar';

        // Disable arrows at the edges of the allowed range (controller navState)
        const prevBtn = document.getElementById('mdp-prev');
        const nextBtn = document.getElementById('mdp-next');
        if (prevBtn && nextBtn) {
            const nav = GridController.navState();
            prevBtn.disabled = !nav.canPrev;
            nextBtn.disabled = !nav.canNext;
        }
    }

    function focusActiveMobileTarget() {
        const target = mobileView === 'wheel'
            ? document.getElementById('col-day')
            : document.querySelector('#mdp-grid .mdp-day[tabindex="0"]');
        if (!target) return;
        try { target.focus({ preventScroll: true }); } catch (_) { target.focus(); }
    }

    function setMobileView(view, opts = {}) {
        if (view === mobileView) return;
        const calEl = document.getElementById('mdp-calendar-view');
        const wheelEl = document.getElementById('mdp-wheel-view');
        if (!calEl || !wheelEl) return;

        mobileView = view;

        if (view === 'wheel') {
            calEl.hidden = true;
            wheelEl.hidden = false;
            // Columns measure item height, so they must be built AFTER the wheel is visible
            populateYearColumn();
            populateMonthColumn();
            updateDayColumn();
        } else {
            columnAbortControllers.forEach((controller) => controller.abort());
            columnAbortControllers.clear();
            columnItemHeights.clear();
            wheelEl.hidden = true;
            calEl.hidden = false;
            GridController.resetFrom(selectedDate);
            renderMobileCalendar();
        }

        updateMobileNavLabel();
        if (!opts.silent) haptic('light');
        if (!opts.noFocus) focusActiveMobileTarget();
    }

    // Mobile shell helper: move the roving cell via the controller, then
    // repaint + refocus (the controller itself never touches the DOM).
    function mobileMove(move) {
        const direction = GridController.moveActive(move);
        if (direction !== false) {
            renderMobileCalendar(direction);
            focusActiveMobileTarget();
        }
    }

    function attachMobileCalendarListeners(signal) {
        const gridEl = document.getElementById('mdp-grid');
        const toggleEl = document.getElementById('mdp-view-toggle');
        const prevBtn = document.getElementById('mdp-prev');
        const nextBtn = document.getElementById('mdp-next');
        if (!gridEl || !toggleEl || !prevBtn || !nextBtn) return;

        toggleEl.addEventListener('click', () => {
            setMobileView(mobileView === 'wheel' ? 'calendar' : 'wheel');
        }, { signal });

        prevBtn.addEventListener('click', () => {
            if (mobileView !== 'calendar') return;
            const direction = GridController.shiftMonth(-1);
            if (direction) { renderMobileCalendar(direction); haptic('light'); }
        }, { signal });
        nextBtn.addEventListener('click', () => {
            if (mobileView !== 'calendar') return;
            const direction = GridController.shiftMonth(1);
            if (direction) { renderMobileCalendar(direction); haptic('light'); }
        }, { signal });

        // Swipe horizontally to change month. A swipe must not also register as a tap.
        let swipeStartX = 0, swipeStartY = 0, swipeTracking = false, swallowClick = false;

        gridEl.addEventListener('pointerdown', (e) => {
            swipeTracking = true;
            swipeStartX = e.clientX;
            swipeStartY = e.clientY;
        }, { signal });

        gridEl.addEventListener('pointerup', (e) => {
            if (!swipeTracking) return;
            swipeTracking = false;
            const dx = e.clientX - swipeStartX;
            const dy = e.clientY - swipeStartY;
            if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
                swallowClick = true;
                setTimeout(() => { swallowClick = false; }, 0);
                const direction = GridController.shiftMonth(dx < 0 ? 1 : -1); // grid is always LTR
                if (direction) { renderMobileCalendar(direction); haptic('light'); }
            }
        }, { signal });

        gridEl.addEventListener('pointercancel', () => { swipeTracking = false; }, { signal });

        gridEl.addEventListener('click', (e) => {
            if (swallowClick) return;
            const cell = e.target.closest('.mdp-day');
            if (!cell || cell.classList.contains('disabled')) return;
            const direction = GridController.select(parseISODate(cell.dataset.date));
            if (direction !== false) {
                renderMobileCalendar(direction);
                updateTitle();
                focusActiveMobileTarget();
                haptic('light');
            }
        }, { signal });

        gridEl.addEventListener('keydown', (e) => {
            const resolved = GridController.resolveKey(e.key, e);
            if (resolved.action === 'none') return;
            e.preventDefault();
            e.stopPropagation();
            const base = GridController.activeDate || selectedDate;
            switch (resolved.action) {
                case 'move':
                    mobileMove(resolved);
                    break;
                case 'move-week':
                    mobileMove({ days: resolved.to === 'start' ? -base.getDay() : 6 - base.getDay() });
                    break;
                case 'select':
                    if (GridController.selectActive() !== false) {
                        renderMobileCalendar();
                        updateTitle();
                        focusActiveMobileTarget();
                        haptic('light');
                    }
                    break;
                case 'confirm':
                    if (GridController.selectActive() !== false) closePicker(true);
                    break;
            }
        }, { signal });
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // OPEN / CLOSE
    // ═══════════════════════════════════════════════════════════════════════════

    // #8 Phase 4 (v2.9.46): the desktop calendar shell lives in
    // js/datepicker-desktop.js (createDesktopCalendarModal, render/paintDesktopCalendar,
    // closeDesktopCalendar, attachDesktopCalendarListeners, openDesktopCalendar +
    // desktopModal/desktopAbortController/desktopDateTempNative state). It reaches
    // this file's state and helpers through window.DatePickerDesktopContext (below).

    function buildCalendarGrid(year, month, firstDayOfWeek) {
        const firstOfMonth = new Date(year, month, 1);
        const lastOfMonth = new Date(year, month + 1, 0);
        const daysInMonth = lastOfMonth.getDate();

        // Find the start date (back up to firstDayOfWeek)
        const startDayOfWeek = firstOfMonth.getDay();
        let offset = startDayOfWeek - firstDayOfWeek;
        if (offset < 0) offset += 7;
        const startDate = new Date(year, month, 1 - offset);

        const cells = [];
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        for (let i = 0; i < 42; i++) {
            const date = new Date(startDate);
            date.setDate(startDate.getDate() + i);
            cells.push({
                date,
                day: date.getDate(),
                isInMonth: date.getMonth() === month,
                isToday: date.getTime() === today.getTime(),
                isSelected: selectedDate &&
                    date.getFullYear() === selectedDate.getFullYear() &&
                    date.getMonth() === selectedDate.getMonth() &&
                    date.getDate() === selectedDate.getDate(),
                isDisabled: !isDateInRange(date.getFullYear(), date.getMonth(), date.getDate())
            });
        }
        return cells;
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // GRID CONTROLLER — one calendar-grid controller for both shells (F15,
    // v2.9.26). Owns view state, navigation, selection, clamping and keyboard
    // semantics. It never touches the DOM: it returns data / directions and
    // the mobile and desktop shell adapters paint. Only one picker is ever
    // open (isPickerOpen guard), so a single instance is correct.
    // ═══════════════════════════════════════════════════════════════════════════
    const GridController = {
        viewYear: new Date().getFullYear(),
        viewMonth: new Date().getMonth(),
        activeDate: null, // Date | null — roving-focus cell

        /** (Re)initialise the view from a date (called on every open, and
            when the mobile picker switches back from wheel to calendar). */
        resetFrom(date) {
            const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
            this.viewYear = d.getFullYear();
            this.viewMonth = d.getMonth();
            this.activeDate = new Date(d);
        },

        /** Grid data model — the only thing renderers consume. */
        computeGrid() {
            const firstDayOfWeek = getFirstDayOfWeek();
            const dayNamesShort = getDayNamesShort(currentLang);
            const weekdayLabels = [];
            for (let i = 0; i < 7; i++) {
                weekdayLabels.push(dayNamesShort[(firstDayOfWeek + i) % 7]);
            }
            return {
                cells: buildCalendarGrid(this.viewYear, this.viewMonth, firstDayOfWeek),
                weekdayLabels,
                nav: this.navState(),
                activeDate: this.activeDate,
                viewYear: this.viewYear,
                viewMonth: this.viewMonth,
            };
        },

        /** { canPrev, canNext } — drives both shells' nav-button disabled state. */
        navState() {
            return { canPrev: this.canShiftMonth(-1), canNext: this.canShiftMonth(1) };
        },

        /** Can the view shift by delta months? (YEAR_RANGE + min/max month-end guards.) */
        canShiftMonth(delta) {
            const next = new Date(this.viewYear, this.viewMonth + delta, 1);
            const y = next.getFullYear();
            if (y < YEAR_RANGE[0] || y > YEAR_RANGE[1]) return false;
            if (delta < 0 && minDate && new Date(y, next.getMonth() + 1, 0) < minDate) return false;
            if (delta > 0 && maxDate && next > maxDate) return false;
            return true;
        },

        /** Shift the view by delta months. Returns 'prev' | 'next', or false when refused. */
        shiftMonth(delta) {
            if (!this.canShiftMonth(delta)) return false;
            const next = new Date(this.viewYear, this.viewMonth + delta, 1);
            this.viewYear = next.getFullYear();
            this.viewMonth = next.getMonth();
            // Keep roving focus inside the new month.
            const day = Math.min((this.activeDate || selectedDate).getDate(), getDaysInMonth(this.viewYear, this.viewMonth));
            this.activeDate = new Date(this.viewYear, this.viewMonth, day);
            return delta > 0 ? 'next' : 'prev';
        },

        /** Jump straight to a month (month/year dropdowns). Clamps to
            YEAR_RANGE and the min/max month bounds. Returns the slide
            direction, or null when the target is the current month. */
        jumpTo(year, month) {
            let y = Math.min(Math.max(year, YEAR_RANGE[0]), YEAR_RANGE[1]);
            let m = Math.min(Math.max(month, 0), 11);
            if (minDate) {
                const minY = minDate.getFullYear(), minM = minDate.getMonth();
                if (y < minY || (y === minY && m < minM)) { y = minY; m = minM; }
            }
            if (maxDate) {
                const maxY = maxDate.getFullYear(), maxM = maxDate.getMonth();
                if (y > maxY || (y === maxY && m > maxM)) { y = maxY; m = maxM; }
            }
            const viewStart = new Date(this.viewYear, this.viewMonth, 1);
            const targetStart = new Date(y, m, 1);
            const direction = targetStart > viewStart ? 'next' : (targetStart < viewStart ? 'prev' : null);
            this.viewYear = y;
            this.viewMonth = m;
            const day = Math.min((this.activeDate || selectedDate).getDate(), getDaysInMonth(y, m));
            this.activeDate = new Date(y, m, day);
            return direction;
        },

        /** Move the roving-focus cell. Months/years via addMonthsClamped
            (#18: Jan 31 + 1 month lands on Feb 28, not Mar 3); days via
            setDate. Then clamps to range (D5). Returns the slide direction,
            null when the target stays in the current month, or false when
            the target falls outside YEAR_RANGE. */
        moveActive({ days = 0, months = 0, years = 0 } = {}) {
            const base = new Date(this.activeDate || selectedDate);
            let target;
            if (months || years) {
                const delta = months + years * 12;
                target = addMonthsClamped(base, delta);
            } else {
                target = new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
            }
            target = clampDateToRange(target);
            const ty = target.getFullYear();
            if (ty < YEAR_RANGE[0] || ty > YEAR_RANGE[1]) return false;
            const viewStart = new Date(this.viewYear, this.viewMonth, 1);
            const targetMonthStart = new Date(ty, target.getMonth(), 1);
            const direction = targetMonthStart > viewStart ? 'next' : (targetMonthStart < viewStart ? 'prev' : null);
            this.activeDate = target;
            this.viewYear = ty;
            this.viewMonth = target.getMonth();
            return direction;
        },

        /** Today, clamped to range; sets selection + view. Returns the slide
            direction, or null when today is in the current month. */
        goToToday() {
            let today = new Date();
            today.setHours(0, 0, 0, 0);
            today = clampDateToRange(today);
            selectedDate = today;
            const viewStart = new Date(this.viewYear, this.viewMonth, 1);
            const targetStart = new Date(today.getFullYear(), today.getMonth(), 1);
            const direction = targetStart > viewStart ? 'next' : (targetStart < viewStart ? 'prev' : null);
            this.viewYear = today.getFullYear();
            this.viewMonth = today.getMonth();
            this.activeDate = new Date(today);
            return direction;
        },

        /** Full select: range check, sets selectedDate + activeDate, moves
            the view to the selected month. Returns the slide direction
            ('prev' | 'next' | null), or false when the date is out of range.
            (Mobile click, keyboard Space/Enter.) The shell paints afterwards.
            NOTE: callers must test `!== false` — null is a successful
            same-month select, not a failure. */
        select(date) {
            if (!date || !isDateInRange(date.getFullYear(), date.getMonth(), date.getDate())) return false;
            const viewStart = new Date(this.viewYear, this.viewMonth, 1);
            const monthStart = new Date(date.getFullYear(), date.getMonth(), 1);
            const direction = monthStart > viewStart ? 'next' : (monthStart < viewStart ? 'prev' : null);
            selectedDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
            this.activeDate = new Date(selectedDate);
            this.viewYear = selectedDate.getFullYear();
            this.viewMonth = selectedDate.getMonth();
            return direction;
        },

        /** Quiet select: range check, sets selectedDate + activeDate, does
            NOT touch the view and does NOT re-render. Returns true/false.
            (Desktop click only — a full re-render between the two clicks of
            a dblclick would replace the clicked node and break the
            confirm-on-dblclick contract, D2.) */
        selectQuiet(date) {
            if (!date || !isDateInRange(date.getFullYear(), date.getMonth(), date.getDate())) return false;
            selectedDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
            this.activeDate = new Date(selectedDate);
            return true;
        },

        /** Select the active cell (Enter path). Returns what select() returns. */
        selectActive() {
            return this.select(this.activeDate || selectedDate);
        },

        /** Resolve a grid keydown to an action. Pure: no DOM, no side effects.
            Returns one of:
              { action: 'move', days, months, years }   // arrows, PageUp/Down (+Shift = year)
              { action: 'move-week', to: 'start'|'end' } // Home / End
              { action: 'select' }                        // Space
              { action: 'confirm' }                       // Enter
              { action: 'none' }                          // anything else
            ArrowLeft/Right = ±1 day, ArrowUp/Down = ±7 (grids are LTR in both
            shells, D12). Home/End move to the start/end of the active cell's
            week. Escape is NOT resolved here — the modal-level handlers own it. */
        resolveKey(key, { shiftKey = false } = {}) {
            switch (key) {
                case 'ArrowLeft': return { action: 'move', days: -1, months: 0, years: 0 };
                case 'ArrowRight': return { action: 'move', days: 1, months: 0, years: 0 };
                case 'ArrowUp': return { action: 'move', days: -7, months: 0, years: 0 };
                case 'ArrowDown': return { action: 'move', days: 7, months: 0, years: 0 };
                case 'PageUp': return shiftKey
                    ? { action: 'move', days: 0, months: 0, years: -1 }
                    : { action: 'move', days: 0, months: -1, years: 0 };
                case 'PageDown': return shiftKey
                    ? { action: 'move', days: 0, months: 0, years: 1 }
                    : { action: 'move', days: 0, months: 1, years: 0 };
                case 'Home': return { action: 'move-week', to: 'start' };
                case 'End': return { action: 'move-week', to: 'end' };
                case ' ': return { action: 'select' };
                case 'Enter': return { action: 'confirm' };
                default: return { action: 'none' };
            }
        },
    };

    // ═══════════════════════════════════════════════════════════════════════════
    // MOBILE HYBRID PICKER (calendar grid + wheel) - called by openDatePicker
    // ═══════════════════════════════════════════════════════════════════════════

    function openMobileHybridPicker(inputEl, lang, callback, options = {}) {
        // Ensure any active text input is blurred so mobile virtual keyboard dismisses
        if (document.activeElement && typeof document.activeElement.blur === 'function' &&
            (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA')) {
            try { document.activeElement.blur(); } catch (_) {}
        }

        currentLang = lang || 'en';
        onConfirmCallback = callback;
        launcherElement = resolveLauncherElement(inputEl, options);

        // Normalize constraints (Date or string to midnight)
        minDate = normalizeConstraint(options.minDate);
        maxDate = normalizeConstraint(options.maxDate);

        let parsedDate = null;
        if (inputEl && inputEl.value) {
            // F12: parseDisplayDate validates (incl. rollover) itself.
            parsedDate = parseDisplayDate(inputEl.value);
        }

        selectedDate = parsedDate || new Date();
        selectedDate = clampDateToRange(selectedDate);

        if (!pickerModal) {
            pickerModal = createPickerModal();
        } else {
            document.getElementById('date-picker-cancel').textContent = getTranslation('cancelDate');
            document.getElementById('date-picker-confirm').textContent = getTranslation('confirmDate');
            document.getElementById('date-picker-today').textContent = getTranslation('todayDate');
            document.getElementById('mdp-prev').setAttribute('aria-label', getTranslation('prevMonth'));
            document.getElementById('mdp-next').setAttribute('aria-label', getTranslation('nextMonth'));
            const columnsEl = document.querySelector('.date-picker-columns');
            const isRTL = document.documentElement.dir === 'rtl';
            columnsEl.className = `date-picker-columns ${isRTL ? 'rtl' : 'ltr'}`;
        }

        // Hybrid picker setup: start on the calendar (or wheel if requested)
        GridController.resetFrom(selectedDate);

        if (mobileCalAbort) mobileCalAbort.abort();
        mobileCalAbort = new AbortController();
        attachMobileCalendarListeners(mobileCalAbort.signal);

        updateTitle();
        mobileView = null; // force setMobileView to apply
        setMobileView(options.mobileStartView === 'wheel' ? 'wheel' : 'calendar', { silent: true, noFocus: true });

        void pickerModal.offsetHeight;
        pickerModal.classList.add('visible');
        isPickerOpen = true;

        requestAnimationFrame(() => focusActiveMobileTarget());

        BackHandler.push('date-picker', () => closePicker(false, true));

        haptic('light');
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // MAIN ENTRY POINT - Chooses desktop or mobile based on pointer type
    // ═══════════════════════════════════════════════════════════════════════════

    /**
     * Open the date picker (auto-selects desktop calendar or mobile wheel)
     * @param {HTMLInputElement} inputEl - Input element that triggered the picker
     * @param {string} lang - Language code ('en' or 'ar')
     * @param {Function} callback - Called with Date or null on close
     * @param {Object} options - { minDate, maxDate, forceMode: 'desktop'|'mobile' }
     */
    function openDatePicker(inputEl, lang, callback, options = {}) {
        // Guard against double-open
        if (isPickerOpen) {
            console.warn('DatePicker: Already open, ignoring duplicate open call');
            return;
        }

        // Choose mode: desktop calendar or mobile wheel picker
        const forceMode = options.forceMode;
        const useDesktop = forceMode === 'desktop' ||
            (forceMode !== 'mobile' && isPointerFine());

        if (useDesktop) {
            DatePickerDesktop.open(inputEl, lang, callback, options);
        } else {
            openMobileHybridPicker(inputEl, lang, callback, options);
        }
    }

    function closePicker(confirmed, skipHaptic = false) {
        if (!pickerModal || !isPickerOpen) return;

        pickerModal.classList.remove('visible');
        isPickerOpen = false;

        // #1: Abort all column controllers to clean up listeners
        columnAbortControllers.forEach((controller) => controller.abort());
        columnAbortControllers.clear();
        columnItemHeights.clear();

        // Hybrid picker: tear down calendar listeners and reset view state
        if (mobileCalAbort) {
            mobileCalAbort.abort();
            mobileCalAbort = null;
        }
        mobileView = 'calendar';

        if (confirmed && onConfirmCallback) {
            // Fix #4: Final safety clamp on confirm
            const finalDate = clampDateToRange(new Date(selectedDate));
            onConfirmCallback(finalDate);
            autoFitAllInputs();
        } else if (onConfirmCallback) {
            onConfirmCallback(null);
        }

        onConfirmCallback = null;

        // #8: Restore focus safely to trigger launcher without opening mobile keyboard
        restoreFocusToLauncher();
        minDate = null;
        maxDate = null;

        // Unregister from BackHandler
        BackHandler.pop('date-picker');

        if (!skipHaptic) haptic('light');
    }

    // Cross-file seam (Phase 4, v2.9.46): the desktop calendar shell lives in
    // js/datepicker-desktop.js and reaches this file's state and helpers only
    // through this context — the shared mutable picker state via the `state`
    // accessors (the desktop shell reads/writes the same bindings the mobile
    // shell uses), the helpers it calls by name, and GridController by
    // reference (its methods close over this IIFE's state, so they keep working).
    window.DatePickerDesktopContext = {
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
        state: {
            get selectedDate() { return selectedDate; },
            set selectedDate(v) { selectedDate = v; },
            get currentLang() { return currentLang; },
            set currentLang(v) { currentLang = v; },
            get minDate() { return minDate; },
            set minDate(v) { minDate = v; },
            get maxDate() { return maxDate; },
            set maxDate(v) { maxDate = v; },
            get onConfirmCallback() { return onConfirmCallback; },
            set onConfirmCallback(v) { onConfirmCallback = v; },
            get isPickerOpen() { return isPickerOpen; },
            set isPickerOpen(v) { isPickerOpen = v; },
            get launcherElement() { return launcherElement; },
            set launcherElement(v) { launcherElement = v; },
        },
    };

    /**
     * Shared opener for a display+native date pair (v2.9.50, Phase 8):
     * seeds the picked date into both fields and notifies native listeners,
     * so the seven copy-paste call sites share one shape. Extra per-site
     * work goes in onSelect; callers whose native field already has a
     * 'change' listener (SS maturity/loan dates) pass no onSelect — the
     * listener does their work. ES's old manual format (formatDisplayDate
     * + formatISODate) is exactly what seedDateField writes, so it uses
     * this too.
     */
    function openDatePickerFor(displayInput, nativeInput, lang, opts, onSelect) {
        openDatePicker(displayInput, lang, (selectedDate) => {
            if (selectedDate) {
                seedDateField(selectedDate, nativeInput, displayInput);
                if (nativeInput) nativeInput.dispatchEvent(new Event('change'));
                if (typeof onSelect === 'function') onSelect(selectedDate);
            }
        }, opts);
    }

    // Expose globally
    window.openDatePicker = openDatePicker;
    window.openDatePickerFor = openDatePickerFor;
    window.isDatePickerOpen = () => isPickerOpen;

})();