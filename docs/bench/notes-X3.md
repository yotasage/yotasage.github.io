# Instrument control: step X3, the comparison checks D56's bar (after R1)

R1's F7 ([notes-R1.md](notes-R1.md)): `compare.mjs` checked D34's bar (the same rows and the same values to 6 decimals
as the meter's own log) and failed on both meters with "not aligned". It now checks D56's: rows and levels, and A + B
for two meters. The script's own parser and the rows paired one by one stay (informational). How to run it and every
option: [scripts/harness/bench/compare/README.md](../../scripts/harness/bench/compare/README.md).

## What R1's comparison really ran into

Two things, found while building the new bar. Neither is the tool's fault, and the first corrects notes-R1:

- **The meter's own log stamps its rows on a grid that runs 2 360 ppm slow.** Its rows are exactly 200 ms apart by its
  stamps, but the meter converts about every 200.47 ms (the period X1 learnt from `FETC?`), so the log's time falls
  behind the PC's by 5.6 s over R1's 40 minutes: bench − meter went from 2.35 to 8.86 s for A and from −4.42 to 1.84 s
  for B (2 371 and 2 362 ppm from the staircase's edges, 2 362.5 and 2 362.7 ppm from the rows). The old script, and
  the hand check of notes-R1, aligned the files with one constant offset, so after a minute they compared neighbouring
  conversions. That is where "94 of 10 289 rows equal" came from.
- **The meter's own log holds the same conversions as `FETC?`, offset by a constant**: B's log 0.083 mV below the
  bench's file at every step, A's 39.177 mV above (notes-R1's 39.2 mV; the tool equalled the display). With the
  drift and the offset taken out, the rows paired one by one are equal to 6 decimals in 9 164 of 11 868 pairs (A) and
  7 218 of 9 288 (B), and one last digit apart in 586 and 434 more; the rest are mostly next to the 1 275 and 1 009
  rows the old driver doubled, where pairing by time cannot tell which twin goes with which row. So notes-R1's
  "the meters' own logs hold other readings than FETC? returns" is wrong. D56's bar is kept as the verdict (the
  owner's decision; it holds whatever the log's offset); D34's equal values could come back as a third measure, and the
  informational section already reports them. Whether A's 39 mV comes from its null (0.393 mV × 100) is still open.

## The bar as implemented (`bar.mjs`)

- **Steps.** An edge is a row-to-row change above 40 times the noise of successive differences (at least 5 mV),
  joined with the changes beside it above a quarter of that, as a DAC step inside a conversion gives one reading in
  between (in R1 about a third of the steps were split over two rows, in both files alike); its time is when the value passed
  half way. A step's level is the median of its flat part, half a second left out after and before its edges, at least
  5 rows, **consecutive equal values taken once**: without that, B's doubled rows moved two of 162 steps by 0.107 and
  0.119 mV, and the levels would judge the rows a second time. The median of an even count is the mean of the middle
  two (taking the lower one left a step of B 0.107 mV off, from one row more at the step's end).
- **Gaps.** Two bench rows further apart than 1 s and 5 periods (R1's B: the 240 s front-panel pause and the 277.5 s
  pulled cable, which the bench file shows only as a jump in time; the X1 driver also opens one for HOLD). No edge or
  step crosses a gap, and the meter's rows inside one are not counted.
- **Clocks.** Votes of every pair of like edges within 30 s, over offset (200 ms bins) and rate (±10 000 ppm, 50 ppm
  grid); the fullest places are matched (400 ms), fitted, matched again, and the one where most steps differ by one
  amount within 1 mV wins. A sawtooth staircase matches nearly as many edges one step off (R1: the next best place
  had 142 and 112 agreeing steps against 204 and 162), but its step differences follow the DNL.
- **Rows** pass when the compared time (overlap less gaps) is at least 10 minutes, the counts differ by at most
  2 + 2 per gap, and the bench's share of rows equal to the one before is at most 1.5 points above the meter's. The
  share has a sampling noise of about 0.2 points over 12 000 rows; R1's meters gave 4.0 and 5.3 % over the compared spans (B 5.7 % over its whole log),
  X1's replay of R1 4.0 and 5.3 %, the old bench files 13.3 and 14.5 %.
- **Levels**: the median of bench − meter over the steps is the constant offset, and every step must be within
  0.1 mV of it (D56). R1's steps were within 0.059 and 0.060 mV (p95 0.024 and 0.030 mV), so 0.1 mV holds without a
  noise allowance as long as both files hold the same conversions; an allowance from the steps' own scatter
  (4 × 0.06 mV) would have let a 0.2 mV step through. `PASS-OFFSET` when the offset itself is above 0.1 mV, with a line that the display decides.
- **A + B** (`--pair`). The DAC's P and N do not mirror each other exactly at every code: R1's sums spread 1.5 mV
  around −6.063 485 V, the same codes giving the same excess at every visit, so "constant within the noise" is judged
  as (a) each step within 2 mV of the median sum, (b) each visit of a code within 1 mV of that code's mean (R1: max
  0.552 mV, p95 0.311 mV; the noise of one step's sum is only 0.069 mV, the rest is the DAC wandering between visits:
  at −5.29 V, P moved 0.74 mV in 10 minutes while N moved 0.1 mV), and (c) a drift of the repeats over the run within
  0.3 mV (R1: −0.008 mV). A sum that drifts 1 mV over a run fails (c); a wrong pairing of steps fails (a) by a step
  size.
- **Exit codes**: 0 `PASS` and `PASS-OFFSET`, 1 `FAIL`, 2 a wrong call, 3 `NO-STEPS` (new: no staircase in both
  files, so nothing aligns the clocks, or too few steps to judge the levels).
- **Size**: `bar.mjs` 26 kB, `compare.mjs` 25 kB, `selftest.mjs` 17 kB, under the 40 kB budget.

## Checks

- `selftest.mjs` passes on Node 26.8.1 and Node 22.24.0 (under a second): a clean staircase (PASS; 3 840 rows against
  3 838, 76 steps within 0.035 mV, clock 2.965 s and 2 361 ppm found for 2.97 s and 2 350 ppm), every 25th row
  doubled (rows FAIL +153, equal share 3.9 against 0.1 %, levels PASS), every 25th missing (rows FAIL −151), one step
  0.5 mV off (levels FAIL naming that step, +0.500 mV), the meter's log 39 mV high (PASS-OFFSET, −39.000 mV), the PC 5 s
  behind across midnight (PASS), a 4 minute gap (left out, PASS), a run under 10 minutes (FAIL for its length only),
  an input that never steps (NO-STEPS), A + B with each code's N up to 1 mV off P's mirror (PASS) and drifting 1 mV
  (FAIL, 0.927 mV found), the rows paired one by one (3 missed and 2 doubled found), the rounding pieces and the
  command line's exit codes.
- The three runs on R1, below, give what R1 showed: rows FAIL on both meters (5.52 rows a second against 4.99), levels
  PASS for B and PASS-OFFSET for A (−39.177 mV), A + B PASS. Node 22.24.0 gives the same exit codes (1, 1, 0).

## R1 with the new bar

Run in `.local/real-run-1/` with `--list 0` (no rows of the owner's files listed):

```
D56's bar (rows and levels): bench HMC8012_029970603_1.CSV 13143 rows, meter's log A0011.CSV 13730 rows
staircase: edges bench 258, meter 275; reading noise 0.088 and 0.115 mV
clocks aligned by 223 edges and 204 steps (next best alignment 142 agreeing steps): bench (PC) − meter 2.353 s at the meter log's start, 8.863 s at its end, 2371 ppm; edge times against the line median 24 ms, p95 71, max 106
overlap 18:51:16.282 to 19:30:53.680 on the meter's clock (39 min 37.4 s), 0 gap(s) in the bench file left out (0.0 s), 39 min 43.0 s of the PC's clock compared
rows: bench 13143, meter 11887 (+1256; ±2 allowed); 5.515 against 4.988 rows a second; equal to the row before (to 6 decimals) 13.3 % against 4.0 %
rows FAIL: 13143 rows against the meter's 11887 over the same span (+1256, 10.57 %; at most ±2 allowed); 13.3 % of the bench's rows equal the one before against the meter's 4.0 % (doubled rows)
levels of 204 steps: bench − meter -39.177 mV (median, the constant offset); each step against it median 0.001 mV, p95 0.024, max 0.059; slope with the level 0 ppm
levels PASS-OFFSET
the meter's own log is offset from the bench's by -39.177 mV at every step: the display decides which is right (notes-R1: A's stick log read 39.2 mV above its display, the tool equalled the display)
FAIL: 13143 rows against the meter's 11887 over the same span (+1256, 10.57 %; at most ±2 allowed); 13.3 % of the bench's rows equal the one before against the meter's 4.0 % (doubled rows)

rows paired one by one (informational; the verdict is D56's above):
bench file   HMC8012_029970603_1.CSV: 13143 rows
meter's log  A0011.CSV: 13730 rows, values with 6 decimals
meter's row period 200 ms (median)
aligned by the staircase's edges (the clock line above), bench − meter = 2.353 s at the meter log's start
overlapping span 39 min 37.4 s: 18:51:16.282 to 19:30:53.680 on the meter's clock
rows over the span: bench 13143, meter 11888
matched pairs 11868: equal to 6 decimals once the levels' offset (-39177 in the last digit) is taken from the bench's values 9164, one last digit apart 586 (rounding class), different 2118
missed (in the meter's log, not the bench's) 20; extra or doubled (in the bench's, not the meter's) 1275; unpaired at the span's edges 0 (not counted)
clock offset, bench (PC) − meter: 2.679 s at the start, 8.295 s at the end; drift 5616.7 ms over the run (2362.5 ppm)
bench stamp against the meter's row time, the offset and drift taken out: median 56.4 ms, p95 115.1 ms, max 154.5 ms (earliest -109.9, latest +154.5); the meter's log has whole milliseconds
D34's old bar: FAIL: 20 row(s) of the meter's log are not in the bench's file; 1275 row(s) of the bench's file are not in the meter's log; 13143 rows against 11888 over the same span; 2118 pair(s) differ by more than one last digit (pairs 11868, equal 9164, last digit 586, different 2118, missed 20, extra 1275)
exit 1

D56's bar (rows and levels): bench HMC8012_029645241_1.CSV 10297 rows, meter's log B0014.CSV 13258 rows
staircase: edges bench 199, meter 266; reading noise 0.075 and 0.087 mV
clocks aligned by 177 edges and 162 steps (next best alignment 112 agreeing steps): bench (PC) − meter -4.424 s at the meter log's start, 1.838 s at its end, 2362 ppm; edge times against the line median 23 ms, p95 78, max 90
overlap 18:51:23.267 to 19:31:00.682 on the meter's clock (39 min 37.4 s), 2 gap(s) in the bench file left out (517.8 s), 31 min 5.2 s of the PC's clock compared
rows: bench 10297, meter 9307 (+990; ±6 allowed); 5.521 against 4.990 rows a second; equal to the row before (to 6 decimals) 14.5 % against 5.3 %
rows FAIL: 10297 rows against the meter's 9307 over the same span (+990, 10.64 %; at most ±6 allowed); 14.5 % of the bench's rows equal the one before against the meter's 5.3 % (doubled rows)
levels of 162 steps: bench − meter 0.083 mV (median, the constant offset); each step against it median 0.000 mV, p95 0.030, max 0.060; slope with the level 0 ppm
levels PASS
FAIL: 10297 rows against the meter's 9307 over the same span (+990, 10.64 %; at most ±6 allowed); 14.5 % of the bench's rows equal the one before against the meter's 5.3 % (doubled rows)

rows paired one by one (informational; the verdict is D56's above):
bench file   HMC8012_029645241_1.CSV: 10297 rows
meter's log  B0014.CSV: 13258 rows, values with 6 decimals
meter's row period 200 ms (median)
aligned by the staircase's edges (the clock line above), bench − meter = -4.424 s at the meter log's start
overlapping span 39 min 37.4 s: 18:51:23.267 to 19:31:00.682 on the meter's clock
rows over the span: bench 10297, meter 9308 (outside the bench file's 2 gap(s), which hold 2580 of the meter's rows)
matched pairs 9288: equal to 6 decimals once the levels' offset (83 in the last digit) is taken from the bench's values 7218, one last digit apart 434 (rounding class), different 1636
missed (in the meter's log, not the bench's) 20; extra or doubled (in the bench's, not the meter's) 1009; unpaired at the span's edges 0 (not counted)
clock offset, bench (PC) − meter: -4.333 s at the start, 1.285 s at the end; drift 5617.1 ms over the run (2362.7 ppm)
bench stamp against the meter's row time, the offset and drift taken out: median 56.2 ms, p95 114.6 ms, max 147.0 ms (earliest -108.0, latest +147.0); the meter's log has whole milliseconds
D34's old bar: FAIL: 20 row(s) of the meter's log are not in the bench's file; 1009 row(s) of the bench's file are not in the meter's log; 10297 rows against 9308 over the same span; 1636 pair(s) differ by more than one last digit (pairs 9288, equal 7218, last digit 434, different 1636, missed 20, extra 1009)
exit 1

D56's bar (A + B per step): edges A 258, B 199, matched 188; 158 steps both hold
A + B -6.063485 V (median); each step against it median 0.357 mV, p95 1.093, max 1.497 (±2.000 allowed: P and N need not mirror each other exactly at every code)
59 codes visited more than once (153 visits): each visit's A + B against its code's mean median 0.105 mV, p95 0.311, max 0.552 (±1.000 allowed; noise of one step's sum about 0.069 mV)
drift of A + B -0.008 mV over 39 min 20.0 s (±0.300 allowed) (of the repeats, each code's own sum taken out)
PASS: A + B within 2.000 mV of -6.063485 V at every step, each code's sum repeating within 1.000 mV, drift within 0.300 mV

meter A  HMC8012_029970603_1.CSV: 13143 rows
meter B  HMC8012_029645241_1.CSV: 10297 rows
overlapping span 39 min 43.0 s, 2 gap(s) left out: 10292 rows of A, 10296 of B; A's row period 187 ms (median)
time from a row of A to the nearest row of B (PC stamps): median 30.0 ms, p95 82.0 ms, max 112.0 ms; B is 5.0 ms before A at the median
D42: the two ADCs run free, so up to half a row period between nearest rows is expected; more than that is rows missing on one side.
exit 0
```

## Left for later

- A rerun with the X1 driver (D59) is what the rows' bar is for: X1's replay of R1 gave 5.006 and 4.998 rows a second
  against 4.988, which is +0.36 % and +0.2 %, still above the 2 + 2 per gap rows this bar allows over 40 minutes.
- An equal-values measure (the rows paired one by one, with the drift and the offset taken out) could join the bar
  once the bench no longer doubles rows; the pairing by time is not reliable next to doubled rows.
- A's 39.177 mV: null off at the meter, to see whether its own log's offset follows the null.
