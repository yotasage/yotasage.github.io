# Plotter modules: the scene (`lib/plotter/scene/`, E1)

Part of the module map ([modules.md](modules.md); the data core and renderer in [modules-engine.md](modules-engine.md)).
The figure description of [architecture.md §10](architecture.md): two levels, built per frame where the samples are (the
data worker, the page's fallback, the PNG export). Notes and what E2 must do: [notes-E1.md](notes-E1.md).

- [figure.ts](../../lib/plotter/scene/figure.ts): the **semantic figure**. `buildFigure(doc, view, data, size, theme)` →
  `SceneFigure`, with `doc = { figure, cursors }` (`FigureDocument`), `view = { layout?, hoveredTraceId?, transparentBg? }`
  (`FigureViewState`; the data core passes its own layout), `data` the `ResolvedTrace`s, `size = { width, height, dpr,
  measure(text, font), images? }` (`FigureSize`; figure units are CSS pixels) and the resolved `PlotThemeTokens`. The
  figure holds values and references to samples, never pixels of content: `x` and per lane `yLeft`/`yRight`
  (`SceneAxis`: side, `AxisDomain` with ticks, minor ticks and SI exponent, `label` and `labelRaw`, shown ticks/label,
  ink), `subplots` (`SceneSubplot`: rectangle, kind, whether it carries the X axis, `series` (`SceneSeries`: id, label,
  kind, axis, the trace, `SceneStyle`, draw-time `transform { gain, offset, xOffset }`), `content` (series, histogram,
  eye, xy, digital, inset), spans (without the cursor-following ones, which the overlay draws), reference lines,
  `fills` (`SceneFill`: series, peer trace), `fit` (`SceneFit`: the `ScientificFitResult`, residuals), `decoders`
  (`SceneDecoderRow`: settings and `DecodedFrame`s), `histogram`, `eye` (segments, metrics, persistence or uniform,
  palette, mask result, threshold), `xyX`, `inset` (`SceneInset`: the mini FFT result, its X domain, colour and badge)),
  `legend` (`SceneLegend`: font, entries, the `computeLegendBox` box), `annotations` (raw), `markers` (`SceneMarker`),
  `cursors` (`SceneCursor`: A, B, Y1, Y2 and the extra cursors), `hovered`, `title`, `fonts` (tick, label, title as
  `SceneFont`), tick direction, despine, grids, `background` (null: transparent), `layout` (for hit tests) and the
  measure. Text is raw (escaping is each format's, security.md X1–X4). `fontCss(font)`.
- [features.ts](../../lib/plotter/scene/features.ts): the results the figure reads from samples, cached per array
  (from `render/extras.ts`): `cachedScientificFit(x, y, model, degree, xMin, xMax)`, `runDecoder(dec, traces)` (analog
  sources sliced to logic once per array and threshold, frames per settings and source arrays; F9).
- [list.ts](../../lib/plotter/scene/list.ts): the **display list**'s primitives in figure units, each with all of its own
  state: `DLRect` (fill, stroke or `clear`), `DLPath` (`xy: Float64Array` pairs, subpaths from `starts` or `segments`
  pairs, `close`, fill then stroke), `DLRoundRect` (with an optional drop `shadow`), `DLText` (raw text, `SceneFont`,
  colour, align, baseline, `maxWidth`, `rotate` around the anchor, `rich` for scientific rich text), `DLMarkers`
  (`MarkerShape` at each point, radius, dash of the cross), `DLImage` (RGBA pixels stretched over a rectangle: the eye's
  persistence), `DLClip` (a rectangle and its items); `DisplayList { width, height, items }`, `dashOf(lineStyle)`,
  `textItem` (sets `rich`), `PointList` (a growing `Float64Array`), `walkItems` (paint order, clips opened).
- [display.ts](../../lib/plotter/scene/display.ts): `toDisplayList(figure)` (re-exports list.ts): background, title,
  per lane the axes background, minor and major grid, the lane's content, spines (despine), Y ticks, tick labels and
  rotated axis labels (left and right), X ticks and label on the lane that carries them, then the legend and the
  hovered trace; grid, spines and ticks snapped to device pixels with `deviceWidth`/`snapLine` (U4a).
- [displayPlot.ts](../../lib/plotter/scene/displayPlot.ts): the lanes' contents (from render/analog.ts, digital.ts,
  extras.ts, legend.ts): `subplotContent` (an analog lane is one clip group: spans, reference lines with their label
  boxes, then histogram with the Gaussian, eye (image or uniform traces, mask and badge or threshold), X-Y through one
  `XYReducer` (one point per newly occupied device pixel, F13), or fills, the series of every mode at one column per
  device pixel and the fit with residuals; then the decoder pills in their own clip), digital lanes (tint, divider,
  name, one clip per lane with the bit line or the bus hexagons and values), the mini FFT inset (grid, spectrum line and
  area, badge, ticks, rotated label); `legendItems` (card with shadow, border, lane separators, entries; outside-top
  row), `hoveredItems`. Stems after the first are 1.4 wide, as the engine's markers left them (kept for no visible change).
- [canvas.ts](../../lib/plotter/scene/canvas.ts): `drawDisplayList(ctx, list)` (assigns state only when it changes,
  the known state saved and restored with the context, so a font is parsed once per run of labels), `canvasHasImages(ctx)`
  (the one scratch canvas of the eye's raster).
- [scene.test.ts](../../lib/plotter/scene/scene.test.ts): every feature's entry in the semantic figure (axes and ticks,
  analog with transform and style, digital, X-Y, histogram, eye, mini FFT, legend, fits, fills, decoders, spans,
  reference lines, annotations, markers, cursors, hover), the display lists of the line, step, bar, digital, eye and
  transparent figures (counts and coordinates), and the canvas replay. The renderer's `render.test.ts` golden covers
  every mode's recorded operations.
