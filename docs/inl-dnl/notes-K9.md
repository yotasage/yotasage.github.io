# Step K9: charts (BL290, BL269, BL460, BL429, BL424, BL423, BL425, BL426, BL436)

Done 2026-12-19 on `inl-dnl-3` by one agent (K7 beside it at first, then another page step). No plotter or studio file
changed; nothing in this step needed one.

## What the visitor gets

- **BL290**: the DNL chart draws what the bit weights predict for each major-carry and segment step as a short level
  tick (ink, 2 px) across the step's bar, over the bars, a trace of its own ("DNL the bit weights predict", hidden or
  recoloured like any other; also in the SVG/PNG/PDF and the Python figure). The pair's **Bits** has Show ▾ **P and N
  side by side** (off by default, not with "Change between runs"): P's and N's own weight errors, each in its own LSB
  with its bars, two bars per bit in the logs' colours, no residual strip; the note names both logs.
- **BL269**: the Runs map's middle colour follows the look: the fixed light neutral on a light plot, the plot's own
  colour in Dark and High Contrast (a cell of no difference fades into the plot instead of glowing). Show ▾ **Map on
  ±0.01 LSB** puts the map on a fixed scale (differences past it take the end colours) so two sources' maps compare;
  off, each map runs to its own largest difference as before.
- **BL460**: a code axis shows whole codes only, at least two when the domain holds two (step 1, 2, 5, 10, … not under
  the plotter's), so a narrow chart of few codes no longer labels one tick "5.0". Charts whose plotter ticks were
  already whole are unchanged.
- **BL429**: the Runs map (a panel without a y view) takes no y wheel, Alt-wheel, key zoom, pan, fit or y side of a
  box: a box drawn in it zooms the codes only, a drag from its y-axis strip does nothing, and no view entry is
  recorded. `ChartPanel.yFixed` in frame.ts; guarded in view.ts `applyAxes`/`fitY`, drag.ts and usePlotView.ts.
- **BL424**: the Sweep's tip on the A − B lane gives the paired visit's code, its difference and the difference's SE
  ("visit 111 · code 0 · difference −6.05918 V (SE 15.8918 µV)" on A0/B0), "not paired" where P's visit has none.
- **BL423**: the Sweep's A − B pairs each P reading with N's nearest reading without the one-to-one rule when N is read
  more slowly than P (by over 5 %), so the line has no holes there; equal rates (the owner's logs) pair as before
  (`oneToOne`, `pairPartners(…, unique)` in pairSweep.ts).
- **BL425 / BL426**: a zoomed INL, DNL, Transfer (with its residual strip), Bits strip and every comparison line leave
  out the points more than one neighbour outside the x domain (`inView`, `pieces(…, lo, hi)` in results.ts; DNL bars
  more than a code outside). The comparison lines' markers now follow the points in view (≤ 300), so a zoomed 16-bit
  line shows them. The default lists are unchanged. Averaging was left: its x is the averaging length, a few dozen
  points.
- **BL436**: looked at on A0/B0 at 1440 px: "major carry 31→32 (bit 5)" sat on the zero line over the neighbouring
  codes' small positive bars (the backlog's description held). Fixed: a major-carry bar at least `MAJOR_FAR_PX` (24 px)
  long has its name beside its end, where the plot is free, on the side `fitSide` picks; a short one keeps the old
  place. The Python figure follows (`va: 'center'` at the bar's end). `k9-dnl-owner-{light,dark,hc}.png`.
- A hidden trace no longer leaves its value badge on the axis, and Transfer's residual badge takes the residual's own
  colour (K11b's BL263 badges drew both in the level's colour, so area plotview's "a trace hidden from the legend is
  gone from the chart" failed on Transfer, INL and DNL; `resultBadges(…, resColour)`).

## B-JS

**117.6 kB** (118.0 before the step; 119.1 with the items alone, bar 118.5). Moved off the first load: Show ▾'s
items of the More ▾ charts (Runs, Drift, Pair, Averaging, Bits) into `components/Inl/moreShows.tsx` and the code
selector (`CodeSelector.tsx`, shown only on Drift, Averaging and Auxiliary), both re-exported by the part `more`
(MoreChart.tsx; the switches stay in ResultCharts.tsx, which imports `codeJumps`/`keyStep`/`stepCode` from
export/inputs/choice.ts), with their words (`inl.cmp.diffView`, `diffViewTitle`, `side` and the 17 `inl.codesel.*` →
inlLater.ts; `inl.arch.change`, `changeTitle`, `pn`, `pnTitle` → inlLater2.ts); the pair's P and N bit weights are
found in MoreChart.tsx, not in resultSources.ts. The items and the selector show once the part has loaded, as the
chart itself does.

## Goldens changed (on purpose)

- `lib/inl/plot/golden-charts.json`: `dnl-owner-carries` (BL290's ticks), `dnl-3bit-gaps` (BL436: its major carry's
  name beside the bar's end), `adc-hist-narrow` and `adc-trans-narrow` (BL460: their 150 px code axis gains a whole
  tick "200" beside "0"). `bits-error` too, but **changed by the
  coordinator's 99b248a2**, not by K9: the Bits chart's 95 % bars use each weight's run-model factor `w.k95` (12.7
  with two runs) instead of 1.96, recorded here at the coordinator's request.
- `lib/inl/export/look-golden.json`: the 12 `dnl-owner-carries/*` figures (BL290).
- `lib/inl/export/inputs-svg.json`: the 12 `results/{pooled,drift}/{A − B,A,B}/dnl/{plain,all}` SVGs (BL290, BL436)
  and the 6 `report/{pooled,drift}/{A − B,A,B}/dnl/plain` (BL436).
- No comparison, overview, transfer or INL golden changed (the culling leaves default views alone).

## Checks

- `lib/inl/k9.test.ts` (12 tests): whole-code ticks; `pieces`/`inView` with and without a domain; a zoomed DNL and INL
  draw 10–13 of 63/64 codes; the predicted ticks (one per carry, hidden with their trace); `bitsPnData`; `mapMid` and
  the fixed scale's legend; the y-fixed panel against zoomAt, panBy, fitY, boxZoom and dragZoomAxes; the sweep with a
  slower N (no holes) and equal rates (one to one); a 1000-code comparison line's markers when zoomed.
- `scripts/harness/inl/ui-k9.mjs`: `areaResultsK9` (area results: owner A0/B0 DNL ticks, the INL zoomed to under 5
  codes with whole ticks and only the codes about the view, the pair's Bits P and N and back) and `areaCompareK9`
  (area compare: the map's scale own by default and ±0.01 when asked, its middle light/dark/HC read from the canvas,
  no view for y wheels over the map, Back stays disabled, Ctrl+wheel there still zooms, lines kept when zoomed);
  ui-sweep.mjs (area overview) checks BL424's tip. Screenshots `out/k9-*-{light,dark,hc}.png`.
- `npm run typecheck`, `npm run check:repo` (EN/NB parity, budgets): pass. Unit tests of k9, golden, inputs,
  inputsE2b, look, pyspec, pyspecB, compare, arch, k11b, k12, pairSweep, view, dragZoom: pass on Node 22.
- `npm run ui -- --area plotview,compare,overview,contrast,results,bjs` (owner's A0/B0): 528 checks, all pass.
- `npm run check -- --dir "…\MEAS"`: 11 failures, all known: the 10 scipy 1.11.3 t-factor differences of
  3.05–3.85·10⁻⁹ and B-SETTING 111.9 ms (a timing budget, under a parallel step's load); the goldens pass.
- A parallel page step (K17, the report) was editing exports while this ran; one `next build` failed on its half-done
  files and was retried once they compiled.

## For the owner to look at

- `scripts/harness/inl/out/k9-dnl-owner-{light,dark,hc}.png` (BL290's ticks, BL436's label beside the bar's end),
  `k9-bits-pn-*.png`, `k9-runs-map-*.png` (Dark and HC: no difference is the plot's colour), `k9-inl-zoom-*.png`.
- Whether the predicted ticks should be in the accent or dashed (they are ink, 2 px, wider than the error bars' caps).

## For the coordinator to merge

Module maps:
- `modules-charts.md`, results.ts (K9): `codeTicks(x0, x1, xt)` (BL460, used by `axes` for every integer code axis),
  `inView(xs, i, lo, hi)` and `pieces(…, lo, hi)` (BL425), `axes(…, xOut?)`, `ResultsWords.predicted`,
  `ResultsChart.predicted`/`codeTicks`; DNL trace `predicted` (the trace ids line). arch.ts: `bitsPnData(p, n,
  interval, names, colours)` (series `p`, `n`; BL290), the strip culled by `inView`. compareMap.ts: `mapMid(plot)`,
  `divergingColour(t, mid?)`, `RunsData.mapScale` (compareData.ts; BL269). compareLayout.ts: the map panel `yFixed`.
  compare.ts: lines and the common mode culled, markers by the points in view (BL426). plot/frame.ts
  `ChartPanel.yFixed`; view.ts `applyAxes`/`fitY` and drag.ts `dragZoomAxes` honour it (BL429). pairSweep.ts:
  `oneToOne(p, n)`, `pairPartners(…, unique)` (BL423).
- `modules-page-results.md`: new [components/Inl/moreShows.tsx](../../components/Inl/moreShows.tsx) (`moreShows`,
  `DriftCodesField` moved from ResultCharts.tsx; re-exported by MoreChart.tsx; `MoreShowState`); ResultCharts.tsx:
  state `mapFixed` in `driftOpts`, `allanMore.pn`, dataset `predicted`, `codeTicks`, hidden traces give no value
  badge; MoreChart.tsx: `archSource` with `pnBw`; ResultSource `pnBw` (set by MoreChart only); export/inputs/arch.ts
  `AllanMore.pn`, note `inl.arch.notePn`; export/inputs/compare.ts `DriftOptions.mapFixed`, `MAP_FIXED`; CompareBox
  dataset `mapScale`; ArchBox dataset `series`; overviewLanes.ts `pairedVisitOf(x, laneId, i)`, Overview.tsx's tip
  (BL424); CodeSelector.tsx now in the part `more` (MoreChart.tsx re-exports it as `CodeSelector`); results.ts
  `MAJOR_FAR_PX` (BL436); resultBadges.ts `resColour`.
- `modules-harness*.md`: ui-k9.mjs (called by ui-results.mjs and, imported when run, ui-compare.mjs); ui-sweep.mjs's
  BL424 check; ui-plotview.mjs exports `wheelAt`; `lib/inl/k9.test.ts`.

Backlog: BL290, BL269, BL460, BL429, BL424, BL423, BL425, BL426 and BL436 done → done-inl.md. New: whether the P and N Bits and the fixed map scale should be kept in the session (K12's
switches) — not done here.
