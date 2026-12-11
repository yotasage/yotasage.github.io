# Log hub: research, the serial monitor's logging engine and its move (D2, D3, D4, D10–D13)

| | |
| --- | --- |
| Written by | Research agent (Claude), read only; no code changed, no build, test, browser or background process run |
| Date | 2026-12-11 |
| Scope | Map of the serial monitor's logging engine, its serial-specific parts, and a proposal for the move |
| Read | [plan.md](plan.md); `docs/serial-monitor/modules.md` (logger, port layer, worker, harness parts), `architecture.md` §3, §6; `lib/serial/logger/*` (all modules, `logger.ts`, `journal.ts`, `sink.ts`, `files.ts`, `rule.ts` in full or nearly); `worker/core.ts`, `protocol.ts`, `sources.ts`; `client.ts` (grep); heads of the `lib/serial/page/` logger, log and storage modules; `components/Serial/` imports and `lo.*` use; harness `lib.mjs`, `check.mjs`, `check-bjs.mjs`; `scripts/run-unit-tests.mjs` |
| Not read | Decision logs, step notes, most bodies of `copy.ts`, `recover.ts`, `capture.ts`, `steps*.ts`, `suggest.ts`, `useLoggers.ts`, the components, i18n files and tests. Nothing measured |

Labels: **Code** (file:line), **Docs** (document, section), **Unsure**. Sizes in kB.

## 1. Summary

- The engine is nearly free of serial code already. Everything under `lib/serial/logger/` imports only `../store` (the
  `LineStore` and three flag constants), `../find` (`escapeRegExp`) and `../devices` (a preset and two test helpers).
  **Code**: `logger.ts:9`, `rule.ts:6`, `suggest.ts:10`, `preset.ts:5`, `testkit.ts:5-7`, `fakefs.ts:7`. That is the seam.
- The storage half (journal, disk copy, recovery, download, rotation, formats) is generic as it stands. Its only
  serial words are the OPFS root name `serial`, the Web Lock prefix `serial-journal:`, the IndexedDB name of the
  picked folder and the picker id. **Code**: `files.ts:43`, `journal.ts:62`, `page/folder.ts:7-12`.
- To split: `logger.ts` (28.7 kB) and the logging half of `worker/core.ts` (33.1 kB; about 8 kB is logging, **Unsure**).
- The editor is tied to the serial monitor by one hook, `useLoggers` (31.4 kB), through about 30 `lo.*` members (section 4).

## 2. Inventory (answers question 1)

### 2a. Generic logging (moves as it is, after the three small seam changes of step L0)

| Module | kB | What it does | Deps |
| --- | --- | --- | --- |
| `sink.ts` | 2.8 | The write contract: `open`, `write`, `close`; an in-memory sink for tests and the editor preview | `format` (types) |
| `format.ts` | 5.3 | Time kinds, CSV quoting and formula guard, JSON values, the clock-pair line, extensions and line ends | `capture` (`NUMBER`, `JSON_NUMBER`, regexes only; **seam**: move them to a tiny module) |
| `rotate.ts` | 3.3 | Size, interval and midnight rotation; D10 file names | `format` |
| `throttle.ts` | 3.5 | At most one record per interval, only on change, every nth | `capture` (type `Capture` only) |
| `gate.ts` | 3.9 | Start and stop by hand, clock time, time, N lines or a matching line | `rule` (`compilePattern`) |
| `files.ts` | 3.3 | The File System API's parts as small interfaces (so tests run on `fakefs`); OPFS root helper | none. **Serial word**: `ROOT_NAME = 'serial'` (`files.ts:43`) |
| `journal.ts` | 18.7 | The `LogSink` writing OPFS files through sync handles; two manifest slots; a Web Lock per session | `format`, `sink`, `files`. **Serial word**: lock prefix (`journal.ts:62`) |
| `copy.ts` | 10.3 | Disk copy: a part file every interval into a picked folder, joined at stop | `format`, `files`, `journal` |
| `recover.ts` | 6.9 | Finds interrupted, unsaved, kept and saved logs from manifests; `settle`, `prune` | `download`, `files`, `journal` |
| `download.ts` | 3.0 | Cuts a journal file at its last whole record, offers a download | `format`, `files`, `journal` |
| `template.ts` | 3.4 | A text row from `{name}` parts | none. `TEMPLATE_FIELDS` names `port` (`template.ts:13`) |
| `fakefs.ts`, `testkit.ts` | 7.8, 3.8 | Test rigs; `fakefs` imports `../devices/fireHose` (`:7`), `testkit`'s `Rig` uses `LineSplitter`, `LineStore`, `SimResult` (`:5-10`) | serial (tests only) |

### 2b. Serial-specific (stays in `lib/serial/`)

| Module | kB | Why |
| --- | --- | --- |
| `preset.ts` | 0.9 | Turns a simulated device's `LoggerPreset` into a spec (`preset.ts:5`) |
| `../store.ts`, `lines.ts`, `ansi.ts`, `decode.ts` | 14.5, 17, 12.5, 6 | Bytes to lines and the line store; the logger sees only the store's 8 members |
| `worker/sources.ts`, `port.ts`, `ports.ts` | 8.8, 21, 6 | Devices and Web Serial ports. **Not** the place a Log hub feed plugs in (section 7) |

### 2c. Text-line layer (generic over any text source, but not needed by a value source)

These read a line of text. A bench reading is not a line, so they are optional for the bench; the Log hub needs
them only if it logs serial lines with captures (question 4).

| Module | kB | What it does | Deps |
| --- | --- | --- | --- |
| `rule.ts` | 2.6 | Include/exclude steps over a line; the source filter | `../find` (`escapeRegExp`; **seam**) |
| `capture.ts` | 17.4 | Regex and "values" captures to typed columns, device time, `Capture` (`texts`, `nums`, `columns`) | none |
| `mods.ts`, `modsCheck.ts` | 6.1, 2.4 | Value modifiers; register themselves into `capture.ts` (`registerMods`) | `capture` |
| `steps.ts`, `stepsCompile.ts`, `stepsRun.ts` | 17.0, 13.9, 6.2 | Captures built of steps (the builder's model and its compiler to one regex) | `capture`, `modsCheck` |
| `suggest.ts` | 13.3 | "Log this value": rule and capture suggestions from a line | `../find`, `capture`, `steps`, `stepsRun` |

Proposal: `rule`, `capture`, `mods`, `modsCheck` move with the engine (the `Logger` constructor needs them,
`logger.ts:10,16`). `steps*` and `suggest` stay in `lib/serial/logger/` until a second tool's builder needs them.

### 2d. Mixed (needs splitting)

| Module | kB | Seam |
| --- | --- | --- |
| `logger.ts` | 28.7 | `Logger` has two jobs in one class. (1) **Lifecycle**: state machine, gate, rotation, file open/close, flush, pause, counters (`logger.ts:242-404`) and `LoggerSet`'s timing checks (`run`, `share`, `tick`, `nextDue`; `:699-768`). (2) **Line to row**: `process`, `take`, `row`, `fill`, `chunk` (`:410-594`). The row writer already takes everything from a `Capture`-shaped object (`texts`, `nums`, `columns`) and the line `text` (`:509-555`), so a value source only needs a second way to fill those. Input: `LineBatch` (`:94-102`) and, for raw loggers, bytes (`:581`, `:747`) |
| `worker/core.ts` | 33.1 | Logging is about 11 fields (`set`, `loggers`, `dests`, `journal`, `copy`, `logTimer`, …; `core.ts:91-118`), the journal start in `init` (`:171-181`), `armLoggers`, `loggerOp`, `loggerDest`, `entryOp`, `storageEvent`, `folder`, part of `dispose` (`:594-712`) and `loggerInfos`/`values` (`:854-874`). Source handling (open, close, send, break, repeats, queries, pause, rows) does not touch them except through `this.set.bytes`, `this.set.lines`, `this.set.deviceTime` and `armLoggers()` (`:530`, `:558-560`) |
| `worker/protocol.ts` | 14.7 | The logger part: commands `logger`, `loggerDest`, `folder`, `folderResume`, `dest`, `entry`, `init.journal/dest` (`protocol.ts:235-290`); events `loggers`, `values`, `storage` in `Batch` (`:171-199`, `:223-225`), `ready.session/storage` (`:299`). Types `LoggerInfo`, `ValueInfo`, `StorageEvent` |
| `client.ts` | 25.6 | Logger calls (`addLogger`, `loggerDest`, `entryDone`, `logger()`), the folder handle, and the replay of loggers, dests and folder after a restart (`client.ts:121-129`, `:363-393`, `:548-576`) |
| `page/loggers.ts` etc. | 14.6 + | `LoggerEntry` carries a serial `port` key (D130) and `portName` (`loggers.ts:28-40`); the rest (spec checks, plan, undo) is generic |

## 3. Data model at the seam (answers question 2)

### What a logger consumes today

- **Lines**: a `LineBatch` over the `LineStore`: the decoded text of each line, its time (the line clock, ms), its
  flags (`SENT`, `NOTE`, `CLEAR`) and, on the store, a device time. **Code**: `logger.ts:94-102`, `:654-693`. The
  `LineStore` members used are `first`, `end`, `text`, `textRange`, `time`, `flags`, `setDeviceTime`, `deviceTime`
  (`logger.ts:476,577,655-689,719`). Three flag constants come from `store.ts` (`logger.ts:9`).
- **Raw bytes** (raw format only), as the port gave them, with the same stamp. **Code**: `logger.ts:581-594`, `:747`.
- **Captured values** are made inside the logger from the line text (`cap.exec(text)` fills `texts`/`nums`;
  `logger.ts:472-486`). They are not an input; the logger does not receive timestamped numbers.
- **Time**: the line clock `stamp` is `performance.timeOrigin + performance.now()` (`logger.ts:611`, and `stamp()` in
  `port.ts`, **Docs**: modules.md D8); each file carries a clock pair (`stamp`, `wall`) at its top
  (`logger.ts:340-364`). **Unsure**: whether two tabs' stamps agree closely enough for one time axis (D10); measure it there.

### The logger spec

- `LoggerSpec` (`logger.ts:21-72`): `name`, `format` (`raw|text|csv|json`), `rule`, `captures`, `keepLast`, `columns`,
  `template`, `when`, `throttle`, `start`, `stop`, `rotate`, `time`, `sent`, `clockLine`, `delimiter`, `guard`, `save`,
  `history`. Plain JSON, no functions. Serial-only fields: `raw` format, `sent`, `history` (the store's old lines),
  `rule.sources` (a serial source id). The rest serves any source.
- The page keeps it as `LoggerEntry` in `localStorage` key `serial.loggers` (`loggers.ts:14`, `writeLoggers` at
  `:100`): `{ v: 1, list: [{ id, port, portName, spec, on, colour, dest }] }`, plus `values`/`headers` from the
  V1b list (`serial.captures`, `captureList.ts:15`). `port` is D130's source key (`device:lab-board`,
  `usb:2e8a-000a`); `planLoggers` adds the current source id to `rule.sources` (`loggers.ts:1-7`, `:81`).
  Session files (`.serial.json`) and links (`#cfg=`) carry the same entries (**Code**: `session.ts:1-6`, `link.ts:1-8`).

### OPFS layout, as it is written now

**Code** (`journal.ts:59-66,134-137,245`, `recover.ts:13-30`, `files.ts:43`); `architecture.md` §3 ("`serial/manifest.json`") is out of date.

```
OPFS/serial/                         ROOT_NAME
  s-<base36 wall>-<6 random>/        one folder per worker session (newSessionName)
    manifest-0.json  manifest-1.json two slots, higher `seq` that parses wins; Manifest { v: 1, session, seq, started, written, entries[] }
    j000001 j000002 ...              one journal file per logger file (JournalEntry.id), plus one spare
Web Lock  serial-journal:<session>   held while the session lives (recovery leaves held sessions alone)
IndexedDB yotasage_serial_v1 / handles / folder    the picked folder (page/folder.ts:7-12); picker id serial-logs
Disk copy <picked>/<logger>-<YYYY-MM-DD>-<HHmmss>.parts/000001.<ext>, joined to <name>.<ext> at stop (copy.ts:58-59)
```

`JournalEntry` (`journal.ts:17-47`: name, logger, format, clock pair, state, bytes, records, dest, copy progress, error) has nothing serial-specific, so a shared journal writes the same manifest v1 for other tools.

### Worker protocol messages that touch loggers

**Code** (`protocol.ts`): to the worker `init {journal, dest}`, `logger add {key, spec, held?, dest?}`,
`logger {arm|start|stop|resume|remove, reason?: 'move'}`, `loggerDest`, `folder {handle}`, `folderResume`, `dest`,
`entry {done|forget, id, target?}`, `dispose`; from it `ready {session, storage}`, and in each `batch`: `loggers:
LoggerInfo[]`, `values: ValueInfo[]`, `storage: StorageEvent[]`. Plus a side channel: `openRead.ts`, a
`MessageChannel` through which the page reads a file still being written, because the journal's sync handle locks it
(**Code**: `openRead.ts:1-8`). The rest of the protocol is sources, lines and queries.

### What a generic record must cover

| Need | Serial line (today) | Bench reading (planned) | Log hub (fed tab to tab) |
| --- | --- | --- | --- |
| Time | line stamp (ms, line clock) | the poll's stamp (ms) | the feeder's stamp, kept |
| Source id | port source | instrument id | `<tool>:<source>` |
| Text | the line | optional rendering, `T1 = 23.4 °C` | the line, if the source sends lines |
| Values | made by captures from the text | already numbers with names and units | numbers with names and units, or none |
| Flags, device time | sent, note, clear; from a capture | none | none |

Proposed type (engine-side, structured-clone safe): a `ValueFrame` is `{ source, columns: {name, unit}[],
t: Float64Array, nums: Float64Array (rows x columns), texts?: string[] }` per batch. The engine then needs one second
entry point, `LoggerSet.values(frame)`, that fills the same `Capture`-shaped fields and goes through the existing
throttle, gate (time and count kinds), rotation and `row()`. It is small because `row()` reads only `cap.texts`,
`cap.nums`, `cap.columns` and `text` (**Code**: `logger.ts:509-555`). A text row uses the template or a rendering made
by the adapter; patterns run on that rendering.
**Unsure**: the HMC8012's 200 readings/s (**Docs**: bench/plan.md) is probably within the engine's rate (`bench-loggers.mjs`), not measured for value frames.

## 4. UI at the seam (answers question 3)

| Component (kB) | Props from the serial page | Serial-specific | Serves bench and hub |
| --- | --- | --- | --- |
| `LoggerEditor.tsx` (24.3) | `t`, `lo: Loggers`, `open`, `pin`, `captures`, `openCapture`; reads 16 `lo.*` members (**Code**: grep) | Port choice (`portChoices`, `PortSelect`, `DEVICE_IDS` from `SerialToolbar`, `LoggerEditor.tsx:10-19`); Values section and "New capture…" (captures list); raw format | Name, format, time, rule steps, start/stop, rotation, columns, row, colour, "Saves to", preview |
| `LoggerCaptures.tsx` (17.3) | pure props (`spec`, `set`, `preview`, `e`, `captures`) | `CapturesSection`, `ValuesSection` (regex, steps, the list) | `Section`, `Field`, `MarkedRow`, `whereText` (editor chrome) |
| `LoggerRow.tsx` (13.7) | pure props (`e`, `names`, `setEntry`) | none beyond the name `port` in columns | the whole "Values and row" (columns as chips, template, "when a row is written") |
| `LogsFolder.tsx` (7.0) | `lo` (9 members) | none | folder choice, reconnect, remove question |
| `LoggersPanel.tsx` (12.3) | `lo` (about 15 members) | `RecordTools`, `isFile`, `portLabel` | the list, state text, counts |
| `LogsView.tsx` (14.1), `LogDetails.tsx` (5.7) | `lo`, `rd` | The reader tabs (`LogTabs`, `logViewer`, `Terminal`: a saved log opened as a serial source) | The tree by day, logger, file; sizes; file actions |
| `useLoggers.ts` (31.4) | `LoggersDeps`: hub, settings, undo, `SerialClient`, sources, mirrors | All of it (draft, plan, preview in the trial worker over a `SourceMirror`) | The idea: a host gives the editor its state |

Other facts. **Code**: the harness reaches the hook through `window.__serialLoggers` (`useLoggers.ts:577-592`), used
by 17 scripts (grep). The editor's data-testids start `serial-le-`, `serial-lp-`, `serial-folder-`; about 128 are in
these files, and the harness scripts mention the `serial-le-`, `serial-lp-` and `serial-folder` ones on 157 lines (grep counts).

**Words** (**Code**): keys `serialLoggers.*` (166 uses), `serialLogs.*` (25), reader `serialLogView.*` (40); files `serialLoggerEd.ts` 10.5 kB, `serialLoggers.ts` 3.9, `serialLogs.ts` 4.4 (EN), each with a `*Nb.ts`, registered through `lib/ui/i18nRegister/`. About 52 of the 160 editor keys mention "port" or "line" (loose grep). **CSS**: `SerialLoggers.module.css` (13.0 kB), `SerialLogs` (2.1), `SerialPorts` (10.3, shared bits such as `.bad`), `SerialCapture` (9.0); `PlotterInspector` (the shared studio look) is already generic.

Proposed host interface, `LoggerEditorHost` (names as today, so `Loggers` satisfies it structurally): `list`, `live`
(`get`, `subscribe`, `infos`, `files`), `draft`, `preview`, `canSave`, `blocked`, `refusals`, `sources`, `sourceFor`,
`setDraft`, `saveDraft`, `closeEditor`, `edit`, `newLogger`, `start`, `stop`, `resume`, `remove`, `setColour`,
`setDest`, `asking`, `cancelRemove`, `logs` (`rows`, `folder`, `choose`, `reconnect`). Slots for what differs: a
`sourcePicker` element, an optional `valuesSection` element (serial: captures list; bench and hub: channel picker),
a `capabilities` object (`raw`, `history`, `sent`, `captures`, `linePatterns`) and a `vocab: 'line' | 'reading'` for
the few words that say "line" or "port".

## 5. Tests and harness that must pass unchanged (answers question 4)

**Unit tests** (`npm test`, `scripts/run-unit-tests.mjs` collects every `lib/**/*.test.ts` wherever it lives,
**Code**: `run-unit-tests.mjs:11-23`, so moved tests are found). Engine: 13 files, about 97 kB (`lib/serial/logger/*.test.ts`). Worker: `core`, `dest`, `move`, `pause` guard the logging part of the core.
Page logic: the loggers, logs, capture, session and link tests in `lib/serial/page/*.test.ts`, and `lib/serial/logfile.test.ts`. They must pass with **no change to an
assertion**; only import paths may change.

**Harness** (`scripts/harness/serial/`, **Docs**: modules.md "checks"):
- `check.mjs` rows `logger: rule, capture, steps, mods, throttle, gate, format, rotate, suggest, logger, journal, copy,
  recover, download` and `--storage`. Rows are keyed by the test names' prefix (`check.mjs:28-47`), not by path, so
  they survive a move **if the compiled test list still finds the files**.
- **Plumbing that breaks on a move** (**Code**): `lib.mjs:61-101` compiles `lib/serial` (and `devices`, `logger`,
  `page/capturePlan.ts`) with `rootDir: lib/serial`; a file outside it fails the compile. `loggerTests` is read from
  `<out>/logger` (`lib.mjs:98`). `bundleSerial` names modules by path under that root, and the storage pages load
  `L('logger/journal')`, `L('logger/files')`, `L('logger/recover')`, `L('logger/copy')`, `L('logger/logger')`,
  `L('logger/rotate')`, `L('logger/format')` (`page/storage-page.js:8-9`, `storage-worker.js:6-11`). These need
  `rootDir: lib`, a new id prefix and `loggerTests` read from both folders. Assertions stay as they are.
- `check-worker.mjs`, `check-s4c.mjs`, `storage.mjs` (journal rate, recovery after killing the renderers, B-COPY), `bench-loggers.mjs`, `perf`, `soak`, `background`, and 11 `ui-*.mjs` areas (loggers, logs, folder, recover, files, link, session, v2a, v4, u2b, u4b, u1b). They use `data-testid`s and `window.__serialLoggers`: keep both.
- `check-bjs.mjs` (B-JS ≤ 120 kB, last measured 116.2 kB, **Docs**: performance.md) counts the page's chunks the
  small text-case page does not load. Moving files does not change what is in a chunk; changing a lazy boundary does.

## 6. Storage keys and compatibility (answers question 5)

Must stay readable and writable exactly as today (all **Code** unless noted):

| What | Where | Rule |
| --- | --- | --- |
| Journals and manifests | OPFS `serial/s-*/` with `manifest-0/1.json`, `j00000n` | Format `v: 1` unchanged; keep the folder name `serial`; recovery must still list logs from earlier versions (`recover.ts:77-99`) |
| Web Lock | `serial-journal:<session>` | Keep for the serial tool. A tab on the new code and a tab on the old code at the same time must still see each other's sessions as held (`recover.ts:56`) |
| Folder handle | IndexedDB `yotasage_serial_v1` / `handles` / `folder`; picker id `serial-logs` | Keep for the serial tool (`folder.ts:7-12`); other tools get their own names |
| `localStorage` | `serial.loggers`, `serial.captures`, `serial.tiles`, `serial.logsOpen`, `serial.recoverSeen`, `serial.saveTimes`, `serial.recordShown`, `serial.examplesSeen`, etc. (`keptStore.ts:17-21`) | Unchanged names and JSON. `LoggerEntry.port` stays in the stored JSON |
| Session file and link | `.serial.json`, `#cfg=…` (`session.ts`, `link.ts`) | Unchanged; they hold `LoggerSpec` as it is. New spec fields must be optional |
| Storage manager | `lib/ui/storageExtras.ts:33-38` loads `serial/page/keptStore` (id `serial-logs`: keys with meanings, size of `serial/`, folder, "Clear logs"); words `serialFilesStore.*` | Keep. For the bench and the hub: one store per root made by one factory, each loaded on the Data tab only |

A new OPFS root for another tool (`bench/`, `log-hub/`) shares no files with `serial/`.

## 7. Proposal (answers question 6)

### Target layout

```
lib/logging/                    the engine; imports nothing from lib/serial (a check in scripts/check-repo.mjs)
  lineFlags.ts  text.ts         tiny: CLEAR/NOTE/SENT; escapeRegExp, NUMBER, JSON_NUMBER (so the hub does not pull store.ts or find.ts)
  source.ts                     LineSource (the LineStore's 8 members used) and ValueFrame
  sink.ts format.ts rotate.ts throttle.ts gate.ts rule.ts capture.ts mods.ts modsCheck.ts template.ts
  logger.ts                     Logger, LoggerSet (+ values(frame), step L4)
  root.ts                       LogRoot { opfs: 'serial', lockPrefix, idbName, pickerId } with the serial values as the default
  files.ts journal.ts copy.ts recover.ts download.ts fakefs.ts testkit.ts (generic part), *.test.ts
  worker/protocol.ts            LogCommand, LogEvent, LoggerInfo, ValueInfo, StorageEvent
  worker/host.ts                LogHost: set, journal, copy, loggerOp, loggerDest, entryOp, folder, armLoggers, infos, values, dispose
  worker/client.ts              LogClient: addLogger, loggerDest, entryDone, forget, restart replay
  page/                         generic page logic: loggerCheck, logs, logTree, keptLogs, keptStore factory, folder (moved last)
components/Logging/             shared editor, panel, folder, list (host interface, section 4)
lib/serial/logger/              steps*, suggest, preset.ts; the Rig of testkit
lib/serial/worker/core.ts       SerialCore keeps sources, queries, repeats, pause; owns a LogHost
```

Dependency rule: `lib/serial` may import `lib/logging`; never the other way. The Log hub's first load never imports
`lib/serial/*` (it gets lines from the channel). `LogHost` takes a `LineSource` per source, so the hub fills a plain
buffer, not a `LineStore`.

### Order of moves (each fits one agent; line counts are estimates, **Unsure**)

| Step | What | Lines touched | Checks that must pass |
| --- | --- | --- | --- |
| L0 | Seams in place, no move: `lineFlags.ts`, `text.ts` (`escapeRegExp`, `NUMBER`), `LineSource` interface used by `logger.ts` instead of `LineStore`, `LogRoot` options with serial defaults (`files.ts`, `journal.ts`, `recover.ts`, `folder.ts`, `keptStore.ts`) | 150–300 | `npm test`, `check`, `verify` |
| L1 | Move the storage half (`sink`, `files`, `format`, `rotate`, `journal`, `copy`, `recover`, `download`, `throttle`, `fakefs`, generic `testkit`) and its tests to `lib/logging/`; a script rewrites the imports of 43 non-test importers outside the logger folder (components, page logic, worker, client, `logfile.ts`, one i18n file, two harness scripts); `lib.mjs` and the four storage/worker page scripts get the new roots and ids | mostly renames, 100–200 changed lines | all, plus `check --storage` |
| L2 | Move `logger`, `gate`, `rule`, `capture`, `mods`, `modsCheck`, `template` and tests; `preset.ts`, `steps*`, `suggest` stay and import from `lib/logging` | renames, about 80 changed lines | all |
| L3 | Extract `LogHost` and the logging protocol and client parts; `SerialCore.handle` takes the same commands and delegates; `core.ts` loses about 8 kB (**Unsure**) | 600–900 | `core`, `dest`, `move`, `pause` unit tests; `check-worker`, `storage`, `ui-loggers`, `ui-logs`, `ui-folder`, `ui-recover` |
| L4 | Value input: `ValueFrame`, `LoggerSet.values`, `Logger.processValues`, tests (a fake bench source through every format, rotation, throttle, time gate), a rate row | 400–700, new tests | all existing unchanged, new rows |
| L5 | Shared editor: `LoggerEditorHost`; editor, `LoggerCaptures` chrome, `LoggerRow`, `LogsFolder`, `LoggersPanel` to `components/Logging/`; serial's `Loggers` implements the host; word keys, test ids and `__serialLoggers` stay | 1,500–2,500 | all `ui-*` areas that use loggers, B-JS ≤ 120 kB |
| L6 | Generic page logic (`logs`, `logTree`, `keptLogs`, `keptStore` factory) and the per-root storage manager entries | 500–900 | `keptLogs`, `logs`, `logTree` tests, `ui-logs`, storage manager row |
| L7 | The Log hub's feed (this is Log hub plan step 3, not part of the move): `BroadcastChannel` receiver in the hub's worker calling `LogHost.feedLines(source, …)` and `feedValues(source, frame)` | new code | the hub's own checks |

L0–L2 are one agent each (L1 and L2 together if the import script is reliable). L3 and L5 are the large ones.

### Risks

1. **The 40 kB file budget (biggest).** **Code**: `core.ts` 33.1 kB, `useLoggers.ts` 31.4, `logger.ts` 28.7,
   `LoggerEditor.tsx` 24.3; `check-repo.mjs` fails a file at 40,960 B (`check-repo.mjs:15-21,330-348`). L3 lowers `core.ts`.
   L4 and the host interface add to `logger.ts` and the editor: split `Logger`'s lifecycle from its row writing at L4
   if `logger.ts` passes about 34 kB.
2. **Harness plumbing** (section 5): `rootDir` and module ids in `lib.mjs` and four page scripts; a wrong id fails every storage row. Change them in L1 and run `check --storage`.
3. **Importer churn**: 43 non-test files import `serial/logger/*`. Use a script, not re-export stubs (stubs hide the dependency direction and double the harness bundle's ids).
4. **Bundle size** (B-JS 116.2 kB of 120): keep `LoggerEditor` lazy and the `await import`s of `mods` and the steps
   compiler; `components/Logging` must not import the serial hook. **Unsure**: whether the bundler drops the unused
   `LineStore` class when only the flags are imported; L0 removes the question.
5. **Hub pulls serial code**: guard with a `check-repo` rule banning `lib/logging` and the hub's page from importing
   `lib/serial` (same style as the existing bans).
6. **Compatibility** (section 6): new spec fields optional; serial's lock and root names unchanged (old and new tabs share `serial/` after a deploy).
7. **Words**: the editor says "port" and "line". Keep the key names and pass `vocab` for the 50 or so that differ.
8. **Reading open files**: only the owning worker can read a journal file being written (`openRead.ts`). This limits
   D12 (question 2).

### Where the Log hub's own sources plug in

Not `worker/sources.ts`: that file is `DeviceSource` and `PortSource`, the serial worker's idea of a source (open,
send, break, signals; **Code**: `sources.ts:20-37`). The hub needs a source that only delivers. Plug in at the
`LogHost` seam instead (where `SerialCore` calls today): `set.lines(store, from, to, id)` and `set.bytes(...)`
(`core.ts:530,558`). The channel source in the hub's worker (BroadcastChannel is available in dedicated workers,
**Unsure**: to be measured in D10's step) turns each message into either a line batch over a small `LineSource`
buffer, or a `ValueFrame`, and gives it to the host. The per-source ring buffer and "ask for what was missed" (D10) sit in
the channel source and the feeding tab, not in the engine; a gap becomes a `NOTE` line or a marker row (as `markGap`
does for port losses, **Docs**: modules.md `LineSplitter.markGap`).

## 8. Proposed changes to the plan

1. **D2** names the engine's seams: "generic engine in `lib/logging/` (journal, copy, recovery, formats, rotation,
   throttle, gate, rule, capture); the serial monitor keeps its port, store, devices, steps and suggestions; the
   dependency runs one way". Without it plan step 2 has no definition of done.
2. **D13**: "one logger editor behind a host interface (`LoggerEditorHost`), with slots for the source picker and the
   values section"; today it cannot be lifted without its serial hook.
3. **D4 and D3** need a record shape. Add: "a source feeds either text lines or value frames (names, units, numbers,
   stamps); the engine logs both with the same formats, rotation, throttle and gate".
4. **D12**: "each source's own files, as they are" needs a precise meaning (question 2).
5. **D10**: record that stamps are the machine's clock (`timeOrigin + now`) and that the measurement must include how
   closely two tabs' stamps agree (one time axis).
6. **Plan step 2**: split into L0–L6 above; "checks pass unchanged" holds for assertions, while `lib.mjs` and four page
   scripts change paths (section 5).
7. **Plan step 3**: the first Log hub has no captures builder and no raw format: lines (text format, include/exclude
   rule) and value frames (CSV, JSON, text by template).
8. **Policy E1** (`docs/connections/policy.md`): the build check that bans connections can also ban `lib/logging` from
   importing `lib/serial`, in the same check-repo section.

## 9. Questions for the owner

1. **What does the serial monitor feed the Log hub?**
   (a) Its text lines, logged with the hub's own rule and format. (b) Its captured values (the named values its
   captures and tiles make), so the hub logs numbers and needs no captures builder. (c) Both, chosen per feed.
   **Recommendation: (c), built as (a) first**: lines need no change in the serial monitor; values follow when the
   hub's editor has a channel picker.
2. **What does D12 ("each source's own files") share?**
   (a) The files the hub writes itself from what it received. (b) Also the closed files in other tools' folders in the
   same browser storage (read-only; an open file is locked to its tool's own worker, `openRead.ts`). (c) (a) now, (b)
   later. **Recommendation: (c).** The data then exists twice when both tools log it; say so on the hub's page.
3. **One storage folder per tool, or one for all logs?**
   (a) One per tool: `serial/` as today, then `bench/`, `log-hub/`; each with its own lock name, storage manager
   entry and "Clear logs". (b) One shared `logs/` root for new tools, `serial/` kept as it is. (c) Move
   `serial/` into a shared root with a one-time migration. **Recommendation: (a)**: no migration, no risk to existing logs, a per-tool size in the Data tab.
4. **May the first Log hub skip captures (regex and steps) and the raw format?**
   (a) Yes, add later. (b) No, the hub's editor must match the serial monitor's from the start. **Recommendation: (a)**:
   it keeps `steps*`, `suggest` (about 50 kB) and the builder out of the first moves and the hub's first load.
