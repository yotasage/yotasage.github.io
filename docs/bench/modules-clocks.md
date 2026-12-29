# Instrument control (`bench`): the clocks (step M4: `drivers/clock.ts`, `worker/clocks.ts`, `sim/rtc.ts`)

A part of the module map ([modules.md](modules.md), [modules-worker.md](modules-worker.md)); the step's notes:
[notes-M4.md](notes-M4.md). Measuring is queries only; setting is the tool's first write, simulated only so far.

- `drivers/clock.ts` (on one `ScpiSession` each): `measureClock(session, env: ClockEnv): Promise<ClockReading { offsetMs
  (instrument − PC); uncMs; t (stamp of the tick); queries }>`: `SYST:TIME?` every 50 ms until its seconds tick, then
  back to back from 10 ms before the next tick (or the one after, while it fits) until a window of ±5 ms; the tick lies
  after the send of the last query with the old second and before the reply of the first with the new one; the
  offset at its middle ± half its width; `SYST:DATE?` once after (the previous day's when the instrument's midnight
  came in between); at most `MEASURE_MAX_MS` (2500), queries with priority, 500 ms timeout. `setClocks(targets:
  SetTarget[] { key; session; meter; offsetMs }, env, onDone?): Promise<SetOutcome[] { key; result: set|refused|failed;
  reason; date; time; lateMs; tries; errors }>`: `grant('clock-set')` on every session (closed in `finally`); a meter's
  `DATA:LOG:STAT?` asked right before ('1', another answer or none: refused, nothing written); waits until 2 s past a
  midnight (PC's or an instrument's by its offset) within 6 s; `SYST:DATE` of the target second (the first whole PC
  second ≥ 600 ms ahead) and `*OPC?`; `SYST:TIME h,m,s` to every link `LEAD_MS` (2) before that second; a line handed
  over more than `TIME_TOLERANCE_MS` (5) off its moment is sent again for the next second (3 tries); then `*OPC?`,
  `SYST:ERR?` until `0,…` (at most 10), `SYST:LOC`. `ClockEnv { clock; wallOffset (PC Unix ms = stamp + it, read from the PC's clock as each measurement or set starts: notes-R5.md); zone;
  stop: Stop }`; `class Stop { stopped; wait(clock, ms); stop() }` (every wait rejects, nothing more is sent);
  `localToUnix`, `unixToLocal`.
- `worker/clocks.ts`: `class Clocks` (in `BenchTools.clocks`): `connected(key)` (from `core.ts` `startDriver`, one line:
  every instrument that reaches `connected` is measured once; one `clocks` busy for all connecting together),
  `measure(keys?)` (default every connected HMC8012/HMC8042; refused while a set runs), `set(keys, supplies)`,
  `of(key): ClockView | null`, `end()` (shutdown). A key not connected, paused for its panel, unknown or of another
  model: `refused`, nothing sent; M5: also a meter whose files are being listed or read (`blocked(key)`, set by tools.ts; `busy` and `idle(key)` for stick.ts). A supply not in `supplies`: `refused`, no SCPI line and no events line. Each key
  is measured just before a set (one that cannot be read is not set) and 300 ms after. Measurements of one
  instrument are joined, never run twice at once; two sets never overlap. Events: `clock` per measurement
  (`offset_s=-6.116; unc_ms=2.4; why=connect|request|set; queries=37`, or `failed=yes; why=…; reason=…`),
  `clock-set` per instrument asked (but an unticked supply): `result=…; before_s=…; after_s=…; unc_ms=…; date=…;
  time=…; late_ms=…; tries=…; errors=…; reason=…` (the parts that apply).
- Protocol: `ClockView { offsetS (to the ms); uncMs (0.1); t (Unix ms); why }` as `InstrumentView.clock` (kept after
  the link ends; null never measured); `ClockResult { key; result: measured|set|refused|failed; reason; before;
  after; date; time; lateMs; tries; errors }`. Client: `measureClocks(keys?)`, `setClocks(keys, supplies = [])`.
  `ToolHost` gains `wallOffset` and `zone`.
- `sim/rtc.ts`: `class SimRtc` (`SimHmc8012.rtc`, `SimHmc8042.rtc`): `new SimRtc(clock, { wall?, zone?, offsetMs?, ppm?
  })`, `truth(offsetMs, ppm)`, `unix(t)`, `offsetAt(t)` (the truth tests judge by), `local(t)`, `query`, `set(p, t,
  refuse)` (`SYST:DATE` keeps the time of day, `SYST:TIME` restarts the sub-second count), `sets` (each set line and
  its stamp). The meter refuses a set with `-221` while its own log runs (`refuseClockWhileLogging`, a hook: not
  measured on the real meter); the supply while its test flag `logging` is set.
