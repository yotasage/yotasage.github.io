# The shared logging engine: module map

`lib/logging/` keeps logs on the visitor's own device. Its loggers pick lines, read values from them and write them as
text, CSV or JSON; its storage half names the files, writes them to the browser's private storage (OPFS) as the data
comes, copies them to a picked folder, and finds them again after a crash. `lib/logging/worker/` runs both in a tool's
worker and has the page's side of it; `lib/logging/page/` is what a page keeps, plans and shows of its loggers,
captures and saved logs, without React; `components/Logging/` has the parts that show them. Moved out of the serial monitor from 2026-12-30 on (steps L1 to L3, L9, L5, L10 and L6 of
[engine-steps.md](../log-hub/engine-steps.md)). Read this instead of the code, and a file only for what is not here.

## Who uses it

| Tool | Where | What it takes |
| --- | --- | --- |
| Serial monitor | `lib/serial/` ([its map](../serial-monitor/modules.md)), `components/Serial/` | All of it |
| Instrument control | `lib/bench/log/`, `lib/bench/worker/`, `components/Bench/` ([its map](../bench/modules.md)) | `journal`, `files`, `recover`, `download`, `copy`, `sink`, `format`, `pcclock`; its own folder `bench/`, never `logger.ts` or the captures |
| Debug log | `lib/debuglog/` ([its map](../debug-log/modules.md)) | `format` |
| Log hub | planned ([plan](../log-hub/plan.md)) | All of it, through a `LogHost` with a root of its own and a `LogClient`, with keys of its own for its loggers and captures, and a store of its own in the storage manager |

## Rules

1. **Names on visitors' devices never change:** the folder `serial`, the lock prefix `serial-journal:`, the database
   `yotasage_serial_v1`, the picker id `serial-logs` (`root.ts`), the manifest's `v: 1` and its two slots, the session
   folders `s-…`. A value changed here loses the logs a crashed tab left. A new field of the manifest is optional, and
   a file without it reads as before.
2. **Two versions run side by side:** a tab opened before an update and one opened after it must see each other's live
   sessions through the locks, or recovery takes a file that is being written. Instrument control uses the prefix
   `serial-journal:` too, and must keep it. A new tool gets a `LogRoot` with a prefix that no other prefix begins with.
   **A tool's folder and its locks are always asked for together:** who prunes or clears one folder with another's prefix
   takes live sessions for dead ones. `scanRoot` and `keptStore` do it from one `LogRoot`, which has no default (D149, D151).
   `heldSessions()`, `sessionLock()` and `Journal.start()` without a prefix still mean `serial-journal:`, which Instrument
   control relies on: a new tool never calls them bare.
3. **`oldData.test.ts` shows both.** Its fixture was written by released code and is never regenerated or edited.
4. **Nothing here, nor in `components/Logging/`, imports from `lib/serial/`, `lib/bench/`, `lib/debuglog/`, `components/Serial/`
   or `components/Bench/`,** types and tests included
   (`scripts/check-logging-imports.mjs`, part of `npm run check:repo`). What the engine needs comes in through its own
   types (`LineSource`, `LogSink`, `LogRoot`). A test that needs a tool's parts stays with the tool.
5. **`journal.ts`, `recover.ts` and `copy.ts` are not in a page's first load**, nor is `page/keptStore.ts`. The worker imports them; a page loads
   them with `import('…')` on first use (`components/Serial/useLogs.ts`). The first load has 120 kB (B-JS).
6. **`capture.ts` and `mods.ts` are not in the first load either.** The worker's `host.ts` imports `mods.ts`, which registers
   itself with `capture.ts` (D532); on the page only `page/captureBuild.ts` and `page/loggerPreview.ts` load it,
   themselves loaded on first use. `rule.ts`, `format.ts`, `modsCheck.ts` and `text.ts` stay small and import none of them.
   Nor is `page/`: it takes `capture.ts` with it. A page's first load names its types only; the serial monitor loads the
   code with `lib/serial/page/model.ts` and the editors (D560).
7. **The logger reads lines only through `LineSource`** (`source.ts`), a whole batch at a time. `anySource.test.ts` in
   `lib/serial/logger/` holds it to that. Nothing is added per line in the loop of `Logger.process` without measuring
   (B-RATE-LOG, `scripts/harness/serial/bench-loggers.mjs`).
8. **`page/` knows no storage key, no tile and no kind of port.** A port is a key and a name. The key a list is kept under,
   the name shown for a port and whatever else shows values are the tool's (the serial monitor's:
   `lib/serial/page/modelParts.ts`, `modelPlan.ts`, `modelRead.ts` and `captureApply.ts`, D120–D126). The words are still
   the serial monitor's: `steps.ts`, `page/explain.ts`, `page/captureExamples.ts` and `page/captureBuild.ts` give keys
   `serialCapture.…`, which stay (D129).
9. Framework-free. A `FileSystemSyncAccessHandle` exists only in a dedicated worker, so the journal runs there.

## Loggers

- [logger.ts](../../lib/logging/logger.ts) (32 kB): `LoggerSpec`, `LegacyLoggerSpec`, `LoggerSet` (`add`, `remove(lg, reason)`,
  `lines`, `bytes`, `tick`, `nextDue`, `deviceTime`, `sourceName`, `stopAll`), `Logger` (`arm`, `startNow`, `stopNow`,
  `resume`, `hold`, `state`, `pause`, counters, `valueTexts`/`valueNums`/`valueTime`, `columnNames`), `LineBatch`,
  `PauseReason` (D6, D45). `LoggerSpec.captures`, `keepLast`; `template` (a text row from a template, D542) and
  `when: 'all'` (D543); `history` with `HISTORY_SLICE`, `Logger.backlog` (D152) and `HISTORY_SHARE` (D265: a slice ends
  early at half the batch limit, without a pause). The batch check holds a logger at the second limit passed in a row or
  when the share check agrees (`Logger.strike`, `SHARE_WINDOW`, D720).
- [gate.ts](../../lib/logging/gate.ts) (4.2 kB): `StartSpec`, `StopSpec`, `Gate` (`arm`, `startLine`, `begin`, `stopLine`,
  `recorded`, `startDue`, `stopDue`), `GO_ON`/`WITH_LINE`/`NOT_LINE` (D42).
- [rule.ts](../../lib/logging/rule.ts) (2.6 kB): `PatternSpec`, `compilePattern`, `patternError`, `RuleStep`, `RuleSpec`
  (steps, sources), `Rule` (`test`, `takesSource`, `every`) (D39).
- [template.ts](../../lib/logging/template.ts) (3.4 kB): `parseTemplate`, `writeTemplate`, `templateNames`,
  `escapeTemplate`, `renameInTemplate`, `TEMPLATE_FIELDS` (D542).
- [deviceTime.ts](../../lib/logging/deviceTime.ts) (1.3 kB): `DeviceTimeRule`, a source's `devtime` or `h`/`m`/`s` rule (D8).

## Captures: values from a line

- [capture.ts](../../lib/logging/capture.ts) (16 kB): `CaptureSpec` (regex or values), `ColumnSpec` (`mods`, `read`:
  `NumberRead`), `ValueMod`, `createCapture` → `Capture` (`exec`, `columns`, `texts`, `nums`, `devTime`),
  `createCaptures` (one capture as it is, several as `CaptureList`: columns in order, a shared name one column, `keep`),
  `capturesOf` (the old `capture` as a list of one), `captureError`, `capturesError`, `regexGroups`, `parseDeviceTime`,
  `readValues` (D26), `toNumber`, `ValuesCaptureSpec.mods`/`as`/`units` (applied by mods.ts, D545), `registerMods` (D532).
- [valueSpans.ts](../../lib/logging/valueSpans.ts) (2.7 kB): `readValueSpans`, `readValues` with positions, off the first
  load (D729).
- [mods.ts](../../lib/logging/mods.ts) (6.4 kB): `modValue`, `readNumber`, `hasMods`, `withMods` (`ModCapture`).
  [modsCheck.ts](../../lib/logging/modsCheck.ts) (2.4 kB): `cleanMod`, `cleanMods`, `MAX_MODS`, `MAX_WORDS`, `MAX_PLACES`.
- [steps.ts](../../lib/logging/steps.ts) (17 kB), captures built of steps (D520–D531, semantics in
  [notes-V1a.md](../serial-monitor/notes-V1a.md)): the model (`Step`, `StepCapture`, `ReadStep`, `Separator`), shared
  helpers (`variants`, `litAt`, `findLit`, `readPattern`, `partsOf`, `firstFinds`, `NUMBER_TOKEN`), `checkSteps`,
  `checkMods` (with a word key for why), `nameProblem`, the limits, words (`stepWords`, `stepText`, `stepsWords`,
  `modWords`). A `read` step takes the whole of what is left, so a unit after the number needs `between`.
- [stepsCompile.ts](../../lib/logging/stepsCompile.ts) (14 kB): `compilePattern`, `compileSteps` → a `RegexCaptureSpec`.
  [stepsRun.ts](../../lib/logging/stepsRun.ts) (6 kB): `runSteps` → `StepRun` (value, span, each step's part).
- [suggest.ts](../../lib/logging/suggest.ts) (13 kB): `suggestRule(line, start, end)` → `RuleSuggestion`,
  `suggestValues(lines)` → `ValuesSuggestion` (D26, D46), `suggestSteps(line, start, end)` → `StepsSuggestion` (D527).

## Writing

- [format.ts](../../lib/logging/format.ts) (5.3 kB): `LogFormat`, `TimeKind`, `TimeZone`, `LOCAL_ZONE`, `fixedZone`,
  `ClockPair`, `TimeWriter` (D9, a cached second), `isoLocal`, `localFields`, `dateText`, `clockText`, `offsetText`,
  `CsvWriter` (quoting, the formula guard), `jsonValue`, `clockLine`, `EXTENSION`, `EOL` (D40).
- [pcclock.ts](../../lib/logging/pcclock.ts) (6.2 kB): `PcClock` (`wall`, `stampOf`, `restart`) turns a line's stamp into the
  time written, following the PC's clock without jumps (at most 0.5 ms/s, `MAX_SLEW`); `readPair`, `readTick` (the pair
  as the millisecond turns). Gate and rotation move their due times with `retime`.
- [rotate.ts](../../lib/logging/rotate.ts) (3.5 kB): `RotateSpec`, `Rotation` (`plan`, `full`, `dueStamp`), `fileName`,
  `safeName`, `nextLocalMidnight` (D10, D43).
- [throttle.ts](../../lib/logging/throttle.ts) (3.5 kB): `ThrottleSpec` (every, onChange, nth), `Throttle` (`pass`, `reset`,
  `held`), `throttleActive` (D41).
- [sink.ts](../../lib/logging/sink.ts) (2.8 kB): `LogFile`, `LogSink`, `CloseReason` (`rotate`, `stop`, `move`), `MemorySink`
  (D44).
- [source.ts](../../lib/logging/source.ts) (1.2 kB, types): `LineSource`, the lines a logger reads; `LineValues`.
- [lineFlags.ts](../../lib/logging/lineFlags.ts): `CLEAR`, `NOTE`, `SENT`; `lib/serial/store.ts` re-exports them.
- [text.ts](../../lib/logging/text.ts): `escapeRegExp`, `NUMBER`, `JSON_NUMBER`.

## Storage

- [root.ts](../../lib/logging/root.ts) (1 kB): `LogRoot` (folder, lock prefix, database, picker id, and `fileIds`: every new file gets
  a `JournalEntry.fid`, 16 random bytes as hex, that stays with it; the serial monitor's root does not ask), `SERIAL_ROOT`.
- [files.ts](../../lib/logging/files.ts) (3.5 kB): `SyncHandle`, `WritableLike`, `FileLike`, `DirLike` (the parts of the
  File System API the storage uses, so tests run on fakefs.ts), `asDir`, `openRoot(root)`, `serialRoot()`, `taken`,
  `removeIfThere`, `syncHandle`, `splitExt`, `errName`.
- [journal.ts](../../lib/logging/journal.ts) (24 kB): `Journal` (the `LogSink` of D44 in the worker: `create`,
  `start(root)`, `open`/`write`/`close`, `flush`, `listen` → `JournalEvent` open/close/released/error, `entries`,
  `readable`/`read`/`released`/`file` for the copy, `noteCopied`, `markDone`, `setDest`, `dispose`, `writes`/`flushes`
  `Timings`, `timing` for the debug log), `JournalEntry`, `Manifest`, `Dest`, `MANIFEST_SLOTS`, `sessionLock`, `openSession` (D7, D47,
  D48). `cut`, `packed`, `members`, `plain`, `plainName`: a file compressed while it is written, which only Instrument
  control does ([modules-files.md](../bench/modules-files.md)).
- [copy.ts](../../lib/logging/copy.ts) (10.3 kB): `DiskCopy` (`start`, `stop`, `resume`, `copyNow`, `idle`, `timings`,
  `joins`; options interval, maxPart, onProgress, onError, onJoined), `joinLog`, `saveKept`, `pickTarget`,
  `partsDirName`, `partName` (D7, D49).
- [recover.ts](../../lib/logging/recover.ts) (8.4 kB): `scanRoot(root, own, pruned)` → `logs`, `others` (a page's look at its own root: what
  earlier visits left, which sessions another tab holds; the first look prunes), `scanLogs(root, alive)` → `FoundLog` (interrupted, unsaved, browser,
  saved; size and kept bytes), `recoverable`, `heldSessions(prefix)` (Web Locks), `readManifest`, `saveManifest`,
  `logFile`, `settle` (done, keep, discard), `prune`, `sessionDirs` (D50).
- [download.ts](../../lib/logging/download.ts) (3 kB): `keptLength`, `logBlob`, `MIME`, `downloadName`, `offerDownload`,
  `downloadEntry`, `canPickFolder` (Firefox's path, D12, D50).

Decision numbers here are the serial monitor's ([decisions](../serial-monitor/decisions.md) and its later parts); how the
loggers are used: [notes-S3a.md](../serial-monitor/notes-S3a.md), the storage: [notes-S3b.md](../serial-monitor/notes-S3b.md).

## In a tool's worker, and on its page

- [worker/host.ts](../../lib/logging/worker/host.ts) (14 kB): `LogHost`, a worker's `LoggerSet`, journal, disk copy,
  per-logger destinations and the timer for what is due without lines (L3a, D110–D113). `start(dest)` opens the storage
  (null, or why not), `run(cmd)` takes the logging commands and answers through `env.reply`/`fail` (what it throws is
  the core's to answer), `lines` and `bytes` take what came (ask `active` first), `deviceTime`, `sourceName`, `due` and
  `fill(batch)` give the next batch its news, `stats`, `journal`, `session`, `loggers`, `dispose`. `LogHostEnv` is what it
  gets from outside: the `LogRoot`, `open` (a folder in memory for tests), `changed`, `reply`, `fail`, `progress` (to be
  sent at once), `time` (`HostTime`, for tests). It knows nothing of ports, of how bytes become lines, or of when a batch goes.
- [worker/client.ts](../../lib/logging/worker/client.ts) (7 kB): `LogClient`, the page's side of a `LogHost` (L3b, D114–D117):
  `loggers` (their latest states) and `values` (a `ValueTrack` per key), `addLogger` (a key of its own; what is refused is
  not kept), `logger(key, op, reason)`, `loggerDest`, `entryDone`, `forgetEntry`, `setFolder`, `resumeFolder`, `setDest`,
  `readOpen(id, progress)`; `apply(batch)` and `progress(message)` take what the worker sent, and `restore(ms)` gives a new
  worker the loggers and then the folder, and says what failed. `LogClientEnv` is what it gets: `next` (a number for a
  call), `post`, `call`, and who hears the news. It knows nothing of ports, of sources or of a stalled worker. In a
  page's first load.
- The regex trial (S4c, D45, D113; here since L10, D139): [worker/trial.ts](../../lib/logging/worker/trial.ts) (3.7 kB: `trialRegExp`, `runTrial`,
  `serveTrial`, the 1 s limit), [worker/trial.worker.ts](../../lib/logging/worker/trial.worker.ts) (the throwaway worker),
  [worker/trialClient.ts](../../lib/logging/worker/trialClient.ts) (6.5 kB: `RegexTrial`, `TrialResult`: `ok`, `error`, `timeout`, `superseded`,
  `untried` when no worker can be made) and [worker/spawnTrial.ts](../../lib/logging/worker/spawnTrial.ts) (`regexTrial`, the page's one; `trialRegex`;
  `import.meta`, so never in the harness's bundle). A visitor's regex goes through `trialRegex` before it runs anywhere else. Loaded on first use.
- The capture builder's lines (BL854, D143–D147): [worker/lineTrial.ts](../../lib/logging/worker/lineTrial.ts) (3.3 kB: `LineRunning`, a capture over lines as
  the builder's own code has it; `lineServer`, `LineAnswer`, `Marks`), [worker/lineTrial.worker.ts](../../lib/logging/worker/lineTrial.worker.ts) (its throwaway worker,
  `spawnLineWorker` in spawnTrial.ts) and [worker/lineTrialClient.ts](../../lib/logging/worker/lineTrialClient.ts) (16 kB): `LineTrial` (`set(capture, key)`,
  `tryLines`, `onlines`, `onstuck`, `onslow`, `rest`, `dispose`) and `LineMarks` (`at`, `was`, `want`, `onchange`), which marks the lines a tool shows itself. One
  request at a time, only the newest wish waits, and a worker that holds on to a line is ended. Loaded with the builder.
- A visitor's patterns over a page's lines (BL856, BL858, the serial monitor's D732): [worker/patternMarks.ts](../../lib/logging/worker/patternMarks.ts) (4 kB): `PatternMarks`, the same
  `LineTrial` with patterns in place of a capture (`set(list, judge)`, `tap()` a view's `LineMarks`, `onstuck(part, line, ms)`, `onslow(part, ms)`), made by `patternMarks()` in
  spawnTrial.ts. [patternCost.ts](../../lib/logging/patternCost.ts) (2.8 kB, small enough for a first load): `cannotRunAway(pattern)`, the patterns a page may run itself.
- [worker/guard.ts](../../lib/logging/worker/guard.ts) (8 kB): `WorkerGuard`, a throwaway worker with one job at a time: the 1 s limit, the end of a worker that holds on, the second try
  that names each line, a worker that dies or cannot be made. Under `LineTrial` and the serial monitor's search (D733): a new user gives it messages, never a limit of its own.
- [worker/openRead.ts](../../lib/logging/worker/openRead.ts) (2 kB): `copyOpen`, `OPEN_READ_SLICE`: the bytes of a log its
  logger still writes, 4 MiB at a time with a yield between, for the host's `readOpen` (D465, D115).
- [valueTrack.ts](../../lib/logging/valueTrack.ts) (2.6 kB): `ValueTrack`, a logger's latest values and a ring of 512 per
  column (`push`, `series`; `last`, `lastTimes`: each column's newest text that was not empty, D728).
- [worker/protocol.ts](../../lib/logging/worker/protocol.ts) (4.1 kB): `LogCommand` (`logger`, `loggerDest`, `folder`,
  `folderResume`, `dest`, `entry`, `readOpen`), `LoggerOp`, `LogBatch` (`LoggerInfo`, `ValueInfo`, `StorageEvent`), `OpenLog`,
  `ReadProgress` (a message of its own beside the batches), `JournalStats`, `errorOf`. A tool's protocol takes these in beside its own; the serial monitor's re-exports them for its page.

## A page's loggers and captures

In `lib/logging/page/` (L9a). A tool keeps two lists: its captures (what values a line holds) and its loggers (a port, the
values picked, the file's form). The plan turns both into the specs the worker gets.

- [page/loggers.ts](../../lib/logging/page/loggers.ts) (15 kB): `LoggerEntry` (`values` and `headers`: the values it picks),
  `LoggersSettings`, `LoggerDest`, `LOGGER_DESTS`, `effectiveDest`, `PortRef`; making entries: `newEntry`, `recordEntry`,
  `suggestedEntry`, `moveLogger`, `newLoggerId`, `uniqueName`, `nextColour`, `cleanSpec`; `isWaiting` (on, but its port has no
  source); `planLoggers` → `LoggerOp[]` (add, remove with its reason, arm, stop, dest) against what is `Placed`,
  `workerSpec`, `placedSpec`; `readLoggers`/`writeLoggers`, the kept form without the picked values (with them:
  `loggerValues.ts`).
- [page/loggerCheck.ts](../../lib/logging/page/loggerCheck.ts) (10 kB): `checkLoggerSpec`, a logger's spec from outside checked and
  rebuilt (D106; it drops a column's `read` and `mods`, D532), `ruleSteps`, `Checked`, `ProblemCode`, the limits (`MAX_LOGGERS` 32,
  `MAX_CAPTURES` 16, `MAX_PATTERN`, `MAX_COLUMNS`, `MAX_STEPS`, `MAX_LOGGER_NAME`).
- [page/captureList.ts](../../lib/logging/page/captureList.ts) (6 kB): `ListCapture` (steps, regex or pairs), `CapturesSettings`,
  `ListParts` (the captures and the loggers), `captureValues`, `valuesOf`, `valueMap` → `ValueInfo`, `regexColumns`,
  `newCaptureId`, `isCaptureId`, `MAX_LIST_CAPTURES` 64, `MAX_LIST_VALUES` 128 (D540, D548).
- [page/captureCheck.ts](../../lib/logging/page/captureCheck.ts) (14 kB): `checkListCapture`, `checkCaptureList`, `readCaptures`,
  `writeCaptures`, `capturesCodec(key, compile)`, `uniqueValueName` (D552), `renameInLists` (a value's new name in its capture and
  every logger that picks it, D553). The steps' compiler is passed in.
- [page/bytes.ts](../../lib/logging/page/bytes.ts) (0.6 kB): `formatBytes`, a size as the loggers and the logs show it.
- [page/capturePlan.ts](../../lib/logging/page/capturePlan.ts) (7 kB): `planEntries(list, loggers, compile)` → `entries` for
  `planLoggers` and `blocked` (loggers that pick a value the list lacks), `plannedSpec`, `pickCaptures`, `headerOf`, `ROW_FIELDS` (D501).
- [page/captureEdit.ts](../../lib/logging/page/captureEdit.ts) (5 kB): the editor's edits of a spec's own captures: `withPattern`,
  `withUnit`, `withCaptures`, `colsOf`, `captureAt` (D401).

Since L9b, what a logger's row, the preview and the capture builder need (all loaded on first use but `loggerValues.ts` and
`loggerRow.ts`'s `pickValues`, which the serial monitor's model part takes, itself loaded once the page is up):

- [page/loggerValues.ts](../../lib/logging/page/loggerValues.ts) (8 kB): the kept form with the picked values: `readEntries(raw,
  names, refuse)`, `writeLoggerEntries`, `checkEntryParts` (values, headers, template and `when` from outside),
  `headerProblem`, `HEADER_TAKEN`. `refuse` says which logger names the tool keeps for itself (D125).
- [page/loggerRow.ts](../../lib/logging/page/loggerRow.ts) (12 kB): "Values and row" as data (D600–D606): `pickValues`, `rowValues` (the
  values in the engine's capture order), `rowColumns`, `withColumns`, `moveColumn`, `columnChoices`, `FIELD_HEADER`,
  `columnHeader`, `withHeader`, `sharedHeaders`; `templateChip`, `insertAtCaret`, `seedTemplate`, `templateChoices`,
  `unknownNames`, `withTemplate`; `pickAwaited` (the values of the capture a draft waits for, D601); `WhenKind`, `WhenChoice`, `WHEN_TIMED`, `WHEN_SECONDS`, `whenOf`, `whenChoices`, `withWhen`,
  `whenKind`.
- [page/loggerPreview.ts](../../lib/logging/page/loggerPreview.ts) (13 kB): `previewLogger(spec, lines)` → `LoggerPreview` (counts; `head`:
  the file's lines before its first row and its newest rows, `skipped` the rows between; the CSV sample, the ranges, the
  marked lines, `caps`), `specPatterns` (`capture`, `capture.1`…: what the regex trial tries first), `markLines(…, only?)`,
  `previewCaptures`, `csvSample`. The engine runs over an `ArraySource` of the lines, which hold no raw line breaks (D127).
- [page/captureBuild.ts](../../lib/logging/page/captureBuild.ts) (16 kB): the kinds of step that fit at a place (`orderOk`, `kindsAt`, `addable`,
  D520), `newStep`, `moveStep`, `problemStep`; `suggestedCapture` (Capture this value, D581), `exampleCapture` (D588), `toRegex`
  (Edit, D583), `regexWithColumns`; `engineSpec` and `lineRunner` (values as the worker gives them), `spanFinder` (D729),
  `spanRegex`, `spansOn`, `markerOf` (D582); `applyInLists` → `Applied` (Apply, D580, D587: the two lists, `added`, and `renames`
  for what else of the tool shows the values, D126).
- [page/captureExamples.ts](../../lib/logging/page/captureExamples.ts) (5 kB): `CAPTURE_EXAMPLES` (`{ id, sample, capture, values }`, eleven;
  D620–D622), `exampleTitleKey`, `exampleIdeaKey`. Types only imported.
- [page/explain.ts](../../lib/logging/page/explain.ts) (7 kB): `explainRegex(source)` → `ExplainPiece[]` (on lib/regex/parser.ts), `pieceText`
  (D528). Loaded on its first use, with its words (`lib/ui/i18nRegister/serialCapture.ts`).

### Its saved logs

Since L6 (D149–D153). A tool has one `LogRoot` and hands it to everything here that names storage.

- [page/logs.ts](../../lib/logging/page/logs.ts) (4 kB): `LogRow`, `LogStatus`, `liveStatus`, `logRows(live, session, past)` (this session's files and the
  earlier ones, newest first), `rowActions` (download, save, remove), `unsavedLines` (the question before a logger goes).
- [page/logTree.ts](../../lib/logging/page/logTree.ts) (6.3 kB): the rows as a tree by day, logger and file: `logTree`, `visibleItems`, `treeMove` (the
  WAI-ARIA tree's keys), `afterRemove`, `openCounts` (a file being written), `dayOf`, `fileKey`.
- [page/recoverOffer.ts](../../lib/logging/page/recoverOffer.ts) (3 kB): which logs of a tab that died are offered, and how: `offerRows`, `offerKind`, `lateRows` with
  `LOOK_AGAIN_MS` (BL841), `readSeen`, `writeSeen`. The localStorage key of what was offered is the tool's.
- [page/folder.ts](../../lib/logging/page/folder.ts) (4.9 kB): the picked folder, kept in the root's database: `loadFolder(root)`, `saveFolder(root, handle)`,
  `pickFolder(root)` (the root's picker id), `folderPermission(handle, ask)`.
- [page/keptStore.ts](../../lib/logging/page/keptStore.ts) (4.9 kB): `keptStore({ root, id, title, keysTitle, keyPrefix, keyMeaning })` → an `ExtraStore`, the tool's entry in
  the site's storage manager: size, counts, keys, the kept folder, "Clear logs". Each tool makes its own in a file of its own (the serial monitor's:
  `lib/serial/page/logStore.ts`) and adds it to `EXTRA_STORES` in `lib/ui/storageExtras.ts`; one per root. Loaded when the Data tab opens. Title,
  heading and the keys' meanings are the tool's words; the rest are `serialFilesStore.store.*`.
- [page/keptLogs.ts](../../lib/logging/page/keptLogs.ts) (4.5 kB): `keptSize`, `clearKept` (refused while a logger writes in any tab; another live tab's files
  stay). [page/keptHook.ts](../../lib/logging/page/keptHook.ts) (1.2 kB): `setKeptHook(root, hook)`, `keptHook(root)`: what the tool's own page adds to
  a clear in its tab (its running loggers, its files forgotten through the worker, its folder dropped). In a page's first load.

## A page's parts: `components/Logging/`

React parts that any tool can show: the loggers' list and editor (L5, D131–D138) and the capture builder (L10, D139–D142; BL854, D143–D147). They take
plain properties and a host, are drawn inside an element with the studio's tokens, and use the words `serialLoggers.*` and `serialLogs.*`,
which the page registers (the editor registers its own). The serial monitor's side is `components/Serial/loggerHost.tsx`, `SerialLoggerEditor.tsx` and `SerialCaptureBuilder.tsx`.

- [host.ts](../../components/Logging/host.ts) (types only): `LoggersHost` (`list`, `logs`, `setDraft`, `setDest`, `asking`, `cancelRemove`,
  `remove`), `FolderHost` (`canPick`, `folder`, `note`, `choose`, `reconnect`, `clearNote`), `FolderView`, `FolderNote`, `PreviewState`;
  `LoggerEditorHost` adds `live` (`LoggersLive`: `subscribe`, `get`, `infos`, `files`), `draft` (`EditorDraft`), `preview`, `canSave`, `blocked`,
  `refusals`, `sourceFor`, `sourceLabel`, `capabilities.raw`, `newLogger`, `edit`, `closeEditor`, `saveDraft`, `start`, `stop`, `resume`,
  `setColour`, `renameValue`. `CaptureBuilderHost`: `list`, `lines` (the newest lines, or null for a field to paste one in), `apply`, `used`
  (`UsedLinks`: `loggers`, and `tiles` for a tool that has them); `CaptureLine`, `LinePick`. Every member is needed; what a tool may leave out is a
  property of a part.
- [LoggersPanel.tsx](../../components/Logging/LoggersPanel.tsx) (9 kB): `LoggersPanel`, the list with Start, Stop, Resume and Delete, the folder's bar
  and the question before a logger goes (`LoggersPanelHost`, a part of the host; optional: `head`, an element in the title's place, `folded`,
  `onLogs` with `logCount`, the line to the saved logs); `stateText`, `countText`. It scrolls inside a column of some height. In the
  serial page's first load.
- [LoggerEditor.tsx](../../components/Logging/LoggerEditor.tsx) (23 kB): the editor with its live preview. Optional: `sourcePicker` (an element: the
  field that chooses what the logger reads), `note` (a word under the buttons), `refuse` (names a logger must not have), `pin`, `pinned`,
  `openCapture`, `newCapture`. Loaded on first use.
- [LoggerCaptures.tsx](../../components/Logging/LoggerCaptures.tsx) (17 kB): `ValuesSection` (the list's values a logger picks, Rename; optional:
  `pin`, `openCapture`, `newCapture`, `waiting`), `CapturesSection` (a logger's own captures with their preview; optional `pin`), and the
  editor's `Section`, `Field`, `MarkedRow`, `whereText`. Loaded with the editor.
- [LoggerRow.tsx](../../components/Logging/LoggerRow.tsx) (15 kB): `RowSection`: columns as chips, names in the file, a text row's template,
  "When a row is written"; `columnWord`. Loaded with the editor.
- [DestSection.tsx](../../components/Logging/DestSection.tsx) (3.4 kB): "Saves to". Loaded with the editor, so not in the first load (D130).
- [CaptureBuilder.tsx](../../components/Logging/CaptureBuilder.tsx) (21 kB): the capture builder over one capture of the list: the sample lines, steps, a pattern or
  pairs, the values, the examples. It never runs the capture itself (D143) and says so when no worker could (D141). `ed`: a `useCaptureEdit`;
  `layout` (`side`, `wide`), `frame`; `onLogger` (needed). Optional: `onTile` (without it tiles are not named), `onGuide` (the steps' `?`), `mark` (the
  values marked in lines the tool shows itself: it gets a `LineMarks` and asks for the lines in sight). Loaded on first use.
- [useLineTrial.ts](../../components/Logging/useLineTrial.ts) (5.5 kB): the builder's lines, read once a second, with what the worker says each gives:
  `lines`, `by`, `ready`, `trying`, `pending`, `untried`, `stuck`, `marks`. Loaded with the builder.
- With it: [CaptureSteps.tsx](../../components/Logging/CaptureSteps.tsx) (10 kB, `StepCards`), [CaptureValue.tsx](../../components/Logging/CaptureValue.tsx) (13 kB,
  `ValueFields`, `ModsList`, "Used by"), [CaptureRegex.tsx](../../components/Logging/CaptureRegex.tsx) (6.5 kB, `RegexSection` with Explain and Edit, `RegexField`,
  `Examples`), [CaptureLines.tsx](../../components/Logging/CaptureLines.tsx) (3.7 kB, `CaptureLines`, `shownLines`, `marked`).
- [useCaptureEdit.ts](../../components/Logging/useCaptureEdit.ts) (2.4 kB): which capture is open and its draft, kept on the page so it outlives its tab:
  `ask`, `draft`, `setDraft`, `openCapture(id | null, pick?)`, `close`. In the serial page's first load.
- [InspectorFrame.tsx](../../components/Logging/InspectorFrame.tsx) (4 kB): the head with × around a section, Escape, the focus in and back (D323). The builder's
  frame, and the serial monitor's Colour rules and Macro.
- [LogsFolder.tsx](../../components/Logging/LogsFolder.tsx) (4 kB): `ReconnectBar`, `FolderAsk` (the toolbar's), `NoteText`, `RemoveQuestion`,
  `folderWanted`. In the serial page's first load.
- [captureText.ts](../../components/Logging/captureText.ts) (1.6 kB): `captureText`, `linesText`, `lineText`: a capture in a few words; registers
  the words of `serialCapture`. Used by the serial monitor's captures list, builder and tile Inspector too.
- Styles: `CaptureBuilder.module.css` (the builder), `Loggers.module.css` (list, editor, preview; with the serial monitor's left column and Record), `LoggingFolder.module.css` (the folder's bar and notes,
  "Saves to"); shared with the serial monitor and named after it: `Serial` (a section's head, the round ×, the empty line), `SerialPorts` (button, dialog, `.bad`);
  `PlotterInspector` (D133, D138).

## Tests

- [arraySource.ts](../../lib/logging/arraySource.ts) (1.3 kB): `ArraySource`, a `LineSource` that is a plain array and
  throws on a line outside its range; in the tests, and since L9b under the preview.
- For tests only: [fakebrowser.ts](../../lib/logging/fakebrowser.ts) (4.2 kB): `withBrowser` (Web Locks, OPFS, IndexedDB and the folder picker, as much as the
  storage asks for), `bytesOf` (every byte under a folder, to compare). [fakefs.ts](../../lib/logging/fakefs.ts) (8.5 kB): `MemDir`/`MemFile` (OPFS-like locks, swap-file
  writables, `crash()`), `FakeTime`, `rig`, `logFile`, `lines`, `settle`. [testbase.ts](../../lib/logging/testbase.ts)
  (2 kB): `BASE`, `euZone` (EU daylight-saving rules), `csvRows`.
- `worker/host.test.ts`: a `LogHost` on an in-memory OPFS and a virtual clock, fed from an array: add, start, lines,
  rotation and a start hours ahead without lines, raw and sent bytes, values once per change, remove with `move`,
  destinations with and without parts, folder set, cleared, denied and resumed, done and forget, no storage, dispose,
  the lock's prefix (skipped on Node 22, which has no Web Locks). In the harness: the row `worker / unit: host`.
- `worker/lineTrial.test.ts`: the builder's lines with a counted clock and a worker that answers when told to: a line that
  runs away after acceptance, a capture changed meanwhile, lines faster than their answers, a worker that dies, none at all, a closed builder.
  `worker/patternMarks.test.ts`: the same for patterns, with D721's limits. Both use the clock and the workers of `worker/guardFixture.ts`.
- `worker/client.test.ts`: a `LogClient` against a real `LogHost`, with messages that arrive later and as copies: keys, a
  refused logger, news held before it is told, remove, destinations, the folder, files settled and forgotten, a new worker
  (order, held loggers, failures), an open log read slice by slice, one that closes meanwhile, a read cut off by a restart.
  In the harness: `worker / unit: log client`.
- `copy.test.ts` (parts per interval, the join, maxPart, `-2`, parts that do not add up, no permission),
  `recover.test.ts` (a crashed session, save what was kept, statuses, settle, prune, download's blob),
  `pcclock.test.ts`, `root.test.ts` (the names, and a second root's locks), `fileIds.test.ts`, `lateColumns.test.ts`, `oldData.test.ts` with `oldDataFixture.ts`
  (made by `scripts/harness/serial/make-old-data.mjs`): logs written by released code are found, settled and pruned
  byte for byte as then.
- `page/twoRoots.test.ts`: three roots in one browser, the serial monitor's, one with its lock prefix (as Instrument control) and one with everything of its
  own, each with dead and live sessions: looking, pruning, counting, clearing, offering and the kept folder of one leave the others byte for byte and no
  live session is touched. `lib/ui/storageExtras.test.ts`: the same with the stores the site loads and logs of Instrument control's own code.
  `page/` has `logs`, `logTree`, `keptLogs` and `recoverOffer` `.test.ts` too. In Edge: `ui-l6.mjs` (area `files` of the serial harness).
- `page/modelAlone.test.ts`: a second tool without tiles, with its own keys: captures and loggers made, kept, read back whole,
  planned and run to their files; a capture built, explained and applied, its logger previewed. In `page/` too:
  `captureCheck` (a list's values, checks, limits, kept form and names), `loggers`, `captureEdit`, `captureBuild`,
  `captureExamples`, `explain`, `loggerRow` and `loggerValues` `.test.ts`. What needs tiles, the `Rig` or the line store is in `lib/serial/page/`:
  `loggerPorts`, `captureModel` (the kept loggers' checks too), `modelRead`, `captureApply`, `loggerPreview` (the preview against the
  engine's own file) `.test.ts`.
- `mods.test.ts`, `steps.test.ts` (known lines, compiled regex = `runSteps` on 4000 generated lines per step kind,
  checks, words).
- In `lib/serial/logger/`, since they need the serial monitor's line store (the `Rig`) or its simulated devices:
  `logger`, `captures`, `gate`, `history`, `slow`, `suggest`, `template`, `rule` (throttling too), `format` (rotation
  too), `journal`, `drift` and `anySource` `.test.ts`; time limits in `logger.timing.test.ts`.
- `components/Logging/` without the serial monitor: `scripts/harness/logging/parts.tsx`, a second tool in small, and `tool.tsx`, its list
  and editor over loggers of the real engine that write to files in memory; used by area `parts` of the serial harness's `npm run ui`
  (`ui-logging-parts.mjs`; it needs no site).
- In browsers: `scripts/harness/serial/` (`npm run check`, whose rows `logger / …` run both folders' tests, and
  `node check.mjs --storage` for a killed renderer and the copy to a real folder), `scripts/harness/bench/ui/`.
