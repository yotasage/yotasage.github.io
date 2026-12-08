# U2a-1: the plotter seam for the FFT's figures (engine)

The seam of notes-S0.md §5 "What does not fit yet", in `lib/plotter/` with the plotter's checks. No FFT or page change.

## The seam's API, as U2a-2 and U2a-3 use it

- **Log X reduction.** `lib/plotter/data/draw.ts`: `DrawWindow.logX` (ignored unless 0 < xMin < xMax) makes the
  columns equal in log10 X: column c is `[xMin · r^c, xMin · r^(c+1))` with `r = (xMax / xMin)^(1 / columns)`
  (`logColumnRatio`, `columnEdgeLog`, `usesLogColumns`; `columnStarts(…, logX)` and `columnMinMax(…, positiveOnly,
  logX)`), each column's index range by binary search as before, its min and max from the pyramid at the column's
  geometric centre; a column with at most two samples keeps them at their own X (the low decades of a spectrum).
  The whole-window rule is unchanged (≤ 2 samples per column: every sample). The scene passes it from the X domain:
  `scene/displayPlot.ts` `axisSeries(tr, xDomain, columns, slot)` (`traceSeries` on a linear axis, log columns on a
  log one) for the series, the fills and the hover path, and `scene/code.ts` `seriesColumns` for TikZ and matplotlib.
  So a `FigureConfig` with `xScale: 'log'` gets every decade its pixels with no FFT code; the plotter's Bode and
  transfer plots gain the same. `traceData.ts` `traceSeries` is unchanged (outside the files this step may change;
  `axisSeries` keeps its own buffers per trace and slot).
- **Figure defaults.** `lib/plotter/figureDefaults.ts` `createBaseFigure(overrides)`: pure, type imports only;
  `presets.ts` re-exports it, so every existing import works. U2a-2's builder starts from it.
- **Export setup key.** `exportPresets.ts` `loadSetup(key = EXPORT_SETUP_STORAGE_KEY)` and `saveSetup(s, key = …)`:
  the FFT's E1 passes `'ys.fft.exportSetup.v1'`. The plotter calls them without a key, as before.

## Checks

- Unit tests (`lib/plotter/data/draw.test.ts`): log columns' min and max equal a brute force per column over 200
  random cases (transforms, X offsets, NaN and ±Infinity); a 2^20-point spectrum on 0–500 kHz drawn over 10 Hz–500 kHz
  in 1200 columns: X never goes back, every decade draws exactly as many columns as hold bins (from 1 kHz up within
  1.5 of its share of 1200 × decades / 4.7; 10–100 Hz draws its 94 bins where the linear columns draw 1 X position),
  and each of 40 peaks spread over the range is drawn at its height within one column of its bin.
  `exportPresets.test.ts`: the FFT's key and the plotter's are kept apart, and the default is forgotten per key.
- Render goldens: unchanged. The only log fixture (`line-log`) is log Y; preset 3's log-X Bode sweep has few points
  and draws raw, so no golden was rewritten.
- `drawSeries` on a 2^20 series, 1920 columns, Node, one draw.ts per process (two copies in one process differ by
  about 50 µs whatever the code, so that measure was dropped), medians of four runs each:
  whole window 248 → 255 µs, 10 % 80 → 75 µs, 1 % 49 → 46 µs: no change beyond noise (±20 % between runs).
  Log X on the same series: about 120 µs whole, 100 µs for 10 %.

## Weight, measured

esbuild bundles (minified, splitting, React/Next/KaTeX external, gzip level 9) of the FFT page's static graph, with
and without a probe that imports `buildFigure`, `toDisplayList`, `renderPlotBaseCanvas`, `ticks` and
`figureDefaults`; `features.ts` and `worker/eyeFold.ts` replaced by stubs for the "without" numbers; the FFT's own
`plot/engine.ts` and `windowSpecs.ts` stubbed to see what their removal gives back:

| | gzip |
|---|---|
| FFT page's static graph today (no framework) | 116.7 kB |
| the probe alone | 58.9 kB (without `features.ts` 54.2, without `eyeFold.ts` 53.7, without both 49.1) |
| FFT + probe, static | +57.4 kB |
| FFT + probe, without `features.ts` and `eyeFold.ts` | +47.5 kB |
| FFT + probe − `engine.ts`/`windowSpecs.ts` | +47.9 kB |
| … also without `features.ts` and `eyeFold.ts` | +38.0 kB |

B-JS is 248.2 kB of ≤ 251.5 kB: 3.3 kB of room. **A static import of the scene exceeds B-JS by far either way**: the
hooks (`registerSceneFeatures`) would save about 10 kB but still leave +38 kB. They would also have to be registered
on every path that builds a figure (the page, the data worker's `core.ts`, the export worker's `exportRun.ts`, the
tests and the harness's render fixtures), and a missed one would silently drop fits, decoders or the eye.

**Decision: no hooks in U2a-1.** U2a-3 loads the scene with `await import` (a `lib/fft/plot/` module that imports the
scene, loaded with the first spectrum, as the page already loads `exporters.ts`), so B-JS holds; the scene's chunk is
about 59 kB gzip on first draw (B-START keeps its ≤ 1.0 s check). If U2a-3 measures that chunk as too slow on first
draw, the hooks are the next lever (about 10 kB, inside `lib/plotter/scene/` plus registration in the three entry
points above); the inl-dnl branch asks that hooks in `scene/figure.ts` stay away from its font re-export block.

## For U2a-2 and U2a-3

- Build `ResolvedTrace`s from bare arrays (`traceData.ts` `makeTrace`, `arrayAxis`) or a `UniformAxis`; the figure
  from `createBaseFigure({ xScale, … })`; the log X reduction follows `xScale: 'log'` with nothing else to set.
- inl-dnl imports `scene/list.ts`'s display-list types, the canvas/svg/pdf writers and `data/pyramid.ts`: none of them
  changed here, and later steps should leave their signatures alone (report first).
