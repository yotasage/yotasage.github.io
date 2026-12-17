# Instrument control: the overnight run (R3, 2026-12-15 23:29 to 2026-12-16 21:19)

The owner's first long run, from the lab PC with the live tool, read only; tested on 2026-12-16 on branch `bench-ui`
(after C6b). The files are in the owner's `C:\Users\jonathse\OneDrive - NTNU\MEAS`, read there by exact name and never
copied: the tool's `HMC8012_029970603_1.CSV` (meter A), `HMC8012_029645241_1.CSV` (meter B),
`HMC8042_029979945_1.CSV`, `HMC8042_029979958_1.CSV` and `InstrumentControl_events_2026-12-15_232931.txt`, the
meters' own logs `A5.CSV` and `B5.CSV`, and `T5.csv` (the board's temperature, 32.76 to 32.86 °C). The comparison's
outputs are in the git-ignored `.local/real-run-3/`.

## The run

- Four instruments on USB: the meters at DC V, 40 V range, SLOW, null on (A 0.536 mV, B 0.5 mV, both nulled at the
  panel after R2); the supplies 945 (CH1 15 V 53.8 mA, CH2 15 V 16.4 mA) and 958 (CH1 6 V 380 mA, CH2 off).
- The input: the DAC's sawtooth of 64 codes, **1 s a code** (5 conversions), about 97 mV a code, 0 to −6.06 V, again
  every 64 s: 77 970 steps a meter in 21 h 42 min.
- Session start 23:29:31, Stop and connect again at 23:35, the meters' own logging started at their panels at 23:37:11,
  the four files from 23:37:22 to 21:19:30: 389 725 rows (A), 389 730 (B), 78 122 each supply (one a second).
- Events: A missed one `FETC?` as its own logging started (noted so, D61) and one at 02:59:37; nothing else but the
  hourly clock pairs. No link was lost, nothing fatal, no error-queue entry.
- The stamp clock (`performance.now()`) ran 13.6 ppm slow against Windows' clock (1.06 s over the run, in the
  clock-pair lines): as designed, the pairs tie the two.

## The meters' files against their own logs

`compare.mjs` with `--events` and `--trim-ms 250 --min-rows 2` (after the fixes below):

| | A 029970603 | B 029645241 |
| --- | --- | --- |
| Clocks (bench − meter at the log's start, drift) | +2.462 s, 2 343 ppm | −4.723 s, 2 341 ppm |
| Rows, tool / meter's log over the same span | 389 725 / 389 722 | 389 730 / 389 723 |
| Rows a second; equal to the row before | 4.988 / 4.988; 2.3 % / 2.3 % | 4.988 / 4.988; 2.8 % / 2.8 % |
| Levels: offset; steps within 0.1 mV of it | 0.000 mV; 77 956 of 77 957 (one −0.393) | 0.000 mV; 77 958 of 77 959 (one −0.161) |
| Rows paired one by one: equal to 6 decimals; one last digit apart; different | 379 928; 9 716; 52 | 380 027; 9 618; 60 |
| Missed; extra or doubled | 6; 29 | 13; 25 |
| Verdict | FAIL (rows: a 4.4 s gap at 02:24:46 with no reason) | FAIL (rows: a 1.3 s gap at 11:58:17 with no reason) |

- **The tool's values are the meters' own** to the last of the log's 6 decimals (the "one last digit apart" are
  `FETC?`'s 9 digits rounded the other way at a half), with no offset: the null set at the panel is the null the
  stick log uses (R2's 39 mV and 5.29 V came from a null set remotely).
- **The one step off on each meter** is D45's known ambiguity: a reply 320 to 360 ms late, and a reading written in
  its neighbour's place (A at 01:56:21 wrote −5.579098 twice and missed −5.578312), the count right.
- **Every other difference is a held-up page** (next section).
- **The supplies** wrote one row a second throughout (78 122 rows for 78 127 s), their only longer gaps the hold-ups.

## Held-up page: four times in 21.7 h, the four instruments at once

| PC time | Length | What the files show |
| --- | --- | --- |
| 23:38:18 | 4.3 s | both meters write their last value for 17 and 18 conversions, both supplies a 4.3 s gap |
| 02:24:46 | 4.4 s | A: a 4.4 s gap, then 21 rows on one stamp (02:24:50.533) holding a value converted 4 s before; B: its last value for 20 conversions; supplies 4.6 s gaps |
| 02:59:37 | about 1 s | A's second missed `FETC?` of the night; B a 0.95 s gap, its 4 conversions missed and 4 rows written at its end |
| 11:58:17 | 1.3 s | B a 1.3 s gap, then 5 rows on one stamp; A its value for 5 conversions |

No timer and no reply was handled for seconds in the worker, so no timeout fired and nothing was written to the
events file. The meters' own logs go on stepping through them: the tool's rows of those seconds hold the value before
(D45: the count stays, the values are lost), 52 and 60 rows. Where the page was hidden then is not known (the page
counts hidden time but does not write it down).

## Fixed on `bench-ui`

1. **A reply that waited through a hold-up was stamped when it was read** (`drivers/hmc8012.ts`), so the conversions
   it hid, which follow it, were all clamped to that moment (A's 21 rows at 02:24:50.533 and the 4.4 s gap before
   them), and the 4 s lag was learnt into the held readings' stamps (by 1/16). A reply later than its own timeout can
   only have waited through a hold-up: it is now stamped at its conversion, as a held reading is, and teaches nothing
   about the lag. Test: `hmc8012.test.ts` "R3", with `FakeClock.stall(ms)` (`clock.ts`), a held-up event loop: a
   4.3 s hold-up with a reply waiting gave 21 rows on one stamp and a 4 573 ms gap before the fix, one row a stamp
   and at most 344 ms after; with none waiting 425 ms; 300 rows for 300 conversions both ways.
2. **A hold-up leaves a trace.** A reply 1 s or more after its poll, or a poll timer 1 s or more late
   (`HELD_UP_MS`), is noted once as a `fault` with `code=late; fatal=no` ("The page was held up for 4.3 s (a paused
   tab or a busy computer): …"), shown as a missed answer in Diagnostics (`worker/diagnostics.ts`), not counted
   towards the three timeouts that end polling; the conversions it hid count in `stats.carried`, the hold-ups in
   `stats.heldUp`. The supplies have no such note (they write one row a second and nothing is carried).
3. **The comparison could not judge this run** (`scripts/harness/bench/compare/`):
   - its window for the clocks was taken at the meter log's middle, where after 21.7 h the meter's 2 340 ppm slow
     stamps had moved 91 s: a pass of the 64 s sawtooth 64 s away (B) or 92 s away (A) won, giving B "0.000 mV,
     53 021 steps off" and A "2 685 mV". The votes are now for the offset at the log's start (`bar.mjs`);
   - a step's flat part left out 500 ms at each end and needed 5 rows: 1 s steps had none, so it fell to the few-long-
     levels path, which aligned on nonsense. `--trim-ms` and `--min-rows` set them (250 and 2 here);
   - with 2 or 3 rows a step, each file's own flat part took other rows at the ends, which moved the medians by more
     than 0.1 mV in 14 % of the steps of the selftest's copy of this run. A step's level in both files now comes from
     the same conversions (each meter-log row of its flat part with the bench row nearest it on the clock line);
   - `selftest.mjs` has R3's shape (1 s steps through 64 codes for 1.7 h, the log's middle out of a 5 s window).

## Not fixed: for the owner

- **The rows' FAIL stays for this run's files**, written before fix 1 (A's gap) and with B's 1.3 s gap at 11:58 (the
  reply was not waiting there, so B's stamps jumped). From fix 1 on a hold-up leaves no gap in a meter's file, and
  fix 2 writes its `late` line; `compare.mjs` does not take `late` as a reason for a gap, since none should remain.
- **Why the page was held up is not known.** Four hold-ups of 1 to 4.4 s in a night: Windows (sleep of the display,
  a scan, an update) or Chrome. D51's own window was asked for; whether it was the front window is not in the files.
  If the values in those seconds matter, the only remedy is the meter's own log; the tool cannot read conversions it
  did not ask for (`FETC?` shows the latest).
- **A + B (`--pair`) fails** by R1's bars: 808 of 74 681 steps' sums more than 2 mV from the median (max 3.7 mV),
  repeats p95 1.24 mV (bar 1 mV); the drift passes (−0.20 mV over 21.7 h, bar 0.3). Each meter's file equals its own
  log, so the spread is in the input (the DAC over a night, and settling inside 1 s steps of 5 conversions), not in
  the tool; the bars come from 25 minutes of 10 s steps.
- A sub-second hold-up (as at 23:37:30, three conversions of A with the value before) is under `HELD_UP_MS` and
  not noted; the events file's lines are in the order written, so a timeout's line (written after the
  `DATA:LOG:STAT?` that asks why) can stand a few ms after a later one (23:37:11.769 after .773).
- `hmc8012.test.ts` is at 38.3 kB of the 40 kB budget: split it before it grows.

## Checks

On Node 22.24.0: the bench unit tests 242 of 242 (one new), `selftest.mjs` and `selftest-levels.mjs` pass (26
cases, one new), typecheck, check:repo and build:export (71 routes) pass; the browser harness on the export passes 166
of 166 and `--serial` 16 of 16 (one run before failed w8 alone: meter 2's largest gap, about 3.0 s in every run since
C2, fell under the check's 3 s; to widen it is left to the harness's owner). The runs:

```
node scripts/harness/bench/compare/compare.mjs "<MEAS>\HMC8012_029970603_1.CSV" "<MEAS>\A5.CSV" --events "<MEAS>\InstrumentControl_events_2026-12-15_232931.txt" --key HMC8012:029970603 --trim-ms 250 --min-rows 2 --list 12
node scripts/harness/bench/compare/compare.mjs "<MEAS>\HMC8012_029645241_1.CSV" "<MEAS>\B5.CSV" --events "<MEAS>\InstrumentControl_events_2026-12-15_232931.txt" --key HMC8012:029645241 --trim-ms 250 --min-rows 2 --list 12
node scripts/harness/bench/compare/compare.mjs --pair "<MEAS>\HMC8012_029970603_1.CSV" "<MEAS>\HMC8012_029645241_1.CSV" --trim-ms 250 --min-rows 2
```

Each meter takes about 6 to 12 minutes on the laptop (390 000 rows a file).

## Run 4 (2026-12-16, 22:35 to 22:59, the owner's laptop, Chrome 159, `bench-ui` with the fixes above)

The page through `next dev` on 3060, the four instruments, the same 1 s sawtooth, the meters' own logs `A6.CSV` and
`B6.CSV`; files in the owner's `Downloads\LOGS` (copies of the meters' in `MEAS`), the debug report
`Downloads\DEBUG\bench-debug-20261216-225815.json`. The window 10 minutes in front, then about 2 minutes each behind
VS Code, minimised, and as a background tab of its window.

- **No hold-up:** `heldUp` 0 on both meters, no `late` line. Something that came once in about 5 hours is not caught
  in 20 minutes; the owner's note that **R3's bench tab was a background tab, the serial monitor's in front**, and
  the opt-in debug log for long runs at the lab PC are in [../debug-log/plan.md](../debug-log/plan.md).
- What Diagnostics showed was one missed `FETC?` of meter B at 22:53:52 (300 ms), its conversion carried.
- `compare.mjs` (21.6 min): B **PASS** (rows 6 481 against 6 479, every step within 0.042 mV); A the same rows
  (6 481 against 6 480, PASS) and one step 0.137 mV off at 22:53:51, a second before B's missed answer.
- Clocks view, the instruments against the PC: HMC8012 029645241 +10.361 s, 029970603 −3.475 s, HMC8042 029979945
  −3.331 s, 029979958 −4.109 s.
- Remove without forgetting worked as meant (gone from the cards and the roster, not brought back by Connect all or a
  reload, listed under Hidden instruments, Show again brings it back). **The owner's change:** Remove with the port's
  permission forgotten now forgets the instrument completely, as Forget completely does (not listed under Hidden
  instruments, the permission given up now or when the port is next seen; it comes back only through Add instrument);
  the option reads "Forget it completely, with this port's permission in the browser" (`worker/core.ts` `hide`,
  `hidden.test.ts`, `benchFrame.ts`, `check-c6.mjs` rm7's words).
- No instrument showed "Remote" on its display while connected: the queries alone do not lock the keys.
