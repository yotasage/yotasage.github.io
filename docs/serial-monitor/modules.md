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

## lib/serial/view/ — the terminal view's logic (S2b)

- [view/source.ts](../../lib/serial/view/source.ts) (2 kB): `RowSource`, the read-only subset of `LineStore` the view reads (D70).
- [view/window.ts](../../lib/serial/view/window.ts) (11 kB): `ViewWindow` (capped spacer, follow, drop, wheel, `frame()`), `SPACER_CAP`, `FramePacer` (D71–D73).
- [view/select.ts](../../lib/serial/view/select.ts) (15 kB): `Selection`, `LINE_END`, `wordAt`, `wordEdge`, `graphemeEdge`, `snap`, `cellWidth`, `cellOf`, `colAtCell` (D75).
- [view/copy.ts](../../lib/serial/view/copy.ts) (13 kB): `copyRange`, `markEscapes`, `TextSave`, `saveHeader`, `SAVE_WORDS` (D76, D28).
- [view/rows.ts](../../lib/serial/view/rows.ts) (10 kB): `buildRow(s)`, `RowModel`, `newRow`, `StyleKeys`, `styleKey`, `ROW_*` (D77, D78).
- [view/time.ts](../../lib/serial/view/time.ts) (5 kB): `TimeFormatter`, `TimeStyle`, `civil` (D74).
- Tests: `lib/serial/view/{window,select,copy,rows}.test.ts`.
- [view/copyLong.ts](../../lib/serial/view/copyLong.ts) (6 kB): `copyLong`, `HeldRows`, `holdsSpan` (D141); copy.ts gains `RangeCopy`.
- [view/expand.ts](../../lib/serial/view/expand.ts) (4.5 kB): `ExpandedRows` (D143). select.ts gains `pickOf`, `Pick`, `shiftMove`, `movesBack` (D140, D142); window.ts `grew`.
- Tests: `lib/serial/view/copyLong.test.ts` (RangeCopy, copyLong over a partial mirror and a filtered view, lost/missing/cancel, HeldRows, ExpandedRows, pickOf).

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
- [logger.ts](../../lib/serial/logger/logger.ts) (23 kB): `LoggerSpec`, `LoggerSet` (`add`, `remove`, `lines`, `bytes`, S5c2: `LoggerSpec.history`, `HISTORY_SLICE`, `Logger.backlog` (D152); test `history.test.ts`.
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

## lib/serial/ — the port layer (S4a)

Runs in the worker or, as the fallback, on the page; Web Serial is typed locally (`SerialPortLike`), so stand-ins work.
How to use it: [notes-S4a.md](notes-S4a.md); rules D16, D17, D24, D25, D27, D29, D51–D59.

- [port.ts](../../lib/serial/port.ts) (21 kB): `SerialLink` (`SerialLink.open(port, LinkOptions, host, confirmTouch)`,
  `state`, `port`, `ids`, `settings`, `counters`, `out`, `inputs`, `send(bytes, pacing?)`, `queued`, `clearQueue`,
  `setSignals`, `sendBreak`, `choose(i)`, `rescan`, `resume`, `close`); `LinkOptions` (settings, `dtr`/`rts`, pacing,
  `connectCommands`, `connectDelay`, `onChunk(bytes, t)`, `onEvent`, `signalPollMs`, `reconnectHintMs`); `LinkState`
  (closed, opening, open, waiting with `reconnect`, ask with `choices`, failed); `LinkEvent` (state, error, lost, gap,
  signals); `LinkCounters` (D29); `stamp()` (D8); `TouchGuardError`, `PortBusyError`; `SerialPortLike`, `LinkHost`.
- [ports.ts](../../lib/serial/ports.ts) (6 kB): `PortManager(serial)` (`prime`, `candidates`, `pick(ids)`,
  `open(port, options, confirmTouch)`, `openRequested`, `reopen(entries)` → `ReopenResult[]`, `scan`, `dispose`;
  `connect`/`disconnect` listeners); `SerialLike`, `ReopenEntry`, `OpenResult`.
- [portRules.ts](../../lib/serial/portRules.ts) (10 kB): `LineSettings`, `DEFAULT_SETTINGS`, `COMMON_BAUDS`,
  `checkSettings`, `sameSettings`, `settingsLabel`, `bufferSizeFor` (`MIN_BUFFER`, `MAX_BUFFER`), `isBootselTouch`,
  `PortIds`, `sameIds`, `hasIds`, `idsKey`, `hex4`, `requestFilter`, `Pick`, `Candidate`, `pickRequested`,
  `pickReconnect`, `assignSaved`, `RECOVERABLE`, `classifyReadError`.
- [pacing.ts](../../lib/serial/pacing.ts) (5 kB): `Pacing`, `NO_PACING`, `isPaced`, `checkPacing`, `paceSchedule`
  (pieces and their times), `nextTask` (a message-channel task), `waitUntil(deadline, now, alive)`.
- [profiles.ts](../../lib/serial/profiles.ts) (7 kB): `PortProfile`, `PROFILES_KEY` (`serial.ports`),
  `defaultProfile`, `checkProfile`, `readProfiles`, `writeProfiles`, `profileFor`, `upsertProfile`, `LineEnd`,
  `encodeCommand`, `connectBytes`, `sameAsKey`, `toReopen`.
- [usbNames.ts](../../lib/serial/usbNames.ts) (5 kB): `usbName(vendor, product)`, `portLabel(ids, given, simulated)`.
- Tests: [port.test.ts](../../lib/serial/port.test.ts) (schedules, `waitUntil`, rules, picks, D27 assignment, a link
  and the manager on stand-in ports), [profiles.test.ts](../../lib/serial/profiles.test.ts),
  [usbNames.test.ts](../../lib/serial/usbNames.test.ts).

## lib/serial/worker/ — the worker (S4b)

- [protocol.ts](../../lib/serial/worker/protocol.ts) (12 kB): `Command`, `WorkerEvent`, `Batch`, `SourceBatch`, `Rows`, `SourceSpec`, `SourceCounters`, `LoggerInfo`, `ValueInfo`, `StorageEvent`, `QueryUpdate`, `WorkerStats`, `ReopenKind`, `WORKER_MARKER`, `TAIL_ROWS`, `FRAME_MS` (D60–D63).
- [core.ts](../../lib/serial/worker/core.ts) (25 kB): `SerialCore` (`handle`; sources, LoggerSet, journal, disk copy, batches with backpressure, stats); marks a source dirty after `signals` and during and after `break` (D124, D137, `touchKept`).
- [sources.ts](../../lib/serial/worker/sources.ts) (9 kB): `DeviceSource`, `PortSource` (over S4a's PortManager), `Source`, `SourceHost`.
- [rows.ts](../../lib/serial/worker/rows.ts) (6 kB): `packRows`, `appendRows`, `mergeRows`, `emptyRows`, `rowsMemory`.
- [queries.ts](../../lib/serial/worker/queries.ts) (5 kB): `Queries` (find and filter in slices, list deltas, `nearest`).
- [serial.worker.ts](../../lib/serial/worker/serial.worker.ts) (1 kB): the worker entry (holds `__SERIAL_WORKER__`).
- [spawn.ts](../../lib/serial/worker/spawn.ts) (1 kB): `openSerialClient`, `spawnSerialWorker`, `loadPageCore` (import.meta; never in the harness bundle).
- [../client.ts](../../lib/serial/client.ts) (21 kB): `SerialClient`, `QueryHandle`, `WorkerLike`, `ClientOptions` (D45 watchdog, D64).
- [../mirror.ts](../../lib/serial/mirror.ts) (13 kB): `SourceMirror` (RowSource), `ValueTrack`.
- Tests: [core.test.ts](../../lib/serial/worker/core.test.ts), [rows.test.ts](../../lib/serial/worker/rows.test.ts).
- Harness: [check-worker.mjs](../../scripts/harness/serial/check-worker.mjs) (port 3052; `--seconds`, `--long`, `--only`) and [page/worker-check.js](../../scripts/harness/serial/page/worker-check.js); `node check.mjs --worker`. logger.ts gained the pause reason `restart` and times only the rule in D45's checks (D67).
- S4c additions: `repeats.ts` (`Repeats`, `RepeatSchedule` moved here and re-exported by page/macros.ts, `RepeatInfo`, `checkRepeat`; D110), `trial.ts` + `trial.worker.ts` (`trialRegExp`, `runTrial`, `serveTrial`; D113), `trialClient.ts` (`RegexTrial`, `TrialResult`); spawn.ts `spawnTrialWorker`, `regexTrial`, `trialRegex`. Tests repeats.test.ts, trial.test.ts; harness check-s4c.mjs (port 3053, `--only`), page/s4c-check.js, `node check.mjs --s4c`.

## The page — shell, start screen, terminal (S5a1)

Rules D80–D89; how to drive it in [notes-S5a1.md](notes-S5a1.md).

- [pages/serial-monitor/main.tsx](../../pages/serial-monitor/main.tsx) (1.4 kB): the route; `plotterRoot` and
  `serialRoot` tokens on the root, PageHead (`/og/home.png` until S5d), the accent, `SerialTool`.
- [components/Serial/SerialTool.tsx](../../components/Serial/SerialTool.tsx) (14 kB): the page's state: sources
  (`SourceEntry`), their states and mirrors, the active tab, the client opened on first use (D84), the settings hub
  (D80), examples and `requestPort`, close, copy, Ctrl+= / Ctrl+− / Ctrl+0 (D86), `window.__serial` (client, view,
  sources, hub); `settingsText`.
- [SerialShell.tsx](../../components/Serial/SerialShell.tsx) (3 kB): the frame with slots `titleBar`, `toolbar`,
  `left`, `stage`, `right` (null: no column), `status`, in `PlotterShell.module.css` (D81);
  [useSerialLayout.ts](../../components/Serial/useSerialLayout.ts) (6 kB): modes, panel sizes and open states under
  `serial.layout`, splitters.
- [SerialTitleBar.tsx](../../components/Serial/SerialTitleBar.tsx) (5 kB), [SerialToolbar.tsx](../../components/Serial/SerialToolbar.tsx)
  (7 kB: Ports panel, Port ▾, Time ▾, View ▾, Freeze, Copy, Clear; `DEVICE_IDS`, `viewLabel`, `setView`),
  [StartScreen.tsx](../../components/Serial/StartScreen.tsx) (3 kB), [PortsPanel.tsx](../../components/Serial/PortsPanel.tsx)
  (2.5 kB, S5a1's short Ports list and the rail), [SerialStatusLine.tsx](../../components/Serial/SerialStatusLine.tsx)
  (4.5 kB, read twice a second), [SerialWait.tsx](../../components/Serial/SerialWait.tsx) (2.5 kB),
  [icons.tsx](../../components/Serial/icons.tsx) (2.4 kB), [types.ts](../../components/Serial/types.ts) (`SourceEntry`).
- [Terminal.tsx](../../components/Serial/Terminal.tsx) (6 kB): tabs per port, the view's elements, the pill, Frozen,
  the empty note, the `copy` event; [terminalView.ts](../../components/Serial/terminalView.ts) (26 kB):
  `TerminalView` (D82, D83): `setSource`, `forget`, `setFont`, `setTime`, `setWords`, `setFind`, `setFrozen`,
  `follow`, `selectAll`, `clearSelection`, `copy`, `schedule`, `hit`, `stats`; callbacks `onFreezeKey`,
  `onCopyKey`, `onSelect`.
- [lib/serial/settings.ts](../../lib/serial/settings.ts) (5.5 kB): `SettingsHub`, `ViewSettings`, `parseView`,
  `stepFont`, `FONT_SIZES`, `SCROLLBACK`, `scrollbackBytes` (D80, D86, D87); test `settings.test.ts`.
  [components/Serial/waits.ts](../../components/Serial/waits.ts): the page's `WaitRegistry` (kinds engine, open, lines).
- Words: [lib/ui/i18n/serial.ts](../../lib/ui/i18n/serial.ts) (14 kB, EN and NB), registered by
  [lib/ui/i18nRegister/serial.ts](../../lib/ui/i18nRegister/serial.ts). Styles:
  [Serial.module.css](../../styles/Serial.module.css) (start screen, Ports, status items),
  [SerialTerminal.module.css](../../styles/SerialTerminal.module.css) (the view, row and style tokens, highlights),
  [SerialTokens.module.css](../../styles/SerialTokens.module.css) (`--se-*`, the ANSI palettes; the only raw colours).
- Harness: [ui.mjs](../../scripts/harness/serial/ui.mjs) (`npm run ui [base URL]`, `UI_ONLY=start,terminal`),
  [ui-lib.mjs](../../scripts/harness/serial/ui-lib.mjs) (site, areas, frames, shots),
  [ui-start.mjs](../../scripts/harness/serial/ui-start.mjs), [ui-terminal.mjs](../../scripts/harness/serial/ui-terminal.mjs).
- S5a2, the Ports panel: `usePorts.ts`, `PortsPanel.tsx` (rewritten), `PortInspector.tsx` (with the 1200-baud dialog), `styles/SerialPorts.module.css`, `lib/ui/i18n/serialPorts.ts`; harness `ui-connect.mjs` (area `connect`).
- S5b, sending and reading: `useReading.ts` (find, filters, bookmarks, undo joined to the hub, page keys, D127–D134); `SendBar.tsx` (send bar, history, Type in terminal, D125, D126; DTR, RTS and Break moved to the Inspector in S5c0, D123); `MacroRow.tsx` (macros, editor, repeat, D130–D132); `FindBar.tsx` (find and filter bars); `ReadingTools.tsx` (toolbar group, colour rules editor, bookmarks); `Popover.tsx`; `styles/SerialSend.module.css`; `lib/ui/i18n/serialSend.ts`. lib: `page/readingSettings.ts` (hub parts), `page/rulesCodec.ts`, `page/ruleTypes.ts`; `LineList.dropped` in find.ts. Harness: `ui-send.mjs`, `ui-find.mjs`, `ui-rules.mjs` (areas send, find, rules).
- S5c0: D124 in core.ts (`touchKept`, `Source.sendBreak(ms, onSet)` in sources.ts and `SerialLink.sendBreak` in port.ts); `usePorts` without `outs` (D118 dropped); SendBar without signals (D123); useReading’s filters start at a paused view’s top line (D135, D138). Harness rows in ui-connect.mjs (D124) and ui-send.mjs (D123, the send row at 1440 and 390 px).
- S5c1, the selection: `copySelection.ts` (Ctrl+C and the menu's copies, the copy wait, `window.__serialCopy`), `TermMenu.tsx` (the terminal's menu), `pickButton.ts` ("Log this value" button); `terminalView.ts` gains `copySpec`, `valuePick`, `logged`, `picks`, `onContext`, `timesShown`, the bars' buttons; `Terminal.tsx` `onLogValue`; `SerialClient.rowsFor`; `styles/SerialSelect.module.css`; `lib/ui/i18n/serialSelect.ts`. Harness: `ui-select.mjs` (area select).
- S5c2, loggers: `useLoggers.ts` (entries ↔ worker plan, live counters `LoggerLive`, the editor's draft and preview with the trial, Log this value, Record, `window.__serialLoggers`; D150–D164); `LoggersPanel.tsx` (the left column's Loggers section, `stateText`, `RecordTools` on the toolbar); `LoggerEditor.tsx` (Inspector › Logger with the preview); `styles/SerialLoggers.module.css`; `lib/ui/i18n/serialLoggers.ts`. lib: `page/loggers.ts` (`LoggerEntry`, `readLoggers`/`writeLoggers` for `serial.loggers`, `suggestedEntry`, `recordEntry`, `planLoggers`, `cleanSpec`, `uniqueName`), `page/loggerPreview.ts` (`previewLogger`, `specPatterns`, `csvSample`); tests `page/loggers.test.ts`, `logger/history.test.ts`. Harness `ui-loggers.mjs` (area `loggers`).
- S5c3, values (and `terminalView.ts`'s follow through a resize, D176): `useValues.ts` (the tiles part with undo, pins and their join to a logger's save, the offer and
  "Values in these lines", keep awake, the Web Lock and the leave warning, `window.__serialValues`; D165–D175);
  `tileBoard.ts` (`TileBoard`: values events → `TileStats`, paints at 4 Hz outside React, `view(id)` for the harness);
  `ValuesStrip.tsx` (the strip, the offer, `TilePin`, `AwakeChip`); `TileInspector.tsx` (Inspector › Tile);
  `styles/SerialValues.module.css`; `lib/ui/i18n/serialValues.ts`. lib: `page/values.ts` (`valuesSpec`, `valuesEntry`,
  `pinsFor`, `pinOf`, `renamedTiles`, `hasValuesLogger`, `activeLoggers`, `moved`), `page/tilesCodec.ts`
  (`TILES_CODEC` for `serial.tiles`); `tiles.ts` gains `windowMs`, `hide`, `WINDOWS`, `TILE_STATS`, `windowOf`,
  `countOf`; `undo.ts` gains `UndoHistory.join`; `settings.ts` gains the parts `tiles` and `awake`; test
  `page/values.test.ts`. Harness `ui-values.mjs` (area `values`).
- S5e1, storage: `useLogs.ts` (the folder kept in IndexedDB and posted to the worker while granted, Reconnect, the
  copy's waits, Firefox's downloads, the Logs list, `window.__serialLogs`; D180–D191; used by `useLoggers` as
  `lo.logs`); `LogsPanel.tsx` (Logs folded under Loggers: folder line, rows, Download, Save to folder, Delete with its
  question, `timeText`); `LogsFolder.tsx` (`DestSection` for the editor's Saves to, `ReconnectBar`, `FolderAsk` on the
  toolbar, `NoteText`, `RemoveQuestion`); `styles/SerialLogs.module.css`; `lib/ui/i18n/serialLogs.ts`. lib:
  `page/folder.ts` (`loadFolder`, `saveFolder`, `folderPermission`, `pickFolder`, `FOLDER_DB`), `page/logs.ts`
  (`LogRow`, `LogStatus`, `liveStatus`, `logRows`, `rowActions`, `unsavedLines`); `page/loggers.ts` gains `LoggerDest`
  with folder and download, `LOGGER_DESTS`, `effectiveDest`, `Placed.dest`, the plan's `dest` op. Engine:
  `Journal.destOf`, `entry`, `forget`; protocol `logger add … dest`, `loggerDest`, `entry`; `SerialClient.addLogger(spec,
  dest)`, `loggerDest`, `entryDone`, `forgetEntry`. Tests `worker/dest.test.ts`, `page/logs.test.ts`. Harness
  `ui-logs.mjs` (area `logs`), `ui-folder.mjs` (area `folder`, Edge by path; storage.mjs exports `launch`, `dialog`,
  `close`, `DISK`, `MARKER`; folder-dialog.ps1 gains mode `front` and lists the buttons it saw on NO_BUTTON).
- S5e2, sessions and recovery: `useSession.ts` (Save session, Open session with the trial and the review, `confirm` as
  one undo entry, Save the terminal, the recovery offer on load, `window.__serialSession`; D195–D209);
  `SessionUi.tsx` (`SaveMenu` on the toolbar, `RecoverBar`, `SessionReview`); `saveTerminal.ts` (`saveTerminal`,
  `pickSave`, `writeOut`, `terminalFileName`, `window.__serialSave`); `styles/SerialSession.module.css`;
  `lib/ui/i18n/serialSession.ts`. `usePorts` gains `reopenProfiles` (D27's path as a function), `useLogs` `checked`,
  `useReading` `filterHandle()`. lib: `page/sessionApply.ts` (`sessionOf`, `sessionPatterns`, `STRESS_LINES`,
  `withoutRunaways`, `sessionSummary`, `planOpen`, `portKeyOfProfile`, `normalSession`, `exampleSourceId`),
  `page/recoverOffer.ts` (`offerKind`, `offerRows`, `readSeen`, `writeSeen`, `SEEN_KEY`); `page/session.ts`'s
  `SessionLogger` gains `port`, `portName`, `colour`, `dest` and `FilterSpec` `on`. Test `page/sessionApply.test.ts`.
  Harness `ui-recover.mjs` (area `recover`), `ui-session.mjs` (area `session`).
- S5d2, publishing: `components/Serial/SerialNote.tsx` (the status note under the title bar, `data-testid`
  `serial-note`, `serial-note-more`; D220), `styles/SerialNote.module.css`, `lib/ui/i18n/serialNote.ts`;
  `public/og/serial-monitor.png` (D222); the home card in `lib/ui/toolCatalog.ts` and `home.tool.serial.*` in
  `lib/ui/i18n/home.ts` (D221); the visitors' guide `docs/serial-monitor/howto.md`. In the route's line, replace
  "PageHead (`/og/home.png` until S5d)" with "PageHead (`/og/serial-monitor.png`)".
- [PhoneSheets.tsx](../../components/Serial/PhoneSheets.tsx) (8 kB, S5d1): below 768 px, `useSerialSheets({ phone,
  leftOpen, rightOpen, setOpen })` → `{ open, size, part, setSize, close, toggle(id, part?) }` (one sheet at a time,
  focus to `[data-sheet-title]` and back, Escape), `SheetHead` (`serial-sheet-head|size|close-<left|right>`,
  `sheetAfterSwipe`), `PhoneNav` (`serial-phone-nav`, `serial-nav-ports|loggers|inspector`); SerialShell sets
  `data-sheet`, `data-sheet-size` and `data-mode="phone"` and wraps the left slot in `.sheetBody`
  ([SerialPhone.module.css](../../styles/SerialPhone.module.css), also the lazy parts' note).
- [lazy.tsx](../../components/Serial/lazy.tsx) (5 kB, S5d1, D234): `next/dynamic` parts — `PortInspector`,
  `LoggerEditor`, `TileInspector` (note `serial-lazy-loading[data-part]` after 150 ms), `TermMenu`, `SessionReview`,
  `MacroEditor`, `ColoursPop`, `MarksPop` — and `usePreloadParts()` (idle fetch). New files split out for it:
  [SessionReview.tsx](../../components/Serial/SessionReview.tsx) (from SessionUi.tsx; mounted while `ss.review`),
  [MacroEditor.tsx](../../components/Serial/MacroEditor.tsx) (from MacroRow.tsx),
  [ReadingPops.tsx](../../components/Serial/ReadingPops.tsx) (`ColoursPop`, `MarksPop`, from ReadingTools.tsx).
- Words: lib/ui/i18n/serialPhone.ts + serialPhoneNb.ts (`serialPhone.*`), the Norwegian by `registerI18nNbLoader`.
- Harness: [ui-phone.mjs](../../scripts/harness/serial/ui-phone.mjs) (area `phone`),
  [ui-offline.mjs](../../scripts/harness/serial/ui-offline.mjs) (area `offline`),
  [check-bjs.mjs](../../scripts/harness/serial/check-bjs.mjs) (area `bjs`, `measureBjs`, `checkBjs`, `B_JS_KB`).
- S5d3, links, storage and saved logs: `useSession.ts` gains `openLink`, `copyLink`, `trialReview` (a file and a link
  share the session's checks), the `#cfg=` hash on load and on `hashchange`, cleared when the review closes;
  `SessionUi.tsx`'s `SaveMenu` gains Copy settings link and Open a saved log…; `useLogFile.ts` (`useLogFile().open`,
  `logOpener`); `useLogs.ts` gains `openInTab` and registers the storage manager's hook (`setKeptHook`);
  `LogsPanel.tsx` rows gain Open; `types.ts` `SourceEntry.kind` `'file'`; `SerialWait.tsx` `files.read`;
  `components/UI/StorageExtras.tsx` in `SettingsModal.tsx`'s Data tab; `lib/ui/storageExtras.ts` (`EXTRA_STORES`,
  `ExtraStore`, `ExtraStoreView`); `lib/ui/storageManager.ts` groups `serial.`; words `lib/ui/i18n/serialFiles.ts` and
  `serialFilesStore.ts` (registered by `i18nRegister/serialFilesStore.ts`, imported by keptStore.ts).
  lib: `page/linkApply.ts` (`linkOf`, `sessionOfLink`, `LinkShown`), `page/keptLogs.ts` (`keptSize`, `clearKept`),
  `page/keptHook.ts` (`setKeptHook`, `keptHook`, `KeptHook`), `page/keptStore.ts` (`store`, `SERIAL_KEYS`), `logfile.ts` (`LogTimes`,
  `logKindOf`, `splitFields`, `LOG_EXTENSIONS`), `worker/fileSource.ts` (`FileSource`, `FILE_SLICE`); protocol
  `SourceSpec` `file`; `readingSettings.portKey` `file:`; `view/time.ts` NaN times blank. Tests
  `page/linkApply.test.ts`, `page/keptLogs.test.ts`, `logfile.test.ts`. Harness `ui-link.mjs` (area `link`),
  `ui-files.mjs` (area `files`).

## lib/serial/page/ — logic for the page steps (S5p) and shared parts

- `lib/serial/page/escapes.ts`: send-bar escapes, text ↔ bytes with the error's place, default send line end (D100).
- `lib/serial/page/keys.ts`: "Type in terminal" key → bytes (D101).
- `lib/serial/page/history.ts`: send history per port, walks, Ctrl+R search, kept form `serial.history` (D102).
- `lib/serial/page/macros.ts`: macros, F-keys, commands on connect, repeat schedule, kept form `serial.macros` (D103).
- `lib/serial/page/colorRules.ts`: colour rules, suggestions, themes, applied to a row's spans, kept form `serial.colours` (D104).
- `lib/serial/page/tiles.ts`: values-strip tiles, exact decimal and SI formatting, window and running statistics, sparkline, rate (D105).
- `lib/serial/page/loggerCheck.ts`: a logger spec from outside, checked and rebuilt (D106).
- `lib/serial/page/session.ts`: the session file `.serial.json`, its checked reader (D107).
- `lib/serial/page/link.ts`: settings in a link `#cfg=…` (D108).
- `lib/serial/page/undo.ts`: the undo history and the settings hub's plug (D109).
- `components/UI/ColorSwatchPicker.tsx` (5.1 kB) with `styles/ColorSwatchPicker.module.css` and `lib/ui/swatches.ts`: colour picker (swatches, custom hex, keys) for colour rules (S5b), tile and logger colours (S5c). (side task, D90)

## scripts/harness/serial/ — checks (S1)

- [package.json](../../scripts/harness/serial/package.json): `playwright-core` only (D34); `npm run check`, `npm run bench`.
- [check.mjs](../../scripts/harness/serial/check.mjs): compiles the devices and their tests, runs the tests with
  `node --test` (one row per device), the engine's tests (one row per module) and bench-lines.mjs (its rows), the
  loggers' tests (one row per part) and bench-loggers.mjs, bundles the devices, serves `page/` on 127.0.0.1:3050, runs the page and worker
  scenarios in headless Edge, prints one line per row; exit 1 on a FAIL. `--storage` and `--ports` run only those parts.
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
- [fakeSerial.js](../../scripts/harness/serial/fakeSerial.js) (24.5 kB): the fake `navigator.serial` for window and
  dedicated worker: `requestPort` (filters checked, page only), `getPorts`, `SerialPort` (`getInfo`, `connected`,
  `open` with Blink's option checks, `readable`/`writable`, chunks ≤ `bufferSize`, `setSignals`, `getSignals`,
  `close`, `forget`), `connect`/`disconnect` on port and `navigator.serial`, recoverable errors and `NetworkError`,
  overrun past `overrunBytes`. The window is the hub over `BroadcastChannel('__fakeSerial')`; control as
  `globalThis.__fakeSerial` (`unplug`, `replug`, `inject`, `grant`, `forget`, `choose`, `state`, `notes`, `devices`,
  and S4a's `received(slot)`/`clearReceived(slot)`: the device's receive times and sizes).
- [page/index.html](../../scripts/harness/serial/page/index.html), [page/tests.js](../../scripts/harness/serial/page/tests.js)
  (`serialTests`: `TextReader` with time limits, `labScenario(where, ctl, slot)`: open and read, write, signals,
  recoverable errors, unplug, replug), [page/page.js](../../scripts/harness/serial/page/page.js) (`runPage`: chooser,
  open checks, the lab scenario, `NetworkError` without unplug, all seven devices, the fire hose's 1 MB/s; `runWorker`),
  [page/serial-test-worker.js](../../scripts/harness/serial/page/serial-test-worker.js) (the worker: the page's
  grants, a port busy in the page, the lab scenario).
- [ports.mjs](../../scripts/harness/serial/ports.mjs) (S4a): `runPorts`, `PORTS` (the fake's seven slots);
  [page/ports.html](../../scripts/harness/serial/page/ports.html), [ports-page.js](../../scripts/harness/serial/page/ports-page.js)
  (the hub, `runPorts(scenario, args)`, `requestPort` for the worker's Reconnect) and
  [ports-worker.js](../../scripts/harness/serial/page/ports-worker.js) (17 kB; scenarios `main`, `save`, `reopen`:
  the S4a rows over port.ts and ports.ts in a dedicated worker).
- [storage.mjs](../../scripts/harness/serial/storage.mjs) (S3b): Edge started by path with a fresh profile over CDP
  (9351), [page/storage.html](../../scripts/harness/serial/page/storage.html),
  [storage-page.js](../../scripts/harness/serial/page/storage-page.js) and
  [storage-worker.js](../../scripts/harness/serial/page/storage-worker.js): the recovery row (B-RATE into the journal,
  every renderer killed, recover.ts checks both logs line by line) and the B-COPY rows (the real test folder picked by
  [win/folder-dialog.ps1](../../scripts/harness/serial/win/folder-dialog.ps1): Win32 `WM_SETTEXT`/`BM_CLICK`, UI
  Automation for "Allow"; an OPFS stand-in when the dialog cannot be driven). `node check.mjs --storage` runs only these.
