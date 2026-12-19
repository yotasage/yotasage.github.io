# Instrument control (`bench`): module map

Where the code is and what it exports. Read this instead of the code; read a file only for what is not here.
Everything under `lib/bench/` is framework-free (no React, no DOM, no Web Serial types) and runs on an injected
clock. Times are milliseconds on the scale of `stamp()` in `lib/serial/port.ts`. The engine imports nothing of
`lib/serial/`; `lib/bench/log/` imports `lib/serial/logger/` as it is (D32).
**The worker, the page↔worker protocol, the state the page renders and the page's client are in
[modules-worker.md](modules-worker.md)** (step E3: `lib/bench/worker/`, `transport/webserial.ts`, `sim/bench.ts`) with its commands in [modules-worker-commands.md](modules-worker-commands.md).
**The page** (step P1: `pages/instruments/main.tsx`, `components/Bench/`, `styles/Bench.module.css`, the words in
`lib/ui/i18n/bench.ts`) is in [modules-page.md](modules-page.md); for visitors: [howto.md](howto.md).
**The page's view settings and number formats** (step U2: `lib/bench/view/`) are at the end of this file.
**Compressed files** (BL552: `log/gzip.ts`, `worker/compress.ts`, the store's `.gz` files) are in [modules-files.md](modules-files.md).
**Logging modes** (L1: "every x s", on change in every mode) are in [modules-logplan.md](modules-logplan.md).
Notes: [notes-E1.md](notes-E1.md) (engine), [notes-E2.md](notes-E2.md) (logging), [notes-E3.md](notes-E3.md)
(worker), [notes-G1.md](notes-G1.md) (gaps before the real run), [notes-K1.md](notes-K1.md) (console, nicknames, Stop the stream, the action gate), [notes-X1.md](notes-X1.md) (the hold rule, the meter's own
logging, HOLD, CV/CC; X6: D60, D61), [notes-M4.md](notes-M4.md) (clocks), [notes-M5.md](notes-M5.md) (meter files). The real run: [real-run.md](real-run.md), compared
with `scripts/harness/bench/compare/` (its README; D56's bar in `bar.mjs`, [notes-X3.md](notes-X3.md); long levels in `levels.mjs`, [notes-X8.md](notes-X8.md)). Facts about the instruments:
[notes-B1a-R0.md](notes-B1a-R0.md).
**The browser harness** is `scripts/harness/bench/ui/` (its README lists every file and check): `check.mjs` on the
simulated bench (`#sim`), and since step K5 ([notes-K5.md](notes-K5.md)) `check.mjs --serial` on the real Web Serial
path: `check-serial.mjs` (w1–w12), `fake/devices.mjs` (the bench's simulators compiled unchanged as the devices of
the serial monitor's `fakeSerial.js`, and the allow-lists for Node) and `fake/inject.mjs` (the fake in tab and
worker); `check.mjs --og` writes `public/og/instruments.png`.

## Engine (`lib/bench/`, step E1)

| File | What it does |
| --- | --- |
| `clock.ts` | The clock everything takes. |
| `transport/transport.ts` | The link a session needs. |
| `transport/sim.ts` | A simulated link on a fake clock. |
| `scpi/policy.ts` | What may be sent: the read-only lists, and since K1 the action gate (D80). |
| `scpi/session.ts` | One queue per instrument. |
| `drivers/identify.ts` | Who is on a link. |
| `drivers/hmc8012.ts` | The meter, read only, with the D34/D45 poller (the display lag of X1), HOLD and its own logging. BL566a: `MeterState.sensor`, `sensor` events. |
| `drivers/hmc8012sensor.ts` | BL566a: SENSOR's questions and replies, `SensorWatch` (SENSOR? by the stopped count). |
| `drivers/hmc8042.ts` | The supply, read only. |
| `drivers/clock.ts`, `hmc8012files.ts` | M4: clocks (modules-clocks.md); M5: a meter's files (modules-files.md). |
| `links.ts` | Which bytes go where: binding by serial number. |
| `sim/hmc8012.ts`, `sim/hmc8042.ts`, `sim/files.ts` | Simulated instruments (M5: the meter's files). |
| `**/*.test.ts` | Unit tests, 216 in `lib/bench` after M5 (`node scripts/run-unit-tests.mjs lib/bench/<file>.test.ts`). |

### `clock.ts`

- `interface Clock { now(): number; timer(delayMs: number, fn: () => void): () => void }` (`timer` returns a cancel).
- `realClock(): Clock`: `performance.timeOrigin + performance.now()` and `setTimeout`. The worker passes this.
- `class FakeClock implements Clock`: `new FakeClock(start = 0)`, `advance(ms): Promise<void>`, `advanceTo(t)`,
  `run<T>(promise, stepMs = 10, maxMs = 60000): Promise<T>` (advances until the promise settles), `stall(ms)` (R3: a held-up event loop, the timers due meanwhile fire late at its end), `live` (timers not fired or cancelled; tests assert 0 at the end).
- `settle(): Promise<void>` (one turn of the event loop), `prng(seed): () => number` (mulberry32).

### `transport/transport.ts`

- `interface CloseInfo { lost: boolean; message: string }`
- `interface TransportSink { data(bytes: Uint8Array, t: number): void; closed(info: CloseInfo): void }`
- `interface Transport { readonly open: boolean; attach(sink: TransportSink | null): void; send(bytes: Uint8Array): Promise<void>; close(message?: string): Promise<void> }`
  `send` may never settle (a frozen device); `close` may never return either: the session keeps both times.
  `closed` is called once, for a loss (`lost: true`) or after `close()`.

### `transport/sim.ts`

- `interface SimDevice { emit: ((text: string) => void) | null; command(line: string, t: number): string | null; interrupted?(): void }`
- `class SimTransport implements Transport`: `new SimTransport(clock, device, { latency?: number | ((rand) => number), seed?, split?: number, splitGapMs? })`;
  `drop(message?)` (link lost), `freezeWrites(on?)` (writes never finish), `hang()` (writes never finish and
  `close()` never returns), `pull(message?)` (X2: the cable or hub pulled as Chrome shows it: lost with the browser's
  text and a close that never returns), `mute(on?)` (X2: every line taken, none answered), `emit(text)` (bytes
  unasked), `splitNext(offsets: number[])`, `lines`.
  A command sent before the last reply was delivered cancels that reply and calls `device.interrupted()`.
- `measuredLatency(rand)`: the round trips measured on the instruments (median 2 to 3 ms, 1 % up to 41 ms).

### `scpi/policy.ts`

- `interface Policy { readonly allow: ReadonlySet<string>; readonly console: ReadonlySet<string> }`
- `refusal(line, policy): string | null`: the drivers' gate; every `;` part of the line (upper case, leading colon
  off) must be in `allow`. `parts(line): string[]`.
- `consoleRefusal(line, policy): string | null`: the console's gate: one query per line,
  no `;`, no CR or LF (judged before trimming), no argument, never a `MEAS`, `READ`, `DATA`, `HCOP` or `LOG`
  mnemonic, and only a query in `policy.console`.
- `IDENTIFY_POLICY`: `*IDN?` and `SYST:ERR?` only; also the generic driver's list.
- K1 (D80), the action gate: `Policy.actions?: ReadonlySet<ActionName>` (the named actions a link may send; none when
  left out; M4: `clock-set` on both drivers', M5: `stick-*` on the meter's); `type ActionName = 'stream-stop' | 'clock-set' | 'stick-list' | 'stick-read'`;
  `ACTIONS: Record<ActionName, RegExp[]>`, every line each may send as anchored patterns (`stream-stop`: `DATA:STREAM 0`;
  `clock-set`: `SYST:DATE`, `SYST:TIME`, `*OPC?`, `SYST:ERR?`, `SYST:LOC`; the stick ones: modules-files.md; never
  `DATA:LIST?` alone, never `DATA:DEL`); `actionRefusal(name, line, policy)`
  (judged as sent: no trimming, no case change); `STREAM_STOP_POLICY` (the identify list plus `stream-stop`, set on a
  streaming port's session for that one line). M4: `ON_REQUEST` ones (`clock-set`, `stick-*`) also
  need `ScpiSession.grant` (`actionRefusal(…, granted?)`).
- X9 (D81), the lock on the real instruments: `REAL_ACTIONS_ALLOWED: readonly ActionName[]` (empty until the owner's
  first real runs; allowing one is adding its name), `NOT_TRIED` (the refusal), `realRefusal(name, simulated,
  allowed = REAL_ACTIONS_ALLOWED)`, used by `worker/clocks.ts` (set), `worker/stick.ts`, `worker/stream.ts` and the
  page (`view/clocks.ts` `setChoice`, `MeterFiles.tsx`, `BenchTool.tsx`); `HMC8012_USB` (`0aad:00ff`, finding 3: the
  only USB id Stop the stream is offered and sent to; a simulated port gives its device's id, `sim/bench.ts`).

### `scpi/session.ts`

- `class ScpiSession implements TransportSink`: `new ScpiSession(transport, options: SessionOptions)`.
- `interface SessionOptions { clock: Clock; policy: Policy; timeoutMs? (500); drainQuietMs? (50); drainMaxMs? (500); errorTimeoutMs? (500); closeTimeoutMs? (2000); onStatus?(status, info: CloseInfo | null); onStray?(text); onErrors?(errors, command); onEnded?(info: CloseInfo, frozen: boolean) }`
- `type SessionStatus = 'ok' | 'recovering' | 'notAnswering' | 'closed' | 'frozen'`; `status`, `open` (false once
  closed or lost), `frozen`, `queued`, `busy`, `counters { sent, replies, timeouts, refused, strayBytes }`, `lastStray`.
- Driver path (allow-list): `query(command, { timeoutMs?, priority? }): Promise<string>`,
  `ask(command, o?): Promise<Reply>` with `Reply { text; t; tSent }` (`t` = arrival of the reply's last chunk),
  `write(command, o?): Promise<void>` (resolves when sent),
  `submit(command, expectReply: boolean, timeoutMs: number, priority: boolean, sink: ReplySink): void` with
  `ReplySink { reply(text, t, tSent): void; fail(error: ScpiError): void }` (the polling path: no promise),
  `readErrors(o?): Promise<string[]>` (`SYST:ERR?` until empty), `drain(quietMs?, maxMs?, priority?): Promise<DrainResult>`
  with `DrainResult { bytes; text; quiet }`.
- Console path: `queryOnly(command, { timeoutMs? }): Promise<Reply>`: `consoleRefusal`, then ahead of the queue.
- Action path (K1, D80): `action(name, line, { timeoutMs?, priority?, expectReply? }): Promise<Reply>`: `actionRefusal`
  against the session's policy (refused: `ScpiError('refused')`, nothing sent), then in the queue as any command; a
  write resolves with `text: ''` once sent. The only way an action line is sent. M4: `grant(name): () => void` opens an
  `ON_REQUEST` action for the one command that sends it (closed in its `finally`). M5: `readUntilQuiet` (modules-files.md).
- `setPolicy(policy)`, `cancelQueued(message?)`, `close(message?): Promise<void>` (never hangs: resolves after
  `closeTimeoutMs` at the latest, then `frozen`).
- `class ScpiError extends Error { code: 'timeout' | 'refused' | 'closed' | 'lost' | 'cancelled' | 'notAnswering' | 'writeTimeout'; command; errors: readonly string[] }`.
- Behaviour: strictly one command in flight; `priority` goes ahead of everything queued, not of the one in flight.
  A query that gets no reply in time: the session waits for a quiet line, reads `SYST:ERR?` until empty (each
  with a timeout), then rejects the query with `timeout` and the entries in `errors`, and goes on with the queue.
  If `SYST:ERR?` is not answered: status `notAnswering`, the query and the queue are rejected with that code;
  later commands are tried and fail fast until a reply comes. A write (or the write under a query) that does not
  finish in its timeout: `writeTimeout`, the transport is closed, everything else is rejected with `lost`; if the
  close does not return in `closeTimeoutMs` the status becomes `frozen`. `onEnded` fires once, after the close
  returned or was given up.

### `drivers/identify.ts`

- `type DriverId = 'hmc8012' | 'hmc8042' | 'generic'`
- `interface Instrument { kind: 'instrument'; idn; maker; model; serial; firmware; driver: DriverId; key }` (`key` = `<model>:<serial>`)
- `type Identity = Instrument | { kind: 'streaming'; sample: string } | { kind: 'silent'; message: string } | { kind: 'unknown'; reply: string }`
- `parseIdn(reply): Instrument | null`, `policyFor(driver): Policy`
- `identify(session, { quietMs? (300), maxMs? (1500), timeoutMs? (500) }): Promise<Identity>`: drain; bytes that do
  not stop and look like stream values → `streaming` with nothing sent; else `*IDN?`.
- `connect(transport, options: ConnectOptions): Promise<Connection>` with `Connection { session; identity }`;
  `ConnectOptions` = `SessionOptions` without `policy`, plus `identify?` and (K1) `before?(session): Promise<void>`,
  run on the new session before identity is asked (the stop of a stream). For an instrument the session then
  holds its driver's policy; otherwise it stays on `IDENTIFY_POLICY`.

### `drivers/hmc8012.ts`

- `HMC8012_POLICY`, `adcPeriodMs(rate): number` (nominal 200, 100, 97; the period itself is learnt, R1's meters 200.47
  at SLOW), `meterPollHz(rate, wanted?): number` (40, 50, 50 by default; clamped to 4 to 10 times the ADC rate within
  20 to 50).
- X1: `DISPLAY_MS` (95.24: `FETC?` shows the latest conversion as of the display's last tick), `SHOW_LAG_MS` (105, the
  longest time from a conversion to `FETC?` showing it at SLOW and MED), `showLagMs(rate)` (FAST 10), `LOG_STATE_MS`
  (2000), `BUSY_WINDOW_MS` (5000: a missed answer this soon after the meter's own logging started or stopped has it
  noted, D61), `HELD_UP_MS` (1000, R3: a reply this late after its poll, or a poll timer this late, is a held-up page, noted once as a `late` fault); their reasons are in the code and notes-X1.md. The HOLD detector (`FROZEN_MS` and the rest) was taken
  out in X6 (D60).
- `interface MeterState { func; conf; range: number | null; autoRange: boolean | null; rate; nullOn: boolean | null; nullValue: number | null; trigMode; logging: boolean | null; held: boolean; errors: string[]; settingsKey; t }`
  (`settingsKey` = `func|range|rate`; `autoRange`, `nullOn`, `nullValue` are known for DC V only; `logging` is the
  meter's own log, read again every `LOG_STATE_MS` while polling (D58); `held`: HOLD as the meter reports it; no query is known, so always false, D60).
- `interface MeterReading { t; value; text; kept: 'changed' | 'timeout'; conv }`: `value` is `NaN` for over range
  (≥ 9.9E+37 or ≥ 1.24 × range) and for a reply that is no number; `text` is the reply as sent.
- `type MeterEvent = { kind: 'state'; t; state; previous: MeterState | null; changed: string[] } | { kind: 'gap'; t; open: boolean; reason: 'panel' | 'fault' | 'stop' } | { kind: 'errors'; t; errors } | { kind: 'fault'; t; code; message; fatal: boolean; command?; note? }` (`command`: the line asked, X2;
  `note`: e.g. "came 1.2 s after the meter's own logging started", D61) (`changed` may hold `logging` and `held`).
- `class Hmc8012`: `new Hmc8012(session, { clock, onReading(reading), onEvent?(event), pollHz?, refreshMs? (10000), timeoutMs? (300) })`;
  `readState(): Promise<MeterState>`, `start(): Promise<MeterState>` (state, then polling),
  `pause(): Promise<void>` (D41: stop polling, `SYST:LOC`, gap), `resume(): Promise<MeterState>`,
  `stop(): Promise<void>` (stop polling, `SYST:LOC`), `setPollHz(hz | undefined)`, L1 `setEvery(ms)`, `every`, `state`, `polling`,
  `stats { polls, kept, changed, timeouts, relocks, faults, carried, heldUp, periodMs, pollHz }` (`timeouts`: held rows;
  `carried`: conversions a missed answer or a held-up page hid, kept with the value before (X6, R3); `heldUp`: hold-ups noted (R3); `periodMs`: the learnt period).
- The tracker (X1): a change bounds its conversion between the previous poll's send less the lag and the reply's
  arrival; a held value counts once a poll was sent the lag after the latest time the next conversion can have come;
  the bounds widen by the period's uncertainty (0.5 % at SLOW and MED, 1.5 % at FAST) until the period is learnt from
  the bounds over at least 100 conversions (the count of kept readings since the anchor). Every reading is passed on at
  once, however long it stands still (D60, X6). A missed answer keeps the tracker: the next reply counts the
  conversions since the last by their bounds, the hidden ones with the value before (`carried`, review 3 finding 4).
  A `FETC?` timeout is followed by `DATA:LOG:STAT?`; it is a missed answer like any other, with a change of the
  meter's own logging within `BUSY_WINDOW_MS` noted (D61). A held-up page (R3) is the same, noted once as a
  `fault` with `code: 'late'` (not fatal, not counted towards the three), and a reply later than its timeout (it
  waited through the hold-up) is stamped at its conversion, not on arrival, and teaches nothing about the lag.
- After a fatal fault (three timeouts in a row, or the link gone) polling has stopped; the owner makes a new
  connection and a new driver. A state event with a new `settingsKey` means a new file (D40).

### `drivers/hmc8042.ts`

- `HMC8042_POLICY`, `HMC8042_PROBE_POLICY` (with the probe's forms), `CHANNEL_READ_PROBES: readonly string[]`.
- `interface SupplyChannel { setV; setI; armed: boolean; cond: number; mode: 'off' | 'CV' | 'CC' | '?'; ovp; opp; fuse }`
- `modeOf(channel, live): void` (D61, X6): CV or CC only as `cond` reports it; `?` (no mode shown) on a live output
  whose register says neither (029979945 in R1); nothing is told from the current.
- `interface SupplyState { selected: number; master: boolean; channels: [SupplyChannel, SupplyChannel]; errors: string[]; anyLive: boolean; t }`
- `interface SupplyReading { t; v: [number | null, number | null]; i: [number | null, number | null]; text: [U1, I1, U2, I2 as sent or null]; anyLive: boolean }`
  `anyLive` false: every output is off (no data row is due). A channel's values are `null` while it is off and
  until it has been seen live for `staleMs`.
- `type SupplyEvent`: `state`, `set { channel, what: 'V' | 'I', from, to }`, `master { from, to }`,
  `live { anyLive }`, `armed { channel, from, to }`, `mode { channel, from, to }`,
  `trip { channel, what: 'OVP' | 'OPP' | 'fuse', on }`, `selection { from, to }`, `gap { open, reason }`,
  `errors`, `compound { on }`, `probe { command, reply: string | null, errors }`, `fault { code, message, fatal, command? }`; all with `t`.
- `class Hmc8042`: `new Hmc8042(session, { clock, onReading, onEvent?, pollHz? (1; 1 to 2), slowEvery? (5), staleMs? (700), compound? (true), timeoutMs? (500), probeChannelRead? (false) })`;
  `readState()`, `start()`, `pause()`, `resume()`, `stop()` as the meter's; `setPollHz`, L1 `setEvery`, `every`, `state`, `polling`,
  `usesCompound`, `stats { polls, faults, restores }`.

### `links.ts`

- `class LinkFeed`: `new LinkFeed({ send(bytes): Promise<void>; close(): Promise<void> })`; `chunk(bytes, t)` (an
  arrow property: hand it to `SerialLink` as `onChunk`), `lost(message)`, `next(): Transport` (the transport of the
  port's new life; call after open and after every resume).
- `class LinkRouter`: `new LinkRouter({ clock, onBound(bound: Bound), onUnbound(bound, info: CloseInfo, frozen: boolean), refuse?(identity) (C6a), …session and identify options })`;
  `adopt(transport, label, before?): Promise<Adopted>` (`before` as `ConnectOptions.before`, K1), `get(key): Bound | undefined`, `keys`.
- `interface Bound { key; identity: Instrument; session: ScpiSession; label }`
- `type Adopted = { kind: 'bound'; bound } | { kind: 'duplicate'; identity; label } | { kind: 'other'; identity; session; label } | { kind: 'hidden'; identity; session; label }` (C6a: `refuse` said yes; given `SYST:LOC` within `REFUSE_LOC_MS` (500), not for a `generic` driver, and closed)

### `sim/hmc8012.ts`, `sim/hmc8042.ts`

- `class SimHmc8012 implements SimDevice`: `new SimHmc8012(clock, { serial?, rate?, input?: (tMs) => volts, periodMs?: { SLOW?, MED?, FAST? }, phaseMs?, displayMs? (SIM_DISPLAY_MS 95.24; 0: at once), displayJitterMs?, displayPhaseMs?, logBusyMs? })`;
  fields `func, range, auto, rate, nullOn, nullValue, trig, logging, hold, remote, streaming, errors, input`;
  `set({...})` (a change at the panel; logging and hold do not restart the conversions; a change of logging makes it
  answer nothing for `logBusyMs`; K1: `DATA:STREAM 0` on a streaming meter sends one more byte, `0`, 3 ms later, as
  measured), `shown(t)` (what `FETC?` answers: the latest conversion as of the display's last
  tick at SLOW and MED, the held reading under HOLD), `powerCycle()`, `startStream()`, `stopStream()`, `advance(t)`, `latest()`;
  `convT: number[]`, `convText: string[]` (every reading `FETC?` could show, the truth for tests), `log: string[]`
  (every line received). `sci(v, digits)` formats as the instruments do.
- `class SimHmc8042 implements SimDevice`: `new SimHmc8042(clock, { serial?, staleMs? })`; `selected`, `master`,
  `remote`, `reportsMode` (false: `COND?` gives neither CV nor CC, as 029979945 in R1), `channels: [{ setV, setI, armed, load, ovp, opp, fuse }, …]`, `errors`, `log`, `channelReads`;
  `setMaster(on)`, `trip(channel, 'ovp' | 'opp' | 'fuse')`, `powerCycle()`. M4: both have `rtc: SimRtc` (`sim/rtc.ts`); M5: the meter `files` (modules-files.md).

## Logging (`lib/bench/log/`, step E2)

One events file per run (G1): `line` while no file is open keeps the event (its own time, at most `PENDING_MAX`; past
it the oldest go and the next file says how many); `start()` writes the head, the clock pair, the kept events under a
`#` comment, the `start` line and then calls `head` (the worker writes a `present` line per instrument and its `state`
line); a second file in the same second gets `-2` before `.txt`; `stop(true)` gives kept events a file of their own.
BL524: kept events are also in the session folder's `pending-events.txt` (`pending.ts`), so a dead tab loses none.

| File | What it does |
| --- | --- |
| `hmcFormat.ts` | The text of the data files: headers, rows, stamp to local time. Pure. BL566a: SENS's `#Sensor`, `#Connection`, `#Unit`, `TEMP[degC]`. |
| `names.ts` | D50 file names and the counter of `<n>`. |
| `store.ts` | The journal under the root `bench`: files, `released`, listing, recovery. |
| `events.ts` | The events file of a session and its line format. |
| `pending.ts` | BL524 (D72): `PendingEvents` (`store.pending`: `append(line)` one sync write per kept line, `clear()` cut to nothing when they reach an events file, `rewrite(lines, from, dropped)` once the file holds 2 × `PENDING_MAX`, flushed at most once per the store's `flushMs`, `close()` at shutdown removes an empty one), `PENDING_FILE`, `parsePending(text, max)`, `recoverPending(root, alive, adopt)` (the worker's boot, before `tidy`: each dead session's file through `EventLog.adopt`, then removed). Tests in `pending.test.ts`. |
| `instrumentLog.ts` | `MeterLog` and `SupplyLog`: readings and events in, files out; when a new file starts. M1: the plan (rate and format), the mean per interval. |
| `plan.ts` | M1 (D22, D25, D69–D71): `LogRate`, `DataFormat`, `LogPlan`, checks, file name tails, the size an hour, stop times. Pure; the page uses it too. |
| `csvFormat.ts` | M1 (D71): the plain CSV files: headers, `CsvRowWriter` (rows without allocation). Pure. |
| `average.ts` | M1 (D70): `MeanAcc` (mean, min, max and count of one value over an interval), `meanText`. Pure. |
| `combine.ts` | M3 (D73): the combined file. `combineFiles(sources: CombineSource[] { name, blob, rows, nickname? }, { rateMs, zone, write(bytes, rows), progress?, stopped?, now?, pause?, sliceMs?, made? }): Promise<CombineResult { rows, columns, bytes, inputRows, skipped, first, last }>` streams HMC and plain CSV files of every reading (1 MiB slices per track, output in 256 kB pieces, the event loop given back every 15 ms; `stopped` asked then and, since BL538, after each input read) into plain CSV; `dataHead(name, bytes)` reads a header; `COMBINE_RATES_MS`, `COMBINE_DEFAULT_MS`, `COMBINE_MAX_FILES`, `combineRateRefusal`. The cell rule and the choices: [notes-M3.md](notes-M3.md). BL553: `DataHead.keepMs` from an on-change file's header lets a row stand that much longer. Pure. |
| `testrig.ts` | The tests' rig (a session on `FakeClock` and fakefs, simulated instruments feeding a log). |
| `*.test.ts` | 28 unit tests: `hmcFormat`, `log` (both readers, midnight, D52, new files), `store` (events, D49, recovery); M1: `hmcPin` (2: the HMC files byte for byte as before M1), `average` (6), `plan` (5); M3: `combine` (3), `combinePerf` (1: a 10-hour night); BL553: `changes` (5). |

How the worker (E3) wires it, once per worker life:

```ts
const pair = { stamp: stamp(), wall: Date.now() };              // lib/serial/port.ts
const time = logTime(pair, LOCAL_ZONE);                         // lib/serial/logger/format.ts
const store = await BenchStore.open(await benchRoot(), { clock: realClock(), time });
const events = new EventLog(store, { clock, pair: () => ({ stamp: stamp(), wall: Date.now() }) });
events.start();
// per instrument key, kept across reconnects:
const log = new MeterLog(store, events, { model, serial, firmware });    // or SupplyLog
new Hmc8012(session, { clock, onReading: (r) => log.reading(r), onEvent: (e) => log.event(e) });
// at the end: log.stop(t) for each, events.stop(), await store.shutdown()
```

### `hmcFormat.ts`

- `interface LogTime { offsetMs: number; zone: TimeZone }` (Unix ms = stamp + `offsetMs`), `logTime(pair: ClockPair, zone): LogTime`.
- `class LocalTime`: `new LocalTime(time)`; `at(t): number` (local ms after midnight; sets `wall` (Unix ms, whole),
  `day`, `tod`, `zoneMin`), `date()` (`yyyy-mm-dd`), `clock()` (`hh:mm:ss`), `offset()` (`+01:00`). No allocation in `at`.
- `meterColumn(func): { name; unit }`, `interface MeterHeader { serial; firmware; func; range; autoRange; rate; nullOn; nullValue; trigMode; intervalS }`,
  `meterHeader(h, local): string`, `interface SupplyHeader { model; serial; firmware; intervalS }`,
  `supplyHeader(h, local): string`, `SUPPLY_COLUMNS`, `EOL` (CR LF).
- `class RowWriter`: `bytes: Uint8Array`, `meter(value, flag, tod): number`, `supply(text: (string | null)[4], tod): number`
  (the row is `bytes.subarray(0, n)`); `nanRow(text): { value; flag }` (`Overrange`, `Invalid`).
- `METER_ROW_BYTES` (31), `SUPPLY_ROW_BYTES` (40), `bytesPerHour(rowBytes, rowsPerSecond)`: the size shown before a start (D22)
  (M1: `plan.ts` `estimateBytesPerHour` for every plan).

### `plan.ts` (M1)

- `MEAN_INTERVALS` (1, 2, 5, 10, 30, 60), `type MeanInterval`, `type LogRate = { kind: 'every' } | { kind: 'interval'; intervalS } | { kind: 'mean'; intervalS }` (L1),
  `type DataFormat = 'hmc' | 'csv'`, `interface LogPlan { rate; format; changes? }` (BL553; L1: any mode), `KEEP_ROW_MS` (60 000, the keep-alive row), `DEFAULT_PLAN` (every reading, HMC),
  `samePlan(a, b)`, `planRefusal(p: unknown): string` ('' when usable; a mean is CSV only), `planOf(p)` (a clean
  copy), `planText(p)` (`rate=mean 10 s; format=csv`, the events file's words), `dataTail(p)` (`.CSV`, `.csv`,
  `_avg10s.csv`).
- `estimateBytesPerHour(model, rate, format, rowsPerSecond, sample?)`: bytes of rows an hour (headers left out) for
  `HMC8012` / `HMC8042` (0 for others); `sample` the last reply (meter) or U1, I1, U2, I2 as sent (supply) gives the
  exact row length, without it typical replies (`METER_SAMPLE`, `SUPPLY_SAMPLE`; the HMC format keeps
  `METER_ROW_BYTES`/`SUPPLY_ROW_BYTES`). A mean writes `min(3600 / interval, readings an hour)` rows.
  `CSV_TIME_CHARS` (29), `meanChars(text)`.
- `STOP_AHEAD_MAX_MS` (7 days), `stopAtRefusal(at, now): string`, `nextClockTime(h, m, now)` ("Stop at hh:mm": the
  next such time of the local clock, today or tomorrow).

### `csvFormat.ts` (M1)

- `csvMeterHeader(h: CsvMeterHeader, rate, local)`, `csvSupplyHeader(h: CsvSupplyHeader, rate, local)`: `#` lines
  (instrument, serial and firmware; the meter's settings or the supply's poll interval; what a row is; who logged and
  when it started, with the UTC offset), then the names line: `Time,DCV [V]` / `Time,U1 [V],I1 [A],U2 [V],I2 [A]` for
  every reading, `Time,DCV mean [V],DCV min [V],DCV max [V],count` / `Time,U1 mean [V],U1 min [V],U1 max [V],I1 mean
  [A],…,I2 max [A],count` for a mean. CR LF.
- `class CsvRowWriter`: `bytes`, `time(local)` (`yyyy-mm-ddThh:mm:ss.mmm+hh:mm` at 0, the same text as `isoLocal`),
  `field(text | null, at)`, `raw(text, at)`, `end(at)`, `meter(local, text | null)`, `supply(local, text[4])` (a
  field that is no number is blank); `isNumber(text)`.

### `average.ts` (M1)

- `class MeanAcc`: `add(value, text)` (NaN counted in `nan`, left out), `n`, `nan`, `min`, `max`, `minText`,
  `maxText`, `mean` (a sum shifted by the first value), `fields()` (`,mean,min,max`, `,,,` without a number),
  `reset()`. `meanText(mean, sample)`: two more digits than `sample`, in its style (`d.dddE±dd`, fixed, integer).

### `names.ts`

- `instrumentStem(model, serial)` (`HMC8012_029970603`), `dataName(model, serial, n)` (`…_<n>.CSV`),
  `parseDataName(name): { stem; model; serial; n } | null` (M1: also `…_<n>.csv` and `…_<n>_avg10s.csv`),
  `dataKind(name): { format: 'hmc' | 'csv'; avgS } | null` (M1), `eventsName(local: Date)` (`InstrumentControl_events_2026-12-15_093000.txt`), `isEventsName(name)`;
  M3: `combinedName(local: Date, n = 1)` (`Combined_2026-12-16_093000.csv`, `-2` for a second in that second), `isCombinedName(name)`.
- `class NameCounter`: `seen(name)`, `load(json)`, `peek(model, serial): number`, `next(model, serial, tail = '.CSV'): string` (M1: `tail` from `dataTail`, one counter for all formats), `toJSON()`, `onChange`.

### `store.ts`

- `BENCH_ROOT` (`'bench'`), `NAMES_FILE`, `benchRoot(): Promise<DirLike>` (OPFS).
- `class BenchStore`: `static open(root: DirLike, { clock, time, flushMs? (1000), lock? }): Promise<BenchStore>`;
  `session`, `journal`, `root`, `time`, `names: NameCounter`, `errors: string[]`;
  `create(name, logger, format: LogFormat, t, whole = false): LogFile` (X9: `whole` keeps it in the browser while
  written, for stick and combined files, which `FolderCopy.whole` saves to the folder once whole), `write(file, data: Uint8Array)` (raise `file.records` first),
  `close(file)`, `entry(file): JournalEntry`, `flush()`;
  `list(): StoredFile[]`, `find(id): JournalEntry | undefined`, `released(entry): Promise<void>`,
  `isReleased(entry): boolean`, `onReleased(fn: (file: StoredFile) => void): () => void` (D49),
  `blob(entry): Promise<Blob>` (throws until released), `remove(entry): Promise<boolean>` (delete; false while held),
  `namesSaved(): Promise<void>`, `shutdown(): Promise<void>` (BL524: closes `pending` first), `pending: PendingEvents`; K2: `toFolder` (get/set: files created from now on go
  to the folder, the journal's `dest`; set by `worker/folder.ts` while a folder is set).
- `interface StoredFile { session; id; name; kind: 'data' | 'events' | 'combined' (M3); model; serial; n; size; rows; state: 'writing' | 'closing' | 'ready' | 'interrupted'; started; ended; error; toFolder; target; copied; saved }`
  (`session` + `id` is the key; Download only for `ready` and `interrupted`). K2 (D68): `toFolder` the file goes to
  the folder (created while one was set); `target` its name there ('' before its first part or when never copied;
  `-2`… on a clash); `copied` bytes in the folder (in parts while written, all once saved); `saved` whole there
  (joined at its close or saved by the visitor).
- Recovery (page or worker): `recoverFiles(root, alive: (session) => boolean): Promise<RecoveredFile[]>`
  (`RecoveredFile` = `StoredFile` + `found: FoundLog`), `recoveredBlob(file): Promise<Blob>` (to the last whole
  line), `removeRecovered(file, wall?)`, `tidy(root, alive, wall?)`, K2: `recoveredFile(found)` (the view of a
  found file, again after its manifest entry changed). `alive`: the own session, or one in `heldSessions()` of
  `lib/serial/logger/recover.ts`. K2: `tidy` never prunes saved files (the serial monitor drops them after a day):
  a file reaching the folder stays in OPFS until the visitor deletes it (D49).

### `events.ts`

- `KINDS` (every kind of line; `present` and `auto-start` since G1, `busy` from X1 to X6, `suspect` never; K1:
  `console` (`query=…; ms=…; reply=…` or `query=…; timeout=yes; errors=… | …|empty`), `nickname` (`from=…; to=…`),
  `stream-stop` (source `session`: `port=…; sent=DATA:STREAM 0|nothing; drained=<bytes>; quiet=yes|no` or `drained=none`); M1:
  `plan` (`rate=…; format=…; applies=now|next start`), `stop-after` (`at=<local ISO>` or `at=none`), `scheduled-stop`
  (`at=<local ISO>; stopped=<keys>`), source `session` for the run or the instrument's key); BL525: `folder` (source `session`:
  `action=set|reconnected|cleared; name=…` (`; before=…`), `action=refused|failed|copying; name=…`, `action=save; file=…; target=…`); BL556: `rx-error`
  (source the instrument's key, or `session` while the port holds none: `error=<name>; count=<n>; port=…; message=…`,
  with `; folded=yes` after `count` on the line counting those folded in over 10 s; worker/rxerrors.ts), `type EventKind`, `SESSION` (`'session'`),
  `meterStateText(state)`, `supplyStateText(state)`, `PENDING_MAX` (20 000).
- `class EventLog`: `new EventLog(store, { clock, pair: () => ClockPair, everyMs? (3 600 000), head?: (t) => void })`;
  `file`, `lines`, `pending`; `start()`, `stop(flush?)`, BL524: `adopt(text, session): boolean` (a dead session's `pending-events.txt` as an events file of its own: head lines, a `#` line naming the session, the lines with their own times; no clock pair, start or stop), `line(t, source, kind: EventKind, details)`, `note(text, t?)`,
  `clockPair()`, `connect(t, instrument: Instrument, label, name?)`, `present(t, instrument, label, status, logging, name?)`
  (K1: `; name=<nickname>` between `port=` and `idn=` when it has one),
  `disconnect(t, source, info: CloseInfo, frozen?, gone?)` (`port=gone` when its port went away, X2), a `fault` line
  has `command=` when the driver gave one (X2),
  `meter(source, e: MeterEvent)`, `supply(source, e: SupplyEvent)` (the logs call these two; a meter state event that
  changes only `held` writes no line; a `fault` line has `note=` when the driver gave one, D61).

### `instrumentLog.ts`

- `interface LogIdentity { model; serial; firmware }`, `LogRate`, `DataFormat`, `LogPlan` (re-exported from
  `plan.ts`), `InstrumentLogOptions { plan?; maxGapMs? }` (M1: `plan` replaced `rate`), `type NewFileReason = 'start' | 'settings' | 'power cycle' | 'gap' | 'utc offset'`,
  `interface LogStats { rows; bytes; files; fileRows; fileBytes; skipped; unchanged; thinned (L1); backSteps; lastT }`.
- `class MeterLog`: `new MeterLog(store, events, identity, { rate?, maxGapMs? (3 600 000) })`;
  `reading(r: MeterReading)`, `event(e: MeterEvent)`, `setState(state: MeterState)`, `state`.
- `class SupplyLog`: `new SupplyLog(store, events, identity, { rate?, maxGapMs?, intervalS? (1) })`;
  `reading(r: SupplyReading)`, `event(e: SupplyEvent)`, `live: boolean | null`, `intervalS`.
- Both: `source` (`<model>:<serial>`), `identity`, `rate`, `format`, `plan` (M1), `next: LogPlan | null`,
  `setPlan(p): boolean` (M1: at once while no file is open and nothing is gathered, else at the next `stop`),
  `flush()` (M1: writes the interval gathered), `file: LogFile | null`, `entry: JournalEntry | null`,
  `stats`, `bytesPerHour(): number` (from the rate so far; a pause is a gap over 5 s or 1.5 intervals), `powerCycled(t)`, `stop(t)`;
  BL553 `linkEnded()` (the core calls it when a link ends or binds: the held reading is written, the next always).
- M1, a mean (D70): readings are gathered per interval of the PC clock (`floor(row time / interval)`, the row time
  the HMC file would give the reading); its row is written, stamped at the interval's start, when a reading of a
  later interval comes, at `stop`, `powerCycled` and (meter) a new `settingsKey` (under the old header, first); an
  interval without a reading writes nothing; a meter reading that is no number stays out of mean, min, max and count
  (an interval of only such: blanks and count 0); a supply value blank in every reading of the interval is blank
  (an off channel), one blank in some has the mean of the others, `count` the interval's readings. Every reading in
  the HMC format takes the same path as before M1, byte for byte (`hmcPin.test.ts`); its `file` line is unchanged,
  others add `; rate=…; format=…`.
- A file is opened by its first row. A new file starts at the next row after `stop`, `powerCycled`, a new
  `settingsKey`, more than `maxGapMs` since the row before, or a changed UTC offset; a new object (a reload)
  starts one too, with the next `<n>`.

## View (`lib/bench/view/`, step U2)

Framework-free, for the page only: nothing here reaches the worker, an instrument or a log file. Unit tests beside
each file (`format.test.ts`: tables of expectations written by hand; `settings.test.ts`).

### `format.ts`

How a number is written on the page. `Units = 'si' | 'base'`. BL566a: `meterUnit(state)` (SENS: its °C, °F, K).

- `unitOf(func)`: the unit of a meter function (`VOLT` V, `CURR` A, `RES`/`FRES`/`CONT` Ω, `DIOD` V, `FREQ` Hz,
  `CAP` F, `SENS`/`TEMP` °C; '' unknown).
- `prefixFor(a, unit)`: the prefix exponent (a multiple of 3) for a magnitude, inside the unit's span (V down to n and
  never k, A down to p and never k, Ω and Hz m to G, F down to p; °C and no unit: none). Thresholds are literals
  (no `Math.pow`, which differs in the last bit on CI's V8). `prefixOf(e)`, `magnitude(x)` (floor of log10, right at
  powers of ten), `shiftPoint(text, e)` (an unsigned decimal text with the point moved: same digits).
- `ReadingFormat(unit, range, units)`: a meter's large reading; made once per (unit, range, setting), then
  `format(v)` is a `toFixed` and slices. `.unit` (with prefix; changes only without a range), `.width` (characters,
  for the box's `min-width`). With prefixes and a range: the prefix is the range's (400 mV range → mV, 40 V → V,
  4 kΩ → kΩ) and the text is the base-unit text (`toFixed(7 − magnitude(range))`) with the point moved. Without a
  range (CONT, DIOD, temperature; the page also passes none for FREQ, whose range is its voltage input's): the prefix
  follows the value and is kept while the value said in it is within 0.95 to 1050; seven significant digits. In base
  units it is `fmtReading` / `readingWidth` as before U2. Sign: `-` or a no-break space.
- `FixedFormat(unit, decimals, units)`: a value sent with fixed decimals (a supply's `6.000E+00`), with its unit:
  `6.000 V`, `10.7 mA`. Prefix by value with the same hysteresis, never one that needs more decimals than were sent;
  remembers its last input (a supply repeats itself); a text that is no number passes through.
- `fmtQuantity(v, unit, units)`: a setting said short (`400 mV` / `0.4 V`).
- `fmtValue`, `fmtReading`, `readingWidth`, `rangeDecimals`, `fmtShort`: moved here from `components/Bench/live.ts`
  (which re-exports them), unchanged.

### `settings.ts`

The visitor's view settings: one `localStorage` key `bench.settings` (`SETTINGS_KEY`), `{ v: 1, tool, levels, backs,
stopAsk, stopMinutes }`.

- A *view setting* (`ViewSettings`: `units`, `pins`) goes through levels: `tool` (every field set), then `levels`
  by scope: `m:<model>` (`modelScope`), `i:<model>:<serial>` (`instrumentScope`); a level without the field takes
  the one above's. `chainOf(model, key)` is the one place an instrument's scopes are listed (an instrument class
  would be one more entry there).
- **Adding a view setting** (the next step's card look): a field in `ViewSettings`, its default in `VIEW_DEFAULTS`,
  its reader in `READ`. Nothing else in this file changes.
- `resolve(s, name, chain)` → `{ value, from }` (`from`: the scope that said it, or `TOOL`); `inherited(s, name,
  chain, scope)` (what that scope would take from above); `isSet`; `setView(s, scope | TOOL, name, value |
  undefined)` (undefined: back to inherit; an empty level is removed); `togglePin(list, id)`.
- Not levelled: `backs` (keys of the instruments whose card shows its back; `showsBack`, `setBacks`), and the stop
  question (`stopAsk`, `stopMinutes`; `setStop`, `stopAfterMs` → ms or `Infinity`).
- `parseSettings(text)`: never throws; no text, bad JSON or another `v` gives `DEFAULT_SETTINGS`, a field of the
  wrong kind its default. `serializeSettings`. `KNOWN_MODELS` (the models that always have a line in the panel).
- K3 (D66): `connectOnLoad` (default false; `setConnectOnLoad`; stored only as `true`, anything else reads false).

### `console.ts` (step K3)

The page's side of the console and of nicknames: `pageRefusal(line)` (the policy's `consoleRefusal` with every query
allowed, so a line refused whatever the instrument is never posted; the list check stays in the worker), `whyOf(text)`
(the gate's, the nickname check's and the worker's English reasons as a word key under `bench.` with values; unknown
ones as `bench.con.why.other` with the text), `ConsoleMemory` (per instrument: the last 50 lines sent, the last 20
answers) and `recall` (Up/Down). Tests in `console.test.ts`.
