# Loan Calculator — حاسبة القروض

Free, zero-build, fully offline loan calculator (v2.10.13). Vanilla JS,
no CDN, no analytics, no data leaves the device. English + Arabic (RTL).
Bank-verified schedules, live-formula Excel export, early-settlement tools.

Live site: https://loan-calculator-eg.github.io/

## What it does

- Solve for any one of installment, loan amount, interest rate, or
  duration, with reducing-balance math.
- Month-by-month repayment schedule, verified against a real bank case
  — 66/66 rows to the piaster (150,000 EGP at 23.25%, 66 months,
  advanced mode).
- Excel export with live formulas (PMT / ROUND / DAYS360 / EDATE via
  ExcelJS) — change an input in Excel and the sheet recalculates.
- Print reports (summary + schedule), with a conditional page break so
  a short loan prints on one page and a long one keeps page 1
  summary-only.
- Self-sufficiency tools: CD-backed (secured) loans, early settlement,
  and the client-offer card.
- i-Score directory (1,081 records) built into the app.
- PWA: installs, works offline, and checks for updates every hour and
  whenever the tab comes back to the foreground.

## Launch modes — pick one, they are not the same app

| Mode | How | What works |
| --- | --- | --- |
| Desktop, zero-dependency | `Launch App.vbs` or `launch.bat` — opens `index.html` via `file://` | Calculator, history, exports. **No** service worker, install, offline cache, or share links (`location.origin` is `"null"` on `file://`). |
| Local PWA | `launch-server.bat` (needs Python) or any static host — `http://localhost:8000` | Everything above, plus install, offline, and update checks. |
| Hosted PWA | Serve the folder over HTTPS | Full PWA. |

Do not expect PWA behaviour from the `file://` launchers — browsers
forbid service workers there. That is a browser rule, not a bug.

## Run the tests

Open `js/logic.test.html` in a browser — the logic suite
(`js/logic.test.js`, 406 assertions) runs there. The automated
harness (per-release suites plus a full verify from the packaged
zip) lives outside this repo; the release checklist below is the
short version of what it does.

## Release checklist

1. Bump `js/version.js` (`APP_VERSION`) **and** the version-stamp
   comment at the top of `sw.js` — Chrome compares `sw.js`
   byte-for-byte, so without a new stamp the update check can never
   see a new version.
2. Add the new changelog entry on top of `DEVELOPMENT.md` (and backfill
   the previous release's commit hash), stamp `STATE_MODEL.md` and
   `COMPLIANCE.md`, re-stamp the structural inventory, and sweep the
   older suites' version/changelog pins.
3. Run the full verify from the packaged zip — it must be 0 FAILs
   before release. The verify pins `TZ=UTC`: the Excel suites compare
   local-midnight dates via `toISOString()`.
4. Zip only the live app files (`git ls-files`, excluding
   `*.test.html`).

## Notes

- Pinch-zoom is locked on phones (user choice, to preserve the phone
  layout) and enabled on desktop. See the conditional viewport meta
  in `index.html` and the gated touch/gesture blockers in `js/app.js`.
- `manifest.json` `theme_color` (#4f46e5) is the brand colour for the
  install splash. The page's `<meta name="theme-color">` is dynamic
  (#f9fafb light / #020617 dark) and follows the page background —
  the difference is intentional.
- SEO: bilingual `<title>` + description, Open Graph tags, canonical
  link, JSON-LD `WebApplication`, `robots.txt`, `sitemap.xml`.
  `.nojekyll` stays so GitHub Pages serves the files as-is.
- `graphify-out/` is local agent-analysis output, not runtime code.
  It is git-ignored and stays on disk.
