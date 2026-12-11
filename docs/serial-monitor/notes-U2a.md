# Serial monitor: notes from step U2a (the engine of several captures, loggers without a port, moving a logger)

U2a is the engine half of U2 from [feedback-1.md](feedback-1.md): R19 (several captures per logger), R14 (a logger made
for a port that is not open) and R15 (moving a logger to another port), framework-free and checked by tests. The page
half (the editor's Port field and capture rows, Record without a port, the undo entry) is U2b. Decisions D360–D367
(D368–D379 unused); no backlog item was needed.

## The API U2b uses

### Several captures (R19)

- `LoggerSpec.captures?: readonly CaptureSpec[]` (lib/serial/logger/logger.ts) replaces the single `capture`. A line
  matching **any** capture makes a row; the logger's columns are the captures' columns in order; a name two captures
  share is **one** column (D363). Rules, throttling (onChange per column), start/stop gates, device time, rotation,
  raw/text/CSV/JSON lines, `Logger.valueTexts`/`valueNums`/`columnNames` (tiles and pins) work per column as before.
- `LoggerSpec.keepLast?: boolean` (default off, D362): a column the line gives no value (its capture did not match, or
  its group was empty or a values line left its label out) keeps its last value instead of staying empty.
- `LegacyLoggerSpec = LoggerSpec & { capture?: CaptureSpec }`: the form written before U2a. `LoggerSet.add` takes it;
  `capturesOf(spec)` (capture.ts) gives the list (`captures` wins over `capture`). Nothing writes `capture` any more.
- capture.ts: `createCaptures(specs, keep)` → `Capture | null` (one capture is the capture itself, so a one-capture
  logger costs what it did; several are a private `CaptureList`), `createCapture(spec, keep?)`, `capturesError(specs)`
  (the list together: a values capture among several needs `names`, D361), `captureError(spec)` as before.
- Reading from outside: `checkLoggerSpec` (loggerCheck.ts) reads `captures` (at most `MAX_CAPTURES` = 16, D365) or the
  old `capture` as a list of one, checks the list together (problem code `regex`), and keeps `keepLast: true`. So
  sessions (`session.ts` → `checkParts`), links (`link.ts` `decodeLink`), the kept setup (`serial.loggers`,
  `readLoggers`) and anything opened from them read old files as before. `cleanSpec` (loggers.ts) turns a `capture` into
  `captures: [capture]`, drops regex captures with an empty pattern (with none left the columns go too, as before) and
  a `keepLast` that is not true. Presets (`fromPreset`, `presetSpec`), "Log this value" (`suggestedEntry`), "Values in
  these lines" (`valuesSpec`) write `captures`; `suggestRule` still proposes one capture.
- The worker protocol carries `LoggerSpec` unchanged in shape (`captures`); an old `capture` sent by a script is still
  read by the engine.
- Page helpers: `tilesForCapture(logger, captures, list)` (tiles.ts) takes the list (shared names once);
  `hasValuesLogger` looks through every capture; `specPatterns` (loggerPreview.ts) names the captures' regexes
  `capture`, `capture.1`, `capture.2`… (the editor's message words them by the part before the dot, so all read "the
  capture"; U2b may number them); `markLines(spec, lines, n, only?)` marks every capture's groups, or only capture
  `only` (the preview per capture, D367).

### Loggers without a port (R14)

- `newEntry(list, port: PortRef, spec, colour, on = true)` (page/loggers.ts): a new entry for D130's port key of an open
  port, a kept port profile or an example (`PortRef` `{ key, name }`); its name made unique. Nothing needs the port open.
- `waitingFor(entry, sourceOf)`: the port name an "on" logger waits for (its `portName`, else its key), or null.
- `planLoggers` already leaves an entry whose port has no source unplaced (D153); when the port opens the plan's `add`
  op starts it with a new file. Checked in the worker (move.test.ts) and on the plan (loggerPorts.test.ts).

### Moving a logger (R15): the one operation to undo

- `moveLogger(list, id, port: PortRef): LoggerEntry[] | null`: the list with that entry's `port` and `portName`
  changed (null: no such logger, or it is on that port already); Record's `history` is dropped. U2b commits the result
  as **one** change of the hub part `loggers` (one undo entry; undo is the list before, which moves it back the same
  way). Spec, colour, on/off, destination and id are kept.
- The plan: `Placed.port` (the key it was placed for, set by useLoggers) makes the plan's remove a move: `{ op:
  'remove', id, key, reason: 'move' }`, then `add` on the new port's source (or nothing while that port is closed: it
  waits). Protocol: `{ type: 'logger', op: 'remove', key, reason?: 'move' }`; `SerialClient.logger(key, op, reason?)`;
  `LoggerSet.remove(lg, reason)` / `Logger.stopNow(reason)`; `CloseReason` (sink.ts) gained `'move'`, kept in the
  journal entry's `reason`. An edit of a running logger stays a plain remove and add (D159, reason `stop`).

### Adapters left for U2b

- components/Serial/LoggerEditor.tsx: `withPattern`, `unitsOf` and the pattern field edit `captures[0]`; later
  captures are kept as they are and their names join the CSV columns. U2b replaces this with capture rows.
- components/Serial/useLoggers.ts: the placed record gets `port: e.port`; a remove passes `op.reason` to the client.
- components/Serial/useValues.ts: the editor's pin takes the draft's `captures`.
- scripts/harness/serial/ui-values.mjs reads `spec.captures[0]` (the weather station's values logger).
- `npm run ui` was not run (no dev server in this step); U2b's ui run covers these adapters.

## Decisions (rows for decisions-build-4.md)

| ID | Decision | Status | Reason |
|---|---|---|---|
| D360 | **Several captures per logger (R19):** `LoggerSpec.captures` (a list); every capture is tried on each line and a line any matched makes a row; the columns are the captures' columns in order. The single `capture` written before U2a is read as a list of one everywhere (checkLoggerSpec for sessions, links and the kept setup; cleanSpec; the engine's `LoggerSet.add`); new writes use the list. One capture is used as it is (no wrapper), so a line costs what it did | Chosen 2026-12-10 (U2a) | Old files open unchanged; the bench within noise |
| D361 | **A values capture among several needs its names** (the columns must be known when the logger is made); without them the spec is refused with the problem code `regex` and a message naming the capture; alone it still learns them from its first line | Chosen 2026-12-10 (U2a) | Columns learned mid-file would change a CSV's header; the editor fills names from `suggestValues` |
| D362 | **"Keep the last value"** (`keepLast`, off by default): a column the line gives no value (its capture did not match, its group was empty, or a values line left its label out) keeps its last value; off, it is empty (CSV empty cell, JSON null) | Chosen 2026-12-10 (U2a) | R19; one rule for every way a value can be missing |
| D363 | **A name two captures share is one column:** its type from the first capture that has it, its unit from the first that gives one; on a line it takes the value of the first capture in order that matched with a non-empty value | Chosen 2026-12-10 (U2a) | The coordinator's recommendation; `temp` from two line kinds is one series for tiles and plots |
| D364 | **Moving a logger (R15)** is `moveLogger`: one change of the entries (one undo entry, U2b), id, spec, colour, on/off and destination kept, Record's history dropped; the plan's remove carries `reason: 'move'` when the placed port differs, the worker closes the file with close reason `move` (kept in the journal entry) and the add opens a new file on the new port (or the logger waits while that port is closed) | Chosen 2026-12-10 (U2a) | D159's new file, with the reason in the record |
| D365 | **At most 16 captures** per logger (`MAX_CAPTURES`), checked when read from outside | Chosen 2026-12-10 (U2a) | Bounds the work per line like MAX_STEPS |
| D366 | **A logger for a port that is not open** is `newEntry` with D130's key of an open port, a kept profile or an example; it waits (`waitingFor` gives what to show) and starts with a new file when the port opens (D153's plan, unchanged) | Chosen 2026-12-10 (U2a) | R14 |
| D367 | **The preview and trial with several captures:** `specPatterns` lists every capture's regex (`capture`, `capture.1`…), so D156's trial tries each; `markLines` marks every matching capture's groups (the match is the first's), or one capture with `only` | Chosen 2026-12-10 (U2a) | No runaway regex is saved, whichever capture holds it |

## Checks

- lib/serial/logger/captures.test.ts (6 tests): the lab board's and the weather station's simulated lines merged by
  time through one logger with `T1 (?<temp>…) C` and `hum=(?<hum>…)`: CSV and JSON lines rows in line order equal to
  rows made here from the two regexes, empty cells off and held values on; default columns, tiles per column and
  onChange on the held humidity; shared columns; the single-capture identity and D361; keepLast with one capture; the
  old `capture` writes the same bytes as `captures: [capture]`.
- lib/serial/page/loggerPorts.test.ts (3 tests): the plan applied to a LoggerSet as useLoggers applies it: a logger for
  a closed port waits and starts with a new file when it opens; a move is `remove` (reason `move`) and `add`, the
  first file closed as `move`, rows only from the port it was on; undo moves it back the same way; an edit is not a
  move; a move to a closed port closes as moved and waits.
- lib/serial/worker/move.test.ts (1 test, about 5 s): the same in SerialCore with the journal on MemDir and the real
  simulated lab board and weather station; journal entries closed with `move` then `stop`, their CSV rows read back.
- lib/serial/page/oldForms.test.ts (3 tests) with lib/serial/page/oldFormsFixture.ts: the kept loggers, a session file
  and two links as HEAD f1a4ff0e wrote them (every example's loggers, a values capture, a regex with columns, group
  numbers, units, case, device time and a text logger) read as HEAD read them with `capture` → `captures: [capture]`;
  writing them again has no `capture` and reads back to the same string.
- Existing tests moved to `captures` where they check the page's form (loggers, session, values, tiles, exampleSeed,
  core); the engine's tests keep the old `capture` on purpose.

## Results

- `npm test`: 1069 tests, 1066 pass, 0 fail (3 skipped as before; 15 new). Two full runs under load (other agents'
  builds and the dev server) each had logger.test.ts's 24 h test fail once with its loggers paused by D45's 50 ms batch
  check (311 and 1051 records); it passes alone and beside the worker tests (3 of 3) and in the next full run. It was
  not touched here; the one-capture path is the same object as before.
- typecheck (both configs) clean; `npm run build:export` verified the static export (69 HTML routes); `check:repo`
  passes every check this step touches (the one failure, EN/NB parity for `i18n/serialViews`, is U1a's in-progress file).
- `cd scripts/harness/serial && npm run check`: 154 rows, 154 PASS (a first run had s4c's D110 repeat timing 1 FAIL at
  3.8 ms against 2 ms under load; untouched by this step and PASS on the rerun).
- Bench (bench-loggers.mjs, three runs each, the same machine and load): B-RATE-LOG before 803–909 k lines/s
  (1.10–1.25 µs a line for four loggers), after 862–962 k lines/s (1.04–1.16 µs); the lab board's day through four
  loggers before 606–1063 ms (the first run cold), after 551–670 ms. Within noise: a one-capture logger runs the
  capture itself, as before.

## For the coordinator to merge

- decisions-build-4.md: the rows D360–D367 above, after D356 (U1a's).
- plan.md, U2's row: "U2a done (engine): `LoggerSpec.captures` with the old `capture` read as a list of one,
  `keepLast`, shared columns; `newEntry`/`waitingFor` for loggers without a port; `moveLogger` and the plan's remove
  with `reason: 'move'` (CloseReason `move`); D360–D367; notes-U2a.md. U2b next (the editor's Port field and capture
  rows, Record without a port, one undo entry per move)."
- modules.md, the capture.ts line: "`createCaptures` (U2a: one capture as it is, several as `CaptureList`: columns in
  order, a shared name one column, `keep`), `capturesOf` (the old `capture` as a list of one), `capturesError`"; the
  logger.ts line: "U2a: `LoggerSpec.captures`, `keepLast`, `LegacyLoggerSpec`; `LoggerSet.remove(lg, reason)`; tests
  `captures.test.ts`"; sink.ts: "`CloseReason` adds `move` (U2a)"; the worker part: "`logger` remove takes `reason:
  'move'` (U2a); test `move.test.ts`"; modules-page.md, page/loggers.ts: "U2a: `newEntry`, `waitingFor`, `moveLogger`,
  `Placed.port`, the remove op's `reason`; tests `loggerPorts.test.ts`, `oldForms.test.ts` with `oldFormsFixture.ts`";
  loggerCheck.ts: "`captures` (`MAX_CAPTURES` 16) or the old `capture`, `keepLast`"; tiles.ts: "`tilesForCapture` takes
  the captures list"; loggerPreview.ts: "`specPatterns` names `capture.1`…, `markLines(…, only?)`".
- architecture.md §3: "line ──▶ rule ──▶ captures (U2a: any of several regexes or values captures; named groups →
  typed values; a name two share is one column; a column with no value on the line empty, or its last value with Keep
  the last value)".
