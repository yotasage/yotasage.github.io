# Instrument control (`bench`): module map

Where the code is and what it exports. Read this instead of the code; read a file only for what is not here.
Everything under `lib/bench/` is framework-free (no React, no DOM, no Web Serial types) and runs on an injected
clock. Times are milliseconds on the scale of `stamp()` in `lib/serial/port.ts`. Nothing imports `lib/serial/`.
Step notes: [notes-E1.md](notes-E1.md) (engine). Facts about the instruments: [notes-B1a-R0.md](notes-B1a-R0.md).

## Engine (`lib/bench/`, step E1)

| File | What it does |
| --- | --- |
| `clock.ts` | The clock everything takes. |
| `transport/transport.ts` | The link a session needs. |
| `transport/sim.ts` | A simulated link on a fake clock. |
| `scpi/policy.ts` | What may be sent (read only). |
| `scpi/session.ts` | One queue per instrument. |
| `drivers/identify.ts` | Who is on a link. |
| `drivers/hmc8012.ts` | The meter, read only, with the D34 poller. |
| `drivers/hmc8042.ts` | The supply, read only. |
| `links.ts` | Which bytes go where: binding by serial number. |
| `sim/hmc8012.ts`, `sim/hmc8042.ts` | Simulated instruments. |
| `**/*.test.ts` | 56 unit tests (`node scripts/run-unit-tests.mjs lib/bench/<file>.test.ts`). |

### `clock.ts`

- `interface Clock { now(): number; timer(delayMs: number, fn: () => void): () => void }` (`timer` returns a cancel).
- `realClock(): Clock`: `performance.timeOrigin + performance.now()` and `setTimeout`. The worker passes this.
- `class FakeClock implements Clock`: `new FakeClock(start = 0)`, `advance(ms): Promise<void>`, `advanceTo(t)`,
  `run<T>(promise, stepMs = 10, maxMs = 60000): Promise<T>` (advances until the promise settles: needed for any
  awaited call that sends commands), `live` (timers not fired or cancelled; tests assert 0 at the end).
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
  `close()` never returns), `emit(text)` (bytes unasked), `splitNext(offsets: number[])`, `lines`.
  A command sent before the last reply was delivered cancels that reply and calls `device.interrupted()`.
- `measuredLatency(rand)`: the round trips measured on the instruments (median 2 to 3 ms, 1 % up to 41 ms).

### `scpi/policy.ts`

- `interface Policy { readonly allow: ReadonlySet<string>; readonly console: ReadonlySet<string> }`
- `refusal(line, policy): string | null`: the drivers' gate; every `;` part of the line (upper case, leading colon
  off) must be in `allow`. `parts(line): string[]`.
- `consoleRefusal(line, policy): string | null`: the console's gate (B1b builds the console): one query per line,
  no `;`, no CR or LF (judged before trimming), no argument, never a `MEAS`, `READ`, `DATA`, `HCOP` or `LOG`
  mnemonic, and only a query in `policy.console`.
- `IDENTIFY_POLICY`: `*IDN?` and `SYST:ERR?` only; also the generic driver's list.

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
  `ConnectOptions` = `SessionOptions` without `policy`, plus `identify?`. For an instrument the session then
  holds its driver's policy; otherwise it stays on `IDENTIFY_POLICY`.

### `drivers/hmc8012.ts`

- `HMC8012_POLICY`, `adcPeriodMs(rate): number` (200, 100, 97), `meterPollHz(rate, wanted?): number` (40, 50, 50
  by default; clamped to 4 to 10 times the ADC rate within 20 to 50).
- `interface MeterState { func; conf; range: number | null; autoRange: boolean | null; rate; nullOn: boolean | null; nullValue: number | null; trigMode; logging: boolean | null; errors: string[]; settingsKey; t }`
  (`settingsKey` = `func|range|rate`; `autoRange`, `nullOn`, `nullValue` are known for DC V only).
- `interface MeterReading { t; value; text; kept: 'changed' | 'timeout'; conv }`: `value` is `NaN` for over range
  (≥ 9.9E+37 or ≥ 1.24 × range) and for a reply that is no number; `text` is the reply as sent.
- `type MeterEvent = { kind: 'state'; t; state; previous: MeterState | null; changed: string[] } | { kind: 'gap'; t; open: boolean; reason: 'panel' | 'fault' | 'stop' } | { kind: 'errors'; t; errors } | { kind: 'fault'; t; code; message; fatal: boolean }`
- `class Hmc8012`: `new Hmc8012(session, { clock, onReading(reading), onEvent?(event), pollHz?, refreshMs? (10000), timeoutMs? (300) })`;
  `readState(): Promise<MeterState>`, `start(): Promise<MeterState>` (state, then polling),
  `pause(): Promise<void>` (D41: stop polling, `SYST:LOC`, gap), `resume(): Promise<MeterState>`,
  `stop(): Promise<void>` (stop polling, `SYST:LOC`), `setPollHz(hz | undefined)`, `state`, `polling`,
  `stats { polls, kept, changed, timeouts, relocks, faults, periodMs, pollHz }`.
- After a fatal fault (three timeouts in a row, or the link gone) polling has stopped; the owner makes a new
  connection and a new driver. A state event with a new `settingsKey` means a new file (D40).

### `drivers/hmc8042.ts`

- `HMC8042_POLICY`, `HMC8042_PROBE_POLICY` (with the probe's forms), `CHANNEL_READ_PROBES: readonly string[]`.
- `interface SupplyChannel { setV; setI; armed: boolean; cond: number; mode: 'off' | 'CV' | 'CC' | '?'; ovp; opp; fuse }`
- `interface SupplyState { selected: number; master: boolean; channels: [SupplyChannel, SupplyChannel]; errors: string[]; anyLive: boolean; t }`
- `interface SupplyReading { t; v: [number | null, number | null]; i: [number | null, number | null]; text: [U1, I1, U2, I2 as sent or null]; anyLive: boolean }`
  `anyLive` false: every output is off (no data row is due). A channel's values are `null` while it is off and
  until it has been seen live for `staleMs`.
- `type SupplyEvent`: `state`, `set { channel, what: 'V' | 'I', from, to }`, `master { from, to }`,
  `live { anyLive }`, `armed { channel, from, to }`, `mode { channel, from, to }`,
  `trip { channel, what: 'OVP' | 'OPP' | 'fuse', on }`, `selection { from, to }`, `gap { open, reason }`,
  `errors`, `compound { on }`, `probe { command, reply: string | null, errors }`, `fault { code, message, fatal }`; all with `t`.
- `class Hmc8042`: `new Hmc8042(session, { clock, onReading, onEvent?, pollHz? (1; 1 to 2), slowEvery? (5), staleMs? (700), compound? (true), timeoutMs? (500), probeChannelRead? (false) })`;
  `readState()`, `start()`, `pause()`, `resume()`, `stop()` as the meter's; `setPollHz`, `state`, `polling`,
  `usesCompound`, `stats { polls, faults, restores }`.

### `links.ts`

- `class LinkFeed`: `new LinkFeed({ send(bytes): Promise<void>; close(): Promise<void> })`; `chunk(bytes, t)` (an
  arrow property: hand it to `SerialLink` as `onChunk`), `lost(message)`, `next(): Transport` (the transport of the
  port's new life; call after open and after every resume).
- `class LinkRouter`: `new LinkRouter({ clock, onBound(bound: Bound), onUnbound(bound, info: CloseInfo, frozen: boolean), …session and identify options })`;
  `adopt(transport, label): Promise<Adopted>`, `get(key): Bound | undefined`, `keys`.
- `interface Bound { key; identity: Instrument; session: ScpiSession; label }`
- `type Adopted = { kind: 'bound'; bound } | { kind: 'duplicate'; identity; label } | { kind: 'other'; identity; session; label }`

### `sim/hmc8012.ts`, `sim/hmc8042.ts`

- `class SimHmc8012 implements SimDevice`: `new SimHmc8012(clock, { serial?, rate?, input?: (tMs) => volts, periodMs?: { SLOW?, MED?, FAST? }, phaseMs? })`;
  fields `func, range, auto, rate, nullOn, nullValue, trig, logging, remote, streaming, errors, input`;
  `set({...})` (a change at the panel), `powerCycle()`, `startStream()`, `stopStream()`, `advance(t)`, `latest()`;
  `convT: number[]`, `convText: string[]` (every reading `FETC?` could show, the truth for tests), `log: string[]`
  (every line received). `sci(v, digits)` formats as the instruments do.
- `class SimHmc8042 implements SimDevice`: `new SimHmc8042(clock, { serial?, staleMs? })`; `selected`, `master`,
  `remote`, `channels: [{ setV, setI, armed, load, ovp, opp, fuse }, …]`, `errors`, `log`, `channelReads`;
  `setMaster(on)`, `trip(channel, 'ovp' | 'opp' | 'fuse')`, `powerCycle()`.
