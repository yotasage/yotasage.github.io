# Step K6c: uncertainty, part 2 (the run model: BL247, BL244, BL884)

Done 2026-12-19 on `inl-dnl-3`, from [notes-K6a.md](notes-K6a.md)'s method and [notes-K6b.md](notes-K6b.md)'s cases;
the owner's answers to questions 9–10 (2026-12-19): the run model's honest bars by default from two runs, with a note
that one more run narrows them about 3×. Module lines: [modules-linearity.md](modules-linearity.md) (K6c),
[modules-harness.md](modules-harness.md) (check-linearity, check-coverage).

## What changed

- **Split first** (commit 658df347): `linearityTable` and its helpers moved unchanged from `linearity.ts` (39.7 kB) into
  `linearityTable.ts`; the full results on A0/B0 and A8/B8 hashed byte-identical before and after.
- **BL247 (done).** `lib/inl/runModel.ts`: each included run's levels after its own line (the shape observations),
  as deviations from the mean over the runs on the codes two or more hold, fitted per run on the bit design (bitweights.ts'
  columns; `LinearitySettings.bitModel`, which the core fills from the bit-weight settings, so a typed segmented DAC is
  fitted with its segments); Σβ the full sample covariance (R − 1 df), ψ the pooled residual on (N − R·p)(R − 1)/R df;
  per run (or visit outside runs) and code its share W of the pooled level. The measured lines' INL bars and the bit
  weights' `errorU` take it (t(R − 1) when the runs' term is the larger, else Welch–Satterthwaite); D23's INL bars stay
  in `inlUD23`/`inlKD23`. DNL keeps D23's variance (the per-run steps by carry order): the run model's DNL was tried
  and was no better (40 seeds), worse on the segmented differential.
- **The pooled − normalised term** (runs holding different codes) is a known size, not a draw: added in quadrature to
  the variance it raised Welch–Satterthwaite's df and shrank the run model's t(1) (A0-like: 92.5 %), left out it
  under-covers offset and gain alone (30 %), added linearly 83–93 % there. It now joins as 95 % widths in quadrature
  (`kJoin`: (k·u)² = (t·√a)² + (1.96·d)²), for INL and DNL (`dnlKD23` keeps D23's DNL factor).
- **BL244 (done).** `linearVariance(model, c)`: the variance of any linear function of the levels (the covariance
  between codes, without an L × L matrix); the table uses its O(entries·p) terminal and best-fit forms
  (`runModelLines`, sliced). `UNCERTAINTY_MODEL`: the LSB's own uncertainty adds under 10⁻⁵ LSB (K6a: 4·10⁻⁶ at A0's
  mid-scale) and is left out.
- **BL884 (done).** The drift-corrected path under-covered because o(t), g(t) leave each run a smooth pattern in the
  code (within a run the code follows time), which a bit design puts in ψ. The corrected path's run model adds Legendre
  columns of degree 2 … max(offset degree, gain degree + 1) over the codes the runs share (held at their end value
  beyond, else a partial run's polynomial blows up: A0's corrected bar was ±0.29 LSB before that clamp).
- `ref.py`: `run_model`/`rm_var` (dense W, numpy least squares per run, rank-kept columns, explicit sums per line);
  check-linearity and check-drift compare the INL bars, D23's, the model's summary and the bit weights' `uModelV`, `k95`.
- Goldens changed on purpose (bars): `inl-owner-all`, `dnl-owner-carries`, `bits-error`, `compare-pair-over`,
  `compare-pair-side`, `compare-pair-narrow` (checked on HEAD's chart code with only the engine files changed).

## Coverage at 200 seeds (95 % interval; INL terminal, best fit, DNL; at the moved bit's codes)

Run model (after) and D23 (before, the same seeds). P / A − B matched.

| case | after: INL T, INL B, DNL | focus | before (D23): INL T, INL B, DNL | focus |
|---|---|---|---|---|
| drift, 2 long runs | 97.7, 97.4, 93.4 / 97.3, 97.6, 91.1 | 98.3 / 97.8 | 94.5, 93.4, 92.8 / 94.0, 92.9, 90.5 | 90.0 / 88.3 |
| drift, 3 long runs | 96.9, 96.9, 95.9 / 97.2, 97.0, 95.7 | 96.0 / 95.8 | 96.0, 95.6, 95.6 / 96.5, 96.2, 95.5 | 92.3 / 93.3 |
| no drift, 2 runs | 97.5, 97.4, 96.3 / 96.4, 97.9, 97.4 | 97.0 / 96.8 | 96.8, 96.5, 96.3 / 96.2, 97.0, 97.4 | 98.0 / 96.0 |
| no drift, 3 runs | 97.5, 97.7, 97.1 / 96.3, 97.7, 97.4 | 96.8 / 96.0 | 97.7, 97.1, 97.1 / 96.8, 97.0, 97.4 | 97.5 / 95.8 |
| 4 long runs | 96.7, 96.5, 96.8 / 97.1, 96.8, 94.7 | 94.8 / 97.0 | 96.3, 96.3, 96.7 / 96.9, 96.7, 94.6 | 93.3 / 94.0 |
| 6 long runs | 96.1, 95.9, 97.1 / 97.5, 96.8, 97.2 | 95.5 / 97.8 | 96.9, 97.0, 97.0 / 98.1, 97.9, 97.1 | 95.3 / 97.5 |
| segmented, 3 runs | 96.5, 95.0, 96.3 / 96.2, 95.1, 96.3 | 97.5 / 96.6 | 94.8, 94.2, 96.0 / 94.6, 94.2, 96.1 | 93.4 / 93.1 |
| code step 2, 3 runs | 96.3, 96.4, 95.5 / 96.6, 96.4, 96.0 | 96.8 / 95.3 | 95.3, 95.1, 95.5 / 95.1, 95.1, 95.9 | 92.3 / 90.8 |
| offset, gain alone, 2 runs | 97.0, 96.7, 97.4 / 98.7, 97.4, 97.7 | — | 97.3, 96.6, 97.3 / 98.7, 97.1, 97.6 | — |
| offset, gain alone, 3 runs | 95.0, 96.6, 97.5 / 97.6, 98.8, 97.6 | — | 96.8, 96.7, 97.5 / 98.6, 99.1, 97.6 | — |
| drift path, 4 short runs | 97.5, 97.7, 97.1 | 97.0 | 95.7, 97.1, 97.1 | 93.8 |
| drift path, owner 3 runs | 98.4, 96.6, 96.2 / 98.0, 96.5, 96.4 | 98.0 / 97.5 | 85.4, 88.6, 96.2 / 87.2, 90.5, 96.4 | 87.3 / 89.8 |

Within the bar (95 ± 3, focus ≥ 92 %): every INL share and every focus share, and the drift path (BL884). Outside it:
**DNL of `temp2`** (93.4 / 91.1, D23's own as in K6b: new **BL887**), and over-coverage by under 1 % in three places:
offset and gain alone A − B (98.7, 98.8: the pooled − normalised term, as D23's), the owner-like drift path's terminal
INL (98.4: the smooth columns on t(2)). Pure synth without the pipeline (K6a's design, 300 seeds): 2–4 full runs
94.2–95.0 %, partial runs 97.1–97.9 % (D23 89–92 % at codes 31, 32). check.mjs's 24-seed bounds: `temp2`, `runs4`,
`pathO` now 88–99.9 %.

## The owner's logs: 95 % half-width at the largest |INL| (LSB; values unchanged, hashed)

| log | max \|INL\| | pooled before → after | drift-corrected before → after | top bit's error ± |
|---|---|---|---|---|
| A0 | −0.1063 @32 (corr. +0.1044 @31) | ±0.0097 → ±0.0320 (k 2.49 → 8.67) | ±0.0288 → ±0.0612 | −0.1054 ± 0.0100 → ± 0.0319 |
| B0 | −0.1078 @32 | ±0.0089 → ±0.0293 | ±0.0234 → ±0.0641 | −0.1034 ± 0.0066 → ± 0.0289 |
| A0 − B0 | +0.1043 @31 | ±0.0094 → ±0.0304 | ±0.0262 → ±0.0627 | — |
| A3, B3, A3 − B3 | −0.0907, −0.0894, +0.0890 | ±0.00012 =, ±0.00020 → ±0.00021, ±0.00007 → ±0.00008 | ±0.00012 → ±0.00013, ±0.00020 → ±0.00026, ±0.00007 → ±0.00008 | 0.0001 = |
| A8, B8, A8 − B8 | −0.0871, −0.0861, +0.0856 | ±0.00018 =, ±0.00018 → ±0.00017, ±0.00011 = | =, ±0.00018 → ±0.00019, = | 0.0001 = |

A0's ±0.032 is K6a's estimate (±0.033): the top bit's change seen once, t(1) = 12.7 on the run term. Max |DNL| bars
move only through the join (A0 ±0.0657 = ). A3/A8 (4072 and 1607 runs): t ≈ 1.96, the bars within ±0.00006.

## Timing (A8/B8, linearity stage)

Before → after: 11.3 → 11.7 s; its longest step 81.5 → 99.5 ms (≤ 140 ms). The run model's pieces are sliced (fit,
lines, bit weights); warm they take 1 / 0.3 / 0.4 ms on the 1M fixture and 7 / 4 / 6 ms on 10M, their first call
(JIT) 16–64 ms. 10M's linearity longest step 47 → 57 ms in this thread.

## Checks

- `npm run check -- --dir "…\MEAS"` (Node 22): only the 10 known t-factor differences (3.1–3.9·10⁻⁹, scipy 1.11.3);
  without them every table, run model and bit weight within 7·10⁻¹⁰ of ref.py; goldens, check-py, check-tex, core pass.
- `npm run a3` on A3/B3 and A8/B8: all checks pass (analyse 42 s, 16 s).
- Unit tests (Node 22): `runModel.test.ts` (new; its t(1) and bit-weight tests fail on the code before), linearity,
  bitweights, linearityNorm, linearityPairK5, driftModelK6b (compares with the smooth columns), drift, core, coreK5,
  arch, session, k10, fullscale, synth: pass. Typecheck: only `lib/inl/k12.test.ts` (another step's, untracked) fails.
- Not run: `npm run ui` (no page file changed), `npm run verify`.

## For the coordinator (page words; K11 held these files)

- `lib/ui/i18n/inlLater.ts` `inl.lin.narrow` (the Inspector's Linearity note): "With few runs the 95 % interval is wide
  (k is large for few degrees of freedom): with two runs, one more run narrows the INL bars about 3×." NB: "Med få
  runder er 95 %-intervallet bredt (k er stor for få frihetsgrader): med to runder gjør én runde til INL-stolpene
  omtrent 3× smalere."
- `lib/ui/i18n/inlLater2.ts` `inl.rep.bar95` (report): "…of the within-visit noise plus the variation from run to run:
  for INL the runs' changes of the bit weights, which move every code holding a bit together (Student t on runs − 1
  degrees of freedom: with two runs, a third narrows them about 3×), for DNL each step's change from run to run; on
  synthetic logs like these they covered about 95–99 % of the true INL and 91–98 % of the true DNL. …" (and the same in
  `inlLater2Nb.ts`); `inl.rep.barU` likewise. The status note (`inlPage.ts`, `inlPageNb.ts`): "90–96 %" → "95–99 % of the
  true INL and 91–98 % of the DNL".
- `lib/inl/chart/arch.ts` (bits chart, line ~87): the error bars are `kOf(interval) × errorU` with k = 1.96; with the
  run model use `w.k95 ?? 1.96` (two runs: 12.7).
