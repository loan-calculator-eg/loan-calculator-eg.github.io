# Loan Calculator - State Model

This document describes the application state flow and data architecture for the Loan Calculator PWA.

**Version:** 2.10.14-beta  
**Last Updated:** 2026-12-08

---

## 1. Application Lifecycle States

```mermaid
stateDiagram-v2
    [*] --> INITIALIZING: App loads

    INITIALIZING --> IDLE: Preferences applied & DOM ready
    
    IDLE --> TUTORIAL: First-time user (localStorage check)
    TUTORIAL --> IDLE: Tooltip dismissed
    
    IDLE --> INPUT: User enters any value
    
    INPUT --> VALIDATING: Input changes
    VALIDATING --> INPUT: Invalid input / warning shown
    VALIDATING --> VALID: All required active inputs filled
    
    VALID --> CALCULATED: Calculate clicked (or Enter). There is NO
    auto-calculate — results change only on Calculate/Enter (v2.9.9).
    
    CALCULATED --> STALE: User modifies any input (typing dims the
    summary quietly; the banner appears only on commit/change or a
    target switch). STALE --> CALCULATED: Calculate clicked again.
    CALCULATED --> EXPORTED: Export action (PDF/Excel)
    CALCULATED --> SAVED: Save to history
    
    EXPORTED --> CALCULATED: Export complete
    SAVED --> CALCULATED: Save complete
    
    note right of CALCULATED
        Amortization Schedule available
        Export buttons enabled
        Summary & Chart rendered
        Fingerprint generated
    end note
```

**F3 — staleness gating, warn-only (v2.9.52, user-decided 2026-12-04):** `AppState.isStale`
is written by `markResultStale()` / `clearResultStale()` (app.js) and now HAS
readers. The visible staleness cue (summary dimming + the banner on
commit/change or a target switch, since v2.9.9) is unchanged; on top of it,
a stale result is now warned about, never blocked: (1) any export/copy/print
shows an amber warning toast instead of the success toast (new
`staleExportWarning` key, new `.toast-warning` class); (2) the exported file
itself carries a stale marker (`.xlsx` marker row at the end, print note at
the top, marker line in copied summary / SS offer text); (3) the SS offer
copy/print warn through the same flag, read via
`window.LoanCalcApp.getState()`. Export always proceeds — warn-only by the
user's decision ("تحذير بس"). **SS-stale (v2.9.53, user-approved 2026-12-04):** the old limit is closed — a second flag `AppState.ssStale` covers the SS inputs, set by `markSsResultStale()` from SS input listeners that do not recalculate live (CD amount/redemption/rate, TD2 rate, SS loan rate/period/fees/stamp, booking + CD2 dates, add/remove CD) and cleared on SS recalculation / reset; the SS results dim and an SS banner (same `staleResult` text) appears, and the SS offer copy/print warn when EITHER flag is stale (same `staleExportWarning` marker). The loan flag covers the LOAN inputs only; the SS flag covers the SS inputs. No new translation keys (parity stays 419/419).

**Excel export (v2.10.0, user-decided 2026-12-04 "معادلات + ExcelJS"):** the export is a live formula-driven sheet built by `buildLoanWorkbook` (export.js) with ExcelJS 4.4.0 vendored at the repo root and lazy-loaded by `loadExcelJS` (cached promise, same pattern as the old loader); SheetJS CE is gone (it silently dropped ALL cell styles on write). Every schedule money cell is a formula with the app's exact value as the cached result: installment `ROUND(PMT(rate*freq/12, N, -P),2)`, interest `ROUND(opening*R*freq/12,2)` (row 1 advanced: `ROUND(P*R*stubDays/360,2)` with stubDays from an exact `days360()` replica in helper cells — DAYS360 was rejected: HyperFormula and the app disagree on Feb-end starts, LibreOffice agrees with the app), principal `MIN(M-interest, opening)` (last row = opening, reproducing the final-installment adjustment), dates `EDATE` (row 1: `IF(advanced, m1, IF(freq=3, 5th-of-4th-month, EDATE(booking,1)))` — the quarterly branch is the §7.1 `getNextQuarterlyDate` rule, not the monthly `addMonthsClamped(booking,1)`). Summary totals are SUMs; final installment / end date are refs to the last row. Stamps stay the app's computed VALUES, not formulas (the quarterly highest-balance rule does not map cleanly to per-cell formulas). Known limit, noted in the sheet: changing N updates the installment but the row count is fixed — re-export for a different period. Scope is the LOAN data only (SS/ES/collaterals stay out). Styling is restrained brand indigo (schedule header bold white on #4f46e5), freeze panes below the schedule header, autoFilter, print setup (landscape, fit-to-width, repeating header, footer with version + date), RTL sheet view for AR. The F3 stale marker is now actually styled (bold on amber) since ExcelJS writes styles. v2.10.1 (user's review finding — the inputs block duplicated amount/rate/period/booking-date as =refs): the summary rows ARE the formula inputs now — schedule formulas reference the summary cells; the parameters block holds only what is not in the summary (frequency, first-installment date, advanced flag, stub-days helper, stamp/admin rates); version + calculation date moved from the inputs block to a footer row at the bottom of the sheet. The admin-fees summary label now carries the rate ("Admin Fees (3%)") with an amount value — the old bare "(%)" label was a bug. Formula semantics are unchanged; goldens recaptured (fresh 264 cells, stale 271). Verified on the produced FILE: HyperFormula evaluation of every formula vs the app's values (0 diffs) + a LibreOffice no-cache cross-check (0 diffs); the real bank case verifies 66/66 rows to the piaster. v2.10.2 (user's review finding — "ايه خيارات متقدمة true دي"): the parameters block moved to HIDDEN rows at the bottom (after the footer) and the schedule title row is gone — the visible sheet is summary + schedule only; the schedule header follows the summary immediately; the F3 stale marker still goes last, after the hidden parameters. Goldens recaptured (fresh 257 cells, stale 264).

**Print (v2.9.58, user-approved 2026-12-04):** the Print button clones summary + schedule into an iframe with its own printStyles; the schedule page break is CONDITIONAL — `applyConditionalScheduleBreak` (export.js, exposed on `window`) measures the print document against one A4 page (1,047px) and drops the `break-before: page` on `#print-schedule-title` only when summary + schedule fit on one page, so short loans print on one page while long schedules keep page 1 summary-only (the user often prints the summary alone). The grey canvas was the app CSS (`html` background #f9fafb, print only reset `body`); both print paths now force `html` white. Ctrl+P (`@media print` in app.css) hides the nav, `#visuals-section` (chart + export buttons), `#copy-summary-btn`, `#close-schedule-btn`, and the toast (`#message-box` — the old `#toast` selector matched nothing), and forces light ink for the summary + schedule. Money numbers + their headers align RIGHT in both languages, on screen and in both print paths (v2.9.59): the old rule was `text-align: end`, which flips with direction and left-aligned the numbers in Arabic, so decimal points did not line up and headers sat apart from their columns (measured on the v2.9.58 AR print); numbers are LTR strings whose decimal edge is their right side, so the alignment is absolute (`right`), not directional (`end`). The No. column stays centred; the date column stays right (its `td` is `dir="ltr"`). Screen fix lives in app.css, not in the Tailwind classes: the `html[dir]` rules for `#schedule-container` (in `@layer app`) override the `text-right` utilities, so changing the classes alone moved nothing on screen — the real-Chrome probe caught this (in AR every th computed `left`, including the No. th, before the app.css fix). v2.9.60: the final-installment note is screen-only — removed from both print paths (marginal info for the user, not the client); on screen it is one inline sentence (label + value in the same line) instead of a split label/value row, because it is a note, not a summary item, and the split row broke the stacked label-above-value rule. Ctrl/Cmd+P now runs the exact Print-button flow (the iframe clone) via a keydown interceptor in export.js, so both entry points produce one identical document; the @media print block stays as the fallback for menu-initiated prints, which cannot be intercepted. The native fallback now also shows the schedule when it is closed on screen (`#schedule-container { display: block; opacity: 1 }` in the print block — the Print button already forced the clone visible, but the native path only removed max-height/overflow, so it printed no schedule at all). v2.10.1 (user's review finding — the AR advanced 66-row case spilled the summary to p.2 and showed a giant info icon): printStyles now compacts the summary (tighter paddings/gaps, smaller hero) and pins the summary text sizes, so the print does not depend on Tailwind; the assumptions-panel header SVG is pinned to 14px in printStyles — it lost its Tailwind size in the print iframe and rendered at the SVG default (~300px, proven 718px by a no-Tailwind probe). The 12-row case stays 2 pages (conditional break unchanged). The final-installment info icon was removed from the on-screen sentence (label + ": " + value only) — its tooltip duplicated the rounding note below it; the icon orphaned `finalInstExplain` + `finalInstInfoLabel`, so parity is 426/426. The `thead` #f3f4f6 band and the assumptions #f9fafb box are intentional and stay. v2.10.2 (user's review finding — the print summary showed every item on its own full-width line): printStyles now pins the summary grid explicitly (display/columns/gap + children + divider span + hero centering + assumptions grid), because the linked stylesheets do not participate in the real print layout (proven by a stripped-links probe). v2.10.3 (user's review finding — the summary was still tall and the assumptions still printed on p.2 even with ~40% of p.1 empty): the cause was the missing preflight in the print iframe — every <p>/<h3> in the summary got ~1em default margins (~261px) — plus the panel's unpinned mt-4; printStyles now resets those margins to 0 and shrinks the vertical spacing (hero, grid gaps, divider, section + panel padding), and the panel's page-break-inside: avoid is kept as protection now that the heights fit (probe: stripped-links model p.1 ends 538.4pt with the assumptions on it, all three cases, ~120pt of headroom); the 12-row case stays 2 pages.
**Back-to-top + PWA update detection (v2.10.3, user-approved 2026-12-04):** the v2.9.31 back-to-top rule that hid the pill while the summary card was in view is dropped — it confused users — so the pill now shows whenever scrolled down on a phone (scrollY > 600, width < 1024), fades to 40% opacity after 2.5s without scroll/touch/pointer input (`.is-idle` class, opacity only — it stays tappable), and the main content gets 13rem bottom padding on phones so the last schedule row can scroll clear of the fixed pill (the old pb-24 only cleared the bottom bar); the bottom-bar "Details" button is untouched. PWA update detection: `initPWA` (ui.js) keeps the SW registration (`swRegistration`, exposed as `window.AppUpdate`) and now calls `registration.update()` every 60 minutes and whenever the tab comes back to the foreground (`visibilitychange`) — both silent, the existing `updatefound` listener shows the update banner when a new worker is found; the About modal's Check for Updates button runs the same check (`AppUpdate.check`) and reports honestly in a `#update-status` line (checking / latest version / new version available / check unavailable), reusing the `updateCheck`/`updateOffline`/`updateFail` keys and adding `updateAvailable`/`updateLatest`/`updateUnavailable` (parity 429/429); the old `checkUpdates` flow (unregister the worker + wipe the caches + reload) is deleted. file:// (unzipped file) has no service worker at all, so no update detection is possible there — that path is out of scope. v2.10.4 (user's v2.10.3 review finding): the 13rem phone bottom padding on <main> added in v2.10.3 is removed — it pushed the schedule up and added dead scroll space, and the pill already fades to 40% when idle so overlap at max scroll is acceptable; the Tailwind pb-24 on <main> still clears the bottom bar. Print was confirmed fixed by the user and is untouched.

**SEO (v2.10.5, before the GitHub publish):** the page head is now bilingual — <title> "Loan Calculator — حاسبة القروض" and a bilingual description meta (the old description was EN-only) — plus Open Graph tags (og:title / og:description / og:type=website / og:url / og:image to the absolute icon-192.png URL), a canonical link, and a JSON-LD WebApplication block (FinanceApplication, offers price 0, operatingSystem Any, inLanguage en+ar), all pointing at the verified live URL https://loan-calculator-eg.github.io/ (the new home since v2.10.12; the old accayman7.github.io/Loan-Calculator/ address still serves v2.10.7 as an archive; the egypt-finance-tools.github.io address does not redirect). robots.txt (allow all + Sitemap line) and sitemap.xml (single URL, lastmod 2026-12-05) sit at the repo root; .nojekyll stays so Pages serves them as-is. The theme-color meta is intentionally left dynamic (it follows the light/dark background). No visible UI strings were added and no new translation keys (parity 429/429); no app logic changed.
**App icon (v2.10.6, before the GitHub publish, user’s review finding):** the calculator glyph is bigger inside the indigo tile — the white body grows from 58.6% to 68.9% of the tile (192: 58.3% → 68.8%; maskable: 46.9% → 54.9%, farthest white pixel at radius 184.6px, inside the 204.8px maskable safe zone) — and the small notch at the bottom of the white body in icon.png 512 (an indigo bite x~162..349, y 400..405) is removed. The icons are rebuilt deterministically with PIL from the measured geometry (indigo #4F46E5 tile, white body, green #16A34A display with the extracted % glyph kept in its original relative position — low in the display, centre y=203.5 in the 512 layout — six #C7D2FE buttons), drawn at 4x supersample; the % and the green are unchanged (green is the money signal, the icon’s pop). icon.ico is rebuilt with a real 256×256 PNG (the old file’s ICO header said 256 but embedded the 512 PNG). Manifest wiring unchanged; no app code changed.
**Offline fix (v2.10.7, before the GitHub publish, user’s report):** with the net off the app hung at the splash screen (tried several times), and turning the net off while the app was open showed the "غير متصل" badge while truncating the app name to "حاسبة القروض...". Cause of the hang: there is no splash element in the app — the splash is the browser/OS PWA splash shown until first paint — and the app JS makes zero network fetches; the only network touch on startup was the sw.js network-first navigation with NO timeout, so offline fetch() hung on the dead network (30s+) and no first paint happened. Fix: the navigation fetch is raced against a 2.5s timeout (AbortController in fetchWithTimeout) and falls back to the cached shell exactly like a fetch failure; network-first freshness is kept, not cache-first. Cause of the truncation: #offline-badge was a flex child of the header’s left group next to the truncating title span, taking ~70px when shown. Fix: the badge is a fixed pill below the nav (inline-style positioning — tailwind.css is a static build and .left-3 does not exist in it), so it can never affect the title width; text, colours and show/hide behaviour (ui.js toggles hidden/flex) are unchanged. Proven by a real-Chrome offline probe with a stall server (probe_v2107_offline.js): offline reload paints in 3.7s and Calculate works from cache (old code never committed in 20s); badge shows fixed at 412px and 1280px with the title full (scrollWidth == clientWidth), and hides again when back online.
**Site move (v2.10.8, user decision — the new home is loancalculator-app.github.io):** the site moved from https://accayman7.github.io/Loan-Calculator/ to the org site https://loancalculator-app.github.io/ (org loancalculator-app, repo loancalculator-app.github.io, created 2026-12-05; the name loan-calculator.github.io was already taken by another GitHub account). All live absolute URLs move with it — canonical, og:url, og:image and JSON-LD url in index.html, sitemap.xml loc, robots.txt Sitemap line, README live-site link. The old repo stays live as an archive at v2.10.7 and the old address still serves it. No app logic, print, Excel, PWA, or translations changed; parity 429/429.
**Site move (v2.10.11, user decision — the new home is egypt-finance-tools.github.io):** the org was renamed loancalculator-app → egypt-finance-tools (2026-12-05), so the site moved from https://loancalculator-app.github.io/ to https://egypt-finance-tools.github.io/ (repo renamed to egypt-finance-tools.github.io; the old Pages URL does NOT redirect — GitHub Pages renames break old github.io links). All live absolute URLs move with it — canonical, og:url, og:image and JSON-LD url in index.html, sitemap.xml loc, robots.txt Sitemap line, README live-site link. This release also carries v2.10.10’s إكسل bidi fix to the live site. No app logic, print, Excel, PWA, or translations changed; parity 429/429.
**Site move (v2.10.12, user decision — the new home is loan-calculator-eg.github.io):** the calculator repo was transferred out of org egypt-finance-tools into its own org loan-calculator-eg (2026-12-05) and renamed loan-calculator-eg.github.io, so the site moved from https://egypt-finance-tools.github.io/ to https://loan-calculator-eg.github.io/ (the old org was deleted the same day after its repos moved out; the old Pages URL does NOT redirect — GitHub Pages renames break old github.io links). All live absolute URLs move with it — canonical, og:url, og:image and JSON-LD url in index.html, sitemap.xml loc, robots.txt Sitemap line, README live-site link. The i-Score icon in the modal header and the feature card swaps from the bank/landmark glyph to the shipped i-Score emblem (magnifier with the registry list in the lens, white on the neutral slate #1e293b tile — the same SVG as the directory file; the teal circle/tile backgrounds are unchanged). No app logic, print, Excel, PWA, or translations changed; parity 429/429.
**Release v2.10.13 (2026-12-07):** Privacy Policy + Terms of Use added inside About (legal modal, EN + Fusha AR). Desktop: the summary column now holds only the summary panel — the chart and the assumptions panel moved below the grid (same document order, full-width) — so the sticky column pins at the top for the whole inputs-column scroll (verified at 1440px: panel moves 0px at the bottom of the inputs column, was 524px). Admin fees default removed: the field starts empty (empty = 0); the loan-type auto-fill (’1’ secured / ’3’ unsecured) is gone. The self-sufficiency tool keeps its own #ss-admin-fees default of 1% and its write-back still sets the main field to the SS value. No money-math change; parity 459/459.

---

## 2. State Descriptions

| State | Description | UI Behavior |
|-------|-------------|-------------|
| **INITIALIZING** | App loading, detecting preferences | Theme/language loaded from localStorage or system, flash prevention |
| **TUTORIAL** | First-time user sees guide tooltip | Tutorial tooltip visible pointing to calculation target, dismisses on click/auto |
| **IDLE** | Initial state, app ready | All active fields empty, placeholders shown, export disabled |
| **INPUT** | User is entering or editing values | Target field highlighted, real-time validation & warnings evaluated |
| **VALID** | Required active fields have valid values | Calculate button enabled; nothing recalculates until Calculate/Enter (v2.9.9) |
| **CALCULATED** | Calculation complete, results displayed | Summary visible, chart drawn, full amortization schedule rendered |
| **STALE** | Inputs changed after a calculation; the shown result belongs to the old inputs | Summary dims; banner appears on commit/change or a target switch; export/copy/print warn (amber toast + stale marker in the file); Calculate re-runs (see the F3 note under §1); SS results dim + SS banner on SS-input edits, SS offer copy/print warn (v2.9.53) |
| **EXPORTED** | User exported calculation results | PDF/Excel generated locally, returns to `CALCULATED` |
| **SAVED** | Calculation saved to history | Toast notification shown, record saved to `localStorage` |

---

## 3. Loan Type State Machine (Secured vs. Unsecured)

```mermaid
stateDiagram-v2
    [*] --> Unsecured: Default on load / reset

    Unsecured --> Secured: Toggle Secured Loan
    Secured --> Unsecured: Toggle Unsecured Loan

    state Unsecured {
        [*] --> CollateralHidden
        CollateralHidden --> FreqLockedMonthly: Freq container hidden, locked to 1
        FreqLockedMonthly --> DefaultFees3Pct: Admin Fees default = 3.0%
    }

    state Secured {
        [*] --> CollateralVisible
        CollateralVisible --> FreqSelectorEnabled: Monthly (1) or Quarterly (3)
        FreqSelectorEnabled --> DefaultFees1Pct: Admin Fees default = 1.0%
        DefaultFees1Pct --> MultiCollateralTracking: Dynamic CD list & metrics
        MultiCollateralTracking --> LTVValidation: 90% LTV & +2% Rate Margin checks
    }
```

### Loan Type Behavior:

| Feature / Behavior | Unsecured Loan | Secured Loan |
|--------------------|----------------|--------------|
| **Collateral Section** | Collapsed (`max-h-0`, `opacity-0`) | Expanded (`max-h-[1200px]`, `opacity-100`) |
| **Payment Frequency** | Locked to Monthly (`1`), dropdown hidden | Selectable: Monthly (`1`) or Quarterly (`3`) |
| **Admin Fees Default** | `3.0%` | `1.0%` |
| **Pledged Collaterals** | Not applicable | Dynamic Multi-CD array (`collaterals`) |
| **Max Loan Limit** | Standard credit limits | Dynamic 90% LTV of Total Collateral |
| **Min Rate Rule** | Standard bank rate | Must be $\ge$ Highest Collateral Rate $+ 2.0\%$ |
| **Visual Warnings** | Standard range errors | LTV Exceeded warning & Low Rate warning |

**Frequency conversion (F5, v2.9.49):** monthly→quarterly stores the exact
months in the frequency machine's saved state, and quarterly→monthly
restores them even when the quarters were edited meanwhile (10 months →
3 quarters, edited to 4, comes back as 10 — it used to come back as 12).
The unedited round-trip already restored the exact months and is
unchanged. Trade-off: an explicit quarterly edit is honoured while in
quarterly mode but does not survive the switch back to monthly (the saved
months win).

---

## 4. Multi-Collateral System State

```
collaterals = [
    { id: 1, amount: '', rate: '', period: '' },
    { id: 2, amount: '', rate: '', period: '' }
]
```

### Collateral Lifecycle & Animation:
1. **Add Collateral (`#add-collateral-btn`):**
   - New object appended to `collaterals` array with unique `nextCollateralId++`.
   - New row rendered with `.item-enter` slide-in animation.
   - Metrics automatically recalculated.
2. **Remove Collateral (`.col-remove-btn`):**
   - Row styled with `.item-exit` (240ms transition).
   - Filtered from `collaterals` array upon transition end.
   - List re-rendered and summary updated.
3. **Metric Recalculation (`recalcCollateralMetrics()`):**
   $$\text{Total Collateral} = \sum \text{CD Amount}$$
   $$\text{Max Loan (90\%)} = \text{Total Collateral} \times 0.90$$
   $$\text{Min Loan Rate} = \max(\text{CD Rate}) + 2.0\%$$
   $$\text{Weighted Return} = \frac{\sum (\text{CD Amount} \times \text{CD Rate})}{\text{Total Collateral}}$$

---

## 5. Field Calculation Model (Target-Solver Engine)

The calculator uses an **Active-Field Target Selection** model:

```
┌─────────────┐    ┌─────────────┐    ┌─────────────┐    ┌─────────────┐
│   Amount    │    │    Rate     │    │   Period    │    │ Installment │
│   (input)   │    │   (input)   │    │   (input)   │    │  (output)   │
└─────────────┘    └─────────────┘    └─────────────┘    └─────────────┘
       │                  │                  │                  │
       └──────────────────┴──────────────────┴──────────────────┘
                                    │
                         ┌──────────┴──────────┐
                         │   Select ONE field  │
                         │    to CALCULATE     │
                         │ (Solve-for pills,   │
                         │  one grouped control)│
                         └─────────────────────┘
```

- **Target Field**: The selected pill designates the target variable (`AppState.activeKey`), set only through `setActiveKey()` (v2.9.19, F4). The pill group is the single control for this choice (v2.9.9). Since v2.9.50 (Phase 8) `setActiveKey()` is the ONLY writer of the solve-for radios — period-equalize, reset and history-restore also route through it, and `updateInputState()` no longer writes `.checked` as a "render sync".
- **Target Styling**: Target input container becomes readonly, highlighted with an indigo active-target focus ring.
- **Calculation Trigger**: Calculate clicked (or Enter) only. Switching the target never recalculates — the shown result belongs to the old target, so it is marked stale (v2.9.9, v2.9.11).

---

## 6. Self-Sufficient Mode State Model (v2.0)

```mermaid
stateDiagram-v2
    [*] --> Closed: Default on load
    Closed --> Opened: Toggle ON
    Opened --> Closed: Toggle OFF

    state Opened {
        [*] --> RenderCD1List: Multi-CD₁ list rendered
        RenderCD1List --> UserInput: User fills CD₁ amounts, rates, dates
        UserInput --> CD2Config: User enters CD₂ rate & first date
        CD2Config --> LoanTermsConfig: User configures loan rate & terms
        LoanTermsConfig --> Solving: Click Calculate Self-Sufficient
        Solving --> CashFlowSimulation: solveTdLoan iterative simulation
        CashFlowSimulation --> SolutionFound: Monthly CD interest covers installment
        CashFlowSimulation --> Infeasible: Interest insufficient for installment
        SolutionFound --> DisplayMetrics: Gross loan, CD₂, surplus, net benefit
        DisplayMetrics --> UpdateMainLoan: Fills main loan amount & triggers schedule
    }
```

### Self-Sufficient Data Structures:
- **`ssCd1List` Array:**
  ```javascript
  ssCd1List = [
      { id: 1, amount: '100000', rate: '19.0', dateISO: '2026-09-30' },
      { id: 2, amount: '50000',  rate: '20.0', dateISO: '2026-10-15' }
  ];
  ```
- **Modular Cards:**
  1. **Card 1 (Existing CD₁s):** Multi-CD₁ dynamic table with add/delete animations.
  2. **Card 2 (New CD₂):** Certificate rate and first interest date picker.
  3. **Card 3 (Loan Terms):** Booking date, loan rate, loan period, admin fees, and stamp rate.
- **F20 — TD solver loop cap (v2.9.49):** the td2 scan in `solveTdLoan` is
  capped at `MAX_TD2_ITERATIONS = 120000` (top-level const in
  `js/logic.js`). This is a safety bound, not a speedup: the scan runs at
  most `capTd2 / 1000` iterations and `capTd2 ≤ 100M × feeFactor`, so the
  absolute max for validated inputs is 100,000 iterations — the measured
  worst case (82,349 iterations at TD1=5B, ~1.9s) is unchanged by the cap.
- **F14 — advanced-only by design:** the Self-Sufficient panel only runs in advanced mode (the solver needs the advanced date/stamp inputs); this is a deliberate product rule, not a missing feature. Recorded during the #8 structural refactor (v2.9.38 inventory).

---

## 7. Early Settlement State Model

```mermaid
stateDiagram-v2
    [*] --> Inactive: Default
    Inactive --> Active: Toggle ON
    Active --> AwaitingDate: User selects settlement date
    AwaitingDate --> ValidatingDate: Check date between M1 and End Date
    ValidatingDate --> SettlementCalculated: Date >= M1 and < Maturity
    ValidatingDate --> PreM1Error: Date < M1 (Pre-M1 Prohibited by regulations)
    ValidatingDate --> DateOutOfRangeError: Date >= Maturity
    SettlementCalculated --> SummaryRendered: Show principal, accrued interest, fees, stamp
```

---

## 8. Financial Conventions & Calculation Engine

| Parameter | Specification | Banking Rule / Reference |
|-----------|---------------|--------------------------|
| **Interest Method** | Reducing Balance (Annuity) | Egyptian Banking Standard |
| **Day Count Basis** | 30/360 Convention | US/NASD convention |
| **Installment Frequencies** | Monthly ($1$) and Quarterly ($3$) | Periodic interest rate = $\text{Annual Rate} \times \frac{\text{freq}}{12}$ |
| **First Broken Period** | Days from Booking Date to First Due Date | Pro-rated daily interest added to first installment |
| **Stamp Duty Rate** | $0.20\%$ annually ($0.05\%$ quarterly) | Assessed on highest principal balance in calendar quarter |
| **Rounding Policy** | Exact 2 decimal places (piastres) | Per-installment rounding with zero rounding drift |
| **Currency Handling** | Integer piastres internal conversion | Prevents IEEE 754 floating-point arithmetic errors |

**Two different first-installment rules — DO NOT MERGE (§7.1 trap):**
(1) the *field-default* rule — 5th of the 2nd month after booking
(monthly) / 5th of the 4th month (quarterly) — implemented by
`getFirstInstallmentDate` and used to pre-fill the first-installment
date field; (2) the *schedule* rule — non-advanced `appCalculate` starts
the schedule one month after the booking date on the same day-of-month
(`addMonthsClamped(bookingDate, 1)`; 15 Jan → 15 Feb). They serve
different purposes and must stay separate.

**Date-field validity (F6, v2.9.50):** the old `input._dateValid` DOM
expando is gone. Validity now lives in `AppState.dateValid`, a map keyed
by input id, written by `js/dateinput.js` through
`LoanCalcApp.setDateValid(id, valid)` and read by `app.js` at the
calculate guard (`AppState.dateValid[firstDisplay.id] === false` blocks
the calculation with the first-installment error toast).

---

## 9. Local Storage Schema

| Key | Type | Description | Example |
|-----|------|-------------|---------|
| `language` | String | Active UI language (`'ar'` / `'en'`) | `'ar'` |
| `theme` | String | Active UI theme (`'light'` / `'dark'` / `'system'`) | `'dark'` |
| `tutorialTooltipShown_v1` | String | First-time onboarding flag | `'true'` |
| `loanHistory` | Array<Object> | User-saved calculation records | `[ { id, date, amount, ... } ]` |

---

## 10. Automated Test Suite State

The money math is verified by `js/logic.test.js`: **406 assertions,
100% passing**. The UI is covered by the jsdom suites in
`~/workspace/.uitest/` (`run_tests.js` for the logic suite, `smoke.js`,
`solvefor_test.js`, `v2910_test.js` … `v2950_test.js`), run against the
served app. Every release is re-verified from the packaged zip before
delivery (logic 406/406, all UI suites 0 FAILs).

---

## 11. Module Structure & Cross-File Seams (after the #8 refactor)

All scripts are classic scripts in explicit `defer` order (no ES modules
— `file://` CORS blocks them). The #8 structural refactor (v2.9.38–
v2.9.50) split the monolith into one file per responsibility, with one
canonical `window.*` exposure block per file (the seam contract lives in
`~/workspace/.uitest/structural-8-seam.md`: 91 sites, 90 unique names,
duplicates exactly `['t']`).

**Files split out of `js/app.js` / the other monoliths:**

| File | Split from | Holds |
|------|-----------|-------|
| `js/menus.js` (v2.9.42) | app.js | Theme & language menus |
| `js/loan-type.js` (v2.9.45) | app.js | Loan-type / frequency machine (`setLoanType`, `setFrequency`) |
| `js/datepicker-desktop.js` (v2.9.46) | datepicker.js | Desktop calendar shell |
| `js/ss-offer.js` (v2.9.47) | selfsufficient.js | SS client offer copy / HTML / print |
| `js/iscore-data.js` (v2.9.48) | iscore-directory.js | The 1,081 i-Score records (`const IScoreRecords` + `window.IScoreRecords`) |

**Seams (each is the only way the named module reaches the named state):**
`window.LoanCalcApp` (app.js end block — `getState` / `setLang` /
`updateThemeMenuState` / `updateLangMenuState`, + the Phase 3b accessors
`getFormInputs` / `getDateInputs` / `getCoreKeys` / `validateInput` /
`coreInputsFilled` / `appCalculate` / `updateSummaryHero`, + the Phase 8
date-validity accessors `setDateValid` / `getDateValid`),
`window.MenuManager` (menus.js), `window.LoanTypeManager` (loan-type.js),
`window.DatePickerDesktopContext` + `window.DatePickerDesktop`
(datepicker.js / datepicker-desktop.js),
`window.SelfSufficientOfferContext` (selfsufficient.js / ss-offer.js),
`window.openDatePickerFor` (datepicker.js, v2.9.50 — the shared helper
all 7 date-picker call sites go through), `toggleModal(modal, forceOpen,
options)` with `options.backdropClose` (modals.js, v2.9.50 — one shared
backdrop handler; the guide modal keeps its own handler because
`dismissWhatsNew()` also runs a scroll fail-safe and the first-time
tutorial).

**i-Score single source of truth (v2.9.48):** `js/iscore-data.js` is the
only copy of the records. The standalone file
`~/workspace/user/files/iscore_codes_directory.html` is GENERATED from it
by `~/workspace/build_iscore_directory.py` — never hand-edited. The sync
is enforced by `~/workspace/.uitest/iscore_sync_check.py` (1,081 records
in both, 0 diffs), run in the verify script every release. v2.10.1 (user's review finding): the search highlight wraps the WHOLE WORD containing the match in both branches (Latin + Arabic) of `hl()` (iscore-directory.js) — the old matched-substring mark plus the mark's padding split words ("BANQUE" showed as "BANQU E", "بنك" as "بن ك"; the element boundary also breaks Arabic letter joining). The standalone file has no highlight and is untouched.

**Result shape — F2, Phase 7b (v2.9.51):** `AppState.schedule` is a result
object `{rows, freq, principal, periodMonths, generatedAt, version}`,
built by `createScheduleResult(rows, meta)` (app.js, just above the
`AppState` literal). `rows` is byte-identical to the old bare array of
per-installment rows; every reader goes through `.rows` (no compatibility
shim). `freq` is 1 or 3, `principal` is P, `periodMonths` is `N * freq`,
`generatedAt` is an ISO timestamp string (null when empty), `version` is
`APP_VERSION`. The empty state is `createScheduleResult([])` (all metadata
null except `version`). The metadata lets a reader prove the schedule
belongs to the current inputs — the data-level basis for the F3 staleness
work (v2.9.52, warn-only, decided 2026-12-04).

---

## 12. Beta Tabs + Floating Labels (v2.10.14-beta, beta branch only)

**Round 2 (2026-12-09, user feedback, 22 items):** the tab bar is sticky
under the header (`top: nav-height + safe-area`, `z-index: 30`) and the
pinned summary clears nav + tab bar; the beta chip lives in the header
next to the app name ("نسخة بيتا" / "beta version", one `betaBadge`); the
floating label has no background — the word moves above the box
(`top: -0.6rem`, transparent); the installment field is a static-label
display and `td2-rate` matches the date field next to it; the ES/SS
toggles are deleted — sections are always open, `moveToolCards()` anchors
on the sections, and `updateSelfSufficient` / `updateEarlySettlement`
treat tab mode as always-on; the ES date field is back (display + picker,
native `change` drives `syncEsMonthFromSchedule`, so a mid-month date
keeps its month and accrues interest); the ES/SS results panels size to
`scrollHeight` (no more 384px cap); the SS write-back stays on the SS tab
and toasts `ssWriteBackDone`, with a "View in calculator" button
(`ssGoToCalculator`) as the only tab jump; the modal scroll-lock relies on
`scrollbar-gutter: stable` alone (no manual padding); the ES/SS slots are
capped at 42rem in plain CSS because `max-w-2xl` is not in the static
Tailwind build; the client offer carries the loan rate on screen, in copy
and in print.

**Round 3 (2026-12-09, user feedback — his phone still showed the FIRST beta):** round 2 changed no `sw.js` stamp and `version.js` stayed `2.10.14-beta`, so Chrome's update check saw byte-identical `sw.js`, never installed a new worker, and kept serving the first beta's cache-first JS/CSS under the new network-first `index.html` — a mixed stale state (old `tabs.js` anchored its card move on the deleted toggles, so the ES/SS cards never moved and the tabs looked dead; old `translations.js` kept chartTitle "التوزيع"; old `app.css` kept the label background). The stamp now carries a per-build marker (`build 2026-12-09-r3`), the documented per-release mechanism in `sw.js` itself. Two defects were also real in round 2: the donut centre value is now measured against the hole (112/200 of the visual) and shrunk stepwise to fit (floor 10px) via `fitCenterValue()` in `js/chart.js`, called after every centre-value change (sweep end, non-animated render, hover set/clear) and on visual resize through a `ResizeObserver` (disconnected in `destroy()`); and below 480px the header i-Score button is icon-only and the beta chip shrinks, with tighter nav padding/gaps and a smaller logo/title, so the full app name stays visible (it had collapsed to 34px at 360px; in English at 360px the longer "Loan Calculator" + "beta version" still ellipsises to ~75px, readable — the full name + chip + four header buttons cannot fit 360px without dropping a control). The chart-title fallback in `index.html` is now the new English name.

**Round 4 (2026-12-09, user feedback — the floated label must cut the border like the APK):** round 2 removed the label background entirely, so the top border line showed through behind the floated word. The old background was `var(--input-bg)` (#1f2937 dark) — a lighter pill on the darker card, which is what looked cheap. The probe proved the input itself is transparent, so the surface behind the whole label is the card (white / gray-900 #111827, verified for all 10 float fields) — the floated-state rule now paints exactly that colour (`background: #ffffff` / dark `#111827`, `padding-inline: 0.25rem`, `border-radius: 0`), so the border is interrupted behind the label with no visible box, like the Flutter notch. The idle label (inside the box) stays transparent.

**Round 5 (2026-12-09, user feedback — the dark label background read as an obvious black square):** the round-4 flat colour was wrong — the floated label straddles TWO surfaces, the card above the border (#111827) and the field's own background below it (`var(--input-bg)`, #1f2937), so its lower half read as a dark tab on the lighter field (pixel-proved on the dark clip: card (17,24,39) above, group interior (31,41,55) below). The dark floated label is now a hard two-tone gradient, `linear-gradient(to bottom, #111827 0.6rem, var(--input-bg) 0.6rem)`, split exactly on the border line (the label's top is -0.6rem above the group edge, so 0.6rem down is the border). Pixel-verified after the fix: inside the label's padding zone the colour matches the card 6px above the border and the field 6px below it, and no border-coloured pixel passes behind the text. Light mode needs no gradient (card and field are both white).

**Round 6 (2026-12-09, user feedback — SS: "View in calculator" button cut off at the bottom; results below the form despite free desktop width):** on desktop, once SS results exist, `#tab-ss-slot` widens 42rem → 76rem and the section's inner wrapper becomes a `5fr/6fr` grid with `#self-sufficient-results` in column 2 spanning the form rows (`grid-row: 1 / span 10`), hooked on the `opacity-100` class `setPanelVisible` toggles — no JS change, and before Calculate the slot stays 42rem. The three offer actions share one desktop row (`.ss-offer-actions`, 3 columns; the button moved inside the Copy/Print grid in the markup, `mt-2` removed), so no button is ever alone below the fold; on mobile it still spans the full row under Copy/Print (the `span 2` rule is wrapped in `max-width: 1023px` so it cannot beat the desktop `auto` rule at the same specificity — that ordering bug was caught by the probe: the button rendered 387px wide on a second row). Probe (1440×900, golden SS inputs): slot 1216px, offer left of form, all three buttons y=777, "View in calculator" bottom 815px, zero scroll needed; phone 390px unchanged (stacked, results below form). ES tab untouched.

**Proposed, awaiting confirmation (2026-12-09):** optional "monthly income" + "monthly obligations" fields in the main calculator showing DBR = (installment + obligations) ÷ income vs the 50% CBE cap for unsecured loans (40% is the mortgage cap) — display only, shown only when income is filled. **Round 8 (2026-12-09, user-approved proposal):** two optional float-label fields in Advanced — `#dbr-income` (الدخل الشهري الصافي) and `#dbr-obligations` (الالتزامات الشهرية), comma-formatted like the amount field, any edit dims the shown result — and a summary row `#dbr-row` (label "نسبة عبء الدين (DBR)", value + status word, warning line when over) driven by `updateDbrRow()`, called from `updateSummaryDynamicTexts` so it refreshes on Calculate AND on language change. DBR = (this loan's monthly installment + obligations) ÷ income; the cap is 50% (CBE instructions for unsecured loans; 40% is for real-estate finance); quarterly frequency uses the monthly share (`M / 3`), not the quarterly installment the hero shows. Green (`#6ee7b7`) within the cap, red (`#fca5a5`) + warning above it; display-only — never changes the math, never blocks Calculate; the row hides when income is empty or cleared (reset + results-clear both hide it). Included in Copy (from `lastRes.dbr`) and in Print (the summary DOM clone); saved + restored with history (`dbrIncome`/`dbrObligations` in `entry.values`). 8 new translation keys (parity 481/481), 12 float fields. Probe (bank case 150,000 / 23.25% / 66m, installment 4,046.63): income 20,000 + obligations 1,000 → 25.23% green "ضمن الحد"; income 10,000 → 50.47% red "فوق الحد" + warning; income empty → row hidden; obligations empty → 40.47% green; copy carries "نسبة عبء الدين (DBR): 50.47% (فوق الحد)"; phone renders the same. **Round 9 (2026-12-09, user feedback — the 'View in calculator' button was still cut off on his phone):** updateSelfSufficient measured the results panel before filling the offer, while the CD1 hold row + first-installment buffer row were still hidden; the panel is now shown (measured) only after the offer is fully filled, so maxHeight fits and the button is never clipped. **Round 10 (2026-12-11, 19-point brief, first batch):** SS Calculate renders the offer only — the write-back into the main calculator (`writeSsSolutionToCalculator`) runs solely from the "View in calculator" button, and the offer copy/print stale warning reads the SS flag only (the loan flag fired on every fresh offer). Admin fees follow the loan type on a user switch (secured 1%, unsecured cleared + review toast; SS write-back/history/reset exempt); DBR fields + summary row are unsecured-only. The schedule open state is explicit (`dataset.open`, synchronous) — the toggle/label never read the hidden class. The covered-by-interest card refreshes live on amount/installment/rate/period input and shows before the first Calculate (dashes until an installment exists).

**Round 7 (2026-12-09, user feedback — "make the scroll split in half like the calculator"):** on desktop the SS offer column is now sticky (`top: 8rem`, just under the tab bar) while the form scrolls with the page, mirroring the calculator's pinned summary; a tall offer is capped at `calc(100vh - 9rem)` with its own pane scroll so the action buttons stay reachable. Caught by the probe: the first sticky attempt stuck relative to the section, not the viewport, because `#self-sufficient-section` carries `overflow-hidden` (a scroll container) — the offer sat at section.top + 8rem (y=371 at rest, y=40 scrolled). Fixed with `overflow: clip`, which clips exactly the same way but creates no scroll container, so the sticky offer is viewport-relative and the section's collapse still hides. Probe (1440×900, golden SS inputs): before scroll the offer sits at its natural y=264; after scrolling the page 331px it sticks at y=128, clearing the tab bar (bottom 114), while the form scrolls up; "View in calculator" stays visible.

**Tabs (`js/tabs.js`, `#app-tab-bar`):** one bar, three tabs — calculator /
early settlement / self-sufficient — repositioned by CSS: fixed bottom bar
on mobile (<1024px), sticky top bar under the header on desktop. One
`switchAppTab()` drives both sizes; the panels are `#tab-calculator`
(the untouched main flow: form → summary → donut → export → schedule →
footer, desktop two columns + pinned summary) and `#tab-es` / `#tab-ss`,
whose slots receive the ES/SS cards moved at runtime by `moveToolCards()`
(the cards live in `#input-section` in the markup; the move keeps the
HTML diff small and every module still finds them by ID). i-Score is NOT
a tab — it stays in the header as-is (user correction 2026-12-08). The
mobile hero bottom bar (`#ux-mobile-bottom-bar`) is hidden in beta; the
tabs replace it.

**Shared loan state:** the calculator tab owns the loan (`AppState`,
unchanged). The ES tab reads it through `LoanCalcApp.getState()`; with no
calculated loan it shows the existing "calculate first" message + a jump
button to the calculator tab, and its controls are dimmed. The SS tab runs
standalone; its write-back fills the main form, forces secured + advanced
on, marks the shown summary stale (input/change events on the filled
fields) and jumps to the calculator tab WITHOUT auto-calculating (the
Flutter rule). `appCalculate` calls `window.refreshEsTab()` so the ES tab
re-gates after every main calculation.

**Tab-mode guards:** the ES/SS toggle switches are hidden + checked in
the markup; their change handlers, `resetEarlySettlement` /
`resetSelfSufficient` and `setEarlySettlementState` /
`setSelfSufficientState` refuse an uncheck while `window.__betaTabsActive()`
is true — the tab IS the section, so a restored "disabled" state must not
collapse it.

**Early settlement, Flutter look (no slider):** the month control is a
stepper (− / "الشهر X من N" + date / +, long-press repeat mirroring the
ux-features timing) writing the installment date into the hidden native
input, so settlement always lands on an installment date and accrued
interest is 0. Month defaults to 12 when the term allows, else the middle
of the term. Derived values (interest saved, total paid) are summed in the
UI layer from the schedule rows — the engine still returns only
balance/fee/accrued/stamp/total, untouched.

**Floating labels (`.float-field` / `.float-label`, app.css):** pure-CSS
`:placeholder-shown` mechanism — empty + unfocused, the label sits inside
the box at the inline start (where the value is typed; the app's inputs
are start-aligned, so the label is NOT centered as in the Flutter
screenshot, whose text is centered); on focus or when filled it floats to
the top border (indigo, 11px, group background behind it); the placeholder
is transparent until focus, when "أدخل القيمة" shows. Converted: the four
main fields, admin-fees, stamp-rate, the ES fee field and the five SS
fields. Not converted: date display fields (calendar buttons + autofit),
the frequency trigger, the solve-for pills, the SS CD1 card inputs (dense
12-col grid). The target field keeps `calcPlaceholder` ("النتيجة") so
`:placeholder-shown` still tracks it; the "Calculated" badge moved inside
the floating label.

Round 11: ES/SS results panels share their desktop grid cell with an empty-state placeholder (`.results-placeholder`, desktop-only, hidden via `:has(...opacity-100)` once results exist) so the outputs column never appears/disappears; on mobile the placeholder is display:none and Calculate auto-scrolls the results into view (scroll-margin-top 5rem).

Round 12: history entries carry `kind: "loan" | "ss"`; SS entries store `ssInputs` (getSelfSufficientState) + `ssSummary` and restore via setSelfSufficientState on the SS tab; legacy entries without kind are loans. Save is tab-aware (SS tab saves the offer, elsewhere the loan) and toasts instead of silently doing nothing when nothing is calculated.
