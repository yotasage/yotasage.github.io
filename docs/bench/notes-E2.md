# Instrument control, B1a: notes of step E2 (logging), 2026-12-15

What was built is in [modules.md](modules.md), "Logging". This file has the decisions, the formats as written, what
the tests measured and what is open. Nothing here ran in a browser, on OPFS or against a real instrument: unit tests
on the simulated instruments, a fake clock and the serial monitor's in-memory file system (`fakefs.ts`).

## What ran

- `npm run typecheck` (both configs): clean.
- `npm test` on Node 26.8.1, twice: 2 129 tests, 3 skipped; the first run passed all others (2 126), the second
  failed 1 outside the bench (`lib/plotter/worker/sliced.test.ts`, "every sliced computation equals its one-step
  function", 22.7 s under load; the file of the known timing failure, and it passed in the run before).
- The 79 bench tests (E1's 56 and 23 new) on Node 22.24.0: all pass.
- Not run: `npm run verify`, `check:repo`, a build, a browser, real OPFS, a real instrument.
- Nothing of E1 was changed, and nothing under `lib/serial/`, `lib/waveforms/` or `lib/inl/`.

## The data files as written

Meter (`HMC8012_<serial>_<n>.CSV`), lines ending in CR LF:

```
"Rohde&Schwarz HMC8012 -Log-File"
"Date:"; 2026-12-15
"Start Time:"; 09:30:00

"Measurement Settings:"
#ADC Rate;Slow
#Function;DCV
#Range[V];40
#Auto Range;Off
#Null;On
#Null Value[V];3.930E-04
#Trigger Mode;AUTO
#Serial No.;029970603
#Version;01.207

"Logging Settings:"
#Mode;Unlimited
#Logging Interval[s];0.000
#Logged By;Instrument control, FETC? polled, PC clock
#UTC Offset;+01:00

"DCV[V];Flag;Timestamp";
-5.77011919E+00;;09:30:00:123
```

Supply (`HMC8042_<serial>_<n>.CSV`):

```
#Device;HMC8042
#Format;LOG
#Date;2026-12-15
#Version;01.303-02.420-03.720
#Serial No.;029979958

#Mode;Unlimited
#Logging Interval[s];1.000
#Logged By;Instrument control, MEAS polled, PC clock
#UTC Offset;+01:00

#Start Time;09:30:00

U1[V];I1[A];U2[V];I2[A];Timestamp
6.000E+00;1.07E-02;;;09:30:00:412
```

Against section 3 of the R0 notes: `#Trigger Mode` and `#UTC Offset` are added (free text to the readers); the
supply's `#Device Name;NO NAME` is left out, as no query reads the name and the file should not claim one. Date and
Start Time are those of the file's first row. `#Range`, `#Auto Range`, `#Null` and `#Null Value` are left out when
the driver does not know them (every function but DC V has no auto range or null in the state).

- **The value is the reply as sent** (`reading.text`, the 9 digits of `FETC?`), not rounded to the meter's own 6
  decimals; both readers take it with `Number()`. The supply's four fields likewise.
- **Column names:** `DCV[V]`, `DCI[A]`, `ACV[V]` are the meter's own; `ACI[A]`, `RES[Ohm]`, `FRES[Ohm]`,
  `CONT[Ohm]`, `FREQ[Hz]`, `CAP[F]`, `DIODE[V]`, `TEMP` are the bench's guesses, as the meter's names for those
  are not known. An unknown function gives its letters and digits and no unit.
- **A reading the driver gave as NaN** keeps its row: `;Overrange;…` (blank value) for the meter's 9.9E+37,
  `<text>;Overrange;…` for a number at 1.24 × range or more, `;Invalid;…` for a reply that is no number. The
  readers make a digital channel per flag text and a gap for a blank value.
- **A field is at most 40 characters** of printable ASCII; a `;` or anything else in a reply is written as `?`.
- **One row is 31 bytes** for the meter (558 kB an hour at SLOW, 1.1 MB at MED), about 40 for the supply with both
  channels live (144 kB an hour at 1 poll a second).

## Times, and the midnight rule

- A session reads one clock pair at its start; every row's clock time is `stamp + (wall − stamp of that pair)`,
  rounded to the millisecond, in local time. One offset for all instruments, so two meters' rows are on one scale.
  The stamp clock (`performance.now()`) may drift from the PC's clock by parts per million; the hourly clock pair
  line in the events file measures it.
- **At midnight the writer does nothing.** The reader takes the date from the header and the first row, and adds a
  day when the time of day falls by more than 12 hours. Inside a file rows are at most an hour apart (below) and
  never go back, so the only fall is midnight (nearly 24 hours), and it is always counted. Tested with a run
  crossing midnight on both readers.
- **A new file after more than an hour without a row** (`maxGapMs`), measured between consecutive rows, whatever
  the cause (the instrument lost, the front-panel pause, a supply with its outputs off, the worker asleep). So no gap
  can hide a day. A gap of exactly an hour stays in the file.
- **A new file when the local UTC offset changes** (daylight saving): the rows hold local time of day, and an hour
  jumped or repeated inside a file would shift every later row by an hour in the readers. The new file's header has
  the new offset. Tested across 2026-03-29. Left open: a file that *starts* inside the repeated hour in October
  reads an hour early, as the readers build the origin with `new Date(y, m, d, h, …)`, which takes the first of
  the two; `#UTC Offset` in the header and the clock pairs say which it was.
- **A stamp earlier than the row before** (E1 promises it does not happen) is written at the time of the row
  before and counted in `stats.backSteps`, so a step back can never be read as a day.
- The readers build absolute times in the *reader's* zone. A file read in another zone is shifted by the difference.

## When a new file starts (D40, D26)

A file is opened by its first row, never before: an instrument that gives no row leaves no file, and the header's
date and start time are the first row's. A new file with a full header and the next `<n>` starts at the next row
after: a reload (a new `MeterLog`), `stop()`, `powerCycled()`, a state with another `settingsKey` (function, range
or rate; null and trigger changes go to the events file only), the hour's gap, the UTC offset. An instrument that
is lost and comes back within the hour with the same key goes on in the same file: the worker keeps the log object
and feeds it from the new driver.

- **A power cycle cannot be told from a pulled cable by this code.** `powerCycled(t)` is the worker's call. On
  these instruments both look the same on USB; the simulators reset the meter to DC V, auto range, SLOW and the
  supply's master to off, so a changed state often shows it (and a changed `settingsKey` starts a new file by
  itself). E3 decides when to call it; not calling it is safe for the readers.
- **Rows between a settings change and the driver noticing it** (up to 10 s, its state refresh) are in the old file.
- **A file with one row** (a settings change right after a start) is refused by the readers ("fewer than 2 rows").

## Supplies (D52)

No row while `anyLive` is false, and no file until the first row. `SupplyLog` writes `outputs-off` and
`output-live` to the events file when `anyLive` changes between readings (the driver's `live` event is not written
a second time). A reading with a live output but no trusted value yet (all four blank, the first 0.7 s) gives no
row: the readers would drop it. An off channel is blank.

## The events file

`InstrumentControl_events_<date>_<time>.txt`, UTF-8, LF, opened by `EventLog.start()` and always present.

```
# Instrument control events, format 1
# columns: time<TAB>source<TAB>kind<TAB>details
# clock pair: unix_ms=1797323400000 stamp_ms=1797323400000.250 local=2026-12-15T09:30:00.000+01:00
2026-12-15T09:30:00.000+01:00<TAB>session<TAB>start<TAB>session=s-mxp6qlc0-fozo36
2026-12-15T09:30:00.412+01:00<TAB>HMC8012:029970603<TAB>state<TAB>func=VOLT; conf=VOLT,4.0000000E+01; range=40; …
```

- `#` lines are comments. The clock pair line is `clockLine('text', …)` of `lib/serial/logger/format.ts`, written
  at the start, every hour (a timer on the injected clock, cancelled by `stop()`) and at the stop.
- Every other line: local ISO time with offset and milliseconds, the source (`session` or `<model>:<serial>`), the
  kind, the details (`key=value` joined by `; `, or free text for `note`, `error`, `fault`). A tab, CR or LF in a
  field becomes a space.
- Kinds: `start`, `stop`, `connect`, `disconnect`, `state` (the full state on connect), `settings` (what changed
  and the full state), `set`, `master`, `armed`, `mode`, `trip`, `selection`, `outputs-off`, `output-live`, `gap`,
  `resume`, `panel-pause`, `panel-resume`, `power-cycle`, `file` (name and reason), `file-closed`, `error` (one
  line per `SYST:ERR?` entry), `fault`, `compound`, `probe`, `note`.
- Lines are in the order they were written; each has the time of its own event.

## Storage (D43, D49)

- `BenchStore.open` starts a `Journal` in a new session folder under `bench`, with the journal's clock, timers and
  wall time taken from the bench's clock (so tests run it on `FakeClock`, and `shutdown()` cancels its timers).
- **Flush cadence: every row is written to the file at once, the journal flushes at most once a second.** A row is
  one `write` on the sync access handle, with no buffer of the bench's own: a closed tab or a crashed worker loses
  nothing that was written (the recovery test cuts a session off and reads every row back). `flush()` is what a
  power cut or a crash of the whole browser needs; at 1000 ms (`flushMs`; the serial monitor uses 100) such a
  crash loses at most about a second, and the worker is held up by a flush once a second and not ten times (a flush
  can take 10 ms, which would delay the stamp of a meter reply). Unmeasured on real OPFS.
- **`released`:** a closed file's handle is released at the journal's next flush, so up to a second after
  `stop()`. `StoredFile.state` goes `writing` → `closing` → `ready`; `blob()` throws before `ready`.
- **`<n>` across reloads:** at `open` the store reads every session's manifest in the root, and `names.json` in
  the root, which holds the highest number ever given per instrument (rewritten when a number is given). So a
  number is not used again after its file was deleted. Two tabs giving a number at the same moment could both give
  the same one; two tabs cannot hold one instrument's port.
- **Delete** is there: `remove(entry)` for a released file of this session (`Journal.forget`), `removeRecovered`
  for a file of a dead session.
- **Recovery:** `recoverFiles(root, alive)` lists the files of sessions that are not alive, cut to their last
  whole line; nothing is settled or pruned unless the page asks (`removeRecovered`, `tidy`).
- **The lock** is named `serial-journal:<session>` by `journal.ts` whatever the root. Harmless: session names are
  random, and recovery looks only at the folders of its own root. `heldSessions()` returns the serial monitor's
  live sessions too, which match no folder under `bench`.
- **Two files opened in the same turn of the event loop:** the journal keeps one spare file open; a second file
  opened before the spare is refilled keeps its writes in memory until its handle is ready (a few turns later).
  Nothing is lost unless the worker dies in between. It happens when two instruments start a file at one instant.

## What the tests measured

- **D40, meter:** 3 minutes at SLOW through the E1 driver (measured latency, 3 % split replies): 901 rows; the
  file's value texts equal the simulator's conversion list one for one; both readers give 901 rows, the same
  numbers, no warnings, and absolute times equal to each reading's stamp in clock time to the millisecond (each 0
  to 80 ms after its conversion in the simulator's list).
- **D40, supply:** 2 minutes with CH1 live: both readers, CH2 a gap, the one expected warning.
- **Midnight:** one file across midnight on both readers; two files with a reload and midnight between them join
  into one log through `groupParts` and `joinLog`, times increasing.
- **D52:** no file and one `outputs-off` line while off; rows when live; off and on again within the hour: the same file.
- **New files:** rate change, function and range change (`_1`, `_2`, `_3`; a null change keeps the file); a lost
  link goes on in the same file; a power cycle, an hour and 1 ms, and the UTC offset start new ones.
- **Events:** every kind once, four fields a line, the clock pair at the start, each hour and the stop; the data
  files hold nothing but header and rows.
- **Storage:** `released` only after the flush; a deleted file's number is not reused after a reload; a session
  cut off (with half a row) is found, read back by both readers, and the next session's file is `_2`.
- **Throughput:** 500 000 rows formatted and appended to the in-memory file in about 0.1 s on both Node versions
  (around 5 million rows a second; 50 are needed). The test asserts under 60 s.

## Open, and for E3

- **OPFS for real:** sync access handles need a dedicated worker; `createWritable` (used for `names.json`, as the
  serial monitor's recovery uses it) is missing in Safari's OPFS: the store notes the error in `errors` and goes on
  with the manifests alone.
- **Wiring:** one `MeterLog`/`SupplyLog` per instrument key for the worker's life, fed by whichever driver is
  bound; `events.connect` on `onBound`, `events.disconnect` on `onUnbound`; the logs write driver events themselves.
  A reading that comes before the first state event is skipped (`stats.skipped`): `start()` gives the state first.
- **Start and stop per instrument (D25):** not logging = not calling `reading`; `stop(t)` closes the file, the
  next `reading` opens a new one. `event` can go on while stopped, so the events file stays whole.
- **D22's average mode** is a new member of `LogRate` and a branch in `reading`; the header's
  `Logging Interval[s]` is then the interval (0.000 means every reading).
- **The size before a start** is `bytesPerHour(METER_ROW_BYTES, 1000 / adcPeriodMs(rate))`; while logging,
  `log.bytesPerHour()` (pauses over 5 s left out).
- **The page lists** `store.list()` and `recoverFiles(...)`; a download is `store.blob(entry)` or
  `recoveredBlob(file)` in the worker, handed to the page as a Blob, with the entry's name as it is.
- **No copy to a folder, no rotation, no pruning by age** (D43). A meter at SLOW for a week is about 94 MB in one file.
