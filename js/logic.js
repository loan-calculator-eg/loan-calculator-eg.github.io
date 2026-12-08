// js/logic.js - Core calculation logic
// Fixed: Precision rounding for First Installment & Remaining Balance

const MAX_MONTHS = 600;

// --- Integer Math Constants ---
// Work in piastres (1/100 currency) internally to avoid floating-point errors
const PIASTRES = 100;

// --- Utilities ---

/**
 * Round to 2 decimal places (Standard Rounding: 0.5 goes up)
 * @param {number} num 
 * @returns {number}
 */
function round2(num) {
    return Math.round((num + Number.EPSILON) * 100) / 100;
}

// v2.9.22 (Stage 7): one annuity helper. The formula
// P*i*(1+i)^N/((1+i)^N-1) was written out 4-5 times, each with its own
// i===0 guard. annuityPayment(P, i, N) is the equal installment;
// annuityFactor(i, N) is the per-pound factor (installment = P * factor).
function annuityPayment(P, i, N) {
    return i === 0 ? P / N : P * i * Math.pow(1 + i, N) / (Math.pow(1 + i, N) - 1);
}
function annuityFactor(i, N) {
    return i === 0 ? 1 / N : i * Math.pow(1 + i, N) / (Math.pow(1 + i, N) - 1);
}


/**
 * Convert currency amount to piastres (integer)
 * @param {number} amount - Currency amount (e.g., 1000.50)
 * @returns {number} Integer piastres (e.g., 100050)
 */
function toPiastres(amount) {
    return Math.round(amount * PIASTRES);
}

/**
 * Convert piastres back to currency amount
 * @param {number} piastres - Integer piastres (e.g., 100050)
 * @returns {number} Currency amount (e.g., 1000.50)
 */
function toCurrency(piastres) {
    return piastres / PIASTRES;
}

/**
 * Round to nearest integer (for piastres calculations)
 * @param {number} value 
 * @returns {number}
 */
function roundInt(value) {
    return Math.round(value);
}

/**
 * Convert formatted strings to numbers, falling back to 0
 * @param {string|number} v 
 * @returns {number}
 */
function toNum(v) {
    const n = safeParseFloat(v);
    return isNaN(n) ? 0 : n;
}

// Format numbers for display
function fmt(n) {
    if (!isFinite(n)) return '0.00';
    return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Safe float parsing — strips grouping/space/percent and normalises
// Arabic-Indic digits (٠١٢٣٤٥٦٧٨٩) and the Arabic decimal (٫) /
// thousands (٬) separators to ASCII, so pasted or locale-formatted
// values parse instead of becoming NaN or 1.
function safeParseFloat(v) {
    const clean = String(v)
        .replace(/[,\s%٬]/g, '')
        .replace(/٫/g, '.')
        .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
    const n = parseFloat(clean);
    return isNaN(n) ? NaN : n;
}

// Days360 calculation (US/NASD method 30/360)
// NASD rules: a 31st counts as 30; a date that is the last day of
// February also counts as 30. A 31st / Feb-end as the end date counts
// as 30 only when the (adjusted) start date is 30.
function days360(d1, d2) {
    let d1y = d1.getFullYear();
    let d1m = d1.getMonth();
    let d1d = d1.getDate();
    let d2y = d2.getFullYear();
    let d2m = d2.getMonth();
    let d2d = d2.getDate();

    const isLastDayOfFeb = (y, m, d) => m === 1 && d === new Date(y, 2, 0).getDate();
    const d1FebEnd = isLastDayOfFeb(d1y, d1m, d1d);
    const d2FebEnd = isLastDayOfFeb(d2y, d2m, d2d);

    if (d1d === 31 || d1FebEnd) d1d = 30;
    if (d2d === 31 && d1d === 30) d2d = 30;
    else if (d2FebEnd && d1FebEnd) d2d = 30;

    return (d2y - d1y) * 360 + (d2m - d1m) * 30 + (d2d - d1d);
}


// Get the quarter key for a date (e.g., "2026-Q1")
function getQuarterKey(date) {
    const m = date.getMonth(); // 0-indexed
    const y = date.getFullYear();
    if (m <= 2) return `${y}-Q1`;
    if (m <= 5) return `${y}-Q2`;
    if (m <= 8) return `${y}-Q3`;
    return `${y}-Q4`;
}

// Get the quarter-end date for the quarter containing a given date
function getQuarterEndDate(date) {
    const m = date.getMonth(); // 0-indexed
    const y = date.getFullYear();
    // Q1: March 31, Q2: June 30, Q3: September 30, Q4: December 31
    if (m <= 2) return new Date(y, 2, 31);  // March 31
    if (m <= 5) return new Date(y, 5, 30);  // June 30
    if (m <= 8) return new Date(y, 8, 30);  // September 30
    return new Date(y, 11, 31);              // December 31
}

/**
 * Get the next quarterly installment date
 * The first installment is always on the 5th of the fourth month after the booking date.
 *
 * Examples:
 *   Booking 15-01-2026 → 05-05-2026 (May 5)
 *   Booking 26-02-2026 → 05-06-2026 (June 5)
 *

/**
 * Count how many monthly CD interest payments fall on or before m1Date,
 * starting from firstAccrualDate and stepping one calendar month at a time.

/**
 * Count how many CD interest payments fall on or before the first loan installment date (M1).
 * Each payment equals exactly one month of interest regardless of actual days.
 *
 * @param {Date} firstAccrualDate - First scheduled interest payment date
 * @param {Date} m1Date           - First loan installment date
 * @returns {number} Number of payments (0, 1, or 2 in practice)
 */
function countCdPaymentsBeforeM1(firstAccrualDate, m1Date) {
    if (!firstAccrualDate || !m1Date) return 0;
    let count = 0;
    // Use numeric comparison to avoid timezone edge cases
    const m1Num = dateNum(m1Date);
    while (true) {
        const d = addMonthsClamped(firstAccrualDate, count);
        const dNum = dateNum(d);
        if (dNum > m1Num) break;
        count++;
        if (count > 1200) break; // Guard against infinite loop
    }
    return count;
}

// Check if a quarter-end falls within a date range (exclusive start, inclusive end)
function quarterEndInRange(startDate, endDate) {
    const quarterEnd = getQuarterEndDate(endDate);
    // Quarter-end is in range if it's after startDate and on or before endDate
    return quarterEnd > startDate && quarterEnd <= endDate;
}

/**
 * Fast interest rate solver using Newton-Raphson Method
 * @param {number} P - Loan principal
 * @param {number} N - Number of periods
 * @param {number} M - Periodic installment
 * @param {number} [freq=1] - Installment frequency in months (1=monthly, 3=quarterly)
 * @returns {number|null} Annualized rate percentage, or null if failed to converge
 */
function solveRateNewton(P, N, M, freq = 1) {
    const annualMultiplier = (12 / (freq || 1)) * 100;
    // Residual of the annuity equation at a candidate periodic rate i:
    // f(i) = M * (1 - (1+i)^-N) / i - P. A converged solution has f(i) ~ 0.
    const residual = (i) => M * (1 - Math.pow(1 + i, -N)) / i - P;
    let i = 0.01;
    for (let j = 0; j < 20; j++) {
        if (i <= 0.0000001) i = 0.0000001;
        let f = residual(i);
        // df/di = (M / i) * (N * (1+i)^(-N-1) - (1 - (1+i)^-N) / i)
        // (derivative of M * (1 - (1+i)^-N) / i). The first term is
        // N * (1+i)^(-N-1) — NOT divided by (1+i) again.
        let df = (M / i) * (N * Math.pow(1 + i, -N - 1) - (1 - Math.pow(1 + i, -N)) / i);
        if (!Number.isFinite(f) || !Number.isFinite(df) || df === 0) break;
        let newI = i - f / df;
        if (Math.abs(newI - i) < 0.0000001) {
            // Only accept if the residual is actually small; otherwise
            // return null so the caller falls back to bisection.
            if (Math.abs(residual(newI)) > Math.max(0.1, P * 0.0001)) return null;
            let res = newI * annualMultiplier;
            return (Number.isFinite(res) && res > 0) ? res : null;
        }
        i = newI;
    }
    // Post-loop residual check: never return an unconverged rate silently.
    if (!Number.isFinite(i) || i <= 0 || Math.abs(residual(i)) > Math.max(0.1, P * 0.0001)) return null;
    let res = i * annualMultiplier;
    return (Number.isFinite(res) && res > 0) ? res : null;
}

/**
 * Fallback solver using Bisection Method
 * @param {number} P - Loan principal
 * @param {number} N - Number of periods
 * @param {number} M - Periodic installment
 * @param {number} [freq=1] - Installment frequency in months (1=monthly, 3=quarterly)
 * @returns {number|null} Annualized rate percentage, or null if unconverged
 */
function solveRateBisection(P, N, M, freq = 1) {
    const annualMultiplier = (12 / (freq || 1)) * 100;
    // v2.9.16 (#1): two tolerances. The early return keeps the old
    // tight 1e-7 so a converged rate stays precise to the piastre
    // (the existing tests assert the principal to within 1.0). The
    // post-loop check uses Newton's looser currency tolerance to
    // detect a bracket that never contained the root.
    const tol = Math.max(0.1, P * 0.0001);
    const epsilon = 0.0000001;
    const residual = (i) => (M / i) * (1 - Math.pow(1 + i, -N)) - P;
    let low = 0.00001;
    let high = 1.0;
    let i = 0;

    for (let check = 0; check < 10; check++) {
        let calcP_High = (M / high) * (1 - Math.pow(1 + high, -N));
        if (calcP_High < P) break;
        high *= 2;
    }

    for (let k = 0; k < 100; k++) {
        i = (low + high) / 2;
        if (i <= 0.0000001) i = 0.0000001;

        let calcP = (M / i) * (1 - Math.pow(1 + i, -N));

        if (Math.abs(calcP - P) < epsilon) {
            return i * annualMultiplier;
        }

        if (calcP > P) {
            low = i;
        } else {
            high = i;
        }
    }
    // Post-loop residual check (same as Newton): never return an
    // unconverged rate silently.
    if (!Number.isFinite(i) || i <= 0 || Math.abs(residual(i)) > tol) return null;
    return i * annualMultiplier;
}

/**
 * Core loan calculation - solves for one unknown variable
 * @param {Object} inputs - Input values {amount, rate, period, installment}
 * @param {string} activeKey - Which field to calculate ('amount'|'rate'|'period'|'installment')
 * @param {number} [freq=1] - Installment frequency in months (1=monthly, 3=quarterly)
 * @returns {Object} Result with {valid, P, R, N, M}
 */
function calculateLoan(inputs, activeKey, freq) {
    if (!freq || freq < 1) freq = 1;
    const P = safeParseFloat(inputs.amount);
    const R = safeParseFloat(inputs.rate);
    let N = parseInt(inputs.period, 10);
    const M = safeParseFloat(inputs.installment);

    let resP = P, resR = R, resN = N, resM = M, valid = false;
    let exactN = null, isFractional = false, equalM = null, targetM = null, diffM = 0;

    try {
        if (activeKey !== 'period' && (isNaN(N) || N > MAX_MONTHS)) {
            return { valid: false };
        }

        if (activeKey === 'installment') {
            if (P > 0 && R >= 0 && N > 0) {
                const i = R / 100 * (freq / 12);
                // v2.9.16 (#2): round like every other branch, so the
                // displayed installment, the schedule and lastRes.M agree
                // to the piastre.
                resM = round2(annuityPayment(P, i, N));
                valid = true;
            }
        }
        else if (activeKey === 'amount') {
            if (M > 0 && R >= 0 && N > 0) {
                const i = R / 100 * (freq / 12);
                const exactP = i === 0 ? M * N : M * (Math.pow(1 + i, N) - 1) / (i * Math.pow(1 + i, N));
                // Banking rule: Loan amounts must be whole Egyptian pounds (round down / floor)
                // Guard against IEEE-754 precision issues (e.g. 99999.9999999999 -> 100000)
                const roundedCentsP = Math.round(exactP * 100) / 100;
                resP = Math.floor(roundedCentsP);
                if (resP <= 0) resP = 1;

                // Re-derive the exact equal installment for the committed whole-pound principal
                resM = round2(annuityPayment(resP, i, N));
                targetM = M;
                diffM = round2(resM - targetM);
                valid = true;
            }
        }
        else if (activeKey === 'period') {
            if (P > 0 && M > 0 && R >= 0) {
                const i = R / 100 * (freq / 12);
                // Handle 0% rate case: simple division instead of log formula
                if (i === 0) {
                    exactN = P / M;
                    resN = Math.ceil(exactN - 0.001);
                    if (resN <= 0) resN = 1;
                    if (resN <= MAX_MONTHS) {
                        valid = true;
                        equalM = round2(P / resN);
                        // v2.9.16 (#3): isFractional is a money question,
                        // not a period fraction — the equalise offer
                        // matters when the final installment actually
                        // differs from M by at least a piastre.
                        isFractional = Math.abs(equalM - M) >= 0.01;
                    }
                } else if (M > P * i) {
                    exactN = Math.log(M / (M - P * i)) / Math.log(1 + i);
                    resN = Math.ceil(exactN - 0.001);
                    if (resN <= 0) resN = 1;
                    if (resN <= MAX_MONTHS) {
                        valid = true;
                        equalM = round2(annuityPayment(P, i, resN));
                        isFractional = Math.abs(equalM - M) >= 0.01;
                    }
                    else valid = false;
                }
            }
        }
        else if (activeKey === 'rate') {
            // Allow the 0% tolerance here too: a rounded installment can
            // make M * N fall just short of P (99,999.96 vs 100,000).
            const zeroRateTolerance = Math.max(1, 0.01 * N);
            if (P > 0 && M > 0 && N > 0 && M * N + zeroRateTolerance >= P) {
                // Handle 0% rate case: total payments (nearly) equal principal.
                // Use a tolerance, not exact float equality: a rounded
                // installment such as 8,333.33 x 12 = 99,999.96 for a
                // 100,000 loan is a valid ~0% loan, not an error.
                if (Math.abs(M * N - P) <= zeroRateTolerance) {
                    resR = 0;
                    resM = M; // Installment stays as entered
                    targetM = M;
                    diffM = 0;
                    valid = true;
                } else {
                    // M * N > P: use Newton-Raphson solver with Bisection fallback
                    resR = solveRateNewton(P, N, M, freq);
                    if (resR === null || !isFinite(resR) || resR <= 0) {
                        resR = solveRateBisection(P, N, M, freq);
                    }
                    // v2.9.16 (#1): if neither solver converged there is
                    // no rate to report — do not round a null into 0
                    // and call it a success.
                    if (resR === null || !isFinite(resR) || resR <= 0) {
                        valid = false;
                    } else {
                        // Commit the 2-decimal rounded rate
                        const exactR = resR;
                        resR = round2(exactR);

                        // Re-derive installment from the committed 2-decimal rate for schedule consistency
                        const committedI = resR / 100 * (freq / 12);
                        if (committedI > 0) {
                            resM = round2(P * committedI * Math.pow(1 + committedI, N) / (Math.pow(1 + committedI, N) - 1));
                        }
                        targetM = M;
                        diffM = round2(resM - targetM);

                        valid = true;
                    }
                }
            }
        }
    } catch (e) {
        console.error("Calculation Error", e);
    }

    if (!isFinite(resP) || !isFinite(resR) || !isFinite(resN) || !isFinite(resM) || resN > MAX_MONTHS) valid = false;

    return { valid, P: resP, R: resR, N: resN, M: resM, exactN, isFractional, equalM, targetM, diffM };
}

/**
 * Calculates quarterly stamp duty charge for a schedule installment period (in piastres)
 * @param {Object} params
 * @returns {{stampChargeInt: number, hasStamp: boolean}}
 */
function calculatePeriodStampDutyInt({ currentDate, prevDate, openingBalInt, stampRate, quarterHighestPrincipalInt, processedQuarters }) {
    if (stampRate <= 0) return { stampChargeInt: 0, hasStamp: false };

    const currentQuarter = getQuarterKey(currentDate);

    // Track highest principal for current quarter
    if (!quarterHighestPrincipalInt[currentQuarter] || openingBalInt > quarterHighestPrincipalInt[currentQuarter]) {
        quarterHighestPrincipalInt[currentQuarter] = openingBalInt;
    }

    // Charge EVERY quarter-end in (prevDate, currentDate], not just the
    // first one. A long first period can span two quarter-ends
    // (e.g. booking 1 Dec -> M1 5 Apr crosses both 31 Dec and 31 Mar).
    const nextQuarterEnd = (qe) => getQuarterEndDate(new Date(qe.getFullYear(), qe.getMonth() + 1, 1));
    let quarterEnd = getQuarterEndDate(prevDate);
    while (quarterEnd <= prevDate) quarterEnd = nextQuarterEnd(quarterEnd);

    let totalStampChargeInt = 0;
    let guard = 0;
    while (quarterEnd <= currentDate && guard++ < 100) {
        const quarterKey = getQuarterKey(quarterEnd);
        if (!processedQuarters.has(quarterKey)) {
            const highestPrincipalInt = quarterHighestPrincipalInt[quarterKey] || openingBalInt;
            totalStampChargeInt += roundInt(highestPrincipalInt * (stampRate / 100) / 4);
            processedQuarters.add(quarterKey);
        }
        quarterEnd = nextQuarterEnd(quarterEnd);
    }

    return { stampChargeInt: totalStampChargeInt, hasStamp: totalStampChargeInt > 0 };
}

/**
 * Calculates details (interest in piastres, principal in piastres, and installment date)
 * for a single installment period in the amortization schedule.
 * @param {Object} params
 * @param {number} params.m - Installment index (1 to N)
 * @param {number} params.N - Total number of installments
 * @param {number} params.openingBalInt - Opening balance for this installment (in piastres)
 * @param {number} params.MInt - Target periodic installment (in piastres)
 * @param {number} params.iRate - Periodic interest rate
 * @param {number} params.m1_InterestInt - Interest for first installment (in piastres)
 * @param {number} params.standardPrincipalInt - Standard principal for first installment (in piastres)
 * @param {Date} params.m1_Date - First installment date
 * @param {number} params.freq - Installment frequency in months
 * @returns {{inteInt: number, prinInt: number, currentDate: Date}}
 */
function calculateInstallmentDetails({ m, N, openingBalInt, MInt, iRate, m1_InterestInt, standardPrincipalInt, m1_Date, freq }) {
    let inteInt, prinInt, currentDate;

    if (m === 1) {
        inteInt = m1_InterestInt;
        prinInt = standardPrincipalInt;
        if (openingBalInt < prinInt) prinInt = openingBalInt;
        currentDate = m1_Date;
    } else {
        // Periodic interest in piastres
        inteInt = roundInt(openingBalInt * iRate);

        // Periodic principal in piastres
        prinInt = MInt - inteInt;

        if (openingBalInt < prinInt || m === N) {
            prinInt = openingBalInt;
        }

        let d = new Date(m1_Date);
        d.setMonth(m1_Date.getMonth() + (m - 1) * freq);
        if (d.getDate() !== m1_Date.getDate()) { d.setDate(0); }
        currentDate = d;
    }

    // v2.9.16 (#10): principal can never be negative — a negative
    // principal would grow the balance. The generateSchedule guard
    // above is the real defence; this is the backstop.
    if (prinInt < 0) prinInt = 0;

    return { inteInt, prinInt, currentDate };
}

/**
 * Generates amortization schedule with optional stamp duty calculation
 * Uses INTEGER MATH internally (piastres) for precision
 * @param {Object} loanData - Loan parameters {P, R, N, M}
 * @param {Object} dates - Date configuration {bookingDate, m1_Date, isAdvanced}
 * @param {number} [stampRate=0] - Quarterly stamp rate percentage
 * @param {number} [freq=1] - Installment frequency in months (1=monthly, 3=quarterly)
 * @returns {Object} Schedule data with {schedule[], totalActualInterest, m1_Payment, totalStamp}
 */
function generateSchedule(loanData, dates, stampRate = 0, freq = 1) {
    if (!freq || freq < 1) freq = 1;
    let { P, R, N, M } = loanData;
    let { bookingDate, m1_Date, isAdvanced } = dates;

    let schedule = [];
    let iRate = R / 100 * (freq / 12);  // Periodic rate (monthly or quarterly)

    // === CONVERT TO INTEGER (PIASTRES) ===
    // All monetary values work in piastres (1/100 currency) to avoid float errors
    let balInt = toPiastres(P);
    let MInt = toPiastres(round2(M));  // Force 2 decimals first, then to piastres

    // Standard interest and principal in piastres
    let standardMonthlyInterestInt = roundInt(balInt * iRate);
    let standardPrincipalInt = MInt - standardMonthlyInterestInt;

    // v2.9.16 (#10): an installment that does not cover one period's
    // interest would grow the balance every period (negative
    // principal). Refuse it instead of diverging.
    if (iRate > 0 && MInt <= standardMonthlyInterestInt) {
        return { valid: false, schedule: [], totalActualInterest: 0, m1_Payment: 0, finalPayment: 0, totalStamp: 0 };
    }

    // First month calculations
    let m1_InterestInt = 0;
    let m1_PaymentInt = 0;

    if (isAdvanced) {
        const daysDiff = days360(bookingDate, m1_Date);
        // First month interest: P * (R/100) * (days/360) - all in piastres
        m1_InterestInt = roundInt(balInt * (R / 100) * (daysDiff / 360));
        m1_PaymentInt = standardPrincipalInt + m1_InterestInt;
    } else {
        m1_InterestInt = standardMonthlyInterestInt;
        m1_PaymentInt = MInt;
    }

    let totalActualInterestInt = 0;
    let totalStampInt = 0;

    // Track highest principal per quarter for stamp calculation (in piastres)
    let quarterHighestPrincipalInt = {};
    let processedQuarters = new Set();

    for (let m = 1; m <= N; m++) {
        let openingBalInt = balInt;

        const { inteInt, prinInt, currentDate } = calculateInstallmentDetails({
            m,
            N,
            openingBalInt,
            MInt,
            iRate,
            m1_InterestInt,
            standardPrincipalInt,
            m1_Date,
            freq
        });

        // Update balance (integer subtraction - no float errors!)
        balInt = balInt - prinInt;

        totalActualInterestInt += inteInt;

        // Determine previous date (booking date for m=1, previous installment date otherwise)
        const prevDate = m === 1 ? bookingDate : schedule[m - 2].rawDate;

        // Calculate stamp duty for period
        const { stampChargeInt, hasStamp } = calculatePeriodStampDutyInt({
            currentDate,
            prevDate,
            openingBalInt,
            stampRate,
            quarterHighestPrincipalInt,
            processedQuarters
        });
        totalStampInt += stampChargeInt;

        // === CONVERT BACK TO CURRENCY FOR OUTPUT ===
        schedule.push({
            m,
            rawDate: currentDate,
            inst: toCurrency(prinInt + inteInt),
            bal: toCurrency(openingBalInt),
            int: toCurrency(inteInt),
            prin: toCurrency(prinInt),
            rem: toCurrency(balInt),
            stamp: toCurrency(stampChargeInt),
            hasStamp: hasStamp
        });

        if (balInt <= 0) break;
    }

    const finalRow = schedule.length > 0 ? schedule[schedule.length - 1] : null;
    const finalPayment = finalRow ? finalRow.inst : toCurrency(MInt);

    return {
        valid: true,
        schedule,
        totalActualInterest: toCurrency(totalActualInterestInt),
        m1_Payment: toCurrency(m1_PaymentInt),
        finalPayment: finalPayment,
        totalStamp: toCurrency(totalStampInt)
    };
}

/**
 * Calculates early settlement stamp duty (in piastres) based on the highest balance in the quarter
 * @param {Array} schedule - Amortization schedule array
 * @param {Date} settlementDate - Date of early settlement
 * @param {number} principalBalanceInt - Balance in piastres
 * @param {number} stampRate - Quarterly stamp rate percentage
 * @returns {number} Settlement stamp in piastres
 */
function calculateSettlementStampInt(schedule, settlementDate, principalBalanceInt, stampRate) {
    if (stampRate <= 0 || principalBalanceInt <= 0) return 0;

    const settlementQuarter = getQuarterKey(settlementDate);
    let highestPrincipalInQuarterInt = principalBalanceInt;

    for (let i = 0; i < schedule.length; i++) {
        const entryQuarter = getQuarterKey(schedule[i].rawDate);
        if (entryQuarter === settlementQuarter) {
            const entryBalInt = toPiastres(schedule[i].bal);
            if (entryBalInt > highestPrincipalInQuarterInt) {
                highestPrincipalInQuarterInt = entryBalInt;
            }
        }
    }

    // Also include opening balance of loan if it is in the same quarter
    if (schedule.length > 0 && getQuarterKey(schedule[0].rawDate) === settlementQuarter) {
        const firstBalInt = toPiastres(schedule[0].bal);
        if (firstBalInt > highestPrincipalInQuarterInt) {
            highestPrincipalInQuarterInt = firstBalInt;
        }
    }

    return roundInt(highestPrincipalInQuarterInt * (stampRate / 100) / 4);
}

/**
 * Calculates early settlement amounts including fees and accrued interest
 * Uses INTEGER MATH internally (piastres) for precision
 * @param {Array} schedule - Amortization schedule array
 * @param {Date} settlementDate - Date of early settlement
 * @param {number} feePercentage - Early settlement fee percentage
 * @param {number} annualRate - Annual interest rate
 * @param {number} [stampRate=0] - Quarterly stamp rate percentage
 * @returns {Object} Settlement breakdown with totals
 */
function calculateEarlySettlement(schedule, settlementDate, feePercentage, annualRate, stampRate = 0, loanStartDate = null, freq = 1) {
    if (!schedule || schedule.length === 0 || !settlementDate) {
        return { valid: false };
    }

    // Validate fee: a settlement fee is a percentage of the balance, so
    // it must be within 0-100. Reject (do not silently clamp) negative
    // fees — which would reduce the total — and fees over 100%.
    const feePct = safeParseFloat(feePercentage);
    if (!isFinite(feePct) || feePct < 0 || feePct > 100) {
        return { valid: false, error: 'invalid_fee', message: 'Early settlement fee must be between 0% and 100%.' };
    }
    if (!isFinite(safeParseFloat(annualRate)) || safeParseFloat(annualRate) < 0) {
        return { valid: false, error: 'invalid_rate', message: 'Annual rate must be 0% or more.' };
    }
    feePercentage = feePct;
    annualRate = safeParseFloat(annualRate);

    const settlementNum = dateNum(settlementDate);

    // Validate against loan start date if provided (or attached to schedule)
    const start = loanStartDate || schedule.startDate || null;
    if (start && settlementNum < dateNum(start)) {
        return { valid: false, error: 'out_of_period' };
    }

    // Bank Regulations: Early settlement before the first installment maturity (Pre-M1) is prohibited
    const firstInstallmentNum = dateNum(schedule[0].rawDate);
    if (settlementNum < firstInstallmentNum) {
        return { valid: false, error: 'pre_m1_prohibited', message: 'Early settlement before the first installment maturity is prohibited by bank regulations.' };
    }

    // Early settlement must occur before final installment maturity
    const finalInstallmentNum = dateNum(schedule[schedule.length - 1].rawDate);
    if (settlementNum >= finalInstallmentNum) {
        return { valid: false, error: 'out_of_period', message: 'Loan fully paid' };
    }

    let lastPaidIndex = -1;

    for (let i = 0; i < schedule.length; i++) {
        if (dateNum(schedule[i].rawDate) <= settlementNum) {
            lastPaidIndex = i;
        } else {
            break;
        }
    }

    let principalBalance, lastPaidDate, nextInstallmentDate, nextInstallmentInterest;

    if (lastPaidIndex === -1) {
        principalBalance = schedule[0].bal;
        lastPaidDate = null;
        nextInstallmentDate = schedule[0].rawDate;
        nextInstallmentInterest = schedule[0].int;
    } else {
        principalBalance = schedule[lastPaidIndex].rem;
        lastPaidDate = schedule[lastPaidIndex].rawDate;
        nextInstallmentDate = schedule[lastPaidIndex + 1].rawDate;
        nextInstallmentInterest = schedule[lastPaidIndex + 1].int;
    }

    // === CONVERT TO INTEGER (PIASTRES) ===
    let principalBalanceInt = toPiastres(principalBalance);
    let nextInstallmentInterestInt = toPiastres(nextInstallmentInterest);

    // Fee calculation in piastres
    let feeInt = roundInt(principalBalanceInt * (feePercentage / 100));
    let accruedInterestInt = 0;
    let daysElapsed = 0;

    if (lastPaidDate) {
        daysElapsed = Math.max(0, days360(lastPaidDate, settlementDate));
        const daysInPeriod = days360(lastPaidDate, nextInstallmentDate);
        if (daysInPeriod > 0 && daysElapsed > 0) {
            accruedInterestInt = roundInt((nextInstallmentInterestInt / daysInPeriod) * daysElapsed);
        }
    } else {
        const dailyRate = annualRate / 100 / 360;
        // v2.9.19 (F2): freq is a parameter now — the old schedule.freq
        // read always fell back to 1 because nobody ever set that property.
        const startDateForAccrual = start || (schedule[0]?.rawDate ? addMonthsClamped(schedule[0].rawDate, -freq) : new Date(settlementDate.getFullYear(), settlementDate.getMonth(), 1));
        daysElapsed = Math.max(0, days360(startDateForAccrual, settlementDate));
        accruedInterestInt = roundInt(principalBalanceInt * dailyRate * daysElapsed);
    }

    // Calculate settlement stamp (quarter's stamp based on HIGHEST principal in the quarter)
    const settlementStampInt = calculateSettlementStampInt(schedule, settlementDate, principalBalanceInt, stampRate);

    // Total settlement in piastres (integer addition - no float errors!)
    const totalSettlementInt = principalBalanceInt + feeInt + accruedInterestInt + settlementStampInt;

    // === CONVERT BACK TO CURRENCY FOR OUTPUT ===
    return {
        valid: true,
        principalBalance: toCurrency(principalBalanceInt),
        fee: toCurrency(feeInt),
        accruedInterest: toCurrency(accruedInterestInt),
        settlementStamp: toCurrency(settlementStampInt),
        totalSettlement: toCurrency(totalSettlementInt),
        daysElapsed: daysElapsed,
        lastPaidInstallment: lastPaidIndex + 1,
        lastPaidDate: lastPaidDate,
        nextInstallmentDate: nextInstallmentDate,
        remainingInstallments: schedule.length - (lastPaidIndex + 1)
    };
}

/**
 * Solves for the loan amount (TD₂) in the self-sufficient TD doubling strategy.
 *
 * Strategy: Client has TD₁, takes a loan against it. Loan proceeds minus admin
 * fees become TD₂. Both TDs earn monthly interest which must fully cover the
 * loan installment AND quarterly stamp duty — the customer pays nothing.
 *
 * Key constraints:
 *   - totalTdInterest ≥ totalLoanCost (installments + stamp over the full term)
 *   - TD₂ = floor(grossLoan × feeFactor / 1000) × 1000 (rounded DOWN, no fractions)
 *   - Admin fees can have fractions (e.g., 5808.08), but TD amounts cannot
 *
 * Algorithm:
 *   1. Analytic formula gives initial gross loan estimate (ignoring stamp)
 *   2. Derive td2 from grossLoan with proper fractional admin fees
 *   3. Iterate td2 downward (in 1000 steps) until total TD interest covers
 *      total loan cost including quarterly stamp duty
 *
 * @param {number} td1 - Original Term Deposit amount
 * @param {number} tdRate - TD₁ annual interest rate (%)
 * @param {number} loanRate - Loan annual interest rate (%)
 * @param {number} N - Loan period in months
 * @param {Object} dates - {bookingDate, m1_Date, isAdvanced}
 * @param {number} stampRate - Quarterly stamp rate (%)
 * @param {number} adminFees - Admin fees percentage (%)
 * @param {number} [td2Rate] - TD₂ annual interest rate (%), defaults to tdRate
 * @returns {Object} Solution with {valid, grossLoan, td2, monthlyTdInterest, totalTdInterest,
 *                    totalLoanCost, totalTdsAtEnd, simpleInterestAlt, netBenefit, adminFeesAmount, ...}
 */
/**
 * Evaluates a candidate td2 amount for the self-sufficient loan solution
 * @param {number} td2 - Candidate TD2 amount
 * @param {Object} params - Context and rate parameters
 * @returns {Object|null} Solution object if valid, null otherwise
 */
function evaluateTdLoanCandidate(td2, params) {
    const {
        td1,
        monthlyTd1Rate,
        monthlyTd2Rate,
        loanRate,
        N,
        dates,
        stampRate,
        adminFees,
        feeFactor,
        freq,
        cd1AccrualDate,
        cd2AccrualDate
    } = params;

    const grossLoan = feeFactor > 0 ? Math.ceil(td2 / feeFactor) : td2;
    const netLoan = grossLoan * feeFactor;
    if (Math.floor(netLoan / 1000) * 1000 < td2) return null;

    // Collateral cap: a candidate whose gross loan exceeds the maximum
    // allowed loan (90% of collateral / redemption, capped at 100M) is
    // NOT a valid solution, even if the TD income would cover it.
    // Return a valid:false object (not null) so the caller can tell a
    // cap failure apart from "TD income does not cover the loan" and
    // report the specific 90%-limit error.
    const maxAllowedLoan = round2((params && params.maxAllowedLoan !== undefined) ? Math.min(params.maxAllowedLoan, 100000000) : Math.min(0.90 * td1, 100000000));
    if (grossLoan > maxAllowedLoan + 0.01) {
        return { valid: false, exceedsCollateralLimit: true, grossLoan, maxAllowedLoan, td2 };
    }

    const loanCalc = calculateLoan({ amount: String(grossLoan), rate: String(loanRate), period: String(N) }, 'installment', freq);
    if (!loanCalc.valid) return null;

    // Run full amortization schedule for buffer and stamp calculation
    const sched = generateSchedule(
        { P: grossLoan, R: loanRate, N: N, M: loanCalc.M },
        dates, stampRate, freq
    );

    // --- Two-pass buffer calculation ---
    const oldBuffer = Math.max(0, round2(sched.m1_Payment - loanCalc.M));
    const initEffectiveTd2 = Math.floor((netLoan - oldBuffer) / 1000) * 1000;

    const cd1Payments = countCdPaymentsBeforeM1(cd1AccrualDate, dates.m1_Date);
    const cd2Payments = countCdPaymentsBeforeM1(cd2AccrualDate, dates.m1_Date);
    const cd1InterestBefore = td1 * monthlyTd1Rate * cd1Payments;
    const cd2InterestBefore = initEffectiveTd2 > 0 ? initEffectiveTd2 * monthlyTd2Rate * cd2Payments : 0;
    const availableCdInterest = round2(cd1InterestBefore + cd2InterestBefore);

    const buffer = Math.max(0, round2(sched.m1_Payment - availableCdInterest));
    const effectiveTd2 = Math.floor((netLoan - buffer) / 1000) * 1000;
    if (effectiveTd2 <= 0) return null;

    const periodicTdInterest = ((td1 * monthlyTd1Rate) + (effectiveTd2 * monthlyTd2Rate)) * freq;

    let totalLoanCost = 0;
    const actualPeriods = sched.schedule.length;
    for (let j = 0; j < actualPeriods; j++) {
        const entry = sched.schedule[j];
        totalLoanCost += entry.int + entry.prin + entry.stamp;
    }

    const totalTdIncome = periodicTdInterest * actualPeriods;

    if (periodicTdInterest >= loanCalc.M && totalTdIncome + buffer >= totalLoanCost) {
        const adminFeesAmount = round2(grossLoan * adminFees / 100);
        const periodicTdInterestR = round2(periodicTdInterest);
        const totalTdInterest = round2(periodicTdInterestR * actualPeriods);
        const totalLoanCostR = round2(totalLoanCost);
        const totalTdsAtEnd = td1 + effectiveTd2;
        const actualMonths = actualPeriods * freq;
        const simpleInterestAlt = round2(td1 + (td1 * monthlyTd1Rate * actualMonths));
        const monthlySurplus = round2(periodicTdInterestR - loanCalc.M);
        // v2.9.16 (#11): the client also keeps the monthly surplus every
        // period, so the true value at maturity is the TDs plus the
        // accumulated surplus — the old total understated the program
        // while the offer copy claimed the surplus is "in your account".
        const netBenefit = round2((totalTdsAtEnd + monthlySurplus * actualPeriods) - simpleInterestAlt);
        const years = actualMonths / 12;
        const effectiveRate = years > 0 ? round2((effectiveTd2 / td1) / years * 100) : 0;

        return {
            valid: true,
            grossLoan: grossLoan,
            td2: effectiveTd2,
            monthlyTdInterest: periodicTdInterestR,
            installment: round2(loanCalc.M),
            monthlySurplus: monthlySurplus,
            totalTdInterest: totalTdInterest,
            totalLoanCost: totalLoanCostR,
            totalTdsAtEnd: totalTdsAtEnd,
            simpleInterestAlt: simpleInterestAlt,
            netBenefit: netBenefit,
            effectiveRate: effectiveRate,
            adminFeesAmount: adminFeesAmount,
            totalStamp: sched.totalStamp || 0,
            actualMonths: actualMonths,
            m1_Payment: sched.m1_Payment,
            firstInstBuffer: buffer,
            availableCdInterest: availableCdInterest,
            netLeftover: round2(netLoan - buffer - effectiveTd2),
            totalCollateral: td1,
            maxAllowedLoan: maxAllowedLoan,
            exceedsCollateralLimit: false
        };
    }

    return null;
}

/**
 * @param {Date|null} [cd1AccrualDate] - Next CD₁ interest payment date (used for accurate buffer)
 * @param {Date|null} [cd2AccrualDate] - First CD₂ interest payment date (used for accurate buffer)
 */
// Shared result shape for "loan exceeds the 90% collateral limit" (was
// returned inline at two sites in the TD solver).
function exceedsCollateralLimitResult(r) {
    return {
        valid: false,
        exceedsCollateralLimit: true,
        grossLoan: r.grossLoan,
        maxAllowedLoan: r.maxAllowedLoan
    };
}

// v2.9.49 (F20): iteration cap for the td2 scan in solveTdLoan below.
// PROOF the cap is unreachable for every real input:
// - The scan starts at td2 = min(analytic estimate, capTd2), both floored
//   to multiples of 1000, and steps down by 1000 to 1000 — so it runs at
//   most capTd2 / 1000 iterations.
// - capTd2 = floor(maxAllowedLoan * feeFactor / 1000) * 1000, and
//   maxAllowedLoan is hard-capped at MAX_SECURED_LOAN = 100,000,000 EGP
//   (below, and again in evaluateTdLoanCandidate) — so capTd2 <= 100M *
//   feeFactor, whatever td1 is (even a 5-billion TD cannot push it higher).
// - feeFactor = 1 - adminFees/100; admin fees is a validated percentage
//   (bindPercentCap flags < 0 and > 100 as errors, app.js:549), so for
//   every input the app can produce feeFactor <= 1 and the scan runs at
//   most 100,000 iterations.
// - The cap sits at 120,000: 20% above that absolute maximum, 46% above
//   the measured worst case (82,349 iterations at TD1=5B, Phase 0
//   reproduction, pinned in v2938_test.js). It can only be reached if
//   feeFactor > 1.2 (adminFees < -20%), which no validated input produces.
// - If it ever did trigger, the break falls through to the normal
//   loop-exhaustion return below, so the result is exactly what a
//   completed scan would return (the over-cap result if one was seen,
//   else {valid:false}).
const MAX_TD2_ITERATIONS = 120000;

function solveTdLoan(td1, tdRate, loanRate, N, dates, stampRate, adminFees, td2Rate, freq, cd1AccrualDate, cd2AccrualDate) {
    if (!freq || freq < 1) freq = 1;

    // Support multi-collateral array passed as td1
    let totalCollateral = 0;
    let totalMonthlyCollateralIncome = 0;
    let maxAllowedLoan = 0;
    if (Array.isArray(td1)) {
        td1.forEach(c => {
            const a = safeParseFloat(c.amount) || 0;
            const r = safeParseFloat(c.rate) || 0;
            const red = safeParseFloat(c.redemption);
            if (a > 0) {
                totalCollateral += a;
                // Rule: 90% of nominal value or redemption value, whichever is lower
                const colMax = (red !== undefined && red !== null && !isNaN(red) && red > 0)
                    ? Math.min(a * 0.90, red)
                    : a * 0.90;
                maxAllowedLoan += colMax;
            }
            if (a > 0 && r > 0) {
                totalMonthlyCollateralIncome += (a * r / 1200);
            }
        });
        if (totalCollateral <= 0 || totalMonthlyCollateralIncome <= 0) {
            return { valid: false };
        }
        tdRate = (totalMonthlyCollateralIncome * 1200) / totalCollateral;
        td1 = totalCollateral;
    } else {
        maxAllowedLoan = 0.90 * td1;
    }

    const MAX_SECURED_LOAN = 100000000;
    maxAllowedLoan = Math.min(maxAllowedLoan, MAX_SECURED_LOAN);

    // Default td2Rate to tdRate if not provided
    if (td2Rate === undefined || td2Rate === null || isNaN(td2Rate)) td2Rate = tdRate;
    if (td1 <= 0 || tdRate <= 0 || loanRate <= 0 || N <= 0 || td2Rate <= 0) {
        return { valid: false };
    }

    const monthlyTd1Rate = tdRate / 1200;
    const monthlyTd2Rate = td2Rate / 1200;
    const feeFactor = 1 - (adminFees / 100); // Net factor: e.g., 0.99 for 1% fees
    const i = loanRate / 100 * (freq / 12);  // Periodic loan rate

    // Annuity factor: installment = grossLoan × annuityFactor
    const annFac = annuityFactor(i, N);

    // --- Step 1: Analytic estimate (ignoring stamp) ---
    // Constraint: periodic TD income = periodic loan installment
    // (td1 × monthlyTd1Rate + grossLoan × feeFactor × monthlyTd2Rate) × freq = grossLoan × annFac
    // Rearranging: grossLoan = (td1 × monthlyTd1Rate × freq) / (annuityFactor - feeFactor × monthlyTd2Rate × freq)
    const periodicTd2Rate = monthlyTd2Rate * freq;
    const periodicTd1Rate = monthlyTd1Rate * freq;
    const denominator = annFac - feeFactor * periodicTd2Rate;
    if (denominator <= 0) {
        return { valid: false };
    }

    const grossLoanEst = (td1 * periodicTd1Rate) / denominator;
    if (!isFinite(grossLoanEst) || grossLoanEst <= 0) {
        return { valid: false };
    }

    // --- Step 2: Derive initial td2 with proper fractional admin fees ---
    // Admin fees produce a fractional net loan (e.g., 580808 × 0.99 = 574999.92)
    // TD amounts cannot have fractions, so floor to nearest 1000
    const netLoanEst = grossLoanEst * feeFactor;
    let td2 = Math.floor(netLoanEst / 1000) * 1000;

    if (td2 <= 0) {
        return { valid: false };
    }

    const candidateParams = {
        td1,
        monthlyTd1Rate,
        monthlyTd2Rate,
        loanRate,
        N,
        dates,
        stampRate,
        adminFees,
        feeFactor,
        freq,
        cd1AccrualDate,
        cd2AccrualDate,
        maxAllowedLoan
    };

    // --- Step 3: Iterate td2 downward until conditions are met ---
    // Remember the first over-cap candidate so that, if no candidate
    // fits under the collateral limit, we can report the specific
    // 90%-limit failure instead of a generic "no solution".
    // v2.9.19 (F20): the loop used to step down by 1000 from the analytic
    // estimate with NO bound — but for a huge TD the estimate can sit
    // ~80M above the 100M cap, so it ran ~80,000 full schedules (up to
    // 600 rows + a stamp walk each) that all fail the same cap check.
    // Any td2 whose gross loan exceeds the cap is invalid by definition,
    // so start at the largest td2 that fits under the cap instead.
    // grossLoan = ceil(td2 / feeFactor), so that is
    // floor(maxAllowedLoan * feeFactor / 1000) * 1000.
    // (A binary search was tried and reverted: validity is NOT
    // monotonic from td2=1000 up — for very small td2 the candidate is
    // invalid because the buffer eats the net loan, so the valid region
    // is a band, not a half-line. The linear scan from the top is what
    // finds the first valid td2, and the clamp is what bounds the cost.)
    let exceedsResult = null;
    const capTd2 = Math.floor((maxAllowedLoan * feeFactor) / 1000) * 1000;
    if (td2 > capTd2) {
        // The estimate is over the cap: record it once for the specific
        // 90%-limit error (the loop used to meet it first), then start
        // the search at the cap.
        const overCap = evaluateTdLoanCandidate(td2, candidateParams);
        if (overCap && overCap.exceedsCollateralLimit) exceedsResult = overCap;
        td2 = capTd2;
    }
    if (td2 < 1000) {
        if (exceedsResult) {
            return exceedsCollateralLimitResult(exceedsResult);
        }
        return { valid: false };
    }
    // v2.9.49 (F20): cap the scan — see MAX_TD2_ITERATIONS above. The
    // break falls through to the loop-exhaustion return below, so a
    // triggered cap returns exactly what a completed scan would.
    let td2Iterations = 0;
    for (; td2 >= 1000; td2 -= 1000) {
        if (++td2Iterations > MAX_TD2_ITERATIONS) break;
        const result = evaluateTdLoanCandidate(td2, candidateParams);
        if (result && result.valid) return result;
        if (result && result.exceedsCollateralLimit && !exceedsResult) exceedsResult = result;
    }

    if (exceedsResult) {
        return exceedsCollateralLimitResult(exceedsResult);
    }
    return { valid: false };
}

/**
 * Generates a deterministic Calculation Fingerprint (short hash)
 * Used for auditability - same inputs always produce same fingerprint
 * @param {Object} inputs - Comprehensive input set for audit:
 *   - amount, rate, period
 *   - startDate (ISO YYYY-MM-DD)
 *   - adminFees, stampRate
 *   - firstInstDate (ISO YYYY-MM-DD, optional)
 * @param {string} appVersion - Current app version
 * @returns {string} Fingerprint in format "v1.12-XXXXXX"
 */
function generateFingerprint(inputs, appVersion) {
    // Create canonical input string (order matters for determinism)
    // We include hardcoded conventions (30/360) to ensure future changes break the hash
    const canonical = [
        String(inputs.amount || 0),
        String(inputs.rate || 0),
        String(inputs.period || 0),
        String(inputs.freq || 1),
        String(inputs.startDate || ''), // Expecting ISO date
        String(inputs.adminFees || 0),
        String(inputs.stampRate || 0),
        String(inputs.firstInstDate || ''), // Expecting ISO date
        '30/360', // Hardcoded convention
        String(inputs.target || 'installment'), // Calculation target
        appVersion
    ].join('|');

    // DJB2 hash algorithm (fast, non-cryptographic, deterministic)
    let hash = 5381;
    for (let i = 0; i < canonical.length; i++) {
        hash = ((hash << 5) + hash) + canonical.charCodeAt(i);
        hash = hash & 0xFFFFFFFF; // Convert to 32-bit integer
    }

    // Convert to positive number and then to Base36 (alphanumeric)
    const hashPositive = Math.abs(hash) >>> 0;
    const hashStr = hashPositive.toString(36).toUpperCase().padStart(6, '0').slice(-6);

    // Format: v{majorVersion}-{HASH}
    // v2.9.18 (#8): guard the split — an undefined or malformed version
    // used to throw here, in the success path.
    const versionParts = String(appVersion || '').split('.');
    const versionPrefix = 'v' + (versionParts[0] || '0') + '.' + (versionParts[1] || '0');
    return `${versionPrefix}-${hashStr}`;
}
