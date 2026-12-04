# Plotter P3a: data worker and renderer (research)

Research for P3b and P3c (decision D7: one data worker holds the arrays, draws the base layer, runs analysis and saves
datasets; the page keeps metadata; without `OffscreenCanvas` the same renderer runs on the main thread). Line numbers
are as of `6da5f79`. No product code was changed.

## 1. The split by function

**W** = moves to the worker (base layer, data queries, analysis, storage). **M** = stays on the main thread (overlay,
pointer, text editing). **S** = pure helper used by both sides (no samples, no DOM).

### lib/plotter/engine.ts (38.4 kB)

| Function | Side | Why |
|---|---|---|
| `setDash` :58, `drawMarker` :65, `crisp` :55 | S | style helpers, used by base and overlay |
| `drawDigitalSubplot` :106 | W | lanes from `visibleTransitions` over the stored times |
| `drawAnalogSubplot` :232 (histogram and eye :~240–383, XY through `XY_REDUCER` :383–410, series :408, fill-between :435, fit :528, decoders :532) | W | every branch reads samples |
| `drawLegend` :537 | W | base layer; its box comes from `computeLegendBox` (S, below), so the main thread's legend hit test agrees as long as both measure text the same (they do, §3) |
| `renderPlotBaseCanvas` :636 | W | grid, ticks, labels, title, subplots, legend |
| `renderPlotOverlayCanvas` :897 | M | spans, cursors with their pills, Y cursors, markers, annotations, crosshair, transient drafts, box zoom. Two calls read samples and change: `drawHoveredTraceOverlay` (→ W, below) and `drawCursorSnapDots` (→ M with the cursor samples from the worker) |
| `renderPlotCanvas` :1054 | W | PNG export and tests: base + overlay on one context; becomes a worker `export` job later (E2) |

### lib/plotter/engineExtras.ts (22.6 kB)

| Function | Side |
|---|---|
| `getCachedScientificFit` :39, `drawScientificFitOverlay` :323 | W (fit on samples, cached per array) |
| `drawEyeSubplot` :63, `drawMiniFftSubplot` :166, `drawFillBetweenBands` :283 | W |
| `slicedSource` :385, `resolveDigitalSource` :401, `decodeCached` :425, `runDecoder` :442, `drawProtocolDecodersOverlay` :471 | W (decoders and their cache) |
| `drawHorizontalYCursors` :526 | M (overlay; no samples) |

### lib/plotter/layout.ts (26.1 kB)

| Function | Side |
|---|---|
| `formatTickValue` :115, `niceLinearTicks` :158, `niceLogTicks` :199, `buildRemappedTicks` :237, `mapValueToPx` :268, `mapPxToValue` :282, `buildDomain` :309, `applyPartialLimits` :346, `pickModeTrace` :364 | S |
| `decimateSeries` :297 | W (bare arrays: FFT view) |
| `computePlotLayout` :376 | W: histogram :458, eye :470, XY bounds :477, mini FFT :520, Y bounds :589 (`traceYRange` / `traceWindowY`) all read samples. The worker returns a **`LayoutSnapshot`** with each frame (below); the main thread never computes a layout from samples again |

`PlotLayout.subplots[].traces` holds `ResolvedTrace`s (with sample getters). The snapshot replaces them with trace ids
and keeps everything else (`width`, `height`, margins, `xDomain` with ticks, per subplot `index`, rect, `kind`,
`yLeft`, `yRight`, labels, `fftXDomain`, `isHistogram/isEye/isXY`, `xLabel`) and, from the caches, only what the
overlay and the hit tests use (the eye's metrics, histogram bin edges for the readout). Measured size of a 40-subplot
snapshot with 8 ticks each: 12.7 kB; a typical one-to-four-subplot figure is 1–3 kB.

### lib/plotter/overlayRenderer.ts (25.3 kB)

| Function | Side |
|---|---|
| `isItemSelected` :79, `roundedRectPath` :89, `drawArrowHead` :152 | S |
| `drawHoveredTraceOverlay` :112 | **W**: it draws the hovered trace's series (`traceSeries` :124). Drawn by the worker into the base frame (`frame.hoveredTraceId`); the hovered trace changes seldom, so one frame of latency is not seen |
| `drawMarkersAndAnnotations` :174 | M (markers keep `x`, `y`; the unit comes from the trace config) |
| `drawDynamicAndSelectedSpans` :403 | M |
| `drawCursorSnapDots` :495 | M, but the Y at each cursor comes from the worker's `cursorSamples` reply instead of `resolveCursorSample` |
| `drawTransientOverlays` :543 | M (the marker preview's snapped point comes from the `hover` reply) |

### lib/plotter/traceData.ts (11.0 kB)

All **W**: `materialX` :24, `materialY` :40, `makeTrace` :56, `arrayAxis` :87, `traceTimeAt` :104, `traceValueAt`
:109, `traceNearestIndex` :115, `traceSampleAt` :141, `traceTimes` :175, `traceSamples` :184, `traceXRange` :192,
`traceYRange` :211, `traceWindowY` :221, `traceSeries` :234, `arraySeries` :250. `contextScale` :260 is S.
`TraceResolver` (`traceResolve.ts:20`) runs in the worker on the doc snapshot; the page resolves configs to
**`TraceMeta`** (config, kind, dataset and channel metadata, transform) without arrays.

### components/Plotter/useAnalysisResults.ts (8.4 kB)

| Item | Side |
|---|---|
| `useSettled` :24, range scope :77–89 | M (the settled range is part of the analysis key) |
| `rangeYMinMax` :35 (also `AnalysisPanel.tsx:101, :327`) | W |
| `cursorReadout` :98, `cursorTableRows` :120 | W answers `cursorSamples`; M does the arithmetic (dx, dy, slope) |
| `measurements` :132, `delayMeas` :141, `eyeResult` :151, `stats` :159, `regression` :166 | W, as `analyse` jobs; the hook turns into a request-and-cache hook returning `null` (shown as "…") until the reply |

### Other readers of samples on the page (move in P3c)

From a grep of `tr.x`, `tr.y`, `trace*At`, `traceTimes/Samples`: `lib/plotter/interaction.ts` (18: `snapPointToTrace`
:310, `resolveCursorSample` :433, `hitTestTrace` :466, `sampleAllVisibleAtX` :837; callers
`usePlotCanvasPointer.ts:362, :516, :573`, `PlotCanvasStage.tsx:436`, `canvasPointerHelpers.ts:177`),
`MultiTraceMatrix.tsx` (8), `DataTableDrawer.tsx` (3), `OverviewMinimap.tsx` (2), `PlotStageFooter.tsx` (2),
`usePlotterStudioHelpers.ts` (2), `exportSvg.ts` and `exportPdf.ts` (6 each), `exporters.ts` (1), `workspace.ts` (2,
the `.ysplot.json` file), `PlotterTool.tsx:538` (FFT handoff), `workerClient.ts:142` (formulas send arrays to the
worker today), `idbAutosave.ts` (moves whole).

## 2. The protocol

`lib/plotter/worker/protocol.ts`, `PROTOCOL_VERSION = 1`. Every message is `{ v, type, ... }`; jobs carry `job`
(a positive integer from the page's counter). Architecture §8, refined:

### Page → worker

| Message | Content | Transfer |
|---|---|---|
| `hello` | `v`, `offscreen` wanted | — |
| `doc` | `rev`, `figure` (`FigureConfig`), `traces` (`TraceConfig[]`), `waterfallOffset`, `isSiteDark`, the mini FFT's cursor window | — (structured clone; a whole snapshot when the document revision changes, never per frame: §8's "patch" is not worth it for ~5 kB of immutable objects) |
| `frame` | `seq`, `docRev`, `view` (`xLim`, Y limits per subplot), `size` (CSS px), `dpr`, `hoveredTraceId`, `cursors` (only what the base draws) | — |
| `hover` | `seq`, `px`, `py`, `snapMode`, `selectedTraceId`, wanted: `samples` (HUD), `snap` (marker preview), `hit` (trace under pointer) | — |
| `cursors` | `seq`, A/B/extra positions, their trace ids, `snapMode`, active trace | — |
| `analyse` | `job`, `key: { kind, traceId, dataRev, params, range }` (kinds: measurements, delay, eye, stats, fit, rangeY, matrix row) | — |
| `cancel` | `job` | — |
| `series` | `job`, trace ids, window, columns (SVG/PDF/code export until E2) | — |
| `slice` | `job`, dataset, channel, `i0`, `i1` (data table, CSV export, workspace file) | — |
| `fftHandoff` | `job`, trace id, range | — |
| `load` | `job`, `File` or bytes or text, `precision`, `csvMapping`, `runLabel` | the `ArrayBuffer` (a `File` is cloned by reference) |
| `formula` | `job`, expression, channel references | — |
| `remove` | dataset id | — |
| `store.save` | workspace JSON string, dataset ids it names | — |
| `store.restore` | — | — |

### Worker → page

| Message | Content | Transfer |
|---|---|---|
| `ready` | `v`, `offscreen` (it can render), `fonts` | — |
| `frame` | `seq`, `docRev`, `bitmap` (`ImageBitmap`), `layout` (`LayoutSnapshot`), `ms`, `points`, `built` (pyramid progress) | the bitmap |
| `hover` | `seq`, per visible trace `{ id, i, t, y }`, `snap { x, y, traceId }`, `hit { traceId, dist }` | — |
| `cursorSamples` | `seq`, per cursor `{ traceId, y }`, the cursor table rows | — |
| `result` | `job`, `key`, `value` (typed arrays inside are transferred) | arrays |
| `progress` | `job`, `bytes`, `rows`, `built` | — |
| `meta` | `job`, `DatasetMeta` (id, name, `rev`, channels: id, name, unit, kind, precision, length, digital labels; time axis kind, `t0`, `dt`, `n`, min, max, `maxError`; bounds and smallest positive value per channel; bytes; warnings) | — |
| `series` / `slice` / `fftHandoff` | `job`, arrays | arrays |
| `stored` | `ms`, bytes written; `restored` with workspace JSON and `DatasetMeta[]` | — |
| `error` | `job?`, `code`, `params` (i18n keys as today's `limit`), `line?`, `column?` | — |

### Rules

- **Newest wins for frames.** The page keeps at most one `frame` in flight; while one is in flight it only replaces
  its pending request. The worker also keeps one pending frame: a `frame` message only stores itself and schedules a
  drain (`MessageChannel` post, not `setTimeout`, which is clamped to 4 ms after nesting); the drain renders the newest
  and drops the rest. A `frame` whose `docRev` the worker has not received waits for that `doc` (messages are ordered,
  so this only happens after a restart).
- **Hover at most once per animation frame.** The page sends `hover` from its rAF only when the pointer moved and no
  hover is in flight (the newest position replaces a pending one); the worker answers in the drain before frames. The
  crosshair is drawn at once from the pointer; the HUD values and the snapped marker preview follow one frame later.
- **Analysis.** The page caches results by the key's JSON; a key that is already answered is not sent again. When the
  key of a panel changes, the page sends `cancel` for the old job. The worker runs jobs in slices (§7 risk 1), checks
  `cancelled` between slices and keeps a small result cache by key (dataset `rev` in the key makes it exact).
- **Data revision.** Each dataset has `rev`, raised by the worker when its arrays change (formula re-run, re-read at
  another precision). Trace configs do not change `rev`; transforms are part of analysis params.
- **Errors.** Every job ends in exactly one of `result`, `error` or `cancelled`. A worker `error`/`messageerror`
  event or a missing `ready` within 10 s marks the host broken: the page shows the error status and offers to reload
  from the autosave (the arrays died with the worker).
- **Validation (M1, M2).** `protocol.ts` exports `checkRequest(msg)` and `checkReply(msg)` built on the
  `validate.ts` `Checker` style: `v` must equal `PROTOCOL_VERSION`; unknown `type`s are ignored (logged once in dev);
  every number is `Number.isFinite` and in range before it sizes anything: `size` 1–8192 CSS px per side, `dpr`
  0.5–3 (the screen path keeps today's cap of 2), device pixels ≤ 32 M at export, `columns` ≤ 8192, `i1 - i0` ≤ 2^24
  per slice, ids are strings ≤ 200 chars, `seq`/`job` safe integers. The page checks that `bitmap` is an
  `ImageBitmap` whose size equals the requested device size, and that arrays are typed arrays whose lengths are within
  the requested window.

## 3. Text and fonts in the worker (measured)

Experiment in Edge 158 headless (`playwright-core` from the harness, a `page.route` page serving `public/fonts/`):
`measureText` of three strings at three fonts (`600 11px`, `700 10px`, `400 13.5px`) per family, main-thread canvas
against a worker `OffscreenCanvas`.

| Family string | main − worker, max |
|---|---|
| Today's themes: `"DejaVu Sans", "Inter", system-ui, …`; `"Times New Roman", …`; `MONO_FONT` (`"JetBrains Mono", ui-monospace, …`) | **0.0000 px** (no font loading at all) |
| `"Inter Variable"`, `"JetBrains Mono Variable"` (the site's self-hosted faces), loaded in the worker with `FontFace` + `self.fonts.add` + `load()` before first use | **0.0000 px** (126.59 px in both; 28 ms to load both) |
| The same faces when the worker measured the family name once **before** loading it | 10–15 px off: the fallback stays for the life of the worker, also on new `OffscreenCanvas`es, although `fonts.check()` says true and the face is `loaded` |

Findings:

- **The canvas does not use the site's fonts today.** The plot themes (`types.ts:442–510`) and `MONO_FONT`
  (`engine.ts:56`, `engineExtras.ts:34`) name `"Inter"` and `"JetBrains Mono"`, while the self-hosted faces are
  declared as `'Inter Variable'` and `'JetBrains Mono Variable'` (`styles/design-system.css`). So the plot falls back
  to locally installed fonts or `system-ui`, and a worker draws exactly the same text with no font work. P3 keeps it
  that way (no change in the screenshot matrix).
- If a later step (U4 typography) switches the plot to the self-hosted faces, both sides must load them **before the
  first use of the family name**: the worker awaits `FontFace.load()` for every face before it posts `ready`, and the
  main thread awaits `document.fonts.load()` before its first legend hit test. Unicode-range subsets (latin and
  latin-ext) need one `FontFace` each, with the same `unicodeRange` as the CSS.
- `computeLegendBox` (`interaction.ts:634`) takes a measure function; the main thread's hit test and the worker's
  drawing agree because the measurements are identical.

## 4. Gestures

**How the PCB viewer does it** (`lib/pcb/render/view.ts`): `setView` :471 stores the view, marks layers stale and
calls `showMoved` :512, which on the next rAF clears the screen canvas and draws the last full frame with
`setTransform(k, 0, 0, k, e, f)` (`k` = new scale / frame scale, `e`, `f` from the centres) and image smoothing only
when shrinking; `requestRender(SETTLE_MS = 200)` :536 restarts a timer, and only when it fires are layers drawn again,
in 40 ms slices (`SLICE_MS`), with `whenDrawn()` :546 for the harness. That suits the PCB, whose full redraw takes
hundreds of ms.

**For the plotter** a frame takes 1–6 ms in the worker (P2c B-PAN p95 5.8 ms), so frames are requested **every
animation frame** during a gesture, not after a pause, and the moved frame only fills the gap until the reply:

- The worker posts each frame as an `ImageBitmap` (`OffscreenCanvas` kept in the worker, `transferToImageBitmap()`),
  and the page presents it in its own rAF on the visible base canvas (2D `drawImage`). Measured at 2880×1800: worker
  draw of four 2880-column traces 0.8 ms; frame round trip with the bitmap p50 1.2 ms, p95 5–9 ms; `drawImage` on the
  page 0.0–0.1 ms (`bitmaprenderer.transferFromImageBitmap` the same). A 12.7 kB layout snapshot round trip: p50
  0.9 ms, p95 2–4 ms; an empty message 0.1 ms.
- **Why not `transferControlToOffscreen`** (it works: a worker rAF loop ran at 62 fps, 16.7 ms intervals): the worker
  would commit frames on its own clock, while the cursors, markers and crosshair are drawn on the page. During a pan the
  traces and the cursors would disagree for a frame. With bitmaps the page draws base and overlay in the same rAF, and
  can move the last frame itself.
- **Moving the last frame**: when the rAF finds no frame for the current view, it draws the last bitmap like
  `showMoved`: margins at identity (axes and labels stay), then, clipped to each subplot rect, the bitmap with the X
  transform from the frame's `xDomain` to the current one (`k = frameSpan / viewSpan`, `e` from the anchor), and Y the
  same when the subplot's Y limits are explicit. Log axes map in log space. Auto-Y that changes during the pan is right
  again with the next frame. The overlay uses the current view, so cursors and the moved traces agree.
- Reuse from the PCB viewer: the idea and the `whenDrawn()` promise (the harness waits for `plotHost.whenIdle()`
  instead of fixed delays); the transform maths is one function `movedFrameTransform(frameLayout, view)` in
  `lib/plotter/render/present.ts`, tested in Node. Not reused: the settle timer and slicing.
- Wheel, pinch, minimap and keyboard zoom already call `nudge` (`PlotCanvasStage.tsx:271–360`); they only need the
  view in the next `frame` request.

## 5. Fallback

- **`DataHost`** interface (`lib/plotter/worker/host.ts`): `post(msg, transfer)`, `on(type, fn)`, `whenIdle()`,
  `dispose()`. Two implementations:
  - `WorkerHost`: `new Worker(new URL('./entry.ts', import.meta.url), { type: 'module' })` (the pattern of today's
    `workerClient.ts:31`, which works in the static export).
  - `LocalHost`: the same `DataCore` (`worker/core.ts`) in the page, messages delivered through a `MessageChannel`
    so ordering and asynchrony match the worker; frames are drawn directly into a page canvas instead of a bitmap.
- **`DataCore`** knows no global: it is given a `Surface` factory (`createSurface(w, h)` → `{ ctx, toFrame() }`), an
  IndexedDB opener and a `post` function. In the worker the surface is an `OffscreenCanvas` and `toFrame()` returns
  `transferToImageBitmap()`; in `LocalHost` it is an `HTMLCanvasElement` (or `OffscreenCanvas` when present) and
  `toFrame()` returns the canvas itself, which the presenter draws like a bitmap. Node tests give it a recording
  context (`render/recording.ts`: records calls, returns `measureText` widths of 0.6 em) and an in-memory store.
- **Choice**: `WorkerHost` when `typeof OffscreenCanvas === 'function'` and `'transferToImageBitmap' in
  OffscreenCanvas.prototype` and a 2D context can be made in the worker (`ready.offscreen`); otherwise `LocalHost`. A
  query flag `?plotterHost=local` forces the fallback for the harness (WebKit has no `OffscreenCanvas`, so it takes the
  fallback by itself; `npm run ui` in Chromium runs once with the flag).
- **Renderer types**: `render/ctx.ts` declares `Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D`
  and every draw function takes `Ctx2D`; nothing in `render/` touches `document` or `window`.

## 6. Storage

- **The worker owns IndexedDB** (`lib/plotter/storage/`): `datasets.ts` moves P1b/P2c's native format from
  `idbAutosave.ts` as it is (database `yotasage_plotter_studio_v1` version 2, stores `sessions`, `datasets`, `chunks`;
  manifests with `{ $a, n, t }` references; chunks of 2^17 values at the stored precision; uniform axes as
  `{ t0, dt, n, maxError }`; keys per dataset and per array), `workspace.ts` the workspace record, `migrate.ts` the
  pre-P1 and `localStorage` forms (the worker cannot read `localStorage`: the page reads those two keys once at
  restore and posts them).
- **Saving**: a dataset is written by the worker when it is added or changes `rev` (chunks in slices between frames;
  no `requestIdleCallback` in workers, it is not needed off the page). The page builds the workspace JSON as today
  (`serializeSessionMeta`, ~5 kB, ≤ 0.4 ms) and posts `store.save { json, datasetIds }`; the worker writes it after
  pending datasets, then deletes manifests and arrays no longer named. B-SAVE on the page is the JSON build plus a
  post (≤ 1 ms). One owner of the database avoids two threads upgrading or locking it.
- **Restoring**: `store.restore` → the worker reads the workspace and the datasets it names, checks the arrays
  (`checkDataset`'s array part moves to the worker; caps as today), and posts `restored { json, metas }`; the page
  runs `checkWorkspace` on the JSON with metadata. Missing chunk → `error`, the page starts fresh (as today).
- **Fallback**: `LocalHost` runs the same storage code on the page; chunk writes yield between chunks as P1b does.
- **Workspace files** (`.ysplot.json`) and CSV export: the page asks for `slice`s and writes Blob parts; opening a
  workspace file posts its sample arrays to the worker (transferred).
- Re-reading at another precision (P2c leftover): the worker converts a stored dataset at the new precision; this is
  P4's offer, which P3's storage makes possible.

## 7. Risks

1. **One worker, long analyses.** Stats + fit on 10M take ~0.5 s; run in one piece they stop frames and hover for
   that long (B-PAN p99 fails while the Stats tab computes). Mitigation: analysis jobs run as generators that yield
   every ~8 ms (copy, filter, moments, fit accumulation in chunks); the drain serves `hover` and `frame` before resuming
   a job. The quickselect of the percentiles (most of the 0.25 s of `computeStats`) is not sliceable as it is: select per chunk into a histogram first, or accept one
   pause of that length and record it. A second worker would need a copy of the arrays (no `SharedArrayBuffer`: the site is not
   cross-origin isolated) and is not proposed.
2. **Synchronous hit tests become answers.** `hitTestTrace`, `snapPointToTrace` and the hover HUD read samples on
   pointer events. Mitigation: pointer-down uses the latest `hover` reply (at most one frame old); with touch (no hover
   before the press) the page captures the pointer at once and decides the gesture when the `hover { hit }` reply
   arrives (~1 ms), buffering moves meanwhile.
3. **40 kB budget.** `engine.ts` 38.4 kB, `usePlotCanvasPointer.ts` 39.7 kB, `PlotCanvasStage.tsx` 31.6 kB,
   `interaction.ts` 33.1 kB. Mitigation: the base renderer moves out of `engine.ts` into several `render/` files (the
   overlay part stays, shrinking it); host wiring goes into a new hook `usePlotHost.ts`, the presenter into
   `render/present.ts`; data-reading hit tests leave `interaction.ts` for `worker/queries.ts`.
4. **FFT handoff (F39).** `saveFftHandoff` (`lib/waveforms/handoff.ts`) needs `sessionStorage`, which workers lack.
   Split it into `buildFftHandoff(x, y, …)` (pure: resampling to ≤ 65 536 samples) run in the worker, and the page's
   `sessionStorage.setItem`. `check.mjs`'s FFT handoff check and `ui-fft.mjs` must keep passing; the FFT tool's own
   reading is unchanged.
5. **Harness timing.** Many UI checks assume the canvas is drawn synchronously after a state change. Mitigation:
   `window.__plotterHost.whenIdle()` (frames, hover and jobs drained) used by `ui-lib.mjs` helpers once, not per check.
6. **Overlay-base mismatch** with `transferControlToOffscreen`: avoided by bitmaps (§4).
7. **Worker font cache** (§3): no fonts are loaded today; if that changes, load before first use.
8. **Worker crash or out of memory** loses the arrays: the page keeps metadata and the autosave; it offers a reload.
   The 1.5 GiB reader cap (P2a) now counts in the worker's heap only, which is better than today.
9. **Doc snapshot ordering**: a frame for an unknown `docRev` waits; a doc change and its frame are posted in the same
   task, so this only matters after a restart.
10. **Memory while handing over**: loading already happens in the worker (the reply transfers today); in P3 the arrays
    simply stay there, so nothing is copied. Restore no longer passes arrays through the page at all.

## 8. Step plan for P3b and P3c

Six steps: three engine steps tested in Node (no page changes beyond imports), three page steps. Each brief should
list only these files; reading budgets assume outlines first and ranges second.

### P3b1: renderer split and layout snapshot (engine)

- **Read:** this file §1, §5; `engine.ts` :58–636 in ranges; `engineExtras.ts` outline; `layout.ts` :28–64, :376–757
  in ranges; `traceData.ts`; `data/draw.ts` exports.
- **Write:** `lib/plotter/render/ctx.ts`, `base.ts` (`renderPlotBaseCanvas`), `analog.ts`, `digital.ts`,
  `legend.ts`, `extras.ts` (eye, mini FFT, fill, fit, decoders from `engineExtras.ts`), `snapshot.ts`
  (`LayoutSnapshot`, `snapshotOf(layout)`), `present.ts` (`movedFrameTransform`), `recording.ts` (Node context).
  `engine.ts` keeps the overlay and re-exports the base for current callers; the hovered-trace emphasis moves into
  the base. Unit tests `render/render.test.ts`: recorded operations on fixtures equal those of `6da5f79`'s engine
  (same calls, same coordinates) for every mode (lines, step, XY, histogram, eye, digital, mini FFT, decoders,
  fill-between, fit); snapshot round trip through `structuredClone`; `movedFrameTransform` against brute-force mapping.
- **Done when:** the page draws exactly as before (screenshot matrix unchanged), tests pass, `npm run verify` passes.
- **Estimate:** ~1500 lines moved, ~450 new (snapshot, present, recording, tests).

### P3b2: worker core, protocol and queries (engine)

- **Read:** this file §2, §5, §7; `worker.ts`, `workerClient.ts`; `traceResolve.ts`; `interaction.ts` :310–516,
  :837–876; `useAnalysisResults.ts`; `validate.ts` outline (`Checker`).
- **Write:** `lib/plotter/worker/protocol.ts` (types, `checkRequest`, `checkReply`), `core.ts` (`DataCore`: dataset
  store with `rev`, doc snapshot, `TraceResolver`, frame drain newest-wins, hover/cursor queries), `queries.ts` (hit
  test, snap, samples at X, cursor samples from `interaction.ts`), `jobs.ts` (keyed cache, cancel, generator slices),
  `analysis.ts` (measurements, delay, eye, stats, fit, rangeY, matrix row as sliced jobs), `entry.ts` (worker global:
  today's `parseBuffer`/`parseText`/`evalMath` become `load` and `formula`), `host.ts` (`WorkerHost`, `LocalHost`).
  Plus P2c's leftovers in the engine: sampled axes that are non-decreasing count as sorted (`timeAxis.ts`); zoomed log
  auto-Y with an offset answered in the frame without scanning on the page; `progress { built }` from a
  `PyramidBuilder` driven in slices after `load`.
- **Tests (Node):** `worker/worker.test.ts` drives `DataCore` through a fake port: loads every generated fixture, newest
  frame wins under a burst of 50 requests (one render), hover coalescing, analysis results equal the direct functions on
  1000 random cases, cancel stops a job within one slice, slices ≤ 10 ms on gen-10M-4ch; protocol tests for M1/M2
  (unknown types ignored, NaN/Infinity/oversize sizes rejected, DPR > 3 rejected, bitmap size mismatch rejected).
- **Done when:** the above pass, the harness `check.mjs` gains `check-worker.mjs` (frames on real files, recorded),
  `npm run verify` passes. Page unchanged.
- **Estimate:** ~1300 new lines (core 350, protocol 300, queries 200, jobs/analysis 250, host 150, entry 80) + 500 test.

### P3b3: storage in the worker (engine)

- **Read:** this file §6; `idbAutosave.ts` (16 kB, whole is fine); `workspace.ts` outline and `checkDataset`;
  `check-autosave.mjs`.
- **Write:** `lib/plotter/storage/kv.ts` (IndexedDB adapter and an in-memory one for tests), `datasets.ts`,
  `workspace.ts`, `migrate.ts`; `core.ts` handles `store.save`/`store.restore`; `lib/waveforms/handoff.ts` split into
  `buildFftHandoff` + the page's write (F39), `fftHandoff`, `slice`, `series` jobs.
- **Tests:** round trips at 64 and 32 bit, uniform and sampled axes, NaN, digital channels, a damaged chunk; the
  pre-P2c and pre-P1 forms restore; `check-autosave.mjs` drives the storage module on the in-memory store; the FFT
  handoff check passes.
- **Done when:** the above pass and `npm run verify` passes. Page unchanged (`idbAutosave.ts` remains its user until
  P3c1).
- **Estimate:** ~700 lines (mostly moved) + 350 test.

### P3c1: the page on the host: frames, layout, storage (page)

- **Read:** this file §2, §4–6; `PlotCanvasStage.tsx` :160–280; `usePlotterSession` outline; `PlotterTool.tsx` load
  and autosave paths (grep `saveAutosave`, `parseWaveform`); `ui-lib.mjs` outline.
- **Write:** `components/Plotter/usePlotHost.ts` (host choice, doc posting, frame loop with in-flight 1, presenter,
  `whenIdle`), stage uses the snapshot for `layoutRef`; datasets on the page become `DatasetMeta`; load, formulas,
  autosave and restore go through the host; `ui-lib.mjs` waits on `whenIdle()`.
- **Done when:** `npm run ui` passes in Chromium with the worker and with `?plotterHost=local`; the screenshot matrix
  shows no change; `npm run verify` passes.
- **Estimate:** ~600 changed lines; overrun risk high: if the pointer code needs samples before P3c2, keep a temporary
  query shim on `LocalHost` semantics, not a second copy of the arrays.

### P3c2: pointer, hover, gestures, analysis panel (page)

- **Read:** this file §1 (other readers), §2 rules, §4; `usePlotCanvasPointer.ts` :340–600 in ranges;
  `canvasPointerHelpers.ts`; `useAnalysisResults.ts`; `AnalysisPanel.tsx` :90–110, :320–330; `OverviewMinimap.tsx`.
- **Write:** hover per rAF with the HUD and marker preview from replies; hit tests from the latest hover or an awaited
  `hit`; moved-frame presentation during pan, zoom, wheel and pinch; `useAnalysisResults` as request-and-cache with
  cancel; `MultiTraceMatrix` rows as jobs; the minimap as a small worker frame (progressive while `built` grows).
- **Done when:** B-PAN, B-PAN-W, B-HOVER and B-LONG pass (A/B against P3c1's commit); `npm run ui` passes.
- **Estimate:** ~700 changed lines.

### P3c3: remaining readers, fallback in WebKit, budgets (page)

- **Read:** this file §1 (other readers); `DataTableDrawer.tsx`, `PlotStageFooter.tsx`, `usePlotterStudioHelpers.ts`
  greps; `exportSvg.ts`/`exportPdf.ts`/`exporters.ts` series call sites; `workspace.ts` writer; `PlotterTool.tsx:530–545`.
- **Write:** data table and CSV by `slice`, exports by `series`, the workspace file by slices, the FFT handoff by
  `fftHandoff`; remove the `x`/`y` getters from the page's trace type (the compiler then finds any reader left);
  harness: `npm run ui` in WebKit (fallback) and Chromium with `?plotterHost=local`, `perf.mjs` reads `frame.ms`.
- **Done when:** P3c's "Done when" in milestones.md holds; `npm run verify` passes; modules maps and findings updated.
- **Estimate:** ~500 changed lines.

## Experiments

Scripts in the session scratchpad (`p3a/run.mjs`, `page.html`, `worker.js`, `page2.html`), not kept in the repo:
Edge 158 headless through `playwright-core` from `scripts/harness/plotter/node_modules`, pages served by `page.route`
with the fonts read from `public/fonts/`. Headless Edge may composite without the GPU, so the bitmap numbers are an upper
bound for the GPU path; the 16.7 ms rAF interval in the worker is the display clock. Every browser closed with its run.
