# Instrument control: review 4, phases B1b and B2 (2026-12-16)

A review by a fresh Claude session (step M8 of [notes-B1b-B2-R0.md](notes-B1b-B2-R0.md)) of the range
`243e9200..4d4203bc` on `bench`: steps X7, X8, K1–K5, M1–M6b. It read the R0 plan (D62–D80), notes-K1 to M6b, the
gate (`scpi/policy.ts`, the new parts of `scpi/session.ts`), `drivers/clock.ts`, `drivers/hmc8012files.ts`, the
worker's `tools.ts`, `clocks.ts`, `stick.ts`, `stream.ts`, `console.ts`, `folder.ts`, `combine.ts`, `stopAfter.ts`,
the dispatch in `core.ts`, `log/average.ts`, the M1 part of `instrumentLog.ts`, `log/combine.ts` (header, `Track`),
`log/store.ts`'s diff, the new safety and data tests, and the page's `BenchTool.tsx` diff, `SetClocks.tsx` and the
reason mapping (`view/console.ts` `whyOf`). No code was changed, nothing was committed, no build, browser, dev
server or harness was run, and no instrument was touched.

**Summary.** The gate is sound: no path found sends `SYST:DATE`/`SYST:TIME`, `DATA:*`, `DATA:STREAM` or `DATA:DEL`
to an HMC8042, and no path sends a file line to a meter except on the visitor's own list or read. Three gates guard
each line: the driver's exact-text allow-list, the named action's anchored patterns, and the per-session `grant`
that opens `clock-set`/`stick-*` for one command and closes it in a `finally`. The meter's own log is asked right
before each list, read and set. A cancelled read sends nothing until the line is quiet. The tests check the exact
lines each simulator received and compare data with independent references (simulator conversions, in-memory
rows, the plotter's reader). The main concern is what a merge does, not a bug: **once merged, Set clocks, Files on
the meter and Stop the stream are live on the owner's real instruments.** Nothing in the code limits them to
`#sim`, and Q-B2-2 to Q-B2-4 are not answered. The one data bug, **probed**: a cancelled stick read with a folder
set leaves a part of the file in the folder and shows a false "Copying to the folder failed".

Severity: **must** = before the merge (or an explicit owner decision); **should** = fix or decide before the
merge; **later** = backlog.

| # | Finding | Severity | Where | A concrete failure, and the fix |
| --- | --- | --- | --- | --- |
| 1 | **A merge turns on the first writes and file queries on the real instruments, with none of the owner's go-aheads given.** Set clocks (D75), Files on the meter (D76) and Stop the stream (D67) are gated by policy, grant and refusals, but not by "simulated only". Their notes say they "wait for the owner before any use on the real instruments" (notes-M4 "Before first real use", M5, Q-B2-2/3/4). The honest note says they were checked only in simulation; it does not stop a click. | must (decide) | `components/Bench/SetClocks.tsx`, `MeterFiles.tsx`, `BenchTool.tsx` (stream-stop `Confirm`); worker `clocks.ts:set`, `stick.ts:run`, `stream.ts` | After the merge, on the live site, the owner (or a visitor) clicks Set clocks: `SYST:DATE`, `SYST:TIME`, `SYST:LOC` go over VCP to a real HMC8012. Whether that puts it in Remote with locked keys is unmeasured (notes-M4 item 1). Or a 3 MB `DATA:DATA?` runs on a meter whose behaviour while being read is unmeasured. **Fix:** until Q-B2-2/3/4 are answered, refuse `clocks set`, `stick` and `streamStop` in the worker for a non-simulated instrument or port (one check each; the page shows the reason "waits for a first real check"). Or the owner answers the questions before merging and does the first real runs from notes-M4/M5. |
| 2 | **Probed: a cancelled or failed stick read, with a folder set, leaves part of the file in the folder and a false "Copying failed".** The file is created with `dest: 'folder'`, and `DiskCopy` copies a part every 10 s. On cancel, `store.close(half)` emits `close`, which queues `DiskCopy.finish` (a join) at once, while `stick.ts` removes the journal file in parallel. The two race. The same code path is in `worker/combine.ts` for a combined file that fails or is stopped at shutdown. | should | `lib/bench/worker/stick.ts:196, 233–239`; `lib/bench/worker/combine.ts:145–151`; `lib/serial/logger/copy.ts:150` | Probe (rig of `stick.test.ts`, MemDir folder, A1.CSV cancelled after 4.5 s): result `cancelled`, nothing in Files, but the folder holds `A1.parts/000001.csv` (134 028 bytes). The folder's state is `failed`, with the problem "Copying to the folder "Bench logs" failed: j000002 not found", still there 25 s later. In Chromium the race can also go the other way: the join reads the journal file before it is removed, and a **truncated `A1.CSV`** under the meter's own name lands in the folder while the browser keeps nothing. **Fix:** create stick and combined files with `dest: 'browser'` (a `create` option, or `toFolder` off around the create) and save them to the folder after they are whole (`folder.save`, as "Save to the folder"). Or, before the close of a file being dropped, `setDest(e, 'browser')`, remove its parts dir and call `noteCopied(e, 0, 0, '')`, as `FolderCopy.change` does. Add a folder case to `stick.test.ts` (cancel, then the folder holds nothing and its state is `copying`). |
| 3 | **"Stop the stream" can send `DATA:STREAM 0` to a port that is not known to be a meter.** The only test is `rec.status === 'streaming'`. `identify` sets that status when an `*IDN?` reply or a stray after a timeout is all digits (`STREAM = /^[-\d.E+,\s]+$/`). A late numeric reply from a supply (a dead tab's `MEAS:VOLT?`) does that too. The port is not identified yet, and the supply's USB product id (0x0135) is never checked. | should | `lib/bench/worker/stream.ts:24`; `lib/bench/drivers/identify.ts:89, 94`; `lib/bench/transport/webserial.ts:153` (`usb`) | A supply whose late reply `5.000` came after the drain is listed as streaming. The visitor confirms, and `DATA:STREAM 0` goes to an HMC8042, the class of command D36 and rule 12 keep from supplies. It is unlikely, but the line is a write to an unknown instrument. **Fix:** offer and allow it only for a port whose `usb` is `0aad:00ff` (the HMC8012) or a simulated meter. Otherwise say "switch it off and on". |
| 4 | **A reload or tab close during a stick read: the next connect sends `*IDN?` into the file's reply.** The worker's shutdown closes the port while the meter is still sending (up to about 100 s for 3 MB). On the new page, `identify` drains for at most 1.5 s. The rows (`0.07;;15:29:57:006`) are not "streaming" (they hold `;` and `:`), so it asks `*IDN?` into them (rule 1: cut short, `-410`). It drains once, asks again and may end `unknown`. | later | `lib/bench/drivers/identify.ts:80–98`; `lib/bench/worker/stick.ts:66` (`end`) | Reload during a read: the meter shows as "not recognised" (or is recognised after a cut-short reply). Connect all again fixes it, and the error queue is drained on connect (rule 8). **Fix:** at shutdown during a read, say on the page that the meter goes on sending. On connect, wait while a port keeps sending non-stream text (for example drain up to 120 s while bytes come at about 30 kB/s), with a "the meter is still sending a file" status. |
| 5 | **A supply mean's `count` is the readings of the interval, not of each channel.** For a channel on for only part of an interval, its mean comes from fewer readings than the `count` beside it. The row does not say how many readings that channel's mean holds (D61: "only what it knows"). | later | `lib/bench/log/instrumentLog.ts:384–395` (`this.count++` for every reading) | CH2 switched on 20 s into a 60 s interval: `U2 mean` from 20 readings, `count` 60. A reader takes it as a full-interval mean. **Fix:** a count per channel (`U1 n`, …) or `count` per channel group. The owner may also accept it as written (notes-M1 choice 4). |
| 6 | **A combined file at a slow rate shows a supply's last value up to 60 s after it was switched off.** D52 writes no rows while every output is off. Inside a file, a row stands up to max(rate, 1.5 periods), so at 60 s the last live values fill ticks when the supply was already off. The file's own comment line says so. | later (decide) | `lib/bench/log/combine.ts:422–427` (`validAt`); notes-M3 choice 2 | Master off at 10:00:05, combined at 60 s: the 10:01:00 row shows 5.000 V. **Fix:** BL532 (read the events file's `outputs-off` and `file-closed` lines), or for supplies stand a row for 1.5 periods only, whatever the rate. |
| 7 | **The page puts the worker's reasons into words by matching English sentences.** `whyOf` maps each worker text to an i18n key by regex. A reason the list misses is shown in English on the Bokmål page (`con.why.other`). Nothing ties the rules to the sentences: changing a worker sentence silently drops the translation. | later | `lib/bench/view/console.ts:28–92` | A new or reworded refusal in `stick.ts`, `clocks.ts` or `folder.ts` ("No folder is set: pick one first." already has no rule) appears in English in NB. **Fix:** have the worker reject with a code and variables (`{ code: 'stick.logging' }`) and keep the English text only for the events file. Or add a unit test that runs every `throw new Error(` sentence of `lib/bench/worker/*.ts` through `whyOf`. |
| 8 | **A `DATA:DATA?` whose first byte comes after 5 s gets `SYST:ERR?` sent into it.** On the first-byte timeout, the session's usual recovery runs (drain, then `SYST:ERR?`). If the meter starts sending after the drain gives up, rule 1 cuts the reply. | later | `lib/bench/scpi/session.ts:322–340` (READ uses the generic timeout path) | Not seen on the stick (0.1–0.35 s), but internal memory under load is unmeasured. The read fails with a `-410` in the queue; nothing is lost but the read. **Fix:** for READ, drain until quiet for `quietMs` (not the default) before `SYST:ERR?`. |

**Since (step X9, [notes-X9.md](notes-X9.md)):** findings 1–3 are fixed: 1 by the lock D81 (`REAL_ACTIONS_ALLOWED`, empty
until the owner's first real runs), 2 by writing stick and combined files in the browser only and saving them to
the folder once whole, 3 by sending `DATA:STREAM 0` only to a port with the HMC8012's USB id. Findings 4–8 are filed
as BL539–BL543 in [../backlog/bench.md](../backlog/bench.md).

## Found sound

- **The gate (D80).** `actionRefusal` judges the line exactly as sent (no trim, no case change). It needs the action on
  the session's policy and, for `ON_REQUEST`, an open grant. HMC8042 policies allow only `clock-set`. HMC8012 allows
  `clock-set` and the two stick actions, never `stream-stop`. `STREAM_STOP_POLICY` is set only inside `stream.ts`'s
  `before` and put back in a `finally`. `consoleRefusal` refuses any mnemonic starting with `DATA`/`LOG`/`MEAS`/
  `READ`/`HCOP`, any `;`, any argument. The patterns cannot match `DATA:DEL` or `DATA:LIST?` without an argument
  (`hmc8012files.test.ts` "the gate" tries 19 lines on every path).
- **Grants.** Each `grant` is opened by `listFiles`, `readFile` and `setClocks` and closed in their `finally`. No
  other caller of `session.action('clock-set'|'stick-*')` exists, so polling, connect, the console and reconnects
  cannot send them.
- **The meter's own log is asked right before.** `DATA:LOG:STAT?` comes right before each list and each read, under
  the same grant (the test checks `m.log[k - 1]`), and before each set (`clock.ts`). Any answer but `0` refuses.
- **A supply is never sent a file or log line.** It is refused in `stick.ts` `usable` before anything is sent, and
  its policy has no stick action. Its clock is set only when `supplies` names it, and an unticked supply gets nothing,
  not even an events line. Every test file ends by checking that no `DATA`/`LOG` line reached any simulated supply.
- **A stick read is isolated.** Polling is paused (gap `reason=stick`, no `SYST:LOC`). While the read runs, the
  console and clocks refuse that meter, and `guard` refuses its Start, Start all, Pause/Resume and Disconnect (all);
  Stop is never refused. `paused()` registers the job synchronously, waits for a running clock measurement, then
  checks again. A name is read only if the meter listed it on the same session. **Cancel** only stops keeping bytes:
  `readUntilQuiet` reads to the end plus 3 s of quiet. The tests measure the meter's next line at ≥ read time
  + 3 s and `files.cuts` empty. A read still coming at its limit is drained before `readFile` returns. Unplug and
  replug during a read: the old job sees the session change and does not resume onto the new link.
- **Clock measurement at connect (D74).** It uses `SYST:TIME?` and `SYST:DATE?` only. Both were on both
  allow-lists before this range but were never sent before M4. They are priority queries, one at a time: about 20
  in the coarse pass at 50 ms, then a fine pass, up to 2.5 s. Each waits only for the poll in flight, and polls slip
  in between, so rows are delayed by a round trip, not dropped. `clocks.test.ts` measures 20 times while a meter
  logs and compares every row with the simulator's conversions (none lost or doubled). Instruments paused for the
  panel, or whose files are read, are skipped.
- **Setting clocks.** The midnight rule (PC's and each instrument's), the retry of a late time line, and `*OPC?`,
  `SYST:ERR?`, `SYST:LOC` after it are all there. Two sets never overlap, and a set refuses stick work and the
  reverse. The test checks the exact lines (`clocks.test.ts` "no SYST:DATE or SYST:TIME … but those the sets
  reported").
- **HMC every-reading files are unchanged.** `hmcPin.test.ts` pins a hand-fed meter and supply file to text, and
  three minutes across midnight to hashes, from the code before M1. The HMC path in `instrumentLog.ts` is still
  `this.put(this.row.meter(...))` with `begin(r.t)`.
- **No new time step-backs (BL521).** Mean rows are stamped at increasing interval starts. A settings change, power
  cycle or stop writes the gathered interval into the old file before the new one opens. `combine.ts` skips (and
  counts) a backward row and refuses overlapping files.
- **The combined file (D73).** Blank past max(rate, 1.5 periods); the last row of a file stands only at its own tick;
  over range, off channels and before the first row are blank; all-blank rows are dropped. The test compares every
  cell at 0.2, 1 and 60 s with a reference built from the in-memory rows and reads the file back with the plotter's
  `parseDelimitedText`. Mean files are refused.
- **The live copy (K2), apart from finding 2.** Only files created while a folder is set go to it. Changing or
  dropping the folder removes the unjoined parts from the old one. A refused folder catches up on reconnect, and
  OPFS stays the source (`prune(…, Infinity)`). The probe's successful read joined `A1.CSV` byte-equal (300 439 B).
- **Stop after (D69)** runs on the worker's clock and fires again if the timer is early. It stops through the same
  `stop` as the page, writes `scheduled-stop` first, and the time is pruned before any new start.
- **Nicknames** cannot hold `;`, tab or control characters, so the events file's pairs stay readable. They are never
  in data names or headers (only the combined file's header, as D73 says).
- **Test quality.** The safety tests check the full line log of each simulator (and the stamps of the line after a
  read), not the code's own counters. `average.test.ts` compares means with the every-reading rows of the same
  interval. The size-per-hour test compares with written bytes. No test was found that would pass while its feature
  is broken. The gap is the folder with a dropped stick or combined file (finding 2).

## Proposed decisions to look at hardest

1. **Q-B2-2 / D75: Set clocks on real instruments.** Above all, whether a ticked supply may be set on the visitor's
   word that it is not logging (D61 d: the tool cannot know). Ask also whether `SYST:LOC` should follow every write
   even when a set fails halfway (today a failed `*OPC?` or time line leaves out `SYST:LOC`).
2. **Q-B2-3 / D76: stick reads on real meters.** Polling pauses for up to about 100 s per 3 MB, and a cancel still
   takes the whole file (notes-M5 choices 1–4). M6b choice 1: Start all and Disconnect all refused while any meter is
   read.
3. **D74: the clock measured after every connect, by default, on the real instruments from the merge on.** It is
   queries only, but about 35 extra queries in 2.5 s per instrument per connect have never been sent over Web Serial
   (notes-M4 items 3–4). An alternative is to measure only on "Check clocks".
4. **D67 / Q-B2-4: Stop the stream.** First real use, and finding 3's limit to meters.
5. **notes-M3 choice 2 / Q-B2-6:** a cell stands up to the combine rate (60 s), stale across a supply's switch-off
   (finding 6).
6. **notes-M1 choice 4:** partial intervals are written with their own count, and the supply's count is not per
   channel (finding 5).
7. **K2 choice 1 and D68:** files created before the folder was set stay in the browser. Decide also whether stick
   and combined files should go to the folder only once whole (the fix of finding 2).
8. **D66:** Connect on load is off by default, and each connect now also measures clocks (item 3).
