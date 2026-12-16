# Notes from V2b: the Captures section and "Used by"

Step V2b of [feedback-2.md](feedback-2.md) (the coordinator's split of V2; "The model": Used by, D500, D509).
Decisions D570–D576 in [decisions-build-6.md](decisions-build-6.md); module lines in
[modules-page.md](modules-page.md) ("The Captures section and "Used by" (V2b)"). Ran beside V3a (the builder).

## What changed

- **The Captures section** (D570): the left column is Ports, Captures, Loggers. Its header (fold, count when folded,
  "+") and empty line are on the first load (`CapturesPanel.tsx`, words in serial.ts); the rows are `CaptureRows.tsx`,
  loaded with the idle parts. The fold is kept in `serial.layout` (`folded.captures`) as Ports' and Loggers'. Before
  the model part has read the kept list the section shows no empty line, so a kept list never flashes "No captures yet".
- **A row**: the capture in words (steps in V1a's sentences through `captureText`, a regex as itself, pairs as
  "label=value pairs: …"); a click on it calls `openCapture(id)`. Under it each value with its **latest reading** on the
  port shown (the newest text of the tracks that feed it: a tile's watch of that port, else a logger of that port
  picking it; every 250 ms, written into the cell without React; "—" otherwise, D576), its unit and a **pin** (a tile of
  the port shown and the value, one undo entry each way). Then **Used by**: each tile ("tile T1 (Lab board with a
  temperature sensor)", selecting it in Inspector › Tile) and each logger ("logger temperature", opening its editor).
- **The other way** (D571): Inspector › Tile's "Comes from" makes its capture a link (`serial-ti-capture`), the
  sentence kept whole; the logger editor's Values make each value's capture a link (`serial-le-capture`). Both call
  `openCapture(id)`. V3a's SerialTool now fills `openCapture` with Inspector › Capture; it still sets
  `window.__serialCaptureOpened` for the harness.
- **Delete a capture** (BL622, D574, D575): × on a row. When tiles or loggers use its values a dialog (the Logs view's)
  names them and says what happens; the delete is one undo entry (`deleteCapture` + `commitParts`): the capture goes,
  its tiles go, loggers stop picking its values (values, columns, "on change", headers); a logger that would pick
  nothing else keeps its picks and says "Not started: no value temp in the captures" (D567), so it never turns into a
  logger of whole lines. An open logger editor drops the values too.
- **The examples open with captures made of steps** (D572): `exampleModel` in exampleSeed.ts, used by model.ts
  `exampleParts`. Each preset's step capture joins the list (the list's own when the steps, modifiers and unit are the
  same, else `newCaptureId` and `uniqueValueName`); the logger picks the values with its CSV header kept as the preset's
  column when a name had to change (the weather's `temp` is `temp_2` beside the lab board's, header `temp`); value tiles
  are tiles of the port and value. Text loggers and a preset whose captures no longer fit go through `migrate` as
  before. `exampleSetup` (the rules' form) stays for the tests that compare against it.
- **Phone** (D576): at 390 px the section is in the Loggers sheet above the loggers (SerialPhone.module.css hides it in
  the Ports sheet); the sheet's title stays "Loggers and logs" (BL625).

## The GPS without a fix (V5a's warning)

Checked on bytes (exampleModel.test.ts): over the GPS receiver's first 70 s the planned step captures write the same
file as the rule, including the sentences before the fix (`…,,,,,0,00`): the rule matches them with empty groups, the
steps find no number for lat and lon and empty text for ns and ew, fix and sats match, so the row is written both ways
with the same empty columns. Nothing had to be chosen; the test says so (rows without and with a fix, equal bytes).
The same holds for every example logger over its device's own output (lab board 600 s with commands and its
`T1 not ready` lines, weather station and flaky sensor 400 s, GPS 70 s).

## Verification

- Unit tests: lib/serial/page/exampleModel.test.ts (4: bytes against the rules on each device's own output; the GPS
  without a fix; the examples opened one after another share and rename values with headers kept; the delete), and
  layoutExtras.test.ts with the captures fold.
- Harness: `ui-v2b.mjs` (`v2bValues` in area values: 9 rows; `v2bPhone` in area phone: 1 row), all 10 PASS.
  `UI_ONLY=start,loggers,values,session,link,phone,keys,guide,bjs`: 175 rows, 173 PASS, 2 FAIL, both in parts V3a was
  changing in the same worktree at the time (U4b's "a click on the selected tile brings the Tile tab forward" with the
  new Capture tab, and phone's accent contrast row that looks for "Log this value"); the run before V3a's later
  changes had those two PASS. `npm run check`: 169 rows, 166 PASS, 0 FAIL, 3 SKIP. `npm run verify` passes (1441 unit
  tests pass, 3 skipped).
- B-JS: 117.8 kB of 120 with V2b (was 116.9; the section's header, words and the rows' loader), 118.0 kB with V3a's
  work in progress beside it; under the brief's 118.5.

## Open points

- BL624: a reading shows "—" when the newest record of its track gave nothing for the value.
- BL625: the Loggers sheet's title on a phone.
- The device ports are named in full in "Used by" and the question ("Lab board with a temperature sensor"), as every
  other place names them; the examples have no short names.
- The steps' words read as V1a's sentences joined by spaces ("The text between “T1 ” and “ C” Read it as a number");
  V3's builder may want `captureText` to join them as a sentence.
- V5b still puts the examples catalogue in the builder; the devices' step captures are seeded since V2b.
