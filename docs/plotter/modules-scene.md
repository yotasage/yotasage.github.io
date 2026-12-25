# Plotter modules: the scene (`lib/plotter/scene/`, E1, E2)

Part of the module map ([modules.md](modules.md); the data core and renderer in [modules-engine.md](modules-engine.md)).
The figure description of [architecture.md §10](architecture.md): two levels, built per frame where the samples are (the
data worker, the page's fallback) and per export (the SVG since E2a, the PDF and PNG since E2b, TikZ and matplotlib since E2c; sliced jobs and the parity matrix since E2d). Notes: [notes-E1.md](notes-E1.md),
[notes-E2.md](notes-E2.md).

- [font.ts](../../lib/plotter/scene/font.ts) (INL & DNL analyser L6b): `SceneFont` and `fontCss`, moved out of figure.ts (which re-exports them) so `canvas.ts`, `svg.ts` and `list.ts` import no plotter figure code.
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
  (`SceneDecoderRow`: settings and `DecodedFrame`s), `histogram`, `eye` (O2e: `folded`, the flat fold of eyeFold.ts, metrics, persistence
  or uniform, palette, `image` (the kept picture with its domain, a stale one stretched), mask result, threshold), `xyX`, `inset` (`SceneInset`: the mini FFT result, its X domain, colour and badge)),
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
- [display.ts](../../lib/plotter/scene/display.ts): `toDisplayList(figure, { overlay? })` (re-exports list.ts; CP3: `raiseText` lifts every text item below
  `SceneFigure.textFloor`, a preset's text size, which figure.ts also measures at with `flooredMeasure`): background, title,
  per lane the axes background, minor and major grid, the day marks (O4b: `SceneFigure.dayMarks`, dashed lines in every time
  lane, the weekday and date on the first), the lane's content, spines (despine), Y ticks, tick labels and
  rotated axis labels (left and right; FFT E1c-2: a label longer than its room, the lane to halfway into the gaps to
  the labelled lanes beside it or the page's edge, is two rotated lines at the same font by `yLabelLines`, the second
  a line pitch inwards and both moved out when it would meet the tick labels; a label within `labelBound` is not
  measured, so the canvas records what it did), X ticks and label on the lane that carries them, then the legend and the
  hovered trace, then with `overlay` the overlay's items (displayOverlay.ts); grid, spines and ticks snapped to device
  pixels with `deviceWidth`/`snapLine` (U4a).
- [displayPlot.ts](../../lib/plotter/scene/displayPlot.ts): the lanes' contents (from render/analog.ts, digital.ts,
  extras.ts, legend.ts): `axisSeries(tr, xDomain, columns, slot)` (FFT U2a-1: `traceSeries`, with log10 columns,
  `DrawWindow.logX`, on a log X axis; the series, fills and hover path use it), `runOrWhole` (BL754: one run's, or the whole trace's); `subplotContent` (an analog lane is one clip group: spans, reference lines with their label
  boxes (FFT U7c, BL317: `stackLabel(taken, x0, x1, y, h, lo, hi)` moves a label that would overlap an earlier one of
  its kind, horizontal or vertical lines', by its height + 2 px away from the nearer edge, `refLabelPlaces(fig, s)` gives every label's width and shift, for this list and the TikZ and matplotlib writers (U7f); one that overlaps none keeps
  its place; the FFT's legend.ts and figureLabels.ts use it too), then histogram with the Gaussian, eye (`SceneEye.image` over the domain it was made for, or uniform traces from the flat fold, mask and badge at `SceneEye.badge` or threshold), X-Y through one
  `XYReducer` (one point per newly occupied device pixel, F13), or fills, the series of every mode at one column per
  device pixel and the fit with residuals; then the decoder pills in their own clip), digital lanes (tint, divider,
  name, one clip per lane with the bit line or the bus hexagons and values), the mini FFT inset (grid, spectrum line and
  area, badge, ticks, rotated label); `legendItems` (card with shadow, border, lane separators, entries, an entry
  wrapped by `computeLegendBox` a text item per line around its row's centre, FFT E1c-2; outside-top row), `hoveredItems`. Stems after the first are 1.4 wide, as the engine's markers left them (kept for no visible change).
- [canvas.ts](../../lib/plotter/scene/canvas.ts): `drawDisplayList(ctx, list)` (assigns state only when it changes,
  the known state saved and restored with the context, so a font is parsed once per run of labels), `canvasHasImages(ctx)`
  (the one scratch canvas of the eye's raster), `drawDisplayListSteps(ctx, list)` (E2d: one item per step, clip groups kept open across steps; the PNG export and preview in the worker).
- [displayOverlay.ts](../../lib/plotter/scene/displayOverlay.ts) (E2a): `overlayItems(figure, out)`: the page overlay's
  items as an export shows them (no selection, handles, drafts or crosshair), every size, colour and font the
  overlay's: spans that follow the cursors, vertical cursors (A and B only with `exportCursors`, extra ones always; dashed
  line, pill, snap dot rings; N3: each linked lane's value tags from `SceneFigure.cursorRows`), horizontal cursors (Y1, Y2 with the ΔY readout, extra ones), markers (pin shapes with the
  halo, callout with leader line and coordinates; `markerCallout(fig, marker)` (BL714) is the callout's box for every writer, placed by the page's `computeMarkerLabelRect`: the box, its pin, the offsets `dx`, `dy` of the corner a writer with its own font holds still (the top left; the top right, `right`, where a label never moved is flipped to the pin's left) and `dashed`; the leader from the marker to the box's nearest point, dashed when
  the label was moved (`labelDx` and `labelDy` both set, as `computeMarkerLabelRect` places it), solid at the default
  place: FFT U2a-3b, scene.test.ts), text boxes (fill with its opacity, border, padding, alignment, lines)
  and arrows (line, filled head, label box), and the A and B badges of `layoutBadges`. Circles are 32-gons.
- [export.ts](../../lib/plotter/scene/export.ts) (E2a): `exportDisplayList(traces, figure, cursors, width, transparentBg,
  isSiteDark, { measure?, dpr?, xUnit?, height? })` → `{ list, measure }` (every export's list: `cleanForExport`, `buildFigure` with `dpr` (1;
  E2b: the PNG's and preview's pixels per unit), images, height from the aspect ratio or `height`, overlay on; the PDF
  passes its fonts' `measure`); `exportMeasure()` (an `OffscreenCanvas` 2D context where there is one, else
  per-character em widths of a sans face and 0.6 em for mono; cached per export); `exportDisplayListSteps` (E2d: the figure, then its list, as two steps).
- `exportFigure(traces, figure, cursors, width, transparentBg, isSiteDark, opts, images = true)` (export.ts, E2c) → `{ scene, traces, figure, measure }`: the semantic figure `exportDisplayList` lays out, also what the code exports read (with `images` false).
- [code.ts](../../lib/plotter/scene/code.ts) (E2c): what the code exports share: `dataColumns` (`y_1`… of the visible traces, as `exportTracesDelimited` writes them), `CODE_CAPS` (digital transitions 4000 per lane, decoder frames 2000 per row and 400 labels, TikZ eye 120 segments × 160 points, TikZ X-Y 3000 points, 120 runs and 20 000 points of families in a TikZ, 10 000 points per fill between runs there and 100 000 in the script), `sig7`, `valueAt`, `analogLane`, `timeLanes`, `shownVCursors` (A/B with `exportCursors`, extra ones always), `cursorBadges`, `hCursors`, `deltaYReadout`, `markerCaption` (label apart from the coordinates), `digitalRuns`, `frameColour`, `eyeStops` (nine stops of the eye palette), `seriesColumns` (`axisSeries` of displayPlot.ts, copied: log columns on a log X axis, FFT U2a-1), `fillPolygons` (one, or one per run), `xyRunPoints` (an X-Y curve per run, thinned), `familyCount` (BL754), `strideFor`, `fitFormula` (the fit's closed form as text).
- [matplotlib.ts](../../lib/plotter/scene/matplotlib.ts) (E2c): `matplotlibScript(exportFigure, dataFile)`: 960 units at 100 per inch (fonts at 0.72 pt per unit), each lane an axes at its rectangle (`place`), the scene's ticks with an SI formatter (`si(exp)`) and the prefixed label, grids, despine, twin right axis; series of every mode from the CSV columns (bar and stem thinned to the lane's columns by `thin`), fills as embedded polygons, the fit as `fit_model` from `FitForm` with residual `vlines`, histogram with the scene's edges and Gaussian, eye folded from the data (persistence: the line densified `k` points per step into `histogram2d`, `imshow` in the palette; uniform: `LineCollection`), X-Y, digital lanes (embedded steps, bus `PolyCollection` with values), the mini FFT lane (embedded spectrum, badge), decoder `broken_barh` rows, spans, reference lines (labels stacked by `refLabelPlaces`' shift as an `annotate` offset in points, FFT U7f; an unshifted label the plain `text`), cursors with pills, snap dots and badges, Y1/Y2 and ΔY, markers with callouts (BL329: the display list's box, its top left at the offsets from the pin or 10 right and 26 up, 20 units high by `BOX_PAD` around the text's middle; the leader dashed as `leaderDash` says, else when both offsets are set), text boxes (`bbox` with fill opacity, border, padding, alignment), arrows (`-|>`), the legend at the scene's box (`ncol` for outside-top), the title; `savefig("figure.png", dpi=300)`.
  Split in three for the 40 kB budget (BL715; what is written did not change): this file has the lanes, the cursors, the legend and the document.
- [matplotlibBase.ts](../../lib/plotter/scene/matplotlibBase.ts) (BL715): what the writer's parts share: `Script` (the lines, `axOf(lane, right)`, `col(series)`), `str`, `rich`, `num`, `n7`, `pt` (units to points, `PT` 0.72), `ls`, `mk`, `arr` (a numpy array literal), `rgba`, `fillArgs`.
- [matplotlibCallouts.ts](../../lib/plotter/scene/matplotlibCallouts.ts) (BL715): `markers(S)` (the pins and their callouts, as described above; BL714: placed by `markerCallout`, a flipped label as `ha="right"` from its right edge, as tikz.ts anchors it `north east`) and `annotations(S)` (text boxes and arrows).
- [tikz.ts](../../lib/plotter/scene/tikz.ts) (E2c): `tikzDocument(exportFigure)`, `TIKZ_UNITS` (600 units at 0.75 pt: 450 pt wide, fonts at their size × 0.75): a fixed preamble (pgfplots, `arrows.meta`), each lane an axis at its rectangle with the scene's ticks and tick labels (`scaled ticks=false`), log modes, grids, despine; series reduced to the lane's columns (`seriesColumns`) in every mode, fills (`--cycle`), the fit as coordinates of its evaluate with the closed form in a comment, residual segments, histogram (`ybar interval`), eye persistence as a 90 × 54 cell scatter in the palette (or capped segments), X-Y, digital lanes (`y dir=reverse`, bit steps, bus hexagons), mini FFT lane, decoder pills, spans, reference lines (labels stacked by `refLabelPlaces`' shift in their `yshift`, FFT U7f), cursors, markers (pgfplots marks; BL329: the callout a node `anchor=north west` at the offsets from the pin, `minimum height` 20 units, the text 6 in, the leader dashed as the display list's), text boxes, arrows (`Stealth`); the right axis as a second axis, the left overlay in a hidden axis above it, the legend (`addlegendimage`) in a hidden axis above every lane; colours by `colourHex6` (`definecolor`).
- [tikzBase.ts](../../lib/plotter/scene/tikzBase.ts) (BL235, from tikz.ts): what the writer's parts share: `Doc` (the lines and the colours defined once), `TIKZ_UNITS`, `tn`, `L` (units to pt), `font`, `rich`, `lines`, `coords`, `plot`, `axisOpts`, `openAxis`, `hiddenAxis`, `yDom`, `inDom`, `clampTo`.
- [tikzOverlay.ts](../../lib/plotter/scene/tikzOverlay.ts) (BL235, from tikz.ts): `overlay(D, s, right)` (cursors, markers with their callouts, text boxes, arrows) and `legendOpts` / `legendEntries`.
- [code.test.ts](../../lib/plotter/scene/code.test.ts) (E2c, 8 tests; BL714: a label never moved against the display list at each writer's width, flipped, held under the top and at the left edge; BL329: the callout's node and `annotate` line at home, moved and with `leaderDash`): every mode and lane kind in both formats, SI-prefixed axes, fits as closed forms (each model's `form` against its `evaluate`), mini FFT, fills, decoders, legends, overlay items and `exportShowCursors`, the bundle's data file, hostile text.
- [svg.ts](../../lib/plotter/scene/svg.ts) (E2a): `displayListSvg(list, { measure, idPrefix? })`, `svgNum` (0.01,
  finite, no exponent). Rect, path (`starts`/`segments`, close, fill then stroke, dash, `fill-opacity`/`stroke-opacity`
  per paint as `globalAlpha`), rounded rect (quadratic corners; shadow as one `feDropShadow` filter per style, its
  stroke after), text (`xmlText`/`xmlAttr`; align as `text-anchor`, baseline top/middle/bottom as
  `text-before-edge`/`central`/`text-after-edge`; `rotate(deg x y)`; rich runs as `<tspan dy font-size>`; `textLength`
  with `spacingAndGlyphs` only when wider than `maxWidth`; runs of one font and colour in one `<g>`), markers (one path
  per item, `drawMarker`'s shapes), images (PNG data URIs through `lib/emsim/figure/png.ts`), clip groups (`<clipPath>`,
  ids `<prefix>c<n>`). Colours through `parseColour` (else `#808080`); root `xml:space="preserve"`, miter limit 10. `displayListSvgSteps` (E2d): the same writer as steps, one item per step, the eye's PNG (`encodePngSteps`) and its base64 in chunks.
- [pdf.ts](../../lib/plotter/scene/pdf.ts) (E2b): `writeDisplayListPdf(doc, list, fonts, ptPerUnit = 0.75)` → `{ page, content }`
  and `PdfFonts(doc, lib)` (standard fonts embedded on use: Helvetica, Times or Courier by the family's first name, bold
  and italic, Symbol for Greek and maths signs; `measure(text, css)` for the layout; `pieces` splits text by font, a
  Unicode sub- or superscript no font has (f₁, 10⁻⁴) as its plain character at 0.6 of the size, lowered 0.15 em or
  raised 0.33 em (BL707: `scale` and `rise` of a piece, `Tf` and `Ts` in `show`), for a publication font † ‡ ‰ from
  the standard Times, any other character through `pdfText`). One `cm` to y-down figure units; rect, path (`B`/`f`/`S`, non-finite points
  skipped), rounded rect (cubic corners; shadow as three translucent offset copies), clip `q re W n … Q`, alpha by one
  ExtGState per (fill, stroke) alpha (colour alpha × item alpha), markers (circle as four cubics), images (RGB XObject +
  SMask, `Interpolate`), text (`encodeText` hex only, X4; `Tm` with the rotation, baseline from ascender/descender, rich
  runs with `Ts`, `maxWidth` by `Tz`); state set only when it changes, saved with `q`/`Q`. `writeDisplayListPdfSteps` (E2d): one item per step, the image planes split and deflated (`zlibSteps`, a `FlateDecode` stream), the content stream encoded and deflated in chunks without a join (`content` is a getter).
- [pdf.test.ts](../../lib/plotter/scene/pdf.test.ts) (E2b, 4 tests): every item kind's operators, hostile text, every
  render fixture balanced and readable by pdf-lib, page size per preset and the fonts' measure.
- [chars.test.ts](../../lib/plotter/scene/chars.test.ts) (BL707, 7 tests): no writer turns a character of the tools'
  own words into "?": every character outside ASCII of `lib/ui/i18n/plotter*.ts` and `fft*.ts` (read as text), of
  `LABEL_CHARS` and the Unicode sub- and superscripts, through `texText` and through `PdfFonts.pieces` with the
  standard fonts of each family and weight and with both publication fonts; the subscripts' `\textsubscript{}` and
  their size and rise in a PDF content stream; plain text written as before. The same characters compiled with
  pdflatex and a PDF read back by pdf.js: the FFT harness's EXP-CHAR.
- [svg.test.ts](../../lib/plotter/scene/svg.test.ts) (E2a, 6 tests): every item kind, numbers and colours, every render
  fixture well-formed with one element per drawn item, the features the SVG gained, the overlay's items, hostile text.
- [scene.test.ts](../../lib/plotter/scene/scene.test.ts): every feature's entry in the semantic figure (axes and ticks,
  analog with transform and style, digital, X-Y, histogram, eye, mini FFT, legend, fits, fills, decoders, spans,
  reference lines, annotations, markers, cursors, hover), the display lists of the line, step, bar, digital, eye and
  transparent figures (counts and coordinates), and the canvas replay. The renderer's `render.test.ts` golden covers
  every mode's recorded operations.
- [steps.ts](../../lib/plotter/scene/steps.ts) (E2d): `Steps<T>` (a generator that yields between pieces of work, or
  yields a promise to wait: `JobQueue` parks the job), `runSteps` (at once; throws if a step waits), `runStepsAsync`,
  `awaitStep(p)`, `zlibSteps` (fflate's streaming `Zlib`, 64 kB per step), `encodePngSteps` (encodePng's RGBA PNG in
  chunks of rows), `base64Steps`, `PIXEL_CHUNK`.
- [caption.ts](../../lib/plotter/scene/caption.ts) (FFT E1b, docs/fft/notes-E1b.md): `FigureConfig.caption`, a
  paragraph under the X label across the figure's width. `captionLayout(caption, fontSize, width, height)` →
  `CaptionLayout` (`lines`, `size` = `tickFontPx(fontSize)`, a preset's text size, `lineHeight` 1.3 × size, `x` 10,
  `y`, `width`, `room`), which `computePlotLayout` stores as `PlotLayout.caption` and adds to `marginBottom` (only
  with a caption; blank is none); the lines are wrapped by `wrapCaption` with `captionWidth`, an upper bound of a
  sans face's widths (DejaVu Sans), since the layout has no measure; at most 40 % of the height, the last line
  ending in "…". `captionItems(fig, out)` (display.ts, after the overlay and before `raiseText`: one plain text item
  per line, regular weight in the labels' face, `maxWidth` the width; display.ts also lifts the X label by
  `room`), `captionTikz(fig, colour, tex)` (a node with `align=left`, lines joined by `\{}`), `captionPy(fig, str,
  colour)` (`fig.text` at the same place, `linespacing` 1.3); the writers take their escapers so the layout does not
  load escape.ts. Without a caption nothing is added in any format.
- [parity.ts](../../lib/plotter/scene/parity.ts) (E2d): the parity matrix: `PARITY_FEATURES` (39; `caption` since FFT E1b, `full` in every format) × `PARITY_FORMATS`
  (png, svg, pdf, tikz, python), `parityLevel` (`full` unless listed `approx` or `none`), `featureKey`/`reasonKey`
  (`plotter.export.feat.*`, `plotter.export.why.<format>.<feature>` in lib/ui/i18n/plotterExport.ts), `parityCounts`,
  `figureFeatures(figure, traces, cursors, transparentBg)` (the features a figure uses; page-side, types only) and
  `parityNotes(format, features)` (the dialog's lines).
- [parity.test.ts](../../lib/plotter/scene/parity.test.ts) (E2d, 2 tests): every cell asserted on a figure with the
  feature and one without: PNG by the export list's drawn items, SVG by its elements, PDF by its painting operators
  and text, TikZ and matplotlib by their drawing commands and the feature's own construct (own checks for features
  that change rather than add: log axes, SI labels, title, transparency, shadow, fonts, characters); every `approx`
  and `none` cell has its reason in EN and NB, no reason without a cell; counts and the dialog's notes.
- [eyeBadge.ts](../../lib/plotter/scene/eyeBadge.ts) (O2c): where the eye's mask badge goes, one rule for the canvas and
  every export (`placeEyeBadge`): the first corner of the eye's lane (10 px in; upper left, upper right, lower left,
  lower right) whose box, grown by 4 px, does not meet the legend's box, else just below the legend, else above it,
  inside the lane; figure.ts sets `SceneEye.badge` (`text`, `font`, `box`) after the legend box, displayPlot.ts draws
  it, matplotlib.ts and tikz.ts place their badge at the same box. No badge without a drawn mask (an opening mask with
  no opening). Tests eyeBadge.test.ts (every legend position, two sizes, a dragged legend, no opening).
- [displaySpec.ts](../../lib/plotter/scene/displaySpec.ts) (N7a): `spectrogramItems` (the picture as an `image` over its own time and frequency span, mapped through the lane's axes; stale ones stretched) and `spectrogramBarItems` (the colour bar right of the lane: 1 × 256 image, frame, hi/lo values, unit), `SPEC_BAR_W`, `SPEC_BAR_GAP`. figure.ts: `SceneSpectrogram` (`content: 'spectrogram'`).
- [displaySweep.ts](../../lib/plotter/scene/displaySweep.ts) (N2b, notes-N2b.md): a family of runs: `sweepSeriesItems` (each shown run its own path or markers in its ramp colour, the envelope band under them from sweepCache.ts, reduced per pixel column, equal in log10 X on a log axis: BL753), `sweepHoverPath` (the hover emphasis as one path of parts), `bandParts`, `runsShown` and `scaleBoxes` (BL235: the band in data units, the shown runs with their colours and the scale's boxes as placed, for this list and the code exports), `sweepScaleItems` (the colour scale beside the legend: the parameter over a row per run, or a ramp past 8 runs); `fillPairs` (which run is filled against which, and the colour) and `xyRuns` (the stretches of an X-Y curve), BL754, for this list and the code exports; displayPlot.ts calls them for analog families outside Bar and Stem. The minimap draws runs apart too.
- [sweepCode.ts](../../lib/plotter/scene/sweepCode.ts) (BL235): a family of runs in the code exports, as displaySweep.ts draws it: `familyPy` (a loop over the shown runs' first sample, samples, colour and name that slices the data file's columns; the reduced points in the script where the file does not hold the family's own samples, code.ts `ownRows`), `familyTikz` (a series per run; past `CODE_CAPS.runs` runs evenly spaced ones, past `runPoints` points a line loses those within a quarter of a unit of it, Douglas and Peucker), `scalesPy` and `scalesTikz` (the colour scale's box). Test: sweepCode.test.ts (7), against the display list and the data file.
- [specCode.ts](../../lib/plotter/scene/specCode.ts) (N7a): `specStops`, `specCellFreq` (TikZ: ≤ 120 × 72 cells, `colormap={spec}`), `spectrogramPy` (matplotlib: the STFT again from the CSV, `pcolormesh`, the colour bar at the plotter's place). parity.ts row `spectrogram` (TikZ and Python approx).
