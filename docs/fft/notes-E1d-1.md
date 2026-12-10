# E1d-1: the Export dialog (page)

Step E1d-1 of the FFT plan (research [notes-E1-research.md](notes-E1-research.md) §2, §4, §6) replaces the toolbar's
"Export ▾" menu with the Export dialog, in the plotter's dialog look, over E1a's export core
(lib/fft/plot/figureExport.ts, unchanged). No plotter file changed.

## What was done, and where

- **components/Fft/export/ExportButton.tsx** (first load, 3.2 kB): the toolbar's Export… in the plotter's primary look
  (FftPanels' `.menuBtn` plus FftExport.module.css `.primary`, the download icon; the word "Export…" from 1400 px and
  always in the phone's More, icon only below, as the plotter's `.wideText`, so the toolbar stays one row at 1280 and
  1365 px). It mounts where PlotExports was (PlotStage's exports host; on a phone that host is in More). It opens the
  dialog on a press, on Ctrl+E (`file.export` through `useKeyActions`) and on the palette's Export (the key's row,
  `runKey`; the key action opens a turn later, because the palette gives the focus back to the plot as it closes and
  the dialog must take it after that). The view is taken when it opens (the page's view, `pageLegend: false`, pinned
  markers, cursors A and B: the old menu's), the default name `<data>_<view>` (the menu's); the dialog is portalled
  into `fft-shell` (the studio tokens' root), because More's panel hides when its button is pressed.
- **components/Fft/export/ExportDialog.tsx** (17.6 kB, its own chunk through lazy.tsx `ExportDialog`): the name, the
  six formats (PNG, SVG, Vector PDF, Publication bundle, TikZ, Matplotlib ZIP), the plotter's ExportSetupFields
  (imported unchanged; `loadSetup`/`saveSetup` under the shared `ys.plotter.exportSetup.v1`) for the four drawn
  formats and a note for TikZ and Matplotlib (their own size), the preview (useHostExport.ts `useLatest` over
  `figurePreviewSteps` at 96 DPI × dpr, at most 2400 px a side, drawn at its printed width), the size row, the DPI cap
  note, a note when the layout leaves marker labels out ("5 of 8 marker labels have no room at this size…" at IEEE
  one column on the 12-bit example: the coordinator's E1a decision 2), Copy PNG, Download, close. Styles:
  styles/Plotter.module.css's modal, field, format-grid and tool-button classes, unchanged; FftExport.module.css only
  `.primary`, `.wideText`, `.dialog` (ink, font, no outline) and the wait row.
- **The figure**: `exportFigureOf(result, view, words, theme, exportLayout(setup))`, built a turn after the dialog is
  drawn and again only when the layout's width, height, text size or points per unit change; a DPI or line-width edit
  hands the same scene the new layout (`figureExportOpts` reads them from `fig.layout`). Files: `figureFileSteps(fig,
  fmt, name, setup)` through `runSliced`, one at a time. With the Default setup the PNG is the plotter's preset size,
  3000 × 2250 (coordinator, E1a); SVG, PDF, TikZ and the ZIP are as the menu's. File names as before (`.png`, `.svg`,
  `.pdf`, `.tex`, `_matplotlib.zip`, and `_bundle.zip` for the bundle); a typed name is sanitised.
- **The waits**: each file and each preview is a `fftWaits` wait of kind `export` (its words, from the dialog's chunk,
  as its `name`); `waited` points `setProgressSink` at it around each step of the writers (at most one report per
  percent). The dialog shows its own wait row after 150 ms (what, share, time left, Cancel for a file); the page's
  floating wait and status line show it too. **One file outside the brief's list changed**: components/Fft/FftWait.tsx
  `fftWaitText` gained `case 'export': return name` (else the floating wait would have said "Computing the spectrum");
  lib/fft/waits.ts's comment lists the kind.
- **Words**: `fft.export.*` (EN and NB) in lib/ui/i18n/fftExport.ts, registered by the dialog's chunk with the
  plotter's `plotter.export.*` (ExportSetupFields). The old `fft.plot.export*` words in fftPlot.ts/fftPlotNb.ts are now
  unused (not in this step's files; E1d-2 or E1e can remove them).
- **Removed**: components/Fft/PlotExports.tsx (the menu). ToolbarMenu's `keyId` is now unused by any menu.
- **Keys and docs**: ux.md §8's Mod+E row; module maps modules-page-plot.md (ExportButton, ExportDialog),
  modules-page-shell.md, modules-page-panels.md (lazy.tsx), modules-harness.md (perf), modules-harness-ui-2.md (area
  `export`).

## The harness

- ui-lib.mjs: `openExport`, `closeExport`, `exportFigure(page, label, { keep })` (a format id or the old menu's
  labels), used by `markers`, `window` and `dock`; perf.mjs `exportTimed(page, format, preset)`; bench T1 (Export…,
  Vector PDF, Download).
- New area `export` (ui-export.mjs, 7 checks): first load, the three openings with the focus, IEEE one column,
  the setup over a reload, every format's file name, the slow wait (20× CPU) and Cancel.
- Areas changed for the menu's going: `dock` (the dialog's formats, Download, Escape back to Export; the view bar's
  row counts `fft-export-open`), `keys` (Ctrl+E opens the dialog with the focus in it; the open-menu guard uses
  Show ▾; the tooltip row), `a11y` (the `export-menu` state and the walk's Export menu dropped: E1d-2 adds the
  dialog's state), `onehome` (the Export menu's place and opener dropped), `phone` (More's Export button in the
  screen; the Export menu's walks dropped).

## Numbers

- npm test 1216 of 1218 pass, 2 skipped; FFT `npm run check` 609 PASS, 0 FAIL, 1 XFAIL (step E2); `npm run verify`
  passes (typecheck, tests, check:repo, build:export with 68 routes).
- Area runs (against one build on 3029): run 1 (`export`, `markers`, `window`, `dock`; CPU at 100 % from other
  sessions) 62 PASS, 3 FAIL: the palette's opening lost the focus to the palette's own focus return (fixed: the key
  action opens a turn later) and the toolbar's second row at 1280 px in EN and NB (fixed: the word from 1400 px).
  Run 2: 64 PASS, 1 FAIL, the harness's own focus check (it wanted the canvas without a test id; fixed in the
  harness). Then the whole `npm run ui`: **666 PASS, 0 FAIL** (677 rows, 853 s), no flake.
- **B-JS 250.4 kB** (of 251.475; unchanged: the deleted menu paid for the button and the stub); the served document's
  scripts carry none of the dialog (area `export`).
- **B-EXPORT PASS** (`--runs=5`): median 88.0 ms, p95 92.2 ms; Default SVG 54 ms, PDF 88 ms; IEEE one column with
  STIX Two, its first export: PDF 53.7 ms, SVG 38.6 ms, PNG 600 dpi 76.4 ms; no main-thread task over 50 ms in any.
- Screenshots at 1440 px, IEEE preset, Light and Dark: the dialog in the plotter's look on the studio tokens (accent
  PNG chosen, the setup fields, the 336 px preview on its paper in the well, the size row "3.5 × 2.5 in (252 × 180 pt)
  text 8 pt 2100 × 1500 px at 600 DPI", the no-room note, Copy PNG and Download); the toolbar shows "Export…" in
  accent. The preview shows the figure's own crowding at this size (a reference line's label over the noise), the
  backlog's BL333 kind, not the dialog's.

## For E1d-2

- The caption: build with `exportFigureOf(…, layout, { caption: t })` when the switch is on (`t` must hold `fft.cond.*`
  and `fft.cap.*`, both registered: fftExport words by the dialog's chunk, fft.cond by the first load); add the switch
  to the setup column and the Copy of the caption text.
- The parity note: `parityNotes(fmt, figureFeatures(fig.figure, fig.traces, fig.cursors, false))` (bundle as PDF, mpl
  as python), with `fonts` deleted for SVG/PDF when `setup.pubFont` (as the plotter's ExportModal).
- The phone: at 390 px the plotter's grid falls to one column under 960 px; the dialog is not yet a sheet, and the
  preview frame keeps its 290 px minimum. The dialog's `onehome`, `a11y` (state `export-dialog`; the dialog's
  controls in the keyboard walk) and `keys` (Ctrl+E focus, plain keys inside) rows are E1d-2's.
- The words are EN and NB already; E1d-2 checks NB at 390 px.
- Opening on a 2^20-bin spectrum builds the figure in one task a turn after the dialog is drawn (not measured on its
  own; B-EXPORT starts its clock after the dialog is open). If it shows as a long task, split `exportFigureOf` or
  show a "Preparing the figure" wait.
