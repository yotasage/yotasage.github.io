# Instrument control (`bench`): the worker, its protocol and the page's client (step E3)

Part of the module map ([modules.md](modules.md)). The page (P1) reads this instead of the code. Decisions and what
is still open: [notes-E3.md](notes-E3.md).

| File | What it does |
| --- | --- |
| `worker/protocol.ts` | The messages both ways and the state's shapes. Types and `PROTOCOL` (5 since step C6a: `hide`, `show`, `forgetHidden`, `Snapshot.hidden: HiddenView[]`; 7 since G2: `debugStart`, `debugStop`, `debugRelay`, `Snapshot.debug: DebugLogView`, `FileView.kind` `debug`, [../debug-log/modules.md](../debug-log/modules.md)). 8 since G3: `reconnect { keys }` (`client.reconnect`); 9 since BL547: `InstrumentView.nextTry`; 10 since BL527: `BusyView.session`; 11 since BL530 and BL538: `plans { levels }` (`PlanLevels`), `combine { action: 'cancel' }`; 12 since BL526: `InstrumentView.queries`; 13 (BL552) and 14 (BL556) as the file says; 15 since L1: `LogPlan.rate` `interval` and `changes` with every mode. |
| `worker/client.ts` | Page side: `BenchClient` (commands as promises, `subscribe`; C6a: `hide(key, forgetPort)`, `show(key)`, `forgetHidden(key)`), `benchSupport()`. Runs in Node. |
| `worker/spawn.ts` | `spawnBenchWorker()`, `openBenchClient()`: the only file with `import.meta`. |
| `worker/bench.worker.ts` | The worker's shell: real clock, `navigator.serial`, OPFS, uncaught errors to the page. Marker `__BENCH_WORKER__`. |
| `worker/core.ts` | `BenchCore`: commands, boot, identity, drivers, logs, files, throttled state. Framework-free. BL553: `log.linkEnded()` when a link ends (`onUnbound`) and when one binds. |
| `worker/changes.test.ts` | BL553: a steady supply logged on change through the worker: keep-alive rows, the held row when the link ends, a row when it is back, one file. |
| `worker/scan.ts` | X7: `PortScan`, the core's ports: sources, port records, the scan, retries, how a link's end is settled (F4, D48). C6a: ports a hidden instrument is on (`PortRec.hidden`, a `WeakMap` of port objects for the visit, or a simulated port's `known` key) are never opened, retried or listed in `ports`; `hideOn`, `shown`, `recOf`, `drop`; `ScanHost.hidden(key)`, `seenHidden(rec, identity)`. G3: `want` (the keys of `reconnect`): the scans without a key bind only those; another instrument is given `SYST:LOC` and its port `released` (`LinkRouter.adopt`'s `skip`, `Adopted` `skipped`) until Connect all, Add instrument or the simulated bench clear it (`reconnect.test.ts`). |
| `worker/hidden.ts` | C6a ([notes-C6a.md](notes-C6a.md)): `hiddenRecord`, `listedHidden`, `hiddenViews` (the Settings list), `dropPermission` (the port's `forget()`, a problem when the browser has none). The commands are `BenchCore.hide`, `show`, `forgetHidden`, `seenHidden`. |
| `worker/tools.ts` | K1: `BenchTools` (the commands of B1b and B2, reached from `BenchCore.run`'s `default:` by one line), `ToolHost` (the scan's host plus `scan`, `remembered`, `open()`, `save()`; K2: `store()`, `recovered()`; M1: `stop(keys?)`, the core's Stop; X9: `realAllowed`, from `CoreConfig.realAllowed`, default `REAL_ACTIONS_ALLOWED`; the unit tests' rig gives every action, `lock.test.ts` its own), `ToolExtra`; K2: `folder: FolderCopy`, `end()` (the core's shutdown awaits it before closing the store; M1: it cancels the stop times first). M1: `plans: LogPlans`, `stops: StopTimes`, `log(plan)` (called by the core's `log` before it starts or stops anything), `views(list): number \| null` (fills the views' plan fields and stop times, returns the run's). M3: `combiner: Combiner` and the `combine` case; M5: `stick: StickFiles`, the `stick` case, `clocks.blocked` and the console refused while it runs; `end()` stops a combined file being made first. Each later command gets a file of its own and a `case` here. |
| `worker/plans.ts` | M1 (D70, D71): `LogPlans` (`get(key)`, `options(key)` for a new `MeterLog`/`SupplyLog`, `set(plan)` for `log { plan }`: all checked by `planRefusal` before any is taken; a `plan` events line per change; `views(list)`: `plan`, `logPlan` and `estimateBytesPerHour` of the plan from the last reading); BL530: `setLevels(levels)` for `plans`: `get(key)` falls back from `log { plan }`'s to the key's, the model's and the tool's level; L1: `pace(key)` sets the drivers' `setEvery` (an interval plan's ms while its log runs, else 0), called by the core at every `setLogging` and bind and after a plan applies. |
| `worker/stopAfter.ts` | M1 (D25, D69): `StopTimes` (`set(keys, at)`, `at()`, `of(key)`, `prune()`, `end()`): the run's and each instrument's stop time as a timer on the worker's clock, looked at again every hour so it comes at its time on the PC's clock (notes-R5.md); at its time a `scheduled-stop` line, then the host's `stop(keys)`. |
| `worker/folder.ts` | K2 (D43, D68): `FolderCopy` (`set(handle)`, `save(session, id)`, X9: `whole(id)` (a stick or combined file of this session to the folder once whole, when one is set; a failure is the folder's state), `view(): FolderView \| null`, `end()`), `FolderHost`, `COPY_INTERVAL` (10 000 ms). Starts and stops the serial monitor's `DiskCopy` (`lib/serial/logger/copy.ts`, unchanged) with the folder, turns its progress and errors into `copy` waits, `problems` and `FolderView`, and saves finished or recovered files (`joinLog`, `pickTarget`). |
| `worker/combine.ts` | M3 (D73, D78): `Combiner` (`run(files, rateMs): Promise<CombineReply>`, one at a time; `end()` stops one being made at shutdown, which drops it), `CombineHost`, `combineNameRefusal(name)`. Checks every file named before any is read (this session's: not open, awaited until released; or one found on load, up to its last whole line), makes `Combined_<date>_<time>.csv` (kind `combined`) with `store.create(…, whole)` (X9: in the browser only, to the folder through `CombineHost.toFolder` once whole) and streams `combineFiles` (lib/bench/log/combine.ts) into it; a failed or stopped one is closed and deleted.; BL538: `cancel()` for `combine { action: 'cancel' }` (`combineFiles` stops at its next slice or input read; rejects "Cancelled."), `slicing` (the unit tests' `sliceMs` and `pause`). |
| `worker/stick.ts` | M5 (D76): `StickFiles` (`run(key, action, where, name)`, `busy(key)`, `end()`, X9: `toFolder(id)` set by tools.ts; a meter that is not simulated is refused by D81's lock), `clashName`: the `stick` command ([modules-files.md](modules-files.md)). |
| `worker/console.ts` | K1 (D64): `consoleQuery(host, key, line)`, `CONSOLE_TIMEOUT_MS` (1000). |
| `worker/names.ts` | K1 (D65): `Nicknames` (`get`, `set`, `delete`, `load(remembered)`, `into(remembered)`), `cleanNickname`, `nicknameRefusal`, `NICKNAME_MAX` (24). |
| `worker/stream.ts` | K1 (D67): `streamStop(host, portId)`, `STREAM_STOP_LINE`, `STREAM_QUIET_MS` (300), `STREAM_DRAIN_MAX_MS` (2000), `STREAM_WRITE_MS` (1000). X9: refused with nothing sent for a port without the HMC8012's USB id (`HMC8012_USB`) and, by D81's lock, for one that is not simulated. |
| `worker/state.ts` | The core's records, the power-cycle rules, how a link ended (`linkEnd`, X2), records → views, the remembered list and file lookups. C6a: `Remembered.hidden`, `simulated`, `forgetPort`, `gone` (only `true` is read; a file of before C6 loads as before). BL526: `queriesOf(driver)`, the driver's `policy.console` in its order, one frozen array per driver, in every view and `absentView`. |
| `worker/diagnostics.ts` | X2: `Diagnostics` (each instrument's ring of diagnostic entries since connect, counts, acknowledge marks), `meterNotes`, `supplyNotes` (driver events → entries), `DIAG_MAX` (2000), `DIAG_KINDS`, `isWarning`. BL556: `DiagNote.count` (what the entry adds to `counts`, 1 when absent). BL566a: a meter's `sensor` event, a `fault` when SENSOR? starts, a `settings` note when it ends. |
| `worker/rxerrors.ts` | BL556: `RxErrors` (owned by `PortScan` as `scan.rx`; every port's receive errors, folded per source, port and error name: the first written at once, the rest of each `RX_FOLD_MS` (10 000) counted into one `folded=yes; count=<n>` line when it ends, and written at the worker's shutdown by `flush()` before the logs stop), `RxHost`, `RxDetails`. Each line is a diagnostic entry `rxError` (a warning; its `count` added to `counts`, so the count is every error) of the bound instrument, an events line `rx-error` (source `session` while the port holds no instrument, then no entry) and, while the debug log's `links` is on, a `links` line `rx-error` (`BenchDebug.rxError`, through `ScanHost.rxDebug`). |
| `worker/debuglog.ts`, `worker/debugprobes.ts` | G2: the opt-in debug log (`BenchDebug`, `tools.debug`; its storage, links and scpi probes on `Journal.timing` and `ScpiSession.tap`; files in the root's `debug/`): [../debug-log/modules.md](../debug-log/modules.md), "Instrument control's worker". |
| `worker/debug.ts` | X2: `debugReport(input)` ("Copy debug", a pure function of the core's state), `instrumentExtra(inst)`, `DEBUG_ENTRIES` (200). |
| `worker/ports.ts` | `PortHandle` (C6a: optional `known` key, `forget(): Promise<boolean>`; BL556: `rxErrors`, set by the scan when it first lists a port, and `RxError { name; t; message }`), `PortSource` (what the core opens), `Metered` (latency), `withTimeout`. |
| `transport/webserial.ts` | Web Serial ports as `PortSource`, over `lib/serial/port.ts` `SerialLink` unchanged. C6a: `SerialPortHandle.forget()` (false when `SerialPortLike.forget`, now optional there, is absent). BL556: `SerialLink`'s `error` events (a receive error the link went on after) go to `SerialPortHandle.rxErrors`, stamped on the bench clock. |
| `sim/bench.ts` | `SimBench`: two simulated meters and two supplies as a `PortSource`. K3: `streaming` starts the second meter streaming (the browser check of Stop the stream). M6a: `ownLog`, the second meter's own log runs. BL566a: `sensor` (`SimTest` `sensor`), both meters on SENSOR (°F; 4W with SENSOR?, `simSensor`). C6a: `SimPort.known` (simulated ports only), `forget()` and `forgets`. |
| `worker/core.test.ts`, `worker/gaps.test.ts` (steps G1 and X2), `transport/webserial.test.ts`, `worker/rxerrors.test.ts` | Unit tests (core.test.ts has X7's three for findings 9 and 10; BL556: the four receive errors on a stand-in port reach `rxErrors` and the link goes on, and in the core each is a count, a warning and one events line, a burst is folded, and what is counted is written at the shutdown). |
| `worker/scanlist.test.ts` | BL523: a port list (the sim's, and a Web Serial whose `getPorts()` never resolves) that never answers: each scan ends at `LIST_TIMEOUT_MS`, later scans run. |
| `worker/folder.test.ts` | K2's unit tests on the in-memory file system (`fakefs` `MemDir`, a guarded folder that refuses with NotAllowedError): a 25-minute run, refusal and reconnect, files before the folder, another folder or none, recovered files. |
| `worker/console.test.ts`, `names.test.ts`, `stream.test.ts` | K1's unit tests through the protocol (and `scpi/action.test.ts` for the gate); each ends by checking every line the simulators received. |
| `worker/stick.test.ts` | M5's tests through the client (modules-files.md). |
| `worker/compress.ts`, `compress.test.ts`, `compressLive.test.ts`, `compressPolicy.test.ts` | BL552: `Compressor` (`BenchTools.compress`): compression in the worker, per file type since BL558; modules-files.md, "Compressed files" and "Per file type". |
| `worker/combine.test.ts` | M3's test through the client: every refusal, the stored file and its wait, every cell against the inputs as the plotter's readers give them, files found on load.; BL538: Cancel at the first slice leaves no file, and the next combine works. |
| `worker/hidden.test.ts` | C6a's tests through the client: hide connected and absent, the `*IDN?` + `SYST:LOC` refusal and no reopen in the visit, show, forget the port, forget completely, simulated, an old `instruments.json`. |
| `worker/testrig.ts` | The core tests' rig: `makeRig`, `connected`, `Rig`, `M1`, `M2`, `S1`, `S2`, `SERIALS`, `BENCHES`, `kinds`, `count`, `values`. `ppm`: the PC's clock leaves the worker's (`drift.test.ts`). |

## What the page does

```ts
import { openBenchClient } from '../../lib/bench/worker/spawn';
const client = openBenchClient();          // throws in plain words without workers or private storage
const stop = client.subscribe((view) => setView(view));   // called now and after every message
await client.start();                      // storage + recovery; sends nothing to any instrument
// on a click: await navigator.serial.requestPort({ filters: REQUEST_FILTERS })   (transport/webserial.ts)
await client.connect();                    // "Connect all": every granted instrument port
await client.startLog();                   // all; or startLog([key])
const { blob, name } = await client.download(file.session, file.id);   // then offerDownload(blob, name)
await client.shutdown();                   // on leaving: stops, restores, closes files, terminates
```

The worker reaches ports through its own `navigator.serial.getPorts()`: the page only asks for the permission
(`requestPort` needs the click) and then calls `connect()`. Nothing is posted about the port.

### `BenchClient` (`worker/client.ts`)

- `new BenchClient(worker: WorkerLike)`; `WorkerLike { postMessage(command); onmessage; onerror; terminate() }`.
- `view: BenchView`, `subscribe(fn: (view: BenchView) => void): () => void`, `logging: boolean`.
- `interface BenchView { state: Snapshot | null; live: ReadonlyMap<string, LiveView>; logging: boolean; error: string | null }`:
  a new object per message (usable as React state). `live` holds the newest numbers per instrument key, from the
  last snapshot or a later `live` message. `logging`: hold the page's Web Lock and wake lock while true (D38, D51).
  `error`: an error nobody caught in the worker, or the worker died (then every command rejects).
- Commands, each a promise that resolves when done (the view already shows the result) and rejects with the
  worker's reason: `start()`, `connect(key?)`, `simulate(on)`, `disconnect(key?)`, `startLog(keys?, plan?)` (M1: `plan`
  a `Record<key, LogPlan>`), `stopLog(keys?)`, M1 `stopAfter(at: number | null, keys?)`,
  `panel(key, pause)`, `note(text)`, `download(session, id): Promise<{ blob; name }>`, `remove(session, id)`,
  `forget(key)`, `stopAll()`, `shutdown()`; since K1 `console(key, line): Promise<ConsoleReply>`, `nickname(key, name)`,
  `streamStop(port)`; since K2 `folder(handle | null)`, `folderSave(session, id)`; since M3 `combine(files: FileRef[], rateMs): Promise<CombineReply>` (BL538: `combineCancel()`); BL530: `plans(levels)`; since M5 `stickList(key, where)`, `stickRead(key, where, name)`, `stickCancel(key)`; since X2 `diagnostics({ key?, since?, limit? }): Promise<DiagnosticsReply>`,
  `ackDiagnostics(upTo, key?)`, `debug(entries?): Promise<DebugReport>` (these three work in any boot state).
- `benchSupport(env = globalThis): { worker; storage; serial; message: string | null }`: `message` says why the tool
  cannot run at all; `serial: false` means only the simulated instruments work. Sync access handles can only be
  tested in the worker: without them `start()` rejects and `state.boot` is `failed`.

## Commands (`Command`, page → worker)

Moved to [modules-worker-commands.md](modules-worker-commands.md) (BL530, 2026-12-17: this part was at the 40 kB
budget): every command, its fields and what it does.

## Messages (`WorkerMessage`, worker → page)

- `{ type: 'state'; state: Snapshot }`: when the structure changed. `{ type: 'live'; t; live: LiveView[] }`: when
  only numbers moved. Together at most one per 100 ms (`liveMs`), whatever the meters do.
- `{ type: 'done'; … }` as above; `diagnostics?` and `debug?` on the answers of those commands (`PROTOCOL` 3 since X2); `combined?` on `combine`'s (M3). `{ type: 'fatal'; message }`: an error nobody caught (also in `Snapshot.problems`).

### `Snapshot`

`version`, `seq` (counts up), `t` (Unix ms), `boot: 'starting' | 'ready' | 'failed' | 'ended'`,
`session: string | null`, `serial` (Web Serial exists in the worker), `simulated` (the simulated bench is on),
`armed` ("Connect all" holds), `logging` (any instrument logging), `logSince: number | null` (Unix ms since when
logging has gone on without a break: the run's elapsed time; G1), `runAll` (the run was started with "Start all" and
is going; G1), `busy: BusyView[]`, `ports: PortView[]`,
`instruments: InstrumentView[]`, `files: FileView[]`, `live: LiveView[]`, `folder: FolderView | null` (K2; null: no
folder, the default), `stopAt: number | null` (M1, D69: Unix ms when the whole run stops by itself; null: none),
`problems: string[]` (storage errors and uncaught errors, newest last).

- `FolderView { name; state: 'copying' | 'refused' | 'failed'; error: string | null; since; last: number | null; files; behind }`
  (K2, D68): the folder's own name; `refused` when the browser took the permission away (NotAllowedError or
  SecurityError: show "Reconnect folder", which posts the same handle again), `failed` for another error (tried again
  every 10 s and on reconnect); `error` the English text (also once in `problems` per change of state); `since` the
  Unix ms it was set, `last` of the last part, join or save written; `files` going to it and not yet whole there,
  `behind` their bytes not yet in it. The first copy that works after an error also joins the files that closed
  meanwhile, so the state goes back to `copying` by itself when the permission returns while a file is open.

- `BusyView { id; what; key: string | null; done; total; since }`: a wait to show. `what`: `storage`, `recovering`
  (boot), `connecting` (`done`/`total` ports), `reading-state` (`key`), `panel` (`key`), `stopping` (`done`/`total`
  instruments), `download`, `deleting` (`key` = file id), `shutdown`; K1: `console` (`key`), `stream-stop` (`key` = port id); M3: `combine` (`key` null, `done`/`total` input rows read); M5: `stick-list`, `stick` (`key` the meter; modules-files.md; M6b: `cancelling` once Cancel was pressed); K2: `copy`
  (`key` = file id, BL527: `session` its session; `done`/`total` bytes: a catch-up in parts, a join of several parts or 8 MiB chunks, a save; a
  routine part every 10 s is no wait). `total` 0: not countable. `since` Unix ms.
  Waits shorter than a message interval may never appear.
- `PortView { id; label; usb; simulated; status; message; key; since }`. `label`: `USB 0aad:00ff (1)` or
  `simulated HMC8012 (1)`. `status`: `free`, `opening`, `identifying`, `bound`, `streaming` (a meter left
  streaming: nothing was sent, the port closed again), `silent`, `unknown`, `duplicate`, `failed` (in use
  elsewhere), `frozen` (D48: never opened again), `released` (closed by Disconnect).
- `InstrumentView { key; model; serial; firmware; driver; simulated; status; message; port; usb; logging; loggable; file; since; lastSeen; losses; meter: MeterState | null; supply: SupplyState | null; estimateBytesPerHour }`.
  `key` is `<model>:<serial>`. X2: `message` is what the status word does not say, '' for `lost`, `notAnswering` and
  `frozen` (the words are the page's); `reason: LinkReason | null` why the link ended (`unplugged`: its port went
  away, `linkLost`, `noAnswer`, `stuck`: frozen); `raw` the browser's, instrument's or driver's own text behind it
  (for the diagnostics, not the main line); `diag: DiagSummary { total, warnings, unseen, last, acked }` (the warning
  mark is `unseen` > 0). `status`: `absent` (remembered, not seen this visit), `starting` (state being
  read), `connected`, `paused` (front panel), `lost` (looked for again), `notAnswering` (link closed, tried again
  up to 5 times), `frozen` (its port is still there and did not close: never for a port that went away, F4),
  `stopping`, `disconnected`. `message`: the last fault or close message. `nickname` (K1, D65): the visitor's name,
  '' when none. `file`: the
  data file being written. `meter` / `supply`: the drivers' own state shapes ([modules.md](modules.md)).
  `estimateBytesPerHour`: the size shown before a start (D22); M1: for `plan`, from the last reading when there is one
  (`estimateBytesPerHour` of `lib/bench/log/plan.ts`; rows only, not the header). M1 (D70, D71): `plan: LogPlan` the
  rate and format the next start uses, `logPlan: LogPlan | null` the ones its log is written with now (null while it
  does not log; different from `plan` after a change during a log: "applies at the next start"), `stopAt: number |
  null` its own stop time (D69). `loggable` (G1): a log of it can be started now (it
  has a driver and is `starting`, `connected`, `paused`, `lost` or `notAnswering`): the page's Start buttons use it. M6b (BL537): `files` true while its files are listed or read (`loggable` then false; `tools.guard` refuses Start, Pause reading and Disconnect).
- `FileView` = `StoredFile` ([modules.md](modules.md) `store.ts`) + `current: boolean` (this session's; false:
  found on load). `session` + `id` is the key for `download`, `remove` and `folderSave`. Download is offered for
  `ready` and `interrupted` only, whatever the folder copy did (D49). K2: `toFolder`, `target`, `copied`, `saved`
  ([modules.md](modules.md) `store.ts`): offer "Save to folder" for `ready`/`interrupted` files that are not
  `saved` (and for `saved` ones as "Save again") while a folder is set. Sizes of files being written are as of the snapshot; `LiveView.fileBytes` moves.

### Diagnostics (X2)

- `DiagEntry { seq; t (Unix ms); key; kind: DiagKind; warning; message (site's words, English); raw; command: string | null }`.
  `seq` counts over all instruments. Kinds: `connect`, `back`, `state`, `settings`, `missed` (a timeout, `command`
  set; a note such as "It came 1.2 s after the meter's own logging started." in its message, D61), `fault`, `hold`,
  `holdEnd` (HOLD as the meter reports it: none does yet, D60), `errorQueue` (`raw` the entry), `trip` (a trip;
  its clearing is `settings`, review 3 11a), `panel`, `panelEnd`, `lost`,
  `notAnswering`, `frozen`, `portGone` (its port went away after the link had ended), `disconnect`, `console` (K1: a
  console query, not a warning; the page's word `bench.diag.k.console` is in `lib/ui/i18n/benchB1b.ts`), `rxError`
  (BL556, `PROTOCOL` 14: receive errors on its Web Serial port, one entry per error or per 10 s of them folded,
  worker/rxerrors.ts; `raw` the browser's text). Warnings: `missed`, `fault`, `errorQueue`, `trip`, `lost`,
  `notAnswering`, `frozen`, `rxError`.
- `DiagnosticsReply { t; seq; instruments: DiagInstrument[] }`, `DiagInstrument = DiagSummary & { key; since (Unix ms of the
  first entry); counts: Record<DiagKind, number> (never reset); dropped; entries (oldest first) }`.
- `DebugReport { kind: 'bench-debug'; format: 1; protocol; (`DebugInstrument` has `nickname` since K1) t; iso; clock { wall, stamp, offsetMs }; session { id, boot,
  serial, simulated, armed, logging, logSince, runAll, busy, problems, files }; ports; instruments: DebugInstrument[] }`;
  `DebugInstrument`: identity, port, status, reason, message, raw, times, `paused`, `state`, `reading { t, ageMs, text,
  value | null, channels, anyLive } | null`, `counters`, `latency`, `driverStats`, `link { status, sent, replies,
  timeouts, refused, strayBytes } | null`, `logging { on, file, rows, bytes, fileRows, fileBytes, rowsPerSecond,
  bytesPerHour }`, `diagnostics` (as `DiagInstrument` without `key`). Plain JSON; no file contents.

### `LiveView`

`key`, `t` (Unix ms of the last reading, 0 before the first), `ageMs` (when the message was made; the page counts
on from `t`), `text` and `value` (meter: the reply as sent and its number, NaN for over range), `channels` (supply:
U1, I1, U2, I2 as sent, null for a channel that is off; null for a meter), `anyLive` (supply), `readings` (since the
worker started), `perSecond` (readings, over the last 1 to 2 s), `rowsPerSecond` (rows written to its files over the
same time, 0 when nothing is logged or written; G1), `rows`, `bytes` (this session), `fileRows`, `fileBytes` (the
current file), `bytesPerHour` (at the rate so far), `latencyMs`, `latencyMaxMs` (send to first reply byte, of the
present link), `polls`, `held` (meter readings kept while the value did not change), `timeouts` (queries without a
reply), `faults`, `relocks`, `skipped`.

## `worker/core.ts`

- `class BenchCore`: `new BenchCore(config: CoreConfig)`, `handle(command)`, `fail(message)`, `snapshot()`, `logging`.
- `interface CoreConfig { clock; post(message); root(): Promise<DirLike>; pair(): ClockPair; zone; held?(): Promise<Set<string>>; lock?; ports: PortSource | null; sim(clock): PortSource; flushMs?; liveMs? (100) }`.
- `REMEMBERED_FILE` (`instruments.json` in the bench root), `STOP_TIMEOUT_MS` (1500); re-exported from `scan.ts`:
  `RETRY_MS`, `RETRY_MAX`, `PORT_TRIES`, `OPEN_TIMEOUT_MS`, `GONE_LIST_MS`.
- `meterPowerCycled(before, now)`, `supplyPowerCycled(before, now)` (from `state.ts`).
- K1: `run`'s `default:` hands every command the core does not handle to `BenchTools.run` (tools.ts); the core passes
  the nicknames to `connect`/`present` lines, the views and `instruments.json` (`tools.names`).
- K2: the tools' host also has `store()` and `recovered()`; `shutdown` awaits `tools.end()` (the joins of the files
  it just closed) before closing the store; `snapshot` takes `folder` from `tools.folder.view()`.
- M1: one line each: the tools' host has `stop: (keys) => this.setLogging(false, keys)`; `log` calls
  `tools.log(cmd.plan)` first; `onBound` makes a new log with `tools.plans.options(key)`; `snapshot` calls
  `tools.views(instruments)` (its return is `stopAt`).
- What stays in the core: commands, boot and recovery, the remembered list, `onBound` (an instrument's driver and
  log wired to a bound link), `startDriver`, `dropLink`, `onUnbound` (lets go of the session and drivers, moves
  `i.gen` on, then `PortScan.unbound`), logging, pause, release, stop, files, the throttled messages and `snapshot`.

## `worker/scan.ts` (X7: moved out of `core.ts`)

- `class PortScan`: `new PortScan(host: ScanHost)`; `srcs`, `ports` (handle → `PortRec`), `byId` (port id → `PortRec`),
  `scans` (the queue of scans), `retryN`, `armed`; `add(source, sim): Src`, `remove(src)`, `halt()` (disarm all, call
  off the next look, resolve after the scan under way), `dispose()`, `views(): PortView[]`, `scan(auto, only, key?)`,
  `autoScan()`, `set(rec, status, message)` (a port's status; the error line in the events file), `planRetry()`,
  `reopen(rec, before)` (K1: one port opened again now, in the queue of scans, with `before` run on its new session
  ahead of the identity; a throw marks the port `failed` and rejects),
  `unbound(i, rec, info, frozen, t)`.
- `interface ScanHost { clock; insts; ready(); router(); events(); note(key, n); setStatus(i, s); problem(text); touch(); wall(t); begin(...); end(b) }`:
  what the ports need of the core (the core passes closures over its private methods).
- `RETRY_MS` (300, 1000, 2000, 5000), `RETRY_MAX` (60), `PORT_TRIES` (5: opens in a row that did not bind; the core's bind sets `rec.tries` to 0 again, BL547), `SLOW_MS` (300 000, 600 000, 900 000) and `SLOW_EACH` (5): BL547's slow tries of a lost or not-answering instrument's port after that (`slowDue` from `PortRec.at`, one timer in `planSlow`, never given up; `nextTry(i)` gives `InstrumentView.nextTry`), `OPEN_TIMEOUT_MS` (5000), `GONE_LIST_MS`
  (1000: how long the list is given to say whether an ended link's port is still there), `STUCK` (the frozen text).
- The scan: lists each armed source (BL523: within `LIST_TIMEOUT_MS`, 5000, as `note()` does; a list that does not answer is one `problems` line, `LIST_LATE`, and the scan goes on without that source), drops the records of ports no longer listed (an instrument whose link had ended,
  that was not answering or, since X7, was frozen there becomes `lost`/`unplugged` with a `portGone` entry; a frozen
  one also gets `suspect` and a loss), adds new ports and opens the eligible ones (`tryPort`: open, identify through
  `LinkRouter.adopt`, bound or marked duplicate/streaming/silent/unknown/frozen; C6a: a hidden one (`RouterOptions.refuse`) gets `SYST:LOC` and is closed, `Adopted.kind` `hidden`).
- A link's end (`unbound`): the visitor's close, the fault flag and the raw text are taken at once (review 3, finding
  10); a close by the visitor or a plain end settles now, else after `gone` (the browser's `left`, or the list within
  `GONE_LIST_MS`; a list that hangs or fails counts as still there). `settle` uses `linkEnd` and writes the
  instrument's status, reason, raw text and `suspect` only while `i.gen` is unchanged (no new life bound since); the
  events line, the diagnostic entry and the loss count are written either way. A frozen end asks for another look
  (`autoScan`), so a port that has left after all turns it to unplugged (finding 9).
- D48: a port object once marked frozen is kept in a `WeakSet` and never opened again, also when its record was
  dropped and the object is listed again.

## `worker/ports.ts`, `transport/webserial.ts`, `sim/bench.ts`

- `interface PortHandle { id; label; usb; simulated; frozen; left?; open(): Promise<Transport> }` (each `open` is a new
  life; `left`, X2: the port went away), `interface PortSource { list(): Promise<PortHandle[]>; watch(fn): () => void; dispose?() }`.
- `class Metered implements Transport, TransportSink` (`last`, `max` ms), `withTimeout(clock, promise, ms, message)`.
- `class SerialPorts implements PortSource`: `new SerialPorts(serial: SerialApi, { clock?, signalPollMs?, closeRaceMs?, vendors? })`;
  lists granted, plugged-in ports of vendor `INSTRUMENT_VENDOR` (0x0AAD) only. `class SerialPortHandle` (`port`,
  `opens`, `left`, `gone()`; X2: a close race lost by a port that left does not make it frozen, and a listed port is no
  longer `left`). `REQUEST_FILTERS` (for the page's `requestPort`), `SIGNAL_POLL_MS` (5000), `CLOSE_RACE_MS` (2000).
- `class SimBench implements PortSource`: `new SimBench(clock, { serials?, simulated?, rate?, periodMs?, wall?, zone?, clocks? })`
  (M4: `clocks` four `SimClock { offsetMs; ppm }`, default `SIM_CLOCKS`, the owner's measured +15.716 s/+76 ppm,
  −6.116 s/−25, −7.642 s/−33, −8.995 s/−14; `wall` the PC's Unix ms of a stamp, default the stamp);
  `meters`, `supplies`, `ports: SimPort[]`, `changed()`, `commands()`, `dispose()`; `simBench(clock, options?)`.
  `class SimPort implements PortHandle` (`device`, `transport`, `present`, `left`, `opens`, `frozen`; X2: after it was
  away a new open is allowed although the old, hung transport never closed). Default serials
  `SIM0001` to `SIM0004`; the first supply has its master on, the second off.

## Clocks (M4)

`drivers/clock.ts`, `worker/clocks.ts` (`BenchTools.clocks`, the `clocks` command, `InstrumentView.clock`) and
`sim/rtc.ts` are in [modules-clocks.md](modules-clocks.md).
