# FFT tool: module map

One line per file with what it does and its main exports, as of `6825b02` (S0, 2026-12-07; sizes in kB of source).
Read the part you need here rather than the code; open a file only at the ranges you need (CLAUDE.md: no file over
40 kB is read whole). Every step updates this map for the files it adds, splits or removes. Findings are in
[findings.md](findings.md) (E…) and [findings-page.md](findings-page.md) (P…); the target layout is in
[architecture.md](architecture.md). Until S1 makes `scripts/harness/fft/`, the FFT's browser checks live in the
plotter's harness (last section).

## Page and route

- [pages/fft/main.tsx](../../pages/fft/main.tsx) (1.9): the route `/fft/main`; `getStaticProps` loads the references
  (`loadReferences`, `references.bib`), the page renders `PageHead` and `FftTool` with `references` for the Theory
  workspace and the window strip, on `.studioRoot` (`styles/StudioTokens.module.css`, U1c-1); the site's ToolHeader is
  gone, FftShell's title bar holds the workspace tabs.

## lib/dsp/ — the shared DSP core

In [modules-dsp.md](modules-dsp.md) (fft, windows, spectrum, limits and their tests).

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
- [cursors.ts](../../lib/fft/cursors.ts) (10.0, U3a, [notes-U3a.md](notes-U3a.md)): `CursorSource`, `binRangePower` (the one
  band-power sum, also the worker's `bandPower`), `CursorPoint`, `BandNoise`, `CursorBand`, `CursorData`,
  `cursorPoint` (f, level by `plotLevel`, ASD and NSD by `unitLevel`), `bandNoise` (P_n's own count over the cursors'
  range within the analysis band: noise and spur bins, claimed bins filled at `fillDensity` or left out, the floor
  clamp; rms, mean density, SNR), `measureCursors`, `peaksOf` (cached per power array: claimed runs give their top,
  other bins local maxima, all above `spurFactor·perBin`), `PeakDirection`, `findPeak` (top in a range, next lower,
  next higher).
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
  re-exported as one module the page (`components/Fft/useFftReceive.ts` since U1c-2c) loads with `await import` when a send is there.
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

### plot/ (on the plotter's renderer and exporters since U2a, D15)

U2a-1 added the seam in `lib/plotter/` ([notes-U2a-1.md](notes-U2a-1.md)): log X columns (`data/draw.ts`
`DrawWindow.logX`, used by the scene for `xScale: 'log'`), `figureDefaults.ts` `createBaseFigure`, and
`exportPresets.ts` `loadSetup(key)`/`saveSetup(s, key)` for the FFT's own `ys.fft.exportSetup.v1`.

U2a-3b removed the old engine (`engine.ts`, `windowSpecs.ts`, `exporters.ts`' figure writers) and its check
`figureParity.ts` ([notes-U2a-3b.md](notes-U2a-3b.md)).

- [plot/spectrumY.ts](../../lib/fft/plot/spectrumY.ts) (3.8, A2b-2): `AxisWords`, `SpectrumY`, `windowName`,
  `spectrumYMeta` (P1b: the label and unit alone), `spectrumY(result, yUnit, scale, words)`: the spectrum tab's series (DFT, Welch or the CZT's) on the amplitude or
  noise scale and its axis label from the `fft.plot.y*` keys (notes-A2a §6; English without a translator). Test
  `spectrumY.test.ts` (scales, words, the scale's sanitising, CZT units, points and the fs/2 cut).
- [plot/figure.ts](../../lib/fft/plot/figure.ts) (16.7, U2a-2, [notes-U2a-2.md](notes-U2a-2.md)): the FFT figure builder,
  `buildFftFigure(result, view, words, { measure, plot })` → `{ figure: FigureConfig, traces: ResolvedTrace[], cursors }`
  for every tab (Spectrum with Compare, floors as refLines, band and DC spans, f0/harmonic/spur markers with placed
  labels, Window at f0, log X; Time plain and windowed; Harmonics as stems; Window Shape and Response; Integrated noise
  on the right axis over the density), `shownSpectrum` (D13: the unit's array once per spectrum, unit and scale, a
  WeakMap; bit for bit `spectrumY`'s), re-exports `FftView`, `FigureWords`, `englishWords`, `fixedMeasure`. Parts:
  [plot/figureParts.ts](../../lib/fft/plot/figureParts.ts) (7.6: `FftView`, `FigureOptions`, `FigureWords` over
  `lib/ui/i18n/fft.ts` and `fftFigure.ts`, `FigurePart`, colour slots `SLOT`/`ROLE`/`COMPARE_COLOURS`, `figureTrace`,
  `pin`, `hLine`, `vSpan`, `float64Of`, `finiteRange`), [plot/figureWindow.ts](../../lib/fft/plot/figureWindow.ts)
  (15.0: `compareWindowData`, `windowShapePart`, `windowResponsePart`, `windowedTimePart`, `windowAtF0Trace`),
  [plot/figureLabels.ts](../../lib/fft/plot/figureLabels.ts) (5.9: `placeMarkerLabels`, P12: callouts without
  overlap or clipping, clear of the floors' labels, the legend and the curve where they can; hidden when no place is
  free), [plot/figureCheck.ts](../../lib/fft/plot/figureCheck.ts) (U2a-3b: `figureSummary(built)` (axes, each
  series' length, ends, sums and range, markers, floors, spans, legend) and `compareSummary(built, want)` per aspect
  within 1e-9 relative, against fixed values taken at 36a450f where the builder matched the old engine:
  `plot/figure.golden.json` for `figure.test.ts` (25 views; `FFT_FIG_GOLDEN=write` writes it), the harness's
  `fixtures/fig-golden.json` for group `fig`). Test `figure.test.ts`; harness group `fig`. U2a-3b: the spectrum's dB
  traces carry their unit (dBFS, dBV, dBm, dBFS/Hz), read without a prefix by the plotter's `formatEng`.
  `figureParts.ts` also has `plotStyle(id)` (U2a-3a: the toolbar's style as the plotter's theme, 'auto' the site's).
- [plot/view.ts](../../lib/fft/plot/view.ts) (13.0, U2b-1, [notes-U2b-1.md](notes-U2b-1.md)): the plot's view model,
  framework-free (only `ViewLimits` from state/doc.ts; meant to move into `lib/plotter/` when the INL & DNL analyser's
  same interactions are unified with it): `fftWheelRule` (Ctrl zoom X, Shift pan X, Alt or Ctrl+Shift zoom Y,
  Alt+Shift pan Y, plain: hint), `pxToValue`/`valueToPx`, `clampAxis` (≥ two data steps, ≤ 100 × home, a tenth over
  the data; log in decades), `keepAxis`/`keepLimits` (the persistence rule), `limitsOf` (an axis at home stored as
  null), `wheelView`, `dragView`, `boxView` (`BOX_MIN` 5 px: a flat box zooms X), `pinchView` (two-point, `PINCH_MIN`
  40 px, else pan), `FIT`, the zoom history (`ViewHistory`, `createViewHistory`, `pushView`, `stepView`,
  `canStepBack`/`canStepForward`, 30 entries), U2b-2: `toneLimits(frame, f0, df)` (X f0 ± `TONE_BINS` = 32 bins,
  clamped, positive on log X; Y home) and `bandLimits(frame, band)` (X the band, Y home; Fit without one); zoom and pan
  factors from the plotter's `wheel.ts`. Test `view.test.ts`.
- [plot/scene.ts](../../lib/fft/plot/scene.ts) (7.4, U2a-3a, [notes-U2a-3a.md](notes-U2a-3a.md)): the page's lazy
  chunk (`await import` through `components/Fft/useScene.ts`): `sceneFigure(result, view, words, w, h, style, area)` →
  `FftScene` (the figure with its labels placed in the plotter layout's plot area, built again once when that area
  differs from `area`; `layout`, `plot`, `sub`), `drawScene(ctx, scene, w, h, dpr, shade)` (`canvasFigure` with the
  layout, drawn with the overlay's items as exports show them: the markers and their callouts), re-exports `plotStyle`,
  U2b-2: the hover of plot/hover.ts and `sceneLegend` of plot/legend.ts (part of this chunk).
  U2b-1: `sceneWithView(result, view, limits, …)` → `ViewScene` (the stored limits, each axis kept by `keepLimits`
  against the figure's `home`, else fitted; `limits` what it shows) and `sceneFrame(scene)` → `ViewFrame` (each axis's
  shown range from the layout's domains, home, log, the data's X step); `buildFftFigure` returns `home` (X, and Y of
  the axis `yLim` moves). U2b-2: `FftView.hidden` (trace ids kept in the traces with `visible` false) and `pageLegend` (the
  figure's legend off; the page draws its own); `FftFigure.legend` says the view has one.
  Test `scene.test.ts`. U2a-3b: it registers the figure's English words (`lib/ui/i18nRegister/fftFigure.ts`) as it
  loads, so they are not in the first load.
- [plot/hover.ts](../../lib/fft/plot/hover.ts) (9.0, U2b-2, [notes-U2b-2.md](notes-U2b-2.md), E28): `sceneHover(scene,
  result, view, words, shade, px, py, exact)` → `SceneHover` (on the spectrum the highest bin in the shown unit among
  the pixel columns within `SNAP_PX` = 3 px of the pointer, each column's highest bin scanned once per scene and kept in
  a WeakMap, `peakBinNear`; `exact` (Alt): the bin under the pointer; elsewhere the nearest sample of the first visible
  trace; index, trace, units, snap, colours), `hoverXText`, `hoverYText` (dB with two decimals, else SI),
  `hoverBadges(hover, measure)` (the X badge under the plot at the point, the Y badge on the trace's axis in its
  colour, the plotter's `spreadAlong`, `inkOn`, `BADGE_H`), `badgeMeasure`, `firstTrace`; re-exports `BADGE_FONT`. Tests
  in `scene.test.ts` (a 2^18-sample tone: the peak bin from ±3 px, Alt's neighbour, the badges, a hidden series).
- [plot/legend.ts](../../lib/fft/plot/legend.ts) (1.2, U2b-2): `sceneLegend(scene, shade)` → `LegendLook` (every series
  with its shown colour, dashed or not and shown or hidden; the theme's legend background, border and ink).
- [plot/figureExport.ts](../../lib/fft/plot/figureExport.ts) (U2a-3b): the figure exports, loaded with `await import`
  at the first save: `exportLook(theme)` ('auto' as MPL Grid), `exportFigureOf(result, view, words, theme)` (the
  figure through `sceneFigure` at `EXPORT_W` × `EXPORT_H` = 960 × 720 figure units, labels placed in that plot area),
  `figureFileSteps(fig, fmt, base)` (the plotter's `exportJob`: PNG 300 dpi, SVG, PDF, TikZ, the matplotlib ZIP as
  `<base>_matplotlib.zip`), `runSliced(steps, 8)` (on the page, a message turn whenever a slice ran 8 ms),
  `exportFigureFile(…, fmt, base)` → `{ blob, filename }`.
### export/, state/, worker/

- [export/escape.ts](../../lib/fft/export/escape.ts) (U2a-3b, from the old plot/exporters.ts): `escapeXml`,
  `escapeLatex` (the results' LaTeX), `sanitizeCsvCell`, `pyStringLiteral`.
- [export/results.ts](../../lib/fft/export/results.ts) (8.1): `exportResultsCsv`, `exportResultsJson`,
  `exportResultsLatex` (booktabs), `exportResultsMarkdown`, `exportBatchCompareCsv`, `exportBatchCompareLatex`; every
  one carries the conventions and the fired checks. Names reach each format through the plotter's escapes (E47, A4b):
  CSV cells through `csvCell` (the CSV starts with Record rows for the dataset and signal), LaTeX names through
  `texText`, Markdown through `mdText(value)` (`xmlText`, `\|`, line breaks as spaces).
- [state/settings.ts](../../lib/fft/state/settings.ts) (21.2): `PRESET_STORAGE_KEY` (`ys.fft.presets.v1`; U1a),
  `LEGACY_PRESET_STORAGE_KEY` (`fft:presets`), `MAX_HASH_BYTES` (4096), `ShareableSettings` (`v`, setup, Y unit,
  `scale`, X scale, plot theme), `SavedUserPreset` (`dropped`: the fields E38's checks reset), `parseSiNumber(text)`
  (D19: "50M", "50e6", "1.25 GS/s", "0,5"), `sanitizePreset(raw)` (E38: the link's checks, only the preset's own
  fields kept; tests in settings.test.ts), `DEFAULT_SPECTRUM_SCALE` ('tone'), `sanitizeSpectrumScale(raw)`,
  `isWindowKind`, `isYAxisUnit`, `isPlotTheme`, `sanitizeSetup(raw, base)`, `checkSetup(raw, problems)` (U1a: a full
  setup, every dropped or reset field named "setup.…"), `parseGuardedJson` (prototype keys dropped),
  `toBase64Url`/`fromBase64Url`, `encodeSettingsHash`, `decodeSettingsHash` (v1 only), `parseSimSetupQuery`,
  `buildSimSetupHref` (the `/simsetup/main` bridge), `KeyValueStorage`, `migrateLegacyPresets(storage)` (U1a: the old
  key read once through `sanitizePreset`, moved, removed), `loadSavedPresets` (migrates first), `saveUserPreset`,
  `deleteUserPreset`. P25, P27.
- [state/doc.ts](../../lib/fft/state/doc.ts) (25.9; U1a, architecture.md §5): the undoable document `FftDoc` (`setup`,
  `owned` D18's visitor-chosen setup keys, `followed` fs/N chips, `signal`, `plot: PlotChoices` (tab, Y unit, scale,
  X scale, theme, the three overlays, window view/compare, windowed, at f0), U3a's `markers: Marker[]` (`id`, `bin`,
  `name?`), `cursors: CursorsDoc` (`a?`, `b?`, `active`) and `binGrid: BinGrid | null` (`df`, `bins`), `datasets: DatasetsDoc` of `DatasetMeta` (id, name, format, rows, columns, source file/preset/received,
  `presetId`, `defaults`; never samples)), `FftView` (limits per tab, outside undo; U2b-2: `legend` offsets per tab and `hidden` series ids, checked by `sanitizeView`, `isSeriesId`, `LEGEND_OFFSET_MAX`, `HIDDEN_MAX`), `FftUi` (workspace, panels);
  `DOC_LIMITS`, `defaultDoc`/`defaultPlot`/`defaultSignal`/`defaultView`/`defaultUi`, `metaOf(ds, source, presetId)`,
  D18's `defaultSignalFor`, `defaultSetupFor`, `carrySetup` (copies of the page's, which U1b removes), and every check
  of untrusted input: `sanitizeSignal`, `sanitizePlot`, `checkBinGrid`, `checkMarker`, `sanitizeMarkers(raw, grid)`,
  `sanitizeCursors(raw, grid)` (marks off the grid, or without one, dropped and named), `checkDatasetMeta`,
  `sanitizeDatasets`, `checkLimits`, `sanitizeView`, `sanitizeUi`, `sanitizeDoc` (each names what it dropped).
- [state/marks.ts](../../lib/fft/state/marks.ts) (10.7, U3a): `CursorId`, `MarkAction` (`cursor`, `activeCursor`,
  `pinMarker`, `renameMarker`, `removeMarker`, `markers`, `cursors`), `MARK_ACTIONS`, `sameGrid`, `rebin` (nearest
  bin at the same frequency, null past the last), `MarksOnGrid`, `marksOn(doc, grid)` (what the page shows on a
  result's grid, with `dropped` for the note), `onGrid`, `nextMarkerId`, `applyMarkAction` (an edit on a new grid
  re-bins the document in the same entry), `binText`, `marksLabel` (the undo labels below). Tests in marks.test.ts.
- [state/history.ts](../../lib/fft/state/history.ts) (6.5; D20): re-exports the plotter's undo stack and gesture API
  (`createUndoStack`, `pushEdit`, `beginGesture`, `updateGesture`, `commitGesture`, `cancelGesture`, `undoEdit`,
  `redoEdit`, `undoLabel`, `redoLabel`, `sameData`), `FFT_UNDO_LIMIT` (100), `windowText` ("kaiser β 14"),
  `labelValue`, `setupChanges`, `describeEdit(before, after)` (labels `fft.undo.setup|signal|plot` with field, from,
  to; `…Many`, `open`, `remove`, `select`, `compare`, U3a's `cursor` {cursor, from, to}, `cursors`, `cursorActive`,
  `markerPin` {f}, `markerRename`, `markerRemove`, `markers`, then `followed`, `many`, `edit`),
  `referencedDatasetIds(stack)`.
- [state/store.ts](../../lib/fft/state/store.ts) (15.2): `FftState` (history, view, ui), `DocAction` (`setup`,
  `signal`, `plot`, U3a's `MarkAction`s, `openDataset` (U1b: `more`, `drop`, new ids join Compare), `selectDataset`, `removeDataset`, `compare`, `followBack`,
  `apply`), `HistoryAction` (`undo`, `redo`, `begin` (no label: worded on commit), `commit`, `cancel`), `OtherAction` (`view`, `resetView`, U2b-2 `legend` and `hideSeries`, `ui`,
  `load`), `createFftState`, `applyDocAction`, `reduceFft`, the selectors (`selectDoc` … `selectUndoLabel`,
  `selectReferencedDatasets`, `selectActiveDataset`, `selectActivePreset`, `selectLimits`), `createFftStore`
  (`getState`, `dispatch`, `subscribe`). Tests in store.test.ts (the B2 property tests).
- [state/useFftStore.ts](../../lib/fft/state/useFftStore.ts) (0.5): `useFftStore(store, selector)`
  (`useSyncExternalStore`; selectors must return stable values).
- [state/session.ts](../../lib/fft/state/session.ts) (3.0; D21): `FFT_STORAGE_KEYS` (`ys.fft.session.v1`,
  `ys.fft.presets.v1`), `SESSION_FORMAT` (`ys-fft-session`) v1, `MAX_SESSION_CHARS` (256 Ki), `sessionOf`,
  `serializeSession` (a running gesture's base), `parseSession`/`checkSession` (refused with `empty`, `size`, `json`,
  `format`, `version`; else the checked parts and `problems`).
- [state/storage.ts](../../lib/fft/state/storage.ts) (16.0; D21): IndexedDB `ys-fft` v1 (stores `datasets`, `recent`),
  `FftKv`, `openFftKv`, `MemoryFftKv` (structured-clone copies; tests), `STORAGE_LIMITS` (12 recent, 256 MiB, 512-byte
  thumbnail), `checkStoredDataset` (format, version, ids, Float64Array columns of `rows`, size, defaults; known fields
  only), `saveDataset`, `loadDataset` (`missing`, or the check's reason), `RecentEntry`, `checkRecentEntry`,
  `loadRecent` (bad entries skipped and named), `boundRecent`, `rememberDataset(kv, ds, {thumb, keep})` (the same
  file again replaces its entry; the dropped datasets' samples deleted), `forgetRecent`, `collectDatasets`.
- [layout.ts](../../lib/fft/layout.ts) (3.3, U1c-1): `FFT_LAYOUT_KEY` (`ys.fft.layout.v1`), `FFT_SHELL` (the
  plotter's `ShellSpec`: Data & Setup 240–440 px, first 240 (U1c-2a); Results 180–480, first 200 (U1c-2b); both open, dock
  closed; pane ids `fft-left-pane`, `fft-right-pane`, `fft-dock`), U1c-2b's dock tab (`FFT_DOCK_KEY` `ys.fft.dock.v1`
  beside the layout, whose writer keeps only its own fields; `FFT_DOCK_TABS` harmonics, spurs, window; `parseDockTab`,
  anything else Harmonics; `serializeDockTab`), `groupDigits`, `windowShortName`, `analysisSummary(conditions,
  tone, t)` ("DFT · N 1 048 576 · Kaiser β 38 · coherent M = 1753"); `layout.test.ts`.
- [setupView.ts](../../lib/fft/setupView.ts) (2.2, U1c-2a): `SETUP_SECTIONS` (datasets, signal, record, estimator,
  window, band, conventions, with the reasons for the order), `SetupSectionId`, `SETUP_VIEW_KEY` (`ys.fft.setup.v1`),
  `isSetupSectionId`, `parseSetupView` (anything but `{ "collapsed": [known ids] }` gives none collapsed),
  `serializeSetupView`, `toggleSetupSection`; `setupView.test.ts`.
- [state/autosave.ts](../../lib/fft/state/autosave.ts) (5.6; D21; U1c-1: `onState` pending/saved/failed, `SaveState`): `startAutosave(store, {storage, delayMs: 500,
  schedule, onError})` (writes the session 500 ms after the last change, not during a drag, unchanged text not again,
  a full storage reported as `quota`; `flush`, `stop`), `restoreSession(storage, kv)` ("Continue": the session and its
  kept datasets, presets to make again, `lost` datasets taken out of the document with the reason, `problems`).
- [state/link.ts](../../lib/fft/state/link.ts) (8.9; P27, groundwork for X2): `LINK_VERSION` 2, `encodeLink(doc, view)`
  (`#s=`: the setup's non-default fields, signal, plot, data as preset id or file name and rows, the shown tab's
  limits, U3a's `marks` (grid, up to 16 markers, the cursors); within 4 KiB, leaving out markers, then the cursors,
  then halving the name, then the view, said in `dropped`), `decodeLink(hash)` (v1 and v2, checked, `samples: false`, `problems`), `docFromLink(doc, link)` (for an
  `apply` action labelled `fft.undo.link`).
- [worker/protocol.ts](../../lib/fft/worker/protocol.ts) (P1a, D13, architecture.md §4): `PROTOCOL_LIMITS`, `SeriesView`,
  `Request` (`open`, `drop`, `receive`, `analyse`, `fit`, `cancel`, `query`, `bandPower`, U3a's `cursors` and
  `peak`: bins checked as integers 0 … 2^31, `from` needed for N), `PeakData`, `Reply`
  (`progress`, `result`, `fitted`, `cancelled`, `error` with `bad`/`notHeld`/`failed`, `query`, `bandPower`, `cursors`, `peak`,
  `handoff`), `AnalysisResultWire` (the spectrum as `SpectrumWire`: one power array and the noise mask),
  `QueryData`, `BandPowerData`, `checkDataset`, `checkSignal`, `checkRequest(raw)` (types, sizes, ids; a setup through
  `sanitizeSetup`; anything else refused), `refusedIds`. Tests in `core.test.ts`. P1b: `read`/`cancelRead` (a `File` and its companion
  read in the worker; fix fields checked) and `ReadReply` (progress, done with the columns when under 4 MB, failed with
  the `ReadProblem`). U2a-3b: P1b's reduced series (`PlotHint`, the `series` request and reply, `SeriesData`) are
  gone: the page draws every bin through the plotter's pyramid.
- [worker/core.ts](../../lib/fft/worker/core.ts) (P1a): `NOT_HELD`, `STAGE_CACHE_BYTES` (24 MB), `SLICE_MS` (8),
  `FftCore` (`hold(key, ds, compact)`: each dataset once, an evenly spaced time column kept as t0 and dt;
  `analyse(key, panel, signal, setup)` a step generator over `analyzeDatasetSteps` with the record's scoped
  `ByteLru`, the result kept per panel; `fit`; `query` (the exact bin and the peak of its column), `bandPower` (on `binRangePower`), U3a's `cursors` and `peak`), `resultWire(r)` (the power copied and
  transferred with the mask, E33), `Job`, `messageTurn()` (a message-channel yield), `JobQueue` (one job at a time in
  8 ms slices; a newer job of the panel or `cancel(id)` stops a job at its next slice, E34; each job's progress state
  kept with it). Used by the worker and by the page's own core in client.ts. (P1b's `series`, `seriesKey`, `seriesView` and
  `seriesOf` removed in U2a-3b.)
- [worker/client.ts](../../lib/fft/worker/client.ts) (P1a): `AnalysisProgress`, `PAGE_NS` (6 ms of modelled work),
  `TRANSFER_BYTES` (4 MB), `AnalysisCancelled`, `WorkerLost`, `HandoffReceiver` (`done(p, ds, key)` with the metadata
  only; `lost`), `runAnalysisAsync(ds, signal, setup, onProgress, panel = 'main')` (the page when the cost model says
  under `PAGE_NS` and the page has the data, E35; else the worker, the dataset posted once: moved when large, D13),
  `cancelAnalysis`, `fitToneAsync`, `queryAsync`, `bandPowerAsync`, U3a's `cursorsAsync` and `peakAsync`, `listenInWorker`, `adoptDataset`,
  `dropDataset`, `onWorkerLost` (E37: jobs whose data the page has rerun there, the others end with `WorkerLost`),
  `heldOnlyByWorker`, `terminateFftWorker`. Marks `fft-cancel-asked` / `fft-cancel-done` for B-CANCEL. P1b:
  `readFileAsync(unit, id, watch, fix)` (the file read in the worker; read again on the page when it stops) and
  `ReadFailed` (its `problem`).
- [worker/dspWorker.ts](../../lib/fft/worker/dspWorker.ts) (P1a): the module worker: every message through
  `checkRequest`, `FftCore` and a `JobQueue`, progress every 40 ms, results with their power transferred, plotter sends
  held in the core under negative keys with only their metadata posted (`handoff` `done` with `meta`). P1b: files read
  with lib/fft/data/open.ts and held under the page's key; after the first
  result the fixed windows' shape figures are worked out while idle (one a task).

## components/Fft/, styles and words — the page

In [modules-page.md](modules-page.md) (split out in U1c-1 when this file passed 40 kB): FftTool and its hooks (U1c-2c), FftShell, the title
bar, the panels, PlotStage, the dialogs, the waits, the FFT styles (on `styles/StudioTokens.module.css`) and the
words.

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
