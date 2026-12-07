# INL & DNL analyser: notes of step L3b (Pairs and clocks, engine)

Done 2026-12-07 on `inl-dnl`. Module lines are in [modules.md](modules.md); the owner's numbers in
[test-files.md](test-files.md) "The pair".

## What was built

- `lib/inl/pairs.ts` with its types in `pairTypes.ts`: `fitClock(ref, other)` (D19) and `analysePair(p, n)` (D18), one
  call each; 2 ms for the clock and 10 ms for the whole pair on the owner's logs (after steps and levels).
- 5 unit tests in `pairs.test.ts`; `scripts/harness/inl/check-pairs.mjs` (called by `npm run check`).

## How it works, and where it differs from research-steps.md §9

- **Vote**: every difference between up to 512 reference edges and all edges of the other log, in bins of the larger
  reading interval, split by sign relation (same or opposite step sign); a bin counts with its better neighbour. The
  2× rule of §9 is not used: on the owner's logs the next peak (one dwell away, the staircase is periodic) holds 100
  votes against 146. Instead the best 8 peaks are **refined** (one-to-one nearest-edge matching within 5 intervals,
  twice) and scored by matched edges + edges that agree in sign relation and in size (relative to each log's median
  step, within 15 %). The fast 10 s run and the run ends decide it: 147/147 against 103/96.
- **Offset and rate**: the offset is the median matched difference; the rate from a centred least-squares fit, kept
  only when > 3 SE **and** it moves the alignment by > ½ reading over the other log. Kept: `refMs` is the other log's
  time at the matched edges' centre, so `offsetMs` = −(mean difference) and `ratePpm` = (1/(1 + s) − 1)·10⁶.
- **Fallback**: fewer than 3 edges on a side or matches below 50 % of the smaller edge count → `method: 'header'`, the
  clock `{offsetMs: fallbackOffsetMs}`, a note. `useClock` replaces the fit for pairing (typed or nudged; the fit is
  still reported).
- **Visit pairs**: settled ranges overlapping in time on P's clock; readings paired to the nearest N reading within ½
  interval, one to one, both kept by their masks; 5σ robust clipping on the difference and the common mode; per pair
  P − N and (P + N)/2 with σ and batch-means SE (never below σ/√n), each side's mean and σ, r, lag and skew.
- **Relation and numbering (D22, new)**: the most common k_P + k_N (mirror) or k_N − k_P (follow) over the paired
  visits; codes are P's; pairs off the relation are marked `consistent: false`. Suggested when ≥ 80 % of edges coincide
  and ≥ 90 % of paired visits follow the relation. Without any overlap the relation is assumed mirrored (a note) and
  only the pooled-separately inputs exist.
- **Per code**: `matched` is the n-weighted mean of the consistent pairs in P's dominant run class (D20) with
  SE = √Σ(nᵢ·SEᵢ)² / Σnᵢ; `pooled` is P's and N's `Level.value` and SE from L3a and their difference and mean.

## Owner's numbers (harness)

B's clock 8 h 02 min 53 s ahead (`offsetMs` −28 973 002), matched differences 28 971.000 … 28 974.002 s, rate
+1.96 ± 0.73 ppm (not significant, 0.27 readings over the log): offset only, residual 0.45 readings rms (2.00 max); 147
of 149/147 edges matched, steps opposite. Levels k ↔ 63 − k in 100 % of 142 paired visits; suggested. 146 paired visits
(104 long), 139 203 readings paired, skew median 1 ms. Common mode median −3.02990 V, −3.03044 … −3.02934 V; r median
0.69; σ(P − N) = 0.75 × √(σP² + σN²). Differential −6.05918 … +6.05986 V, end-point LSB 192.3657 mV, matched and
pooled within 6.45 µV (0.75 × the pooled SE; test-files.md's 0.3 µV used L0's trims and per-side clipping).

## What L4 needs to know

- The pair's default result is the differential per code from `PairResult.codes[k].matched` (or pool `pairs` itself by
  run for D9's per-run results: each `PairedVisit` has `pRun`, `dominant`, `count`, `diff`, `diffSe`, `cm`, `cmSe`).
  The pooled-separately alternative is `codes[k].pooled`.
- Codes are P's (`levels[k].code` of P); N's level is `codes[k].nLevel`. Swapping P and N renumbers by the new P and
  fits the other clock (BL242).
- `fit.clock` is N's `LogClock`; apply it with `correctedTimes` (or `alignedTimes` in logs.ts) for display.
