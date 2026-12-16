# Notes from V1b: the captures list, tiles and loggers on values (engine and page logic)

Step V1b of [feedback-2.md](feedback-2.md) ("The model", D500, D501, D504–D506, D509). Decisions D540–D557 in
[decisions-build-6.md](decisions-build-6.md). Library code only: the page imports none of it yet (V2 switches over).

## API (one line per export)

**lib/serial/logger/template.ts** (engine and page): `TemplatePart`; `MAX_TEMPLATE` 512; `TEMPLATE_FIELDS` (time,
port, line, deviceTime); `parseTemplate(src)` → `{ parts }` or `{ error }`; `templateNames(parts)`;
`escapeTemplate(text)` (braces doubled); `writeTemplate(parts)`; `renameInTemplate(src, map)` → new text or null.

**lib/serial/logger/logger.ts**: `LoggerSpec.template` (text logs: the row from the template, D542) and
`LoggerSpec.when: 'all'` (a row only when the line gives every column, D543). Old specs write the same bytes.
**capture.ts / mods.ts**: `ValuesCaptureSpec.as` and `units` (a pairs value's column name and unit by position, applied
by mods.ts in the worker, D545).

**lib/serial/page/captureList.ts** (types and reads; imports capture.ts only):
`CAPTURES_KEY`; `MAX_LIST_CAPTURES` 64, `MAX_LIST_VALUES` 128, `MAX_CAPTURE_VALUES` 64;
`PairValue`, `StepsListCapture`, `RegexListCapture`, `PairsListCapture`, `ListCapture`, `CaptureKind`, `CapturesSettings`, `ModelParts`, `ValueInfo`;
`isCaptureId`; `newCaptureId(list)`; `regexColumns(pattern, columns?)` (as the engine makes them, each with its group);
`captureValues(c)`; `valuesOf(list)`; `valueMap(list)`; `WATCH_PREFIX`, `watchName(port)`, `isWatchName(name)`,
`watchId(port)`; `tileSourceOf(tile)` → `{ logger, column }` for either tile form (the board's lookup);
`usedBy(parts, value)` → `{ tiles, loggers }` ids.

**lib/serial/page/captureCheck.ts** (imports steps.ts): `CaptureProblem` (`code`, `detail` sentence, V1a's `key`/`params`);
`CompilePattern`; `checkListCapture(x, compilePattern)`; `checkCaptureList(x, compilePattern)` → `{ list, problems }`;
`readCaptures(raw, compilePattern)`, `writeCaptures(v)`, `capturesCodec(compilePattern)` (the hub's pair);
`uniqueValueName(base, taken)` (D552); `renameValue(parts, from, to)` → `{ value: ModelParts }` or `{ problem }` (D553).

**lib/serial/page/capturePlan.ts**: `CompileSteps`; `ROW_FIELDS`; `PickedValue`; `pickCaptures(list, picks, compileSteps)`
→ `{ captures, missing }`; `headerOf(entry, value)`; `plannedSpec(entry, list, compileSteps)` → `{ spec, missing }`;
`CapturePlan`; `planCaptures(list, loggers, tiles, compileSteps)` → `{ entries, blocked, unfed }` (D550, D556).

**lib/serial/page/captureMigrate.ts**: `MigrateNote`; `OldParts`; `HEADER_TAKEN`, `headerProblem(h)`;
`migrate({ captures?, loggers, tiles })` → `{ captures, loggers, tiles, notes }` (D506, D551, D555, D557): pure, idempotent.

**lib/serial/page/loggerValues.ts**: `LoggerValues`; `checkLoggerValues(rawEntry, checkedSpec, valueNames?)`;
`readLoggerEntries(raw, valueNames?)`; `writeLoggerEntries(list)` (the kept `serial.loggers` with values, headers,
template and `when`; readLoggers still reads the rest of it).

**lib/serial/page/portTiles.ts**: `checkPortTile(x)`; `checkAnyTile(x)`; `checkAnyTiles(x)` (both forms);
`portTile(value, port, list)`; `moveTile(list, id, port)`; `tileWaitsFor(tile, sourceOf)`.

**Types**: tiles.ts `TileLook`, `PortTileSpec`, `StripTileSpec` (`ValueTileSpec` extends `TileLook`); loggers.ts
`LoggerEntry.values`, `LoggerEntry.headers`.

## What V2, V3, V4 call

- **Reading anything from outside** (the kept parts at load, a session after `planOpen`, a link after `sessionOfLink`
  and `planOpen`): read as today, then `migrate({ captures, loggers, tiles })` once, and keep its result as the hub's
  parts (`captures` new, `loggers`, `tiles`). Kept old entries in localStorage are migrated at the first load after V2;
  write them back in the new form. `notes` can go to the review's problems.
- **The hub**: add the part `captures` (`Settings`, `DEFAULT_SETTINGS`, the constructor; codec `capturesCodec`), swap
  the loggers' codec for `readLoggerEntries`/`writeLoggerEntries` and the tiles' for `checkAnyTiles` + migrate. A
  rename changes three parts: make it one undo entry.
- **Sessions and links**: write `captures`, loggers' `values`/`headers`/`template`/`when` and port tiles; read them with
  `checkCaptureList`, `checkLoggerValues` (session.ts `checkParts`, link.ts `o.l`/`o.t` plus a key for captures) and
  `checkAnyTiles`. `linkApply.linkOf` filters tiles by logger name: by port from V2 on, and the link takes the captures
  its loggers and tiles use.
- **Placing loggers**: `planCaptures(captures, loggers, tiles, compileSteps)`, then `planLoggers(plan.entries, …)` as
  today. Show `blocked` loggers as waiting for their values, `unfed` tiles as having no value. The strip reads a tile's
  track by `tileSourceOf(tile)`; the Loggers panel, the logs and the session writer leave out `isWatchName` entries.
- **Values strip offer** (D509): a pairs capture (`newCaptureId`, `uniqueValueName`) and `portTile` per value; no logger.
  `values.ts`' `valuesEntry`, `pinsFor`, `hasValuesLogger`, `renamedTiles` and `exampleSeed.ts` become list-based
  (examples: run `migrate` on `exampleSetup`'s output, or build the list directly in V5).
- **V3 builder**: `checkListCapture` for what it saves; import `lib/serial/logger/mods` for previews (D532), which now
  also names pairs columns (`as`).
- **V4 row**: `spec.columns` (value names and `ROW_FIELDS`), `spec.template` (`parseTemplate` for the editor, `{name}`
  chips, `escapeTemplate` for typed text), `spec.when: 'all'`, throttle `every` + `keepLast` for "at most every N s
  with the latest values"; `checkLoggerValues` gives the editor's reasons; the preview (loggerPreview.ts) runs
  `plannedSpec` and must import mods.ts to show renamed pairs and modifiers.

## What stays lazy (B-JS 120.0 of 120)

Nothing first-load changed: capture.ts, tiles.ts, loggers.ts gained types only. Everything new imports steps.ts
(17 kB) or the compiler (14 kB) except captureList.ts and template.ts. V2 must not import captureCheck, capturePlan,
captureMigrate, loggerValues or portTiles from a first-load module without measuring (`UI_ONLY=bjs npm run ui`); the
hub can hold the raw `serial.captures` text and check it once the module has loaded, and `compileSteps` can run where
the plan is made after load (the loggers start after the worker anyway).

## Tests and numbers

- `lib/serial/logger/template.test.ts` (5): template parts, braces and errors; rows with values, time, port, line,
  device time, missing values; unknown names refused; "all" with and without "Keep the last value"; two values from
  different lines every 5 s; pairs columns renamed with units and modifiers.
- `lib/serial/page/captureModel.test.ts` (9): the list's values, checks refusing 15 bad forms with a message, list
  limits and the codec, names, the rename through tiles, loggers and the engine's file, the plan (blocked, unfed, the
  watch per port holding exactly its tiles' captures in the list's order, `planLoggers` on it), every-5-s through the
  plan, the kept loggers with values and 14 refused forms, port tiles.
- `lib/serial/page/captureMigrate.test.ts` (5): the kept loggers, the session and both links of oldFormsFixture.ts,
  every example's presets and tiles, and 11 hand-made loggers with 11 tiles migrate; every planned spec writes the same
  bytes as the old over 40 s of six simulated devices plus hand-made lines; a second migrate changes nothing; the new
  forms are written and read back the same; each example tile's watch gives the value its logger gave.
- Whole `npm test` 1423 of 1426 (3 skipped) on Node 26; bench (D554): ten values 322 k lines/s (21× B-RATE), as a
  template 347 k lines/s, B-RATE-LOG 844 k lines/s. Node 22: the new tests 19 of 19 (the whole suite's one failure there
  was the plotter's timing row sliced.test.ts, which passed run again). `npm run verify` passed. `npm run check`
  (scripts/harness/serial): 162 PASS, 2 FAIL, 3 SKIP under load: ports' pacing (timing) and worker's "CPU 4×"
  calibration (×3.33 against > 3.5; it times a spinning worker without loggers); alone, `--ports` 25 of 25 and
  `--worker` 36 of 36 (×4.00), and HEAD's engine gave ×7.35 on the same row, so the row is the machine's noise.

## Open points

- BL619: a watch holding several captures keeps last values (so each tile shows its latest), so a tile's statistics
  and sparkline count its kept value again at each line of another capture; per-column freshness in the values event
  would fix it.
- BL620: an old watch's include and exclude steps are not carried over; its tiles see every line of the port.
- Adding or removing a port's tile changes its watch's spec, so `planLoggers` makes the watch again and the port's
  tiles lose their tracks: V2 should keep tracks by port and value, or keep the watch when only a tile was added.
- A logger's header follows a rename unless it has one of its own (D547); the editor may want "keep the column's
  header" as a choice.
