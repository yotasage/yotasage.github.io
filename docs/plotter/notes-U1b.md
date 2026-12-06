# U1b notes: the studio shell

Run: Claude (Claude Code, Opus), on the workstation (Windows 11), 2026-12-06; branch `plotter`. Started from
`e7fabf8` (U1a). Browsers: Edge 158 headless (worker host), WebKit (Playwright's, local host) for the shell areas.

## The shell (design.md §3)

- **Frame:** `PlotterShell.tsx` fills `100dvh` (safe-area insets as padding; `100vh` fallback) with no scrolling
  of its own; the site footer follows in the page (at 1440×900 it starts at y = 900). Rows: the title bar (36 px),
  the toolbar row (today's two-row toolbar, 87 px; U3 makes it one row of 40), the body (`<main id="main-content">`:
  Data & Layers | stage | Inspector, then the dock), the status line (24 px).
- **Title bar** (`PlotterTitleBar.tsx`) replaces `ToolHeader` on this page only (no other tool changed): skip link,
  home link, "Plotter" (`h1`), the workspace name (the figure title), the Workbench/Examples/Guide tabs (still
  `role=tab`), theme (Light/Dark/HC), EN/NB, the command palette and settings buttons with the site's
  `data-*-trigger` attributes; share stays in the footer; the wide-view toggle is gone (the shell is always full
  width; Examples and Guide use the normal page width). Examples and Guide sit under the same title bar.
- **Panels:** left 240–360 px, right 280–400 px, kept in `localStorage` `ys.plotter.layout.v1`
  (`lib/plotter/shellLayout.ts`: each field validated on its own, a bad one takes its default; unit tests). A first
  visit: Data & Layers open at 248 px, **the Inspector closed** (it opens by itself on a canvas selection, as
  before, and from its rail or the toolbar button), the dock closed. Collapsed panels keep their rails (38 px).
- **Splitters:** 6 px hit area with a 1 px line (accent on hover and focus), `role=separator`, `aria-orientation`,
  `aria-valuenow` (px; the dock in %), `aria-expanded`, `aria-controls`; arrows 16 px (Shift 64), Home/End to the
  limits, Enter or double-click collapses and restores. A drag sets the CSS variable on the shell element only
  (no React render while the pointer moves); the canvas follows through its ResizeObserver, and the harness checks
  that the backing store matches the new box at the device ratio after the gesture (a crisp frame, not a stretched
  one). The canvas floor went from 280×300 to 160×120 px so a tall dock cannot push it out of its box.
- **Dock:** the Analysis panel, full width under the panels. Closed it is its own tab strip (36 px), and a tab
  opens it (so every control is one click away and the harness's `Figure & code` clicks work unchanged); open it
  takes 12–50 % of the body (default 30 %); a chevron button and the splitter close it.
- **Status line:** the hint strip that was under the minimap and the readout bar's mouse hint (F24's two strips now
  share one line; U3 decides its content), and the Undo/Redo status (`plotter-undo-status`).
- **Breakpoints** (`data-mode`): ≥ 1280 `wide`, all beside the canvas; 1024–1279 `medium`, the Inspector overlays
  the canvas when opened (starts closed); 768–1023 `narrow`, both side panels overlay (start closed); < 768 `phone`,
  the regions stack in the page as before U1b (U5's phone layout). Narrowing the window into an overlay mode closes
  the panel that would cover the canvas. Grid columns are fixed per region, so a hidden panel never moves the stage.
- **Fullscreen** (`F`, the toolbar button): the shell is fixed over the page; the title bar, side panels and dock are
  hidden, the toolbar, canvas and status line stay; `Esc` returns (PlotCanvasStage's keys, unchanged).
- **Selecting an item does not resize the canvas.** With a fixed canvas height (before U1b) the inline bar of a
  selected marker, text box or span grew the stage card; in the shell the canvas flexes, so the bar's appearance
  shrank it by 46 px and moved a marker placed at the pointer away from it (the first full `npm run ui` failed the
  marker and annotation drags of the `undo` area). The bar now floats over the readout and limits bars (stacked in
  flow below 768 px). Also, a change of the stage's size during a pointer gesture on the canvas now waits for the
  pointer's release (`PlotCanvasStage`'s ResizeObserver), so a gesture keeps the frame it started on.
- Tokens only (`check-tokens.mjs` covers `PlotterShell.module.css`); every transition and the overlay fade are 0
  under `prefers-reduced-motion`.

## Measurements

The canvas (`[data-testid=plotter-canvas]`) at 1440×900 on a first visit: **1076×555 px = 46.1 % of the window**
(S0: 714×520 = 28.6 %, page 1719 px tall). The milestone's 60 % is not reachable in U1b: with the Inspector open it
cannot be reached at all (1440 − 248 − 300 leaves at most 892 px for an 800 px high body: 55 %), and with it closed
the rows above and below the canvas take 345 px: title bar 36, toolbar 87, minimap 46 with gaps, readout bar 38,
limits bar 38, dock strip 36, status line 24, stage padding. U3's one-row toolbar (−47), the readout in the status
line and the limits in the Inspector (U2/U3, −76) and the minimap at design.md's 28 px (−18) give about 1076×696 =
58 %; with the dock strip folded into the status line about 61 %. Recorded as XFAIL F25 in `ui-shell.mjs`; F25 now
points at U3.

At 1280×800 the canvas is 916×455, at 1100×800 736×431, at 1024×768 660×367, at 900×800 746×367, at 390 px
356×437 (stacked).

| Budget | Result | Verdict |
|---|---|---|
| B-JS | 240.1 kB gzip (774.6 kB raw, 16 scripts); U1a 238.9 kB, +1.2 kB (the title bar, shell and layout hook) | PASS |
| B-START | drawn 558 ms (FCP 492 ms) | PASS |
| B-PAN | work p95 3.1 ms, p99 3.4 ms (gen-10M-4ch) | PASS |
| B-HOVER | work p95 1.9 ms, p99 2.8 ms | PASS |
| B-LONG | 0 long tasks | PASS |

(`npm run perf -- --only B-JS,B-START,B-PAN,B-HOVER,B-LONG`, medians of 3 runs.)

## Checks

- New ui areas `shell` and `shellnb` (`ui-shell.mjs`, listed in modules-harness.md).
- Existing checks: `openArea` now stores a layout with the Inspector open before the page loads (`INSPECTOR_OPEN`),
  because every area before U1b was written for an open Inspector; the shell areas start with none. `shots.mjs`:
  `analysis` is the real dock now, new states `inspector` and `fullscreen` (11 states, 99 shots), `stacked` opens
  the Inspector first. No other check changed.
- `npm run ui` (Edge 158, worker): **194 PASS, 0 FAIL, 2 XFAIL (F44, F25), 0 XPASS, 9 NOTE** (U1a: 172 PASS, 1 XFAIL).
- `PLOTTER_BROWSER=webkit UI_ONLY=shell,shellnb npm run ui` (WebKit 27.2, local host): 26 PASS, 0 FAIL, 1 XFAIL (F25:
  44.5 % there, the fonts measure a little taller), 0 XPASS. The splitter check waits for the canvas to follow (a
  frame later in WebKit).
- Harness `npm run check` (machine quiet): 159 PASS, 0 FAIL, 7 SKIP, 14 NOTE (a first run during the build had one
  worker slice at 10.97 ms over its 10 ms limit; nothing of the core changed).
- Site `npm run verify`: typecheck, 407 unit tests (5 new in `lib/plotter/shellLayout.test.ts`), `check:repo` 9 of 9
  and the static export pass. B-JS once more after the last change: 240.1 kB.

## Screenshots

`npm run shots U1b`: 99 of 99 and 6 full pages. Looked at downscaled: analysis 1440 dark (dock open, toolbar,
status line), inspector 1024 light (the Inspector over the canvas with its shadow), fullscreen 1440 HC, stacked 1440
light (three lanes with the Inspector beside), example 390 dark full page (stacked as before, the dock strip and the
footer below). The first try at 390 px put the dock strip over the Inspector (the body still flexed); fixed by
letting the rows size to their content below 768 px.

## For U2 and U3

- **U2:** the left panel's "Inspector" tab and the right Inspector still both exist; the right one lives in
  `#plotter-right-pane` (280–400 px, overlay below 1280). The limits bar under the canvas wants a home in the
  Inspector (Axes). The Inspector starts closed on a first visit; if U2 makes it always contextual, keep it closed
  until a selection, or the canvas share drops by about 300 px of width.
- **U3:** the toolbar row (`plotter-toolbar-row`) holds `PlotStageToolbar` as it was (two rows, 87 px; the row's
  own padding and line are the shell's); one row of `--pl-toolbar-h` gives back 47 px. The status line
  (`PlotterStatusRegion`) holds the hints today; the readout bar's cursor values and point count are the "cursor
  deltas · points shown" of design.md §3 and give back 38 px when they move there. The left and right drawer buttons
  of the toolbar duplicate the rails and splitters (design.md §5).
- The minimap is still 46 px (the core draws it at least 36 px high); design.md §3 says 28.
- The phone layout below 768 px is today's stack with the new title bar wrapping to two rows (U5).
