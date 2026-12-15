# Instrument control: the real-run comparison

`compare.mjs` checks a file the bench wrote against the log the meter wrote itself during the same run (D34), and two
bench files of two meters against each other (D42). Dependency-free, Node 22 or newer. It imports nothing of the site:
its parser is its own, so an error in `lib/bench/log/` cannot hide in both. The files are read where they are, by
exact path; the owner's files are never copied into the repo. The run itself: [docs/bench/real-run.md](../../../../docs/bench/real-run.md).

```
node scripts/harness/bench/compare/compare.mjs <bench file> <meter's own log file>   [--window 30] [--min-minutes 10] [--list 20]
node scripts/harness/bench/compare/compare.mjs --pair <bench file of meter A> <bench file of meter B>
node scripts/harness/bench/compare/selftest.mjs
```

Exit code 0 for `PASS` and `PASS-ROUNDING`, 1 for `FAIL`, 2 for a wrong call or a file that is no HMC8012 log.

## What it does

1. **Reads both files** in the HMC shape (docs/bench/notes-B1a-R0.md §3): the `"Date:"` line, the column line with
   `Timestamp`, rows `value;flag;hh:mm:ss:mmm`. `#` lines among the rows are skipped. A time that steps back by more
   than 12 h is the next day. The meter's rows end in the meter's clock time, the bench's in the PC's.
2. **Rounds the bench's values as the meter does.** The meter's log has 6 decimals, the bench's the text `FETC?` gave
   (9 digits, `-5.77011919E+00`). The bench's text is rounded to the meter's number of decimals, half away from zero,
   in whole-number arithmetic on the digits as written (no binary fraction in between).
3. **Finds the clock offset from the values, not from the clocks.** Every run of 5 consecutive values that are not
   all the same is looked up in the other file; each place both files hold the same run, at clock times no more than
   `--window` seconds apart (default 30), votes for its time difference. The fullest place wins; the report says how
   many runs agree and how many voted for the next best place. Values that never change cannot be aligned, and the
   script says so.
4. **Pairs the rows over the span both files cover**, walking both in time with the offset followed as it drifts: a
   bench row within a quarter of the meter's row period of a meter row is its pair; further than three quarters,
   one side has a row the other lacks; in between, the six values that follow decide (a tie goes by time). So a row
   missing inside a flat stretch is found by its time, and a doubled one too.
5. **Reports:** rows in each over the span; matched pairs; values equal to 6 decimals; pairs exactly one last digit
   apart (their own class: the meter rounds its own number, the bench the 9 digits it was sent, so these are rounding
   and not other readings); pairs that differ by more; **missed** rows (in the meter's log, not the bench's) and
   **extra or doubled** rows (in the bench's, not the meter's), each with its time, value and line; rows without a
   partner within one period of the span's ends are edges and not counted; the clock offset (bench − meter) at the
   start and the end and the drift between (a straight-line fit, ms and ppm); and the bench's stamp against the
   meter's row time with offset and drift taken out (median, p95 and max of the absolute difference, the earliest and
   the latest). The meter's log has whole milliseconds, so half a millisecond of that is the meter's.
6. **The verdict (D34's bar):** `PASS` when the span is at least 10 minutes, both have the same number of rows over
   it, none is missed or extra and every value is equal to 6 decimals. `PASS-ROUNDING` when the only differences are
   pairs one last digit apart (the count is in the line). Otherwise `FAIL` with the reasons and the counts.

`--pair`: for every row of A inside the span both files cover, the time to the nearest row of B (both stamped by the
same PC): median, p95, max, and which meter is ahead at the median. The two ADCs run free (D42), so up to half a row
period is expected.

## The selftest

`selftest.mjs` makes pairs of files where what differs is known and asserts the report finds exactly that: a 14 minute
log at 200 ms a row with flat stretches of 1 to 40 rows, the PC clock 2.7 s ahead and gaining 40 ppm, stamps up to
30 ms late, 3 rows removed, 2 doubled, 7 values one last digit off and 1 wrong (found at their times; offset within
3 ms, drift within 3 ppm); a clean pair (PASS); the rounding class; a run under 10 minutes; 100 ms rows across
midnight; clocks 95 s apart (not aligned at the default window, aligned with `--window 120`); two rows removed in a
row; the command line's exit codes; and `--pair` on two meters 60 ms apart. Its expected roundings are worked out
another way than `compare.mjs` does (whole-number division against BigInt). It passes on Node 22.24.0 and Node 26.
