# The shared logging engine: module map

`lib/logging/` keeps logs on the visitor's own device: it names files, writes them to the browser's private storage
(OPFS) as the data comes, copies them to a picked folder, and finds them again after a crash. Moved out of the serial
monitor on 2026-12-30 (step L1 of [engine-steps.md](../log-hub/engine-steps.md)); the logger itself and the text lines
follow in L2. Read this instead of the code, and a file only for what is not here.

## Who uses it

| Tool | Where | What it takes |
| --- | --- | --- |
| Serial monitor | `lib/serial/` (its loggers in `lib/serial/logger/`, [its map](../serial-monitor/modules.md)), `components/Serial/` | All of it |
| Instrument control | `lib/bench/log/`, `lib/bench/worker/`, `components/Bench/` ([its map](../bench/modules.md)) | `journal`, `files`, `recover`, `download`, `copy`, `sink`, `format`, `pcclock`; its own folder `bench/`, never `logger.ts` |
| Debug log | `lib/debuglog/` ([its map](../debug-log/modules.md)) | `format` |
| Log hub | planned ([plan](../log-hub/plan.md)) | A root of its own |

## Rules

1. **Names on visitors' devices never change:** the folder `serial`, the lock prefix `serial-journal:`, the database
   `yotasage_serial_v1`, the picker id `serial-logs` (`root.ts`), the manifest's `v: 1` and its two slots, the session
   folders `s-…`. A value changed here loses the logs a crashed tab left. A new field of the manifest is optional, and
   a file without it reads as before.
2. **Two versions run side by side:** a tab opened before an update and one opened after it must see each other's live
   sessions through the locks, or recovery takes a file that is being written. Instrument control uses the prefix
   `serial-journal:` too, and must keep it. A new tool gets a `LogRoot` with a prefix that no other prefix begins with.
3. **`oldData.test.ts` shows both.** Its fixture was written by released code and is never regenerated or edited.
4. **Nothing here imports from `lib/serial/`, `lib/bench/` or `lib/debuglog/`,** types and tests included
   (`scripts/check-logging-imports.mjs`, part of `npm run check:repo`). What the engine needs comes in through its own
   types (`LineSource`, `LogSink`, `LogRoot`). A test that needs a tool's parts stays with the tool.
5. **`journal.ts`, `recover.ts` and `copy.ts` are not in a page's first load.** The worker imports them; a page loads
   them with `import('…')` on first use (`components/Serial/useLogs.ts`). The first load has 120 kB (B-JS).
6. Framework-free. A `FileSystemSyncAccessHandle` exists only in a dedicated worker, so the journal runs there.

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

- [root.ts](../../lib/logging/root.ts) (1 kB): `LogRoot` (folder, lock prefix, database, picker id), `SERIAL_ROOT`.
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
- [recover.ts](../../lib/logging/recover.ts) (7.3 kB): `scanLogs(root, alive)` → `FoundLog` (interrupted, unsaved, browser,
  saved; size and kept bytes), `recoverable`, `heldSessions(prefix)` (Web Locks), `readManifest`, `saveManifest`,
  `logFile`, `settle` (done, keep, discard), `prune`, `sessionDirs` (D50).
- [download.ts](../../lib/logging/download.ts) (3 kB): `keptLength`, `logBlob`, `MIME`, `downloadName`, `offerDownload`,
  `downloadEntry`, `canPickFolder` (Firefox's path, D12, D50).

Decisions D7–D50 are the serial monitor's ([decisions](../serial-monitor/decisions.md)); how the storage is used:
[notes-S3b.md](../serial-monitor/notes-S3b.md).

## Tests

- For tests only: [fakefs.ts](../../lib/logging/fakefs.ts) (8.5 kB): `MemDir`/`MemFile` (OPFS-like locks, swap-file
  writables, `crash()`), `FakeTime`, `rig`, `logFile`, `lines`, `settle`. [testbase.ts](../../lib/logging/testbase.ts)
  (2 kB): `BASE`, `euZone` (EU daylight-saving rules), `csvRows`.
- `copy.test.ts` (parts per interval, the join, maxPart, `-2`, parts that do not add up, no permission),
  `recover.test.ts` (a crashed session, save what was kept, statuses, settle, prune, download's blob),
  `pcclock.test.ts`, `root.test.ts` (the names, and a second root's locks), `oldData.test.ts` with `oldDataFixture.ts`
  (made by `scripts/harness/serial/make-old-data.mjs`): logs written by released code are found, settled and pruned
  byte for byte as then.
- In `lib/serial/logger/`, since they need the serial monitor's loggers or fire hose: `journal.test.ts`,
  `format.test.ts` (rotation too), `drift.test.ts`, `rule.test.ts` (throttling).
- In browsers: `scripts/harness/serial/` (`npm run check`, whose rows `logger / …` run both folders' tests, and
  `node check.mjs --storage` for a killed renderer and the copy to a real folder), `scripts/harness/bench/ui/`.
