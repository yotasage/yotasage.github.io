# Step K11b: codes and per-code views, part 2 (BL267, BL419, BL263; BL421 left)

Done 2026-12-19 on `inl-dnl-3` by one agent beside K6c, from [notes-K11.md](notes-K11.md) "K11b". Three of the four
items are built; BL421 is described under "Left" below. No plotter or studio file changed: BL263 imports the
plotter's badge parts unchanged.

## What the visitor gets

- **BL267**: Runs' Show ▾ has **After each run’s fit**: the difference view (and the code × run map under the overlay)
  then shows each run's levels after its own D9 fit onto the pooled levels, ((v − a)/b − pooled)/LSB, so only the
  shape left after the run's offset and gain shows; a run that is not fitted keeps its raw difference. On by default
  when the runs are combined normalised, off otherwise (a default with its box, never a mode). The axis says "Run after
  its fit − pooled (LSB)", and the note's largest spread follows. The overlay itself (each run's INL on the pooled line)
  is unchanged.
- **BL419**: a code picked on the ADC charts (click, keys, or a rail row) shows a block in that ADC log's rail group,
  as a DAC source has: "Code c (picked)", the transition level into it ± its bar (LSB for a histogram test, the input's
  unit for a stepped one) and its DNL and INL on the shown line ± theirs (the 95 % or u bars, as the tiles). Its value
  leads to the transition levels at the code.
- **BL263**: on INL, DNL and Transfer the crosshair's readings are badges on the axes (plotter D18): the code under
  the code axis in the ink, the value at it beside the value axis in the trace's colour (INL, the DNL of the step into
  the code, or the level in volts with the residual on the strip's own axis). The readout box beside the pointer stays
  (it also holds the level, the bars and the step) and is now a choice: Show ▾ **Readout box**, kept per browser in
  `inl.view.v1` (`readout`). The badges load with a small part on the first hover (`badges`, prefetched when idle).
  The chart's tab and guides were already kept (L10); the comparison, architecture, drift and ADC charts keep their
  readout boxes.

## For the owner to look at

- `scripts/harness/inl/out/k11b-badges-inl-{light,dark}.png`, `k11b-runs-fit-*.png`, `k11b-adc-pick-*.png`.
- BL263: should the readout box be off by default, now that the badges show the code and value? It is on so nothing
  is lost; one click in Show ▾ turns it off for good.
- The value badge covers the tick labels where it sits, as the plotter's do.

## Checks

- `lib/inl/k11b.test.ts` (5 tests: the Runs differences after the fit, ((v − a)/b − P)/LSB, raw without it and for a
  run not fitted, on the core's own result combined pooled and normalised; the ADC pick tile's values, bars, line and
  ends, its place in the rows and its target; the badges' texts and places on INL, DNL and Transfer and none on the
  histogram), with `compare.test.ts`, `k11.test.ts` and `memory.test.ts`: pass on Node 22.
- `npm run typecheck` (repo config) and `npm run check:repo` (EN/NB parity, 40 kB budgets) pass. The strict config's
  one error is K6c's work in progress (`lib/inl/linearity.ts` `EXP_AG` unused), none in this step's files.
- `npm run ui -- --area results,arch,theory,adc,memory,a11y,bjs` (in three runs, the last two after harness fixes):
  every check passes. New: [ui-k11b.mjs](../../scripts/harness/inl/ui-k11b.mjs), called by ui-results.mjs (BL263 on
  INL, DNL and Transfer, the box off, kept across a reload, on again; BL267 raw by default when pooled, smaller after
  the fit, back when off, on by default once "Each run fitted first" is chosen) and ui-adc.mjs (BL419: no block before
  a pick, the block's values and bars, its row opening the transition levels at the code, whose readout has the same
  DNL and INL with their bars).
- **B-JS 118.3 kB** (117.5 at K11; bar 118.5): the rail's ADC pick tile (`adcPickTile` in adcView.ts), the Show ▾
  items and the badge part's loader in ResultCharts.tsx, and six words on the first load; the badges themselves and
  the plotter's badge module are a part of their own.

## Left: BL421

Each figure's "i" opening a paragraph of its own needs, per rail tile and chart kind, words for what the figure is,
its formula and its source (EN and NB, in `inlTheory*.ts`), anchors `inl-theory-<topic>-<figure>` in `Theory.tsx`, and
`useTheoryTab`'s `theoryHash` taking `<topic>-<figure>` (today `isTopic` only) and scrolling to the paragraph. It is
the size of a step of its own (P+T, M); nothing of it was started.

## For the coordinator to merge

Module maps:
- `modules-charts.md`: compareData.ts (K11b, BL267): `runsData(lin, interval, name, afterFit)`, `RunsData.afterFit`
  (the differences, map and spread after each run's `RunLinearity.fit`). New
  [lib/inl/chart/resultBadges.ts](../../lib/inl/chart/resultBadges.ts) (K11b, BL263): `resultBadges(L, s, code, ink,
  colour, texts, measure)` → the plotter's `Badge[]` (x: the code; yl: INL, DNL of the step, or the level and the
  residual), with `drawBadges`, `BADGE_FONT` re-exported from lib/plotter/render/badges.ts (unchanged).
- `modules-page-results.md`, ResultCharts.tsx (K11b): part `BADGES` (`badges`, loaded on the first hover, `badgesAsked`),
  drawn after the list, dataset `badges` (`axis:text|…`); state `readoutOn` (Show ▾ `inl-chart-readout`, kept as
  `inl.view.v1` `readout`); state `runsFitSet`/`runsFit` (Show ▾ `inl-chart-diff-fit`, default from
  `source.lin.settings.combine`) in `driftOpts`. export/inputs/compare.ts: `DriftOptions.runsFit`, the axis word
  `inl.cmp.diffAxisFit`. CompareBox.tsx: `useCompare` passes `runsFit`; dataset `runsFit`. lazyPart.tsx: `PartName`
  `badges` (`inl.part.badges`). memory/prefs.ts: `VIEW_FIELDS` + `readout`.
- `modules-page-results.md`, ResultsRail.tsx / adcView.ts / railRows.ts (K11b, BL419): `AdcGroup` prop `pick` (the
  page's pick when on that log) and its `inl-rail-pick` block (`data-adc`); `adcPickTile(t, a, code)` (`k: 'pick'`,
  data `code`, `t`, `tu`, `dnl`, `dnl-u`, `inl`, `inl-u`), `adcTiles(t, a, pick)`; `adcTarget` `pick` → `adc-trans`
  at the code.
- Words: `inl.cmp.diffFit`, `diffFitTitle`, `diffAxisFit` in inlLater(Nb).ts; `inl.res.readout`, `readoutTitle` in
  inlTables(Nb).ts; `inl.part.badges` in inl(Nb).ts.
- `modules-harness-ui-2.md`: [ui-k11b.mjs](../../scripts/harness/inl/ui-k11b.mjs) (K11b): `areaResultsK11b` (BL263,
  BL267 via `runsK11b`), `areaAdcK11b` (BL419); shots `k11b-<what>-<theme>.png`.

Backlog: BL267, BL419 done (done-inl.md). BL263 done: the badges on INL, DNL and Transfer; the comparison,
architecture, drift and ADC charts keep their readout boxes (a new row if the owner wants badges there too; the
"source kept" of the row's text is not kept per browser, as sources are per file). BL421 stays open (above).
backlog-sweep.md: K11b done but BL421, which wants a step of its own.
