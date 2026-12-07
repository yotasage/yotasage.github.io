# INL & DNL analyser: notes of step L2 (Steps, engine)

Done 2026-12-07 on `inl-dnl`. Module lines are in [modules.md](modules.md).

## What was built

- `lib/inl/steps.ts`: the steps stage as one generator, `stepsJob(view, mask, settings)`, which yields
  `StepsProgress` (stage, pass, done, total) after at most 65 536 readings of work; `detectSteps` runs it to the end.
  Detector of research-steps.md §3 with the changes below, segments, visits with their statistics (§5), dwell
  classes, the schedule (D21) and the trims.
- `lib/inl/settling.ts`: the edge-aligned profile (lead and trail, J = min(200, ½ median dwell)), the z rule and the
  exponential fit (§4). `lib/inl/robust.ts`: quickselect, median, quantile, median + MAD σ on scratch arrays.
- `lib/inl/synthCheck.ts` (truth comparison), `synthView` in `synth.ts`; 11 unit tests in `steps.test.ts` and
  `settling.test.ts`; `scripts/harness/inl/check-steps.mjs` (called by `npm run check`, `--perf` for timing).

## Defaults (`DEFAULT_STEP_SETTINGS`)

`w: 'auto'` (5, then clamp(⌊d_min/3⌋, 2, 32), at most three passes), `k: 8`, `minStep: 'auto'` (0.2 × the median
candidate step), `settling: {mode: 'auto', tolLsb: 0.1}` (or `{mode: 'fixed', leadS, trailS}`), `clipSigma: 5`,
`gapFactor: 5`, `placeOnSchedule: false`. Noise blocks of 1024 readings.

## Where the step differs from research-steps.md §3–4, and why

- **Candidates by prominence.** A run of scores of one sign is one candidate until the score dips below half its peak
  and rises to twice the dip. Without it, on A0 the fast run's edges chained into one: the noise block holding the fast
  run also holds the 1 µV level at 0 V, so the threshold was 13 µV and tiny score wiggles bridged the edges (BL239).
- **Edge position.** The most likely single change of mean (two-segment least squares over up to 4w readings each
  side, readings clamped to the two levels' range ± 10 % of the step so a spike cannot pull it) within ±w of the peak;
  then, for a sharp edge (one difference ≥ half the step), the reading after the largest difference within ±1 (§3.5);
  for a gradual one, the first reading that left the old level by max(3σ_d, 2 % of the step). The largest difference
  within ±w alone (§3.5) misplaced edges at 0.2 LSB noise and on slow exponentials.
- **Confirmation** uses the quieter side: merge when |Δ median| ≤ max(Δ_min, 6·√2·min(SE₁, SE₂)). With
  √(SE₁² + SE₂²), B0's ramp (σ 0.1 V) swallowed the first three visits of its fast run.
- **No 10 σ_d floor on Δ_min**: at 0.2 LSB noise it is 2 LSB and every 1-LSB step would be lost; the k·σ test and
  Δ_min cover it.
- **Transitional stretches**: neighbouring short segments are one stretch and the edges inside it are dropped.
- **Domains**: a flagged stretch longer than 3w ends a domain only when the selection leaves it out; with flags let in
  it is a visit like any other (with `VISIT_FLAGGED`).
- **z rule**: z against the prediction interval of a line through the visit's middle (drift and the line's own
  uncertainty), σ of the residuals within 5 robust σ; a settled offset allows max(1 %, twice the share of settled
  offsets, Poisson expectation + 3σ + 1) beyond 3σ and |median z| ≤ max(0.25, 3 SE of the median). The plain 1 % and
  0.25 gave trims of 5–20 readings on white noise.
- **Dwell classes** (visit level): sorted lengths split where one is more than 1.5 × the one before (D20's factor 3 is
  for runs, L3); cut visits (at a log end, part, gap or exclusion: `VISIT_CUT`) join their neighbour's class.
- **Schedule**: fitted on the dominant class when ≥ 80 % of its whole visits share one length ± 1; "missing" also
  lists a turnaround where the run repeats its last code (no level change, so no edge): L3 tells them apart by run.
- `settleS` is the fitted time to `tolLsb` (of the median step) + ½ reading (the edge falls on average half a reading
  before the first new reading).

## Measured (Node 26, workstation)

| Fixture | Edges within one reading | False | Means within 3 SE | Trims | Other | Time |
|---|---|---|---|---|---|---|
| synth-owner A / B | 201/201, 200/200 | 0 | 191/206, 198/206 (1/f noise, not in the truth) | 1/1 | schedule 1350 s | 98 / 53 ms |
| nonmono, flags | 125/125, 115/115 | 0 | 1/f: reported only | 1/1 | | 9 / 6 ms |
| 0.2 LSB white noise | 126/126 | 0 | 123/126 | 0/0 | w 32 | 9 ms |
| τ = 8 readings (10 ms) | 62/62 | 0 | 62/62 | 57/0 | τ 7.98 rd, 0.186 s vs 0.184 s | 10 ms |
| synth-1M (998 400) | 3315/3315 | 0 | | 2/1 | | 0.27 s |
| synth-10M (10 076 160) | 8190/8190 | 0 | | 3/1 | τ 0.49 rd (true 0.5) | 2.2 s (noise 0.25, detect 1.2, settling 0.24, visits 0.5) |

The owner's A0 and B0: see [test-files.md](test-files.md) "Steps (L2)": 104 long visits of 1349–1350 readings, steps
every 1349.81 s, trims 1 and 1, no exponential; edges 150 / 149 (every reading) and 149 / 147 (flags out), where L0 had
147 / 145 (the difference is explained there and the counts corrected). 25–35 ms per log.

## What L3 needs to know

- Use `StepsResult.visits` (in time order) with `mean`, `se`, `n`, `sigma`, `quality` and `dwellClass`; `classes`
  marks the dominant class. Visits with `VISIT_NOISY` (ramp pieces of the warm-up, σ ≈ 0.1 V) should stay unmatched.
- `segments` covers every domain; `transitional` and `flagged` segments hold no visit. `edges[].stepV` is the signed
  median step; `Visit.stepIn` is NaN at a boundary.
- The fast runs hold 39 visits of 10 readings plus one of 8 (where the run stopped) per log; A's 704-reading visit is two flagged holds
  joined (18.9 mV < Δ_min).
- Indices are view indices; times `view.tMs` on the log's own clock (apply `alignedTimes` for pairing, D19).
- L5 drives `stepsJob` with `next()` until a time budget is spent; the result holds typed arrays only in `noise.sigma`
  and the settling profile (transferable).
