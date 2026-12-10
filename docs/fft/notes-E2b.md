# E2b: the one-page measurement report, PDF and HTML (engine)

Step E2b of the FFT plan (research [notes-E2-research.md](notes-E2-research.md) §4, §5, §6 "E2b", §7; the model from
[notes-E2a.md](notes-E2a.md)). Engine only: no component, nothing in lib/plotter/ or lib/fft/plot/ changed (calls only),
results.ts and resultsText.ts untouched; no `npm run ui`.

## What was done, and where

- **lib/fft/export/reportParts.ts**: what PDF and HTML share: A4 (595.28 × 841.89 pt, the default) and Letter
  (612 × 792), 40 pt margins, the tool's address, the figure's height (text width × 0.5, at least × 0.35), the export's
  time as printed (`reportTime`: local, to the minute, with the UTC offset; the time is the caller's, through the model's
  `at`), the figure's setup at the report's size (`reportFigureSetup`: the dialog's look, line width and publication
  font, STIX Two when it has none so every face is embedded, text at 8 pt), and `scriptRuns` (Unicode sub- and
  superscripts as plain runs: STIX Two's subsets have no `₁`, so `f₁` is `f` and a lowered 8 pt `1`).
- **lib/fft/export/reportLayout.ts**: `reportLayout(model, t, paper, measure, family)` lays the page out as the plotter's
  display list in points (text items and 0.5 pt rules) and leaves the figure's rectangle empty. Top to bottom: the
  report's title (15 pt bold), the dataset, signal, unit and export time (label and value, 9 pt), the figure, the
  conditions (10.5 pt title; two columns balanced by lines, wrapped lines hang 8 pt), the figures of merit (one table:
  Metric, Value, Unit, Details at 8 pt; Details wraps), the checks (bold level word, the sentence wrapped beside it, the
  "look" line 8 pt grey, 10 pt further in), the harmonics or two-tone products and the spurs side by side when both
  fit the text width (else stacked), the footer (tool name · address, 8 pt) under a rule in the bottom margin. The
  heading's figures of merit are one table rather than the research's two columns: four columns at 8 pt hold the
  longest Norwegian labels and details without squeezing, and its rows are as many lines as two columns with
  sub-lines would be. **Fit**: figure × 0.5; if the page cannot hold everything it shrinks (at least × 0.35); then the
  harmonics and spurs tables are cut to `k` lines each, the last the pointer "n more rows in the CSV and JSON files";
  only if even 2 lines are too many, the checks after the first go with "n more checks in …". `cut` says how many rows
  of each were left out. Wrapping is at single spaces; a word wider than its column is squeezed (`maxWidth`, `Tz`),
  never broken, and nothing is set under 8 pt. Columns are at least 10 pt apart: pdf.js joins two runs on a line with a
  space when the gap is under 0.6 em and starts a new item above it, so every cell is read back on its own.
- **lib/fft/export/reportPdf.ts**: `reportPdfSteps(model, t, fig, paper)` → `{ bytes, layout }`: pdf-lib by
  `await import`, the publication font by `loadPubFontSteps`, the plotter's `PdfFonts` (its measure lays the page out,
  so what is laid out is what is written), `writeDisplayListPdfSteps(doc, list, fonts, 1)`, the spectrum as the page
  shows it (`{ ...view, tab: 'spectrum' }`, no caption) made by `exportFigureOf` + `figureFileSteps(…, 'pdf', …)` at the
  layout's rectangle and placed with `embedPdf` / `drawPage` (vector; the figure's own fonts come with it), the
  document's title, language, creator and dates (the export's time, so the same result and time give the same file).
- **lib/fft/export/reportHtml.ts**: `reportHtml(model, t, svg, paper)` and `reportHtmlSteps` (the figure export's SVG at
  the text width × 0.5, inlined without an XML prolog): `<meta http-equiv="Content-Security-Policy" content="default-src
  'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'">`, no script, no
  URL but the address as text, system fonts, numbers tabular, `@page { size: A4|letter portrait; margin: 14mm }` and a
  print block (9 pt, figure ≤ 95 mm). Every string through the plotter's `xmlText`/`xmlAttr`; every shown cell carries
  `data-k` with the harness's canonical key. Never cut (every row is in it).
- **Words**: lib/ui/i18n/fftReport.ts (EN) and fftReportNb.ts (NB): the report's title, "Exported", the Details head,
  the pointer lines (one and many) and the figure's label; registered by lib/ui/i18nRegister/fftReport.ts (EN and NB
  together, for the report's chunk); listed in lib/ui/translations.ts for check:repo's parity. The footer uses
  `fft.title`. The model's `title` ("Figures of Merit") heads the metrics; the model itself is unchanged.
- **Unit tests**: lib/fft/export/report.test.ts (6): every text on one page inside the margins, ≥ 8 pt and off the
  figure (A4 and Letter, one tone and two tones); the tone fits whole, the two-tone products are cut with the pointer
  after the figure shrank to its least; `scriptRuns` and `reportTime`; the HTML's CSP, no script or `<img`, a hostile
  name escaped in the cell and the title, the paper's `@page`; the HTML from the figure export (one `<svg>`, no
  request); the PDF one A4 and one Letter page, its title and date, STIX Two embedded with ToUnicode maps.
  reportTestWords.ts gained the report's words and `fft.title`.
- **Harness** (group `report`): pdf-read.mjs `readPdf` also gives the form XObjects' rectangles, the fonts set by the
  page and only by a form, and the page count; read-exports.mjs `readReportPdf` (the page's own text, not the figure's:
  pdf.js lists text the figure clips away, so it is told apart by the form's fonts as well as its rectangle; lines by
  baseline, cells by gaps, sections by their 10.5 pt titles) and `readReportHtml` (`data-k` cells), with `pdfPlain`, the
  only two normalisations (sub/superscripts plain, U+2009, U+202F and U+00A0 as a space: pdf.js reads every
  whitespace glyph as a gap). check-report.mjs: A-EXPORT "<fixture> <lang> report", REPORT-PAGE, REPORT-FIT, SEC
  "report", B-REPORT.

## The numbers

- FFT `npm run check`: **788 PASS, 0 FAIL, 0 XFAIL**, 32 NOTE (820 rows, 35 s; was 713 PASS). Group `report` alone 179
  rows, about 12 s.
- A-EXPORT report: 66 rows (33 fixtures × EN, NB), all PASS, 258 to 1 025 strings each read back from the PDF and the
  HTML; every PDF one A4 page, text 8.00–15.0 pt, STIX Two embedded (only Symbol, for √ ≤ ≥ and the like, and the
  callouts' Courier Bold standard, as every figure).
- REPORT-PAGE: tone-harm A4 (figure 515 × 247 pt, nothing cut), tone-harm Letter (532 × 209), two-tone A4 (515 × 180,
  97 products cut), two-tone Letter (532 × 186, 102 cut): one page each, every string read back.
- REPORT-FIT: two-tone at H = 10: 108 products, 11 on the page, then "97 more rows in the CSV and JSON files"; the
  figure at its least, 180 pt.
- SEC report: a name with `</script><script>`, `"><img onerror>`, `&`, `f₁`, `10⁻³` read back whole from both; the HTML
  has the CSP meta, no script, no loading element, no handler, no URL attribute but data and fragments.
- B-REPORT (Node, warm, from the result): the 2^20-point noise-white-1M report, PDF 13 ms (47 kB), HTML 3 ms (57 kB);
  ≤ 1 000 ms. Cold (first pdf-lib import and font load in the process) the first report took about 250 ms.
- `npm test`: 1235 of 1237 pass (2 skipped; was 1229, 6 new); `npm run verify` passes (typecheck, tests, check:repo, build:export).

## What I saw

- PDF (tone-harm EN A4, and two-tone-nc NB Letter, rendered with TeX Live's pdftoppm at 110 dpi, 910 px wide): the
  heading's rows align, the spectrum with its callouts fills the text width, the conditions in two balanced columns
  with a hanging second line, the metrics table with "Fundamental (f₀)" set with a lowered 0, the checks with bold
  level words and grey look lines, the products and spurs side by side under their titles with the grey pointer line,
  the footer under its rule. About 1.5 lines of slack above the footer on the cut page.
- HTML (two-tone-nc NB, headless Edge, one screenshot, 900 px wide, the file opened from disk): one request (the
  document), no CSP message, the inline SVG at the column's width, every table whole (108 products), the same order
  as the PDF.

## For E2c-1 and E2c-2

- **Call**: build the model (`resultsModel(result, view, t, new Date(), language)`), then
  `runSliced(reportPdfSteps(model, t, fig, paper))` → `{ bytes, layout }` or `runSliced(reportHtmlSteps(model, t, fig,
  paper))` → string, with `fig = { result, view, words: t, theme, setup }` (the Figure group's look and setup; the
  report sets the size and text itself). `t` must hold the report's words: import `lib/ui/i18nRegister/fftReport` in
  the report's chunk (as fftExport). Files: `<slug>_report.pdf` (`application/pdf`), `<slug>_report.html`
  (`text/html;charset=utf-8`). `paper` from `REPORT_PAPERS` (store as `ys.fft.reportPaper.v1`, A4 by default).
- **Waits**: all in steps; the parts are pdf-lib's import and the font (first time only), the figure's PDF (the figure
  export's own share), the page's items, the embed and `save({ objectsPerTick: 20 })`. A share split like the
  plotter's `PDF_SHARE` would be: 0.05 after pdf-lib and fonts, 0.6 after the figure, 0.8 after the page, the save the
  rest; the HTML is the figure's SVG and a string join. Both are fast warm (13 ms and 3 ms at 2^20 in Node), so most
  waits stay under the 150 ms threshold; the cold first PDF is about 0.25 s.
- **Preview**: the PDF's `layout.list` can be drawn by the plotter's `drawDisplayListSteps` at the canvas's scale (one
  unit = one point), with `figurePreviewSteps` of the same figure (`exportFigureOf` at `reportFigureSetup(setup,
  layout.figure.w, layout.figure.h)`) drawn in `layout.figure`; `reportLayout` alone needs a measure: use the PDF's
  (`new PdfFonts(doc, lib, pub).measure`) or the preview will wrap differently from the file. The HTML: `srcdoc` in an
  `<iframe sandbox>` (the CSP holds; no script to allow).
- **UI checks (area `report`)**: the readers in read-exports.mjs give the same keys from the downloaded files; the DOM
  values can be compared with `readReportPdf(await readPdf(bytes)).shown` through `pdfPlain`.
- Left for later: BL338 (each figure's convention in words is not printed; the conditions carry the analysis-wide
  ones), BL339 (the HTML's print CSS is not checked to print on one page; long tables print on more). The next free
  id after this step is BL340 (docs/BACKLOG.md's counter was not mine to change).
