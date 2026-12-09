# Serial monitor: notes from S5c1 (the terminal's selection over the store, 2026-12-09)

What S5c2, S5c3 and later steps need. Decisions D140–D144 (rows below, for decisions-build-2.md).

## What changed

S2b's `Selection` was already a model over the store's line numbers (drag, Shift+click, double and triple click,
Shift+keys, Ctrl+A, the cut when old lines drop). S5c1 made the rest of D14 work on the page:

- **Exact copies that reach lines the page does not hold** (D141). `lib/serial/view/copyLong.ts`: `copyLong(src, range,
  opts, rows, fetch, hooks)` writes the selection block by block with `RangeCopy` (copy.ts, copyRange in steps); a
  block the mirror holds is read from it, any other is asked for with `SerialClient.rowsFor(id, from, to)` (new: the
  worker's `rows` reply handed back, not kept in the mirror), four blocks ahead, held in `HeldRows` beside the mirror
  only until written. It yields every 12 ms, reports its share, can be stopped, counts lines the scrollback limit
  dropped meanwhile (`lost`) apart from lines that could not be read (`missing`).
  `components/Serial/copySelection.ts` drives it for the page: a copy over 150 ms is a wait (`kind: 'copy'`, "Copying
  lines", share, time left, cancellable) on the status line; the text goes to `navigator.clipboard.writeText`; the
  status says how many lines (and how many were lost or missing).
- **What a copy holds** (D141): Ctrl+C copies as the view shows it (times in front of each line when Time ▾ shows
  them); the menu offers Copy, "Copy without times" (or "Copy with times", absolute, when the column is off),
  "Copy as escapes" (no times; D3 marks as `\r \xHH`), "Log this value", "Select all". The browser's own Copy (its
  menu) copies at once when the page holds every line, else goes the same way as Ctrl+C. Ctrl+C in the terminal is
  now `preventDefault`ed so only one copy runs.
- **The terminal's menu** (`TermMenu.tsx`): a right-click on the rows (or Shift+F10 / the menu key with the terminal
  focused); a right-click outside the selection selects the word under it first (D144), so a right-click on `31.25`
  offers "Log this value" at once. WAI-ARIA menu with the toolbar menus' look (PlotterToolbar.module.css `.pop`).
- **Keyboard from a caret** (D140): with nothing selected, Shift+←/↑/PgUp/Home start at the end of the bottom line in
  sight, Shift+→/↓/PgDn/End at the start of the top line; Ctrl+Shift+←/→ by words, Ctrl+Shift+Home/End to the oldest
  or newest line (`shiftMove`, `movesBack` in select.ts).
- **"Log this value"** (D142): `pickOf(src, sel)` (select.ts) gives `{ line, text, start, end }` when the selection
  lies within one line (a selection ending at the next line's start counts), trimmed of white space at its ends, with
  the line's text at hand. A floating button (`components/Serial/pickButton.ts`, placed after each paint, hidden while
  dragging or when the row is not drawn) and the menu item call `Terminal`'s `onLogValue(pick: ValuePick)`.
- **"N lines hidden" bars open in place** (D143): the bar's count is a button; a click shows the hidden lines between
  its two shown rows. `lib/serial/view/expand.ts`: `ExpandedRows` merges the filter's `LineList` with the opened
  stretches under the same running index (`dropped + i`), so the window, the selection, keys and copies read it as
  they read the list. The bar above a list's first line stays shut (the list may still grow upward there). The opened
  lines stay until the filter changes. Also fixed: a rewritten row lost its bar's class (`write()` resets `hid`).
- `ViewWindow.grew(n)`: rows put inside the range are not counted as new rows for the pill.

## How S5c2 / S5c3 use it

- `Terminal` takes `onLogValue?: (pick: ValuePick) => void` (types.ts); `SerialTool` passes `onLogValue` (S5c2 wired it
  to `useLoggers.logValue`). `pick.source` is the mirror id, `pick.text` the whole line, `[start, end)` UTF-16 offsets of the value.
- `view.valuePick()` gives the current pick (or null); `view.logged` the last one sent (the harness reads it).
- `SerialTool.onCopy(mode?: CopyMode)` (`'shown' | 'none' | 'times' | 'escapes'`) is the one copy path (toolbar Copy,
  Ctrl+C, the menu); `copySelection(view, client, mode, t, say)` for any other caller.
- `view.copySpec(mode)` → `{ m, range, rows, opts }` for a caller that wants the selection's text another way (S5e's
  "save the selection" can hand it to `TextSave`/`copyLong`). `view.onContext` is the right-click hook (Terminal sets
  it); `view.picks` turns the floating button on.
- "Values in these lines" (D26, S5c3) can take a multi-line selection's range from `view.copySpec('none').range`.

## Also changed

- **Fixed in the view:** the scroll event that echoes the view's own `scrollTop` write arrives after the frame, so a
  jump made in between (find's step, `scrollToLine`, a key) was taken back to the old position, and while following
  that is the end (seen as `scrollToLine` doing nothing on the fire hose). `onScroll` now ignores a position equal to
  the one the view last wrote or saw (`wrote`).
- Area `terminal`'s copy row now expects the times in front of each line (D141).

## Measured (`npm run ui`, Edge 158 headless, next start on 3050; area select 19 of 19, terminal 16 of 16 PASS)

| Row | Result |
|---|---|
| 10 000 fire-hose lines (20 000…29 999), Ctrl+C with times, the mirror cut to 2 blocks | exact (each line = the device's line, times in order); 3 blocks fetched; 17–24 ms |
| The same, menu "Copy without times" | exact, equal to the worker's store decoded by the harness (669 999 characters); 19–22 ms |
| Selection kept while 22 600 lines arrive and the view follows | range unchanged, the copy again identical |
| Whole store (≈ 121 000 lines with times, 30 blocks fetched) | 150–208 ms; under a 4× slower CPU 810–1531 ms with the "Copying lines" wait shown; exact, nothing lost |
| Scrollback set to 10 000 under a selection from the oldest line | its start cut to the new oldest line, its end kept |
| Drag 80 px below the view for 1 s | 179 lines selected (38 in sight) |
| Lab board: double-click on `25.23`, the floating button | `onLogValue` with line 25, [81, 86), the store's text; button 11 px under the row |
| Filtered view (lines ending in 7), selection over 1 000 lines | 101 lines copied, only those shown |
| "9 lines hidden" bar clicked | the nine lines shown in place |
| Area terminal: B-LATENCY at B-RATE | p50 12.5–13.0, p95 18.7–19.0 ms (≤ 20) |
| B-SCROLL wheel / thumb drag through 1 M lines | p95 16.8–16.9 ms, max 17.0–17.2 ms |
| Unit tests `copyLong.test.ts` | 7 of 7 |

## Left for later (for the backlog)

- Touch selection on phones (long-press, handles) is not built: on a phone the menu opens from Shift+F10 only with a
  keyboard; S5d's phone sheets should add a long-press that opens the menu with the word selected.
- The bar above a filtered list's first line does not open; opened lines cannot be shut again except by changing the
  filter; the bars' buttons are not in the Tab order (the rows are not focusable; a keyboard user widens the filter).

## For the coordinator to merge

### modules.md (lib/serial/view and the page)

- [view/copyLong.ts](../../lib/serial/view/copyLong.ts) (6 kB): `copyLong`, `HeldRows`, `holdsSpan` (D141); copy.ts gains `RangeCopy`.
- [view/expand.ts](../../lib/serial/view/expand.ts) (4.5 kB): `ExpandedRows` (D143). select.ts gains `pickOf`, `Pick`, `shiftMove`, `movesBack` (D140, D142); window.ts `grew`.
- Tests: `lib/serial/view/copyLong.test.ts` (RangeCopy, copyLong over a partial mirror and a filtered view, lost/missing/cancel, HeldRows, ExpandedRows, pickOf).
- S5c1, the selection: `copySelection.ts` (Ctrl+C and the menu's copies, the copy wait, `window.__serialCopy`), `TermMenu.tsx` (the terminal's menu), `pickButton.ts` ("Log this value" button); `terminalView.ts` gains `copySpec`, `valuePick`, `logged`, `picks`, `onContext`, `timesShown`, the bars' buttons; `Terminal.tsx` `onLogValue`; `SerialClient.rowsFor`; `styles/SerialSelect.module.css`; `lib/ui/i18n/serialSelect.ts`. Harness: `ui-select.mjs` (area select).

### decisions-build-2.md

| D140 | **Keyboard from a caret:** with nothing selected, Shift+←/↑/PgUp/Home start at the end of the bottom line in sight, Shift+→/↓/PgDn/End at the start of the top line; Ctrl+Shift+←/→ by words, Ctrl+Shift+Home/End to the oldest/newest line | Chosen 2026-12-09 (S5c1) | D14, D75 |
| D141 | **Copy:** Ctrl+C copies as shown (times when the time column shows them); the menu: Copy, Copy without times (or with absolute times when the column is off), Copy as escapes (no times), Log this value, Select all; lines the page does not hold are fetched block by block from the worker (4 ahead, 12 ms slices, a wait over 150 ms, cancellable); lines dropped meanwhile counted as lost | Chosen 2026-12-09 (S5c1) | 10 000 lines exact (see notes-S5c1.md) |
| D142 | **Log this value:** offered when the selection lies within one line (or ends at the next line's start), trimmed of white space, its text at hand; a floating button under the value and the menu item; `onLogValue({ source, line, text, start, end })` | Chosen 2026-12-09 (S5c1) | ux.md step 4 |
| D143 | **Hidden lines' bars open in place:** the count is a button that shows the lines between its two shown rows, merged into the filter's running index (`ExpandedRows`); not the bar above the list's first line; shut again when the filter changes | Chosen 2026-12-09 (S5c1) | design.md "expands" |
| D144 | **Right-click:** opens the terminal's menu; outside the selection it first selects the word under it | Chosen 2026-12-09 (S5c1) | One right-click on 31.25 offers Log this value |

### plan.md

| S5c1 | The terminal's selection over the store: exact copies reaching lines not held (with or without times, a wait), the terminal's menu, keyboard from a caret, "Log this value" (button and menu, `onLogValue`), hidden-line bars that open (D140–D144) | **Done** 2026-12-09 ([notes-S5c1.md](notes-S5c1.md)) |
