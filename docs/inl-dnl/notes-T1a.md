# INL & DNL analyser: notes of step T1a (phase 9, the figure frame and the data of ranks 1–10)

Scope and "done when": [milestones-6.md](milestones-6.md) T1a; the figures: [notes-T0.md](notes-T0.md) §2; module
lines in [modules.md](modules.md) "lib/inl/theory/".

## What was built

`lib/inl/theory/`: `frame.ts` (scales, ticks by lib/plotter/ticks.ts, paths, numbers per locale, `figCanon`),
`figures.ts` (`THEORY_FIGS` of all twenty, `figNumbers`, `FIG_REF`), `figCheck.ts` (`figProblems`), and the data of
`anatomy`, `lines`, `sum`, `offsetGain` (`linesFig.ts`), `visits`, `runTerm` (`poolFig.ts`), `weights`, `carry`
(`bitsFig.ts`), `allan` (`noiseFig.ts`), `ramp` (`adcFig.ts`), with seven test files (`npm test`: 18 tests).
`scripts/harness/inl/check-theoryfig.mjs` (check.mjs 7d2): `allan` through `ref.py arch`, `ramp` at all seven
positions through `ref.py adc`, both 3.9e-15 and 1.2e-16 relative worst.

Inputs chosen (seeds searched so the pictures say what the captions say): anatomy levels in hundredths
(`(100k + e + 5i)/100`, so δ = −1.35 makes code 4's step exactly flat: DNL = −1, "not monotonic at code 4", as
`linearityTable` counts it); visits seed 7 (no settled reading is clipped by the steps stage's 5σ rule, so a simple
mean equals `visitMeasurer`); runTerm seed 4 (the narrow bar misses and the wide bar covers the truth on all five
codes); ramp ADC seed 156 (wide code 24, true DNL +0.50, far from missing code 11); allan seed 14, σ 30 µV and a
1.2 µV random walk (minimum at m = 45, 6.3 µV).

## For T2 and later steps

- Call: `anatomyFig()`, `linesFig()`, `offsetGainFig()`, `visitsFig()`, `runTermFig()`, `weightsFig()`,
  `carryFig()`, `allanFig()` (memoised); `sumFig(δ)` takes the slider's value in LSB (`SUM_SLIDER`: −1.6 … 1.0, step
  0.05; rounded by `sumIndex`, cached per position); `rampFig(pos)` takes the index into `RAMP_SAMPLES`
  (10³, 3·10³ … 10⁶; `RAMP_DEFAULT` 2 = 10⁴), cached per position. A step to 10⁶ takes about 30–70 ms once.
- `FigData`: `panels[]` (one SVG each, view box 340 × 220), each with `plots[]` (`rect`, `x` axis or null, `y` axis,
  `zeroAt`) and `items[]` in view-box units; `values` (labelled numbers, `valueText(v, loc)`), `series` (the numbers
  drawn, for `data-v` and the harness's reference JSON), `keys` (word keys `inl.th.fig.<id>.<key>`, axis labels,
  panel titles `titleA`/`titleB`, readouts). Words fill `{name}` from the item's `vals`, then `values`
  (`fillWords`); visits' run labels use `vals.n`. Readout keys: `sum` adds `slider`, `readout` and `mono` or
  `nonMono` (by `values.monotonic`), `ramp` adds `slider`, `readout`.
- Items: `path` (`d`), `circle`, `text` (`x`, `y` = baseline, `anchor`, `size` default 11, `key` or literal `text`).
  `role` names the look (line, dash, dotted, dot, hollow, ring, cross, fill, band, errbar, guide, zero, arrow, head,
  brace, leader, text, num, mono); colour is `c` (index into `DEFAULT_PALETTES[theme]`'s log order) or `tone`
  (accent, bad, muted, ink); neither: ink.
- Axes the page draws itself: the rect on `--pl-canvas`, grid at `ticks[].at`, labels by `tickText(t, loc)` (Y
  end-anchored left of the rect, X under it), `minor` positions, the axis words by `key`, a zero line at `zeroAt`.
  The top plot of `sum` has no X labels (`x: null`).
- `figProblems` checks anchors only for words; their widths in EN and NB are for the browser area `theoryfig`.
  Label places were set by reckoning, not looked at: T2 and T3 should move any that collide (a change of geometry
  changes the figure's hash: rewrite it in `figures.test.ts` `HASHES` and say so in the step's notes).
- Hashes: sha256 of `figCanon(fig)` (numbers to 1e-9) for the ten figures plus `sum` at −1.35 and `ramp` at 10⁶, the
  same on Node 26.12.1 and 22.24.0. Only `exp10` powers of ten; Math.log/exp/sin/cos are fdlibm in both V8s.
- Time (Node 26, cold, one process): the ten figures' data 33 ms in `npm test`, 55 ms on Node 22; per figure warm
  1–9 ms, `allan` 27 ms cold. D72's 30 ms is measured on the page by T2; compute each figure when it is first drawn.
- Imports reach synth.ts, robust.ts, arch.ts (with hints.ts and noise.ts), adc/histogram.ts (with transitions.ts,
  gain.ts), adc/synth.ts and lib/plotter/ticks.ts: the part `theory` relies on tree shaking; T2 measures it (D72).
- Doc housekeeping: plan.md was 43 kB at the start (check:repo failed); the finished rows of phases 5–6 moved to
  [plan-done.md](plan-done.md).

## Left for later

- `ramp`'s readouts: `maxDnl` leaves the missing code out (it is −1 at every n); `maxErr` (largest |measured − true|)
  against `beta99` is the clearer lesson; T3 picks which to show.
- Ranks 11–20 (T1b), with `fullscaleFig.ts`.
