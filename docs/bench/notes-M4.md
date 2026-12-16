# Instrument control, step M4: clocks, measured and set; simulated clocks (engine)

Step M4 of [notes-B1b-B2-R0.md](notes-B1b-B2-R0.md) §3 (D74, D75, D78, D79, D80), built on branch `bench` on
2026-12-16. Engine only: no page change. **The tool's first writes to an instrument (`SYST:DATE`, `SYST:TIME`) are
built and checked on the simulators only: nothing was sent to a real instrument and no real port was opened.** The API
is in [modules-clocks.md](modules-clocks.md); `modules.md` and `modules-worker.md` point to it.

## What was built

- **Simulated clocks** (`lib/bench/sim/rtc.ts`, `SimRtc`): each simulated meter and supply has a clock with an offset
  and a drift against the PC's clock; `SYST:TIME?` / `SYST:DATE?` read it (local time, whole seconds, no leading
  zeros, as measured), `SYST:DATE y,m,d` sets the date and keeps the time of day, `SYST:TIME h,m,s` sets the time and
  restarts the sub-second count (as measured, lab-setup.md "Clocks"). `offsetAt(t)` is the truth a test judges by;
  `sets` records each set line and its stamp. The simulated bench's four clocks default to the owner's measured ones
  (+15.716 s at +76 ppm, −6.116 s at −25, −7.642 s at −33, −8.995 s at −14, `SIM_CLOCKS`), so "Try with simulated
  instruments" shows real-looking offsets. A hook refuses a set with `-221` while the meter's own log runs (and a
  supply's test flag `logging`); it is a guess, as the real meters' behaviour is not measured, and the tool never
  relies on it.
- **Measuring** (`lib/bench/drivers/clock.ts` `measureClock`, D74; queries only, both already on the drivers'
  allow-lists): `SYST:TIME?` every 50 ms until its seconds tick over, then the queries pause until 10 ms before the
  next tick can come and go back to back until it does (each waits only for the poll in flight, so a logging meter's
  polls go on between them); a pass that a slow reply spoils is tried at the following second while 2.5 s allow. The
  tick lies after the send of the last query that showed the old second and before the reply of the first that
  showed the new one: the offset is taken at the middle of that window, ± half its width. `SYST:DATE?` once, after
  the tick (the day before's when the instrument's midnight came in between). At most 2.5 s.
- **Setting** (`setClocks`, D75): every line through the action gate (`clock-set`). New in the gate:
  `ON_REQUEST` actions (`clock-set`, `stick-list`, `stick-read`) are refused unless the command that sends them has
  opened them on that session with `ScpiSession.grant(name)` (closed in its `finally`), even on a link whose policy
  allows them; both drivers' policies now allow `clock-set`. So polling, connect and the console can never send a set
  line. For each instrument: a meter's `DATA:LOG:STAT?` asked again right before (D58; '1', another answer or none:
  refused, nothing written); a wait until 2 s past a midnight (the PC's or the instrument's by its measured offset)
  that is less than 6 s away; `SYST:DATE` of the target second (the first whole PC second at least 600 ms ahead) and
  `*OPC?`; `SYST:TIME h,m,s` handed to every link 2 ms before that second; a line handed over more than 5 ms off its
  moment (a poll in flight, a late timer) is sent again for the next second, 3 tries at most; then `*OPC?`,
  `SYST:ERR?` until empty and `SYST:LOC`. Nothing else.
- **The `clocks` command** (`lib/bench/worker/clocks.ts`, `PROTOCOL` stays 4, additive): `measure` (the keys named,
  or every connected HMC8012/HMC8042) and `set` (the keys named; a supply only when `supplies` names it too). Each
  instrument is measured once after its connect (one line in `core.ts` `startDriver`: when it reaches `connected`),
  just before a set and 300 ms after it. Results in `done.clocks` (`ClockResult`: measured, set, refused or failed,
  the reason, before and after, the lines, how late the time line was, tries, the error queue);
  `InstrumentView.clock { offsetS, uncMs, t, why }` (kept after the link ends, with its time); a `clock` events line
  per measurement and a `clock-set` line per instrument asked (but an unticked supply). Busy `clocks` counted in
  instruments (one for every instrument connecting together). Client: `measureClocks(keys?)`, `setClocks(keys,
  supplies)`. Words: `bench.busy.clocks` (EN, NB) in `lib/ui/i18n/benchB2.ts`, since the page now shows this wait
  after every connect.

## Choices made (proposed, for the owner to confirm)

1. **A coarse pass, then a fine one at the next tick**, instead of a query every few ms for up to a second: 10 to 48
   queries a measurement (median about 25) instead of a few hundred, so a logging meter's polls are delayed far less
   often. It takes 1.0 to 2.4 s.
2. **The uncertainty is a bound, not a guess:** from the send of the last old second to the reply of the first new
   one (about one round trip and a poll). The probe scripts took the middle of the first new query; that is within
   this bound. On the simulators: ±1.9 to ±4.9 ms in 33 of 36 cases, ±5.8, ±8.8 and ±13.8 ms in the others (a 1 %
   reply of 9 to 41 ms, measured on VCP); the error was always inside the bound.
3. **Measured once after every connect**, also of a supply and of a simulated instrument; not of one paused for its
   front panel (D41: the panel is the visitor's) and not of an instrument without a driver. Every measurement is a
   `clock` line, also those just before and after a set (`why=set`).
4. **The set's lines and their order** are set-clocks.ps1's, which set all four instruments to within ±4 ms on
   2026-12-14: `SYST:DATE` and `*OPC?` first, then `SYST:TIME` (D75 names `*OPC?` only after the time line; the
   one after the date line makes sure the date is taken before the time is timed). Numbers without leading zeros,
   as the probe sent them.
5. **Timing:** 2 ms early (the VCP round trip), 5 ms tolerance, 3 tries; a time line that went late is sent again for
   the next second rather than spinning the worker (a spin would hold every other instrument's polls).
6. **Midnight:** no date and time line pair across a midnight of the PC or of an instrument: wait until 2 s past it
   when it is less than 6 s away (at most about 8 s, shown as the same wait).
7. **An unticked supply gets nothing at all**, not even a `clock-set` line in the events file (its result says why).
   A meter that does not say whether its own log runs is refused like one that logs.
8. **The tool's own log does not stop a set:** its rows take the PC's clock, so the instrument's clock does not
   touch them. Only the instrument's own log does (meter: asked; supply: the visitor's tick).
9. **Error queue entries after a set** leave the result `set` with the entries listed (`errors`, also in the events
   line): an old entry (a `-410` from an interrupted poll) would otherwise mark a good set failed; the measurement
   after it shows where the clock landed.
10. **`stick-list` and `stick-read` also need a grant** (M5's file reads are on the visitor's request too). M5 calls
    `grant` as `setClocks` does.
11. **One `clocks` wait for both measuring and setting**, worded "Measuring the instruments’ clocks"; M6a may word
    the set's own. A measurement is refused while a set runs, and two sets never overlap.

## Tests (12 new; bench unit tests 194 → 206)

- `lib/bench/drivers/clock.test.ts` (7, bare sessions to simulated instruments with the measured latency and 3 % split
  replies): 36 measurements over 9 offsets (−86 400.5 s to +3 600.1 s, ±0.4 ms, the owner's four) and drifts (−100
  to +76 ppm) at random sub-second phases, each within its stated uncertainty, with exactly `SYST:TIME?`… then one
  `SYST:DATE?`; a measurement across the instrument's midnight; a clock that does not tick fails plainly; a set of
  two meters and two supplies at three times (winter, summer, a fraction past a second) brings each within ±10 ms
  (they land at +2.0 ms: the simulator takes the line at its send) with exactly `DATA:LOG:STAT?` (meters),
  `SYST:DATE`, `*OPC?`, `SYST:TIME`, `*OPC?`, `SYST:ERR?`, `SYST:LOC`, the date and time of the second the line was
  handed over at; a meter whose own log runs gets only the question and keeps its time; a meter that does not answer
  is not set; a set at 23:59:58.3 on New Year's Eve waits and sends `SYST:DATE 2027,1,1`; a time line held up by a
  query in flight is sent again for the next second; the gate refuses set lines by every path, before and after a
  set, and a stopped set sends nothing.
- `lib/bench/worker/clocks.test.ts` (5, through the client on the simulated bench): each clock measured once after
  connect (view, one `clock` line, one `clocks` wait, queries only); 20 measurements while a meter and a supply log,
  every one right and the meter's rows one per conversion (≥ 300, none lost or doubled); a set of all four with one
  supply ticked, where the meters' own logs changed 50 ms before (so only the question asked right before can tell):
  the logging meter refused with no write, the unticked supply got no line at all (not even a measurement), the others
  within ±10 ms with exactly D75's writes and `clock-set` lines; refusals (paused, not connected, unknown), the
  console refusing set lines, overlapping sets refused; and every set line any simulator in the file received is one
  the sets reported, every other line on the allow-lists.
- `scpi/action.test.ts` and `log/store.test.ts` follow the gate's grant and the two new events kinds.

## Results

- Bench unit tests: 206 of 206 on Node 26.8.1 and on Node 22.24.0 (194 before), no failure in any run.
- `npm run typecheck` passes; `npm run check:repo` 9 of 9; `npm run build:export` passes (71 routes). The browser
  harness was not run (M6a does the page).
- `core.ts` grew by two lines (the host's `wallOffset` and `zone`, and the seam after connect): 31 890 bytes.

## For M6a (the page)

- Client: `measureClocks(keys?)` and `setClocks(keys, supplies)` resolve with `ClocksReply.results` (one per key, in
  the order asked); they reject only for a set while another runs, a measurement during a set and an empty `keys`.
  Show `before` and `after` of each (`offsetS` to the ms, `± uncMs`), the `reason` of a refused or failed one, and
  `errors` when there are any.
- `InstrumentView.clock` (null until measured) for "6.1 s behind this computer, ± 4 ms, measured 2 min ago" (D74);
  `why` says whether it was after the connect, on request or right after a set.
- The D75 dialog: the connected instruments with their offsets and tick boxes; **a supply unticked by default** with
  "The tool cannot tell whether this supply logs on its own (its Log is not read): tick it only if it does not"
  and only ticked supplies in `supplies`; a meter whose `meter.logging` is true can be shown as not settable, but the
  worker asks again anyway. Say that the instruments' own log files take their clocks, the tool's files the PC's.
- Busy `clocks` now shows for 1 to 2.5 s after every connect (`bench.busy.clocks` is in `benchB2.ts`); a browser
  check that expects no wait or counts waits right after a connect must allow it. `bench.busy.combine` (M3) has no
  word yet.
- The honest note: setting clocks is checked on simulated instruments only and has never been sent to a real one;
  the howto's section on clocks (what the offset means, why it drifts, when to set).
- The `--serial` fake devices compile `sim/hmc8012.ts` and `hmc8042.ts`, which now import `sim/rtc.ts` (types and a
  `Date` only); check that its bundle picks the new file up. Its w-checks judge lines by the allow-lists:
  `SYST:TIME?` and `SYST:DATE?` are on them, so the measurement after each connect passes; a check of "exactly what
  a connect sends" sees these queries after the state read.

## Before first real use (waits for the owner's go-ahead)

Nothing below has been tried; the tool has never written to an instrument from a browser.

1. **Remote and the keys:** whether `SYST:DATE` / `SYST:TIME` over VCP put the HMC8012 and the HMC8042 in Remote and
   lock their keys, and whether the set's `SYST:LOC` gives them back (hmc8012.md rule 5: queries alone do not).
   set-clocks.ps1 ended with `SYST:LOC` but did not look.
2. **The browser's timing:** the worker's timer lateness, the Web Serial write's delay and the instruments' own
   processing time against `LEAD_MS` (2) and the 5 ms tolerance; compare the tool's measurement after a set with
   `probe/clock.mjs measure` (BL525). Start with one instrument that is not logging, with the owner watching.
3. **The measurement over Web Serial** against `probe/clock.mjs` on the same instrument (both queries only, which the
   owner's rules allow): the offsets should agree within their uncertainties.
4. **A logging meter while measured:** rows = conversions on the real meters (the real run's compare tools,
   `scripts/harness/bench/compare/`), as the simulated test shows.
5. **Not to be tried on a log the owner needs:** what a meter does with `SYST:TIME` while its own log runs (the tool
   never sends it then; the simulator's `-221` is a guess), and whether a supply's own log can be seen at all (D36:
   the tool never asks; the visitor's tick decides).
6. Whether `SYST:DATE` alone restarts the sub-second count (it is sent first, so either way the time line that follows
   decides; worth knowing for BL525).

## What this does not cover

- Measuring again during a long run to follow the drift (up to 9 s a day between the meters): BL524.
- The real timing (above, BL525). The page (M6a).
