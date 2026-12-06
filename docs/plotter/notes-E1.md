# Notes from E1: shared figure description (engine)

Run: Claude Code (Opus 5.5) on the workstation, in the worktree `wt-e1` beside the X4 and N1a runs (timing rows
were noisy; the coordinator judges budgets after merging). Module map: [modules-scene.md](modules-scene.md).

## What was done

- `lib/plotter/scene/` holds the two levels of [architecture.md §10](architecture.md):
  - **Semantic figure** (`figure.ts`, `buildFigure(doc, view, data, size, theme)`): every feature once, as values and
    references to samples: axes (domain, ticks, minor ticks, SI exponent, label with and without the prefix), lanes,
    series (trace, axis, style, draw-time `gain`/`offset`/`xOffset`), histogram, eye (segments, metrics, mask result),
    X-Y, fills, fits (with the `ScientificFitResult`), decoder frames, the mini FFT inset, spans, reference lines,
    legend entries and box, annotations, markers, cursors, the hovered trace, title and fonts.
  - **Display list** (`list.ts` types, `display.ts` frame, `displayPlot.ts` lanes, legend, hover): rect, path over a
    `Float64Array` (subpaths or segment pairs), rounded rect (optional shadow), text run (raw, rich flag, rotation,
    max width), marker symbols, RGBA image, clip group. Every item carries all of its own state.
- The canvas draws the base layer through it: `render/base.ts` keeps `renderPlotBaseCanvas`'s signature (the worker's
  frames, the page's fallback, `full.ts` for PNG and export jobs) and now runs `canvasFigure` → `toDisplayList` →
  `drawDisplayList` (`scene/canvas.ts`, which assigns state only when it changes). `render/analog.ts`, `digital.ts`,
  `extras.ts` and `legend.ts` are removed; the fit and decoder caches moved to `scene/features.ts`.
- The page's overlay (`engine.ts`, `overlayRenderer.ts`) is unchanged: it draws the interactive items (cursors with
  pills, markers and annotations with selection and handles, cursor-following spans, drafts, crosshair, badges). Their
  data is in the semantic figure (`cursors`, `markers`, `annotations`) for E2's exports; drawing them on screen through
  the display list would need selection state in the scene and is left to E2 or later (it is not figure content that
  changes between formats today).

## How "no visible change" was checked

- **Paint effects, not op order.** The recording golden (`render/golden.json`) hashes the exact call sequence, which
  a display list necessarily changes (state assigned per item, clip groups as save/clip/restore). So before the change
  every fixture's operations were dumped (`GOLDEN_DUMP`), and a normaliser (a scratch script, not in the repo)
  turned old and new dumps into **effect streams**: each paint call (`fill`, `stroke`, `fillRect`/`strokeRect` as a
  rect path, `fillText`, `drawImage`, `clearRect`) with its path (copied at the call), arguments and the effective state
  it paints with (fill or stroke colour, line width, dash, cap, join, alpha, composite, font, align, baseline,
  transform, clip stack, shadow). All 30 fixtures paint identically; then golden.json was rewritten with
  `UPDATE_GOLDEN=1` (the reason is in `render.test.ts`'s header). E2 can reuse the method for SVG/PDF parity: compare
  the display list's own items instead of canvas calls.
- Kept on purpose to stay identical: stems after the first are 1.4 wide (the engine's markers left that width), the
  scatter's cross markers stroke with the trace's dash, and the X label's rich text is placed by its middle.
  Candidates for a later fix with a visible change, not E1's.

## Results

- Unit tests: `scene.test.ts` (9 tests) and the renderer's tests pass (`npm test`: 468 pass); `npm run typecheck` and
  `npm run check:repo` pass. Every render fixture paints the same (30 of 30 effect streams equal).
- Harness `npm run check`: 159 PASS, 0 FAIL on the second run (the first had the known slice-timing flakes: F55's
  raw reader at 10.1 ms and an eye analysis slice at 11.1 ms, both work outside the renderer).
- Shots: `E1-before` (the old renderer restored from b783bf0, same machine, same session) against `E1`: 100 of 117
  files byte-identical, every example, selected, stacked, analysis, inspector, fullscreen, export, start, empty and
  error shot at every width and theme among them except: the stacked shots (0.001 % of pixels, a 1 × 25 px column,
  at most 8 of 255: anti-aliasing), eye 1024 HC (0.044 %, at most 17 of 255, spread over the side panel and status
  line; light and dark eye shots byte-identical), the loading shots (progress caught at another point, as in U1a)
  and the full-page dark example (the Data & Layers panel was collapsed in one run; the plot is the same).
- Perf (3 runs each, before → after, same machine with two other agents working): B-PAN work p95 3.7 → 3.2 ms,
  worker frame p50 1.6 → 1.6 ms, p95 2.7 → 3.2 ms; B-PAN preset worker p50 0.5 → 0.6 ms; B-HOVER work p95 1.5 → 1.5
  ms, worker frame p50 2.8 → 2.8 ms; B-LONG 0 long tasks both; B-OPEN-RAW drawn 262 → 276 ms (median). All PASS; the
  differences are within run-to-run spread.
- `UI_ONLY=legend,export,readouts,panels npm run ui`: 41 PASS, 0 FAIL. Full `npm run ui`: 372 PASS, 0 FAIL, 1 XFAIL (F44, the messy CSV: X4's), 0 XPASS, 379 checks in 613 s.

## What E2 must do

- **SVG and PDF**: serialise `toDisplayList(buildFigure(...))` item by item (figure units are CSS px: multiply by
  0.75 for points). Rects, paths (`starts`/`segments`), rounded rects (the path of `roundedRectPath`: quadratic
  corners), clip groups (`<clipPath>` / `q … W n … Q`), markers (the shapes of `drawMarker` in `render/ctx.ts`),
  images (PNG-encode `pixels`), text (escape per format; rich text from `parseScientificRichText` runs, never raw;
  `rotate` is clockwise on screen). Shadows: SVG filter or leave out (list it in the parity matrix).
- **Sizes**: an export builds its own figure with `FigureSize` (`dpr` 1 for vectors, so snapping is to whole units;
  `measure` from a canvas or the font metrics; `images` true where the format embeds rasters).
- **TikZ and matplotlib** read the semantic figure directly: `SceneSeries.trace` with `transform` (samples, not
  reduced columns), `SceneAxis.labelRaw` (base units) with `domain`, `fit.result` (`equation`, `r2`, `evaluate`),
  `decoders[].frames`, `inset.fft`, `eye.segments`, `cursors`, `markers`, `annotations`.
- **Overlay items in exports**: cursors, markers and annotations are in the figure but not in the display list;
  E2 adds their non-interactive drawing (as `exportShowCursors` asks) to `toDisplayList` behind an option, and the
  page's overlay can then draw the same items plus selection.
- The display list is built per frame on the data worker; E2's sliced export jobs can build it once and serialise in
  slices.
