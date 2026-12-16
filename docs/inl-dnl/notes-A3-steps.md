# Notes: the steps stage on logs with a few readings per code (A3/B3, 2026-12-14)

The owner's logs `A3.CSV` and `B3.CSV` (see [test-files.md](test-files.md)) hold 1.3 M readings each at 200 ms, a
64-code sawtooth at 1 s per code: 5 readings per code, and at about three edges in four one of them is taken while
the DAC steps. The steps stage was built on logs with 10 to 1350 readings per code and failed on these. This note says
what was wrong, what changed in `lib/inl/steps.ts` and `lib/inl/settling.ts`, what moved in older results and why, and
what has not been checked. The pairing and speed work of the same day is in `notes-A3-pairs.md`.

## What was wrong

| Symptom on A3 (automatic settings) | Cause |
|---|---|
| Window `w` resolved to 6; 9 432 edges instead of about 260 500 | At `w = 5` the score (median of 5 minus the median of the 5 before) is a constant one step down a 5-reading staircase, so only the retrace is an edge. The auto loop then sees long "visits" and can only widen `w`. |
| With `w = 2` typed in: `RangeError: Maximum call stack size exceeded` | `Math.min(...ks)` in `fitSchedule` over 260 k values. |
| Trims of 2/2, one reading left per visit | The settling rule needs three good offsets in a row within J = ⌊dwell/2⌋ = 2, which cannot be; and it fits a line and a σ to three readings. |
| The noise σ_d three times too high (0.31 mV against 0.08–0.11 mV inside visits) | With steps in 20–40 % of the first differences the MAD is no longer the noise. |
| 104 k visits "drifting", 19 k "noisy", 31 k "few readings" | The slope test, the 3× neighbour test and the 5σ clip all ran on σ estimates from 3–5 readings. |
| A schedule with 1 281 "missing" edges | Every one has a real edge within 3 readings. The edges wander 283 ms rms against a strict 1 s period over 72 h; 1 894 edges shared a slot. With `placeOnSchedule` on it would have added 1 281 false edges. |

## What changed

1. **Start window** (`jumpSpacing`, `stepsJob`). Before the first pass, the median spacing of the jumps in the first
   differences (|Δ| > k·√2·σ_d; neighbouring jumps are one; flagged and excluded readings are skipped). Only when it is
   under 15 readings does `w` start at clamp(⌊spacing/3⌋, 2, 32) instead of 5. Logs with a longer dwell start at 5 as
   before.
2. **Noise** (`noiseBlocks`). When over 5 % of a block's differences lie beyond 5σ, σ is taken again from the rest (at
   most three rounds). Blocks with 5 % or fewer beyond 5σ give the same bits as before.
3. **The reading an edge fell inside** (`placeEdge`, sharp edges). It used to go to whichever level was nearer, so
   about half ended an old visit and half started a new one, and both trims had to be 1. It now always starts the new
   visit, when it stands 6 σ_d off the mean of the two to four readings of the old level before it and those agree
   within 6 σ_d. The lead trim then removes exactly it, and the old visit ends settled.
   - Why 6 σ_d against a mean: at 3 σ_d against one reading, plain noise passed at 1.7 % of clean edges, and with a
     lead trim of 0 that puts an old-level reading into the new visit (three `levels.test.ts` tests caught it).
   - Why the old readings must agree: in a burst of junk readings the rule moved an edge and merged two junk visits.
4. **Settling of short visits** (`settlingJob`, median dwell under 16 readings). Level without a slope; a visit's σ
   is at least the visits' median σ; the rule looks at the offsets there are (j … min(j + 2, J)); and it counts the
   share of visits beyond 3σ toward the other level less the share beyond 3σ away from it, against a bar of 5 %.
   - Why signed: offset 0 is outside the readings the level is taken from and offsets 1–2 are inside, and the logs'
     noise is not steady (visit σ at the 95th percentile is four times its median), so 1.4–2.2 % of last readings lie
     beyond 3σ in both directions. An unsigned share reads that as unsettled and trims a good reading.
   - Why 5 %: leaving an offset out costs every visit a sixteenth of its readings or more, and the readings change 3
     leaves at the trail are within 6 σ_d (about 1 % of a step on A3) in about 1 % of visits.
5. **Statistics of a handful of readings** (`visitStats`, `visitsOf`). Under 8 readings the clip's scale is at least
   σ_d; the standard error is σ/√n until there are four batches (two batch means gave |b1 − b2|/2, as low as a fifth
   of σ/√n); "drifting" needs 8 readings (and is judged as before from there on); "noisy" under 8 readings uses
   3 × √(χ²₀.₉₉₉(n − 1)/(n − 1)) and neighbours floored at σ_d.
6. **Schedule** (`fitSchedule`). No schedule when the edges wander more than an eighth of the period rms. The
   first/last slot are found by a loop.
7. **Spread calls** on lists that grow with the log or the code count: `fitSchedule` (crashed), `reference.ts`
   (visits per code), `arch.ts` `carrySteps` and `polyInl` (one per code, from about 17 bits). The ones in
   `levels.ts` and `linearity.ts` are in `notes-A3-pairs.md`.

Each of 1–5 is needed: with any one switched off A3 falls back (window 5; trims 1/1; trims 2/2; trims 1/1; 25 k
visits losing a good reading to the clip).

## Results (steps stage, automatic settings)

| Log | Window | Trims lead/trail | Edges | Settled readings per visit | Visits with no flag |
|---|---|---|---|---|---|
| A3 before | 6 | 57/57 | 9 432 | – | – |
| A3 | 2 | 1/0 | 260 592 | 4: 242 779, 5: 3 828, 3: 13 849, 2: 137 | 253 158 of 260 593 |
| B3 | 2 | 1/0 | 260 563 | 4: 240 031, 5: 3 928, 3: 16 368, 2: 237 | 250 456 of 260 564 |

4 070 ramps of 64 codes are 260 480 edges. The stage takes 1.7 s per log (0.6 s before, when it found nothing).

## What moved in older results, on purpose

- **A0/B0 and every log with readings taken on an edge:** the trail trim goes from 1 to 0 and the lead trim stays 1
  (change 3). Edges and visits are the same in number (149 and 151 on A0, 147 and 148 on B0); each long visit has one
  more settled reading (1 348 → 1 349), and the 10-reading class is 9, 10 or 11 long because the reading on the edge
  now always leads. B0's schedule share is 0.99 instead of 1. The unchanged long-dwell settling rule accepts trail 0,
  which is the check that no such reading is left at the trail. Reference numbers recorded from A0/B0 (the harness's
  `check-core`, the numpy references, [test-files.md](test-files.md)) can move in their last digits. Run through the
  whole engine on the final tree, every value test-files.md prints for A0/B0 still agrees to its printed digits (LSB
  96.1762 mV, max |DNL| −0.207 LSB, within `check-core`'s 5e-4).
- **The chart goldens (`lib/inl/plot/golden-charts.json`, asserted by `plot/golden.test.ts` and `plot/looks.test.ts`
  in `npm test`):** the 15 cases drawn from the synthetic owner pair were re-recorded with
  `scripts/harness/inl/golden-charts.mjs --write-hashes`: transfer-owner, inl-owner-all, dnl-owner-carries,
  hist-owner-all, bits-error, bits-change, allan-mid, compare-runs-overlay, compare-runs-diff, compare-updown-both,
  compare-logs-three, compare-pair-over, compare-pair-side, compare-pair-narrow, compare-noise-two. The other 14 are
  unchanged. Compared item by item with a dump from `main`'s code: 11 cases keep every item and move coordinates by
  0.04 to 3 px (the levels shift by a reading's worth); hist-owner-all and compare-noise-two keep their items with
  other bar and axis positions (their histogram and noise ranges changed); compare-runs-overlay and compare-runs-diff
  have one tick and its label fewer on the run-difference axis (its range went from −0.0079 to +0.0073 at one end).
  Recorded on Node 26 with `TZ=Europe/Oslo`. **Not checked on Node 22** (CI's): this workstation has only Node 26.
  If CI's golden test fails on these cases only, compare its printed lists with a Node 22 dump before anything else.
- **`minStep` on A0:** 0.019361 → 0.018866 (change 2 touches the blocks of its 10-reading run).
- **`lib/inl/bitweights.test.ts`, the offset bar 0.10 → 0.11 mV.** The fixture leaves the offset about 0.10 mV short
  of the bit's 0.85 mV, and which readings the trims keep moves it by ±0.008 mV: 0.7557 (old code, trims 1/1), 0.7459
  (old, 2/2), 0.7403 (old, 2/0), 0.7473 (new, 1/0), 0.7502 (new, 2/2). The old bar of 0.75 sat inside that scatter.

## Checked, and not

After `npm ci` on 2026-12-14 (the owner's go-ahead), on the laptop, Node 26:

- `npm run typecheck`, `npm run check:repo` (9 checks) and `npm run build:export` (70 routes): pass.
- `npm test`: 1 377 of 1 383 pass. The 3 that fail are outside `lib/inl` and outside this branch's files: two plotter
  budgets on 10 M samples (`plotter/worker/exportRun` and `sliced`: slices of 18–24 ms against 10–12 ms; the laptop,
  one still misses when run alone) and `serial/page/colorRules` (passes when run alone: intermittent). All 53 INL
  test files pass, among them the new one in `steps.test.ts`: a 5-reading sawtooth with 75 % of first readings on the
  edge, which fails on `main`'s `steps.ts` with trims 2/2.
- `scripts/harness/inl` `npm run check` with A0 and B0: 10 checks fail, all the engine against numpy at 3–4e-9 in a
  95 % coverage factor (`dnlK`, `inlK`, `k95`; the bar is 1e-9). That is the laptop's scipy 1.11.3, not the engine:
  against a Newton-refined root of scipy's own distribution function the engine's `studentT975` is within 9e-14 at
  nine degrees of freedom from 3.7 to 999.5, and scipy's `t.ppf` up to 7e-10 off (4e-9 over a wider scan). On the
  workstation (`C:/Python314`) they should pass; with scipy 1.17.1 on the laptop they do (below).
- Two expectations of the harness moved with the trail trim and were updated: A0/B0 trims 1/0 (`check-steps.mjs`), and
  B's noise slope 77.1 ppm of |V| instead of 77.0 (`check-arch.mjs`; it reads 77.115, the bar is ±0.1).
- The harness itself spread per-visit lists into `Math.min`/`Math.max` (`check-steps.mjs`, `check-pairs.mjs`) and
  overflowed the stack on logs joined with A3; replaced.
- The owner's folder now holds A1–A3 and B1 beside A0 and B0, and the harness joins every `A*` and `B*` into one log,
  so its A0/B0 numbers only apply to a folder with those two alone: run it with `--dir` on a folder of hard links to
  `A0.CSV` and `B0.CSV` (no copies).
Later on 2026-12-14, on the laptop, at 6738942b plus the A3/B3 harness (3d9c84f4):

- `npm run a3` in `scripts/harness/inl` (new, `check-a3.mjs`: A3/B3 as a pair through the core) with `--a3-dir` on
  the owner's folder: every check passes in 44 s (analyse 43.4 s, linearity 36.3 s of it).
- `npm run check` there on A0/B0 alone with scipy 1.17.1: every check passes, the 10 numpy comparisons among them, and
  B-SETTING reads 59 ms. The harness takes `python` from `PATH` (after `C:/Python314`, which the laptop lacks; it reads
  no environment variable), so the newer Python's folder was put first on `PATH`.
- Node 22.24.0: `npm run typecheck`, `npm run check:repo` (9 checks) and `npm run build:export` (70 routes) pass.
  `npm test`: 1 378 of 1 385 pass and 4 fail, all timing budgets in the full parallel run: the two plotter 10 M
  budgets as on Node 26, `plotter/ticks` F52 (a constructor at 4.5 ms) and `inl/levels` "code counts from 4 to 16
  bits" (the 16-bit case 2 233 ms against 2 000 ms). The last two pass when their file runs alone on Node 22 (the
  levels test's four cases take 1.9 to 2.2 s together). The chart goldens pass on Node 22.
- `npm run ui` of the INL harness with `--dir` on the folder of A0 and B0: all 1 629 checks pass.
- Without `--dir` on a machine that lacks `E:\OneDrive - NTNU\MEAS`, the areas that fall back to the built-in example
  fail 6 checks: at 390×844 the chip "pair A − B" is cut, and five in area memory (the recent entry lists four files of
  0 B, and Continue times out at 90 s). The same six fail with `lib/inl` of the base commit ddf700bb (areas studio and
  memory), so they are not from this branch; they are faults of the example fallback (BL512).
- **Not run:** the INL harness's `npm run bench`, and nothing on the workstation since the clock fix.

## Step S2: a fast t quantile (BL513, 2026-12-16)

The owner chose a faster exact 95 % factor over leaving the factors out of per-run tables. `studentT975` was
Cornish–Fisher from 1000 degrees of freedom and below that a safeguarded Newton on the incomplete beta's continued
fraction, remembered per df; on A3/B3 about 4.1 M calls with 1.58 M distinct non-integer df (Welch–Satterthwaite)
missed that cache.

- **Method.** `lib/inl/t975.ts`: u = 1/df on (0, 1] in 16 equal segments, a degree-11 polynomial in s = 2 (16/df − i) − 1
  on each (Horner, 192 coefficients, 5.5 kB). Each is the Chebyshev interpolant at 12 points, turned into powers of s
  exactly and rounded once; c0 and c1 are then moved by at most 1 and 2 ulp so that both neighbours give the same double
  at every join (so t975 cannot step up there) and df 1 gives 12.706204736174705. The truncation is below 1e-18; what
  is left is rounding. The edges are as before: below 1 as 1, NaN and from 1e9 on the normal value 1.959963984540054.
  The Map cache is gone, and with it `lnGamma`, `betaInc` and `studentTwoSided`, which nothing else used.
- **Reference.** `scripts/harness/inl/gen-t975.py`, Python's `decimal` at 80 digits and nothing else: P(|T| > t) by the
  incomplete beta's continued fraction below df 30 and by the hypergeometric series from 30, ln Γ by Stirling's series
  with exact Bernoulli numbers, Newton to 1e-55. `selftest`: df 1, 2 and 4 equal their closed forms (cot(π/40),
  √(2/(p(2−p)) − 2), Hill's cubic) within 1e-76, the normal limit and the gap (z³ + z)/(4 df) at 1e9–1e15 hold, and
  the two tail formulas agree within 6e-76 on eight df from 3 to 333.3. scipy 1.17.1's `t.ppf` is within 3.5e-15 of it
  on the whole grid below (its own accuracy).
- **Accuracy** on 21 298 df (12 001 log-spaced over [1, 1e9], every integer to 3000, the halves to 200, 7 doubles
  around each join, 6 000 random reals; `t975-grid.mjs`, errors exact in BigInt): new max 4.5e-16 relative, 2.75 ulp
  (at df 1.07, where rounding 1/df alone costs 1.5 ulp), mean 0.35 ulp; the old method max 2.1e-13 (1 850 ulp, at df
  967), mean 35 ulp. New: no rise between neighbouring grid df nor within 8 doubles of any join (the old one rose 20
  and 56 times). The unit test `lib/inl/t975.test.ts` (generated) holds 286 of the reference values to 21 digits.
- **Speed** on Node 22.24.0, 4 M calls with distinct random df in [1, 200]: old 3 122 ns a call, new 10.8 ns (290×).
- **A3/B3** (`npm run a3`): before analyse 96.0 s with linearity 84.4 s, and on a second run 59.1 s with 50.8 s (the
  laptop varies); after 34.2 s with linearity 27.1 s. Every check passes, with the same LSBs, DNL, INL and clock.
  The rest of linearity's 27 s is not the t factors.
- **Goldens.** The 95 % factors move in their last bits, so two chart cases drawn from the synthetic owner pair moved
  by at most 2.8e-14 px: `inl-owner-all` and `dnl-owner-carries` in `lib/inl/plot/golden-charts.json`, and their 23
  look variants in `lib/inl/export/look-golden.json`, are re-recorded. Nothing else moved: the A0/B0 harness keeps LSB
  96.1762 mV, DNL −0.207 and B 28 973.002 s ahead with every numpy comparison passing (but the two known check-py
  legend cases), and the Export tab's input hashes are unchanged.

## For later

- `lib/inl/steps.ts` is 40 150 B of the 40 960 B budget. `jumpSpacing` and `noiseBlocks` are the parts to move out
  (a `stepsNoise.ts`) before anything is added. Done in step S1 (2026-12-16): they are in `lib/inl/stepsNoise.ts`.
- `visitMeasurer` (hand splits and merges) has no σ_d, so a hand-edited visit under 8 readings is clipped without the
  floor of change 5.
- A log that mixes a short and a long dwell starts at the window of the more numerous.
- Readings on an edge within 6 σ_d of the old level stay in the old visit: at most about 1 % of a step on one reading
  in about 1 % of visits on A3, the same for every code.
