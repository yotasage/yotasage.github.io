# Page checks: which still worked on 2026-12-23

On 2026-11-21 most pages were redesigned (tabs, the shared header, the design system's colours and fonts), and on
2026-11-25 their texts were moved into `lib/ui/i18n/`. No tool's page check (`npm run ui`) runs in CI, and for a month
nobody ran these. This is the audit of five tools' page checks, what was repaired, and what is left. Not in it: the EM
simulation (its own step), the plotter, FFT and serial monitor (run the same day), the INL & DNL analyser, Instrument
control and the Python playground.

## The audit, before any repair

One production build, `next start` on port 3021, each script once. "Stopped" means the script ended before its last
row; the last column is the rows it checks when it runs to its end (from the runs after the repair).

| Tool | Script | Passed | Failed | Ran to the end? | Rows at its end |
| --- | --- | ---: | ---: | --- | ---: |
| Smith chart | `size.mjs` | 0 | 2 | yes | 2 |
| | `ui-grid.mjs` | 21,119 | 23 | yes | 21,142 |
| | `ui-chart.mjs` | 307 | 2 | yes | 309 |
| | `ui-strip.mjs` | 347 | 0 | yes | 347 |
| | `ui-path.mjs` | 1,112 | 2 | yes | 1,114 |
| | `ui-drag.mjs` | 143 | 2 | yes | 145 |
| | `ui-trace.mjs` | 33 | 1 | stopped (Sweep tab) | 62 |
| | `ui-plot.mjs` | 94 | 2 | yes | 96 |
| | `ui-report.mjs` | 85 | 29 | yes | 114 |
| | `ui-export.mjs` | 0 | 1 | stopped at its first wait | 220 |
| | `ui-files.mjs` | 0 | 1 | stopped at its first wait | 65 |
| | `ui-edit.mjs` | 3,732 | 3 | yes | 3,735 |
| | `ui-theory.mjs` | 0 | 1 | stopped at its first wait | 7,997 |
| | `ui-why.mjs` | 0 | 1 | stopped at its first wait | 1,124 |
| | `ui-solve.mjs` (with `-chart`, `-suggest`) | 0 | 1 | stopped at its first wait | 587 |
| | `ui-math.mjs` | 1,159 | 117 | stopped | 1,990 |
| | `ui-math-link.mjs` | 0 | 1 | stopped | 2,776 |
| | `ui-derive.mjs` | 33,757 | 1 | stopped | 38,893 |
| | `ui-explain.mjs` | 77 | 0 | yes | 77 |
| | `ui-learn.mjs` | 1 | 1 | stopped | 197 |
| | `ui-challenge.mjs` | 1 | 1 | stopped | 344 |
| | `ui-a11y.mjs` | 0 | – | stopped before its first row (a thrown error) | 445 |
| | `ui-browsers.mjs` | 15 | 1 | stopped in the first of three browsers | 377 |
| Resistor lookup | `ui.mjs` (with `ui-combos`, `ui-design`, `ui-theory`) | – | – | stopped in the Design part (a thrown error, no count) | 193 |
| QR code reader | `ui.mjs` | – | – | stopped at the example (a thrown error, no count) | 32 |
| PDF tools | `ui.mjs` (with `ui-p4`) | 35 | 4 | yes | 39 |
| Smart calculator | `ui.mjs` | 7 | 0 | yes | 7 |

2 of the Smith chart's 22 scripts passed. **No script ended early with exit code 0**: every early stop was a failure
by its exit code, and `ui.mjs` listed it. What was missing was anyone running them. The calculator's `ui.mjs` is not
a page check in the sense of [guide.md](guide.md): it fetches the two pages' HTML from a running server and looks
for words in it (no browser, no playwright-core, nothing pressed). Its harness has no page check of the kind the
others have; its engine checks are `npm run check`.

## Why each row failed

**Stale check** (the page changed on purpose; the script was changed, never the page):

- Smith chart, tabs (0e12806e): a part that is not the open tab is `hidden`, so every press on it timed out. One
  helper, `scripts/harness/smith/tabs.mjs`, knows the tabs (see the Smith chart's
  [module map](../smith-chart/modules-harness.md)); scripts open a part with it, as a visitor does, by mouse, finger or
  keys. The old section nav of the bar is the header's workspace tabs; the toolbar's Export link is a button that
  opens the Export tab; the first Tab stop is the header's skip link.
- Smith chart, Resistor lookup, texts in Node: the page's words are registered by the page since the translation, so a
  script that builds the page's sentences in Node got the keys (`sm.bt.atFreq`, `res.to`). The scripts import
  `lib/ui/i18nRegister/<tool>.ts`.
- Smith chart, reworded on purpose: "part 1 (Series C)" for "part 1’s C"; "Length" and "θ at f0" in the report; the
  home page's card (category "RF & Microwave", new text, 15 px icon); every fraction drawn at full size (`\dfrac`,
  the site's maths format): `ui-math.mjs` and `ui-derive.mjs` put the TeX they expect through the same function.
- Smith chart, colours: `ui-a11y.mjs` read hex values from `Smith.module.css`; they are `var(--ds-…)` now. It reads
  the resolved tokens from the page, in the light, dark and (new) high-contrast themes.
- Smith chart, Export preview: on a desktop it sits in the 331 px inspector column, so "Fit to screen" is in force for
  every size; the true-size row unticks it first, and a new row checks the fitted frame.
- Smith chart, phones: at 320 px the chart is 272 px wide and only the trace's first points are clear of the arcs; the
  two rows that tap the trace look for a free point from the band's start. Tabs of a tab list that scrolls inside
  itself may lie past the screen's edge.
- QR code reader: "Try an example" is the Examples workspace now (1cdd2966, 1fce1ccc); the home page also lists the
  tools opened lately, so the card is looked for among the cards (the Smith chart's script too).
- PDF tools, row 29: the sign tool's hint reads 'Click on the page to place "…"' since 6c89b70d.

**Page fault, fixed** (a visitor met it; each was seen failing, then passing):

| Fault | Since | Fix |
| --- | --- | --- |
| 28 PDF tools showed the text "{count} pages" instead of the number of pages (30 places passed `n` to a text that wanted `count`); rows 6, 11, 14 | d76046f4, 2026-11-25 | `pdf.ff.pagesMany` takes `{n}` in both languages |
| Smith chart: a "derive" link in the theory opened its dialog inside the hidden Workbench: nothing was shown and the page behind it was locked until Escape | 0e12806e, 2026-11-21 | the dialog is outside the workspaces (`pages/smith-chart/main.tsx`) |
| Smith chart: the header's skip link pointed at `#main-content`, which the page did not have (it worked only through its script) | 0e12806e | `<main id="main-content">` |
| Resistor lookup: the Design fields' names for screen readers read "Target, volts" for "Target, in volts" | d76046f4 | `res.d.unit.*` are "in volts", "i volt" … |

**Page fault, reported** (rows left failing, so the fault stays in sight):

| Fault | Rows |
| --- | --- |
| The shared header on a phone: the workspace tabs are 30 px high (this tool asked 44 px for a finger), and at 320 and 390 px the third tab is past the edge until the list is scrolled | `ui-theory.mjs`, 10 |
| Contrast under WCAG AA since the design system's colours. Light: `--ink-3` 4.24 to 4.44:1 and `--warn` 2.84 to 3.19:1 as text (4.5 needed), parts 4 and 6 on `--raise` 4.38 and 4.46, the grid's major lines and scale 2.20 to 2.85:1 (3 needed), a form field's edge 1.42:1 (3 needed). Dark: `--ink-3` 3.51 to 4.12:1, the edge 1.76 to 1.86:1. The footer's text 2.98:1 in dark, 3.72:1 in high contrast. In the header: the separators 1.7 to 2.1:1, the language switch 3.5 to 4.2:1. (Read at 05:52. Another step was changing `styles/design-system.css` the same night: in the last run `--ink-3` passed and 22 of these rows were left) | `ui-a11y.mjs`, 27, then 22 |
| With the text at 200 % (root font × 2) the page scrolls sideways at 320 and at 1440 px, and at 320 px an info button is off the screen | `ui-a11y.mjs`, 6 |
| The two wavelength scales' label boxes overlap by 1.2 px: the labels are JetBrains Mono now, whose line box is 14 px at 11 px, and `scaleLayout` in `lib/smith/grid.ts` spaces the rings 13 px apart. The digits do not touch; the fix moves the outer ring and needs the engine's and the export's checks | `ui-grid.mjs`, 23 |
| The page's scripts: 480 kB gzip on first load (budget 430), 195 kB loaded later (budget 45) | `size.mjs`, 2 |

**Time budget** (the PC was shared with two other agents' builds and browsers): the 4× CPU rows of `ui-chart.mjs`,
`ui-path.mjs`, `ui-drag.mjs`, `ui-trace.mjs` and the A/B rows of `ui-export.mjs` and `ui-math.mjs` fail when the PC is
busy; each passed in at least one quieter run (the chart's zoom: 11.5 to 12.4 ms of main thread per frame at 4×
against a budget of 7.0 in three busy runs, inside it in the last one). Two are close to their budgets even then and
want `npm run perf` on a quiet PC against a build from before the redesign: the path's share of a zoom frame
(`ui-path.mjs`, 4.25 ms where 1.5 is allowed, with 7.5 ms for the zoom without it) and the Export preview's share of a
drag frame (`ui-export.mjs`, 0.3 to 1.7 ms where 0.3 is allowed: with the Export tab open the preview is beside the
chart during a drag, where it used to be far down the page).

**Fails now and then, cause found**: `ui-report.mjs` "the light and the dark theme print the same text". The printed
chart is 1 px taller in some prints than in others (either theme), and pdftotext then reads the chart's scattered
labels in another order. The row compares the two prints' letters and symbols whatever their order, numbers left out
(the numbers have their own rows per theme). Why the height differs is not known. `ui-drag.mjs` "dragged back" read
the link two frames after a drag; it waits for the link now.

**Not exact across engines**: `ui-plot.mjs` compared the frequency of the best point of a sweep to 1e-9 between Edge
and Node; the place of a level extremum is known to about √ε, so those four numbers are compared to 3e-8.

## After the repair

`npm run ui` of the Smith chart (07:05 to 07:29, its own build, port 3021): every script ran to its end and printed
its count; 17 of 22 passed. Left failing: `size.mjs` (2, the budgets), `ui-grid.mjs` (23, the label boxes),
`ui-theory.mjs` (10, the 44 px tabs), `ui-a11y.mjs` (28: 22 contrast, 6 at 200 % text), and two time budgets
(`ui-path.mjs` 1, `ui-export.mjs` 1). The resistor lookup 193 of 193, the QR code reader 32 of 32, the PDF tools 39 of
39, the calculator 7 of 7.

## So it cannot go unseen again

- `scripts/harness/smith/ui.mjs` holds `ROWS`, the rows each script checks at its end. A script that prints no count
  or checks fewer fails the run with a line that says so, and the run ends with a table of rows per script.
- The resistor's, QR reader's, PDF tools' and calculator's `ui.mjs` each declare their count (193, 32, 39, 7) and fail
  below it; the calculator's names the check it skips without an `out/` folder.
- Seen failing on purpose, with the page broken in the browser while the script ran: the toolbar's Export button
  swallowed (`ui-export.mjs`, "Enter on the toolbar's Export link goes to the section"), References kept shown beside
  Theory (`ui-theory.mjs`, "its tab shows it alone"), the example cards swallowed (the QR reader's example row).
- Every Edge start of the four harnesses passes `--disable-sync` and `--disable-features=msImplicitSignin`.

## Left

- The reported faults above, and the open questions (the path's and the Export preview's share of a frame, the printed chart's height).
- Notes, no rows: the toolbar's Export button keeps the focus, so a keyboard user goes on by Tab through the rest of the toolbar and the tab list to
  reach the Export tab's first control (a link to `#export` before); the Tab cycle of `ui-a11y.mjs` walks the open tab
  only (119 stops; about 400 before the tabs); `qrread.results.tryExample` is a text nothing uses.
- Fixed pauses (`waitForTimeout`) remain in rows that were not touched: 10 in the Smith chart's scripts, 29 in the
  resistor's, 3 in the QR reader's.
- The four harnesses still have their own launcher and waits; they move onto `scripts/harness/kit/` when next changed.
- A text with a placeholder its caller does not fill is shown as it is (`{count} pages`). A scan of every
  `t('key', { … })` in `pages/` and `components/` against the English text's placeholders found the PDF tools' 30
  places and nothing else (one more hit, the EM simulation's `\usepackage{tikz}`, is meant). It would fit in
  `npm run check:repo`.
- These checks still run only when someone starts them.
