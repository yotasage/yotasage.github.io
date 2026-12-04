# Plotter: module map (page)

The page, its components, styles and text, as of commit `1fa5977` (2026-12-04). Logic is in [modules.md](modules.md). Files over 30 kB are read in parts (outline first). The `data-testid`s named here are what the harness drives.

## Page

- [pages/plotter/main.tsx](../../pages/plotter/main.tsx) (1.6 kB): `PageHead`, site header, mounts `PlotterTool`.
- Home card: entry `plotter` in [lib/ui/toolCatalog.ts](../../lib/ui/toolCatalog.ts) (accent `#059669` / `#34d399`, aliases and search keywords).

## The orchestrator

- [PlotterTool.tsx](../../components/Plotter/PlotterTool.tsx) (34.6 kB, F37): selection, panels and toasts, `resolvedTraces` and `activeTrace` from `useResolvedTraces`, labelled trace edits (`editDoc` with `plotter.edit.*`), file and paste loading, FFT handoff, workspace import and export, and the layout of every panel (`plotter-stage-row`). U1 splits it further.
- [loadErrors.ts](../../components/Plotter/loadErrors.ts) (0.8 kB, B3b): `loadErrorText(err, t, fallback)`: a refused workspace (`plotter.ws.refused.<code>`) or a file past a reader's limit (`plotter.limit.<code>`) in the page's language, anything else as the reader wrote it; used by every open, paste and CSV-mapping handler of `PlotterTool.tsx`, which also adds "N values … were reset" to the "Restored session" toast.
- [usePlotterSession.ts](../../components/Plotter/usePlotterSession.ts) (12.8 kB, B2b, B2c; B3b: `loadWorkspaceText` returns `{ repairs }`): the document, view and undo state as `useReducer(reduceSession)` with the datasets beside it; `figure` = `figureForRender` of the active figure; `updateFigure(patch, label?)` (label from `figurePatchLabel` when not given), `editDoc` (both `liveEdit` while a field types or slides, through `useFieldCommits`; Undo/Redo commit an open field edit first; Ctrl+Z in a text field stays the field's own), cursors, selected trace; Undo/Redo, zoom back/forward and their keys; the D37 status line (2 s) and the 150 ms flash of the touched items (none with reduced motion); the `DragSink` (`begin`/`update`/`commit`/`cancel` for gestures, `view`/`viewCommit` for pans, `nudge` for wheel, pinch and minimap: the view at once, one zoom entry after a 400 ms pause); `replaceWorkspace`, `loadWorkspaceText`, `workspaceJson` (`ysplot-v2`); the autosave (P1b, F4: 800 ms after a change the timer builds only `serializeSessionMeta`; `saveAutosave` writes new datasets natively, the small `localStorage` copy only without IndexedDB) and its restore (`loadAutosave`, any older form, checked by `deserializeSession`; saving starts once the restore has finished).
- [useFieldCommits.ts](../../components/Plotter/useFieldCommits.ts) (4.9 kB, B2c, BL224): one undo entry per field commit for every panel without touching them: `live()` is true for an edit made during a field's `input` event (read from `window.event`), which then opens or extends a gesture; listeners on the document commit it on `focusout`, Enter, a slider's pointer release (keyboard steps wait for blur or Enter) or a colour input's `change`, and cancel it on Escape; `flush()` commits it (before Undo/Redo); `isTextEntry(el)` tells the fields that keep their own keys.
- [useResolvedTraces.ts](../../components/Plotter/useResolvedTraces.ts) (1.4 kB, P1a): `resolvedTraces` from a `TraceResolver` kept in a ref, with only `[datasets, traces, waterfallOffset]` as inputs (never the view), and `activeTrace`; both keep their identity during pans and zooms (F5).
- [usePlotterStudioHelpers.ts](../../components/Plotter/usePlotterStudioHelpers.ts) (19.2 kB; P2c: datasets are `PlotDataset`s, the formula catalogue's signals materialise their arrays only when an expression reads them): pure helpers for the orchestrator: `mergeParsedDatasetsBatch`, `buildStudioCommands` (plotter palette), `buildSignalCatalog`, `buildPeakMarkers`, `computeJumpedMarker`, `duplicateCanvasItem`, `buildSlicedDigitalDatasetAndTrace`, `buildRiseTimeNote`, `buildCursorSpan`, `resolveStudioGridClass`.

## Canvas stage

- [usePlotHost.ts](../../components/Plotter/usePlotHost.ts) (P3c1): `usePlotHost()` → `PlotHostLink`: opens `WorkerHost` or `LocalHost` (`?plotterHost=local`), `setInputs(datasets, traces, figure, isSiteDark)` (posts `dataset`/`remove` and `doc` in a microtask), `requestFrame` (one in flight, newest wins), `setPresenter` (the stage draws the bitmap and the overlay), `load`, `restore`, `save`, the temporary `datasetCopy` shim, `whenIdle`, `window.__plotter`. The stage's base canvas shows the core's frames and `layoutRef` comes from the frame's layout snapshot. `usePlotterSession(plotHost)` restores and autosaves through it (notes-P3c.md).

- [PlotCanvasStage.tsx](../../components/Plotter/PlotCanvasStage.tsx) (31.6 kB): base and overlay canvases (`plotter-canvas-stage`, `plotter-canvas`), redraw scheduling, the `history` prop (`StageHistory`: Undo/Redo, zoom history, the status line `plotter-undo-status` in the hint strip, the flash drawn as extra selected items, the drag sink; wheel, pinch and minimap call `nudge`), keyboard handler (tools `1`–`7`, `V`/`H` by pointer position F29, `C`, `G`, `S`, `F`, `R`, `M`, `?`, Ctrl+K F21, Ctrl+Shift+C, Delete, Escape), drop overlay, inline title and axis-label editing, minimap.
- [usePlotCanvasPointer.ts](../../components/Plotter/usePlotCanvasPointer.ts) (39.7 kB, near the cap): every pointer gesture: pan, axis pan, box zoom, cursors, markers, annotations, legend, dividers, spans, trace drag between lanes. B2b: a drag whose `POINTER_DRAGS` kind is `gesture` opens one at pointer-down (`gestureLabel`), moves call `drag.update`, pointer-up `drag.commit`; pans call `drag.view` / `drag.viewCommit`; Escape (its own window listener) and pointercancel call `drag.cancel` (F2).
- [canvasPointerHelpers.ts](../../components/Plotter/canvasPointerHelpers.ts) (7.4 kB): `panDomainByPixels`, `zoomDomainAroundPx`, `buildYLimitPatch`, `computeAlignmentSnap`, `updateHoverHudDom`, `resolveIdleHoverCursor`.
- [OverviewMinimap.tsx](../../components/Plotter/OverviewMinimap.tsx) (9.2 kB): overview strip with the visible window (`plotter-overview-minimap`); since P1b (F12) a `ResizeObserver` and a resolution media query redraw it sharp at its CSS size × device pixel ratio; since P2c the X range is `traceXRange`, the Y range `traceYRange`, a sorted X axis is drawn as lines through `traceSeries` (no copies) and an unsorted one as dots (at most 4000 per trace, strided, `traceTimeAt` / `traceValueAt`).
- [AxisPopover.tsx](../../components/Plotter/AxisPopover.tsx) (5.6 kB): limits and scale on double-click of an axis (`plotter-axis-popover`); typed X and first-lane left Y limits are home limits (document edits, B2b), other axes set the view.
- [CanvasContextMenu.tsx](../../components/Plotter/CanvasContextMenu.tsx) (7.2 kB): right-click menu.
- [FloatingSelectionBar.tsx](../../components/Plotter/FloatingSelectionBar.tsx) (10.7 kB): movable bar for the selection: colour, peak/pit jumps (`plotter-floating-selection-bar`).

## Bars around the canvas

- [PlotStageToolbar.tsx](../../components/Plotter/PlotStageToolbar.tsx) (13.4 kB): two-row toolbar: left drawer toggle, mode, theme, snap, Undo/Redo (`plotter-undo`, `plotter-redo`; tooltips name the step, B2b), reset view (`plotter-reset-view`, own icon since B1), fullscreen, shortcuts.
- [CanvasToolRail.tsx](../../components/Plotter/CanvasToolRail.tsx) (3.0 kB): vertical tool rail with its own snap toggle (`plotter-tool-rail`, `plotter-snap-toggle`).
- [PlotStageFooter.tsx](../../components/Plotter/PlotStageFooter.tsx) (17.5 kB): inline annotation bar (`plotter-inline-annot-bar`) and readout bar with active trace and limits (`plotter-readout-bar`).

## Side panels

- [TracesAndInspectorPanel.tsx](../../components/Plotter/TracesAndInspectorPanel.tsx) (38.5 kB): left sidebar with tabs Data, Traces, Inspector (`sidebar-tab-*`); the left Inspector (swatch picker, opacity, marker size, formula, text box style).
- [DataSidebarPanel.tsx](../../components/Plotter/DataSidebarPanel.tsx) (13.1 kB): open files (accepts `.csv .tsv .txt .raw .vcd .npy .npz .wav .json .s1p`–`.s8p`), presets, the sample precision setting (P2c, D9: `plotter-precision-select` Auto / Always 64-bit / Always 32-bit, stored by `setPrecisionSetting`; it applies to files opened from then on, which the hint under it says: open files are not re-read), channel search, data table, workspace import (`plotter-data-panel`); each dataset lists its samples, format, precision (`dataset-precision`) and, for a uniform axis with a non-zero `maxError`, the largest time difference (`dataset-max-error`); the Open files button reads "Opening…" while busy (F46, B1).
- [RightInspectorPanel.tsx](../../components/Plotter/RightInspectorPanel.tsx) (27.6 kB): right Inspector with Properties and Style tabs: native colour input, deskew, gain, offset, fill-between, slice to digital, peak/pit jumps, cursor settings (`plotter-right-inspector`).
- [SpanInspector.tsx](../../components/Plotter/SpanInspector.tsx) (6.7 kB): span label, opacity, follow cursors, delete.
- [StyleAndAxesPanel.tsx](../../components/Plotter/StyleAndAxesPanel.tsx) (32.7 kB): figure style, axes, legend list from `LEGEND_POSITION_OPTIONS` (`plotter-legend-position`, B1), mode settings (with `ModeTracePicker` in Histogram and Eye), theme, bookmarks, Python code preview; mounted twice (F16).
- [ModeTracePicker.tsx](../../components/Plotter/ModeTracePicker.tsx) (1.9 kB, B1): the trace Histogram or Eye mode draws (`plotter-mode-trace`), set in `figure.histogram.traceId` / `figure.eye.traceId` (F15).
- [StyleExtrasSection.tsx](../../components/Plotter/StyleExtrasSection.tsx) (14.6 kB): eye render style, palette and mask, mini FFT, waterfall, decoders.

## Bottom panel

- [AnalysisPanel.tsx](../../components/Plotter/AnalysisPanel.tsx) (31.8 kB; its computations in `useAnalysisResults`, P1a): tabs Measurements, Matrix, Stats, Calc (formula field `plotter-calc-expr`; eye tiles measure the Eye mode's trace), Style (second `StyleAndAxesPanel`); fit model, eye mask badge, quick shade between cursors; computes for every tab (F10).
- [FormulaChips.tsx](../../components/Plotter/FormulaChips.tsx) (3.5 kB, B1): the Calculator's signal chips (`plotter-calc-signal-chips`, `data-ref` = the name inserted) and function chips (`plotter-calc-function-chips`): insert at the caret, wrap the selection (F18, F50).
- [MultiTraceMatrix.tsx](../../components/Plotter/MultiTraceMatrix.tsx) (6.0 kB): measurement table across traces (`plotter-multi-trace-matrix`); its window settles 120 ms after a pan or cursor drag (P1a); results cached per trace, arrays and window, the first 1M samples computed while rendering and the rest one part (statistics or measurements of one trace) per task, cells showing "…" until done (P1b).
- [useAnalysisResults.ts](../../components/Plotter/useAnalysisResults.ts) (7.8 kB, P1a, F10): the Analysis memos (readouts, measurements, delay, eye tiles on the Measurements tab; statistics and fit on the Stats tab), each run only while its tab is open and keyed on the trace arrays (P2c: `tr.x` / `tr.y` are read only while the Measurements or Stats tab is open, so the float64 copies are made only then; cursor readouts use `traceSampleAt`); the measurement range is built from bounds that settle 120 ms after the view or cursors stop (`useSettled`, `SETTLE_MS`); `rangeYMinMax` (the Y-cursor defaults and edge jumps, one pass without a sort).

## Dialogs

- [CsvImportModal.tsx](../../components/Plotter/CsvImportModal.tsx) (10.0 kB): CSV mapping: delimiter, decimal comma, columns, synthetic time, timestamps, units (`plotter-csv-modal`).
- [DataTableDrawer.tsx](../../components/Plotter/DataTableDrawer.tsx) (5.3 kB): table of the samples (`plotter-data-table-modal`).
- [ExportModal.tsx](../../components/Plotter/ExportModal.tsx) (16.9 kB): format, size preset, code preview, download (`plotter-export-modal`); the workspace format saves `ysplot-v2` through `workspace.json()` (B2b); for CSV and TSV one line (`export-csv-note`, `plotter.export.csvFormulaNote`) says formula-like names get a leading `'` (B3a, X5).
- [CommandPalette.tsx](../../components/Plotter/CommandPalette.tsx) (3.8 kB): the plotter's own palette (`plotter-command-palette`; to merge into the site's, D27).
- [ShortcutsModal.tsx](../../components/Plotter/ShortcutsModal.tsx) (4.7 kB): shortcut sheet (hand-written list; X3 generates it from the key table).
- [PlotterGuide.tsx](../../components/Plotter/PlotterGuide.tsx) (2.2 kB): short guide text on the page.

## Shared bits

- [SiNumberInput.tsx](../../components/Plotter/SiNumberInput.tsx) (8.1 kB): scrubbable number field with SI prefixes (F28).
- [ColorSwatchPicker.tsx](../../components/Plotter/ColorSwatchPicker.tsx) (3.3 kB): colour picker with colour-blind-safe swatches.
- [PlotterIcons.tsx](../../components/Plotter/PlotterIcons.tsx) (10.1 kB) and [StudioIcons.tsx](../../components/Plotter/StudioIcons.tsx) (7.0 kB): two icon sets (F35).

## Styles and text

- [styles/Plotter.module.css](../../styles/Plotter.module.css) (29.7 kB) and [styles/PlotterStudio.module.css](../../styles/PlotterStudio.module.css) (18.6 kB): about 370 uses of `var(--ds-*)` and about 50 raw colour values (to move to tokens in U-steps); dark minimap shade at `PlotterStudio.module.css:263` (F20).
- [lib/ui/i18n/plotter.ts](../../lib/ui/i18n/plotter.ts) (35.7 kB, near the cap) and [plotterStudio.ts](../../lib/ui/i18n/plotterStudio.ts) (10.4 kB): EN/NB strings; new strings go into [plotterShell.ts](../../lib/ui/i18n/plotterShell.ts) (B1: legend positions, mode trace picker, chip tooltip, "Opening…"; B2: Undo/Redo tooltips "Undo: {label}", the status line and the `plotter.edit.*` labels; B3a: the CSV/TSV formula-prefix line; B3b: `plotter.ws.refused.*`, `plotter.ws.repaired` and `plotter.limit.*`, the plain messages for refused workspaces and files).
