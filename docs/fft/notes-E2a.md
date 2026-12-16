# E2a: the results model and the four text writers (engine)

Step E2a of the FFT plan (research [notes-E2-research.md](notes-E2-research.md) §2, §3, §5, §6 "E2a", §7). Engine
only: no component, nothing in lib/plotter/, lib/fft/plot/ or lib/ui/i18n/ and not lib/fft/export/results.ts changed;
no browser run.

## What was done, and where

- **The model** (lib/fft/export/reportModel.ts): `resultsModel(result, view, t, at, language)` gives every string the
  page shows, beside its raw value (`Shown {text, value, code?}`; non-finite values `null`): the figures of merit in the
  Results rail's order (HEAD_IDS first, then the rest, M-HD2 kept) as `metricText` and `conventionWords` give them; the
  conditions as `captionLines` and the caption as `captionText` (caption.ts); the checks as the Checks list words them;
  the dock's Harmonics (or two-tone products, key `H3` / `m2n-1`, `name.code` the engine's label) and Spurs rows; the
  heads and titles in the page's words; `conventions` (schema 1's summary, the band `lo..hi` or `full`) and `raw`
  (window metrics, time grid, resample) language-free. `compareModel(results, t)` is the Compare dock's table (columns
  `fs, n, window, M-SNDR, M-ENOB, M-SNR, M-THD, M-SFDR, checks`, each cell with its raw value or the window's id).
  The model formats no number itself.
- **The row formatters** (lib/fft/resultsWords.ts, additions only): `checkParams` (ChecksList's `checkWords`),
  `checkText` (level word, sentence, the `fft.look.<id>` line where the words have one), `harmonicCells`, `spurCells`,
  `COMPARE_METRICS`, `compareCells`; the components still format by themselves until E2c-1.
- **The writers** (lib/fft/export/resultsText.ts): `resultsCsv` (one long table, `Section, Id, Field, Label, Shown,
  Unit, Value, Code`: record, conventions, conditions, caption, a metric's `value`, `sub` and `convention` rows, a
  harmonic's or product's `order, ideal, folded, zone, level, overlap`, a spur's `freq, bin, level`, a check's `text`
  and `look`), `resultsJson` (`schemaVersion: 2`, the model as it is), `resultsLatex` (booktabs only: the metrics with
  the caption as `\caption`, the harmonics or products, the spurs or a paragraph saying there are none, the checks as
  `itemize`), `resultsMarkdown` (title with the dataset, signal, time, the metric table, conditions, harmonics, spurs,
  checks), `compareCsv` (per column the shown text and `<id>:value`, `window:id`, the checks one per line in
  `checks:list`) and `compareLatex`.
- **Escapes** (lib/fft/export/escape.ts): `texRich` (the plotter's `texRuns` with Unicode sub- and superscripts as
  `\textsubscript{}`/`\textsuperscript{}`, and the thin space U+2009/U+202F as `\,`: `texText` alone writes both as
  `?`) and `mdText` (the plotter's `xmlText`, CommonMark's inline markup characters (backslash, backtick, `*`, `_`, `[`, `]`, `|`, `~`) backslash-escaped, line breaks as
  spaces). The old `escapeXml`, `escapeLatex`, `sanitizeCsvCell`, `pyStringLiteral` stay until E2c-1.
- **Unit tests**: reportModel.test.ts (every string against the page's functions in EN and NB, no missing word key,
  the machine fields equal in both languages, two tones, NaN → null, compareModel) and resultsText.test.ts (texRich,
  mdText, CSV columns and ids in both languages, raw values by `Object.is`, JSON schema 2, a hostile name in every
  writer, the product `2f₁ − f₂` in LaTeX, Markdown and CSV, Compare CSV and LaTeX), with their words and analyses in
  reportTestWords.ts.
- **Harness**: group `report` (scripts/harness/fft/check-report.mjs, registered in check.mjs; `--only=report`, about
  10 s) with the readers in read-exports.mjs (RFC 4180 with the guard's `'` undone, JSON.parse, LaTeX by rows and cells
  with `texText` inverted per character, Markdown by rows and list items with escapes and entities undone). The old
  A-EXPORT row (tone-harm, substring, XFAIL "step E2") left check-misc.mjs.

## The numbers

- A-EXPORT: 66 rows (33 fixtures of `FIXTURES`' fast tier × EN, NB), all PASS: about 600 to 3 600 strings per row
  (6 formats), each equal to what the page's functions give, raw values exact; plus "hostile name" PASS.
- EXP-TEX "results <fixture>": 34 rows (33 fixtures and the hostile name), each EN, NB and both Compare files
  `\input` into one article with booktabs: PASS, no error, no missing character.
- FFT `npm run check`: 713 PASS, 0 FAIL, 0 XFAIL, 32 NOTE (745 rows; was 609 PASS, 1 XFAIL: the old A-EXPORT row). A
  first full run under 99 % CPU from other sessions failed FIG-T (36 ms against 30; lib/fft/plot, untouched); `--only=fig`
  at 2 % load passed, and the full run again at low load gave the counts above.
- `npm test`: 1229 of 1231 pass (2 skipped; 13 new). Under the same load sliced.test.ts and handoffProgress.test.ts
  missed their timings once; `npm run verify` (typecheck, npm test, check:repo, build:export) then passed whole.
  check:repo's import check does not resolve a dotted helper name (`reportWords.testlib`), so the tests' helper is
  `reportTestWords.ts`.

## For E2b and E2c-1

- **Words wanted** (none added here; lib/ui/i18n was off limits): a head for the metric table's sub-line column (empty
  today in LaTeX and Markdown); a label for the export's time (CSV `Label` empty, Markdown a bare ISO time); the
  report's own heading (the model's `title` is `fft.results.title`, "Figures of Merit"); the LaTeX files' first-line
  comment is English ("Written by the FFT & Spectrum Analyzer; needs \usepackage{booktabs}"); Compare's caption reuses
  `fft.compare.caption`, which describes the dock rather than a file.
- **E2c-1 changes the page** when CompareDock moves onto `compareCells`: the dock shows the engine's English
  `formatted` today (`valOf`), the model the Results rail's `metricText` in the page's language (a capped SNR reads
  "> 250" with its sub-line in Results, "> 250 (no noise in the record)" in the dock). The dock lists a check as
  "Warning sentence", the Compare CSV as "Warning: sentence".
- ChecksList shows the `fft.look.<id>` line only where a check has no fix button; the model always carries it.
- The M-FUND row's coherence badge (`coherenceKey`, components/Fft/setup/CoherenceBox) is not in the model; moving it
  to lib/ would let the model carry it.
- The SEC "escapes" row in check-misc.mjs still reads results.ts and the old escapes (E2c-1 moves it to resultsText.ts
  and the plotter's functions); ExportCaption's Copy goes to `texRich`.
- reportModel.ts and resultsText.ts are imported by no page yet; resultsWords.ts (first load) grew by its formatters.
- For E2b: the report's readers belong in read-exports.mjs with the same canonical keys (`metric/<i>/value`,
  `harm/<i>/level`, `check/<i>/text`, …), so `expected()` in check-report.mjs compares them unchanged.
