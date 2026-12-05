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

## P3c3b: the page without samples, exports in the core, the fallback in WebKit

**What changed.** The page keeps no sample arrays: the core owns them all.
- **Shells.** `lib/plotter/data/shell.ts`: `DatasetShell` (what the panels read: names, units, precision, source,
  warnings, a uniform axis as it is or a sampled one by its length, each channel's length, digital transitions).
  `load`, `store.restore`, `formula` and `sliceDigital` answer with shells (`datasetShell`, replacing the P3c1 shim
  `datasetCopy` in protocol.ts, core.ts and `PlotHostLink`). Datasets made on the page (the examples, a workspace file,
  the no-IndexedDB `localStorage` copy) go through `PlotHostLink.adopt(ds)`: the shell enters the page's state and the
  dataset is posted once when that shell first shows up, then dropped. A re-attached host (Fast Refresh in dev) has
  no page copy to post again; production opens one host per page.
- **Page traces.** `PageTrace` / `PageTraceResolver` (traceResolve.ts): config, kind, run label, transform, length.
  `types.ts` `TraceInfo` is the part every holder knows; `ResolvedTrace` extends it. `PlotLayout<T>` and `SubplotRect<T>`
  take the trace type, and the overlay, cursor and interaction helpers take `TraceInfo`, so the compiler found every
  reader left: the data table, the export modal, the code preview, copy PNG, the FFT handoff, the workspace file and
  the Matrix's visible filter. `drawCursorSnapDots` computes dots from samples only for traces that have them (the
  export's overlay); the page's wait for the core's `cursors` answer, as in P3c2.
- **Exports** (`export { format, figure, view, cursors, opts }` → `exported`; `worker/exportRun.ts`): PNG, SVG, PDF,
  TikZ, Python, ZIP, CSV, TSV and the modal's preview picture run the unchanged exporters over the core's traces;
  `exportPlotPng` draws on `exportCanvas` (an `OffscreenCanvas` where there is one). The modal's code preview and
  the Figure & code tab's Python preview ask for at most 6000 characters / the text (`useLatest`: one run in flight,
  the newest next). Copy PNG (toolbar, Ctrl+Shift+C, modal) puts the core's PNG promise in the `ClipboardItem`.
  An export is one step in the core: on 10M samples the worker is busy for its length (SVG 34–40 ms, PDF 225–234 ms
  in B-EXPORT), so hover and frames wait that long; slicing the exporters is left (BL).
- **Data table:** rows in pages of 256 by `slice` (cells "…" until in), transformed as `tr.x`/`tr.y` were; Copy CSV
  slices the first 10 000 rows. **FFT handoff:** `fftHandoff` then `writeFftHandoff`. **Workspace file:**
  `fullDataset(shell)` copies each dataset back by slices, then `serializeSession` as before (the file is built on the
  page, so it briefly holds the copies). **Matrix:** `PageTrace.length`.
- **Harness:** `PLOTTER_BROWSER=webkit npm run ui` (WebKit takes `LocalHost` by itself, no query flag);
  `driveFrames` also reads the core's `frame.ms` (`window.__plotter.frameTimes()`), shown by perf.mjs after the
  page's work. Unit test: exports in the core equal the exporters, a cut text keeps its length, a shell has no arrays
  and `withArrays` gives the dataset back.
- **Moved frames for Y and log X:** not done (P3c2 moves X only); no row asks for it. Left for P4/P5 if a gesture
  shows the need.

**A/B against 35070fa** (`npm run perf <base> --only B-PAN,B-PAN-W,B-HOVER,B-LONG,B-EXPORT,B-MEM,B-MEM-32 --runs 1`,
`next start` builds, P3c3b on 3026, 35070fa in `.ab-head` on 3028, interleaved new, old, new, old; main-thread work
per frame, the worker's `frame.ms` after it):

| Row | P3c3b (two runs) | 35070fa (two runs) | Budget |
|---|---|---|---|
| B-PAN p50 / p95 | 2.0 / 3.1; 1.5 / 1.9 ms (worker 1.4 / 2.3; 1.4 / 2.1) | 1.5 / 1.9; 1.5 / 2.1 ms | p95 ≤ 8 |
| B-PAN-W p50 / p95 | 2.1 / 3.2; 2.1 / 2.9 ms (worker 1.5 / 2.3; 1.6 / 2.3) | 1.9 / 2.8; 1.8 / 2.9 ms | p95 ≤ 8 |
| B-HOVER p50 / p95 | 1.8 / 2.2; 1.8 / 2.3 ms (worker 2.0 / 2.7; 2.0 / 2.4) | 2.1 / 2.7; 1.9 / 2.3 ms | p95 ≤ 4 |
| B-LONG | 0; 0 long tasks | 1 (190 ms); 1 (193 ms) | none > 50 ms |
| B-MEM 64-bit | 10.5; 10.5 MB (window +0, worker 419 MB) | 18.5; 18.5 MB (window 320, worker 419) | ≤ 10.5 |
| B-MEM 32-bit | 5.3; 5.2 MB (window +0, worker 210 MB) | 9.2; 9.2 MB | ≤ 5.5 |
| B-EXPORT SVG / PDF | 40 / 234; 34 / 225 ms, longest page task 0 | 68 / 228; 57 / 221 ms, PDF task 187 ms | ≤ 1.5 s, off the main thread |

All pass: B-LONG's last task (the code preview's pyramid build) and the page's copy of the samples are gone, and the
exports run off the main thread. B-MEM sits exactly at its budget (the pyramid and values in the worker); B-PAN's
first run was 1 ms higher at p95, its second equal to the base.

**Measured.** ui: Edge (worker) 136 PASS, 0 FAIL, 1 XFAIL (F44), 7 NOTE; Edge `PLOTTER_HOST=local` the same.
WebKit 27.2 (Playwright's build; it takes `LocalHost` by itself, `window.__plotter.kind` local): 125 PASS, 3 FAIL,
1 XFAIL, 7 NOTE. **Left (not fixed in P3c3b, budget):** (1) `keys` Ctrl+Shift+C copy PNG: no toast, as Playwright's
WebKit grants no clipboard permission (unrelated to the host); (2) `undo` marker (F2) setup: the drag does not move the
new marker in WebKit (the drag starts only when the core's hit reply comes before pointer-up, P3c2; WebKit's synthetic
mouse may release first; Edge on `LocalHost` passes); (3) `autosave`: the harness's `storedProbes` finds no dataset
manifest under a key the workspace names in WebKit's IndexedDB (a harness read racing a save, or WebKit's store: not
yet known). Each is for P4's first step to look at. Screenshots (`npm run shots P3c3b` against `P3c3a`): byte-identical except
the `loading` shots (shimmer), the contact sheets, and the 1440 `analysis` and full-page `example` shots (1440 and
390), whose only difference is the footer's commit and hash line (bounding boxes x 681–801, y 604–610 of 1000×625 and
the same row of the full pages); the export modal's preview, now drawn by the core, is the same in every shot.

## P3d: WebKit's three FAILs

`PLOTTER_BROWSER=webkit npm run ui` after P3c3b: 125 PASS, 3 FAIL. Each was looked at in WebKit 27.2 on its own.
- **Marker drag (F2, `undo`): the page.** A marker pin moves only when the core answers a move's `hover` query
  (sent from an animation frame), and only while the drag is open. Playwright's WebKit sends the eight moves and the
  release before the first frame's reply comes back, so the gesture closed with the marker where it was; in Safari a
  quick flick would end the same way, or short of the release point. Fix: `releaseMarkerPin` (pointerHover.ts) asks
  the release point's snap (the last move's reply when it was there, `hoverAt`), moves the marker, then commits the
  gesture; a release where the pointer went down only commits, so a click still adds no entry. The no-op `markerPin`
  branch of the move handler is gone and two type literals are on one line each, so `usePlotCanvasPointer.ts` did not
  grow (38 941 bytes).
- **Autosave (`autosave`): the harness.** A dump of WebKit's IndexedDB while the file is saved shows the page's order
  intact (chunks, the manifest, the workspace naming it, then the old manifests deleted). `storedProbes` read the
  workspace and each manifest in transactions of their own, so the save's cleanup could delete the old workspace's
  manifests between the two (`m` undefined); in WebKit the save runs on the page and lands in that gap. Fix: the
  workspace and its manifests are read from one transaction; a manifest it names that is missing is now its own
  failure line rather than a throw.
- **Copy PNG (`keys`, Ctrl+Shift+C): the browser.** Hooking `navigator.clipboard.write` showed the page writing a
  `ClipboardItem` whose `image/png` is the core's PNG (115 kB) and WebKit refusing it with `NotAllowedError`:
  Playwright's WebKit has no clipboard permission to grant (`ui-lib.mjs` grants none there), so the page shows no
  toast. In WebKit the check is now that the `ClipboardItem` holds an `image/png` over 1 kB, and the toast is a SKIP
  with that reason.

**Measured.** ui: WebKit 136 PASS, 0 FAIL, 1 XFAIL (F44), 1 SKIP (the copy PNG toast), 7 NOTE; Edge (worker) 136 PASS,
0 FAIL, 1 XFAIL, 7 NOTE; Edge `PLOTTER_HOST=local` the same. `npm run check` 147 PASS, 0 FAIL.
