# E1 research: figures through the plotter's exporters, presets, the dialog, the caption, parity

Research for the coordinator's briefs of the E1 code steps (milestones-2.md "E1"; findings E29–E32, P4, P17; decision
D24; budget B-EXPORT). Written 2026-12-10 on `fft` at f178ba9d. **V** = read in the code (file:line), **G** = a guess or
a proposal. Line numbers are from f178ba9d; grep the named anchors once a step has moved them.

## 0. In short

- **`lib/fft/plot/exporters.ts` is already gone.** U2a-3b (75e84db2) removed its figure writers with the old engine,
  and its escapes moved to `lib/fft/export/escape.ts` (V: `git log --diff-filter=D`). Since then every figure file is
  the plotter's `exportJob` over the FFT figure (`lib/fft/plot/figureExport.ts`, loaded at the first save). E1's
  "exporters.ts removed" is done; what goes last now is the Export ▾ **menu** (`components/Fft/PlotExports.tsx`), which
  the dialog replaces. Findings E29–E32 still say "Verified" only and should be closed with E1's checks (§1.3).
- **What is left of E1:** files at a publication preset's size (today a fixed 960 × 720 units, 300 dpi, no font
  choice), the 8 pt rule for the FFT's own callouts, one Export dialog with a live preview (P4), the conditions caption
  (P17, D24), an FFT parity matrix and an IEEE one-column PDF check.
- **Plotter parts import unchanged** (as the INL & DNL analyser's D54 did): `ExportSetupFields`, `exportPresets`,
  `scene/parity`, `exportBasics.triggerDownload`, `useDialogFocus`, `useHostExport.useLatest`, `worker/exportRun`
  (§2). The plotter's `ExportModal.tsx` does **not**: it is bound to the data core (`PlotHostLink`, a class with
  private fields) and the `ysplot` session. Default: the FFT writes its own lazy dialog in the plotter's dialog look,
  as INL's `FigureExport.tsx` does (G).
- **One plotter seam is wanted**, for the caption: `FigureConfig.caption` drawn under the plot by the scene (PNG, SVG,
  PDF) and by the TikZ and matplotlib writers, with a parity row. It needs `-9b`'s agreement; without it the caption
  is text only (dialog, copy) (§3).
- **B-JS:** the dialog, the writers, pdf-lib, fflate and the fonts stay lazy; the toolbar keeps one button and a
  `dynamic` stub where the menu's five items were, about neutral (§4). **B-EXPORT** passes today on the page in 8 ms
  slices (SVG about 55 ms, PDF about 88 ms, no task over 50 ms, notes-U2a-3b.md); keep exports on the page, measure
  again at IEEE with STIX Two (first font load included) (G).
- **Split** (§6): E1a engine (preset layout, callouts at the floor, caption words), E1b the caption seam (engine,
  plotter), E1c the parity matrix and the IEEE check (engine and harness), E1d-1 and E1d-2 the dialog (page), E1e P4's
  other rows (page).

## 1. Today's FFT export path (Q1)

### 1.1 The figure files (V)

- `components/Fft/PlotExports.tsx:30-66`: the toolbar's Export ▾ (`ToolbarMenu`, `testId="fft-export-menu"`,
  `keyId="file.export"`, so Ctrl+E opens it) with five items: PNG, SVG, PDF, TikZ, matplotlib (`fft-export-png|svg|
  pdf|tikz|mpl`). `save` (:42-57) loads `figureExport` with `import()` (:17), adds cursors A and B from the document
  (:50-51) and downloads `<slug>_<tab>.<ext>` (:52-53). Busy state only disables the items (:61); no wait on the status
  line. Mounted by `PlotStage.tsx:329` into the toolbar host `hosts.exports` (the phone's More has the same host,
  `FftPhone.tsx:181`).
- `lib/fft/plot/figureExport.ts`: `exportFigureOf` (:34-44) builds `sceneFigure(result, view, words, EXPORT_W,
  EXPORT_H, look, null)` at **960 × 720 figure units** (:21-22), look `'auto'` → MPL Grid (:25), legend moved clear of
  the reference-line labels (`legendClearOfNotes` :53-62). `figureFileSteps` (:72-94) calls the plotter's `exportJob`
  with `{ isSiteDark: false, transparentBg: false, dpi: 300, widthPx: 960, heightPx: 720, name }` (:73-80): **no
  `ptPerUnit`, `textSize`, `lineWidth`, `pubFont` or `xUnit`**, so every file is the plotter's Default layout.
  `runSliced` (:113-126) runs the steps on the page, a message turn after each 8 ms.
- What already goes through `lib/plotter/scene/`: all of it. `exportJob` (`lib/plotter/worker/exportRun.ts:88-133`):
  PNG `plotPngSteps`, SVG `exportDisplayListSteps` + `displayListSvgSteps`, PDF `plotPdfSteps` (display list →
  `scene/pdf.ts`), TikZ `exportPlotTikz` (semantic figure → `scene/tikz.ts`), matplotlib ZIP `zipBundleSteps`
  (`.py`, `_data.csv`, `.svg`). Also there, unused by the FFT: `bundle` (the publication ZIP), `preview`, `csv`/`tsv`.
- **Note** (V): `exportJob`'s `tikz` and `python` cases (:96-100) ignore the options: the code formats keep their own
  size and fonts at any preset (the plotter's E3b open point, notes-E3b.md "Left open").

### 1.2 Which views export what (V)

Views are `PlotTabId` = spectrum, time, harmonics, window, intnoise (`lib/fft/types.ts:115`); every one exports all five
formats through the same menu, from the figure the page shows (its limits, hidden series, pinned markers, moved
callouts, notes; cursors A and B added). Inside them:

| View | Variants drawn (FftView, `figureParts.ts:32-77`) |
|---|---|
| Spectrum | DFT, Welch, CZT zoom; dBFS/dBV/dBm (tone or noise scale), ASD, NSD; linear or log X; floors; band and DC spans; f₀ (or f₁ f₂ and IM products on two tones), H2–H8, spur callouts; Window at f₀; Compare overlays; pinned markers; A/B with the band shaded; notes |
| Time | raw; Windowed (x·w, ±envelope as one closed outline); Welch segment windows |
| Harmonics | harmonic bars; on two tones the distortion products (`productsPart`, `figure.ts:284-330`) |
| Window | Shape (coherent gain and rms lines, rectangular reference) or Response (main lobe span, −3/−6 dB, the tone's bins), a compare window dashed |
| Integrated noise | the noise with the integrated curve on the right axis; pinned markers |

There is **no spectrogram** in the FFT tool, and **no theory figure export** (the Theory tab is KaTeX; no figure
builder there). The dock's Window figures tab (`WindowFigures.tsx`) shows strips, not files. The meter view has no
figure. Compare is overlays on the Spectrum (its table exports are results, §1.4).

### 1.3 Findings E29–E32 against today's writers

| ID | Old problem | Today | Left for E1 |
|---|---|---|---|
| E29 | PDF text Helvetica through `asciiSafe` (Ω, √, µ, f₀, Δ, β, ·, × → ASCII or "?") | V: `scene/pdf.ts:146-176` sets each character in the theme font, else **Symbol** (Greek, √, −, ×, ·), else `pdfText`'s ASCII (`escape.ts:197-206`). The FFT's figure words name tones in ASCII (`'f0'`, `'f1'`, `figure.ts:166-168`) and use ·, ±, —, √ (`lib/ui/i18n/fftFigure.ts:8-32`, `spectrumY.ts:52` "dB …/√Hz") | Prove it with a PDF read (pdf.js text equal to the page's strings). With STIX Two embedded, √ is in its `missing` (`fonts/registry.ts`, `missing: '†‡‰←→≤≥≠≈∞√∑∫∂∠'`) and falls to the standard Symbol font, which is **not embedded** (G: looks right in every viewer; name it in the notes) |
| E30 | PDF marker labels 7 pt, SVG "DejaVu Sans", TikZ `\tiny`, no presets | V: the plotter's presets exist (`exportPresets.ts`), and since CP3 a preset's text size is a floor for every drawn text item (`toDisplayList` `raiseText`, notes-CP3.md:25-36). The FFT passes no preset | The FFT's callout placement measures captions at 10.5 units (`figureLabels.ts:1-2`, `labelMarks.ts:14-24`), while a preset raises them to 11: the boxes the plotter draws are wider than the places the FFT chose, so callouts can overlap (G). TikZ and matplotlib keep their own sizes |
| E31 | TikZ decimates by index over the whole array, ignoring X limits and log X | V: `scene/tikz.ts` reduces each series to the lane's columns by `seriesColumns` (log columns on a log X, FFT U2a-1; modules-scene.md:72-74); matplotlib reads every point from `_data.csv` | A check row (log X, 2^19 bins: the lowest decade has as many TikZ points as columns). The two still differ by design (TikZ `line: approx`, parity.ts:65) |
| E32 | Each format draws on its own; no parity check | V: one display list for PNG/SVG/PDF, one semantic figure for TikZ/matplotlib; the plotter's matrix `scene/parity.ts` and `parity.test.ts` | An FFT matrix over the views of §1.2 (§5) |

### 1.4 The other exports (V; P4)

- Results card: `ResultsAndChecks.tsx:84-89` CSV, JSON, LaTeX, Markdown (`lib/fft/export/results.ts`, lazy
  `loadResults`), buttons at :113-119; Copy settings link at :107-112 and the Save setup field below (:120-).
- Compare dock: `CompareDock.tsx:92-101` CSV and LaTeX of the compare table.
- So P4 stands as written: three places, no preview, no size, font or preset. E2 owns the results' content and the
  report; E1 owns the one dialog (milestones-2.md "E1"/"E2").

## 2. The plotter's export pieces (Q2)

| Piece | Where (V) | FFT use | Seam? |
|---|---|---|---|
| Export dialog with live preview | `components/Plotter/ExportModal.tsx` (19.9 kB) | Not as is: props `plotHost: PlotHostLink` (:36; a class with private fields, `usePlotHost.ts:45-47`, so no other object type-checks), `workspace` (`ysplot` JSON, :35), `traces: PageTrace[]`, a fixed format list with CSV/TSV/Session (:232-243) and the plotter's filename default. Making it reusable needs five props in a shared 20 kB file | **No seam (default):** an FFT dialog `components/Fft/export/ExportDialog.tsx` in the same look (`styles/Plotter.module.css` modal and format-grid classes, imported unchanged), as INL's `components/Inl/FigureExport.tsx` (D54). A shared studio dialog is for BL464 (G) |
| Publication setup fields | `components/Plotter/ExportSetupFields.tsx` (props `setup`, `layout`, `showDpi`, `onChange`, :26-35) | Import unchanged (INL does) | none |
| Presets, 8 pt rule, layout | `lib/plotter/exportPresets.ts`: `EXPORT_PRESETS`, `loadSetup(key)`/`saveSetup`, `setupLayout(setup, aspect)` (:196-215: text at 11 units, `ptPerUnit = textPt/11`, DPI capped); the floor in the scene (CP3) | Import unchanged. Default **Default preset = today's files** (10 in at 0.75 pt/unit = 960 units wide; 4:3 → 720) | none |
| PNG, SVG, PDF, bundle, preview | `worker/exportRun.ts` `exportJob` with `ExportOpts` (`widthPx`, `heightPx`, `ptPerUnit`, `textSize`, `lineWidth`, `pubFont`, `dpi`, `dpr`, `xUnit`) | Call unchanged with the layout's options; `preview` gives an `ImageBitmap` (`:125-131`), on the page as well | none |
| Embedded PDF/SVG fonts | `lib/plotter/fonts/` (STIX Two Text, CMU Serif; `PdfPubFont` Type 0 with ToUnicode; `SvgPubFonts` `@font-face`) | Through `pubFont` in the options | none |
| TikZ, matplotlib | `exportCode.ts` → `scene/tikz.ts`, `scene/matplotlib.ts` | Unchanged; at their own sizes (§1.1) | caption only (§3) |
| Parity matrix | `scene/parity.ts`: `figureFeatures(figure, traces, cursors, transparentBg)` (:113-155), `parityNotes(format, features)` (:159-167), words `plotter.export.feat.*`/`why.*` (lib/ui/i18n/plotterExport.ts) | Import unchanged for the dialog's note and the FFT matrix | none |
| One-in-flight runner | `useHostExport.ts` `useLatest(run, deps)` (type-only import of `PlotHostLink`) | Import unchanged for the preview | none |

**The seam, if `-9b` agrees (G):** `FigureConfig.caption?: string` in `lib/plotter/types.ts`; room under the X label
in `lib/plotter/layout.ts` (`marginBottom`, :406); the caption's text items (wrapped to the figure's width with the
scene's measure, at the text size, so the CP3 floor holds) in `lib/plotter/scene/displayPlot.ts` or a new
`lib/plotter/scene/caption.ts`; a node under the axis in `scene/tikz.ts` and `fig.text` in `scene/matplotlib.ts` (40 517 B,
**443 B under the 40 KiB budget**: put the writer in `scene/caption.ts` and call it); a `caption` row in `parity.ts`
with its words in `lib/ui/i18n/plotterExport.ts`; tests in `parity.test.ts`, `scene.test.ts`, `pdf.test.ts`. The plotter
and INL get it unused (the field is optional). No other plotter file changes in E1.

## 3. The conditions caption (Q3; P17, D24)

- **What it holds** (D24): estimator, N, segments, overlap, window, ENBW, band, conventions. The words exist:
  `lib/fft/resultsWords.ts:16-48` `conditionsLines(r, t)` gives the "Measured with" lines under Results (data name;
  single DFT with N and fs, or Welch with segments, length and overlap, detrend; the CZT zoom "for the plot only"; the
  window and "chosen by Auto"; the band; SNR's and THD's harmonics or IM products; ENOB's reference; the noise fill;
  the impedance), words `fft.cond.*` in `lib/ui/i18n/fftResults.ts:5-27` (NB in fftResultsNb.ts), registered with
  the tool's first-load words (`lib/ui/i18nRegister/fft.ts:15`). **ENBW is not in them** (design.md §2: it is in the
  dock's Window figures, D36); the result has it (`enbwBins`, `enbwHz`, types.ts:96, :296, :506).
- `lib/fft/autoText.ts` holds the automatic choices' words (marks, chips, menus), not conditions: not the source.
- **Proposal (G):** `lib/fft/export/caption.ts` `captionLines(result, view, t)`: `conditionsLines` with the window line
  extended by ENBW in bins and Hz (one new word, `fft.cond.windowEnbw`), plus what the figure itself depends on and
  the lines do not say: the Y unit and scale (dBFS on the tone or noise scale, ASD, NSD), Compare's other datasets.
  `captionText` joins them into one sentence-like paragraph ("Single DFT, N = 65 536, fs = 1 MHz; Hann window, ENBW
  1.5 bins (22.9 Hz); band …"). Framework-free, its words with the dialog's chunk. Default **on** under every figure
  (D24), a visible switch in the dialog, remembered; the dialog shows the text with **Copy** for a LaTeX `\caption`
  (a paper's caption belongs in the text: notes-CP3.md:74).

## 4. Budgets (Q4)

- **B-JS** 250.4 of 251.475 kB (notes-X2d-2.md:69). Today on the first load: `PlotExports.tsx` (the menu and its five
  items) through `PlotStage`. Proposal (G): the toolbar keeps one Export button (the plotter's primary button,
  `PlotStageToolbar.tsx:378`) and a `next/dynamic` stub in `components/Fft/lazy.tsx`; the dialog, the FFT export core,
  ExportSetupFields, exportPresets, parity, the plotter's CSS classes the dialog uses, the caption builder and its words,
  pdf-lib, fflate and the fonts load at the first opening (Ctrl+E, the button, the palette's Export). Removing the
  menu's items should pay for the stub. E1e then removes the Results card's four buttons and the Compare dock's two
  (smaller still). Bar each page step: B-JS ≤ 251.475.
- **B-EXPORT** (performance.md:28): ≤ 1 s, no main-thread task over 50 ms, at 2^20 points, wait shown (D32).
  Today PASS (SVG 51–69 ms, PDF 87–90 ms; notes-U2a-3b.md). New risks (G): the first STIX Two load and subset (font
  parse on the page), the 600 dpi IEEE PNG (2100 × 1500 px; the encoding is async), the preview redrawn on every setup
  edit (one run in flight with `useLatest`), the bundle's `_data.csv` at 2^20 rows. Measure B-EXPORT at Default **and**
  IEEE + STIX, first export of a fresh page; add the bundle as a note row.
- **E31's reduction** is the plotter's per-column `seriesColumns` over the view's X range and log X (V, §1.3); nothing
  index-based is left.
- **Worker or page?** Default: **stay on the page in slices** (G). The page holds the result's arrays already (the figure
  is built there); the FFT worker is the analysis worker, and moving exports into it would put pdf-lib, fflate, the
  fonts and the plotter writers into a worker chunk loaded by every analysis or queue analyses behind exports, for a
  budget that already passes. Move only if B-EXPORT fails at IEEE (the plotter's `JobQueue` pattern then).
- **Every wait is shown:** today an export shows only disabled items. The dialog registers a `fftWaits` entry for a
  file (kind `export`, the format; progress from the job's `reportProgress` share where the steps give one), shown after
  150 ms like the other waits (G).

## 5. The harness (Q5)

**FFT areas that test exports today (V):** `markers` (`ui-markers.mjs:106` downloads SVG and PDF and reads their texts:
captions, pills, badges; its PDF reader decodes single-byte hex `Tj` only, :88-103), `window` (`ui-window.mjs:109-117`:
all five formats on Response with Compare, TikZ holds the compare series), `dock` (`ui-dock.mjs:203-210`: SVG from
`fft-export-svg`), `twotone` (`ui-twotone.mjs:104`: a results export), `onehome`, `phone`, `keys`, `a11y` (the menu's
place and keys), `perf.mjs:139-142, 402-408` (B-EXPORT clicks the menu's SVG and Vector PDF), `bench/fft-tasks.mjs` (T1:
Export ▾ and Vector PDF). They all go through the menu: the helper `exportFigure(page, label)` in `ui-lib.mjs:258-261`
is the one place to change, plus perf.mjs's own copy and the bench task.

**Reuse from the plotter harness (V):** `ui-presets.mjs` `readPdf` (pdf.js `pdfjs-dist/legacy/build/pdf.mjs`: page size,
each item's size from its transform, fonts and whether embedded, :67-82) and `comparePng` (preview canvas vs decoded
PNG byte for byte, :48-66): **not exported**, so copy them into an FFT `pdf-read.mjs` rather than change a plotter
harness file (the FFT harness already keeps its own ui-lib for the same reason). `code-run.mjs` `findPython`/
`findPdflatex` (:28-50; `PLOTTER_PYTHON`, `PLOTTER_PDFLATEX`, skip with a note where missing): copy the same way.
`bench/check_pdf.py` (PyMuPDF; no text under 8 pt; larger only a title line) can run on an FFT PDF as a second reader.

**Proposed checks (G):**
- *Unit (engine):* `lib/fft/plot/figureExport.test.ts`: IEEE one column from `figureFileSteps`: MediaBox 252 × 180 pt,
  every `Tf` size × the content's `cm` ≥ 8 pt (larger only the title), STIX Two embedded, no Courier but the cursor
  readouts; callouts placed at the floor inside the plot and apart; the SVG's texts contain the page's strings
  (`dBFS`, `dB V/√Hz`, `x[n]·w[n]`, `±w[n]`, a Kaiser β, `Ω` of the impedance line). `lib/fft/plot/parity.test.ts`:
  the FFT matrix (below).
- *The FFT parity matrix:* rows = the view variants of §1.2 (each FIG case of `check-fig.mjs` plus log X, ASD, Welch,
  CZT, Compare, two tones, pinned + A/B, notes, moved callouts, Time windowed and Welch, Harmonics, Products, Window
  shape and response with compare, Integrated noise); per row `figureFeatures(exportFigureOf(…).figure, traces,
  cursors, false)` and per format `parityNotes`; a written table in the step's notes; **a "none" cell fails** unless the
  feature is look-only (§7.4). Then each cell proven as the plotter's parity.test.ts does, by the feature's own construct
  in the file (texts in SVG/PDF, `\addplot`/`\node` in TikZ, `plot`/`annotate`/`axhline` in the script).
- *check group `exp`* (`scripts/harness/fft/check-exp.mjs`): per FIG case the TikZ compiled with pdflatex and the script
  run with Python (skipped with a note); E31's row (log X, 2^19 bins, lowest decade); the IEEE PDF read by pdf.js.
- *ui area `export`* (`ui-export.mjs`): opens by the button, Ctrl+E and the phone's More; IEEE preset: preview = PNG at
  96 DPI byte for byte, PDF 252 pt wide with no text under 8 pt in embedded STIX Two and every expected string read back
  (Greek and units), SVG 252 pt with `@font-face`; the caption in each format; the parity note; the setup remembered;
  NB at 390 px; no request leaves the origin.

## 6. Proposed code steps (Q6)

Each brief: run only the named areas while working (at most three runs), then the whole `npm run ui` once; no code
change after the whole run except a fix for its failure (coordinator.md "Briefs that worked"). Engine steps first.

**E1a: the export core at a preset (engine, ~120k).** `lib/fft/plot/figureExport.ts`: `exportFigureOf(result, view,
words, theme, layout)` builds the scene at the layout's `widthU × heightU` with `fontSize = textSize + 0.5` and the
callouts measured at the floor (`figureLabels.ts`: the caption size as a parameter, default 10.5); `figureFileSteps(fig,
fmt, base, setup)` passes `ptPerUnit`, `textSize`, `lineWidth`, `pubFont`, `dpi`, `xUnit` and adds `preview` and
`bundle`; the Default setup gives today's files byte for byte (check against a stored hash of one SVG before the
change). `lib/fft/export/caption.ts` (+ test) and the words (`fft.cap.*`, `fft.cond.windowEnbw`, EN and NB in a new
`lib/ui/i18n/fftExport*.ts` registered by the dialog's chunk). **May change:** lib/fft/plot/figureExport.ts,
figureLabels.ts, scene.ts (an option only), lib/fft/export/caption.ts, lib/ui/i18n/fftExport*.ts,
lib/ui/i18nRegister/fftExport.ts, tests. **Must not touch:** lib/plotter/**, components/**, scripts/harness/plotter/**.
**Read:** this note §1–§3; modules-page-plot.md (figure, scene, labels parts); docs/plotter/modules-export.md "Export
jobs and options"; notes-CP3.md:25-36. **Done when:** `figureExport.test.ts` IEEE PDF 252 × 180 pt, every text ≥ 8 pt
but the title, STIX Two embedded, callouts apart and inside; Default files unchanged; FIG 120 rows unchanged; `npm
test`, typecheck, FFT `npm run check` (488 PASS, 0 FAIL, 1 XFAIL or more PASS), `npm run verify`. No ui run.

**E1b: the caption in the figure (engine, plotter seam, ~130k; after `-9b` agrees).** The seam of §2 (`FigureConfig.caption`,
`layout.ts`, `scene/caption.ts`, the TikZ and matplotlib calls, the parity row and words), then the FFT passing
`captionText` when the switch is on. **May change:** the plotter files named in §2, their tests, lib/fft/plot/
figureExport.ts. **Must not touch:** components/**, any other plotter file. **Read:** §2–§3; docs/plotter/modules-scene.md
(display, tikz, matplotlib, parity); modules-export.md. **Done when:** a figure without a caption is byte for byte
as before in every format (the plotter's goldens unchanged); with one, the caption's text is in the SVG, PDF, PNG (the
layout's bottom grows), TikZ (compiles) and the script (runs); no caption text under the preset's size;
`matplotlib.ts` stays under 40 KiB; the plotter's `npm run check` (257 PASS or more) and `parity.test.ts`; verify.
Plotter ui areas `export`, `presets`, `pubfont` (three runs). **If `-9b` declines:** E1b becomes "caption as text":
the dialog's Copy and nothing in the files; the in-figure caption goes to the backlog.

**E1c: the FFT parity matrix and the IEEE check (engine + harness, ~120k).** `lib/fft/plot/parity.test.ts`, check
group `exp` (`check-exp.mjs`, `pdf-read.mjs` with pdf.js, pdflatex and Python runners copied from code-run.mjs),
the matrix table in notes-E1c.md, findings.md E29–E32 marked fixed with their rows. **May change:** lib/fft/plot/
(tests only, plus fixes the matrix finds in lib/fft/plot/), scripts/harness/fft/check*.mjs, pdf-read.mjs, docs.
**Must not touch:** components/**, lib/plotter/** (a cell the plotter draws wrong is reported to the coordinator).
**Read:** §1.3, §5; modules-harness.md (check groups, FIG). **Done when:** no `none` cell for a view the tool draws
(look-only features listed with their reason); every `full` and `approx` cell proven in its file; every case's TikZ
compiles and script runs where pdflatex and Python exist; E31's row passes; the IEEE PDF has no text under 8 pt and
every expected Greek letter and unit read back by pdf.js; FFT `npm run check` all PASS but the XFAIL; verify.

**E1d-1: the Export dialog (page, ~170k).** `components/Fft/export/ExportDialog.tsx` (lazy through `lazy.tsx`) in the
plotter's dialog look: name field, the format grid (PNG, SVG, Vector PDF, Publication bundle, TikZ, Matplotlib ZIP),
ExportSetupFields, the preview (`useLatest` + `exportJob('preview')` at 96 DPI × dpr, shown at its printed size),
Download, Copy PNG, the wait (`fftWaits`), focus in and back (useDialogFocus). The toolbar's Export button replaces the
menu (`PlotExports.tsx` deleted; `PlotStage.tsx:329` mounts the button; phone More); Ctrl+E and the palette's Export
open it; ux.md §8's Mod+E row. Harness: `ui-lib.mjs` `exportFigure` through the dialog, perf.mjs `exportTimed`, the
bench task; new area `export` (open three ways, IEEE preview = PNG, PDF and SVG at 252 pt, setup remembered). **May
change:** components/Fft/export/**, PlotStage.tsx, FftPhone.tsx, lazy.tsx, fftCommands.ts, useFftKeys wiring for
`file.export`, styles/FftExport.module.css (only what the plotter's classes lack), lib/ui/i18n/fft*.ts,
scripts/harness/fft/**, docs. **Must not touch:** lib/plotter/**, components/Plotter/**, styles/Plotter*.module.css,
ResultsAndChecks.tsx, CompareDock.tsx. **Read:** §2, §4; modules-page-plot.md (PlotStage, PlotExports);
modules-page-shell.md (toolbar, lazy, keys); docs/plotter/modules-page-dialogs.md (ExportModal, ExportSetupFields).
**Done when:** area `export` green; areas `markers`, `window`, `dock` green through the new helper (three runs); the
whole `npm run ui` once; B-JS ≤ 251.475 kB; B-EXPORT ≤ 1 s and no task > 50 ms at Default and IEEE + STIX (first
export); verify.

**E1d-2: the dialog's caption switch, parity note, phone and words (page, ~120k).** The caption switch (on by
default, remembered) with the caption's text and Copy; the parity note (`parityNotes` of the FFT figure's features,
the plotter's words); the dialog at 390 px as a sheet; NB words; `onehome` (the dialog's controls in one home),
`a11y` (state `export-dialog` in the scans), `phone`, `keys` (Ctrl+E focus) rows. **May change:** components/Fft/
export/**, lib/ui/i18n/fftExport*.ts, scripts/harness/fft/**, docs. **Must not touch:** as E1d-1. **Done when:**
area `export` adds the caption in every format and the note's lines equal `parityNotes`; NB at 390 px with nothing
wider than the screen; axe clean; three area runs (`export`, `onehome`, `a11y`) then the whole ui; B-JS; verify.

**E1e: P4's other rows (page, ~120k).** The Results card's CSV/JSON/LaTeX/Markdown and the Compare table's CSV/LaTeX
become the dialog's **Data** group (today's writers in `lib/fft/export/results.ts` unchanged; E2 changes their
content); the cards keep one "Export…" link that opens the dialog at that group; Copy settings link and Save setup
move to the Setup panel's head (P4's second half; the palette keeps Copy link). **May change:** ResultsAndChecks.tsx,
CompareDock.tsx, components/Fft/export/**, the Setup panel's head, words, harness (`twotone`, `compare`, `setup`,
`link`), docs. **Must not touch:** lib/plotter/**, lib/fft/export/results.ts (E2). **Done when:** no export or link
control left in Results or the Compare dock but the one link; `onehome`'s inventory shows each control once; areas
`twotone`, `compare`, `link` green, then the whole ui; B-JS; verify. P4 marked fixed in findings-page.md.

**Order:** E1a → (E1b when `-9b` answers; E1c does not wait for it) → E1c → E1d-1 → E1d-2 → E1e. The coordinator asks
`-9b` about E1b's seam when E1a starts.

## 7. Defaults for the open points (Q7)

1. **Own dialog, plotter parts inside it**, not the plotter's ExportModal with five new props. The studio rule prefers
   parts imported unchanged; INL already took this road (D54), so the three tools share the setup fields, presets,
   fonts, writers and parity words, and only the dialog shell is duplicated. A shared studio export dialog joins BL464.
2. **The setup is shared** with the plotter and INL (`ys.plotter.exportSetup.v1`, as D54): a paper's figures share one
   setup. Harmless: Reset is one click.
3. **The caption in the figure, on by default, with a switch** (D24 says "on every figure"); Copy for a LaTeX caption.
   If `-9b` declines the seam, text only and a backlog item. Not an owner question: either way nothing is lost.
4. **"No none row"** reads as: no information the view draws is left out of a format. The legend's drop shadow
   (`shadows`, set for every inside legend, parity.ts:145-148; TikZ and Python `none`) and the transparent background
   (a dialog option; PDF, TikZ, Python `none`) are looks, listed with their reasons, not failures.
5. **Exports stay on the page in 8 ms slices**; the worker only if B-EXPORT fails at IEEE (§4).
6. **TikZ and matplotlib at their own size**, as in the plotter (its E3b open point); the parity note says so. Their
   preset size is a plotter step, not FFT E1.
7. **The Export button opens the dialog** (the plotter's way; Ctrl+E then Enter downloads the last format). The
   one-click menu goes. File names stay `<name>_<tab>.<ext>`; `'auto'` still exports as MPL Grid.
8. **Results and Compare exports move into the dialog in E1e** with today's writers; E2 rewrites their content.

No point needs the owner before work goes on: each default above can be changed later without losing anything.
