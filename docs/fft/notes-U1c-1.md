# Notes from step U1c-1: studio shell and shared tokens

**Done**: the plotter's `--pl-*` tokens moved to `styles/StudioTokens.module.css` (`.studioRoot`, every name and value
kept; `PlotterTokens.module.css` is a `composes` shim because the plotter's page and the INL & DNL analyser import it);
every FFT style module converted to the tokens and held to the token check; the FFT studio shell (`FftShell.tsx`) on
the plotter's layout code; the plot fills the stage (P10); the received note on the status line (P24). U1c is split
into U1c-1 (this), U1c-2 (panels and dock) and U1c-3 (merged workspaces): [milestones.md](milestones.md).

## 1. Regions, test ids, layout

- `fft-shell` (FftShell.tsx) keeps every analysis `data-*` FftTool had (`data-active`, `data-n`, `data-analysing`, …),
  plus `data-mode` (wide ≥ 1280, medium 1024–1279: Results overlays the plot when opened and starts closed, narrow
  768–1023: both overlay, phone < 768: the regions stack and the page scrolls; U5 makes the phone layout),
  `data-workspace`, `data-left-open`, `data-right-open`, `data-dock-open`, `data-dragging` during a splitter drag.
- Title bar `fft-title-bar` (FftTitleBar.tsx; the site's ToolHeader is gone from this page, as on the plotter's): the
  workspace tabs stay `role=tab` with the same names, so the harness's tab clicks are unchanged.
- Toolbar row `fft-toolbar-row`: `fft-toggle-left`, PlotStage's tabs and plot choices and the figure exports (through
  portals into hosts the shell owns), `fft-undo`/`fft-redo` (moved from the plot toolbar), `fft-toggle-right`. At
  1440 px it takes two rows (72 px): the plot choices and the five export buttons do not fit one; U4 (one home per
  control) and E1 (one Export) make it one row.
- `fft-left-pane` (DataPanel, SetupPanel as they were) | `fft-splitter-left` | `fft-stage` (PlotSlot) |
  `fft-splitter-right` | `fft-right-pane` (PlotStage's headline tiles in two columns on top, then ResultsAndChecks).
- Dock `fft-dock` (`fft-splitter-dock` above it when open): the Harmonics and Spurs tables, moved out of
  ResultsAndChecks by a portal (`tablesHost`), side by side where there is room. Closed it takes no row; the toggle
  `fft-toggle-dock` is at the right end of the status line.
- Status line `fft-status-line`: `fft-status-hint` (PlotStage's `fft-readout` through a portal: the hint, or x and y
  while hovering), `fft-status-wait` (the oldest wait in words after 150 ms; the floating pill `fft-wait` stays, now
  above the status line), `fft-received` (P24: the whole sentence in its tooltip), `fft-status-summary`
  (`analysisSummary` in lib/fft/layout.ts: "DFT · N 65 536 · Rectangular · coherent M = 4099"), `fft-save-state`
  (`data-state` pending/saved/failed from the autosave's new `onState`, through a `Signal` so the page does not
  re-render).
- Notes (session, link, not kept, storage full, worker lost) sit in a row under the title bar.
- Layout: `ys.fft.layout.v1` through the plotter's `parseLayout` with `FFT_SHELL` (lib/fft/layout.ts): Data & Setup
  240–440 px (first 288), Results 240–480 (first 300), dock 12–50 % (first 30 %, closed), both panels open on a first
  visit; each field checked on its own. Closed panels take 0 px (their toggles are in the toolbar row, no rails).
- Shared code: `lib/plotter/shellLayout.ts` has `ShellSpec`/`PLOTTER_SHELL` and takes a spec or limits as a last,
  defaulted argument; `useShellLayout(panels, spec = PLOTTER_SHELL)` takes the panels' open state as `ShellPanels`. The
  plotter passes nothing new, so its behaviour is unchanged (its `npm run check` and `shell`/`shellnb` areas pass).

## 2. The plot

PlotStage with `hosts` fills the stage: `.stageCard` (flex column), `.canvasFill` (flex 1, at least 200 px), the canvas
laid absolutely over its box at 100 % × 100 %. A ResizeObserver reads the box's client size and applies it in the next
frame, or 120 ms after the last change while the shell has `data-dragging`, so a drag stretches the last picture and
never asks the worker for a series per pixel (checked: the backing store does not change during a 16-step drag). The
Window tab's figure strip stays under the canvas in the stage. Without `hosts` PlotStage is as before.

## 3. Plot share and what U1c-2 must do for 60 %

At 1440×900 the stage is 900 − 36 (title) − 72 (two toolbar rows) − 24 (status) = 768 px tall; the canvas 822×732 =
46.4 % with both panels open (288 + 300 px), 1410×732 = 79.6 % with both closed (was 39 %). 60 % of 1440×900 is 777 600
px²: with a one-row toolbar (stage about 800 px, canvas about 785 px tall) the canvas must be about 990 px wide, so
Data & Setup, Results and the two splitters together may take only about 450–470 px. That needs U1c-2's narrow
sections with label-left fields and the Results list (for example 240 + 220), and U4's single toolbar row. The
`shell` area's "≥ 60 % with both panels open" row is XFAIL [P10] until then.

## 4. Tokens and styles

- `styles/StudioTokens.module.css` is the one file with raw colours or `--ds-*`; `check-tokens.mjs` (in `check:repo`
  and the plotter's `npm run check`) checks `Plotter*`, `Inl*` and `Fft*` style modules. One token added:
  `--pl-scrim-faint` (Coherent setup's backdrop, `rgba(0, 0, 0, 0.16)` as before).
- All FFT styles are converted (`Fft.module.css`, `FftCoherent.module.css`, `FftWindow.module.css`, the new
  `FftShell.module.css`); mapping: border → `--pl-line`, ink-muted → `--pl-ink-3`, surface/surface-solid →
  `--pl-panel`, surface-elevated → `--pl-panel-raised`, shadow-elev → `--pl-shadow-dialog`/`-pop`, white on accent →
  `--pl-on-accent`. The panels' inner look is unchanged otherwise; their restyle (`--pl-ctrl-h`, label-left fields) is
  U1c-2's. The plot itself still draws the matplotlib look (High Contrast still white: P11, U2a).

## 5. Checks

- `npm run ui` whole: PASS 78, FAIL 0, XFAIL 3 (P8, P11, P10). New area `shell`: 16 checks. The `window` area's
  Norwegian check reads the toolbar row with the stage, where the plot's choices now are.
- `npm run check`: PASS 312, FAIL 0, XFAIL 1. `npm test` and `npm run verify` pass (unit tests for `lib/fft/layout.ts`
  and the autosave's `onState`).
- Plotter, with its own packages (installed by the coordinator): `npm run check` 257 PASS, 0 FAIL (after `npm run
  real`, which made the real TDMS fixture its one FAIL needed), the token check among them; `npm run ui` areas `shell`,
  `shellnb`, `status`, `a11y`, `sendfft`, `realfiles` 64 PASS, 0 FAIL. The plotter's session check now accepts the FFT
  tool's own keys (`ys.fft.*`, IndexedDB `ys-fft`), which Send to FFT's new tab leaves since U1b.
- `npm run perf -- --budget=B-SETTING,B-HOVER`: B-SETTING median 222 ms over 9 runs, bimodal in the worker as in
  U1b (128–141 or 202–210 ms); the page's share 16–23 ms (11–17 in U1b, with a 1.2× larger canvas). B-HOVER p95 2.0 ms.
- `npm run shots` (step U1c-1): 130 shots; Light, Dark, High Contrast at 1440, 1024 and 390 look right at a glance.

## 6. For U1c-2 and U1c-3

- Make the Data & Setup sections and the Results list narrow enough for § 3, and give the toolbar row one row (the
  plot choices' home is U4's; the exports become one Export button in E1).
- The dock is a single region; U1c-2 gives it tabs (Harmonics, Spurs, Window figures, Cursors later) and U1c-3 puts
  Compare there (P45). `ResultsAndChecks`'s `tablesHost` and PlotStage's `hosts` are the seams to cut along when
  FftTool and those two are split into the store's consumers (P48).
- Compare, Examples and Theory are still pages under the title bar (`FftShellProps.page`); U1c-3 merges them (D22).
- The phone layout is a plain stack (plot first, then the panels, the dock and a sticky status line); U5 makes it the
  plotter's sheets.
