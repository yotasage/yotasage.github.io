# Notes: step K1, the clock (2026-12-18)

Step K1 of [backlog-sweep.md](backlog-sweep.md): BL517 (all but the 0.9 s question), BL242, BL243. Module map:
[modules-pairs.md](modules-pairs.md) (split out of modules.md, which had passed 40 kB).

## What changed

- **The vote moved** to `lib/inl/pairVote.ts` with the edge lists, the matching and the refinement (pairs.ts 34.2 →
  27.3 kB). **BL243:** the counts are a typed array over a window of 2²² keys at a time (4.8 days of two logs at
  200 ms; A3/B3 need 2.6 M keys, one window), never a Map, so memory is bounded however far apart the logs' times lie;
  ties rank in the Map's first-seen order (row, then edge), so the peaks are those of before (a unit test compares
  with the old Map in one window and in windows of 64, 1 000 and 4 096 keys). The work is 512 × the other log's edges,
  linear: 65 536 edges a log (a 16-bit DAC in one run, 33.6 M comparisons) take 0.19–0.25 s with the ranking, against
  0.16–0.18 s for the old count alone (this laptop, busy); 260 000 edges 1.1–1.5 s against 0.8–1.0 s. The unit test
  times 16 384 and 65 536 edges and fails at a ratio over 8 (linear is 4).
- **Marks** (`lib/inl/pairRepeat.ts`): the edges whose class (sign; large or not) differs from the edge before: a
  sawtooth's reset and the step after it, a triangle's tops and bottoms. The run is the median time from a mark to the
  next of its class. `nearHeader` (the pairing nearest the header clocks, 2026-12-14) now matches marks class to class
  (negated when the logs mirror) instead of large steps only, so **a triangle staircase gets it too**: a 300-run
  triangle whose step sizes agree best three runs from the truth was paired 14.9 s off before, 0.9 s now.
- **`NEAR_SLACK`** is now `nearSlack(n, perRun)`: 10⁻⁴ of the count but never half a run's worth (edges per run,
  marks per run), so a header clock off by whole runs cannot win however long the log: on 20 000 runs of a 5-step
  sawtooth with the header one run off the old code took the header's pairing (5.9 s, 5 edges lost against a slack of
  10), the new keeps the truth (0.9 s, every edge matched).
- **"ambiguous"** is decided after the near-header step, against the final pairing, and leaves out offsets whole runs
  away (the log meets itself there: ≥ 90 % of its marks within min(2 readings, half a step) of a mark of their
  class) and offsets that meet fewer than 90 % of the best one's marks (a sawtooth one code off matches every
  ordinary step but no reset). A symmetric triangle mirrored is itself half a run later, so the follow pairing half a
  run away stays "ambiguous", rightly.
- **BL242** (`lib/inl/pairClocks.ts`): the pairs stage fits the clock onto the log whose readings start first (the
  first given on a tie) and turns the fit round when that is N (`flipFit`: clock inverted, offsets negated, the rate's
  slope inverted, a note says so); `PairResult.fit` stays N's clock onto P's for every reader, and the new
  `PairResult.clocks` gives each log's clock onto the reference. A swap of P and N runs the same fit, so each log keeps
  its correction to the bit (unit test). `fitGroupClocks` fits every log of a group onto the reference and `pairClock`
  gives any pair's clock from theirs (for BL251; within 200 ms of the pair's own fit in the test of three logs). The
  page's `swapPair` (LogsPanel.tsx) keeps a typed clock, inverted, instead of dropping it.
- `check-a3.mjs` has an A8 case (`--a A8.CSV --b B8.CSV`) with its own values and the clock to ± 1 ms and ± 0.01 ppm;
  both cases fail on an "ambiguous" offset whole runs (63.85 s) away.

## The owner's logs

| | before | K1 |
|---|---|---|
| A0/B0 (`npm run check`) | B 28 973.002 s ahead, A's LSB 96.1762 mV, max \|DNL\| −0.207 | the same |
| A3/B3 (`npm run a3`) | B 0.763 s ahead, −2.04 ppm, 260 385 matched, pair −0.1774 | B 0.7626 s, −2.038 ppm, 260 385, −0.1774; no "ambiguous" note; all checks pass |
| A8/B8 (`npm run a3 -- --a3-dir … --a A8.CSV --b B8.CSV`) | B 19.0386 s, −1.663 ppm; "ambiguous: an offset 510.8 s away" | B 19 038.6 ms, −1.663 ppm, 102 886 of 102 888 matched; no note; LSBs, DNL and INL as notes-A8.md |

The reference is P (A) on all three: A's readings start first.

## The 6 511 paired visits of A3/B3

With today's levels (K0) the counts are 229 638 paired visits at the truth (B 0.76 s ahead) and 236 153 one run off
(B 63.08 s behind; the header offset typed so that pairing is kept): 6 515 more. In both, every paired P visit pairs
exactly one N visit and 1 255 and 1 261 pairs are inconsistent, so neither pairs more wrongly. The difference is
visits with under three paired readings (`minPaired`), left unpaired: 30 944 P visits at the truth, 24 434 one run
off. A visit has about four settled readings; whether three or four of them meet a partner reading within half an
interval in the other log's settled range depends on the phase of the two meters' reading grids after the clock
correction. That phase drifts along the log (the −2 ppm moves it by 2.6 intervals in 72 h), and the two pairings put
it 0.26 interval apart (a run is 63 852 ms on the meters' grid, 319.26 intervals) with rates 0.06 ppm apart. Per tenth
of the log the paired visits swing between 21.6 k and 24.6 k at the truth and 20.9 k and 25.2 k one run off, at
different tenths; the totals over 72 h differ by where the swings fall, as the step sizes' agreement did
(notes-A3-pairs.md). It says nothing about which pairing is right.

## Checks

- Unit tests (Node 22): `pairs.test.ts` 13 pass (5 new: triangle, whole-run offsets not ambiguous, 20 000 runs, swap
  and group of three, clock arithmetic), `pairVote.test.ts` 2 pass. The triangle, "ambiguous" and 20 000-run tests fail
  on the code before K1 (run with the old pairs.ts and pairTypes.ts in place).
- `npm run check` with the owner's A0/B0: the clock and A0/B0 numbers as before; the failures are the 10 known t-factor
  ones (scipy 1.11.3) and 4 timing budgets on a busy laptop (B-SETTING, B-REDETECT, synth-1M through the worker and
  its event-loop delay), whose time is in the linearity stage (B-SETTING reruns linearity only); the same run took
  A3/B3's linearity 45 s against about 17 s.
- `npm run a3` on A3/B3 and A8/B8: all checks pass.
- `npm test` on Node 22: 2 209 pass, 4 fail: the 3 known plotter timing budgets and levels.test.ts's 16-bit code count
  over its time (2 053 ms, the busy laptop; not K1's code). `npm run verify` (Node 26): both typechecks clean; its
  `npm test` fails the 3 plotter budgets and the serial monitor's "colour rules … against brute force" (passes on
  Node 22; not K1's code), so `check:repo` (9 checks pass) and `build:export` (71 routes) were run on their own: both pass.
- The vote's timing test on the full run: 16 384 edges 153 ms, 65 536 edges 713 ms (ratio 4.7, the machine busy).

## Left

BL517's 0.9 s question (two HMC8012s with clocks 8 ms apart stamp rows 0.9 s apart) needs a run with both meters'
clocks read near the log starts. The page still shows a pair's clock as N onto P; with several pairs (BL251) it can
use `fitGroupClocks`.
