# E1a: the export core at a publication preset

notes-E1-research.md §6 "E1a". Engine only: the page does not change (the Export ▾ menu still calls the core without
a setup), nothing new is on the first load.

## What changed

- **`lib/fft/plot/figureExport.ts`**: `exportLayout(setup)` is the plotter's `setupLayout` at the FFT figure's 4:3
  (`EXPORT_ASPECT`). `exportFigureOf(result, view, words, theme, layout?)` builds the scene at the layout's
  `widthU × heightU` (the Default setup's 960 × 720 when not given) and passes its `textSize` to the scene; the
  `ExportFigure` keeps the `layout` it was built at. `figureExportOpts(fig, setup?)` gives `exportJob`'s options: the
  layout's units and DPI and the X unit of the figure's label (what the plotter's scene reads without one, so no
  readout changes); with a setup also `ptPerUnit`, `textSize`, `lineWidth` and `pubFont`. `figureFileSteps(fig, fmt,
  base, setup?)` adds the format `bundle` (`<base>_bundle.zip`: the setup's PDF, SVG, PNG and TikZ with the matplotlib
  script and data), `figurePreviewSteps(fig, setup, scale)` the preview (the PNG's own drawing at `scale` device pixels
  per unit, as the plotter's dialog: `96 * dpr * ptPerUnit / 72`). `exportFigureFile(…, base, setup?)`.
- **`lib/fft/plot/scene.ts`** (an option only): `sceneFigure(…, guess, opts?)` with `SceneOptions.textSize`: the
  figure's `fontSize` is `textSize + 0.5` (as `lib/plotter/scene/export.ts` sets it, so the FFT's layout and plot area
  are the drawn ones) and the label placement measures at the floor. Without the option nothing changes.
- **`lib/fft/plot/figureLabels.ts`**: `CAPTION_PX` (10.5) exported, `calloutPx(floor)` (the callouts' drawn size with
  a floor) and `measureAtFloor(measure, floor)` (the plotter's `flooredMeasure` for this module: every size below the
  floor measured at it, so the callouts, the floors' labels and the legend it keeps clear of are the raised ones).
- **`lib/fft/export/caption.ts`** (new): `captionLines(result, view, t)`: `conditionsLines` with the window line
  extended by ENBW in bins and Hz (`fft.cond.windowEnbw`, ENBW Hz = ENBW bins × fs / transform length, so Welch's is the
  segment's), and on the Spectrum the Y scale (`fft.cap.yTone`, `yNoise`, `yDensity` for ASD and NSD) and the
  compared datasets (`fft.cap.compare`). `captionText` joins them with `fft.cap.sep` and ends with `fft.cap.end`
  ("Data: tone.csv; Single DFT, N = 4 096, fs = 1 MHz; Window: Hann, ENBW 1.5 bins (366.2 Hz); …").
- **Words**: `lib/ui/i18n/fftExport.ts`, English and Norwegian in one module (as `plotterExport.ts`), registered by
  the new `lib/ui/i18nRegister/fftExport.ts` (`registerI18nModules`), which nothing imports yet: E1d-1's dialog chunk
  will. `lib/ui/translations.ts` lists the module (one import, two spreads): check:repo's EN/NB parity rule asks every
  `lib/ui/i18n/` module to be in that barrel, which the page imports for types only.

## Checks

- **Default byte for byte.** Before the change, at 3ba0301f, the menu's files of four views (Spectrum; Spectrum with
  cursors A and B and a pinned marker; Window; Integrated noise on a log X) were hashed: SVG and TikZ as written, the
  PDF with its streams inflated and its dates, ID, stream lengths and xref left out (pdf-lib writes the time), the
  matplotlib ZIP by its members. After the change the call without a setup and the call with the Default setup give
  the same 16 hashes; e.g. Spectrum SVG `2ddb356d2dabbf377c04de564b27669d6a40122985a2c6cbdb82b30dfcdbf68e`, PDF content
  `81e13c96d16aebf2074d8ac4c22d1700b6f35b09a99282fbae2350db04f98f94`, TikZ
  `7354c7da0dc1cd7404cf7f3e606a1284f7a8790531e580f12da6a38510c020ba`. The PNG could not be hashed in Node (no canvas):
  see "Decisions".
- **`lib/fft/plot/figureExport.test.ts`** (5 tests): the callouts' size and the floored measure; the Default layout
  (960 × 720 units, 0.75 pt per unit, 300 dpi, no text size); Default SVG, TikZ and PDF content equal to U2a-3b's
  `exportJob` call over five views, with and without the setup; IEEE one column: a 252 × 180 pt PDF whose every
  text is 8 pt but the 8.73 pt title, STIX Two Text a subset embedded (`/FontFile2`), the SVG 252 × 180 pt with its
  `@font-face`; the callouts apart from each other and inside the plot at IEEE one and two columns, every placed one
  drawn. **`lib/fft/export/caption.test.ts`** (5 tests): the window line with ENBW (Hann 1.5 bins, 366.2 Hz at 4096
  points and 1 MHz), Welch's over the segment, the Y scale and compared datasets, the paragraph in English and
  Norwegian with every parameter filled, EN and NB with the same keys and parameters.
- `npm test` 1205 tests, 1203 pass, 0 fail; `npm run typecheck`; FFT `npm run check` 488 PASS, 0 FAIL, 1 XFAIL (one
  run under 100 % load from other sessions failed the timing row FIG-T "ideal1M first of unit", 49 ms against 30;
  again at normal load it passed); its 126 FIG lines identical to a run on 3ba0301f's plot files (the 120 golden
  cases among them). `components/` and `pages/` import neither `caption.ts` nor the new words.

## Found

- **At IEEE one column most callouts have no room.** A 3.5 in figure's plot is about 250 × 150 units, and a callout
  ("f0 (97.9 kHz, -0.9 dBFS)" in 8 pt mono) about 180 units wide: on the test's spectrum (f0, H2–H8, a spur) only H5's
  callout is placed, the others hidden with their pins kept (their place rule: none overlaps, none clips). At two
  columns three or more fit. For E1d-1/E1c: say so in the dialog's preview (it shows it), and consider a shorter
  callout at a preset (the label alone, its numbers in the caption or the table): a plotter look question, not E1a's.

## Decisions

- **The size reaches the placement through the measure**, not a new `LabelFrame` field: the frame is built in
  `figure.ts` from `FigureOptions` (figureParts.ts), both outside this step's files, and the floored measure is the
  plotter's own CP3 rule (`flooredMeasure`), so the boxes the FFT places are the ones the plotter draws.
- **The PNG with a setup follows the preset** (`ptPerUnit` passed: 300 dpi at 10 in is 3000 × 2250 px, as the
  plotter's Default and as the dialog's size line will say), while the menu's call without a setup keeps today's
  PNG (1920 × 1440, `dpi / 150` pixels per unit) until E1d-1 replaces the menu. SVG, PDF, TikZ and matplotlib are the
  same either way. If the coordinator wants today's PNG at the Default too, pass `ptPerUnit` only off the Default.
- **The caption's words load with the dialog**, English and Norwegian together (small, and the dialog is lazy).

## For the next steps

- **E1b** (the caption in the figure): `captionText(result, view, t)` gives the paragraph; `t` must have the
  `fft.cond.*` words (first load) and `fft.cap.*` (import `lib/ui/i18nRegister/fftExport.ts`). The figure's height
  will grow under the plot: build with `exportLayout(setup)` and let the plotter's layout make room.
- **E1d-1** (the dialog): `const L = exportLayout(setup)`, `fig = exportFigureOf(result, view, words, theme, L)`,
  `figureFileSteps(fig, fmt, base, setup)` through `runSliced` (formats `png`, `svg`, `pdf`, `bundle`, `tikz`, `mpl`),
  the preview `runSliced(figurePreviewSteps(fig, setup, scale))` with `useLatest`; rebuild `fig` when the setup's
  layout changes. TikZ and matplotlib keep their own sizes (the plotter's E3b open point).
- **E1d-2**: register the words by importing `lib/ui/i18nRegister/fftExport.ts` in the dialog's chunk.
