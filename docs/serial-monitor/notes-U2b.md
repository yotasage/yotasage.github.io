# Serial monitor: notes from step U2b (the editor's captures and Port field, loggers before connecting, moving a logger)

U2b is the page half of U2 from [feedback-1.md](feedback-1.md) on U2a's engine ([notes-U2a.md](notes-U2a.md)): R19 (several
captures in the editor), R14 (loggers made before connecting, Record without a port) and R15 (changing a logger's port
as one undo entry). Decisions D395–D406 (D407–D419 unused); no backlog item was needed.

## What was built

- **Capture rows (R19)** in the editor's Captures section, a part of its own: `components/Serial/LoggerCaptures.tsx`
  (loaded with the editor; it also holds the editor's `Section`, `Field`, `MarkedRow` and `whereText`, moved out of
  LoggerEditor.tsx). One row per capture: its number, its kind (a pattern with named groups, or values `label=value`),
  ↑ ↓ ×, the pattern with its case switch (Aa) or the values' names, each column's unit, and its own preview: "Matches
  n of the last 200 lines" and the last three of its lines with its own groups marked (D396). "+ Add a capture" up to
  16 (`MAX_CAPTURES`). Under the rows: the logger's columns as the engine makes them (`createCapture` per capture, a
  name two captures share once, "one column from captures 1, 2"), each with its pin to the values strip, then **Keep
  the last value** (off by default) with one sentence on what it does. A values capture without names shows the names
  its first line gives, with "Use these names" (needed when it is one of several, D361). U2a's adapter
  (`withPattern`/`unitsOf` on `captures[0]`) is gone.
- **The spec edits** are framework-free in `lib/serial/page/captureEdit.ts` (`withPattern`, `withUnit`, `withCaptures`,
  `colsOf`, `captureAt`; D401), tested in `captureEdit.test.ts`. `loggerPreview.ts` gained `previewCaptures` and
  `LoggerPreview.caps` (D396). The trial already tries every capture's regex (`specPatterns`); a runaway or bad one is
  named "capture 2" when there are several and its row is outlined (D400).
- **The Port field (R14, R15)**: a select in the editor's Name section listing, by D130's key, this logger's own port
  when it is none of the others, the ports open now, the kept port profiles not open and the examples not open
  (`lib/serial/page/portChoices.ts`, D395, tested in `portChoices.test.ts`). For a new logger on a port that is not
  open the editor says "Waits for <port>: it starts when the port opens"; the list row and the editor's state say
  "Waiting for <port> to open" (D153, D406).
- **New logger with no port shown (R14, D397)**: the Loggers section's **+** is always on. With no port shown the editor
  opens with the first open port, else the newest kept profile, else the first example, and a note that the logger is
  for the port chosen there (the choice is made in the lazily loaded editor, so the first load carries no list).
- **Record with no port (R14, D398)**: Record is on with no port shown; it opens its logger (text, every line) in the
  editor as a new logger with the Port field focused and "Which port should it record? Choose it here, then Start".
  Nothing is made until Start. Its ▾ ("include the lines already shown") stays off with no port; on a saved log's tab
  Record stays off (D286).
- **Moving a logger (R15, D399)**: the Port field is editable for a saved logger. Before Apply the editor says "Apply
  moves this logger to <port>" and, while it runs, "its file closes and a new one starts there. Undo moves it back";
  to a port that is not open, "It waits until <port> opens". Apply commits `moveLogger`'s list with the edit on top as
  **one** undo entry, "Logger <name> moved to <port>" (`useLoggers.saveDraft`); the plan closes the file with reason
  `move` and opens a new one on the new port (U2a).
- useLoggers.ts holds only what it must: `Draft.ask`, the draft's port '' until the editor picks one (`canSave` needs a
  port), Record and New logger without a port, the move in `saveDraft`, and `sources`/`profiles` on its API for the
  Port field. LoggersPanel.tsx: **+** always on, Record on without a port; their titles (`serialLoggers.newTitle`,
  `recordTitle`) now say "of the port shown or of a port you choose" and "every line of a port".
- Words: the editor's in `serialLoggerEd.ts`/`Nb.ts` (lazy, D332), including the undo label "moved to" (only the
  editor applies a move); no new first-load words (two titles reworded in `serialLoggers.ts`/`Nb.ts`).

## Decisions (rows for decisions-build-4.md)

| ID | Decision | Status | Reason |
|---|---|---|---|
| D395 | **The editor's Port field (R14, R15)** is a select by D130's key in groups: this logger's own port when it is none of the others (a saved log's tab, a dropped profile), the ports open now, the kept port profiles not open (a profile's key is its USB IDs' key, as its port's when it opens), the examples not open; saved logs' tabs are not offered (no logger runs over a finished file, D286). The list is made in the lazily loaded editor (`portChoices.ts`) | Chosen 2026-12-10 (U2b) | R14's three sources; the first load does not carry it |
| D396 | **Each capture's own preview:** over the lines the rule takes among the last 200, how many the capture matches and the last three of them with only its groups marked (`previewCaptures`, `markLines(…, only)`), so a capture whose kind of line is rare still shows its lines; a values capture without names shows the names its first line gives, with "Use these names" | Chosen 2026-12-10 (U2b) | R19's "preview per capture"; D361 needs the names |
| D397 | **New logger with no port shown:** **+** is always on; the editor opens on the first open port, else the newest kept profile, else the first example, with a note that the logger is for the port chosen there; the default is visible and changed in the Port field (no forced mode) | Chosen 2026-12-10 (U2b) | R14: the entry point is where loggers already start, the Loggers section's + |
| D398 | **Record with no port shown** opens its Record logger (text, every line) in the editor as a new logger with the Port field focused and "Which port should it record?"; nothing is made until Start, and a port that is not open is recorded once it opens; ▾ (include the lines shown) is off with no port; Record on a saved log's tab stays off | Chosen 2026-12-10 (U2b) | R14 "Record without a port asks which port", with the editor as the question so no new dialog is in the first load |
| D399 | **Changing a saved logger's port** is applied with Apply as `moveLogger`'s list with the editor's other changes on top: one undo entry "Logger <name> moved to <port>"; the editor says before Apply that it moves, and while it runs that its file closes and a new one starts on the new port (to a closed port: that it waits); undo moves it back the same way | Chosen 2026-12-10 (U2b) | R15, D364; D159's new file said first |
| D400 | **A failed regex among several captures** is named "capture N" (its row's number) in the preview's message, and its row is outlined | Chosen 2026-12-10 (U2b) | U2a's `capture.1` names; the visitor sees which row |
| D401 | **Editing captures:** a regex capture's columns follow its named groups by themselves (no `columns`); a unit or a mapping (a column on a numbered group, as links may hold) is kept while its group is still in the pattern, and kept as it was while the pattern does not parse; the CSV columns are the spec's fixed columns (time by default; device time, source, line kept in order) and then every capture's columns, a shared name once; a values capture without names leaves the columns to the engine; the old single `capture` is replaced by `captures` on the first edit only, so an old logger opens unchanged | Chosen 2026-12-10 (U2b) | Typing never drops a unit; old sessions, links and kept setups open as they were |
| D402 | **The columns list** under the captures shows the columns as the engine makes them (with units) and, with several captures, which captures give each; the values strip's pins are there, one per column | Chosen 2026-12-10 (U2b) | A shared column is one tile, so one pin |
| D403 | **Keep the last value** is a checkbox under the columns, off by default, with one sentence: a line fills only the columns of the captures it matches; off, the others stay empty; on, they keep their last value | Chosen 2026-12-10 (U2b) | R19, D362 |
| D404 | **Capture rows:** kind (pattern or values), ↑ ↓ ×, "+ Add a capture" up to 16; a logger with no capture shows one empty pattern row (typing in it makes the first capture, as the single pattern field did; one empty row alone is no capture, so a logger left as it was stays unchanged); a new capture is an empty pattern, left out of the saved spec until it has one (`cleanSpec`); each row's edits are part of the draft, applied with Start or Apply as before | Chosen 2026-12-10 (U2b) | D365's bound; one undo entry per Apply (D158) |
| D405 | **A pattern without groups** is said as what the engine does: its one column, "match", is the whole match (the old words said it only picks lines) | Chosen 2026-12-10 (U2b) | The words follow the engine |
| D406 | **Waiting words:** a logger whose port is not open keeps D153's "Waiting for <port> to open" in the list and the editor; a new logger for such a port says "Waits for <port>: it starts when the port opens" before Start | Chosen 2026-12-10 (U2b) | R14's "Waits for <port>" with the words already in the page |

## Checks

- `lib/serial/page/captureEdit.test.ts` (3 tests): `withPattern` keeps units and numbered mappings while their group
  is there and while a pattern does not parse; `withCaptures` columns (fixed ones kept, shared once, values without
  names, the old `capture` gone); `previewCaptures` on lab board lines with an `OK, dc, code 5` answer: each capture
  its own count and marks; the whole preview's rows with the OK line's temperature empty, and held with `keepLast`.
- `lib/serial/page/portChoices.test.ts` (3 tests): groups and order, saved logs left out, a profile's key equal to its
  port's, the logger's own port first when it is none of them, the default.
- Harness `scripts/harness/serial/ui-u2b.mjs` (`u2bLoggers`, in area `loggers` after U1a's and U1b's rows; 10 rows):
  see the module's head. The fake Web Serial has one lab board on a USB port (the Pico's IDs) besides the examples.

## Results

- `npm run verify` passed: typecheck (both configs), `npm test` 1077 tests, 1074 pass, 0 fail, 3 skipped as before (6
  new: captureEdit.test.ts 3, portChoices.test.ts 3), check:repo (9 checks), the static export (69 HTML routes).
  After it, the empty capture row (D404) and the word trim below were added; typecheck, the logger tests (14 of 14)
  and check:repo passed again.
- `npm run ui` with `UI_ONLY=loggers,values,session,link,bjs` (U1b's work in the same tree): 71 rows, 71 PASS, among
  them U2b's 10 rows; B-JS 119.3 kB (≤ 120 kB). A first run before the empty row failed area `loggers` (the S5c2 rows
  fill the pattern of a new logger at once, so the editor shows one empty pattern row again, D404), one timing row of
  `values` under load (B-LATENCY p95 20.7 ms, PASS on the rerun at 18.8 ms) and B-JS at 121.5 kB; the two first-load
  titles U2b had added were folded into the existing `serialLoggers.newTitle` and `recordTitle` (their words now fit
  both cases), and the rerun measured 119.3 kB.
- Screens: `.local/serial-shots/u2b-two-captures.png` and `u2b-390-{light,dark,hc}.png`.

## Notes for U4's Guide (how captures and ports work for a visitor)

- A logger can have several **captures**. Each is a pattern whose named groups `(?<name>…)` become columns, or
  "Values" for lines of `label=value` pairs. A line matching any capture makes a row; the columns are all the captures'
  columns in order, and a name two captures share is one column (one tile).
- Each capture shows how many of the last 200 lines it matches and its last lines, its values marked. Use two captures
  when a device prints its values on different lines (the lab board's temperature on its status line, the answer to
  `dc 5` on another).
- **Keep the last value**: off, a row leaves the columns of the captures that did not match empty; on, they repeat
  their last value, so every row is complete.
- **Port**: a logger can be made before its port is open: choose an open port, a port you connected before (kept),
  or an example. It shows "Waiting for … to open" and starts with a new file when the port opens. **Record** with no
  port open asks which port in the editor. Changing the Port of a saved logger and pressing Apply moves it; while it
  runs its file closes and a new one starts on the new port; Undo moves it back.

## For the coordinator to merge

- **decisions-build-4.md:** the rows D395–D406 above, after D367 (U2a's).
- **plan.md, U2's row:** "U2a **Done** 2026-12-10 (engine): … (as now). U2b **Done** 2026-12-10 (page): capture rows
  with a preview per capture, the columns as the engine makes them, Keep the last value; the Port field (open ports,
  kept profiles, examples); New logger and Record with no port; moving a logger with Apply as one undo entry;
  D395–D406, [notes-U2b.md](notes-U2b.md). **U2 done.**"
- **modules-page.md**, a section after "Loggers without a port and several captures (U2a, engine)":
  "## The editor's captures and Port field (U2b)
  - `LoggerCaptures.tsx` (the Captures section: rows, each capture's preview, the columns list with pins, Keep the last
    value; also the editor's `Section`, `Field`, `MarkedRow`, `whereText`), loaded with `LoggerEditor.tsx`, which has
    the Port field (`PortField`) and picks a port for a logger made with no port shown (D395–D406).
  - lib `page/captureEdit.ts` (`withPattern`, `withUnit`, `withCaptures`, `colsOf`, `captureAt`; test
    `captureEdit.test.ts`), `page/portChoices.ts` (`portChoices`, `profileKey`, `defaultChoice`; test
    `portChoices.test.ts`); `page/loggerPreview.ts` `previewCaptures`, `LoggerPreview.caps`.
  - `useLoggers.ts`: `Draft.ask`, New logger and Record with no port, the move in `saveDraft` (one undo entry,
    `serialLoggers.undo.move`), `sources` and `profiles` on its API. `LoggersPanel.tsx`: + and Record on with no port.
  - Harness `ui-u2b.mjs` (`u2bLoggers`, area `loggers`)."
  And in the U2a section, replace "Adapters until U2b: LoggerEditor.tsx edits the first capture; useLoggers.ts and
  useValues.ts read the list." with "useLoggers.ts and useValues.ts read the list; the editor's capture rows are U2b's."
- **ux.md, "Logger editor"**, replace the **Captures** bullet with: "- **Captures:** one row per capture (a pattern whose
  named groups are columns, or values `label=value`), added, moved and removed; each row with its columns' units and
  its own preview (how many of the last 200 lines it matches, its last lines marked). Under them the logger's columns
  as the engine makes them (a name two captures share is one column), each with a pin that puts it on the values
  strip, and **Keep the last value** (off: a column whose capture did not match stays empty)." and add after the
  Name/Port line or at the end: "- **Port:** the open ports, the kept ports and the examples; a logger for a port that
  is not open waits for it. Changing a saved logger's port with Apply moves it (one undo entry; while it runs, its
  file closes and a new one starts there, said before Apply). With no port shown, New logger and Record open the
  editor on a port to check."
- **howto.md, "Logging"**: after the Record bullet add "With no port open, **Record** and **New logger** open the
  editor and ask which port: an open port, one you connected before, or an example. A logger for a port that is not
  open says "Waiting for … to open" and starts when it opens. Change **Port** and Apply to move a logger to another
  port (its file closes and a new one starts there; Undo moves it back)."; in the **New logger** bullet replace
  "captures (a regular expression whose named groups `(?<name>…)` become CSV columns, with units and a pin for a
  tile)," with "captures (one or more: a regular expression whose named groups `(?<name>…)` become CSV columns, with
  units, or values `label=value`; a line matching any of them makes a row, each capture shows its own matches, and
  **Keep the last value** fills the columns a line does not give with their last value), the columns with a pin for a
  tile,".
- **ui.mjs** (shared with U1b): the import of `u2bLoggers` from `./ui-u2b.mjs` and `u2bLoggers` added to area
  `loggers` (after `u1bLoggers`), already in the tree.
