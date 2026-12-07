# FFT window, step FW1 (engine): notes for FW2

Plan: [fft-window.md](fft-window.md). FW1 added data, figures, plot specs and unit tests; no page, no texts.

## New result field: `AnalysisResult.windowView?: WindowView` (types in `lib/fft/types.ts`)

Always set by `runAnalysis` (optional in the type only so older results and hand-made ones still type-check).

- `kind`, `params`, `estimator`, `length` (N for DFT and CZT, the Welch segment length L), `fs`, `binHz` = fs / length.
- `facts: WindowFacts`: `n`, `protoN` (length the frequency figures were evaluated on: `length` up to 4 096, else
  4 096), `coherentGain`, `coherentGainDb`, `rmsGain` (√(S2/N)), `enbwBins`, `bw3dBBins`, `bw6dBBins` (full widths),
  `scallopLossDb` (positive), `worstCaseLossDb` (10·log10 ENBW + scalloping), `highestSidelobeDb`,
  `highestSidelobeBins` (where it peaks), `firstNullBins` (main-lobe half width), `overlap50`, `overlap75`
  (fractions 0..1; show as %). CG, rms and ENBW come from the real window's sums (exact at N); the rest from the
  prototype. Any figure that cannot be found is `NaN` (show "—").
- `enbwHz` = ENBW · fs / length; `overlapInUse`: overlap correlation at the Welch overlap actually used
  (1 − hop / L), `null` for DFT and CZT.
- `response: { u, db }`: exact |W(u)| in dB for u = −16…16 bins in steps of 1/16 (513 points), 0 dB at u = 0, floor
  −400 dB.
- `tone: WindowToneView | null`: `binPos` (fundamental in bins of `length`), `nearestBin`, `delta` = binPos −
  nearestBin (−0.5…0.5), `peakBin` (= `tone.bin`), `fitted`, `markerU`/`markerDb` (33 markers, k = −16…16 at index
  k + 16, u = k − δ, exact dB), `overlayU`/`overlayDb` (u = m/16 − δ for m = −256…256; every 16th point is a marker).
- `span: WindowSpanView | null` (DFT and CZT; null for Welch): `startIdx`, `n`, `startT`, `endT`, `rawT`/`rawY` (the
  record min-max decimated to ≤ 1 800 points), `t`/`xw`/`w` (x·w min-max decimated, and w at the same samples),
  `peakAbs` (max |x| over the span), `decimated`.
- `welch: WelchSegmentsView | null`: `segLen`, `hop`, `overlap` (1 − hop/L, the one in use, which differs slightly
  from the setup's because of rounding), `count` (K, can exceed 64: segments over 65 536 are rounded down to a power of
  two and the loop adds segments), `startIdx`/`startT`/`endT` per segment, `shapeU` (0..1 along the segment) /
  `shapeW` (≤ 256 samples of the real segment window), `peakAbs` (over the record), `detrend`.

`WindowMetrics` changed only in two places: `freqBins/freqDb` now cover ±16 bins (was ±12), and `shapeX/shapeY` are
exact samples of the real window, `shapeX` the sample index 0…N−1 (≤ 1 024 evenly spaced; all when N ≤ 1 024). Nothing
read the old normalised shapeX.

## New `buildPlotSpec` options (`SpectrumPlotOptions` in `lib/fft/plot/engine.ts`)

- `windowView?: 'shape' | 'response'`: the Window tab. **Absent means Shape** (the tab's new default; until FW2 wires
  the switch, the page shows Shape). `'response'` is the old plot plus the new marks.
- `windowCompare?: { kind, params } | null`: a second window, dashed in `palette[1]`, in both views. Made at the same
  length (≤ 1 024 samples for the shape, a ≤ 4 096 prototype for the response and its sidelobe in the legend); cached.
- `windowed?: boolean`: Time tab overlay. DFT/CZT: x·w (`palette[0]`) over the record (palette[0] mixed 30 % with the
  axes background), ±w·peak|x| dashed (`palette[1]`), xLim = the FFT span. Welch: the signal plus each segment's window
  scaled to peak|x| (up to 64, evenly picked when K > 64, only the first in the legend), xLim = the active span.
- `windowAtF0?: boolean`: Spectrum tab curve (`id: 'win-at-f0'`, dashed, `accentFundamental`). Ignored for CZT and
  when there is no tone. Every y unit of the spectrum plot (dBFS, dBV, dBm, NSD, and ASD, which is drawn as
  20·log10) is a dB of power per bin, so the curve is the response in dB plus an offset that puts it on the peak
  bin's plotted level; there is no linear unit to multiply.

Builders live in `lib/fft/plot/windowSpecs.ts` (`buildWindowShapeSpec`, `buildWindowResponseSpec`,
`buildWindowedTimeSpec`, `windowAtF0Series`, `compareWindowData`, `mixColor`); `engine.ts` has only the hooks.
`PlotSeries` gained `legend?: boolean` (false: left out of the legend); canvas, SVG, TikZ (`forget plot`) and
Matplotlib (`_nolegend_`) honour it. The exporters also gained what the new views use: PDF draws spans, dashed series
and markers; TikZ draws series in their own colours (`\definecolor`), dashes, hLines, spans (`\fill`) and markers with
labels; Matplotlib draws dashes, spans (`axvspan`) and markers with labels. `escapeLatex` now also maps −, δ, ±, ·, Ω, √, µ and ₀,
which pdflatex cannot set from Unicode (also used by the LaTeX results export).

## Decisions

- **Tone-bin markers below the floor are drawn on the floor** (circles, `accentFundamental`, the centre one labelled
  "f0 bin"), so all 33 bin positions stay visible; a coherent tone with a rectangular window then shows 32 dots on the
  floor. The Response floor is −140 dB, lower (to −240 in steps of 20) when the window's or the compare window's
  sidelobes are within 30 dB of it.
- **Coherent sampling puts the bins beyond the main lobe on nulls, not every bin but the centre**: Hann's ±1 bins are
  at −6.02 dB and Blackman–Harris's ±1…3 bins are inside the main lobe even at δ = 0 (the plan's sentence holds only
  for the rectangular window). Word FW2's text that way.
- **δ comes from a fit with the exact response**, not from `tone.refinedFreqHz`: the analysis refines with a
  log-parabola, which is off by 0.003 bin for Blackman–Harris, 0.013 for Hamming and 0.13 for the flat-top, enough to
  put the skirt dB off. `fitToneBin` solves |W(k0+1−b)|/|W(k0−b)| = √(P[k0+1]/P[k0]) on the larger neighbour, or
  for a main lobe too flat for that ratio (flat-top) fits b and the amplitude by least squares over the main lobe's
  bins. `fitted: false` means it fell back to `refinedFreqHz` (peak at an edge of the spectrum). With a coherent tone
  and noise, δ is noise-sized (e.g. 1e−5), which is honest: the neighbour bins hold that noise.
- **Markers are exact**: the 33 whole-bin points are a direct DTFT (phasor recurrence re-anchored every 64 samples);
  the 1/16-bin curves come from one chirp-z transform. Both use the real window when N ≤ 4 096, else a 4 096-point
  window of the same kind (differs from the real one by < 0.001 dB within ±16 bins).
- **x·w uses the record the transform saw** (`cleanRecord`): the same samples as `timePlot` (after resampling, after
  the signal's gain and offset), except that non-finite samples are 0 in x·w and in `rawY` while `timePlot.y` keeps
  them as NaN. Times are exactly timePlot's (`time[start+i]`, or (start+i)/fs).
- **No second window of N**: `computeWindowedSpectrum` and `computeWelchSpectrum` hand their window back
  (`RawSpectrum.window`, and `welch: { segLen, hop }`); the CZT path now reuses it too (it made a second one before).
  The windowing loop of the main DFT/CZT call also records the min-max indices of x and x·w per bucket
  (`RawSpectrum.spanExtremes`, `trackExtremes` argument), so the overlay needs no pass over the record.
- **Welch**: segments start at 0, hop, 2·hop… from `start` while they fit, as `computeWelchSpectrum`'s loop; segments
  are detrended before windowing, so no x·w is drawn.
- Harris's 6 dB width for the 4-term Blackman–Harris is printed as 2.72 bins; the exact DTFT of his coefficients gives
  2.662 (checked independently with numpy), so the test uses 2.66. All other Table 1 figures for rectangular, Hann,
  Hamming and Blackman–Harris match within the plan's tolerances.

## For FW2

- Texts that need EN/NB: the plot titles and series labels are English in `windowSpecs.ts` like every other title in
  `engine.ts` ("Window shape — …, each of K segments (L = …)", "Window frequency response — … f0 at δ = +0.370 bin",
  "Coherent gain … (… dB)", "RMS …", "Rectangular", "(compare)", "Main lobe ±… bins" (span label, not drawn by the
  renderers), "−3 dB: …", "−6 dB: …", "f0 bin", "x[n]·w[n] (what the FFT sees)", "(as recorded)", "±w[n]·peak|x|",
  "Segment windows (64 of K)", "Welch — K segments of L samples, X % overlap (showing 64 of K)", "Window at f0 (…)").
  If titles are to be translated, pass translated strings in rather than translating inside the builders.
- The figure strip reads `result.windowView.facts`, `enbwHz`, `overlapInUse`, `estimator`, `length`; for Welch say
  "at L = …". For the compare window's figures call `compareWindowData(compare, length).facts`.
- CZT: Shape, Response (markers in bins of N) and the Time overlay work; hide "Window at f0" (the builder ignores it).
- No fundamental: `tone` can still exist on a noise peak (the analysis always picks a peak bin); `tone` is null only
  when no position can be worked out. Tiny N (the minimum is 4): every builder copes; the response repeats every N bins
  (true for so short a window). N ≤ 128 draws dots on the Shape line.
- `windowView` is not in the exported results files (CSV/LaTeX/JSON); add the figures there if wanted.
- The compare select needs the window's own parameters (Kaiser β etc.) from the setup.

## Timing (10 M samples, DFT, N = 2^20, auto window; best of 36 analyses, `runAnalysis` in Node 22 on the workstation)

Before FW1: 198.1 ms; after: 199.7 ms (+0.8 %). The window view itself takes ~1.9 ms per analysis once warm (the
figures and the ±16-bin response are cached per window kind, parameters and prototype length; first analysis in a
worker ~35 ms including the JIT). The earlier version with a separate pass over the record cost ~8 ms; folding the
min-max into the windowing loop removed it. Machine noise between runs is ±15 %, hence best-of-36 interleaved runs.
