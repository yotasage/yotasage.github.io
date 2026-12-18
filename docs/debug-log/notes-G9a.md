# Notes of step G9a: the engine half of the page step (2026-12-19)

Step G9 of [plan.md](plan.md), part a: everything G9b's page needs from the worker, so G9b only builds UI. Branch
`debug-log`. Module map: [modules.md](modules.md).

## What G9b calls

- **Settings:** `DebugSettings` from `lib/debuglog` (settings.ts): `{ trace, caps: { events, trace, captures },
  triggers, windows: { beforeMs, afterMs, markMs, maxMs }, episodes: EpisodeSettings }`. Defaults `debugSettings()`
  (folded; 1 GB, 200 MB, 500 MB stored; 30 s, 30 s, 5 min, 10 min; `EPISODE_DEFAULTS`). Keep it with
  `writeDebugSettings(s)` (JSON with `v: 1`) and read it back with `readDebugSettings(x)` (any earlier shape; an odd
  value falls back to its default on its own; ranges in settings.ts: caps 1 MB–1 TB whole bytes, before/after
  1 s–30 min, Mark now 10 s–30 min, extension 10 s–24 h, episode closing/change/sample at most 30 min, the rest as
  `readEpisodeSettings`). Trigger rows: `TRIGGERS` (id, English `text`, `threshold`, `severity`, `on`,
  `visibleOnly`), changes as `TriggerSettings` (`{ [id]: { on?, threshold?, severity? } }`; `TriggerTable` edits them).
  With episodes on, the trigger window's limit is `episodes.openingMs` and `windows.maxMs` is unused (say so).
- **Start and change:** `client.debugStart(categories, meta, trace?, settings?)` (PROTOCOL 21). At a start the log
  takes `settings` whole; while on, the same call with `settings` changes caps, triggers, windows and episodes at once
  (the windows from the next capture; a lower captures' cap evicts now; episodes turned off end an open long one,
  `still_going`). `trace` wins over `settings.trace`; without `trace` the mode comes from `settings.trace`. Each call
  with settings writes a `settings` events line (what is in force). `components/Bench/debugLog.ts` is unchanged: it
  sends no settings yet, so the log runs with the defaults; it still calls `captureWatch(ticks, DEFAULT_TRACE_MODE)`:
  pass the chosen mode there in G9b.
- **Mark now:** `client.debugMark()` as before (G7b); `null` when no captures run (say "no captures").

## What G9b reads: `Snapshot.debug.retention` (`DebugRetentionView`, protocolDebug.ts; null before any log)

- `files`: always three, `which` `events`, `trace`, `captures`, each `{ stored, capBytes (in force), wantedCap (asked),
  perHour (stored bytes an hour over the last hour, null in its first minute), rateSpanMs, holdsMs (capBytes at that
  rate; null with no rate or 0), whole, keptFrom (Unix ms: the start, or the last line the cap removed), dropped,
  droppedSpan }`. "events: whole run" is `whole`; "trace: last 9 d" is `now − keptFrom`; "holds about 2 d at this
  rate" is `holdsMs`. Rates are sampled when the snapshot is made, while on; after Stop they stay as they were.
- `captures`: `{ kept, open, dropped, limited, stored, droppedBytes }` ("12 captures (3 dropped)").
- `episode`: `{ episodes, open, long, since (Unix ms of its first hit), faults: [{ trigger, source, n }], folded }`:
  "a fault going since 02:14: link-timeout HMC8012:… ×5 200" while `long`.
- `quota`: `{ caps, scaled, quota, usage, budget }` or null: when `scaled`, the caps in force are under the asked ones
  because of the free disk (BL589's words, G10).
- `settings`: the settings in force (its `trace` the log's mode), to fill the card after a reload of a running log.

## Downloads

- An events file's `client.download(session, id)` is now one text (`InstrumentControl_debug_<…>.txt`):
  `# Instrument control debug log, format 2, download`, a `# contents:` block (session, start and stop, each file's
  parts with numbers, kept compressed, lines and span, what the caps removed with spans and bytes, the captures' budget
  counts, each capture with `from`, `span_s`, `reason`, `source`, `severity`, `reasons`, `exchanges`, `bytes`), then
  `# ----- begin events: <name>; bytes=n -----` … `# ----- end events: <name> -----` and the same per capture
  (`capture: <file>`). `gz: true` gives that text gzipped (`.txt.gz`).
- The trace: `client.download(session, traceId, true)` (`…_trace.txt.gz`); without `gz` still plain. G9b's Download of
  a debug session should offer both files (events text, trace `.gz`); Files keeps its two rows.
- A session found on load downloads the same sections; its contents block says what is missing by part and capture
  numbers only (BL591).

## Decisions

- Settings travel in `debugStart` (no new command): the protocol already took categories and the mode while on.
- The rate counts stored bytes plus what the cap removed, so a drop does not read as a stop; a compression catching
  up reads as a lower rate (never below 0). A part not compressed counts plain (the brief: err on the safe side).
- The download is a Blob of the parts' own Blobs (gz parts unpacked by the browser's stream, BL558): only the contents
  block and each capture's first and last 4 kB are read into the JS heap; a pause (a new task) between parts.
- debuglog.ts stays under 40 kB (39 406 B): the view's assembly and the download are their own files; protocol.ts's
  debug types moved to protocolDebug.ts (protocol.ts 36 012 B).

## Tests and checks (Node 22)

- New: `lib/debuglog/settings.test.ts` (6: parser, defaults, odd values, the engine's options and line, the rate meter,
  `configure` during a long episode and `setCap`), `lib/bench/worker/debugsettings.test.ts` (3, worker rig: settings at
  a start and while on, the retention view, the download read back byte for byte also after a reload).
- Changed: `debuglog.test.ts`, `compressLive.test.ts` read the events through `readDownload`.
- `lib/debuglog`, `lib/bench/{worker,log,view}`: 360 of 360. Full suite: 2504 of 2515, 3 skipped, 8 fail, none
  importing this step's code: INL levels 16-bit timing, plotter F52 (fails on main) and three plotter timing budgets,
  the serial monitor's colour rules, examples (passes alone) and client fire hose (timing).
- `npm run typecheck`, `npm run check:repo` (10) pass. Analysis `node check.mjs`: 27 of 27 (7 new for the download).
- Browser harness on the static export (71 routes, served on 3071): `--g3` 17 of 17 (g13 now reads the events from
  the download, its contents block naming the Mark now capture and the capture's own section), `--c9` 20 of 20.
