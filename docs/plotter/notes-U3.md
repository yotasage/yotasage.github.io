# Plotter U3: notes

## U3a: the toolbar row, one icon module, the key table

Run: Claude (Opus), on the workstation (Windows 11, Edge headless for the harness, WebKit for the toolbar area), branch
`plotter`, 2026-12-06. U3 is split: U3a (this) the toolbar of design.md §4, one icon module (F35, F17) and one key
table for tooltips (prepares X3); U3b the status line (F24), the readout and limits bars, the 28 px minimap, the dock
strip and the canvas at 60 % (F25).

### The toolbar's groups

`components/Plotter/PlotStageToolbar.tsx` (the region `PlotterToolbarRegion` hands it the controller), styles in
`styles/PlotterToolbar.module.css`, menus and the popover in `components/Plotter/ToolbarMenu.tsx`. One row of 28 px
controls with 16 px icons, groups separated by 12 px and a hairline:

| Group | Shown | In its menu |
|---|---|---|
| (start) | Data & Layers panel toggle | |
| File | Open data files, Save workspace | Paste data from the clipboard (Ctrl+V), Open workspace…, Data table |
| View | plot type (segmented Line, Scatter, X–Y, Eye from a 1400 px toolbar; below it the type menu shows the type's name from 1240 px, else its icon), Stacked, Fit (R), Zoom back, Zoom forward, the bookmarks popover | all ten plot types (radio) |
| Tools | Cursors (1), Pan (3), Box zoom (Z, 2), Marker (4), Text box (T, 5), Arrow (A, 6), Shaded span (X, 7) | |
| Cursors and grid | A/B cursors (C), Y1/Y2 cursors, Snap menu (S cycles), Grid (G) | Snap: Freehand, Selected trace, Closest trace |
| Scale | the Scale menu (lit when an axis is log) | Log X, Log Y (checkboxes) |
| Right end | Undo, Redo (with their texts from a 1240 px toolbar), Export (text from 1240 px), Fullscreen (F), Shortcuts (?), More, Inspector toggle | Copy PNG (Ctrl+Shift+C), Paper preview, Clear pins, Plotter commands (Ctrl+K) |

Widths measured by `ui-toolbar.mjs` (one row, no sideways scroll): 1440 px 74 px free with the segmented types and
texts, 1280 px 121 px free (texts, type menu with its name), 1024 px 56 px free in English and Norwegian (icons only).
Below 1240 px every control is an icon, so the width does not depend on the language or the plot type's name. Below
768 px the row scrolls sideways; every control can be scrolled to (390 px check). Menus are `position: fixed`, so the
scrolling row never clips them.

Why Scale is a menu: two "log X"/"log Y" text buttons cost 94 px, the difference between one row and two at 1024 px.
Why A/B and Y1/Y2 are icons: the same, 13 px. Kept visible instead of moved to menus: every tool (their keys are in the
tooltips), Stacked, Fit and the zoom history, the grid.

### Every action of the old toolbar and rail, with its home now

| Action | Before U3a | Now |
|---|---|---|
| Data & Layers / Inspector toggles | toolbar row 1 | toolbar ends |
| Plot type | native list | segmented control and the type menu (`plotter-mode-select`) |
| Plot theme | native list in the toolbar | Inspector › Figure › Appearance (`plotter-theme-select`, PlSelect): a figure style, design.md §5 |
| Paper preview | toolbar button | More menu (checkbox) |
| Snap | native list | Cursors and grid › Snap menu (`plotter-snap-select`), key S |
| Shortcuts | toolbar | right end, key ? |
| A/B, Y1/Y2 cursors | text buttons | icons in Cursors and grid, key C for A/B |
| Mini-FFT | toolbar switch | removed (a second way to Inspector › Mode's switch, U2b notes "Left for U3"); the palette's command stays |
| Log X, Log Y | text buttons | Scale menu |
| Grid, Stacked | buttons | the same buttons (grid in Cursors and grid, Stacked in View) |
| Undo, Redo | icons | icons with texts (from 1240 px), tooltips name the step and the table's keys |
| Zoom back / forward | icons, keys in the string | View, keys from the table |
| Reset view | toolbar and the readout bar's "Reset" | Fit in View only (the readout bar's button removed) |
| Clear pins | shown when there were pins | More menu, disabled with none |
| Plotter command palette | toolbar "⌘ K" | More menu (X3 removes the plotter's own palette) |
| Fullscreen, Copy PNG, Export | right group | right end; Copy PNG in More |
| View bookmarks | Inspector › Figure › Advanced | the bookmarks popover next to zoom back and forward (design.md §5); applying one is `sess.setView`, one zoom history entry |
| Tools | the vertical rail left of the canvas | the Tools group; **the rail is deleted** (`CanvasToolRail.tsx`): the toolbar is the tools' home in design.md §4, and the rail's 40 px go to the canvas (F25) |
| Open, Save, Paste, Open workspace, Data table | Data & Layers only | also the File group (design.md §4); the Data tab keeps its buttons (they are commands, not settings, so §5 does not count them) |

`ui-onehome` now counts snap, the bookmarks, Fit (with the readout bar's old id), the plot type and Box zoom in every
state, and the plot theme in the Figure: each is there once.

### The key table

`lib/plotter/keys.ts`: `KEY_TABLE` (id, keys, i18n label, group, `match: false` for gestures and keys handled
elsewhere), `KEY_GROUPS`, `keyHint`, `withKeys`, `keyName`, `keyAction`. The keys are today's; ux.md §3's map is X3's.

- Tooltips: every keyed toolbar button is `withKeys(name, id)` ("Box zoom (Z / 2)"); Undo/Redo end with the keys; menu
  items show their keys at the right; `aria-keyshortcuts` on the buttons.
- The shortcut sheet (`ShortcutsModal.tsx`) is the table by group, translated (it was a hand-written English list).
- The command palette's key column reads `keyHint`.
- Handlers: `PlotCanvasStage.tsx` maps every key through `keyAction` (tools, C, G, S, F, R, ?, Delete, Esc, Ctrl+K,
  Ctrl+Shift+C); `usePlotterSession.ts` undo, redo, zoom back and forward. V, H and M still depend on the pointer and
  are handled before the table (listed with `match: false`); X3 moves them to Shift+V/H/M and the tools to letters.
- New: X picks the span tool (ux.md §3's key; no key had it). Unit test `lib/plotter/keys.test.ts`: no key bound
  twice, every label in English and Norwegian, presses to actions, tooltips.

### Icons (F35, F17)

`PlotterIcons.tsx` is the one module (`StudioIcons.tsx` deleted, every import rewritten to `Icon*` names); the title
bar's sun, moon, search and gear and the dock toggle's chevrons moved in (`box={16}` for the 16 px drawings). Every icon
is 16 px by default and its stroke is `1.5 × grid / size`, so 1.5 px on screen at any size. New: `IconMore`,
`IconDuplicate` (the floating bar's Duplicate used Copy, which is the PNG), `IconPaper` (Paper preview used a sun, the
Light theme's), `IconPlotType`, `IconCursorsAB`, `IconCursorsY`, `IconLogScale`, `IconDockUp/Down`; six unused icons deleted.
Reset view and Fullscreen were already different (B1); now no icon stands for two actions in the toolbar.

### Strings

New `lib/ui/i18n/plotterToolbar.ts` / `plotterToolbarNb.ts` (`plotter.tb.*`, `plotter.keys.*`), registered in
`i18nRegister/plotter.ts` and `translations.ts`. Deleted (only the rail and the old toolbar used them):
`plotter.studio.toolRail`, `toolSpan`, `fullscreen`, `exitFullscreen`, `zoomPrev`, `zoomNext`, `plotter.snap.label`,
`plotter.tool.*` (6).

### Left for U3b

- The status line instead of the two hint strips (F24); the readout bar (now the active trace, cursor values and Send
  to FFT) and what is left of the limits row; the minimap at 28 px; the dock strip; the canvas at ≥ 60 % (F25: the
  rail's 40 px are back with the canvas now).
- Not U3: the tools' own pointers (design.md §11), the letter keys and Shift+V/H/M (X3), the plotter's own Ctrl+K
  palette (X3, F21).

### Checks (U3a)

- `npm run perf --only B-JS,B-START,B-PAN,B-HOVER,B-LONG`: all PASS. B-JS 239.7 kB gzip (236.7 before, +3.0 kB: the
  toolbar, its menus, the key table and its strings; budget 282), B-START drawn 620 ms, B-PAN p95 2.9 ms, B-HOVER p95
  1.8 ms, B-LONG no long task.
- `npm run ui` (Edge, worker host): 235 PASS, 0 FAIL, 0 XPASS (2 XFAIL, 9 NOTE as before) after the one change below;
  `toolbar`, `toolbarnb` and `onehome` also in WebKit: all PASS (WebKit does not focus a clicked button, so a popup now
  also closes on an Escape outside it).
- Areas changed for the new homes: `onehome`, `inspector` (the plot theme instead of the bookmark), `keys` (the snap
  menu), `panels`, `lazy` (the palette from More), `undo` (the Redo tooltip shows both keys), `ui-lib` (`choose`,
  `activeTool`), `shots` (`choose`).
- `npm run shots`: 99 of 99 shots; looked at the example at 1440 dark and a selection at 1024 light: one row, no rail.
- Harness `npm run check`: 159 PASS, 0 FAIL. Site `npm run verify`: passes.
