# Notes K2: settling (BL518, BL519, BL520), 2026-12-18

Step K2 of [backlog-sweep.md](backlog-sweep.md). BL518 and BL519 are done; BL520 is measured and left open with a
proposed rule (below), because the rule trades readings on a quarter of the owner's visits for a bias the bar cannot
see.

## BL519: the long-dwell rule's bar (settling.ts)

The long rule counted a reading beyond 3σ of its visit's level line as unsettled. A visit's σ comes from the readings in
the fit (16 at a dwell of 30), so an extrapolated settled reading passes 3σ as often as Student's t with ν = k − 2
degrees of freedom does: 1 % at 16 readings, 2.4 % at 8, against the 0.27 % of a Gaussian. On the synthetic logs of S4
(200 ms, 64 codes of 96 mV, 0.1 mV white noise, readings on 75 % of the edges) the offsets outside the fit then showed
1.3–1.8 % beyond 3σ, over the rule's 1 % bar. Now each visit's bar is `tBar(ν)`, the t quantile of a two-sided
0.27 % (Cornish–Fisher to 1/ν⁴; within 0.1 % of scipy from ν = 8, 0.7 % at 4). The short rule (median dwell under 16,
the owner's A3 and A8) counts toward-less-away and keeps its bar of 3.

| Dwell (seed 5 / 7) | Trims before | Settled of the dwell before | Trims after | Settled after |
|---|---|---|---|---|
| 16 | 4/4, 4/4 | 8 | 1/0 | 15 |
| 20 | 5/5, 5/5 | 10 | 1/0 | 19 |
| 30 | 7/7, 4/4 | 16, 22 | 1/0 | 29 |
| 45 | 1/1, 1/0 | 43, 44 | 1/0 | 44 |
| 60 | 1/1, 1/0 | 58, 59 | 1/0 | 59 |
| 120 | 1/0 | 119 | 1/0 | 119 |

## BL518: trims per band of visit lengths (settlingBands.ts, new)

`settlingStage` (moved out of `stepsJob`; steps.ts shrank from 37 348 to 36 857 bytes) builds the spans, splits them into
bands by `lengthBands` (whole visits' lengths apart by more than 1.5× as the dwell classes, then groups of under
`MIN_BAND` = 32 whole visits, or with medians within a factor of 3, joined to a neighbour), runs `settlingJob` per band
and gives each band its trims. A band trims at least the lead and at most the trail of the band of longer visits (whose
profile sees more offsets and takes its levels from more readings: with τ = 60 ms a short band's own rule said 2/2 and
left 1 reading of 5). A visit takes the trims of its band (`trimsAt`, in `visitsOf` and in visitEdits.ts for split and
merged visits). `resolved.leadTrim`/`trailTrim` and the profile shown are the band's with the most readings;
`resolved.bands` (`TrimBand[]`, types.ts) is there only with two bands or more. A log of one band is measured exactly
as before. Fixed trims stay one pair.

4 short runs (5 a code) and 6 long (120), either order: before 1/1 for short-first (every short visit 3 of 4 settled),
after bands 5: 1/0 and 120: 1/0, every short visit keeps 4. (With BL519 alone the long band's trail is 0 here too.)

**Trade-off seen (for the owner):** where the noise is 1–1.5 % of a step, the long band's rule trims the trail (1/1)
and the short band's own rule does not (1/0): short visits keep 4 readings instead of 3, their scatter falls (rms 574 →
548 µV at 1 %), but the readings on an edge that the trail trim removed come back (BL520): bias toward the next level
−15 ± 13 → +38 ± 12 µV per short visit at 1 %, −23 ± 19 → +52 ± 19 µV at 1.5 % (8 seeds × 4 short + 6 long runs).
On a sawtooth this bias is the same for every code but the one after the retrace. The owner's logs are at 0.1 % and
show nothing of it (one band).

## Owner logs (default settings, through the core as a pair, before → after)

A0/B0, A3/B3 and A8/B8: every DNL and INL value, LSB, trims, settled readings, full runs, visit roles, clock and level
relation identical (max |ΔDNL| = 0). A3 and A8 have one band (visits of 3–7 readings); A0 and B0 have two (46 and 44
visits of 10 from the fast run, 105 and 104 of 1350), both 1/0, as before.

## BL520: a reading on an edge near the old level (open)

Measured where it matters, the owner's own logs, from the old visit's last settled reading against a clean reference
(the visit's second reading against the median of the other three), in σ_d toward the next level, on visits of 4 settled
readings:

| Log, edges | Last beyond 3σ_d | Reference beyond 3σ_d | Last beyond 5σ_d | Reference beyond 5σ_d |
|---|---|---|---|---|
| A3, new first reading settled (25 768) | 15.8 % | 2.0 % | 5.3 % | 0.5 % |
| A3, new first reading not settled (212 727) | 4.9 % | 2.3 % | 1.2 % | 0.5 % |
| A8, settled (11 892) | 15.7 % | 1.0 % | 4.0 % | 0.1 % |
| A8, not settled (84 256) | 4.3 % | 1.4 % | 0.7 % | 0.1 % |

So about 9 000 of A3's 260 592 visits (3.5 %) keep a reading on the edge, mostly 3–5σ_d (the visit's own 5σ clip takes
those beyond). Their bias is about 0.95 σ_d each, 0.023 σ_d over all visits: ≈ 2.6 µV ≈ 3·10⁻⁵ LSB, the same for every
code of a sawtooth but the one after the retrace, where it is about 3 SE of a code over A3's 4 000 runs. The non-Gaussian
tails (2 % of clean readings beyond 3σ_d, not 0.13 %) rule out a one-sided bar: trimming the last reading when it is
beyond 3σ_d toward the next level and the new first reading is settled trims 9 797 of A3's visits, 3 702 of A8's, and
on the A3-like synthetic moves the means' bias from −0.01 to −0.34 µV (the clean tail it takes is itself a bias); at
noise 0.7 / 1 / 1.5 % of a step it cuts the bias 21 → 2.7, 47 → 7.8 and 113 → 22 µV.

**Proposed rule, not built:** a symmetric test on the old visit's last settled reading only (|dev| beyond 3σ_d of the
median of the others, either way, trimmed), which leaves the edge where it is (S4's harm came from moving it) and takes
no bias from clean tails. Cost on A3: about 4–6 % of visits lose one of 4 readings (+1–1.5 % SE); gain: ≈ 3·10⁻⁵ LSB
at one code. On the owner's logs this is below every bar; at 1 % noise it is 1.4–2.7 SE. Whether to pay it is the
owner's choice (or a later step that weighs bias against the code's SE per log, as BL520 suggests). Implementing it
needs the next visit in `visitStats` (steps.ts, at its budget) or a pass after `visitsOf`, and the same rule in
visitEdits.ts.

## Checks

- `settlingBands.test.ts` (new): `tBar` against scipy; `lengthBands` (one band for A3-like lengths, two for A0's 41 × 10
  + 103 × 1350, not for 31 × 10, medians within 3× joined, cut visits not counted) and `trimsAt`; BL518 in both orders
  (bands 1/0 and 1/0, every short visit 4 of 4; before: 3 of 4); BL519 at dwells 16, 30, 60, seeds 5 and 7 (≥ 97 % of
  visits keep all but two; before: 8, 16 and 22 of 30); a short visit merged and split back in a two-dwell log equals the
  stage's (4 readings). Passes with settling, steps and visitEdits tests on Node 22.
- `npm run typecheck`, `npm run check:repo` (9 checks): pass.
- `npm run check -- --dir …MEAS` (A0/B0): 15 failures, none from K2: the 10 known t-factor differences (3–4·10⁻⁹,
  scipy 1.11) and 5 timing budgets (B-OWNER 1 878 ms, B-SETTING 158 ms, which reruns only the linearity, B-REDETECT,
  B-1M, the 10M cancel) on a loaded laptop. `detectSteps` timed on A0 and the 1M fixture, HEAD against K2, five runs
  each twice: 53–54 ms and 443–486 ms against 54–97 ms and 447–531 ms (the same within the machine's noise).
- `npm run a3` on A3/B3: all checks pass, the numbers of before to the last digit. On A8/B8: A 96.3184 mV −0.1721,
  B 96.3377 mV −0.1688, A − B 192.6563 mV −0.1704 (all at 31→32), B 19 038.6 ms ahead, −1.663 ppm, as notes-A8.md;
  only A3's two run-count checks fail, as expected.
- `npm test` on Node 22.24.0: 2 208 pass, 5 fail: the three known plotter budgets, `levels.test.ts`'s 16-bit levels
  stage at 3 185 ms over its 2 000 ms (levels.ts, not touched here) and the serial monitor's fire hose, both timing.

## For the coordinator to merge

- modules.md, after settling.ts: "K2: `tBar(ν)` (the long rule's bar of |z| under a visit's own σ, BL519)." New line:
  "[settlingBands.ts](../../lib/inl/settlingBands.ts) (K2, BL518): `lengthBands`, `MIN_BAND`, `settlingStage` (the
  steps job's settling stage: spans, a profile per band of visit lengths, the trims; the profile shown is the band's
  with the most readings), `trimsAt`, `Trims`. Test `settlingBands.test.ts`." steps.ts: "the settling stage in
  settlingBands.ts since K2; `visitsOf` takes each visit's trims by its length". visitEdits.ts: "split and merged
  visits take the trims of their band (K2)". types.ts: "`TrimBand`, `StepsResult.resolved.bands` (K2)".
- Backlog: BL518 and BL519 to done.md (K2, 2026-12-18). BL520 stays open: add "K2 measured it on A3/A8
  (notes-K2.md): ~3.5 % of visits keep a reading 3–5σ_d on the edge, ≈ 3·10⁻⁵ LSB at the code after the retrace;
  a symmetric 3σ_d test of the old visit's last reading is proposed, at 4–6 % of visits losing a reading; the owner's
  choice".
- New backlog candidate (page): the Steps inspector shows one pair of trims; with `resolved.bands` it should show each
  band's (dwell, visits, trims), and the fixed-trims fields say they apply to every band.
