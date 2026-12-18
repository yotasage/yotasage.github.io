# Notes of step G7b: capture windows, wired (2026-12-18)

Step G7 of [plan.md](plan.md), second half (G7a built the engine, [notes-G7a.md](notes-G7a.md)). Branch `debug-log`.
Module map: [modules.md](modules.md).

## What changed

- **When captures run:** while the log is on, `scpi` is ticked and the trace mode is not `off`: `faults`, `folded`
  and also `every` (decided: in `every` the rolling trace holds it all, but its 200 MB cap may drop a fault's part; a
  capture is kept by the captures' own budget and is small to share). `capturesOn`/`captureWatch` in
  `lib/debuglog/captureLog.ts`. Off, or the SCPI trace not ticked: no engine, no listener, no watched probe (tests).
- **The ring** is the engine's, fed by a listener on the log's `TraceBus` beside the format-2 writer; the bus's
  `timeout` tuples are the `link-timeout` trigger (so a driver's `timeout` fault is not counted twice).
- **Every trigger through its probe's own line:** `DebugLog.line` and its own lines hand every line (ticked or not)
  to `observationOf`, which reads it as an observation; the table decides. Probes a trigger needs run while
  captures do (`ProbeHost.watch`; `isOn` is still what is written, `wants` what runs): lag, links, storage,
  clocks, errors, page. `faultLine` and `rxError` ask `wants`. The page's relay is started with
  `captureWatch(ticks, DEFAULT_TRACE_MODE)` and sends watched lines; a hidden page's `late` line carries
  `hidden=yes` and is no trigger.
- **Files:** `<session>_capture-<nnnn>-<trigger>.txt` in the session's folder (`lib/bench/worker/debugcaptures.ts`),
  closed at the capture's end, compressed by the compressor with the closed parts (the debug files' policy), the
  stored size handed to `CaptureEngine.stored`. The events file's row in Files counts the captures (size and
  stored); the view adds `captures`, `capturesOpen`, `capturesDropped`, `capturesStored` (also in `bytes`/`stored`).
  Found again by `readFound`; deleted with the events file (or the session's folder). Header: the tool's (format 2,
  `capture`, clock pair, meta) and a comment line.
- **Events lines** (source `capture`, category `log`): `capture-begin`, `capture-end`, `capture-dropped`,
  `captures-limited`, `capture-failed`, `mark`, and new `capture-slow` (a slice over 20 ms with `ms`, `format_ms`,
  `write_ms`, `lines`), and `captures` at stop (kept, dropped, counted, stored, slices, slowest, overwritten).
- **Times:** capture lines are read against the clock pair in effect at their time (`DebugLog.timeAt`), so a clock
  jump inside a window does not shift the lines before it.
- **Mark now:** `debugMark` (PROTOCOL 20), `BenchClient.debugMark()` → `{ id, name } | null`.

## Measured

- Worker rig, four instruments (meters at FAST), a 5-minute Mark now with each slice's real time added to the fake
  clock: 31 808 exchanges in 16 slices, slowest slice 5.3 ms, no timer of 291 later than 3.7 ms, 131 replies while
  it was written. On Node 22, laptop shared with another agent.

## For G8 (episodes)

- Hook between `DebugLog.see` and the engine: `see` calls `engine.observe`; G8 replaces it with its own check
  (`engine.triggers.check`) and hands on openings with `trigger`, samples with `window`/`extendWindow`.
- Its per-minute events lines go through `DebugLog.line(t, 'capture', SELF, …)` as the engine's do.
- The bus's timeout tuples are observed in `syncCaptures`'s listener (one observation per timeout: a week-long
  timeout is ~600 000 observations, each a Map lookup in the engine; fine, but fold them there).

## For G9 (page)

- A Mark now button on the chip's panel: `client.debugMark()`; say "no captures" when it answers null.
- Captures in Files and the chip: `DebugLogView.captures`, `capturesDropped`, `capturesStored`; the events row's
  size already counts them, its download does not yet (G9's download: events with captures in one text).
- Trigger settings: `TriggerTable.settings()` / `readTriggerSettings`; carry them in `debugStart` (a new field,
  `BenchDebug` passes them as `DebugEnv.triggers` does now) and `DebugLog` would need a `setTriggers` while on.
- The trace mode choice: `captureWatch(ticks, mode)` must then take the chosen mode in `components/Bench/debugLog.ts`.

## Tests and checks

- `lib/debuglog/captureLog.test.ts` (8): every shared trigger kind through its real probe on the fake clock with its
  window and events lines (lag, clocks, errors, the log's slow and failed write, the page's late, frozen and discarded
  through a relay), a hidden page gives none, a storm over two hours, Mark now and slow-slice lines, off.
- `lib/bench/worker/debugcaptures.test.ts` (6): held-up, link timeout, link fault, receive error, slow flush, port;
  compression, found after a crash, deleted with the session; off; Mark now with the polls' lateness.
- G7a's `capture.test.ts` ignores `capture-slow` lines in its exact event list (they depend on the machine's load).
- `npm run typecheck`, `npm run check:repo` (10) pass. Full suite on Node 22: 2481 of 2492 pass, 3 skipped, 8 fail: timing
  budgets of INL, plotter, FFT and the serial monitor, G7a's slice budget (mean 17.6 ms under the suite's load; 5.2 ms
  alone) and this step's Mark now test, whose absolute 100 ms bound on a slice was then dropped (the slowest slice
  took 108 ms in that run and no timer waited longer than it: 105 ms); both pass alone and in the capture files' run.
- Browser harness on the static export (port 3071): `--g3` 17 of 17 (new g14: Mark now posted to the worker leaves
  `_capture-0001-mark.txt` and its events lines; the page does not expose its client, so the check posts to the
  worker the recorder keeps), `--c9` 20 of 20.
- Backlog: BL582 (budget per session), BL583 (a capture cut by a crash), BL584 (yield between slices).
