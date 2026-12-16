# E1c: the FFT export parity matrix and the IEEE PDF check (engine + harness)

Step E1c of [notes-E1-research.md](notes-E1-research.md) §6. Nothing on the page changes; no file in `lib/fft/plot/`
needed a fix. Two problems at IEEE one column are the plotter's look and are reported, not fixed (E50, E51).

## What was done

- **`lib/fft/plot/parity.test.ts`** (4 tests): the FFT's matrix, built with the plotter's `scene/parity.ts`
  (`figureFeatures`, `parityLevel`, `parityNotes`, imported unchanged). Rows are 26 views the tool draws (below);
  per row the features of `exportFigureOf(…)`'s figure, per format the cell's level. A `none` cell fails unless its
  feature is look-only (`LOOK_ONLY`, with its reason). Every `full` and `approx` cell is proven in the file the export
  job writes (`exportJob` as `figureFileSteps` runs it: the SVG, the PDF's page content, the TikZ document, the
  matplotlib script from its ZIP; the PNG by the display list it paints): the figure with the feature writes more of the
  format's drawing constructs than the same figure without it, plus the feature's own construct where it has one
  (`\addplot`, `ycomb`, `\addlegendentry`, `-{Stealth[`, `.twinx()`, `% Caption`, the title's and X label's words in
  each format), the plotter's parity.test.ts method. The set of features the views draw is asserted, so a feature
  newly drawn changes the test and this table. The caption row uses `exportFigureOf(…, { caption: t })`.
- **Check group `exp`** (`scripts/harness/fft/check-exp.mjs`, `npx tsx check.mjs --only=exp`, 121 rows, about 25 s):
  EXP-NONE over 29 cases (`figCases()` and 8 more), EXP-TEX (each case's TikZ compiled by pdflatex), EXP-PY (each
  matplotlib ZIP's script run by Python, writes figure.png), EXP-E31, EXP-PDF (the IEEE one-column PDF of 10 views
  read by pdf.js). New helpers: `pdf-read.mjs` (pdf.js legacy build from the repo's `pdfjs-dist`, text without
  normalisation so f₀ stays f₀; each item's size is the glyphs' height, its `hScale` a `Tz` squeeze) and
  `code-runners.mjs` (the plotter's `findPython`, `findPdflatex`, `run`, `pool`, copied).

## The matrix

Levels are the plotter's (`parity.ts`), the same in every view that draws the feature. **full**: drawn as the plot
shows it; **approx**: drawn, not exactly; **look**: a look-only `none` (no information lost). Every full and approx
cell was proven in its file in every view that has the feature.

| Feature | PNG | SVG | PDF | TikZ | matplotlib | Views (of the 26 below) |
|---|---|---|---|---|---|---|
| line | full | full | full | approx (one point per plot column, by design) | full | all but Harmonics and Products |
| stem | full | full | full | approx | full | Harmonics, Products |
| spans (band, DC, cursor band) | full | full | full | full | full | Spectrum (all but CZT), Compare, Time (plain), Window response, Integrated noise (linear) |
| refLines (floors, CG and RMS, −3/−6 dB) | full | full | full | full | full | Spectrum in dBFS (floors), Compare linear, two tones, Window |
| markers (callouts, pins, IM products) | full | full | full | full | full | Spectrum (not ASD, NSD, CZT), Compare, Products, Window response, Integrated noise with a pin |
| abCursors (A and B) | full | full | full | full | full | pinned + A/B |
| extraCursors (A alone) | full | full | full | full | full | cursor A alone |
| textBoxes, arrows (notes) | full | full | full | full | full | notes + moved callout |
| legendInside | full | full | full | full | full | log X with Window at f0, Compare, Time windowed and Welch, Window, Integrated noise |
| shadows (the inside legend's) | full | full | approx | **look** | **look** | the same 10 views |
| title | full | full | full | full | full | all |
| caption | full | full | full | full | full | with the caption |
| logAxes | full | full | full | full | full | log X spectrum, Compare log, Integrated noise log |
| twinAxes | full | full | full | full | full | Integrated noise (both) |
| siLabels | full | full | full | full | full | all |
| fonts | full | approx | approx (full with a publication font) | approx | approx | all |
| transparent | full | full | **look** | **look** | **look** | none today (the dialog's option, E1d) |

Views (rows of the test): Spectrum DFT with band, floors and callouts; log X with Window at f0; dBV on the noise scale;
dBm (50 Ω); ASD (V/√Hz); NSD with Auto; Kaiser β; Welch; CZT zoom; Compare of 3 linear; Compare log X dBV; two tones
with IM products; pinned + A/B; cursor A alone; notes with a moved callout; Time; Time windowed (x·w, ±w); Time Welch
segment windows; Harmonics; Products; Window shape; Window shape + compare; Window response + compare; Integrated
noise; Integrated noise log X with a pin; Spectrum with the caption. There is no spectrogram and no theory figure in
the FFT tool (research §1.2); Compare is overlays on the Spectrum.

**Look-only, with their reasons:**

| Row | Formats | Reason |
|---|---|---|
| shadows | TikZ, matplotlib (`none`); PDF `approx` | the inside legend's drop shadow: the code formats draw the legend box without it, the PDF as translucent offset copies; no information |
| transparent | PDF, TikZ, matplotlib | the Export dialog's option (E1d); the paper colour stays; the FFT's files are opaque until then |
| callouts at IEEE one column | all | the coordinator's decision from E1a: a callout without room is hidden and its pin stays (on figureExport.test's spectrum 1 of 6 is placed, H5); asserted in parity.test.ts |
| caption at IEEE one column | all | the caption is cut at 6 lines with "…" (40 % of the height, notes-E1b.md); the dialog's Copy carries the whole text; asserted in parity.test.ts |

## Counts

- parity.test.ts: 26 views, 905 cells: 745 full and 140 approx, all proven; 20 look-only (`shadows` × TikZ and
  matplotlib in the 10 views with an inside legend); 0 `none` of a feature the view draws.
- Check `exp`: 121 rows, 119 PASS, 2 XFAIL (E50, E51): EXP-NONE 29, EXP-TEX 29 (pdflatex, pgfplots), EXP-PY 29
  (matplotlib 3.10.9), EXP-E31 2, EXP-PDF 32 (10 views × floor, strings, fonts; axis labels; squeeze).
- E31: tone-coh-ideal on log X (524 289 bins, 502 columns over 5.72 decades): 9, 88 and 174 TikZ points in the lowest
  three decades (9, 90 and 900 bins; 88 columns each), 271 in all where the old index decimation (one per 437 bins)
  put 2; the script's CSV has all 524 289 bins.
- IEEE one column, 10 views: page 252 × 180 pt; smallest text 8.0003 pt (title 8.7 pt); STIX Two embedded; standard
  fonts only Courier-Bold (callouts and badges, monospace) and Symbol (√); f₀, Δ, β, µ, Ω, √, ±, ·, dBFS, dBm, dBc,
  Hz read back.

## Found

- **E50 (plotter look, XFAIL):** at IEEE one column the spectrum's Y label ("Tone level, dBFS (peak-calibrated,
  window: Rectangular)", dBm and Kaiser too) is longer than the figure is high; the plotter centres the rotated label
  without fitting it, so its first and last characters fall off the page (pdf.js reads "one level, … Rectangula").
  At the Default size it fits. A fix is either the plotter's (fit the rotated label, as the title's `maxWidth`) or
  the FFT's words (a short label at narrow presets: new words in lib/ui/i18n/fftPlot.ts, outside E1c's files).
- **E51 (plotter look, XFAIL):** the inside legend squeezes a long entry into its box with `Tz`: "4-term
  Blackman–Harris" at 36 % of its width, "Window at f0 (Rectangular)" at 70 % (8 pt high). The row's bar is 75 %.
- The FFT's own figure words name tones in ASCII ("f0", "f1" in callouts and the legend, `fft.fig.winAtF0`); f₀ is
  read back from a visitor's note. Δ is in no FFT figure word either (notes only). Changing them is a words step.
- √ falls to the standard Symbol font, which is not embedded (the plotter's rule; it reads right in every viewer).
  The callouts' monospace is standard Courier-Bold, not embedded.

## For the next steps

- **E1d-1** (the dialog): its parity note for an FFT figure is `parityNotes(fmt, figureFeatures(fig.figure,
  fig.traces, fig.cursors, transparentBg))`; for the FFT's views that is line or stem × TikZ approx, fonts approx
  (SVG, and PDF without a publication font, TikZ, matplotlib), the legend's shadow (PDF approx, TikZ and matplotlib
  none) and the transparent background when chosen. The preview shows the callouts hidden at IEEE one column and the
  cut caption. If the coordinator puts E50 on the FFT side, E1d-1 adds the short Y label words. The ui area `export`
  (research §5) can reuse `pdf-read.mjs` for its PDF reads.
- **E1d-2**: nothing new from E1c; the caption switch's default at narrow presets is still its choice.
- `npx tsx check.mjs --only=exp` writes every case's files to `scripts/harness/fft/out/exp/<case>/` (TikZ, its PDF and
  log, the script, its CSV and figure.png) for a look.
