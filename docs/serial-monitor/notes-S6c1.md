# Serial monitor: notes from S6c1 (review fixes: loggers, values, examples, 2026-12-09)

Fixes findings 2, 7, 8, 9, 17, 18, 19, 20, 21 of [notes-S6r.md](notes-S6r.md), Record's part of 13 and the singular
counts of 14 in the loggers' and values' words. Decisions D280–D293 (D294 unused). S6c2 did the shell, toolbar,
status line, start screen, phone and send bar (D295–D303); S6a the terminal.

## Findings

| # | Fix | Evidence |
|---|---|---|
| 2 | `seedExample` (useReading.ts) sets up an example's loggers and tiles on its **first open** with `exampleSetup` (new `lib/serial/page/exampleSeed.ts`): each preset through the engine's `fromPreset`, named uniquely (the tiles follow a renamed logger), `starts: 'open'` on, `manual` off, a tile's unit on its capture column, counters naming the port key. The colour rules it adds, the loggers and the tiles are **one undo entry** ("Example set up: …", `serialSend.undo.exampleSetup`); macros and view filters stay as before (not undoable, D130). "First open" is kept in `serial.examplesSeen` (device ids; in the storage manager's key list with its meaning), so what the visitor removed is not brought back. D280, D292. The offer "Values in these lines" is not made for the weather station's own logger: `hasValuesLogger` takes a regex capture with a group of each name (D293). | Unit test `page/exampleSeed.test.ts` (lab board, weather with a taken name, fire hose's manual logger and counter, GPS steps, none for the console); `values.test.ts`. loggers: "the lab board opens with its temperature logger running and its T1 tile in °C", "one undo takes the example's logger, tile and colour rule away; a later open does not set them up again". |
| 7 | When "Log this value" has opened the editor, `SerialTool.onLogValue` clears the terminal's selection (so its button goes, `pickButton.ts` hides it on the selection's change) and calls `view.follow()` (the pause the selection made ends, the "N new lines" pill goes). Public view methods only: **nothing is needed in `terminalView.ts`**. D283. | select area's rows still read `view.logged` (set before); loggers and values rows pass through it. |
| 8 | `suggestRule` returns the unit written right after the value (`unitOf`: `C`/`degC`/`℃` → `°C`, `F` → `°F`, `V`, `mA`, `MHz`, `%`/`%RH` → `%`, `ohm` → `Ω`, `u` → `µ`, Pa, bar, dB…; a longer word is no unit); `suggestedEntry` puts it on the capture's column, so the editor's Unit field shows it, the CSV header says `temp (°C)` and the pinned tile shows °C. D281. | `suggest.test.ts` (units of the lab line and others), `loggers.test.ts`; values: "the tile from "Log this value" shows the unit of its line, °C"; loggers: the CSV sample is `time,temp (°C)`. |
| 9 | The preview lists the last 6 lines (`markLines` in `loggerPreview.ts`, cut at 240 characters): a bar in the logger's colour on lines the rule takes, the capture's match tinted (16 %) and each group more strongly (38 %, underlined, its column in `title`), the text in the panel's ink. D282. | `loggers.test.ts` (match and group spans on the lab line, a line the rule leaves out, `g1`/`g2` for unnamed groups). |
| 13 (Record) | Record and its ▾ are off on a saved log's tab, the title saying why (`serialLoggers.recordFile`); `lo.record` refuses there too (`lo.isFile`). D286. | loggers: "Record is off on a saved log's tab, with its reason in its title, and on again on the port's tab". |
| 14 (loggers, values) | Singular keys: `serialLoggers.count1` ("1 line · 82 B"), `files1`, `includeShown1`; `serialValues.total.lines1`, `total.bytes1` (counter tiles). `countText` in LoggersPanel.tsx. D291. | typecheck, EN/NB parity. |
| 17 | A logger's port is drawn by device id in the page's language (`portLabel` in LoggersPanel.tsx: the editor's Port, the panel's state and Start title), and the Tile Inspector names a counter's example port the same way; a status message goes when the language changes (`SerialTool`, an effect on `locale`). Undo labels recorded before a switch keep their language (they describe that change; left as is). D287, D288. | Code; the start area's Norwegian rows still pass. |
| 18 | `freeKey` starts at F2 (F1 only by choice in the editor). D284. | `page/history.test.ts`. |
| 19 | Short option words ("The last minute", "Automatic", "After a set time"); what they mean moved to hints under the fields (`windowHint`, new `staleAutoHint`). D285. | values: "the choices of the Tile Inspector fit their fields" (each option's text measured against its select). |
| 20 | The editor head leaves out "· logger" when the name already says it ("New logger", "Ny logger"). D290. | Code. |
| 21 | Escape closes the logger editor from anywhere (a document listener in LoggerEditor.tsx) once nothing took the key (find bar, a selection, Type in terminal, a field) and no dialog, menu, pop-up or phone sheet is open. D289. | loggers: "Escape closes the logger editor from the terminal and from its fields; an open pop-up takes it first". |

## Harness

- `ui-lib.mjs` `openArea` takes `examples` (default false): without it the context starts with every example marked
  as set up (`serial.examplesSeen`), so the areas written before D280 keep counting only the loggers and tiles they
  make. Only `runLoggersS6c1` (ui-loggers.mjs, run at the end of area `loggers`) opens with `examples: true`. A later
  step may let more areas see the real first open.
- ui-loggers.mjs: the CSV sample's header is now `time,temp (°C)`. ui-values.mjs: two rows (unit, Tile Inspector).
- Area `select` (S6a's file) was not run here: after its first "Log this value" the selection is now cleared and the
  view follows (finding 7); its next row presses Escape (now also closing the editor) and right-clicks another value
  row, which should still be in sight. Worth one run by the coordinator.

## Results (Edge 158 headless, other agents' work beside)

- `npm run verify`: passes (typecheck, 1040 unit tests, check:repo, static export of 69 routes).
- `UI_ONLY=loggers,values,start npm run ui`: loggers 23/23 PASS (after the Escape row was made to focus inside the
  Record ▾ pop-up, whose Escape listens on the pop-up itself), values 16/16 PASS (with B-LATENCY p95 17.7 ms with four
  tiles), start 12 PASS and 1 FAIL: "area ran to the end" in S6c2's `shellStart` (`ui-shellfix.mjs`), whose `fileTab`
  reads `window.__serial.client.mirrors` before the page has made its client (a race in that file, not in these
  changes; every start row of S5a1 and S6a passes).
- Shots: `loggers-1440-example`, `loggers-1440-record-file` in `.local/serial-shots/`.

## For the coordinator to merge

**modules-page.md** (page part, a new line after S6c2's):

- S6c1, review fixes (D280–D293): `useReading.ts` `seedExample` sets up an example's loggers and tiles on its first
  open, one undo entry with its colour rules (lib `page/exampleSeed.ts`: `exampleSetup`, `presetSpec`, `readSeen`,
  `writeSeen`, `EXAMPLES_SEEN_KEY` = `serial.examplesSeen`, test `exampleSeed.test.ts`); `LoggerEditor.tsx` marks the
  preview's last lines (`MarkedRow`; lib `loggerPreview.ts` `markLines`, `MarkedLine`), closes on Escape, drops the
  kind word the name says; `LoggersPanel.tsx` `portLabel`, `countText`, Record off on a saved log's tab
  (`useLoggers.isFile`); `SerialTool.tsx` clears the selection and follows after "Log this value" and drops a
  message on a language switch; `suggest.ts` `unitOf` and `RuleSuggestion.unit` (`suggestedEntry` puts it on the
  capture); `macros.ts` `freeKey` from F2; `values.ts` `hasValuesLogger` takes regex loggers; `keptStore.ts` lists
  `serial.examplesSeen`. Harness: `openArea({ examples })`, `runLoggersS6c1` in `ui-loggers.mjs`, two rows in
  `ui-values.mjs`.

**decisions-build-3.md** rows:

| D280 | **Examples set up their loggers and tiles** (examples.md "Opens with"): on an example's first open its loggers (named uniquely, `open` on, `manual` off) and tiles join its colour rules as one undo entry; macros and view filters as before | Chosen 2026-12-09 (S6c1) | The first minute shows logging at once; one Ctrl+Z takes it all back |
| D281 | **The unit from the line:** "Log this value" takes the word right after the value as its unit when it is a known one (C → °C, V, mA, MHz, %, Ω…) and puts it on the capture's column, so the editor, the CSV header (`temp (°C)`) and the tile show it | Chosen 2026-12-09 (S6c1) | ux.md's strip shows "31.25 °C"; an unknown word stays out |
| D282 | **The preview marks the last lines:** the last 6 lines, a bar in the logger's colour where the rule takes the line, the capture's match tinted and each group more strongly with its column as the title; the text keeps the panel's ink | Chosen 2026-12-09 (S6c1) | ux.md "Logger editor"; contrast stays that of the well |
| D283 | **After "Log this value"** the selection is cleared and the view follows again once the editor has the value | Chosen 2026-12-09 (S6c1) | The button and the pause no longer cover the values arriving (finding 7); public view methods only |
| D284 | **A new macro's key starts at F2;** F1 only when chosen in the editor | Chosen 2026-12-09 (S6c1) | F1 is the browser's help outside the page; as D130's seeded macros |
| D285 | **Short choices in the Tile Inspector,** what they mean in a hint under the field | Chosen 2026-12-09 (S6c1) | The Inspector's width cut the long options |
| D286 | **Record is off on a saved log's tab,** its title saying why; `record` refuses there | Chosen 2026-12-09 (S6c1) | No logger runs over a finished file (D253) |
| D287 | **An example's port is named by its device id when drawn** (logger rows, editor, tile source), in the page's language | Chosen 2026-12-09 (S6c1) | The name kept with an entry is in the language it was made in |
| D288 | **A status message goes when the language changes;** undo labels keep the language they were made in | Chosen 2026-12-09 (S6c1) | A short message is not worth keeping words as keys through the hub and history |
| D289 | **Escape closes the logger editor from anywhere,** unless something took the key or a dialog, menu, pop-up or phone sheet is open | Chosen 2026-12-09 (S6c1) | As × does; the sheet's own Escape stays on the phone |
| D290 | **The editor head leaves out the kind word when the name says it** ("New logger") | Chosen 2026-12-09 (S6c1) | Finding 20 |
| D291 | **Singular counts in the loggers' and values' words** (`count1`, `files1`, `includeShown1`, `total.lines1`, `total.bytes1`) | Chosen 2026-12-09 (S6c1) | As `serial.term.newLine` |
| D292 | **`serial.examplesSeen`** keeps which examples were set up; the harness opens areas with every example marked unless an area asks for `examples` | Chosen 2026-12-09 (S6c1) | What the visitor removed is not brought back; old areas keep their counts |
| D293 | **The values offer is not made for a regex logger that already captures the names** (the weather station's own) | Chosen 2026-12-09 (S6c1) | Otherwise the seeded example would be offered its own values again |

**plan.md**: S6c1 done (findings 2, 7, 8, 9, 13 Record, 14 loggers/values, 17–21; D280–D293).
