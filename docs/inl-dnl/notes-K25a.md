# Notes K25a: the page's leftovers (BL284, BL298, BL433, BL497), 2026-12-20

Step K25a of [backlog-sweep.md](backlog-sweep.md), beside K19c (theory figures in the Export tab, committed while this
step ran) and K25b. All four items are done. No plotter, FFT or studio file changed.

## What the visitor gets

- **BL284, the value unit over a reload.** K15's Units select (LSB, V, % FS) was already kept in the kept settings
  (`StageEdit.unit`); nothing to build. Area memory now checks it: DNL in V, reload, the DNL chart and the select come
  back in V (beside K12's chart tab, guides, dock tab and Inspector section).
- **BL298, the drift model's o(t) and g(t) as CSV.** The Export tab's Data and documents have a row "Drift model: o(t)
  and g(t)" (Norwegian "Driftsmodell: o(t) og g(t)"), offered for every source with a drift model (the pair and each
  log; the row's own source picker), saving `<source>_drift_model.csv`: one row per curve point, `Time` on the log's own
  clock (ISO 8601; `Time (s)` for a log without clock times; P's clock for the pair), `t - t_ref (h)`, `o (V)`,
  `u(o) (V)`, `g (V per code)`, `u(g) (V per code)` at full precision (standard u; the chart's bars are k·u, its g in
  µV per code). The figure's own CSV (Export tab, CSV mode) is unchanged; its headers mix the panel's prefix with the
  trace's unit (`o(t) (mV): o(t) (V)`), which is why the data row is the clean one.
- **BL298, P and N beside the differential.** On the pair's Drift model chart, Show ▾ has **P and N beside** (off by
  default; the same choice as Bits' "P and N side by side", `allanMore.pn`): P's and N's own drift models, each on its
  own log's clock, in a cell of its own beside the pair's, each named with its colour swatch; stacked under each other
  below 760 px. Each takes its own zoom, legend and notes (its own chart key, the same as that log's own Drift model).
  The chart button and the Export tab still take the pair's chart alone; P's and N's are each log's own Drift model
  figure there.
- **BL433, code markers on more charts.** M and a click pin a marker on **Runs, Up/down, Logs, Pair** (every panel on
  the code axis in the chart's unit: the Pair's common-mode strip in V and the Runs map are left out) and on **both ADC
  charts** (the histogram's counts, unit none; the transition chart's DNL bars and its INL, which is drawn at the
  transitions: a marker on code k sits at k − 0.5). The label is "code 28: 0.04909 LSB" in the page's words. The
  marker goes into the chart button's figure and every Export tab file: drawn files, Python and TikZ (`notesOf`
  finds the same point). On charts without a code axis (Drift, Noise, Bits, Averaging, Drift model, Auxiliary, the
  Sweep) M stays off with the reason "markers pin to codes (INL, DNL, Transfer, Runs, Up/down, Logs, Pair and the ADC
  charts); this chart has no code axis". The status note's "not done" line says "code markers only on charts with a
  code axis".
- **BL497, the Sweep's lane count.** facts.ts counts the lanes a new Sweep figure draws from the page's own lane list
  (overviewLanes.ts `sweepLanes` with the figure's default A − B lane, as `SweepRequests` asks them; logs without
  readings draw none) instead of the stand-in "logs + 1 for the pair": 4 instead of 6 on the five-log session fixture.
  No worker ask is needed: the worker only fills the lanes `sweepLanes` already lists.

## How it is built

- **One rule for markers beyond the results charts**: lib/inl/export/pyspec/markers.ts makes the marker source from
  the chart's figure spec (`compareSpec`, `adcSpec`), built without the view so every code is there:
  `markerPanels` (code-axis panels in the chart's unit, from the y label's parentheses), `specMarkers` (per trace the
  first line, points or bars series holding the code, as `notesOf` looks; the theme's ink left out as a colour so a
  marker on the pooled line takes the drawing theme's), `codeIndex` (x = code, else x = code − 0.5), used by
  `notesOf` too. components/Inl/noteSpec.ts wraps it for CompareBox.tsx (part `more`), AdcBox.tsx (part `adc`) and
  figureInput.ts (`FigureMake.notes` for compare and ADC figures, built on first use); nothing in the first load.
- **B-JS**: the first build of the step measured 113.1 kB (the longer noMarker reason and the P/N classes in
  InlResults.module.css). The P/N styles moved to styles/InlDriftPn.module.css (loaded with DriftBox.tsx in part
  `more`), the reason was shortened, and the status note lost four "not done" clauses that are done since K15, K17,
  K18b and K19b (charts in LSB only; the report one page without bit weights or drift model; notes added in fields; the
  settling chart a drawing only). B-JS 112.9 kB.

## Checks (numbers)

| Check | Result |
|---|---|
| `npm run ui -- --area memory,annotate,drift,exporttab,exports,adc,results,bjs` | 426 PASS, 0 FAIL (19:40); B-JS 112.9 kB |
| K25a's own UI checks (ui-k25a.mjs) | memory 2, drift 8 (CSV 64 rows = 128 chart marks; P and N 277 × 629 px each; 390 px stacked, no overflow), annotate 13 (Runs, Logs, Pair on the example, Up/down on `?inlFixture=flags`, the ADC histogram; Runs' SVG, Python, TikZ and PNG; Pair's SVG; ADC's SVG and Python; M off on a chart without codes) |
| `npm run ui -- --area annotate` again (after the M-off check moved to Noise or Drift model, and the export PNG saved) | not run: the build stopped on K25b's `scripts/harness/inl/out/k25b-before/` copy (TS2835), then the step was stopped |
| check-py | 170 cases: one FAIL, mine: the styled Up/down case's marker at code 20, where the fixture's up line has no point (its codes start at 23); fixed to code 30, not run again. Every other new marker case (Runs, Logs, Pair, ADC histogram, ADC DNL and INL at a transition) passed |
| check-tex | 152 documents, pass |
| check:repo | 9 of 9 pass |
| Unit tests | markers.test.ts 4 (every code-axis golden: the source's point = `notesOf`'s, inside the built panel; none on Drift, Noise, Averaging, Drift model, Auxiliary; the ADC INL at k − 0.5), driftCsv.test.ts 2, inputs.test.ts (lanes 4), catalog, pyspec, pyspecB pass |
| typecheck (both configs) | pass |

Screenshots (scripts/harness/inl/out/, looked at): `k25a-drift-pn-light.png`, `-dark.png`, `-narrow.png` (A − B, A, B
each with o and g, runs, t_ref; legends inside); `k25a-marker-runs-light.png`, `-dark.png` ("code 28: 0.04909 LSB" on
the pooled line), `k25a-marker-runs-export.png` (the Export tab's PNG of it), `k25a-marker-adc-light.png`, `-dark.png`
("code 31: 198" on the histogram with its popover).

## Left

Where the step stopped (the coordinator asked to stop, 2026-12-20): every item is committed (414f201d BL497,
028c08ad BL298, 4889d409 BL433 with the harness for BL284). Not yet done:

- check-py again (the Up/down marker moved to code 30) and `npm run ui -- --area annotate` again (ui-k25a.mjs' M-off
  check now on Noise, else Drift model, since the example offers no Noise; and `k25a-marker-runs-export.png`). Both
  committed untested in that form.
- The final Node 22 unit suite and `npm run verify` were not run (the touched tests pass on the default Node:
  markers, driftCsv, inputs, catalog, pyspec, pyspecB).

- The pair's Drift model with P and N beside as one figure in the Export tab (the chart button exports the pair's
  alone; each log's own Drift model is its own figure). A new backlog item if wanted.
- Markers on Noise (codes drawn at their level in V), Bits (bit categories), Drift (visits over time), Averaging, Drift
  model and Auxiliary: no code axis, so M stays off there. A marker by visit or by time would be a new item.
- Whether "P and N beside" (and Bits' P and N) should be kept in the session or the kept settings (K9's open question).

## For the coordinator to merge

**Module map lines**

- modules-export.md (pyspec): `export/pyspec/markers.ts` (K25a, BL433): `specMarkers(spec, plain)` → `{ source, unit,
  panels, traces }`, `markerPanels`, `labelUnit`, `codeIndex` (x = code, else code − 0.5; also used by common.ts
  `notesOf`), `MARKER_COMPARE` (`runs`, `updown`, `logs`, `pair`). Test `markers.test.ts`.
- modules-export.md: `export/driftCsv.ts` (K25a, BL298): `driftCsvText(drift, timed, delimiter)` → `{ text, rows }`,
  `DRIFT_CSV_HEAD`. Test `driftCsv.test.ts`.
- modules-page-*.md (charts): `components/Inl/noteSpec.ts` (K25a, BL433): `compareMarkers(kind)`,
  `compareMarkersOf`, `adcMarkersOf`, `markerCache`, `specNoteOptions` (figureInput.ts' notes for compare and ADC
  figures). CompareBox.tsx and AdcBox.tsx hand `NoteDraw.source`, `traces`, `unit` and set `data-marker-traces`.
- DriftBox.tsx (K25a, BL298): `DriftPn`; `DriftBox({ view, source, pn })` draws the pair's chart with P's and N's
  (`inl-drift-pn`, mini charts `inl-chart-pn` with `data-source`, no figure slot) from MoreChart.tsx (`allanMore.pn` on
  the pair's Drift model); styles/InlDriftPn.module.css. moreShows.tsx: Show ▾ `inl-chart-model-pn`.
- facts.ts (K25a, BL497): the Sweep's `lanes` from `sweepLanes(x, laneMetas(x), FIGURE_LANES, …)` with readings.
- exportRun.ts `saveDrift(x, src)`; saving.ts `drift-csv`; catalog.ts kind `drift-csv` (group data, needs `drift`).
- modules-harness-ui*.md: `ui-k25a.mjs` (K25a): `k25aMemory` (area memory, BL284), `k25aDrift` (area drift, BL298),
  `k25aAnnotate` (area annotate, BL433); screenshots `k25a-*.png`. ui-k14.mjs: Runs takes markers now.
  ui-exporttab-f.mjs `saveFor` scrolls its row into view before opening the list (a row added above moved it to the
  fold). check-py.mjs: the styled cases of compare-runs, -updown, -logs, -pair, adc-hist and adc-trans carry code
  markers (the ADC INL one at a transition).

**Words** (English and Norwegian): `inl.xt.kind.drift-csv` (inlExportTab.ts); `inl.drift.pn`, `inl.drift.pnTitle`,
`inl.drift.pnAria` (inlLater2.ts); `inl.view.noMarker` reworded (inlView.ts); the status note's "not done" line
(inlPage.ts) without the four done clauses and with "code markers only on charts with a code axis".

**Backlog**: BL284, BL298, BL433 and BL497 to done (K25a, notes-K25a.md). Possible new items: the pair's Drift model
with P and N as one Export tab figure; markers by visit or time on charts without a code axis.
