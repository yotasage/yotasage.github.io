# E2c-2: the one-page report in the Export dialog (page), and BL339

Step E2c-2 of milestone E2 (research [notes-E2-research.md](notes-E2-research.md) §4.4, §5, §6; engine
[notes-E2b.md](notes-E2b.md); the Data group [notes-E2c-1.md](notes-E2c-1.md)). With it **E2 is done**.

## What was done, and where

- **Formats.** components/Fft/export/exportRequest.ts: `ReportFormat` (`report-pdf`, `report-html`) joins `DataFormat`,
  with `isReportFormat`; ExportData.tsx puts them first in `DATA_FORMATS` (`dataFile` has none for them). Their labels
  and lines are in lib/ui/i18n/fftExport.ts (the dialog's chunk): "Report (PDF)" / "One page, A4 or Letter", "Report
  (HTML)" / "One file, prints on one page" (NB "Rapport (PDF)", …).
- **The report's chunk.** components/Fft/export/ExportReport.tsx, loaded by ExportDialog.tsx with next/dynamic only when
  a report is chosen; it imports lib/ui/i18nRegister/fftReport and the report's engine (lib/fft/export/reportPdf.ts,
  reportHtml.ts, reportLayout.ts) through ./reportSteps.ts. In the preview column: the paper (A4 by default, Letter;
  the plotter's segmented buttons `fft-export-paper-a4|letter`; stored as `ys.fft.reportPaper.v1`), a line on what the
  page holds, a line when the fit left rows out ("To keep one page, n rows are left out of the PDF and of the HTML's
  print; they are in the CSV and JSON files"), then the preview. The paper sits above the preview, not under it as
  research §4.4 had it, so it is in view without scrolling the dialog (the A4 preview is tall).
- **Previews.** PDF: the layout the file was written with (`reportPdfSteps`' `layout`, laid out by the PDF's own
  measure, so it wraps as the file does) drawn by the plotter's `drawDisplayListSteps` at device pixels per point (96
  DPI × the device pixel ratio, the longest side at most 2400 px), the STIX Two faces registered for the canvas first,
  then the figure's own preview (`figurePreviewSteps` of the same `exportFigureOf` at `reportFigureSetup`) in its
  rectangle; drawn off screen and shown at once, the whole page in view (75vh) and never past its printed size. HTML:
  the file in `<iframe sandbox="" srcdoc>` (no script allowed; the file's CSP holds too).
- **Files and waits.** The file is made a turn after the format, paper, result or figure setup changes (as the Data
  group's), as a wait of lib/fft/waits.ts of kind `export`, cancellable, so the dialog's wait row shows it after 150 ms
  with its share, the time left and Cancel. ./reportSteps.ts: `reportPdfShared` gives E2b's `reportPdfSteps` notes-E2b's
  share (5 % pdf-lib and the font, 60 % after the figure's PDF, 80 % after the page's items, the embed and save the
  rest; the parts are told apart by what each step yields, since only the figure reports progress);
  `reportHtmlShared` lays the page out at the PDF's measure first (10 %; pdf-lib and the font, no PDF written) so the
  HTML's print keeps the PDF's fit, then `reportHtmlSteps` (the figure's SVG the rest). Names `<slug>_report.pdf` and
  `<slug>_report.html`. Download saves the file (after a cancel or a failure it makes it again); Copy copies the
  HTML's text and is not shown for the PDF. `waited` and `Cancelled` moved from ExportDialog.tsx to ./waited.ts,
  shared by both. The hook `window.__fft.exportReport` (`fmt`, `paper`, `at`, `cut`, `figure`, `filename`) for the
  harness.
- **BL339 (done).** Printed by Edge, the E2b HTML took two pages on every record (the 12-bit example and tone-harm
  too, not only the long two-tone tables): the print block kept screen line heights and the in-flow footer. Now
  lib/fft/export/reportHtml.ts takes an optional `ReportPrint` (the PDF layout's `cut` and its figure's height over the
  text width): the rows after the PDF's cut carry `class="cut"` (hidden in print only; their `data-k` cells stay, so
  every row is in the file and its readers), the PDF's pointer line follows its table as `<p class="more">` (print
  only, no key), the figure prints at the PDF's height less 10 mm (the PDF sets its footer in the bottom margin, the
  HTML's follows the tables; at least a quarter of the text width), and print lines are the PDF's (9 pt on 11.5 pt,
  tables 8 pt on 10.5 pt, no cell padding, headings 21 and 15 pt, paragraphs without margins). Without `print` the
  file is as before but for those line heights. Test: report.test.ts "BL339: …". Measured: the 12-bit example,
  tone-harm and the Two-Tone example print on one A4 page with about 32 px (8.5 mm) to spare, and on one Letter page.
- **Words.** lib/ui/i18n/fftReport.ts and fftReportNb.ts: the paper, its two names, the previews' labels, the two
  "about" lines and the cut line (one and many).
- **Styles.** styles/FftExport.module.css: `.report`, `.reportFrame` (white in every theme, as the file),
  `.reportCanvas`, `.reportIframe` (65vh, 60vh on a phone).

## The harness

- **Area `report`** (ui-report.mjs calls the new ui-report-files.mjs): the formats' order and the chunk (not in the
  first load's scripts, not loaded with the dialog, loaded when a report is chosen); on tone-harm and the Two-Tone
  example in EN and NB the PDF (one A4 page, STIX Two embedded, nothing under 8 pt, one embedded figure, every DOM
  value found as shown by pdf.js through `readReportPdf` with `pdfPlain`, metrics matched by label, the rows after the
  cut absent and named by the pointer line; the preview drawn in A4's proportions) and the HTML (opened from disk in a
  context of its own with every request logged: none but the file; no script; the CSP meta; an inline SVG; every
  `data-k` cell equal to the DOM; the preview frame `sandbox=""` holding the file; Copy equal); BL339: the HTML
  printed by `page.pdf` at its `@page` is one page. EN only: Letter (a Letter PDF and a one-page Letter print; stored;
  held over a reload; back to A4) and the wait at 20× CPU (its row "Preparing Report (PDF)" with a rising share,
  Cancel, the floating wait; Cancel leaves no file and says so; Download makes it again). 15 new rows (9 EN, 6 NB); the area has 24 rows (27 PASS with the session rows).
- `shots-states.mjs`: state `export-report` (the Results card's link, then Report (PDF), its preview drawn), so
  `layout` and `a11y` (axe) cover it. `a11y`'s keyboard walk also walks the dialog at Report (PDF).
- `onehome`: the dialog at Report (PDF) is a state of the walk and an opener of the reach; a row says the paper is in
  the dialog only, once. `phone`: the reach takes the sheet at Report (PDF); a row per language checks both reports
  in the 390 px sheet (first in the Data group, the preview and every part within the screen, nothing sideways, the
  paper's buttons 40 px). With `UI_SHOTS` set, shots of the PDF preview at 1440 px (EN) and 390 px (NB).
- `perf.mjs`: the note row `B-EXPORT-REPORT` (performance.md §1).

## The numbers

- `npm test` 1236 of 1238 pass (2 skipped; one new test). FFT `npm run check` 788 PASS, 0 FAIL, 0 XFAIL.
- Area runs while working: (1) `report,export,phone,onehome,layout,a11y` 189 PASS, 3 FAIL: the paper not reached by
  `phone`'s and `a11y`'s walks (the walks then learnt the dialog at Report (PDF)) and axe `start-recent` at 1024-hc
  (a 10 s wait timed out; passed in run 2 and the whole run); (2) `phone,a11y` 90 PASS, 0 FAIL.
- The whole `npm run ui`: 708 PASS, 3 FAIL, all in area `report` and all the harness's: a local `shot` shadowed the
  screenshot helper (the EN tone-harm report threw, leaving the dialog open for the rows after it), and the 20× wait
  row kept only the last wait it saw (the preview's, which since this step's clock fix shows too). Fixed; area
  `report` alone then 27 PASS, 0 FAIL (so 720 PASS, 0 FAIL over the run).
- **B-EXPORT for the report** (`perf.mjs --budget=export-report`, 5 runs, quiet machine): Report (PDF) of the 2^20-point
  tone on a fresh page (its chunk, pdf-lib and STIX Two included) 121 ms median, 128 ms p95, from the click to the file;
  Report (HTML) 24 ms; no main-thread task over 50 ms; no wait shown, as a span under 140 ms asks. The wait shows past
  150 ms (area `report` at 20× CPU). The first timing (250 ms, no wait seen) was measured from before Playwright's own
  click checks; `reportTimed` now times the click and the file in the page.
- **Found on the way:** the dialog's wait clock ticked every 250 ms only, so a file wait of 150 to 250 ms showed
  nothing; it now uses ../FftWait.tsx's `useWaitNow` (also ticks when a wait reaches 150 ms). And a report's first
  file counts its wait from the click (`askedAt`), until a file answers it: the report's words register when its chunk
  arrives, which changes `t` and starts the file again, so a wait begun after the chunk would have hidden the chunk's
  time.
- B-JS 250.9 kB (≤ 251.475): the report chunk is not in the first load (area `report` checks it is not even loaded
  with the dialog).
- `npm run verify` passes (check:repo first found two raw `#ffffff` in FftExport.module.css; the frame now takes
  `--pl-well`: the canvas is drawn on white and the HTML paints its own).
- Screenshots (not in the repo): the PDF preview at 1440 px (EN) and the sheet at 390 px (NB).

## Left for later

- BL338 stays open (each figure's convention in words is not printed).
- The HTML's print fit is measured with Edge's fonts on Windows (Segoe UI); another system's fonts could wrap the
  conditions or Details differently. The 8.5 mm to spare covers a few lines.
