# Plotter: module map (page): keys, wheel and the site palette

Part of the page's module map ([modules-page.md](modules-page.md)), as of X3a (2026-12-06). How it was built and checked:
[notes-X3.md](notes-X3.md).

## The key table and its one handler

- [lib/plotter/keys.ts](../../lib/plotter/keys.ts) (11.8 kB, U3a, X3a): `KEY_TABLE`, ux.md §3's map (D28): `V H Z M T A X`
  and `1`–`7` pick tools; `Space` (held, `match: false`) pans; `Shift+V`/`Shift+H`/`Shift+M` place a cursor or marker;
  `C G S R B Shift+B + - F`; O1a's Fit Y `Y`, `Shift+Y`, `Alt+Y`, `Shift+Alt+Y` (selected / all traces, in view / whole X; Alt+letter is read by `e.code` when Alt types another character, macOS); `Delete`/`Backspace`, `Esc`; `Ctrl+Z`, `Ctrl+Shift+Z`/`Ctrl+Y`, `Ctrl+O`, `Ctrl+S`,
  `Ctrl+E`, `Ctrl+V` (the paste event, `match: false`), `Ctrl+Shift+C`, O1d-2's `Q`/`Shift+Q` (Quick and Advanced Send to FFT), `Ctrl+K` (the site's, `match: false`), `?`;
  the marker brackets (read by `e.code`, so AltGr layouts work); the focused plot's keys and the mouse gestures as
  `match: false` rows. `keyAction(e)` maps a key event to its action id (`=` counts as `+`, `−` as `-`);
  `PALETTE_GROUPS` are the groups the site palette lists.
- [usePlotKeys.ts](../../components/Plotter/usePlotKeys.ts) (3.7 kB, X3a): the action registry and the one handler.
  `usePlotActionsRef()` (the controller makes it: `c.actions`), `useRegisterActions(ref, {id: fn})` (refreshed after every
  render; an action returns `false` when it did nothing, so the key is left to the browser), `usePlotKeys(ref)`: one
  `window` keydown listener in the bubble phase (the focused plot's own keys in `useCanvasKeyboard.ts` and dialogs come
  first; text fields and selects keep every key; dialogs, menus, lists and open selects keep plain keys), Space held
  and released (also on `blur`; not on buttons, links, inputs, menu items, options, tabs, sliders).
- Who registers what: [usePlotterController.ts](../../components/Plotter/usePlotterController.ts) undo, redo, zoom
  back/forward, save, export; [PlotCanvasStage.tsx](../../components/Plotter/PlotCanvasStage.tsx) Fit Y (useFitY.ts), the tools,
  Space-pan (`setTool('pan')` and the grab pointer at once, the tool back on release), `Shift+V/H/M` (`placeAt`: the
  pointer when it is over a plot, else the centre of the first analog plot), C, G, S, F, R, `+`/`-` (X around the
  centre, through the view's nudge), `?`, copy PNG, Delete (only with a selection), Esc (`pointer.cancelGesture()`
  of `usePlotCanvasPointer.ts` first, else clear and back to Cursors), the marker brackets (only with a selected
  marker); [PlotStageToolbar.tsx](../../components/Plotter/PlotStageToolbar.tsx) open (its file input) and paste.
- [useCanvasKeyboard.ts](../../components/Plotter/useCanvasKeyboard.ts): the focused plot keeps Tab, Enter and the
  arrows (U6a); `+`/`-` moved to the table. X3b: Enter or F2 on a selected text box, arrow or marker opens the inline
  editor (`onEditText`), Enter on other items the Inspector; `refocus` gives the plot the focus back after the editor
  closes by key, with the selection kept (Tab goes on from it).

## Inline editing on the canvas (X3b)

- [useItemTextEdit.ts](../../components/Plotter/useItemTextEdit.ts) (1.5 kB, first load): the open edit
  (`ItemEdit`: `annotation` or `marker`, id, `isNew`), `open(item, isNew)` (false for items without text) and `close`.
- [ItemTextEditor.tsx](../../components/Plotter/ItemTextEditor.tsx) (10.9 kB, lazy through `lazy.tsx`, fetched at the first
  pointer enter, press or focus in the canvas viewport): the `plotter-item-editor` textarea laid over the item at its
  place, font, size, colours and alignment (`boxOf` follows `drawMarkersAndAnnotations`: a text box from its anchor,
  an arrow's label centred above its tail and growing upwards, a marker's label over its callout box), growing with
  the text (canvas `measureText`). Enter commits, Shift+Enter is a new line (text boxes, arrow labels), Esc cancels;
  `applyEdit` makes the end one undo entry: an existing item's edit is one `onUpdateFigure`; a new text box or arrow
  is the gesture its tool began in `usePlotCanvasPointer.ts` (`drag.begin` + `drag.update` when placed), ended here
  with `drag.update` + `drag.commit` (placing and typing undo together), `drag.commit` on Esc (kept as placed) or
  `drag.cancel` when a new text box is left empty. A blur within 350 ms of opening to nowhere (a double tap's own
  events) gives the focus back.
- [PlotCanvasStage.tsx](../../components/Plotter/PlotCanvasStage.tsx): mounts the editor keyed by item; the canvas
  viewport's pointer-down capture commits an open edit before the click acts (`commitRef`). Opened from
  `usePlotCanvasPointer.ts` (`onEditItemText`): double click (and so the double tap of `useCanvasTouch.ts`) on a
  marker or annotation, and placing a text box (its pointer-down `preventDefault`s so the mouse-down does not take
  the focus back to the canvas) or an arrow. The Inspector's text fields stay, but nothing focuses them any more
  (U2b's `itemTextInputRef` and `focusItemText` are gone). The title and axis-label editor (`setInlineEdit`) is
  separate and unchanged.

## The wheel

- [usePlotWheel.ts](../../components/Plotter/usePlotWheel.ts) (4.2 kB, X3a, D38): the overlay canvas's non-passive
  wheel listener with the rules of [wheel.ts](../../lib/plotter/wheel.ts): over the plot or an axis strip
  (`hitTestAxisStrip`), a plain wheel calls `onHint` once per gesture (a 600 ms gap starts a new one) and is left to
  the page; with a modifier it always `preventDefault`s and zooms or pans X, or one lane's left or right Y (several
  lanes: `subplotConfigs`), through the view's nudge (one zoom history entry once they pause). Events before the next
  frame build on the limits already asked for, so a pinch's many small steps add up.
- The hint: `ui.showNotice(text)` of [usePlotterUi.ts](../../components/Plotter/usePlotterUi.ts) (2 s), shown by
  [PlotterStatusLine.tsx](../../components/Plotter/PlotterStatusLine.tsx) as `plotter-status-notice` (after the undo
  status, before the tool hint); text `plotter.status.wheelHint`.

## The site palette's Plotter group

- [lib/ui/commandPalette.tsx](../../lib/ui/commandPalette.tsx): `registerPageCommands(get)` / `getPageCommands()` in
  the context and `usePageCommands(get)` for a page: one group (`PageCommandGroup`: label, items with title, keys,
  keywords, run), read when the palette opens.
- [components/UI/CommandPalette.tsx](../../components/UI/CommandPalette.tsx): the page's group first
  (`data-section="page"`; all items when nothing is typed, else every word must match), keys at the right in a `kbd`;
  running one closes the palette first. The dialog is `data-testid="site-command-palette"`.
- [usePlotterCommands.ts](../../components/Plotter/usePlotterCommands.ts) (3.1 kB, X3a, F21): the Plotter group: every
  `KEY_TABLE` row of `PALETTE_GROUPS` except Ctrl+K and Space, run through `c.actions`; then Y1/Y2 cursors, the data
  table, the mini-FFT, the plot types, the themes and the examples (`plotter.cmd.*`, EN and NB). The title bar's
  palette button, the toolbar's More › Command palette and the phone bar's item open the site palette.
