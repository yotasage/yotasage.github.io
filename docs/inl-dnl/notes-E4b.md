# INL & DNL analyser: notes of step E4b (JPG, CSV, One PDF and the batch)

Step E4b of [milestones-7.md](milestones-7.md) (D88, D90, D91, D92). Module maps: [modules-export.md](modules-export.md)
(jpgDpi.ts, figCsv.ts, pdfBook.ts), [modules-export-tab.md](modules-export-tab.md) (batch.ts, files.ts),
[modules-harness.md](modules-harness.md) (batch-case.mjs).

## What E5a–E5c use

- **Jobs**: `fileJobs(figures, { look: doc.look, files: doc.files, measure, more, label }, formats?)` with one
  `FileFigure` per checked figure: `make` is the E2 builder wrapped as `lookSource` wants (`(theme, w, h) =>
  FigureInput`), `values` the name tokens (`source`, `chart`, `code`; add `session`, `preset`, `date` once for the batch),
  `title` the figure's name, `extra` its notes and legend place for Python/TikZ. `label(format, n, of, title)` gives the
  status line's words ("PDF 3 of 12: A − B · DNL", E5c's i18n). A Sweep figure's jobs need its lanes first (E2b's
  `SweepRequests`): ask before the batch, or give it a larger `weight`.
- **Runner**: `const run = runBatch({ figures, jobs, pattern: doc.files.namePattern, layout: doc.files.zip,
  zipName: zipName(session) }, onProgress)`; `onProgress` gets `{ step, steps, label, files, bytes, leftMs, done }`
  before each step (show it past 150 ms; `leftMs` null until one step is done). `run.cancel()` from the toolbar's
  Cancel; `await run.result` is null when cancelled, else `{ kind, name, data, files }`: save `data` as `name`.
  `kind` `single` when one file came out (Save with one format: the file itself), `zip` otherwise.
- **One PDF**: `runBatch({ ...plan, jobs: pdfJobs(figs, ctx), combine: bookCombine(name, title) })`.
- **Clipboard (E5c)**: Copy data is `figureCsv(fileSpec(f, look), shape, '\t').text`; Copy Python/TikZ call
  `pythonScript`/`tikzFile` on `fileSpec` as files.ts does.
- **Fonts and pdf-lib** load inside the first drawn job (figures.ts' `pubFont`, pdfBook's import), so the first step
  is longer; E5c's "Loading the fonts…" belongs to step 0.

## Choices made here

- **Python in a batch saves `<stem>_matplotlib.pdf/.png`** (as the publication dialog's ZIP), so running
  `make_all.py` in a flat ZIP never overwrites the drawn files. `embedPoints` counts points (`specPoints`): past it the
  script reads `<stem>_matplotlib_data.csv`, TikZ writes `.dat` tables (rows).
- **Stems** are unique in any case *and* in the ASCII form the Python and TikZ writers give their files (`A−B` and
  `A+B` are both `A_B` there), so a script never reads another figure's data.
- **CSV**: wide only when every series has the same x, else long, also when wide is asked; most golden figures are
  long (a fit, a missing-codes marker, a band on its own x). Guides and spans are left out as frame items.
- **figures.tex** uses `standalone` + `\includestandalone[mode=tex]` inside an `adjustbox` (at most the text width and
  0.85 of its height; a figure is scaled down, never up) and `table/search path={.,tikz}` for the .dat tables.
- **The JPG** is figures.ts' `figurePng` with `image/jpeg` and the quality, then `withJpgDpi` (the canvas writes units
  0). A JPEG with no JFIF gets one after SOI.
- **The thesis font** (notes-E3.md): python.ts `cmuText` writes every character outside the safe ASCII as mathtext
  for cmr10: TeX symbols (`\pm`, `\rightarrow`, `-` for U+2212, `\mu`, `^{\circ}`, `<`, `\_`, `\{`…), else
  `\mathrm{c}` (matplotlib's STIX fallback of the `cm` set) or `\mathbb{c}` for U+00A0–U+00C4 and U+2219, which cmr10
  maps to ligatures and accents; `"` prints as `”`. Unicode spaces become plain spaces. STIX text is unchanged.
  check-py.mjs fails on any glyph warning and checks the thesis texts outside mathtext.

## Checks

Unit tests (Node 26 and Node 22): jpgDpi (density read back, insert after SOI), figCsv (all 29 golden cases wide and
long read by `parseWaveformText` equal to the spec, hidden trace out, escapes), pdfBook (three sizes read back), batch
(12 × 7: 99 paths in folders, `_2` stem, 85 steps with files and time left, cancel at step 5 and in the ZIP step give
null, flat, combine, single), files (code formats through the runner, `embedPoints`, DPI cap, `cmuText`).
check-py.mjs: no glyph warning in 126 scripts, 250 thesis texts clean, `make_all.py` of a 6-figure batch makes 6 PDFs
and PNGs. check-tex.mjs: `figures.tex` of an 8-figure batch with 28 .dat tables compiles to 8 pages.

## Left for later

- The drawn formats (PDF, SVG, PNG, JPG) of files.ts run only in a browser: E5c's ui area must save a batch with
  them and read back the JPG's DPI and the book's pages.
- A name clash between a figure's stem and another's derived name (`a` and `a_matplotlib`) is renamed `_2` at the path
  only; the script inside keeps its own data name. Very unlikely with the default pattern.
