# INL & DNL analyser: notes of step E0 (phase 10 research: the Export tab)

Research for phase 10 (R28, the owner, 2026-12-10; it answers R24). Written 2026-12-10 on `inl-dnl-3` at `f0096c16`
by the E0 research agent; no code changed. **V** = read in the code or docs (file named), **G** = a proposal. The steps
are in [milestones-7.md](milestones-7.md); the decisions D80–D95 are in §12 for the coordinator to merge into
[decisions-2.md](decisions-2.md); backlog ids BL485–BL495 in §13.

## 0. In short

- **A third workspace tab, "Analyser · Theory · Export"**, built as the Theory tab is (D49: the analyser kept mounted,
  hidden and inert under it; `#export` in the link; `workspace: 'export'` in the session), its content the lazy part
  `exportTab`. Three regions as the studio has them: **Figures** on the left (the batch's figures, Add figure, Data and
  documents), the **preview** in the middle (the file's own drawing at printed size, or its code), the **settings** on
  the right in the Inspector's frame, as tabs **Figure · Look · Files**.
- **Its own state** (`ExportDoc`): the figures (each its own source, chart kind, code, range, traces, title, labels and
  notes), **one look** for the batch (preset, size, text, lines, markers, palette, grid, legend, background, DPI) and
  the output choices; its own undo; in the session file (`export`) and in kept settings (`inl.export.v1`). Nothing reads
  the Analyser's source, tab, pick or zoom. The only bridges are explicit: the chart's export button in the Analyser and
  "Add the chart shown in the Analyser" copy that chart once.
- **Formats**: PNG, SVG and PDF (today's writers, figures.ts), JPG (new, small), Python/matplotlib (today's python.ts
  with the look added), **TikZ/pgfplots** (new, from the same figure spec as Python), CSV of the plotted data (new, from
  the spec), a multi-page PDF of the batch (new, small) and a ZIP of everything. The tables, the report and the numpy
  script move in from Export ▾ with today's writers. EPS and others are not worth it now (§5).
- **Removed from the Analyser**: the dialog "Figure for publication…" (FigureExport.tsx, the part `figExport`), every
  chart button's menu and the Export ▾ menu. The toolbar gets one **Export** button (opens the tab, as the FFT's E1d-1
  put one button where its menu was); the chart's export button in the view group opens the tab **with that chart**.
  Save and open session and Copy settings link move to File ▾.
- **The hard part is the inputs, not the writers**: today a figure exists only while its chart is on screen
  (figureRegistry.ts). The tab needs every kind of every source built from the session alone, so the input building
  moves out of the components into pure builders (E2a, E2b) that the screen calls too.
- **Shared studio kit**: the tab's shell imports nothing of `lib/inl/` (BL487 can move it later); **no plotter file
  changes** in phase 10. **B-JS**: the first load gains a word and a thin frame, E6's removals give more back.

## 1. What exists today (V)

| Piece | Where | In phase 10 |
|---|---|---|
| Figure slots `overview`, `settling`, `chart`, `adc` (the shown tab only, registered while drawn) | components/Inl/figureRegistry.ts | Kept only to tell the Analyser's button which chart it hands over; the tab builds from E2's builders |
| Drawn files: `figureLayout` (ptPerUnit = textPt / 10, lines scaled to the widest trace), `figureList`, `figureSvg`, `figurePdf`, `figurePng`; STIX Two Text, CMU Serif | lib/inl/export/figures.ts | Reused unchanged; the look is applied before them (E3) |
| `pubList`, `pubDrawn` (PNG with pHYs), `pubPython`, `pubZip` | lib/inl/export/pubFigure.ts, pngDpi.ts | `pubList`/`pubDrawn` reused; `pubZip` replaced by the batch ZIP (E4b) |
| `PyFigure` per chart family, one matplotlib writer, checked by check-py.mjs (1e-12) | lib/inl/export/pyspec/, python.ts, pyparts.ts | The spec becomes the semantic figure for Python, TikZ and CSV; it gains the look's fields (E3) |
| The dialog "Figure for publication…" (part `figExport`) | FigureExport.tsx, styles/InlExport.module.css, inlFig*.ts | Removed in E6; its preview and waits are the model for the tab's |
| Export ▾ (Codes of the shown source, ADC tables, Visits, Runs, Levels, each figure as PNG/SVG/PDF and "Figure for publication…", Report, numpy script, session, link) and the chart buttons' menus | ExportMenu.tsx (first load), ExportItems.tsx (part `exportMenu`), FigureButton.tsx | The menus go; items to the tab (data, documents) or File ▾ (session, link) |
| `saveCodes`, `saveVisits`, `saveRuns`, `saveLevels`, `saveAdc*`, `saveReport`, `saveScript`, `saveSession`, `settingsLink` | components/Inl/exportRun.ts | Kept; the tab passes **its own** source pick |
| INL and DNL of every source built without the screen (`chartsOf`) | reportInput.ts | The precedent for E2 |
| Presets, the shared setup `ys.plotter.exportSetup.v1`, `pyStr`, `texText`, `csvCell`, fonts, scene writers | lib/plotter/exportPresets.ts, ExportSetupFields.tsx, escape.ts, fonts/, scene/ | Imported unchanged. scene/tikz.ts writes the plotter's scene figure, which INL's charts lack: INL writes its own TikZ from its spec |
| FFT: its own lazy Export **dialog** (preview at printed size, waits with Cancel, a caption seam), one Export button where its menu was, Ctrl+E | yotasage-fft, E1a–E1e (notes-E1-research.md §0, coordinator.md) | Same button and Ctrl+E; INL's tab is larger (a batch, content per figure), §11 |

How a chart gets its input today (V): ResultCharts inline (`resultsSeries`, guides, words, carries, polynomials, the
comparison, the view and looks); CompareBox `useCompare`, ArchBox `useArch`, DriftBox `useDriftView`, compareMore.ts
`noiseOf`/`updownOf`: `useMemo`s around plain code over the session, `resultSources(x)` and the lane metas; adcFigure.ts
`adcFigureInput`; the Sweep's lanes from the worker (`x.overview(...)`). So every kind but the Sweep is built from data
on the main thread; the Sweep needs a worker request of its own.

## 2. The catalogue: what can be exported

Per **source** (V: resultSources.ts, adcView.ts, chart/kinds.ts):

| Source | Chart kinds | Notes |
|---|---|---|
| The pair (differential) | Transfer, INL, DNL, DNL histogram; Runs, Up/down, Drift (one code), Noise, Pair (P, N, differential, common mode), Logs (every source); Bits, Averaging (Allan); Drift model, Auxiliary (when computed) | Pair overlaid, side by side or stacked as the chart's own options, chosen per figure |
| Each DAC log (A, B, …) | The same without Pair | |
| Each ADC log | ADC code histogram, ADC transition levels | |
| The Sweep | One figure of chosen lanes (each log, the differential, P, N, CM) over a chosen time range | A worker request at the figure's width (§7) |
| The settling chart | One log, one step | Drawn formats only (no Python family today; BL489) |

A kind a source cannot give (no runs, no drift model, fewer than two codes) is listed **disabled with its reason**, the
way the toolbar's buttons are (D57), never hidden. One-code charts (Drift, Averaging, Auxiliary) get the figure's own
code choice (◀ ▶, typed, "Largest spread"), as V6c's selector, independent of the Analyser's pick.

**Data and documents** (the list's second group, each with its own source pick where it has one): Codes CSV/TSV (any
DAC source), ADC codes CSV/TSV and histogram CSV (any ADC log), Visits CSV, Runs CSV, Levels over time CSV, Report PDF
and HTML (every source, as today), the numpy recompute script. Today's writers; the tab only chooses what they get.

## 3. Layout (G)

The tab's view sits under the title bar over the analyser's place, as Theory's does. Studio look (D14): the plotter's
panel frame, `Section`, `Field`, `Row`, `PlSelect`, `toolBtn`, toolbar classes, imported unchanged as INL's Inspector
does (W4a–W4d).

**1440 px.** A toolbar row in the plotter's toolbar markup: Add figure ▾ | Save (the chosen formats of the selected
figure) · Save all ▾ (ZIP of the checked figures, one PDF of them) · Copy ▾ (image, SVG, Python, TikZ, data as TSV) |
the preview's zoom (Fit, 100 %) and its mode (Figure · Python · TikZ · CSV) ······ Undo, Redo. Below it:

- **Left, Figures (280 px, the Data panel's width)**: the batch as rows in the plotter's trace-row look: a checkbox (in
  the batch or not), a small mark of the chart kind, the name ("A − B · INL"), the source and, when the figure has its
  own size, a chip; a row's press selects it for the preview and the Figure tab; ⋯ menu: Duplicate, Rename, Remove,
  Move up/down; Delete removes with one undo entry. Under it the group **Data and documents** (§2), each row a button
  with its format choice. Empty at first: the list says "No figures yet" with **Add figure** and **Add the chart shown
  in the Analyser** (disabled with its reason when the Analyser shows none).
- **Middle, Preview**: the selected figure drawn at its printed size at 96 DPI × the device ratio on a paper-coloured
  page with a thin outline, centred; "Fit" shrinks it to the room and says the percentage (as the dialog's caption
  does today); a size line under it ("252 × 180 pt · text 8 pt · PNG 2100 × 1500 px at 600 dpi"). In code modes the
  same place shows the file's text (monospace, read-only, the first 2 000 lines with "… N more lines" and Copy). A
  figure whose source is gone (a log removed, another file) shows why, with "Choose another source".
- **Right, Settings (320 px, the Inspector's width)** in the plotter's `InspectorFrame`, tabs **Figure · Look ·
  Files**:
  - *Figure* (this figure only): source, chart kind, the kind's own options (line, guides, pair layout, runs as
    lines or differences), code (one-code kinds), lanes and time range (Sweep), **axis ranges** per panel (from, to,
    Fit; "Copy the Analyser's zoom" as a button), **traces** (the plotter's trace rows: eye, colour mark, name, and a
    row's press opens its look: colour, width, dash, marker, size, opacity, name, as TraceInspector.tsx's fields),
    **title** (none by default), **axis labels** (each panel's x and y, the chart's own words as placeholders, units
    kept unless typed), **legend** (place: the chart's, a corner, outside right, below, none; columns), **annotations**
    (keep the notes copied from the Analyser, add text; a note is edited on the preview as on a chart, BL490), and a
    **size override** ("Use the look's size" on by default; off: width and height of its own, e.g. one figure across
    two columns).
  - *Look* (every figure in the batch): **preset** (§4), size, text (font, text pt, the title and label scale), lines
    (width pt, the widest trace), markers (size, on lines or not), **palette** (§6), grid (none, major, major and
    minor), frame (box or left-bottom axes), tick direction (in, out), legend default place and frame, background
    (white, transparent: PNG, SVG and PDF; JPG always white), "Save look as preset…".
  - *Files*: formats to save (checkboxes: PDF, SVG, PNG, JPG, Python, TikZ, CSV), DPI (from the preset, editable; PNG
    and JPG; the 8192 px cap said), JPG quality (default 92), Python data inside the script up to 1 MB (D55) or beside
    it, TikZ data inline up to 20 000 points or in `.dat` files beside it, the **file name** pattern (§9) with a live
    example, and the ZIP's layout (folders per format or flat).

**1024 px.** Left 220 px, right 280 px, the preview between (at least about 480 px); the left panel folds by its toggle
([◧], as the Analyser's), giving the preview the room; the toolbar's words become icons with tooltips as the
plotter's from 1240 px.

**390 px (phone).** One column: the toolbar is two lines (Add figure, Save, Save all ▾, Copy ▾; Undo, Redo), then a
figure picker (a select of the batch's figures with the count checked), the preview fitted to the width (pinch or
Fit/100 % to look closer), then the three settings tabs as full-width sections below (the Inspector's phone sheet is
not needed: the tab has the whole screen). Data and documents sit at the bottom. The three workspace tabs must fit the
title bar: the title already shortens to "INL & DNL" below 420 px (V: InlTitleBar.tsx); E5a measures "Analysator ·
Teori · Eksport" at 390 px and, if it does not fit, shows the home icon alone there (the full name kept for screen
readers).

## 4. Presets (G)

Two kinds, both on the Look tab, shown as one grouped choice:

1. **Page presets**: the plotter's `EXPORT_PRESETS` through `ExportSetupFields`, imported unchanged (Default, IEEE
   one and two columns, ACS, Elsevier and Nature one and two columns, thesis A4, slide 16:9, Custom), so the size, text,
   lines, font and DPI read and behave as in the plotter's and the FFT's dialogs. The setup stays **shared** through
   `ys.plotter.exportSetup.v1` as D54 chose: the tab starts from it when neither a session nor the tab's kept settings
   hold one, and writes it back on change, so a paper's figures from the three tools still match.
2. **Look presets** of the tab's own (INL files, no plotter change): **Publication** (the page preset's sizes, grid
   off, markers small, box frame, ticks in), **Print in greyscale** (Publication with the greyscale palette and dashes),
   **Slides 16:9** (slide page, lines 2.25 pt, markers larger, grid major), **Poster** (a Custom page of 250 × 160 mm,
   text 24 pt, lines 3 pt, 300 dpi; the plotter's list has no poster) and **As on screen** (today's one-click look:
   the Default page, the site's print theme). Each sets the page and the look together; a later edit makes the choice
   "Custom", as `editSetup` does for pages.
3. **Saved presets**: "Save look as preset…" names the current look (page and look) and keeps it in `inl.export.v1`
   (at most 32, with Rename and Delete) and in the session file; a session opened elsewhere brings its presets.

Adding Poster (or a beamer page) to the shared `EXPORT_PRESETS` would change two plotter files and their words: only
after the FFT coordinator agrees (BL486).

## 5. Formats (G, with what each reuses)

| Format | Writer | New or reused | Notes |
|---|---|---|---|
| PDF | figures.ts `figurePdf` (the plotter's scene/pdf.ts, embedded STIX Two or CMU subsets) | Reused | Vector, size in points |
| SVG | figures.ts `figureSvg` | Reused | Fonts as `@font-face` subsets (plotter's SvgPubFonts) |
| PNG | figures.ts `figurePng` + pngDpi.ts `withDpi` | Reused | At the DPI, pHYs written; transparent when asked |
| JPG | the PNG's canvas through `toBlob('image/jpeg', q)` on a white background, then a JFIF APP0 density in dpi (`jpgDpi.ts`, like pngDpi.ts) | New, about 80 lines | Quality 0.5–1, default 0.92 |
| Python (matplotlib) | python.ts `pythonScript` on the spec | Reused, extended by the look (E3) | Data inside up to 1 MB, else `<stem>_data.csv` (D55); checked by running it (check-py.mjs) |
| TikZ/pgfplots | new `lib/inl/export/tikz.ts` from the same `PyFigure` | New, about 900 lines | §8 |
| CSV of the plotted data | new `lib/inl/export/figCsv.ts` from the spec's series arrays | New, about 200 lines | Wide (one x column and a column per series) when every series of a panel shares its x, else long (`panel, trace, series, x, y, low, high`); `csvCell` rule, full precision; hidden traces left out |
| One PDF of the batch | new `pdfBook(files)` copying each figure's page into one document with `@cantoo/pdf-lib` (on the site already) | New, about 60 lines | Each page at its figure's size |
| ZIP | fflate `zipSync` as pubZip, or its streaming `Zip` for large batches | Reused library | §9 |
| Tables, report, numpy script | tables.ts, adcTables.ts, report.ts, script.ts through exportRun.ts | Reused | Their own source picks |

**Not worth it now**: EPS (every journal that asks takes PDF, and `pdftops -eps` makes one; BL485), EMF/WMF (Word
takes SVG since Office 2016's later builds; the PNG covers the rest), WebP/AVIF (no gain for line art), PGF with text
typeset by LaTeX (`.pgf`/`pdf_tex`; TikZ covers it), XLSX (CSV opens in every spreadsheet; BL492).

## 6. The look and palettes (G)

Where each look option is applied, so every format gets the same figure from one place:

| Option | Applied to | Formats |
|---|---|---|
| Trace colour, width, dash, marker, size, opacity, name, hidden | The chart input's `style` and `names` (frame.ts `ChartStyle`, P5a's looks) | All (the spec's `PyLook` comes from the same style) |
| Palette | A mapping of the style's colours by trace order before building (`paletteStyle`) | All |
| Axis ranges | The input's `view` (`ChartView` per panel) | All |
| Axis labels, title | The input's `words` for labels; the title as a frame item above the panels (the build height lowered by its line) and `PyFigure.title` | All |
| Grid, frame, tick direction | New optional `FrameInput` fields drawn by frame.ts; absent gives today's lists, so the goldens hold | All (python.ts `ax.grid`, `spines`, `tick_params`; TikZ `grid=`, `axis lines=`) |
| Text size and font | figures.ts' layout (ptPerUnit from text pt), the label and title scale as frame fields | All; TikZ uses the document's font and says so in a comment |
| Line width | `scaleLines` (the widest trace = the preset's pt) | All (python.ts `linePt`) |
| Legend place, columns, frame | legend.ts `LegendPlace` plus `outside-right`, `below` and `none` | All |
| Background | The print theme's `bg` (white or none) | PNG, SVG, PDF; JPG white; TikZ and Python none (said in the parity note) |

**Palettes**: *As in the Analyser* (the copied colours: the logs' own and the kind's looks; the default), *Okabe–Ito*
(the site's `OKABE_ITO`, colour-blind safe by design), *Greyscale* (four greys from black, each trace also given its
own dash and marker, so traces stay apart in print), *Tol bright* and *Tol muted* (Paul Tol's qualitative schemes,
colour-blind safe, published free to use), *Black* (every trace black, distinguished by dash and marker). A
**colour-blind check** on the Look tab simulates protanopia, deuteranopia and tritanopia (Machado et al. 2009 matrices,
a cited source for `references.bib`) and the greyscale print (luminance), and warns when two shown traces of one
panel come closer than ΔE00 10, naming them. The diverging map of the Runs chart keeps its own scale (a greyscale
variant for the Greyscale palette).

## 7. State, independence and undo (G)

`ExportDoc` (framework-free, `lib/inl/exportTab/doc.ts`): `figures: ExportFigure[]` (id, name, `kind`, `source`
{kind: `dac` | `adc` | `sweep` | `settling`, id by log id or `pair`, with the log's name and SHA-256 kept so a session
opened on other files can match by name}, kind options, `code`, `view`, `looks` (per trace), `notes`, `title`,
`labels`, `legend`, `size` override, `inBatch`), `look` (page setup, text, lines, markers, palette, grid, frame,
ticks, legend default, background), `files` (formats, DPI, JPG quality, embed limits, name pattern, ZIP layout),
`selected`. Edits are pure functions with undo labels ("change palette to Greyscale", "remove figure A · INL"), as
plotState.ts' are; reading checks every field with limits (64 figures, names 160 characters, notes as plotState's).

- **Independent**: the tab never reads the Analyser's shown source, tab, pick, zoom or open sections. A new figure
  starts at Fit with the kind's looks and the logs' colours **copied at that moment** (they are properties of the
  traces, not a selection); later changes in the Analyser do not reach it. An analysis that changes (new settings,
  a removed log) changes the figures' **data**, as it must; a figure whose source is gone stays in the list, marked,
  and is skipped by Save all with a note.
- **From the Analyser, only when asked**: the chart's export button (view tools group) and "Add the chart shown in the
  Analyser" add a figure that copies that chart's kind, source, code, view, trace looks, legend place and notes, then
  switch to the tab with it selected. If the batch already has a figure of that kind and source, the button selects it
  and offers "Replace with the Analyser's view" in the status line rather than adding a twin.
- **Undo**: the tab has **its own stack** (100 entries), shown as Undo and Redo at its toolbar's right end; Ctrl+Z and
  Ctrl+Y act on the stack of the workspace shown. The Analyser's history does not hold export edits and the tab's does
  not hold analysis edits, so neither undoes the other unseen.
- **Kept**: `inl.export.v1` keeps the look, the files choices and the saved presets; the figure list is kept by kind and
  source **name**, so the next visit with the same logs finds its batch again (unmatched figures marked). The session
  file gets an optional `export` (the whole doc) and `workspace: 'export'` while the tab shows (session.ts, as P3's
  `workspace`). The settings link (`#inl=`, 4 kB) does not carry the doc (BL494).

## 8. TikZ/pgfplots (G)

A new writer `lib/inl/export/tikz.ts`, `tikzFile(fig: PyFigure, layout, opts) → { tex, dat[] }`, from the same spec
python.ts reads, so the two code formats cannot disagree on data:

- A `standalone` document (`\documentclass[tikz]{standalone}`, `pgfplots` with `compat=1.18`, `groupplots` not needed)
  with **each panel an `axis` at its own rectangle** (`scale only axis`, `width`/`height` in pt from the panel's plot
  rect at the layout's ptPerUnit, `at=` its corner), as the plotter's scene/tikz.ts places lanes, and
  `\useasboundingbox` of the figure's size, so the PDF's MediaBox is the preset's size.
- Series: `\addplot` with `table` (inline `row sep=\\`, or `\addplot table {<stem>_<n>.dat}` past 20 000 points in a
  figure, pdflatex's memory; a comment says to use lualatex for very large ones), steps as `const plot`, bars as
  `ybar interval` or `ybar` with `bar width` in axis units, error bars by `error bars/.cd, y explicit`, bands by
  `fill between` (pgfplots library) or a closed `\addplot[fill]` of the envelope, h/v lines and spans as
  `\draw` in `axis cs`, text and arrows as `\node`/`\draw[->]` in `axis cs`, the Runs map as `matrix plot*`.
- Looks: colours as `\definecolor{c<n>}{HTML}{…}`, widths in pt, dashes as `dash pattern`, markers as pgfplots marks
  (`*`, `square*`, `triangle*`, `diamond*`, `+`, `x`, `o`); the legend through `legend entries` and `legend pos` or
  `legend style={at=…}`; log axes `xmode=log`; time axes as seconds with a label (clock ticks are BL493).
- Every text through the plotter's `texText` (escape.ts: characters pdflatex cannot read become `?`) and the SI units
  as plain text, so a hostile log name cannot run TeX code.
- **The check** (harness, `check-tex.mjs`, run by `npm run check`): for every golden case at the Default and at IEEE
  one column, the coordinates written equal the spec's arrays (parsed back, relative 1e-12); every document compiles
  with `pdflatex -halt-on-error -interaction=nonstopmode -no-shell-escape` with no overfull box and no missing
  character; the PDF's MediaBox equals the preset's size within 0.5 pt; the hostile-name case compiles. TeX Live 2026
  is installed here (V: `command -v pdflatex lualatex` finds `/c/texlive/2026/bin/windows/`, on PATH; TeX Live 2023 is
  also present); without it the check is skipped with a note, as check-py.mjs does for Python. The EM simulation's
  check-figure.mjs has a finder for the TeX Live folders to copy.

## 9. Batch, files and the clipboard (G)

- **Save** saves the selected figure in each checked format; one format alone downloads directly, several as one ZIP.
  **Save all** saves the checked figures (the batch) with one look as one ZIP; **One PDF** puts the checked figures in
  one multi-page PDF. Ctrl+S on the tab is Save; Ctrl+E anywhere on the page opens the tab (as the FFT's Ctrl+E opens
  its dialog; free in INL, V: no binding).
- **File names**: a pattern with tokens `{session}` (the session's or first log's stem, exportRun.ts `baseName`),
  `{source}`, `{chart}`, `{code}`, `{preset}`, `{date}` (ISO, local), default `{session}_{source}_{chart}`, made safe by
  tables.ts `safeFileName`, unique within a ZIP (`_2`, `_3`). The ZIP is `{session}_figures.zip` with folders `pdf/`,
  `svg/`, `png/`, `jpg/`, `python/` (each `.py` with its `_data.csv` when beside it), `tikz/` (each `.tex` with its
  `.dat`), `csv/`, or flat when chosen; it also holds `figures.tex` (a LaTeX file `\input`-ing every TikZ figure in a
  `figure` environment with its name as caption) and `make_all.py` (runs every script) when those formats are in it.
- **Clipboard**: Copy image (the PNG through `ClipboardItem`; where the browser refuses, the status line says so and
  offers Save), Copy SVG (text), Copy Python, Copy TikZ, Copy data (the CSV as TSV, which pastes into a spreadsheet).
  A script whose data would not fit says it needs the ZIP's CSV, as Copy Python does today.

## 10. Every wait shown (G)

- **Preview**: rebuilt after each change, at most once per frame (the newest change wins, the plotter's `useLatest`
  pattern); past 150 ms "Drawing the preview…" over the old drawing (kept, dimmed). A Sweep figure asks the worker for
  its lanes at the figure's width and range (`x.overview(...)`, a request of its own that does not move the
  Analyser's Sweep), with the worker's progress and time left on the status line (kind `export`).
- **Code views**: written in slices; past 150 ms "Writing the script…".
- **Files**: a wait of kind `export` on the status line and, past 150 ms, in the tab's toolbar: the step ("PDF 3 of
  12: A − B · DNL"), a bar in files (bytes for a large CSV), time left from the rate, **Cancel** for a batch (nothing
  half-made is saved). Fonts and pdf-lib load inside the first file's wait ("Loading the fonts…").
- **The tab itself**: `PartLoading` in the view past 150 ms, as the theory's.

## 11. The shared studio kit (G)

The three studio tools export differently today: the plotter's ExportModal (bound to its data core), the FFT's dialog
(E1d, the plotter's `exportJob` over a plotter figure config), INL's dialog (display lists and `PyFigure`). The owner
asked for the tab in INL only; the FFT and the plotter may want it once the owner has used it.

- **Two layers.** The *shell*, generic: figure list, preview host (a display list drawn at a scale, the code view),
  look model, palettes and colour-blind check, batch runner, file names, ZIP layout, clipboard, undo, kept and
  session forms. The *provider*, per tool: the catalogue, how a figure is built with a look (display list, spec for
  code and CSV), the tool's own Figure fields. The shell's interface is written so the plotter's scene (`exportJob`)
  and the FFT's figure could be providers too.
- **In phase 10 both live in INL files**: the shell in `lib/inl/exportTab/` (no import from the rest of `lib/inl/`,
  a unit test reads its imports) and `components/Inl/export/`; the provider in `components/Inl/export/`.
- **No plotter file changes** (imports unchanged: exportPresets.ts, ExportSetupFields.tsx and its words, escape.ts,
  fonts/, scene/svg.ts, pdf.ts, canvas.ts, inspector/Frame.tsx, Field.tsx, `Section`, PlSelect.tsx,
  exportBasics.ts, PlotterToolbar.module.css, Plotter.module.css). The move to `lib/studio/export/` is BL487 (part
  of BL464), and a shared poster preset BL486, both after the FFT coordinator agrees. The coordinator sends this file
  to the FFT coordinator when E1 starts, so the two tools keep Ctrl+E, the one button, waits of kind `export` with
  Cancel and the shared setup key alike.

## 12. Decisions (for the coordinator to merge into decisions-2.md)

| ID | Decision | Status | Reason |
|---|---|---|---|
| D80 | **The Export tab** (R28, amends D49's two tabs): a third workspace tab, **"Analyser · Theory · Export"** (NB **"Analysator · Teori · Eksport"**), built as D49's Theory tab: the analyser kept laid out under it, hidden and inert, its keys off; `#export` in the link; `workspace: 'export'` in the session file (session.ts' `workspaceJson`); useTheoryTab.ts generalised to three workspaces (`theoryShown()` joined by `exportShown()`); the tab's frame ExportTab.tsx in the main chunk, its content the lazy part `exportTab`; on a phone the same three tabs in the title bar | Chosen 2026-12-10 (E0) | The owner asked for a tab "along with the analyser and theory tabs"; D49 already solved keeping the analyser's worker, state, views and undo while another view shows |
| D81 | **The tab's layout**: Figures left (280 px; 220 at 1024), the preview in the middle at printed size (Fit, 100 %; modes Figure · Python · TikZ · CSV), the settings right (320 px; 280 at 1024) in the plotter's `InspectorFrame` with tabs **Figure · Look · Files**; a toolbar row in the plotter's markup (Add figure ▾ · Save · Save all ▾ · Copy ▾ · zoom · mode ······ Undo, Redo); at 390 px one column (toolbar, figure picker, preview, the three tabs as sections, data at the bottom) | Chosen 2026-12-10 (E0) | The studio's places: lists left, properties right, the work in the middle (R26, D60, D61); a preview the size of the printed figure is what the dialog's users looked at |
| D82 | **Its own state, `ExportDoc`**: figures (each with its own source, kind, options, code, view, trace looks, notes, title, labels, legend, size override, in-batch flag), **one look** for the batch, output choices and the selection; pure edits with undo labels; **its own undo stack** (100), Ctrl+Z on the workspace shown; in the session file as `export` and in `inl.export.v1` (look, files, saved presets; the figure list by kind and source name); never in the settings link | Chosen 2026-12-10 (E0; Q4) | R28: "It should not depend on what is selected in the Analyser tab"; separate stacks keep an export edit from undoing an analysis and back |
| D83 | **Every chart from the session, not the screen**: pure input builders per chart family (`components/Inl/export/inputs/`) from the sources, the analysis, the ADC results and the lane metas, with words passed in; ResultCharts, CompareBox, ArchBox, DriftBox, AdcBox and the report call them too, so the screen and the files share one builder; the Sweep asks the worker for its own lanes; figureRegistry.ts stays only to tell the chart button which chart is shown | Chosen 2026-12-10 (E0) | Today a figure exists only while its chart is on screen (figureRegistry's slots); the tab must offer every kind for every source |
| D84 | **From the Analyser only when asked**: the chart's export button in the view tools group and "Add the chart shown in the Analyser" copy that chart (kind, source, code, view, trace looks, legend place, notes) into a new figure once and open the tab on it; an existing figure of that kind and source is selected instead, with "Replace with the Analyser's view" offered; nothing follows the Analyser afterwards | Chosen 2026-12-10 (E0) | Allowed by R28 as a visitor's choice; keeps the quick path from a chart to a file at two presses |
| D85 | **Presets**: the plotter's page presets through `ExportSetupFields` imported unchanged, the setup still shared by `ys.plotter.exportSetup.v1` (D54); the tab's own **look presets** Publication, Print in greyscale, Slides 16:9, Poster (Custom 250 × 160 mm, 24 pt, 3 pt, 300 dpi) and As on screen; **saved presets** (at most 32) in `inl.export.v1` and the session | Chosen 2026-12-10 (E0; Q5, Q6) | One page setup across the studio tools (D54); a poster in the shared list needs two plotter files (BL486) |
| D86 | **Where the look is applied**: trace looks, palette, ranges and labels on the chart input (style, names, view, words); title, grid, frame, tick direction, label and title scale and the legend's new places (outside right, below, none) as optional `FrameInput` fields of frame.ts and legend.ts whose absence gives today's display lists (goldens unchanged); text and lines by figures.ts' layout; the spec (`PyFigure`) carries the same, so drawn, Python, TikZ and CSV agree | Chosen 2026-12-10 (E0) | One place per option; the 29 goldens and check-py.mjs prove nothing else moved |
| D87 | **Palettes and the colour-blind check**: As in the Analyser (default), Okabe–Ito, Greyscale (greys plus a dash and a marker per trace), Tol bright, Tol muted, Black; a check simulating protanopia, deuteranopia and tritanopia (Machado et al. 2009) and greyscale print that names two traces of one panel closer than ΔE00 10 | Chosen 2026-12-10 (E0) | The owner asked for colours, greyscale and colour-blind safe; a check says when a choice fails instead of forbidding it (no forced modes) |
| D88 | **Formats**: PDF, SVG, PNG (figures.ts, reused), JPG (new, white background, JFIF dpi, quality 0.92), Python (python.ts, reused with the look), TikZ/pgfplots (new), CSV of the plotted data (new, wide or long), one PDF of the batch (new, pdf-lib), ZIP; the tables, report and numpy script moved in with their writers; EPS, EMF, WebP, PGF/pdf_tex and XLSX not now | Chosen 2026-12-10 (E0) | The owner's list plus what a paper needs (data beside the figure); the rest has no user that PDF, SVG or CSV does not serve |
| D89 | **TikZ from the figure spec**: `lib/inl/export/tikz.ts` writes a `standalone` pgfplots document from `PyFigure` with each panel an axis at its rectangle, the figure's bounding box, data inline up to 20 000 points else `.dat` files, text through the plotter's `texText`; checked by `check-tex.mjs` (coordinates equal the spec, pdflatex compiles with no overfull box or missing character, MediaBox the preset's size within 0.5 pt; skipped with a note without TeX Live) | Chosen 2026-12-10 (E0) | One semantic figure for both code formats; the plotter's scene/tikz.ts reads a scene INL's charts do not have; TeX Live 2026 is installed here |
| D90 | **Batch and file names**: Save (the selected figure in the checked formats), Save all (the checked figures with one look, one ZIP, folders per format or flat, `figures.tex` and `make_all.py` included), One PDF (a page per figure); names from a pattern `{session}_{source}_{chart}` with `{code}`, `{preset}`, `{date}`, made safe and unique | Chosen 2026-12-10 (E0) | "Batch export of several figures with one look"; names that sort by source and chart |
| D91 | **Clipboard**: Copy image (PNG by ClipboardItem, a note where refused), Copy SVG, Copy Python, Copy TikZ, Copy data (TSV) | Chosen 2026-12-10 (E0) | Pasting into slides, a notebook or a spreadsheet is the commonest quick use |
| D92 | **Waits in the tab**: the preview redrawn once per frame with the newest change, "Drawing the preview…" past 150 ms over the dimmed old one; the Sweep's own worker request with progress; every file a wait of kind `export` with its step, a bar in files (bytes for a large CSV), time left and Cancel for a batch; fonts and pdf-lib loading shown as part of the first file | Chosen 2026-12-10 (E0) | CLAUDE.md "every wait is shown" |
| D93 | **What leaves the Analyser**: the dialog "Figure for publication…" (FigureExport.tsx, part `figExport`, styles/InlExport.module.css, words inlFig*.ts), the chart buttons' menus (`FigureItems`, `FigExportHost`, `openFigExport`) and the Export ▾ menu (ExportMenu.tsx, ExportItems.tsx, part `exportMenu`) go; the toolbar gets one **Export** button opening the tab (the FFT's E1d-1 did the same), the view group's export button opens the tab with its chart (D84); Save session, Open session and Copy settings link move to File ▾; the dock's Codes copy stays | Chosen 2026-12-10 (E0; Q1, Q2) | "Keeping the export inside the Analyser is putting too much inside one tool"; one home for every export |
| D94 | **B-JS in phase 10**: the first load gains the third tab's words, the ExportTab frame and the Export button (target ≤ +0.6 kB) and loses ExportMenu.tsx and the dialog's host in E6, so phase 10 ends at or under W6's 116.1 kB; the part `exportTab` (shell, provider, builders, preview) is fetched at idle after the first result; the writers load per format on first use (`exportDrawn`: figures.ts, fonts, pdf-lib; `exportCode`: pyspec, python.ts, tikz.ts, figCsv.ts; fflate with the first ZIP) | Chosen 2026-12-10 (E0) | B-JS is at 116.1 of 120 kB; the tab is large but opened by few visits on their first view |
| D95 | **The shared studio kit**: the tab's shell (list, preview host, look, palettes, batch, names, ZIP, clipboard, undo, kept forms) in `lib/inl/exportTab/` and `components/Inl/export/` importing nothing of the rest of `lib/inl/` (a unit test reads its imports), INL's provider apart; no plotter file changes in phase 10, the plotter's parts imported unchanged; moving the shell to a shared place for the plotter and the FFT is BL487 (part of BL464), after the owner has used the tab and the FFT coordinator agrees | Chosen 2026-12-10 (E0) | The studio tools work as one (CLAUDE.md); a shell already free of INL makes a later move cheap without touching the FFT's work now |

## 13. Backlog (BL485–BL495; the coordinator writes them to docs/backlog/inl-dnl-2.md)

- **BL485** EPS export, only if a journal asks (PDF → PS through a writer of our own; `pdftops -eps` meanwhile).
- **BL486** Poster and beamer pages in the shared `EXPORT_PRESETS` (lib/plotter/exportPresets.ts and its words): needs
  the FFT coordinator's agreement; until then Poster is INL's look preset.
- **BL487** The Export tab's shell moved to `lib/studio/export/` and `components/Studio/export/` and offered to the
  plotter and the FFT as providers (part of BL464).
- **BL488** Figures composed of several charts (INL over DNL as (a) and (b), sharing the code axis) as one file.
- **BL489** A Python family and TikZ for the settling chart.
- **BL490** Notes added and dragged on the Export tab's preview (E5 adds text notes by fields only).
- **BL491** A caption in the figure (as the FFT's conditions caption, D24 there) through the plotter's caption seam.
- **BL492** XLSX of the plotted data and the tables.
- **BL493** Clock-time ticks in the TikZ Sweep and Drift (E4 writes seconds with a label).
- **BL494** The Export tab's figures in the settings link (too large for 4 kB today).
- **BL495** A contact sheet of the whole batch in the middle (thumbnails), beside the one-figure preview.

## 14. Questions (defaults taken; the work does not wait)

| Q | Question | Default taken |
|---|---|---|
| Q1 | Remove the Export ▾ menu entirely: figures, tables, report and script into the Export tab, session and link into File ▾? | Yes (D93) |
| Q2 | The chart's export button opens the Export tab with that chart, with no quick PNG/SVG/PDF menu left on it? | Yes (D84, D93); Copy image and Save are one press away in the tab |
| Q3 | One look for every figure in the batch, with only content and an optional size per figure? | Yes (D82) |
| Q4 | The Export tab's Undo separate from the Analyser's? | Yes (D82) |
| Q5 | The page setup still shared with the plotter (and the FFT) as D54 chose? | Yes (D85) |
| Q6 | The Poster preset as 250 × 160 mm, 24 pt text, 3 pt lines, 300 dpi? The owner may give a poster format | Yes (D85) |
| Q7 | Offer the same Export tab to the plotter and the FFT once the owner has used INL's? | Later, after the owner's word (BL487) |

## 15. Risks

- **E2 touches six chart components** (Overview.tsx 34.8 kB; InlTool.tsx 39.6 kB, at the budget: it takes only the
  tab's wiring, moving something out if needed); the goldens and check-py.mjs prove the same bytes.
- **Small figures crowd** (BL457–BL459): the preview shows it; the legend outside right or below is the escape.
- **The Sweep's own request** must never reach the Analyser's Sweep (own id and generation).
- **pgfplots' memory**: the 20 000-point inline limit and `.dat` files; the check compiles the largest case.
