# N7: spectrogram and harmonic table (BL213)

## N7a: the engine (2026-12-07)

The spectrogram (STFT) of a trace over the view as a raster bounded by the view, its picture, Spectrogram mode in
the layout, the semantic figure, the display list and every export, the data core's frame path, and the harmonic and
peak table with the FFT tool's definitions. No page work: the mode switch, the settings and colour-scale UI, the
`specPrep` wait and the table's place are N7b.

### The spectrogram (`lib/plotter/spectrogram.ts`)

- **Method.** The samples in [lo, hi] (`indexRange`) are cut into segments of `segment` samples (8–32 768, any N)
  every hop H = round(N·(1 − overlap)) (overlap 0–0.95); each segment has its mean removed (`detrend`, scipy's default),
  is windowed with the FFT tool's periodic windows (`generateWindow`, every kind of `SPEC_WINDOWS`, Hann by default) and
  transformed: a power of two by `fftPow2` on kept tables (exact twiddles, a bit-reversal table; no allocation per
  segment, which had caused 10–12 ms collector pauses inside steps with `fftReal`), any other N by the FFT tool's
  Bluestein `fftReal`. Non-finite samples count as 0 after the mean of the finite ones. An uneven axis is read as even
  at its mean step (`uniform: false` in the result says so); unsorted times give `reason: 'unsorted'`.
- **Scaling** (one-sided; DC and an even N's Nyquist not doubled): `dB` P = 2|X|²/S1² (a tone at a bin centre reads its
  mean square: a sine of amplitude A gives 20·log10(A/√2), dBV for volts); `dBFS` the same against P_FS = FS²/8, FS the
  given peak-to-peak full scale or the range's own peak to peak (the FFT tool's convention); `psd` P = 2|X|²/(fs·S2),
  unit²/Hz (the tone power over the window's ENBW in Hz; `enbwBins` = N·S2/S1² is in the result).
- **The raster plan.** Columns: at most `cols` (the lane's width, ≤ 2048): one segment per column when there are no
  more segments than columns, else the segments are shared evenly by index and reduced per column by `reduce`: `max`
  (default: a transient or a chirp keeps its level) or `mean` (noise reads its average). More than `perColumn` (32)
  segments per column raise the hop (`hopUsed`; `segments` is the count at the asked hop, `used` the computed one), so
  10 M samples are at most 32 · cols FFTs. Rows: `rows` (≤ 1024) bands over [fMin, fMax], linear or log
  (`rowBins`), each the largest bin whose centre lies in it, or the nearest bin where a band is narrower than a bin.
  The raster is `Float32Array` dB, row 0 at fMin, NaN for a column without a segment; it spans [tStart, tEnd] evenly
  (tStart = the first segment's centre − half a hop). A 10 M record at 800 × 400 keeps 1.28 MB.
- **Colour range.** `auto` = the 5th and 99.9th percentiles of the finite cells (a 4096-bin histogram over
  [min, max], so no sort), at least 1 dB wide; `peak` = the largest cell. A figure's `spectrogram.range` overrides it.
- **Steps.** A scan step is `sliceStep()` samples (peak to peak, evenness, order), then the window, then the buffers in
  a step of their own, then runs of segments of about 16·`sliceStep()` units (N·log2 N per FFT, ×6 for Bluestein, +3N +
  rows), then `sliceStep()` cells for the dB pass and the histogram. Progress: scan 0–0.1, segments 0.1–0.95, raster
  0.95–1. `spectrogram()` = `drain(spectrogramSl())`, bit for bit.
- **Picture** (`specImage.ts`): `spectrogramImageSl(result, palette, lo, hi)` → RGBA, highest frequency on top, NaN
  transparent; maps `viridis`, `magma`, `inferno` (matplotlib's, by Stéfan van der Walt and Nathaniel Smith, CC0: nine
  stops of their tables, linearly interpolated, so no file is vendored) and `gray`; `spectrogramLut`,
  `spectrogramColour(palette, u)`.

### Spectrogram mode (engine)

- `PlotMode` gains `'spectrogram'`; `FigureConfig.spectrogram?: SpectrogramConfig` { window, segment, overlap, scale,
  fullScale, reduce, palette, range } (absent: `SPECTROGRAM_CONFIG_DEFAULTS` in `specConfig.ts`, a code-free module the
  page's figure check imports; validateFigure.ts cleans it). The frequency span is the left Y axis: limits by
  `yLeftLim`, log by `yLeftScale`; X is the time axis as in Line mode, so pan and zoom work unchanged.
- `layout.ts`: one lane (the chosen trace first, as Histogram and Eye), Y from 0 (log: fs/N) to fs/2, label
  `Frequency [Hz]`, no Y padding, 64 units on the right for the colour bar; `specWant` of the lane (X domain, Y domain
  and scale, lane size ≤ 2048 × 1024) looked up in `worker/specCache.ts`: kept → drawn; in the data core's frames
  (`eyeAsync`) a missing one is `specNeeds` and the trace's last one is drawn stretched (`specStale`); exports and the
  page's direct drawing make it at once, or reuse one kept for the same view at another size (`sameViewSpectrogram`:
  an export of what the plot shows costs nothing).
- `worker/specCache.ts`: `SpecWant { trace, config, params, lo, hi, key, viewKey }` (keys by trace id, values array,
  axis (uniform by t0/dt/n), transform, params, palette and range), `spectrogramFor(want)` (copies, raster, picture;
  keeps the newest four and the last per trace), `spectrogramNow`, `cachedSpectrogram`, `lastSpectrogram`,
  `clearSpectrograms`.
- `worker/specPrep.ts` (`SpecPrep`, held by core.ts): a frame with `specNeeds` starts an urgent internal job; a frame
  for another view cancels it and starts the newest; out of the mode it is cancelled. Replies `specPrep { done, ready }`
  (protocol.ts), like `eyePrep`.
- `render/snapshot.ts`: `isSpectrogram`, `specPending`, and `spectrogram: SpectrogramSummary` (tStart, tEnd, fMin,
  fMax, yLog, lo, hi, auto, peak, palette, scale, reduce, window, fs, df, segment, hopUsed, perColumn, cols, rows) for
  the page's colour bar, readouts and settings.
- Scene: `SceneSubplot.content 'spectrogram'` with `SceneSpectrogram { series, made, stale, unitLabel }` (`dBV`,
  `dB(unit)`, `dBFS`, `dB(unit²/Hz)`); `scene/displaySpec.ts`: the picture as an `image` item over [tStart, tEnd] ×
  [fMin, fMax] mapped through the lane's axes (exact when made for the view), and the colour bar (a 1 × 256 image,
  frame, hi and lo values, unit) 8 units right of the lane, outside its clip. Canvas, PNG, SVG and PDF draw both.

### Exports (parity matrix row `spectrogram`)

| PNG | SVG | PDF | TikZ | matplotlib |
| --- | --- | --- | --- | --- |
| full | full | full | approx: the kept raster as ≤ 120 × 72 cells (largest per cell) in the map's nine stops (`colormap={spec}`), no colour bar | approx: the same STFT computed again from the CSV over the view (same window, segment, hop, detrend, scaling; ≤ 4000 segments, hop raised beyond) with `pcolormesh` in the same map and range, its colour bar at the plotter's place |

TikZ could embed the PNG with `\addplot graphics` only as a second file beside the `.tex`; the cell grid keeps the
export one file. matplotlib needs scipy only for windows numpy has no formula for (Blackman-Harris, Kaiser,
Chebyshev, Gaussian, Tukey).

### The harmonic and peak table (`lib/plotter/harmonics.ts`)

- `harmonicTable(power, fs, n, window, halfWidth, { f0, harmonics, fullScale })` on the FFT tool's P[k] (one-sided,
  unit² per bin, normalised by S2) follows `runAnalysis` (lib/fft/metrics/analyze.ts) with its default conventions,
  one tone and the whole band, step for step: the fundamental is the largest bin above the DC lobe or the peak within
  ±2 bins of a given f0; its frequency refined (Grandke for Hann and rectangular, log-parabola otherwise); every tone is
  the sum of ± `mainLobeHalfWidth` bins (0 for a coherent rectangular record); harmonics 2…H (default 10, at most 50)
  folded into the first Nyquist zone, their bins counted once (overlaps with DC, the fundamental or an earlier
  harmonic named); noise = every other bin. THD = ΣP_h / P_1 (dB, and % = 100·√), THD+N and SINAD with harmonics and
  noise, SNR noise only, SFDR against the largest local maximum outside DC and the fundamental summed over its own
  lobe (its order when it is a harmonic), ENOB = (SINAD − 1.76 + 20·log10(FS / 2A)) / 6.02 with a full scale. Levels in
  dBc, dB of the unit and dBFS.
- `harmonicsSl(x, y, lo, hi, { window = 'blackman-harris', maxPoints = 2^16, f0, harmonics, fullScale })`: the first N
  samples of the range, N the largest power of two up to `maxPoints` (capped at 2^16: one FFT step stays near 2–3 ms);
  steps: window, window metrics, windowing in `sliceStep()` chunks, the tables, the FFT, the table. The FFT inset's
  table (N7b) asks this job over the inset's range rather than reading the inset's 4096-point symmetric-Hann spectrum.
- **Agreement:** on the same samples, `runAnalysis` (window Blackman-Harris, DFT, the same N and full scale) gives the
  same THD, SINAD, SNR, THD+N, SFDR, ENOB and harmonic dBc within 10⁻⁹ dB (spectrogram.test.ts).

### API for N7b

- `analyse { kind: 'spectrogram', traceId, dataRev, range, params: { spectrogram: Partial<SpectrogramParams> } }` →
  `SpectrogramResult` (or `{ reason }` fields set with an empty raster); `params.spectrogram` checked by
  `checkSpecParams` (window, segment, overlap, scale, fullScale, reduce, detrend, yLog, fMin, fMax, cols, rows,
  perColumn).
- `analyse { kind: 'harmonics', traceId, dataRev, range, params: { harmonics: Partial<HarmonicParams> } }` →
  `HarmonicTable` or `{ reason: 'tooShort' | 'noRate' }`; checked by `checkHarmonicParams`.
- Both: null for a digital trace; sliced with `jobProgress` and cancellable; cached by key.
- Mode: `figure.mode = 'spectrogram'`, `figure.spectrogram` settings, `yLeftScale: 'log'` for log rows, `yLeftLim` to
  zoom in frequency. Frames: `layout.specPending` / `layout.spectrogram`; the page must handle `specPrep` as it does
  `eyePrep` (hostEyePrep.ts: ask for the frame again on `ready`, show the wait).

### Checks

- `lib/plotter/spectrogram.test.ts` (6 tests): a 10–400 kHz chirp's ridge within one bin of its frequency in every
  slice (linear and log rows; the harness's 0.5 bin); two tones at their rows with their levels within 0.01 dB; dBFS;
  white noise's PSD within 0.2 dB with the hop raised; 10 M samples keep ≤ 800 × 32 segments and an 800 × 400 raster;
  the picture's orientation and transparency; THD of harmonics at −40/−50/−60 dBc within 0.1 dB (measured error
  < 10⁻⁴ dB, each harmonic within 10⁻⁴ dB), SFDR 40 dB at H2; SINAD of a 10-bit quantised sine 61.888 dB against
  61.880 (ENOB 10.001); the FFT tool's numbers; sliced = one step at steps 1, 7, 1000 (three settings, an uneven axis
  with NaN, Kaiser and Bluestein N); both jobs on the queue and cancelled.
- `lib/plotter/worker/specFrame.test.ts`: the core's first frame pending, `specPrep` share then ready, the next frame
  drawn with its summary, a zoom drawn stale while the new one is made, an export reusing it (two images).
- `progress.test.ts` lists `spectrogram` and `harmonics`; `parity.test.ts` has the row.
- Harness `check-spectrogram.mjs` (in `npm run check`, 318 PASS): the chirp through the data core (ridge within 0.5
  bin over 194 slices, a frame pending then drawn at 389 × 422, THD error 0.0000 dB, SFDR 40.000 dBc at H2); 10 M
  samples at an 800 × 400 view, segment 1024 at 50 %: 19 530 segments, 827 steps, longest 4.9 ms, about 0.5 s; the
  harmonic table of 2^16 points: 7 steps, longest 5.1 ms (cold), 15 ms.

### Left for N7b

The page: the mode in the toolbar and phone bar, the settings (window, segment, overlap, scale, full scale, reduce,
palette, colour range with auto), `specPrep`'s wait, hover readout (time, frequency, dB from the summary and the raster:
a `query` may be needed), the table's place for the FFT inset and a trace, B-PAN in Spectrogram mode in the ui harness,
and the Inspector's i18n words.

## N7b: the page (2026-12-07)

Module map: [modules-page-spec.md](modules-page-spec.md).

### What shows where

- **The mode**: "Spectrogram" / "Spektrogram" in the toolbar's mode menu (after Histogram; the phone bar's list too) and
  the palette; no key of its own (none free that reads well). Choosing it is one undo entry. The way back is on the
  plot: "Back to the time plot" beside the "Spectrogram" chip along the bottom of the plot (Line mode, one undo entry),
  besides the toolbar's Line button. The measurement chips and the mini FFT are off in Spectrogram mode (the
  spectrogram is the spectrum; its trace's harmonics are in the dock).
- **The settings** (SpecControls.tsx) in Inspector › Figure › Mode and in the dock's Measurements tab ("Spectrogram"
  box, which the chip opens): trace (`figure.spectrogram.traceId`, new, checked by validateFigure.ts), window (all
  thirteen of the FFT tool's), segment length (any N from 8 to 32768), overlap (0, 25, 50, 75, 87.5, 90, 95 %), levels
  (dB of the unit, dBFS with an optional full scale, PSD), the frequency axis (linear or logarithmic: the figure's left
  Y scale; switching clears a frequency zoom), colour map (Viridis, Magma, Inferno, Grey), colour range (Automatic, or
  highest and lowest level, seeded from the drawn automatic range), per pixel column (largest or mean); under them the
  drawn raster's cells, bin width and hop, and a note when the hop was raised for a long view. Each change one undo
  entry. The colour bar with its unit is the engine's (N7a).
- **Hover**: the frequency badge on the left axis (Hz) and the level badge on the right (`-8.8 dBV`), the level read by
  the data core from the kept raster (`specLookup.ts`; the page never holds it). No trace hit test in this mode.
- **The wait**: the core's `specPrep` replies (hostEyePrep.ts, beside `eyePrep`) as `specProgress` and a status-line
  wait "Computing the spectrogram" with its share and time left; on the plot "Computing the spectrogram of C3…" with
  its percentage from 150 ms until a frame with the view's own spectrogram is shown (`specPending`, `onPresent`); on
  `ready` the link asks its last frame again. Pan and zoom draw the last spectrogram stretched while the core makes the
  new view's (B-PAN-SPEC).
- **The harmonic table** (HarmonicTable.tsx) in the dock's Measurements tab, in Spectrogram mode (its trace over the
  view) and in the time modes while the FFT inset is on (the inset's trace over the whole record, or A–B when the inset
  follows the cursors): fundamental, H2…HN (2–50, default 10) with folded frequency (and "folded from" above Nyquist),
  dBc, level in dB of the unit and dBFS with a full scale; THD dB and %, THD+N, SINAD, SNR, SFDR with its spur, ENOB;
  Copy table (tab-separated). The `harmonics` job (2^16 points, Blackman-Harris) runs once for the dock and the marks
  (useHostJob's shared key); JobBusy while it runs. The inset carries dashed marks `F`, `H2`… at each tone below its own
  top frequency: the inset's 4096 points span the whole record, so on a long record it shows only the lowest
  harmonics (the table counts them all at the trace's own rate).
- Words in `lib/ui/i18n/plotterSpec.ts` (EN, NB), out of the first load (ui-lazy.mjs).

### Kept small

- usePlotHost.ts is at 40.9 kB (budget 40 kB = 40 960 B): N7b added only `shownLayout` and the `specPending` change
  in `present`; the spec wait lives in hostEyePrep.ts. core.ts: one call in `answerHover`.
- `figure.yLeftScale` is the figure's: a log frequency axis stays log after going back to Line mode (the Y axis's own
  switch turns it back). Fixed in F1 (notes-F1.md: `spectrogram.freqScale`).

### Checks

- `npm run typecheck`, `npm test` (740 pass), `npm run check:repo` (9 checks); harness `npm run check` 318 PASS 0 FAIL.
- `ui-spec.mjs`, areas `spec` and `specnb` (12 + 4 checks): the chirp's ridge read from the canvas at 40, 100 and
  160 ms within 0.81, 0.13 and 0.72 bins (a bin 976.6 Hz, a pixel row 1.25 kHz); hover on the ridge 200.1 kHz,
  −8.8 dB(FS), 20 dB off it −134.7; segment 256 gives bins of 3906.3 Hz, Ctrl+Z 976.6 Hz; the SVG has the picture and
  the colour bar (2 images, the unit's label); Back to the time plot and Ctrl+Z; on a 10 M-sample WAV the busy note
  with 52–58 percentages, the whole spectrogram 0.65 s after the switch; the harmonic table: H2–H4 −40.000, −50.000,
  −60.000 dBc (errors < 10⁻⁴ dB), THD −39.5468 dB (wanted −39.5468), the inset marks F and H2 (its top 2.96 kHz),
  Copy table; the Norwegian words. ui-lazy.mjs keeps plotterSpec.ts out of the first load; ui-toolbar.mjs expects
  11 plot types in the mode menu.
- Full `npm run ui` (Edge 158): 602 PASS, 1 FAIL (the toolbar's count of 10 plot types; changed to 11 and rerun with
  toolbar, toolbarnb, lazy and spec: 39 PASS 0 FAIL), so 603 PASS.
- `npm run perf` (3 runs, Ryzen 9 7950X): 16 PASS, 0 OVER. **B-PAN-SPEC** (new) work p95 6.4 ms, p99 9.4 ms (an earlier
  run 5.3 / 6.1 ms), the whole spectrogram of gen-10M-4ch 0.7 s after the switch; B-PAN p95 3.7 ms, B-PAN-W 4.7 ms,
  B-HOVER 1.6 ms, B-PHONE 14.8 ms, B-MEM 10.50 MB, B-JS 266.9 kB gzip, B-START 712 ms, B-EXPORT SVG 32 ms / PDF 96 ms.
