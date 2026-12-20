# Notes from step G7a: the capture engine (2026-12-18)

Framework-free, nothing wired yet (G7b, after G6b). Files: `lib/debuglog/capture.ts` (`CaptureEngine`),
`captureTypes.ts` (sink, info, options, stats, `reasonsText`), `captureRing.ts` (`TupleRing`), `captureTriggers.ts`
(`TriggerTable`, `TRIGGERS`), `captureTestKit.ts` (memory sink, synthetic trace; tests only). Tests: `capture.test.ts`
(8) and `captureBudget.test.ts` (4), all on `FakeDebugClock`.

## API
`new CaptureEngine({ clock, sink, triggers?, beforeMs=30 s, afterMs=30 s, markMs=5 min, maxWindowMs=10 min,
closeGraceMs=1 s, pumpMs=1 s, sliceLines=2000, capBytes=CAPTURES_CAP_BYTES, perHour=4, ring?, timeText?, zone?,
schedule?, events?, header? })`; `start()`, `push(tuple)` (from the taps, beside `Trace2Writer.add`), `observe(obs)` →
`null | 'opened' | 'extended' | 'joined' | 'counted'`, `trigger(hit)` (a hit already checked), `mark()`, `window(req)`
and `extendWindow(id, until)` (G8), `stored(name, bytes)` (after compressing a capture), `list()`, `stats()`,
`settle()`, `stop()`. Sink: `begin(name, info)` → `{ write(text), end() → stored bytes? }`, `remove(name)`. Names are
stems: `capture-0007-link-timeout` (G7b adds folder and extension). `events(t, kind, details)` gives the events lines:
`capture-begin`, `capture-end`, `capture-dropped`, `captures-limited`, `capture-failed`.
A capture file: the header (`header(info)`, default two comment lines), `capture-begin` (time = window start; `id,
reason, source, severity, at, before_s, after_s`), format 2's every-exchange lines (`Trace2Writer` with `fold: false`;
held sends at the end as `send` lines), `capture-end` (time = window end; `id, reasons=link-timeout M1 x12, worker-late
worker x1, triggers, severity, from, span_s, exchanges, lines`, and `lost`, `stopped=yes` when so); source `capture`.
`expand` reads it back (the begin and end lines count as `other`).

## Trigger table (`captureTriggers.ts`)
| id | threshold (default) | severity | id | threshold | severity |
|---|---|---|---|---|---|
| worker-late | ≥ 250 ms | 2 | log-failed | – | 3 |
| worker-held | – | 3 | clock-jump | \|v\| > 1000 ms | 1 |
| link-fault | – | 3 | error (uncaught, rejection) | – | 3 |
| link-timeout | – | 2 | port (added, removed) | – | 1 |
| link-receive | – | 3 | page-frozen | – | 2 |
| storage-slow | > 200 ms | 2 | page-discarded | – | 3 |
| log-slow | > 200 ms | 2 | page-late (visible only) | > 1000 ms | 2 |

Severity 1 note, 2 warning, 3 fault, 4 the visitor's mark. All on by default. `set(settings)` changes `on`, `threshold`,
`severity`; `settings()` gives only the changes (what G9 stores); `readTriggerSettings(json)` drops junk. A row with a
threshold needs `value`; `hidden: true` never fires `page-late` (worker lateness ignores visibility).

## Windows and budget
A hit opens a window [t − 30 s, t + 30 s]; a hit while it is open extends it to t + 30 s, at most 10 min past its first
trigger (an episode's opening); a new kind or source joins its reasons. Mark now: [now − 5 min, now], severity 4, its
own file beside an open window. Windows may overlap (each file stands alone, as each can be dropped alone). `stop` ends
open windows at once (`stopped=yes`). An open window is formatted as it goes (pump each second), closed 1 s after its end.
Budget: a capture is `first` when it is the first to hold one of its kind-and-source pairs; firsts are never dropped.
After a capture ends (or `stored` changes a size) and while the stored total is over the cap, the lowest severity
goes, oldest first; a new capture can be dropped at once. **Hourly limit 4 a kind and source** (fixed hours from
`start`): a fifth trigger outside a window, or joining a window, is only counted; one already a reason of the open
window still extends it. Why 4: a window lasts 1–10 min, so 4 keep a recurring fault at least every 15 min of an hour,
~0.4 MB gz an hour a pair at R4's rate, and continuous faults are G8's episodes. Each hour (and at stop) a
`captures-limited` events line per pair: `trigger, source, counted, captures, per_hour, from, to`.

## Measured (Node 22, laptop shared with another agent)
- Ring for 5 min of 4 meters at 38 polls/s (92 312 tuples, capacity 2^17): **4.6 MB** heap as struct of arrays (arrays
  3.6 MB; a repeated reply text is kept as the key's last string), against **12.8 MB** as kept tuple objects. Push:
  six stores and one `Map.get`; it doubles while its oldest is younger than 5 min 10 s or held by an open capture, up to
  2^19 (then overwrites, counted in `overwritten`; a capture's `lost`).
- Mark now of that trace: 46 159 lines in 25 slices of ≤ 2 000 lines, one a task: **mean 1.2–3.0 ms, slowest 2.4–11.6
  ms** a slice over three runs (the slowest under load from the other agent; `stats().sliceMsMax`, G7b can log one over
  20 ms). 3.6 MB plain for the 5 minutes.

## What G7b must wire
`push` in the taps (`KeyTap`/`SessionTap`), whatever the trace mode but Off. `observe` from the probes: lag probe
`late` (worker) → `worker-late` value `late_ms`; page lag `late` → `page-late` with `hidden`; `faultLine` code `late` →
`worker-held`, `timeout` → `link-timeout` (or the tap's timeout tuple), other codes → `link-fault`; port read errors →
`link-receive`; storage `slow-*` → `storage-slow` value ms (the probe's own threshold is 20 ms: report every slow op);
the recorder's `slow-write`/`slow-flush` → `log-slow`, `write-failed`/`flush-failed` → `log-failed`; `clock-jump` →
`clock-jump` value the jump; errors probe → `error`; `port-added`/`port-removed` → `port`; page `freeze` →
`page-frozen`, `page-start` with discarded → `page-discarded`. Probes a trigger needs run even when their category's
lines are off (`TriggerDef.category`). `events` → `rec.line(t, 'capture', SELF, kind, details)`; `timeText` →
`rec.time`; `header` → the tool's header with its clock pair; `stored` after compressing a capture; Mark now on the
chip's panel; the chip's count from `stats().captures` and `dropped`.

## How G8 will use it
G8 sits between the probes and `trigger`: it checks with `engine.triggers.check(obs)`, hands the opening to `trigger`
(or `window` and `extendWindow` for up to 10 min), folds the middle into its own per-minute events lines, asks
`window({ from: now, until: now + 10 s })` for samples, `window` around a change of character, and at the end
`window({ from: now − 120 s, until: now })` (the ring keeps ≥ 5 min). `window` bypasses the hourly limit, not the budget.

## Open questions
1. Overlapping windows repeat up to 30 s of trace; worth trimming to the previous capture's end when both are kept?

## For the coordinator to merge
- modules.md: `capture.ts` — `CaptureEngine`: ring of tuples, trigger windows (30 s before and after, extended, ≤ 10
  min), Mark now (5 min), `window` for G8, slices of 2 000 lines a task, budget (firsts kept, severity then age, 4 an
  hour a kind and source, the rest counted). `captureTypes.ts` — its sink, info, options and stats, `reasonsText`.
  `captureRing.ts` — `TupleRing`, struct of arrays, grows while needed. `captureTriggers.ts` — `TRIGGERS`,
  `TriggerTable`, `readTriggerSettings`. `captureTestKit.ts` — memory sink and synthetic trace (tests only).
  `capture.test.ts`, `captureBudget.test.ts` — windows per trigger kind, hidden lateness, extension, Mark now, storm,
  eviction, slice time and ring memory.
- Backlog: (a) open question 1, trimming overlaps; (b) G7b: log a slice over 20 ms in `log`; (c) a ring of the
  events' last minutes too, so a capture shows the lag and storage lines around its trigger.
