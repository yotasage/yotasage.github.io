# Plotter: notes of P3c (the page on the data host)

## P3c1: frames, layout snapshot, load and autosave through the host

**What changed.** `components/Plotter/usePlotHost.ts` (`usePlotHost()`, `PlotHostLink`) opens the host once per page
with `openDataHost({ forceLocal })` (`WorkerHost` when `OffscreenCanvas` with `transferToImageBitmap` and a module
worker exist and the worker answers `ready { offscreen: true }`; `LocalHost` otherwise or with `?plotterHost=local`).
`PlotterTool` hands it the datasets, trace configs, figure and site theme on every render (`setInputs`); a microtask
after the commit posts new dataset objects (`dataset`), removed ids (`remove`) and a `doc` only when the document part
changed (`splitFigureView`; the figure compared key by key, `subplotConfigs` by value), so a pan posts frames only.
The stage asks for a frame (`requestFrame { size, dpr, hoveredTraceId, cursors }`) on the same dependencies as its old
direct base draw; the link keeps one frame in flight and sends the newest waiting request when the reply comes (a
reply lost for 3 s frees the slot). Worker bitmaps are presented in the next animation frame (older unseen ones
closed); `LocalHost` frames (its reused canvas) as they arrive. The presenter draws the bitmap on the base canvas,
sets `layoutRef` from `layoutOfSnapshot(frame.layout, page traces by id)` and draws the overlay in the same task.
Limits and cursor positions that are not finite (F44's all-NaN X) are left out of the frame, which `checkRequest`
would otherwise refuse silently (the old picture stayed on the screen). Files and pasted or mapped CSV are read by
the core (`load`); the autosave is `store.restore` at start (the old `localStorage` texts posted as `legacy`; no
storage: the page reads them itself) and `store.save { serializeSessionMeta(session, []), datasetIds }` 800 ms after a
change (the small `localStorage` copy when it fails; legacy keys removed on `clearedLegacy`). `idbAutosave.ts` is
deleted; `check-autosave.mjs` builds the old writer's manifests from `storage/datasets.ts`.

**Shims left (each to go).**
- `datasetCopy { job, datasetId }` → `datasetCopy { job, dataset }` (protocol.ts, core.ts, `PlotHostLink.copyOf`):
  after `load` and `store.restore` the page receives a copy of the dataset (the core's own object on `LocalHost`)
  for the readers still on the page. Removed by P3c3 when the last reader is gone.
- The page keeps `PlotDataset` arrays and posts them with `dataset` (cloned into the worker): `useResolvedTraces`,
  the overlay's cursor values, `usePlotCanvasPointer` (hit tests, snapping, HUD), `AnalysisPanel`/`useAnalysisResults`,
  minimap, matrix, marker placement (P3c2) and the data table, exports, copy PNG, FFT handoff, workspace file (P3c3).
  **Consequence: with the worker every dataset is held twice; B-MEM measured 20.9 MB per M samples per channel
  (window 418 MB + worker 418 MB on gen-10M-4ch), over its 10.5 MB budget, until those readers move.** `LocalHost`
  shares the arrays (memory as before).
- Formulas still run on the page (`evaluateExpressionAsync` over the signal catalog aligned across datasets); the
  core's `formula` reads one dataset's channels only, so moving them needs the catalog alignment in the core (P3c2).
- The presenter does not yet move the last frame during a gesture (`movedFrameTransform`); pans showed no need
  (B-PAN p95 4.1 ms).

**How the ui suite runs with each host.** `npm run ui` uses the worker; `PLOTTER_HOST=local npm run ui` opens
`/plotter/main?plotterHost=local` (`ui-lib.mjs` `HOST`, `ROUTE`). `openArea` refuses a page whose
`window.__plotter.kind` is not the wanted host. `window.__plotter = { kind, whenIdle }` is set by `usePlotHost`;
`whenIdle()` resolves once the core is idle and the newest frame is presented (40 rounds at most). `frames()` and
`snap()` in `ui-lib.mjs` wait for it (15 s cap).

**Measured.** ui: worker 136 PASS, 0 FAIL, 7 NOTE; local 136 PASS, 0 FAIL, 7 NOTE (F44 stays XFAIL). Screenshots
against `P3c1-before` (4ccf620): every shot byte-identical except the `loading` shots (skeleton shimmer) and the
contact sheets that contain them. perf: B-PAN p95 4.1 ms, B-HOVER p95 3.1 ms, B-MEM 20.9 MB (over, see above).

## P3c2: pointer, hover, gestures and the Analysis panel through the host

**What changed.** The page no longer computes over samples for these readers:
- **Analysis and Matrix** (`useHostJob.ts`): measurements, delay, eye, statistics and fit (`useAnalysisResults`) and
  every Matrix row (`matrixRow`) are `analyse` jobs, which the core runs in slices (P3b4). `PlotHostLink.analyse`
  waits for the core's revision of the trace's dataset (from `meta`; a posted dataset clears it until its `meta`
  comes), asks again once on `stale`, and sends `cancel` for a job whose key is no longer wanted (tab closed, range
  moved). Results are cached on the page by the key's JSON, the page's dataset token (`dataToken`) and the trace
  config (96 entries); cells show nothing (panel) or "…" (matrix) while a job runs. The fit is posted without
  `evaluate`, which the panel never called.
- **Queries** (`hostQuery.ts` `QueryLane`): `hover` and `cursors` each keep one query in flight, because the core keeps
  only the newest pending one and would never answer a replaced one; each consumer has one waiting request (a newer
  one replaces it). Pointer moves are sent from an animation frame (at most one per frame), clicks at once.
- **Pointer** (`pointerHover.ts`): the HUD, marker preview and hovered trace follow the move's reply; a marker pin
  drag and a cursor's snapped trace (closest mode) are applied when the reply comes; a click (new marker, trace
  select and drag, the `m` key, the context menu) uses the latest move's reply when it was for the same place, else
  asks and waits. When the reply comes after the pointer is up, the trace is selected but no drag starts. The snap
  dots of the A/B cursors use the `cursors` answer (consumer `overlay`); the Measurements tab's readout and cursor
  table use it with `rows` (consumer `panel`).
- **Moved frames**: the link keeps the last presented frame and the X view it was asked for; when the page's X view
  changes, the next animation frame presents that frame moved (`presentMoved`: identity first, so margins and labels
  stay, then per subplot clipped, cleared and drawn with `movedFrameTransform`), and the overlay is drawn on a layout
  whose X domain is the new view. A newer frame wins. X only: Y moves and log X wait for the frame.
- `usePlotCanvasPointer.ts` went from 39.7 to 38.9 kB (the context menu and new-marker code moved out);
  `updateHoverHudDom` is gone from `canvasPointerHelpers.ts`.

**A/B against 285465c** (`npm run perf <base> --only B-PAN,B-PAN-W,B-HOVER,B-LONG --runs 1`, `next start` builds,
P3c2 on 3026 and 285465c in `.ab-head` on 3028, interleaved new, old, new, old; main-thread work per frame):

| Row | P3c2 (two runs) | 285465c (two runs) | Budget |
|---|---|---|---|
| B-PAN p50 / p95 | 2.2 / 3.1; 2.0 / 3.0 ms | 2.0 / 3.6; 2.2 / 3.8 ms | p95 ≤ 8 |
| B-PAN-W p50 / p95 | 1.7 / 2.7; 1.7 / 2.9 ms | 1.7 / 2.7; 1.9 / 2.9 ms | p95 ≤ 8 |
| B-HOVER p50 / p95 | 1.6 / 2.5; 1.8 / 2.3 ms | 1.4 / 2.0; 1.7 / 2.2 ms | p95 ≤ 4 |
| B-LONG | 0 long tasks; 0 long tasks | 10 (max 503 ms, 2.3 s); 9 (max 501 ms, 2.1 s) | none > 50 ms |

All four pass. B-LONG went from about ten tasks of up to 0.5 s (the Analysis tabs' computations) to none. B-HOVER is
about 0.2–0.3 ms higher at p95 (the reply's HUD write comes in a later task of the same frame), well inside budget.

**Left on the page's arrays for P3c3** (with the `datasetCopy` shim and the page's `PlotDataset` arrays, so B-MEM stays
over budget with the worker): the minimap (`OverviewMinimap.tsx`, `traceSeries` over the pyramid and the dots of an
unsorted axis; to become a small worker frame, progressive while `built` grows, not done in P3c2), the Y-cursor
defaults and the edge jump of the Measurements tab (`rangeYMinMax`, `findNextThresholdCrossing` in
`AnalysisPanel.tsx`), `useResolvedTraces` (the traces the page hands to the layout snapshot and the configs), the data
table, exports (SVG, PDF, PNG copy, and `drawCursorSnapDots` without `cursorSamples` in the export overlay), the FFT
handoff, the workspace file, formulas (`evaluateExpressionAsync`), `PlotStageFooter.tsx` and
`usePlotterStudioHelpers.ts`.

**Measured.** ui: worker 136 PASS, 0 FAIL, 1 XFAIL, 7 NOTE; local 136 PASS, 0 FAIL, 1 XFAIL, 7 NOTE. `npm run check` 147 PASS, 0 FAIL.
Screenshots (`npm run shots P3c2` against `P3c1`): byte-identical except the `loading` shots (shimmer), the contact
sheets, and the 1440 `analysis` and full-page `example` shots, which differ only in the footer's commit and hash. A
first run found the cursor readout and cursor table missing: queries asked before the host was attached were
dropped; a lane now waits for the host (`whenHost`) instead.

## P3c3a: minimap, Y cursors, footer, Studio helpers and formulas through the host

**What changed.** These page readers no longer touch samples:
- **Minimap**: a `minimap { seq, size, dpr }` query (lane `minimap` in hostQuery.ts, which posts the datasets and
  document first). The core draws `lib/plotter/render/minimap.ts` (the former page drawing, moved as it was) on
  `CoreEnv.minimapSurface` (`LocalHost` gives it a canvas of its own, as its frame canvas is the last presented frame)
  and answers `minimap { bitmap, range, built }` (checked like a frame: an `ImageBitmap` of the requested device size).
  The page asks when the traces, theme, metadata or its size change, and again on the next `progress` while
  `built` < 1; it draws the bitmap and places the window by `range` (hidden when null). Frames already complete a
  pyramid in place when they need it, so in practice the first picture is complete.
- **Measurements tab**: the Y-cursor defaults are a `rangeY` job (asked only when a cursor is not placed) and the edge
  jump an `edge` job (`params.at { x, edge }`: rangeY, then the crossing of the mid level right of cursor A).
- **Footer**: the cursors' values come from the `cursors` lane (consumer `footer`), the point count from the core's
  `meta` (`useHostMetas`, `traceCount`). The file ingest places the cursors from `meta.time.first`/`last` (new).
- **Studio helpers**: Pin peaks (`peaks`, sliced), the rise-time note (`riseNote`), the marker's extremum jump
  (`extremum`) are `analyse` jobs; the digital slice is `sliceDigital` (the core adds the dataset, the page takes its
  copy through the shim). `usePlotterStudioHelpers.ts` reads no samples.
- **Formulas**: `formula { expression, datasetId, datasetIds, store }` builds the catalog over every dataset in the
  page's order and the document's traces and aligns each name the expression reads to the target's times
  (`studioJobs.ts`); a re-evaluated channel keeps its place and name. The page posts the text and takes the new
  revision's copy. `studioJobs.test.ts` checks the values equal the former page alignment, across two datasets with
  other times and a transformed trace; the ui `panels` area checks the chips' formula. `evaluateFormula` is gone;
  `lib/plotter/worker.ts` (`evalMath`) and `workerClient.ts` are no longer used by the page (P3c3b may delete them).
- `useResolvedTraces` reads no samples itself; its traces keep the arrays only for the readers below.

**Readers left for P3c3b** (with the `datasetCopy` shim, `usePlotHost.ts` `copyOf`): the data table and its CSV
(`DataTableDrawer.tsx:31, 38, 50, 52, 142`); exports (`ExportModal.tsx:92, 118, 156, 183, 201`, through
`exporters.ts`/`engine.ts`, the export overlay's snap dots at `engine.ts:112`); the code preview of the Figure & code
tab (`StyleAndAxesPanel.tsx:91`, `generateMatplotlibCode`); copy PNG (`PlotterTool.tsx:540`); the FFT handoff
(`PlotterTool.tsx:552`); the workspace file (`usePlotterSession.ts:247`, `serializeSession`); the Matrix's visible
filter (`MultiTraceMatrix.tsx:38`, `traceLength`: a count, `traceCount` fits).

**Measured.** ui: worker 136 PASS, 0 FAIL, 1 XFAIL (F44), 7 NOTE; local the same. `npm run check` 147 PASS, 0 FAIL.
Unit tests pass (`studioJobs.test.ts` 3 new). Screenshots (`npm run shots P3c3a` against `P3c2`): byte-identical except
the `loading` shots (shimmer), the contact sheets, and the 1440 `analysis` and full-page `example` shots, which differ
only in the footer's commit and hash (bounding box of the change at the bottom row); the minimap is the same in every
shot. perf (one run, `next start` build): B-PAN p95 3.1 ms PASS, B-HOVER p95 2.6 ms PASS, **B-LONG OVER: one long task
of about 190 ms (three runs: 188–209 ms) in the Analysis tabs step**. A CPU profile of that step shows
`PyramidBuilder.advance` on the main thread: the Figure & code tab's code preview (`StyleAndAxesPanel.tsx:91`) builds
the page copy's pyramids on first use. Until P3c3a the page's minimap built them while the file loaded (before B-LONG
starts counting). It goes when P3c3b moves the code preview to `series`. Moving the build back onto the load would only
hide it.
