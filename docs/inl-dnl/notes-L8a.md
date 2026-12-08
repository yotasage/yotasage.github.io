# Notes from step L8a (tiles, the main charts and the per-code table)

## Built

- **Chart module** `lib/inl/chart/results.ts`: `resultsSeries(table, interval)` takes a `LinearityTable`'s chosen line
  (levels, INL, DNL, their bars as k·u or u, pieces broken at missing codes, the major carry = the step where the most
  bits change), `resultsLayout` and `resultsList` build the Transfer (levels, the line, the residual strip in LSB), INL
  (95 % band per piece, ±0.5/±1 LSB guides), DNL (bars, error bars, steps over missing codes faded, the major carry in
  the accent and named) and DNL histogram (about √n bins) as display lists `{ list, marks, gaps }`; `codeAt`, `binAt`
  for the pointer. Volts carry their SI prefix in the axis label, LSB axes are plain numbers. 4 unit tests.
- **Page:** `ResultCharts.tsx` (tabs below the overview, source choice: the pair's differential, P, N or any log;
  hover readout; click, ←/→, Home/End pick a code, marked on every chart, table and tile), `ResultTiles.tsx` (replaces
  ResultReadout; the same `data-k` rows so the earlier areas read them), `DockCodes.tsx` (Codes tab, sortable,
  Copy as TSV), `resultSources.ts` (the sources, shared by charts, tiles and the Codes tab), styles in
  `styles/InlResults.module.css`, words `inl.res.*` in `lib/ui/i18n/inlTables.ts` (now about 15 kB).

## Harness

`npm run ui` (Edge 158, `next build` + `next start -p 3028`): 147 checks pass in the areas `shell`, `overview`, `settings`, `tables` and `results`; the new area `results` (`ui-results.mjs`) has 28 on the example, the owner's A0/B0 and 390×844:

- Owner: the tiles read A −0.2071 at 31→32 and −0.1063 at 32, B −0.2043 and −0.1078 at 32, A − B −0.2057 at 31→32 and
  +0.1043 at 31 (Checkpoint E); P's tiles equal the Codes table's largest |DNL| and |INL| and their codes.
- Every tab draws for the differential, P and N (64 points, 63 bars/steps, canvas not blank).
- Hover at code 32 on A's INL chart reads −0.10633, the table −0.1063; a click picks 32, → 33 (chip, table row),
  ← ← 31 (chart). TSV: 65 lines for 64 codes with a header row with units. The best-fit line moves INL at 32
  −0.1063 → −0.1049 and the chart's range; undo brings both back.
- 390×844: chart and tiles 390 px, no sideways overflow.
- `npm run verify` passes (868 unit tests, check:repo, static export of 69 routes).

## What L8b and L9 need

- **Charts are display lists:** to export a chart, call `resultsList({ width, height, kind, series, theme, colour,
  guides, pick: null, hover: null, words })` with `resultsSeries(source.table, interval)` and a print theme
  (`LIGHT_THEME` of `chart/theme.ts`, white, larger fonts as design.md asks) and hand `list` to the plotter's SVG/PDF
  writers. ResultCharts builds its words in the draw effect; move them to a helper when L9 needs them twice.
- **L8b** can add kinds to `ResultsKind` (runs overlaid, difference to pooled, code × run map as a `DLImage`, drift,
  logs compared, P/N/differential side by side, common mode) with the same layout pattern; the sources list already
  holds every table, and `LinearityResult.runs[].table` / `differences` hold the per-run numbers.
- The OG image was not refreshed: at 1200×630 the first view still shows the overview only (BL262).
- Leftovers: BL262 (a chart view in the toolbar, the overview shrinking), BL263 (chart state kept, crosshair badges),
  BL264 (V and % FS units), BL265 (tiles open their home).
