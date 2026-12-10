# E2c-1: the Data group on the new writers (page)

Step E2c-1 of the FFT plan (research [notes-E2-research.md](notes-E2-research.md) §2, §5, §6 "E2c-1"; E2a's and
E2b's "For E2c-1" in [notes-E2a.md](notes-E2a.md) and [notes-E2b.md](notes-E2b.md)). No file in lib/plotter/,
components/Plotter/, lib/fft/plot/, and not lib/fft/export/report*.ts or resultsText.ts changed.

## What was done, and where

- **The Data group on the model's writers** (components/Fft/export/ExportData.tsx): `dataFile(f, result, view, t,
  compare, at, language)` builds `resultsModel(result, view, t, at, language)` (or `compareModel(compare, t)`) and
  writes it with lib/fft/export/resultsText.ts (`resultsCsv`, `resultsJson`, `resultsLatex`, `resultsMarkdown`,
  `compareCsv`, `compareLatex`). The file names stay E1e's (`<data>_results.<ext>`, `fft_compare.<ext>`). The two
  words the model leaves to its caller (reportModel.ts was not this step's to change) are filled in on the model by
  the dialog: the metric table's sub-line column head `fft.export.subHead` ("Details", "Detaljer": the report's own
  head for the same column) and the Compare caption written for a file, `fft.export.compareTitle` ("Figures of merit
  of {n} datasets: {name} analysed with its setup, each other one with its own defaults", NB likewise), in place of
  the dock's `fft.compare.caption`. ExportDialog.tsx passes the page's view, words and language (`useI18n().locale`)
  and keeps the file's time with the file (`made.at`); the harness's hook `window.__fft.exportData` now holds
  `{ result, compare, view, language, at }`. ExportData.tsx also registers the Compare dock's and the checks' words
  (`lib/ui/i18nRegister/fftCompare`, `fftCheckText`) in the dialog's chunk: the model asks for both, and each loads
  only with its part, so a file written before them carried a key (found by area `report`).
- **One formatter for page and files** (lib/fft/resultsWords.ts, E2a's): DockTables.tsx draws its cells from
  `harmonicCells` and `spurCells`; ChecksList.tsx a check's level, sentence and look from `checkText` (its own
  `checkWords` went: `checkParams` is the same function); CompareDock.tsx a row from `compareCells` and
  `COMPARE_METRICS` (its own `METRICS` and `valOf` went) and each check from `checkText`. So the dock's Compare table
  now shows each figure as the Results rail does, in the page's language: before, it showed the engine's English
  `formatted` (a capped SNR read "> 250 (no noise in the record)" in the dock and "> 250" with a sub-line in Results;
  now "> 250" in both, and the Norwegian decimal words where the rail has them). A figure's cell has `data-metric`.
  ChecksList shows a look line only where the words have one (it printed the key before, never seen in practice).
- **Caption Copy** (ExportCaption.tsx): `texRich(text)` in place of `escapeLatex`: sub- and superscripts as
  `\textsubscript{}`/`\textsuperscript{}`, thin spaces as `\,`.
- **Removed**: lib/fft/export/results.ts (the old writers); lib/fft/export/escape.ts is `texRich` and `mdText` only
  (`escapeXml`, `escapeLatex`, `sanitizeCsvCell`, `pyStringLiteral` went). lib/fft/fft.test.ts now tests the
  plotter's `csvCell` and `pyStr`, `texRich`, `mdText` and the results files through the model;
  lib/fft/twoToneWords.test.ts reads the products in the new CSV (`product,m2n-1,order,2f₁ − f₂,3,,3,`). No word
  became unused (the old writers wrote English of their own).
- **The coherence badge** (M-FUND's, `coherenceKey` in components/Fft/setup/CoherenceBox): not moved. E2a's notes
  say moving it to lib/ would let the model carry it, but the model (reportModel.ts) was not this step's to change,
  so a move alone would change nothing; BL340 keeps it.

## The harness

- **Area `report`** (scripts/harness/fft/ui-report.mjs, `runReport`, listed in ui.mjs `AREAS` and its header): see
  modules-harness-ui-2.md. In EN and NB contexts with the hook; the writers called in Node through `tsImport` with
  `pageWords` (reportTestWords.ts) and the files' two words. EN on the 12-bit example: E1e's `data files` checks
  (moved, now on the new writers) and the Compare formats' reasons; EN and NB on `tone-harm` and the Two-Tone
  example: the four results files equal the writers' and hold the page's strings (Results rows by id, the dock's
  Harmonics/products and Spurs rows, the checks; JSON and CSV by id, LaTeX and Markdown read back by read-exports.mjs
  equal to the JSON's); with three datasets the Compare CSV and LaTeX equal the writers' and every cell is the dock's.
- **Area `export`** (ui-export.mjs, 40 901 → 31 443 bytes): `data files` and `compare formats` left for `report`;
  the caption Copy is read back through `texDecode` (read-exports.mjs, `texRich`'s inverse).
- **Area `numbers`** (ui-twotone.mjs): the Two-Tone CSV's products by id `m<m>n<n>`, `m2n-1` named "2f₁ − f₂" with
  order 3, each level equal to the dock's cell. **Area `compare`** (ui-compare.mjs): the Compare CSV read as CSV
  (`parseCsv`: a row's checks are one cell with a line each) with a row per dataset and its name, fs, N, window and
  figures equal to the dock's cells.
- **check-misc.mjs SEC "escapes"**: on the plotter's `xmlText` and `csvCell`, the FFT's `texRich` and `mdText`, and a
  hostile name in resultsText.ts' CSV, Markdown and LaTeX (through the model).

## The numbers

- Area runs (two of three): run 1 (`report`, `export`, `numbers`, `compare`) 50 PASS, 4 FAIL, all in `report`: the
  harness read a check's level for its sentence (selector fixed), and **a page bug**: a file written on the 12-bit
  example before the Compare tab or the checks' words had loaded carried the key `fft.compare.dataset` as its dataset
  label (CSV, JSON). The Compare dock's and the checks' words register only with their parts, and the model asks for
  both, so ExportData.tsx now registers them in the dialog's chunk. Run 2: 54 PASS, 0 FAIL, 2 NOTE (379 s).
- The whole `npm run ui`: 696 PASS, 0 FAIL, 0 XFAIL, 11 NOTE (707 rows, 1097 s; was 690 PASS of 702 in E1e). Area
  `report` 9 checks (6 EN, 3 NB), `export` 2 fewer.
- FFT `npm run check`: 788 PASS, 0 FAIL, 0 XFAIL, 32 NOTE (SEC "escapes" on the new functions).
- `npm test`: 1235 of 1237 pass (2 skipped), as before (fft.test.ts and twoToneWords.test.ts on the new functions).
- B-JS 250.9 kB of 251.475 (E1e measured 250.5, before E2a's formatters joined resultsWords.ts on the first load); the
  writers, the model and the two registered word sets are in the dialog's chunk.
- `npm run verify` passes (typecheck, npm test, check:repo with EN/NB parity and the 40 kB budget, build:export).
- ui-export.mjs 40 901 → 31 443 bytes; ui-report.mjs 21.5 kB.

## For E2c-2

- The Data group's `dataFile` is synchronous; the report's files are async (`runSliced(reportPdfSteps(…))`): E2c-2
  adds `report-pdf` and `report-html` with their own wait, and imports `lib/ui/i18nRegister/fftReport` in the report's
  chunk. The model for the report is `resultsModel(result, view, t, at, locale)` as here (the sub-line head is the
  report's own `fft.report.details`).
- Area `report` is founded: add the downloads and checks of research §5 there (PDF by pdf.js, HTML opened with every
  request logged); `shown(page)` already reads the page's Results rows, dock tables and checks, and `compareShown`
  shows how to compare them with the readers' keys.
- `fft.compare.caption` still titles the dock's table; the files use `fft.export.compareTitle`.
- BL340: the M-FUND coherence badge in the model (move `coherenceKey` to lib/fft/ when reportModel.ts may change).

## Coordinator's check

- Area `compare`'s row "Compare's analyses show their wait" failed 3 of 3 runs at 7da243be on a quiet machine: the
  tab's "n left…" and the pending rows showed, the status line nothing. Cause, measured in the page: the worker keeps
  the stages it computed while each record was the active one, so Compare's two analyses (noise-white-10M.wav,
  perf-cmp-1.wav) took about 70 and 150 ms, at or under `SHOW_AFTER_MS`, and rightly showed no wait. The row had
  passed when the machine was loaded enough to stretch them. Not caused by E2c-1.
- Found on the way, in the page: the wait clock (`useWaitNow`, FftWait.tsx) ticked only every 250 ms, so a wait of
  150 to 250 ms (up to 400 ms for a wait begun after another) showed nothing. It now also ticks once when a wait
  reaches 150 ms (StatusWait in FftShell.tsx and `FftWaitBar` pass their list).
- The row now opens the tab at 20× CPU (CDP; the waits run 460 to 750 ms) and judges the status line by each
  analysis's span timed from its `analyse` post to the worker's reply (init script `timeAnalyses`): past 250 ms it
  must name a record, under 140 ms show nothing, between a NOTE. The status line is watched by a MutationObserver
  (a rAF loop misses what a slowed page shows between frames). Area `compare` 18 PASS 0 FAIL in 3 runs in a row;
  areas `waits` and `numbers` 23 PASS 0 FAIL; npm test 1235 pass (2 skipped).
