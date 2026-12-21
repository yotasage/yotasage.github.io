# Notes K26a: the page's items found during the sweep (BL585, BL586, BL589, BL595), 2026-12-21

Step K26a of [backlog-sweep.md](backlog-sweep.md), beside K26b (exports) in the same checkout. All four items are
done, one commit each: 3c9ce8ae (BL589), 2f33bc58 (BL585), ef3af01e (BL586), fb9dc4f5 (BL595), then the harness
with a first-load trim (f70a5a2e) and these notes. No plotter, FFT or studio file changed. Two files K26b owns took small hunks of this step:
`components/Inl/export/inputs/compare.ts` (the Runs source of BL585 and the unit of BL595 in `compareData` and
`compareInput`, about 20 lines) and `components/Inl/exportRun.ts` (`settingsLink` writes the switches, 4 lines).

## What the visitor gets

- **BL589, the chart switches kept.** Runs' Show ▾ "Map on ±0.01 LSB" and the pair's "P and N" (Bits' "P and N side
  by side" and the Drift model's "P and N beside", one choice) go into the session file and the recent logs' saved
  session with K12's switches (the guides, Runs' difference view, Pair side by side) and come back when it is opened.
  The settings link (File ▾ › Copy settings link) now carries every chart switch that is on, K12's too, and a browser
  opening it puts them on the charts (the tab stays the receiver's). A file or link from before has none and leaves
  the receiver's switches as they are; a switch word a later page adds is skipped, not refused.
- **BL585, the pooled-separately differential per run.** With Pair › Differential: pooled separately, More ▾ offers
  Runs for the pair: each P run less the N run paired with it in time (K5's `pooledRuns`), named "Run 3 · N run 3",
  overlaid on the pooled-separately differential, with the map, the difference view and the note "Pooled separately:
  each run of A less the run of B paired with it in time · …". The Codes table's source choice has "B on A's codes"
  under the pair: N's levels on P's codes with the INL against N's own ideal line carried over (K5), end-point and
  best fit too, in the chosen unit; the charts keep the pair.
- **BL586, % FS of the measured span.** With no ideal line (Linearity › Ideal line: None, or none to be had) the
  chart strip's Units select, the Codes table's INL and DNL heads when in % FS, and the headline's INL and DNL tiles
  for a limit typed in % FS say in their tooltip "% FS here is of the measured span: no ideal line is used" (Norwegian
  "% FS er her av det målte spennet: ingen ideell linje brukes"). The unit itself still reads "% FS".
- **BL595, the comparison charts in V or % FS.** The Units select shows on Runs, Up/down, Logs and Pair too. Each line
  is put in the unit by its own LSB (and full scale for % FS), with one SI prefix, the source's (mV for the owner's
  logs): Logs compares every log in volts, Pair side by side has P, N on P's codes and the differential each on its
  own LSB; the ±0.5 and ±1 LSB guides are drawn where 0.5 and 1 LSB of each panel's line fall (the source's line on a
  single panel), the typed limit at the source's line (as on the INL chart), named in the unit ("±95.34 mV"). Runs and
  Up/down are on the pooled line's LSB, the Runs map and the difference view too ("Run − pooled (mV)"); the hover
  readout writes the unit with 0.0001 LSB of resolution. A limit typed per code range or as a curve is drawn on these
  four charts as its ± path, and its legend says what it is on screen, "Limit per code range (LSB)" or "Limit as a curve
  (% FS), ± 1 LSB elsewhere" (Norwegian "Grense …"), on the INL and DNL charts as well (the page's "Limit" before).
  The chart button's figure and the Export tab's figures of these charts follow the unit (PNG, SVG, PDF, Python,
  TikZ, through the same `CompareInput` and `compareSpec`); code markers on them take the unit from the axis word.

## How it is built

- **BL589** follows K12's pattern: `components/Inl/chartView.ts` `ChartsView` gains `map` and `pn`, `CHART_SWITCHES`
  (`half`, `one`, `diff`, `side`, `map`, `pn`), `chartsNow()`, and `ChartsAsk.link` (a link's switches without a tab);
  ResultCharts publishes `mapFixed` and `allanMore.pn` and puts them back. `lib/inl/export/session.ts`: `VIEW_FLAGS`
  (exported, with `ViewFlag`) has `map` and `pn` (written only when on, read leniently); `LinkSettings.view` is the
  link's `w`, a list of switch words (at most 16 of ≤ 24 characters, refused with its path when not a list of words;
  unknown words dropped). `exportRun.ts settingsLink` writes the switches on (`chartsNow`); `useSessionFile.ts
  applyLink` calls `applyCharts({ link: true, … })` when the link has `w`.
- **BL585**: `lib/inl/chart/compareData.ts` `RunsSource` (`runsData` takes `Pick<LinearityResult, 'table' | 'runs'>`)
  and `pooledRunsSource(pl)` (the `pooledRuns` as unfitted `RunLinearity` rows against `pl.pooled`, with `nRun` per P
  run); `export/inputs/compare.ts` uses it for Runs when the source has no `lin` but a `pairLin` (names `inl.cmp.pooledRun`,
  note `inl.cmp.pooledRuns`); ResultCharts offers Runs then. `DockCodes.tsx`: its own choice `pair:nOnP` (`N_ON_P`)
  after the pair, a `ResultSource` of the pair with `table: pairLin.nOnP`, empty spread and no aux; choosing it sets the
  charts' source to the pair.
- **BL586**: the rail's LSB row carries `data-fs` (the table's `fullScaleFrom`); `lib/inl/headline/view.ts` appends
  `inl.unit.pctSpan` to the INL/DNL tile's whole limit words when the limit's unit is % FS and that row says
  `measured`; ResultCharts titles `inl-chart-unit-wrap`, DockCodes the INL and DNL heads (`spanOf`). Word in
  `inlUnits.ts` (first load). The Results rail's Limits tile was left without it (B-JS).
- **BL595**: `compareData.ts` `CompareUnit` (`label`, `k` the source's factor, `panelK`), `compareUnitOf(unit, src,
  tables)` (V: each line's |LSB| times the source's prefix; % FS: each line's own; null in LSB or when a line lacks the
  number), `scaledLine`, `scaledRuns`, `compareInUnit(data, unit, src, tables, runsTable)` (new arrays; `spreadV`,
  `stepV` stay volts). `export/inputs/compare.ts` gathers each line's table (Logs: the source's; Pair: `p.table`,
  `nOnP`, `differential`; Runs, Up/down: the pooled table) and calls it for the four kinds with
  `x.edit.stages.unit`; `CompareData.unit`; `compareInput` hands `CompareInput.unit` (`panelK` = the lines' factors on
  the pair side by side). `compareLayout.ts`: `unitWord`, `limitK`, `panelK`, `comparePath` (the INL path, not on
  Runs' differences, Drift or Noise), the guides' room in the unit. `compare.ts` `drawLines(…, at)` draws the guides
  at `panelK`, the limit at `limitK`, the path with `LimitPath.draw`; the limit's trace name in the unit or the path's
  name; y words with the unit. `export/pyspec/compare.ts` the same (the path as a ± broken line, as pyspec/results.ts).
  The legend name: `limitWords.ts chartLimits(…, t)` names a path `inl.lim.legend` ("Limit {what}", `limitText`;
  inlLater2, the part `more`, which brings the paths); ResultCharts and CompareBox put that name over the page's
  `limit` trace name. CompareBox: `useCompare` remade on the unit; dataset `unit`, `unitK`, `lineK`, `lineMax`,
  `limitName`; readout in the unit (`unitDecimals`).

## Checks with numbers

| Check | Result |
|---|---|
| typecheck (both configs) | pass |
| check:repo | 9 of 9 pass |
| Unit tests, `lib/inl/k26a.test.ts` (new, 6) with compare, inputsE2b, k7, k7p, k9, limits, k12, sessionK15, session, pyspec, pyspecB, markers, headline view, railRows, linearityPairK5 | 107 of 107 on Node 22, 110 of 110 on the default Node |
| UI, `--area k26a,bjs` (first run) | 18 PASS, 2 FAIL: K15's B-JS check (113.2 kB > 113) and one of my own checks (a falsy wait value; fixed) |
| UI, the bar's areas (`compare,annotate,headline,settings,memory,results,tables,a11y,bjs`, the owner's A0/B0 from MEAS) | 529 PASS, 4 FAIL, all four older checks that K26a changed on purpose: K15's "Runs shows no Units select", K15's per-range and curve limits looking for a legend entry "Limit" (now "Limit per code range (% FS)", "Limit as a curve (% FS)"), K15's B-JS bar of 113 kB (113.2 kB); ui-k15.mjs updated (the B-JS bar to the sweep's 113.5 kB) |
| UI again, `headline,tables,results,bjs` after those updates | 249 PASS, 0 FAIL (K26b's new `k26bPoly` checks in results among them); B-JS **113.2 kB** ≤ 113.5 |
| check-py | all pass (181 scripts) |
| check-tex | 163 documents (39 chart kinds), all pass |

K26a's own UI checks (ui-k26a.mjs) on the example: BL589 the session view `{"chart":"bits","map":true,"pn":true}`, the
link's `w` `["map","pn"]`, both back in a fresh browser from the file and from the link; BL585 "B on A's codes" with
its ideal column over 64 codes (max |INL| 0.2842 LSB), Runs of the pooled-separately pair "Run 2 · N run 2 | Run 3 ·
N run 3 | Run 4 · N run 4"; BL586 the three tooltips; BL595 Runs' largest |run − pooled| 0.00322 LSB → 0.61306 mV
(× 190.6786 mV, the pooled line's |LSB|), Pair side by side × 95.3356, 95.3430, 190.6786 mV per panel, each equal to
P's, N on P's codes' and the differential's own |LSB| from the Codes table in LSB and V (to 1e-6), the per-range limit
named "Limit per code range (LSB)" on Logs and INL, the Export tab's SVG of Logs saying "INL (mV)".

Screenshots (scripts/harness/inl/out/, looked at): `k26a-pair-volts-light.png` (three panels in mV, the common mode
in V below), `k26a-logs-limit-light.png` (Logs in mV with the per-range limit at 95.3 and 190.7 mV, its legend name),
`k26a-runs-pooled-light.png` (three pooled-separately runs on the differential, the map).

## Left

- The Results rail's Limits tile does not repeat the "% FS of the measured span" words (the headline tile and the
  Units select do): left out for B-JS. The Codes CSV/TSV heads still say "(% FS)".
- The Export tab's comparison figures draw no guides or limits (as before this step: `figureInput.ts` passes none);
  the chart button's own drawing has them. The Export tab's figure legend would name a per-range limit "Limit".
- Up/down's note and the Runs note keep their numbers in LSB or volts as before (the chart, readout and map follow the
  unit).
- A pair with the differential pooled separately still offers no Up/down (it reads `lin` for its bars).
- B-JS 113.2 kB, measured on the shared working tree with K26b's uncommitted work in it (112.9 kB after K25a); the
  first load took the switches, the Runs offer, the span word and the path's name. `check-bjs.mjs --modules` read
  113.5 kB once mid-step with K26b's files at another state.
- For the coordinator: one of my UI runs (k26a-ui2) built `.next` while K26b's `npm run ui` served from it on 3028 (the
  lock was free when my script took it); mine stopped at `next start` (port taken). If K26b's run of about 00:41–00:51
  shows odd failures, that build may be why.

## For the coordinator to merge

**Module-map lines**

- modules-page-results.md: chartView.ts (K26a, BL589): `ChartsView.map`, `.pn`, `CHART_SWITCHES`, `chartsNow`,
  `ChartsAsk.link`; ResultCharts publishes and puts back `mapFixed` and `allanMore.pn`, offers Runs for a pair with
  `pairLin.pooledRuns` (BL585), the Units select on Runs, Up/down, Logs and Pair (`unitKinds`, BL595) with the
  measured-span tooltip (`spanFs`, BL586), `chartLimits(…, t)` and the path's name over the page's `limit` name.
  CompareBox.tsx (K26a, BL595): `useCompare` on the unit, `names` with the path's name (`comparePath`), dataset
  `unit`, `unitK`, `lineK`, `lineMax`, `limitName`, the readout in the unit. limitWords.ts `chartLimits(l, table,
  paths, t)` (`inl.lim.legend`). useSessionFile.ts `applyLink` → `applyCharts({ link: true, … })` (BL589).
  exportRun.ts `settingsLink` writes `view` (BL589).
- modules-page-dock.md: DockCodes.tsx (K26a, BL585): `N_ON_P` (`pair:nOnP`), the choice "N on P's codes" after the
  pair (a `ResultSource` of `pairLin.nOnP`); BL586 `spanOf` on the INL and DNL heads.
- modules-charts.md: compareData.ts (K26a): `RunsSource`, `pooledRunsSource` (BL585); `CompareUnit`, `compareUnitOf`,
  `scaledLine`, `scaledRuns`, `compareInUnit` (BL595). compareLayout.ts: `CompareInput.unit`, `unitWord`, `limitK`,
  `panelK`, `comparePath`, the guides' room in the unit. compare.ts: `drawLines(…, at)` guides at `panelK`, limit at
  `limitK`, the path; the limit's trace name in the unit or the path's.
- modules-export.md: pyspec/compare.ts (K26a, BL595): `guides(…, at)` in the unit, the path as a ± broken line, the y
  word's unit. session.ts (K26a, BL589): `VIEW_FLAGS` exported (+ `map`, `pn`), `ViewFlag`, `SessionView.map`/`pn`,
  `LinkSettings.view` (the link's `w`).
- modules-export-tab*.md: export/inputs/compare.ts (K26a): Runs from `pooledRunsSource` (BL585); `CompareData.unit`,
  each line's table, `compareInUnit` for Runs, Up/down, Logs, Pair; `compareInput` → `CompareInput.unit` (BL595).
- modules-units.md: K26a (BL586): `inl.unit.pctSpan`; lib/inl/headline/view.ts adds it to the INL/DNL limit words for a
  % FS limit when the rail's LSB row has `data-fs="measured"` (ResultTiles.tsx). BL595: the comparison charts in the
  unit (compareData.ts `compareUnitOf`).
- modules-harness-ui*.md: `ui-k26a.mjs` (K26a): `k26aMemory` (area memory, BL589), `k26aTables` (tables, BL585),
  `k26aResults` (results, BL585, BL586), `k26aCompare` (compare, BL595); `--area k26a` alone; screenshots `k26a-*.png`.
  Unit tests `lib/inl/k26a.test.ts`.

**Words** (English and Norwegian): `inl.unit.pctSpan` (inlUnits.ts, first load); `inl.cmp.pooledRun`,
`inl.cmp.pooledRuns`, `inl.lim.legend` (inlLater2.ts). The status note's "not done" line had nothing of these items.

**Backlog**: BL585, BL586, BL589 and BL595 to done (K26a, notes-K26a.md). Possible new items: the Export tab's
comparison figures with guides and limits (and the per-range limit's name there); Up/down for a pair pooled
separately; the Codes CSV head saying "% FS of the measured span".
