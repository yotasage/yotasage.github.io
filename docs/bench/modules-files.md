# Instrument control (`bench`): the files on a meter (step M5: `drivers/hmc8012files.ts`, `worker/stick.ts`, `sim/files.ts`)

A part of the module map ([modules.md](modules.md), [modules-worker.md](modules-worker.md)); the step's notes:
[notes-M5.md](notes-M5.md). Built and checked on the simulators only: no file query has been sent to a real meter.

- `scpi/session.ts` `readUntilQuiet(name: ActionName, line, o: ReadOptions { quietMs; firstMs; maxMs; onBytes?(bytes,
  t); priority? }): Promise<ReadResult { bytes; quiet; tSent; tFirst; tLast }>`: an action's query (gate as `action`:
  pattern, policy, grant) whose reply is raw bytes with no terminator; every chunk to `onBytes` as it comes (no LF
  cut, a view not kept); whole once quiet for `quietMs` after the first byte; no first byte in `firstMs`: a timeout
  recovered as any other (drained, error queue read, `ScpiError('timeout')` with `errors`); at `maxMs` from the send
  it resolves with `quiet` false. Nothing else is sent while it runs (one request in flight, as for every command).
- `drivers/hmc8012files.ts` (on one session): `type Memory = 'EXT' | 'INT'`; `READ_RATE` (EXT 30 000, INT 15 000 B/s),
  `QUIET_MS` (3000, 400), `LIST_TIMEOUT_MS` (2000, 6000), `POIN_TIMEOUT_MS` (1000), `FIRST_BYTE_MS` (5000),
  `ROW_BYTES` (24), `HEAD_BYTES` (420), `FILE_NAME` (the gate's name: 1–12 of `A–Z 0–9 _`, `.CSV|.TXT`);
  `parseList(reply): string[] | null` (`"No Logging Files found"` → []); `estimate(rows, where) { bytes; seconds }`;
  `readLimitMs(rows, where)` (one minute and twice the time of 64-byte rows; 2 h without rows);
  `listFiles(session, where, onFile?(done, total)): Promise<MeterFile[] { name; rows; bytes; seconds }>`: grants
  `stick-list`, `DATA:LOG:STAT?` ('0' or `Refused`), `DATA:LIST? <where>`, `DATA:POIN? "<name>",<where>` per name the
  gate takes (rows null otherwise or without a number); `readFile(session, where, name, rows, onBytes):
  Promise<ReadResult>`: grants `stick-read`, `DATA:LOG:STAT?`, `readUntilQuiet` of `DATA:DATA? "<name>",<where>`, and
  when not quiet at its limit `drain(QUIET_MS, limit)` before it returns; `class Refused extends Error` (refused before
  any file line: its own log runs or did not say, a name the gate does not take; a supply's link is refused by the
  gate itself, `ScpiError('refused')`, nothing sent); `class SizeGuess { total; bytes; add(chunk) }` (the head ends at
  the column line holding `Timestamp`; after 64 rows the total is the head and `rows` at their mean size, never below
  the bytes read).
- `drivers/hmc8012.ts`: `HMC8012_POLICY.actions` holds `clock-set`, `stick-list`, `stick-read` (a supply's none of the
  stick ones); `pause(reason = 'panel')`: `'stick'` pauses with a gap of that reason and no `SYST:LOC`; `resume()`
  closes the gap with the reason it was opened with.
- `worker/stick.ts`: `class StickFiles` (`BenchTools.stick`): `run(key, action, where, name)`, `busy(key)`, `end()`;
  `clashName(name, n)` (`A0.CSV` → `A0-2.CSV`). Refused (rejects with the reason, nothing sent): not an HMC8012 (a
  supply: "read its stick on a computer, or put it in a meter", D77), paused for its panel, not connected, logged by
  the tool, a list or read already running on it, a clock set running, `where` not EXT/INT, for `read` a name the last
  list of that memory on this same link did not give, no storage. A list or read: waits for a clock measurement on
  it, `pause('stick')`, the driver call, then `resume()` (3 tries 1 s apart, then a problem) unless the visitor paused
  it for the panel meanwhile or the link changed. A read: busy `stick` (`done` bytes, `total` the `SizeGuess`), the
  bytes written as they come to a file created at the first byte under the meter's name (`-2`… against this session's
  and recovered files' names, case ignored), logger `stick:<model>:<serial>` (`STICK_LOGGER` in `log/store.ts`; the
  file is `kind` `stick` with that model and serial), format `csv` for `.CSV` else `text`, flushed every 4 MiB; saved
  only when whole (quiet), released before the reply; cancelled, failed or not quiet: closed and deleted. `cancel`
  sets the job to keep nothing; the read still ends only when the line is quiet. Events: `stick` lines
  (`action=list; where=EXT; files=3; ms=…`, `action=read; where=…; name=…; result=saved|cancelled|failed; bytes=…;
  saved_as=…; rows=…; ms=…; rate_bps=…; reason=…`, and `result=refused; reason=…` after the own-log question), and
  the driver's `gap`/`resume` lines with `reason=stick`.
- Protocol: command `stick { key; action: 'list' | 'read' | 'cancel'; where?; name? }`; `done.stick: StickReply { key;
  where; files?: StickFile[] { name; rows; bytes; seconds } (estimates); t?; read?: StickRead { name; result: saved |
  cancelled | failed; reason; file: { session; id; name } | null; bytes; rows (lines); ms (send to last byte); rate
  (B/s, first to last byte) } }`; busy `stick-list` (`done`/`total` files counted) and `stick`. Client:
  `stickList(key, where = 'EXT')`, `stickRead(key, where, name)`, `stickCancel(key)`. Words `bench.busy.stick-list`,
  `bench.busy.stick` in `lib/ui/i18n/benchB2.ts`. `worker/clocks.ts`: `blocked(key)` (set by tools.ts), `busy`,
  `idle(key)`.
- `sim/files.ts`: `meterLogText({ rows, functions?, date?, start?, intervalMs?, seed? })` (the meter's own format, CR
  LF); `SIM_FILES` (meter 1: A0.CSV 126 000 rows, 3.0 MB; A1.CSV 12 500 rows, 300 kB; A2.CSV 400 rows; internal
  BT0001.CSV 400 rows of three functions, about 18 kB; meter 2: B0.CSV 4 200 rows, 100 kB), given to the simulated bench's
  meters (`SimBenchOptions.files`, `fileTiming`); `class SimMeterFiles` (`SimHmc8012.files`, options `files`,
  `fileTiming`): `add(spec)`, `names(where)`, `text(where, name)` (the truth), `rows`, `busy`, `interrupt()` (a line
  into a reply: it stops, `-410` queued, `cuts` records the bytes sent), `command(p)`, `deletes`, `stuck`,
  `powerCycle()`. `DATA:LIST?` alone never answers; EXT lists after 200 ms, INT after 4.5 s; `DATA:POIN?` after 20
  ms; `DATA:DATA?` after 120 ms (INT 30) at 30 600 B/s (INT 15 000) in 20 ms chunks through `emit`, no terminator; an
  unknown name `-256`; the third `DATA:DEL` on a memory makes it stuck (`-257`) until a power cycle; no reply at all
  while its own log runs (a guess).
- Tests: `drivers/hmc8012files.test.ts` (6: lists with exact lines and the 6 s INT timeout; a small, an internal and
  the 3 MB file byte for byte at 30 kB/s, parsed by `parseHmcLog`, progress and time left; the simulator's `-410`
  cut; the time limit drained; refusals; the gate) and `worker/stick.test.ts` (4: through the client; refusals with no
  file line; Cancel; every DATA line of every simulator in the file).
