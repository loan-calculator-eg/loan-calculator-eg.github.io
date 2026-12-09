/**
 * js/ss-offer.js - Self-Sufficient client offer: copy / HTML / print (Phase 5, v2.9.47)
 *
 * Moved verbatim from js/selfsufficient.js (copySelfSufficientOffer,
 * fallbackCopyText, generateSelfSufficientHtml, printSelfSufficientOffer).
 * Behaviour is identical; only the seam changed (see below).
 *
 * Seam: this file loads immediately after selfsufficient.js.
 * The offer reads LIVE SS state — _ssLastSolution / _ssLastInputs are
 * replaced on every SS calculation, so the offer must read the current
 * bindings, never a snapshot. selfsufficient.js exposes them through
 * window.SelfSufficientOfferContext (its end block): getLastSolution /
 * getLastInputs are closures over the selfsufficient IIFE's bindings and
 * getLang is getSsLang by reference. Destructured at load (like
 * DatePickerDesktopContext in Phase 4) — the provider loads first, so the
 * context exists; a missing context throws loudly at load instead of
 * silently producing a stale or empty offer.
 * t, showToast, haptic are bare globals (translations.js / ui.js);
 * fmt is a bare global (logic.js); formatDisplayDate is a bare global
 * (date-utils.js); calculateHoldAmount is the collaterals.js window
 * binding. The `typeof announceExportStatus` guards move verbatim —
 * export.js is an IIFE, so the name is never a global and the guarded
 * calls never run (Phase 1 latent-bug note); not fixed here.
 */

(function () { // IIFE — classic script, no modules (file:// CORS)

    // --- SS-offer seam (Phase 5, v2.9.47) ---
    const { getLastSolution, getLastInputs, getLang } = window.SelfSufficientOfferContext;

    // v2.9.52 (F3, warn-only): the offer copies the last SS solution,
    // computed at the last Calculate — if the loan inputs changed since,
    // the offer is stale. Read through the LoanCalcApp seam (app.js IIFE);
    // the guard covers the load order (this file loads before app.js), and
    // the read happens at click time, when app.js is loaded.
    function isLoanResultStale() {
        const app = window.LoanCalcApp;
        return !!(app && app.getState && app.getState().isStale);
    }

    // v2.9.53 (SS-stale, warn-only): the same seam read for the SS flag.
    // The offer is stale when EITHER flag is set — a loan-input edit
    // (loan flag) or an SS-input edit (SS flag) after the SS calculation.
    function isSsStale() {
        const app = window.LoanCalcApp;
        return !!(app && app.getState && app.getState().ssStale);
    }

/**
 * Copy formatted client offer to clipboard (WhatsApp/Email friendly)
 */
function copySelfSufficientOffer() {
    if (!getLastSolution() || !getLastInputs()) {
        showToast(t(getLang(), 'errorCheckInputs'), 'error');
        return;
    }

    const sol = getLastSolution();
    const inp = getLastInputs();
    const lang = getLang();
    const isAr = lang === 'ar';
    const curr = isAr ? 'ج.م' : 'EGP';
    // v2.9.52 (F3, warn-only) + v2.9.53 (SS-stale): stale if the loan
    // inputs changed since the last Calculate, or an SS input changed
    // since the SS calculation — the copied offer and its toast say so.
    const stale = isLoanResultStale() || isSsStale();

    const cd1Total = inp.validCd1s.reduce((sum, c) => sum + (c.amount || 0), 0);
    const cd1Rate = inp.maxCd1Rate || 0;
    const td2 = sol.td2 || 0;
    const td2Rate = inp.td2R || 0;
    const totalTds = sol.totalTdsAtEnd || 0;
    const months = inp.loanPeriod || 36;
    const monthlyReturn = sol.monthlyTdInterest || 0;
    const installment = sol.installment || 0;
    const surplus = sol.monthlySurplus || 0;
    const simpleAlt = sol.simpleInterestAlt || 0;
    const netBenefit = sol.netBenefit || 0;
    const effectiveRate = sol.effectiveRate || 0;
    // v2.9.16 (#11): a negative surplus/benefit must print as "-1,234",
    // never "+-1,234". And the total value is the TDs PLUS the
    // accumulated monthly surplus (the client keeps it every period),
    // stated explicitly — the old total understated the program while
    // the copy claimed the surplus is "in your account".
    const sgn = (v) => (v >= 0 ? '+' : '');
    const totalValueWithProgram = totalTds + surplus * months;

    const today = new Date();
    const dateStr = formatDisplayDate(today);

    let holdTextAr = '';
    let holdTextEn = '';
    if (inp.validCd1s.length === 1 && sol.grossLoan > 0) {
        const cd = inp.validCd1s[0];
        const n = cd.amount;
        const r = cd.redemption > 0 ? cd.redemption : (n * 0.90);
        const hold = calculateHoldAmount(n, r, sol.grossLoan);
        holdTextAr = `\n• المبلغ المطلوب حجزه من الشهادة: ${fmt(hold)} ${curr}`;
        holdTextEn = `\n• Required Collateral Hold: ${fmt(hold)} ${curr}`;
    }

    let text = '';
    if (isAr) {
        text = `*عرض تمويل استثماري (برنامج التضاعف الذاتي)*
التاريخ: ${dateStr}

[1] الخطة الاستثمارية:
• شهادتك الحالية: ${fmt(cd1Total)} ${curr} (${cd1Rate.toFixed(2)}%)${holdTextAr}
• الشهادة الجديدة المضافة: ${fmt(td2)} ${curr} (${td2Rate.toFixed(2)}%)
• القرض: ${fmt(sol.grossLoan)} ${curr} (${inp.loanRate.toFixed(2)}%) — ${months} شهر
• إجمالي شهاداتك: ${fmt(totalTds)} ${curr}
• المدة: ${months} شهر

[2] الموقف الشهري (تمويل ذاتي بالكامل):
• عائد الشهادات شهرياً: ${fmt(monthlyReturn)} ${curr}
• قسط القرض الشهري: ${fmt(installment)} ${curr}
• الفائض النقدي في حسابك: ${sgn(surplus)}${fmt(surplus)} ${curr} / شهرياً
(القسط مغطى بالكامل من عوائد الشهادات تلقائياً)

[3] أرباحك في نهاية المدة:
• إجمالي أموالك بالبرنامج (شامل الفائض الشهري المتراكم): ${fmt(totalValueWithProgram)} ${curr}
• في حال عدم الاشتراك: ${fmt(simpleAlt)} ${curr}
• صافي الربح الإضافي لك: ${sgn(netBenefit)}${fmt(netBenefit)} ${curr}
• العائد الفعلي المحقق: ${effectiveRate.toFixed(2)}% (مقابل ${cd1Rate.toFixed(2)}%)

*العرض استرشادي طبقاً لأسعار العوائد والتعريفة المصرفية السارية.`;
    } else {
        text = `*Investment Loan Proposal (Self-Sufficient Program)*
Date: ${dateStr}

[1] The Investment Plan:
• Your Existing Certificate: ${fmt(cd1Total)} ${curr} (${cd1Rate.toFixed(2)}%)${holdTextEn}
• New Certificate Added: ${fmt(td2)} ${curr} (${td2Rate.toFixed(2)}%)
• The Loan: ${fmt(sol.grossLoan)} ${curr} (${inp.loanRate.toFixed(2)}%) — ${months} months
• Total Certificates Owned: ${fmt(totalTds)} ${curr}
• Duration: ${months} Months

[2] Monthly Cashflow (Self-Funded):
• Monthly Returns from Certificates: ${fmt(monthlyReturn)} ${curr}
• Monthly Loan Installment: ${fmt(installment)} ${curr}
• Cash Surplus in Your Account: ${sgn(surplus)}${fmt(surplus)} ${curr} / Month
(Installment is 100% covered by CD returns automatically)

[3] Your Net Benefit at Maturity:
• Total Value with this Program (incl. accumulated monthly surplus): ${fmt(totalValueWithProgram)} ${curr}
• Total Value without Program: ${fmt(simpleAlt)} ${curr}
• Net Extra Profit: ${sgn(netBenefit)}${fmt(netBenefit)} ${curr}
• Effective Return: ${effectiveRate.toFixed(2)}% (vs. ${cd1Rate.toFixed(2)}%)

*Indicative proposal based on prevailing bank interest rates and tariffs.`;
    }

    if (stale) {
        // F3 (v2.9.52, warn-only): the marker goes right after the Date
        // line — '\n\n[1]' is the language-independent anchor (it occurs
        // once, after the date, in both the AR and EN templates).
        text = text.replace('\n\n[1]', `\n${t(lang, 'staleExportWarning')}\n\n[1]`);
    }

    const copyBtn = document.getElementById('ss-copy-btn');
    const copyIcon = copyBtn?.querySelector('.ss-copy-icon');
    const checkIcon = copyBtn?.querySelector('.ss-check-icon');
    const textSpan = copyBtn?.querySelector('.ss-copy-text');

    const onSuccess = () => {
        if (copyIcon && checkIcon) {
            copyIcon.classList.add('hidden');
            checkIcon.classList.remove('hidden');
        }
        if (textSpan) {
            textSpan.textContent = isAr ? 'تم النسخ!' : 'Copied!';
        }
        // v2.9.52 (F3, warn-only): warn instead of the success toast when stale.
        if (stale) showToast(t(lang, 'staleExportWarning'), 'warning');
        else showToast(t(lang, 'ssOfferCopied'), 'success');
        haptic('light');

        setTimeout(() => {
            if (copyIcon && checkIcon) {
                copyIcon.classList.remove('hidden');
                checkIcon.classList.add('hidden');
            }
            if (textSpan) {
                textSpan.textContent = t(lang, 'ssCopyOfferBtn');
            }
        }, 2000);
    };

    const onFail = () => {
        showToast(t(lang, 'ssOfferCopyError'), 'error');
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(onSuccess).catch(() => {
            fallbackCopyText(text, onSuccess, onFail);
        });
    } else {
        fallbackCopyText(text, onSuccess, onFail);
    }
}

function fallbackCopyText(text, successCb, failCb) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    let ok = false;
    try {
        ok = document.execCommand('copy');
        if (ok && successCb) successCb();
        else if (!ok && failCb) failCb();
    } catch (e) {
        console.error('Copy failed:', e);
        if (failCb) failCb();
    }
    document.body.removeChild(ta);
}

/**
 * Generate A4 HTML document body string for Self-Sufficient client offer sheet
 *
 * @param {Object} params
 * @returns {string} HTML string
 */
function generateSelfSufficientHtml(params) {
    const {
        isAr, dateStr, cd1Total, cd1Rate, td2, td2Rate, totalTds,
        months, years, monthlyReturn, installment, surplus,
        simpleAlt, netBenefit, effectiveRate, curr,
        grossLoan, loanRate,
        stale, staleText
    } = params;

    const planTitle = isAr ? '1. الخطة الاستثمارية' : '1. THE INVESTMENT PLAN';
    const existingCdLabel = isAr ? 'شهادتك الحالية:' : 'Your Existing Certificate:';
    const newCdLabel = isAr ? 'الشهادة الجديدة المضافة:' : 'New Certificate Added:';
    const totalCdsLabel = isAr ? 'إجمالي شهاداتك الجديدة:' : 'Total Certificates Owned:';
    // Round 2 (#20): the loan that buys the new certificate — amount,
    // rate and term, so the client sees what the program costs.
    const loanLabel = isAr ? 'القرض:' : 'The Loan:';
    const loanVal = `${fmt(grossLoan)} ${curr} (${loanRate.toFixed(2)}%) — ${months} ${isAr ? 'شهر' : 'months'}`;
    const durationLabel = isAr ? 'مدة الاستثمار:' : 'Duration:';
    const durationVal = isAr ? `${months} شهر (${years} سنوات)` : `${months} Months (${years} Years)`;

    const cashflowTitle = isAr ? '2. الموقف الشهري (تمويل ذاتي بالكامل)' : '2. MONTHLY CASHFLOW (SELF-FUNDED)';
    const monthlyReturnsLabel = isAr ? 'عائد الشهادات شهرياً:' : 'Monthly Returns from Certificates:';
    const loanInstallmentLabel = isAr ? 'قسط القرض الشهري:' : 'Monthly Loan Installment:';
    const cashSurplusLabel = isAr ? 'الفائض الشهري في حسابك:' : 'Net Monthly Cash Surplus:';
    // v2.9.16 (#11): see the copy offer — same sign rule and same
    // accumulated-surplus total, stated in the label.
    const sgn = (v) => (v >= 0 ? '+' : '');
    const totalValueWithProgram = totalTds + surplus * months;
    const surplusVal = `${sgn(surplus)}${fmt(surplus)} ${curr} ${isAr ? '/ شهرياً' : '/ Month'}`;
    const zeroCostNote = isAr
        ? 'تمويل ذاتي بالكامل (القسط الشهري مغطى بالكامل من عوائد الشهادات تلقائياً)'
        : 'Fully self-funded (Installment is 100% covered by CD returns automatically)';

    const benefitTitle = isAr ? '3. أرباحك في نهاية المدة' : '3. NET BENEFIT AT MATURITY';
    const valWithProgramLabel = isAr ? 'إجمالي أموالك بالبرنامج (شامل الفائض المتراكم):' : 'Total Assets with this Program (incl. accumulated surplus):';
    const valWithoutProgramLabel = isAr ? 'في حال عدم الاشتراك (الشهادة فقط):' : 'Total Assets without Program:';
    const netProfitLabel = isAr ? 'صافي الربح الإضافي لك:' : 'Net Extra Profit:';
    const effectiveReturnLabel = isAr ? 'العائد الفعلي المحقق:' : 'Effective Return Rate:';
    const effectiveVal = `${effectiveRate.toFixed(2)}% (${isAr ? 'مقابل' : 'vs.'} ${cd1Rate.toFixed(2)}%)`;

    const disclaimerText = isAr
        ? '* هذا العرض استرشادي وخاضع لأسعار العوائد والتعريفة المصرفية السارية وقت التنفيذ.'
        : '* Indicative proposal based on prevailing bank interest rates and tariffs at the time of execution.';

    return `
        <div class="offer-container">
            <div class="header">
                <div class="header-title">
                    <h1>${isAr ? 'عرض تمويل استثماري (برنامج التضاعف الذاتي)' : 'Investment Loan Proposal (Self-Sufficient Program)'}</h1>
                    <p>${isAr ? 'تضاعف الأوعية الادخارية بدون أعباء سداد شهرية' : 'Certificate of Deposit Doubling with Zero Monthly Burden'}</p>
                </div>
                <div class="header-date">
                    <div><strong>${isAr ? 'التاريخ:' : 'Date:'}</strong> ${dateStr}</div>
                </div>
            </div>${stale ? `\n\n            <div class="stale-note">${staleText}</div>` : ''}

            <!-- Section 1 -->
            <div class="section-card">
                <div class="section-title">${planTitle}</div>
                <div class="item-row">
                    <span class="item-label">${existingCdLabel}</span>
                    <span class="item-value">${fmt(cd1Total)} ${curr} (${cd1Rate.toFixed(2)}%)</span>
                </div>
                <div class="item-row">
                    <span class="item-label">${newCdLabel}</span>
                    <span class="item-value">${fmt(td2)} ${curr} (${td2Rate.toFixed(2)}%)</span>
                </div>
                <div class="item-row">
                    <span class="item-label">${loanLabel}</span>
                    <span class="item-value">${loanVal}</span>
                </div>
                <div class="item-row">
                    <span class="item-label">${durationLabel}</span>
                    <span class="item-value">${durationVal}</span>
                </div>
                <div class="highlight-box">
                    <span class="highlight-label">⭐ ${totalCdsLabel}</span>
                    <span class="highlight-value">${fmt(totalTds)} ${curr}</span>
                </div>
            </div>

            <!-- Section 2 -->
            <div class="section-card">
                <div class="section-title">${cashflowTitle}</div>
                <div class="item-row">
                    <span class="item-label">${monthlyReturnsLabel}</span>
                    <span class="item-value">${fmt(monthlyReturn)} ${curr}</span>
                </div>
                <div class="item-row">
                    <span class="item-label">${loanInstallmentLabel}</span>
                    <span class="item-value">-${fmt(installment)} ${curr}</span>
                </div>
                <div class="highlight-box">
                    <span class="highlight-label">${cashSurplusLabel}</span>
                    <span class="highlight-value" style="color:#059669;">${surplusVal}</span>
                </div>
                <div class="note-badge">${zeroCostNote}</div>
            </div>

            <!-- Section 3 -->
            <div class="section-card" style="margin-bottom: 6px;">
                <div class="section-title">${benefitTitle}</div>
                <div class="item-row">
                    <span class="item-label">${valWithProgramLabel}</span>
                    <span class="item-value">${fmt(totalValueWithProgram)} ${curr}</span>
                </div>
                <div class="item-row">
                    <span class="item-label">${valWithoutProgramLabel}</span>
                    <span class="item-value">${fmt(simpleAlt)} ${curr}</span>
                </div>
                <div class="item-row">
                    <span class="item-label">${effectiveReturnLabel}</span>
                    <span class="item-value" style="color:#047857;">${effectiveVal}</span>
                </div>
                <div class="highlight-box">
                    <span class="highlight-label">${netProfitLabel}</span>
                    <span class="highlight-value" style="color:#047857;">${sgn(netBenefit)}${fmt(netBenefit)} ${curr}</span>
                </div>
            </div>

            <div class="disclaimer">${disclaimerText}</div>
        </div>
    `;
}

/**
 * Print simplified 1-page A4 client offer sheet
 */
function printSelfSufficientOffer() {
    if (!getLastSolution() || !getLastInputs()) {
        showToast(t(getLang(), 'errorCheckInputs'), 'error');
        return;
    }

    const printBtn = document.getElementById('ss-print-btn');
    const spinner = printBtn?.querySelector('.ss-print-spinner');
    const icon = printBtn?.querySelector('.ss-print-icon');
    const textSpan = printBtn?.querySelector('.ss-print-text');
    const lang = getLang();
    const isAr = lang === 'ar';
    const curr = isAr ? 'ج.م' : 'EGP';

    // v2.9.52 (F3, warn-only): the printed offer carries the marker too.
    const stale = isLoanResultStale() || isSsStale();

    const setSsPrintLoading = (loading) => {
        if (!printBtn) return;
        printBtn.disabled = loading;
        printBtn.setAttribute('aria-busy', loading ? 'true' : 'false');
        if (spinner) spinner.classList.toggle('hidden', !loading);
        if (icon) icon.classList.toggle('hidden', loading);
        if (textSpan) textSpan.textContent = loading ? t(lang, 'ssPrintingOffer') : t(lang, 'ssPrintOfferBtn');
    };

    setSsPrintLoading(true);
    showToast(t(lang, 'ssPrintOfferStarting'));
    if (typeof announceExportStatus === 'function') {
        announceExportStatus(t(lang, 'ssPrintOfferStarting'));
    }

    try {
        let frame = document.getElementById('print-frame');
        if (!frame) {
            frame = document.createElement('iframe');
            frame.id = 'print-frame';
            frame.style.cssText = 'position:absolute; width:0; height:0; border:0; visibility:hidden;';
            document.body.appendChild(frame);
        }

        const sol = getLastSolution();
        const inp = getLastInputs();

    const cd1Total = inp.validCd1s.reduce((sum, c) => sum + (c.amount || 0), 0);
    const cd1Rate = inp.maxCd1Rate || 0;
    const td2 = sol.td2 || 0;
    const td2Rate = inp.td2R || 0;
    const totalTds = sol.totalTdsAtEnd || 0;
    const months = inp.loanPeriod || 36;
    const years = (months / 12).toFixed(months % 12 === 0 ? 0 : 1);
    const monthlyReturn = sol.monthlyTdInterest || 0;
    const installment = sol.installment || 0;
    const surplus = sol.monthlySurplus || 0;
    const simpleAlt = sol.simpleInterestAlt || 0;
    const netBenefit = sol.netBenefit || 0;
    const effectiveRate = sol.effectiveRate || 0;

    const today = new Date();
    const dateStr = formatDisplayDate(today);

    const doc = frame.contentWindow.document;
    doc.open();
    doc.write('<!DOCTYPE html><html><head></head><body></body></html>');
    doc.close();

    const html = doc.documentElement;
    html.lang = isAr ? 'ar' : 'en';
    html.dir = isAr ? 'rtl' : 'ltr';

    const head = doc.head;
    const meta = doc.createElement('meta');
    meta.charset = 'UTF-8';
    head.appendChild(meta);

    const title = doc.createElement('title');
    title.textContent = isAr ? 'عرض تمويل استثماري' : 'Investment Loan Proposal';
    head.appendChild(title);

    const style = doc.createElement('style');
    style.textContent = `
        @page {
            size: A4 portrait;
            margin: 12mm 15mm;
        }
        * {
            box-sizing: border-box;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            margin: 0;
            padding: 0;
        }
        body {
            font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Cairo", "Segoe UI Arabic", sans-serif;
            color: #111827;
            background: #fff;
            padding: 10px;
            font-size: 13px;
            line-height: 1.4;
        }
        .offer-container {
            max-width: 720px;
            margin: 0 auto;
            border: 2px solid #059669;
            border-radius: 12px;
            padding: 20px 24px;
            background: #fff;
        }
        .header {
            border-bottom: 2px solid #e5e7eb;
            padding-bottom: 14px;
            margin-bottom: 16px;
            display: flex;
            justify-content: space-between;
            align-items: center;
        }
        .header-title h1 {
            font-size: 18px;
            font-weight: 800;
            color: #065f46;
            margin-bottom: 3px;
        }
        .header-title p {
            font-size: 13px;
            color: #4b5563;
            font-weight: 600;
        }
        .header-date {
            text-align: ${isAr ? 'left' : 'right'};
            font-size: 12px;
            color: #6b7280;
            font-weight: 500;
        }
        .section-card {
            background: #f9fafb;
            border: 1px solid #e5e7eb;
            border-radius: 10px;
            padding: 14px 16px;
            margin-bottom: 14px;
        }
        .section-title {
            font-size: 13px;
            font-weight: 800;
            color: #065f46;
            border-bottom: 1px solid #e5e7eb;
            padding-bottom: 6px;
            margin-bottom: 10px;
            display: flex;
            align-items: center;
            gap: 6px;
        }
        .item-row {
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: 4px 0;
            font-size: 13px;
        }
        .item-label {
            color: #374151;
            font-weight: 500;
        }
        .item-value {
            font-weight: 700;
            color: #111827;
        }
        .highlight-box {
            background: #ecfdf5;
            border: 1.5px solid #a7f3d0;
            border-radius: 8px;
            padding: 8px 12px;
            margin-top: 8px;
            display: flex;
            justify-content: space-between;
            align-items: center;
        }
        .highlight-label {
            font-weight: 800;
            color: #065f46;
            font-size: 13.5px;
        }
        .highlight-value {
            font-weight: 800;
            color: #047857;
            font-size: 15px;
        }
        .note-badge {
            background: #f0fdf4;
            color: #166534;
            border-left: 3px solid #16a34a;
            padding: 6px 10px;
            margin-top: 8px;
            font-size: 11.5px;
            font-weight: 600;
            border-radius: 0 6px 6px 0;
        }
        html[dir="rtl"] .note-badge {
            border-left: none;
            border-right: 3px solid #16a34a;
            border-radius: 6px 0 0 6px;
        }
        .stale-note {
            background: #fffbeb;
            color: #92400e;
            border: 2px solid #d97706;
            border-radius: 8px;
            padding: 8px 12px;
            margin-bottom: 14px;
            font-size: 12.5px;
            font-weight: 700;
            text-align: center;
        }
        .disclaimer {
            margin-top: 14px;
            padding-top: 10px;
            border-top: 1px dashed #d1d5db;
            font-size: 10.5px;
            color: #6b7280;
            text-align: center;
            line-height: 1.4;
        }
    `;
    head.appendChild(style);

    const body = doc.body;

    body.innerHTML = generateSelfSufficientHtml({
        isAr, dateStr, cd1Total, cd1Rate, td2, td2Rate, totalTds,
        months, years, monthlyReturn, installment, surplus,
        simpleAlt, netBenefit, effectiveRate, curr,
        grossLoan: sol.grossLoan, loanRate: inp.loanRate,
        stale, staleText: t(lang, 'staleExportWarning')
    });

        // Show success toast before launching print dialog so it is visible as dialog opens.
        // v2.9.52 (F3, warn-only): warn instead of congratulating when stale.
        // One message, one guarded announce call — the if/else only picks
        // the toast kind, so no typeof site is duplicated.
        const printMsg = stale
            ? t(lang, 'staleExportWarning')
            : (isAr ? 'تم تجهيز العرض للطباعة.' : 'Client offer ready for print.');
        if (stale) showToast(printMsg, 'warning');
        else showToast(printMsg, 'success');
        if (typeof announceExportStatus === 'function') {
            announceExportStatus(printMsg);
        }

        // Allow UI to repaint toast and restore button state before browser modal print dialog pauses JS execution
        setTimeout(() => {
            setSsPrintLoading(false);
            try {
                frame.contentWindow.focus();
                frame.contentWindow.print();
            } catch (err) {
                console.error('Print dialog error:', err);
                showToast(t(lang, 'exportPdfError'), 'error');
            }
        }, 250);
    } catch (e) {
        console.error('Error generating print offer:', e);
        setSsPrintLoading(false);
        showToast(t(lang, 'exportPdfError'), 'error');
    }
}
    // Expose globals for external module coordination
    window.copySelfSufficientOffer = copySelfSufficientOffer;
    window.generateSelfSufficientHtml = generateSelfSufficientHtml;
    window.printSelfSufficientOffer = printSelfSufficientOffer;
})();
