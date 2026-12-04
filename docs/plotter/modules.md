# Plotter: module map (logic)

One line per file: what it does and its main exports, as of commit `1fa5977` (2026-12-04), with sizes so agents know which files to read in parts (over 30 kB: outline first). Two parts: this file (`lib/plotter/`, `lib/waveforms/`, tests) and [modules-page.md](modules-page.md) (page, components, styles, text). The harness is in [modules-harness.md](modules-harness.md). Each step updates the lines for files it adds, splits or removes.

## lib/plotter/ — model and state

- [types.ts](../../lib/plotter/types.ts) (17.5 kB): every type of the plotter: `PlotMode`, `PlotThemeId`, `LineStyle`, `MarkerShape`, `LegendPosition` (F1), `InteractionTool`, `CursorSnapMode`, `TraceConfig`, `FigureConfig` (mixes document and view state, architecture §3), annotations, markers, spans, eye and decoder settings, `ResolvedTrace`.
- [presets.ts](../../lib/plotter/presets.ts) (19.8 kB): `createBaseFigure` (default figure) and `PLOTTER_PRESETS`, the built-in examples with generated data (RLC step at TT/FF/SS corners, 10 Gb/s SerDes eye, DAC output, RLC low-pass AC sweep, …).
- [history.ts](../../lib/plotter/history.ts) (12.8 kB): pure undo stack `createHistory`, `pushHistory`, `undoHistory`, `redoHistory`, `canUndo`, `canRedo` (no longer used by the page since B2b); zoom history (`ZoomHistory`, `ZoomViewEntry` with `subplotYRightLimits` from B2); per-subplot Y limits helpers. B2a: labelled undo with gestures, `UndoStack`, `HistoryLabel` (i18n key and params), `createUndoStack` (limit 100), `beginGesture` / `updateGesture` / `commitGesture` / `cancelGesture`, `pushEdit`, `undoEdit` / `redoEdit` (return the label), `undoLabel` / `redoLabel`, `sameData`.
- [figureView.ts](../../lib/plotter/figureView.ts) (7.4 kB, B2a): view limits apart from the document (notes-B2.md): `FigureView`, `emptyView`, `viewOfFigure`, `documentFigure`, `splitFigureView`, `withView` (the merged figure renderers read), `sameView`, `splitFigurePatch`.
- [session.ts](../../lib/plotter/session.ts) (14.2 kB, B2a, B2c): per-figure state (D41) `PlotterSession` / `FigureState` (document undo, view, zoom history, cursors, selected trace), pure `reduceSession` with gesture (and `liveEdit`, B2c: opens a gesture if none runs, then updates), view, undo/redo (`feedback` for D37) and replace/load actions, `figureForRender`, `editLabel`, `POINTER_DRAGS` / `dragLabel` (what each pointer drag does to undo); the page's reducer since B2b (`components/Plotter/usePlotterSession.ts`).
- [undoLabels.ts](../../lib/plotter/undoLabels.ts) (B2b): `figurePatchLabel` (the undo label of a panel's `FigureConfig` patch: add, delete, edit of markers, annotations, regions; legend move; limits; else "Edit figure"), `changedCanvasItems` (the items an Undo or Redo flashes, D37), `gestureLabel` (a canvas gesture's label named after its marker or region).
- [workspace.ts](../../lib/plotter/workspace.ts) (12.2 kB): `.ysplot.json` `serializeWorkspace` / `deserializeWorkspace` (`ysplot-v1`; also reads v2, merged; not used by the page since B2b; no validation of traces and figure, F30; old legend names read as new ones, B1); B2a `serializeSession` / `deserializeSession` (`ysplot-v2`: figures by id with document and view apart; v1 upgraded to one figure `fig1`); `localStorage` autosave `ys.plotter.autosave.v1` for ≤ 60 000 points (B2b: `saveSessionAutosave` / `loadSessionAutosave` write and read the session as `ysplot-v2` under that key); style presets `ys.plotter.stylePresets.v1`.
- [legend.ts](../../lib/plotter/legend.ts) (3.2 kB, B1): `LEGEND_POSITION_OPTIONS` (every `LegendPosition` with its label key), `normalizeLegendPosition` / `normalizeFigureLegend` (old `top-right` … `hidden` → new names; used by `deserializeWorkspace` and the style presets), `legendPositionShown`, `legendPositionPatch`.
- [idbAutosave.ts](../../lib/plotter/idbAutosave.ts) (2.3 kB): IndexedDB `yotasage_plotter_studio_v1` / store `sessions`, `saveAutosaveJson` / `loadAutosaveJson` (stores a JSON string; falls back to `localStorage` `ys_plotter_autosave_v1`) (F4).
- [csvMapper.ts](../../lib/plotter/csvMapper.ts) (9.1 kB): `inspectDelimitedText` (preview, delimiter and decimal guess), `parseDelimitedWithMapping` (chosen columns, synthetic time from a sample rate), `parseTimestampSeconds`.

## lib/plotter/ — layout and rendering

- [layout.ts](../../lib/plotter/layout.ts) (29.2 kB): `computePlotLayout` (subplots, domains, auto limits incl. the zoomed Y scan F7), `applyTraceTransforms` (copies arrays, F6), ticks (`niceLinearTicks`, `niceLogTicks`, `buildRemappedTicks`, `formatTickValue`), `mapValueToPx` / `mapPxToValue`, `decimateSeries` (pyramid, F8), `applyPartialLimits`, `pickModeTrace` (the trace Histogram and Eye draw: `figure.histogram.traceId` / `figure.eye.traceId`, else the first visible; put first in the layout, B1); bounds cache `ARRAY_BOUNDS_CACHE`.
- [pyramid.ts](../../lib/plotter/pyramid.ts) (5.5 kB): min/max pyramid `buildMinMaxPyramid`, `getOrBuildPyramid` (WeakMap on the `Float64Array`), `decimateWithPyramid`.
- [engine.ts](../../lib/plotter/engine.ts) (37.0 kB): `renderPlotBaseCanvas` (grid, axes, traces, modes incl. histogram/XY/digital), `renderPlotOverlayCanvas`, `renderPlotCanvas`; histogram and eye draw the subplot's first trace, the chosen one (F15, B1).
- [engineExtras.ts](../../lib/plotter/engineExtras.ts) (20.6 kB): `drawEyeSubplot` (`traces[0]`, the chosen trace), `drawMiniFftSubplot`, `drawFillBetweenBands`, `drawScientificFitOverlay`, `drawProtocolDecodersOverlay` (decodes per paint, F9), `drawHorizontalYCursors`.
- [overlayRenderer.ts](../../lib/plotter/overlayRenderer.ts) (25.3 kB): overlay drawing: hovered trace, markers and annotations, spans, cursor snap dots, transient drafts (`CanvasOverlayState`, `roundedRectPath`).
- [richText.ts](../../lib/plotter/richText.ts) (4.5 kB): `V_{out}`-style rich text: `parseScientificRichText`, `expandScientificSymbols`, `measureRichTextCanvas`, `drawRichTextCanvas`, `renderRichTextSvgInner`.
- [eyePersistence.ts](../../lib/plotter/eyePersistence.ts) (6.8 kB): eye heatmap image, palettes, mask polygon and test.

## lib/plotter/ — interaction and analysis

- [interaction.ts](../../lib/plotter/interaction.ts) (33.8 kB): hit tests (cursor, span, marker, annotation, trace, axis strip), `snapPointToTrace`, `findSubplotAtPx`, box zoom, `computeLegendBox` (every analog lane's traces, lane by lane with `itemY` rows and `separators`, B1), `hitTestLegendItem`.
- [cursors.ts](../../lib/plotter/cursors.ts) (13.7 kB): cursor model and operations: create at pointer, resolve descriptors, list visible, hit test, update, remove.
- [extrema.ts](../../lib/plotter/extrema.ts) (6.2 kB): peak/pit search, `nearestIndexAtX`, threshold crossings, auto mid threshold.
- [measurements.ts](../../lib/plotter/measurements.ts) (13.9 kB): `computeWaveformMeasurements` (Vpp, rms, frequency, rise, fall, …), `computePropagationDelay`, `computeEyeDiagram`, `sampleAtX`.
- [stats.ts](../../lib/plotter/stats.ts) (8.9 kB): `computeStats` (copies and sorts for percentiles), `computeHistogram`, `computePolynomialRegression` (still used by exporters, F19), `evaluatePoly`.
- [curveFit.ts](../../lib/plotter/curveFit.ts) (9.7 kB): `computeScientificFit` (polynomial, exponential, Gaussian, damped sine, power; residuals).
- [miniFft.ts](../../lib/plotter/miniFft.ts) (3.7 kB): `computeMiniFft` for the inset.
- [decoders.ts](../../lib/plotter/decoders.ts) (7.3 kB): `sliceAnalogToDigital`, `decodeUart`, `decodeSpi`, `decodeI2c`, `decodeCan`.
- [formulaInsert.ts](../../lib/plotter/formulaInsert.ts) (3.6 kB, B1): `formulaRefForSignal` (the name a signal chip inserts: bare when `math.ts` reads it as one identifier, else quoted, else `c<n>`), `insertSignal` (at the caret), `insertFunction` (wraps the selection).
- [math.ts](../../lib/plotter/math.ts) (24.4 kB): formula parser and evaluator for derived traces (`evaluateWaveformExpression`, SI suffixes such as `meg`; no `eval`), `alignChannelToX`.

## lib/plotter/ — export and workers

- [escape.ts](../../lib/plotter/escape.ts) (13.4 kB, B3a): every escaping and validation function the exporters use for document values (security.md §3): `pyStr`, `pyNum`, `pyColour` (X1); `texText`, `texRuns` (X2); `xmlText`, `xmlAttr` (X3); `pdfText` (X4); `csvCell` (X5: formula prefix and quoting); `parseColour`, `safeColour`, `colourHex`, `colourHex6`, `colourRgb01`, `finiteOr`, `oneOf`; `cleanForExport(traces, figure)`, which each exporter calls first (colours validated, numbers finite, annotation enums checked, inputs untouched). Imports only types; `richText.ts` imports `xmlText` from it.
- [exporters.ts](../../lib/plotter/exporters.ts) (6.9 kB): PNG export and clipboard copy, delimited export (header cells through `csvCell`), matplotlib ZIP bundle, `PHYSICAL_SIZE_PRESETS`, `triggerDownload`.
- [exportSvg.ts](../../lib/plotter/exportSvg.ts) (33.7 kB): `exportPlotSvg` (own walk of the figure; inputs through `cleanForExport`, text through `xmlText` since B3a).
- [exportPdf.ts](../../lib/plotter/exportPdf.ts) (25.4 kB): `exportPlotPdf` (own walk; skips outside-top legends, F19; inputs through `cleanForExport`, text through `pdfText` and pdf-lib's own string encoding, colours through `colourRgb01`).
- [exportCode.ts](../../lib/plotter/exportCode.ts) (19.4 kB): `exportPlotTikz` (`texText`, rich labels through `texRuns`, `colourHex6`) and `generateMatplotlibCode` (`pyStr`, `pyNum`, `pyColour`); generated column names `y_1`, `y_2`.
- [worker.ts](../../lib/plotter/worker.ts) (3.2 kB): worker entry: `parseBuffer` (raw, npy, npz, wav, vcd, text), `parseText` (with CSV mapping), `evalMath`; replies not transferred (F11).
- [workerClient.ts](../../lib/plotter/workerClient.ts) (4.7 kB): `parseWaveformFileAsync`, `parseWaveformTextAsync`, `evaluateExpressionAsync` (promise wrappers, fallback without a worker).

## lib/waveforms/ — loaders (shared with the FFT tool)

- [types.ts](../../lib/waveforms/types.ts) (5.9 kB): `WaveformDataset`, `WaveformChannel`, `DigitalTrack`, `WaveformFormat`, `ParseOptions`, `makeWaveformId`, `inferUnitFromName`, `estimateSampleRate`.
- [loaders.ts](../../lib/waveforms/loaders.ts) (25.3 kB): `parseDelimitedText` (delimiter and decimal-comma detection), `parseJsonWaveform`, `parseTouchstoneText` (`.s1p`–`.s8p`), `parseNpyBuffer`, `parseNpzBufferAsync` (fflate `unzipSync`, no limits, F34), `parseWavBuffer`, `parseWaveformText`, `parseWaveformFile`.
- [spiceRaw.ts](../../lib/waveforms/spiceRaw.ts) (11.3 kB): `parseSpiceRawBuffer` (LTspice/ngspice ASCII and binary `.raw`, real and complex).
- [vcd.ts](../../lib/waveforms/vcd.ts) (8.7 kB): `parseVcdText`, `vcdValueToNumber`, `formatDigitalValue`.
- [handoff.ts](../../lib/waveforms/handoff.ts) (4.6 kB): `saveFftHandoff` / `consumeFftHandoff`: sends a trace to the FFT tool through `localStorage`.

## Tests

- [plotter.test.ts](../../lib/plotter/plotter.test.ts) (20.2 kB, 10 tests): CSV/TSV, SPICE `.raw` (ASCII and binary, real and complex), VCD, JSON, Touchstone, NPY, WAV readers; formula evaluator; statistics and regression; measurements; layouts, decimation and exports for every preset; cursor snapping; tick formats.
- [studio.test.ts](../../lib/plotter/studio.test.ts) (18.1 kB, 13 tests): extrema and threshold search, pyramid peaks, eye heatmap and mask, propagation delay, decoders, formula extras, the five curve fits, mini FFT, rich text, multi-port Touchstone, studio helpers, multi-cursor engine.
- [upgrades.test.ts](../../lib/plotter/upgrades.test.ts) (22.6 kB, 14 tests): SI number parsing, theme resolution, `decimateSeries`, DSP filters, history and zoom history, CSV mapper, workspace round trip, span export in all four exporters, span and cursor hit tests, marker labels, cross-subplot box zoom, view reset.

- [history.test.ts](../../lib/plotter/history.test.ts) (21.1 kB, B2a, 10 tests, about 0.2 s): undo stack gestures and limit, seeded property tests of the session (N Undos return the first document, Redo the last, labels in order, no entry without a change, cancel restores, view and cursors never touch undo), F2/F3 on the engine, per-figure routing, view split/merge, v1 workspace upgrade and v2 round trip, drag labels translated.
- [escape.test.ts](../../lib/plotter/escape.test.ts) (7.8 kB, B3a, 10 tests): `pyStr` read back for hostile strings, `pyNum`, colour forms and fallbacks, TeX specials and control sequences, rich runs, XML text and attributes, `pdfText`, `csvCell` prefix and quoting, `cleanForExport` without touching its inputs.
- [fixes.test.ts](../../lib/plotter/fixes.test.ts) (B1, 6 tests): legend positions and old names (also through a workspace), legend corners, one legend over stacked lanes, the Histogram/Eye trace, chip names the formula reader accepts and inserts at the caret.

Run by `npm test` (`scripts/run-unit-tests.mjs`).

- **Harness** `scripts/harness/plotter/` (S1a): `npm run fixtures`, `npm run real`, `npm run check` (readers on every fixture, history and drag properties, transforms, pyramid, FFT handoff, export escaping, workspace and archive limits, with F30 and F34 as expected failures (F31–F33 pass since B3a); F2/F3 on the engine API pass since B2a); files in [modules-harness.md](modules-harness.md), fixtures in [test-files.md](test-files.md). The browser part (`npm run ui`, `npm run perf`) is S1b.
