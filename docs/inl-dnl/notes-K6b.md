# Step K6b: uncertainty, part 1 (BL246, BL291)

Done 2026-12-19 on `inl-dnl-3`, from [notes-K6a.md](notes-K6a.md)'s plan; the owner's answer to question 10 (2026-12-19):
the drift model's term always on, no switch. Module lines: [modules-linearity.md](modules-linearity.md) (K6b),
[modules-harness.md](modules-harness.md) (check-coverage, check-drift, check-a3).

## What changed

- **BL246 (done).** `check-coverage.mjs` has 12 cases (keys for `--cov-cases`): the four of L4b, 4 and 6 long runs, a
  segmented DAC (2 thermometer MSBs over 4 binary bits, each of the 3 segments moving 0.4 mV a run), a 7-bit DAC on its
  even codes (`codeStep: 2`), offset (0.5 mV) and gain (50 ppm) changes alone with 2 and 3 runs, and the drift path:
  `path4` (4 short rising runs, random o(t), g(t), small bit changes; rising only, as a run change splits the turning
  code's visit of an up and down pair) and `pathO` (owner-like 3 runs, the last partial, random o(t) ≈ ±1 mV and
  g(t) ≈ ±0.6 mV over 60 h, the top bit's changes). The truth is taken on the table's codes (`truthOn`), DNL where a
  step spans the code step; `focus` reports the codes where a moved bit or segment switches on. The synth gained
  `DacSpec.thermometerMsbs`/`segmentErrorsV` and `LevelShift.gainPpm`/`segmentsV`. check.mjs checks each case's
  `bounds` at 24 seeds (about 3.5 min for all).
- **BL291 (done).** `lib/inl/linearityModel.ts`: the corrected level of code k carries a_k·(θ̂ − θ), a_k the mean model
  row of its visits as the pooled path weighs them; every bar of the corrected table adds gᵀ·Cov·g (levels, terminal
  and best-fit INL, DNL, the ideal line, offset and gain error) with the fit's residual df. **Welch–Satterthwaite
  guard:** adding a term with many df raises WS's df, so on A0 (run-to-run terms on 1–2 df) the plain rule *narrowed*
  the 95 % interval while u grew (A0 code 31: ±0.0274 → ±0.0203). `denWith` keeps the larger coverage factor of the
  bar without and with the term, so the term never narrows an interval (test). A near-singular fit (a level's part not
  finite or above the levels' span) is left out with a note. `UNCERTAINTY_MODEL` says o(t), g(t) are in the corrected
  bars; no page words changed (no page text said they were left out).
- `ref.py` (linearity form with `"model"`): M = A·Cov·Aᵀ in full, diag(R·M·Rᵀ) per line, the same guard; check-drift
  compares the corrected table of each case with it (synth, a partial-run synth, A0, B0, A0 − B0): 6·10⁻¹² – 4·10⁻¹⁰
  without the t factors (bar 1e-9), up to 3.6·10⁻⁹ with them (scipy 1.11.3, as notes-K5.md). check-linearity also
  compares `offsetU` and `gainU` now.

## Coverage at 200 seeds (95 % interval; INL terminal, best fit, DNL; at the focus codes)

D23's bars, the same before and after BL291 except the drift path (only that path has the model; a 3-seed run of every
case printed the same shares on the code before and after).

| case | P | A − B matched | focus P / A − B |
|---|---|---|---|
| drift, 2 long runs | 94.5, 93.4, 92.8 | 94.0, 92.9, 90.5 | 90.0 / 88.3 (31, 32) |
| drift, 3 long runs | 96.0, 95.6, 95.6 | 96.5, 96.2, 95.5 | 92.3 / 93.3 |
| no drift, 2 runs | 96.8, 96.5, 96.3 | 96.2, 97.0, 97.4 | 98.0 / 96.0 |
| no drift, 3 runs | 97.7, 97.1, 97.1 | 96.8, 97.0, 97.4 | 97.5 / 95.8 |
| 4 long runs | 96.3, 96.3, 96.7 | 96.9, 96.7, 94.6 | 93.3 / 94.0 |
| 6 long runs | 96.9, 97.0, 97.0 | 98.1, 97.9, 97.1 | 95.3 / 97.5 |
| segmented, 3 runs | 94.8, 94.2, 96.0 | 94.6, 94.2, 96.1 | 93.4 / 93.1 (15, 16, 31, 32, 47, 48) |
| code step 2, 3 runs | 95.3, 95.1, 95.5 | 95.1, 95.1, 95.9 | 92.3 / 90.8 (62, 64) |
| offset, gain alone, 2 runs | 97.3, 96.6, 97.3 | 98.7, 97.1, 97.6 | — |
| offset, gain alone, 3 runs | 96.8, 96.7, 97.5 | 98.6, 99.1, 97.6 | — |
| drift path, 4 short runs: before → after | 95.7, 97.1, 97.1 → same | — | 93.5 → 93.8 (15, 16) |
| drift path, owner 3 runs: before → after | 85.1, 88.5, 96.1 → 85.4, 88.6, 96.2 | 86.9, 90.4, 96.4 → 87.2, 90.5, 96.4 | 87.3 / 89.8 → same |

Every case but the owner-like drift path is within 95 ± 3 on average. The codes where the moved bit switches on are
under 92 % with 2 runs (88–90 %) and the code-step-2 differential (90.8 %), as K6a foresaw: **K6c's baseline**. Offset
and gain alone over-cover (A − B up to 99.1 %: D23's pooled − normalised term), K6c to measure whether it is still
wanted. **The owner-like drift path under-covers (85–87 % INL), and BL291 does not change that** (its term widens the
bars by under 1 % on that design): with the run changes alone and no drift at all (12 seeds), the pooled path covers
99 % and the corrected path 87 % (codes 24–39: 81 %), so o(t) and g(t) take up part of the runs' top-bit changes. A
run-clustered covariance of the coefficients (tried, then removed) widened some bars by 36 % and moved the coverage by
< 0.1 %. New item **BL584** for K6c.

## The owner's logs: drift-corrected bars, 95 % half-width at the largest |INL| (LSB)

| log | model | max \|INL\| | before → after | INL u wider (median, largest) | max \|DNL\| bar |
|---|---|---|---|---|---|
| A0 | o 4, g 0 | +0.1044 @31 | ±0.0274 → ±0.0288 | 14 %, 61 % | ±0.0622 → ±0.0623 |
| B0 | o 4, g 0 | −0.1072 @32 | ±0.0217 → ±0.0234 | 14 %, 61 % | ±0.0550 → ±0.0550 |
| A0 − B0 | o 4, g 0 | +0.1058 @31 | ±0.0247 → ±0.0262 | 11 %, 61 % | ±0.0587 → ±0.0587 |
| A3, B3, A3 − B3 | o 4/1/0, g 1/1/2 | −0.0907, −0.0894, +0.0890 | ±0.00012, ±0.00020, ±0.00007 = | 0.0 % | = |
| A8, B8, A8 − B8 | o 2/4/2, g 0/1/0 | −0.0871, −0.0861, +0.0856 | ±0.00018, ±0.00018, ±0.00011 = | 0.0 % | = |

Default (pooled) results do not change: goldens, check-py, check-tex and core pass with their values; only the
drift-corrected bars move (A3, A8: thousands of runs fix the model, the term is below 0.05 %).

## Checks

- `npm run check -- --dir "…\MEAS"` on Node 22: only the 10 known t-factor differences (3.1–3.7·10⁻⁹, scipy 1.11.3)
  fail; coverage at 24 seeds within every case's bounds (`runs6` and `path4` go up to 99.8 % at 24 seeds, so their upper
  bound is 99.9 %; `pathO` 80–99 %, `gain2`/`gain3` 90–99.9 %).
- `npm run a3` on A3/B3 and on A8/B8 (`--a3-dir …\Long\2 --a A8.CSV --b B8.CSV`): all checks pass (A3 44 s, A8 16 s
  analyse; values as notes-K1/K3).
- `npm run typecheck`; unit tests on Node 22 of drift, driftModelK6b, linearity, linearityNorm, linearityPairK5, synth,
  bitweights, fullscale, core, coreK5, session, arch: 71 pass. `driftModelK6b.test.ts`'s corrected-bars test fails on
  the code before K6b (checked against the pre-K6b build).
- Not run: `npm run ui` (no page file changed), the full `npm test`, `npm run verify`.
- `linearity.ts` is 39.7 kB: split it before K6c adds the run model there.

## What K6c starts from

- The cases and their 200-seed baseline above (`npm run check -- --coverage 200 --cov-cases …`, or all in ~40 min).
- Weak spots of D23: the moved bit's codes with 2 runs (88–90 %), the step-2 differential's (90.8 %), the over-cover of
  offset and gain alone (99 %), and the drift path on owner-like runs (BL584, 85–87 %).
- The run model on the corrected path must take the WS guard into account (`denWith`); the model term (`ModelTerm`)
  adds independently of it.
