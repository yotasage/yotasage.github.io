# INL & DNL analyser: notes of step L4b (Bit weights and error-bar coverage, engine)

Done 2026-12-07 on `inl-dnl`. Module lines are in [modules.md](modules.md); the decision is D23 in
[decisions.md](decisions.md); the owner's numbers in [test-files.md](test-files.md) "Error bars and bit weights (L4b)".

## What was built

- `lib/inl/bitweights.ts`: least-squares bit weights of a binary DAC (or typed thermometer MSBs and binary LSBs),
  fitted on the levels less the terminal line (well conditioned), errors in LSB, the residual INL, the share explained
  (1 − rms residual / rms INL), every run's own weights on the same line and the change per weight between runs.
- `lib/inl/linearity.ts`: the D23 error bars (below); `robust.ts` gained Student t (`studentT975`).
- Tests: `bitweights.test.ts` (4), `linearity.test.ts` (+1); harness: `ref.py` computes the new bars, df, t factors
  (scipy) and the bit weights independently (full matrices, numpy least squares), worst difference 4.3·10⁻¹⁰;
  `check-coverage.mjs` runs the coverage study (24 seeds per case in `npm run check`, `--coverage N` for more).

## The uncertainty model (D23)

L4a's bars were within-visit noise only (6–8 µV) while the owner's runs differ by up to 1.35 mV. Now every bar is
within-visit noise plus a run-to-run variance per visit (method of moments: the visit means' sample variance less their
mean squared SE), measured on the levels for the level bar and the ideal line, after each run's own line (each run
fitted onto the pooled levels) for INL and DNL, and run by run on the steps for DNL. A code takes its own estimate
(v − 1 df) when it is the larger, else the one pooled over the codes, which also covers codes measured once (only
with one visit per code everywhere is the bar within-visit noise only, with a note). Why both: Student t on a code's
own two visits alone gives k = 12.7 for every code; the pooled estimate alone misses the codes whose bit moved.

DNL needed more: steps of one **carry order** (the bits that switch there) share their run-to-run change, so their
pooled estimate has the df of its runs, not of its steps, and an order's estimate can come out near zero by chance
(Welch–Satterthwaite then gives k ≈ 2): each order's estimate is floored at the second smallest of the orders'. Tried
and dropped: pooling all steps (o5's top bit widened every step: 99 %), the median as floor (98.8 %), Student t on
the runs' steps as a least interval (99.9 % without drift), moderated variances (INL fell to 87 %). Pooling runs that
hold different codes adds the pooled-minus-normalised INL/DNL as a term (offset and gain drift between partial runs).

## Coverage (share of codes whose true INL/DNL lies in the 95 % interval; truth: the DAC's expected transfer)

Owner-like pairs, random run changes per long run (offset 0.5 mV, top bit 0.6 mV, other bits 0.05 mV), temperature
drift with a 31 h period, 1/f noise; P and the matched differential; 200 seeds per case:

| case | before (L4a bars) INL / DNL | after INL terminal, best / DNL |
|---|---|---|
| drift, 2 long runs, P | 12.6 % / 22.5 % | 94.4 %, 93.8 % / 92.6 % |
| drift, 2 long runs, A − B | 12.3 % / 23.6 % | 92.7 %, 91.6 % / 89.9 % |
| drift, 3 long runs, P | 90.9 % / 78.0 % | 95.4 %, 95.3 % / 95.7 % |
| drift, 3 long runs, A − B | 91.0 % / 74.4 % | 96.2 %, 95.6 % / 95.6 % |
| no drift (2 and 3 runs, P and A − B) | 94.5–96.3 % / 93.8–97.1 % | 96.5–97.6 % / 96.3–97.4 % |

The truth is the expected transfer rather than each code's value at its own visit times: with the latter a code seen
in two runs has no run-to-run error at all, and the owner's question (what is the DAC's INL, given that it moved 1 mV
between runs) would get 6 µV bars. Every case meets 90–98 % except the two-run differential's DNL at 89.9 %, at the edge (codes of one seed share its run
changes, so 200 seeds still leave about ±1.5 %; BL247 would narrow it). A 24-seed check moves by a few per cent;
`npm run check` asserts 88–99 % with drift and below 99.9 % without.

## The owner's numbers (A0, B0; terminal line; ±u, 95 % interval)

- A: max |DNL| −0.207 ± 0.0052 LSB (±0.066, k 12.7, one carry-order-5 step seen in two runs), max |INL| −0.106 ±
  0.0027 LSB (±0.0068); B: −0.204 ± 0.0046 (±0.058), −0.108 ± 0.0030 (±0.012); A − B matched: −0.206 ± 0.0049
  (±0.062), +0.104 ± 0.0035 (±0.016). Run-to-run SD per visit after each run's line: 195 µV (A), 167 µV (B).
- Bit errors b0…b5 (LSB): A +0.016, +0.023, +0.019, +0.030, +0.013, −0.105 (explains 97.1 %, residual 1.67·10⁻³);
  B +0.016, +0.022, +0.018, +0.031, +0.015, −0.103 (96.0 %, 2.29·10⁻³), as L0's fit in test-files.md. Run 2 − run 1:
  bit 5 moved +0.958 mV in A (offset −0.973 mV) and +0.632 mV in B (offset −0.834 mV), the differential's +1.594 mV.

## For L5 and later

- L5: `analyseBitWeights(result)` is cheap (O(codes·bits²)); run it after linearity in the same slice.
- The page (L6) should show ±u by default and the 95 % interval on hover, with the source of each bar (own, pooled,
  within only), the bit-weight table per run and the bit that moved; k = 12.7 needs a word ("two runs").
- BL246 (wider coverage study), BL247 (a bit-weight model of the run change for INL bars), BL244 (narrowed).
