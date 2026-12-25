# Step K11: codes and per-code views (BL439, BL289, BL268, BL266; BL267, BL419, BL421, BL263 left for K11b)

Done 2026-12-19 on `inl-dnl-3` by one agent beside K6c. Four of the eight items are built, in the order of
[backlog-sweep.md](backlog-sweep.md); the other four stopped at the context budget and are described under "K11b" below
with what was found. No plotter or studio file changed.

## What the visitor gets

- **BL439** (c129872d): on Drift, Averaging and Auxiliary, Shift+Page Up / Page Down (on the chart or in the code field)
  step ten codes with data; Page Up / Page Down now also work in the field. The code head has **Max |INL|** and
  **Max |DNL|**, which jump to the code of the largest |INL| and the step of the largest |DNL| among the codes that
  chart has (disabled once shown). The head stays one line at 1280 px (EN, NB) and on screen at 390 × 844.
- **BL289** (c129872d): Averaging's Show ▾ has **Low, mid and high codes** (the lowest, mid-scale and highest codes'
  Allan deviation over the code shown, each its own legend trace) and **Minimum per code** (a strip under the plot:
  every code's smallest-deviation time against its level, hollow triangles where it still falls at the longest time;
  the pointer reads a code there and a click shows it). Both off until chosen.
- **BL268** (01f2273d): a click on a Drift visit picks it (code, run and visit, as on the Sweep): ringed, its readings
  drawn in a strip under the plot (the Sweep's own reader: points up to 2 048 readings, min…max columns above; the
  wait says "Reading the visit's readings …" after 150 ms), and **Show in overview** opens the Sweep at it with its
  neighbours. Show ▾ **Also codes** (up to five, by commas) draws those codes beside it, every code as level − its
  pooled level; empty goes back.
- **BL266** (01f2273d): the pair's Drift shows **P − N per paired visit** (`PairedVisit.diff` ± t·`diffSe`, used =
  dominant and consistent) on the differential's level; Show ▾ **P − N of the paired visits** (on by default for the
  pair) goes back to P's own visits.

## For the owner to look at

- `scripts/harness/inl/out/k11-codesel-{light,dark}.png`, `k11-allan-*.png`, `k11-drift-*.png`, `k11-drift-pair-*.png`.
- Averaging with "Low, mid and high codes" on the example: code 63's deviation is about 100× the others (it is the
  example's own data), so the y axis widens a lot; the legend's eye hides it.
- Drift with "Also codes": the other codes' diamonds (vermillion, pink, …) are near the run band colours (Run 3 is
  orange); the codes are diamonds and the runs circles.
- The readings strip of a long visit can show a settling start squeezing the rest; it is the readings as they are.

## Checks

- `lib/inl/k11.test.ts` (11 tests: steps of ten, jumps, the Allan others and strip, the Drift other codes, picked visit
  and readings strip, the pair's P − N), with `compare.test.ts` and `arch.test.ts`: pass on Node 22.
- `npm run typecheck` passes.
- `npm run ui -- --area codesel,arch,drift,compare,bjs`: every check passes (new: `ui-k11.mjs`, called from
  `ui-codesel.mjs`, `ui-arch.mjs`, `ui-drift.mjs`). B-JS 117.5 kB (115.7 at K13a; 117.3 after BL439/BL289; the new code
  and words of BL289/BL268/BL266 are in the `more` part and `inlLater*.ts`).
- `npm run ui -- --area results,theory,a11y,codesel,bjs` after both commits: every check passes, B-JS 117.5 kB.
- A Drift click is a `click` event (the plot view swallows it after a drag); a press on the chart's legend is the
  legend's, so the harness clicks on the visit's own point (`data-plot-y`, `data-plot-h`, `data-y0`, `data-y1` added).

## K11b: the items left, with what was found

- **BL267** (P, S): `RunLinearity.fit` {a, b, fitted} (K5's `linearityNorm.ts`) is on every run. The difference view
  (`lib/inl/chart/compareData.ts runsData`, `diff[i] = (v − pool)/lsb`) can take `((v − a)/b − pool)/lsb` when
  `fit.fitted`; offer it in Show ▾ beside "Difference view" ("After the normalised fit"), on by default when
  `lin.settings.combine === 'normalised'`, with the axis word saying so (`compareLayout.ts` y label `w.diff`); the map
  (`compareMap.ts`) reads `r.diff` too, so it follows.
- **BL419** (P, S): the ADC group of `ResultsRail.tsx` (`AdcGroup`) has no `pick`; `railRows.adcRows` already returns
  `pick` like the DAC's. Add a tile `k: 'pick'` in `adcView.ts adcTiles(t, a, pick)` when `pick.log === a.id`: index
  `k = code − tr.codeMin`, the transition `tr.t[k]` ± `a.k·tr.tU[k]`, DNL `line.dnl[k]` ± `a.k·line.dnlU[k]`, INL
  `line.inl[k]` ± `a.k·line.inlU[k]` on the shown line; render `rows.pick` as DacGroup does (`inl-rail-pick`).
- **BL421** (P+T, M): `theoryTopics.ts` maps tiles to seven topics; a paragraph per figure needs words (what it is, its
  formula, its source) for each rail tile and chart kind in `inlTheory*.ts` (EN, NB), anchors
  `inl-theory-<topic>-<figure>` in `Theory.tsx`, and `useTheoryTab` opening at them; the size of a step of its own.
- **BL263** (P, S): the tab and guides are kept (L10). Left: the crosshair readings as axis badges (plotter D18) in
  place of the readout box. Needs the plotter's badge part imported unchanged (look in `lib/plotter/` and
  `components/Plotter/` for D18's badges first); if it is not separable without editing plotter files, it waits for the
  FFT coordinator (BL464).

## For the coordinator to merge

Module maps:
- `modules-page-results.md`, CodeSelector.tsx: K11 (BL439) Shift+Page Up/Down and Shift+↑/↓ step ten codes with data
  (`keyStep`), Page Up/Down in the field; `jumps` (`CodeJumps`, `codeJumps`) → buttons `inl-code-maxinl` /
  `inl-code-maxdnl` (`data-to`); `stepCode(codes, code, d, n)`, `keyStep`, `codeJumps` now in export/inputs/choice.ts
  (re-exported). Words `inl.codesel.max.*` in inlLater.ts.
- `modules-page-results.md`, ArchBox.tsx: K11 (BL289) `useArch(…, more)`, `onCode` (a click on the strip), hover on
  the strip (`data-strip-code`), dataset `others`, `strip`, `stripY`, `stripH`, `stripX0`, `stripX1`.
  export/inputs/arch.ts: `AllanMore`, `archView(…, extra)`, `allanWords` `codeName` and `strip`.
- `modules-charts.md`: new [lib/inl/chart/allanMore.ts](../../lib/inl/chart/allanMore.ts) (K11, BL289): `allanOthers`,
  `allanStrip`, `stripBox`, `stripPanel` (panel `strip`, log y), `drawOthers` (`code:<c>`), `drawStrip` (`strip`),
  `stripIndexAt`; arch.ts: `AllanData.others`/`strip`, `AllanLayout.strip`, `AllanWords.codeName`/`strip`,
  `AllanInput.stripHover`.
- `modules-charts.md`, compareData.ts / compareDrift.ts / compareLayout.ts (K11, BL268, BL266): `DriftPoint.keyMs`,
  `ownFromMs`, `ownToMs`; `DriftMore`, `DriftReadings`; `DriftData.more`, `relative`, `diff`; `CompareInput.pickVisit`,
  `driftReadings`; words `codeOf`, `visit`, `visitAxis`; the layout's strip `visit` (own x, not `xFrom: 'main'`);
  traces `code:<c>`, `visit`; `drawVisit`.
- `modules-page-results.md`, CompareBox.tsx (K11): `useCompare(…, dopt)`, `VisitReader`, props `readVisit`, `onShow`;
  a click picks a Drift visit (`onClick`); the bar `inl-drift-visit` with `inl-drift-reading` and `inl-drift-show`;
  dataset `pickVisit`, `readings`, `visitY`, `moreCodes`, `driftDiff`, `visitMeans`, `y0`, `y1`, `plotY`, `plotH`.
  export/inputs/compare.ts: `DriftOptions`, `driftOf(…, pair)` (BL266: P − N from `PairedVisit`), `relativeDrift`,
  words `inl.cmp.driftDiff`, `driftMore`, `driftRel`. MoreChart.tsx: props `allanMore`, `drift`, `onShow`; `readVisit`
  through `x.overview` (1 024 columns) on the lane's clock. ResultCharts.tsx: state `allanMore`, `driftCodes`,
  `driftDiff`; Show ▾ `inl-chart-allan-others`, `inl-chart-allan-strip`, `inl-chart-drift-codes` (`DriftCodesField`),
  `inl-chart-drift-diff`; prop `onShow` (InlTool.tsx: `setFocus` and the Sweep). styles/InlResults.module.css
  `.visitBar`.
- `modules-harness-ui-2.md`: [ui-k11.mjs](../../scripts/harness/inl/ui-k11.mjs) (K11): `openFor`, `shots` (light and
  dark, ≤ 1 000 px), `areaCodeselK11` (BL439), `areaArchK11` (BL289), `areaDriftK11` (BL268, BL266), called by
  ui-codesel.mjs, ui-arch.mjs and ui-drift.mjs.

Backlog: BL439, BL289, BL268, BL266 done (done-inl.md, commits c129872d and 01f2273d). BL267, BL419, BL421, BL263 stay
open for a step K11b (above). backlog-sweep.md: K11 part done, K11b the four left.
