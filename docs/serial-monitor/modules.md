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
- [view/wrap.ts](../../lib/serial/view/wrap.ts) (7.6 kB): `RowMap` (visual rows over base rows), `LineCells`, `lineCells`, `rowsOf`, `colsFor`, `cellAt`, `partOf`, `UNKNOWN` (D310–D313); window.ts gains `reframe` (D311). Test: `view/wrap.test.ts`.
- settings.ts gains `ViewSettings.wrap`, `WrapMode`, `wrapsAt` (D310).

## lib/serial/logger/ — loggers (S3a) and storage (S3b)

Framework-free; S4 runs a `LoggerSet` per worker beside the line pipeline. API and what S3b/S4/S5c need:
[notes-S3a.md](notes-S3a.md) and [notes-S3b.md](notes-S3b.md); rules D39–D50. Since L0
([notes-L0.md](../log-hub/notes-L0.md)) only `preset.ts` and `testkit.ts` import from the rest of `lib/serial/`.

- Small files without imports (L0): `lineFlags.ts` (`CLEAR`, `NOTE`, `SENT`; store.ts re-exports them), `text.ts`
  (`escapeRegExp`, `NUMBER`, `JSON_NUMBER`), `source.ts` (types: `LineSource`, the lines a logger reads; `LineValues`), `root.ts`
  (`LogRoot`, `SERIAL_ROOT`: the OPFS folder, lock prefix, database and picker id, which never change).
- [rule.ts](../../lib/serial/logger/rule.ts) (2.6 kB): `PatternSpec`, `compilePattern`, `patternError`, `RuleStep`,
  `RuleSpec` (steps, sources), `Rule` (`test`, `takesSource`, `every`) (D39).
- [capture.ts](../../lib/serial/logger/capture.ts) (10.4 kB): `CaptureSpec` (regex or values), `ColumnSpec`,
  `createCapture` → `Capture` (`exec`, `columns`, `texts`, `nums`, `devTime`), `captureError`, `regexGroups`,
  `DeviceTimeRule` (deviceTime.ts; a source's `devtime` or `h`/`m`/`s` rule), `parseDeviceTime`, `readValues` (D26), `readValueSpans` (valueSpans.ts, off the first load: the same reading with positions, D729), `toNumber`,
  U2a: `createCaptures` (one capture as it is, several as `CaptureList`: columns in order, a shared name one column, `keep`), `capturesOf` (the old `capture` as a list of one), `capturesError`.
  V1a: the types `ValueMod`, `ColumnSpec.mods`/`read` (`NumberRead`), `ValuesCaptureSpec.mods`, and the hook
  `registerMods` (D521, D522, D532).
- [mods.ts](../../lib/serial/logger/mods.ts) (V1a, 5 kB): `modValue`, `readNumber`, `hasMods`, `withMods`
  (`ModCapture`); registers itself with capture.ts when loaded (worker/core.ts imports it, D532).
  [modsCheck.ts](../../lib/serial/logger/modsCheck.ts) (2.5 kB): `cleanMod`, `cleanMods`, `MAX_MODS`, `MAX_WORDS`,
  `MAX_PLACES`. Test `mods.test.ts`.
- V1a, captures built of steps (D520–D531; semantics and API in [notes-V1a.md](notes-V1a.md)):
  [steps.ts](../../lib/serial/logger/steps.ts) (17 kB): the model (`Step`, `StepCapture`, `ReadStep`, `Separator`),
  shared helpers (`variants`, `litAt`, `findLit`, `readPattern`, `partsOf`, `firstFinds`, `NUMBER_TOKEN`),
  `checkSteps`, `checkMods` (with a word key for why), `nameProblem`, the limits, words (`stepWords`, `stepText`, `stepsWords`, `modWords`);
  [stepsCompile.ts](../../lib/serial/logger/stepsCompile.ts) (14 kB): `compilePattern`, `compileSteps` → a
  `RegexCaptureSpec`; [stepsRun.ts](../../lib/serial/logger/stepsRun.ts) (6 kB): `runSteps` → `StepRun` (value, span,
  each step's part); test `steps.test.ts` (known lines, compiled regex = runSteps on 4000 generated lines per step
  kind, checks, words).
- V1b ([notes-V1b.md](notes-V1b.md), D540–D557): [template.ts](../../lib/serial/logger/template.ts) (3 kB):
  `parseTemplate`, `writeTemplate`, `templateNames`, `escapeTemplate`, `renameInTemplate`, `TEMPLATE_FIELDS`; logger.ts
  gains `LoggerSpec.template` (a text row from a template, D542) and `when: 'all'` (D543); capture.ts the types
  `ValuesCaptureSpec.as`/`units`, applied by mods.ts (D545). Test `template.test.ts`.
- [throttle.ts](../../lib/serial/logger/throttle.ts) (3.5 kB): `ThrottleSpec` (every, onChange, nth), `Throttle`
  (`pass`, `reset`, `held`), `throttleActive` (D41).
- [gate.ts](../../lib/serial/logger/gate.ts) (3.9 kB): `StartSpec`, `StopSpec`, `Gate` (`arm`, `startLine`, `begin`,
  `stopLine`, `recorded`, `startDue`, `stopDue`), `GO_ON`/`WITH_LINE`/`NOT_LINE` (D42).
- [format.ts](../../lib/serial/logger/format.ts) (5.3 kB): `LogFormat`, `TimeKind`, `TimeZone`, `LOCAL_ZONE`,
  `fixedZone`, `ClockPair`, `TimeWriter` (D9, a cached second), `isoLocal`, `localFields`, `CsvWriter` (quoting, the
  formula guard), `jsonValue`, `clockLine`, `EXTENSION`, `EOL` (D40).
- [pcclock.ts](../../lib/serial/logger/pcclock.ts) (shared with the bench): `PcClock` (`wall`, `stampOf`, `restart`) turns a
  line's stamp into the time written, following the PC's clock without jumps (at most 0.5 ms/s); `readPair`, `readTick`
  (the pair as the millisecond turns). Gate and rotation move their due times with `retime`. Tests `pcclock.test.ts`, `drift.test.ts`.
- [rotate.ts](../../lib/serial/logger/rotate.ts) (3.3 kB): `RotateSpec`, `Rotation` (`plan`, `full`, `dueStamp`),
  `fileName`, `safeName`, `nextLocalMidnight` (D10, D43).
- [sink.ts](../../lib/serial/logger/sink.ts) (2.7 kB): `LogFile`, `LogSink`, `CloseReason`, `MemorySink` (D44). `CloseReason` adds `move` (U2a).
- [suggest.ts](../../lib/serial/logger/suggest.ts) (13 kB): `suggestRule(line, start, end)` → `RuleSuggestion`,
  `suggestValues(lines)` → `ValuesSuggestion` (D26, D46). V1a: `suggestSteps(line, start, end)` → `StepsSuggestion`
  (D527).
- [logger.ts](../../lib/serial/logger/logger.ts) (23 kB): `LoggerSpec`, `LoggerSet` (`add`, `remove`, `lines`, `bytes`, S5c2: `LoggerSpec.history`, `HISTORY_SLICE`, `Logger.backlog` (D152); test `history.test.ts`. S6a: `HISTORY_SHARE` (D265: a slice ends early at half the batch limit, without a pause); `Logger.process` returns the lines it went through. D720 (BL617): the batch check holds at the second limit passed in a row or when the share check agrees (`Logger.strike`, `SHARE_WINDOW`; test `slow.test.ts`). `fromPreset` lives in [preset.ts](../../lib/serial/logger/preset.ts) since S6e (D330), re-exported.
  `tick`, `nextDue`, `deviceTime`, `stopAll`), `Logger` (`arm`, `startNow`, `stopNow`, `resume`, `hold`, `state`,
  `pause`, counters, `valueTexts`/`valueNums`/`valueTime`, `columnNames`), `LineBatch`, `PauseReason`, `fromPreset`
  (D6, D45). U2a: `LoggerSpec.captures`, `keepLast`, `LegacyLoggerSpec`; `LoggerSet.remove(lg, reason)`; tests `captures.test.ts`.
- [testkit.ts](../../lib/serial/logger/testkit.ts) (3.8 kB): for tests: `Rig` (store, splitter, LoggerSet, MemorySink,
  settable clock; `line`, `push`, `feed`; the CPU clock of the time checks stands still unless a test gives one, T2).
  `testbase.ts`: `euZone` (EU daylight-saving rules), `BASE`, `csvRows`, for tests that need no `Rig`.
- [files.ts](../../lib/serial/logger/files.ts) (3.3 kB): `SyncHandle`, `WritableLike`, `FileLike`, `DirLike` (the File
  System API's parts the storage uses, so tests run on fakefs.ts), `asDir`, `openRoot(root)`, `serialRoot()` (OPFS `serial/`), `taken`,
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
  browser, saved; size and kept bytes), `recoverable`, `heldSessions(prefix)` (Web Locks), `readManifest`, `saveManifest`,
  `logFile`, `settle` (done, keep, discard), `prune`, `sessionDirs` (D50).
- [fakefs.ts](../../lib/serial/logger/fakefs.ts) (8 kB): for tests: `MemDir`/`MemFile` (OPFS-like locks, swap-file
  writables, `crash()`), `FakeTime`, and the storage tests' `rig`, `logFile`, `lines`, `settle`.
- `oldData.test.ts` with `oldDataFixture.ts` (never regenerated): logs written by released code are found, settled and
  pruned byte for byte as then. `root.test.ts`: the names, and a second root's locks.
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
  sent lines, size rotation, the share check, watches, device time, presets, tick),
  [logger.timing.test.ts](../../lib/serial/logger/logger.timing.test.ts) (the day's feed within 5 s, the stalling regex
  on the real clock). **Time limits live in `*.timing.test.ts`**, run by `npm run test:timing` on a quiet PC and never
  by `npm test` or CI (T2, [docs/testing/notes-T2.md](../testing/notes-T2.md)): also `page/colorRules.timing.test.ts`
  (60 rows a frame under 1 ms), `worker/core.timing.test.ts` (a signal change within 500 ms, the fire hose's rate and
  batch time, a stall within 2 s) and `worker/trial.timing.test.ts` (a runaway stopped within 1 s).

## lib/serial/ — the port layer (S4a)

Runs in the worker or, as the fallback, on the page; Web Serial is typed locally (`SerialPortLike`), so stand-ins work.
How to use it: [notes-S4a.md](notes-S4a.md); rules D16, D17, D24, D25, D27, D29, D51–D59.

- [port.ts](../../lib/serial/port.ts) (21 kB): `SerialLink` (`SerialLink.open(port, LinkOptions, host, confirmTouch)`,
  `state`, `port`, `ids`, `settings`, `counters`, `out`, `inputs`, `send(bytes, pacing?)`, `queued`, `clearQueue`,
  `setSignals`, `sendBreak`, `choose(i)`, `rescan`, `resume`, `retune` (D726: other settings while it waits), `close`); `LinkOptions` (settings, `dtr`/`rts`, pacing,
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

- [protocol.ts](../../lib/serial/worker/protocol.ts) (12 kB): `Command`, `WorkerEvent`, `Batch`, `SourceBatch`, `Rows`, `SourceSpec`, `SourceCounters`, `LoggerInfo`, `ValueInfo`, `StorageEvent`, `QueryUpdate`, `WorkerStats`, `ReopenKind`, `WORKER_MARKER`, `TAIL_ROWS`, `FRAME_MS` (D60–D63). U2a: `logger` remove takes `reason: 'move'`; test `move.test.ts`.
- [pause.ts](../../lib/serial/worker/pause.ts) (3 kB): `PauseGate` (`pause`, `resume`, `take`, `since`, `dropped`, `busy`), `SKIP_MAX` (U4a, D440, D441); test `pause.test.ts`. U4a also: protocol `pause` command and event, `SourceCounters.paused`/`dropped`; core `pause()` and the gate before `chunk()`'s hot path; client `pause(id, on, note)` (paused again after a restart).
- [core.ts](../../lib/serial/worker/core.ts) (25 kB): `SerialCore` (`handle`; sources, LoggerSet, journal, disk copy, batches with backpressure, stats); marks a source dirty after `signals` and during and after `break` (D124, D137, `touchKept`).
- [sources.ts](../../lib/serial/worker/sources.ts) (9 kB): `DeviceSource`, `PortSource` (over S4a's PortManager; `retune`, D726), `Source`, `SourceHost`.
- [rows.ts](../../lib/serial/worker/rows.ts) (6 kB): `packRows`, `appendRows`, `mergeRows`, `emptyRows`, `rowsMemory`.
- [queries.ts](../../lib/serial/worker/queries.ts) (5 kB): `Queries` (find and filter in slices, list deltas, `nearest`).
- [serial.worker.ts](../../lib/serial/worker/serial.worker.ts) (1 kB): the worker entry (holds `__SERIAL_WORKER__`).
- [spawn.ts](../../lib/serial/worker/spawn.ts) (1 kB): `openSerialClient`, `spawnSerialWorker`, `loadPageCore` (import.meta; never in the harness bundle).
- [../client.ts](../../lib/serial/client.ts) (21 kB): `SerialClient`, `QueryHandle`, `WorkerLike`, `ClientOptions` (D45 watchdog, D64).
- [../mirror.ts](../../lib/serial/mirror.ts) (13 kB): `SourceMirror` (RowSource), `ValueTrack` (D728: `last`, `lastTimes`, each column's newest text that was not empty; page/newerText.ts, with the Captures rows, picks the newest among tracks).
- Tests: [core.test.ts](../../lib/serial/worker/core.test.ts), [rows.test.ts](../../lib/serial/worker/rows.test.ts).
- Harness: [check-worker.mjs](../../scripts/harness/serial/check-worker.mjs) (port 3052; `--seconds`, `--long`, `--only`) and [page/worker-check.js](../../scripts/harness/serial/page/worker-check.js); `node check.mjs --worker`. logger.ts gained the pause reason `restart` and times only the rule in D45's checks (D67).
- S4c additions: `repeats.ts` (`Repeats`, `RepeatSchedule` moved here and re-exported by page/macros.ts, `RepeatInfo`, `checkRepeat`; D110), `trial.ts` + `trial.worker.ts` (`trialRegExp`, `runTrial`, `serveTrial`; D113), `trialClient.ts` (`RegexTrial`, `TrialResult`); spawn.ts `spawnTrialWorker`, `regexTrial`, `trialRegex`. Tests repeats.test.ts, trial.test.ts; harness check-s4c.mjs (port 3053, `--only`), page/s4c-check.js, `node check.mjs --s4c`.

## The page

In [modules-page.md](modules-page.md): the route, the shell, every component and hook of `components/Serial/`, the styles and the words, step by step (S5a1–S5d4).

## lib/serial/page/ — logic for the page steps (S5p) and shared parts

- `lib/serial/page/escapes.ts`: send-bar escapes, text ↔ bytes with the error's place, default send line end (D100).
- `lib/serial/page/keys.ts`: "Type in terminal" key → bytes (D101).
- `lib/serial/page/history.ts`: send history per port, walks, Ctrl+R search, kept form `serial.history` (D102).
- `lib/serial/page/macros.ts`: macros, F-keys, commands on connect, repeat schedule, kept form `serial.macros` (D103).
- `lib/serial/page/colorRules.ts`: colour rules, suggestions, themes, applied to a row's spans, kept form `serial.colours` (D104); a slow rule is turned off by D721, tells it (`onPause`) and searches again on `resume(id)` (D727).
- `lib/serial/page/tiles.ts`: values-strip tiles, exact decimal and SI formatting, window and running statistics, sparkline, rate (D105). U2a: `tilesForCapture` takes the captures list.
- `lib/serial/page/loggerCheck.ts`: a logger spec from outside, checked and rebuilt (D106). U2a: `captures` (`MAX_CAPTURES` 16) or the old `capture`, `keepLast`. V1a: unchanged; a spec's `read` and `mods` are dropped (D532).
- `lib/serial/page/explain.ts` (V1a, D528): `explainRegex(source)` → `ExplainPiece[]` (on lib/regex/parser.ts), `pieceText`; loaded on first use with its words (`lib/ui/i18n/serialCapture.ts` + Nb, registered by `lib/ui/i18nRegister/serialCapture.ts`); test `explain.test.ts` (F5's pieces, both languages, step words).
- V1b, the captures list and its model (D540–D557, API in [notes-V1b.md](notes-V1b.md); not on the first load):
  `lib/serial/page/captureList.ts` (types `ListCapture`, `ModelParts`, `valuesOf`, `regexColumns`, `watchName`,
  `tileSourceOf`, `usedBy`, `narrowerLoggers`: the loggers whose steps a tile does not follow, D730); `captureCheck.ts` (`checkListCapture`, `checkCaptureList`, `readCaptures`/`writeCaptures`,
  `uniqueValueName`, `renameValue`); `capturePlan.ts` (`planCaptures` → loggers' inline captures and a hidden watch
  per port, `plannedSpec`, `pickCaptures`); `captureMigrate.ts` (`migrate`: old loggers and tiles to the list, values
  and port tiles, D506; `withLines`: an old watch's steps into its regex captures, D722, else kept as the capture's `lines`, D731); `loggerValues.ts` (`checkLoggerValues`, `readLoggerEntries`/`writeLoggerEntries`);
  `portTiles.ts` (`checkPortTile`, `checkAnyTiles`, `portTile`, `moveTile`, `tileWaitsFor`). Types: tiles.ts
  `PortTileSpec`, `StripTileSpec`, `TileLook`; loggers.ts `LoggerEntry.values`/`headers`. Tests
  `captureModel.test.ts`, `captureMigrate.test.ts` (old forms write the same bytes).
- V2a, the page on the model (D560–D569, notes-V2a.md): `lib/serial/page/model.ts` (the model part, loaded on first
  use by components/Serial/modelLoad.ts: `CODECS` and `keptParts` for the hub's `adopt`, `imported` (migrate),
  `plan` (the watches per port and capture, `feeds`), `commitParts` (one undo entry over several parts),
  `exampleParts`, `newTile`, `withValue`, `offers`/`offerParts`, `logValueDraft`, `joinDraft`/`draftSpec`/`savedParts`,
  `togglePin`, `loggerOfTile`, and re-exports of loggers.ts' helpers); `examplesSeen.ts` (`serial.examplesSeen`, on
  the first load, apart from exampleSeed.ts); `tilesCodec.ts` reads either form (`readAnyTiles`) and keeps port tiles;
  `values.ts` keeps only `activeLoggers` (watches left out) and `moved`; capturePlan.ts `planCaptures` makes a watch per
  port and capture (`watchId(port, capture)`, `watchName(port, capture)`, `CapturePlan.feeds`); captureList.ts
  `tileSourceOf(tile, list)`; tiles.ts `tileColumn`, `WATCH_PREFIX`, `isWatchName`; settings.ts the part `captures`
  and `SettingsHub.adopt`/`read` (loggers and tiles no longer read at construction); session.ts `Session.captures`,
  `SessionLogger.values`/`headers`; link.ts `LinkSetup.captures`/`picks` (key `k`); sessionApply.ts `planOpen`
  migrates. Tests `values.test.ts` (rewritten for the model), `captureModel.test.ts` (the watches),
  `captureMigrate.test.ts` (sessions and links through planOpen).
- V2b, the Captures section (D570–D576, notes-V2b.md): exampleSeed.ts `exampleModel` (the examples' values as the
  presets' step captures, D572; model.ts `exampleParts` uses it), model.ts `deleteCapture` (D574), layoutExtras.ts
  `FoldPart` `captures`. Test `exampleModel.test.ts` (each example's files byte for byte as through its rules, the GPS
  without a fix, shared and renamed values, the delete). The page's parts are in modules-page.md.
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
- S6b: perf.mjs (D337), ui-perf.mjs (D336, area perf), soak.mjs (D338, D345), background.mjs (D339), pico.mjs (D344); lib.mjs `saveResults`/`RESULTS_DIR` and `installFakeSerial`'s `sentLog`; fakeSerial.js `sentLog` with `control.sent(slot)` (D340) and the slot option `clockScale`; ui-lib.mjs `openArea`'s `fake` option; package.json scripts perf, soak, background, pico.

## The capture builder's logic (V3a)

- `lib/serial/page/captureBuild.ts` (loaded with the builder; imports mods.ts so previews run modifiers): the step kinds
  that fit at a place (`orderOk`, `kindsAt`, `addable`, D520's order), `newStep`, `moveStep`, `problemStep`;
  `spanFinder` (a pairs capture's spans by the engine's reading, D729), `suggestedCapture` (Capture this value, D581), `exampleCapture` (an example with free names, D588), `toRegex`
  (Edit, D583), `regexWithColumns`; `engineSpec` (through capturePlan's `pickCaptures`) and `lineRunner` (values as the
  worker gives them), `spanRegex` / `spansOn` / `markerOf` (value spans, the terminal's marker, D582); `applyCapture`
  (D580, D587: checked, names free, renames carried by `renameValue`). Tests: `captureBuild.test.ts`.
- `lib/serial/page/layoutExtras.ts`: `RightTab` `capture` after `tile` (D584).

## The logger's row (V4)

- `lib/serial/page/loggerRow.ts` (loaded with the logger editor; `pickValues` also through model.ts): `pickValues`
  (a tick with its row, headers and "on change"), `rowValues` (the values in the engine's capture order), `rowColumns`
  (the logger's columns or the engine's default), `withColumns`, `moveColumn`, `columnChoices`, `FIELD_HEADER`,
  `columnHeader`, `withHeader`, `sharedHeaders`; `templateChip`, `insertAtCaret`, `seedTemplate`, `templateChoices`,
  `unknownNames`, `withTemplate`; `WhenKind`, `WhenChoice`, `WHEN_TIMED`, `WHEN_SECONDS`, `whenOf`, `whenChoices`,
  `withWhen`, `whenKind` (D600–D606). Test: `loggerRow.test.ts` (also the preview against a separate engine run).
- `lib/serial/page/loggerPreview.ts` (V4, D605): loads mods.ts; `LoggerPreview.head` is the file's lines before its
  first row and its newest rows, `skipped` the rows left out between.

## The capture examples (V5a)

- `lib/serial/page/captureExamples.ts`: the builder's eleven examples (R26, D620–D622): `CAPTURE_EXAMPLES`
  (`{ id, sample, capture, values }`), `ExampleId`, `ExampleCapture`, `ExampleValue`, `CaptureExample`,
  `exampleTitleKey(id)`, `exampleIdeaKey(id)`; types only imported; loaded with the builder. Test:
  `captureExamples.test.ts`.
- `lib/serial/devices/index.ts`: `LoggerPreset.captures` (V5a, D623): the rule's values as step captures without ids.
  Test: `lib/serial/devices/stepCaptures.test.ts` (same values as the rule on the devices' own lines, D624).
- `lib/ui/i18n/serialCapture.ts` / `serialCaptureNb.ts`: `serialCapture.ex.<id>` and `serialCapture.ex.<id>.idea`.

## The Guide's figures (V6a)

- `lib/serial/page/guideFigures.ts` (V6a): what the Guide's F2–F5 show, run by the engine (`figureSteps`,
  `figureUses`, `figureLatest`, `figureRegex`, `LAB_LINE`, `LAB_CAPTURE`); `guideFigures.test.ts`. Loaded with the
  Guide's part only.
