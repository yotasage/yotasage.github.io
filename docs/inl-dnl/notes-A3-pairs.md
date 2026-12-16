# Notes: levels, linearity, pairs and speed on A3/B3 (2026-12-14)

The owner's logs `A3.CSV` and `B3.CSV` ([test-files.md](test-files.md), "A3 and B3") hold 1.3 M readings each: a
64-code sawtooth at 1 s per code read every 200 ms, about 4 070 runs over 72 h. Two sessions worked on them together
on branch `inl-dnl-3`: the steps stage is in [notes-A3-steps.md](notes-A3-steps.md); this note covers everything after
it (levels, linearity, the pair's clock) and the speed. Each session reviewed the other's diff before the commits.

## What was wrong after the steps stage

| Symptom (A3 + B3, steps typed in as w = 2 and fixed trims of 0.2 s) | Cause |
|---|---|
| Analysis took 294 s; one step of 126 s with no progress | `linearityOfRecords` called `grouped(records, r => r === run)` for every run: 4 085 runs × 260 k records. Every per-run table also asks `studentT975` (a Newton search over the incomplete beta) for each level and step: 4.1 M solves per log, 144 s in all. `findLevels` filtered each code's visits with `vs.filter(i => list.some(…))`: about 4 000² per code, 14 s. The clock vote counted 512 × 260 k differences in a `Map`: 27 s. |
| `Maximum call stack size exceeded` once the edges were right | `Math.min(...x)` / `Math.max(...x)` over arrays that grow with the log (here 260 k values): steps.ts (fixed in the steps note), levels.ts, linearity.ts, arch.ts, reference.ts. |
| A's INL ±2.8 LSB, 1 074 "placed by run position with a near tie" notes, 4 085 runs (about 4 072 real) | A quarter of the visits marked few or noisy by the steps stage (fixed there) left holes in the runs. With the steps fixed: 4 072 runs, no notes. |
| The pair not suggested ("mirror in 69 %"), clock 1 659 s | With an edge every second every whole-second offset matches the edges; the vote's peaks are all alike. With the steps fixed the fit is stable (below) and the pair is suggested. |

## What changed

- `lib/inl/linearity.ts`: `linearityOfRecords` groups the records by run once (`byRun`); the per-run `grouped` sees only
  its run's records, in the same order, so the tables are the same. The step-terms df and the per-code range use
  `maxOf` / `minOf`. The file is 40 871 B of the 40 960 B budget (BL515).
- `lib/inl/robust.ts`: `minOf` / `maxOf` (any length; NaN in gives NaN, an empty list ±Infinity, as `Math.min/max`).
  `studentT975` remembers its answer per exact df (at most 4 096, then cleared). `betaInc` is `betaIncL` with
  ln Γ(a+b) − ln Γ(a) − ln Γ(b) passed in both operand orders, so `t975`'s Newton loop computes the ln Γ terms once per
  solve instead of three per step. Checked against `main`'s robust.ts on 600 k df values and 100 k `betaInc` /
  `studentTwoSided` cases: every result has the same bits.
- `lib/inl/levels.ts`: the two spread lines (dwell classes, the run's code range) use `minOf` / `maxOf`; `findLevels`
  takes the visits with an included run from one `Set` instead of a search per visit (same list, same order).
- `lib/inl/pairs.ts`: the clock vote (`voteDiffs`) counts in a typed array when the keys span at most 2²³ values (A3/B3:
  5.2 M, 21 MB) and keeps the keys in the order first seen, so the peaks and their ties are those of the `Map` before.

Tried first and taken out: moving the clock offset by whole periods of the large edges towards the header clocks,
checked by how many matched steps agree in size (186 k at the shifted offset against 226 k at the fitted one). The
shift was right and the check was wrong; see "The clock of A3/B3" below.

## Results (automatic settings, both sessions' changes)

| | A3 | B3 | A − B matched |
|---|---|---|---|
| Edges, levels, runs | 260 592, 64, 4 072 (3 999 full) | 260 563, 64, 4 072 | |
| LSB terminal | 96.2386 mV | 96.2600 mV | 192.4994 mV (192.4991 at −63.08 s) |
| Max \|DNL\| | −0.1791 LSB at 31→32 | −0.1758 at 31→32 | −0.1774 at 31→32 |
| Max \|INL\| terminal | −0.0907 at 32 | −0.0894 at 32 | +0.0890 at 31 |
| Pair | | | suggested: 260 385 of 260 563 edges coincide; mirror k ↔ 63 − k in 100 % of 228 387 paired visits (with the clock of the section below; 259 766 edges and 234 898 visits at the earlier −63.08 s) |

A0/B0 on the same tree: A's LSB 96.1762 mV, max |DNL| −0.207 ± 0.0052, max |INL| −0.106 ± 0.0027; B's 96.1895 mV and
−0.204; differential 192.3657 mV, −0.206, +0.104; B 28 973.002 s ahead; 0.67 s to the result. These agree with
test-files.md to its printed digits; the trims moved from 1/1 to 1/0 (notes-A3-steps.md), so the INL harness's
references may move in their last digits.

## Time (A3 + B3 as a pair, Node 26, this laptop)

| Stage | Before | After |
|---|---|---|
| steps | 2.3 s | 2.5 s |
| levels | 5.5 s | 6.2 s (one step 2.2 s) |
| pairs | 28.8 s | 5.4 s |
| linearity (A, B, the pair, drift) | 255 s (one step 126 s) | 74 s (one step 37 s) |
| total | 294 s | 89 s |

What is left: 4.1 M Student-t solves per log in the per-run tables, with 1.58 M distinct non-integer df, so no cache
helps (BL513). Nothing on the page shows per-run bars (the compare charts pass `bars: null`), so leaving them out of
per-run tables would remove most of it, but that changes what the tables carry: the owner decides. The clock vote is
still one slice (BL514). Timings vary by ±20 % on this machine with other sessions running.

## The clock of A3/B3 (fixed 2026-12-14)

**The owner's answer (2026-12-14):** the DAC's P and N outputs change at exactly the same time. So the right pairing
has the edges coinciding and A's code + B's code = 63 at every instant, resets included.

**What the files say.** That holds with B's timestamps about 0.9 s after A's at the start of the logs and about 0.4 s
at the end (−2 ppm): there A + B = 63 in 100 % of 358 k settled reading pairs, against 0 % at the header clocks' own
−0.07 s, where A + B = 62. The meters' clocks were set to within 0.008 s of each other at 15:19 on 2026-12-11
([../bench/lab-setup.md](../bench/lab-setup.md), "Clocks"), 1.5 h before the logs started, so the timestamps of the
two meters' log rows differ by about 0.9 s although their clocks agree. (Not explained; a question for the lab bench
work, where the same meters are read live.)

**What the fit did.** It gave B 63.08 s behind A at the centre: one sawtooth run (64 codes, 63.85 s) from the truth.
It still paired code k with 63 − k, so the INL and DNL were right, but each ramp of A went with B's neighbouring ramp.

**Why.** A sawtooth that repeats matches at every offset a whole run apart. `fitClock` chose among them by `agree`, the
count of matched steps whose sizes are within 15 % of each other. On these logs that count says nothing about the
pairing:

- A step's size comes from two readings before and after the edge, and 3 edges in 4 have a reading taken while the
  DAC steps, so the sizes spread from 0.7 to 1.1 of the median step, depending on where the meter's reading falls
  against the step.
- Two matched steps agree when both meters' readings fall alike. That relation drifts with the −2 ppm between the
  meters (2.6 reading intervals over the log), so over 4 h stretches the agreeing share swings between 60 % and
  100 % at any offset: at the truth 0.60 … 1.00, at −63.08 s 0.62 … 0.98, at +64.5 s 0.61 … 0.97, at −126.9 s
  0.64 … 1.00. The total over the log (186 k at the truth, 226 k at −63.08 s) is where each offset's swings happen to
  fall in the 72 h, nothing more. An offset one *code* off (−62.38 s) scores 214 k, more than the truth.
- The vote's eight candidates were whole runs apart, from −5 746 s to +1 214 s; the truth was not among them.

What does tell the pairings apart: at the truth every one of B's 260 563 edges has a partner in A and all 4 071
resets coincide; at −63.08 s it is 260 499 (one run of 64 fewer, lost at the end of the logs) and 4 070; one code off,
at most 511 of the resets coincide. (Counted as the nearest edge within 1 s; the engine's one-to-one matching counts
260 385 against 259 766.) Only the ends of the logs separate offsets whole runs apart, and when one log reaches
well past the other at both ends, nothing in the edges does. Then the header clocks are the only information left.

**The change** (`nearHeader` in lib/inl/pairs.ts, step 2b of `fitClock`). After the best candidate is chosen as before:

1. the large steps (at least 3 median steps: a sawtooth's resets) of the two logs are matched around the header
   clocks' offset (the typed offset included), within half their median spacing;
2. the median of their differences is refined on all edges like any candidate;
3. that pairing replaces the best one when it has the same sign relation, is nearer the header clocks by more than
   half a run, and matches at least as many edges and as many large steps as the best one, less 0.01 %.

A note in `fit.notes` says so, and the candidate is first in `fit.candidates`. Nothing changes for a staircase
without large steps, with under three of them, or whose best offset is within half a run of the header clocks.
A0/B0 (clocks 8 h apart, 3 runs) keeps its offset: no pairing near the header clocks matches as many edges.

**Result on A3/B3, defaults:** B 0.763 s ahead of A at the centre (about 1.03 s at the start, 0.50 s at the end),
rate −2.04 ppm ± 0.003 (−1.98 at the earlier pairing: other matched edges), 260 385 of 260 563 edges matched, pair
suggested, mirror k ↔ 63 − k in 100 % of 228 387 paired visits. A max |DNL| −0.1791 at 31→32, B −0.1758, pair
−0.1774, pair INL +0.0890 at 31: as before to the printed digits; the pair's LSB 192.4994 mV (192.4991). The 0.1 s
between this and the raw files' 0.9 s → 0.4 s is the edge's place within a reading interval. The paired visits are
6 511 fewer than at −63.08 s (234 898); not looked into.

**Checks.** Two unit tests in lib/inl/pairs.test.ts: a 400-run sawtooth whose step sizes agree best three runs from
the truth (the old code answers 8.9 s, the new 0.9 s), and a clock five runs off between logs of the same span, which
stays where every edge matches. A0/B0: B 28 973.002 s ahead, A's LSB 96.1762 mV, max |DNL| −0.207, as before.

**Left** (BL517, narrowed): a triangle staircase has no large steps and gets no such check; the "ambiguous: an offset
… s away" note still lists another whole-run offset of the same pattern.

## Not checked

`npm run verify` and the INL harness (`scripts/harness/inl`, check-core's A0/B0 numbers, numpy references, chart
goldens) have not run: this laptop's `node_modules` lacks `fflate`, `hyparquet` and `hyparquet-compressors`, and
installing waits for the owner. Strict `tsc` of `lib/inl` is clean; the results above come from the engine compiled
into a scratch folder with those three packages stubbed (they are not used for CSV files).

## Step S5 (2026-12-16): the pairs stage in slices (BL514)

Pairing A3 with B3 was one step of the worker: the clock fit (edge lists, the vote of 512 × 260 563 comparisons, the
ranking of about 2 M vote keys, nine refined peaks, the pairing nearest the header clocks, offset and rate) and then
the pairing of 260 593 P visits, 2.7–3.3 s with the status line's share standing still.

**The change.** `fitClockJob` and `pairJob` in lib/inl/pairs.ts are generators, as `stepsJob`: the vote yields after
every 2²¹ comparisons (13–25 ms; the inner loop is split at that point, and runs as two loops, typed array or Map,
which made the vote faster), the ranking after every 2²⁰ keys, the fit after the edge lists and each refined peak, the
pairing after every 65 536 readings paired, and both last with `frac` 1. `PairProgress` (pairTypes.ts) says the
phase, the vote's reference edges done of 512 (or P's visits paired) and the share, which counts the work in vote
comparisons (rough weights from A3/B3; the clock fit is 0.7 of the stage). `fitClock` and `analysePair` run the jobs
to the end. The worker's `pairTicks` (core.ts) reports the clock fit in the new progress unit `edges`; the client
makes it a wait of kind `clock`, so the status line reads "Matching the clock of B to A by their edges… 312 of 512
sampled edges tried · 41 % · about 2 s left", then "Pairing the visits of A and B… 120 000 of 260 593 · …"
(Norwegian in inlNb.ts).

**Same result.** A unit test in pairs.test.ts (200 runs of 64 codes: 12 800 edges a log) checks that both jobs yield
several steps, monotone, ending at 1, and give `fitClock`'s and `analysePair`'s result deep-equal. A scratch run
compared the new code with the old, compiled at 3d940173: deep-equal (but `ms`) on four synthetic pairs with three
settings each, and on A3/B3 the worker's sliced result equals the old `analysePair` on the same sides.

**Time on A3/B3** (Node 22, this laptop): the clock fit 1.2–1.6 s sliced in the worker and 1.7 s in one call, against
1.9–2.5 s before; the pairs stage 2.0–2.2 s against 2.7–3.3 s. A step is 13–30 ms of work; a single step still takes
0.1–0.6 s now and then (the first vote slice, the offset and rate, the end of the pairing) when the garbage collector
runs on the heap the two 1.3 M-reading logs leave, and the end of the pairing (relation, codes) is one step of about
80 ms.
