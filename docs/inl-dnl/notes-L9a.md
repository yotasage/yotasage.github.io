# Notes from step L9a (tables, figures, session and link)

## Built

- **Export menu** in the toolbar (`components/Inl/ExportMenu.tsx`) and an export button on the chart tabs' bar
  (`FigureButton.tsx`). Everything runs in `exportRun.ts`, loaded with `await import` on the first use; the figure
  writers (`lib/inl/export/figures.ts`, the plotter's `scene/canvas.ts`, `scene/svg.ts`, `scene/pdf.ts`, its
  `fonts/`, and `@cantoo/pdf-lib`) are a second lazy step on the first figure. A figure's wait is an `inlWaits` entry
  of kind `export` ("Writing A_inl.pdf…"), shown by the page's wait list as every other wait.
- **Charts register their builder** (`figureRegistry.ts`): the shown chart tab (ResultCharts or CompareBox) at
  760 × 440 units without pick or hover, the overview as drawn (its span and size), the settling chart at 560 × 220.
  The export calls the builder with `LIGHT_THEME` whose faces are STIX Two Text (`lib/plotter/fonts/load.ts`), so
  every format sets text in the same embedded font. 0.8 pt per unit: the charts' 10-unit ticks print at 8 pt.
- **Tables** (`lib/inl/export/tables.ts`): `String(v)` for every number (full precision), empty for NaN, CRLF lines,
  a UTF-8 BOM on download (Excel reads `µ`, `−`), text cells by the plotter's `csvCell` rule.
- **Session and link** (`lib/inl/export/session.ts`): every stage key is checked by the core's own `checkSettings`
  on its own; a key the core does not know is dropped, a value it refuses stops the file with the field's path
  (`session.edit.stages.limits.dnl: a number in [1e-9, 1000000] expected`).

## Formats

Codes (`A_codes.csv`, the shown source; TSV the same columns):

    Code,Level (V),Level U95 (V),DNL (LSB),DNL U95 (LSB),INL end-point (LSB),INL best fit (LSB),INL U95 (LSB),Visits,Readings,Spread over runs (V)[,INL ideal (LSB)][,Limits (95 % interval inside)]

Visits (`A_B_visits.csv`, every log):

    Log,Visit,Run,Code,Start (ISO 8601, UTC, own clock),End (…),Start (ISO 8601, UTC, reference clock),End (…),Clock,First reading,Last reading,Readings used,Clipped,Flagged left out,Mean (V),Median (V),u (V),Sigma (V),n_eff,Slope (V/s),Slope u (V/s),Step in (V),Quality,Dwell class,Role
    B,1,…,<own time>Z,…,<own time − 8 h 02 min 53 s>Z,…,"onto A's: offset -28973002 ms, rate 0 ppm (fitted)",…

Runs (`A_B_runs.csv`): `Log,Run,Counts,Direction,First code,Last code,Visits,Full,Missing at start,Missing at end,Start cause,End cause,Dwell class,Dwell (readings),Dwell (s),Start (…),End (…),Readings`.

Levels over time (`A_B_levels_over_time.csv`, for the Plotter): `Time,A (V),B (V),A − B (V)` with a row at every
visit's start and end on the reference clock; a column is empty where no visit of it covers the time, so each visit
is a flat piece. The plotter's delimited reader takes the ISO 8601 `Z` times as clock time (`timestamp.ts`).

Session (`A_B.inl.json`, about 1 kB): `{ kind: "inl-dnl-session", v: 1, saved, files: [{ name, bytes }], logs: [{ id,
name, parts }], edit: { edits, names, colours, pairs, clocks, dismissed, selections, flagsIn, stages, visitEdits },
view: { source, pick } }`. Opened alone it asks for its files by name; with them (or once they are opened) it is one
undo entry. Part ids are matched by id, else by name and size, else by name.

Link: `/inl-dnl/main#inl=<base64url of { v: 1, stages, flagsIn }>` (365 characters with a line, a limit and the
ideal line typed); applied to the files opened next, one undo entry.

## Harness

`npm run ui` (Edge 158, `next build` + `next start -p 3028`): 263 checks pass in all eight areas; the new area
`exports` (`ui-exports.mjs`) has 46:

- Owner: `A_codes.csv` 65 lines, 11 columns; its largest |DNL| 0.20714477678597876 equals the tile's `data-value`
  exactly; visits A 151, B 148 and runs 3, 3 as the dock's tabs; B's rows on A's clock with the fitted offset
  (−28 973 002 ms); the levels CSV, 759 rows, is read by the plotter's `parseWaveformText` into 759 points with its
  clock origin at the first row's time; INL and overview PDFs embed STIX (`/FontFile2`, a subset tag).
- Example: the same tables (219 and 212 visits, 4 runs each, 1280 level rows) and every chart tab (transfer, INL, DNL,
  histogram, runs, drift, logs, pair, noise, up/down), the overview and the settling chart as SVG (texts, shapes,
  `@font-face`), PNG (1520 × 880, not blank) and PDF; copies in `scripts/harness/inl/out/exports-*`.
- Session round trip (example and owner, line best-fit and DNL limit 0.15): the session alone asks for its files,
  then the same tiles (owner A: DNL −0.206 ± 0.066 LSB, INL −0.105 ± 0.010 LSB, limits "Fail at 1") and the pair is
  back. Link round trip: line and limits applied to the files opened next. A malformed link, a session with
  `limits.dnl: -1` and a file that is not JSON are refused with a message.
- `npm test` adds `lib/inl/export/tables.test.ts` (3) and `session.test.ts` (4); `npm run verify` passes (885 unit
  tests, check:repo, static export of 69 routes).

## B-JS

106.8 kB gzip of 120 kB: the scripts `out/inl-dnl/main.html` loads that `out/text-case/main.html` does not (five chunks, gzip level 9; 236.2 kB with the shared ones), measured on the static export of `npm run verify`. The session checks, the CSV writers (the Codes tab shares only `codeRows`), the figure writers, the publication font and `@cantoo/pdf-lib` are lazy chunks (no page chunk holds `inl-dnl-session` or `useObjectStreams`).

## What L9b needs

- **Report:** the figures are `figureOf(slot).build(theme)` display lists; for a report page, call the chart builders
  directly for every tab and source (not only the shown one) with `printTheme()` of `lib/inl/export/figures.ts`, and
  lay them out on PDF pages with `writeDisplayListPdf` (one `PdfFonts` per document) and in HTML with
  `displayListSvg`. The tiles' numbers are in `resultSources(x)` and `ResultTiles`' helpers; the settings in
  `x.edit.stages` (the session's `readStages` shape). The files' SHA-256 need the bytes: the core holds them
  (`open` gets `FileInput`s), so add a `hash` to `PartInfo` in the core (Web Crypto in the worker) rather than
  reading the files again.
- **Script (F31):** read `<logs>_visits.csv` (its header is above; `Role` `run` and `Code` give the visits that count,
  `Mean (V)`, `u (V)`, `Readings used` the weights) and recompute the Codes CSV's columns; `scripts/harness/inl/ref.py`
  is the independent numpy implementation to start from.
- Leftovers: BL274 (figure size presets, CMU Serif, DPI, preview), BL275 (all charts at once, the settling chart of a
  chosen log), BL276 (a fuller view in the session), BL277 (per-log choices in the link).
