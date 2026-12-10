# Serial monitor: notes from step U1b (the right sidebar's tabs)

Step U1b of [feedback-1.md](feedback-1.md) (U1, the owner's R16), on `serial-monitor`, 2026-12-10, after U1a (93dbbbd4)
and beside U2a's engine work in the same tree. U1b finishes U1.

## What was built

- **The right sidebar's tabs** Port · Logger · Tile · Colours · Macro, each only while it has something to show: Port
  while a source is shown, Logger while the logger editor holds a draft, Tile while a tile is selected, Colours while
  the colour rules are open, Macro while a macro's editor is open (D380). The list heads the right column (the
  studio's panel tabs look, above the shown part's own head with its dot, "name · kind" and ×); closed, the column is
  the shown part's rail as before. Only the shown tab's part is mounted, so each part stays a lazy part as in
  lazy.tsx, and Escape and × keep their meaning: they close the shown part (D384).
- **Openings select their tab** (D381): a logger from the Loggers list, Log this value, Record, New logger and a
  tile's "Edit the logger" select Logger; a tile selects Tile; Colours on the toolbar selects Colours (pressed only
  while Colours is the shown tab, a press on another tab brings it forward); the macro row's `+` and right-click
  select Macro; Connect a port, a port row's press and the status line's port chip select Port (D387). The others
  stay one click away. Colours and a macro no longer take turns, and neither closes when a tile or a logger opens.
- **Keys:** the site's PillTabs (already in the first load for the title bar's tabs): ← and → (wrapping), Home, End,
  one Tab stop (the shown tab), Tab goes on into the shown part. A part shown by its tab, or in a closed part's
  place, leaves the focus on the tab (InspectorFrame no longer moves it to its first field then, D384).
- **Fallback** (D382, `shownTab` in layoutExtras.ts): the chosen tab while it has content, else the next one after it
  with content, else the nearest one before it. When the shown part's subject goes (× or Escape, the logger deleted,
  its port closed), the tab shown in its place becomes the chosen one, and a focus lost with the part moves to it.
- **Kept per visit** in `serial.layout` (`rightTab`, D383), not an undo entry. A kept Colours tab brings the colour
  rules back on load, without opening a hidden Inspector (`setRulesOpen(true, false)`); Logger, Tile and Macro need a
  subject a reload does not keep, so they fall back to Port. A Colours closed before the reload stays closed.
  useSerialLayout.ts no longer writes its defaults over the kept layout in the first effects after a load (it
  waits until the read state is in place, `ready`); that write used to put Monitor, no folds and Port in storage for
  a moment.
- **Phone** (D386): the Inspector sheet's head shows the tabs in its title's place (SheetHead's `tabs`), 40 px
  targets; the shown tab takes the focus when the sheet opens (`data-sheet-title`). The sheet's drag handle is its
  grip strip and the head's free space (ui-phone.mjs's drag row now starts on the grip strip).

## Files

- New: `components/Serial/RightTabs.tsx` (`RightTabBar`: PillTabs `serial-rt-*`, tabs `serial-rt-<tab>`, ids
  `serial-rt-tab-<tab>`, panels `serial-rt-panel-<tab>`; `RightPane`: the column `serial-right-tabs` with `data-tab`,
  the head `serial-rt-head`, the fallback focus), `scripts/harness/serial/ui-u1b.mjs`.
- Changed: `lib/serial/page/layoutExtras.ts` (`RightTab`, `RIGHT_TABS`, `shownTab`, `LayoutExtras.rightTab`; tests in
  layoutExtras.test.ts), `useSerialLayout.ts` (`rightTab`, `setRightTab`, `ready`), `SerialTool.tsx` (the tabs, the
  shown part, the openers, the Colours restore; the effect that closed Colours and Macro when a tile or a logger
  opened is gone), `useReading.ts` (Colours and Macro both open; `inspectWhat`; `setRulesOpen(on, show)`),
  `InspectorFrame.tsx` (D384's focus), `PhoneSheets.tsx` (SheetHead `tabs`), `SerialShell.tsx` (`rightTabs`),
  `styles/Serial.module.css` (`.rtPane`, `.rtBody`, `.rtHead`, `.rtSheet`, `.rtList`, `.rtTab`), words
  `serial.rt.*` in serial.ts + serialNb.ts, harness `ui.mjs` (U1b's rows in loggers, keys, phone), `ui-phone.mjs`.
- B-JS (D388): `FindBar`, `FilterBar` and `MacroRow` are lazy parts in lazy.tsx (FindBar.tsx focuses its field on
  mount; SerialTool mounts the find bar only while open, the filter bar only while shown, the macro row with a source).
- Harness: ui.mjs's `also` runs every part of an area even when one before it threw (so U1b's loggers rows run while
  U2a's ui-loggers.mjs still waits for `serial-le-pattern`); ui-shellfix.mjs's 1024 px row finds the Inspector's
  `<aside>` inside the tab pane (`#serial-right-pane aside`).
- LoggerEditor.tsx is untouched: SerialTool mounts it as before, only under the Logger tab.

## Decisions

| ID | Decision | Status | Reason |
|---|---|---|---|
| D380 | **The right sidebar's tabs Port · Logger · Tile · Colours · Macro**, in that order, each only while it has something to show (a source shown; the editor's draft; a selected tile; the colour rules open; a macro's editor); the list heads the right column whenever it is open, also with one tab, so the place never jumps; the site's PillTabs (already in the first load) with ids `serial-rt-*` | Chosen 2026-12-10 (U1b) | R16; PillTabs gives the keys and the one Tab stop at no first-load cost |
| D381 | **Every opening selects its tab** (the Loggers list, Log this value, Record, New logger, a tile's Edit the logger: Logger; a tile: Tile; the toolbar's Colours: Colours; the macro row's `+` and right-click: Macro; Connect, the status line's port chip: Port); Colours and a macro are open at once, and neither closes when a tile or a logger opens (D323's turns are gone); a tile and the logger editor still take turns (useValues.ts, S5c3; BL607) | Chosen 2026-12-10 (U1b) | R16 "the others stay one click away" |
| D382 | **Fallback:** the chosen tab while it has content, else the next one after it with content, else the nearest one before it (`shownTab`); when the shown part's subject goes, the tab shown in its place becomes the chosen one (with none left, Port), and a focus lost with the part moves to that tab | Chosen 2026-12-10 (U1b) | The brief; a reload must not bring back what was closed |
| D383 | **The chosen tab is kept in `serial.layout`** (`rightTab`, layoutExtras.ts), not an undo entry; a kept Colours brings the colour rules back on load without opening a hidden Inspector; Logger, Tile and Macro need a subject a reload does not keep and fall back; the layout is no longer written before the kept one is read into the state | Chosen 2026-12-10 (U1b) | The brief; the colour rules are always there, a draft, a selection and a macro's editor are not |
| D384 | **Only the shown tab's part is mounted**: Escape and × close the shown part as before; a part shown by its tab or in a closed part's place leaves the focus where it is (InspectorFrame moves it to its first field only when an opener outside the tab list has it) | Chosen 2026-12-10 (U1b) | "Esc keeps today's meaning"; the arrows must keep the focus in the tab list |
| D385 | **The studio's panel tabs look** (the plotter's `.sidebarTabs`, the INL & DNL analyser's `.rTabs`: a well with a 2 px inset, 0.68 rem semibold, the shown tab raised on the panel colour) in a head row of `--pl-panel-head-h` above the part's own head; doubled classes in Serial.module.css win over the pill rules in every theme | Chosen 2026-12-10 (U1b) | The studio tools look and work as one (CLAUDE.md) |
| D386 | **Phone:** the Inspector sheet's head shows the tabs in its title's place, 40 px targets; the shown tab takes the focus when the sheet opens; the drag handle is the grip strip and the head's free space | Chosen 2026-12-10 (U1b) | The brief; a second head row would cost a half sheet 46 px |
| D387 | **A port row's press selects Port** (and shows that port, as before); it does not open a closed Inspector | Chosen 2026-12-10 (U1b) | howto.md: the port's settings are in the Inspector "click the port in the Ports panel" |
| D388 | **The find bar, the filter bar and the macro row are parts loaded on first use** (lazy.tsx, fetched with the others once the page is idle): each is mounted only while shown (the find bar while open and takes the focus on mount; the filter bar while a filter exists or is being added; the macro row with a source), to pay for the tabs in B-JS | Chosen 2026-12-10 (U1b) | B-JS ≤ 120 kB; none of them is on the first paint; BL606 (the Logs list) stays for U3 |

## Backlog

- **BL607** (docs/backlog/other.md): `| BL607 | Serial monitor | The Tile and Logger tabs open at once: useValues.ts's
  select() closes the logger editor and a draft clears the selected tile (S5c3); drop both once U2a's useValues.ts
  is committed, so a tile's "Edit the logger" keeps Tile one click away (D381) | U1b; U2b |`

## Results

- `npm run ui` with areas start, connect, loggers, values, phone, keys, find, send and bjs on a fresh build (with
  U2a committed at b9f93c96 and U2b's work in progress in the tree): **170 of 170 PASS** (start 15, connect 20,
  loggers 37, values 16, phone 30, keys 16, find 12, send 19), U1b's 11 rows among them (loggers 6, keys 3, phone 2).
  There is no a11y area in this harness. Earlier runs: the connect row "the confirmed touch opens at 1200…" failed once
  and passed on the rerun (its status-line message read twice); values' B-LATENCY with four tiles failed once under
  three agents' load (p95 25 ms, BL602/BL605's known row) and passed on the rerun.
- **B-JS 119.3 kB** (≤ 120). U1a left 120.1 with U2a in progress; the tabs alone measured 121.5; the lazy find and
  filter bars 120.2; with the lazy macro row 119.3 (D388).
- `npm run typecheck` passes; `layoutExtras.test.ts` 4 of 4.
- Shots in `.local/serial-shots/`: `u1b-tabs-1440.png` (Port · Logger · Colours, Colours shown) with its right column
  `u1b-tabs-1440-right.png`, and `u1b-phone-390.png` (the Inspector sheet with Port · Colours in its head).

## Notes for U2b, U3 and U4

- **U2b:** the editor is mounted in SerialTool.tsx's `rightPart` chain under `shown === 'logger'` (LoggerEditor with
  `open={L.rightOpen}` and `onOpen={onRight}`), inside `RightPane`'s `.rtBody` (a flex column; the part's `<aside>`
  fills it). Any new way to open the editor goes through `openDraft`, which calls the `openInspector` SerialTool
  passes to useLoggers (`openLogger`: opens the column and selects Logger), so it selects the tab by itself. Record
  without a port: Logger is then the only tab (Port needs a shown source). The editor's own Escape handler runs only
  while its tab is shown.
- **U3:** the Logs view is a title-bar tab (U1a); nothing of the right sidebar changes. BL606 still stands.
- **U4:** DTR, RTS and Pause on rows are shortcuts to Inspector › Port › Signals; the One home table's DTR row keeps
  the Port tab as the home. A Guide that points at the Inspector can name the tabs (`serial.rt.*`).
- Harness: `tabsOf(page)` in ui-u1b.mjs reads the tabs, the shown one, the focus, the mounted part and the kept tab.

## For the coordinator to merge

- **decisions-build-4.md:** the nine rows D380–D388 of the table above, as they are.
- **plan.md**, the U1 row: `| U1 | Header and sidebars: Start button, title-bar tabs Monitor · Logs · Guide, right
  sidebar tabs, collapsible Ports and Loggers with activity ([feedback-1.md](feedback-1.md)) | **Done** 2026-12-10:
  U1a (Start, the tabs with Logs and Guide as views over the Monitor, the folds with activity, the phone's two-row title
  bar; D346–D356, [notes-U1a.md](notes-U1a.md)); U1b (the right sidebar's tabs Port · Logger · Tile · Colours · Macro,
  in the phone's Inspector sheet head too, kept in serial.layout; the find bar, the filter bar and the macro row lazy
  for B-JS; D380–D388, [notes-U1b.md](notes-U1b.md)) |`
- **feedback-1.md:** no change (R16's row already says what was built; U1 is done in plan.md).
- **modules-page.md**, a new section after "The title bar's tabs, Start and the folds (U1a)":
  `## The right sidebar's tabs (U1b)` with the lines:
  - `RightTabs.tsx` (`RightTabBar`: the site's PillTabs `serial-rt-*` in the studio's panel tabs look, tabs
    `serial-rt-<port|logger|tile|colours|macro>`, `data-sheet-title` on the shown tab in the phone's sheet head;
    `RightPane`: the column `serial-right-tabs` with `data-tab`, the head `serial-rt-head`, the panel
    `serial-rt-panel-<tab>`, the focus moved to the tab shown in a closed part's place; D380, D382, D385).
    `SerialTool.tsx` lists the tabs with content, `shownTab` picks the shown one, mounts only its part
    (`rightPart`), selects a tab on each opening (`openLogger`, `openTile` as useLoggers' and useValues'
    `openInspector`; ports' `openInspector`, a port row, the status line's port chip; `rd.inspectTick` with
    `rd.inspectWhat` during render) and brings back a kept Colours on load (D381, D383, D387).
  - lib `page/layoutExtras.ts` gains `RightTab`, `RIGHT_TABS`, `shownTab`, `LayoutExtras.rightTab` (tests in
    layoutExtras.test.ts); `useSerialLayout.ts` returns `rightTab`, `setRightTab` and writes nothing until the kept
    layout is read into the state (`ready`).
  - `useReading.ts`: Colours and a macro's section open at once; `inspectWhat` ('colours' | 'macro');
    `setRulesOpen(on, show = true)`. `InspectorFrame.tsx` moves the focus into its section only when an opener
    outside the tab list has it (D384). `PhoneSheets.tsx`'s `SheetHead` takes `tabs` (in the title's place) and
    `SerialShell.tsx` takes `rightTabs` (D386).
  - `lazy.tsx` gains the parts `FindBar`, `FilterBar` (FindBar.tsx) and `MacroRow` (D388); SerialTool mounts the find
    bar only while open, the filter bar only while shown, the macro row with a source.
  - Styles: Serial.module.css `.rtPane`, `.rtBody`, `.rtHead`, `.rtSheet`, `.rtList`, `.rtTab`. Words `serial.rt.*`
    in serial.ts + serialNb.ts.
  - Harness: `ui-u1b.mjs` (rows in areas loggers, keys and phone; `tabsOf`); ui.mjs's `also` runs every part of an
    area even after a throw; ui-phone.mjs's drag row starts on the sheet's grip strip.
  - And in the S6d2 lines: "SerialTool.tsx's Inspector order: colour rules, macro, tile, logger editor, port" becomes
    "SerialTool.tsx's Inspector tabs since U1b: Port, Logger, Tile, Colours, Macro (D380)"; in the S5d1 lazy.tsx line,
    add `FindBar`, `FilterBar` and `MacroRow` (U1b).
- **design.md:** in the shell sketch, the Inspector column's text `(the selected port, logger, rule, macro or tile)`
  becomes `[Port · Logger · Tile · Colours · Macro] then the shown one`; the **Inspector** bullet under "The shell"
  gains: "Tabs Port · Logger · Tile · Colours · Macro head the column, each only while it has something to show; an
  opening selects its tab and the others stay one click away; closing the shown part shows the next tab with content
  (U1b, D380–D382)." The "One home per control" table: the homes read "Inspector › Port tab", "Inspector › Port tab ›
  Signals", "Inspector › Logger tab", "Inspector › Tile tab", "Inspector › Colours tab (no selection)" (its shortcut
  "Colours on the toolbar opens the tab"), "Inspector › Macro tab", and a new row:
  `| The Inspector's tabs (which part shows) | the tab list at the right column's head (phone: the Inspector sheet's head) | each opening selects its tab: Connect, a port row, the status line's port chip (Port); the Loggers list, Log this value, Record, New logger, a tile's Edit the logger (Logger); a tile (Tile); Colours (Colours); the macro row's + and right-click (Macro) |`.
  "Phone layout" gains: "The Inspector sheet's head holds the Inspector's tabs in its title's place (D386)."
- **ux.md**, a bullet in "Interaction rules" after **Undo**: "**The Inspector's tabs** (R16): Port, Logger, Tile,
  Colours and Macro, each only while it has something to show; ←, →, Home and End move between them, one Tab stop.
  Opening a logger, a tile, the colour rules or a macro selects its tab; the others stay one click away. Escape and ×
  close the shown one, and the next tab with content shows. The chosen tab is kept per visit (D380–D387)."
- **howto.md**, after the line on the port's settings in "Connecting a real port": "- The Inspector has a tab for
  each thing it can show: **Port**, **Logger**, **Tile**, **Colours** and **Macro**, each only while there is
  something to show. Opening a logger, a tile, the colour rules or a macro brings its tab forward; the others stay a
  click away." In "Logging", "opens the editor in the Inspector" becomes "opens the editor in the Inspector's
  **Logger** tab".
- **Backlog** (docs/backlog/other.md, next free after this: BL608): the BL607 row above.
