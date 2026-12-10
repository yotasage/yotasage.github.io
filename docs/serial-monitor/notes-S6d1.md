# Serial monitor: notes from S6d1 (long lines and the hidden-lines bar; 2026-12-09)

Fixes findings 1 (P1, long lines) and 11 (the "N lines hidden" bar over the shown line) of [notes-S6r.md](notes-S6r.md),
and reruns area select after S6c1. Decisions D310–D314 (D315–D319 unused).

## What changed

- **Wrap (D310).** A toolbar toggle **Wrap** (`serial-wrap`, after View ▾, as design.md's toolbar has it) and in
  View ▾ "Wrap by width (on below 768 px)" (`serial-wrap-auto`, the way back to the default). The setting is
  `ViewSettings.wrap: 'auto' | 'on' | 'off'` in the hub (`serial.view`, undo entry "Wrap long lines: on/off" or "…by
  width"); `wrapsAt(mode, phone)` makes 'auto' on in the phone's layout (below 768 px) and off above. The toggle
  shows what applies now; a click stores the opposite as a choice that then holds at any width.
- **Wrap on:** a stored line is drawn as k visual rows of the one row height, split every `cols` cells. `cols` is the
  text column's width (the scroller's width less the padding, the time column and the direction mark) over the
  measured cell width; the text column is exactly `cols × cw + 0.5` px (`--se-xw`) with `white-space: break-spaces`
  and `line-break: anywhere`, so the browser breaks where the view counts (spaces do not hang). Selection, find and
  colour highlights stay Custom Highlight ranges over the same text nodes, so they fall on the right visual row by
  themselves; copy reads the store, so it is the exact stored lines.
- **Wrap off:** the terminal scrolls sideways natively. The scroller's content is a new `.content` box as wide as the
  widest line drawn (the spacer's width, grow-only per source), the layer is sticky left and top and as large as the
  scroller (`--se-vw`, `--se-vh`); the text column is clipped and moved by `text-indent: -sx` (`--se-sx`), so the
  time column stays in place. ArrowLeft/Right scroll by 8 characters; the hit test and the "Log this value" button
  take sx into account.
- **Visual rows (D311).** Without wrap and without a filter a source has no map: its rows are its lines and every
  frame takes the old path. With one, `ViewWindow` works in visual rows and `RowMap` (lib/serial/view/wrap.ts) holds
  the prefix sums of k over the base rows (lines, or a filter's running index), numbered so rows kept keep their
  number when rows are dropped at the top, added at the end or put in front (ViewWindow.sync then keeps the view still
  as for lines). `LineCells` keeps every line's width in cells, measured once while the line is held (2 bytes a line),
  so a new width lays out lines the mirror no longer holds. A line not held when it arrived counts one row until
  drawn; the frame checks the rows it is about to draw and lays out again from the first that changed
  (`TermLayout.check`/`relayout`), keeping the top line (and its part row) in place with the new
  `ViewWindow.reframe`. The pill counts lines (base rows), not wrapped rows.
- **Bars in rows of their own (D312, #11).** In a filtered view a line after hidden lines takes one more visual row
  for its "N lines hidden" bar (the map counts it); the hairline runs through the middle of that row and the label sits
  on it, so it never covers text. The first line shown gets its bar (disabled, as before) when lines are hidden above
  it, now in sight at the top. The bar's button is exactly that row's height at every width: the plotter shell's
  40 px touch targets on the phone (F26) made it 40 px tall over the line below it, so it is an exception there, as
  wide as its label and a terminal row high like every row the visitor taps.
- **Bringing a line into sight** (find, bookmarks, a filtered selection, Shift+keys) takes all its rows: 'end' and
  'nearest' by its last visual row too (`TerminalView.reveal`). Area select's "selection over a filtered view" failed
  without it: `scrollToLine(F1, 'end')` put the bar row of F1 at the bottom and its text below the view.
- **"Log this value" (D313):** the button goes under (or over, at the bottom edge) the part row the value ends in, at
  its cell in that row; the hit test maps a press to (line, part, cell), a press right of a part's end being that
  part's end.

## Files

- New: `lib/serial/view/wrap.ts` (7.6 kB) with `wrap.test.ts`; `components/Serial/terminalLayout.ts` (5.5 kB); harness
  `scripts/harness/serial/ui-wrap.mjs` (area `wrap`, registered in ui.mjs; `WRAP_WIDTHS=1440,1024,390` and
  `WRAP_HOSE=0` run parts).
- Changed: `components/Serial/terminalView.ts` (31.8 → 38.6 kB), `terminalRows.ts` (`RowEl.k`), `pickButton.ts`,
  `Terminal.tsx` (`wrap` prop, `.content`), `SerialToolbar.tsx`, `SerialTool.tsx` (two props), `icons.tsx`
  (`IconWrap`), `lib/serial/view/window.ts` (`reframe`), `lib/serial/settings.ts` (`wrap`, `WrapMode`, `wrapsAt`) and
  its test, `styles/SerialTerminal.module.css`, `SerialSend.module.css` (`.hid.hid`), `SerialSelect.module.css`
  (`.hidBtn`), words in `lib/ui/i18n/serial.ts` and `serialNb.ts`.

## Results

Edge headless, `next start` on 3050, one build per run (`.local/s6d1/run.sh`, under the shared lock).

| Check | Result |
|---|---|
| Unit tests `wrap.test.ts` (RowMap against a brute-force reference over 400 random appends, drops, inserts in front and changed rows; compaction; LineCells; reframe), `settings.test.ts` (wrap default and parse) | pass |
| Area **wrap** (new, 38 rows) | **38 of 38 PASS** at 1440 (text 24 px), 1024 and 390 px |
| … the lab board's temperature at 390 px | 88 characters in 3 rows of 30 cells; "25.14" drawn where the view counts it (293, 473); "Log this value" by double click and by the menu log it |
| … B-LATENCY / frames following at B-RATE, wrap on at 390 px | p95 17.3 ms (≤ 20), frames p95 16.8 ms; fire-hose lines 3 rows each |
| … B-SCROLL wrap on, 1 M lines | wheel p95 16.9 ms, thumb drag p95 16.8 ms, max 17.1 ms; the middle shows 500347… |
| Area **select** 3 runs in a row | **19 of 19 PASS** each (the S6c1 rows needed no change; the one failure was the page's, see "Bringing a line into sight") |
| Areas **terminal, find, values, phone** | **69 of 69 PASS** (wrap off at 1440: B-LATENCY 1 line/s max 5.9 ms, at B-RATE p95 18.3 ms; B-SCROLL wheel p95 16.8, thumb p95 16.9 ms) |
| `npm run verify` | **passes** (typecheck both configs, 1051 unit tests pass, 0 fail; check:repo all PASS incl. the 40 kB budget and EN/NB parity; static export of 69 routes) |

Along the way: the harness needed the geometry read again after the Inspector opened (it narrows the terminal and
the lines wrap again, as they should), the phone's sheet closed after a log, a pause before the menu's log (the view
follows again after a log, S6c1, and a new line moved the row), and D216's 300 ms grace waited out before a wheel
right after a bar closed. On the page: the pill's base count is kept through a relayout, and the bar's button beat the
phone's touch-target rule only with three classes.

## Left for later

- A wide character (2 cells) at a wrap point moves to the next row in the browser while the view counts the row
  full; the hit test can be off by a cell on the rest of such a line (WIDE lines only). Tabs count one cell, as the
  hit test already did.
- Shift+PgUp/PgDn move the selection by the visual rows in sight, which are more lines than wrap shows.

## For the coordinator to merge

**modules.md** (under `lib/serial/`):
- [view/wrap.ts](../../lib/serial/view/wrap.ts) (7.6 kB): `RowMap` (visual rows over base rows), `LineCells`, `lineCells`, `rowsOf`, `colsFor`, `cellAt`, `partOf`, `UNKNOWN` (D310–D313); window.ts gains `reframe` (D311). Test: `view/wrap.test.ts`.
- settings.ts gains `ViewSettings.wrap`, `WrapMode`, `wrapsAt` (D310).

**modules-page.md:**
- [terminalLayout.ts](../../components/Serial/terminalLayout.ts) (5.5 kB, S6d1): `TermLayout` (a source's map: bounds, visual bounds, `toV`/`toBase`, k of a row with its bar, the open line's rows, `check`, `relayout`), `LayoutState`. terminalView.ts gains `setWrap`, `wrapping`, the sideways scroll (`--se-sx`, `--se-vw`, `--se-vh`, `.content`), the map in the frame, the hit test and the pill; `RowEl.k`; `pickButton.ts` places by the part row. Toolbar `serial-wrap`, View ▾ `serial-wrap-auto`. Harness: `ui-wrap.mjs` (area wrap).

**decisions-build-4.md:**

| ID | Decision | Status | Reason |
|---|---|---|---|
| D310 | **Long lines:** a Wrap toggle on the toolbar (and "Wrap by width" in View ▾ back to the default); `serial.view` `wrap: 'auto' \| 'on' \| 'off'`, auto = on below 768 px (the phone's layout), off above; an undo entry. Wrap on: a line is k rows of the one row height, split every `cols` cells, the text column exactly `cols` cells wide with `break-spaces` and `line-break: anywhere`. Wrap off: the terminal scrolls sideways natively, the time column kept in place (sticky layer in a content box as wide as the widest line drawn, the text moved by `text-indent`) | Chosen 2026-12-09 (S6d1) | S6r finding 1; D233 left it for S6; design.md's toolbar has Wrap |
| D311 | **Visual rows:** without wrap and filter the rows are the lines (the old path, B-SCROLL and B-LATENCY untouched); with either, ViewWindow works in visual rows over `RowMap` (prefix sums, stable numbering), widths kept per line in `LineCells` (measured once while held), a line never held counting one row until drawn, then laid out again keeping the top line (`ViewWindow.reframe`); the pill counts lines | Chosen 2026-12-09 (S6d1) | The mirror holds only some rows; exact for what is drawn, cheap for 1 M lines |
| D312 | **The "N lines hidden" bar has a row of its own** above its line (the map counts it; hairline through its middle, the label on it), never over text; the first line shown gets its (disabled) bar when lines are hidden above it; its button is that row's height at every width (an exception to the phone's 40 px targets, which covered the line below); bringing a line into sight takes all its rows | Chosen 2026-12-09 (S6d1) | S6r finding 11 |
| D313 | **"Log this value" on a wrapped line:** the button by the part row the value ends in; a press right of a part's end is that part's end | Chosen 2026-12-09 (S6d1) | So the value at the end of a 3-row line is picked on a phone |
| D314 | **Area wrap** checks every "must keep working" item at 1440 (text 24 px, so the lab line wraps), 1024 and 390 px, the sideways scroll at 1024, and B-LATENCY/B-SCROLL with wrap on at 390 px through 1 M fire-hose lines | Chosen 2026-12-09 (S6d1) | The brief's verification bar |

**plan.md** (status table): `| S6d1 | Long lines: Wrap (on below 768 px by default, a toolbar toggle with undo), sideways scroll without it, the hidden-lines bar in a row of its own (S6r findings 1, 11; D310–D314) | **Done** 2026-12-09 ([notes-S6d1.md](notes-S6d1.md)) |`
