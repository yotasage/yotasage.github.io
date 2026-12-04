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
