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
  `maxOf` / `minOf`. The file is 40 871 B of the 40 960 B budget (BL477).
- `lib/inl/robust.ts`: `minOf` / `maxOf` (any length; NaN in gives NaN, an empty list ±Infinity, as `Math.min/max`).
  `studentT975` remembers its answer per exact df (at most 4 096, then cleared). `betaInc` is `betaIncL` with
  ln Γ(a+b) − ln Γ(a) − ln Γ(b) passed in both operand orders, so `t975`'s Newton loop computes the ln Γ terms once per
  solve instead of three per step. Checked against `main`'s robust.ts on 600 k df values and 100 k `betaInc` /
  `studentTwoSided` cases: every result has the same bits.
- `lib/inl/levels.ts`: the two spread lines (dwell classes, the run's code range) use `minOf` / `maxOf`; `findLevels`
  takes the visits with an included run from one `Set` instead of a search per visit (same list, same order).
- `lib/inl/pairs.ts`: the clock vote (`voteDiffs`) counts in a typed array when the keys span at most 2²³ values (A3/B3:
  5.2 M, 21 MB) and keeps the keys in the order first seen, so the peaks and their ties are those of the `Map` before.

Tried and taken out again: moving the clock offset by whole periods of the large edges towards the header clocks. On
A3/B3 the shifted offset pairs other codes: the step sizes agree for 186 k matched edges against 226 k at the fitted
offset, and a scan of ±140 s finds the high-agreement offsets at 0, −63.8 s and +95.8 s but not +63.8 s. One reset
spacing is not a period of the pairing, so the shift was wrong in principle (the other session's review asked for a
check that caught it).

## Results (automatic settings, both sessions' changes)

| | A3 | B3 | A − B matched |
|---|---|---|---|
| Edges, levels, runs | 260 592, 64, 4 072 (3 999 full) | 260 563, 64, 4 072 | |
| LSB terminal | 96.2386 mV | 96.2600 mV | 192.4991 mV |
| Max \|DNL\| | −0.1791 LSB at 31→32 | −0.1758 at 31→32 | −0.1774 at 31→32 |
| Max \|INL\| terminal | −0.0907 at 32 | −0.0894 at 32 | +0.0890 at 31 |
| Pair | | | suggested: 259 766 of 260 563 edges coincide; mirror k ↔ 63 − k in 100 % of 234 898 paired visits |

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
helps (BL475). Nothing on the page shows per-run bars (the compare charts pass `bars: null`), so leaving them out of
per-run tables would remove most of it, but that changes what the tables carry: the owner decides. The clock vote is
still one slice (BL476). Timings vary by ±20 % on this machine with other sessions running.

## The clock of A3/B3 (open)

The fit gives B 63.08 s behind A at the centre and −1.98 ppm. The meters' clocks were set to within 0.008 s of each
other at 15:19 on 2026-12-11 ([../bench/lab-setup.md](../bench/lab-setup.md), "Clocks"), 1.5 h before these logs
started. Measured on the meters' own clocks, B's edges come 0 to 0.15 s before A's at the start and about 0.45 s before
at the end (the −2 ppm), and at those instants A's code + B's code = 62, not 63; A's reset to the top comes a second
after B's reset to the bottom. So either the two outputs step one code apart, or the fit's −63 s is a pairing one run
and one code away that matches the step sizes best. The levels and the INL do not depend on it (the mirror is 100 % at
both); the differential pairs of A's code k with B's code 63 − k do. Asked of the owner; BL479.

## Not checked

`npm run verify` and the INL harness (`scripts/harness/inl`, check-core's A0/B0 numbers, numpy references, chart
goldens) have not run: this laptop's `node_modules` lacks `fflate`, `hyparquet` and `hyparquet-compressors`, and
installing waits for the owner. Strict `tsc` of `lib/inl` is clean; the results above come from the engine compiled
into a scratch folder with those three packages stubbed (they are not used for CSV files).
