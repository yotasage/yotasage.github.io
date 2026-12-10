# Serial monitor: notes from S5b (the page: sending and reading, 2026-12-09)

Send bar, macros, signals, "Type in terminal", find, filters, colour rules, bookmarks and their undo. Rules D125–D134.

## How it fits

- `useReading` (components/Serial/useReading.ts) holds the logic between the controls and the engine; SerialTool calls
  it once and places `ReadingTools` (toolbar slot `reading`), `FindBar`/`FilterBar` (over the terminal), `SendBar` and
  `MacroRow` (under it). `rdRef.current.seedExample(id, entry)` seeds an example's macros (F2…), rules and view filters on its first open;
  `connectFor(portKey)` gives a port's "send on connect" bytes, which S5a2's `usePorts` adds to `connectCommands`.
- **Undo met the hub with one call:** `attachHub(history, hub)` in `useReading` (S5p's undo over S5a1's hub, D134).
  The hub got four parts (`send`, `rules`, `macros`, `filters`; readers in `lib/serial/page/readingSettings.ts`, kept
  under `serial.send`, `serial.colours`, `serial.macros`; filters not kept) through codecs in settings.ts (`KEPT`,
  plus `new SettingsHub(store, { rules: RULES_CODEC })`: the rules' codec lives in `page/rulesCodec.ts` and the rule's
  type in `page/ruleTypes.ts`, so settings.ts never pulls `lib/ui/swatches.ts` into lib/serial's own compiles), so
  every control is `hub.set(part, patch, label)` and undo is `hub.restore`. Bookmarks push their own entries. Ctrl+Z,
  Ctrl+Shift+Z/Ctrl+Y outside text fields and the toolbar's Undo/Redo (labelled). S5c builds on the same `history`
  (returned as `rd.history`).
- **Filtered rows (notes-S5a1's request):** `LineList.dropped` (find.ts) makes a filter's list a running index;
  `TerminalView.setRows(list)` draws it (rows = `dropped + i`, the open line last), `hit`, keys, select-all and copy go
  through it; rows after hidden lines carry `data-hid` ("9 lines hidden", `.hid` in SerialSend.module.css). The bars
  do not expand yet (design.md's "expands"): left for S5c.
- View additions: `setRules(set)`, `setRows`, `keyHook`, `scrollToLine`, `topLine`/`bottomLine`, `cursorLine`,
  `refresh`, words `hidden`.
- `window.__serialReading` gives the harness find/filter timings and the history.

## For S5c / S5a2

- Colour rules and macros are edited in popovers (Colours ▾, the macro row's `+`/right-click) because the Inspector is
  S5a2's; design.md puts their one home in the Inspector: move `ColourRules`/`MacroEditor` bodies there when it can
  hold them (they take `rd` only). Signals sit on the send bar as well as in S5a2's Inspector (same client calls).
- The pacing chip reads `entry.pacing` (`{ char, line }` ms) when S5a2's SourceEntry has it.
- Macro sets are keyed `device:<id>` or `usb:<vid>-<pid>` (`portKey`) until profiles give ids; history uses the same key.

## Measured (`npm run ui`, areas send, find, rules)

Last full run (three agents busy beside it): **send** 15 rows PASS (every send feature on the console; pacing 4 ms/char,
30 ms/line: 14 writes, worst 0.1–0.2 ms off the D24 schedule at the device; send on connect reaches the fake port);
**find** B-FIND first match 77.6–94.8 ms, scan 84–145 ms, many matches first 54–61 ms, progress after 150 ms under a
20× CPU slow-down, text arriving throughout; **filter** all ≤ 1 s (194–244 ms) but **first rows 77–193 ms over four
runs (≤ 100 ms in two)**: the worker's filter scans oldest first and a following view needs the newest, so the first
rows wait for most of the scan. Ask: let `FilterView` (S2/S4 engine) scan newest first while the view follows.
**rules** 7 PASS (frames following the fire hose with rules p95 17.0 ms). Areas start and terminal PASS (B-LATENCY at
B-RATE p95 18.0 ms). `ui-terminal.mjs`'s copy row waited for the triple click's one range: now waits for two.

## For the coordinator to merge

**modules.md** (page): `useReading.ts` (find, filters, bookmarks, undo joined to the hub, page keys, D127–D134);
`SendBar.tsx` (send bar, history, Type in terminal, signals, D125, D126); `MacroRow.tsx` (macros, editor, repeat,
D130–D132); `FindBar.tsx` (find and filter bars); `ReadingTools.tsx` (toolbar group, colour rules editor, bookmarks);
`Popover.tsx`; `styles/SerialSend.module.css`; `lib/ui/i18n/serialSend.ts`. lib: `page/readingSettings.ts` (hub parts),
`page/rulesCodec.ts`, `page/ruleTypes.ts`; `LineList.dropped` in find.ts. Harness: `ui-send.mjs`, `ui-find.mjs`,
`ui-rules.mjs` (areas send, find, rules).

**decisions-build-2.md:**

| D125 | **Send bar:** Enter sends with the line end (Auto: S5p's default from the ends seen, else LF), Ctrl+Enter without, an empty Enter the end alone; a bad escape is underlined in place, named with its column, nothing sent; escapes, echo and the end kept in `serial.send` | Chosen 2026-12-09 (S5b) | ux.md Send bar; Arduino's default end |
| D126 | **Type in terminal:** a toggle; keys by S5p's `keyBytes`, Enter as the send end, paste sent as typed, no echo; Escape goes to the device, Ctrl+] or the toggle leaves; when off, a printable key in the terminal types into the send bar | Chosen 2026-12-09 (S5b) | PuTTY, telnet's Ctrl+] |
| D127 | **Find:** per shown source in the worker; following, the newest match first, else the first below the top; Enter/Shift+Enter step and wrap with a note; the count is lines and the current one's place; progress at its place after 150 ms | Chosen 2026-12-09 (S5b) | A live log is read from its end |
| D128 | **Filters:** per source, several (show only/hide, each on/off), not kept across reloads; the view draws the filter's running index with "N lines hidden" bars; the bar stays (folded) while filters exist; an example's `viewExclude` added on its first open | Chosen 2026-12-09 (S5b) | No line hidden without a word |
| D129 | **Colour rules on the page:** one list for every port in `serial.colours`, edited in Colours ▾ until the Inspector holds it; drawn over the row's spans by `ColorRuleSet` per theme; an example's rules added once (an undo entry) | Chosen 2026-12-09 (S5b) | p95 17.0 ms following the fire hose |
| D130 | **Macros on the page:** a set per port key (`device:<id>`, `usb:<vid>-<pid>`), an example's presets seeded on F2, F3, F4 (F1 is help); F-keys work anywhere on the page; editor from `+` or right-click | Chosen 2026-12-09 (S5b) | ux.md Macros |
| D131 | **Repeat:** the macro button starts and stops S4c's worker repeat and shows its count | Chosen 2026-12-09 (S5b) | D110 |
| D132 | **Send on connect:** for real ports, from the next open; the simulated examples say they start on their own | Chosen 2026-12-09 (S5b) | D25 |
| D133 | **Bookmarks:** Ctrl+B on the selection's line, else the newest; Alt+↑/↓ wrap; Marks ▾ lists 200 with their text; each an undo entry | Chosen 2026-12-09 (S5b) | ux.md |
| D134 | **Undo on the page:** one `UndoHistory` with `attachHub`; the hub keeps parts by codecs (the rules' codec handed in by the page); Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y outside text fields, toolbar buttons with the label | Chosen 2026-12-09 (S5b) | D20, D109 |

**plan.md:** `S5b | Page: sending and reading | Done 2026-12-09 (notes-S5b.md); the filter's first rows miss B-FIND's 100 ms in some runs (see Measured)`.

**Files.** New: components/Serial/{useReading.ts, SendBar.tsx, MacroRow.tsx, FindBar.tsx, ReadingTools.tsx,
Popover.tsx}, lib/serial/page/{readingSettings.ts, readingSettings.test.ts, rulesCodec.ts, ruleTypes.ts},
lib/ui/i18n/serialSend.ts, styles/SerialSend.module.css, scripts/harness/serial/{ui-send,ui-find,ui-rules}.mjs, this
file. Changed: lib/serial/find.ts, lib/serial/page/colorRules.ts (type moved out, re-exported), and the shared
lib/serial/settings.ts (with S5a2's `ports`), components/Serial/{SerialTool.tsx, SerialToolbar.tsx, Terminal.tsx,
terminalView.ts, SerialWait.tsx}, lib/ui/i18nRegister/serial.ts, lib/ui/translations.ts, scripts/harness/serial/{ui.mjs,
ui-terminal.mjs}.
