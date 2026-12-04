# Plotter: notes of P3b (data worker, engine)

What each P3b step left for the next. The plan is in [notes-P3a.md](notes-P3a.md) §8.

## P3b1: renderer split and layout snapshot

**Where things are.** The base layer moved out of `engine.ts` (38.4 → 11.2 kB) and `engineExtras.ts` (removed) into
`lib/plotter/render/` ([modules.md](modules.md), "lib/plotter/render/"): `base.ts` (`renderPlotBaseCanvas`),
`analog.ts`, `digital.ts`, `legend.ts`, `extras.ts`, the shared helpers in `ctx.ts`. `engine.ts` keeps the overlay
(`renderPlotOverlayCanvas`, now with `drawHorizontalYCursors`) and `renderPlotCanvas`, and re-exports
`renderPlotBaseCanvas`, so `PlotCanvasStage.tsx`, `ExportModal.tsx` and `exporters.ts` are unchanged apart from the
hover. Nothing in `render/` names `document` or `window`; the eye's persistence raster comes from
`makeScratchCanvas(ctx, …)`: an `OffscreenCanvas` when the global exists (worker, modern pages), else the document of
`ctx.canvas`. `richText.ts` takes `Ctx2D`. Every draw function takes `Ctx2D`.

**Hovered trace.** `drawHoveredTraceOverlay` left `overlayRenderer.ts`; the base draws it as `drawHoveredTrace` after
the legend when `opts.hoveredTraceId` is given. The page keeps the hovered trace in a ref as before and, when it
changes, sets the state `baseHoverId`, which redraws the base (one render later). Its emphasis is therefore under the
overlay's dynamic spans instead of over them (seen only with a cursor-following span under the hovered trace).

**Equality with the engine of 6da5f79.** `render/golden.json` was recorded before any code moved: a temporary test ran
the old `renderPlotBaseCanvas` (and `drawHoveredTraceOverlay` after it for the two hover fixtures) on the 30 fixtures
of `renderFixtures.ts` against the recording context, and stored each fixture's operation count and SHA-256. The
split renderer reproduces all 30 exactly (also compared op by op on dumps). The screenshot matrix
(`npm run shots P3b1` against `P3b1-before`, taken on a36cba5): 69 of 90 PNGs byte-identical; of the rest, in a
pixel diff, `analysis` and `example` at 1440 and the full-page `example` shots differ only in a 7 px strip of the
footer (the page's content hash, which changes with any source change), the `loading` shots in the skeleton's
shimmer animation, and the contact sheets through those; no plot pixel changed.

**For P3b2.**
- `DataCore` draws with `renderPlotBaseCanvas(surface.ctx, traces, figure, w, h, { isSiteDark, cursors,
  hoveredTraceId })` and posts `snapshotOf(layout)` with the frame. `layoutOfSnapshot(snap, tracesById)` gives the
  page a `PlotLayout` for today's overlay and hit-test code until P3c moves them onto `TraceMeta`.
- The snapshot keeps the histogram (bins, for the readout) and the eye metrics; the folded eye segments and the mini
  FFT result stay in the worker. Its size is checked under 40 kB per fixture (typical 1–3 kB).
- `XY_REDUCER` (analog.ts), the fit cache, the decoder cache and the eye's scratch canvas are module state: one per
  worker, which is what P3a §1 asks for.
- Node tests can run the renderer on `createRecordingContext(ops, undefined, dpr)`; `measureText` there is 0.6 em
  per character, so layouts in tests are deterministic but not the browser's.
- `movedFrameTransform` gives the per-axis affine move of the last frame for the presenter (P3c); it returns `null`
  for zero spans, log bounds ≤ 0 and linear↔log changes, when the presenter should wait for the next frame.

**F51 (second commit of P3b1).** The plot themes (`types.ts`) and `MONO_FONT` name the self-hosted faces first
("Inter Variable", "JetBrains Mono Variable"), the names used before after them; the matplotlib-like themes keep
"DejaVu Sans" first, so they draw in Inter only where DejaVu Sans is not installed (Windows). `render/fonts.ts` lists
the five faces with the CSS's URLs and unicode ranges (a test reads the CSS). The page awaits
`loadPlotFontsInDocument(document.fonts)` (latin and latin-ext through the sample text "Aā") before its first base
draw. **P3b2 must** call `loadPlotFontsInWorker(self.fonts, FontFace, location.origin)` in the worker before it posts
`ready` and before any `measureText`, since a worker that names a family unloaded keeps the fallback for its life.
golden.json was rewritten for F51; the dumps differ from the engine's only in `font` assignments.

## P3b2: data core, protocol, queries and analysis jobs

**Where things are.** `lib/plotter/worker/` ([modules.md](modules.md), "lib/plotter/worker/"): `protocol.ts` (types,
`checkRequest`, `checkReply`), `core.ts` (`DataCore`), `queries.ts` (moved from `interaction.ts`, which re-exports
them), `jobs.ts` (`JobQueue`), `analysis.ts`, `load.ts` (today's `parseBuffer`/`parseText`/`evalMath` as functions,
so the Node tests and `LocalHost` load too), `entry.ts` (the worker), `host.ts` (`WorkerHost`, `LocalHost`),
`spawn.ts` (`spawnDataWorker`, `openDataHost`; apart because `import.meta` cannot load in the Node tests). The page
is unchanged: it still uses `worker.ts` and `workerClient.ts`; only `interaction.ts` and `useAnalysisResults.ts`
re-export what moved.

**The protocol as built** (notes-P3a.md §2 with these changes): `dataset` (a `PlotDataset` the page made: presets,
formulas made on the page, a restored workspace; checked by `checkDataset` in its workspace form) and `idle { seq }`
(answered when no frame, query or job is left; `DataHost.whenIdle` for the harness, §7 risk 5) were added;
`cancelled { job }` is a reply of its own; `series`, `fftHandoff` and `store.*` are not built yet (`slice` is).
`cursors` asks for `rows` (the cursor table). `hover` replies with `x` (the pointer's X in the subplot under it),
`samples` (`{ traceId, y, digitalValue? }`), `snap`, `hit`. `load` replies `meta` (no bounds), then `result {
datasetId }`, then `progress { datasetId, built, n }` per pyramid step and a second `meta` with each analog channel's
`min`, `max`, `minPositive`. Analysis keys carry `params { eye?, regression? }` (cleaned as a figure's parts); the
core adds the resolved traces' dataset, channel and transform to the cache key (a transform does not change `rev`);
revisions are unique over all datasets, so a re-added id never meets an old result. A key whose `dataRev` is not the
dataset's ends in `error { code: 'stale' }`. Fit results drop `evaluate` (`postableFit`; the panel shows equation,
R², RMSE): every result is tested to survive `structuredClone`.

**Frames.** The drain renders the newest frame with `renderPlotBaseCanvas` after `setTransform(dpr)` on the
surface, as `PlotCanvasStage` does; `withView(doc.figure, frame.view)` gives the figure. The reply carries the
`LayoutSnapshot`, `ms` and `built` (pyramid progress over every analog channel); the core keeps the `PlotLayout`
for hover and cursor queries. A frame whose `docRev` has not arrived waits for that `doc`. Frames equal the direct
renderer's operations on 14 presets × 7 modes (unit test) and on 18 real files in five views (harness).

**Slices.** `JobQueue` budget 6 ms; copies and scans in steps of 2^19 samples, pyramid steps of 2^19. On
gen-10M-4ch: pyramid slices ≤ 6–8 ms (80 progress replies, 0.3 s), rangeY with a transform 6–9.4 ms (15 slices).
The computations themselves are one step each and are recorded, not split: measurements ~260 ms, stats ~280 ms, fit
~350 ms, eye ~430 ms, matrix row ~240 ms per step (NOTE lines of `check-worker.mjs`). Splitting them (moments and
fit sums in chunks, percentiles through a histogram, edge search resumable) is left for a later step; meanwhile a
hover or frame waits at most one such step. Cancel runs no further step: the generator is returned at once.

**P2c's leftovers.** Non-decreasing sampled axes count as sorted (`isNonDecreasing`, `detectTimeAxis`, `arrayAxis`;
`isStrictlyAscending` stays for `measureSpacing` and the page's own data builder); lookups equal a scan in the tests.
Zoomed log auto-Y with an offset: `windowMinMax` remembers the window's smallest positive value per complete pyramid
(16 entries) when the map can open buckets, and the worker answers it in the frame's layout (the page never scans).
`progressiveBuilder(values)` registers a `PyramidBuilder` as the cached pyramid; `getPyramid` completes it in place
when a frame needs it first; `cachedPyramid` reads progress without building.

**For P3b3.** `DataCore.addDataset`, `dataset(id)`, `rev(id)` and `meta(id, bounds)` are what storage needs; restore
can add datasets with `addDataset` and post `meta` without passing arrays through the page. `CoreEnv` has no
storage opener yet: add one (`kv.ts`) rather than a global.

**For P3c1.** Open the host with `openDataHost({ forceLocal: query has plotterHost=local })`; post `doc` once per
document revision and `frame` per view change with at most one in flight (keep the newest pending); present
`frame.bitmap` (an `ImageBitmap` from the worker; from `LocalHost` its canvas, reused for the next frame, so draw it
when it arrives); rebuild the overlay's layout with `layoutOfSnapshot(frame.layout, tracesById)`. The DPR cap of
the screen stays 2 on the page (the protocol allows 3 for export). `WorkerHost` frames must be `ImageBitmap`s of the
requested device size or they are dropped (`host.refused`). Datasets made on the page go over with `dataset`
(transfer their buffers; `LocalHost` shares them uncopied). Analysis panels: `analyse` with the key, `cancel` the old
job when a key changes; results come with their key. `npm run ui` must then run once with `?plotterHost=local`.

## P3b3: storage in the worker, copy jobs, FFT handoff split

**Where things are.** `lib/plotter/storage/` ([modules.md](modules.md), "lib/plotter/storage/"): `kv.ts` (`KvStore`,
`openIdbKv`, `MemoryKv`), `datasets.ts` (the native form moved from `idbAutosave.ts`: `manifestOf(ds, keyOf)`,
`arrayFor`, `putChunk`, `CHUNK`, and `DatasetStore`), `migrate.ts` (the pre-P1 single string, `LEGACY_LS_KEYS`),
`workspace.ts` (`WorkspaceStore`, `checkStored`). `worker/exportJobs.ts` has the `slice`, `series` and `fftHandoff`
jobs. The database, its stores and the stored form are P1b/P2c's unchanged, so autosaves written by today's page
restore under the worker and the other way round. The page is unchanged: `idbAutosave.ts` (now importing the format
code from `storage/datasets.ts`) stays its autosave until P3c1, and `saveFftHandoff` keeps its signature.

**The protocol as built.** Requests: `store.save { job, json, datasetIds }` (the workspace JSON without samples as
`serializeSessionMeta` builds it; `datasetKeys` in it is replaced by the worker with the storage keys of
`datasetIds`, in order), `store.restore { job, legacy }` (`legacy`: the page's `localStorage` texts, newest first,
at most 2), `series { job, traceIds, xMin, xMax, columns }`, `fftHandoff { job, traceId, range: [min|null, max|null],
xUnit }`. Replies: `stored { job, ms, bytes, written, clearedLegacy }` (a save replaced by a newer one before it ran
answers `cancelled { job }`), `restored { job, form: 'native'|'legacy'|'none', json, datasetIds, metas, repairs }`
(each restored dataset is also announced by `meta`, then `progress` and `meta` with bounds as any added dataset),
`series { job, series: [{ traceId, xs, ys, mode }] }` (copies, transferred), `fftHandoff { job, value:
FftHandoffBuild }`. `slice` is now a job too (copies in steps of 2^19, cancellable). Errors: `store` (no storage, a
write failed), `unknown` (an id the core lacks), `restore` (damaged autosave: nothing is added) or the
`WorkspaceError` code (`tooLarge`, `invalid`) with its params.

**Saving.** A dataset's storage key is per core revision (`d:<id>~<stamp>.<n>`), arrays keep a key per array
object, so a new revision writes only its new arrays (a formula channel: one array). Chunks are written one
transaction each; in the worker the awaits between them are the slices (no pause), on `LocalHost` each waits for
`requestIdleCallback` as P1b did. Then the workspace record, then (first save only) the old `autosave_latest`
string is deleted and `clearedLegacy` is true, then manifests and arrays not named are deleted when the set of keys
changed. Measured on `MemoryKv` only; IndexedDB timings come with P3c1's `npm run ui`.

**Restoring.** All or nothing: the workspace and every named dataset are read and checked (`checkDataset`, one
`WORKSPACE_LIMITS.maxNumbers` cap over all) before any is added; a missing manifest or chunk, a chunk of the wrong
size or type, an unreadable workspace JSON → `error`, the page starts fresh (as today). A restored dataset whose
arrays are the stored ones keeps its storage key (`adopt`), so the next save writes nothing for it. Legacy forms
(IndexedDB string, then the posted `localStorage` texts) come back as `form: 'legacy'` with their datasets checked
the same way; they are written natively by the next save.

**Found.** A dataset without analog channels restores with `precision: 'f64'` even when it was read at 32-bit
(`checkDataset` derives the precision from analog channels only); digital channels are 64-bit anyway, so only the
panel's precision label could differ. Same through `idbAutosave.ts`; not changed.

**For P3c1.** Open storage through the host (the worker's `CoreEnv.storage` is `openIdbKv`; `LocalHost` takes
`storage`). At start: read `LEGACY_LS_KEYS` newest first in `try/catch` and post `store.restore { legacy }`; on
`restored` with `json`, run `checkWorkspace` on the parsed JSON with the `metas` (datasets are already in the core;
the page never receives their arrays); on `error`, start fresh. On every change: post `store.save { json:
serializeSessionMeta(session, []), datasetIds }` (B-SAVE is the JSON build plus a post); on the first `stored` with
`clearedLegacy`, remove `LEGACY_LS_KEYS` from `localStorage`. Without IndexedDB (`error { store: no storage }`) keep
`saveSessionAutosave`'s small `localStorage` copy. Send to FFT: post `fftHandoff { traceId, range from figure.xLim,
xUnit: primaryXUnit }` and write the reply with `writeFftHandoff(value)` before `router.push`. Data table and CSV:
`slice`; SVG/PDF/code exports: `series` with the columns they use today (1200, 900, 400). Then delete
`idbAutosave.ts` and `saveAutosave`'s callers.

## P3b4: sliced analysis

**What changed.** Every analysis computation is a resumable generator in `lib/plotter/worker/` ([modules-engine.md](modules-engine.md)):
`sliced.ts` (step size, chunked copies, the quickselect), `slicedMeasure.ts` (levels, measurements, delay, eye, mask)
and `slicedStats.ts` (statistics, regression, fits). Each runs the one-step function's loops in the same order and
yields after `sliceStep()` = 2^15 elements; the state carried between chunks is the loop's own locals (sums,
moments, trapezoids, crossing lists, the partition's `i`/`j`), so no merge of partial results is needed and the
results are **bit for bit** those of `computeStats`, `computeWaveformMeasurements`, `computePropagationDelay`,
`computeEyeDiagram` + `evaluateEyeMask` and `computeScientificFit` (deep strict equality, also -0 and NaN, in
`sliced.test.ts`: 1000 random cases at step sizes 1–64; the quickselect also leaves the array in the same order).
The one-step functions stay for the page; their formatting and solving parts are shared (`polyCoeffs`,
`polyEquation`, `fmtNum`, `pointInPolygon` exported).

- **Quickselect:** the Hoare partition runs in `partitionSome`, a plain function that stops after about a step of
  elements scanned, inside a scan as well (after the first percentile a range is partly ordered and one scan crossed
  millions of elements: 7 ms steps), and resumes exactly where it was. A plain function keeps the scans as fast as
  `selectKth` (a generator with yields in the scans doubled the time). Only the typed sort of a range that stopped
  shrinking after about 2·log2 n bad pivots (an adversarial order, never seen on real data) is still one step.
- **Eye:** the folded points are two flat `Float64Array`s with segment starts (`FoldedEye`) instead of 10M numbers in
  `number[]` lists, and the top/bottom samples go to flat buffers; the lists made the collector pause 20–30 ms in the
  middle of a job.
- **Fits:** the searches (exponential candidates, 109 Gaussian and 127 damped-sine scores) need only the RMSE and no
  longer write a residual array per candidate; the same sum of squares.
- **Copies:** measurements and delay made a transformed `tr.y` in one step (15 ms); `samplesOf`/`timesOf` make it in
  steps. `COPY_CHUNK` is 2^17 (was 2^19).
- **JobQueue:** a slice stops when the elapsed time plus the predicted step passes 6 ms; the prediction is now the
  longest recent step decaying by a quarter per step, and never below `reserveMs` = 3 ms. The first step over a new
  array (a fresh copy's first touch) costs about 3 ms however cheap the steps before it were, and judging by the last
  step alone let slices reach 8–11 ms. Total job times did not change measurably (stats 250 ms, eye 490 ms).

**Longest slice per job on gen-10M-4ch** (harness `check-worker.mjs`, now PASS checks at ≤ 10 ms; before: NOTE lines,
the computation one step):

| Job | Before (P3b2) | After |
|---|---|---|
| measurements | 253 ms | 5.1 ms |
| stats | 248 ms | 5.5 ms |
| fit (poly 2) | 354 ms | 4.3 ms |
| eye (with mask) | 465 ms | 5.8 ms |
| matrix row | 241 ms | 5.2 ms |
| rangeY | 9.4 ms | 7.2 ms |
| pyramid | 6–8 ms | 6.0 ms |

The unit test on 10M samples (two channels, a new transform per job) gives 3.2–6.1 ms for every kind, delay and the
exponential fit included. **Hover during a job:** the core already answered a pending hover before the next slice;
posted as a slice starts, it is answered within 6.3–7.8 ms (unit test, a fake port with timestamps: the slice plus
the hover's own work on 10M samples), so no change to `core.ts` was needed.

**For P3c1.** Nothing new to call: `analyse` results are unchanged. The Gaussian and damped-sine fits on 10M samples
take seconds (100+ passes, as on the page today) but no longer block hover or frames.
