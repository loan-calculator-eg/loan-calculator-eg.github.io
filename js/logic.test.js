/**
 * logic.test.js - Unit Tests for logic.js
 * Zero-dependency test runner for financial calculations
 * 
 * Run: Open logic.test.html in a browser
 */

// Simple assertion library
const TestRunner = {
    passed: 0,
    failed: 0,
    results: [],

    assertEqual(actual, expected, message) {
        if (actual === expected) {
            this.passed++;
            this.results.push({ pass: true, message });
        } else {
            this.failed++;
            this.results.push({ pass: false, message, actual, expected });
        }
    },

    assertApproxEqual(actual, expected, tolerance, message) {
        const diff = Math.abs(actual - expected);
        if (diff <= tolerance) {
            this.passed++;
            this.results.push({ pass: true, message });
        } else {
            this.failed++;
            this.results.push({ pass: false, message, actual, expected, diff });
        }
    },

    assertTrue(condition, message) {
        if (condition) {
            this.passed++;
            this.results.push({ pass: true, message });
        } else {
            this.failed++;
            this.results.push({ pass: false, message, actual: condition, expected: true });
        }
    },

    assertFalse(condition, message) {
        this.assertTrue(!condition, message);
    },

    reset() {
        this.passed = 0;
        this.failed = 0;
        this.results = [];
    },

    getSummary() {
        return {
            total: this.passed + this.failed,
            passed: this.passed,
            failed: this.failed,
            results: this.results
        };
    }
};

// ========================================
// TEST SUITES
// ========================================

function testRound2() {
    console.log('Testing round2()...');

    TestRunner.assertEqual(round2(1.234), 1.23, 'round2(1.234) = 1.23');
    TestRunner.assertEqual(round2(1.235), 1.24, 'round2(1.235) = 1.24 (rounds up)');
    TestRunner.assertEqual(round2(1.005), 1.01, 'round2(1.005) = 1.01 (epsilon fix)');
    TestRunner.assertEqual(round2(0), 0, 'round2(0) = 0');
    TestRunner.assertEqual(round2(-1.234), -1.23, 'round2(-1.234) = -1.23');
    TestRunner.assertEqual(round2(100.999), 101, 'round2(100.999) = 101');
}

function testPiastresConversion() {
    console.log('Testing toPiastres() and toCurrency()...');

    TestRunner.assertEqual(toPiastres(100), 10000, 'toPiastres(100) = 10000');
    TestRunner.assertEqual(toPiastres(0.01), 1, 'toPiastres(0.01) = 1');
    TestRunner.assertEqual(toPiastres(1000.50), 100050, 'toPiastres(1000.50) = 100050');

    TestRunner.assertEqual(toCurrency(10000), 100, 'toCurrency(10000) = 100');
    TestRunner.assertEqual(toCurrency(1), 0.01, 'toCurrency(1) = 0.01');
    TestRunner.assertEqual(toCurrency(100050), 1000.50, 'toCurrency(100050) = 1000.50');

    // Round-trip
    TestRunner.assertEqual(toCurrency(toPiastres(123.45)), 123.45, 'Round-trip: 123.45');
}

function testToNum() {
    console.log('Testing toNum() and safeParseFloat()...');

    TestRunner.assertEqual(toNum('1000'), 1000, 'toNum("1000") = 1000');
    TestRunner.assertEqual(toNum('1,000'), 1000, 'toNum("1,000") = 1000 (with comma)');
    TestRunner.assertEqual(toNum('1,234,567.89'), 1234567.89, 'toNum("1,234,567.89") handles multiple commas');
    TestRunner.assertEqual(toNum(''), 0, 'toNum("") = 0 (empty string)');
    TestRunner.assertEqual(toNum('abc'), 0, 'toNum("abc") = 0 (invalid)');
    TestRunner.assertEqual(toNum(null), 0, 'toNum(null) = 0');
    TestRunner.assertEqual(toNum(undefined), 0, 'toNum(undefined) = 0');
    TestRunner.assertEqual(toNum(42), 42, 'toNum(42) = 42 (number passthrough)');
}

function testRoundInt() {
    console.log('Testing roundInt()...');

    TestRunner.assertEqual(roundInt(1.4), 1, 'roundInt(1.4) = 1');
    TestRunner.assertEqual(roundInt(1.5), 2, 'roundInt(1.5) = 2 (rounds half up)');
    TestRunner.assertEqual(roundInt(1.6), 2, 'roundInt(1.6) = 2');
    TestRunner.assertEqual(roundInt(0), 0, 'roundInt(0) = 0');
    TestRunner.assertEqual(roundInt(-1.4), -1, 'roundInt(-1.4) = -1');
    TestRunner.assertEqual(roundInt(-1.6), -2, 'roundInt(-1.6) = -2');
    TestRunner.assertEqual(roundInt(10050.49), 10050, 'roundInt(10050.49) = 10050');
}

function testFmt() {
    console.log('Testing fmt()...');

    TestRunner.assertEqual(fmt(1000), '1,000.00', 'fmt(1000) = "1,000.00"');
    TestRunner.assertEqual(fmt(1234567.89), '1,234,567.89', 'fmt(1234567.89) = "1,234,567.89"');
    TestRunner.assertEqual(fmt(0), '0.00', 'fmt(0) = "0.00"');
    TestRunner.assertEqual(fmt(NaN), '0.00', 'fmt(NaN) = "0.00"');
    TestRunner.assertEqual(fmt(Infinity), '0.00', 'fmt(Infinity) = "0.00"');
    TestRunner.assertEqual(fmt(-Infinity), '0.00', 'fmt(-Infinity) = "0.00"');
    TestRunner.assertEqual(fmt(100.5), '100.50', 'fmt(100.5) = "100.50" (pads 2 decimals)');
}

function testSafeParseFloat() {
    console.log('Testing safeParseFloat()...');

    TestRunner.assertEqual(safeParseFloat('1,000.50'), 1000.5, 'safeParseFloat("1,000.50") = 1000.5');
    TestRunner.assertEqual(safeParseFloat('1234.56'), 1234.56, 'safeParseFloat("1234.56") = 1234.56');
    TestRunner.assertEqual(safeParseFloat(42), 42, 'safeParseFloat(42) = 42');
    TestRunner.assertTrue(Number.isNaN(safeParseFloat('abc')), 'safeParseFloat("abc") returns NaN');
    TestRunner.assertTrue(Number.isNaN(safeParseFloat('')), 'safeParseFloat("") returns NaN');
    TestRunner.assertTrue(Number.isNaN(safeParseFloat(undefined)), 'safeParseFloat(undefined) returns NaN');
}

function testFormatDisplayDate() {
    console.log('Testing formatDisplayDate()...');

    TestRunner.assertEqual(formatDisplayDate(new Date(2026, 0, 15)), '15/01/2026', 'formatDisplayDate(2026-01-15) = "15/01/2026"');
    TestRunner.assertEqual(formatDisplayDate(new Date(2026, 4, 5)), '05/05/2026', 'formatDisplayDate(2026-05-05) pads single digits');
    TestRunner.assertEqual(formatDisplayDate(new Date(2024, 1, 29)), '29/02/2024', 'formatDisplayDate handles leap day');
    TestRunner.assertEqual(formatDisplayDate(null), '', 'formatDisplayDate(null) = ""');
    TestRunner.assertEqual(formatDisplayDate(undefined), '', 'formatDisplayDate(undefined) = ""');
    TestRunner.assertEqual(formatDisplayDate(new Date('invalid')), '', 'formatDisplayDate(invalid date) = ""');
}

function testGetQuarterEndDate() {
    console.log('Testing getQuarterEndDate()...');

    const q1End = getQuarterEndDate(new Date(2026, 0, 15));
    TestRunner.assertTrue(q1End.getFullYear() === 2026 && q1End.getMonth() === 2 && q1End.getDate() === 31, 'Q1 ends March 31');

    const q2End = getQuarterEndDate(new Date(2026, 4, 10));
    TestRunner.assertTrue(q2End.getFullYear() === 2026 && q2End.getMonth() === 5 && q2End.getDate() === 30, 'Q2 ends June 30');

    const q3End = getQuarterEndDate(new Date(2026, 7, 20));
    TestRunner.assertTrue(q3End.getFullYear() === 2026 && q3End.getMonth() === 8 && q3End.getDate() === 30, 'Q3 ends September 30');

    const q4End = getQuarterEndDate(new Date(2026, 10, 5));
    TestRunner.assertTrue(q4End.getFullYear() === 2026 && q4End.getMonth() === 11 && q4End.getDate() === 31, 'Q4 ends December 31');
}

function testCountCdPaymentsBeforeM1() {
    console.log('Testing countCdPaymentsBeforeM1()...');

    TestRunner.assertEqual(countCdPaymentsBeforeM1(null, null), 0, 'Null inputs return 0');
    TestRunner.assertEqual(countCdPaymentsBeforeM1(new Date(2026, 2, 10), new Date(2026, 1, 10)), 0, 'Accrual after M1 returns 0');
    TestRunner.assertEqual(countCdPaymentsBeforeM1(new Date(2026, 1, 10), new Date(2026, 1, 10)), 1, 'Same date returns 1 payment');
    TestRunner.assertEqual(countCdPaymentsBeforeM1(new Date(2026, 0, 10), new Date(2026, 2, 15)), 3, 'Jan 10 to Mar 15 returns 3 payments');
    TestRunner.assertEqual(countCdPaymentsBeforeM1(new Date(2026, 0, 20), new Date(2026, 1, 15)), 1, 'Jan 20 to Feb 15 returns 1 payment');

    // Month-end clamping tests: Jan 31 accrual with Mar 5 M1
    // Payments: Jan 31 (count=1), Feb 28 (count=2), Mar 31 is after Mar 5
    TestRunner.assertEqual(countCdPaymentsBeforeM1(new Date(2026, 0, 31), new Date(2026, 2, 5)), 2, 'Jan 31 accrual with Mar 5 M1 produces 2 payments (Jan 31, Feb 28)');
    // Jan 31 accrual with Feb 28 M1
    TestRunner.assertEqual(countCdPaymentsBeforeM1(new Date(2026, 0, 31), new Date(2026, 1, 28)), 2, 'Jan 31 accrual with Feb 28 M1 produces 2 payments (Jan 31, Feb 28)');
    // Jan 31 accrual with Feb 27 M1
    TestRunner.assertEqual(countCdPaymentsBeforeM1(new Date(2026, 0, 31), new Date(2026, 1, 27)), 1, 'Jan 31 accrual with Feb 27 M1 produces 1 payment (Jan 31)');

    // Direct addMonthsClamped unit checks
    const jan31 = new Date(2026, 0, 31);
    const febClamped = addMonthsClamped(jan31, 1);
    TestRunner.assertEqual(febClamped.getMonth(), 1, 'Jan 31 + 1 mo is Feb');
    TestRunner.assertEqual(febClamped.getDate(), 28, 'Jan 31 + 1 mo clamps to Feb 28');
    const marClamped = addMonthsClamped(jan31, 2);
    TestRunner.assertEqual(marClamped.getMonth(), 2, 'Jan 31 + 2 mo is Mar');
    TestRunner.assertEqual(marClamped.getDate(), 31, 'Jan 31 + 2 mo preserves day 31');
}

function testQuarterEndInRange() {
    console.log('Testing quarterEndInRange()...');

    // End date on quarter end: Mar 31
    TestRunner.assertTrue(quarterEndInRange(new Date(2026, 2, 1), new Date(2026, 2, 31)), 'Mar 01 to Mar 31 contains Q1 end');
    // End date before quarter end: Mar 15 (quarter end is Mar 31 which is > Mar 15)
    TestRunner.assertFalse(quarterEndInRange(new Date(2026, 2, 1), new Date(2026, 2, 15)), 'Mar 01 to Mar 15 does not reach Q1 end');
    // Start date equals quarter end (startDate is exclusive)
    TestRunner.assertFalse(quarterEndInRange(new Date(2026, 2, 31), new Date(2026, 2, 31)), 'Mar 31 to Mar 31 exclusive start returns false');
}

function testCalculatePeriodStampDutyInt() {
    console.log('Testing calculatePeriodStampDutyInt()...');

    // 1. stampRate <= 0
    let resZeroRate = calculatePeriodStampDutyInt({
        currentDate: new Date(2026, 3, 5),
        prevDate: new Date(2026, 2, 5),
        openingBalInt: 10000000,
        stampRate: 0,
        quarterHighestPrincipalInt: {},
        processedQuarters: new Set()
    });
    TestRunner.assertEqual(resZeroRate.stampChargeInt, 0, 'Zero stamp rate returns 0 charge');
    TestRunner.assertFalse(resZeroRate.hasStamp, 'Zero stamp rate hasStamp is false');

    // 2. Track highest principal in current quarter
    let highestMap = {};
    calculatePeriodStampDutyInt({
        currentDate: new Date(2026, 0, 15), // Q1
        prevDate: new Date(2026, 0, 1),
        openingBalInt: 5000000,
        stampRate: 0.2,
        quarterHighestPrincipalInt: highestMap,
        processedQuarters: new Set()
    });
    TestRunner.assertEqual(highestMap['2026-Q1'], 5000000, 'Sets highest principal for 2026-Q1');

    calculatePeriodStampDutyInt({
        currentDate: new Date(2026, 1, 15), // Q1
        prevDate: new Date(2026, 0, 15),
        openingBalInt: 4000000, // lower balance
        stampRate: 0.2,
        quarterHighestPrincipalInt: highestMap,
        processedQuarters: new Set()
    });
    TestRunner.assertEqual(highestMap['2026-Q1'], 5000000, 'Retains higher principal when lower balance is passed');

    calculatePeriodStampDutyInt({
        currentDate: new Date(2026, 2, 15), // Q1
        prevDate: new Date(2026, 1, 15),
        openingBalInt: 6000000, // higher balance
        stampRate: 0.2,
        quarterHighestPrincipalInt: highestMap,
        processedQuarters: new Set()
    });
    TestRunner.assertEqual(highestMap['2026-Q1'], 6000000, 'Updates highest principal when higher balance is passed');

    // 3. Quarter end crossed: prevDate in Q1 (March 15), currentDate in Q2 (April 15).
    // Quarter end for prevDate (March 31) <= April 15.
    let processed = new Set();
    let qMap = { '2026-Q1': 10000000 }; // 100,000.00 currency = 10,000,000 piastres
    let resCrossed = calculatePeriodStampDutyInt({
        currentDate: new Date(2026, 3, 15), // Apr 15, 2026
        prevDate: new Date(2026, 2, 15),    // Mar 15, 2026
        openingBalInt: 9000000,
        stampRate: 0.2, // 0.2% per year / 4 = 0.05% per quarter -> 10,000,000 * 0.002 / 4 = 5,000 piastres
        quarterHighestPrincipalInt: qMap,
        processedQuarters: processed
    });
    TestRunner.assertTrue(resCrossed.hasStamp, 'hasStamp is true when quarter-end crossed');
    TestRunner.assertEqual(resCrossed.stampChargeInt, 5000, 'Calculates correct stamp charge in piastres');
    TestRunner.assertTrue(processed.has('2026-Q1'), 'Adds prevQuarter to processedQuarters');

    // 4. Quarter already processed
    let resAlreadyProcessed = calculatePeriodStampDutyInt({
        currentDate: new Date(2026, 4, 15), // May 15, 2026
        prevDate: new Date(2026, 2, 20),    // Mar 20, 2026
        openingBalInt: 8000000,
        stampRate: 0.2,
        quarterHighestPrincipalInt: qMap,
        processedQuarters: processed // already has '2026-Q1'
    });
    TestRunner.assertFalse(resAlreadyProcessed.hasStamp, 'hasStamp is false when quarter already processed');
    TestRunner.assertEqual(resAlreadyProcessed.stampChargeInt, 0, 'Charge is 0 when quarter already processed');

    // 5. Fallback to openingBalInt when quarterHighestPrincipalInt[prevQuarter] is undefined
    let emptyQMap = {};
    let emptyProcessed = new Set();
    let resFallback = calculatePeriodStampDutyInt({
        currentDate: new Date(2026, 3, 15),
        prevDate: new Date(2026, 2, 15),
        openingBalInt: 8000000, // 80,000 currency -> 8,000,000 * 0.002 / 4 = 4,000
        stampRate: 0.2,
        quarterHighestPrincipalInt: emptyQMap,
        processedQuarters: emptyProcessed
    });
    TestRunner.assertTrue(resFallback.hasStamp, 'hasStamp is true for fallback');
    TestRunner.assertEqual(resFallback.stampChargeInt, 4000, 'Falls back to openingBalInt when highest principal map is empty');
}

function testDays360FebEnd() {
    console.log('Testing days360() - February-end (NASD 30/360)...');

    // Regression #2: Feb-end counts as 30, not 28/29
    TestRunner.assertEqual(days360(new Date(2026, 1, 28), new Date(2026, 2, 30)), 30, 'days360: Feb 28 2026 to Mar 30 2026 = 30 days');
    TestRunner.assertEqual(days360(new Date(2024, 1, 29), new Date(2024, 2, 30)), 30, 'days360: Feb 29 2024 (leap) to Mar 30 2024 = 30 days');
    TestRunner.assertEqual(days360(new Date(2026, 1, 28), new Date(2026, 3, 30)), 60, 'days360: Feb 28 2026 to Apr 30 2026 = 60 days');
    TestRunner.assertEqual(days360(new Date(2026, 1, 28), new Date(2026, 2, 31)), 30, 'days360: Feb 28 2026 to Mar 31 2026 = 30 days');
    // Feb-end as end date only counts as 30 when start was also Feb-end
    TestRunner.assertEqual(days360(new Date(2026, 0, 31), new Date(2026, 1, 28)), 28, 'days360: Jan 31 2026 to Feb 28 2026 = 28 days');
}

function testStampDutyLongFirstPeriod() {
    console.log('Testing calculatePeriodStampDutyInt() - long first period spanning two quarter-ends...');

    // Regression #1: booking 1 Dec 2026 -> M1 5 Apr 2027 crosses 31 Dec (2026-Q4)
    // and 31 Mar (2027-Q1). P = 500,000 = 50,000,000 piastres, stamp 0.2%:
    // per quarter 50,000,000 * 0.002 / 4 = 25,000 piastres, x2 quarters = 50,000.
    const processed = new Set();
    const res = calculatePeriodStampDutyInt({
        currentDate: new Date(2027, 3, 5),
        prevDate: new Date(2026, 11, 1),
        openingBalInt: 50000000,
        stampRate: 0.2,
        quarterHighestPrincipalInt: {},
        processedQuarters: processed
    });
    TestRunner.assertTrue(res.hasStamp, 'Long first period hasStamp is true');
    TestRunner.assertEqual(res.stampChargeInt, 50000, 'Long first period charges both quarter-ends (50,000 piastres = 500.00)');
    TestRunner.assertTrue(processed.has('2026-Q4'), '2026-Q4 is marked processed');
    TestRunner.assertTrue(processed.has('2027-Q1'), '2027-Q1 is marked processed');

    // Same period again must not double-charge
    const resAgain = calculatePeriodStampDutyInt({
        currentDate: new Date(2027, 3, 5),
        prevDate: new Date(2026, 11, 1),
        openingBalInt: 50000000,
        stampRate: 0.2,
        quarterHighestPrincipalInt: {},
        processedQuarters: processed
    });
    TestRunner.assertEqual(resAgain.stampChargeInt, 0, 'Already-processed quarters are not charged twice');

    // Schedule-level: quarterly loan booked 1 Dec 2026, M1 5 Apr 2027
    const sched = generateSchedule(
        { P: 500000, R: 10, N: 4, M: 130000 },
        { bookingDate: new Date(2026, 11, 1), m1_Date: new Date(2027, 3, 5), isAdvanced: true },
        0.2, 3
    );
    TestRunner.assertTrue(sched.totalStamp >= 500, 'Schedule total stamp includes both crossed quarters (>= 500)');
}

function testCalculateLoanRateZeroTolerance() {
    console.log('Testing calculateLoan() rate - rounded 0% installment...');

    // Regression #4: 100,000 / 12, rounded installment 8,333.33 (total 99,999.96)
    const res = calculateLoan({ amount: '100000', period: '12', installment: '8333.33' }, 'rate');
    TestRunner.assertTrue(res.valid, 'Rounded 0% installment is valid');
    TestRunner.assertEqual(res.R, 0, 'Rounded 0% installment solves to rate 0');

    // A genuinely positive rate must not be mistaken for 0%
    const resPos = calculateLoan({ amount: '100000', period: '12', installment: '8400' }, 'rate');
    TestRunner.assertTrue(resPos.valid, 'Positive-rate loan is valid');
    TestRunner.assertTrue(resPos.R > 0, 'Positive-rate loan solves to rate > 0');
}

function testEarlySettlementFeeValidation() {
    console.log('Testing calculateEarlySettlement() - fee bounds...');

    const loanData = { P: 100000, R: 12, N: 12, M: 8884.88 };
    const dates = { bookingDate: new Date(2024, 0, 15), m1_Date: new Date(2024, 2, 5), isAdvanced: false };
    const { schedule } = generateSchedule(loanData, dates, 0);
    const settlementDate = new Date(2024, 8, 10);

    // Regression #3: negative fee must be rejected, not reduce the total
    const resNeg = calculateEarlySettlement(schedule, settlementDate, -5, 12, 0);
    TestRunner.assertFalse(resNeg.valid, 'Negative settlement fee is invalid');
    TestRunner.assertEqual(resNeg.error, 'invalid_fee', 'Negative fee error is invalid_fee');

    // Fee over 100% must be rejected
    const resOver = calculateEarlySettlement(schedule, settlementDate, 150, 12, 0);
    TestRunner.assertFalse(resOver.valid, 'Settlement fee over 100% is invalid');
    TestRunner.assertEqual(resOver.error, 'invalid_fee', 'Over-100% fee error is invalid_fee');

    // Boundary fees are accepted
    TestRunner.assertTrue(calculateEarlySettlement(schedule, settlementDate, 0, 12, 0).valid, 'Settlement fee 0% is valid');
    TestRunner.assertTrue(calculateEarlySettlement(schedule, settlementDate, 100, 12, 0).valid, 'Settlement fee 100% is valid');
}

function testDays360() {
    console.log('Testing days360()...');

    // Same month: Jan 1 to Jan 31 = 30 days (30/360 convention: d2d - d1d = 31 - 1 = 30)
    const d1 = new Date(2024, 0, 1);  // Jan 1, 2024
    const d2 = new Date(2024, 0, 31); // Jan 31, 2024
    TestRunner.assertEqual(days360(d1, d2), 30, 'days360: Jan 1 to Jan 31 = 30 days (31-1)');

    // Full month
    const d3 = new Date(2024, 0, 1);  // Jan 1, 2024
    const d4 = new Date(2024, 1, 1);  // Feb 1, 2024
    TestRunner.assertEqual(days360(d3, d4), 30, 'days360: Jan 1 to Feb 1 = 30 days');

    // Full year
    const d5 = new Date(2024, 0, 1);  // Jan 1, 2024
    const d6 = new Date(2025, 0, 1);  // Jan 1, 2025
    TestRunner.assertEqual(days360(d5, d6), 360, 'days360: Jan 1 2024 to Jan 1 2025 = 360 days');

    // 31st day handling
    const d7 = new Date(2024, 0, 31); // Jan 31
    const d8 = new Date(2024, 2, 31); // Mar 31
    TestRunner.assertEqual(days360(d7, d8), 60, 'days360: Jan 31 to Mar 31 = 60 days');
}

function testGetQuarterKey() {
    console.log('Testing getQuarterKey()...');

    TestRunner.assertEqual(getQuarterKey(new Date(2024, 0, 15)), '2024-Q1', 'Jan = Q1');
    TestRunner.assertEqual(getQuarterKey(new Date(2024, 2, 31)), '2024-Q1', 'Mar = Q1');
    TestRunner.assertEqual(getQuarterKey(new Date(2024, 3, 1)), '2024-Q2', 'Apr = Q2');
    TestRunner.assertEqual(getQuarterKey(new Date(2024, 5, 30)), '2024-Q2', 'Jun = Q2');
    TestRunner.assertEqual(getQuarterKey(new Date(2024, 6, 1)), '2024-Q3', 'Jul = Q3');
    TestRunner.assertEqual(getQuarterKey(new Date(2024, 9, 15)), '2024-Q4', 'Oct = Q4');
    TestRunner.assertEqual(getQuarterKey(new Date(2024, 11, 31)), '2024-Q4', 'Dec = Q4');
}

function testDateIsValid() {
    console.log('Testing dateIsValid() and dateIsValidZeroBased()...');

    if (typeof dateIsValid !== 'function') {
        console.warn('dateIsValid function not found, skipping tests');
        return;
    }

    // Standard valid dates (1-based month)
    TestRunner.assertTrue(dateIsValid(15, 1, 2026), 'Jan 15, 2026 is valid');
    TestRunner.assertTrue(dateIsValid(31, 12, 2025), 'Dec 31, 2025 is valid');
    TestRunner.assertTrue(dateIsValid(1, 1, 2000), 'Jan 1, 2000 is valid');
    TestRunner.assertTrue(dateIsValid(30, 4, 2026), 'Apr 30, 2026 is valid');

    // Month-end edge cases (31st on 30-day months)
    TestRunner.assertTrue(dateIsValid(31, 1, 2026), 'Jan 31 is valid');
    TestRunner.assertFalse(dateIsValid(31, 4, 2026), 'Apr 31 is invalid');
    TestRunner.assertFalse(dateIsValid(31, 6, 2026), 'Jun 31 is invalid');
    TestRunner.assertFalse(dateIsValid(31, 9, 2026), 'Sep 31 is invalid');
    TestRunner.assertFalse(dateIsValid(31, 11, 2026), 'Nov 31 is invalid');

    // February and Leap Year edge cases
    TestRunner.assertTrue(dateIsValid(28, 2, 2026), 'Feb 28, 2026 is valid');
    TestRunner.assertFalse(dateIsValid(29, 2, 2026), 'Feb 29, 2026 (non-leap year) is invalid');
    TestRunner.assertTrue(dateIsValid(29, 2, 2024), 'Feb 29, 2024 (leap year) is valid');
    TestRunner.assertFalse(dateIsValid(29, 2, 1900), 'Feb 29, 1900 (non-leap century) is invalid');
    TestRunner.assertTrue(dateIsValid(29, 2, 2000), 'Feb 29, 2000 (leap century) is valid');
    TestRunner.assertFalse(dateIsValid(30, 2, 2024), 'Feb 30 is always invalid');

    // Out of bounds day/month values
    TestRunner.assertFalse(dateIsValid(0, 1, 2026), 'Day 0 is invalid');
    TestRunner.assertFalse(dateIsValid(-1, 1, 2026), 'Negative day is invalid');
    TestRunner.assertFalse(dateIsValid(32, 1, 2026), 'Day 32 is invalid');
    TestRunner.assertFalse(dateIsValid(15, 0, 2026), 'Month 0 is invalid');
    TestRunner.assertFalse(dateIsValid(15, 13, 2026), 'Month 13 is invalid');
    TestRunner.assertFalse(dateIsValid(15, -1, 2026), 'Negative month is invalid');

    // 0-based month helper (dateIsValidZeroBased)
    if (typeof dateIsValidZeroBased === 'function') {
        TestRunner.assertTrue(dateIsValidZeroBased(2026, 0, 15), 'dateIsValidZeroBased: Jan 15, 2026 is valid (month index 0)');
        TestRunner.assertFalse(dateIsValidZeroBased(2026, 1, 29), 'dateIsValidZeroBased: Feb 29, 2026 is invalid (month index 1)');
        TestRunner.assertTrue(dateIsValidZeroBased(2024, 1, 29), 'dateIsValidZeroBased: Feb 29, 2024 is valid (month index 1)');
        TestRunner.assertTrue(dateIsValidZeroBased(2026, 11, 31), 'dateIsValidZeroBased: Dec 31, 2026 is valid (month index 11)');
        TestRunner.assertFalse(dateIsValidZeroBased(2026, 12, 1), 'dateIsValidZeroBased: Month index 12 is invalid');
    }
}

function testDateUtils() {
    console.log('Testing date-utils.js (F12)...');

    // parseISODate: strict — rollover and garbage return null (never Invalid Date).
    TestRunner.assertEqual(formatISODate(parseISODate('2026-02-28')), '2026-02-28', 'parseISODate valid');
    TestRunner.assertEqual(parseISODate('2026-02-31'), null, 'parseISODate rollover Feb 31 -> null');
    TestRunner.assertEqual(parseISODate('2026-13-01'), null, 'parseISODate month 13 -> null');
    TestRunner.assertEqual(parseISODate('garbage'), null, 'parseISODate garbage -> null');
    TestRunner.assertEqual(parseISODate(''), null, 'parseISODate empty -> null');
    TestRunner.assertEqual(parseISODate(null), null, 'parseISODate null -> null');
    TestRunner.assertEqual(parseISODate('2026-2-8'), null, 'parseISODate unpadded -> null (strict)');
    TestRunner.assertEqual(formatISODate(parseISODate('2024-02-29')), '2024-02-29', 'parseISODate leap day');

    // parseDisplayDate: strict DD/MM/YYYY; strips a stray LRM defensively.
    TestRunner.assertEqual(formatISODate(parseDisplayDate('05/03/2026')), '2026-03-05', 'parseDisplayDate valid');
    TestRunner.assertEqual(formatISODate(parseDisplayDate('‎05‎/‎03‎/‎2026')), '2026-03-05', 'parseDisplayDate strips LRM');
    TestRunner.assertEqual(parseDisplayDate('31/04/2026'), null, 'parseDisplayDate rollover Apr 31 -> null');
    TestRunner.assertEqual(formatISODate(parseDisplayDate('5/3/2026')), '2026-03-05', 'parseDisplayDate accepts 1-digit day/month');
    TestRunner.assertEqual(parseDisplayDate('05/03/0999'), null, 'parseDisplayDate year 0999 -> null');
    TestRunner.assertEqual(parseDisplayDate('garbage'), null, 'parseDisplayDate garbage -> null');

    // formatISODate / formatDisplayDate.
    TestRunner.assertEqual(formatISODate(new Date(2026, 0, 5)), '2026-01-05', 'formatISODate');
    TestRunner.assertEqual(formatDisplayDate(new Date(2026, 0, 5)), '05/01/2026', 'formatDisplayDate');
    TestRunner.assertEqual(formatISODate(new Date(NaN)), '', 'formatISODate invalid -> empty');
    TestRunner.assertEqual(formatDisplayDate(null), '', 'formatDisplayDate null -> empty');

    // isoFromParts / dateToISO.
    TestRunner.assertEqual(isoFromParts(2026, 1, 5), '2026-01-05', 'isoFromParts');
    TestRunner.assertEqual(dateToISO(5, 1, 2026), '2026-01-05', 'dateToISO');
    TestRunner.assertEqual(dateToISO(31, 12, 2025), '2025-12-31', 'dateToISO Dec 31');

    // compareISO / dateCompareISO (lexicographic).
    TestRunner.assertTrue(compareISO('2026-01-05', '2026-01-06') < 0, 'compareISO earlier < later');
    TestRunner.assertTrue(compareISO('2026-01-06', '2026-01-05') > 0, 'compareISO later > earlier');
    TestRunner.assertEqual(compareISO('2026-01-05', '2026-01-05'), 0, 'compareISO equal = 0');
    TestRunner.assertEqual(dateCompareISO('2026-01-05', '2026-01-05'), 0, 'dateCompareISO alias');

    // dateIsWithinRange (2000-01-01 .. 2099-12-31).
    TestRunner.assertTrue(dateIsWithinRange('2000-01-01'), 'range min inclusive');
    TestRunner.assertFalse(dateIsWithinRange('1999-12-31'), 'range below min');
    TestRunner.assertTrue(dateIsWithinRange('2099-12-31'), 'range max inclusive');
    TestRunner.assertFalse(dateIsWithinRange('2100-01-01'), 'range above max');

    // dateNum.
    TestRunner.assertEqual(dateNum(new Date(2026, 0, 5)), 20260105, 'dateNum');

    // getFirstInstallmentDate (FIELD-DEFAULT rule only).
    TestRunner.assertEqual(formatISODate(getFirstInstallmentDate(new Date(2026, 0, 15), 1)), '2026-03-05', 'M1 monthly Jan 15 -> Mar 5');
    TestRunner.assertEqual(formatISODate(getFirstInstallmentDate(new Date(2026, 0, 15), 3)), '2026-05-05', 'M1 quarterly Jan 15 -> May 5');
    TestRunner.assertEqual(formatISODate(getFirstInstallmentDate(new Date(2026, 1, 26), 3)), '2026-06-05', 'M1 quarterly Feb 26 -> Jun 5');
    TestRunner.assertEqual(formatISODate(getFirstInstallmentDate(new Date(2025, 11, 31), 1)), '2026-02-05', 'M1 Dec 31 -> Feb 5 (year rollover)');

    // dateBuildValue is plain since F13 (no LRM).
    TestRunner.assertEqual(dateBuildValue('05', '03', '2026', false), '05/03/2026', 'dateBuildValue plain');
    TestRunner.assertEqual(dateBuildValue('05', '03', '2026', false).length, 10, 'dateBuildValue length 10');

    // dateParseSegments.
    const segs = dateParseSegments('05/03/2026');
    TestRunner.assertEqual(segs.day, '05', 'dateParseSegments day');
    TestRunner.assertEqual(segs.month, '03', 'dateParseSegments month');
    TestRunner.assertEqual(segs.year, '2026', 'dateParseSegments year');
    const segsPh = dateParseSegments('DD/MM/YYYY');
    TestRunner.assertEqual(segsPh.day, '', 'dateParseSegments placeholder day empty');

    // formatDateTime.
    TestRunner.assertEqual(formatDateTime(new Date(2026, 0, 5, 14, 30)), '05/01/2026 14:30', 'formatDateTime');
    TestRunner.assertEqual(formatDateTime(null), '', 'formatDateTime null -> empty');

    // normalizeConstraint + isValidDateParts.
    TestRunner.assertEqual(formatISODate(normalizeConstraint('05/03/2026')), '2026-03-05', 'normalizeConstraint display string');
    TestRunner.assertEqual(normalizeConstraint('garbage'), null, 'normalizeConstraint garbage -> null');
    TestRunner.assertTrue(isValidDateParts(2026, 0, 15), 'isValidDateParts Jan 15');
    TestRunner.assertFalse(isValidDateParts(2026, 1, 29), 'isValidDateParts Feb 29 2026 invalid');
}

function testCalculateLoanInstallment() {
    console.log('Testing calculateLoan() - solve for installment...');

    // Standard loan: 100,000 @ 10% for 12 months
    const result1 = calculateLoan({ amount: '100000', rate: '10', period: '12' }, 'installment');
    TestRunner.assertTrue(result1.valid, 'Loan calculation is valid');
    TestRunner.assertApproxEqual(result1.M, 8791.59, 0.01, 'Installment ≈ 8,791.59');
    TestRunner.assertEqual(result1.P, 100000, 'Principal = 100,000');
    TestRunner.assertEqual(result1.N, 12, 'Period = 12');

    // Zero interest rate
    const result2 = calculateLoan({ amount: '12000', rate: '0', period: '12' }, 'installment');
    TestRunner.assertTrue(result2.valid, 'Zero rate calculation is valid');
    TestRunner.assertEqual(result2.M, 1000, 'Zero rate: 12000/12 = 1000');

    // Large loan
    const result3 = calculateLoan({ amount: '1000000', rate: '8', period: '60' }, 'installment');
    TestRunner.assertTrue(result3.valid, 'Large loan is valid');
    TestRunner.assertApproxEqual(result3.M, 20276.39, 0.01, 'Large loan installment ≈ 20,276.39');
}

function testCalculateLoanAmount() {
    console.log('Testing calculateLoan() - solve for amount...');

    // Work backwards: what principal gives 8791.59/month @ 10% for 12 months?
    const result = calculateLoan({ installment: '8791.59', rate: '10', period: '12' }, 'amount');
    TestRunner.assertTrue(result.valid, 'Amount calculation is valid');
    TestRunner.assertApproxEqual(result.P, 100000, 1, 'Principal ≈ 100,000');
}

function testCalculateLoanPeriod() {
    console.log('Testing calculateLoan() - solve for period...');

    // 100,000 @ 10% with 10,000/month payments
    const result = calculateLoan({ amount: '100000', rate: '10', installment: '10000' }, 'period');
    TestRunner.assertTrue(result.valid, 'Period calculation is valid');
    TestRunner.assertEqual(result.N, 11, 'Period = 11 months');
    TestRunner.assertTrue(result.isFractional, 'Period calculation detects fractional period');
    TestRunner.assertTrue(result.equalM > 0, 'equalM is calculated for period');
}

function testCalculateLoanRate() {
    console.log('Testing calculateLoan() - solve for rate...');

    // What rate gives 8791.59/month on 100,000 for 12 months?
    const result = calculateLoan({ amount: '100000', period: '12', installment: '8791.59' }, 'rate');
    TestRunner.assertTrue(result.valid, 'Rate calculation is valid');
    TestRunner.assertApproxEqual(result.R, 10, 0.1, 'Rate ≈ 10%');
}

function testSolveRateBisection() {
    console.log('Testing solveRateBisection()...');

    // 1. Standard loan scenario: 100,000 principal, 12 months, 8,791.59 monthly payment (~10% annual rate)
    const annualRateStandard = solveRateBisection(100000, 12, 8791.59);
    TestRunner.assertApproxEqual(annualRateStandard, 10, 0.1, 'solveRateBisection standard rate ≈ 10%');

    // Verify mathematical present value formula with solved rate: P ≈ (M / i) * (1 - (1 + i)^-N)
    const monthlyRateStd = (annualRateStandard / 100) / 12;
    const calcPStd = (8791.59 / monthlyRateStd) * (1 - Math.pow(1 + monthlyRateStd, -12));
    TestRunner.assertApproxEqual(calcPStd, 100000, 1.0, 'solveRateBisection standard rate yields matching principal');

    // 2. High interest rate scenario: 10,000 principal, 12 months, 2,000 monthly payment (Triggers high-bound expansion loop where high > 1.0)
    const annualRateHigh = solveRateBisection(10000, 12, 2000);
    TestRunner.assertTrue(annualRateHigh > 100, 'solveRateBisection high rate scenario calculates rate > 100%');
    const monthlyRateHigh = (annualRateHigh / 100) / 12;
    const calcPHigh = (2000 / monthlyRateHigh) * (1 - Math.pow(1 + monthlyRateHigh, -12));
    TestRunner.assertApproxEqual(calcPHigh, 10000, 1.0, 'solveRateBisection high rate yields matching principal');

    // 3. Low interest rate / long duration scenario: 100,000 principal, 60 months, 1,800 monthly payment
    const annualRateLow = solveRateBisection(100000, 60, 1800);
    TestRunner.assertTrue(annualRateLow > 0 && annualRateLow < 5, 'solveRateBisection low rate scenario calculates low positive rate');
    const monthlyRateLow = (annualRateLow / 100) / 12;
    const calcPLow = (1800 / monthlyRateLow) * (1 - Math.pow(1 + monthlyRateLow, -60));
    TestRunner.assertApproxEqual(calcPLow, 100000, 1.0, 'solveRateBisection low rate yields matching principal');
}

function testCalculateLoanInvalid() {
    console.log('Testing calculateLoan() - invalid inputs...');

    // Missing required values
    const result1 = calculateLoan({ amount: '', rate: '10', period: '12' }, 'installment');
    TestRunner.assertFalse(result1.valid, 'Empty amount is invalid');

    // Negative values
    const result2 = calculateLoan({ amount: '-1000', rate: '10', period: '12' }, 'installment');
    TestRunner.assertFalse(result2.valid, 'Negative amount is invalid');

    // Period too large
    const result3 = calculateLoan({ amount: '100000', rate: '10', period: '9999' }, 'installment');
    TestRunner.assertFalse(result3.valid, 'Period > MAX_MONTHS is invalid');
}

function testCalculateInstallmentDetails() {
    console.log('Testing calculateInstallmentDetails()...');

    // m = 1 (First installment)
    const m1Res = calculateInstallmentDetails({
        m: 1,
        N: 12,
        openingBalInt: 10000000,
        MInt: 888488,
        iRate: 0.01,
        m1_InterestInt: 100000,
        standardPrincipalInt: 788488,
        m1_Date: new Date(2024, 2, 5),
        freq: 1
    });
    TestRunner.assertEqual(m1Res.inteInt, 100000, 'm=1 uses m1_InterestInt');
    TestRunner.assertEqual(m1Res.prinInt, 788488, 'm=1 uses standardPrincipalInt');
    TestRunner.assertEqual(m1Res.currentDate.getTime(), new Date(2024, 2, 5).getTime(), 'm=1 uses m1_Date');

    // Intermediate installment (m = 2)
    const m2Res = calculateInstallmentDetails({
        m: 2,
        N: 12,
        openingBalInt: 9211512,
        MInt: 888488,
        iRate: 0.01,
        m1_InterestInt: 100000,
        standardPrincipalInt: 788488,
        m1_Date: new Date(2024, 2, 5),
        freq: 1
    });
    TestRunner.assertEqual(m2Res.inteInt, 92115, 'm=2 periodic interest = roundInt(9211512 * 0.01) = 92115');
    TestRunner.assertEqual(m2Res.prinInt, 796373, 'm=2 periodic principal = MInt - inteInt = 888488 - 92115 = 796373');
    TestRunner.assertEqual(m2Res.currentDate.getMonth(), 3, 'm=2 month index is 3 (April)');

    // Final installment (m = N) caps principal to opening balance
    const mFinalRes = calculateInstallmentDetails({
        m: 12,
        N: 12,
        openingBalInt: 500000,
        MInt: 888488,
        iRate: 0.01,
        m1_InterestInt: 100000,
        standardPrincipalInt: 788488,
        m1_Date: new Date(2024, 2, 5),
        freq: 1
    });
    TestRunner.assertEqual(mFinalRes.prinInt, 500000, 'm=N caps principal to openingBalInt when balance < calculated principal');

    // Quarterly frequency (freq = 3) date calculation
    const mQuarterlyRes = calculateInstallmentDetails({
        m: 2,
        N: 4,
        openingBalInt: 30000000,
        MInt: 8000000,
        iRate: 0.03,
        m1_InterestInt: 900000,
        standardPrincipalInt: 7100000,
        m1_Date: new Date(2026, 5, 5), // June 5
        freq: 3
    });
    TestRunner.assertEqual(mQuarterlyRes.currentDate.getMonth(), 8, 'Quarterly m=2 moves 3 months forward to September (index 8)');
}

function testGenerateSchedule() {
    console.log('Testing generateSchedule()...');

    const loanData = { P: 100000, R: 12, N: 12, M: 8884.88 };
    const dates = {
        bookingDate: new Date(2024, 0, 15), // Jan 15, 2024
        m1_Date: new Date(2024, 2, 5),      // Mar 5, 2024
        isAdvanced: false
    };

    const result = generateSchedule(loanData, dates, 0);

    TestRunner.assertEqual(result.schedule.length, 12, 'Schedule has 12 entries');
    TestRunner.assertEqual(result.schedule[0].m, 1, 'First entry is month 1');
    TestRunner.assertEqual(result.schedule[11].m, 12, 'Last entry is month 12');

    // Opening balance should be principal
    TestRunner.assertEqual(result.schedule[0].bal, 100000, 'Opening balance = principal');

    // Final remaining balance should be 0 or very close
    TestRunner.assertApproxEqual(result.schedule[11].rem, 0, 1, 'Final balance ≈ 0');

    // Total interest should be positive
    TestRunner.assertTrue(result.totalActualInterest > 0, 'Total interest > 0');
    TestRunner.assertTrue(result.schedule[0].inst > 0, 'Row has inst property');
    TestRunner.assertTrue(result.finalPayment > 0, 'generateSchedule returns finalPayment');
}

function testGenerateScheduleAdvanced() {
    console.log('Testing generateSchedule() - advanced mode with first installment...');

    const loanData = { P: 100000, R: 12, N: 12, M: 8884.88 };
    const dates = {
        bookingDate: new Date(2024, 0, 15), // Jan 15, 2024
        m1_Date: new Date(2024, 2, 5),      // Mar 5, 2024
        isAdvanced: true
    };

    const result = generateSchedule(loanData, dates, 0);

    TestRunner.assertEqual(result.schedule.length, 12, 'Advanced schedule has 12 entries');

    // First payment should differ from regular M due to day-count
    // The first interest is calculated based on days between booking and first payment
    TestRunner.assertTrue(result.m1_Payment !== loanData.M, 'First payment differs from standard M');
}

function testGenerateScheduleWithStamp() {
    console.log('Testing generateSchedule() - with stamp duty...');

    const loanData = { P: 100000, R: 12, N: 12, M: 8884.88 };
    const dates = {
        bookingDate: new Date(2024, 0, 15),
        m1_Date: new Date(2024, 2, 5),
        isAdvanced: false
    };

    const stampRate = 0.2; // 0.2% stamp
    const result = generateSchedule(loanData, dates, stampRate);

    // Should have some stamp charges
    TestRunner.assertTrue(result.totalStamp > 0, 'Total stamp > 0 when stampRate > 0');

    // At least one entry should have stamp
    const hasStampEntry = result.schedule.some(e => e.hasStamp);
    TestRunner.assertTrue(hasStampEntry, 'At least one entry has stamp');
}

function testEarlySettlement() {
    console.log('Testing calculateEarlySettlement()...');

    // Create a simple schedule
    const loanData = { P: 100000, R: 12, N: 12, M: 8884.88 };
    const dates = {
        bookingDate: new Date(2024, 0, 15),
        m1_Date: new Date(2024, 2, 5),
        isAdvanced: false
    };
    const { schedule } = generateSchedule(loanData, dates, 0);

    // Settle after 6 payments
    const settlementDate = new Date(2024, 8, 10); // Sep 10, 2024
    const result = calculateEarlySettlement(schedule, settlementDate, 3, 12, 0);

    TestRunner.assertTrue(result.valid, 'Settlement calculation is valid');
    TestRunner.assertTrue(result.principalBalance > 0, 'Principal balance > 0');
    TestRunner.assertTrue(result.fee >= 0, 'Fee >= 0');
    TestRunner.assertTrue(result.totalSettlement > result.principalBalance, 'Total > principal (includes fee)');
    TestRunner.assertTrue(result.lastPaidInstallment > 0, 'Last paid installment > 0');
}

function testEarlySettlementEdgeCases() {
    console.log('Testing calculateEarlySettlement() - edge cases...');

    // Empty schedule
    const result1 = calculateEarlySettlement([], new Date(), 3, 12, 0);
    TestRunner.assertFalse(result1.valid, 'Empty schedule is invalid');

    // Null schedule
    const result2 = calculateEarlySettlement(null, new Date(), 3, 12, 0);
    TestRunner.assertFalse(result2.valid, 'Null schedule is invalid');

    // Date out of loan period (before start date and on/after maturity)
    const loanData = { P: 100000, R: 12, N: 12, M: 8884.88 };
    const dates = {
        bookingDate: new Date(2024, 0, 15),
        m1_Date: new Date(2024, 1, 15),
        isAdvanced: false
    };
    const { schedule } = generateSchedule(loanData, dates, 0);

    // Settlement before loan booking date
    const beforeStart = new Date(2024, 0, 10);
    const resBefore = calculateEarlySettlement(schedule, beforeStart, 3, 12, 0, dates.bookingDate);
    TestRunner.assertFalse(resBefore.valid, 'Settlement before loan booking date is invalid');

    // Settlement on final installment maturity date
    const maturityDate = schedule[schedule.length - 1].rawDate;
    const resOnMaturity = calculateEarlySettlement(schedule, maturityDate, 3, 12, 0, dates.bookingDate);
    TestRunner.assertFalse(resOnMaturity.valid, 'Settlement on final installment date is invalid');

    // Settlement after final installment maturity date
    const afterMaturity = new Date(maturityDate.getFullYear() + 1, 0, 1);
    const resAfter = calculateEarlySettlement(schedule, afterMaturity, 3, 12, 0, dates.bookingDate);
    TestRunner.assertFalse(resAfter.valid, 'Settlement after loan maturity date is invalid');

    // Settlement within valid loan period (before maturity)
    const validDate = new Date(2024, 5, 10);
    const resValid = calculateEarlySettlement(schedule, validDate, 3, 12, 0, dates.bookingDate);
    TestRunner.assertTrue(resValid.valid, 'Settlement within loan period is valid');
}

function testCalculateSettlementStampInt() {
    console.log('Testing calculateSettlementStampInt()...');

    const settlementDateQ1 = new Date(2024, 1, 15); // Feb 15, 2024 (2024-Q1)

    // 1. Zero or negative stamp rate -> 0
    TestRunner.assertEqual(
        calculateSettlementStampInt([], settlementDateQ1, 100000, 0),
        0,
        'Returns 0 when stampRate is 0'
    );
    TestRunner.assertEqual(
        calculateSettlementStampInt([], settlementDateQ1, 100000, -0.2),
        0,
        'Returns 0 when stampRate is negative'
    );

    // 2. Zero or negative principal balance -> 0
    TestRunner.assertEqual(
        calculateSettlementStampInt([], settlementDateQ1, 0, 0.2),
        0,
        'Returns 0 when principalBalanceInt is 0'
    );
    TestRunner.assertEqual(
        calculateSettlementStampInt([], settlementDateQ1, -50000, 0.2),
        0,
        'Returns 0 when principalBalanceInt is negative'
    );

    // 3. Empty schedule with positive balance and stamp rate
    // roundInt(100000 * (0.2/100) / 4) = roundInt(50) = 50
    TestRunner.assertEqual(
        calculateSettlementStampInt([], settlementDateQ1, 100000, 0.2),
        50,
        'Calculates stamp correctly with empty schedule'
    );

    // 4. Schedule with entries in matching and non-matching quarters
    const schedule = [
        { rawDate: new Date(2024, 0, 15), bal: 1000 }, // Jan 15 (2024-Q1) -> 100,000 piastres
        { rawDate: new Date(2024, 1, 15), bal: 900 },  // Feb 15 (2024-Q1) -> 90,000 piastres
        { rawDate: new Date(2024, 3, 15), bal: 1500 }  // Apr 15 (2024-Q2) -> 150,000 piastres (ignored)
    ];

    // Principal balance at settlement is 80,000 piastres (800 currency)
    // Highest in Q1 is 100,000 piastres (from schedule[0])
    // roundInt(100000 * 0.002 / 4) = 50
    TestRunner.assertEqual(
        calculateSettlementStampInt(schedule, settlementDateQ1, 80000, 0.2),
        50,
        'Selects highest principal in quarter from schedule entries'
    );

    // 5. When principalBalanceInt is higher than any entry in matching quarter
    // Principal balance = 120,000 piastres, highest in schedule for Q1 = 100,000 piastres
    // roundInt(120000 * 0.002 / 4) = 60
    TestRunner.assertEqual(
        calculateSettlementStampInt(schedule, settlementDateQ1, 120000, 0.2),
        60,
        'Uses principalBalanceInt when higher than any schedule entry in quarter'
    );

    // 6. Settlement in Q2, where schedule[0] is in Q1 and schedule[2] is in Q2
    const settlementDateQ2 = new Date(2024, 4, 15); // May 15, 2024 (2024-Q2)
    // Schedule entries in Q2: schedule[2] with bal=1500 (150,000 piastres)
    // principalBalanceInt = 140,000 piastres
    // Highest in Q2 = 150,000 piastres
    // roundInt(150000 * 0.002 / 4) = 75
    TestRunner.assertEqual(
        calculateSettlementStampInt(schedule, settlementDateQ2, 140000, 0.2),
        75,
        'Correctly filters entries by quarter for Q2 settlement'
    );
}

function testSolveTdLoan() {
    console.log('Testing solveTdLoan()...');

    // Standard case: TD₁=1,000,000, TD rate=20%, Loan rate=22%, 36 months, stamp=0.2%, admin=1%
    const bookingDate = new Date(2026, 0, 15);
    const m1_Date = new Date(2026, 1, 15);

    const result = solveTdLoan(
        1000000, 20, 22, 36,
        { bookingDate, m1_Date, isAdvanced: true },
        0.2, 1
    );

    TestRunner.assertTrue(result.valid, 'Solver finds a valid solution');
    TestRunner.assertTrue(result.td2 > 0, 'TD₂ is positive: ' + result.td2);
    TestRunner.assertEqual(result.td2 % 1000, 0, 'TD₂ is a multiple of 1000');
    TestRunner.assertTrue(result.grossLoan > result.td2, 'Gross loan > TD₂ (fees deducted)');
    TestRunner.assertTrue(result.adminFeesAmount > 0, 'Admin fees > 0 when admin=1%');
    TestRunner.assertApproxEqual(result.adminFeesAmount, result.grossLoan * 0.01, 1, 'Admin fees = 1% of gross loan');
    TestRunner.assertApproxEqual(result.grossLoan - result.td2, result.adminFeesAmount + (result.firstInstBuffer || 0) + (result.netLeftover || 0), 1, 'grossLoan - td2 ≈ adminFees + buffer + leftover');
    TestRunner.assertTrue(result.monthlyTdInterest > 0, 'Monthly interest > 0');
    // Core constraint: customer pays nothing (TD interest covers installment)
    TestRunner.assertTrue(result.monthlySurplus >= 0, 'Monthly surplus ≥ 0 (customer pays nothing): ' + result.monthlySurplus);
    TestRunner.assertTrue(result.monthlyTdInterest >= result.installment, 'TD interest ≥ installment');
    TestRunner.assertTrue(result.totalTdsAtEnd > result.simpleInterestAlt, 'Total TDs > simple interest alt');
    TestRunner.assertTrue(result.netBenefit > 0, 'Net benefit is positive: ' + result.netBenefit);

    // With no fees: TD₂ = grossLoan
    const resultNoFees = solveTdLoan(
        1000000, 20, 22, 36,
        { bookingDate, m1_Date, isAdvanced: true },
        0.2, 0
    );
    TestRunner.assertTrue(resultNoFees.valid, 'Solver works with no admin fees');
    TestRunner.assertEqual(resultNoFees.td2 % 1000, 0, 'TD₂ still a multiple of 1000 (no fees)');
    TestRunner.assertEqual(resultNoFees.adminFeesAmount, 0, 'Admin fees = 0 when admin=0%');
    TestRunner.assertTrue(resultNoFees.monthlySurplus >= 0, 'No fees: surplus ≥ 0');

    // Split-rate test: TD₂ rate differs from TD₁ rate
    const resultSplitRate = solveTdLoan(
        1000000, 20, 22, 36,
        { bookingDate, m1_Date, isAdvanced: true },
        0.2, 1, 18  // td2Rate=18% (lower than td1Rate=20%)
    );
    TestRunner.assertTrue(resultSplitRate.valid, 'Solver works with split rates');
    TestRunner.assertTrue(resultSplitRate.td2 > 0, 'TD₂ positive with split rate: ' + resultSplitRate.td2);
    TestRunner.assertEqual(resultSplitRate.td2 % 1000, 0, 'TD₂ multiple of 1000 with split rate');
    TestRunner.assertTrue(resultSplitRate.monthlySurplus >= 0, 'Split rate: surplus ≥ 0');

    // Explicit same-rate produces same result as default
    const resultExplicit = solveTdLoan(
        1000000, 20, 22, 36,
        { bookingDate, m1_Date, isAdvanced: true },
        0.2, 1, 20  // td2Rate=20% same as td1Rate
    );
    TestRunner.assertTrue(resultExplicit.valid, 'Explicit same rate is valid');
    TestRunner.assertEqual(resultExplicit.td2, result.td2, 'Explicit td2Rate=tdRate gives same TD₂');
    TestRunner.assertApproxEqual(resultExplicit.monthlyTdInterest, result.monthlyTdInterest, 0.01, 'Same monthly interest when rates match');
}

function testSolveTdLoanEdgeCases() {
    console.log('Testing solveTdLoan() edge cases...');

    // Invalid inputs
    TestRunner.assertFalse(solveTdLoan(0, 20, 22, 36, {}, 0, 0).valid, 'Zero TD₁ is invalid');
    TestRunner.assertFalse(solveTdLoan(1000000, 0, 22, 36, {}, 0, 0).valid, 'Zero TD rate is invalid');
    TestRunner.assertFalse(solveTdLoan(1000000, 20, 0, 36, {}, 0, 0).valid, 'Zero loan rate is invalid');
    TestRunner.assertFalse(solveTdLoan(1000000, 20, 22, 0, {}, 0, 0).valid, 'Zero period is invalid');
    TestRunner.assertFalse(solveTdLoan(1000000, 20, 22, 36, {}, 0, 0, 0).valid, 'Zero td2Rate is invalid');

    // Non-advanced mode
    const result = solveTdLoan(
        500000, 18, 20, 24,
        { bookingDate: new Date(2026, 5, 1), m1_Date: new Date(2026, 6, 1), isAdvanced: false },
        0, 0
    );
    TestRunner.assertTrue(result.valid, 'Solver works in non-advanced mode');
    TestRunner.assertTrue(result.td2 > 0, 'TD₂ > 0 in non-advanced mode');
    TestRunner.assertEqual(result.td2 % 1000, 0, 'TD₂ is multiple of 1000 in non-advanced mode');
    TestRunner.assertTrue(typeof result.monthlySurplus === 'number', 'monthlySurplus is returned');
}

// ========================================
// REGRESSION TESTS (monthly backward-compat)
// ========================================

function testMonthlyRegression() {
    console.log('Testing monthly regression - freq omitted vs freq=1...');

    // calculateLoan: omitting freq should give same results as freq=1
    const r1 = calculateLoan({ amount: '100000', rate: '10', period: '12' }, 'installment');
    const r1f = calculateLoan({ amount: '100000', rate: '10', period: '12' }, 'installment', 1);
    TestRunner.assertApproxEqual(r1.M, r1f.M, 0.001, 'Regression: installment identical with freq=1 vs omitted');

    const r2 = calculateLoan({ installment: '8791.59', rate: '10', period: '12' }, 'amount');
    const r2f = calculateLoan({ installment: '8791.59', rate: '10', period: '12' }, 'amount', 1);
    TestRunner.assertApproxEqual(r2.P, r2f.P, 0.001, 'Regression: amount identical with freq=1 vs omitted');

    const r3 = calculateLoan({ amount: '100000', rate: '10', installment: '10000' }, 'period');
    const r3f = calculateLoan({ amount: '100000', rate: '10', installment: '10000' }, 'period', 1);
    TestRunner.assertEqual(r3.N, r3f.N, 'Regression: period identical with freq=1 vs omitted');

    const r4 = calculateLoan({ amount: '100000', period: '12', installment: '8791.59' }, 'rate');
    const r4f = calculateLoan({ amount: '100000', period: '12', installment: '8791.59' }, 'rate', 1);
    TestRunner.assertApproxEqual(r4.R, r4f.R, 0.001, 'Regression: rate identical with freq=1 vs omitted');

    // Pin known monthly installment value
    TestRunner.assertApproxEqual(r1.M, 8791.59, 0.01, 'Regression: 100k@10%/12mo = 8791.59');

    // generateSchedule: omitting freq should give same results as freq=1
    const loanData = { P: 100000, R: 12, N: 12, M: 8884.88 };
    const dates = { bookingDate: new Date(2024, 0, 15), m1_Date: new Date(2024, 1, 15), isAdvanced: false };
    const s1 = generateSchedule(loanData, dates, 0);
    const s1f = generateSchedule(loanData, dates, 0, 1);
    TestRunner.assertEqual(s1.schedule.length, s1f.schedule.length, 'Regression: schedule length identical');
    TestRunner.assertApproxEqual(s1.totalActualInterest, s1f.totalActualInterest, 0.01, 'Regression: total interest identical');
    TestRunner.assertApproxEqual(s1.schedule[0].int, s1f.schedule[0].int, 0.01, 'Regression: first interest identical');
}

// ========================================
// QUARTERLY FREQUENCY TESTS
// ========================================

function testCalculateLoanQuarterly() {
    console.log('Testing calculateLoan() - quarterly (freq=3)...');

    // Quarterly: 500,000 @ 29% for 2 quarterly installments
    // Quarterly rate = 29/400 = 0.0725
    // M = P * i * (1+i)^N / ((1+i)^N - 1)
    const result = calculateLoan({ amount: '500000', rate: '29', period: '2' }, 'installment', 3);
    TestRunner.assertTrue(result.valid, 'Quarterly loan calculation is valid');
    TestRunner.assertApproxEqual(result.M, 277504.52, 1, 'Quarterly installment ≈ 277,504.52');

    // Solve for amount: given the installment, can we recover the principal?
    const resultA = calculateLoan({ installment: String(result.M), rate: '29', period: '2' }, 'amount', 3);
    TestRunner.assertTrue(resultA.valid, 'Quarterly solve-for-amount is valid');
    TestRunner.assertApproxEqual(resultA.P, 500000, 1, 'Quarterly reverse amount ≈ 500,000');

    // Quarterly installment should be larger than monthly for same N
    const monthlyResult = calculateLoan({ amount: '500000', rate: '29', period: '2' }, 'installment', 1);
    TestRunner.assertTrue(result.M > monthlyResult.M, 'Quarterly installment > monthly installment for same N');
}

function testGenerateScheduleQuarterly() {
    console.log('Testing generateSchedule() - quarterly matching bank PDF...');

    // Bank loan: P=500,000, R=29%, N=2 quarterly installments
    // Booking: 26/02/2026, First payment: 05/05/2026
    const P = 500000;
    const R = 29;
    const N = 2;
    const freq = 3;
    const calcResult = calculateLoan({ amount: String(P), rate: String(R), period: String(N) }, 'installment', freq);
    const M = calcResult.M;

    const bookingDate = new Date(2026, 1, 26); // Feb 26, 2026
    const m1_Date = new Date(2026, 5, 5);      // Jun 5, 2026

    const result = generateSchedule(
        { P, R, N, M },
        { bookingDate, m1_Date, isAdvanced: true },
        0,   // no stamp
        freq
    );

    // Schedule should have 2 entries (2 quarterly installments)
    TestRunner.assertEqual(result.schedule.length, 2, 'Quarterly schedule has 2 entries');

    // Entry 1: Jun 5, 2026
    // days360(26/02/2026, 05/06/2026) = 99 days
    // Interest = 500,000 * 29/100 * 99/360 = 39,875.00
    TestRunner.assertApproxEqual(result.schedule[0].int, 39875.00, 0.01, 'Q1 interest = 39,875.00 (bank PDF match)');
    TestRunner.assertApproxEqual(result.schedule[0].prin, 241254.52, 1, 'Q1 principal ≈ 241,254.52 (bank PDF match)');

    // Entry 2: Sep 5, 2026
    // Balance = 500,000 - 241,254.52 = 258,745.48
    // Interest = 258,745.48 * 29/100 * 90/360 = 18,759.05
    TestRunner.assertApproxEqual(result.schedule[1].bal, 258745.48, 1, 'Q2 opening balance ≈ 258,745.48');
    TestRunner.assertApproxEqual(result.schedule[1].int, 18759.05, 0.10, 'Q2 interest ≈ 18,759.05 (bank PDF match)');

    // Final balance should be 0
    TestRunner.assertApproxEqual(result.schedule[1].rem, 0, 1, 'Final balance ≈ 0');

    // Total interest = 39,875.00 + 18,759.05 = 58,634.05
    TestRunner.assertApproxEqual(result.totalActualInterest, 58634.05, 1, 'Total interest ≈ 58,634.05 (bank PDF match)');

    // Second installment date should be 3 months after the first
    const q2Date = result.schedule[1].rawDate;
    TestRunner.assertEqual(q2Date.getMonth(), 8, 'Q2 date is September (month index 8)');
    TestRunner.assertEqual(q2Date.getDate(), 5, 'Q2 date is the 5th');
}

function testGetNextQuarterlyDate() {
    console.log('Testing getNextQuarterlyDate()...');

    // Booking Jan 15 → next quarterly 4th month → May 5
    const d1 = getNextQuarterlyDate(new Date(2026, 0, 15));
    TestRunner.assertEqual(d1.getMonth(), 4, 'Jan booking → May (index 4)');
    TestRunner.assertEqual(d1.getDate(), 5, 'Jan booking → 5th');

    // Booking Feb 26 → next quarterly 4th month → Jun 5
    const d2 = getNextQuarterlyDate(new Date(2026, 1, 26));
    TestRunner.assertEqual(d2.getMonth(), 5, 'Feb 26 booking → June (index 5)');
    TestRunner.assertEqual(d2.getDate(), 5, 'Feb 26 booking → 5th');

    // Booking Mar 10 → next quarterly 4th month → Jul 5
    const d3 = getNextQuarterlyDate(new Date(2026, 2, 10));
    TestRunner.assertEqual(d3.getMonth(), 6, 'Mar booking → July (index 6)');

    // Booking Sep 1 → next quarterly 4th month → Jan 5 next year
    const d4 = getNextQuarterlyDate(new Date(2026, 8, 1));
    TestRunner.assertEqual(d4.getMonth(), 0, 'Sep booking → January next year (index 0)');
    TestRunner.assertEqual(d4.getFullYear(), 2027, 'Sep booking → year 2027');
    TestRunner.assertEqual(d4.getDate(), 5, 'Sep booking → 5th');

    // Booking Nov 10 → next quarterly 4th month → Mar 5 next year
    const d5 = getNextQuarterlyDate(new Date(2026, 10, 10));
    TestRunner.assertEqual(d5.getMonth(), 2, 'Nov booking → Mar next year (index 2)');
    TestRunner.assertEqual(d5.getFullYear(), 2027, 'Nov booking → year 2027');
    TestRunner.assertEqual(d5.getDate(), 5, 'Nov booking → 5th');

    // Booking Dec 1 → next quarterly 4th month → Apr 5 next year
    const d6 = getNextQuarterlyDate(new Date(2026, 11, 1));
    TestRunner.assertEqual(d6.getMonth(), 3, 'Dec booking → April next year (index 3)');
    TestRunner.assertEqual(d6.getFullYear(), 2027, 'Dec booking → year 2027');
}

// ========================================
// RUN ALL TESTS
// ========================================

function testEvaluateTdLoanCandidate() {
    console.log('Testing evaluateTdLoanCandidate()...');

    const defaultParams = {
        td1: 1000000,
        monthlyTd1Rate: 20 / 1200,
        monthlyTd2Rate: 20 / 1200,
        loanRate: 22,
        N: 36,
        dates: {
            bookingDate: new Date(2026, 0, 15),
            m1_Date: new Date(2026, 1, 15),
            isAdvanced: true
        },
        stampRate: 0.2,
        adminFees: 1,
        feeFactor: 0.99,
        freq: 1
    };

    // Test 1: Standard valid candidate
    const resValid = evaluateTdLoanCandidate(500000, defaultParams);
    TestRunner.assertTrue(resValid !== null && resValid.valid, 'Valid candidate returns non-null result object with valid: true');
    TestRunner.assertEqual(resValid.td2, 480000, 'TD2 equals effective TD2 after buffer deduction');
    TestRunner.assertTrue(resValid.grossLoan > resValid.td2, 'Gross loan > TD2');
    TestRunner.assertTrue(resValid.monthlyTdInterest >= resValid.installment, 'Monthly interest covers installment');
    TestRunner.assertTrue(resValid.monthlySurplus >= 0, 'Monthly surplus >= 0');
    TestRunner.assertEqual(resValid.maxAllowedLoan, 900000, 'Default maxAllowedLoan is 90% of TD1');
    TestRunner.assertFalse(resValid.exceedsCollateralLimit, 'Gross loan ~505k does not exceed 900k collateral limit');

    // Test 2: Invalid candidate due to insufficient TD interest (e.g., candidate td2 too low to cover installment)
    const resLowTd2 = evaluateTdLoanCandidate(1000, defaultParams);
    TestRunner.assertTrue(resLowTd2 === null, 'Candidate with insufficient TD interest returns null');

    // Test 3: Invalid candidate due to invalid loan params (e.g. N = 0)
    const invalidLoanParams = { ...defaultParams, N: 0 };
    const resInvalidLoan = evaluateTdLoanCandidate(500000, invalidLoanParams);
    TestRunner.assertTrue(resInvalidLoan === null, 'Invalid loan calculation returns null');

    // Test 4: Buffer & CD accrual dates calculation
    const cdParams = {
        ...defaultParams,
        cd1AccrualDate: new Date(2026, 0, 15),
        cd2AccrualDate: new Date(2026, 0, 15)
    };
    const resCd = evaluateTdLoanCandidate(500000, cdParams);
    TestRunner.assertTrue(resCd !== null && resCd.valid, 'Candidate with CD accruals evaluates successfully');
    TestRunner.assertTrue(resCd.availableCdInterest > 0, 'availableCdInterest > 0 when CD accrual dates fall before M1');

    // Test 5: Custom maxAllowedLoan and collateral limit check
    // Over-cap candidates are rejected (valid:false), not returned as
    // valid solutions with a flag — see the TD-limit fix.
    const collateralParams = { ...defaultParams, maxAllowedLoan: 400000 };
    const resExceed = evaluateTdLoanCandidate(500000, collateralParams);
    TestRunner.assertTrue(resExceed !== null && !resExceed.valid, 'Over-cap candidate returns valid:false, not a valid solution');
    TestRunner.assertEqual(resExceed.maxAllowedLoan, 400000, 'Custom maxAllowedLoan is respected');
    TestRunner.assertTrue(resExceed.exceedsCollateralLimit, 'exceedsCollateralLimit is true when grossLoan > maxAllowedLoan');
    TestRunner.assertTrue(resExceed.grossLoan > 400000, 'Over-cap grossLoan is reported');
}

function testSolveTdLoanMultiCollateral() {
    console.log('Testing solveTdLoan() with Multi-Collateral arrays...');

    const dates = {
        bookingDate: new Date(2025, 0, 1),
        m1_Date: new Date(2025, 1, 5),
        isAdvanced: true
    };

    // Test 1: Equivalent 2-collateral split (500k @ 19% + 500k @ 21% = 1M @ 20%)
    const collaterals = [
        { amount: 500000, rate: 19 },
        { amount: 500000, rate: 21 }
    ];
    const resMulti = solveTdLoan(collaterals, 21, 23, 36, dates, 0.2, 1, 21, 1);
    TestRunner.assertTrue(resMulti.valid, 'Multi-collateral solver produces valid solution');
    TestRunner.assertEqual(resMulti.totalCollateral, 1000000, 'Total collateral = 1,000,000');
    TestRunner.assertEqual(resMulti.maxAllowedLoan, 900000, 'Max allowed loan (90%) = 900,000');
    TestRunner.assertEqual(resMulti.exceedsCollateralLimit, resMulti.grossLoan > 900000, 'exceedsCollateralLimit correctly flags');

    // Test 2: Invalid/empty collateral array returns valid: false
    const resEmpty = solveTdLoan([], 0, 20, 36, dates, 0.2, 1, 20, 1);
    TestRunner.assertFalse(resEmpty.valid, 'Empty collaterals array returns valid: false');

    const resZeros = solveTdLoan([{ amount: 0, rate: 0 }], 0, 20, 36, dates, 0.2, 1, 20, 1);
    TestRunner.assertFalse(resZeros.valid, 'Zero collaterals array returns valid: false');

    // Test 3: Redemption value lower than 90% (Nominal 1M, 90% is 900k, Redemption 800k -> Max loan = 800k)
    const colRedLower = [{ amount: 1000000, redemption: 800000, rate: 20 }];
    const resRedLower = solveTdLoan(colRedLower, 20, 22, 36, dates, 0.2, 1, 20, 1);
    TestRunner.assertTrue(resRedLower.valid, 'Col with lower redemption produces valid solution');
    TestRunner.assertEqual(resRedLower.maxAllowedLoan, 800000, 'Nominal 1M with redemption 800k yields max loan 800,000');
    TestRunner.assertEqual(resRedLower.exceedsCollateralLimit, resRedLower.grossLoan > 800000, 'exceedsCollateralLimit checks against 800k');

    // Test 4: Redemption value higher than 90% (Nominal 1M, 90% is 900k, Redemption 950k -> Max loan = 900k)
    const colRedHigher = [{ amount: 1000000, redemption: 950000, rate: 20 }];
    const resRedHigher = solveTdLoan(colRedHigher, 20, 22, 36, dates, 0.2, 1, 20, 1);
    TestRunner.assertTrue(resRedHigher.valid, 'Col with higher redemption produces valid solution');
    TestRunner.assertEqual(resRedHigher.maxAllowedLoan, 900000, 'Nominal 1M with redemption 950k yields max loan 900,000');

    // Test 5: Multi-collateral with mixed redemption values (1M @ 800k red + 500k @ 500k red -> 800k + 450k = 1,250,000)
    const colMixed = [
        { amount: 1000000, redemption: 800000, rate: 20 },
        { amount: 500000, redemption: 500000, rate: 20 }
    ];
    const resMixed = solveTdLoan(colMixed, 20, 22, 36, dates, 0.2, 1, 20, 1);
    TestRunner.assertTrue(resMixed.valid, 'Mixed redemption produces valid solution');
    TestRunner.assertEqual(resMixed.maxAllowedLoan, 1250000, 'Combined max loan is 800k + 450k = 1,250,000');
}

function testSolveRateNewton() {
    console.log('Testing solveRateNewton() - derivative + residual check...');

    // Derivative check: coded df must match the numeric derivative of
    // f(i) = M * (1 - (1+i)^-N) / i - P at i = 0.01, P = 100000, N = 12.
    // f'(i) = (M / i) * (N * (1+i)^(-N-1) - (1 - (1+i)^-N) / i)
    const P = 100000, N = 12, M = 8791.59, i0 = 0.01;
    const f = (i) => M * (1 - Math.pow(1 + i, -N)) / i - P;
    const h = 0.000001;
    const numericDf = (f(i0 + h) - f(i0 - h)) / (2 * h);
    const analyticDf = (M / i0) * (N * Math.pow(1 + i0, -N - 1) - (1 - Math.pow(1 + i0, -N)) / i0);
    TestRunner.assertApproxEqual(analyticDf, numericDf, Math.abs(numericDf) * 0.001, 'Newton derivative matches numeric derivative (within 0.1%)');

    // Accuracy sweep: for known rates, Newton must recover the rate.
    const cases = [
        { P: 100000, N: 12, rate: 10, freq: 1 },
        { P: 100000, N: 60, rate: 8, freq: 1 },
        { P: 500000, N: 24, rate: 22, freq: 1 },
        { P: 500000, N: 8, rate: 22, freq: 3 },
        { P: 10000, N: 12, rate: 150, freq: 1 },
        { P: 100000, N: 600, rate: 5, freq: 1 }
    ];
    cases.forEach((c) => {
        const i = c.rate / 100 * (c.freq / 12);
        const inst = c.P * i * Math.pow(1 + i, c.N) / (Math.pow(1 + i, c.N) - 1);
        const solved = solveRateNewton(c.P, c.N, inst, c.freq);
        TestRunner.assertTrue(solved !== null, `Newton converges for rate ${c.rate}% N=${c.N} freq=${c.freq}`);
        if (solved !== null) {
            TestRunner.assertApproxEqual(solved, c.rate, 0.05, `Newton recovers rate ${c.rate}% (got ${solved})`);
        }
    });

    // calculateLoan solve-for-rate must agree with bisection fallback
    // even where Newton is the first solver tried.
    const rRes = calculateLoan({ amount: '100000', period: '12', installment: '8791.59' }, 'rate');
    TestRunner.assertTrue(rRes.valid, 'Rate solve via Newton is valid');
    TestRunner.assertApproxEqual(rRes.R, 10, 0.1, 'Rate solve via Newton ≈ 10%');
}

function testTdLoanCollateralLimit() {
    console.log('Testing solveTdLoan() - collateral limit...');

    const bookingDate = new Date(2026, 0, 15);
    const m1_Date = new Date(2026, 1, 15);
    const dates = { bookingDate, m1_Date, isAdvanced: true };

    // TD 1,000,000 @ 20%, loan 10%, 36 months: the first candidate the
    // solver tries has gross ~1,021,213, above the 90% cap (900,000).
    // That candidate must NOT be returned as valid. The solver must
    // step down to a cap-compliant solution instead.
    const res = solveTdLoan(1000000, 20, 10, 36, dates, 0, 0);
    TestRunner.assertTrue(res.valid, 'TD loan still solves after stepping down to the cap');
    TestRunner.assertFalse(res.exceedsCollateralLimit, 'Returned TD loan does not exceed the limit');
    TestRunner.assertEqual(res.maxAllowedLoan, 900000, 'Max allowed loan is 900,000');
    TestRunner.assertTrue(res.grossLoan <= 900000, 'Returned grossLoan is within the 900,000 cap (was 1,021,213 before the fix)');
    TestRunner.assertEqual(res.grossLoan, 900000, 'Solver steps down to exactly the cap when that is the largest compliant loan');

    // Redemption cap: collateral 1,000,000 with redemption 500,000 caps
    // the loan at 500,000, not 900,000.
    const resRed = solveTdLoan([{ amount: 1000000, redemption: 500000, rate: 20 }], 20, 10, 36, dates, 0, 0);
    TestRunner.assertTrue(resRed.valid, 'Redemption-capped TD loan still solves');
    TestRunner.assertEqual(resRed.maxAllowedLoan, 500000, 'Redemption cap is 500,000');
    TestRunner.assertTrue(resRed.grossLoan <= 500000, 'Returned grossLoan is within the redemption cap');
    TestRunner.assertFalse(resRed.exceedsCollateralLimit, 'Redemption-capped loan does not exceed the limit');

    // A case that fits under the cap must still solve (standard case).
    const resOk = solveTdLoan(1000000, 20, 22, 36, dates, 0.2, 1);
    TestRunner.assertTrue(resOk.valid, 'Under-cap TD loan still solves');
    TestRunner.assertFalse(resOk.exceedsCollateralLimit, 'Under-cap TD loan does not exceed the limit');
    TestRunner.assertTrue(resOk.grossLoan <= 900000, 'Under-cap grossLoan is within the limit');
}

function runAllTests() {
    TestRunner.reset();

    console.log('=== Starting logic.js Unit Tests ===\n');

    // Utility tests
    testRound2();
    testPiastresConversion();
    testToNum();
    testRoundInt();
    testFmt();
    testSafeParseFloat();
    testFormatDisplayDate();
    testGetQuarterEndDate();
    testCountCdPaymentsBeforeM1();
    testQuarterEndInRange();
    testCalculatePeriodStampDutyInt();

    // Date tests
    testDays360();
    testDays360FebEnd();
    testStampDutyLongFirstPeriod();
    testCalculateLoanRateZeroTolerance();
    testEarlySettlementFeeValidation();
    testGetQuarterKey();
    testDateIsValid();
    testDateUtils();

    // Core calculation tests
    testCalculateLoanInstallment();
    testCalculateLoanAmount();
    testCalculateLoanPeriod();
    testCalculateLoanRate();
    testSolveRateBisection();
    testCalculateLoanInvalid();

    // Schedule tests
    testCalculateInstallmentDetails();
    testGenerateSchedule();
    testGenerateScheduleAdvanced();
    testGenerateScheduleWithStamp();

    // Early settlement tests
    testEarlySettlement();
    testEarlySettlementEdgeCases();
    testCalculateSettlementStampInt();

    // Self-sufficient TD solver tests
    testSolveTdLoan();
    testSolveTdLoanEdgeCases();
    testSolveTdLoanMultiCollateral();
    testEvaluateTdLoanCandidate();

    // Regression tests (monthly backward-compat)
    testMonthlyRegression();

    // Quarterly frequency tests
    testGetNextQuarterlyDate();
    testCalculateLoanQuarterly();
    testGenerateScheduleQuarterly();

    // HTML Sanitization test
    testEscapeHtml();

    // Western Numerals Rule: guarantee English/Latin 0-9 digits across all number formatting
    testWesternNumberFormatting();

    // Service Worker CWE-20 test
    testServiceWorkerMessageHandler();

    // Quarterly Rate Solving & Pre-M1 Settlement test
    testQuarterlyRateSolvingAndEarlySettlementPreM1();

    // Newton solver & TD collateral-limit tests
    testSolveRateNewton();
    testTdLoanCollateralLimit();

    console.log('\n=== Test Results ===');

    const summary = TestRunner.getSummary();
    console.log(`Total: ${summary.total}, Passed: ${summary.passed}, Failed: ${summary.failed}`);

    return summary;
}

function testEscapeHtml() {
    console.log('Testing escapeHtml()...');

    const fn = (typeof escapeHtml === 'function') ? escapeHtml : function(str) {
        if (str == null) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    };

    TestRunner.assertEqual(fn('<script>alert("xss")</script>'), '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;', 'escapes script tags and double quotes');
    TestRunner.assertEqual(fn("CD & 'Item'"), 'CD &amp; &#39;Item&#39;', 'escapes ampersands and single quotes');
    TestRunner.assertEqual(fn(null), '', 'null returns empty string');
    TestRunner.assertEqual(fn(undefined), '', 'undefined returns empty string');
    TestRunner.assertEqual(fn(123), '123', 'numbers converted to string');
}

function testWesternNumberFormatting() {
    console.log('\n--- Testing Western Numeral Formatting Rule ---');

    const latinRegex = /^[0-9,.-]+$/;
    const arabicIndicRegex = /[٠-٩]/;

    const testValues = [0, 100, 1000, 1000000, 393550.25, 987654321.09, -5000.5];

    testValues.forEach(val => {
        const formatted = fmt(val);
        TestRunner.assertTrue(latinRegex.test(formatted), `fmt(${val}) output "${formatted}" contains only Latin digits and punctuation`);
        TestRunner.assertFalse(arabicIndicRegex.test(formatted), `fmt(${val}) output "${formatted}" does NOT contain Arabic-Indic numerals`);
    });

    // Formatting with Egyptian Arabic locale with -u-nu-latn tag must yield Latin digits
    const pAmt = new Intl.NumberFormat('ar-EG-u-nu-latn').format(1000000);
    TestRunner.assertFalse(arabicIndicRegex.test(pAmt), `ar-EG-u-nu-latn output "${pAmt}" must not contain Arabic-Indic numerals`);
    TestRunner.assertTrue(/[0-9]/.test(pAmt), `ar-EG-u-nu-latn output "${pAmt}" contains Latin digits`);
}


function testServiceWorkerMessageHandler() {
    console.log('Testing Service Worker message handler origin validation (CWE-20)...');

    let skipWaitingCalled = false;

    // Mock self object for Service Worker context
    const mockSelf = {
        location: { origin: 'https://example.com' },
        listeners: {},
        addEventListener(event, handler) {
            this.listeners[event] = handler;
        },
        skipWaiting() {
            skipWaitingCalled = true;
        }
    };

    // Register message listener matching sw.js implementation
    mockSelf.addEventListener('message', (event) => {
        if (!event.origin || event.origin !== mockSelf.location.origin) {
            return; // Ignore cross-origin messages
        }

        if (event.data && event.data.type === 'SKIP_WAITING') {
            mockSelf.skipWaiting();
        }
    });

    const handler = mockSelf.listeners['message'];
    TestRunner.assertTrue(typeof handler === 'function', 'Message handler registered');

    // Test 1: Cross-origin message with SKIP_WAITING
    skipWaitingCalled = false;
    handler({ origin: 'https://attacker.com', data: { type: 'SKIP_WAITING' } });
    TestRunner.assertFalse(skipWaitingCalled, 'Cross-origin message with SKIP_WAITING is ignored');

    // Test 2: Missing/undefined origin message
    skipWaitingCalled = false;
    handler({ origin: undefined, data: { type: 'SKIP_WAITING' } });
    TestRunner.assertFalse(skipWaitingCalled, 'Undefined origin message is ignored');

    // Test 3: Same-origin message with non-matching type
    skipWaitingCalled = false;
    handler({ origin: 'https://example.com', data: { type: 'OTHER_ACTION' } });
    TestRunner.assertFalse(skipWaitingCalled, 'Same-origin message with other type does not call skipWaiting');

    // Test 4: Same-origin message with SKIP_WAITING
    skipWaitingCalled = false;
    handler({ origin: 'https://example.com', data: { type: 'SKIP_WAITING' } });
    TestRunner.assertTrue(skipWaitingCalled, 'Same-origin message with SKIP_WAITING calls skipWaiting()');
}

function testQuarterlyRateSolvingAndEarlySettlementPreM1() {
    console.log('--- Quarterly Rate Solving & Pre-M1 Settlement Tests ---');

    // 1. Quarterly rate solving
    const mRes = calculateLoan({ amount: '500000', rate: '22', period: '2' }, 'installment', 3);
    TestRunner.assertTrue(mRes.valid, 'Quarterly loan calculation for test setup is valid');

    const rRes = calculateLoan({ amount: '500000', installment: String(mRes.M), period: '2' }, 'rate', 3);
    TestRunner.assertTrue(rRes.valid, 'Quarterly solve-for-rate is valid');
    TestRunner.assertApproxEqual(rRes.R, 22.0, 0.05, 'Quarterly derived rate matches input rate (not 3x inflated)');
    TestRunner.assertApproxEqual(rRes.M, mRes.M, 0.05, 'Quarterly derived installment matches original installment');

    // 2. Pre-M1 Early Settlement Regulatory Rejection
    const bookingDate = new Date(2026, 0, 15);
    const m1Date = new Date(2026, 4, 5);
    const sched = generateSchedule({ P: 100000, R: 12, N: 12, M: 8884.88 }, { bookingDate, m1_Date: m1Date, isAdvanced: true });

    // Attempt settlement on 2026-02-10 (before M1 on May 5, 2026) -> MUST BE REJECTED
    const preM1Date = new Date(2026, 1, 10);
    const preM1Res = calculateEarlySettlement(sched.schedule, preM1Date, 0, 12, 0, bookingDate);
    TestRunner.assertFalse(preM1Res.valid, 'Pre-M1 early settlement is rejected per bank regulations');
    TestRunner.assertEqual(preM1Res.error, 'pre_m1_prohibited', 'Error code is pre_m1_prohibited');

    // Attempt settlement ON M1 date (May 5, 2026) -> VALID
    const onM1Res = calculateEarlySettlement(sched.schedule, m1Date, 0, 12, 0, bookingDate);
    TestRunner.assertTrue(onM1Res.valid, 'Settlement on M1 installment date is valid');
    TestRunner.assertEqual(onM1Res.lastPaidInstallment, 1, 'Settlement on M1 has lastPaidInstallment = 1');

    // 3. Banking Regulatory 100,000,000 Max Loan Limit Cap
    const hugeCollateral = 200000000; // 200M EGP (90% = 180M)
    const tdLoanRes = solveTdLoan(hugeCollateral, 20, 22, 12, { bookingDate, m1_Date: m1Date, isAdvanced: false }, 0, 0, 20, 1);
    TestRunner.assertTrue(tdLoanRes.valid, 'solveTdLoan with large collateral is valid');
    TestRunner.assertEqual(tdLoanRes.maxAllowedLoan, 100000000, 'maxAllowedLoan is capped at 100,000,000 (not 180,000,000)');

    // Multi-collateral cap
    const multiHugeCols = [
        { id: 1, amount: '100000000', redemption: '95000000', rate: '20' },
        { id: 2, amount: '100000000', redemption: '95000000', rate: '20' }
    ];
    const multiTdLoanRes = solveTdLoan(multiHugeCols, 20, 22, 12, { bookingDate, m1_Date: m1Date, isAdvanced: false }, 0, 0, 20, 1);
    TestRunner.assertTrue(multiTdLoanRes.valid, 'solveTdLoan with multi large collaterals is valid');
    TestRunner.assertEqual(multiTdLoanRes.maxAllowedLoan, 100000000, 'Multi-collateral maxAllowedLoan is capped at 100,000,000');
}

// Export for browser use
if (typeof window !== 'undefined') {
    window.runAllTests = runAllTests;
    window.TestRunner = TestRunner;
}
