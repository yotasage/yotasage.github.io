# E1d-2: the Export dialog's caption switch, parity note, phone sheet and words (page)

Step E1d-2 of the FFT plan (research [notes-E1-research.md](notes-E1-research.md) §3, §6; the coordinator's decision
in coordinator.md "Since the tenth handover") finishes the Export dialog E1d-1 built. No plotter file and nothing in
lib/fft/plot/ changed: the dialog calls E1a–E1c's core (`exportFigureOf(…, layout, { caption: t })`) and the
plotter's `captionLayout`, `wrapCaption`, `figureFeatures` and `parityNotes` as they are.

## What was done, and where

- **The caption switch** (components/Fft/export/ExportCaption.tsx, captionSetting.ts): a part of the setup column,
  "Caption", with the check box "Draw the conditions caption under the figure", **on by default at every preset**,
  remembered in the FFT's own `ys.fft.exportCaption.v1` (`{"on":true}`; anything else stored gives on). It is never
  in `ys.plotter.exportSetup.v1`, ExportSetup or ExportSetupFields (E1b's condition with the INL session). While on,
  the figure is `exportFigureOf(result, view, words, theme, layout, { caption: t })` (`t` holds `fft.cond.*` from
  the first load and `fft.cap.*` from the dialog's chunk); a change of the switch builds the figure again and the
  preview follows; until the new figure is built nothing is saved from the old one (`figOk` wants the built
  figure's caption to match the switch, `data-figure` says building).
- **The caption's text and Copy**: the whole text (`captionText`, the same paragraph the figure draws) under the
  switch, shown with the switch off too (a paper's caption belongs in the text), and **Copy for LaTeX**, which always
  carries the whole text, escaped for a `\caption{…}` by lib/fft/export/escape.ts `escapeLatex` (`%`, `_`, `&`, µ, Ω
  and the rest), with "Copied" on the button or a line when the browser cannot copy.
- **The cut note**: when this size cuts the caption (the plotter's `captionLayout` at the figure's text size, as
  `exportFigureOf` lays it out, keeps fewer lines than `wrapCaption` makes), a note beside the switch: "At this size
  the figure keeps 6 lines of it and ends with “…”; Copy has all of it." (IEEE one column on the 12-bit example). It
  is shown for PNG, SVG, PDF and the bundle; TikZ and Matplotlib keep their own size and wrap the caption to it,
  which the dialog's note for them now says.
- **The parity note** `fft-export-parity`: `parityNotes(format, figureFeatures(fig.figure, fig.traces, fig.cursors,
  false))` with the bundle as `pdf` and the Matplotlib ZIP as `python`, `fonts` deleted for SVG and PDF when the
  setup has a publication font, in the plotter's own words ("What SVG draws differently", one line per feature with
  "approximately" or "left out" and the reason), as the plotter's ExportModal shows it.
- **"Preparing the figure"**: a figure build expected over 150 ms (the last build's time per spectrum point, kept
  while the chunk is loaded, × the points; a guess of 0.15 µs per point before any) starts a `fftWaits` wait and
  shows the dialog's wait row at once, then builds two frames later so the row is painted first. Measured, the build
  never comes near it (see Numbers), so no wait shows today; the path is there for a slower machine.
- **The phone**: under 768 px (the studio shell's phone mode) the dialog is a bottom sheet in the FFT phone's way
  (as the Coherent setup's panel): the whole width, rounded at the top, at most 92 % of the screen high, its body
  scrolling inside, every button, list and field at least 40 px (P36); the plotter's grid is one column there
  already. styles/FftExport.module.css (`.backdrop`, `.dialog` doubled so they win over Plotter.module.css, which the
  chunk may load after it).
- **Words**: `fft.export.captionHead`, `captionOn`, `captionCut`, `captionCopy`, `captionCopyTip`,
  `noClipboardText`, `waitFigure` and the longer `codeSize`, English and Norwegian, in lib/ui/i18n/fftExport.ts. The
  old menu's `fft.plot.exportLabel|Png|Svg|Pdf|Tikz|Mpl` are removed from fftPlot.ts and fftPlotNb.ts (nothing used
  them since E1d-1).

## The harness

- Area `export` (ui-export.mjs, 5 new checks, 12 in all): the caption in every format and none with the switch off, the switch over
  reloads in its own key, the cut note and Copy at IEEE one column, the parity note against `parityNotes` read from
  the plotter's source (modules-harness-ui-2.md, row "(E1d-2)").
- `onehome`: the dialog walked as the place "Export dialog"; each of its controls there only, once (a new row).
- `a11y`: state `export-dialog` in the axe matrix (every lane's widths, the phone's sheet too); the keyboard walk
  opens the dialog by Enter on Export… and reaches its controls.
- `phone`: the reach walk's state "More, the Export dialog"; the sheet at 390×844 in English and Norwegian.
- `keys`: Ctrl+E's focus in the dialog and plain keys typed in its name field.
- perf.mjs B-EXPORT reports (not judged) the dialog's opening on the 2^20-point DFT.

## Numbers

- npm test 1216 of 1218 pass, 2 skipped (as before); FFT `npm run check` 609 PASS, 0 FAIL, 1 XFAIL (step E2);
  `npm run verify` passes (typecheck, tests, check:repo with the 40 KiB budget and EN/NB parity, build:export with
  68 routes).
- Area runs (two, against one build each): run 1 (`export`, `onehome`, `a11y`, `phone`, `keys`) 130 PASS, 3 FAIL,
  all the harness's own: `parity` chose a preset with the Matplotlib ZIP picked (the setup's fields are shown for the
  drawn formats only), which left `slow` in that state too, and onehome's first-visit reach had no opener for the
  dialog; run 2 (`export`, `onehome`) 31 PASS, 1 FAIL: the parity check's word reader missed the reasons the
  plotter's words file shares as constants (`SERIES_EN`). Then the whole `npm run ui`: **676 PASS, 0 FAIL** (687
  rows, 954 s), no flake.
- The new rows' readings: the 12-bit example's caption is 408 characters (3 lines at the Default size); with it the
  Default PNG is 460 649 B, without 380 392 B; at IEEE one column the figure keeps 6 lines and Copy carries 418
  characters (the escapes), read back equal to the shown text; the parity note at Default: PNG none, SVG, PDF, the
  bundle and Matplotlib "Fonts (approximately)", TikZ "Line series" and "Fonts"; at IEEE (STIX Two) SVG, PDF and the
  bundle none. The dialog's 20 controls each in the dialog only; the keyboard walk reaches all 214 controls of the
  inventory; axe clean in the 10 `export-dialog` scans; at 390×844 in EN and NB the sheet is 0–390 × to the bottom,
  the preview's frame 14–376 and 290 px high, nothing sideways, every target 40 px.
- **The 2^20 opening** (perf.mjs B-EXPORT's new reading, 3 runs on the tone's 2^20-point DFT, 524 289 bins, caption
  on): the figure builds in **1.0 ms** (the plot's cached units do the work), no task over 50 ms from Export… to the
  figure, so no wait is needed and none shows; no backlog item for splitting `exportFigureOf`. B-EXPORT PASS (median
  90.9 ms, p95 98.3 ms, no task over 50 ms).
- **B-JS 250.4 kB** of 251.475 (unchanged: the caption part, its words and storage are in the dialog's chunk; only
  FftExport.module.css, CSS, is on the first load).
- Screenshots (not kept): at 1440 px with IEEE one column the caption part under the setup, the cut note, the figure
  with its six caption lines and "8 of 8 marker labels have no room"; at 390 px in Norwegian the bottom sheet with
  "Bildetekst", the text, "Kopier for LaTeX" and the preview below, the footer's "Kopier PNG" and "Last ned".

## Backlog

- **BL336**: the caption on by default at IEEE one column takes the most the layout allows (40 % of the height, 6
  lines cut) and on the 12-bit example all 8 marker labels lose their room; the narrow presets could default to the
  caption off (Copy only) or set it smaller. The coordinator's or the owner's decision.

## For E1e

- The dialog is not in the `layout` area's screenshot matrix (nothing cut or overlapping at 390, 1024 and 1440 in
  EN and NB is checked for it by `phone` at 390 only); E1e, which adds the Data group to it, can add the state.
