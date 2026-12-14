// js/export.js - Export & Print Utilities (Print/PDF & Excel XLSX)
// Standalone module for handling report generation, printing, and Excel exports

(function () {
    'use strict';

    let _exportAppState = null;
    let _exportDateInputs = null;
    let excelJsLoadPromise = null;

/**
 * Initialize the Export module with application state and inputs
 * @param {Object} appState - Global application state
 * @param {Object} dateInputs - Reference to date input fields
 */
function initExport(appState, dateInputs) {
    _exportAppState = appState;
    _exportDateInputs = dateInputs;
}

// v2.9.52 (F3, warn-only): the shown result is stale when the inputs
// changed after the last Calculate. _exportAppState is the live AppState
// (initExport receives it by reference), so the flag is read live here.
function isStaleResult(appState) {
    return !!(appState && appState.isStale);
}

/**
 * Accessible polite screen-reader announcer for export actions
 * @param {string} msg - Announcement message
 */
function announceExportStatus(msg) {
    if (typeof announceLiveStatus === 'function') {
        announceLiveStatus('export-live-region', msg);
        return;
    }
    const liveRegion = document.getElementById('export-live-region');
    if (!liveRegion || !msg) return;
    liveRegion.textContent = '';
    setTimeout(() => {
        liveRegion.textContent = msg;
    }, 50);
}

/**
 * Yields execution back to the browser's main thread to prevent INP stalls
 * and allow UI components (spinners, toasts) to paint before heavy operations.
 * @returns {Promise<void>}
 */
function yieldToMain() {
    if (typeof window !== 'undefined' && 'scheduler' in window && typeof window.scheduler.yield === 'function') {
        return window.scheduler.yield();
    }
    return new Promise(resolve => setTimeout(resolve, 0));
}

/**
 * Lazy load ExcelJS library on first use
 * v2.10.0: ExcelJS replaces the old CE writer (0.20.3). The old writer
 * silently drops ALL cell styles on write (proven 2026-12-04, even with
 * cellStyles:true) — only number formats, merges, widths and sheet
 * direction survived, so the exported file opened plain in real Excel.
 * ExcelJS writes styles, so the formatted sheet the user asked for is
 * actually formatted. Same lazy pattern as the old loader before it.
 * @returns {Promise} Resolves when ExcelJS is loaded
 */
function loadExcelJS() {
    if (excelJsLoadPromise) return excelJsLoadPromise;
    if (typeof ExcelJS !== 'undefined') return Promise.resolve();

    excelJsLoadPromise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = './exceljs.min.js';
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => {
            excelJsLoadPromise = null; // Allow retry
            reject(new Error('Failed to load ExcelJS library'));
        };
        document.head.appendChild(script);
    });
    return excelJsLoadPromise;
}

/**
 * Download a workbook buffer as a .xlsx file (Blob + anchor click).
 * @param {ArrayBuffer} buffer - Workbook bytes from writeBuffer()
 * @param {string} filename - Download filename
 */
function downloadWorkbook(buffer, filename) {
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
}

// v2.9.58: A4 printable geometry (96 CSS px per inch). The schedule
// heading's page break is CONDITIONAL — the user often prints the summary
// alone (page 1 only), so a long schedule must still start on a fresh
// page; but when summary + schedule fit on one A4 page the break wastes
// half a page. Measure the print document's total height against one
// A4 page's printable height and drop the break only when everything
// fits. Any measurement failure keeps the break (pre-v2.9.58 behaviour).
const PRINT_PAGE_CONTENT_HEIGHT_PX = 1047; // A4 297mm minus 2x1cm @page margins
const PRINT_MEASURE_WIDTH_PX = 718; // A4 210mm minus 2x1cm @page margins
function applyConditionalScheduleBreak(doc) {
    if (!doc) return false;
    const h2 = doc.getElementById('print-schedule-title');
    if (!h2) return false;
    let fits = false;
    try { fits = doc.body.scrollHeight <= PRINT_PAGE_CONTENT_HEIGHT_PX; } catch (e) { fits = false; }
    if (fits) {
        h2.style.breakBefore = '';
        h2.style.pageBreakBefore = '';
    }
    return fits;
}

/**
 * Constructs and styles the printable HTML document inside the print iframe
 * Separates print DOM generation and CSS layout from print execution.
 * @param {Document} doc - iframe document
 * @param {Object} options - Cloned DOM nodes and language {summaryClone, scheduleClone, disclaimerClone, lang}
 */
function buildPrintReportHtmlDocument(doc, { summaryClone, scheduleClone, disclaimerClone, lang, stale }) {
    const safeLang = lang === 'ar' ? 'ar' : 'en';
    const html = doc.documentElement;
    html.lang = safeLang;
    html.dir = safeLang === 'ar' ? 'rtl' : 'ltr';
    html.className = 'light';

    const head = doc.head;
    const meta = doc.createElement('meta');
    meta.setAttribute('charset', 'UTF-8');
    head.appendChild(meta);

    const title = doc.createElement('title');
    title.textContent = 'Loan Report';
    head.appendChild(title);

    // Clone styles
    document.querySelectorAll('link[rel="stylesheet"]').forEach(link => head.appendChild(link.cloneNode(true)));
    document.querySelectorAll('style').forEach(style => head.appendChild(style.cloneNode(true)));

    const printStyles = doc.createElement('style');
    printStyles.textContent = `
        body { background-color: white !important; color: black !important; padding: 0.5rem 2rem; font-family: system-ui; }
        html { background-color: #ffffff !important; }
        .print-container { max-width: 800px; margin: 0 auto; display: block; }
        * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
        #summary-section { background: white !important; border: 2px solid #000; border-radius: 12px; color: black !important; box-shadow: none !important; margin-bottom: 1rem; padding: 0.5rem 1rem 0.25rem !important; }
        #summary-section * { color: black !important; text-shadow: none !important; }
        #summary-section .absolute { display: none !important; }
        /* Beta 2.10.14: the tab bar is navigation chrome, never printed. */
        #app-tab-bar { display: none !important; }
        
        /* Added Disclaimer Styling */
        #assumptions-panel { 
            border: 1px solid #e5e7eb !important; 
            background-color: #f9fafb !important; 
            margin-top: 0 !important; 
            margin-bottom: 0.5rem !important; 
            padding: 0.375rem 0.75rem !important;
            page-break-inside: avoid;
            color: #6b7280 !important;
            font-size: 0.75rem !important;
        }

        /* v2.10.1: print compaction — the AR advanced 66-row summary +
           assumptions exceed one A4 page on the user's phone (5 pages,
           summary spilling to p.2); the same doc fits here, so the margin
           is thin. Tighten the print clone ONLY (screen untouched). */
        #summary-section > div.relative { margin-bottom: 0.25rem !important; padding-bottom: 0 !important; }
        #summary-section h3 { font-size: 1.25rem !important; }
        .summary-hero { padding: 0 0 0.25rem !important; }
        .summary-hero-value { font-size: 1.75rem !important; }
        /* v2.10.2: pin the summary grid EXPLICITLY — the linked
           stylesheets (app.css/Tailwind) do not participate in the
           real print layout (proven: the user's v2.10.1 print shows
           the hero right-aligned and every item on its own line,
           while the live iframe measures display:grid with 0px
           columns from its 0-width viewport). The live-iframe probe
           DID see the sheets loaded with rules, so the failure is
           print-layout-specific — the inline printStyles pins are
           the robust fix (same pattern as the 14px SVG pin, which
           works in the user's real print). */
        .summary-grid { display: grid !important; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important; gap: 0.5rem !important; align-items: start !important; margin-bottom: 0.25rem !important; }
        .summary-grid.items-center { align-items: center !important; }
        .summary-grid > * { min-width: 0 !important; overflow-wrap: anywhere !important; }
        #summary-section .col-span-2 { grid-column: span 2 !important; }
        .summary-grid .text-center { text-align: center !important; }
        .summary-grid .text-end { text-align: end !important; }
        .summary-hero { text-align: center !important; }
        .summary-hero-label { font-size: 0.75rem !important; }
        .summary-hero-value { font-weight: 800 !important; }
        #summary-section .text-xl { font-size: 1.25rem !important; line-height: 1.5 !important; }
        #summary-section .text-2xl { font-size: 1.5rem !important; line-height: 1.4 !important; }
        #summary-section .font-medium { font-weight: 500 !important; }
        #summary-section .font-bold { font-weight: 700 !important; }
        #summary-section .font-extrabold { font-weight: 800 !important; }
        #summary-section .uppercase { text-transform: uppercase !important; }
        #summary-section .mb-1 { margin-bottom: 0.25rem !important; }
        /* v2.10.2: the assumptions grid is a Tailwind grid too — pin it
           2-column like the screen (the user's print flows it as one
           full-width column). */
        #assumptions-panel .grid { display: grid !important; grid-template-columns: 1fr 1fr !important; column-gap: 1rem !important; }
        /* v2.10.3: summary + assumptions must ALWAYS be together on p.1.
           Root cause (probe_v2103_measure.js): in the REAL print the
           linked stylesheets do not participate, so Tailwind's preflight
           (margin: 0 on p/h3) is missing and every <p>/<h3> in the
           summary gets ~1em default margins — ~261px of pure vertical
           whitespace, pushing the assumptions panel (break-inside: avoid)
           to p.2 even though p.1 looks ~40% empty. Replicate preflight
           for the print clone and pin the remaining spacing so the fit
           has margin in BOTH models (stripped = faithful, loaded = extra
           slack). Screen untouched. */
        #summary-section p, #summary-section h3, #assumptions-panel p, #assumptions-panel h4 { margin: 0 !important; }
        #summary-section .space-y-4 > * + * { margin-top: 0.5rem !important; }
        #summary-section .summary-grid > .col-span-2.bg-white\/10 { padding: 0.25rem 0.5rem !important; }
        #assumptions-panel h4 { margin-bottom: 0.25rem !important; }
        #assumptions-panel p { margin-top: 0.25rem !important; padding-top: 0.25rem !important; }
        #print-schedule-title { margin-top: 0 !important; margin-bottom: 1rem !important; }
        /* v2.10.1: pin the assumptions-panel header SVG to 14px — it lost
           its Tailwind w-3.5/h-3.5 size in the print iframe and rendered
           as a giant icon (proven: with tailwind.css unloaded from the
           iframe it measures 718x718 and pushes the assumptions to p.2).
           This inline rule cannot fail the way the stylesheet can. */
        #assumptions-panel h4 svg { width: 14px !important; height: 14px !important; }
        /* v2.10.1: make the print summary's typography independent of
           Tailwind too — without it the text-xs/text-lg sizes fall back
           to 16px and the summary grows past one page. The classes are
           in the markup either way; these rules fix their sizes. */
        #summary-section .text-xs { font-size: 0.75rem !important; line-height: 1.25 !important; }
        #summary-section .text-sm { font-size: 0.875rem !important; line-height: 1.4 !important; }
        #summary-section .text-lg { font-size: 1.125rem !important; line-height: 1.5 !important; }

        .summary-divider { background-color: #ccc !important; height: 1px !important; margin: 3px 0 !important; grid-column: span 2 !important; }
        
        /* Reset Tailwind CSS shadow variables */
        * {
            --tw-shadow: 0 0 #0000 !important;
            --tw-ring-shadow: 0 0 #0000 !important;
            --tw-ring-offset-shadow: 0 0 #0000 !important;
        }
        
        /* Reset ONLY container DIVs - NOT table/tr/td/th */
        #schedule-container,
        #schedule-container > div,
        #schedule-container > div > div,
        .table-container { 
            border: none !important; 
            box-shadow: none !important; 
            overflow: visible !important; 
            max-height: none !important;
        }
        
        /* Remove divide-y effect (border-top on rows) */
        tbody tr { border-top: none !important; }
        table { border-collapse: collapse; width: 100%; border: none !important; font-size: 10pt; }
        thead, tbody, tr, th, td { position: static !important; overflow: visible !important; }
        thead { display: table-header-group !important; }
        tbody { display: table-row-group !important; }
        tr { display: table-row !important; break-inside: avoid; page-break-inside: avoid; }
        th, td { display: table-cell !important; }
        thead th { 
            background-color: #f3f4f6 !important; 
            color: #000 !important; 
            border-bottom: 2px solid #000 !important; 
            font-weight: bold !important; 
            text-align: center !important; 
        }
        tbody td { border-bottom: 1px solid #e5e7eb !important; padding: 6px 8px !important; text-align: center !important; }
        thead th:not(:first-child), tbody td:not(:first-child) { text-align: right !important; }
        table th.hidden, table td.hidden { display: table-cell !important; }
        .info-icon,
        #period-reconcile-card,
        #target-reconcile-card,
        #calculation-fingerprint,
        .sched-detail-row,
        button {
            display: none !important;
        }
        .summary-collapse-wrapper:not(.expanded) {
            display: none !important;
            height: 0 !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: hidden !important;
        }
        #close-schedule-btn, #copy-summary-btn { display: none !important; }
        [data-stamp-col] { color: #7c3aed !important; }
        .bg-purple-50, .bg-purple-100\\/50 { background-color: #faf5ff !important; }
        .text-purple-600, .text-purple-700, .text-purple-400 { color: #7c3aed !important; }
        @page { size: A4; margin: 1cm; }
        .no-print { display: none !important; }
        .stale-print-note { border: 2px solid #d97706 !important; background-color: #fffbeb !important; color: #92400e !important; font-weight: bold !important; padding: 0.75rem 1rem !important; border-radius: 8px !important; margin-bottom: 1.5rem !important; text-align: center !important; font-size: 0.875rem !important; }
    `;
    head.appendChild(printStyles);

    const body = doc.body;
    body.className = 'lang-ready';

    // Clean up summaryClone and scheduleClone for a clean, professional printed document
    summaryClone.querySelectorAll('.info-icon').forEach(el => el.remove());
    summaryClone.querySelectorAll('.summary-collapse-wrapper:not(.expanded)').forEach(el => el.remove());
    summaryClone.querySelectorAll('button').forEach(el => el.remove());
    summaryClone.querySelector('#period-reconcile-card')?.remove();
    summaryClone.querySelector('#target-reconcile-card')?.remove();
    summaryClone.querySelector('#summary-final-inst-container')?.remove(); // v2.9.60: screen-only note
    summaryClone.querySelector('#calculation-fingerprint')?.remove();

    scheduleClone.querySelectorAll('.info-icon').forEach(el => el.remove());
    scheduleClone.querySelectorAll('.sched-detail-row').forEach(el => el.remove());
    scheduleClone.querySelectorAll('button').forEach(el => el.remove());

    const container = doc.createElement('div');
    container.className = 'print-container';

    // Add Header
    const h2 = doc.createElement('h2');
    h2.id = 'print-schedule-title';
    h2.className = 'text-xl font-bold mb-4 mt-8';
    h2.style.cssText = 'text-align: center; break-before: page; page-break-before: always;';
    h2.textContent = t(lang, 'scheduleTitle');

    // v2.9.52 (F3, warn-only): the printed report carries the stale
    // marker at the top, so a stale printout can never be presented as current.
    if (stale) {
        const note = doc.createElement('div');
        note.className = 'stale-print-note';
        note.textContent = t(lang, 'staleExportWarning');
        container.appendChild(note);
    }

    container.appendChild(summaryClone);
    if (disclaimerClone) container.appendChild(disclaimerClone);
    container.appendChild(h2);

    const tableWrapper = doc.createElement('div');
    tableWrapper.className = 'w-full';
    tableWrapper.appendChild(scheduleClone);
    container.appendChild(tableWrapper);

    // Footer
    const footer = doc.createElement('div');
    footer.style.cssText = 'margin-top: 2rem; padding-top: 1rem; text-align: center; font-size: 0.75rem; color: #64748b; border-top: 1px solid #cbd5e1; font-family: inherit;';

    const dateFormatted = formatDateTime(new Date());

    const isAr = safeLang === 'ar';
    const appTitle = isAr ? 'حاسبة القروض' : 'Loan Calculator';
    const genLabel = isAr ? 'تم الاستخراج بواسطة' : 'Generated by';
    const dateLabel = isAr ? 'تاريخ الطباعة:' : 'Printed:';

    footer.innerHTML = `<span>${genLabel} <strong>${appTitle}</strong></span> • <span>${dateLabel} <bdi dir="ltr" style="font-weight: 600; font-family: inherit;">${dateFormatted}</bdi></span>`;
    container.appendChild(footer);

    body.appendChild(container);
}

/**
 * Executes print with Android WebView bridge fallback.
 * Inside native Android WebViews, iframe.contentWindow.print() often fails silently.
 * This bridge projects the styled printable HTML into #android-native-print-host
 * and invokes top-level window.print(), cleaning up on afterprint.
 * @param {HTMLIFrameElement} printFrame - The print iframe
 * @param {Document} printDoc - The prepared iframe document
 */
function triggerPrintWithAndroidFallback(printFrame, printDoc) {
    const isAndroidWebView = /wv|Android.*Version\/[0-9]+\.[0-9]+|Capacitor/i.test(navigator.userAgent);

    const executeAndroidPrint = () => {
        let printHost = document.getElementById('android-native-print-host');
        if (!printHost) {
            printHost = document.createElement('div');
            printHost.id = 'android-native-print-host';
            document.body.appendChild(printHost);
        }

        const stylesHtml = Array.from(printDoc.head.querySelectorAll('style, link[rel="stylesheet"]'))
            .map(el => el.outerHTML)
            .join('\n');

        printHost.innerHTML = stylesHtml + printDoc.body.innerHTML;
        document.body.classList.add('is-printing-android');

        const cleanup = () => {
            document.body.classList.remove('is-printing-android');
            if (printHost) printHost.innerHTML = '';
            window.removeEventListener('afterprint', cleanup);
        };

        window.addEventListener('afterprint', cleanup);
        window.print();
        setTimeout(cleanup, 2500);
    };

    if (isAndroidWebView) {
        executeAndroidPrint();
    } else {
        try {
            printFrame.contentWindow.focus();
            printFrame.contentWindow.print();
        } catch (printErr) {
            console.warn("Iframe print failed, falling back to Android/native print bridge:", printErr);
            executeAndroidPrint();
        }
    }
}

/**
 * Handle print action for loan schedule and summary report
 */
async function printReport() {
    const appState = _exportAppState || (typeof AppState !== 'undefined' ? AppState : null);
    if (!appState || !appState.schedule || !appState.schedule.rows || appState.schedule.rows.length === 0) return;
    const frame = document.getElementById('print-frame');
    if (!frame) return;

    // Flush any pending schedule chunk renders before cloning DOM
    const schedBody = document.getElementById('schedule-body');
    if (schedBody && typeof schedBody._flushChunking === 'function') {
        schedBody._flushChunking();
    }

    const pdfBtn = document.getElementById('export-pdf-button');
    const spinner = pdfBtn?.querySelector('.export-spinner');
    const icon = pdfBtn?.querySelector('.export-icon');
    const textSpan = pdfBtn?.querySelector('.export-text');

    const setPdfLoading = (loading) => {
        if (!pdfBtn) return;
        pdfBtn.disabled = loading;
        pdfBtn.setAttribute('aria-busy', loading ? 'true' : 'false');
        if (spinner) spinner.classList.toggle('hidden', !loading);
        if (icon) icon.classList.toggle('hidden', loading);
        if (textSpan) textSpan.textContent = t(appState.lang, loading ? 'exportingPdf' : 'exportPdfButton');
    };

    setPdfLoading(true);
    await yieldToMain();

    try {
        const doc = frame.contentWindow.document;
        const summaryClone = document.getElementById('summary-section').cloneNode(true);
        const scheduleClone = document.getElementById('schedule-container').cloneNode(true);
        const disclaimerClone = document.getElementById('assumptions-panel')?.cloneNode(true);

        // v2.9.28 (§1.7): the old class-based query matched nothing
        // (the header div carries different padding classes), so the
        // printout kept the on-screen close button. Remove by id instead.
        const existingHeader = scheduleClone.querySelector('#schedule-header');
        if (existingHeader) existingHeader.remove();

        scheduleClone.classList.remove('hidden', 'max-h-0', 'opacity-0');
        scheduleClone.classList.add('block', 'opacity-100');
        scheduleClone.style.marginTop = '2rem';

        const tableContainer = scheduleClone.querySelector('.table-container');
        if (tableContainer) {
            tableContainer.style.maxHeight = 'none';
            tableContainer.style.overflow = 'visible';
            tableContainer.style.border = 'none';
        }

        // Safe DOM Construction for Print (Avoids doc.write XSS sink)
        doc.open();
        doc.write('<!DOCTYPE html><html><head></head><body></body></html>');
        doc.close();

        buildPrintReportHtmlDocument(doc, {
            summaryClone,
            scheduleClone,
            disclaimerClone,
            lang: appState.lang,
            stale: isStaleResult(appState)
        });

        // v2.9.58: conditional schedule break — size the iframe to the
        // A4 printable width so the measurement matches the printed
        // layout, wait for the cloned stylesheets, measure, restore.
        // Any failure keeps the break (the safe default).
        try {
            const prevFrameWidth = frame.style.width;
            frame.style.width = PRINT_MEASURE_WIDTH_PX + 'px';
            await new Promise(resolve => {
                let done = false;
                const finish = () => { if (!done) { done = true; resolve(); } };
                try {
                    if (doc.readyState === 'complete') finish();
                    else frame.addEventListener('load', finish, { once: true });
                } catch (e) { finish(); }
                setTimeout(finish, 500);
            });
            applyConditionalScheduleBreak(doc);
            frame.style.width = prevFrameWidth;
        } catch (e) { /* keep the break */ }

        // Show success toast before opening print dialog so it is clearly visible as dialog opens.
        // v2.9.52 (F3, warn-only): a stale print still prints, but the toast
        // warns instead of congratulating — and the printed file itself
        // carries the marker (buildPrintReportHtmlDocument, below).
        if (isStaleResult(appState)) {
            showToast(t(appState.lang, 'staleExportWarning'), 'warning');
            announceExportStatus(t(appState.lang, 'staleExportWarning'));
        } else {
            showToast(t(appState.lang, 'exportPdfSuccess'), "success");
            announceExportStatus(t(appState.lang, 'exportPdfSuccess'));
        }

        // Allow UI to repaint toast and restore button state before browser modal print dialog pauses JS execution
        setTimeout(() => {
            setPdfLoading(false);
            try {
                triggerPrintWithAndroidFallback(frame, doc);
            } catch (printErr) {
                console.error("Print dialog error:", printErr);
                showToast(t(appState.lang, 'exportPdfError'), "error");
            }
        }, 250);
    } catch (e) {
        console.error(e);
        showToast(t(appState.lang, 'exportPdfError'), "error");
        setPdfLoading(false);
        announceExportStatus(t(appState.lang, 'exportPdfError'));
    }
}

// v2.10.0 (ExcelJS + live formulas): restrained brand-indigo styling for
// the sheet. One indigo header fill, one grey section fill, one amber
// stale fill; no rainbow.
const XL_INDIGO_FILL = 'FF4F46E5';
const XL_GREY_FILL = 'FFF3F4F6';
const XL_AMBER_FILL = 'FFFFF3CD';
const XL_GRID_BORDER = 'FFD1D5DB';
const XL_NOTE_FONT = 'FF6B7280';

/**
 * Exact replica of logic.js days360() (US 30/360) as an Excel formula.
 * DAYS360 was REJECTED for the stub-days cell: two engines disagree on
 * Feb-end starts (Feb 28 -> Mar 31: HyperFormula 31, LibreOffice and the
 * app 30), so a DAYS360 stub would be engine-dependent. This formula
 * re-implements the app's own rules (31st -> 30; Feb-end -> 30; end 31st
 * -> 30 only when the adjusted start is 30; Feb-end end -> 30 only when
 * the start is Feb-end) with DAY/MONTH/YEAR/EOMONTH, which are
 * unambiguous. Verified 36/36 against days360() (see v2100 work notes).
 * @param {string} bookCell - A1 ref of the booking-date cell
 * @param {string} m1Cell - A1 ref of the first-installment-date cell
 * @returns {string} Formula (no leading '=')
 */
function days360Formula(bookCell, m1Cell) {
    const febEnd = (x) => 'AND(MONTH(' + x + ')=2,DAY(' + x + ')=DAY(EOMONTH(' + x + ',0)))';
    const d1adj = 'IF(OR(DAY(' + bookCell + ')=31,' + febEnd(bookCell) + '),30,DAY(' + bookCell + '))';
    const d2adj = 'IF(AND(DAY(' + m1Cell + ')=31,' + d1adj + '=30),30,IF(AND(' + febEnd(m1Cell) + ',' + febEnd(bookCell) + '),30,DAY(' + m1Cell + ')))';
    return '(YEAR(' + m1Cell + ')-YEAR(' + bookCell + '))*360+(MONTH(' + m1Cell + ')-MONTH(' + bookCell + '))*30+((' + d2adj + ')-(' + d1adj + '))';
}

/**
 * Build the loan workbook (ExcelJS): the visible sheet is the loan
 * summary (which also holds the formula inputs) + the live
 * formula-driven schedule + assumptions + notes, and the F3 stale
 * marker when stale. Every money cell is a formula whose cached
 * numbers even before Excel recalculates — and stays correct when the
 * user edits an input in Excel.
 *
 * Formula map (all refs are absolute $F$ addresses in the summary +
 * parameters blocks, except schedule-relative refs):
 * - Installment (summary): ROUND(PMT(rate*freq/12, N, -P), 2) — verified
 *   against the app's annuityPayment to the piaster (9/9 battery cases).
 * - Schedule date: row 1 = IF(advanced, m1, IF(freq=3, 5th of the 4th
 *   month after booking, EDATE(booking, 1))) — the quarterly branch is
 *   the app's getNextQuarterlyDate rule (§7.1 schedule rule), NOT the
 *   monthly addMonthsClamped(booking, 1); later rows = EDATE(row-1 date,
 *   (m-1)*freq) — EDATE clamps month-ends exactly like addMonthsClamped
 *   (verified; LibreOffice confirms the leap-Feb clamp to Feb 29, which
 *   HyperFormula 2.6 gets wrong — see v2100 notes).
 * - Interest: row 1 advanced = ROUND(P*rate*stubDays/360, 2) (stubDays is
 *   the days360Formula helper cell); otherwise ROUND(opening*rate*freq/12, 2).
 * - Principal: rows before the last = MIN(installment - interest,
 *   opening); row 1 uses the STANDARD interest (not the stub) for the
 *   installment-minus-interest term, exactly like generateSchedule's
 *   standardPrincipalInt; the last row = opening (reproduces the
 *   final-installment adjustment).
 * - Installment (schedule) = principal + interest; remaining = opening -
 *   principal; opening (row > 1) = previous remaining.
 * - Summary totals: total interest = SUM(interest col), total payment =
 *   SUM(installment col), flat rate = ROUND(TI/P/(N*freq/12), 4) (the
 *   app's FR is toFixed(2) of the percent, i.e. 4 decimals of the ratio).
 * - Stamps are the app's computed VALUES, not formulas: the quarterly
 *   rule (highest opening balance per quarter, multiple quarter-ends per
 *   period, processed-quarters set) does not map cleanly to per-cell
 *   formulas without fragile helper machinery. The summary total stamp
 *   is still a live SUM over the stamp column.
 *
 * Visible layout (v2.10.2): title → summary (the formula inputs) →
 * schedule header immediately after the summary (no title row, no blank
 * row) → schedule → assumptions → footer (version + date). The
 * parameters block (frequency, first-installment date, advanced flag,
 * stub-days helper, stamp/admin rates) lives in HIDDEN rows at the very
 * bottom, after the footer — the sheet reads like the print/screen
 * summary, not a standalone calculator. The F3 stale marker, when
 * present, still goes last, after the hidden parameters.
 * KNOWN LIMIT (also noted in the sheet): changing N in Excel updates the
 * installment (PMT references N) but the schedule row count is fixed —
 * re-export for a different period.
 *
 * @param {Object} appState - Live AppState (schedule + lastRes)
 * @param {boolean} stale - Whether the shown result is stale (F3)
 * @returns {ExcelJS.Workbook} The built workbook (not yet written)
 */
function buildLoanWorkbook(appState, stale) {
    const l = appState.lang;
    const res = appState.lastRes;
    const isRTL = l === 'ar';
    const rows = appState.schedule.rows;
    const hasAnyStamps = rows.some(r => r.hasStamp && r.stamp > 0);
    const isAdvanced = !!document.getElementById('advanced-toggle')?.checked;
    const freq = res.freq || 1;
    const appVersion = (typeof self !== 'undefined' && self.APP_VERSION) ? self.APP_VERSION : '';
    const lastCol = hasAnyStamps ? 8 : 7;
    const lastColLetter = hasAnyStamps ? 'H' : 'G';
    const alignStart = isRTL ? 'right' : 'left';
    const alignEnd = isRTL ? 'left' : 'right';

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Loan Calculation');
    // NOTE: assign the complete columns array at once — pushing a plain
    // object into ws.columns afterwards breaks the writer (it expects
    // Column models and throws `e.equivalentTo is not a function`).
    const cols = [
        { width: 6 }, { width: 15 }, { width: 16 }, { width: 16 },
        { width: 14 }, { width: 14 }, { width: 16 },
    ];
    if (hasAnyStamps) cols.push({ width: 14 });
    ws.columns = cols;

    const labelStyle = { font: { bold: true }, alignment: { horizontal: alignStart, vertical: 'middle' } };
    const valueStyle = { alignment: { horizontal: 'right', vertical: 'middle' } };
    const moneyFmt = '#,##0.00';
    const rateFmt = '0.00%';
    const intFmt = '0';
    const dateFmt = 'dd/mm/yyyy';
    const thinBorder = {
        top: { style: 'thin', color: { argb: XL_GRID_BORDER } },
        left: { style: 'thin', color: { argb: XL_GRID_BORDER } },
        bottom: { style: 'thin', color: { argb: XL_GRID_BORDER } },
        right: { style: 'thin', color: { argb: XL_GRID_BORDER } },
    };
    const mergeRow = (row, from, to) => { ws.mergeCells(from + row + ':' + to + row); };
    const setLabel = (row, text) => {
        mergeRow(row, 'A', 'E');
        const c = ws.getCell('A' + row);
        c.value = text;
        c.font = labelStyle.font;
        c.alignment = labelStyle.alignment;
    };
    const setValue = (row, value, numFmt) => {
        const c = ws.getCell('F' + row);
        c.value = value;
        if (numFmt) c.numFmt = numFmt;
        c.alignment = valueStyle.alignment;
        return c;
    };
    const setFormula = (cell, formula, result, numFmt) => {
        cell.value = { formula: formula, result: result };
        if (numFmt) cell.numFmt = numFmt;
    };
    const sectionHeader = (row, text) => {
        mergeRow(row, 'A', lastColLetter);
        const c = ws.getCell('A' + row);
        c.value = text;
        c.font = { bold: true, size: 12 };
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL_GREY_FILL } };
        c.alignment = { horizontal: alignStart, vertical: 'middle' };
    };

    // ---- Summary block (v2.10.1: the summary rows ARE the inputs) ----
    // v2.10.0 kept a separate inputs block AND a summary that repeated it
    // as =refs (amount/rate/period/booking-date appeared twice — the
    // user's review finding). The summary now holds the inputs itself:
    // P/R/N/booking are plain editable values, and the schedule formulas
    // reference the summary cells. The compact parameters block below
    // holds only what is NOT in the summary.
    let r = 1;
    mergeRow(r, 'A', lastColLetter);
    const titleCell = ws.getCell('A' + r);
    titleCell.value = t(l, 'summaryTitle');
    titleCell.font = { bold: true, size: 14 };
    titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
    r++;

    const dateVal = _exportDateInputs?.startNative?.value || document.getElementById('start-date-native')?.value;
    // parseISODate is a top-level function in date-utils.js, loaded before
    // export.js by the defer order — no typeof guard (Phase 1 deleted the
    // redundant class-(c) guards; this one would be the same).
    const bookingDate = (dateVal && parseISODate(dateVal)) || new Date();
    const stampRateVal = Number.parseFloat(document.getElementById('stamp-rate')?.value) || 0;
    const adminVal = Number.parseFloat(document.getElementById('admin-fees')?.value) || 0;
    // ---- Row layout (v2.10.2): the visible sheet is title → summary →
    // schedule → assumptions → footer; the parameters block lives in
    // HIDDEN rows at the very bottom (after the footer). The F3 stale
    // marker, when present, still goes last, after the hidden
    // parameters. All row numbers are computed up front, because the
    // schedule + summary formulas reference the parameter cells.
    const hasStampRow = !!(res.totalStamp && res.totalStamp > 0);
    const nSummaryRows = 7
        + (isAdvanced ? 3 : 0)          // admin fees, net loan, first installment
        + (hasStampRow ? 1 : 0)         // total stamp
        + (isAdvanced ? 1 : 0)          // booking date
        + 3;                            // final installment, end date, loan type
    const sumFirstRow = 2;              // row 1 = title
    const sumLastRow = sumFirstRow + nSummaryRows - 1;
    // Schedule header immediately after the summary (no title row, no
    // blank row — the sheet reads like the print/screen summary).
    const schedHeaderRow = sumLastRow + 1;
    const schedFirstRow = schedHeaderRow + 1;
    const schedLastRow = schedFirstRow + rows.length - 1;
    // Assumptions: blank, title, lines, blank, disclaimer, 2 notes, footer.
    const nAsmLines = 3
        + ((stampRateVal > 0 && res.totalStamp > 0) ? 1 : 0)
        + ((isAdvanced && adminVal > 0) ? 1 : 0);
    const asmBlankRow = schedLastRow + 1;
    const asmTitleRow = asmBlankRow + 1;
    const asmFirstLineRow = asmTitleRow + 1;
    const asmLastLineRow = asmFirstLineRow + nAsmLines - 1;
    const asmBlank2Row = asmLastLineRow + 1;
    const asmDisclaimerRow = asmBlank2Row + 1;
    const asmNote1Row = asmDisclaimerRow + 1;
    const asmNote2Row = asmNote1Row + 1;
    const footerRow = asmNote2Row + 1;
    // Parameters block (hidden): header, then the params. (No blank
    // separator row: ExcelJS drops `hidden` on rows without cells,
    // so a blank separator could not be hidden — the header follows
    // the footer directly.)
    const paramHeaderRow = footerRow + 1;
    const inR = {};
    let _pr = paramHeaderRow + 1;
    inR.freq = _pr++;
    inR.m1 = _pr++;
    inR.adv = _pr++;
    if (!isAdvanced) inR.book = _pr++;
    inR.stub = _pr++;
    if (stampRateVal > 0) inR.stampRate = _pr++;
    if (isAdvanced) inR.adminRate = _pr++;
    const paramLastRow = _pr - 1;
    // Stale marker (when present): blank + marker, after the hidden params.
    const staleRow = stale ? paramLastRow + 2 : 0;

    const sumR = {};
    const summaryRow = (label, value, numFmt) => {
        setLabel(r, label);
        setValue(r, value, numFmt);
        r++;
        return r - 1;
    };
    // The summary's own P/R/N/booking cells are the editable inputs
    // (plain values); the formulas below reference them.
    sumR.P = summaryRow(t(l, 'loanAmountLabel'), res.P, moneyFmt);
    sumR.R = summaryRow(t(l, 'interestRateLabel'), res.R / 100, rateFmt);
    sumR.N = summaryRow(t(l, 'loanPeriodLabel'), res.N, intFmt);
    // Installment / flat rate / fees / net loan need the parameters block
    // (frequency, admin rate), built below: write the cached value now
    // and back-fill the formula via the deferred list (same pattern as
    // the schedule-dependent totals).
    const deferred = [];
    sumR.M = summaryRow(t(l, freq === 3 ? 'quarterlyInstallmentLabel' : 'monthlyInstallmentLabel'), res.M, moneyFmt);
    sumR.TI = summaryRow(t(l, 'totalInterestLabel'), res.TI, moneyFmt);
    sumR.total = summaryRow(t(l, 'totalSumLabel'), res.P + res.TI, moneyFmt);
    sumR.FR = summaryRow(t(l, 'flatRateLabel'), parseFloat(res.FR || '0') / 100, rateFmt);
    let feesRow = 0;
    if (isAdvanced) {
        const fees = (res.P * adminVal) / 100;
        // v2.10.1: the label carries the rate ("Admin Fees (1.5%)"), as
        // the app builds it — v2.10.0 reused the bare "(%)" label for an
        // AMOUNT value (2,250.00).
        const adminLabel = adminVal > 0
            ? t(l, 'adminFeesLabel').replace(' (%)', '') + ' (' + adminVal + '%)'
            : t(l, 'adminFeesLabel').replace(' (%)', '');
        feesRow = summaryRow(adminLabel, fees, moneyFmt);
        sumR.netLoan = summaryRow(t(l, 'netLoanLabel'), res.P - fees, moneyFmt);
        sumR.firstInst = summaryRow(t(l, 'firstInstAmountLabel'), res.m1_Payment, moneyFmt);
    }
    if (res.totalStamp && res.totalStamp > 0) {
        sumR.stamp = summaryRow(t(l, 'totalStampLabel'), res.totalStamp, moneyFmt);
    }
    if (isAdvanced) {
        sumR.book = summaryRow(t(l, 'bookingDateLabel'), bookingDate, dateFmt);
    }
    sumR.finalInst = summaryRow(t(l, 'finalInstAmountLabel'), res.finalPayment, moneyFmt);
    sumR.endDate = summaryRow(t(l, 'loanEndDateLabel'), rows[rows.length - 1].rawDate, dateFmt);
    summaryRow(t(l, 'loanTypeLabel'),
        t(l, appState.loanType === 'secured' ? 'loanTypeSecured' : 'loanTypeUnsecured'));

    // Absolute refs into the summary block (the formulas' vocabulary).
    const P = '$F$' + sumR.P, R = '$F$' + sumR.R, N = '$F$' + sumR.N;
    const M = '$F$' + sumR.M;

    // ---- Parameters block: NOT written here any more (v2.10.2) ----
    // The parameters (frequency, first-installment date, advanced flag,
    // stub-days helper, stamp/admin rates) live in HIDDEN rows at the
    // very bottom of the sheet (written after the footer, below). Their
    // row numbers were computed up front (inR), so the formulas below
    // already reference them.
    // Absolute refs into the parameters block.
    const FREQ = '$F$' + inR.freq, M1 = '$F$' + inR.m1;
    const ADV = '$F$' + inR.adv, STUB = '$F$' + inR.stub;
    const BOOK = '$F$' + (isAdvanced ? sumR.book : inR.book);
    // Deferred summary formulas that need the parameters block (applied
    // after the schedule is built, with the other deferred formulas).
    deferred.push(['F' + sumR.M, 'ROUND(PMT(' + R + '*' + FREQ + '/12,' + N + ',-' + P + '),2)']);
    deferred.push(['F' + sumR.FR, 'IF(AND(' + P + '>0,' + N + '*' + FREQ + '>0),ROUND($F$' + sumR.TI + '/' + P + '/(' + N + '*' + FREQ + '/12),4),0)']);
    if (isAdvanced) {
        deferred.push(['F' + feesRow, P + '*$F$' + inR.adminRate]);
        deferred.push(['F' + sumR.netLoan, P + '-$F$' + feesRow]);
    }

    // ---- Schedule block ----
    // v2.10.2: the schedule header follows the summary immediately —
    // no blank row, no title row (the sheet reads like the print/screen
    // summary: loan data above, table below). The header row was
    // computed up front; r must already be there.
    if (r !== schedHeaderRow) throw new Error('v2.10.2 layout drift: summary ended at r=' + r + ', header expected at ' + schedHeaderRow);
    const headers = hasAnyStamps
        ? [t(l, 'colMonth'), t(l, 'colDate'), t(l, 'colInstallment'), t(l, 'colBalance'), t(l, 'colInterest'), t(l, 'colPrincipal'), t(l, 'colRemaining'), t(l, 'totalStampLabel')]
        : [t(l, 'colMonth'), t(l, 'colDate'), t(l, 'colInstallment'), t(l, 'colBalance'), t(l, 'colInterest'), t(l, 'colPrincipal'), t(l, 'colRemaining')];
    headers.forEach((h, c) => {
        const cell = ws.getCell(r, c + 1);
        cell.value = h;
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL_INDIGO_FILL } };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = thinBorder;
    });
    r++;
    if (r !== schedFirstRow || r + rows.length - 1 !== schedLastRow) throw new Error('v2.10.2 layout drift: schedule rows start at r=' + r + ', expected ' + schedFirstRow);
    rows.forEach((row, i) => {
        const isFirst = i === 0;
        const isLast = i === rows.length - 1;
        const rr = r + i;
        // No.: plain index.
        const noCell = ws.getCell('A' + rr);
        noCell.value = row.m;
        noCell.numFmt = intFmt;
        noCell.alignment = { horizontal: 'center', vertical: 'middle' };
        noCell.border = thinBorder;
        // Date: row 1 = IF(advanced, m1, IF(freq=3, 5th of the 4th month
        // after booking, EDATE(booking, 1))) — the quarterly branch is
        // getNextQuarterlyDate (§7.1 schedule rule); later rows =
        // EDATE(row-1 date, (m-1)*freq). EDATE clamps month-ends like
        // addMonthsClamped (verified, incl. the leap-Feb clamp).
        const dateCell = ws.getCell('B' + rr);
        const dateFormula = isFirst
            ? 'IF(' + ADV + ',' + M1 + ',IF(' + FREQ + '=3,DATE(YEAR(' + BOOK + '),MONTH(' + BOOK + ')+4,5),EDATE(' + BOOK + ',1)))'
            : 'EDATE($B$' + schedFirstRow + ',(A' + rr + '-1)*' + FREQ + ')';
        setFormula(dateCell, dateFormula, row.rawDate, dateFmt);
        dateCell.border = thinBorder;
        // Opening balance: row 1 = P; later rows = previous remaining.
        const balCell = ws.getCell('D' + rr);
        setFormula(balCell, isFirst ? P : 'G' + (rr - 1), row.bal, moneyFmt);
        balCell.border = thinBorder;
        // Interest: row 1 advanced = stub formula; otherwise the regular
        // ROUND(opening * rate * freq/12, 2).
        const intCell = ws.getCell('E' + rr);
        const intFormula = isFirst
            ? 'IF(' + ADV + ',ROUND(' + P + '*' + R + '*' + STUB + '/360,2),ROUND(D' + rr + '*' + R + '*' + FREQ + '/12,2))'
            : 'ROUND(D' + rr + '*' + R + '*' + FREQ + '/12,2)';
        setFormula(intCell, intFormula, row.int, moneyFmt);
        intCell.border = thinBorder;
        // Principal: last row = opening (final-installment adjustment);
        // row 1 = MIN(installment - STANDARD interest, opening) — the
        // standard interest, not the stub, exactly like
        // generateSchedule's standardPrincipalInt; other rows =
        // MIN(installment - interest, opening).
        const prinCell = ws.getCell('F' + rr);
        let prinFormula;
        if (isLast) {
            prinFormula = 'D' + rr;
        } else if (isFirst) {
            prinFormula = 'MIN(' + M + '-ROUND(' + P + '*' + R + '*' + FREQ + '/12,2),D' + rr + ')';
        } else {
            prinFormula = 'MIN(' + M + '-E' + rr + ',D' + rr + ')';
        }
        setFormula(prinCell, prinFormula, row.prin, moneyFmt);
        prinCell.border = thinBorder;
        // Installment = principal + interest; remaining = opening - principal.
        const instCell = ws.getCell('C' + rr);
        const instVal = row.inst !== undefined ? row.inst : (row.prin + row.int);
        setFormula(instCell, 'F' + rr + '+E' + rr, instVal, moneyFmt);
        instCell.border = thinBorder;
        const remCell = ws.getCell('G' + rr);
        setFormula(remCell, 'D' + rr + '-F' + rr, row.rem, moneyFmt);
        remCell.border = thinBorder;
        // Stamp: the app's computed VALUE (see the doc comment on
        // buildLoanWorkbook) — the quarterly rule does not map cleanly
        // to per-cell formulas.
        if (hasAnyStamps) {
            const stampCell = ws.getCell('H' + rr);
            stampCell.value = (row.hasStamp && row.stamp > 0) ? row.stamp : '';
            stampCell.numFmt = moneyFmt;
            stampCell.border = thinBorder;
        }
    });
    r = schedLastRow + 1;

    // ---- Deferred summary formulas (schedule range now known) ----
    deferred.push(['F' + sumR.TI, 'SUM(E' + schedFirstRow + ':E' + schedLastRow + ')']);
    deferred.push(['F' + sumR.total, 'SUM(C' + schedFirstRow + ':C' + schedLastRow + ')']);
    if (sumR.firstInst) deferred.push(['F' + sumR.firstInst, 'C' + schedFirstRow]);
    if (sumR.stamp) deferred.push(['F' + sumR.stamp, 'SUM(H' + schedFirstRow + ':H' + schedLastRow + ')']);
    deferred.push(['F' + sumR.finalInst, 'C' + schedLastRow]);
    deferred.push(['F' + sumR.endDate, 'B' + schedLastRow]);
    deferred.forEach(([addr, formula]) => {
        const cell = ws.getCell(addr);
        const cached = cell.value;
        cell.value = { formula: formula, result: cached };
    });

    // ---- Assumptions block ----
    // v2.9.28 (§1.5): the stamp/fees lines assert claims that are only
    // true when the corresponding input is non-zero — omit them
    // otherwise. The day-count line was reworded after checking
    // logic.js: regular accrual is R/12 per period on the reducing
    // balance; 30/360 applies only to the first period (advanced mode)
    // and to early-settlement accrual.
    r++; // blank row
    mergeRow(r, 'A', lastColLetter);
    const asmTitleCell = ws.getCell('A' + r);
    asmTitleCell.value = t(l, 'assumptionsTitle');
    asmTitleCell.font = { bold: true, size: 12 };
    asmTitleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL_GREY_FILL } };
    asmTitleCell.alignment = { horizontal: alignStart, vertical: 'middle' };
    r++;
    const assumptionLines = [
        [l === 'ar' ? '• طريقة احتساب الفائدة: الرصيد المتناقص (الأقساط المتساوية)' : '• Interest Calculation Method: Reducing Balance (Annuity)'],
        [l === 'ar' ? '• احتساب الفائدة: المعدل السنوي / 12 لكل فترة على الرصيد المتناقص، والفترة الأولى بالأيام 30/360 (في الوضع المتقدم)' : '• Interest accrual: annual rate / 12 per period on the reducing balance; first period day-counted 30/360 (advanced mode)'],
        [l === 'ar' ? '• التقريب: منزلتان عشريتان لكل قسط' : '• Rounding: 2 decimal places per installment'],
    ];
    if (stampRateVal > 0 && res.totalStamp > 0) {
        assumptionLines.push([l === 'ar' ? '• الدمغة: ربع سنوية على أعلى رصيد مستحق' : '• Stamp: Quarterly on highest principal balance']);
    }
    if (isAdvanced && adminVal > 0) {
        assumptionLines.push([l === 'ar' ? '• الرسوم: تُخصم مقدماً، لا يتم إطفاؤها' : '• Fees: Deducted upfront, not amortized']);
    }
    assumptionLines.forEach(([line]) => {
        mergeRow(r, 'A', lastColLetter);
        const c = ws.getCell('A' + r);
        c.value = line;
        c.alignment = { horizontal: alignStart, vertical: 'middle', wrapText: true };
        r++;
    });
    r++; // blank row
    mergeRow(r, 'A', lastColLetter);
    const disclaimerCell = ws.getCell('A' + r);
    disclaimerCell.value = l === 'ar'
        ? 'هذه الحاسبة توفر تقديرات فقط. النتائج ليست موافقة نهائية على القرض.'
        : 'This calculator provides estimates only. Results are not final loan approval.';
    disclaimerCell.alignment = { horizontal: alignStart, vertical: 'middle', wrapText: true };
    r++;
    // Live-sheet notes: the file recalculates in Excel, and the N limit.
    [t(l, 'excelNoteLive'), t(l, 'excelNoteN')].forEach((line) => {
        mergeRow(r, 'A', lastColLetter);
        const c = ws.getCell('A' + r);
        c.value = line;
        c.font = { italic: true, color: { argb: XL_NOTE_FONT } };
        c.alignment = { horizontal: alignStart, vertical: 'middle', wrapText: true };
        r++;
    });

    // v2.10.1: footer — app version + calculation date. They used to be
    // rows among the inputs; they are metadata, not inputs, so they live
    // here at the bottom of the sheet (the F3 stale marker, when present,
    // still goes last, after this row).
    mergeRow(r, 'A', lastColLetter);
    const footerCell = ws.getCell('A' + r);
    const _fd = new Date();
    const _fds = String(_fd.getDate()).padStart(2, '0') + '/' + String(_fd.getMonth() + 1).padStart(2, '0') + '/' + _fd.getFullYear();
    footerCell.value = t(l, 'excelVersionLabel') + ': v' + appVersion + ' • ' + t(l, 'excelCalcDateLabel') + ': ' + _fds;
    footerCell.font = { italic: true, color: { argb: XL_NOTE_FONT } };
    footerCell.alignment = { horizontal: alignStart, vertical: 'middle', wrapText: true };
    r++;

    // ---- Parameters block (v2.10.2): hidden rows at the bottom ----
    // The formula parameters (frequency, first-installment date,
    // advanced flag, stub-days helper, stamp/admin rates) live here,
    // hidden, so the visible sheet is just the summary + the schedule
    // (like the print/screen summary) — no "Advanced Options TRUE"
    // showing. Their row numbers were computed up front (inR); the
    // formulas above already reference them. The F3 stale marker,
    // when present, still goes last, after these rows.
    if (r !== paramHeaderRow) throw new Error('v2.10.2 layout drift: footer ended at r=' + r + ', params expected at ' + paramHeaderRow);
    sectionHeader(paramHeaderRow, t(l, 'excelInputsTitle'));
    const paramRowAt = (row, label, value, numFmt) => {
        setLabel(row, label);
        setValue(row, value, numFmt);
    };
    paramRowAt(inR.freq,
        t(l, 'frequencyLabel') + ' — ' + t(l, freq === 3 ? 'freqQuarterly' : 'freqMonthly'),
        freq, intFmt);
    paramRowAt(inR.m1, t(l, 'firstInstDateLabel'), rows[0].rawDate, dateFmt);
    paramRowAt(inR.adv, t(l, 'advancedToggle'), isAdvanced);
    if (!isAdvanced) paramRowAt(inR.book, t(l, 'bookingDateLabel'), bookingDate, dateFmt);
    // Stub-days helper cell: always present so the Advanced toggle stays
    // live (in non-advanced mode it is days360(booking, row-1 date)).
    setLabel(inR.stub, t(l, 'excelStubDaysLabel'));
    const stubFormula = days360Formula('$F$' + (isAdvanced ? sumR.book : inR.book), '$F$' + inR.m1);
    // days360 is a top-level function in logic.js, loaded before export.js
    // by the defer order — no typeof guard (same Phase 1 reasoning).
    const stubDays = days360(bookingDate, rows[0].rawDate);
    setFormula(setValue(inR.stub, null), stubFormula, stubDays, intFmt);
    if (stampRateVal > 0) paramRowAt(inR.stampRate, t(l, 'stampRateLabel'), stampRateVal / 100, rateFmt);
    if (isAdvanced) paramRowAt(inR.adminRate, t(l, 'adminFeesLabel'), adminVal / 100, rateFmt);
    for (let _hr = paramHeaderRow; _hr <= paramLastRow; _hr++) ws.getRow(_hr).hidden = true;

    // v2.9.52 (F3): a stale export still exports, but the file carries
    // its own marker row at the very end — appended, never inserted, so
    // no existing cell moves. v2.10.0: the marker is now ACTUALLY styled
    // (bold on amber), because ExcelJS writes styles — the old CE writer
    // silently dropped the style.
    if (stale) {
        // (blank row staleRow-1 stays empty; the marker sits at
        // staleRow — last, after the hidden parameters.)
        mergeRow(staleRow, 'A', lastColLetter);
        const markerCell = ws.getCell('A' + staleRow);
        markerCell.value = t(l, 'staleExportWarning');
        markerCell.font = { bold: true };
        markerCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL_AMBER_FILL } };
        markerCell.alignment = { horizontal: alignStart, vertical: 'middle', wrapText: true };
    }

    // ---- Sheet properties ----
    ws.views = [{ rightToLeft: isRTL, state: 'frozen', ySplit: schedHeaderRow }];
    ws.autoFilter = { from: 'A' + schedHeaderRow, to: lastColLetter + schedHeaderRow };
    ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
    ws.pageSetup.printTitlesRow = schedHeaderRow + ':' + schedHeaderRow;
    ws.headerFooter = { oddFooter: '&LLoan Calculator v' + appVersion + '&R&D' };

    return wb;
}

/**
 * Handle Excel (.xlsx) export of loan summary, schedule, and assumptions
 */
async function exportExcel() {
    const appState = _exportAppState || (typeof AppState !== 'undefined' ? AppState : null);
    if (!appState || !appState.schedule || !appState.schedule.rows || appState.schedule.rows.length === 0) return;

    const xlsxBtn = document.getElementById('export-xlsx-button');
    const spinner = xlsxBtn?.querySelector('.export-spinner');
    const icon = xlsxBtn?.querySelector('.export-icon');
    const textSpan = xlsxBtn?.querySelector('.export-text');

    const setXlsxLoading = (loading) => {
        if (!xlsxBtn) return;
        xlsxBtn.disabled = loading;
        xlsxBtn.setAttribute('aria-busy', loading ? 'true' : 'false');
        if (spinner) spinner.classList.toggle('hidden', !loading);
        if (icon) icon.classList.toggle('hidden', loading);
        if (textSpan) textSpan.textContent = t(appState.lang, loading ? 'exportingXlsx' : 'exportXlsxButton');
    };

    setXlsxLoading(true);
    showToast(t(appState.lang, 'exportXlsxStarting'));
    announceExportStatus(t(appState.lang, 'exportXlsxStarting'));
    await yieldToMain();

    try {
        try {
            await loadExcelJS();
        } catch (e) {
            showToast(t(appState.lang, 'exportXlsxError'), "error");
            setXlsxLoading(false);
            announceExportStatus(t(appState.lang, 'exportXlsxError'));
            return;
        }

        const stale = isStaleResult(appState);
        const workbook = buildLoanWorkbook(appState, stale);
        const buffer = await workbook.xlsx.writeBuffer();
        downloadWorkbook(buffer, `Loan_Calculation_${Date.now()}.xlsx`);
        // v2.9.52 (F3, warn-only): warn instead of congratulating when stale.
        if (stale) {
            showToast(t(appState.lang, 'staleExportWarning'), 'warning');
            announceExportStatus(t(appState.lang, 'staleExportWarning'));
        } else {
            showToast(t(appState.lang, 'exportXlsxSuccess'), "success");
            announceExportStatus(t(appState.lang, 'exportXlsxSuccess'));
        }

    } catch (e) {
        console.error(e);
        showToast(t(appState.lang, 'exportXlsxError'), "error");
        announceExportStatus(t(appState.lang, 'exportXlsxError'));
    } finally {
        // v2.9.28 (§1.6): no deliberate delay — the spinner paints during
        // the real work (yieldToMain + the cached ExcelJS load).
        setXlsxLoading(false);
    }
}

// Global exposure
window.initExport = initExport;
window.printReport = printReport;
window.exportExcel = exportExcel;
window.loadExcelJS = loadExcelJS;
window.buildPrintReportHtmlDocument = buildPrintReportHtmlDocument;
window.applyConditionalScheduleBreak = applyConditionalScheduleBreak;
window.ExportManager = {
    init: initExport,
    printReport,
    exportExcel,
    loadExcelJS,
    buildPrintReportHtmlDocument,
    applyConditionalScheduleBreak
};

// v2.9.60: Ctrl/Cmd+P runs the exact Print-button flow (the iframe clone)
// instead of the browser's native print, so both entry points produce one
// identical document — same curated sections, same footer, same conditional
// break, same stale marker. The @media print block in app.css stays as the
// fallback for menu-initiated prints, which cannot be intercepted.
document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        window.printReport();
    }
});
})();
