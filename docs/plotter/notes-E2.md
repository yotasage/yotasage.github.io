# Notes from E2: exporters on the figure description

Module map: [modules-scene.md](modules-scene.md). What E1 left for this step: [notes-E1.md](notes-E1.md) "What E2 must do".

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
