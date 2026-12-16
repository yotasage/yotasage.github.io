# U2b-2: the hover outside React, Zoom to tone and band, the legend (closes U2b)

milestones.md U2b-2 (P13's rest, P14, P15, P49, E28, R5).

## What the page does

- **Hover outside React** (P14): `components/Fft/usePlotHover.ts` listens on the canvas itself (`mousemove`,
  `mouseout`; touch pointers for the tap) and writes the crosshair, the point's marker and the two axis badges into an
  overlay of plain elements (`fft-hover`) and the readout on the status line, by direct DOM writes. A pointer move sets
  no React state: 40 moves make no React commit (a test-only `window.__fft.commits` counter in PlotStage, PlotLegend
  and FftTool, `components/Fft/commitCount.ts`). The hover hides while a gesture moves the view and reads again where
  the pointer is once the new scene is drawn.
- **Peak snap** (E28): on the spectrum the hover reads the highest bin, in the shown unit, among the pixel columns
  within 3 px of the pointer (`lib/fft/plot/hover.ts`). Each column's highest bin is scanned once per scene and kept
  (a WeakMap on the scene), so a move costs at most seven columns' first scans, then seven look-ups. On the 2^20-point
  DFT of the coherent tone (524,288 bins, about 590 a pixel) the pointer anywhere within ±3 px reads the tone's peak
  bin. **Alt** held reads the bin under the pointer (no snap); the readout ends with "peak bin (hold Alt for the bin
  under the pointer)" or "bin under the pointer (Alt)", and the marker is a dot or a ring. Alt over the plot is
  prevented, so the browser's menu does not take the focus. Other views read the nearest sample, as before.
- **Badges**: the frequency on the X axis under the point and the level on the trace's Y axis in its colour, in the
  plotter's look (`BADGE_H`, `BADGE_FONT`, `inkOn`, `spreadAlong` from `lib/plotter/render/badges.ts`); levels in dB
  with two decimals, the frequency with five significant figures. The plotter's `layoutBadges` was not used: it
  skips spectrum lanes and formats dB through SI prefixes.
- **Zoom to tone** (T): X f0 ± 32 bins, Y home; **Zoom to band** (Shift+T, and the band icon): X the analysis band,
  Y home, Fit when no band is set. Both are icon buttons in the toolbar's zoom group, shown on the views with a
  frequency axis (Spectrum, Integrated noise), and one zoom-history entry each (`toneLimits`, `bandLimits` in `lib/fft/plot/view.ts`). ux.md §8 names only T;
  Shift+T for the band is this step's choice, which X2's key table may revise.
- **Tap readout** (P13): one finger, still (≤ 10 px) and short (≤ 600 ms) with no gesture running shows the snapped
  readout and badges until the next tap; a tap elsewhere on the plot moves it, a tap off the plot takes it away. Mouse
  events within 800 ms of a touch are the browser's own and left out. `touch-action: none` stays (U2b-1).
- **Toolbar width**: the view bar's icon buttons are 24 px wide (26 before; the WCAG 2.2 target size), so with Tone
  and Band the toolbar stays one row at 1280 px in English and Norwegian (`ui` area `dock`).
- **The split** (P49): PlotStage.tsx 18.6 → 10.3 kB; `usePlotScene` 3.6, `usePlotSize` 1.4, `usePlotHover` 9.6,
  `usePlotView` 16.2 → 10.9, `usePlotPointer` 6.8, `usePlotKeys` 2.5, `PlotLegend` 8.1, `PlotExports` 2.8,
  `PlotViewBar` 3.0, `plotStageTypes` 2.6.

## Decision: the legend's rule

The page draws the legend itself (`PlotLegend.tsx`, a list over the canvas; the figure's own legend is off on the page
and kept in the exports, which draw only the shown series). It shows when the view has more than one series, or when
any series is hidden (so the way back is always there). Its place is an offset from its corner (the plot's upper
right) per tab, in the store's view beside the limits (`view.legend`, outside undo, autosaved), kept inside the plot;
the grip drags it, arrow keys move it, a double click on the grip puts it back.

Each series' visibility has **one home**, and the legend is a second door to it, never a second state:

- a **Compare overlay** hides through `datasets.compareIds`, the same state as the Compare dock's show/hide (one undo
  entry, as there);
- **Window at f0** through the Show menu's toggle (`plot.windowAtF0`, undoable);
- **every other series** (the analysed spectrum, the Time tab's signal and common mode, Integrated noise's density
  and sum, the Window tab's curves) through the view's `hidden` list (`view.hidden`, outside undo like the view,
  autosaved). These have no other home.

A hidden series is listed dimmed (45 % and struck through) with `aria-pressed=false`; a click shows it again. A series
hidden through another home stays listed dimmed while the page is open (a memory of the legend, not a state), so the
same click brings it back; after a reload its home (the Compare dock, the Show menu) is the way back. The floors are
labelled on the plot, not in the legend; their Show-menu toggles stay their only home.

## Checks

- `npm run verify` passes (unit tests 933: the legend offset and hidden series in the store, the session's checks of
  both, `toneLimits` and `bandLimits`, the hover on a 2^18-sample tone: the peak bin from ±3 px, Alt's neighbour, the
  badges, a hidden series not read).
- `scripts/harness/fft`: `npm run check` 434 PASS, 0 FAIL, 1 XFAIL (E2). `npm run ui` whole: 171 PASS, 0 FAIL, 11
  XFAIL (159 and 11 before), with the new area `hover` (12 checks) and `scene`'s readout check now expecting the snap
  mode after the level; `dock`'s one-row toolbar at 1280 px holds with Tone and Band.
- `npm run perf -- --budget=B-HOVER,B-PAN,B-SETTING --runs=9`: all PASS. B-HOVER median 1.5–1.8 ms between runs of
  the command (p95 of the runs 1.6–3.6, one busy run); an A/B at the same hour, B-HOVER alone with 9 runs, gave 1.5 ms
  median (p95 1.6) both with this step and with it stashed (64747fae): the hover now also lays out and writes two
  badges at the same cost. The parts are on their own layers (`will-change: transform`); without that the first run
  gave 1.7 ms. B-PAN median 1.8 ms (p95 2.5). B-SETTING median 197–202 ms, the page's share 11.8–12.5 ms (14.2 in
  U2b-1; one earlier run at 262 ms was the worker's 245 ms with the machine busy, the page's 16.8 ms).
- Shots (UI_SHOTS, 1000 px wide): a hover on the 1 M tone with its badges in Light (`fft-U2b-2-hover-light.png`) and on
  the example in High Contrast (`fft-U2b-2-hover-hc.png`), looked at.

## For later

- U3: cursors A and B can reuse the badge layout (`hoverBadges`) and the column index (`peakBinNear`) for peak search.
- X2: the keys table takes T, Shift+T and Alt; the readout could name the nearest marked component (ux.md §4).
- U5: the legend's targets are 22 px tall; the phone sheets decide their size and whether one finger scrolls the page.
