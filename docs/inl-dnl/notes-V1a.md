# V1a Studio regions (page): notes

Step V1a of phase 5 ([milestones-2.md](milestones-2.md)), on D27–D30 and [notes-V0.md](notes-V0.md) §1 and §7.

## What moved

- **Logs & Setup** (left, `inl-left`, the old Logs pane): the Logs panel, then the Inspector (`inl-inspector` kept)
  in one scrolling column (`.column` in InlShell.module.css), each panel's head sticky at the top of its part. The
  Inspector's "Change in Logs" now scrolls the same column to the clock chip.
- **Results rail** (right, `inl-results`, the old Inspector pane): a panel "Results" holding today's `ResultTiles`
  (`inl-summary`, `inl-summary-pair`/`-log`, rows `data-k`) as they were, then the ADC tiles and notes as `AdcTiles`
  (`inl-adc-rail` with `inl-adc-tiles` and `inl-adc-notes`, split out of AdcBox).
- **Stage**: one chart filling it. ResultCharts (`inl-charts`, `data-fill`) has today's tabs with **Sweep**
  (`inl-chart-tab-sweep`) first; the overview moved into the panel `inl-sweep` below the tabs, all `inl-ov-*` ids
  kept. While Sweep shows, the chart strip keeps only its tabs and the chart body is kept mounted out of sight (its
  size observer and the figure slot survive); the Overview is likewise kept mounted while a chart shows, so its
  zoom, mode and whole-span columns stay. With no DAC source AdcBox carries the Sweep tab and fills the stage.
- **Which tab opens** (D30): INL. Sweep shows while no chart exists yet (before the first result), is kept as
  `chart: 'sweep'` in `inl.view.v1` when chosen, and is opened by a warning chip's zoom, the flagged-readings chip and
  the dock's "Show in overview". The switch to Sweep on accepting a pair is V2b's (it needs the A − B lane).
- **Minimap** (D29): while the view is under 98 % of the span, a 28 px canvas `inl-ov-minimap` under the overview's
  canvas draws each lane's whole-span envelope (the columns the overview already holds) and the view's window, aligned
  with the plot's x range; a press or drag centres the view there.
- **Fullscreen**: `inl-ov-fullscreen` and **F** (outside a field, with logs open; listed in the key map) toggle the
  stage's fullscreen for every chart: the side panels, the dock and the note go, the chart stays. Escape leaves.
- **Layout** (D28): `inl.layout.v2`; first visit 280/280 at ≥ 1440 px, 260/260 below; limits left 240–420, rail
  240–400; v1's left width, open flags and dock height carry over (not its right width, the Inspector's). Medium
  (1024–1279) keeps the rail in the grid and overlays Logs & Setup; narrow overlays both; phone sheets as before, the
  left sheet now "Logs & setup", the right one "Results".
- The overview's export figure is kept at the print size while the Sweep tab is hidden, so the Export menu always
  offers it.

## Measured (area `studio`, the owner's A0/B0 paired, first visit, status note open)

| Screen | Stage | Chart canvas | Plot share | Tabs bar | Rail (pair's INL tile bottom) |
|---|---|---|---|---|---|
| 1440×900 | 868 × 759 | 868 × 668 | 44.7 % | 91 px (one tab row) | 280 × 759 (572 px) |
| 1280×800 | 748 × 659 | 748 × 536 | 39.2 % | 123 px (two tab rows) | 260 × 659 (572 px) |

D28 planned 872 × 767 (51.6 %) and 752 × 667 (49.0 %) with a 32 px tab strip. The gap is today's chart bar: the tabs
(with the offered extras), the source choice, the check boxes and the note under them take 91 px at 1440 and 123 px
at 1280, where the tab row wraps. V1b's strip (primary tabs, More ▾, Show ▾, the source in the toolbar) gives that
height back. The status note row (40 px) is in both measurements. Neither the page nor the stage scrolls, and the
rail's `dnl` and `inl` tiles sit at 440–572 px of the screen, inside the rail without scrolling.

## Checks

- Area `studio` (new, ui-studio.mjs): every "done when" item above at both sizes, every Inspector section in the left
  column, Sweep, minimap, F and Escape, medium mode.
- Areas shell, overview, settings, tables, memory, and also adc and a11y: pass; `npm run check` and `npm run verify`
  pass. Selectors moved: `waitOverview` opens the Sweep tab first (`showSweep`, exported from ui-overview.mjs, also
  used by area tables at its start); areas settings, a11y and a11y-keys open the Inspector with
  `inl-sheet-left`/`inl-toggle-left`; area adc reads the tiles and notes from the rail; a11y's theme repaint check reads
  the shown canvases on the chart tab and then on the Sweep tab (a hidden canvas repaints when shown); a11y-keys' "`?`
  in a field" opens the Sweep tab and skips fields in closed Inspector sections (now earlier in the page's order).

## For V1b–V1d

- **V1b**: the tab strip replaces ResultCharts' bar; keep `sweep` ({on, tab, onLeave}) or lift the kind into InlTool
  (the Sweep pref and the chart kind share `viewPrefs().chart`). The mixed case (ADC and DAC logs) still stacks
  AdcBox above ResultCharts, so the stage scrolls there; ADC charts as tabs end that. `inl-adc-log` is still in AdcBox.
- **V1c**: the rail is a `ps.panel` in InlTool with `ResultTiles` and `AdcTiles`; the hints are still in the dock's
  Notes. ResultTiles is in a 280 px column: one tile per row (the grid's 150 px minimum).
- **V1d**: the phone sheets still use `head()`; the rail hides its own panel head on phone. The Logs part does not fold
  yet (BL415); no range chip on the status line (BL416).
