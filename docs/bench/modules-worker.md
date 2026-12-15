# Instrument control (`bench`): the worker, its protocol and the page's client (step E3)

Part of the module map ([modules.md](modules.md)). The page (P1) reads this instead of the code. Decisions and what
is still open: [notes-E3.md](notes-E3.md).

| File | What it does |
| --- | --- |
| `worker/protocol.ts` | The messages both ways and the state's shapes. Types and `PROTOCOL` (2 since step G1). |
| `worker/client.ts` | Page side: `BenchClient` (commands as promises, `subscribe`), `benchSupport()`. Runs in Node. |
| `worker/spawn.ts` | `spawnBenchWorker()`, `openBenchClient()`: the only file with `import.meta`. |
| `worker/bench.worker.ts` | The worker's shell: real clock, `navigator.serial`, OPFS, uncaught errors to the page. Marker `__BENCH_WORKER__`. |
| `worker/core.ts` | `BenchCore`: ports, identity, drivers, logs, files, throttled state. Framework-free. |
| `worker/state.ts` | The core's records, the power-cycle rules, how a link ended (`linkEnd`, X2), records → views, the remembered list and file lookups. |
| `worker/diagnostics.ts` | X2: `Diagnostics` (each instrument's ring of diagnostic entries since connect, counts, acknowledge marks), `meterNotes`, `supplyNotes` (driver events → entries), `DIAG_MAX` (2000), `DIAG_KINDS`, `isWarning`. |
| `worker/debug.ts` | X2: `debugReport(input)` ("Copy debug", a pure function of the core's state), `instrumentExtra(inst)`, `DEBUG_ENTRIES` (200). |
| `worker/ports.ts` | `PortHandle`, `PortSource` (what the core opens), `Metered` (latency), `withTimeout`. |
| `transport/webserial.ts` | Web Serial ports as `PortSource`, over `lib/serial/port.ts` `SerialLink` unchanged. |
| `sim/bench.ts` | `SimBench`: two simulated meters and two supplies as a `PortSource`. |
| `worker/core.test.ts`, `worker/gaps.test.ts` (steps G1 and X2), `transport/webserial.test.ts` | 25 unit tests. |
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
  worker's reason: `start()`, `connect(key?)`, `simulate(on)`, `disconnect(key?)`, `startLog(keys?)`, `stopLog(keys?)`,
  `panel(key, pause)`, `note(text)`, `download(session, id): Promise<{ blob; name }>`, `remove(session, id)`,
  `forget(key)`, `stopAll()`, `shutdown()`; since X2 `diagnostics({ key?, since?, limit? }): Promise<DiagnosticsReply>`,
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
| `simulate` | `on` | Adds the simulated bench and connects it, or disconnects and removes it. Touches no real port. |
| `disconnect` | `key?` | Selection back and `SYST:LOC`, closes the link, closes its file. Without `key`: all, and nothing is looked for again. |
| `log` | `on`, `keys?` | Starts or stops logging for those instruments, or all (D25). A stop closes the file; a start after it opens the next `<n>`. With `keys`, an instrument that is not `loggable` is refused; without, such ones are skipped. Without `keys` a start begins a "Start all" run (`runAll`): an instrument that connects while it goes starts logging by itself (an `auto-start` event), except one stopped with `keys` in that run. The run ends when the last log stops. Then the events file is closed too (downloadable at once); events after that are kept in memory and written at the head of the next events file, which a start, a note or a connect opens (G1; [notes-G1.md](notes-G1.md)). |
| `panel` | `key`, `pause` | D41: pause polling and send `SYST:LOC`, or read the state again and go on. Logging stays wanted. |
| `note` | `text` | A `note` line in the events file. |
| `download` | `session`, `id` | The file as a Blob (file-backed, not copied): waits for `released` (D49); refused while the file is open. |
| `remove` | `session`, `id` | Deletes a released file of this session or a recovered one. |
| `forget` | `key` | Drops a remembered instrument that is not connected. |
| `stopAll` | | Disarms, stops every log, gives every panel back, closes every link. The worker stays usable. |
| `shutdown` | | `stopAll`, then the events file (kept events get a file of their own first) and the storage are closed; `boot` becomes `ended`. |
| `diagnostics` | `key?`, `since?`, `limit?` | X2 (W1): `done.diagnostics: DiagnosticsReply` (below): entries with `seq` > `since`, the newest `limit` per instrument. An unknown `key` is refused. Any boot state. |
| `ackDiagnostics` | `key?`, `upTo` | X2 (W4): the warnings of `key` (all without it) up to `seq` `upTo` are seen; `InstrumentView.diag.unseen` counts only later ones. A mark never moves back. |
| `debug` | `entries?` | X2 (W2): `done.debug: DebugReport` (below), `entries` (200) newest diagnostic entries per instrument. Any boot state. |

## Messages (`WorkerMessage`, worker → page)

- `{ type: 'state'; state: Snapshot }`: when the structure changed. `{ type: 'live'; t; live: LiveView[] }`: when
  only numbers moved. Together at most one per 100 ms (`liveMs`), whatever the meters do.
- `{ type: 'done'; … }` as above; `diagnostics?` and `debug?` on the answers of those commands (`PROTOCOL` 3 since X2). `{ type: 'fatal'; message }`: an error nobody caught (also in `Snapshot.problems`).

### `Snapshot`

`version`, `seq` (counts up), `t` (Unix ms), `boot: 'starting' | 'ready' | 'failed' | 'ended'`,
`session: string | null`, `serial` (Web Serial exists in the worker), `simulated` (the simulated bench is on),
`armed` ("Connect all" holds), `logging` (any instrument logging), `logSince: number | null` (Unix ms since when
logging has gone on without a break: the run's elapsed time; G1), `runAll` (the run was started with "Start all" and
is going; G1), `busy: BusyView[]`, `ports: PortView[]`,
`instruments: InstrumentView[]`, `files: FileView[]`, `live: LiveView[]`, `problems: string[]` (storage errors and
uncaught errors, newest last).

- `BusyView { id; what; key: string | null; done; total; since }`: a wait to show. `what`: `storage`, `recovering`
  (boot), `connecting` (`done`/`total` ports), `reading-state` (`key`), `panel` (`key`), `stopping` (`done`/`total`
  instruments), `download`, `deleting` (`key` = file id), `shutdown`. `total` 0: not countable. `since` Unix ms.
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
  `stopping`, `disconnected`. `message`: the last fault or close message. `file`: the
  data file being written. `meter` / `supply`: the drivers' own state shapes ([modules.md](modules.md)).
  `estimateBytesPerHour`: the size shown before a start (D22). `loggable` (G1): a log of it can be started now (it
  has a driver and is `starting`, `connected`, `paused`, `lost` or `notAnswering`): the page's Start buttons use it.
- `FileView` = `StoredFile` ([modules.md](modules.md) `store.ts`) + `current: boolean` (this session's; false:
  found on load). `session` + `id` is the key for `download` and `remove`. Download is offered for `ready` and
  `interrupted` only. Sizes of files being written are as of the snapshot; `LiveView.fileBytes` moves.

### Diagnostics (X2)

- `DiagEntry { seq; t (Unix ms); key; kind: DiagKind; warning; message (site's words, English); raw; command: string | null }`.
  `seq` counts over all instruments. Kinds: `connect`, `back`, `state`, `settings`, `missed` (a timeout, `command`
  set; a note such as "It came 1.2 s after the meter's own logging started." in its message, D61), `fault`, `hold`,
  `holdEnd` (HOLD as the meter reports it: none does yet, D60), `errorQueue` (`raw` the entry), `trip` (a trip;
  its clearing is `settings`, review 3 11a), `panel`, `panelEnd`, `lost`,
  `notAnswering`, `frozen`, `portGone` (its port went away after the link had ended), `disconnect`. Warnings:
  `missed`, `fault`, `errorQueue`, `trip`, `lost`, `notAnswering`, `frozen`.
- `DiagnosticsReply { t; seq; instruments: DiagInstrument[] }`, `DiagInstrument = DiagSummary & { key; since (Unix ms of the
  first entry); counts: Record<DiagKind, number> (never reset); dropped; entries (oldest first) }`.
- `DebugReport { kind: 'bench-debug'; format: 1; protocol; t; iso; clock { wall, stamp, offsetMs }; session { id, boot,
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
- `REMEMBERED_FILE` (`instruments.json` in the bench root), `RETRY_MS` (300, 1000, 2000, 5000), `RETRY_MAX` (60),
  `PORT_TRIES` (5), `OPEN_TIMEOUT_MS` (5000), `STOP_TIMEOUT_MS` (1500).
- `meterPowerCycled(before, now)`, `supplyPowerCycled(before, now)` (from `state.ts`).

## `worker/ports.ts`, `transport/webserial.ts`, `sim/bench.ts`

- `interface PortHandle { id; label; usb; simulated; frozen; left?; open(): Promise<Transport> }` (each `open` is a new
  life; `left`, X2: the port went away), `interface PortSource { list(): Promise<PortHandle[]>; watch(fn): () => void; dispose?() }`.
- `class Metered implements Transport, TransportSink` (`last`, `max` ms), `withTimeout(clock, promise, ms, message)`.
- `class SerialPorts implements PortSource`: `new SerialPorts(serial: SerialApi, { clock?, signalPollMs?, closeRaceMs?, vendors? })`;
  lists granted, plugged-in ports of vendor `INSTRUMENT_VENDOR` (0x0AAD) only. `class SerialPortHandle` (`port`,
  `opens`, `left`, `gone()`; X2: a close race lost by a port that left does not make it frozen, and a listed port is no
  longer `left`). `REQUEST_FILTERS` (for the page's `requestPort`), `SIGNAL_POLL_MS` (5000), `CLOSE_RACE_MS` (2000).
- `class SimBench implements PortSource`: `new SimBench(clock, { serials?, simulated?, rate?, periodMs? })`;
  `meters`, `supplies`, `ports: SimPort[]`, `changed()`, `commands()`, `dispose()`; `simBench(clock, options?)`.
  `class SimPort implements PortHandle` (`device`, `transport`, `present`, `left`, `opens`, `frozen`; X2: after it was
  away a new open is allowed although the old, hung transport never closed). Default serials
  `SIM0001` to `SIM0004`; the first supply has its master on, the second off.
