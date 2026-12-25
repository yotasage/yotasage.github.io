# Instrument control: the real-run comparison

`compare.mjs` checks a file the bench wrote against the log the meter wrote itself during the same run, by D56's bar
(rows and levels, in `bar.mjs` for a staircase and `levels.mjs` for a few long levels), and two bench files of two
meters against each other (D56's A + B, and D42's row times). Dependency-free, Node 22 or newer. It imports nothing of the site: its parser is its own, so an error in
`lib/bench/log/` cannot hide in both. The files are read where they are, by exact path; the owner's files are never
copied into the repo. The run itself: [docs/bench/real-run.md](../../../../docs/bench/real-run.md); why the bar is what it
is and what R1 gave: [docs/bench/notes-X3.md](../../../../docs/bench/notes-X3.md).

```
node scripts/harness/bench/compare/compare.mjs <bench file> <meter's own log file> --events <the run's events file> [--key HMC8012:<serial>]   [options]
node scripts/harness/bench/compare/compare.mjs --pair <bench file of meter A> <bench file of meter B>   [options]
node scripts/harness/bench/compare/selftest.mjs
```

Options (defaults): `--min-minutes 10`, `--level-mv 0.1`, `--equal-pp 1.5`, `--gap 1` (s), `--step-mv` (auto),
`--window 30` (s), `--max-ppm 10000`, `--pair-mv 2`, `--repeat-mv 1`, `--drift-mv 0.3`, `--list 20` (rows listed of
each kind; 0 lists none), `--levels` (judge as a few long levels; by itself below 10 steps), `--ppm` (the meter log's
clock rate against the PC on the levels path; by default fitted from 2 live edges up, else 2 360), `--trim-ms 500` and
`--min-rows 5` (a step's flat part: left out after and before its edges, and the rows it needs; R3's 1 s steps of
5 rows: `--trim-ms 250 --min-rows 2`).

Exit code 0 for `PASS` and `PASS-OFFSET`, 1 for `FAIL`, 2 for a wrong call or a file that is no HMC8012 log, 3 for
`NO-STEPS` (fewer than 2 levels both files share: the levels, and so the clocks, cannot be judged).

## Reading the files

Both files in the HMC shape (docs/bench/notes-B1a-R0.md §3): the `"Date:"` line, the column line with `Timestamp`,
rows `value;flag;hh:mm:ss:mmm`. `#` lines among the rows are skipped. A time that steps back by more than 12 h is the
next day. The meter's rows end in the meter's clock time, the bench's in the PC's. Text that is no finite number (over
range) is a row without a value.

## D56's bar for one meter

1. **The staircase.** An edge is a change from one row to the next above 40 times the noise of successive differences
   (at least 5 mV; `--step-mv` sets it), joined with the changes beside it above a quarter of that (a DAC step inside a
   conversion gives a reading in between); its time is when the value passed half way. A **gap** is two rows further
   apart than `--gap` and 5 row periods; no edge or step crosses one. A step's **level** is the median of its flat part
   (`--trim-ms`, half a second, left out after and before its edges, at least `--min-rows`, 5, rows), consecutive
   equal values taken once, so a doubled row (judged by the rows) does not move it. Once the clocks are found (2), a
   step's level in both files comes from the same conversions (R3): each of the meter log's rows in its flat part with
   the bench row nearest its time on the clock line, within half a row period; on 1 s steps of 2 or 3 rows each file's
   own flat part would take other rows at the ends and move a median by more than the bar.
2. **The clocks, from the edges.** The meter's own log stamps its rows on an exact 200 ms grid while it converts every
   200.47 ms or so, so its stamps run about 2 360 ppm slow against the PC (R1: 5.6 s over 40 minutes). The line
   bench − meter = a + b·(t − t₀) is found by votes: every pair of edges of like sign and size within `--window` votes,
   for each rate on a 50 ppm grid up to `--max-ppm`, for an offset at the meter log's start in 200 ms bins (R3: the window
   holds at the start; over 21.7 h the stamps had moved 91 s by the log's middle, and a window taken there let a pass
   of the 64 s sawtooth win). The fullest places are matched
   (edges within 400 ms), fitted and matched again; a staircase repeats, so an offset one step off matches most edges
   too, and the place where the most steps differ by one amount (within 1 mV) wins. Reported: the offset at the meter
   log's start and end, the drift in ppm, the edges' times against the line, and the next best place's count.
3. **Rows** over the span both files cover, outside the bench file's gaps (the meter's rows more than half a period
   inside a gap are left out): only a gap the events file gives a reason for is left out, a pause at the panel
   (`panel-pause`/`panel-resume`), a lost link (`disconnect`, `connect`, `gap`/`resume reason=fault`) or a stop
   (`reason=stop`, the session's `start`/`stop`), from this meter (`--key`) or the session, within 2 s of the gap
   (review 3, finding 7); any other gap, and every gap when `--events` is not given, FAILs the rows and is listed as
   "GAP WITH NO REASON", and the share of the run left out is printed. Then the counts, rows a second on the PC's clock, and the share of rows equal to the one
   before (the bench's rounded to the meter's decimals). `PASS` when the compared time is at least `--min-minutes`,
   the counts differ by at most 2 + 2 per gap (a row at each end of the span and of each gap can fall either way),
   and the bench's equal share is at most `--equal-pp` points above the meter's (R1: 4.0 and 5.3 % in the meters'
   logs, 13.3 and 14.5 % in the old bench files).
4. **Levels** of the steps both files hold between the same two edges (at least 10, else the few-levels path below): bench − meter
   per step, its median is the **constant offset**, and each step's difference from that offset must be within
   `--level-mv`. Reported: the offset, the steps' spread (median, p95, max), the slope of the difference with the level,
   and every step off (time, level, mV). `PASS-OFFSET` when every step is within the tolerance of the offset but the
   offset itself is above it: the meter's own log is offset, and the display decides which file is right (notes-R1:
   A's stick log read 39.2 mV above its display; the tool equalled the display).
5. **The verdict:** `PASS` when rows and levels pass, `PASS-OFFSET` when the rows pass and the levels pass with an
   offset, `FAIL` otherwise, with the reasons. Fewer than 10 steps (or no staircase at all) are judged as a few long
   levels (below), which answers `NO-STEPS` only when fewer than 2 levels are shared.

**The rows paired one by one** follow, for information (D34's bar was the same rows and the same values): on the
edges' clock line, with the levels' offset taken from the bench's values, both files are walked in time; a bench row
within a quarter of the meter's row period of a meter row is its pair, further than three quarters one side has a row
the other lacks, in between the six values that follow decide. Reported: matched pairs, values equal to 6 decimals,
pairs one last digit apart, missed and extra or doubled rows with their times (the meter's rows in the bench file's
gaps counted apart), the offset and drift from the pairs, and the bench's stamp against the meter's row time. Without
a staircase the offset is found from runs of 5 equal values instead (`--window`).

## A few long levels (`levels.mjs`, X8)

A run that holds a few levels a minute or more each (run 2: five DAC codes) has too few edges for the staircase path.
When that path finds fewer than 10 steps both files share, or with `--levels`, compare.mjs judges the files as a few
long levels, and says so on its first lines. Why it is built so and what it gave on run 2:
[docs/bench/notes-X8.md](../../../../docs/bench/notes-X8.md).

1. **Edges** as the staircase's (an edge broken by a doubled in-between reading joined again). **HOLD:** 10 equal rows
   or more are a frozen reading (the bench writes the display's frozen value while HOLD is on, D60; the meter's own
   log goes on live). An edge that ends one is late (HOLD released after the input stepped): it is matched as late and
   never sets the clock.
2. **The clocks** from the edges there are: every pair of like edges within `--window` is a candidate, the one that
   matches the most live edges wins. From 2 live edges up the rate is fitted (± from the row periods); from 1 an
   offset only, with the meter log's usual 2 360 ppm or `--ppm`; `--ppm` given, always that rate; with no live edge
   the least late held edge bounds the offset. The report says which.
3. **Rows** exactly as the staircase's (bar.mjs's `rowsPart`). Frozen readings count in the equal share as before; the
   report says how many stretches and rows there were.
4. **Levels**: every part between edges, gaps and the files' ends (the first and last too), each live part of the bench
   file with the meter's part it overlaps most, over the time both cover (half a second after an edge and before a
   live edge left out; a part before a late edge ends where the frozen reading starts). Rows of both files inside a
   frozen stretch of either are left out (the level wanders by tenths of a mV over a minute: other moments must not be
   compared). A level is the median of 5 values or more in each file, consecutive equal values once. bench − meter per
   level, its median the constant offset, each level within `--level-mv` of it: `PASS`, `PASS-OFFSET`, `FAIL`;
   `NO-STEPS` with fewer than 2 levels. A table lists each level: from, to (bench clock), the bench's level, bench −
   meter and against the offset in mV, the rows of each file (values used, in frozen stretches). The slope with the
   level is given from 3 levels.
5. **The verdict** combines rows and levels as the staircase's.

**The sign:** every report gives bench − meter (the tool's file minus the meter's own log). Run 2's meters' logs read
above the tool: −39.177 mV (A) and −5 291.789 mV (B) here.

## `--pair`: A + B per step

For two meters on a DAC's P and N outputs, both bench files on the same PC clock: the edges of A and B within 400 ms
of each other are the same, and the steps between two such edges give A + B. `PASS` when every step's sum is within
`--pair-mv` of the median sum (P and N need not mirror each other exactly at every code: R1's sums spread 1.5 mV),
every visit of a code that comes again is within `--repeat-mv` of that code's mean sum (R1: 0.55 mV, the DAC's own
wander between visits), and the sum drifts by at most `--drift-mv` over the run (of the repeats, each code's own sum
taken out; R1: −0.008 mV). Then D42's row times: for every row of A outside either file's gaps, the time to the
nearest row of B: median, p95, max, and which meter is ahead at the median; the two ADCs run free, so up to half a row
period is expected.

On a few long levels (fewer than 10 steps both files hold, or `--levels`): the levels as above on the PC's clock both
files share, frozen stretches of either left out, A + B per level within `--pair-mv` of the median sum. Repeats and
drift are not judged on codes visited once.

## The selftest

`selftest.mjs` makes files where what differs is known and asserts the report finds exactly that. A DAC staircase of
16 codes of about 97 mV with their own DNL, 10 s a step, read by a meter converting every 200.47 ms whose own log
stamps 200 ms a row (2 350 ppm) and holds the same conversions as the bench's file, the bench's stamps 20 to 120 ms
late on a PC clock 2.7 s ahead: a clean pair (PASS, clock and drift found), R3's shape (1 s steps through 64 codes for
1.7 h, the log's middle out of a 5 s window: PASS, the right pass of the sawtooth found), every 25th row doubled (rows FAIL by count
and equal share, levels PASS), every 25th row missing (rows FAIL), one step 0.5 mV off (levels FAIL naming that step),
the meter's log 39 mV high (PASS-OFFSET), the PC 5 s behind across midnight (PASS), a 4 minute gap in the bench file
(left out for a pause, a lost link or a stop: PASS; with a HOLD gap, a missed answer or busy, another meter's pause, a
note, a 1.6 s hole or no events file: FAIL), a run under 10 minutes, an input that never steps (NO-STEPS); A + B of two meters with each code's N
up to 1 mV off P's mirror (PASS) and with the sum drifting 1 mV (FAIL); the rows paired one by one finding 3 missed
and 2 doubled rows; the rounding pieces; and the command line's exit codes and `--pair`. `selftest-levels.mjs` (run by `selftest.mjs`; its
file helpers and the staircase's are in `fixtures.mjs`) does the same for a few long levels: five levels on a clock
2.7 s ahead at 2 350 ppm (PASS, the rate fitted), the meter's log 39 mV high (PASS-OFFSET), one level 0.5 mV off
(FAIL naming it), three levels with the PC 5 s behind and no drift, three levels with one 0.3 mV off and a frozen
stretch, run 2's shape (HOLD across three steps and inside two levels, the level wandering 0.4 mV: one live edge, the
rate assumed, three late edges, levels PASS-OFFSET, rows FAIL on the frozen rows), the same with `--ppm 0`, two
levels judged and one NO-STEPS, A + B on five levels (PASS, and FAIL with one level 3 mV off), and the command line.
25 cases; they pass on Node 22.24.0 and Node 26.
