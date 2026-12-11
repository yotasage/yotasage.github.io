# Serial monitor: notes from S5c2 (loggers on the page, 2026-12-09)

What S5c3, S5d and S5e need. Decisions D150–D164 (below, for decisions-build-2.md).

## What changed

- **Loggers panel** (`components/Serial/LoggersPanel.tsx`, left column under Ports, 55 / 45 %): each logger with its
  colour, state dot, name and format, its state and why (logging, stopped, stopped by its stop rule, waiting for its
  start, waiting for the port, paused with D45's reason, held after a restart, not started with the engine's message),
  lines and bytes, the file it writes, Start/Stop, Resume when paused, Delete; a click opens it in the Inspector; `+`
  makes a new one for the port shown. Live counters come from `LoggerLive` (outside React) at most four times a second.
- **Logger editor** (`LoggerEditor.tsx`, the Inspector while a logger is open; × goes back to the port): name with the
  D10 file name it gives, port, colour (one home, applied at once as its own undo entry), rule steps (include/exclude,
  regex, case), captures (a regex whose named groups become the CSV columns, a unit per column), format and time,
  throttle (every N s, on change), start (when started, at a pattern, after N lines, after N s) and stop (by hand, at a
  pattern, after N records, after N s), rotation (none, size MB, every N min, midnight), **Saves to: "In this browser"**
  (the seam for S5e), and the preview. A new logger has Start / Save, not started / Cancel; a saved one Apply / Revert.
- **Preview** (`lib/serial/page/loggerPreview.ts`): the draft's regexes (rule steps, capture, start/stop patterns) are
  tried one by one in S4c's trial worker over the port's newest 200 mirror lines; a timeout says which part ran how
  long on which line and keeps Start/Apply disabled; then `previewLogger` runs a LoggerSet over a MemorySink on the
  page: "Matches n of m; temp: 25.05 … 25.19 · 21 not matched", the file's first rows as written and a CSV sample table.
- **Log this value**: `SerialTool`'s `onLogValue` (S5c1's terminal button and menu) → `useLoggers.logValue(pick)` →
  `suggestRule` → a CSV draft (time + capture) in the editor; Start adds and starts it in one undo entry. Two clicks.
- **Record** (`RecordTools`, toolbar before Find): one click records every line of the port shown as timestamped text
  and opens it in the editor; ▾ holds "Include the lines already shown (n lines)" (kept in `serial.recordShown`).
- **Engine** (`lib/serial/logger/logger.ts`): `LoggerSpec.history` feeds the store's lines from its oldest first, in
  slices of `HISTORY_SLICE` (8192) per batch of new lines, then the live ones (D152); `LoggerSet.lines` split into
  `batch`, `run`, `catchUp` with the same D45 checks. Test `history.test.ts`.
- **Hub part `loggers`** (`lib/serial/settings.ts`, kept under `serial.loggers` by `readLoggers`/`writeLoggers` in
  `lib/serial/page/loggers.ts`, each spec through S5p's `checkLoggerSpec`). `planLoggers` turns the entries into worker
  operations; undo and redo only change entries.
- Words `lib/ui/i18n/serialLoggers.ts` (EN, NB; registered in `lib/ui/i18nRegister/serial.ts` and `lib/ui/translations.ts`), waits `trial` and `history` on the status line (SerialWait.tsx).

## For S5c3 (values strip, tiles)

- Values: `client.values` (key → `ValueTrack`) as before; map a worker key to an entry with
  `lo.placedKey(entryId)` (or `window.__serialLoggers.placed()`); the entry's `colour` is the tile's colour.
- **Pins from the editor:** add a pin button per capture column in `LoggerEditor.tsx`'s Captures section (the rows
  with `serial-le-unit`); on click call S5p's `tilesForCapture(...)` for that logger and column and push the tile
  through the hub (its own part). A pin on a draft that is not saved yet should save it first (or pin after Start).
- "Values in these lines" (D26): make a draft with `capture: { kind: 'values', names }` from `suggestValues` and open
  it with the same path as `logValue` (`openDraft` is internal; add a `logValues(lines)` beside `logValue`).
- The editor offers no `values` capture kind yet and no `deviceTime`/`source` columns (the spec keeps them if set).

## For S5e (storage) and S5d

- **Destination seam:** `LoggerEntry.dest` is `'browser'` only (type `LoggerDest`); the editor's "Saves to" shows
  `serialLoggers.dest.browser`. S5e widens the type (`'folder' | 'download'`), reads it in `readLoggers`, puts the
  picker in that section and calls `client.setDest`/`setFolder`. Journal files per logger are in
  `lo.live.files` (by logger name, from the `storage` events), ready for the Logs list; names are unique (D161).
- **Deleting with unsaved lines** does not ask yet (ux.md): the journal keeps the files and undo brings the logger
  back; S5e's Logs list should decide the question once files can be lost.
- **Record with history on a quiet or closed port:** the old lines go in at the port's next batch of lines (the core
  calls `LoggerSet.lines` only when lines come). A closed port therefore never backfills; "save the terminal" (D28) is
  S5e's answer there. A one-line core change (call `set.lines(store, store.end, store.end, id)` after `add`) would
  start it at once if wanted.
- Session files and links (S5e, S5d): after `checkLoggerSpec`, add loggers with `lo.addSpec(spec, on)` (it cleans the
  spec, makes the name unique and is one undo entry); try their regexes first as the editor does.
- **Phone (S5d):** below 768 px the shell hides both side panes until they are sheets (`data-sheet`), so the Loggers
  panel and the editor are reachable from 768 px up; at 390 px Record works from the toolbar. S5d's sheets should
  host the Loggers section and the editor (`lo.draft` decides that the right sheet is the editor).

## Measured (`UI_ONLY=loggers npm run ui`, Edge 158 headless, other agents' runs beside)

| Row | Result |
|---|---|
| Log this value → Start (two clicks) | editor with `T1 (?<temp>-?\d+(?:\.\d+)?) C`, "Matches 4 of 25", CSV sample `time,temp`, running |
| Temperature journal against the board | 12 rows, values equal to the board's own record (Node `simulate` from seed 1, from tick 4); times against the store's line times through the file's clock pair: worst 0.5 ms; every status line between the first and last row logged |
| Four loggers on one port | temp CSV, Record text, an editor-made JSON (`clock locked`, every 3 s), raw: all running at once; CSV worst 0.4 ms, text 9–10 lines in order, JSON gaps ≥ 2989 ms, raw 8–9 whole lines in order |
| Preview | "Matches 26 of 47" against the harness's own count; CSV sample rows |
| Runaway `^(?<x>(.+)+Z)$` | stopped and named ("the capture ran 1.0 s on line 2") 1003–1016 ms after the trial began; Start disabled; lines kept arriving |
| Record | without history: from the line after the click; with: the store's first line on (54 shown + new, in order) |
| Undo/redo | add (worker logger goes and comes back), edit (name), start/stop, delete: all PASS |
| Reload | 7 loggers kept equal; the 2 that were on run again when the lab board opens |
| Area loggers | 19 of 19 PASS (80 s), with the terminal's own button (S5c1) and 800 px / 390 px rows; `npm run verify` passes (1011 tests, 1008 pass, 3 skipped) |
| Unit tests | history.test.ts 3, loggers.test.ts 7 (plan, kept form, suggestion, Record, preview against the lines, cleanSpec) |

## For the coordinator to merge

**modules.md** (page part, after S5b's line):

- S5c2, loggers: `useLoggers.ts` (entries ↔ worker plan, live counters `LoggerLive`, the editor's draft and preview with the trial, Log this value, Record, `window.__serialLoggers`; D150–D164); `LoggersPanel.tsx` (the left column's Loggers section, `stateText`, `RecordTools` on the toolbar); `LoggerEditor.tsx` (Inspector › Logger with the preview); `styles/SerialLoggers.module.css`; `lib/ui/i18n/serialLoggers.ts`. lib: `page/loggers.ts` (`LoggerEntry`, `readLoggers`/`writeLoggers` for `serial.loggers`, `suggestedEntry`, `recordEntry`, `planLoggers`, `cleanSpec`, `uniqueName`), `page/loggerPreview.ts` (`previewLogger`, `specPatterns`, `csvSample`); tests `page/loggers.test.ts`, `logger/history.test.ts`. Harness `ui-loggers.mjs` (area `loggers`).

and in the logger part: `logger.ts` gained `LoggerSpec.history`, `HISTORY_SLICE` and `Logger.backlog` (D152).

**decisions-build-2.md** rows:

| D150 | **Log this value (S5c2):** the pick goes through `suggestRule` to a CSV draft (time and the suggested capture, named by the suggestion, made unique) opened in the editor with its preview; Start adds and starts it as one undo entry, so a selected value is logged in two clicks; nothing is saved before Start or Save | Chosen 2026-12-09 (S5c2) | ux.md "Log the temperature"; area loggers: 12 rows equal to the board's record |
| D151 | **Record:** one click makes a text logger of every line of the port shown (`record`, `record-2`…), starts it and opens it in the Inspector; "include the lines already shown" is an option under ▾, off by default and kept in `serial.recordShown` | Chosen 2026-12-09 (S5c2) | design.md "Record on the toolbar makes a logger and selects it"; D28 |
| D152 | **The lines already shown (engine):** `LoggerSpec.history` makes a logger take the store's lines from its oldest, 8192 per batch of new lines, before new ones; lines the store drops meanwhile are skipped; raw loggers ignore it; the page spends it once per entry (a later start begins at the live lines); it starts with the port's next batch | Chosen 2026-12-09 (S5c2) | One slice of 8192 lines costs a few ms, under D45's 50 ms; the core (another step's file) is unchanged |
| D153 | **A logger follows its port:** entries carry D130's port key and on/off; while the port has a source an "on" logger is in the worker (armed or running), an "off" one stopped; a reload keeps the setup and an "on" logger starts again (a new file) when its port opens; a closed port's logger waits | Chosen 2026-12-09 (S5c2) | A long log must not end with an accidental reload; ux.md "everything continues" |
| D154 | **The worker follows the entries:** `planLoggers` compares entries with what the page placed (key, source, spec JSON, on) and removes, adds, arms or stops; any change of the spec or source is a new worker logger (its file closed, a new one opened); the colour is not part of the spec | Chosen 2026-12-09 (S5c2) | Undo and redo then only set entries; the worker has no edit command |
| D155 | **The preview:** the draft (cleaned) runs in a LoggerSet over a MemorySink on the page over the mirror's newest 200 lines with their times and flags, 150 ms after the last change; a start by hand or at a clock time is previewed as "when started", rotation and a clock-time stop are left out; it shows matches of the lines, each capture's range, the first 8 rows of the file and a CSV sample (a CSV twin for other formats) | Chosen 2026-12-09 (S5c2) | B-PREVIEW; ux.md's "matches 200 of 200; temp: 31.25 … 31.31" |
| D156 | **No runaway regex is saved:** every regex of the draft (rule steps, capture, start and stop patterns) is tried in turn in S4c's trial worker over the preview lines before the preview runs on the page; a timeout names the part, the time and the line and disables Start and Apply; `untried` (no workers) is accepted with a note; the saved spec is cleaned (no empty steps, patterns, throttles or rotations), so the kept reader (D106) never drops it | Chosen 2026-12-09 (S5c2) | Runaway named 1003–1016 ms after the trial began |
| D157 | **Destination seam:** every logger saves in the browser's journal in S5c2 (`dest: 'browser'`, shown "In this browser"); S5e widens the field and adds the folder, downloads and Logs | Chosen 2026-12-09 (S5c2) | milestones.md: S5e owns storage |
| D158 | **Logger undo:** add, edit (Apply), start, stop, delete, colour and Record are each one change of the hub part `loggers` and one undo entry (the history is sealed after each, as the hub's join key would join any two logger changes within 1 s); Resume after a pause and starting a logger its stop rule ended are actions, not settings, and are not entries | Chosen 2026-12-09 (S5c2) | D20, D109; area loggers: add, edit, start/stop, delete undone and redone |
| D159 | **Applying an edit to a running logger** closes its file and starts a new one (Apply's title says so); the editor keeps a draft, so typing never restarts a logger | Chosen 2026-12-09 (S5c2) | D154; files stay whole records |
| D160 | **Live counters outside React:** states, counters and journal files reach the panel and editor through `LoggerLive` at most four times a second | Chosen 2026-12-09 (S5c2) | Logger states ride on every batch (D60) |
| D161 | **Logger names are unique** among the loggers (`-2`, `-3`… added): D10's file names start with them, and journal events are matched to loggers by name | Chosen 2026-12-09 (S5c2) | Two `temp` loggers would write files of one name pattern |
| D162 | **Where loggers sit:** the left column holds Ports (55 %) over Loggers (45 %), each scrolling; the logger editor takes the Inspector while open and × returns it to the port (Inspector › Logger, design.md); opening a logger opens the Inspector in every layout | Chosen 2026-12-09 (S5c2) | design.md "The shell" and "One home per control" |
| D163 | **A logger's colour** is the first curated swatch no logger has; it is changed in the editor only (applied at once, its own undo entry, no restart) and shown as a square on the panel's row | Chosen 2026-12-09 (S5c2) | One home per control; S5c3's tiles take the same colour |
| D164 | **Record's wait:** with "include the lines already shown" and at least 1000 lines shown, the status line shows "Recording the lines already shown" with lines done of lines shown, ending when they are in or after 1 s without progress | Chosen 2026-12-09 (S5c2) | Every wait is shown; a 1 M-line store takes about 120 batches |

**plan.md** row: `S5c2 | Loggers on the page: panel, editor with live preview and the regex trial, Log this value, Record (with the lines already shown), undo, kept setup | Done 2026-12-09`
