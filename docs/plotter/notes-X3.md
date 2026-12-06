# Notes X3: keys, wheel, palette, inline editing

## X3a: the key map from one table, Space-pan, the wheel, the site palette

Run: Claude (Opus), on `plotter`, 2026-12-06, the workstation HOLO (Ryzen 9 7950X, Windows 11, Edge 158). X3 is split by
the coordinator: X3a (this) the keys, the wheel and the palette; X3b inline editing on the canvas. Where the code is:
[modules-page-keys.md](modules-page-keys.md).

### B-START: why one run in three waited for the card

X1 measured B-START at 622 ms median, but about one run in three took ~1.2 s, the wait being "card shown". Traced with
an init script (worker messages, long tasks, a MutationObserver and a per-frame check of the card's box):

- **The measurement:** the card was in the page at ~500 ms in the slow runs, but Playwright's `locator.waitFor` polls
  with a growing back-off (0, 20, 50, 100, 100, then every 500 ms), so a card that appears after about 300 ms is seen
  only at the next look, 970–1190 ms. Most of the 600 ms was the harness. `perf.mjs` now waits with
  `waitForFunction(..., { polling: 'raf' })` on the card's box.
- **The page:** in those runs the data core's `store.restore` took ~250 ms instead of ~25 ms (opening IndexedDB in a
  new browser profile), and the start screen waited for the restore. Now (`usePlotterSession.ts`, `startReady`) it
  waits only when a session may exist: a `localStorage` hint `ys.plotter.session` ('1' after a save with data, '0' after
  a save without or a restore that found nothing) shows the start screen at once on '0', after at most 200 ms when the
  hint is missing (a first visit), and after the restore on '1' (as before). A restore that finds a session still
  replaces the start screen (and is left out if the visitor already opened something, F53).
- **After (10 runs):** drawn median 665 ms, worst 836 ms (card shown median 402 ms); before, the same 10-run check
  gave median 700 ms with three runs at 1.1 s. Budget 1.5 s.

### Keys as built (ux.md §3, D28, F29)

- One table (`lib/plotter/keys.ts`) drives tooltips, the shortcut sheet, the status line's tool hint, the site
  palette's Plotter group and the **one** key handler (`usePlotKeys.ts`); every other plotter key handler is gone
  (the stage's capture handler, the session's undo/redo/zoom-history handler and the pointer hook's Escape listener).
  What stays outside the table's handler, and is listed in the table as `match: false`: the focused plot's Tab, Enter
  and arrows (U6a), the paste event (Ctrl+V), the site's Ctrl+K, Space (held), the mouse gestures.
- The map is ux.md §3's: letters pick tools whatever the pointer does (`V H Z M T A X`, `1`–`7` aliases); Shift+V,
  Shift+H and Shift+M place a vertical cursor, horizontal cursor or marker at the pointer, at the plot's centre when the
  pointer is outside it (the tool stays); `B`/`Shift+B` zoom back/forward (Alt+arrows and Alt+brackets are gone); `+`
  and `-` zoom X around the centre from anywhere (before, only on the focused plot); Ctrl+O opens files, Ctrl+S saves
  the workspace, Ctrl+E opens the export dialog (new); Delete/Backspace need a selection; Esc cancels a running drag
  first (restored from pointer-down), else clears the selection and returns to Cursors.
- **Space held** pans with any tool: the tool becomes Pan and the pointer `grab` at once, the drag pans (`grabbing`
  from the pan gesture), and the tool comes back on release or when the window loses focus. Space keeps its own
  meaning on buttons, links, inputs, selects, menu items, options, tabs and sliders, and in every text field.

### The wheel as built (ux.md §2, D38, R7)

- A plain wheel over the plot or an axis changes nothing; the status line says "Ctrl+wheel to zoom, Shift+wheel to
  pan" for 2 s, once per gesture; the page scrolls as usual (the plot does not cancel it). Over panels and the toolbar
  nothing changed.
- Ctrl+wheel (and a touchpad pinch) zooms X around the pointer over the plot, and the axis under it over an axis;
  Ctrl+Shift+wheel zooms Y; Shift+wheel pans X (over a Y axis, that axis); Alt+wheel pans Y. With a modifier the
  listener always cancels the event, so the browser's page zoom and history do not fire. The zoom step is
  `exp(0.0016 · delta)` (one mouse notch ≈ ×1.17, a pinch's small steps add up smoothly; events before the next frame
  build on the limits already asked for).

### The palette (F21, D27)

- The plotter's own palette (`CommandPalette.tsx`, its lazy chunk, its open state, `buildStudioCommands` and its
  English-only labels, the string `plotter.studio.commandPalette`) is removed. Ctrl+K, the title bar's palette button,
  the toolbar's More › Command palette and the phone bar's item open the site palette.
- Pages add commands with `usePageCommands(get)` (`lib/ui/commandPalette.tsx`); the site palette lists the page's
  group first. The plotter's group (`usePlotterCommands.ts`, "Plotter"): every key-table command of the tools, view,
  cursors, edit and file groups with its keys (29), then Y1/Y2 cursors, the data table, the mini-FFT, the plot types,
  the plot themes and the examples, 53 in all, in English and Norwegian. Running one goes through the same registered
  action as its key.

### Checked

| Check | Result |
|---|---|
| `ui-keys.mjs`, areas `keys` and `keysnb` (Edge, worker) | 53 + 2 PASS: every key outside and over the plot, Space-drag, the wheel rules, Ctrl+K in both languages |
| the same in WebKit | 52 + 2 PASS, 1 SKIP (copy PNG: no clipboard permission, P3d) |
| `wheel.test.ts`, `keys.test.ts` | the wheel rules and range arithmetic; the new map (V/H/M tools, Shift+V/H/M, B, +/−, Ctrl+O/S/E, brackets by code, Ctrl+K and Space not matched) |
| `npm run perf --only B-JS,B-START,B-PAN,B-HOVER,B-LONG` | all PASS: B-JS 257.0 kB gzip (+1.0: the handler, wheel rules, palette group and strings; the plotter palette's chunk is gone), B-START 567 ms (3 runs), B-PAN p95 3.1 ms, B-HOVER p95 1.4 ms, B-LONG no long task |

Areas changed for the new keys: `a11y` (the More menu's palette is the site dialog `[data-testid=site-command-palette][open]`;
a marker by Shift+M), `undo` (Shift+M; B and Shift+B for zoom history), `lazy` (the palette is no longer a plotter
chunk), `status`/`statusnb` (the Cursor tool's hint now names `V / 1`, Space and Alt+Wheel), `perf.mjs` (B-START's per-frame wait; Shift+M in B-LONG).

Full `npm run ui` in Edge (worker): 360 PASS, 1 XFAIL, 6 NOTE, and the 2 `status` FAILs on the old hint, fixed and rerun (8 + 5 PASS); no XPASS. Harness `npm run check`: 159 PASS, 7 SKIP, 14 NOTE (the first run had the F55 reader-slice flake on the RTB file, 16.0 ms; the rerun passed). `npm run verify` passes.

### For X3b

- Inline editing on the canvas (text boxes, arrow labels, marker labels; one undo entry each). Typing must not reach
  the key handler: the inline editor is a text field, which `usePlotKeys` already leaves alone; Escape in it should
  cancel the edit (it is a text field, so the handler does not see it).
- `setInlineEdit` of the stage is still the axis/title editor; X3b's editor can register no keys of its own.
