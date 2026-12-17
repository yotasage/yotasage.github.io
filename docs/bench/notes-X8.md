# Instrument control, step X8: compare.mjs on a few long levels

Run 2 (notes-R2.md) held five DAC codes for a minute or two each. `compare.mjs` answered `NO-STEPS`: its clock fit
matches edges by votes and its levels are the steps between two matched edges, and both need 10 steps the two files
share (`minSteps` in `bar.mjs`). The levels were compared by hand. X8 makes compare.mjs judge a few long levels, and
`--pair` with them.

## Design

- **An automatic switch, and `--levels` to choose it.** `levels.mjs`' `checkRun` runs the staircase path of bar.mjs
  first; when that finds fewer than `minSteps` steps (or no staircase at all), the same files are judged as a few
  long levels. `--levels` takes the levels path at once. A staircase of 10 steps or more stays where it was, with the
  same results: the selftest's 15 staircase cases pass unchanged, and one more assertion checks that a staircase's
  report is still the staircase's. `--pair` does the same (`checkPair`: `checkSum`, else `checkSumLevels`).
- **bar.mjs is only refactored**: the rows' part (D56 (1)) is now `rowsPart` and its report lines `rowsLines`, so the
  levels path runs the rows exactly as before; a few helpers are exported. The selftest's file helpers moved to
  `fixtures.mjs`.
- **HOLD at the panel.** The bench file writes the display's frozen reading while HOLD is on (D60), the meter's own
  log goes on live. A run of 10 equal rows or more is a frozen reading (live readings at 9 digits never repeat so often;
  R2's meter logs have 7.5 and 8.4 % of rows equal to the one before, and one run of 5). Two consequences:
  - an edge that ends a frozen reading is **late**: HOLD was released after the DAC stepped. It is matched as late
    (from 0.4 s before to `--window` after the meter's edge) and never used to set the clock, and the bench's part
    before it ends where the frozen reading starts (the DAC may have stepped under it);
  - the rows of **both** files inside a frozen stretch of either are left out of the levels. Without this the meter's
    live rows under the bench's HOLD are compared with the bench's live rows of other moments, and the level wanders by
    tenths of a millivolt over a minute (R2's 10 s medians of meter A at code 63 spread 0.8 mV): A's spread was
    0.24 mV with it, 0.05 mV without. The rows' part counts the frozen rows as before (they fail the equal share) and
    the report says how many there were.
- **The clock from a few edges.** An edge broken by a doubled in-between reading is joined again (two edges of one sign
  less than two trims apart). Every pair of like edges within `--window` is a candidate offset at the assumed rate,
  matched with a tolerance that grows by `--max-ppm` from its own edge (the rate is not known yet); the candidate
  that matches the most live edges wins. Then: 2 live edges or more, the rate fitted (with its uncertainty from the
  row periods); 1 live edge, an offset only, the rate 2 360 ppm (the meter log's usual drift, R1) or `--ppm`; `--ppm`
  given, always that rate; no live edge at all, the least late held edge as an upper bound. The report says which.
- **The levels.** The parts of each file between its edges, gaps and its ends (the first and last level count too):
  each live part of the bench file with the meter's part it overlaps most on the bench's clock, over the time both
  cover, half a second left out after an edge and before a live edge. A level is the median of its values (consecutive
  equal values once, as the staircase's steps), with 5 values or more in each file. bench − meter per level, its median
  the constant offset, each level against it within `--level-mv`: `PASS`, `PASS-OFFSET` (every level within the
  tolerance of an offset above it), `FAIL`; `NO-STEPS` only when fewer than 2 levels are shared. The slope of the
  difference with the level is reported from 3 levels. The report has a table: from, to (bench clock), the bench's level,
  bench − meter and against the offset in mV, rows (values used, in frozen stretches) of each file.
- **A + B on a few levels** (`--pair`): both bench files on the PC's clock, the same parts and frozen rule, A + B per
  level within `--pair-mv` of the median. Repeats and drift are not judged on codes visited once; the staircase does.
- Files: `levels.mjs` (25 kB), `bar.mjs` 30.6 kB, `compare.mjs` 25.5 kB, `selftest-levels.mjs`, `fixtures.mjs`; all
  under the 40 kB budget.

## The sign, settled

compare.mjs reports **bench − meter** (the tool's file minus the meter's own log), as it always has. In run 2 the
meters' own logs read **above** the tool: A's log 0.039343 V where the tool read 0.000166 V just before the first
step, B's log −0.773631 V where the tool read −6.065420 V (B's log reads −0.7729 V where display and tool read
−6.0650 V, as notes-R2 says). So **meter's log − tool = +39.177 mV (A) and +5 291.789 mV (B)**, and compare.mjs gives
−39.177 and −5 291.789 mV. run-log.md (+39.03…+39.65 mV, +5.292 V) had the right sign; notes-R2.md wrote "meter's own
log minus the tool" with a minus sign on both meters, and is corrected. The same as R1: A's stick log read 39.2 mV
above its display.

## Run 2 by compare.mjs

`node scripts/harness/bench/compare/compare.mjs "<.local/real-run-2>\HMC8012_<serial>_2.CSV" "<…>\A0013.CSV|B0017.CSV" --events "<…>\InstrumentControl_events_2026-12-15_231325.txt" --key HMC8012:<serial> --list 0`

| | Meter A 029970603 (A0013.CSV) | Meter B 029645241 (B0017.CSV) |
| --- | --- | --- |
| Path | few levels (the staircase path found 0 steps) | the same |
| Edges | bench 4 (3 late, HOLD released 5.2, 3.7, 5.2 s after the step), meter 4 | bench 4 (3 late: 4.6, 3.2, 4.8 s), meter 4 |
| Clock | 1 live edge, rate assumed 2 360 ppm: bench − meter 2.154 s at the log's start, 3.262 s at its end | 1 live edge, the same: −5.224 s, −4.114 s |
| Rows | bench 2 330, meter 2 329 (±2 allowed), 4.991 against 4.989 a second | 2 332 and 2 332, 4.990 a second |
| Equal share | 72.2 % against 7.6 % (6 frozen stretches, 1 648 rows) | 69.6 % against 8.3 % (5 stretches, 1 566 rows) |
| Levels | 5; bench − meter −39.177 mV; each against it max 0.052 mV, spread 0.053 mV; slope 4 ppm | 5; −5 291.789 mV; max 0.053 mV, spread 0.065 mV; slope −4 ppm |
| Levels verdict | PASS-OFFSET | PASS-OFFSET |
| Verdict (exit 1) | FAIL: 7 min 46.9 s compared (10 min asked); the equal share | FAIL: 7 min 47.4 s; the equal share |

Per level, bench − meter in mV (against the offset): A −39.177 (0.000), −39.177 (0.000), −39.201 (−0.024), −39.230
(−0.052), −39.177 (0.000); B −5 291.789 (0.000), −5 291.777 (+0.012), −5 291.789 (0.000), −5 291.842 (−0.053),
−5 291.789 (0.000). The middle three levels have only 12 to 23 values each in both files: the 4 s or so between
HOLD's release and the next HOLD.

**The verdict is FAIL on the rows only**, for two reasons that are the run's and not the tool's: the run was 7 min 47 s
long (D56 asks for 10 minutes), and HOLD was on for about 70 % of it, where the tool writes the frozen reading (D60)
and so fails the equal share as doubled rows would. The counts themselves agree within one row. **The levels pass
with an offset** at every level, within 0.052 mV (A) and 0.053 mV (B) of it, well inside `--level-mv` 0.1. With
`--ppm 1950` or `--ppm 2800` the offsets stay −39.177 mV and the levels within 0.052 mV; with `--min-minutes 7` only
the equal share is left.

`--pair` on the two tool files: few levels (the staircase path found 0 steps), A + B −6.064057 V median, each level
within 0.787 mV of it (±2 mV allowed): **PASS**. The sums run from −6.064813 V at code 0 to −6.063269 V at code 63
(1.5 mV, as R1's 1.5 mV spread of sums: P and N do not mirror exactly). Row times A to B median 16 ms, p95 69 ms.

## The hand comparison and BL522

compare.mjs gives the same offsets as the hand comparison (A 39.177 mV within its 39.03 to 39.66 mV, B
5 291.789 mV within 5 291.8 to 5 292.2 mV) but **not its level dependence**. The hand comparison took the tool's one
frozen reading at each level (the table in notes-R2.md) against the median of the meter's whole level, which gives
A +39.034, +39.272, +39.379, +39.391, +39.658 mV and B +5 292.146, +5 291.825, +5 291.860, +5 291.788, +5 291.777 mV:
the figures of notes-R2, reproduced. One reading at 6 V has about 0.3–0.5 mV of noise (the meter's readings at 6 V
scatter more than at 0 V), and it was taken at another moment than most of the meter's rows, while the level wanders
by tenths of a millivolt. Compared at the same moments, the difference is the same at every level within 0.053 mV
(slopes 4 and −4 ppm), and its medians fall on exactly −39.177 and −5 291.789 mV at most levels: both files hold the
same conversions, offset by a constant (as X3 found for R1). So **BL522 (70–100 ppm) came from the hand comparison's
method, not from the meters or the tool**; it is closed.

## Checks

- `node scripts/harness/bench/compare/selftest.mjs`: 25 cases pass on Node 26.8.1 and Node 22.24.0, the 15 staircase
  cases unchanged and 10 new ones: five levels with the clock 2.7 s ahead at 2 350 ppm (PASS, rate fitted from 4
  edges); the meter's log 39 mV high (PASS-OFFSET); one level 0.5 mV off (FAIL naming it); three levels with the PC
  5 s behind and no drift (PASS, about 0 ppm fitted); three levels with one 0.3 mV off and a frozen stretch inside a
  level (FAIL naming it); run 2's shape, HOLD across three steps and inside two levels with the level wandering 0.4 mV
  (1 live edge, the rate assumed, 3 late edges found 4.8–5.0 s late, levels PASS-OFFSET within 0.01 mV, rows FAIL on
  the frozen rows); the same with no drift and `--ppm 0`; two levels judged and one NO-STEPS; A + B on five levels with
  HOLD at other times on each meter (PASS) and one level 3 mV off (FAIL); the command line (the switch, `--levels`,
  `--ppm`, exit codes). Leaving out the rows under frozen stretches is checked: without it the HOLD case fails
  (0.093 mV against 0.06).
- `npm run check:repo`: 9 of 9 pass.
