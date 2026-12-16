# Notes of step W5: a logger's own names, a tile's own name, captures tied to no port (R38–R40)

Step W5 of [feedback-3.md](feedback-3.md). Decisions D690–D697, backlog BL655–BL658 and the module-map lines are under
"For the coordinator to merge" below.

## What it was before W5 (looked up first)

- **R38**: V4 had a header field per value, but inside the value's chip in "One row holds, in order", unlabelled and
  showing the same word as the chip (`temp temp` in V4's screenshot `v4-csv-chips.png`): easy to take for a second
  chip label. The engine side worked (D547: `LoggerEntry.headers`, the CSV header and the JSON key; a rename of the
  capture moved the logger's own header). A template could only use the capture's name.
- **R39**: Inspector › Tile had a "Label" field in its Value section, below "Comes from" and the move buttons, holding
  the value's name (new tiles are labelled so). A rename of the capture already moved a label equal to the old name
  (`renameValue`), so a tile without a name of its own followed; one with a name kept it. Nothing on the tile led there.
- **R40**: only the Guide said captures are one list for the whole tool.

## What was built

- **Name in the file** (R38, D690–D692): a labelled field per value under the row's chips, "Name in the file (CSV
  header)" or "(JSON key)", empty with the capture's name as placeholder; a bad name is said in red under it; the chip
  reads `temp → temperature`; the preview follows at once. A template may use either name. No data format change.
- **Name on the tile** (R39, D693–D695): first in Inspector › Tile, empty with the value's name as placeholder and a
  hint that empty follows a rename; a double-click or F2 on the tile opens it focused (`tileRename.ts`); the tooltip
  says so.
- **Belongs to no port** (R40, D696): one hint line in the builder's Value section (Inspector › Capture and the
  Captures view) and under the Captures view's intro.
- Words in English and Norwegian in `serialLoggerEd*.ts`, `serialTile*.ts`, `serialValues*.ts`, `serialCapture*.ts`.

## Checks

- `lib/serial/page/ownNames.test.ts` (4 tests, all pass alone): the logger's own name is the CSV header and the JSON
  key (and the capture's name without one); a template with `{temp}|{temperature}` writes the value twice, and
  without the header `{temperature}` is unknown to the editor, the check and the plan; a capture rename keeps the
  logger's own name in its file, moves a logger without one to the new name, renames `{temp}` in a template and keeps
  `{temperature}`; tiles with label `''` and `temp` follow to `t1`, `Board T` stays; kept loggers (also a hand-written
  pre-W5 list), kept tiles, a session file and a link read the headers and labels back unchanged.
- `npm run verify`: passed (typecheck both configs; unit tests 2041, 2038 pass, 3 skipped; check:repo; build:export,
  70 routes). A first run stopped in typecheck on the new test's `assert.ok(x, maybeUndefined)` messages (fixed).
- `npm run check` (scripts/harness/serial): 172 rows, 169 PASS, 0 FAIL, 3 SKIP.
- `UI_ONLY=loggers,values,phone,bjs npm run ui`: 162 rows, 160 PASS, 2 FAIL, both ui-w5.mjs's own faults (captures
  seeded in `localStorage` were not taken up: now put in through the hub as ui-v4.mjs does); every phone row passed,
  W5's among them (field 12–378 px, page 390 px). `UI_ONLY=loggers,values` then: 117 of 119 (two more harness faults:
  the header regex wanted a line after it, and the view's Back is phone-only), 118 of 119 (B-LATENCY p95 20.4 ms over
  its 20 ms while other runs were busy), and last **119 of 119 PASS** (B-LATENCY p95 16.1 ms), every W5 row and V4's
  header row (now filling the field by its new selector) among them.
- B-JS: 119.6 kB ≤ 120 (the strip's double-click and F2, `tileRename.ts` and two words; the rest is in lazy parts).
- Screenshots looked at: before, `v4-csv-chips.png` (`temp temp` chip); after, `w5-names-csv.png`, `w5-tile-name.png`,
  `w5-capview-noport.png`, `w5-phone-tile-name.png` in `.local/serial-shots/`.

## What is left

- BL655–BL658 below.

## For the coordinator to merge

Decisions (decisions-build-8.md):

| D690 | **"Name in the file"**: a logger's own name for a value is a labelled field per value of the row under "One row holds, in order" (CSV header / JSON key), empty with the capture's name as placeholder (empty writes it), the bad-name sentence shown under the field; the chip shows `temp → temperature` and no longer holds the field | Chosen 2026-12-11 (W5) | R38: the owner did not find the field in the chip; a label and a placeholder say what it is and what empty means |
| D691 | **No new data**: the name stays `LoggerEntry.headers` (D547), so the engine, sessions, links and kept loggers are unchanged and old ones read as before; the field is shown for CSV and JSON only (a text logger writes no names) | Chosen 2026-12-11 (W5) | the engine already did it; only finding it was missing |
| D692 | **A template may name a value either way**: `{temp}` (the capture's name, which "+" puts in) or the logger's own `{temperature}`; a capture rename renames the first and keeps the second | Chosen 2026-12-11 (W5) | feedback-3's "CSV, JSON and template use the header"; a logger switched from CSV to text keeps working |
| D693 | **"Name on the tile" first in Inspector › Tile**, before "Comes from" (D485's first place moves one down), empty with the value's name as placeholder; a label equal to the value's name counts as none (shown empty, follows a rename as `renameValue` already did) | Chosen 2026-12-11 (W5) | R39: the first field the owner sees; old tiles keep their labels |
| D694 | **Rename from the tile**: a double-click or F2 on a tile opens the Tile tab with the focus in the name (`tileRename.ts` holds the ask until the lazy Inspector takes it); the tooltip says so; a double-click's second click is no toggle. No tile menu (the tile has none; BL655) | Chosen 2026-12-11 (W5) | the shortest way from the tile; F2 is the usual rename key |
| D695 | **Counter tiles** get the same field, the placeholder and hint saying what it counts | Chosen 2026-12-11 (W5) | one field for every tile |
| D696 | **"A capture belongs to no port…"** under the value's fields and "Used by" in the builder (Inspector › Capture and the Captures view) and under the Captures view's intro, as a quiet hint | Chosen 2026-12-11 (W5) | R40: said where the owner looks, once per place |
| D697 | **The logger's own name is not in the Values list** (the ticks): it is shown where it applies, the row of a CSV or JSON logger, next to the preview that shows it | Chosen 2026-12-11 (W5) | the ticks are shared by every format; a text logger writes no names |

Module map (modules-page-2.md, a section "Own names (W5)"):

- `components/Serial/LoggerRow.tsx`: `NamesInFile` (`serial-le-names`, label `#serial-le-names-label`, rows of
  `HeaderInput` `serial-le-col-header[data-column]`, `serial-le-col-header-bad`); the chip's `serial-le-col-head`
  (`→ header`); `TextRow` takes `headers` for `unknownNames`. Styles `.names`, `.nameLabel`, `.nameInput`, `.nameBad`
  in `SerialLoggers.module.css`.
- `lib/serial/page/capturePlan.ts` `plannedSpec`, `loggerRow.ts` `unknownNames(template, names, headers)`,
  `loggerValues.ts` `checkLoggerValues`: a template may name a value by the logger's own header (D692).
- `components/Serial/TileInspector.tsx` `NameField` (`serial-ti-name`, `serial-ti-label`), first in the body;
  `SerialValues.module.css` `.nameField`. `components/Serial/ValuesStrip.tsx`: double-click and F2 on a tile.
- `lib/serial/page/tileRename.ts` (W5): `askRename(id)`, `takeRename(id)`, `TILE_RENAME_EVENT`.
- `components/Serial/CaptureBuilder.tsx`: `serial-cb-noport` in the Value section and the intro.
- Tests `lib/serial/page/ownNames.test.ts`; harness `scripts/harness/serial/ui-w5.mjs` (`w5Loggers`, `w5Values`,
  `w5Phone`, hooked into areas loggers, values, phone); `ui-v4.mjs` fills the header by its new selector.

Backlog (BL655–BL658):

| BL655 | A tile menu (right-click or ⋯) with Rename…, Move and Remove, as the tile has only click, double-click and F2 | serial-monitor | open |
| BL656 | Changing a logger's own name could rename `{old}` in its template too (today a template using the old own name is flagged until fixed) | serial-monitor | open |
| BL657 | A text logger's own names (shown only for CSV and JSON; a template may still use names given there) | serial-monitor | open |
| BL658 | The CSV preview table could mark a column whose name in the file differs from the capture's (`temperature (temp)`) | serial-monitor | open |

Guide wording for W7 (serialGuide*.ts, howto.md):

- Captures: "A capture belongs to no port, log file or tile: it is one list for the whole tool. Tiles and loggers
  each choose their port and pick a capture's value by its name, so one capture serves every port that prints such
  lines."
- Tiles: "A tile shows its value's name unless you give it one: double-click the tile (or press F2 on it) and type in
  Name on the tile. Left empty, it follows when the capture is renamed."
- Loggers: "Under One row holds, Name in the file gives a value another name in this logger's file only (the CSV
  header or the JSON key), such as temperature for the capture temp. The capture keeps its short name everywhere
  else; a template may use either name."
