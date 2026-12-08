# FFT tool: module map

One line per file with what it does and its main exports, as of `6825b02` (S0, 2026-12-07; sizes in kB of source).
Read the part you need here rather than the code; open a file only at the ranges you need (CLAUDE.md: no file over
40 kB is read whole). Every step updates this map for the files it adds, splits or removes. Findings are in
[findings.md](findings.md) (E…) and [findings-page.md](findings-page.md) (P…); the target layout is in
[architecture.md](architecture.md). Until S1 makes `scripts/harness/fft/`, the FFT's browser checks live in the
plotter's harness (last section).

## Page and route

- [pages/fft/main.tsx](../../pages/fft/main.tsx) (1.9): the route `/fft/main`; `getStaticProps` loads the references
  (`loadReferences`, `references.bib`), the page renders `PageHead`, the workspace tabs and `FftTool` with
  `references` for the Theory workspace and the window strip.

## lib/dsp/ — the shared DSP core (framework-free; A1a, D4)

- [fft.ts](../../lib/dsp/fft.ts) (33.5): `isPowerOfTwo`, `nextPow2`, `isSmooth`, `nextSmooth`, `prevSmooth`,
  `setFftStageHook`, `quietFft(fn)`, `FftPlan`, `RealFftPlan`, `fftPlan(n)` (kept per length: `smooth` 2^a 3^b 5^c,
  Stockham passes of radix 4, 2, 3, 5; `split` S·R, S-point passes over R columns, a twiddle, one Bluestein row per
  k1, only the rows up to S/2 for real input; `bluestein` on nextSmooth(2N − 1) with the chirp and its transform
  kept), `realFftPlan(n)` (even from 4: packed into n/2), `fftInPlace(plan, re, im, inverse)`, `fftComplex`,
  `realFft(plan, x, out)` (plans to 2^16 keep their work arrays: no allocation per call), `fftReal`, `Resumable`,
  `fftSmoothSl(re, im, inverse, work, tick)` / `fftSmoothSlSteps` (A1b: a smooth complex FFT in chunks of about
  `work` points, plan tables included, bit for bit `fftInPlace`; the plotter's alignment), `fftShape`, `realFftShape`,
  `cztShape` (passes and points the stage hook hears), `czt(samples, fs, f1, f2, points)` (on a smooth length). Test
  `fft.test.ts` (direct DFT for every kind; the resumable FFT at any work and its yield count).
- [tone.ts](../../lib/dsp/tone.ts) (9.9, A1b, A2b-1): `gcd`, `foldFrequency` (the FFT tool, coherent.ts and the
  plotter's harmonics.ts import them), `kaiserBetaForSidelobe` (Kaiser and Schafer, clamped 0–30), `kaiserEnbw`,
  `SineFit`, `SINE_FIT_MAX_ITER`, `sineFit3(x, cycles)`, `sineFit4(x, cycles0)` (IEEE 1057, D10: Gauss–Newton on the
  normal equations, t centred, block sums of 1024 with the angle recurrence re-seeded per block, stop at
  |Δω| < 1e-13·ω, `converged: false` and the start's 3-parameter fit when the step grows, the residual rises or 8
  iterations pass; a, b at the first sample). Test `tone.test.ts`.
- [noise.ts](../../lib/dsp/noise.ts) (4.8, A2b-1): `SPUR_WINDOW` (513), `SPUR_FALSE_ALARM` (0.001), `medianFactor(ν)`
  (ln 2, Wilson–Hilferty above ν = 2), `shiftCorrelation`, `welchDof(w, K, hop)` (ν = 2·K_eff), `selectInPlace`,
  `medianInPlace`, `chi2SurvivalEven`, `chi2InverseSurvival`, `spurThreshold(ν, M_U, ENBW)` (D11's q). Tested in
  `metrics.test.ts`.
- [estimate.ts](../../lib/dsp/estimate.ts) (7.6, A2b-1): `SpectrumFacts` (a spectrum with its window's sums, first null,
  prototype, ν, band), `ToneEstimate`, `estimateTone(facts, record, hintBin)` (peak or ±2 bins of the typed f0, E12;
  fitToneBin; P_s and the floor; D7; `sineFit4` on the record's first 2^20 samples), `MeasureOptions`,
  `measureSpectrumTone(facts, estimate, options)` (the window's responses, then `measureTone`). The FFT tool
  (`lib/fft/metrics/tone.ts`, `measure.ts`) and the plotter's `harmonics.ts` both call these (E44).
- [metrics.ts](../../lib/dsp/metrics.ts) (26.9, A2b-1): the tone metrics on plain arrays (notes-A2a §2–§5), for the FFT
  tool and, from A2b-2, the plotter. `FLOOR_REL`, `SNR_MAX_DB`, `REGION_BELOW_FLOOR`, `LEAKAGE_LIMITED_SHARE`, the bin
  labels `BIN_*`, `WindowResponse` and `windowResponse(w, frac, s1, s2, rect)` (W(j − frac) for every j from one FFT of
  the modulated window; the rectangular window at frac 0 needs none, and a cosine-sum window at frac 0 is written in closed form, P1b; the last two
  kept), `responseAt`, `RegionRule`
  (D8 extents by binary search on the outer envelope of |W|², at least the main lobe, at most N/64), `ToneMetricsInput`,
  `BinRegion`, `HarmonicMeasure`, `ToneMetrics`, `measureTone(input, toneResponse, dcResponse)`: DC (one image, P[0]·N·S2/S1²) and the
  tone (both images) by D8, tone 2 for two-tone records, H2…H from their folded centres (left out at DC, Nyquist, out of
  band, or when its main lobe meets an earlier component's; otherwise it takes its region's unclaimed and skirt bins), the
  floor (median ÷ c(ν), clamped at P_s·1e−30), D11's local floor (513 unclaimed bins, exact at the bins over half the
  threshold of a grid every 256, decided there by counting the window's bins under the threshold instead of selecting
  its median: `LocalFloor.exceeds`, P1b), harmonics under that local floor marked, spurs with their regions, noise with fill (D9),
  SNR, SINAD, THD, SFDR (or its bound), the leakage left in the unclaimed bins (complex two-image model with the fit's
  a, b on one DFT, a power sum for Welch) and its limit, and `measureAt(centre)` for IMD products and interleaving spurs.
  Test `metrics.test.ts`.
- [windows.ts](../../lib/dsp/windows.ts) (8.1): `WindowKind`, `WindowParams`, `DEFAULT_WINDOW_PARAMS`,
  `WINDOW_CATALOGUE`, `WINDOW_OPTIONS`, `besselI0` (power series, E9), `generateWindow(kind, n, params)` (scipy's
  periodic windows, Chebyshev as `chebwin(N + 1)` without its last point, E1; the last 8 kept by kind, parameter and
  length: never write into one); P1b: cosine sums by one cosine a sample, the Chebyshev recurrence and the symmetry,
  `cosineSumTerms(w)`, `paramOf(kind, params)`. Test `windows.test.ts` (stored scipy values, limits, Welch layout).
- [windowFacts.ts](../../lib/dsp/windowFacts.ts) (14.6, FW1, moved from lib/fft/dsp in A1a): `WindowFacts`,
  `FACTS_PROTO_MAX`, `RESPONSE_SPAN_BINS`, `RESPONSE_STEPS_PER_BIN`, `RESPONSE_FLOOR_DB`, `dtftMag`,
  `windowResponseDb`, `responseGrid`, `overlapCorrelation`, `factsPrototype`, `windowKey` (P1b: by the kind's own parameter only; 24 shapes kept), `computeWindowFacts`
  (grid of 1/32 bin so Kaiser's first null is found to β 30, E46), `fitToneBin(power, k0, proto, firstNullBins)`.
  Test `windowFacts.test.ts`.
- [limits.ts](../../lib/dsp/limits.ts) (1.7): `Limit`, `KAISER_BETA` (0–30), `CHEBYSHEV_DB` (20–180),
  `GAUSSIAN_SIGMA` (0.05–2), `TUKEY_ALPHA`, `CZT_POINTS` (64–8192), `WELCH_SEGMENTS` (1–128), `WELCH_OVERLAP`
  (0–0.9), `WELCH_MIN_SEGMENT`, `FFT_N` (16–2^20), `clampTo`: what the settings (lib/fft/state/settings.ts) and the
  engine both clamp with (E39).
- [welch.ts](../../lib/dsp/welch.ts) (1.9): `WelchLayout`, `welchLayout(nTotal, segments, overlap)` (smooth segment
  lengths, never Bluestein, E4; exactly the segments asked for, E5).

Imported by the FFT tool (lib/fft, components/Fft for `WINDOW_CATALOGUE`), the signal generator
(`lib/stimulus/generate.ts`, `fftReal`) and the plotter (A1b): `spectrogram.ts` and `harmonics.ts` (`realFft`,
windows, `WindowKind`, tone.ts), `xcorr.ts` (`fftSmoothSl`, `nextPow2`), `transfer.ts` (`fftInPlace`, the Hann
window); `fftSliced.ts` is gone. Since A2b-1 `harmonics.ts` measures with `estimate.ts` and `metrics.ts` (its peak
refiners and table are gone; the table step is split in three: tone and sine fit, measurement, table). Since A2b-2
`miniFft.ts` (the docked live spectrum) transforms with `realFft` on a kept plan; its symmetric Hann stays its own.

## lib/fft/ — the engine (framework-free)

- [types.ts](../../lib/fft/types.ts) (10.0): every shared type: `WindowKind` (13 windows + `auto`),
  `ResolvedWindowKind` (= lib/dsp's `WindowKind`), `WindowParams` and `WindowFacts` (re-exported from lib/dsp),
  `WindowMetrics` (without the dead `freqBins`/`freqDb`, E45), `EstimatorKind` (`dft` | `welch` | `czt`), `WindowFacts`,
  `WindowToneView`, `WindowSpanView`, `WelchSegmentsView`, `WindowView`, `SignalKind` (`single` | `diff` | `cm`),
  `SignalUnit`, `YAxisUnit` (`dBFS` | `dBV` | `dBm` | `asd` | `nsd`), `PlotTabId` (`spectrum`, `time`, `harmonics`,
  `window`, `intnoise`), `PlotThemeId` (`mpl-default`, `mpl-grid`, `mpl-dark`), `ColumnInfo`, `ParsedDataset`,
  `SignalDef`, `TimeGrid`, `ResampleReport`, `Conventions`, `Setup`, `ToneInfo`, `HarmonicInfo`, `SpurInfo`,
  `InterleaveSpur`, `ImToneInfo`, `BinSets`, `MetricGroup`, `MetricValue`, `CheckLevel`, `CheckResult`,
  `SpectrumView`, `SignalStats`, `AnalysisResult`. The plotter's `harmonics.ts` and `spectrogram.ts` take lib/dsp's
  `WindowKind` (A1b); `lib/plotter/types.ts` and `specConfig.ts` still import `ResolvedWindowKind` from here.
- [waits.ts](../../lib/fft/waits.ts) (0.7): `fftWaits`, the tool's own `WaitRegistry` (lib/waits/registry.ts; kinds
  `receive`, `analysis`, `read`).
- [fft.test.ts](../../lib/fft/fft.test.ts) (12.4): node:test suite over the engine (its FFT tests moved to
  `lib/dsp/fft.test.ts` in A1a), the plot and result exporters,
  the settings state and security boundaries (E40: it passes on wrong numbers; S1's harness is the reference).

### data/

- [data/open.ts](../../lib/fft/data/open.ts) (15.2, A3, D12): the one way in for files and pasted text, through the
  plotter's readers (`lib/waveforms/stream/index.ts` and `rsRtb.ts` loaded with `await import` on the first file):
  `OPEN_ACCEPT` (the picker's names), `ReadWatch` (`onBytes`, `signal`), `ReadFix` and `fixFor(ImportFixId)` (the
  readers' fixes as options), `OpenUnit` (a file and its `companion`), `pairFiles(files)` (RTB by `pairRtbFiles`,
  `.siqh`/`.siqd`, `.r3h`/`.r3a`, `.raw`/`.log`; BL225), `openUnit(unit, id, watch, fix, name)` (`streamWaveform` at
  f64 with `badLines: 'error'`; E22's sniff `looksSpacedDecimalComma` sets `delimiter: 'ws'` and `decimalComma`),
  `openFile`, `openText` (paste: the same readers on the text's bytes), `datasetFromWaveform(ds, id, name, notes)`
  (X first unless it is the sample index, never the default time when it is a frequency; a stepped record's first run;
  digital lines left out; `MAX_COLS`; each choice a `ReadNote`), `ReadProblem` and `readProblem(err, file)` (word key
  `fft.data.err.<key>`: `lineColumns`, `lineNumber` with line and column, `format.<problem>`, `pair`, `digital`,
  `limit`, `cancelled`, `other`; the fixes without `raw-samples`, which waits for X1's form).
- [data/signal.ts](../../lib/fft/data/signal.ts) (6.7, A3): `MAX_COLS` (512), `ColumnSpec`, `detectDifferentialPair`,
  `datasetFromColumns(id, name, format, specs, fs, notes)` (column statistics; the default time column: marked time,
  else named like time, else the first rising column; the pair by `pairByPolarity`; fs from the median step; the
  `cells` note for values that are not numbers, E23), `buildSignalSamples` (single, diff A − B, common mode with gain and
  offset).
- [data/open.test.ts](../../lib/fft/data/open.test.ts) (5 tests): text families (CSV names and units, E22, paste, one
  column), the line error and its fix, binary families (LTspice names, .npy, JSON, a VCD refused), pairing, resampling
  (anti-alias −60 dBc, the cap, the cache, C15).
- [data/receivePage.ts](../../lib/fft/data/receivePage.ts) (0.7, P2): what the page needs to receive a send itself,
  re-exported as one module FftTool loads with `await import` when a send is there.
- [data/handoff.ts](../../lib/fft/data/handoff.ts) (6.3): the receiving end of Send to FFT: `datasetFromHandoff(p,
  scans)` (one column per trace, named after the trace(s) and range; a pair opens as `diff` with A = P, B = N;
  dataset `handoff-<sendId>`, "(from Plotter)", no time column), `datasetBytes`, `keepReceived(list, add, replace,
  budget)` (adds, or replaces the newest received; the oldest go past the byte budget), `siText`, `ReceivedKind`
  (`none` | `decimated` | `resampled` | `resampledDecimated`), `HandoffNote`, `handoffNote(p)` (the `fft.received`
  note), `pause()`.
- [data/presets.ts](../../lib/fft/data/presets.ts) (11.0): the six built-in signals, seeded (Mulberry32):
  `BuiltinPresetId`, `BuiltinPresetMeta`, `BUILTIN_PRESETS` (coherent 12-bit ADC (diff), non-coherent audio, SPICE
  variable step, second-order ΔΣ, two-tone IMD3, 4-channel interleaved), `generateBuiltinPreset(id)`.
- [data/timegrid.ts](../../lib/fft/data/timegrid.ts) (14.2): `analyseTimeGrid(time)` (uniform, uniform with gaps,
  non-uniform, none), `timeGridOf` (kept per time array), `RESAMPLE_MAX_SAMPLES` (the byte budget over four columns),
  `ANTI_ALIAS_MAX_FACTOR` (64), `antiAliasFactor`, `resampleSignal(t, y, method, fs, max, dtMedian)` (linear or
  natural cubic spline with error bounds; A3, D14: on a grid coarser than the median step the interpolant on a grid
  `factor` times finer goes through `kaiserLowpass` of lib/waveforms/decimate.ts, passband to 0.8·fs/2, 66 dB from
  fs/2, in blocks of 4096 outputs; `wantedSamples` and `antiAlias` in the report), `uniformDataset(ds, timeCol, cols,
  method, fs)` (each column resampled once per dataset, time column, method and rate, kept in a WeakMap).

### dsp/

- [dsp/windowMetrics.ts](../../lib/fft/dsp/windowMetrics.ts) (2.5, A1a): `NOMINAL_MAIN_LOBE_HALF_WIDTH`,
  `computeWindowMetrics(kind, n, params, w)` → `WindowMetrics` (sums, CG, ENBW, the shape for the Window tab, and the
  highest sidelobe, scalloping loss and main-lobe half width from `lib/dsp/windowFacts.ts`, E2; the half-width rule is
  the tool's and stays until A2b). The plotter's `harmonics.ts` imports it (notes-A1a.md §5).
- [dsp/spectrum.ts](../../lib/fft/dsp/spectrum.ts) (10.9): `RawSpectrum`, `SPAN_MAX_POINTS` (1800, the time
  overlay), `SpanExtremes`, `computeWindowedSpectrum`, `computeWelchSpectrum` (segments from `lib/dsp/welch.ts`, one
  real-FFT plan for all of them), `UnitSeries`, `unitSeries(power, df, pfs, rRef, gainSq, toneDb)` (dBFS, dBV, dBm
  on the amplitude scale P·ENBW, ASD and NSD noise-calibrated; also the CZT's, A2b-2), `buildSpectrumView` (those
  arrays, `enbwBins`, `toneDb`, the noise-scale floors, E33; D6/E6). P1a: `computeWelchSpectrumSteps` (yields per segment), `DERIVED_SPECTRUM_ARRAYS`, `SpectrumWire`, `unitLevel`, `spectrumFromWire` (freqs, every unit and the cumulative noise made from the power when first read), `spectrumWire`, `plotLevel` (the plotted level per bin for the worker's series and the page's markers, P1b); `buildSpectrumView` now computes only the floors' scalars (E33).
- [dsp/coherent.ts](../../lib/fft/dsp/coherent.ts) (20.3, BL227): the tone fit and coherent setups: `ToneFitReason`,
  `ToneFit`, `ToneFitFailure`, `ToneFitOptions`, `fitToneFrequency` (every rising and falling crossing),
  `CoherentSetup`, `CoherentSetupOptions` (`bits`: E18), `CoherentOptions`, `CoherentTarget`, `toneLeakageDbc(delta)`,
  `coherentTargetDbc(bits)`, `coherentTolForBits(bits)` (notes-A2a §3), `isPrime`, `coherentSetupFor`, `stepCoherent`,
  `nearestCoherent`, `coherentCandidates`. Test `coherent.test.ts`.
- [dsp/coherentRecord.ts](../../lib/fft/dsp/coherentRecord.ts) (2.0): `RecordToneFit`, `fitRecordTone(dataset,
  signal, setup)` (the fit over the record from Start; in the worker past 131 072 samples).
- [dsp/progress.ts](../../lib/fft/dsp/progress.ts) (3.5, O3c): the analysis's share sink: `AnalysisCount`,
  `AnalysisSink`, `setAnalysisSink`, `analysisCounted`, `analysisPhase(from, to)`, `reportAnalysis`,
  `countStages(of, points)`, `stageDone(points)` (set as lib/dsp/fft.ts' stage hook when loaded; the shapes are
  `realFftShape` and `cztShape` there). Test `progress.test.ts`. P1a: `drain(gen)`, `AnalysisState`, `analysisState`, `restoreAnalysisState` (a sliced job's own phase, put back for each slice).

### metrics/

`runAnalysis` split by stage in A2b-1 (E43; architecture.md §8, kept in `metrics/` so the importers stay):

- [metrics/analyze.ts](../../lib/fft/metrics/analyze.ts) (12.9): `formatSi`, `MAX_FFT_N` (re-exports),
  `DEFAULT_CONVENTIONS` (noise fill on, D9), `createDefaultSetup`, `AnalysisInput`, `runAnalysis(input)` (the stages
  below in order, entering analysisPlan.ts' phases; the result adds `conditions`, `sineFit`, `leakage`, `noise`, and its
  `setup.windowParams` are the ones used, Auto's Kaiser β included; `timeGrid` and `resampled` given when the record is
  resampled already), `analyzeDataset(dataset, signal, setup)` (a non-uniform time column through `uniformDataset`:
  resampled once per dataset and rate, D14). P1a: `runAnalysisSteps(input, cache)` and `analyzeDatasetSteps(ds, signal, setup, cache, grid?)` in slices, the plan told which phases the record's cache holds; `runAnalysis` and `analyzeDataset` drain them; the time grid of a time column is the cached one, and the active signal is kept per record.
- [metrics/record.ts](../../lib/fft/metrics/record.ts) (7.0): `MAX_FFT_N`, `PreparedRecord`, `resampleTarget`,
  `prepareRecord` (time grid, resampling unless `resampled` is given, slice, clean copy, statistics, clipping), `plannedLength`, `buildTimePlotData`. P1a: `RECORD_SLICE` (2^18), `prepareRecordSteps` (statistics in one pass, a copy only when there are non-finite samples (E36), the clipping pass, both sliced; kept per slice and full scale), `statsKey`, `plotKey`, `sliceOf`, `TimePlotData`, `buildTimePlotSteps` (the envelope kept per record).
- [metrics/spectrumStage.ts](../../lib/fft/metrics/spectrumStage.ts) (4.6): `SpectrumStage`, `spectrumStage` (Auto: the
  first pass with Kaiser β 30, then rectangular or the Kaiser β of D8, the first pass kept at β 30; a typed window:
  one spectrum), `cztStage`. P1a: `spectrumKey` (record slice, fs, estimator settings, window and its parameters: E48), `spectrumCounter` (transforms made, for the tests), `SpectrumContext`, `spectrumStageSteps` (each pass from the cache when its key is held; the tone estimate as its own phase).
- [metrics/tone.ts](../../lib/fft/metrics/tone.ts) (4.2): `ToneEstimate` (lib/dsp's with `f0Hz`), `transformLength`,
  `spectrumDof`, `bandBins`, `spectrumFacts`, `estimateTone` (lib/dsp/estimate.ts on the first pass, the typed f0 as
  a start bin), `autoWindow` (D8, with its `WindowReason`).
- [metrics/measure.ts](../../lib/fft/metrics/measure.ts) (7.3): `Measured`, `fullScalePower`, `toneInfo`,
  `measureSpectrum` (lib/dsp/metrics.ts on the analysed spectrum → ToneInfo, HarmonicInfo with `counted`, `underNoise`,
  `leftOut`, `bins`, SpurInfo with `bins`, `peakBinDbc`, BinSets, the noise mask, LeakageLimit, NoiseAccount).
- [metrics/twoTone.ts](../../lib/fft/metrics/twoTone.ts) (4.5): `twoToneStage` (second tone, IMD2, IMD3, OIP3, IIP3 by
  region power), `interleaveStage` (offset and gain/timing spurs by region power, notes-A2a §8).
- [metrics/report.ts](../../lib/fft/metrics/report.ts) (6.4): `formatSi`, `ChecksInput`, `buildDiagnosticsChecks`
  (C1–C12, C14 resampled record cut, C15 anti-alias filter; C1 by D7, info unless C10 fires; C10 is "leakage-limited" with `limitDb`; each check with `name` and, where a
  setting fixes it, an `action` id: `CheckAction` in types.ts).
- [metrics/metricsList.ts](../../lib/fft/metrics/metricsList.ts) (14.7): `MetricsListInput`, `buildMetricsList` (the
  grouped figures of merit; SNR "> 250 (no noise in the record)", SFDR "> X (no spur above the noise)", HD "≤" under the
  noise or the reason it is left out, THD "includes noise").
- [metrics/analysisPlan.ts](../../lib/fft/metrics/analysisPlan.ts) (4.2, O3c): `AnalysisPhaseName`,
  `AnalysisPlanInput`, `PlannedPhase`, `analysisPlan(p)` (each phase's share by a measured cost model),
  `enterPhase(plan, name)`. P1a (E49): phases `resample`, `stats`, `probe`, `tone`, `spectrum`, `metrics`, `czt`, `timeplot`, with costs measured per stage (notes-P1a.md §3; Auto's second pass at half cost; cached phases free), `analysisCostNs` (the client's page-or-worker rule, E35), `phaseProbe` (the harness's per-stage timing).
- [metrics/stageCache.ts](../../lib/fft/metrics/stageCache.ts) (P1a, E48): `StageCache`, `ByteLru` (bounded by bytes, least recently used out, `dropPrefix`), `scopedCache(cache, prefix)` (one record's keys).
- [metrics/windowView.ts](../../lib/fft/metrics/windowView.ts) (8.5, FW1): `WELCH_SHAPE_POINTS`, `WindowViewInput`,
  `buildToneView`, `toneViewAt`, `buildSpanView`, `buildWelchView`, `buildWindowView` → `AnalysisResult.windowView`
  (figures, ±16-bin response, tone-bin markers, the FFT span's x·w, Welch segments), called at the end of
  `runAnalysis`. Test `windowView.test.ts`.

### plot/ (replaced by the plotter's renderer in U2a and E1, D15)

- [plot/engine.ts](../../lib/fft/plot/engine.ts) (37.1 after P1b, under 40; split in U2; `SpectrumPlotOptions.scale` and `.words`, A2b-2): the tool's own Matplotlib-look renderer:
  `PlotTheme`, `TAB10`, `PLOT_THEMES` (three, independent of the site theme: P11), `PlotSeries`, `PlotMarker`,
  `PlotHLine`, `PlotSpan`, `PlotSpec`, `AxisTick`, `PlotRect`, `PlotLayout`, `SpectrumPlotOptions`, `maxNTicks`,
  `logTicks`, `formatTickLabel`, `decimateSeriesMinMax`, `buildPlotSpec(result, options)` (every tab's spec),
  `layoutPlot`, `HoverReadout`, `renderPlotToCanvas` (with `drawCanvasTitle`: a title wider than a phone's canvas
  moves to the centre, shrinks to 11 or 10 px and wraps), `snapHoverPoint`. E28, E31, P12. P1b: `SpectrumPlotOptions.reduced` (the spectrum and the Compare entries from reduced
  series; markers and Window at f₀ read their bins' power through `plotLevel`), `PlotSpec.hoverPeaks` (the hover takes
  the highest bin of the pointer's pixel column).
- [plot/spectrumY.ts](../../lib/fft/plot/spectrumY.ts) (3.8, A2b-2): `AxisWords`, `SpectrumY`, `windowName`,
  `spectrumYMeta` (P1b: the label and unit alone), `spectrumY(result, yUnit, scale, words)`: the spectrum tab's series (DFT, Welch or the CZT's) on the amplitude or
  noise scale and its axis label from the `fft.plot.y*` keys (notes-A2a §6; English without a translator). Test
  `spectrumY.test.ts` (scales, words, the scale's sanitising, CZT units, points and the fs/2 cut).
- [plot/windowSpecs.ts](../../lib/fft/plot/windowSpecs.ts) (14.9, FW1): `WindowCompare`, `WELCH_MAX_DRAWN`,
  `SHAPE_DOTS_MAX_N`, `mixColor`, `compareWindowData`, `buildWindowShapeSpec`, `buildWindowResponseSpec`,
  `buildWindowedTimeSpec`, `windowAtF0Series` (the options `windowView`, `windowCompare`, `windowed`, `windowAtF0` of
  `buildPlotSpec`).
- [plot/exporters.ts](../../lib/fft/plot/exporters.ts) (26.5): `escapeXml`, `escapeLatex`, `sanitizeCsvCell`,
  `pyStringLiteral`, `exportPlotSvg`, `exportPlotPng` (HiDPI canvas), `parsePlotColor`, `exportPlotPdf(spec)`
  (`@cantoo/pdf-lib` on use, standard fonts), `exportPlotTikz`, `exportPlotMatplotlibZip` (fflate). E29–E32.

### export/, state/, worker/

- [export/results.ts](../../lib/fft/export/results.ts) (8.1): `exportResultsCsv`, `exportResultsJson`,
  `exportResultsLatex` (booktabs), `exportResultsMarkdown`, `exportBatchCompareCsv`, `exportBatchCompareLatex`; every
  one carries the conventions and the fired checks. Names reach each format through the plotter's escapes (E47, A4b):
  CSV cells through `csvCell` (the CSV starts with Record rows for the dataset and signal), LaTeX names through
  `texText`, Markdown through `mdText(value)` (`xmlText`, `\|`, line breaks as spaces).
- [state/settings.ts](../../lib/fft/state/settings.ts) (18.5): `PRESET_STORAGE_KEY` (`fft:presets`),
  `MAX_HASH_BYTES` (4096), `ShareableSettings` (`v`, setup, Y unit, `scale`, X scale, plot theme), `SavedUserPreset`
  (`dropped`: the fields E38's checks reset), `parseSiNumber(text)` (D19: "50M", "50e6", "1.25 GS/s", "0,5"),
  `sanitizePreset(raw)` (E38: the link's checks, only the preset's own fields kept; tests in settings.test.ts),
  `DEFAULT_SPECTRUM_SCALE` ('tone'), `sanitizeSpectrumScale(raw)` (links and presets; A2b-2),
  `sanitizeSetup(raw, base)`, `encodeSettingsHash`, `decodeSettingsHash`, `parseSimSetupQuery`, `buildSimSetupHref`
  (the `/simsetup/main` bridge), `loadSavedPresets` (every entry through `sanitizePreset`), `saveUserPreset`,
  `deleteUserPreset`. P25, P27.
- [worker/protocol.ts](../../lib/fft/worker/protocol.ts) (P1a, D13, architecture.md §4): `PROTOCOL_LIMITS`, `SeriesView`,
  `Request` (`open`, `drop`, `receive`, `analyse`, `fit`, `cancel`, `series`, `query`, `bandPower`), `Reply`
  (`progress`, `result`, `fitted`, `cancelled`, `error` with `bad`/`notHeld`/`failed`, `series`, `query`, `bandPower`,
  `handoff`), `AnalysisResultWire` (the spectrum as `SpectrumWire`: one power array and the noise mask), `SeriesData`,
  `QueryData`, `BandPowerData`, `checkDataset`, `checkSignal`, `checkRequest(raw)` (types, sizes, ids; a setup through
  `sanitizeSetup`; anything else refused), `refusedIds`. Tests in `core.test.ts`. P1b: `PlotHint` (an `analyse` may carry
  the plot it is shown in; the `result` reply then carries that series with its key), `SeriesData` with `fpk` (each
  column's peak frequency) and `vmin`/`vmax` (the Y range from bin 1), `read`/`cancelRead` (a `File` and its companion
  read in the worker; fix fields checked) and `ReadReply` (progress, done with the columns when under 4 MB, failed with
  the `ReadProblem`).
- [worker/core.ts](../../lib/fft/worker/core.ts) (P1a): `NOT_HELD`, `STAGE_CACHE_BYTES` (24 MB), `SLICE_MS` (8),
  `FftCore` (`hold(key, ds, compact)`: each dataset once, an evenly spaced time column kept as t0 and dt;
  `analyse(key, panel, signal, setup)` a step generator over `analyzeDatasetSteps` with the record's scoped
  `ByteLru`, the result kept per panel; `fit`; `series` (peak-preserving per pixel column, linear or log, cached per
  view), `query` (the exact bin and the peak of its column), `bandPower`), `resultWire(r)` (the power copied and
  transferred with the mask, E33), `Job`, `messageTurn()` (a message-channel yield), `JobQueue` (one job at a time in
  8 ms slices; a newer job of the panel or `cancel(id)` stops a job at its next slice, E34; each job's progress state
  kept with it). Used by the worker and by the page's own core in client.ts. P1b: `seriesKey`, `seriesView(result, log)`
  (the whole spectrum's view as the plot first shows it), `seriesOf(result, unit, scale, view, columns)` (the reduction,
  pure: the core's `series` caches it, the page runs it for results the worker does not hold).
- [worker/client.ts](../../lib/fft/worker/client.ts) (P1a): `AnalysisProgress`, `PAGE_NS` (6 ms of modelled work),
  `TRANSFER_BYTES` (4 MB), `AnalysisCancelled`, `WorkerLost`, `HandoffReceiver` (`done(p, ds, key)` with the metadata
  only; `lost`), `runAnalysisAsync(ds, signal, setup, onProgress, panel = 'main')` (the page when the cost model says
  under `PAGE_NS` and the page has the data, E35; else the worker, the dataset posted once: moved when large, D13),
  `cancelAnalysis`, `fitToneAsync`, `seriesAsync`, `queryAsync`, `bandPowerAsync`, `listenInWorker`, `adoptDataset`,
  `dropDataset`, `onWorkerLost` (E37: jobs whose data the page has rerun there, the others end with `WorkerLost`),
  `heldOnlyByWorker`, `terminateFftWorker`. Marks `fft-cancel-asked` / `fft-cancel-done` for B-CANCEL. P1b:
  `runAnalysisAsync(…, panel, plot?, preferWorker?)`, each panel's latest result, `seriesNow(panel, result, unit, scale,
  log, columns)` (the series at hand, or null when the worker must be asked) and `seriesFor` (asks it),
  `readFileAsync(unit, id, watch, fix)` (the file read in the worker; read again on the page when it stops) and
  `ReadFailed` (its `problem`).
- [worker/dspWorker.ts](../../lib/fft/worker/dspWorker.ts) (P1a): the module worker: every message through
  `checkRequest`, `FftCore` and a `JobQueue`, progress every 40 ms, results with their power transferred, plotter sends
  held in the core under negative keys with only their metadata posted (`handoff` `done` with `meta`). P1b: files read
  with lib/fft/data/open.ts and held under the page's key; the plot hint's series posted with the result; after the first
  result the fixed windows' shape figures are worked out while idle (one a task).

## components/Fft/ — the page (React)

- [FftTool.tsx](../../components/Fft/FftTool.tsx) (37.7 after P2): the tool's state and layout: `FftWorkspaceId`
  (`analyzer` | `compare` | `examples` | `theory`), `FftToolProps`, default `FftTool({ workspace,
  onWorkspaceChange, wideView, references })`. Holds datasets, active id, signal, setup, plot toggles (`plotTheme`,
  Y unit, `scale` (D6; in the link and saved setups), X scale, markers, floors, `windowView`, `windowCompare`, `windowed`, `windowAtF0`), the result (null until the
  example's first analysis, run once in the worker: P31; `fft-first` holds the place), the analysis effect through
  `runAnalysisAsync` with the plot hint (`plotRef`, `plotColsRef`), the worker-lost notice (`fft-worker-lost`, "Open
  again…" `fft-open-again`; the lost datasets taken off the list, P2: also when the worker stops while idle), `activateDataset`
  through `carrySetup` (D18: the fields the visitor chose, `ownedRef`, are kept; fs and N follow the data as
  `followed` chips with `restoreOwn`; `changeSetup` marks the Setup panel's changes), a loaded saved setup's
  `presetNote` (E38), file reading (`readUnits`: `pairFiles`, then `readFileAsync` per read, in the worker (P1b), with `fftWaits`; a failed
  read keeps a `retry` with the fix; paste through `openText`), the plotter handoff (URL id from IndexedDB, then the
  channel; `listenInWorker`, `adoptDataset`, the `received` banner; P2: the page's own receiving, `loadReceive()` of
  lib/fft/data/receivePage.ts, loads only when a send is there or without a worker), Compare's analyses as panels `compare:<id>`
  (`comparePanel`) through the client, presets and the settings link. The shell `data-testid="fft-shell"` carries `data-active`, `data-n`,
  `data-df`, `data-ms`, `data-estimator`, `data-window`, `data-analysing`, `data-kind`, `data-cm`, `data-received`,
  `data-sends` for the harnesses (the plotter's sendfft and realfiles areas read them: keep or update together).
- [SetupPanel.tsx](../../components/Fft/SetupPanel.tsx) (26.4): fs, N, Start, snap to integer cycles, "Coherent
  setup…", estimator, window and its parameter, full scale, band, interleaving, two-tone, resampling, conventions, the
  `/simsetup/main` link: `FollowedValue`, `SetupPanelProps` (`followed`, `onUseOwn`, `presetNote`), default
  `SetupPanel`. Every number field is a `NumField` (D19: a draft committed on Enter, Tab, blur or − + and the arrow
  keys; `parseSiNumber`; a bad value's message with its limit, the last good value kept; E39's cut notes under N,
  Welch segments, band and CZT f1/f2; `beside` puts "Coherent setup…" beside N, P42), the fs and N chips (`fft-chip-fs`, `fft-chip-n`) and the preset note
  (`fft-preset-note`).
- [DataPanel.tsx](../../components/Fft/DataPanel.tsx) (14.5): drop zone (formats line `fft.data.formats`), file picker
  (`multiple`, `OPEN_ACCEPT`, `data-testid="fft-file-input"`), paste, starter waveforms, the loaded datasets with the
  active one's read notes (`fft-read-note`), each failed read (`fft-read-error` with `data-key`, `data-line`,
  `data-column`, the fixes as `button[data-fix]`; A3, P23), signal mode, columns, gain and offset: `ReadProblemView`,
  `DataPanelProps`, default `DataPanel`.
- [PlotStage.tsx](../../components/Fft/PlotStage.tsx) (19.1): the KPI strip (the f₀ sub-line wraps and carries its full text: P16), the plot tabs, the toolbar (Y unit, the
  scale switch "Tone level / Power per bin" beside it, hidden for ASD and NSD (D6, `fft-scale`; the axis words through
  `t`), X scale, theme, markers, floors; FW2: Window tab's Shape | Response and "Compare with", the Time tab's "Windowed", the
  Spectrum tab's "Window at f₀", hidden for CZT), the canvas (`buildPlotSpec` → `renderPlotToCanvas`, height
  `max(320, min(540, w·0.62))`: P10; P1b: the spectrum from the worker's reduced series through `seriesNow`/`seriesFor`, the
  last picture kept while a new one is asked for, `columnsRef` telling FftTool its width), the hover readout (React state per move: P14; on the spectrum the peak bin of the
  pointer's pixel column), the figure export row (every bin, built when a figure is saved; P2: `loadExporters()` loads
  lib/fft/plot/exporters.ts and fflate at the first save; the Window tab's `WindowFigures` through ./lazy.tsx):
  `WindowViewId`, `PlotStageProps`, default `PlotStage`. Test ids `fft-plot` (`data-tab`, `data-view`, `data-series`,
  `data-markers`, `data-xlim`, `data-title`) and `fft-readout`.
- [ResultsAndChecks.tsx](../../components/Fft/ResultsAndChecks.tsx) (13.2): diagnostics C1–C12, the grouped figures
  of merit with KaTeX info dialogs (`MetricInfoDialog`, through `useDialogFocus`: P39), stacked rows below 600 px
  (`.metricTable`, P35), harmonics and top spurs tables, result exports (P2: `loadResults()` loads
  lib/fft/export/results.ts at the first save; the dialog's formula through ./lazy.tsx's `KatexSpan`), settings link, saved presets:
  `ResultsAndChecksProps`, default `ResultsAndChecks`.
- [CoherentSetup.tsx](../../components/Fft/CoherentSetup.tsx) (21.5, BL227): the "Coherent setup…" panel (opened
  beside N and from the coherence badge; locks M, N, bin width or span with ◀ ▶, prime M only, largest N, live
  preview, Cancel restores; the search gets `setup.bits`, E18): `CoherentLock`, `CoherentSetupProps`, `parseSi(text)`, default `CoherentSetup`. Test ids
  `fft-coherent`, `fft-coh-*`.
- [useDialogFocus.ts](../../components/Fft/useDialogFocus.ts) (2.4, A4b): the modal dialogs' focus (P39): the dialog
  takes the focus on mount, Tab and Shift+Tab wrap inside it, Escape calls `onClose`, and the focus goes back to what
  had it on unmount: `useDialogFocus(onClose, focusable?)` → `{ ref, onKeyDown }`, `DIALOG_FOCUSABLE`, `DialogFocus`.
  Used by `CoherentSetup` and the metric info dialog.
- [CompareWorkspace.tsx](../../components/Fft/CompareWorkspace.tsx) (7.1): overlaid spectra (P1b: each from its panel's
  reduced series, `panels`), the side-by-side table,
  batch export, "+ preset" chips: `CompareWorkspaceProps`, default `CompareWorkspace`.
- [TheoryWorkspace.tsx](../../components/Fft/TheoryWorkspace.tsx) (6.5): the theory and references (KaTeX MathML,
  IEEE `Bibliography`): `TheoryWorkspaceProps`, default `TheoryWorkspace`; section 3 points to the Window tab.
- [WindowFigures.tsx](../../components/Fft/WindowFigures.tsx) (4.9, FW2): the figure strip under the Window tab (10
  tiles, 11 with Welch's overlap, each with a tooltip), the window-and-length line, the Harris (1978) reference:
  `WindowFiguresProps`, `windowName(kind)`, default `WindowFigures`.
- [lazy.tsx](../../components/Fft/lazy.tsx) (3.3, P2): `next/dynamic` parts loaded on first use: Compare, Theory,
  Coherent setup, Window figures, `ExamplesGallery`, `KatexSpan`; `FftLazyLoading` after 150 ms (`fft-lazy-loading`).
- [FftWait.tsx](../../components/Fft/FftWait.tsx) (6.6, O3c): `useFftWaits`, `bytesText`, `countText`,
  `fftWaitText`, `fftCountText`, `fftLeftText` (lib/waits/timeLeft.ts), `useWaitNow`, `FftWaitBar` (the floating
  pill `fft-wait` with `data-kind`, `data-shown`, `data-progress`, `data-left`, `data-count-text`, × `fft-wait-cancel`).

## Styles and words

- [styles/Fft.module.css](../../styles/Fft.module.css) (16.9): the page, panels, KPI tiles, tabs, buttons, `.wait*`,
  `.lazy*` (P2).
- [styles/FftCoherent.module.css](../../styles/FftCoherent.module.css) (5.0): the Coherent setup panel.
- [styles/FftWindow.module.css](../../styles/FftWindow.module.css) (1.2): the window strip, on the KPI tiles.
- [lib/ui/i18n/fft.ts](../../lib/ui/i18n/fft.ts) (15.9): `en`, 456 keys `fft.*` (page, workspaces, panels, plot,
  results, checks, received, `fft.coh.*`, `fft.win.*`, theory). New words go into new part files; split in U6.
- [lib/ui/i18n/fftWaits.ts](../../lib/ui/i18n/fftWaits.ts) (1.7): `en` with `fft.wait.*`.
- [lib/ui/i18n/fftData.ts](../../lib/ui/i18n/fftData.ts) (5.2, A3): `en` with `fft.data.*`, `fft.checks.C14`, `C15`.
- P2: each one's `nb` is in its `*Nb.ts` twin; [lib/ui/i18nRegister/fft.ts](../../lib/ui/i18nRegister/fft.ts) (1.0)
  registers the English and loads the twins with `registerI18nNbLoader` when Norwegian is chosen (the plotter's P5).

## lib/waveforms/ — the FFT side of Send to FFT (shared with the plotter)

A change here runs the plotter's checks too. The plotter's side (sendFft.ts, exportJobs.ts, handoffRelay.ts,
decimate.ts, fftSender wiring) is in [../plotter/modules-handoff.md](../plotter/modules-handoff.md).

- [handoff.ts](../../lib/waveforms/handoff.ts) (18.1): the payload (version 3, `HANDOFF_VERSION`;
  `MAX_HANDOFF_COLUMNS`, `MAX_HANDOFF_SAMPLES` = 201 326 592, `MIN_HANDOFF_SAMPLES`, `secondsPerXUnit`; types
  `FftHandoffPayload`, `FftHandoffBuild`, `FftHandoffResult`, `HandoffReduction`, `HandoffSamples`),
  `HandoffColumn`, `HandoffSource`, `resampledCount`, `ColumnLayout`, `HandoffLayout`, `handoffLayout`,
  `fftHandoffSteps(src, report)` (sliced copy, resample, decimate), `buildFftHandoff`.
- [fftChannel.ts](../../lib/waveforms/fftChannel.ts) (24.0): `FFT_CHANNEL` (`ys-fft-handoff`), `dataChannel`,
  `postData`, `FFT_TARGET` (`ys-fft`), `fftUrl(id)`, `PING_MS`, `ACK_MS`, `ACK_BYTES_PER_MS`, `PENDING_MS`,
  `TAKEN_MS`, `HandoffRange`, `HandoffInfo`, `WirePayload`, `CheckedHandoff`, `ChannelMsg`, `checkHandoffPayload`
  (hostile payloads refused), `SCAN_SLICE`, `scanHandoffSteps`, `ColumnScan`, `scanColumnsSteps`,
  `checkHandoffFull`, `checkChannelMsg`, `newId`, `ChannelLike`, `ChannelCtor`, `SendOutcome`, `Carrier`,
  `SenderEnv`, `FftSender` (the plotter's half), `ReceiverEnv`, `ackTaken(id)`, `listenFftHandoff(onPayload, { hello,
  seen })` (the FFT tool's half).
- [handoffStore.ts](../../lib/waveforms/handoffStore.ts) (3.6): IndexedDB `ys_fft_handoff_v1` (store `sends`, index
  `until`), `HANDOFF_TTL_MS` (60 s), `putHandoff`, `takeHandoff` (read and delete in one transaction).
- [diffPair.ts](../../lib/waveforms/diffPair.ts) (2.4): `polarityOf(name)`, `pairByPolarity`, `guessDiffPair` (P/N
  by name; the FFT tool's `detectDifferentialPair` and the send's pair guess).
- Tests: `handoffMulti.test.ts` (hostile multi-column payloads, the common grid, the pair guess, the FFT dataset and
  `keepReceived`), `fftChannel.test.ts`, `handoffProgress.test.ts`, `decimate.test.ts`.

## Checks today (in the plotter's harness, `scripts/harness/plotter/`)

The FFT tool's own harness, `scripts/harness/fft/` (S1a: `npm run check`, the A-table), is mapped in
[modules-harness.md](modules-harness.md). The browser scripts below move or are mirrored there in S1b.

S0's decision for each (notes-S0.md §8): **move** = S1 makes it an area of `scripts/harness/fft/` and removes it
here; **stay** = the plotter's side of Send to FFT; **mirror** = stays, and the FFT harness gets its own area for the
FFT side.

- `ui-fft.mjs` (area `precision`): the plotter's precision setting and Send to FFT opening `/fft/main`. **Stay.**
- `ui-fftwindow.mjs` (standalone, FW2): the window view on a generated `.npy`. **Moved** in S1b (`scripts/harness/fft/ui-window.mjs`, area `window`).
- `ui-fftcoherent.mjs` (standalone, BL227): the Coherent setup panel on a generated square wave. **Moved** in S1b
  (`scripts/harness/fft/ui-coherent.mjs`, area `coherent`).
- `ui-sendfft.mjs`, `ui-sendfft-pair.mjs` (areas `sendfft`, `sendfftnb`): Quick and Advanced sends, pairs.
  **Stay; mirror** the receiving end (FFT area `receive`).
- `ui-waits3.mjs` (areas `waits3`, `waits3nb`): the send's waits (stay) and the FFT tool's own read and Welch waits
  (that part **moved** in S1b to `scripts/harness/fft/ui-waits.mjs`, area `waits`).
- `ui-realfiles.mjs`: the owner's C3/C4 pair opened in the FFT tool (`fftPair`). **Stay; mirror** (FFT area
  `realfiles`, D31).
