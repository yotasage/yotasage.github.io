# Plotter modules: the scene (`lib/plotter/scene/`, E1, E2)

Part of the module map ([modules.md](modules.md); the data core and renderer in [modules-engine.md](modules-engine.md)).
The figure description of [architecture.md §10](architecture.md): two levels, built per frame where the samples are (the
data worker, the page's fallback) and per export (the SVG since E2a, the PDF and PNG since E2b). Notes: [notes-E1.md](notes-E1.md),
[notes-E2.md](notes-E2.md).

- [figure.ts](../../lib/plotter/scene/figure.ts): the **semantic figure**. `buildFigure(doc, view, data, size, theme)` →
  `SceneFigure`, with `doc = { figure, cursors }` (`FigureDocument`), `view = { layout?, hoveredTraceId?, transparentBg?, xUnit? }`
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
  `legend` (`SceneLegend`: font, entries, the `computeLegendBox` box), `annotations` (raw), `markers` (`SceneMarker`: with
  the trace's `unit` and the callout offset; shape default diamond as drawn),
  `cursors` (`SceneCursor`: A, B (with the snapped `sample` when a snap mode is on), Y1, Y2 (at the overlay's default
  places and colours when unset) and the extra cursors), `cursorSpans` (spans that follow A and B, resolved; E2a),
  `exportCursors` (`exportShowCursors`), `xUnit` (readouts; default the X label's `[unit]`), `hovered`, `title`, `fonts` (tick, label, title as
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
- [display.ts](../../lib/plotter/scene/display.ts): `toDisplayList(figure, { overlay? })` (re-exports list.ts): background, title,
  per lane the axes background, minor and major grid, the lane's content, spines (despine), Y ticks, tick labels and
  rotated axis labels (left and right), X ticks and label on the lane that carries them, then the legend and the
  hovered trace, then with `overlay` the overlay's items (displayOverlay.ts); grid, spines and ticks snapped to device
  pixels with `deviceWidth`/`snapLine` (U4a).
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
- [displayOverlay.ts](../../lib/plotter/scene/displayOverlay.ts) (E2a): `overlayItems(figure, out)`: the page overlay's
  items as an export shows them (no selection, handles, drafts or crosshair), every size, colour and font the
  overlay's: spans that follow the cursors, vertical cursors (A and B only with `exportCursors`, extra ones always; dashed
  line, pill, snap dot rings), horizontal cursors (Y1, Y2 with the ΔY readout, extra ones), markers (pin shapes with the
  halo, callout with leader line and coordinates), text boxes (fill with its opacity, border, padding, alignment, lines)
  and arrows (line, filled head, label box), and the A and B badges of `layoutBadges`. Circles are 32-gons.
- [export.ts](../../lib/plotter/scene/export.ts) (E2a): `exportDisplayList(traces, figure, cursors, width, transparentBg,
  isSiteDark, { measure?, dpr?, xUnit?, height? })` → `{ list, measure }` (every export's list: `cleanForExport`, `buildFigure` with `dpr` (1;
  E2b: the PNG's and preview's pixels per unit), images, height from the aspect ratio or `height`, overlay on; the PDF
  passes its fonts' `measure`); `exportMeasure()` (an `OffscreenCanvas` 2D context where there is one, else
  per-character em widths of a sans face and 0.6 em for mono; cached per export).
- [svg.ts](../../lib/plotter/scene/svg.ts) (E2a): `displayListSvg(list, { measure, idPrefix? })`, `svgNum` (0.01,
  finite, no exponent). Rect, path (`starts`/`segments`, close, fill then stroke, dash, `fill-opacity`/`stroke-opacity`
  per paint as `globalAlpha`), rounded rect (quadratic corners; shadow as one `feDropShadow` filter per style, its
  stroke after), text (`xmlText`/`xmlAttr`; align as `text-anchor`, baseline top/middle/bottom as
  `text-before-edge`/`central`/`text-after-edge`; `rotate(deg x y)`; rich runs as `<tspan dy font-size>`; `textLength`
  with `spacingAndGlyphs` only when wider than `maxWidth`; runs of one font and colour in one `<g>`), markers (one path
  per item, `drawMarker`'s shapes), images (PNG data URIs through `lib/emsim/figure/png.ts`), clip groups (`<clipPath>`,
  ids `<prefix>c<n>`). Colours through `parseColour` (else `#808080`); root `xml:space="preserve"`, miter limit 10.
- [pdf.ts](../../lib/plotter/scene/pdf.ts) (E2b): `writeDisplayListPdf(doc, list, fonts, ptPerUnit = 0.75)` → `{ page, content }`
  and `PdfFonts(doc, lib)` (standard fonts embedded on use: Helvetica, Times or Courier by the family's first name, bold
  and italic, Symbol for Greek and maths signs; `measure(text, css)` for the layout; `pieces` splits text by font, any
  other character through `pdfText`). One `cm` to y-down figure units; rect, path (`B`/`f`/`S`, non-finite points
  skipped), rounded rect (cubic corners; shadow as three translucent offset copies), clip `q re W n … Q`, alpha by one
  ExtGState per (fill, stroke) alpha (colour alpha × item alpha), markers (circle as four cubics), images (RGB XObject +
  SMask, `Interpolate`), text (`encodeText` hex only, X4; `Tm` with the rotation, baseline from ascender/descender, rich
  runs with `Ts`, `maxWidth` by `Tz`); state set only when it changes, saved with `q`/`Q`.
- [pdf.test.ts](../../lib/plotter/scene/pdf.test.ts) (E2b, 4 tests): every item kind's operators, hostile text, every
  render fixture balanced and readable by pdf-lib, page size per preset and the fonts' measure.
- [svg.test.ts](../../lib/plotter/scene/svg.test.ts) (E2a, 6 tests): every item kind, numbers and colours, every render
  fixture well-formed with one element per drawn item, the features the SVG gained, the overlay's items, hostile text.
- [scene.test.ts](../../lib/plotter/scene/scene.test.ts): every feature's entry in the semantic figure (axes and ticks,
  analog with transform and style, digital, X-Y, histogram, eye, mini FFT, legend, fits, fills, decoders, spans,
  reference lines, annotations, markers, cursors, hover), the display lists of the line, step, bar, digital, eye and
  transparent figures (counts and coordinates), and the canvas replay. The renderer's `render.test.ts` golden covers
  every mode's recorded operations.
