# Notes of step G6b: events and trace in their own files (2026-12-18)

Step G6 of [plan.md](plan.md), second half (G6a built `trace2.ts`, [notes-G6a.md](notes-G6a.md)). Branch `debug-log`.
Module map: [modules.md](modules.md).

## What changed

- **Two files per session, format 2.** `DebugLog` takes `trace: { bus, sink?, mode?, writer? }` (record.ts). The events
  sink gets every line but the SCPI trace, and the `dropped`, `slow-write`, `slow-flush` and `write-failed` lines of
  both files (`file=events|trace`), so a trace drop never deletes the line about an earlier one. The trace sink gets
  the format-2 lines, its own header (`# <tool> debug log, format 2, trace`, clock pair, `# trace: mode=…; slow_ms=60;
  fold_ms=5000`, the meta) at its first line, the hourly clock pair lines, and `# trace end: <time>; lines=n` at stop.
  The events header says `format 2, events`; `FORMAT_VERSION` is 2. A log without `trace.sink` writes everything in
  one file (`format 2`). In the bench: events `InstrumentControl_debug_<date>_<time>.txt` (parts
  `<session>_part-<n>.txt`, `EVENTS_CAP_BYTES`), trace `…_trace.txt` (parts `<session>_trace-<n>.txt`,
  `TRACE_CAP_BYTES`), one folder, each counted in stored bytes as G5 built.
- **The trace bus** (`lib/debuglog/bus.ts`, `TraceBus`): `KeyTap` hands raw tuples (commands and replies clipped to
  512) to `Taps.bus` while it has a listener (one boolean check otherwise). The `DebugLog` listens while it is on,
  `scpi` is ticked and the mode writes a rolling trace; it feeds its `Trace2Writer`, ticks it with the 3 s flush and
  flushes it when the tick or the mode goes and at stop. `ScpiProbe` is gone. The taps are set while the links probe
  runs or the bus has any listener (`bus.onChange` → `Taps.sync`).
- **Trace modes** (engine): `off`, `faults`, `folded` (default; the "scpi" tick of today), `every` (`fold: false`, the
  switch G6a already had, tested in trace2.test.ts). `DebugLog.setTraceMode`, `debugStart`'s optional `trace`
  (PROTOCOL 19), `DebugEnv.traceMode`; the start line says `trace=<mode>`, a change a `trace-mode` line and a
  `# trace: mode=… from …` comment in the trace. **`faults` writes nothing until G7** (no listener, no trace file).
- **Part boundaries:** a trace batch that fills its part (`DebugSink.fills`, new on `PartsSink`) or comes after
  `roll()` first writes the writer's open folds into that batch and ends its references (`Trace2Writer.reset`), so
  every trace part reads on its own (`expand(part).unplaced` is 0 even after the cap removed the part before).
- **Files:** `BenchDebug` lists both (the trace once it has a part), compresses, downloads and deletes each on its own
  (deleting the last file of a session removes its folder), finds both after a crash (`readFound`: ready from the
  events' `stop` line or the trace's end line; a format-1 folder reads as an events file). `DebugLogView` sums both
  (`bytes`, `stored`, `written`, `dropped`, `droppedSpan`, `capBytes`) and adds `files` (per file) and `traceMode`.
  Copy debug adds `traceFile` and `traceMode`. **The page is unchanged:** Files shows two "Debug log" rows.
- The summary's `size:` line is the events file's; a new `trace:` line has the mode, the writer's counts and the trace
  file's sizes.

## Decisions

- The bus subscription lives in `DebugLog` (not a probe), so a mode change and the scpi tick are one place
  (`syncTrace`), and the writer's last lines are written even after the tick went (they bypass the category check).
- Trace lines are formatted when the writer emits them (in the tap's call, ~0.3–0.5 µs each, G6a), as format 1 did.
- `roll()` of the trace is applied after its next batch, not at once: rolling at once would start the new part with
  lines that refer to the old one.
- Off: no listener on the bus, no tap, no timer, nothing made (split.test.ts "off", debuglog.test.ts G2 off).

## For G7b (capture ring) and G9 (page)

- G7b: `listen` on `BenchDebug.traceBus` (the taps' `TraceBus`) for the ring; nothing in the taps changes. Mode `faults` must then make the captures; today it only keeps the writer off. `traceRolls(mode)`
  says whether the rolling trace runs.
- G9: the trace mode choice (`client.debugStart(cats, meta, mode)`), words for the two files (the trace row could say
  "Debug log, SCPI trace"; `DebugLogView.files[].which`), the chip's size is the two files together, the card's
  "File:" names the events file only, the download shape (events + captures as one text, the trace as `.gz`), and
  `howto.md`.
- G11: `scripts/harness/bench/analysis/lat.mjs` reads the trace file's `reply` lines as before (folded repeats have no
  line; they are under 60 ms); `split.mjs` gets the events file without send/reply lines.

## Tests and checks

- New `lib/debuglog/split.test.ts` (6): the split (no trace line in the events, only format-2 lines in the trace,
  `expand` equal to the bus's tuples but each folded repeat's own latency and time, counts and summary); the four
  modes (off and faults: no listener, no tuple, no trace file; every: no `same`, one line per exchange); mode and tick
  changes while on; 240 s at a 256 kB trace cap: every dropped part said in the events with `file=trace`, each trace
  part read alone; `roll`; off.
- Bench (debuglog.test.ts 11): the scpi test rewritten for the trace file (a run of the taps' tuples, per instrument),
  the modes through `debugStart` and a refused one, the restart recovers both files (and deleting the trace alone keeps
  the events). compress.test.ts and compressLive.test.ts look at the trace file and sum both files in the view;
  record.test.ts expects format 2; whyrules.test.ts knows the new refusal; format.test.ts has Copy debug's new fields.
- Named files on Node 22: all pass. `npm run typecheck`, `npm run check:repo` (10) pass. Full suite on Node 22: 2472 pass,
  3 fail, 3 skipped of 2478; the failures are timing budgets of the plotter (`sliced`, `exportRun`) and the serial monitor's colour-rules test,
  which import nothing changed here (with Node 26 the gzip-member tests of compress/live fail too, also
  `lib/bench/log/live.test.ts` untouched: Node 26's zlib, not this step).
- Browser harness on the static export (served on 3071): `--g3` 16 of 16 (new g13: the SCPI trace ticked gives two
  files in Files, the events of format 2 with no trace line, the trace of format 2 with its end line, both
  downloadable) and `--c9` 20 of 20.
- Backlog: BL577 (the events file's 5-minute parts under "Compress while logging").
