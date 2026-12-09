# Notes from P6b-2: drawn formats at a preset (D54)

Done 2026-12-09 on `inl-dnl-2`. lib/inl/export/figures.ts makes a chart's PNG, SVG and PDF at an `ExportSetup`
(lib/plotter/exportPresets.ts, imported unchanged; no shared file changed).

## The API for P6c

- **A figure** is a `FigureSource` (figures.ts): `size` (the chart's own size in figure units, what the page and the
  Default draw) and `build(theme, size)`, the chart's builder at any size. components/Inl/figureRegistry.ts' `Figure`
  extends it with `name`; every registration passes the size through to its builder (`CHART_SIZE` = 760 × 440 for the
  chart tabs and the ADC box, 560 × 220 for the settling chart, the Overview as drawn, recomputing its lane layout
  for another size).
- **A file**: `figureBlob(figureOf(slot), format, title, setup)` → `Blob` (`png`, `svg`, `pdf`). `setup` absent, null
  or the Default preset gives today's file. exportRun.ts' `saveFigure` calls it without a setup; P6c passes the
  dialog's setup (`loadSetup()`, shared with the plotter).
- **The layout** without drawing: `figureLayout(setup, size)` → `FigureLayout` { `widthU`, `heightU` (the build
  size), `ptPerUnit`, `widthPt`, `heightPt`, `lineWidth?` (units), `dpi`, `pngScale` (px per unit), `pngW`, `pngH`,
  `font` }. The dialog can show the PNG's pixels and its lowered DPI from it.
- **A preview**: `figureList(src, theme, layout)` is the display list the files draw (built at the layout, lines
  scaled); with `printTheme(layout.font)` it is the PNG's drawing, for P6c's preview canvas (`drawDisplayList` at
  `pngScale` or at the preview's own scale).
- `figureSvg(list, set, k)` and `figurePdf(list, set, title, k)` (bytes) are exported for a ZIP that holds both.

## Sizes

- **Default** (`screen`, or no setup): the own size at `PT_PER_UNIT` 0.8 (10-unit ticks at 8 pt), PNG at
  `PNG_SCALE` 2 px a unit (180 dpi), the builder's own line widths, STIX Two Text. Same numbers, same writers as
  before: figures.test.ts finds every golden case's SVG and PDF (dates aside) equal to the pre-P6b-2 writer's.
  Unlike the Python writer (notes-P6a), the drawn Default is *not* 720 pt wide: it keeps the one-click files.
- **A text size** (every preset but the Default): `ptPerUnit = textPt / 10` (`TICK_UNITS`; the plotter's
  `setupLayout` uses 11, its own tick size, so it is not called here). The builder runs at `widthPt / ptPerUnit` ×
  `heightPt / ptPerUnit` units: IEEE one column is 315 × 225 units at 0.8 pt, so 252 × 180 pt with 8 pt ticks; the
  thesis 453.5 × 283.5 units at 1 pt. Charts lay out at that size (their own rules for narrow widths apply).
- **No text size** (a Custom setup that clears it): the chart is scaled to the width (`ptPerUnit = widthPt / own
  width`); no height keeps the chart's aspect.
- **Lines**: `widestTrace` is the widest stroke of a path inside a plot clip (traces; the frame, grid, legend
  samples and marks outside clips do not count); every stroke (paths, rects, rounded rects, in and out of clips) is
  scaled by `lineWidth / widest`, so the widest trace is `lineWidthPt` and the rest keep their proportion, as in the
  Python figure. Marker sizes and dashes stay in units (they follow the text). IEEE: 1 pt.
- **PNG**: the setup's DPI, lowered to `floor(8192 · 72 / long side in pt)` when a side would pass `PNG_MAX_SIDE`;
  IEEE one column 2100 × 1500 px. The PNG carries no DPI chunk (the canvas encoder writes none).

## Font

STIX Two Text for every preset; CMU Serif (shipped in public/fonts/, `pubFont('cmu')`, STIX after it for glyphs CMU
lacks) for the thesis preset (`pubFont: 'cmu'`). The presets with `pubFont: ''` (ACS, Elsevier, Nature, slide) draw
in STIX, as before; the Python writer uses STIXGeneral for them too.

## Checks

- figures.test.ts (in `npm test`): the layouts (Default, IEEE, thesis, slide, the 8192 px cap, no text size);
  `scaleLines`/`widestTrace`; for all 29 golden cases the Default SVG (with no setup and with `defaultSetup()`) and
  PDF equal to the old writer, the IEEE SVG and PDF 252 × 180 pt (MediaBox and `width`/`height` read back) with 8 pt
  text present and none under 7.6 pt (the drift model's 9.5-unit run names), 344 text sizes read; the thesis SVG
  in CMU Serif with 10 pt ticks.
- The PNG is browser only: area `exports` of `npm run ui` passes (the Default path's numbers are unchanged).
- Contact sheet: `INL_FIG_OUT=<dir> node scripts/run-unit-tests.mjs lib/inl/export/figures.test.ts` writes the IEEE
  SVGs (and the Default ones under `default/`); a page of `<img>` shot by headless Edge showed them. Lines, ticks and
  frames read well at 252 pt. Not fixed (backlog): the pair's common-mode note on its trace (BL457), squeezed
  rotated y labels of short panels (BL458), legends inside the plot over data (BL459), a single "5.0" tick on the
  3-bit DNL (BL460). The golden cases carry picks and hovers the page's exports leave out.
