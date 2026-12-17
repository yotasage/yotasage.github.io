# Instrument control, step M1: stop after, rate and averaging, plain CSV, size an hour (engine)

Step M1 of [notes-B1b-B2-R0.md](notes-B1b-B2-R0.md) §3, built on branch `bench` on 2026-12-16 (D69, D70, D71, D78,
D79). Engine only: no page change, nothing sent to any instrument (M1 sends no new line at all), no browser run (M2
does). The API is in [modules.md](modules.md) (`plan.ts`, `csvFormat.ts`, `average.ts`, `instrumentLog.ts`,
`names.ts`, `events.ts`) and [modules-worker.md](modules-worker.md) (`log { plan }`, `stopAfter`, `plans.ts`,
`stopAfter.ts`, the new view fields).

## What was built

- **Plans (D70, D71), `lib/bench/log/plan.ts`.** `LogRate` gains `{ kind: 'mean', intervalS }` (1, 2, 5, 10, 30,
  60 s); `DataFormat` `hmc` | `csv`; `LogPlan { rate, format }`, `DEFAULT_PLAN` (every reading, HMC). `planRefusal`
  refuses a mean in the HMC format (one value column), other intervals and unknown kinds. `dataTail`: `.CSV`,
  `.csv`, `_avg10s.csv` on the one `<n>` counter (`NameCounter.next(model, serial, tail)`); `parseDataName` reads the
  new names (so the store lists them as data files), `dataKind(name)` says which format and mean.
- **The mean (D70), `instrumentLog.ts` + `average.ts`.** Readings are gathered per interval of the PC clock, chosen
  by the row time the HMC file would give the reading (`floor(wall / interval)`, wall rounded to the ms as the rows
  are); the row, stamped at the interval's start, is written when a reading of a later interval comes, at a stop, a
  power cycle and (meter) a new `settingsKey` (under the old header, first; the new settings start a new file as
  before). An interval without a reading writes nothing. Min and max are the replies as sent; the mean is a sum
  shifted by the first value, written with two more digits than the readings in their own style (`meanText`). No
  allocation per reading. `bytesPerHour()` (the rate so far) counts gaps up to 1.5 intervals.
- **Plain CSV (D71), `csvFormat.ts`.** `#` lines (instrument, serial, firmware; the meter's settings or the supply's
  poll interval; what a row is; who logged, when it started, UTC offset), the names line, rows with the local ISO
  time with offset and ms (`2026-12-15T09:30:00.040+01:00`, byte-equal to the events file's `isoLocal`, written
  without allocation). Meter `Time,DCV [V]` or `Time,DCV mean [V],DCV min [V],DCV max [V],count`; supply
  `Time,U1 [V],I1 [A],U2 [V],I2 [A]` or `U1 mean [V],U1 min [V],U1 max [V],I1 …,U2 …,I2 …,count`. Blank, never 0: an
  off channel, a reading that is no number.
- **The HMC files are unchanged.** Every reading in the HMC format (the default) takes the same code path;
  `hmcPin.test.ts` pins a hand-fed meter and supply file to the text written before M1 (commit 3b669846) and a
  3-minute meter run across midnight plus a 2-minute supply run to their SHA-256. The `file` events line of an HMC
  log is unchanged; others add `; rate=…; format=…`.
- **`log { plan }` (D70), `worker/plans.ts`.** `Record<key, LogPlan>`, every entry checked before any is taken (a
  refused one rejects and starts nothing). Kept per instrument for the worker's life; a log not writing takes it at
  once, a log writing at its next stop (`InstrumentLog.setPlan`/`next`); a log made later (an instrument that
  connects, a remembered one given a plan before Connect) is made with it. A change writes a `plan` line
  (`rate=mean 10 s; format=csv; applies=now|next start`).
- **Size an hour (D22, D70).** `estimateBytesPerHour(model, rate, format, rowsPerSecond, sample?)`, pure, for the
  page before a start; the worker's `InstrumentView.estimateBytesPerHour` now uses it for the instrument's `plan`
  with its last reading as the sample (rows only; the header, a few hundred bytes a file, is left out).
- **Stop after / Stop at (D69), `worker/stopAfter.ts`.** `stopAfter { keys?, at | null }`: the run (no keys) or each
  instrument named stops at `at` (Unix ms) by a timer on the worker's clock: a `scheduled-stop` line (`at=…;
  stopped=<keys>`), then exactly the page's Stop (`setLogging(false, keys)`): the same lines, files and closed events
  file as `stopLog` at that time. A `stop-after` line on set (`at=<local ISO>`) and cancel (`at=none`; nothing for a
  cancel of nothing). `stopAtRefusal` and `nextClockTime(h, m, now)` ("Stop at hh:mm", the next such local time) are
  pure, for the page too.
- **Protocol (PROTOCOL stays 4, additive, D79).** `log.plan`, `stopAfter`; `Snapshot.stopAt`;
  `InstrumentView.plan`, `logPlan`, `stopAt`. Client: `startLog(keys?, plan?)`, `stopAfter(at, keys?)`.
- **Seams in `core.ts`** (31 531 → 31 735 bytes, one line each): the tools' host gets `stop`, `log` calls
  `tools.log(cmd.plan)` first, `onBound` makes new logs with `tools.plans.options(key)`, `snapshot` calls
  `tools.views(instruments)` for `stopAt`. Event kinds `plan`, `stop-after`, `scheduled-stop` in `events.ts`.
- No new wait (D78): a stop and a plan are instant.

## Choices made (proposed, for the owner to confirm)

1. **A stop time needs a log that runs.** `stopAfter` is refused while none of its targets logs ("set with Start or
   during a run"); the page holds a time chosen before Start and sends it right after `startLog` resolves. Simpler
   than a time waiting for a run that may never come.
2. **A time ends with its log** (D69 "ends with the run"): a run's time when nothing logs any more, an instrument's
   when it stops (by hand, by the run's time, by disconnect); dropped before any new start, so it never carries into
   a new run. An instrument stopped by its own time in a "Start all" run stays stopped when it reconnects, as with
   its Stop by hand.
3. **The deadline is on the worker's monotonic clock**, converted once from the page's Unix ms: a PC clock set
   during the wait does not move it (the time shown stays the one given).
4. **Partial intervals are written** (the first after a start, the last at a stop), with their own count: the count
   says how much of the interval had readings. Rows are stamped at the interval's start.
5. **A meter reading that is no number** (over range, `Invalid`) stays out of mean, min, max and count; an interval
   of only such readings has blank values and count 0. Every reading as plain CSV writes it blank. D71's columns
   have no place for the flag: BL529.
6. **A supply channel on for part of an interval** has the mean of the readings it had; `count` is the interval's
   readings (polls with any value). A channel off the whole interval is blank (D52, D61).
7. **The mean's digits:** two more than the readings (`d.ddddddddE±dd` → 10 decimals; the supply's `5.000E+00` → 5).
   Min and max as sent.
8. **`#` lines in plain CSV** carry the instrument and settings (the plotter's `parseDelimitedText` and the INL & DNL
   analyser skip them; a spreadsheet shows them as lines at the top). No comma in them.
9. **The size an hour leaves the header out** (it grows the file once, not per hour); with a sample it is exact for
   the simulators' replies.
10. **A plan is kept for the worker's life only** (a reload starts with every reading, HMC); the page keeps the
    visitor's settings and sends them with each start (M2).

## Tests (19 new; bench unit tests 166 → 185)

- `log/hmcPin.test.ts` (2): the HMC meter and supply files, by text and by hash, as before M1.
- `log/average.test.ts` (6): a simulated meter at FAST for 125 s into four logs at once (HMC, mean 10 s, mean 1 s,
  plain CSV): each mean row's mean (1e-10), min, max and count equal those of the HMC rows of its interval, every
  reading in one interval, intervals contiguous, stamped at whole multiples; plain CSV times and values equal the
  HMC file's (both through the plotter's readers). By hand: no row for an empty interval, over range left out and
  an over-range-only interval as `,,,,0`. A supply (HMC, mean 5 s, plain CSV): U1/I1 means, min, max, counts against
  the HMC rows, CH2 blank in every column; by hand CH2 on for part of an interval, nothing while all are off. The
  headers line by line; `parseDelimitedText` names and units; a settings change mid-interval; names and
  `dataKind`; `setPlan` now or at the next stop; the row time against `isoLocal` across midnight, a year and the
  change to summer time; `meanText`/`meanChars`.
- `log/plan.test.ts` (5): refusals, tails, `stopAtRefusal`, `nextClockTime` (including the spring change); the
  size an hour of all five plans against the rows written in the last whole 10 minutes of the PC clock (meter at FAST
  for 12 min and SLOW for 62 min, supply for 62 min) within 2 %, and against every row of the hour-long files within
  10 %; B1a's figures without a sample.
- `worker/stopAfter.test.ts` (4): a run stopped at its time vs one stopped by `stopLog` at that time: the same lines
  after the `scheduled-stop` line, the same files and rows, all released, the last row no later than the time.
  "Stop at 09:40" with the page getting no message for 20 minutes (its `onmessage` taken away): stopped at 09:40 on
  the worker's clock, the line written at 09:40. Per instrument; Cancel; every refusal writes nothing; a time ends
  with the run and the instrument's log (a new run goes past the old time); no timer after shutdown; a reload has
  none.
- `worker/plans.test.ts` (2): `log { plan }` through the client (names, readers, events, views, the size an hour);
  a change during a log; refused plans start nothing; a plan before Connect on a remembered instrument.
- `log/store.test.ts`: the three new kinds added to the every-kind check.

## Results

- Bench unit tests: 185 of 185 on Node 26.8.1 and on Node 22.24.0; none failed in any run.
- Size an hour against the written rows over 10 minutes: under 0.01 % for every plan (the simulators' replies have a
  fixed width); over the hour-long files' rows within 0.2 % (every reading, 1 s), 1.8 % (10 s), 9.7 % (60 s: one
  partial interval at each end of 62).
- `npm run typecheck` passes; `npm run check:repo` 9 of 9; `npm run build:export` passes (71 routes).
- Sizes: `core.ts` 31 735 B, `instrumentLog.ts` 16 913 B, `protocol.ts` 22 013 B; no file over 36 kB grew.

## For M2

- **Commands:** `client.startLog(keys?, plan?)` with `plan: Record<key, LogPlan>` (send the visitor's plan of every
  instrument with each Start and Start all; a refused plan rejects with an English reason and starts nothing);
  `client.stopAfter(at | null, keys?)` right after `startLog` resolves for a time chosen before Start (it is refused
  while nothing logs), or during a run; Cancel is `stopAfter(null, keys?)`.
- **Fields:** `Snapshot.stopAt` (the run's, Unix ms | null), `InstrumentView.stopAt`, `plan`, `logPlan` (null while
  not logging; `!samePlan(plan, logPlan)` while logging → "applies at the next start"), `estimateBytesPerHour` (for
  `plan`; the page can also call `estimateBytesPerHour(model, rate, format, rowsPerSecond, sample)` itself for a plan
  not sent yet, with `adcPeriodMs(meter.rate)` and the live text).
- **Pure helpers from `lib/bench/log/plan.ts`:** `MEAN_INTERVALS`, `DEFAULT_PLAN`, `samePlan`, `planRefusal`,
  `dataTail`, `stopAtRefusal`, `nextClockTime`, `STOP_AHEAD_MAX_MS`. A mean must be CSV: the format choice is
  disabled (or switches to CSV, shown) for a mean; HMC stays the default.
- **"Gone after a reload":** the worker keeps no time across a reload. The page should keep the time it set (e.g.
  `sessionStorage`) and, when a new worker has `stopAt` null for it, say that the stop time was dropped.
- **Words the page needs (EN and NB):** Stop after / Stop at, time left, Cancel, the refusals (past, over 7 days,
  nothing logging), Rate (Every reading, Mean over 1/2/5/10/30/60 s), Format (HMC, Plain CSV), "a mean is plain CSV",
  "applies at the next start", size an hour, and the honest note's line that averaging and plain CSV are checked on
  simulated instruments only.
- `FileView` (StoredFile) carries no format yet: `dataKind(name)` gives it from the name.
