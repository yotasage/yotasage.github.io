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
