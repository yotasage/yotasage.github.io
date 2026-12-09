# Serial monitor: module map

One line per file: what it does and its main exports, with sizes so agents know what to read. Started in S1
(2026-12-09); each step updates the lines for the files it adds, splits or removes. Read the part you need rather
than the code.

## lib/serial/devices/ — simulated devices (S1)

Framework-free; runs in Node, a page and a worker. Devices compute their output with + − × ÷ and `Math.sqrt` only, so
a seed gives the same bytes on every engine (CI's Node 22 and the workstation's newer Node alike).

- [contract.ts](../../lib/serial/devices/contract.ts) (3.1 kB): the device contract of D5 with awaited waiting calls:
  `Device` (`print`, `write`, `readLine(timeout)`, `read(timeout)`, `time`, `sleep`, `onSignal`, `signals`, `log`,
  `unplug(seconds)`, `random`, `lineEnd`), `DeviceProgram`, `SignalName`/`SignalState` (`dtr`, `rts`, `break`),
  `Random`, `DeviceStopped` (what a stopped device's waits reject with).
- [clock.ts](../../lib/serial/devices/clock.ts) (3.5 kB): `Clock` (`now()` in seconds, `timer(delay, fn)` → cancel),
  `realClock()` (`performance.now`, `setTimeout`), `VirtualClock` (`advance`, `advanceTo`: timers in time order, ties
  in the order set, a turn of the event loop after each), `macrotask()`.
- [random.ts](../../lib/serial/devices/random.ts) (1.2 kB): `createRandom(seed)`: SFC32 seeded by SplitMix32 (`next`,
  `int`, `range`, `gauss` as four uniforms, `pick`).
- [run.ts](../../lib/serial/devices/run.ts) (7.4 kB): `run(program, { clock, seed, lineEnd, output, note, event,
  signals })` → `DeviceRun` (`input`, `setSignals`, `signals`, `time`, `stop`, `stopped`, `unplugged`, `done` →
  `RunResult` returned/stopped/error); `RunEvent` (`unplug` with seconds, `replug`). Input lines end at CR, LF or CRLF
  (also split across chunks); one wait at a time.
- [simulate.ts](../../lib/serial/devices/simulate.ts) (2.3 kB): `simulate(program, { seconds, seed, lineEnd, signals,
  steps })` under a `VirtualClock` → `SimResult` (`chunks` with device time, `events`, `notes`, `result`, `bytes`,
  `text`); `SimStep` sends input or changes signals at a time. For tests of later steps too.
- [labBoard.ts](../../lib/serial/devices/labBoard.ts) (6.5 kB): example 1, `labBoard`, `LAB_HELP` (21 lines on DTR
  on), `recordingLabBoard(record)` and `LabRecord` (S3a: each status line's time and temperature as printed); CRLF status line at 0.8 s + n, `T1 xx.xx C` on a warm-up curve or `T1 not ready` every 120–300 s; commands
  `help`/`h`/`?`, `status`, `sine`, `dc`, `stair` echoed `> cmd`, ended by CR, LF or 0.3 s, cut at 31 characters;
  silent while DTR is off.
- [weatherStation.ts](../../lib/serial/devices/weatherStation.ts) (1.5 kB): example 2, `weatherStation` (a line every
  2 s from 0.5 s); shared `startWeather`, `stepWeather`, `weatherLine`, `WEATHER_PERIOD`, `idleUntil(d, t)` (waits,
  dropping input).
- [gpsReceiver.ts](../../lib/serial/devices/gpsReceiver.ts) (3.8 kB): example 3, `gpsReceiver` (GGA, RMC, GSV ×3, VTG
  at 0.1 s + n, fix from 20 s), `nmeaChecksum`, `nmea`, `GPS_FIX_AFTER`.
- [bootingGadget.ts](../../lib/serial/devices/bootingGadget.ts) (2.6 kB): example 4, `bootingGadget` (ANSI boot log,
  `\r` bar in 21 frames, prompt `GADGET_PROMPT`; `help`, `version`, `reboot`; echoes each line).
- [commandConsole.ts](../../lib/serial/devices/commandConsole.ts) (3.1 kB): example 5, `commandConsole` (no echo;
  `help`, `get`, `set`, `ping` → `pong N ms`, `echo`, `ERR …`), `CONSOLE_HELP`.
- [flakySensor.ts](../../lib/serial/devices/flakySensor.ts) (1.1 kB): example 6, `flakySensor` (weather lines;
  `unplug` for 3–8 s every 45–75 s; `sensor ready` at start and after each return).
- [fireHose.ts](../../lib/serial/devices/fireHose.ts) (1.3 kB): example 7, `fireHose` (15 000 lines/s of 67 bytes in
  10 ms chunks, catching up when late), `fireHoseLine(seq)`, `FIRE_HOSE_RATE`, `FIRE_HOSE_LINE`.
- [index.ts](../../lib/serial/devices/index.ts) (8.2 kB): `DEVICES` (seven `DeviceEntry`: id, name, summary, program,
  line end, seed, USB IDs 0x1209:0x5E01–0x5E07, `PortSettings`, and as plain data `LoggerPreset`s, `TilePreset`s,
  `ColourRulePreset`s, `MacroPreset`s, `viewExclude`, `deviceTime`), `deviceById`, `DeviceId`; re-exports `run`,
  clocks, `createRandom`, `DeviceStopped` and the contract's types (the harness bundle's entry).
- Tests (`npm test`, and `npm run check` in the harness): [run.test.ts](../../lib/serial/devices/run.test.ts)
  (random, virtual clock, line reading, signals, stop, errors, unplug), [labBoard.test.ts](../../lib/serial/devices/labBoard.test.ts)
  (10 minutes byte for byte: SHA-256, byte count, first and last status lines; DTR; commands; seeds),
  [devices.test.ts](../../lib/serial/devices/devices.test.ts) (each other device, the index's presets against real
  output, determinism of all seven).

## lib/serial/ — the engine: bytes to lines, the line store, find (S2)

Framework-free; S4 runs it in the dedicated worker. The API, memory layout and measured numbers are in
[notes-S2.md](notes-S2.md).

- [decode.ts](../../lib/serial/decode.ts) (6 kB): `ByteDecoder` (UTF-8 by the WHATWG rules, Latin-1, ASCII; `step(b)` →
  code point, `MORE`, `BAD`, `BAD_REPLAY` with the bad subpart in `bytes[0..count)`; `flush`, `reset`),
  `writeByteMark` (`⟨E2 82⟩`), `writeControlMark` (`␀`…`␟`, `␡`, `⟨1B⟩`, C1 as `⟨C2 85⟩`), `bytesOfMarkedText`, `MAX_MARK`.
- [ansi.ts](../../lib/serial/ansi.ts) (12.5 kB): attribute bits (`BOLD` … `STRIKE`, `MARK`), colour values (`TRUE_COLOUR`,
  `paletteIndex`, `xterm256`), `StyleTable` (`intern`, `marked`, arrays `fg`/`bg`/`attrs`, D38), `Pen` (SGR `apply`
  with `;` and `:` forms), `EscParser` (CSI, two-character escapes, OSC/DCS/SOS/PM/APC; `step` → `ESC_*`; `dropped`).
- [lines.ts](../../lib/serial/lines.ts) (17 kB): `LineSplitter` (`push(bytes, t)`, `idle(now)`, `pauseDue()`, `flush()`,
  `partial()`, `setOptions`, `markGap`, `markError`, `detected`, counters `bytes`, `marks`, `badBytes`, `clears`,
  `dropped`), `LineOptions` and `DEFAULT_LINE_OPTIONS`, `LineEndMode`, `PartialLine`, `MAX_LINE` (D15, D36).
- [store.ts](../../lib/serial/store.ts) (14.5 kB): `LineStore` (`appendCodes`, `appendText`, `text`, `textRange`, `time`,
  `endTime`, `flags`, `setFlags`, `findFlag`, `runs`, `deviceTime`, `setDeviceTime`, `oldestTime`, `setLimits`,
  `clear`, `blockOf`, `memory`; `first`, `end`, `bytes`), `Block`, line flags (`BOOKMARK`, `GAP`, `MARKS`, `PAUSED`,
  `CUT`, `CLEAR`, `SENT`, `NOTE`, `WIDE`, `ERROR`), `BLOCK_LINES`, `DEFAULT_LIMITS` (D8, D31, D35).
- [find.ts](../../lib/serial/find.ts) (13 kB): `compileQuery` → `Matcher`, `matchesLine`, `escapeRegExp`, `LineList`,
  `scanLines`, `findNearest`, `Search` (`step`, `nearest`, `matches`), `FilterView` (`step`, `visible`, `hidden`),
  `runSliced`, `Progress` (D37, B-FIND).
- Tests (`npm test` and the harness's `npm run check`, one row per module): [decode.test.ts](../../lib/serial/decode.test.ts)
  (against TextDecoder on random bytes, the WHATWG cases, every byte kept), [ansi.test.ts](../../lib/serial/ansi.test.ts)
  (colours, attributes, resets, styles across lines and chunks, clear codes, dropped sequences, the style cap),
  [lines.test.ts](../../lib/serial/lines.test.ts) (every line end, every chunk cut, the Pico's 4 chunks, times, pause,
  overwrite, marks, cuts, the lab board's 10 minutes and the fire hose), [store.test.ts](../../lib/serial/store.test.ts)
  (1 M lines against the limits, a random model), [find.test.ts](../../lib/serial/find.test.ts) (24 queries, growing
  searches, nearest, filters and slices against a line-by-line scan).

## lib/serial/logger/ — loggers (S3a) and storage (S3b)

Framework-free; S4 runs a `LoggerSet` per worker beside the line pipeline. API and what S3b/S4/S5c need:
[notes-S3a.md](notes-S3a.md) and [notes-S3b.md](notes-S3b.md); rules D39–D50.

- [rule.ts](../../lib/serial/logger/rule.ts) (2.6 kB): `PatternSpec`, `compilePattern`, `patternError`, `RuleStep`,
  `RuleSpec` (steps, sources), `Rule` (`test`, `takesSource`, `every`) (D39).
- [capture.ts](../../lib/serial/logger/capture.ts) (10.4 kB): `CaptureSpec` (regex or values), `ColumnSpec`,
  `createCapture` → `Capture` (`exec`, `columns`, `texts`, `nums`, `devTime`), `captureError`, `regexGroups`,
  `DeviceTimeRule` (a source's `devtime` or `h`/`m`/`s` rule), `parseDeviceTime`, `readValues` (D26), `toNumber`,
  `NUMBER`, `JSON_NUMBER`.
- [throttle.ts](../../lib/serial/logger/throttle.ts) (3.5 kB): `ThrottleSpec` (every, onChange, nth), `Throttle`
  (`pass`, `reset`, `held`), `throttleActive` (D41).
- [gate.ts](../../lib/serial/logger/gate.ts) (3.9 kB): `StartSpec`, `StopSpec`, `Gate` (`arm`, `startLine`, `begin`,
  `stopLine`, `recorded`, `startDue`, `stopDue`), `GO_ON`/`WITH_LINE`/`NOT_LINE` (D42).
- [format.ts](../../lib/serial/logger/format.ts) (5.3 kB): `LogFormat`, `TimeKind`, `TimeZone`, `LOCAL_ZONE`,
  `fixedZone`, `ClockPair`, `TimeWriter` (D9, a cached second), `isoLocal`, `localFields`, `CsvWriter` (quoting, the
  formula guard), `jsonValue`, `clockLine`, `EXTENSION`, `EOL` (D40).
- [rotate.ts](../../lib/serial/logger/rotate.ts) (3.3 kB): `RotateSpec`, `Rotation` (`plan`, `full`, `dueStamp`),
  `fileName`, `safeName`, `nextLocalMidnight` (D10, D43).
- [sink.ts](../../lib/serial/logger/sink.ts) (2.7 kB): `LogFile`, `LogSink`, `CloseReason`, `MemorySink` (D44).
- [suggest.ts](../../lib/serial/logger/suggest.ts) (7.7 kB): `suggestRule(line, start, end)` → `RuleSuggestion`,
  `suggestValues(lines)` → `ValuesSuggestion` (D26, D46).
- [logger.ts](../../lib/serial/logger/logger.ts) (23 kB): `LoggerSpec`, `LoggerSet` (`add`, `remove`, `lines`, `bytes`,
  `tick`, `nextDue`, `deviceTime`, `stopAll`), `Logger` (`arm`, `startNow`, `stopNow`, `resume`, `hold`, `state`,
  `pause`, counters, `valueTexts`/`valueNums`/`valueTime`, `columnNames`), `LineBatch`, `PauseReason`, `fromPreset`
  (D6, D45).
- [testkit.ts](../../lib/serial/logger/testkit.ts) (3.8 kB): for tests: `Rig` (store, splitter, LoggerSet, MemorySink,
  settable clock; `line`, `push`, `feed`), `euZone` (EU daylight-saving rules), `BASE`, `csvRows`.
- [files.ts](../../lib/serial/logger/files.ts) (3.3 kB): `SyncHandle`, `WritableLike`, `FileLike`, `DirLike` (the File
  System API's parts the storage uses, so tests run on fakefs.ts), `asDir`, `serialRoot()` (OPFS `serial/`), `taken`,
  `removeIfThere`, `syncHandle`, `splitExt`, `errName`.
- [journal.ts](../../lib/serial/logger/journal.ts) (18 kB): `Journal` (the `LogSink` of D44 in the worker: `create`,
  `start(root)`, `open`/`write`/`close`, `flush`, `listen` → `JournalEvent` open/close/released/error, `entries`,
  `readable`/`read`/`released`/`file` for the copy, `noteCopied`, `markDone`, `setDest`, `dispose`, `writes`/`flushes`
  `Timings`), `JournalEntry`, `Manifest`, `Dest`, `MANIFEST_SLOTS`, `sessionLock`, `openSession` (D7, D47, D48).
- [copy.ts](../../lib/serial/logger/copy.ts) (10.5 kB): `DiskCopy` (`start`, `stop`, `resume`, `copyNow`, `idle`,
  `timings`, `joins`; options interval, maxPart, onProgress, onError, onJoined), `joinLog`, `saveKept`, `pickTarget`,
  `partsDirName`, `partName` (D7, D49).
- [download.ts](../../lib/serial/logger/download.ts) (3 kB): `keptLength`, `logBlob`, `MIME`, `downloadName`,
  `offerDownload`, `downloadEntry`, `canPickFolder` (Firefox's path, D12, D50).
- [recover.ts](../../lib/serial/logger/recover.ts) (7 kB): `scanLogs(root, alive)` → `FoundLog` (interrupted, unsaved,
  browser, saved; size and kept bytes), `recoverable`, `heldSessions` (Web Locks), `readManifest`, `saveManifest`,
  `logFile`, `settle` (done, keep, discard), `prune`, `sessionDirs` (D50).
- [fakefs.ts](../../lib/serial/logger/fakefs.ts) (8 kB): for tests: `MemDir`/`MemFile` (OPFS-like locks, swap-file
  writables, `crash()`), `FakeTime`, and the storage tests' `rig`, `logFile`, `lines`, `settle`.
- Storage tests: [journal.test.ts](../../lib/serial/logger/journal.test.ts) (four loggers through the journal equal
  MemorySink across rotations, flush and manifest rates, pending handles, a full disk, a cut manifest slot, dispose),
  [copy.test.ts](../../lib/serial/logger/copy.test.ts) (parts per interval, the join, maxPart, `-2`, parts that do
  not add up, no permission), [recover.test.ts](../../lib/serial/logger/recover.test.ts) (a crashed session, save
  what was kept, statuses, settle, prune, and download's blob).
- Tests: [rule.test.ts](../../lib/serial/logger/rule.test.ts) (rules, sources, captures, device times, values,
  throttling), [gate.test.ts](../../lib/serial/logger/gate.test.ts) (each start and stop kind),
  [format.test.ts](../../lib/serial/logger/format.test.ts) (times, both DST changes, TZ=Europe/Oslo, CSV quoting and
  round trip, names, midnights, rotation), [suggest.test.ts](../../lib/serial/logger/suggest.test.ts),
  [logger.test.ts](../../lib/serial/logger/logger.test.ts) (the day through four loggers against the board's record,
  sent lines, size rotation, the stalling regex, the share check, watches, device time, presets, tick).

## scripts/harness/serial/ — checks (S1)

- [package.json](../../scripts/harness/serial/package.json): `playwright-core` only (D34); `npm run check`, `npm run bench`.
- [check.mjs](../../scripts/harness/serial/check.mjs): compiles the devices and their tests, runs the tests with
  `node --test` (one row per device), the engine's tests (one row per module) and bench-lines.mjs (its rows), the
  loggers' tests (one row per part) and bench-loggers.mjs, bundles the devices, serves `page/` on 127.0.0.1:3050, runs the page and worker
  scenarios in headless Edge, prints one line per row; exit 1 on a FAIL.
- [bench-loggers.mjs](../../scripts/harness/serial/bench-loggers.mjs) (S3a): the lab board's day through four
  loggers, B-RATE-LOG's cost in Node (the fire hose through raw, text, CSV with 3 captures, filtered JSON lines, less
  the same stream without loggers); prints rows and `BENCH <json>`.
- [bench-lines.mjs](../../scripts/harness/serial/bench-lines.mjs) (S2): ingest rate of three streams at 64, 255 and
  4096 B chunks, B-MEM's worker share for 1 M lines of 80 characters (with `--expose-gc`), B-FIND for five queries and
  a filter; prints rows and `BENCH <json>`.
- [lib.mjs](../../scripts/harness/serial/lib.mjs): `compileSerial()` (lib/serial, its devices and loggers; `tests`,
  `loggerTests`), `compileDevices()` (the worktree's `tsc` into a temp folder,
  CommonJS), `bundleDevices(compiled)` (one classic script defining `globalThis.__serialDevices`), `devicesBundle()`,
  `fakeSerialScript(bundle, config)`, **`installFakeSerial(context, { ports, workerGlob, marker, bundle })`** (init
  script for pages; `context.route` on `workerGlob`, default `**/_next/static/**/*.js`, prefixing the response that
  holds `WORKER_MARKER` = `__SERIAL_WORKER__`), `bundleSerial(outDir)` (every compiled lib/serial module as
  `globalThis.__serialLib.load(id)`), `launchEdge()`, `serve(dir, port, virtual)`, `timeLimit`, `record`,
  `printSummary`, `PORT` 3050.
- [fakeSerial.js](../../scripts/harness/serial/fakeSerial.js) (23 kB): the fake `navigator.serial` for window and
  dedicated worker: `requestPort` (filters checked, page only), `getPorts`, `SerialPort` (`getInfo`, `connected`,
  `open` with Blink's option checks, `readable`/`writable`, chunks ≤ `bufferSize`, `setSignals`, `getSignals`,
  `close`, `forget`), `connect`/`disconnect` on port and `navigator.serial`, recoverable errors and `NetworkError`,
  overrun past `overrunBytes`. The window is the hub over `BroadcastChannel('__fakeSerial')`; control as
  `globalThis.__fakeSerial` (`unplug`, `replug`, `inject`, `grant`, `forget`, `choose`, `state`, `notes`, `devices`).
- [page/index.html](../../scripts/harness/serial/page/index.html), [page/tests.js](../../scripts/harness/serial/page/tests.js)
  (`serialTests`: `TextReader` with time limits, `labScenario(where, ctl, slot)`: open and read, write, signals,
  recoverable errors, unplug, replug), [page/page.js](../../scripts/harness/serial/page/page.js) (`runPage`: chooser,
  open checks, the lab scenario, `NetworkError` without unplug, all seven devices, the fire hose's 1 MB/s; `runWorker`),
  [page/serial-test-worker.js](../../scripts/harness/serial/page/serial-test-worker.js) (the worker: the page's
  grants, a port busy in the page, the lab scenario).
- [storage.mjs](../../scripts/harness/serial/storage.mjs) (S3b): Edge started by path with a fresh profile over CDP
  (9351), [page/storage.html](../../scripts/harness/serial/page/storage.html),
  [storage-page.js](../../scripts/harness/serial/page/storage-page.js) and
  [storage-worker.js](../../scripts/harness/serial/page/storage-worker.js): the recovery row (B-RATE into the journal,
  every renderer killed, recover.ts checks both logs line by line) and the B-COPY rows (the real test folder picked by
  [win/folder-dialog.ps1](../../scripts/harness/serial/win/folder-dialog.ps1): Win32 `WM_SETTEXT`/`BM_CLICK`, UI
  Automation for "Allow"; an OPFS stand-in when the dialog cannot be driven). `node check.mjs --storage` runs only these.
