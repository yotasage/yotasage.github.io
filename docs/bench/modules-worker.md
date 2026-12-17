# Instrument control (`bench`): the worker, its protocol and the page's client (step E3)

Part of the module map ([modules.md](modules.md)). The page (P1) reads this instead of the code. Decisions and what
is still open: [notes-E3.md](notes-E3.md).

| File | What it does |
| --- | --- |
| `worker/protocol.ts` | The messages both ways and the state's shapes. Types and `PROTOCOL` (5 since step C6a: `hide`, `show`, `forgetHidden`, `Snapshot.hidden: HiddenView[]`; 7 since G2: `debugStart`, `debugStop`, `debugRelay`, `Snapshot.debug: DebugLogView`, `FileView.kind` `debug`, [../debug-log/modules.md](../debug-log/modules.md)). 8 since G3: `reconnect { keys }` (`client.reconnect`); 9 since BL547: `InstrumentView.nextTry`; 10 since BL527: `BusyView.session`. |
| `worker/client.ts` | Page side: `BenchClient` (commands as promises, `subscribe`; C6a: `hide(key, forgetPort)`, `show(key)`, `forgetHidden(key)`), `benchSupport()`. Runs in Node. |
| `worker/spawn.ts` | `spawnBenchWorker()`, `openBenchClient()`: the only file with `import.meta`. |
| `worker/bench.worker.ts` | The worker's shell: real clock, `navigator.serial`, OPFS, uncaught errors to the page. Marker `__BENCH_WORKER__`. |
| `worker/core.ts` | `BenchCore`: commands, boot, identity, drivers, logs, files, throttled state. Framework-free. |
| `worker/scan.ts` | X7: `PortScan`, the core's ports: sources, port records, the scan, retries, how a link's end is settled (F4, D48). C6a: ports a hidden instrument is on (`PortRec.hidden`, a `WeakMap` of port objects for the visit, or a simulated port's `known` key) are never opened, retried or listed in `ports`; `hideOn`, `shown`, `recOf`, `drop`; `ScanHost.hidden(key)`, `seenHidden(rec, identity)`. G3: `want` (the keys of `reconnect`): the scans without a key bind only those; another instrument is given `SYST:LOC` and its port `released` (`LinkRouter.adopt`'s `skip`, `Adopted` `skipped`) until Connect all, Add instrument or the simulated bench clear it (`reconnect.test.ts`). |
| `worker/hidden.ts` | C6a ([notes-C6a.md](notes-C6a.md)): `hiddenRecord`, `listedHidden`, `hiddenViews` (the Settings list), `dropPermission` (the port's `forget()`, a problem when the browser has none). The commands are `BenchCore.hide`, `show`, `forgetHidden`, `seenHidden`. |
| `worker/tools.ts` | K1: `BenchTools` (the commands of B1b and B2, reached from `BenchCore.run`'s `default:` by one line), `ToolHost` (the scan's host plus `scan`, `remembered`, `open()`, `save()`; K2: `store()`, `recovered()`; M1: `stop(keys?)`, the core's Stop; X9: `realAllowed`, from `CoreConfig.realAllowed`, default `REAL_ACTIONS_ALLOWED`; the unit tests' rig gives every action, `lock.test.ts` its own), `ToolExtra`; K2: `folder: FolderCopy`, `end()` (the core's shutdown awaits it before closing the store; M1: it cancels the stop times first). M1: `plans: LogPlans`, `stops: StopTimes`, `log(plan)` (called by the core's `log` before it starts or stops anything), `views(list): number \| null` (fills the views' plan fields and stop times, returns the run's). M3: `combiner: Combiner` and the `combine` case; M5: `stick: StickFiles`, the `stick` case, `clocks.blocked` and the console refused while it runs; `end()` stops a combined file being made first. Each later command gets a file of its own and a `case` here. |
| `worker/plans.ts` | M1 (D70, D71): `LogPlans` (`get(key)`, `options(key)` for a new `MeterLog`/`SupplyLog`, `set(plan)` for `log { plan }`: all checked by `planRefusal` before any is taken; a `plan` events line per change; `views(list)`: `plan`, `logPlan` and `estimateBytesPerHour` of the plan from the last reading). |
| `worker/stopAfter.ts` | M1 (D25, D69): `StopTimes` (`set(keys, at)`, `at()`, `of(key)`, `prune()`, `end()`): the run's and each instrument's stop time as a timer on the worker's clock; at its time a `scheduled-stop` line, then the host's `stop(keys)`. |
| `worker/folder.ts` | K2 (D43, D68): `FolderCopy` (`set(handle)`, `save(session, id)`, X9: `whole(id)` (a stick or combined file of this session to the folder once whole, when one is set; a failure is the folder's state), `view(): FolderView \| null`, `end()`), `FolderHost`, `COPY_INTERVAL` (10 000 ms). Starts and stops the serial monitor's `DiskCopy` (`lib/serial/logger/copy.ts`, unchanged) with the folder, turns its progress and errors into `copy` waits, `problems` and `FolderView`, and saves finished or recovered files (`joinLog`, `pickTarget`). |
| `worker/combine.ts` | M3 (D73, D78): `Combiner` (`run(files, rateMs): Promise<CombineReply>`, one at a time; `end()` stops one being made at shutdown, which drops it), `CombineHost`, `combineNameRefusal(name)`. Checks every file named before any is read (this session's: not open, awaited until released; or one found on load, up to its last whole line), makes `Combined_<date>_<time>.csv` (kind `combined`) with `store.create(…, whole)` (X9: in the browser only, to the folder through `CombineHost.toFolder` once whole) and streams `combineFiles` (lib/bench/log/combine.ts) into it; a failed or stopped one is closed and deleted. |
| `worker/stick.ts` | M5 (D76): `StickFiles` (`run(key, action, where, name)`, `busy(key)`, `end()`, X9: `toFolder(id)` set by tools.ts; a meter that is not simulated is refused by D81's lock), `clashName`: the `stick` command ([modules-files.md](modules-files.md)). |
| `worker/console.ts` | K1 (D64): `consoleQuery(host, key, line)`, `CONSOLE_TIMEOUT_MS` (1000). |
| `worker/names.ts` | K1 (D65): `Nicknames` (`get`, `set`, `delete`, `load(remembered)`, `into(remembered)`), `cleanNickname`, `nicknameRefusal`, `NICKNAME_MAX` (24). |
| `worker/stream.ts` | K1 (D67): `streamStop(host, portId)`, `STREAM_STOP_LINE`, `STREAM_QUIET_MS` (300), `STREAM_DRAIN_MAX_MS` (2000), `STREAM_WRITE_MS` (1000). X9: refused with nothing sent for a port without the HMC8012's USB id (`HMC8012_USB`) and, by D81's lock, for one that is not simulated. |
| `worker/state.ts` | The core's records, the power-cycle rules, how a link ended (`linkEnd`, X2), records → views, the remembered list and file lookups. C6a: `Remembered.hidden`, `simulated`, `forgetPort`, `gone` (only `true` is read; a file of before C6 loads as before). |
| `worker/diagnostics.ts` | X2: `Diagnostics` (each instrument's ring of diagnostic entries since connect, counts, acknowledge marks), `meterNotes`, `supplyNotes` (driver events → entries), `DIAG_MAX` (2000), `DIAG_KINDS`, `isWarning`. |
| `worker/debuglog.ts`, `worker/debugprobes.ts` | G2: the opt-in debug log (`BenchDebug`, `tools.debug`; its storage, links and scpi probes on `Journal.timing` and `ScpiSession.tap`; files in the root's `debug/`): [../debug-log/modules.md](../debug-log/modules.md), "Instrument control's worker". |
| `worker/debug.ts` | X2: `debugReport(input)` ("Copy debug", a pure function of the core's state), `instrumentExtra(inst)`, `DEBUG_ENTRIES` (200). |
| `worker/ports.ts` | `PortHandle` (C6a: optional `known` key, `forget(): Promise<boolean>`), `PortSource` (what the core opens), `Metered` (latency), `withTimeout`. |
| `transport/webserial.ts` | Web Serial ports as `PortSource`, over `lib/serial/port.ts` `SerialLink` unchanged. C6a: `SerialPortHandle.forget()` (false when `SerialPortLike.forget`, now optional there, is absent). |
| `sim/bench.ts` | `SimBench`: two simulated meters and two supplies as a `PortSource`. K3: `streaming` starts the second meter streaming (the browser check of Stop the stream). M6a: `ownLog`, the second meter's own log runs. C6a: `SimPort.known` (simulated ports only), `forget()` and `forgets`. |
| `worker/core.test.ts`, `worker/gaps.test.ts` (steps G1 and X2), `transport/webserial.test.ts` | Unit tests (core.test.ts has X7's three for findings 9 and 10). |
| `worker/scanlist.test.ts` | BL523: a port list (the sim's, and a Web Serial whose `getPorts()` never resolves) that never answers: each scan ends at `LIST_TIMEOUT_MS`, later scans run. |
| `worker/folder.test.ts` | K2's unit tests on the in-memory file system (`fakefs` `MemDir`, a guarded folder that refuses with NotAllowedError): a 25-minute run, refusal and reconnect, files before the folder, another folder or none, recovered files. |
| `worker/console.test.ts`, `names.test.ts`, `stream.test.ts` | K1's unit tests through the protocol (and `scpi/action.test.ts` for the gate); each ends by checking every line the simulators received. |
| `worker/stick.test.ts` | M5's tests through the client (modules-files.md). |
| `worker/combine.test.ts` | M3's test through the client: every refusal, the stored file and its wait, every cell against the inputs as the plotter's readers give them, files found on load. |
| `worker/hidden.test.ts` | C6a's tests through the client: hide connected and absent, the `*IDN?` + `SYST:LOC` refusal and no reopen in the visit, show, forget the port, forget completely, simulated, an old `instruments.json`. |
| `worker/testrig.ts` | The core tests' rig: `makeRig`, `connected`, `Rig`, `M1`, `M2`, `S1`, `S2`, `SERIALS`, `BENCHES`, `kinds`, `count`, `values`. |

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
  `streamStop(port)`; since K2 `folder(handle | null)`, `folderSave(session, id)`; since M3 `combine(files: FileRef[], rateMs): Promise<CombineReply>`; since M5 `stickList(key, where)`, `stickRead(key, where, name)`, `stickCancel(key)`; since X2 `diagnostics({ key?, since?, limit? }): Promise<DiagnosticsReply>`,
  `ackDiagnostics(upTo, key?)`, `debug(entries?): Promise<DebugReport>` (these three work in any boot state).
- `benchSupport(env = globalThis): { worker; storage; serial; message: string | null }`: `message` says why the tool
  cannot run at all; `serial: false` means only the simulated instruments work. Sync access handles can only be
  tested in the worker: without them `start()` rejects and `state.boot` is `failed`.

## Commands (`Command`, page → worker)

Every command has `req: number` and is answered by one `{ type: 'done'; req; ok: true; blob?; name? }` or
`{ type: 'done'; req; ok: false; error }`, sent after the snapshot the command led to.

| `type` | Fields | What the worker does |
| --- | --- | --- |
| `hello` | `version` | Opens the storage, lists files of earlier sessions, loads the remembered instruments. Sends nothing to a port. Another `version` is refused. |
| `connect` | `key?` | Arms every source, opens every granted port that is not bound or frozen, identifies, binds by serial. From then on lost instruments are looked for again. The entry point for connect-on-load (B1b). With `key` (G1): only that instrument, disconnected by hand before: its own port and ports nobody is known on are opened, other hand-disconnected instruments stay closed; rejects when it does not answer. |
| `simulate` | `on`, `test?` | Adds the simulated bench and connects it, or disconnects and removes it. Touches no real port. K3: `test` (`SimTest`, from the page's `#sim-stream` / `#sim-idle`, for the browser harness) `stream` leaves the second simulated meter streaming, `idle` adds the bench without connecting it (Connect all, or Connect on load, then does); M6a: `own-log` (`#sim-ownlog`), the second meter's own log runs. |
| `disconnect` | `key?` | Selection back and `SYST:LOC`, closes the link, closes its file. Without `key`: all, and nothing is looked for again. |
| `log` | `on`, `keys?`, `plan?` | M1 (D70, D71): `plan` (`Record<key, LogPlan>`, `lib/bench/log/plan.ts`) sets the rate and format each named instrument's next start uses (a known key: connected, seen or remembered); all are checked first (`planRefusal`: a mean only as plain CSV, intervals 1, 2, 5, 10, 30, 60 s) and a refused one rejects with nothing started or stopped. Kept for the worker's life; an instrument not named keeps its own (default every reading, HMC). A log not writing yet takes it at once, a log writing keeps its plan until its next stop (`InstrumentView.logPlan` vs `plan`); a change writes a `plan` line (`rate=…; format=…; applies=now|next start`). Before anything starts or stops, the stop times of logs that ended are dropped. Starts or stops logging for those instruments, or all (D25). A stop closes the file; a start after it opens the next `<n>`. With `keys`, an instrument that is not `loggable` is refused; without, such ones are skipped. Without `keys` a start begins a "Start all" run (`runAll`): an instrument that connects while it goes starts logging by itself (an `auto-start` event), except one stopped with `keys` in that run. The run ends when the last log stops. Then the events file is closed too (downloadable at once); events after that are kept in memory and written at the head of the next events file, which a start, a note or a connect opens (G1; [notes-G1.md](notes-G1.md)). |
| `panel` | `key`, `pause` | D41: pause polling and send `SYST:LOC`, or read the state again and go on. Logging stays wanted. |
| `note` | `text` | A `note` line in the events file. |
| `download` | `session`, `id` | The file as a Blob (file-backed, not copied): waits for `released` (D49); refused while the file is open. |
| `remove` | `session`, `id` | Deletes a released file of this session or a recovered one. BL525: refused while a `copy` wait runs for it ("<name> is being copied to the folder: …"). |
| `forget` | `key` | Drops a remembered instrument that is not connected. |
| `hide` | `key`, `forgetPort` | C6a (Remove): hidden first (an identify under way is refused from then on), then released as `disconnect` (the page asks the long-run question before), its log stopped, out of `instruments`, into `instruments.json` with `hidden` (a simulated one with `simulated`). `forgetPort` (not for a simulated one): the port's `forget()` now when it is there, else when it is next identified. Refused while its files on the meter are read (as `disconnect`). |
| `show` | `key` | C6a: a hidden one back as remembered (a simulated one forgotten); its ports are free for the next Connect all or port event. Refused when not hidden. |
| `forgetHidden` | `key` | C6a: a hidden one out of every list with its name; the port's `forget()` now when it is there, else the record waits unlisted (`gone`) until its port is identified. Refused when not hidden. |
| `stopAll` | | Disarms, stops every log, gives every panel back, closes every link. The worker stays usable. |
| `shutdown` | | `stopAll`, then the events file (kept events get a file of their own first) and the storage are closed; `boot` becomes `ended`. |
| `diagnostics` | `key?`, `since?`, `limit?` | X2 (W1): `done.diagnostics: DiagnosticsReply` (below): entries with `seq` > `since`, the newest `limit` per instrument. An unknown `key` is refused. Any boot state. |
| `ackDiagnostics` | `key?`, `upTo` | X2 (W4): the warnings of `key` (all without it) up to `seq` `upTo` are seen; `InstrumentView.diag.unseen` counts only later ones. A mark never moves back. |
| `debug` | `entries?` | X2 (W2): `done.debug: DebugReport` (below), `entries` (200) newest diagnostic entries per instrument. Any boot state. |
| `console` | `key`, `line` | K1 (D46, D64): one read-only query, judged as typed by `ScpiSession.queryOnly` (the driver's `console` list; no `;`, CR, LF or tab, no argument, never `MEAS`, `READ`, `DATA`, `HCOP`, `LOG`) and sent ahead of the polls with a 1 s timeout. Refused (not sent, no line written): rejects with the gate's reason; also refused while the instrument is not connected or is paused for its front panel (proposed). Answered in `done.console: ConsoleReply { sent; text; t (Unix ms); ms (send to reply, 0.1 ms) or null; timeout; errors }`: a timeout resolves with `timeout: true` and the error queue read after it. Each query sent: a `console` events line and a `console` diagnostic entry (not a warning; `command` the line, `raw` the reply or the errors). The events line is kept like any other while no events file is open (G1); the console opens none. Busy `console` (`key`) while it waits. |
| `nickname` | `key`, `name` | K1 (D65): the visitor's name for an instrument that is known (connected, seen this visit or remembered): trimmed, NFC, at most 24 characters (code points), no control character, line break or `;`; '' takes it away. A change writes a `nickname` line (`from=…; to=…`); the same name again writes nothing. Kept in `instruments.json` (`Remembered.name`) for a real instrument, for the visit only for a simulated one; dropped by `forget`. Shown as `InstrumentView.nickname` and `DebugInstrument.nickname`; written as `name=` on `connect` and `present` lines; never in a data file's name or header. |
| `folder` | `handle: FileSystemDirectoryHandle \| null` | K2 (D68): the live copy's folder (picked and granted by the page), or null for none (the default). Files created from then on go to it (`StoredFile.toFolder`); files already there stay in the browser. A part of each such file every 10 s, joined into its D50 name at its close (`pickTarget` adds `-2`… on a clash; the `.parts` folder is removed). The same folder again (`isSameEntry`, or the same object) is "Reconnect folder": nothing is reset and the copy catches up (parts for open files, joins for closed ones). BL525: `folder` events lines (source `session`; events.ts). Another folder: files not yet whole in the old one have their parts there removed (best effort) and start again from their first byte in the new one. None: those files stay in the browser only (`toFolder` false, their parts removed). Rejects only without storage. |
| `folderSave` | `session`, `id` | K2 (D68): saves a finished file whole to the folder, as `target` (a free name, `-2`… on a clash; again gives another copy): a released file of this session that is not going to the folder (or was joined), or a file found on load (an interrupted one up to its last whole line; one a dead session was copying to this same folder is joined from its parts there and the rest of its journal file, under its old `target`). Marks it `saved` (in the dead session's manifest too, with its name). A file of this session going to the folder whose join failed is joined now. Refused: no folder ("No folder is set"), an open file ("still being written: stop its log first", or "is being copied: it is joined in the folder when its log stops"), an unknown file. Busy `copy` (`key` = file id) with bytes. |
| `stopAfter` | `keys?`, `at: number \| null` | M1 (D25, D69): "Stop after" / "Stop at": the run (no `keys`) or each instrument named stops logging at `at` (Unix ms) by itself, exactly as `log { on: false, keys }` (the page's Stop) without the question: a `scheduled-stop` line (source `session` or the key: `at=<local ISO>; stopped=<keys>`), then the files and, when nothing logs any more, the events file close. The time is a timer on the worker's own clock (a monotonic stamp: a throttled or hidden page, or a PC clock set meanwhile, does not move it). Refused: `at` not a number, at or before now, more than 7 days ahead (`stopAtRefusal`), the run when nothing logs, an instrument that does not log or is unknown, an empty `keys`. A time set writes a `stop-after` line (`at=<local ISO>`); null takes it away (`at=none`; nothing is written when none was set). A time ends with the run or the instrument's log (dropped when they stop by any means, before any new start) and with the worker: a reload has none. Shown as `Snapshot.stopAt` and `InstrumentView.stopAt`. |
| `combine` | `files: FileRef[] { session, id }`, `rateMs` | M3 (D20, D73): the combined file of the data files named at one row every `rateMs` of the PC clock (`COMBINE_RATES_MS`: 200, 500, 1000, 2000, 5000, 10 000, 60 000; default 1000 on the page). A column per meter and quantity (`<nickname or model serial> DCV [V]`), four per supply (U1, I1, U2, I2), plain CSV as D71 with `#` lines (the rule, each column's instrument, nickname, reading period and files). Each cell is the instrument's latest row at or before the tick as sent; blank when older than the larger of the rate and 1.5 reading periods (the meter's ADC period, the supply's poll interval, from the file's header), after the last row of its file until the next file's first row, when no number (over range, an off channel), and before its first row; no row where every cell is blank. Answered in `done.combined: CombineReply { session; id; name; rows; columns; bytes; inputRows; skipped; first; last }` once the file is stored and released (`FileView.kind` `combined`; it goes to the folder like any file while one is set). Refused, nothing stored: a rate not in the list, no file or more than 64, a file named twice, an unknown file, a file still being written ("<name> is still being written: stop its log first."), a mean file ("holds the mean over each 10 s: a combined file takes every reading …"), an events or combined file, another model than HMC8012/HMC804x, a header that does not say the instrument, date and UTC offset or reading period, two files of one instrument that overlap in time (found while reading: the half-made file is deleted), another combined file being made. Busy `combine` (`key` null, `done`/`total` input rows). |
| `clocks` | `action: 'measure' \| 'set'`, `keys?`, `supplies?` | M4 (D74, D75): [modules-clocks.md](modules-clocks.md). `done.clocks: ClocksReply { results: ClockResult[] }`, one per key. Busy `clocks` (`key` null, `done`/`total` instruments). M5: refused for a meter whose files are being listed or read. |
| `stick` | `key`, `action: 'list' \| 'read' \| 'cancel'`, `where?: 'EXT' \| 'INT'`, `name?` | M5 (D76, D77): a meter's files, [modules-files.md](modules-files.md). `done.stick: StickReply`. Busy `stick-list` (files counted) and `stick` (bytes of the estimate). While it runs the console refuses that meter. |
| `streamStop` | `port` | K1 (D34, D67): only for a port whose status is `streaming` (else refused, nothing sent): opens it again in the queue of scans (`PortScan.reopen`), sets `STREAM_STOP_POLICY` on the new session, sends `DATA:STREAM 0` through `ScpiSession.action` as the only line, drains until 300 ms quiet (2 s at most), puts the identify list back and identifies as any connect (bound by serial, a driver, a `connect` line, and logging when a "Start all" run goes). Writes a `stream-stop` line (source `session`). Rejects when it still streams after it (the port stays `streaming`, nothing more was sent) or was not identified. Opens the events file as a connect does. Busy `stream-stop` (`key` = the port id). |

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
  console query, not a warning; the page's word `bench.diag.k.console` is in `lib/ui/i18n/benchB1b.ts`). Warnings:
  `missed`, `fault`, `errorQueue`, `trip`, `lost`, `notAnswering`, `frozen`.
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
