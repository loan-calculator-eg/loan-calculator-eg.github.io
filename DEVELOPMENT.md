# Loan Calculator — Developer Guide & Architecture

**Version:** 2.10.14-beta  
**Last Updated:** 2026-12-08

Welcome to the **Loan Calculator** codebase. This guide serves as the architectural overview and reference manual for any developer maintaining, extending, or refactoring this project.

---

## Changelog

<!-- One terse entry per release, newest first: version + date + release
commit + 1-3 lines. Detail lives in MEMORY.md and the .uitest scripts;
this section is an index, not a second copy of the history. A release
commit cannot cite its own hash, so the newest entry's hash is added by
the next release's backfill. -->

- **v2.10.14-beta** — 2026-12-08 — BETA branch only (never published; local-testing zip): (1) bottom navigation tabs — الحاسبة / السداد المبكر / الاكتفاء الذاتي, one shared loan state; on desktop the same 3 tabs are a top bar under the header, bottom bar is mobile-only; i-Score stays in the header (user correction 2026-12-08, not a tab); the ES/SS cards move at runtime into tab slots; the mobile hero bottom bar is hidden; (2) early settlement redesigned like the Flutter APK — fee-% field, month stepper (no slider) showing "الشهر X من N" + settlement date, results hero remaining balance + interest saved (green) + total paid + total settlement + settlement fee + remaining installments; settlement lands on an installment date when the month stepper is used (accrued interest 0); round 2 (2026-12-09) restores the settlement-date field, so any in-range date can be typed or picked and then accrues interest; the ES tab shows the "calculate first" message + jump button when no loan exists; (3) floating labels on the main + ES/SS fields (label inside the box when empty, floats to the top border on focus/filled, placeholder "أدخل القيمة" on focus; start-aligned, matching the app's inputs); round 2 (2026-12-09, user feedback, 22 items): the floated label has NO background box — the word itself moves above the box; the monthly-installment field is a static-label display (no float, no caret, badge beside the label); the beta chip moved to the header next to the app name as "نسخة بيتا" / "beta version"; the tab bar sticks under the header (z-30) so it never covers the menus; the i-Score menus anchor to their buttons (start-0); the modal scroll-lock uses scrollbar-gutter only (no manual padding, no light-mode strip); the donut card is capped at 34rem and renamed "توزيع إجمالي الدفعات" / "Total payments breakdown"; section Reset buttons got a red outline; the Save/History/Reset-All toolbar moved above the tabs (visible everywhere); the ES/SS toggles are gone (the tabs ARE the sections); ES got its date field back, a 320px Calculate button, no subtitle sentence, measured (uncapped) results with label-above-value rows; the SS tab is capped at 42rem, its Calculate button is 320px, CD2 rate/date rows are aligned, and the client offer shows the loan rate and uses two-column rows (screen = print + copy, with the loan line in all three); the About beta pill is gone and the developer footer has bottom spacing. Round 3 (2026-12-09, user feedback — his phone was still showing the FIRST beta: round 2 never bumped the sw.js stamp, so Chrome never fetched a new service worker and kept serving the first beta's cache-first JS/CSS under the new network-first index.html; the stamp now carries a per-build marker so an installed beta actually updates): the donut centre value is measured and shrunk to fit the hole (the old --long step still let 12-char amounts overlap the ring); on phones under 480px the iScore header button is icon-only and the beta chip shrinks so the full app name stays visible (it collapsed to 34px at 360px); the chart-title fallback is the new English name. Round 4 (2026-12-09, user feedback — "why doesn't the label cut the border like the APK?"): the floated label now paints the card surface (white / gray-900) so the top border is interrupted behind it like the Flutter notch — round 2 had removed the background entirely, so the line showed through the word; the old background was var(--input-bg), a lighter pill on the darker card, which is what looked cheap. The probe proved the input itself is transparent, so the card colour is the right mask and no box shows; the idle label stays transparent. Parity 473/473. (4) SS write-back fills the form WITHOUT auto-calculating, marking the shown summary stale (round 2, 2026-12-09: it STAYS on the SS tab now — the jump is only via the new "View in calculator" button under the offer). No money-math change; bank case still 66/66; parity 473/473. *(hash: backfilled by the next release)*
- **v2.10.13** — 2026-12-07 — Privacy Policy + Terms of Use in the PWA (About → legal modal, EN + Fusha AR, based on the TWA policy: no data collected, fully offline, the calculator is an indicative tool, verify results with the bank); desktop summary column stays pinned (the chart + assumptions moved out of the summary column to below the grid, so the sticky column holds only the summary panel and no longer scrolls when the inputs column reaches its end — verified at 1440px: the panel moves 0px at the bottom of the inputs column, was 524px); admin-fees default removed (the field starts empty, empty = 0; no single default is right — secured is typically 1%, unsecured varies by bank — so the loan-type auto-fill ’1’/’3’ is gone). The self-sufficiency tool is unaffected: it reads its own #ss-admin-fees (default 1%) and its write-back sets the main field to the SS value (1% by default). No money-math change; bank case still 66/66; parity 459/459. *(commit `64ae1e5`)*
- **v2.10.12** — 2026-12-05 — the site move, new home loan-calculator-eg.github.io (the calculator repo was transferred out of org egypt-finance-tools into its own org loan-calculator-eg 2026-12-05 and renamed loan-calculator-eg.github.io; the old Pages URL does NOT redirect, so the live links move with it): the canonical link, og:url, og:image and JSON-LD url in index.html, the sitemap.xml loc, the robots.txt Sitemap line and the README live-site link all point at https://loan-calculator-eg.github.io/ now; the i-Score icon swap: the modal header and the feature card swap from the bank/landmark glyph to the shipped i-Score emblem (magnifier with the registry list in the lens, white on the neutral slate #1e293b tile — the same SVG as the directory file, teal circle/tile backgrounds unchanged). No app logic, print, Excel, PWA, SEO structure, or translations changed; parity 429/429. *(commit `1bdf5ca`)*
- **v2.10.11** — 2026-12-05 — the site move, new home egypt-finance-tools.github.io (org renamed loancalculator-app → egypt-finance-tools 2026-12-05; the old Pages URL does NOT redirect, so the live links move with it): the canonical link, og:url, og:image and JSON-LD url in index.html, the sitemap.xml loc, the robots.txt Sitemap line and the README live-site link all point at https://egypt-finance-tools.github.io/ now; this release also carries v2.10.10’s إكسل bidi fix to the live site. No app logic, print, Excel, PWA, SEO structure, or translations changed; parity 429/429. *(commit `ed96230`)*
- **v2.10.10** — 2026-12-05 — About: Excel → إكسل in the Arabic slogan (user-reported bidi bug 2026-12-05: the Latin word "Excel" in the middle of the RTL Arabic aboutDesc made the bidirectional algorithm display the phrases in the wrong order on GitHub — "بمعادلات حيّة" visually jumped after "وأدوات للسداد المبكر"); writing the product name in Arabic letters ("إكسل", as Microsoft does in Arabic Office) removes the bidi break entirely — no directional-control characters. No app logic, print, Excel, PWA, or SEO changed; no new keys, parity 429/429. *(commit `7a3bf5b`)*
- **v2.10.9** — 2026-12-05 — About: formal-Arabic slogan + brand contact icons (user decision 2026-12-05: the app is all formal Arabic, so the colloquial slogan had to go): aboutDesc rewritten in formal Arabic (AR "حاسبة قروض دون اتصال بالإنترنت، بالعربية والإنجليزية — جداول مطابقة لحسابات البنك، وتصدير إلى Excel بمعادلات حيّة، وأدوات للسداد المبكر.", EN "An offline loan calculator in Arabic and English — bank-verified schedules, live-formula Excel export, and early-settlement tools."); the Developer Contact row swaps the generic envelope/paper-plane icons for the Gmail (#EA4335) and Telegram (#26A5E4) brand SVGs and adds a WhatsApp (#25D366) button (https://wa.me/ayman.alsebaey7) with the same circular styling; inline SVGs only, the app stays fully offline. No app logic, print, Excel, PWA, or SEO changed; no new keys, parity 429/429. *(commit `5230b3c`)*
- **v2.10.8** — 2026-12-05 — the site move, new home loancalculator-app.github.io (user decision: the short org URL instead of accayman7.github.io/Loan-Calculator/): the canonical link, og:url, og:image and JSON-LD url in index.html, the sitemap.xml loc, the robots.txt Sitemap line and the README live-site link all point at https://loancalculator-app.github.io/ now; the old repo stays live as an archive at v2.10.7. No app logic, print, Excel, PWA, SEO structure, or translations changed; parity 429/429. *(commit `0fa4fba`)*
- **v2.10.7** — 2026-12-05 — the offline fix, before the GitHub publish (user’s report: the app hung at the splash screen with the net off, and the offline badge truncated the app name): the service worker’s network-first navigation fetch is now raced against a 2.5s timeout — on a dead network it falls back to the cached shell instead of hanging until first paint (network-first freshness is kept, not cache-first); and the offline badge moves out of the header flow to a fixed pill below the nav, so it can never squeeze the title. Proven by a real-Chrome offline probe (stall server): offline reload paints in ~3.7s and Calculate works from cache, vs the old code never committing in 20s; badge shows at 412px with the title full. No app logic, print, Excel, SEO, or translations changed; parity 429/429. *(commit `842846f`)*
- **v2.10.6** — 2026-12-05 — the app-icon fix, before the GitHub publish (user’s review finding): the calculator glyph is bigger inside the indigo tile (white body 58.6% → 68.9% of the tile) so it reads at phone home-screen size, and the small notch at the bottom of the white body in icon.png 512 is removed (the body is redrawn as a clean rounded rect); the green % display, the six buttons and the overall design are unchanged. icon-192 (downscale of the new 512), icon-maskable (54.9%, still inside the maskable safe zone) and icon.ico (rebuilt with a real 256×256 PNG — the old file’s ICO header said 256 but embedded the 512 PNG) rebuilt the same way, deterministically with PIL from the measured geometry. No app logic, print, Excel, PWA, SEO, or translations changed; parity 429/429. *(commit `cfaeeeb`)*
- **v2.10.5** — 2026-12-05 — the SEO release before the GitHub publish: bilingual <title> (Loan Calculator — حاسبة القروض) + bilingual description meta, Open Graph tags, canonical link, and a JSON-LD WebApplication block in index.html; robots.txt + sitemap.xml added at the repo root; README rewritten for v2.10.5 (was stale at v2.9.1 / 332 assertions). No visible UI strings added, no new translation keys, parity 429/429; no app logic, print, Excel, or PWA behaviour changed. The live Pages site (https://accayman7.github.io/Loan-Calculator/) still serves v2.6.9 until this version is published. *(commit `bbfeaf7`)*
- **v2.10.4** — 2026-12-05 — the user's v2.10.3 review finding, fixed as a patch: the 13rem phone bottom padding on <main> added in v2.10.3 for the back-to-top pill is removed — it pushed the schedule up and added dead scroll space, and the pill already fades to 40% when idle so overlap at max scroll is acceptable; the Tailwind pb-24 on <main> (index.html:379) still clears the bottom bar. Print was confirmed fixed by the user and is untouched; no Excel, PWA, or other behaviour changed. Parity 429/429. *(commit `88740d8`)*
- **v2.10.3** — 2026-12-04 — the user's v2.10.2 review findings, fixed as a patch: (1) print: summary + assumptions now always print together on p.1 — the cause was not height alone but the missing preflight in the print iframe (every <p>/<h3> in the summary got ~1em default margins, ~261px, plus the panel's unpinned mt-4), so printStyles now resets those margins to 0 and shrinks the vertical spacing (hero, grid gaps, divider, section + panel padding), buying ~120pt of p.1 headroom (probe: stripped-links model p.1 ends 538.4pt with the assumptions on it, all three cases); the 12-row case stays 2 pages; Ctrl+P still equals the Print button; grid pairs still side-by-side; (2) back-to-top: the v2.9.31 hide-while-summary-is-in-view rule is dropped (it confused users) — the pill now shows whenever scrolled down on a phone, fades to 40% after 2.5s idle, and the main content gets 13rem bottom padding on phones so the last schedule row scrolls clear of it; (3) PWA update detection: the app now checks for a new version every 60 minutes and whenever the tab comes back to the foreground (registration.update()), and the About modal's Check for Updates button runs the same check and reports honestly (latest version / new version available / check unavailable on file://, where there is no service worker); the old force-update flow (unregister + wipe caches + reload) is replaced. Three new translation keys (updateAvailable, updateLatest, updateUnavailable), parity 429/429. Goldens unchanged (fresh 257 cells, stale 264, format exceljs-v2102); HyperFormula 778 evaluations, 0 diffs; LibreOffice no-cache 620 cells, 0 diffs; bank case still 66/66. *(commit `e2a4b58`)*
- **v2.10.2** — 2026-12-04 — the user's v2.10.1 review findings, fixed as a patch: (1) print: the summary now pins its 2-column grid in printStyles (display/columns/gap + children + divider span + hero centering + assumptions grid) — the linked stylesheets do not participate in the real print layout, so the v2.10.1 print showed every summary item on its own full-width line (proven by a stripped-links probe: the live iframe measures display:grid with 0px columns from its 0-width viewport); the hero is centered again and the pairs sit side-by-side like the screen; the 12-row case stays 2 pages; Ctrl+P still equals the Print button; (2) Excel: the parameters block moved to HIDDEN rows at the bottom (after the footer) and the schedule title row is gone — the visible sheet is summary + schedule only, like the print/screen summary (no more "Advanced Options TRUE" showing); the schedule header follows the summary immediately; the summary cells stay the live formula inputs and formula semantics are unchanged; the F3 stale marker still goes last, after the hidden parameters. Goldens recaptured (fresh 257 cells, stale 264, format exceljs-v2102, hiddenRows recorded); HyperFormula 778 evaluations, 0 diffs; LibreOffice no-cache 620 cells, 0 diffs; bank case still 66/66. *(commit `934eecf`)*
- **v2.10.1** — 2026-12-04 — the user's v2.10.0 review findings, fixed as a patch: (1) i-Score search highlight now wraps the WHOLE WORD containing the match (Latin + Arabic) instead of the matched substring, so "BANQUE" no longer shows as "BANQU E" and "بنك" no longer splits (the mark's padding + element boundary broke Arabic letter joining); (2) the final-installment info icon is removed from the inline sentence (label + ": " + value only; the rounding note below, copySummary and screen-only/print-removal are unchanged; the icon orphaned finalInstExplain + finalInstInfoLabel, so parity is 426/426); (3) print: compaction in printStyles + an explicit 14px pin for the assumptions-panel header SVG — the AR advanced 66-row case now prints summary-alone on p.1 in every environment (the giant icon was the SVG losing its Tailwind size in the print iframe, proven by a no-Tailwind probe: 718px); the 12-row case stays 2 pages (conditional break unchanged); Ctrl+P still equals the Print button; (4) Excel duplication: the summary rows ARE the formula inputs now — no separate inputs block duplicating amount/rate/period/booking-date as =refs, the parameters block holds only what is not in the summary (frequency, first date, advanced, stub days, stamp/admin rates), version + calculation date moved to a footer row; the admin-fees summary label now carries the rate ("Admin Fees (3%)") with an amount value. Goldens recaptured (fresh 264 cells, stale 271); HyperFormula 778 evaluations, 0 diffs; LibreOffice no-cache 620 cells, 0 diffs; bank case still 66/66. *(commit `307f23f`)*
- **v2.10.0** — 2026-12-04 — Excel export reworked to a live formula-driven sheet with ExcelJS (user-decided "معادلات + ExcelJS", minor bump). 6 new excel* keys (parity 428/428). SheetJS CE is gone — it silently dropped ALL cell styles on write, even with cellStyles:true, which is why the export opened plain; ExcelJS 4.4.0 vendored at the repo root (exceljs.min.js, 947,702 bytes), lazy-loaded like the old loader (loadExcelJS, cached promise). Every schedule money cell is now a formula with the app's exact value as the cached result: installment ROUND(PMT(...),2), interest ROUND(opening*R*freq/12,2) (row 1 advanced: ROUND(P*R*stubDays/360,2), stubDays from an exact days360() replica in helper cells), principal MIN(M-interest, opening) (last row = opening), dates EDATE (row 1: IF(advanced, m1, IF(freq=3, 5th-of-4th-month, EDATE(booking,1)))). DAYS360 was REJECTED (15/18 vs the app's days360(); LibreOffice agrees with the app); EDATE kept (13/14 — the 1 failure is HyperFormula 2.6's own leap-Feb bug) and PMT kept (9/9). Summary totals are SUMs; final installment / end date are refs to the last row. Stamps stay app-computed VALUES (the quarterly rule does not map cleanly to per-cell formulas). Added the missing rows (final installment, end date, frequency, loan type, version + calculation date); restrained brand-indigo styling, freeze panes, autoFilter, print setup, RTL view for AR; the F3 stale marker is now actually styled (bold on amber). Verified on the FILE: HyperFormula evaluated every formula vs the app's values — 797 evaluations, 6 cases, 0 diffs — plus a LibreOffice no-cache cross-check (633 cells, 0 diffs); the real bank case verifies 66/66 rows to the piaster (first 7,146.63, stub interest exactly 6,006.25). `fca0f1e`
- **v2.9.60** — 2026-12-04 — print unification + final-installment note (user-directed): (a) the final-installment note is now screen-only — removed from both print paths (marginal info for the user, not the client); on screen it is now one inline sentence (label + value in the same line, small note style) instead of a split label/value row, because it is a note, not a summary item, and the split row broke the stacked label-above-value rule; (b) Ctrl/Cmd+P now runs the exact Print-button flow (the iframe clone) via a keydown interceptor, so both entry points produce one identical document — same curated sections, footer, conditional break and stale marker; the @media print block stays as the fallback for menu-initiated prints; (c) the native fallback now also shows the schedule when it is closed on screen (the Print button already forced the clone visible; the native path only removed max-height/overflow, so it printed no schedule at all). No money-math change, no new keys (parity 422/422). `0970fec`.
- **v2.9.59** — 2026-12-04 — summary + schedule presentation (user-reported from his printed screenshots): (a) the final-installment disclosure is now a small footnote line — its value was hero-sized (text-lg bold) like a main summary element although it is marginal info (a few piastres of rounding); now text-xs semibold, same size as its label; (b) schedule table alignment fixed — money numbers + their headers now align RIGHT in both languages, on screen and in both print paths; the old rule was text-align: end, which flips with direction and left-aligned the numbers in Arabic, so decimal points did not line up and headers sat apart from their columns (measured on the v2.9.58 AR print: numbers all started at the same x, decimals ragged; dates were already right via dir="ltr"). The No. column stays centred; the date column stays right. No money-math change, no new keys (parity 422/422). `5522ead`.
- **v2.9.58** — 2026-12-04 — print fixes (from the print-review verdict, user-approved 2026-12-04): (a) grey canvas fixed — the grey was the app CSS (`html` background #f9fafb, print only reset `body` to white), now `html { background-color: #ffffff !important; }` in both the iframe printStyles and the app.css @media print block; (b) schedule page break is now CONDITIONAL — 12-row (short) reports print summary + schedule on one A4 page, while long schedules keep the break so page 1 stays summary-only for printing the summary alone (the deliberate workflow); (c) print numbers are end-aligned (only the No. column stays centred); (d) Ctrl+P path fixed — dead `#toast` hide rule corrected to `#message-box`, fixed nav + export action buttons + chart + first-run tooltip hidden in print, light ink forced for summary + schedule + assumptions in dark mode; (e) latent charset defect fixed (`meta.charset =` becomes `setAttribute("charset", "UTF-8")`). No money-math change, no new keys (parity 422/422). `996631e`.
- **v2.9.57** — 2026-12-04 — ux-modern.css dead-rule audit: deleted 13 rules proven dead by repo-wide search (no markup, no JS, no dynamic construction references them) — the whole FEATURE 6 segmented-workflow section (`.ux-workflow-tabs` / `.ux-workflow-tab` + dark/hover/active variants + `html[data-ux-nav="true"] .ux-segmented-hidden`), both `.iscore-note-muted` rules (light + dark), and the app.css `#lang-en` / `#lang-ar` rule (known-dead since v2.9.54); no live rule touched — `.tutorial-tooltip` stays (app.js still creates it on first run) and the blur-2xl guard stays (index.html still has the blob divs it hides). No money-math change, no new keys (parity 422/422). `86981ae`.
- **v2.9.56** — 2026-12-04 — Donut-chart centre shows the total payment amount by default (user decision 2026-12-04 "الإجمالي في النص"): the centre label is the existing `totalSumLabel` ("Total Payment" / "إجمالي الدفعات") and the value is the formatted total (P + I); hovering a slice shows that slice's amount big with its % small underneath, and the animation counts an amount (0 → total) instead of a percentage; the legend is unchanged and the donut slice colours stay #3b82f6 / #ef4444 (data-series colours, not tokens). A length-aware size class keeps 10+ char amounts inside the ~83px hole at the 148px mobile size. No money-math change, no new keys (parity 422/422). `a17ab0a`.
- **v2.9.55** — 2026-12-04 — SS client-offer card reworked on screen into the copy's own 3 sections (user-approved 2026-12-04): [1] Investment Plan, [2] Monthly Position, [3] Your Profit at Term End — Net Benefit is the card hero (largest number) and Monthly Surplus the section hero; Term (36 mo) and Total Funds at Term added to the card; Net Remaining (3-piastre rounding residual) and CD Interest Before 1st Inst. (intermediate calc) dropped from the card; Total Stamp Cost moved from the monthly group into the costs area with Admin Fees; uniform text colour (blue hold row dropped, lock icon kept). No money-math change; copy/print output unchanged (SS goldens byte-identical). 3 new card-title keys (parity 422/422). `ddfb673`.
- **v2.9.54** — 2026-12-04 — `--primary-color` unified on brand indigo (user decision 2026-12-04 "وحّد على النيلي", after a real screenshot comparison from the frozen v2.9.52 zip): light `#2563eb` → `#4f46e5`, dark `#3b82f6` → `#818cf8` (indigo-400; indigo-600 itself is too dark on dark backgrounds); every hardcoded primary site moves too (Calculate/save button, active Solve-for pill, checked M3 switches, tenor chips, focus outlines, toast, selection, active-target tints) plus the primary-derived tints (blue-300/700/800/50/100/400 → indigo equivalents); the info toast keeps `#4f46e5` in BOTH themes — its rule is shared light+dark and white text on indigo-400 would be ~3.0:1, while on indigo-600 it is 6.29:1. Contrast improves in both themes (light 6.29 vs 5.17, dark 6.76 vs 5.48). Chart donut colours deliberately unchanged (data-series colour, not a token). No logic/layout change, no new keys (parity 419/419). `a481e40`.
- **v2.9.53** — 2026-12-04 — SS-stale signal (warn-only, user-approved 2026-12-04 "اعمل اشارة ال ss"): closes the v2.9.52 known limit — a second flag `AppState.ssStale` covers the SS inputs, set by `markSsResultStale()` from SS input listeners that do not recalculate live (CD amount/redemption/rate, TD2 rate, SS loan rate/period/fees/stamp, booking + CD2 dates, add/remove CD), cleared on SS recalculation / reset; the SS results dim + an SS banner (same `staleResult` text) appears, and the SS offer copy/print warn when EITHER flag is stale (same `staleExportWarning` marker). No new translation keys (parity stays 419/419). `ffd4b01`.
- **v2.9.52** — 2026-12-04 — F3 staleness gating (warn-only, user-decided 2026-12-04 "تحذير بس"): `AppState.isStale` finally has readers — export/copy/print show an amber warning toast instead of the success toast when stale (new `staleExportWarning` key, new `.toast-warning` class + `showToast` type 'warning'; export still proceeds, never blocked) and the exported file itself carries a stale marker (.xlsx marker row appended at the end — fresh golden 143 cells untouched; print note at the top; marker line in copied summary / SS offer text; SS offer copy/print warn through `LoanCalcApp.getState()`). Summary stale state (dim + banner, since v2.9.9) verified and pinned, not rebuilt. Parity 419/419. `3f135d0`.
- **v2.9.51** — 2026-12-04 — `e8cbe2f` — #8 Phase 7b (F2 schedule shape + LoanCalc deletion): `AppState.schedule` is now a result object `{rows, freq, principal, periodMonths, generatedAt, version}` built by `createScheduleResult` (rows byte-identical to the old bare array; every reader goes through `.rows`); the dead `window.LoanCalc` facade is DELETED (zero callers, user-approved 2026-12-04) — `window.LoanCalcApp` stays as the state seam.
- **v2.9.50** — 2026-12-04 — `e4573cc` — #8 Phase 8 (leftovers + dedup + docs refresh): F9 toast colours class-only (new `.toast-info` rule, inline styles deleted); F4 `setActiveKey` is the only solve-for radio writer; F6 date validity moved to `AppState.dateValid`; bank icon / M3 switch thumbs / modal shells deduped to single templates; `toggleModal` gains `backdropClose`; `openDatePickerFor` shared helper (7 call sites); STATE_MODEL + COMPLIANCE fully refreshed.
- **v2.9.49** — 2026-12-04 — `d4941db` — #8 Phase 7a (F5 + F20 only; F3 staleness gating deferred): F5 exact frequency conversion — quarterly→monthly now restores the saved exact months even when the quarters were edited meanwhile (10 months → 3 quarters, edited to 4, used to come back as 12, now comes back as 10); F20 iteration cap for the `solveTdLoan` td2 scan (`MAX_TD2_ITERATIONS = 120000` in `js/logic.js`, proven unreachable: absolute max 100,000 from the 100M collateral cap ÷ 1000 step).
- **v2.9.48** — 2026-12-04 — `c3bc917` — #8 Phase 6: i-Score single source of truth - records moved to `js/iscore-data.js` (iscore-directory.js 1,920 → 838 lines); standalone file now generated by `~/workspace/build_iscore_directory.py` (regeneration diff empty).
- **v2.9.47** — 2026-12-04 — `ebc25ae` — #8 Phase 5: SS offer copy/HTML/print block split into `js/ss-offer.js` (selfsufficient.js 1,947 → 1,434 lines).
- **v2.9.46** — 2026-12-04 — `0d13e2d` — #8 Phase 4: desktop calendar split into `js/datepicker-desktop.js` (datepicker.js 2,013 → 1,446 lines).
- **v2.9.45** — 2026-12-04 — `4064a82` — #8 Phase 3b: loan-type/frequency machine split into `js/loan-type.js` (app.js 2,515 → 2,081 lines).
- **v2.9.44** — 2026-12-03 — `73cffab` — App Guide content pass: i-Score directory + History cards added; Advanced-mode and PWA-install notes.
- **v2.9.43** — 2026-12-03 — `d69b2fe` — Date-picker weekday headers now carry ال (الأحد…السبت); Changelog section started in this file.
- **v2.9.42** — 2026-12-03 — `a647d84` — #8 Phase 3a: app.js menus split into `js/menus.js`.
- **v2.9.41** — 2026-12-03 — `43ff428` — i-Score nav chip (magnifier + 'iScore', neutral) + dark list-background fix.
- **v2.9.40** — 2026-12-03 — `229117a` — #8 Phase 2: one seam per service; 5 duplicate window.* sites deleted.
- **v2.9.39** — 2026-12-03 — `880a439` — #8 Phase 1: deleted 374 redundant typeof guards.
- **v2.9.38** — 2026-12-03 — `db70adf` — #8 Phase 0: pinned the inventory; no shipped-code change.

## 1. High-Level Architecture

- **Zero-Build Vanilla Architecture:** The app has **NO build step** (no Webpack, Vite, Node.js, or bundlers). Everything runs directly in the browser.
- **Offline & Desktop Compatibility:** The app can be launched as a standalone Progressive Web App (PWA) via browser, or locally as a Windows desktop utility using `Launch App.vbs` or `launch.bat` (`start "" "%~dp0index.html"`).
- **CRITICAL CONSTRAINT — No ES Modules:** Because the app is frequently launched via the `file://` protocol from the desktop, modern browser CORS policies block ES Module scripts (`<script type="module">` or `import/export`). All scripts are standard classic scripts (`<script src="...">`) evaluated in global window scope in explicit order.
- **Single Source of Truth for State:** Main application state lives in `AppState` inside `js/app.js` and is passed by reference to specialized modules.

---

## 2. Directory Structure & File Responsibilities

```text
Loan-Calculator/
├── index.html              # Main application markup, layout, and modal structures
├── app.css                 # Custom styles, transitions, print media queries, themes
├── tailwind.css            # Pre-compiled static Tailwind CSS utility classes
├── sw.js                   # Service Worker for offline PWA asset caching
├── exceljs.min.js          # ExcelJS 4.4.0 (lazy-loaded on export demand; full styling + formulas)
├── launch.bat              # Batch launcher for local desktop execution
├── Launch App.vbs          # Silent VBScript launcher without cmd window
├── DEVELOPMENT.md          # Architecture & developer onboarding guide (this file)
├── STATE_MODEL.md          # Formal documentation of application state & transitions
├── COMPLIANCE.md           # Banking regulation & mathematical compliance notes
└── js/
    ├── translations.js     # Centralized localization strings (EN & AR) + t(lang, key) — loads synchronously in <head>
    ├── version.js          # Single source of truth for APP_VERSION
    ├── date-utils.js       # Shared date helpers (one date module, F12)
    ├── logic.js            # Pure financial math (annuity, reducing balance, stamp tax)
    ├── modals.js           # Modal open/close, ScrollLock, toggleModal (+ backdropClose, v2.9.50)
    ├── chart.js            # ChartEngine (amortization chart)
    ├── formatters.js       # Number/date formatting + input validation helpers
    ├── ui.js               # UI helpers, animations, toast banners, themes
    ├── tooltip.js          # AppTooltip (info tooltips)
    ├── dateinput.js        # Masked 3-box date input handler (DD/MM/YYYY)
    ├── datepicker.js       # Native interactive calendar picker modal (RTL & a11y); openDatePickerFor shared helper (v2.9.50)
    ├── datepicker-desktop.js # Desktop calendar shell (Phase 4, v2.9.46)
    ├── collaterals.js      # Multi-collateral cards, CD rows, cashflow warnings
    ├── earlysettlement.js  # Early settlement calculations, accrued interest & fees
    ├── selfsufficient.js   # Self-Sufficient mode (CD interest funding new loan/CD)
    ├── ss-offer.js         # SS client offer copy/HTML/print (Phase 5, v2.9.47)
    ├── history.js          # LocalStorage persistence, history modal & calculation restore
    ├── export.js           # Print report generation (hidden iframe) & Excel (.xlsx) export
    ├── iscore-data.js      # The 1,081 i-Score records, single source of truth (Phase 6, v2.9.48)
    ├── iscore-directory.js # i-Score directory modal (records via iscore-data.js)
    ├── pwa-install.js      # PWA install prompt / update banner
    ├── menus.js            # Theme & language menus (Phase 3a, v2.9.42)
    ├── loan-type.js        # Loan-type / frequency machine (Phase 3b, v2.9.45)
    ├── app.js              # Application orchestrator, event wiring & calculation dispatch
    ├── ux-features.js      # Mobile bottom bar, back-to-top, UXManager
    ├── logic.test.html     # Browser-based test suite for financial math calculations
    ├── logic.test.js       # Mathematical test cases and assertions (406)
    └── ui.test.html        # Browser-based test suite for UI components & number rules
```

---

## 3. Script Loading Sequence (`index.html`)

`js/translations.js` loads synchronously in `<head>` (everything else
needs `t()` at parse time, including the inline tenor-chip script). All
other scripts load with `defer` and execute in this order:

1. `js/translations.js` — Provides global `txt` dictionary and `t(lang, key)` localization function.
2. `js/version.js` — Defines `self.APP_VERSION` for cache and UI.
3. `js/date-utils.js` — Shared date helpers (one date module, F12).
4. `js/logic.js` — Pure financial calculation functions (`calculateLoan`, `calculateAmortizationSchedule`, `fmt`, etc.).
5. `js/modals.js` — Modal open/close, ScrollLock, `toggleModal`.
6. `js/chart.js` — ChartEngine.
7. `js/formatters.js` — Formatting + input validation helpers.
8. `js/ui.js` — UI state tools, toast banners, theme switching, `ScrollLock` helpers.
9. `js/tooltip.js` — AppTooltip.
10. `js/dateinput.js` — Custom segmented date input logic.
11. `js/datepicker.js` — Pop-up calendar picker widget; `js/datepicker-desktop.js` (Phase 4, v2.9.46) holds the desktop calendar shell.
12. `js/collaterals.js` — Multi-collateral cards, CD rows, cashflow warnings & self-covering loan amount.
13. `js/earlysettlement.js` — Module for loan payoff & accrued interest calculations.
14. `js/selfsufficient.js` — Module for Certificate of Deposit (CD) investment optimization; `js/ss-offer.js` (Phase 5, v2.9.47) holds the client offer copy/HTML/print block.
15. `js/history.js` — LocalStorage persistence, history modal rendering & calculation restore.
16. `js/export.js` — Module for Excel generation and print report rendering.
17. `js/iscore-data.js` — The 1,081 i-Score records (Phase 6, v2.9.48); `js/iscore-directory.js` renders the directory modal from them.
18. `js/pwa-install.js` — PWA install prompt / update banner.
19. `js/menus.js` — Theme & language menus: dropdown open/close, keyboard navigation, theme/language switching (moved from `app.js`, Phase 3a).
20. `js/loan-type.js` — Loan-type / frequency state machine: `setLoanType`, `setFrequency`, `_updateFreqLabels`, `_freqState` (moved from `app.js`, Phase 3b).
21. `js/app.js` — Core application bootstrap: initializes state, connects listeners, bridges modules.
22. `js/ux-features.js` — Mobile bottom bar, back-to-top, UXManager (loads last).


## 4. Key Architectural Patterns

### 4.1 Localization (`t(lang, key)`)
- All strings are declared in `js/translations.js` under `txt.en` and `txt.ar`.
- Always fetch strings via `t(lang, key)`. It provides automatic fallback to English, and ultimately to the key itself if missing.
- **Western Latin Numerals Policy:** By design and banking requirements, digits must ALWAYS display as Western Arabic numerals `0-9` (never Eastern Arabic `٠-٩`), even in Arabic locale. Always use `fmt()` or `Intl.NumberFormat('ar-EG-u-nu-latn')`.

### 4.2 Module Bridging (`initModule`)
Feature modules (`selfsufficient.js`, `earlysettlement.js`, `export.js`) are decoupled from `app.js` using initialization hooks called from `app.js`:
```javascript
// Example in js/app.js (v2.9.39: cross-file calls are direct — the fixed
// defer load order guarantees the callee exists; the old typeof guard
// is gone, so a failed script load fails loudly instead of silently):
initExport(AppState, dateInputs);
```
This keeps internal logic isolated while enabling clean access to the reactive `AppState` and inputs.

### 4.3 Service Worker & Cache Invalidation
- When any script, CSS, or markup file is added or modified:
  1. Add the path to `PRE_CACHE` array in `sw.js`.
  2. Bump `APP_VERSION` in `js/version.js` (e.g., `2.5.8` → `2.5.9`).
  3. When users load the app, the Service Worker detects the version difference and triggers the in-app update banner.

### 4.4 Modal & Accordion Animations
- CSS transitions on `max-height` require explicit pixel heights for smooth animations.
- When opening an accordion: set `maxHeight = element.scrollHeight + 'px'`. Once transitioned, set `maxHeight = 'none'`.
- When closing an accordion: **never** animate from `'none'`. First set `element.style.maxHeight = element.scrollHeight + 'px'`, force reflow (`void element.offsetHeight`), then set `maxHeight = '0px'`.

### 4.5 Developer Facade (`window.LoanCalc`) — DELETED in v2.9.51
The `window.LoanCalc` debug facade (`Object.freeze({getState, getCollaterals, calculate, logic, ui, diagnostics})`) was deleted in v2.9.51 (Phase 7b). It had zero callers in shipped code and the user approved the deletion on 2026-12-04. What replaces it:
- State snapshot: `window.LoanCalcApp.getState()` (the live seam, see §4.7).
- Core calculators: the `window.*` seams in §4.7 (`appCalculate`, `calculateHoldAmount`, …).
- Version: `window.APP_VERSION` (`js/version.js`).
Do not re-add a facade without a caller; the seam contract forbids dead exposures.

### 4.6 RTL/LTR Architecture & `!important` Policy
- **Date Inputs Mirroring:** Date inputs (`DD/MM/YYYY`) must maintain Latin character sequence (`direction: ltr`) even when Arabic locale (`dir="rtl"`) is active, but calendar picker icons must mirror to the opposite edge. Specific overrides in `app.css` intentionally use `!important` to supersede Tailwind's physical utility classes (`pr-10`, `left-0`, etc.). **Do not remove these overrides without thoroughly checking Arabic RTL layout.**
- **Writing New Styles:** Always prefer **CSS Logical Properties** (`padding-inline-start`, `margin-inline-end`, `inset-inline-start`) instead of physical directions (`padding-left`, `margin-right`, `left`). This ensures components automatically mirror for RTL without requiring `!important` overrides.
- **Print Styles:** Rules in `js/export.js` and `app.css` under `@media print` legitimately use `!important` to force browser print engines to produce clean, high-contrast, black-and-white documents without background interference.

### 4.7 Cross-file seam (`window.*` exposures)

All scripts are classic scripts in explicit `defer` order (no ES modules —
`file://` CORS blocks them), so cross-file calls go through `window.*`
properties or bare globals. Since v2.9.40 (Phase 2 of the #8 structural
refactor) the seam contract is: **one canonical assignment per `window.*`
name, all assignments in one exposures block at the end of each file's
IIFE** (`ui.js` has no single IIFE — its block is at the end of the file).
The contract lives in `~/workspace/.uitest/structural-8-seam.md` (90 sites,
89 unique names) and is enforced by `v2940_test.js`. Phase 3a (v2.9.42) added `window.MenuManager` (js/menus.js) and `window.LoanCalcApp` (app.js end block: `getState` / `setLang` / `updateThemeMenuState` / `updateLangMenuState`), which the menus module uses to reach AppState. Phase 3b (v2.9.45) added `window.LoanTypeManager` (js/loan-type.js: `setLoanType` / `setFrequency` / `setupFrequencyListeners` / `setupLoanTypeListeners`) and extended `window.LoanCalcApp` with `getFormInputs` / `getDateInputs` / `getCoreKeys` / `validateInput` / `coreInputsFilled` / `appCalculate` / `updateSummaryHero`; `window.setLoanType` moved to loan-type.js with its function. Phase 4 (v2.9.46) added `window.DatePickerDesktop` (js/datepicker-desktop.js: `open`) and `window.DatePickerDesktopContext` (datepicker.js end block: GridController by reference, the shared helpers by name, and the shared mutable picker state via `state` accessors); the desktop shell reaches datepicker.js state only through that context. Phase 5 (v2.9.47) added `window.SelfSufficientOfferContext` (selfsufficient.js end block: `getLastSolution` / `getLastInputs` accessors over the live `_ssLastSolution` / `_ssLastInputs` bindings + `getLang` by reference) and moved `window.copySelfSufficientOffer` / `window.generateSelfSufficientHtml` / `window.printSelfSufficientOffer` to js/ss-offer.js with their functions; the offer reads live SS state only through that context, and `SelfSufficientManager.copyOffer` / `printOffer` are lazy wrappers over the moved `window.*` functions. Phase 6 (v2.9.48) moved the i-Score records array out of `js/iscore-directory.js` into new top-level `js/iscore-data.js` (`const IScoreRecords` + `window.IScoreRecords = IScoreRecords;` at the end of the file); `iscore-directory.js` keeps a one-line alias (`const records = window.IScoreRecords;`) so every internal reference works unchanged, and the standalone file `~/workspace/user/files/iscore_codes_directory.html` is now GENERATED from that data by `~/workspace/build_iscore_directory.py` - never hand-edited; the sync is enforced by `~/workspace/.uitest/iscore_sync_check.py` (1,081 records, 0 diffs). Phase 8 (v2.9.50) added `window.openDatePickerFor` (datepicker.js — the shared helper all 7 date-picker call sites go through), extended `window.LoanCalcApp` with `setDateValid` / `getDateValid` (the date-validity seam for `AppState.dateValid`, F6), and extended `toggleModal` with an `options.backdropClose` flag (one shared backdrop handler in modals.js; the guide modal keeps its own handler because `dismissWhatsNew()` also runs a scroll fail-safe and the first-time tutorial). Phase 7b (v2.9.51) changed `AppState.schedule` from a bare array to a result object `{rows, freq, principal, periodMonths, generatedAt, version}` built by `createScheduleResult` (app.js, just above the `AppState` literal; every reader goes through `.rows`), and DELETED the dead `window.LoanCalc` facade (zero callers, user-approved 2026-12-04) — window.* is now 90 sites / 89 unique names. F3 (v2.9.52, warn-only) wired the first readers to `AppState.isStale` through the existing seams — export.js reads it off the live `_exportAppState` reference, ss-offer.js through `window.LoanCalcApp.getState()` — no new seam was needed; the stale warning uses a new amber `.toast-warning` class (`showToast` type `'warning'`). SS-stale (v2.9.53, user-approved 2026-12-04) added a second flag `AppState.ssStale` in the same AppState, with `markSsResultStale` / `clearSsResultStale` exposed on `window.LoanCalcApp` (selfsufficient.js marks it from SS input listeners that do not recalculate live, guarded on a live SS solution, and clears it on recalculation / reset; ss-offer.js reads it through `getState()` and warns when either flag is stale).

Rules: do not add a second assignment of a name; do not add a `typeof`
guard around a seam call (a missing exposure must throw loudly, not
silently degrade — that is what the v2.9.32 bottom-bar bug taught us);
expose a new cross-file service by adding one line to the file's end
block and recording it in the seam contract.

Documented exceptions: `window.t` is assigned twice on purpose
(`translations.js` + the `ui.js:13` fallback inside the one load-bearing
guard); `window.getScrollbarWidth` / `window.isTouchOrMobile` stay inside
the `ScrollLock` IIFE in `modals.js` because the functions are not visible
at the file's end block; `window.LoanCalc` (§4.5) was DELETED in v2.9.51 (Phase 7b, user-approved
2026-12-04); do not re-add it without a caller.

---

## 5. Testing & Verification

The project includes built-in browser-based test harnesses:
- **`js/logic.test.html`**: Validates loan calculation accuracy, day counts (30/360), reducing balance amortization, quarterly stamp taxes, and rounding rules against expected bank benchmark figures.
- **`js/ui.test.html`**: Validates UI component behaviors, Western numeral formatting, scroll locking, chart rendering, and XSS sanitization.

To run tests:
Simply double-click or open `js/logic.test.html` and `js/ui.test.html` in any modern web browser.

The maintained verification path is the jsdom suites in `~/workspace/.uitest/`
(`run_tests.js` for the logic suite — 406 assertions — plus `smoke.js`,
`solvefor_test.js` and `v2910_test.js` … `v2950_test.js`), run against the
served app with `NODE_PATH=~/workspace/.uitest/node_modules`. Every release
is re-verified from the packaged zip before delivery (logic 406/406, all UI
suites 0 FAILs); see `verify_vNNNN.sh` in the same directory.

