# Instrument control (`bench`): the files on a meter (step M5: `drivers/hmc8012files.ts`, `worker/stick.ts`, `sim/files.ts`; step M6b: the page), and compressed files (BL552, L3, BL558, at the end)

A part of the module map ([modules.md](modules.md), [modules-worker.md](modules-worker.md)); the step's notes:
[notes-M5.md](notes-M5.md). Built and checked on the simulators only: no file query has been sent to a real meter.

- `scpi/session.ts` `readUntilQuiet(name: ActionName, line, o: ReadOptions { quietMs; firstMs; maxMs; onBytes?(bytes,
  t); priority? }): Promise<ReadResult { bytes; quiet; tSent; tFirst; tLast }>`: an action's query (gate as `action`:
  pattern, policy, grant) whose reply is raw bytes with no terminator; every chunk to `onBytes` as it comes (no LF
  cut, a view not kept); whole once quiet for `quietMs` after the first byte; no first byte in `firstMs`: a timeout
  recovered as any other (drained, error queue read, `ScpiError('timeout')` with `errors`); at `maxMs` from the send
  it resolves with `quiet` false. Nothing else is sent while it runs (one request in flight, as for every command).
- `drivers/hmc8012files.ts` (on one session): `type Memory = 'EXT' | 'INT'`; `READ_RATE` (EXT 30 000, INT 15 000 B/s),
  `QUIET_MS` (3000, 400), `LIST_TIMEOUT_MS` (2000, 6000), `POIN_TIMEOUT_MS` (1000), `FIRST_BYTE_MS` (5000),
  `ROW_BYTES` (24), `HEAD_BYTES` (420), `FILE_NAME` (the gate's name: 1–12 of `A–Z 0–9 _`, `.CSV|.TXT`);
  `parseList(reply): string[] | null` (`"No Logging Files found"` → []); `estimate(rows, where) { bytes; seconds }`;
  `readLimitMs(rows, where)` (one minute and twice the time of 64-byte rows; 2 h without rows);
  `listFiles(session, where, onFile?(done, total)): Promise<MeterFile[] { name; rows; bytes; seconds }>`: grants
  `stick-list`, `DATA:LOG:STAT?` ('0' or `Refused`), `DATA:LIST? <where>`, `DATA:POIN? "<name>",<where>` per name the
  gate takes (rows null otherwise or without a number); `readFile(session, where, name, rows, onBytes):
  Promise<ReadResult>`: grants `stick-read`, `DATA:LOG:STAT?`, `readUntilQuiet` of `DATA:DATA? "<name>",<where>`, and
  when not quiet at its limit `drain(QUIET_MS, limit)` before it returns; `class Refused extends Error` (refused before
  any file line: its own log runs or did not say, a name the gate does not take; a supply's link is refused by the
  gate itself, `ScpiError('refused')`, nothing sent); `class SizeGuess { total; bytes; add(chunk) }` (the head ends at
  the column line holding `Timestamp`; after 64 rows the total is the head and `rows` at their mean size, never below
  the bytes read).
- `drivers/hmc8012.ts`: `HMC8012_POLICY.actions` holds `clock-set`, `stick-list`, `stick-read` (a supply's none of the
  stick ones); `pause(reason = 'panel')`: `'stick'` pauses with a gap of that reason and no `SYST:LOC`; `resume()`
  closes the gap with the reason it was opened with.
- `worker/stick.ts`: `class StickFiles` (`BenchTools.stick`): `run(key, action, where, name)`, `busy(key)`, `end()`;
  `clashName(name, n)` (`A0.CSV` → `A0-2.CSV`). Refused (rejects with the reason, nothing sent): not an HMC8012 (a
  supply: "read its stick on a computer, or put it in a meter", D77), paused for its panel, not connected, logged by
  the tool, a list or read already running on it, a clock set running, `where` not EXT/INT, for `read` a name the last
  list of that memory on this same link did not give, no storage. A list or read: waits for a clock measurement on
  it, `pause('stick')`, the driver call, then `resume()` (3 tries 1 s apart, then a problem) unless the visitor paused
  it for the panel meanwhile or the link changed. A read: busy `stick` (`done` bytes, `total` the `SizeGuess`), the
  bytes written as they come to a file created at the first byte under the meter's name (`-2`… against this session's
  and recovered files' names, case ignored), logger `stick:<model>:<serial>` (`STICK_LOGGER` in `log/store.ts`; the
  file is `kind` `stick` with that model and serial), format `csv` for `.CSV` else `text`, flushed every 4 MiB; saved
  only when whole (quiet), released before the reply; cancelled, failed or not quiet: closed and deleted. `cancel`
  sets the job to keep nothing; the read still ends only when the line is quiet. Events: `stick` lines
  (`action=list; where=EXT; files=3; ms=…`, `action=read; where=…; name=…; result=saved|cancelled|failed; bytes=…;
  saved_as=…; rows=…; ms=…; rate_bps=…; reason=…`, and `result=refused; reason=…` after the own-log question), and
  the driver's `gap`/`resume` lines with `reason=stick`.
- Protocol: command `stick { key; action: 'list' | 'read' | 'cancel'; where?; name? }`; `done.stick: StickReply { key;
  where; files?: StickFile[] { name; rows; bytes; seconds } (estimates); t?; read?: StickRead { name; result: saved |
  cancelled | failed; reason; file: { session; id; name } | null; bytes; rows (lines); ms (send to last byte); rate
  (B/s, first to last byte) } }`; busy `stick-list` (`done`/`total` files counted) and `stick`. Client:
  `stickList(key, where = 'EXT')`, `stickRead(key, where, name)`, `stickCancel(key)`. Words `bench.busy.stick-list`,
  `bench.busy.stick` in `lib/ui/i18n/benchB2.ts`. `worker/clocks.ts`: `blocked(key)` (set by tools.ts), `busy`,
  `idle(key)`.
- `sim/files.ts`: `meterLogText({ rows, functions?, date?, start?, intervalMs?, seed? })` (the meter's own format, CR
  LF); `SIM_FILES` (meter 1: A0.CSV 126 000 rows, 3.0 MB; A1.CSV 12 500 rows, 300 kB; A2.CSV 400 rows; internal
  BT0001.CSV 400 rows of three functions, about 18 kB; meter 2: B0.CSV 4 200 rows, 100 kB), given to the simulated bench's
  meters (`SimBenchOptions.files`, `fileTiming`); `class SimMeterFiles` (`SimHmc8012.files`, options `files`,
  `fileTiming`): `add(spec)`, `names(where)`, `text(where, name)` (the truth), `rows`, `busy`, `interrupt()` (a line
  into a reply: it stops, `-410` queued, `cuts` records the bytes sent), `command(p)`, `deletes`, `stuck`,
  `powerCycle()`. `DATA:LIST?` alone never answers; EXT lists after 200 ms, INT after 4.5 s; `DATA:POIN?` after 20
  ms; `DATA:DATA?` after 120 ms (INT 30) at 30 600 B/s (INT 15 000) in 20 ms chunks through `emit`, no terminator; an
  unknown name `-256`; the third `DATA:DEL` on a memory makes it stuck (`-257`) until a power cycle; no reply at all
  while its own log runs (a guess).
- Tests: `drivers/hmc8012files.test.ts` (6: lists with exact lines and the 6 s INT timeout; a small, an internal and
  the 3 MB file byte for byte at 30 kB/s, parsed by `parseHmcLog`, progress and time left; the simulator's `-410`
  cut; the time limit drained; refusals; the gate) and `worker/stick.test.ts` (4: through the client; refusals with no
  file line; Cancel; every DATA line of every simulator in the file).

## What waits for a read (step M6b, BL537)

- `worker/tools.ts` `guard(cmd)`, called by one line of `core.ts` before its own commands: while `stick.busy(key)`
  (a list or a read, `StickFiles.first()` for "any"), `log { on: true }` naming that meter or none (Start all),
  `panel` (Pause reading and Resume) and `disconnect` of it or of all are refused with "The files of <key> are being
  listed or read: wait for that, or cancel the read (it ends once the meter has finished sending)."; nothing is
  sent. Stop (`log { on: false }`) is never refused. `tools.views` sets `InstrumentView.files` (true while a list or
  read runs) and `loggable` false then. `stickCancel` marks the read's wait `BusyView.cancelling`.
- Tests: `worker/stick.test.ts` "M6b (BL537)" (each refused, the next line to the meter only after the read's quiet
  end, all working again after it) and "a cancelled read says so in its wait".

## The page (step M6b)

- `lib/bench/view/stick.ts` (tests in `stick.test.ts`): `MeterFilesMemory` (each meter's last list, `where`, `t`,
  the list or read this page asked for, `cancelled`, the last `outcome`: a refusal's English reason or the
  `StickRead`; with listeners for `useSyncExternalStore`), `NO_FILES`, `readsFiles` (HMC8012), `isSupply`, `stickWait`,
  `timeWords`, `fileWords` (rows only as the meter said them, then the estimates: D61), `waitRate`.
- `components/Bench/MeterFiles.tsx`: "Files on the meter" (`bench-meterfiles`, `data-kind` meter or supply,
  `data-working`) on a card's back (after the console; the card's head then leaves out its `stick` waits, drawn in the
  section) and in the bench view's details (no wait there: the front beside it draws it). **List its USB stick** /
  **List its internal memory** (`stick-list`, `data-where`), the list (`data-said="listed"`, `li[data-file]` with
  `data-rows`, `data-bytes`) with **Read to this computer** (`stick-read`); while reading "Reading A1.CSV." with
  **Cancel** (`stick-cancel`; then `data-said="cancelling"`), `data-said="held"` (what waits); the outcome:
  `saved` (`data-name`, `data-bytes`, with **Download**, `stick-download`), `cancelled`, `failed`, `refused` (the
  worker's reason through `whyOf`). A supply: the sentence of D77 and no buttons. X9 (D81): on a meter that is not
  simulated, List (and Read) are off while `REAL_ACTIONS_ALLOWED` lacks `stick-list` (`stick-read`), with
  `data-said="untried"` (`bench.untried`, `lib/ui/i18n/benchB1b.ts`).
- `Busy.tsx`: a `stick` wait in kB "of about" the estimate with its rate; both stick waits after 150 ms wherever they
  are drawn; "Cancelled: waiting for the meter to finish sending" while `cancelling`. The elapsed time counts from the
  moment drawn (not only the 1 s tick), so the rate is not high between ticks.
- `InstrumentPanel.tsx` and `FrontPanel.tsx`: Pause reading and Disconnect off while `inst.files` (Start is off by
  `loggable`); the front's link key says the same instead of asking. `BenchTool.tsx`: the page's action error is put
  into words through `whyText` (`data-testid="bench-action-error"`). `FilesList.tsx`: a stick file's line says "Stick
  file of HMC8012 <serial>" (`li[data-kind]`).
- Words: `bench.stick.*`, `bench.stick.why.*`, `bench.busy.stickCancelling`, `bench.busy.countAbout`,
  `bench.busy.rate`, `bench.files.stick`, `bench.note.m6b` in `lib/ui/i18n/benchB2.ts`; `whyOf` rules in
  `view/console.ts` for every reason of `worker/stick.ts`, `drivers/hmc8012files.ts` and the guard.
- Browser checks mf1–mf8 (`scripts/harness/bench/ui/check-m6b.mjs`, `--m6b`) and mf9 over the fake Web Serial
  (`check-serial.mjs`, meter 2 given `B0.CSV` of 4 200 rows in `fake/devices.mjs`, `__benchFake.fileText`).

## Compressed files (BL552, [notes-BL552.md](notes-BL552.md))

- `log/gzip.ts` (tests `gzip.test.ts`): `GZ` (`.gz`), `GZ_MIME`, `SLICE_BYTES` (256 kB), `fnv(h, bytes)` (FNV-1a 32),
  `gzipInto(blob, out, { slice?, pause? })` and `gunzipEach(gz, each, o)` (the browser's CompressionStream and
  DecompressionStream, a pause, `setTimeout(0)` by default, after each slice), `gzipBlob(plain)`, `gunzipBlob(gz, type)`
  (BL558: streamed through `streamBlob`, `new Response(stream).blob()`, so the JS heap never holds the file and Chrome
  keeps a large result on disk; measured with `scripts/harness/bench/ui/measure-unpack.mjs`), `gzipPlainSize(gz)` (the trailer's ISIZE), `compressFile(dir, name, { slice?, pause?, now?, at? }):
  Packed { plain; stored; ms }` (`<name>.gz` through a writable, read back whole with the same byte count and hash,
  then `<name>` deleted: the commit; `at('written' | 'verified')` lets a test stop there as a crash would; on an error
  the `.gz` goes and the plain file stays), `settlePair(dir, name)` (`plain` and the `.gz` deleted when both are there,
  `gz`, `none`), `openPlain(dir, name, type)` (the plain file, else the `.gz` decompressed, streamed), `openGz(dir, name)`.
- `log/store.ts`: `StoredFile.gz`, `stored` (bytes in storage), `compressing`; `forFolder(entry)` (its folder copy is not
  whole: never compressed); `BenchStore.compress(entry, o)`, `isPacked`, `gzBlob(entry)`, `recoveredBlob(file)` (through
  `gate`), `gate(key)` (set by the compressor; `blob` waits there too), `compressing`; `blob` decompresses, `remove`
  deletes the `.gz` too. `recoverFiles` is the serial monitor's `scanLogs` with `settlePair` per entry (a `.gz`-only
  entry is found with `keep` = the manifest's bytes); `recoveredBlob`, `recoveredGz`, `compressRecovered`, `isPackedFound`,
  `removeRecovered` (and its `.gz`). `lib/serial/logger/recover.ts` `prune` keeps `<id>.gz` of listed entries.
- `worker/compress.ts`: `Compressor` (`set(on)`, `gate(key)`, `kick()`, `idle()`, `end()`, `done`, `options`),
  `HOLD_MS` (5 min: a file given out plain is not compressed for that long), `SWEEP_MS` (60 s). One file at a time:
  this session's closed and released entries, closed recovered ones (not interrupted, not `forFolder`), then the
  debug files' closed parts (`BenchDebug.parts()`); a failure is a store error and the file stays plain for the
  worker's life. `tools.ts`: `compress` command, `views()` kicks it after each snapshot, `end()` waits for it first.
- `worker/debuglog.ts`: `DebugFile.gz` (part → `.gz` bytes), `sizes`; `parts(): DebugPart[]`, `gate`, `compressing`;
  `blob(id, gz)` (`openPlain`/`openGz` per part); the cap's `remove` deletes a part's `.gz` too; `readFound` takes
  `_part-<n>.txt.gz` (`settlePair` per part, plain sizes from ISIZE, the stop mark read from a decompressed last part).
- `state.ts` `fileBlob(…, gz)`; `combine.ts` and `folder.ts` read recovered files through `store.recoveredBlob`.
- The page: `view/settings.ts` `compressFinished` (on; `setCompress`), `view/fileFilter.ts` Size by `stored`,
  `LogPlan.tsx` `useCompressSync`, `SettingsPanel.tsx` (`data-set="compress"`, `bench-compress-line`), `FilesList.tsx`
  (`li[data-gz]`, `data-stored`, `[data-gz-mark]`, `[data-compressing]`, `data-act="download-gz"`), words `bench.gz.*`,
  `bench.ff.sizeNote` in `lib/ui/i18n/benchFiles.ts`.
- Tests: `log/gzip.test.ts` (3: round trip, a crash at each stage (BL558: a cut file fails the streamed unpack too), the simulated night with a 5 ms timer),
  `worker/compress.test.ts` (4: off and on through the client, combine of `.gz` inputs, the folder, the next load,
  debug parts); browser fl13 in `check-c9.mjs`.

## Compressed while written (L3, [notes-L3.md](notes-L3.md))

- `serial/logger/journal.ts` (additive; the serial monitor never sets them): `JournalEntry.packed`, `members`, `plain`
  (`<id>.p<k>`, '' when all is in members), `plainName(e)`; `Open.base` (writes at `size - base`, `read` from `base`);
  `cut(entry, upto, stage?)` (a new plain file gets the bytes since `upto` in one synchronous run, then the manifest is
  written and flushed: the commit; the old plain file goes after it); `commitManifest()`; `forget` deletes `plain`.
  `recover.ts`: `scanLogs`, `logFile` read `plainName`; `prune` keeps the members and `plain` of listed entries.
- `log/gzip.ts`: `memberName(id, k)` (`<id>.<k>.gz`), `memberNames`, `packMember(dir, id, k, plain, o)` (checked as
  `compressFile`, through the shared `writeChecked`), `membersSize`, `joinPlain(dir, id, n, tail, type)` (each member
  through its own DecompressionStream, chained, streamed: Edge reads only the first member of a concatenation),
  `joinGz` (the members by reference and the rest compressed now: one valid multi-member gzip).
- `log/store.ts`: `hasMembers(e)`, `livePackable(e)` (open data or events file, not `forFolder`, not stick or
  combined); `BenchStore.batch(entry, o & { cutAt? })` (the bytes since the last batch → member k → `journal.cut`),
  `packRest` (inside `compress`: a closed file's plain rest becomes its last member); `describe` gives `gz` and `stored`
  (members + plain rest) while it is written; `blob`, `gzBlob`, `remove`; `recoverFiles` → `foundWithMembers` (deletes
  an unnamed member `members + 1`, the rest counted to its last whole line; kept as it is: BL560); `recoveredBlob`,
  `recoveredGz`, `removeRecovered`.
- `worker/compress.ts`: `LIVE_BATCH_MS` (5 min, the one place), `LIVE_BATCH_MIN_MS`; `Compressor.set(on, live,
  batchMs)`, `liveOn`, `batchPeriod`; the live timer (`tick`) marks every `livePackable` file due and calls
  `BenchDebug.roll()`; due batches come first in the one-at-a-time queue; closed files with members are finished with
  "Compress finished files" off too, and debug parts are compressed while live is on. `debuglog.ts` `roll()`;
  `lib/debuglog/sink.ts` `PartsSink.roll()` (the next write starts a new part when the current one holds anything).
- Protocol: `compress { on; live?; batchMs? }` (no PROTOCOL change: optional fields); client `compress(on, live,
  batchMs?)`. The page: `view/settings.ts` `compressLive` (off; `setCompressLive`), `SettingsPanel.tsx`
  (`data-set="compress-live"`, `bench-compress-live-line`), `LogPlan.tsx` `useCompressSync(…, live)` (reads the
  harness's `window.__benchBatchMs` at send time), `FilesList.tsx` (a growing data file with members: the gz mark, its
  live size and `[data-stored-now]`), words `bench.gz.liveCheck`, `liveOn`, `liveOff`, `storedNow` in `benchFiles.ts`.
- Tests: `log/live.test.ts` (3: batches and reads; a crash at each stage, `written`, `verified`, `opened`,
  `committed`, then the next load and `tidy`; the ratio and a 5 ms timer), `worker/compressLive.test.ts` (2: through
  the client; the debug log's roll and a crash with the next load), `view/settings.test.ts` "L3"; browser fl14 in
  `check-c9.mjs` (`liveCheck`, at the end of `--c9`).

## Per file type (BL558, [notes-BL558.md](notes-BL558.md))

- `log/compressPolicy.ts` (tests in `view/settings.test.ts` "BL558"): `CompressKind` and `COMPRESS_KINDS` (the Files
  view's `FILE_KINDS`, kept equal by a test), `BrowserMode` (`plain`, `finished`, `live`), `FolderMode` (`plain`,
  `gz`), `CompressPolicy` (per type `{ browser, folder }`), `LIVE_KINDS` (data, events, debug), `FOLDER_KINDS` (all but
  debug), `canLive`, `canFolder`, `DEFAULT_POLICY` (every type `finished`/`plain`: BL552's behaviour),
  `policyFromOld(finished, live)` (the two switches stored before), `readPolicy(v, fallback)` (odd cells from
  `fallback`; `live` where it cannot be → `finished`; debug's folder always plain), `setMode` (refuses a choice the
  type cannot take: the same object), `samePolicy`, `isDefaultPolicy`, `packsFinished`, `packsLive`, `anyPacked`,
  `anyLive`, `policyText` (the debug log's header).
- `log/store.ts` `entryKind(e)` (a journal entry's type as `StoredFile.kind`). `log/gzip.ts` `compressAs(dir, name,
  gzName, o)` (`compressFile` into another name).
- `worker/compress.ts`: `Compressor.set(on, live, batchMs, policy?)`, `current`, `folderGz(kind)`; batches only for a
  `live` type (`liveFor`), the debug log rolled only when debug is `live`; finished files, recovered files and debug
  parts only for a type that is not `plain` (a file with members is still finished).
- `worker/folder.ts`: `pickGzName(dir, target)` (`<target>.gz`, else `<stem>-2<ext>.gz`…), `FolderCopy.gzFor` (set by
  tools.ts from the compressor), `packOptions` (tests), `idle()`, `pack` (after a join (`onJoined`, queued), a save of
  an own or a recovered file, and so `whole`): `compressAs` into the folder with a `copy` wait counted by slices, a
  `folder` line `action=compress; file; target; plain; stored`, then `markDone`/`markSaved` with the `.gz` name; a
  failure is one problem line and the plain file stays. `end()` waits for the queued compresses.
- The page: `view/settings.ts` `compression` (replaces `compressFinished`/`compressLive`; `parseSettings` maps them),
  `setCompression`; `components/Bench/CompressTable.tsx` (in `SettingsPanel.tsx`, Logging; styles
  `styles/BenchCompress.module.css`): `[data-testid="bench-compress"]` (`data-default`), rows `[data-kind]`,
  `select[data-col="browser"]` (`option[value="live"]` disabled for combined and stick), `select[data-col="folder"]`
  (debug: a `span[data-col="folder"]` "Not copied"), `[data-act="compress-reset"]` (shown when not the defaults),
  `[data-testid="bench-compress-line"]`; `LogPlan.tsx` `useCompressSync(client, ready, policy)`; words `bench.gz.table`,
  `col.*`, `b.*`, `f.*`, `reset`, `isDefault`, `line`, `note` in `lib/ui/i18n/benchFiles.ts`.
- Tests: `worker/compressPolicy.test.ts` (2: per type in the browser through the client; the folder's `.gz`, plain for
  another type, a clash, a stop at `written` and at `verified`); browser fl14 in `check-c9.mjs` sets Data files to
  While written through the table; fl15 (390 px, contrast), fl16 (the folder's `.gz` after Stop) and fl17 (Reset to
  defaults, the focus on `[data-said="default"]`) in `tableChecks` (`check-c9-gz.mjs`).
