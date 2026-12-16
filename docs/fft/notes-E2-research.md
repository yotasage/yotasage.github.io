# E2 research: results exports and the one-page measurement report from one model

Research for step E2 (milestones-2.md "E2"; accuracy.md A-EXPORT; security.md §2). No product code. Read at
`fft` 26fd2d50. Marks: (V) verified in the code at a line, (G) a proposal or a default this note decides.

## 0. In short

- **Today** the four results writers (lib/fft/export/results.ts, 8.6 kB) write English only, from the engine's
  `MetricValue.formatted` (English) or the raw number, with the FFT's own LaTeX escaper; harmonics and spurs at other
  precisions than the dock shows, spurs and check sentences absent. A-EXPORT checks one fixture by substring and only
  CSV fails it (§1).
- **One model** (G): `lib/fft/export/reportModel.ts` builds, from a result, the view and the page's words, every string
  the page shows (metrics, conditions, checks, harmonics, spurs, Compare rows) beside its raw value; the CSV, JSON,
  LaTeX and Markdown writers and the report only lay it out (§2).
- **Escaping** through the plotter's `csvCell`, `xmlText`/`xmlAttr`, `texText`/`texRuns` and the PDF writer's
  `PdfFonts`; the FFT's copies in lib/fft/export/escape.ts go (§3).
- **The report** (G): HTML self-contained (CSP meta, no script, figure as inline SVG, system fonts) and a one-page A4
  PDF: a display list of the page written by the plotter's `writeDisplayListPdf`, the figure's own PDF placed on it with
  pdf-lib's `embedPdf`/`drawPage`, STIX Two embedded; both lazy behind the Data group (§4).
- **Steps** (G): E2a engine (model, writers, A-EXPORT PASS on the four formats), E2b engine (the report, A-EXPORT on
  PDF and HTML), E2c-1 page (the Data group on the new writers, shared row formatters, escapes cleaned up, area
  `report` founded), E2c-2 page (the two report formats, preview, downloads) (§6). No owner question (§7).

## 1. Today (V)

### 1.1 What each writer writes

| Writer | Content | Differs from what the page shows |
|---|---|---|
| `exportResultsCsv` (results.ts:44-87) | Section, Key, Value, Unit, Convention: dataset and signal; 13 conventions as `String(v)` (fs raw, band `a..b`); each metric's **`String(m.value)`** (full precision), else `m.formatted`; each harmonic/product `h.dbc.toFixed(4)` with `folded=…toFixed(3)Hz;zone=…`; each check `id, level, JSON params` | metrics not as shown (the XFAIL); dBc at 4 decimals (page 2, `fmtDb(h.dbc, 2, 'dBc')`, DockTables.tsx:47); frequencies at 3 decimals in Hz (page `fmtSi(…, 'Hz', 5)`, :44-45); spurs absent; checks as JSON, not sentences; labels English, the label not the id |
| `exportResultsJson` (:90-121) | schema 1: conventions, window metrics, timeGrid, resample, metrics `{id, group, label, value, formatted, unit, convention}`, `harmonics`, `topSpurs`, `checks` as the engine's objects | `formatted` is the engine's English (`metricText` may say other words, e.g. SNR capped, resultsWords.ts:92-104); tables raw only |
| `exportResultsLatex` (:124-148) | booktabs table Metric, Value, Unit, Convention; caption with raw N and the window; checks as a `%` comment | the convention as its code (`snr:excl-H2..H10`), not the words the page shows (`conventionWords`); FFT `escapeLatex`, not the plotter's `texText` (security.md §2 asks the move); no harmonics, spurs or conditions |
| `exportResultsMarkdown` (:151-174) | title, signal, window with ENBW, `N = …, fs = ${fs} Hz` raw, metric table, checks as JSON | fs raw (`1000000 Hz`; page `fmtSi(fs, 'Hz', 5)` = `1 MHz`); `>` of "> 250 …" as `&gt;` (mdText = xmlText); no harmonics, spurs, conditions |
| `exportBatchCompareCsv` (:179-197) | one row per dataset: 7 metrics `toFixed(4)` | the Compare dock shows `m.formatted` (CompareDock.tsx:50), fs `fmtSi(fs, 'S/s', 5)`, N `fmtInt` (:137-138) |
| `exportBatchCompareLatex` (:200-218) | `formatted` of 5 metrics | as shown, but English and the window's id (`resolvedWindow`), not its name |

What the page shows, and through which function (V): a metric row `metricText(m, t)` → `label`, `formatted`, `unit`,
`sub` (ResultsList.tsx:109-111; the rail leaves out `M-HD2`, :37, "exports keep them"); conditions
`conditionsLines(r, t)` (ResultsAndChecks.tsx:52); a check `t(chk.words ?? fft.checks.<id>, checkWords(params, t))` with
its level `t(fft.checks.level.<level>)` and look `t(fft.look.<id>)` (ChecksList.tsx:101-118; `checkWords` lives in the
component, :21-24); the harmonics row `harmonicName(h)`, `fmtSi(idealFreqHz, 'Hz', 5)`, `fmtSi(foldedFreqHz, 'Hz', 5)`,
`NZ${zone}`, `fmtDb(dbc, 2, 'dBc')`, `overlapWords` (DockTables.tsx:41-48); a spur `label`, `fmtSi(freqHz, 'Hz', 5)`,
`fmtInt(bin)`, `fmtDb(dbc, 2, 'dBc')` (:72-77). Every number goes through lib/fft/format.ts, locale-free, thousands
grouped with U+2009 (GROUP) from five digits.

### 1.2 What A-EXPORT checks now

check-misc.mjs:201-208: `tone-harm` only, metrics with a finite value only, `outs[k].includes(m.formatted)` (a
substring: `60.00` is found inside `-60.00`; an escaped string is not found), English only, no harmonics, spurs, checks,
conditions, Compare or report; XFAIL "step E2" because CSV writes `String(value)` (notes-S1a.md:49). accuracy.md:102
asks every fixture, identical strings at the shown precision.

**A-EXPORT as E2 sets it (G):** for every fixture of `FIXTURES` (families.mjs:493; the 10 M tier with `--all`), in
English and Norwegian, every shown string of the model (§2) is read **back** from each format by a parser of that
format (not found by substring) and equals the model's string exactly; the model's strings equal what the page's own
functions give (same imports), and the UI area `report` compares them with the page's DOM (§5). Compare: two pairs of
fixtures. One row per fixture and language; the detail names the format, the key and both strings of the first
differences.

## 2. One model (G)

`lib/fft/export/reportModel.ts` (framework-free, ~10 kB), the only place that turns a result into text:

```ts
/** A shown string and what it stands for. */
interface Shown { text: string; value: number | null }        // value: raw, full precision; null if none
interface ModelMetric {
  id: string; group: MetricGroup; headline: boolean;
  label: string; shown: string; unit: string; sub?: string;     // metricText(m, t): as ResultsList shows
  value: number | null; engineUnit: string;                     // raw value and the engine's unit
  convention: string; conventionText: string;                   // code (machine) and conventionWords(m, t)
}
interface ModelCheck { id: string; level: CheckLevel; levelText: string; text: string; look?: string; params?: Record<string, string | number> }
interface ModelHarmonic { key: string; order: number; m?: number; n?: number;
  name: Shown /*harmonicName*/; ideal: Shown; folded: Shown; zone: Shown; level: Shown /*dBc*/; overlap: string }
interface ModelSpur { label: string; freq: Shown; bin: Shown; level: Shown }
interface ResultsModel {
  schema: 2; language: 'en' | 'nb'; at: string /* ISO, given by the caller */;
  dataset: string; signal: string; unit: string;
  title: string;                                                 // the report's heading in words
  conditions: string[];                                          // captionLines(r, view, t) (caption.ts)
  caption: string;                                               // captionText(r, view, t)
  conventions: Record<string, string | number | boolean>;        // today's summary, machine keys
  metrics: ModelMetric[];                                        // HEAD_IDS order first, then the rail's; M-HD2 kept
  checks: ModelCheck[]; harmonics: { title: string; two: boolean; rows: ModelHarmonic[] };
  spurs: { title: string; rows: ModelSpur[] };
  raw: { windowMetrics, timeGrid, resample }                     // JSON only, as schema 1
}
function resultsModel(r: AnalysisResult, view: CaptionView, t: Words, at: Date): ResultsModel
interface CompareModel { headers: string[]; rows: { dataset: string; cells: Shown[] }[] }
function compareModel(rows: readonly AnalysisResult[], t: Words): CompareModel   // as CompareDock shows
```

- **The row formatters move to lib/** so the page and the model call the same function: `harmonicCells(h, t)`,
  `spurCells(s)`, `checkText(chk, t)` (with `checkWords` from ChecksList.tsx) and `compareCells(r)` in
  lib/fft/resultsWords.ts (already on the first load; DockTables, ChecksList and CompareDock then call them, so B-JS
  moves by bytes, not kB). The model never formats a number itself.
- **Raw next to shown:** JSON keeps both side by side (`"shown": "-60.00", "value": -60.00123…`); raw as JSON numbers
  (shortest round trip), non-finite as `null`. CSV carries both columns. LaTeX, Markdown and the report carry the
  shown text only (they are read by people).
- **Language:** every text a person reads is in the page's language (labels, shown values, units in words, conditions,
  check sentences, titles); every machine field is language-free (metric and check ids, convention codes, check level
  codes, raw values, the engine unit, JSON keys). A script reads `id` and `value` in either language.
- Writers in `lib/fft/export/resultsText.ts` (G, replaces results.ts; ~15 kB):
  - **CSV** long format, one table: `Section, Id, Field, Label, Shown, Unit, Value, Code`. A metric is one row
    (`Field` `value`) plus one `sub` row when it has a sub-line; a harmonic five rows (`level`, `ideal`, `folded`,
    `zone`, `overlap`); a spur three; a check one (`Shown` its sentence, `Code` its level); conditions one row each
    (`Field` `condition`); conventions one row each (`Value` raw). Every cell through `csvCell(…, ',')`.
  - **JSON** `schemaVersion: 2`, the model as it is (`at`, `language`, `raw` included).
  - **LaTeX** one file: a booktabs table of metrics (Metric, Value, Unit, Convention in words) with `\caption{}` the
    model's caption, a second of harmonics/products and spurs, the checks as an `itemize`; needs booktabs only;
    compiles with pdflatex.
  - **Markdown** title, conditions as a list, metric, harmonic and spur tables, checks as a list.
  - **Compare** CSV (dataset, then `Shown` and `Value` per figure) and LaTeX from `compareModel`.

## 3. Escaping (G; the plotter's functions, security.md §2)

| Format | Function | Notes |
|---|---|---|
| CSV | lib/plotter/escape.ts `csvCell(v, ',')` (:217) | the formula guard adds `'` to a cell starting `= + - @` that is not a plain number: shown `-60.00` stays a number, `-596 nV` gets `'`. That apostrophe is the one change the A-EXPORT reader undoes (exactly the guard's rule) |
| LaTeX | `texText` (:120) for names, `texRuns` (:157) through a new FFT `texRich(s)` in lib/fft/export/escape.ts that turns Unicode sub/superscript digits (`f₁`, `10⁻³`) into runs first | `texText` alone writes `₁` as `?` (beyond U+017F, :130); the FFT's `escapeLatex` maps `₀` only. The reader for A-EXPORT inverts `texText`'s table (built by calling it per character) and `\textsubscript{}` |
| Markdown | `mdText` (moves from results.ts to escape.ts): `xmlText` (:175), then CommonMark backslash escapes for `\ \` * _ [ ] |`, line breaks to spaces | entities and backslashes are what a renderer undoes; the reader decodes the five entities and `\`-escapes |
| HTML (report) | `xmlText` for text, `xmlAttr` (:187) for attributes; the figure is the plotter's SVG writer's output (already escaped, X3), inlined without its own XML prolog (it has none, svg.ts:276) | plus a CSP `<meta>` (§4.1) so even a missed escape cannot fetch or run anything |
| PDF (report) | the plotter's `PdfFonts` pieces (scene/pdf.ts:155-180: the publication font, Symbol, else `pdfText`) through `writeDisplayListPdf`; strings are hex in the content stream (X4) | nothing spliced by hand |

lib/fft/export/escape.ts then holds `texRich` and `mdText` only: `escapeXml`, `escapeLatex`, `sanitizeCsvCell` and
`pyStringLiteral` go (their callers: ExportCaption.tsx:31 Copy → `texRich`; fft.test.ts:13 and check-misc.mjs SEC
"escapes" → the plotter's functions).

## 4. The report (G)

### 4.1 HTML

`lib/fft/export/reportHtml.ts`: `reportHtml(model, figureSvg, paper): string`. One file, `<slug>_report.html`:
`<meta charset>`, `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';
img-src data:; font-src data:">`, one `<style>` (light, print CSS `@page { size: A4 portrait; margin: 14mm }` so the
browser's Print gives the same one page), no `<script>`, no external URL but the tool's address as plain text. Fonts:
the system stack (`system-ui, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`; numbers `ui-monospace, Consolas,
monospace`, tabular): nothing to fetch. The figure: `figureFileSteps(fig, 'svg', …)`'s text inlined (its publication
font, if any, embedded by `SvgPubFonts` as data URLs, allowed by `font-src data:`; `idPrefix` keeps ids unique). Every
shown cell carries `data-k` (`m:M-SNR`, `h:3:level`, …) for the harness.

### 4.2 PDF

`lib/fft/export/reportLayout.ts` + `reportPdf.ts`:

- `reportLayout(model, paper, measure, figureAspect): { list: DisplayList; figure: Rect; cut: { harmonics: number; spurs: number } }`
  lays out the page as a plotter `DisplayList` (scene/list.ts: `DLText` and `DLRect` rules) in points; the figure's
  rectangle is left empty. Measured with the PDF's own fonts (`PdfFonts.measure`), so what is laid out is what is
  written.
- `reportPdfSteps(model, fig, setup, paper): Steps<Uint8Array>`: `import('@cantoo/pdf-lib')` (already a lazy chunk of
  the figure PDF), fonts by `loadPubFontSteps(setup.pubFont ?? 'stix')`, `new PdfFonts(doc, lib, pub)`,
  `writeDisplayListPdfSteps(doc, list, fonts, 1)` (one unit = one point; one page, A4 595.28 × 841.89 pt or Letter
  612 × 792), the figure's PDF from `figureFileSteps(fig, 'pdf', …)` at the rectangle's size (a custom `ExportSetup`:
  `widthPt` the text width, `heightPt` from the fit, `textPt` 8, `pubFont` as the report's) placed with
  `doc.embedPdf(bytes)` → `page.drawPage(emb, rect)` (vector, the site's PDF tools do the same in lib/pdf/nup.ts:191),
  `fonts.finish()`, `doc.save({ objectsPerTick: 20 })`. In slices (`runSliced`, 8 ms), so no task over 50 ms.
- **Why this route:** the plotter's writer, fonts and escaping are reused unchanged (no lib/plotter change); the figure
  is the figure export byte for byte; text is real text (pdf.js reads it back). Rejected: the browser's Print to PDF
  (not a file the tool makes, not checkable), pdf-lib's `drawText` (WinAnsi only: no µ, Ω, U+2009, U+2212), pdf.js
  (a reader), translating the figure's display list into the page (no translate item in `DisplayItem`, list.ts:110;
  markers hold `Float64Array`s).
- **Fonts and the two PDF-only normalisations:** STIX Two's `latin` subset covers U+2009 and U+2212 (fonts/registry.ts:45-46); its subsets have
  no subscript digits, so `f₁` is laid out as rich text (`DLText.rich`, `f_{1}`), which pdf.js reads as `f` and `1`.
  The A-EXPORT PDF reader therefore maps sub/superscript digits to plain digits on both sides, and (only if the step
  finds a glyph missing, mapped to U+0020) U+2009 to a space. Nothing else may differ.
- **B-JS:** none of it on the first load: the report modules load by `await import` when a report format is chosen
  (the Data group in the dialog's chunk); the model and text writers are in the dialog's chunk (a few kB). Bar: B-JS ≤
  251.475 kB (250.5 at E1e). **40 kB rule:** each new file well under (estimates: model 10, text writers 15, layout 20,
  PDF 6, HTML 12 kB); ExportDialog.tsx is 30.4 kB, so the report's options and preview go in a new
  `components/Fft/export/ExportReport.tsx`.

### 4.3 What one page holds, in order

A4 portrait, 40 pt margins (515 pt text width), body 9 pt, tables 8 pt, nothing under 8 pt (the figures' floor):

1. Heading: the report's title with the dataset, the signal, the date and time of export, the tool's address.
2. The figure: the **spectrum** as the page shows it (its zoom, Y unit and scale, markers, notes, Compare overlays;
   `{ ...view, tab: 'spectrum' }`), in the dialog's chosen look and publication font, text width × 0.5 (min 0.35),
   no in-figure caption (the conditions follow it).
3. Conditions: `captionLines` in two columns.
4. Figures of merit: the headline metrics first (HEAD_IDS), then the rest, two columns of label, value, unit and
   sub-line.
5. Checks: level and sentence each, or "No checks fired".
6. Harmonics (or two-tone products) and spurs, side by side when both fit.
7. Footer: conventions in words, the tool's name and address.

**Fit:** if it does not fit, the figure shrinks to its minimum, then the tables are cut with a line "n more rows in
the CSV and JSON" (`cut` in the layout's result; the HTML is never cut). The two-tone case at H = 10 is the longest
(products of orders 2…10); the step measures it.

### 4.4 Where it is reached and its preview

The Export dialog's Data group gains **Report (PDF)** and **Report (HTML)** first, then Results CSV, JSON, LaTeX,
Markdown, Compare CSV, LaTeX (`DataFormat` gains `report-pdf`, `report-html`; `dataFile` becomes async for them, a
`fftWaits` wait of kind `export` as the others). The Results card's link still opens at Results CSV (the last format is
remembered, `lastExport`). Options under the preview: paper (A4, Letter; `ys.fft.reportPaper.v1`); the look and font
are the Figure group's setup. **Preview:** PDF: the layout's display list drawn on a canvas (the plotter's canvas
writer, scene/canvas.ts `drawDisplayListSteps`) with the figure's own preview (`figurePreviewSteps`) in its rectangle, so the preview is the
file, as E1's; HTML: the file in an `<iframe sandbox srcdoc>` (no scripts; the CSP holds), scaled to the column. The
24-line text well stays for the text formats.

## 5. The harness (G)

**Engine, `npm run check`:** a new group `report` (`check-report.mjs`; check-misc.mjs is 32 kB and A-EXPORT leaves it)
with A-EXPORT rows as in §1.2. Readers in a harness `read-exports.mjs`: an RFC 4180 CSV parser (plus the guard's `'`),
`JSON.parse`, a LaTeX table reader (`&` cells, `\\` rows, the inverse of `texText`'s map and `\textsubscript`), a
Markdown table reader (unescaped `|`, entities, backslashes), the HTML's `data-k` cells (entities decoded), the PDF's
text through `pdf-read.mjs` `readPdf` (items on the label's line joined). Words in Node as check-exp.mjs does
(i18n modules imported, :29-31; fonts by `setFontFileLoader`, :43). Also: SEC "report" (a hostile dataset name in
both reports: no element, attribute or `<script>` from it, the CSP meta present, the name read back from the PDF);
LaTeX of every fixture compiles with pdflatex where found (SKIP as EXP-TEX otherwise); the report PDF is one page of
A4, no text under 8 pt, fonts embedded.

**UI, a new area `report`** (ui-report.mjs; ui-export.mjs is 40 901 B, 59 B under the 40 960 limit, so the area
`export`'s `dataFiles` and `compareFormats` checks move into it): the Data group's formats and order; each text file
equal to the writer called in Node on the page's result (`window.__fft.exportData`, `tsImport`) in EN and NB; the
report PDF downloaded, read by pdf.js: one page, A4 (Letter when chosen), fonts embedded, no text under 8 pt, every
value of the page's DOM (Results rows' `[data-part=value]`, the dock tables' cells, the check sentences) found as
shown; the report HTML opened from disk in a new page with every request logged: none but the document (no `http`,
no `file` beyond it), no script, the CSP meta, one inline `<svg>`, its `data-k` cells equal to the page's DOM; the
preview present for both; the wait when slow; the report chunk absent from the first load. Other areas touched:
`export` (the moved checks gone), `numbers` (ui-twotone.mjs' two-tone CSV, new columns), `compare` (Compare CSV
columns), `onehome` (the Data group's controls), `layout` and `a11y` (a state `export-report` in shots-states.mjs),
`phone` (the sheet's Data group).

**B-EXPORT** (performance.md:14): a note row for the report: PDF and HTML of a 2^20-point spectrum on a fresh page,
≤ 1 s, no main-thread task over 50 ms, wait shown.

## 6. Proposed code steps (G)

Each brief: run only the named areas while working (at most three runs), then the whole `npm run ui` once; no code
change after the whole run except a fix for its failure. Engine steps first.

**E2a: the model and the four text writers (engine, ~130k).** `reportModel.ts` (§2), `resultsText.ts` (CSV, JSON,
LaTeX, Markdown, Compare CSV and LaTeX over the model), `escape.ts` gains `texRich` and `mdText` (old functions kept
until E2c-1), the row formatters in resultsWords.ts (new functions only; the components are not changed yet), unit
tests (`reportModel.test.ts`, `resultsText.test.ts`: hostile names, a two-tone product name, NB). Harness: group
`report` with A-EXPORT on the new writers and the readers; the old A-EXPORT row removed from check-misc.mjs.
**May change:** lib/fft/export/** (not results.ts), lib/fft/resultsWords.ts (additions), their tests,
scripts/harness/fft/check-report.mjs, read-exports.mjs, check.mjs (the group), check-misc.mjs (the row's removal),
docs. **Must not touch:** components/**, lib/plotter/**, lib/fft/plot/**, results.ts. **Read:** this note §1–§3, §5;
lib/fft/resultsWords.ts, format.ts (outline), caption.ts, ResultsList.tsx:95-140, DockTables.tsx:20-90,
ChecksList.tsx:15-30 and 95-120, CompareDock.tsx:45-55 and 125-145; lib/plotter/escape.ts:50-232; check-exp.mjs:1-90.
**Done when:** A-EXPORT PASS on every fixture of `FIXTURES` in EN and NB for CSV, JSON, LaTeX, Markdown and Compare
(rows: fixtures × 2), 0 XFAIL in `npm run check` (609 PASS or more, 0 FAIL); each fixture's LaTeX compiles with pdflatex
(or SKIP with the reason); `npm test`, typecheck and `npm run verify` pass. No ui run.

**E2b: the report (engine, ~140k).** `reportLayout.ts`, `reportPdf.ts`, `reportHtml.ts` (§4.1–4.3), words EN and NB
in `lib/ui/i18n/fftReport.ts` and `fftReportNb.ts` registered by `lib/ui/i18nRegister/fftReport.ts` (loaded with the
report), unit tests (one page, fit and cut, hostile name, CSP, no script). Harness: A-EXPORT's PDF and HTML readers on
every fixture in EN and NB; SEC "report"; the one-page, size and font rows; a Node timing row for the 2^20-point case.
**May change:** lib/fft/export/report*.ts, lib/ui/i18n/fftReport*.ts, lib/ui/i18nRegister/fftReport.ts, tests,
scripts/harness/fft/check-report.mjs, read-exports.mjs, pdf-read.mjs (additions), docs. **Must not touch:**
components/**, lib/plotter/** (a writer that cannot do what the report needs is reported to the coordinator),
lib/fft/plot/** but calls. **Read:** §2–§5; docs/plotter/modules-scene.md (list, pdf, svg, canvas rows);
modules-export.md (fonts); lib/plotter/scene/pdf.ts:60-220 and 595-640; lib/plotter/exportPdf.ts:70-130;
lib/fft/plot/figureExport.ts:44-210; lib/pdf/nup.ts:180-195. **Done when:** A-EXPORT PASS for PDF and HTML on every
fixture in EN and NB; every report PDF one page (A4 and Letter on two fixtures), no text under 8 pt, fonts embedded;
two-tone H = 10 fits or cuts with the line; SEC report PASS; Node time of the 2^20-point report ≤ 1 s; `npm run check`
0 FAIL 0 XFAIL; `npm test`, verify. No ui run.

**E2c-1: the Data group on the new writers (page, ~110k).** ExportData.tsx `dataFile(f, result, view, t, compare)` on
`resultsText.ts`; DockTables, ChecksList and CompareDock on the shared row formatters; ExportCaption's Copy on
`texRich`; results.ts deleted; escape.ts reduced to `texRich` and `mdText` (fft.test.ts, check-misc.mjs SEC on the
plotter's functions); area `report` founded with `dataFiles` and `compareFormats` moved from ui-export.mjs and the
NB files; `numbers`, `compare` updated. **May change:** components/Fft/export/**, DockTables.tsx, ChecksList.tsx,
CompareDock.tsx, lib/fft/export/escape.ts, results.ts (deletion), lib/fft/fft.test.ts, scripts/harness/fft/ui*.mjs,
check-misc.mjs (SEC), docs. **Must not touch:** lib/plotter/**, lib/fft/export/report*.ts. **Read:** §2, §5;
notes-E1e.md; ExportData.tsx; ExportDialog.tsx by outline (the Data group's wait and Copy); ui-export.mjs:435-530.
**Done when:** areas `report`, `export`, `numbers`, `compare` PASS, then the whole `npm run ui` 0 FAIL; B-JS ≤
251.475 kB; `npm run check` 0 FAIL 0 XFAIL; verify.

**E2c-2: the report in the dialog (page, ~130k).** `report-pdf`, `report-html` in the Data group (first), the new
`ExportReport.tsx` (paper choice, the canvas and iframe previews), the async file with its wait, words in
fftExport.ts; area `report` adds the downloads and checks of §5; `layout`/`a11y` state `export-report`; `onehome`,
`phone`. **May change:** components/Fft/export/**, lib/ui/i18n/fftExport.ts, styles/FftExport.module.css,
scripts/harness/fft/ui*.mjs, shots-states.mjs, docs (performance.md B-EXPORT note row, status.md, howto.md's export
part). **Must not touch:** lib/plotter/**, lib/fft/export/report*.ts but a fix the area finds (reported). **Read:**
§4–§5; notes-E1d-1.md and notes-E1e.md; ExportDialog.tsx by outline. **Done when:** area `report` PASS (PDF one page,
pdf.js finds every DOM value as shown in EN and NB on `tone-harm` and the Two-Tone example; HTML makes no request,
has no script, its cells equal the DOM); B-EXPORT for the report ≤ 1 s, no task over 50 ms, wait shown; B-JS ≤
251.475 kB with the report chunk off the first load; the whole `npm run ui` 0 FAIL; `npm run check` 0 FAIL 0 XFAIL;
verify. Milestone E2 done.

## 7. Defaults for the open points (G)

1. **Page language for people, language-free for machines** (§2): the report and LaTeX/Markdown are read by people
   in the page's language, as the caption already is; ids, codes and raw values keep a script working in either.
2. **Shown and raw side by side** in CSV and JSON; shown only elsewhere. accuracy.md asks the shown strings; format.ts's
   rule "data exports keep full precision" stays true through the raw column.
3. **CSV long format** (one table, `Field` column): a spreadsheet pivots it, a script filters it; several tables in
   one CSV break most readers.
4. **JSON schema 2**; schema 1 had no outside users (the tool is the owner's own).
5. **The plotter's escapes, the FFT's removed** (security.md §2 says so); `texRich` adds only the sub/superscript
   runs on top of the plotter's `texRuns`.
6. **The report's figure is the spectrum as shown**, in the dialog's look and font, without its caption (the
   conditions are printed under it).
7. **A4 by default, Letter as a choice**: the owner is in Norway; the choice is remembered.
8. **PDF by the plotter's display-list writer and an embedded figure page**, STIX Two by default (full Unicode with
   ToUnicode); not the browser's print.
9. **HTML with system fonts, a CSP meta and no script**; print CSS for one page.
10. **One page by a fit rule** (figure shrinks, then tables cut with a pointer to the CSV/JSON); nothing under 8 pt.
11. **Previews:** the PDF as its own drawing on a canvas, the HTML in a sandboxed iframe.
12. **Report formats first in the Data group**; the Results card's link keeps opening at Results CSV.
13. **Compare in the model** too: its CSV and LaTeX write what the dock shows, so A-EXPORT covers them.
14. **The date** in the report and JSON is the export's time, given by the caller (tests fix it).

None needs the owner: each can be changed later without losing anything.
