# Notes from V2a: the page on the captures model

Step V2a of [feedback-2.md](feedback-2.md) (the coordinator's split of V2; "The model", D500, D501, D506, D509).
Decisions D560–D569 in [decisions-build-6.md](decisions-build-6.md); module lines in
[modules-page.md](modules-page.md) ("The page on the captures model (V2a)") and [modules.md](modules.md).

## What changed

- **The model part** (`lib/serial/page/model.ts`, loaded by `components/Serial/modelLoad.ts` as soon as the page is
  up, D560): the hub no longer reads `serial.loggers` or `serial.tiles` when it is made; the model part reads
  `serial.captures`, `serial.loggers` and `serial.tiles` together, migrates them (`migrate`, D506) and hands them to
  `SettingsHub.adopt`, which writes them back in the new form and keeps the three parts from then on. Before that the
  parts are kept nowhere, so nothing writes over a kept setup. `loadModel()` resolves only after the adopt.
- **Loggers are placed through the plan**: `planCaptures` (loggers picking values get their captures; a logger missing
  a value is `blocked`, D556, and its row says "Not started: no value … in the captures", D567), then `planLoggers`.
  The hidden watches are never in the hub's list; `isWatchName` (now in tiles.ts) leaves them out of the status line's
  count, keep awake and the leave warning (`activeLoggers`).
- **One watch per port and capture** (D561), not V1b's one per port: a tile added or removed changes only its own
  capture's watch, so the other tiles' tracks, sparklines and statistics stay. See "Tile history" below.
- **Tiles are a port and a value** everywhere on the page: the board reads `lo.tileFeed(tile)` (the plan's `feeds`);
  a tile whose port is not open says "Waits for <port>" (tile and Inspector), one whose value the list lacks says so.
  Inspector › Tile has **Port** (`PortSelect.tsx`, the logger editor's list) and **Value** fields, each change one undo
  entry (D564); "Comes from" names value, port and capture; "Edit the capture" opens a logger that picks the value
  (hidden when none; V3 brings the capture editor, D566). **"+ Tile"** in the strip makes a tile of the shown port
  without a logger (D565).
- **The logger editor's Values** (D562): ticks over the list's values, each with its capture in words, its pin (a
  tile of the logger's port and the value) and Rename (`renameValue`, one undo entry); "Add a capture to the list" is
  today's capture rows, joined to the list when the logger is saved. A logger kept with captures of its own (D551)
  shows today's Captures section. Loggers that come in with captures of their own (Record, `addSpec`, a saved inline
  logger) are put in the model at once, so a reload gives the same list.
- **Log this value** (D563) makes a capture of steps (`suggestSteps`; a regex when no steps find it), a CSV logger
  picking it and its tile, one undo entry at Start/Save. **The strip's offer** and the terminal menu's "Values in these
  lines" make a pairs capture and tiles only (D509, D569).
- **Sessions and links** (D568) write and read captures, values, headers and port tiles; Open migrates what it reads.
  **Examples** seed through `exampleParts` (migrate on exampleSetup's output) with the rules, one undo entry.
- **B-JS: 120.0 → 116.9 kB** (of 120): loggers.ts, loggerCheck.ts, exampleSeed.ts with preset.ts and values.ts' list
  functions left the first load for the model part; the tiles UI, the waits and "+ Tile" are on it.

## Tile history (the brief's measurement)

V1b's plan held one watch per port with only the captures its tiles needed, so adding a tile changed the watch's spec
and `planLoggers` made it again: every tile of that port lost its track (sparkline, window statistics) and the board's
TileStats reset when the columns changed. Two ways were open: keep TileStats across a re-plan, or not re-make the
watch. V2a does both: one watch per port and capture holding the whole capture (adding a tile of another capture
adds a watch and leaves the others; adding a tile of the same capture changes nothing), and the board keeps a tile's
TileStats while its port and value stay (a capture edited later re-makes its watch, and its tiles keep their running
statistics; only the ring starts again).

Cost per line (bench-loggers.mjs, "V2a: ten tiles on one port, a watch per capture", the fire hose, ten tiles of ten
step captures): ten watches 611 k lines/s (1.64 µs a line) against one watch of ten captures 647 k lines/s (1.54 µs a
line), 1.06×, about 41× B-RATE (budget ≥ 3×). A watch's own gate and record cost little beside its captures, so
splitting them costs about 6 %; V1b's ten values in one CSV logger ran 499 k lines/s in the same run.

## Verification

- `npm run verify` passes (typecheck both configs, unit tests, check:repo, static export).
- Harness (scripts/harness/serial, `next start` on 3050):
  `UI_ONLY=start,connect,loggers,values,session,link,recover,phone,keys,guide,bjs` 196 of 196 PASS (the V2a rows 10 of
  10); B-JS 116.9 kB of 120. (A first run left stray `.js` files in lib/serial from the devices compile V5a's import
  broke; they were removed and every area run again.)
- `npm run check`: 169 rows, 166 PASS, 0 FAIL, 3 SKIP.
- The harness's devices bundle: V5a's commit made lib/serial/devices import a page type, which the harness's
  `compileDevices` (rootDir lib/serial/devices) refused; `lib.mjs` now compiles with lib/serial as its root and reads
  the devices' modules from `outDir/devices`.

## What V2b, V3, V4 build on

- **V2b** (Captures section, "used by", the list's own Log this value and offer): `settings.captures.list` is the
  hub's part with undo; `model.ts` has `commitParts` (several parts, one undo entry), `renameValue`, `usedBy` (in
  captureList.ts), `newCaptureId`, `uniqueValueName`; nothing deletes a capture yet (BL622). `useValues` exposes
  `captures`; `useLoggers` exposes `renameValue`. The offer and Log this value are done in V2a already (D563, D569);
  V2b only needs to show their captures in the section.
- **V3** (the builder): "Edit the capture" (`useValues.editCapture`, `serial-ti-logger`) should open the capture's
  own editor; `TileFrom` in TileInspector.tsx and `ValuesSection` in LoggerCaptures.tsx show a capture with
  `captureText.ts`; "Add a capture to the list" (the capture rows in values mode) is what the step builder replaces.
  `checkListCapture` checks what it saves; `Draft.add` carries captures made for a draft.
- **V4** (the row): a values logger's `spec.columns` is kept in step with its ticks when it has columns
  (`ValuesSection`'s toggle); `spec.template`/`when` pass through sessions, links and the kept list.

## Open points

- BL621: Open session and links do not show `migrate`'s notes in the review.
- BL622: captures nothing uses stay in the list.
- BL623: a typed capture row with the same recipe as a picked value's capture shifts the rows' counts.
- "+ Tile" needs a value in the list; with an empty list a tile is made through Log this value or the offer (D565).
