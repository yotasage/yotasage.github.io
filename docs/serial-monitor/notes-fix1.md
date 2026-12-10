# Serial monitor: notes from fix1 (the right-click row of area select, whole-harness baseline, 2026-12-09)

Decisions D215–D216 (below, for decisions-build-2.md).

## The select row: cause and fix (D215)

- **Row:** `select / "Log this value" from the menu (right-click selects the word)` failed every run since S5c3 with
  `line 21 "C"`: the right-click on the value `25.05` of `… T1 25.05 C` selected the `C`.
- **Cause (page, not harness):** `TerminalView.hit` (`components/Serial/terminalView.ts`) took the text's left edge from
  the pool row drawn for the line, `pool[row - prevFrom]`, and fell back to the layer's own left edge when there was
  none. `resize()` sets `prevFrom = -1` until the next frame draws. The layer's edge is left of the time and direction
  columns (about 16 characters at the lab board's time format), so a click mapped past the line's end and the word
  under it was the last one, `C`. In the harness, "Log this value" pins the value's tile; the values strip appears
  about 40 ms later (ResizeObserver, scroller 725 px) and the right-click came 2–5 ms after the resize, before the next
  frame (traced: `hit` called with `prevFrom -1`, giving `{ line: 21, col: 88 }` on an 88-character line). A visitor who
  clicks or right-clicks within a frame of any size change (the strip, a bar, the window) got the same wrong word.
  S5c1 passed because nothing changed the terminal's height at that moment.
- **Fix:** when the row at `prevFrom` is missing, hidden or holds another line, `hit` looks the line up among the drawn
  rows (at most a screen's worth), else takes any drawn row's text edge (one with a time when times are shown); the
  layer's edge only when nothing is drawn. The vertical mapping (`win.rowAt`) is unchanged: it is the model the next
  frame draws.
- **Result:** the row passes in every run since (`line 21 "25.05"`, 8 runs of select).

## A second page bug in the same area: the filtered copy (D216)

- **Row:** `select / selection over a filtered view copies only the lines shown` failed in 3 of 4 runs after D215
  (the area stopping at `mouse.click: x: expected float, got undefined`, or 107 lines instead of 101): S5c3's
  "failed other rows by turns".
- **Cause:** D176's grace. Opening the filter bar (Ctrl+Shift+F) changes the scroller's height while the view follows,
  which sets `resizedAt`; the harness's `scrollToLine` came 90–350 ms later (traced), and any scroll event in the
  300 ms grace called `win.follow()`, taking a view the page had just paused back to the end, so the line jumped to
  scrolled away (no row found) or a Shift+click landed rows lower. A visitor who opens the find or filter bar and
  clicks a line or a find result at once got the same jump.
- **Fix:** the grace applies only while the view still follows (`st.win.following`); D176's case (the browser's own
  scroll for a size change while following) is unchanged. After it: the filtered copy passed 4 of 4 select runs and
  the whole run; areas values (B-LATENCY with tiles, the follow through the strip) and terminal pass.

| D215 | **The terminal's hit test takes the text's edge from a drawn row:** between a resize and the next frame (or before a moved model is drawn) the line is looked up among the drawn rows, else any drawn row's text edge serves, never the layer's edge left of the time column | Chosen 2026-12-09 (fix1) | Right-click within a frame of the values strip appearing selected the line's last word (`C`); after: the value |
| D216 | **D176's follow-through-a-resize grace only keeps a view that still follows:** a view paused within 300 ms of a size change (a jump, a click, a find) stays where it was put | Chosen 2026-12-09 (fix1) | The filter bar opening and a jump right after it took the view back to the end; after: the filtered copy 4 of 4 |

Both changes are in `components/Serial/terminalView.ts` (`hit`, `onScroll`), now 39.8 kB of the 40 kB budget: its
next change needs a split (e.g. the event handlers into a part of their own).

## Whole-harness baseline (2026-12-09, worktree at 71e1cf8b plus D215–D216 and S5e2's work in progress)

- `npm run verify`: passes (1017 tests pass, 3 skipped, 0 fail; check:repo; static export of 69 routes). Run after
  D215, before D216.
- `npm run check`: **148 rows, 148 PASS** in 390 s (bench 20, devices 11, engine 11, logger 15, page 13, ports 21,
  s4c 10, storage 4, worker 43).
- `npm run ui` (all areas, final run with both fixes): **149 rows, 146 PASS, 3 FAIL, 0 SKIP** in 487 s.

| Area | Rows | PASS | FAIL | Notes |
| --- | --- | --- | --- | --- |
| start | 9 | 9 | 0 | |
| connect | 15 | 15 | 0 | |
| terminal | 13 | 13 | 0 | |
| send | 16 | 16 | 0 | |
| find | 12 | 12 | 0 | |
| rules | 7 | 7 | 0 | |
| select | 15 | 14 | 1 | `a "N lines hidden" bar opens those lines in place` FAIL `"9 lines hidden" above 137117: not opened` |
| loggers | 15 | 15 | 0 | |
| values | 14 | 14 | 0 | B-LATENCY with four tiles failed in the first whole run (p95 24.3 ms, the hose alone 24.9 ms: load); alone p95 18.1 ms PASS, and PASS in the final run |
| logs | 13 | 13 | 0 | |
| folder | 6 | 6 | 0 | |
| recover (S5e2, in progress) | 3 | 2 | 1 | `area ran to the end` FAIL `page.click: Timeout 30000ms exceeded … serial-recover-row[data-key="s-…/j000001"] [data-testid=serial-recover-download]` |
| session (S5e2's 7 + the site's 4) | 11 | 10 | 1 | `the review's contrast in Light, Dark and High Contrast (≥ 4.5) and at 390 px` FAIL `6.29, 2.98, 1.27 (worst light: "Open"; dark: "Open"; hc: "Open")` |

**Left open:** the hidden-lines bar row fails intermittently (2 of 8 select runs this step; it runs last in the area,
so the filtered copy's failures hid it before D216). Not traced: the bar is found between the layer's top + 40 and
+ 300 px and clicked, and its nine lines are not in sight within 2 s. The recover and session failures are S5e2's
half-written areas.
