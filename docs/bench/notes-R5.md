# Real run R5: nine days, 2026-12-20 to 2026-12-29 (the owner's `MEAS\LONG\4`)

The page from `main` (deployed 2026-12-19, `ade0672b`), Chrome 158, four HMC8012s over USB VCP: 029970603 (A) and
029645241 (B) on DC V 40 V with their own logs `A10_recovered.CSV` and `B10.CSV`, 029677825 and 029781787 on SENSOR,
PT100, 2W. Debug log on, trace folded. 19:49:13 to 22:18, 218.4 h, the tab hidden nearly all the while.

## What the run says

- **Logging held for nine days.** B: 3 923 248 rows, no gap over 4 s. A: 3 920 871 rows and one gap of 320 s
  (2026-12-23 21:24:45 to 21:30:05), when the meter stopped answering; the retries bound it again.
- **A's own log ended in that gap:** `DATA:LOG:STAT?` was 1 at 21:24:47 and 0 at 21:30:08, and stayed 0 until
  2026-12-29 22:15:41 (PC time), when it went to 1 and the meter stopped answering again (probably Log pressed to stop a log that
  was already off). `A10_recovered.CSV` has 1 317 915 rows and ends 68 s before the tool's last row ahead of the gap;
  1 317 731 of them are the tool's rows to 1 µV in the same order, the rest lie at the PC's stalls.
- The meters' own files count exactly 200 ms a row where a conversion takes 200.47 ms (hmc8012.md), so `B10.CSV`'s
  last time is 30 min early.
- 144 faults, nearly all stalls of the PC of 1 to 5 s and the timeouts with them.

## The fault: every card "10 s ago · not updating" while logging

A reading's time is the worker's monotonic clock (`performance.timeOrigin + performance.now()`) plus an offset taken
once at start, the scale of the data files (D20). The cards took its age from `Date.now()`, which the PC corrects
against the internet: 13.6 ppm apart here, 5 s (`STALE_MS`) after 4.3 days, 10.6 s at the end. The rows were written
all the while. The trends were drawn against `Date.now()` too, so they were dashed and ended short of the right edge.

- **Ages and trends** count from `LiveNow` (`lib/bench/view/livenow.ts`): the newest message's `t + ageMs`, carried on
  by the page's own monotonic clock. A PC clock set by hand does not change them either.
- **What is PC time** (the snapshot's time, since, last seen, folder copies, names of combined files) reads the PC's
  clock as it is now (`BenchCore.wall`), so the elapsed time of a log started days after the load is right.
- **The instruments' clocks** were measured against, and would have been set to, the offset of the page's start: ten
  seconds off here. `wallOffset()` is read as each measurement and each set starts.
- **A stop time** is looked at again every hour against the PC's clock.
- **The files keep their scale:** one offset for a session, no jump, the hourly clock pairs beside it (BL839).

Checks: `livenow.test.ts`, `worker/drift.test.ts` (fails without the fix), `rm6b` in `check-c6.mjs`.
