# U2a-3a: the FFT page draws through the plotter's scene

milestones.md U2a-3a. The page's plot is drawn by the plotter's scene for every view; the old engine is kept only for
the figure exports (U2a-3b removes it).

## What the page does

- **The chunk.** `lib/fft/plot/scene.ts` (the builder, `computePlotLayout`, `renderPlotBaseCanvas`, the hover) is
  loaded with `await import` through `components/Fft/useScene.ts`. FftTool starts it with `requestIdleCallback` after
  the first frame (at the latest 1.5 s; `setTimeout` 200 ms without it); a spectrum that comes first starts it at once.
  While a spectrum waits for it, the plot says "Drawing the plot…" after 150 ms (`fft-plot-busy`), and a failed load
  says so in words. B-JS: PlotStage no longer imports `engine.ts` statically (it loads with the exporters at the first
  save), so the first load lost the old engine and gained only `useScene` and three words.
- **The frame.** `sceneFigure` builds the figure for the canvas size, computes the plotter's layout, and when the
  layout's plot area differs from the area the labels were placed in, builds once more for it (a cached build costs
  0.04 ms). The page keeps the last area, so a redraw builds once. It runs in render (the `data-*` of `fft-plot` come
  from it) and `drawScene` in a layout effect, so the frame after a new result shows its plot (B-SETTING's "painted").
- **The markers.** The plotter draws markers and their callouts in its overlay layer; `drawScene` draws the base
  display list with the overlay's items as an export shows them (`toDisplayList(fig, { overlay: true })`; the cursors
  are off), so the page needs no second canvas before U2b.
- **Every bin.** The page passes the result itself; the plotter's pyramid reduces when drawing. The worker's reduced
  series (P1b) are no longer read by the page (`useOverlaySeries.ts` removed); the worker still makes them with each
  result (`PlotHint`), dropped in U2a-3b.
- **Hover.** `sceneHover` maps the pointer on the scene's layout: on the spectrum the highest bin among those in the
  pointer's pixel column (the nearest bin when none), elsewhere the nearest sample of the first trace; the readout is
  on the status line as before (`data-x` holds the snapped X). The crosshair and dot are DOM lines over the canvas, so a
  move no longer redraws the plot (the old engine redrew all of it per move). Still React state per move: U2b.

## Decision: the plot style (P11)

The toolbar's style select keeps its place and gains **Site theme** (`'auto'`, the new default of `PlotChoices.theme`):
the plot follows the site theme (Light `mpl-grid`, Dark `dark-scope`, High Contrast always the plotter's HC theme).
The matplotlib looks stay as the way back (CLAUDE.md "No forced modes"): MPL Grid, Matplotlib and MPL Dark draw the page
in the plotter's `mpl-grid`, `mpl-default` and `dark-scope` (`figureParts.ts` `plotStyle`), and the exports in the old
engine's matching look ('auto' exports as MPL Grid, as the old default did). design.md §2's export presets come with
E1. A session or saved setup that stored `mpl-grid` (the old default) keeps it: choose Site theme once.
The Compare dock's swatches use the scene's colours (`ROLE.primary`, `COMPARE_COLOURS` through `shownColor`).

## P12

The plotter's ticks with the SI prefix in the axis label: the 12-bit example's X reads "Frequency [MHz]" with plain
ticks, the dB axis "dBFS" without a prefix (the builder's dB traces carry no unit, notes-U2a-2 point 10). Looked at
in the shots of Spectrum, Harmonics and Window at 1440 (Light, Dark, HC) and 390 (Light).

## Checks

- `npm run verify` passes (907 unit tests, among them `scene.test.ts`: the plot area kept, the styles' themes, the
  tone's bin from within half a pixel, every view's hover; `autosave.test.ts` expects the new default `auto`).
- `scripts/harness/fft`: `npm run check` 434 PASS, 0 FAIL, 1 XFAIL (E2). `npm run ui` whole: 146 PASS, 0 FAIL, 12
  XFAIL (133 and 13 before: `today`'s P11 passes; P8 stays XFAIL for U2b), with the new area `scene` (12 rows: each
  view draws ink through the scene, Light/Dark/HC backgrounds by pixel, MPL Dark and back, "Frequency [MHz]" and dBFS,
  the hover's `data-x` = bin 1753 on the 12-bit example at three heights, the warm-cache delay ≤ 100 ms, "Drawing the
  plot…" with the chunk held 1.2 s). `idle()` in `ui-lib.mjs` now also waits for the plot's drawing.
- `npm run perf -- --budget=B-SETTING,B-HOVER,B-JS,B-START --runs=5`: B-SETTING median 247 ms (p95 319; was 222–227),
  the page's own share 29–43 ms (the unit's array and pyramid for 2^20 bins, the label placement and the draw; the
  rest is the worker), no task over 50 ms; B-HOVER p95 1.4–1.6 ms (the crosshair no longer redraws the canvas); B-START
  median 255 ms (226 in U1b), no long task; B-JS 241.0 kB gzip (248.2 before: the old engine left the first load).
- Shots `npm run shots -- --step=U2a-3a`: Spectrum (the 12-bit example and tone-coh-16), Harmonics and Window (Shape,
  Response) at 1440 in Light, Dark and HC and at 390 in Light, looked at downscaled: themes, SI ticks and callouts
  right. Seen for later: the dB callouts carry no unit (U2a-3b, `formatEng`); the moved callouts' leaders are dashed
  (U2a-3b); on Shape with a rectangular window the coherent-gain and RMS lines' labels sit under the legend; Harmonics'
  stems hang from 0 dBc (U2a-2 difference 4).

## For U2a-3b and U2b

- U2a-3b: remove `engine.ts`, `windowSpecs.ts`, `figureParity.ts` and the FIG rows; the exports off the old engine
  (with `FigureStyleId` in `lib/fft/types.ts`); the worker's reduced series (`PlotHint`, `seriesNow`, `seriesFor`) now
  unread by the page; leader lines and the dB unit (announced plotter changes); `fft.fig.*` English words lazy.
- U2b: the hover outside React on the scene's layout (`sceneHover` is the mapping), zoom and pan through `view.xLim`/
  `yLim` (null today), legend drag; the DOM crosshair can become the plotter's overlay canvas then.
