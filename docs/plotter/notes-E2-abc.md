# Notes from E2a–E2c: exporters on the figure description

Moved out of [notes-E2.md](notes-E2.md) at E2d (the file passed 14 kB). Module map: [modules-scene.md](modules-scene.md).

## E2a: SVG from the display list (engine)

Run: Claude Code (Opus 5.5) on the workstation, branch `plotter`, Edge 158 headless for the harness and the comparison.

### What was done

- **Overlay items in the display list.** `toDisplayList(figure, { overlay: true })` appends `scene/displayOverlay.ts`'s
  items after the base layer, as the page's overlay draws them without selection, handles, drafts or crosshair:
  spans that follow the cursors, vertical cursors (A and B as `exportShowCursors` asks, extra ones always, as the PNG
  export does) with pills and snap-dot rings, Y1/Y2 with the ΔY readout and extra horizontal cursors, markers (pin
  shapes with halo, callout with leader line and coordinates), text boxes (fill and its opacity, border, padding,
  alignment, lines), arrows with filled heads and label boxes, and the A/B X badges (`layoutBadges`). The on-screen
  overlay is unchanged.
- **Semantic figure gains** (`figure.ts`): `cursorSpans`, `exportCursors`, `xUnit` (`view.xUnit`, default the X
  label's `[unit]`), `SceneCursor.sample` (A/B snapped sample when a snap mode is on), `SceneMarker.unit`/`labelDx`/
  `labelDy`. Y1/Y2 now have the overlay's defaults (72 %/28 % of the axis when unset, `#d97706`/`#7c3aed`), colours
  default with `||` like the overlay, and a marker's shape defaults to diamond (what is drawn; scene.test updated).
- **SVG writer** `scene/svg.ts` (`displayListSvg`) for every item kind (see the module map), and `scene/export.ts`
  (`exportDisplayList`, `exportMeasure`) shared with E2b. `exportSvg.ts` went from 33.7 kB of its own walk to 1.1 kB.
  `renderRichTextSvgInner` (only the old walk used it) is removed; studio.test checks rich text through the writer.
  `computePolynomialRegression` stays (PDF, code, curveFit, worker).
- Harness: `svgProblems` (check-security.mjs) allows PNG data URIs as `href` (the eye's raster); new
  `vector-compare.mjs` (SVG against the PNG export's drawing, pixel share).

### Numbers

- `npm test` 483 pass (svg.test.ts 6 tests); `npm run typecheck`, `npm run check:repo` pass.
- Harness `npm run check`: 179 PASS, 0 FAIL (7 SKIP, 14 NOTE; X1–X5 PASS). `UI_ONLY=export,legend npm run ui`: 27
  PASS, 0 FAIL (export 13, legend 10, session 4).
- Visual comparison (`npx tsx vector-compare.mjs`, 900 × 506, share of pixels differing by > 32/255): line with every
  overlay item 1.55 %, eye (persistence) 1.11 %, decoders with every overlay item 1.87 %, damped-sine fit with
  residuals 0.90 %, mini FFT with cursors 1.48 %, outside-top legend 0.98 %. The differences are text anti-aliasing
  (crops at 2× show the same glyph positions for top, middle and bottom baselines) and the A/B badges, whose text has
  the X unit in the SVG (`4 µs`) and not in the PNG: the PNG export's overlay gets no `xUnit`. E2b's PNG
  through the display list gets the unit too.
- SVG time in the browser: 0.5–3 ms, the eye 31–40 ms (PNG encoding of its persistence raster); sizes 11–75 kB.

### Notes for E2b–E2d

- **PDF (E2b)** can mirror `svg.ts` over `exportDisplayList`: points = units × 0.75; rect, path (`starts`/`segments`),
  rounded rect (quadratic corners as cubic: control points at 2/3), clip groups `q … W n … Q`, alpha by ExtGState per
  paint, markers as `drawMarker`'s shapes, images as an RGB image with an SMask, text through pdf-lib's string
  encoding (X4) with the rich runs, `rotate` clockwise on screen, baseline top/middle/bottom from the font's metrics,
  `maxWidth` by horizontal scaling (`Tz`) when wider. Shadows: leave out or a soft grey offset copy; list in the parity
  matrix.
- **PNG (E2b)** can draw `exportDisplayList`'s list (overlay included) on the export canvas through `drawDisplayList`
  instead of `renderPlotCanvas`, so the PNG and the SVG share every item; then `vector-compare.mjs` should drop to text
  anti-aliasing only. The PNG export measures with the canvas; `exportMeasure` does the same where `OffscreenCanvas`
  exists, so layouts agree in the worker and on the page.
- **What the display list lacks**: no line cap or join (the canvas never sets them: butt and miter, miter limit 10, set on
  the SVG root); no circle primitive (overlay rings and the circle pin are 32-gons; DLMarkers circles are true arcs);
  markers of one item are one path, so overlapping translucent symbols do not compound alpha as the canvas does.
- **Parity matrix (E2d)**: SVG has every feature of the canvas; the baseline keywords `text-before-edge`/`central`/
  `text-after-edge` and `feDropShadow` are read by browsers; older Inkscape versions may place top/bottom text
  differently and drop the legend's shadow (note for the dialog if the owner's tools show it).
- **Sliced jobs (E2d)**: the list is built in one go (cheap); the serialiser is a loop over items and can be sliced by
  item index, the eye's PNG encoding being the largest single item.

## E2b: PDF and PNG from the display list (engine)

Run: Claude Code (Opus 5.5) on the workstation, branch `plotter`, Edge 158 headless for the harness and the comparison.

### What was done

- **PDF** (`exportPdf.ts` 25.4 → 1.9 kB): `exportDisplayList` → `scene/pdf.ts` (`writeDisplayListPdf`, `PdfFonts`).
  The page is `widthPt` wide (preset, 792 pt default) and `list.height × 0.75` high; the figure is laid out at
  `widthPt / 0.75` units (a CSS pixel is 0.75 pt), so text has its CSS size in points. Fonts are the standard ones,
  as before, but chosen by family (Helvetica, Times for the IEEE theme, Courier for mono; bold, italic) plus Symbol
  for Greek and maths signs (`ΔY`, `Ω`, `μ` → `µ`), and the layout measures with them (`exportDisplayList`'s new
  `measure` option), so legend cards, pills and text boxes fit the PDF's glyphs. Other characters become `pdfText`'s
  ASCII. Text is only ever `encodeText` hex strings (X4). Everything else as planned (module map); **shadows** are
  three translucent copies of the card, offset and grown by thirds of the blur (soft edge, no filter).
- **PNG** (`exporters.ts`): `exportPlotPng` and the worker's `preview` draw `exportDisplayList`'s list with
  `drawExportList` (`dpr` = pixels per unit for grid snapping; the preview passes its own `height`); PNG, SVG and PDF
  share every item and the readouts' X unit (`xUnit` from the job, else the X label's). `render/full.ts`
  (`renderPlotCanvas`) is removed; `render/base.ts` stays for the data core and the golden test.
- Harness: `vector-compare.mjs` also renders the PDF with the site's pdf.js (served to the page by request routing)
  and compares both vectors with the PNG (PDF limit 3.5 %, `VECTOR_PDF_LIMIT`).

### Numbers

- `npm test` 487 pass (pdf.test.ts 4); typecheck and `check:repo` pass. Harness `npm run check` X1–X5 PASS (one F55
  slice-timing flake on the first run, clean on the rerun); `UI_ONLY=export,legend npm run ui` 27 PASS, 0 FAIL.
- Comparison at 900 × 506 (share of pixels differing by > 32/255), SVG / PDF: line with every overlay item
  1.37 / 2.21 %, eye 1.11 / 1.81 %, decoders with overlay 1.76 / 3.10 %, damped-sine fit 0.90 / 1.50 %, mini FFT
  1.48 / 2.60 %, outside-top legend 0.98 / 1.54 %. SVG dropped (the badges' unit). The PDF's extra is glyph shapes
  (Helvetica/Courier against the page's faces; the decoders case is the mono theme, which the harness page draws in
  a fallback sans because the site's fonts are not loaded there, so its text box and title are sized differently)
  and pdf.js line anti-aliasing (4× crops show the same curve positions). PDF 4–17 kB in 1–5 ms (first one 25 ms,
  font embedding), the eye 91 kB in 35 ms.

### Notes for E2c–E2d

- **Parity matrix**: PDF lacks real blur (shadow as layered copies), shows only WinAnsi + Symbol characters (others as
  ASCII stand-ins, CJK and emoji as `?`), has no transparent background (the page always has the theme's), and
  draws the standard fonts, not the theme's faces (widths measured, so layout fits). Overlapping translucent markers
  of one item do not compound alpha (as in the SVG).
- **TikZ/matplotlib (E2c)** can walk the same list; `computePolynomialRegression` is now used by `exportCode.ts`
  and `curveFit.ts` only.
- **Sliced jobs (E2d)**: `PdfWriter.items` is a loop over items like the SVG's; the eye's image (flate of RGB + alpha)
  and `doc.save()` are the largest single steps.

## E2c: TikZ and matplotlib from the semantic figure (engine)

Run: Claude Code (Opus 5.5) on the workstation, branch `plotter`; Python 3.14 with matplotlib 3.10.9, TeX Live 2026.

### What was done

- `exportCode.ts` (19.4 → 1.9 kB) builds the export's semantic figure (`exportFigure` in scene/export.ts, which
  `exportDisplayList` now uses too) and hands it to `scene/matplotlib.ts` (960 units) or `scene/tikz.ts` (600 units,
  450 pt); shared reading in `scene/code.ts`. Both place each lane at its own rectangle with the scene's ticks and
  SI-prefixed labels, and carry every item the display list has (module map). Fits are written from the new
  `ScientificFitResult.form` (closed form, full-precision parameters; also set by the sliced fits): matplotlib as
  `fit_model(X)`, TikZ as coordinates of `evaluate` with the formula in a comment. The ZIP bundle's script now reads the
  bundle's own `<name>_data.csv` (it read `plotter_data.csv` whatever the name). `texText` turns characters pdflatex
  cannot read into `?`; `mplText`/`mplRuns` escape `$` and write rich sub/superscripts as mathtext.
- `computePolynomialRegression` stays: `curveFit.ts` (the poly model) uses it, so F19's removal no longer applies.
- Harness `code-run.mjs` runs both for real.

### Numbers

- `npm test` 492 pass (code.test.ts 5); typecheck and `check:repo` pass. Harness `npm run check` 179 PASS, 0 FAIL
  (X1–X5 PASS); `UI_ONLY=export npm run ui` 17 PASS, 0 FAIL.
- `code-run.mjs`: 36 cases (every render fixture, six again with every overlay item), 72 PASS: every script runs and
  writes its PNG, every TikZ compiles, 13 s. Scripts 3.4–28.5 kB, TikZ 3.8–97 kB.

### What each code format cannot express (for E2d's parity matrix)

- **Both**: the page's fonts (matplotlib's sans/serif/mono families; TikZ the document's Computer Modern, so ticks
  and labels are wider than the layout assumed), the legend's shadow, hover emphasis. Digital lanes keep the first
  4000 transitions in view, decoder rows 2000 frames (400 labels).
- **matplotlib**: samples come from the CSV, where traces of another X grid are interpolated onto the first visible
  trace's X (as the CSV export always did); hidden fill peers are embedded as reduced polygons. The eye persistence
  is a 2-D histogram of the line densified per sample step, close to but not the canvas raster. Rich text other than
  simple sub/superscripts stays as typed.
- **TikZ**: series are the canvas's reduction (one min/max pair per column of the 600-unit figure), not the samples;
  persistence is a 90 × 54 cell scatter, the uniform eye at most 120 segments × 160 points, X-Y 3000 points by stride;
  a 600-unit layout has fewer ticks than the 960-unit PNG; characters beyond Latin, Greek and common signs print `?`.

### Notes for E2d

- The parity matrix can take the lists above; `code-run.mjs` is the check that the code runs, `vector-compare.mjs`
  the one that a picture matches (a PNG of the script could join it later: the script writes `figure.png`).
- Sliced jobs: both writers are one pass over lanes; the only heavy parts are the TikZ coordinate strings
  (`seriesColumns` per trace) and the eye cells, both bounded by the caps.
