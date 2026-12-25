# Step K7p: the page for K7's engine results (BL286, BL285, BL287, BL271, BL272)

Done 2026-12-19 on `inl-dnl-3` beside K17 (the report). No plotter or studio file changed. Every new thing is off by
default, so today's views and every chart golden are unchanged; each is a choice in Show ▾ kept with the stage
settings (`StageEdit.arch`, components/Inl/stageEdit.ts `ArchEdit`): one undo entry named "{what}: on/off", in the
session file, the stored state and the settings link.

## What the visitor gets

- **BL285**: the pair (A − B) now has an Averaging chart: its differential's Allan curves, P − N of the paired readings
  (`diffAllan`; resultSources.ts puts it in the pair's `arch.allan`, so More ▾, the Export tab and the figure exports
  offer it). The note ends "P − N of 1349 paired readings (an unbroken stretch of 1349)" (A0/B0, code 32).
- **BL286**: Show ▾ on Averaging: **95 % bounds** (a faint band under the shown curve, trace `ci`, in the legend; the hover
  adds "95 % 73.4 µV … 85.6 µV, white, 324 degrees of freedom"; the note adds "16 readings beyond the clipping") and
  **Leave out readings beyond the clipping** (an engine setting, `InlSettingsV1.arch.allanClip`: the curves are made again
  with those readings as gaps; the note says "… left out"; off again gives the unclipped curves).
- **BL287**: Show ▾ on INL: **Weighted polynomial** (trace `wpoly`, dash-dot, named "Weighted polynomial, order 3
  (F-test), reduced χ² 205" on A0/B0's pair), and once it is on **AICc** and **Zero at the end codes** (engine settings
  `polySelect`, `polyEnds`; with both: order 3, reduced χ² 215). The order and reduced χ² are in the curve's name rather
  than the Inspector (the chart is where the curve is looked at; the Inspector has no polynomial section).
- **BL271**: Show ▾ on Up/down: **Bars on up − down** (k·u with Welch's degrees of freedom, or u with the bars set to u;
  the hover adds "± …") and **Keep the offset between directions** (the means with each run's offset kept; the note ends
  "offset between directions 20.0 mV ± …", or "(no bar: one run in a direction)").
- **BL272**: Show ▾ on Noise: for the pair **Differential and common mode** (P − N and (P + N)/2 per paired visit against
  the differential's level with their fits: A0/B0 135 µV + 55.0 ppm and 206 µV + 5.8 ppm, as notes-K7.md), and for every
  source **Batch-means ratio** (the note gives each series' median and largest with its code, "A − B: batch-means ratio
  1.12 (largest 1.56 at code 6)"; the hover gives each code's).

## What the owner should look at

- `scripts/harness/inl/out/k7p-allan-pair-ci-{light,dark}.png`: the pair's Averaging with the band (is the band too faint
  or too strong in Dark?).
- `k7p-inl-wpoly-{light,dark}.png`: the weighted polynomial's dash-dot line and its long name top left.
- `k7p-noise-pair-{light,dark}.png`: differential and common mode; the common mode is Okabe–Ito sky blue.
- `k7p-updown-flags-{light,dark}.png`: the flags fixture's Up/down with the offset in the note. The owner's A0/B0 runs
  all go down, so Up/down's bars are checked on a synthetic log in `lib/inl/k7p.test.ts` only.
- Whether a choice that makes the analysis again (the clipping, AICc, zero ends) belongs in Show ▾ or in the Inspector.

## B-JS

118.5 kB (117.6 before; bar 118.5): the INL chart's three boxes, their words (lib/ui/i18n/inlArch.ts), `ArchEdit` in
applyStages and readStages. Everything else is in the part `more` (moreShows.tsx, ArchBox, CompareBox, the inputs) with
its words in the new `lib/ui/i18n/inlLater4.ts` (Norwegian `inlLater4Nb.ts`), registered by
lib/ui/i18nRegister/inlLater.ts and in the Norwegian loader.

## Checks

- `lib/inl/k7p.test.ts` (7 tests): only the engine choices go to `InlSettingsV1.arch` and the protocol checks them;
  readStages keeps every choice and refuses wrong ones; the pair's Averaging from `diffAllan`, the band only when asked
  and the bounds holding the curve; clipping, AICc and zero ends reach the engine (zero at the last code to 1e-9); the
  `wpoly` trace and its name; Up/down on a synthetic log of two runs each way with ±0.2 LSB offsets (bars at ≥ 12 of 16
  codes, means unchanged by the bars, up − down ≈ 0 removed and ≈ 0.4 LSB kept, the note's 20 mV); the pair's `diff|cm`
  noise and the ratio note; Norwegian words.
- `scripts/harness/inl/ui-k7p.mjs`, called by areas arch, results, noise and settings (owner's A0/B0 paired, the
  `flags` fixture for Up/down): every check above in the browser, undo and redo, the link's `stages.arch`.
  `npm run ui -- --area arch,noise,results,settings,compare,bjs,a11y`: every check passes.
- Unit tests k7p, k7, k9, arch, chart/arch, chart/compare, noise, inputs, inputsE2b, session, look, worker/core and
  plot/golden on Node 22: 80 pass. `npm run typecheck`: pass. `npm run check:repo`: every K7p check passes (EN/NB
  parity, budgets); its one failure, a raw colour in `styles/InlExportTab.module.css:124`, is a parallel step's
  uncommitted Export-tab work, not K7p's. That step's half-done export files were in the builds the areas ran on.
- On the screenshots the weighted polynomial's name shows twice, top left on the plot and in the legend, as the
  2nd- and 3rd-order fits' names always have.

## Goldens

- `lib/inl/export/inputs-svg-e2b.json`: the four `arch/A − B/allan*` cases were "none" (the pair had no Averaging) and
  now hold the differential's chart (BL285, on purpose); inputsE2b.test.ts and inputs.test.ts say so. No other golden
  changed.

## For the coordinator to merge

- **Module maps**: modules-charts.md: chart/allanMore.ts `drawBounds`, `boundsRange` (trace `ci`); chart/arch.ts
  `AllanData.bounds`, `AllanWords.ci`; archMarks.ts `PolyOverlay.id`; results.ts draws an overlay with an id (`wpoly`)
  dash-dot. Trace ids: allan `ci`; inl `wpoly`; noise `diff`, `cm`. modules-page-results.md: moreShows.tsx's K7p items
  (`inl-chart-allan-ci`, `-allan-clip`, `-ud-bars`, `-ud-offset`, `-noise-pair`, `-noise-ratio`) and ResultCharts.tsx's
  (`inl-chart-wpoly`, `-poly-aic`, `-poly-ends`, `data-wpoly`); CompareBox `data-diff-bars`, `data-noise-ids`; ArchBox
  `data-bounds`, `-beyond`, `-clipped`, hover `data-alpha`, `data-edf`; export/inputs/compare.ts `noiseOf(…, cmName)`,
  `ratioNote`, `updownOf(…, interval, o)`, `DriftOptions.udBars|keepOffset|pairNoise|ratio`; export/inputs/arch.ts
  `AllanMore.ci|clip`, `noiseType`; resultSources.ts `diffArch`; stageEdit.ts `ArchEdit`, `ARCH_FLAGS`. modules.md:
  arch.ts `ArchSettings`, `polyInl(table, s)`, `analyseArchJob` `settings`, `analysePairArch(…, settings)`;
  protocol.ts `InlSettingsV1.arch` (`archCheck`); core.ts puts `arch` in the linearity key only when set; coreTicks.ts
  `linearityTicks(…, archSet)`, `pairLinearityTicks(…, archSet)`. modules-harness-ui.md: ui-k7p.mjs. Words:
  inlLater4.ts / inlLater4Nb.ts (modules-page.md's list of word files).
- **Backlog**: BL285, BL286, BL287, BL271 and BL272 are done (move to done-inl.md). Left for later, if wanted: the
  polynomial in the Inspector with every order's χ², F and AICc (`chosen.degrees`), the Python script and the report
  drawing the bounds, the weighted polynomial, Up/down's bars and the pair's noise (K17's files: `python.ts`,
  `pyspec/`, `report*`); the report's longer pages now get the pair's Averaging through `archView` (BL285) without
  a change there.
- **Sources**: NIST SP 1065 and Riley and Greenhall (PTTI 2004) are named in the band's tooltip only, not cited; add
  them to references.bib when the theory cites them (notes-K7.md).
