# INL & DNL analyser: notes of step L4a (Linearity, engine)

Done 2026-12-07 on `inl-dnl`. Module lines are in [modules.md](modules.md); the owner's numbers in
[test-files.md](test-files.md) "Linearity (L4a)".

## What was built

- `lib/inl/linearity.ts` with its types in `linearityTypes.ts`: `analyseLinearity(steps, levels, settings)` for a log,
  `analysePairLinearity(p, n, pair, settings)` for a pair; one call each (under 2 ms for the owner's pair).
- 5 unit tests in `linearity.test.ts`; `scripts/harness/inl/ref.py` (numpy, from research-methods.md's definitions)
  and `check-linearity.mjs` (called by `npm run check`).

## How it works

- **Records**: a visit's mean at each code its level holds, once per run holding the visit (`levelRecords`); for a pair,
  one per consistent paired visit (`pairRecords`, P's codes, D22). Pooling takes each (visit, code) once from its
  first included run. Included by default: the runs of the dominant dwell class (D20); codes only other classes visit
  are left out with a note (`findLevels` falls back to them; L4 does not mix classes silently).
- **Levels (D8)**: weighted mean (readings, or visits); within SE √Σ(wᵢ·SEᵢ)²/Σw with Welch–Satterthwaite degrees of
  freedom (a visit's df from its batch count); between SE √(v/(v−1)·Σwᵢ²(xᵢ − x̄)²)/Σw with v − 1. The bar `u` is the
  between SE with three or more visits when it is larger, else the within SE; with two visits the half-difference is
  `runToRun`, beside the bar.
- **Lines (D10)**: terminal (through the end codes; INL there exactly 0), best fit (unweighted least squares), ideal
  (typed bits, full scale, FSR/M or FSR/(M − 1), zero, sign). DNL per step between neighbouring measured codes, spread
  over a gap (span > the code step); RMS DNL weights a step by its span. % FS on the typed full scale, else the measured
  span. Offset error at the lowest measured code; gain error signed so a short span is negative either way.
- **Uncertainty**: DNL from both levels; terminal INL with the end points' coefficients; best-fit INL from the hat
  matrix in O(L) (checked against the full matrix in a test and by numpy). Left out: the LSB's own uncertainty and the
  covariance of codes within one run (BL244). `UNCERTAINTY_MODEL` says so in words.
- **Runs (D9)**: every run gets its own table; `normalised` fits each run onto the pooled levels (y = a + b·x, at least
  3 common codes) and pools the corrected means. Run differences are against the included run before it in time.
- **Pair**: P and N on their own codes, N on P's codes (inverting), matched differential with per-run results, pooled
  separately (P − N per code, bars in quadrature; table only, BL245), common mode per code with its slope.

## For L4b and L5

- L4b: the coverage study should use `table.terminal.inlU`/`dnlU`; with the owner's two long runs no code takes the
  between SE, so the bars are within-visit only while runs differ by up to 1.35 mV: the study decides whether the
  run-to-run term must enter the bar. Bit weights can fit `table.terminal.inl` and each run's table.
- L5: the stage is cheap (O(codes + visits)); run it in one slice after levels and pairs.
