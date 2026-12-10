# FFT tool: module map

One line per file with what it does and its main exports, as of `6825b02` (S0, 2026-12-07; sizes in kB of source).
Read the part you need here rather than the code; open a file only at the ranges you need (CLAUDE.md: no file over
40 kB is read whole). Every step updates this map for the files it adds, splits or removes. Findings are in
[findings.md](findings.md) (E…) and [findings-page.md](findings-page.md) (P…); the target layout is in
[architecture.md](architecture.md). Until S1 makes `scripts/harness/fft/`, the FFT's browser checks live in the
plotter's harness ([modules-waveforms.md](modules-waveforms.md)).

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
  next higher). U7h-2 (D45): on two tones `bandNoise` names f₁, f₂ and each counted product by `harmonicName`, P_s is
  both tones' power (the band's SNR over the whole band is the analysis's), `BandNoise.products` picks the cursor note
  `fft.cursor.snrProducts`.
- [format.ts](../../lib/fft/format.ts) (8.6, U4a, [notes-U4a.md](notes-U4a.md) §2; U6a-1: `windowLabel(kind, words?)` and
  `windowShortName(kind, beta, words?)` name a window in the page's words, `fft.wname.*`, English without them): the one number formatter every
  shown number goes through (P19) and the windows' one name (P7): `NONE` ("—"), `DB_DECIMALS` (level 2, note 1),
  `GROUP` (thin space U+2009, as the plotter's counts), `FIGURE_GROUP` (plain space, for the figure's text),
  `takesPrefix`, `fmtSig` (significant figures, no padded zeros, an exponent beyond 1e-4…1e9), `fmtSi` (SI prefix and
  significant figures; a rounding that reaches 1000 moves up a prefix; the dB family by `fmtDb`, no prefix on %, bits,
  bins or squared units), `fmtDb` (fixed decimals by kind), `fmtPct`, `fmtInt` (grouped from five digits on), `fmtFixed`,
  `fmtNumber`, `fmtParams` (a sentence's numbers), `fmtField` (a field's text), `fmtBytes`, `fmtCount`, `fmtCycles`
  (whole when coherent, else six figures), `fmtFreqAt` (enough figures to tell bins apart), `fmtBins`,
  `windowShortName` (moved from layout.ts). Locale-free. Data exports (CSV, JSON) do not use it. Test
  `format.test.ts`.
- [checkFixes.ts](../../lib/fft/checkFixes.ts) (U4c-1, D37, P18): `checkFix(check, ctx)` the one setting that clears a check
  (C1, C10, C5, C6, C8, C13) or null, U7e's `checkFixes(check, ctx)` (every fix: C16's "band-clear" and "band-widen" from the check's `wideLo`/`wideHi`), `coherentN` (nearest N from N/2 with whole cycles by D7's rule, through
  dsp/coherent.ts), `snapN` (that, else the cycles rounded), `analysisFs`, `FixId`, `CheckFix`, `FixContext`. Test
  `checkFixes.test.ts` (each fix re-analysed clears its check; the named undo labels).
- [plotSummary.ts](../../lib/fft/plotSummary.ts) (2.7, U6b-1, P37): the plot's text alternative (`plotSummary`:
  the tone, the rail's `HEADLINE_METRICS` rows through `metricText`, the harmonics as the dock's table, the keys); see
  [modules-page-a11y.md](modules-page-a11y.md).
- [resultsWords.ts](../../lib/fft/resultsWords.ts) (6.9, U4b-1, D35, P6, P17): the results rail's words, framework-free
  with the words as `t` (`Words`): `conditionsLines(result, t)` (the conditions under Results, a line each: data, the
  estimator with N and fs, Welch's segments, overlap and detrend, the CZT zoom for the plot only, the window and
  whether Auto chose it (its ENBW is the Window figures' since U4b-2, D36), the band, H2–Hn in SNR and in THD with its sign, ENOB's full-scale reference,
  the noise fill, the impedance) and `conventionWords(metric, t)` (a metric's export code such as `snr:excl-H2..H10`
  read into words for its row's tooltip and the Theory panel; '' for a code it does not know). The codes themselves
  stay in `metricsList.ts` for the results exports. Words in `lib/ui/i18n/fftResults*.ts`. Test `resultsWords.test.ts`
  (every metric's code of seven analyses worded in EN and NB with no code left, the conditions' lines). U6a-1 (P41):
  `metricText(metric, t)` (a row's label, value, unit and sub-line from `MetricValue.words`, else the engine's text) and
  `overlapWords(raw, t)` (a harmonic's overlap: "the fundamental", "tone 2", "at DC", "at Nyquist"); tested that the
  English equals the engine's text for every metric of the seven analyses and that the window names read in both languages.
  U6a-2: `metricDescription(metric, t)` (the Theory's description, `fft.theory.d.<id>`, else the engine's English);
  tested that the English equals the engine's for every metric of the seven analyses, the Norwegian differs and every key is used.
- [strip.ts](../../lib/fft/strip.ts) (U4d-1, D38, [notes-U4d-1.md](notes-U4d-1.md)): the headline strip's model, in the
  first load (X2b-1b: `setMeter`, moved from stripView.ts, which re-exports it, and `toggleMeter(store)` for key 6): `STRIP_FIGURES` (the rail's `M-…` rows, `M-FUND.level` and `M-STAT.rms` parts of a row's sub-line, `H-2`
  and `H-3` the Harmonics table's, `C-POWER` and `C-SNR` the Cursors tab's band), `STRIP_UNITS` (THD and THD+N in %),
  `StripTile` {fig, unit?}, `StripDoc` {tiles}, `STRIP_PRESETS` and `PRESET_TILES` (D38's seven), `defaultStrip` (ADC),
  `presetStrip`, `sameStrip`, `presetOf` ('custom' when none), `isStripFigure`, `sanitizeStrip` (unknown figures, repeats
  and units a figure lacks dropped and named), `STRIP_STORAGE_KEY` `ys.fft.strip.v1` with `loadStrip`, `serializeStrip`,
  `saveStrip`, `toggleFigure`, `stripLabel` (`fft.undo.stripPreset|Add|Remove|Move|Unit|Edit`), `figureOfMetric`,
  `editStrip(store, edit)` (one `apply` entry, none when nothing changes). Test `strip.test.ts`. U4d-2a
  ([notes-U4d-2a.md](notes-U4d-2a.md)): `StripLimit` {dir 'ge'|'le', value, unit} as `StripTile.limit`, `StripDoc.collapsed`;
  `sanitizeStrip` checks both (a bad limit dropped and named), `loadStrip` and the session carry them; `sameLimit`,
  `sameFigs`; `editStrip(store, edit, label)` takes its label, `pinLabel(fig)` for a rail pin. Moved to stripView.ts (out
  of the first load, B-JS): `presetOf`, `serializeStrip`, `saveStrip`, `stripLabel`. U4d-2b ([notes-U4d-2b.md](notes-U4d-2b.md)):
  `StripDoc.meter` (the meter view) and `StripDoc.reference` (a dataset's id, ≤ 64 characters), checked by `sanitizeStrip`
  (a bad one named), compared by `sameStrip`; `loadStrip` hands the stored object to `sanitizeStrip` whole. U7g: figure
  `M-FUND2` (f₂), preset `twotone`; `stripForTwoTone` (store.ts: the untouched ADC preset follows two-tone mode).
- [tonePair.ts](../../lib/fft/tonePair.ts) (U7d, types only): `tonePair(result)`, a two-tone record's f₁ (lower) and f₂
  (upper), for metricsList's M-FUND and M-IMD rows, stripView's `tileName(t, fig, result)` (f₁ for f₀ in a tile's name; the
  cycles per segment on Welch) and f₁'s level tile, and figure.ts's callouts (f1, f2 and the IMD products `IM0`–`IM3` in
  place of H2–H8). The Markers tab (first load) writes the same rule out so the first load takes no shared module (B-JS).
  Test `tonePair.test.ts` (the Two-Tone example). U7g: `imName`, `imProductAt` (the SFDR spur named by its IM
  product); test `twoToneRail.test.ts` (no harmonic row, tiles equal rows). U7h-2 (D45): `harmonicName(h)`, a row of
  the Harmonics list by name (a two-tone product "2f₁ − f₂", else "H3"), for DockTables, figure.ts' `productsPart`,
  cursors.ts, report.ts' C5; test `twoToneWords.test.ts` (the SNR convention `snr:excl-IM2..IM{n}` / `snr:incl-im`
  in words, the Cycles row M₁, M₂, the CSV's `Product` rows, the cursors' names and SNR, the figure's callouts).
- [stripView.ts](../../lib/fft/stripView.ts) (U4d-1, loaded with the strip's chunk): `removeTile`, `moveTile`, `setTileUnit`,
  `Phrase`, `StripHome`, `HomeMatch`, `TileView`, `BandWords`, `tileView(result, tile, band)` (the value exactly as its
  home shows it: the rail row's `formatted` and unit, THD or THD+N in % the first part of the row's sub-line, f₀'s level
  and the AC RMS as the row's sub-line words them, HD2 and HD3 as the Harmonics table; the sub-line in words; "—" with the
  reason: two-tone mode, interleaved channels, the power, the cursors…), `offeredFigures` (the band's only while A and B
  are placed or on the strip). U4d-2a: from strip.ts `presetOf` (figures and units only: a limit keeps the preset),
  `serializeStrip` and `saveStrip` (`{ v, tiles, collapsed? }`), `stripLabel`; `changeLabel` (collapse and show, a limit
  set or removed, else `stripLabel`: `fft.undo.stripLimit|NoLimit|Collapse|Expand`), `presetFrom(p, from)` (a preset
  keeping the limits of the figures it shares), `limitText` ("≥ 80 dBc", "≥ 21.4 MHz"); `TileView.limitUnit` (the unit a limit is typed in: the row's, THD/THD+N "%" in %,
  the SI base of a prefixed figure, "dBFS per bin" for the floor; null for the band, cycles and DC/peak-to-peak, which take
  no limit, and a "—" tile), `exact` (the home's number in it) and `limit` (`TileLimit` {verdict pass|fail|na, text, part
  "IMD3"/"OIP3"}); `takesLimit`, `defaultDir` (≥ for SNR, SINAD, ENOB, SFDR…; ≤ for THD, THD+N, the floor, HD2/HD3, IMD,
  the interleaving spur, integrated noise, jitter, Walden FoM; THD in positive dB ≥), `convertValue` and `limitIn` (THD's
  and THD+N's dB, dBc and %; any other unit change: null, the limit "not in this unit"), `judge` (in the limit's own unit,
  on the exact number), `parseLimit` (plain numbers for the dB family, %, bits; an SI prefix for units that take one; its
  own reader), `setTileLimit`, `setCollapsed`. Test `stripLimit.test.ts`. U4d-2b: `setMeter` (the meter view; it and
  `setCollapsed` exclude each other), `setReference`, `changeLabel` also `fft.undo.stripMeter|Plot|Ref|NoRef`, `presetFrom`
  keeping the meter view and reference, `serializeStrip` `{ v, ...strip }` (a plain strip written as before); `TileDelta`
  and `tileDelta(view, refView)` (the two exact numbers' difference in the tile's unit: dB with the row's decimals, a
  prefix where the unit takes one, % and bits with the shown decimals, a sign on a non-zero difference; null on a tile
  without an exact number; "—" with the reference's reason, or `fft.strip.deltaUnit` when its unit differs); `METER`,
  `unitBelow` (a unit over four characters under the number) and `meterLayout(w, h, tiles, lines)` (the grid's columns
  and the value's px, the largest that fits every tile). Test `stripMeter.test.ts`.
- [waits.ts](../../lib/fft/waits.ts) (0.7): `fftWaits`, the tool's own `WaitRegistry` (lib/waits/registry.ts; kinds
  `receive`, `analysis`, `read`).
- [fft.test.ts](../../lib/fft/fft.test.ts) (12.4): node:test suite over the engine (its FFT tests moved to
  `lib/dsp/fft.test.ts` in A1a), the plot and result exporters,
  the settings state and security boundaries (E40: it passes on wrong numbers; S1's harness is the reference).

### data/

- [data/open.ts](../../lib/fft/data/open.ts) (15.2, A3, D12): the one way in for files and pasted text, through the
  plotter's readers (`lib/waveforms/stream/index.ts` and `rsRtb.ts` loaded with `await import` on the first file):
  `OPEN_ACCEPT` (the picker's names; X2b-1b: in [data/accept.ts](../../lib/fft/data/accept.ts), re-exported here, so the
  page's file inputs do not load this module: off the first load since X2b-1b, fetched through components/Fft/session.ts
  `loadOpen` and, for the page's own read, by worker/client.ts), `ReadWatch` (`onBytes`, `signal`), `ReadFix` and `fixFor(ImportFixId)` (the
  readers' fixes as options), `OpenUnit` (a file and its `companion`), `pairFiles(files)` (RTB by `pairRtbFiles`,
  `.siqh`/`.siqd`, `.r3h`/`.r3a`, `.raw`/`.log`; BL225), `openUnit(unit, id, watch, fix, name)` (`streamWaveform` at
  f64 with `badLines: 'error'`; E22's sniff `looksSpacedDecimalComma` sets `delimiter: 'ws'` and `decimalComma`),
  `openFile`, `openText` (paste: the same readers on the text's bytes), `datasetFromWaveform(ds, id, name, notes)`
  (X first unless it is the sample index, never the default time when it is a frequency; a stepped record's first run;
  digital lines left out; `MAX_COLS`; each choice a `ReadNote`), `ReadProblem` and `readProblem(err, file)` (word key
  `fft.data.err.<key>`: `lineColumns`, `lineNumber` with line and column, `format.<problem>`, `pair`, `digital`,
  `limit` (X1c: with the cap's code as `params.why` and its values), `cancelled`, `other`; X1a: `raw: true` offers the
  raw-samples form, `ReadFix.raw`). X1a's recent files,
  thumbnails, `data/readFix.ts` and `data/exampleThumbs.ts`: [modules-state.md](modules-state.md) "Recent files".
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
- [data/presets.ts](../../lib/fft/data/presets.ts) (1.7): the six built-in signals' `BuiltinPresetId`, `BuiltinPresetMeta`,
  `BUILTIN_PRESETS` (12-bit ADC, non-coherent audio, SPICE var-step, ΔΣ, two-tone, 4-ch interleaved); X1b-1a: the
  seeded (Mulberry32) `generateBuiltinPreset(id)` is [data/presetGen.ts](../../lib/fft/data/presetGen.ts) (10.0), off the first load.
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
  arrays, `enbwBins`, `toneDb`, the noise-scale floors, E33; D6/E6). P1a: `computeWelchSpectrumSteps` (yields per segment; D46: `maxSegments` evenly spaced), `DERIVED_SPECTRUM_ARRAYS`, `SpectrumWire`, `unitLevel`, `spectrumFromWire` (freqs, every unit and the cumulative noise made from the power when first read), `spectrumWire`, `plotLevel` (the plotted level per bin for the worker's series and the page's markers, P1b); `buildSpectrumView` now computes only the floors' scalars (E33).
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

- [metrics/setupDefaults.ts](../../lib/fft/metrics/setupDefaults.ts) (U5c, 1.9): `MAX_FFT_N` (`FFT_N.max`),
  `DEFAULT_CONVENTIONS` (noise fill on, D9), `createDefaultSetup`, `plannedLength`; apart from the engine so the page's
  store, link, settings, session and Setup sections (and dsp/coherent.ts) reach them without it (B-JS).
- [metrics/analyze.ts](../../lib/fft/metrics/analyze.ts) (16.1): `MAX_FFT_N`, `DEFAULT_CONVENTIONS`, `createDefaultSetup`
  (re-exports of setupDefaults.ts; `formatSi` gone in U4a, format.ts), `AnalysisInput`, `runAnalysis(input)` (the stages
  below in order, entering analysisPlan.ts' phases; the result adds `conditions`, `sineFit`, `leakage`, `noise`, and its
  `setup.windowParams` are the ones used, Auto's Kaiser β included; `timeGrid` and `resampled` given when the record is
  resampled already), `analyzeDataset(dataset, signal, setup)` (a non-uniform time column through `uniformDataset`:
  resampled once per dataset and rate, D14). P1a: `runAnalysisSteps(input, cache)` and `analyzeDatasetSteps(ds, signal, setup, cache, grid?)` in slices, the plan told which phases the record's cache holds; `runAnalysis` and `analyzeDataset` drain them; the time grid of a time column is the cached one, and the active signal is kept per record.
- [metrics/record.ts](../../lib/fft/metrics/record.ts) (12.4): `MAX_FFT_N` and `plannedLength` (re-exports of setupDefaults.ts), `PreparedRecord`, `resampleTarget`,
  `prepareRecord` (time grid, resampling unless `resampled` is given, slice, clean copy, statistics, clipping), `buildTimePlotData`. P1a: `RECORD_SLICE` (2^18), `prepareRecordSteps` (statistics in one pass, a copy only when there are non-finite samples (E36), the clipping pass, both sliced; kept per slice and full scale), `statsKey`, `plotKey`, `sliceOf`, `TimePlotData`, `buildTimePlotSteps` (the envelope kept per record).
- [metrics/spectrumStage.ts](../../lib/fft/metrics/spectrumStage.ts) (9.8): `SpectrumStage`, `spectrumStage` (Auto: the
  first pass with Kaiser β 30, then rectangular or the Kaiser β of D8, the first pass kept at β 30 when it had every
  segment; a typed window: one spectrum), `cztStage`. P1a: `spectrumKey` (slice, fs, estimator, window, D46's segment
  count: E48), `spectrumCounter` (transforms and probes run again), `SpectrumContext`, `spectrumStageSteps` (passes from the cache; the tone estimate a phase). D46: `probeSegments` (Welch: Auto's probe on 8 of the segments), `probeUnsure` (then on all of them).
- [metrics/tone.ts](../../lib/fft/metrics/tone.ts) (4.2): `ToneEstimate` (lib/dsp's with `f0Hz`), `transformLength`,
  `spectrumDof`, `bandBins`, `spectrumFacts`, `estimateTone` (lib/dsp/estimate.ts on the first pass, the typed f0 as
  a start bin), `autoWindow` (D8, with its `WindowReason`).
- [metrics/measure.ts](../../lib/fft/metrics/measure.ts) (8.4): `Measured` (U7h: `signalPower`, both tones on two), `fullScalePower`, `toneInfo`,
  `measureSpectrum` (lib/dsp/metrics.ts on the analysed spectrum → ToneInfo of the stronger tone, HarmonicInfo with `counted`, `underNoise`,
  `leftOut`, `bins`, on two tones the products with `m`, `n`, `label`, dBc to the weaker tone, SpurInfo with `bins`, `peakBinDbc`, BinSets, the noise mask, LeakageLimit, NoiseAccount).
- [metrics/twoTone.ts](../../lib/fft/metrics/twoTone.ts) (4.5): `twoToneStage(raw, m, setup, fs)` (second tone at its
  own centre and coherence, U7h; IMD2, IMD3 from the measured products, else region power; OIP3, IIP3), `interleaveStage` (offset and gain/timing spurs by region power, notes-A2a §8).
- [metrics/report.ts](../../lib/fft/metrics/report.ts) (6.4): `ChecksInput`, `buildDiagnosticsChecks` (numbers in params by format.ts; `formatSi` replaced by `fmtSi` in U4a)
  (C1–C12, C14 resampled record cut, C15 anti-alias filter, U7e's C16 `band-hides-tone` first (D44: the largest bin past DC outside a typed band > 20 dB over the band's, `bandBins` in the input; params `f`, `lo`, `hi`, `db`, `toneHz`, `wideLo`, `wideHi`); C1 by D7, info unless C10 fires; C10 is "leakage-limited" with `limitDb`; each check with `name` and, where a
  setting fixes it, an `action` id: `CheckAction` in types.ts).
- [metrics/metricsList.ts](../../lib/fft/metrics/metricsList.ts) (21.4; U7h-2: `cyclesPair` (M-CYCLES on two tones: "919, 967",
  `fft.m.cyclesPair`, each tone's coherence), the SNR convention `snr:excl-IM2..IM{n}` / `snr:incl-im` on two tones, a two-tone
  sentence in the M-SNR, M-SNDR, M-THDN, M-ENOB and M-CYCLES descriptions; U6a-1: each metric's `words`, `fft.m.*` keys with their formatted values beside the English the exports keep): `MetricsListInput`, `buildMetricsList` (the
  grouped figures of merit; SNR "> 250 (no noise in the record)", SFDR "> X (no spur above the noise)" (U7b, BL312: its words "> X" with "No spur above the noise" first in the sub-line), HD "≤" under the
  noise or the reason it is left out, THD "includes noise"). U7g: on a two-tone record M-FUND2 (f₂), the IM products in
  M-IMD's sub-line, no THD, HD2/HD3 or M-SFDR-NH, SFDR's spur never "Hn".
- [metrics/analysisPlan.ts](../../lib/fft/metrics/analysisPlan.ts) (4.2, O3c): `AnalysisPhaseName`,
  `AnalysisPlanInput`, `PlannedPhase`, `analysisPlan(p)` (each phase's share by a measured cost model),
  `enterPhase(plan, name)`. P1a (E49): phases `resample`, `stats`, `probe`, `tone`, `spectrum`, `metrics`, `czt`, `timeplot`, with costs measured per stage (notes-P1a.md §3; Auto's second pass at half cost, in full after D46's probe; cached phases free), `analysisCostNs` (the client's page-or-worker rule, E35), `phaseProbe` (the harness's per-stage timing).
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

- [plot/spectrumY.ts](../../lib/fft/plot/spectrumY.ts) (3.8, A2b-2): `AxisWords`, `SpectrumY`, `windowName` (U4a: format.ts's `windowShortName` with Kaiser's β, used by every title, label, the Results sub-line and the conditions line),
  `spectrumYMeta` (P1b: the label and unit alone), `spectrumY(result, yUnit, scale, words)`: the spectrum tab's series (DFT, Welch or the CZT's) on the amplitude or
  noise scale and its axis label from the `fft.plot.y*` keys (notes-A2a §6; English without a translator). Test
  `spectrumY.test.ts` (scales, words, the scale's sanitising, CZT units, points and the fs/2 cut).
- [plot/figure.ts](../../lib/fft/plot/figure.ts) (23.1; U7h-2: `productsPart`, a two-tone record's Harmonics view: the products as
  stems in list order, the first 28 called out by name, `fft.fig.titleProducts`; U2a-2, [notes-U2a-2.md](notes-U2a-2.md); U3c: `view.pinned` adds the visitor's
  markers (`pin-<id>`, squares in the ink slot, labels placed after the tones') on Spectrum and Integrated noise, `view.cursors`
  (exports only) A and B with `exportShowCursors` and a `cursor-band` span that follows them, one alone as an extra cursor): the FFT figure builder,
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
  overlap or clipping, clear of the floors' labels (stacked by the plotter's `stackLabel`, U7c), the legend and the curve where they can; hidden when no place is
  free; U8c-1 (D42): `LabelFrame.moved` (the view's `labels`) placed first at their offset, `clampBox` by EDGE 4,
  never hidden, `leaderDash: false`; the automatic ones clear of them with `leaderDash: true`; E1a: `CAPTION_PX`,
  `calloutPx(floor)`, `measureAtFloor`), [plot/figureCheck.ts](../../lib/fft/plot/figureCheck.ts) (U2a-3b: `figureSummary(built)` (axes, each
  series' length, ends, sums and range, markers, floors, spans, legend) and `compareSummary(built, want)` per aspect
  within 1e-9 relative, against fixed values taken at 36a450f where the builder matched the old engine:
  `plot/figure.golden.json` for `figure.test.ts` (25 views; `FFT_FIG_GOLDEN=write` writes it), the harness's
  `fixtures/fig-golden.json` for group `fig`). Test `figure.test.ts`; harness group `fig`. U2a-3b: the spectrum's dB
  traces carry their unit (dBFS, dBV, dBm, dBFS/Hz), read without a prefix by the plotter's `formatEng`.
  `figureParts.ts` also has `plotStyle(id)` (U2a-3a: the toolbar's style as the plotter's theme, 'auto' the site's).
- [plot/view.ts](../../lib/fft/plot/view.ts) (15.9, U2b-1, [notes-U2b-1.md](notes-U2b-1.md)): the plot's view model,
  framework-free (only `ViewLimits` from state/doc.ts; meant to move into `lib/plotter/` when the INL & DNL analyser's
  same interactions are unified with it): `fftWheelRule` (U8b, D41: the plotter's `wheelRule` over its plot, Ctrl zoom
  X, Ctrl+Shift zoom Y, Shift pan X, Alt pan Y, plain: hint), `pxToValue`/`valueToPx`, `clampAxis` (≥ two data steps, ≤ 100 × home, a tenth over
  the data; log in decades), `keepAxis`/`keepLimits` (the persistence rule), `limitsOf` (an axis at home stored as
  null), `wheelView`, `dragView`, `boxView` (`BOX_MIN` 5 px: a flat box zooms X), U5b-1 ([notes-U5b-1.md](notes-U5b-1.md)):
  `touchView(frame, area, start, now, lock)` (two fingers: the pinch zooms by the fingers' distance ratio about their
  centre on the `TouchLock`'s `pinch` axis, both outside the 20° cones; the centre pans the `pan` axis, both, or none
  until `touchLockNow` decides it past the 10 px slop; an untouched axis keeps its limits object), `touchLockAt`,
  `touchLockNow` (the plotter's `pinchLock`, `pinchScale`, `TOUCH_SLOP_PX`), `FIT`, the zoom history (`ViewHistory`, `createViewHistory`, `pushView`, `stepView`,
  `canStepBack`/`canStepForward`, 30 entries), U2b-2: `toneLimits(frame, f0, df)` (X f0 ± `TONE_BINS` = 32 bins,
  clamped, positive on log X; Y home) and `bandLimits(frame, band)` (X the band, Y home; Fit without one); zoom and pan
  factors from the plotter's `wheel.ts`. Test `view.test.ts` (U5b-1: the locks inside and outside the cones, the slop, log X).
- [plot/scene.ts](../../lib/fft/plot/scene.ts) (7.4, U2a-3a, [notes-U2a-3a.md](notes-U2a-3a.md)): the page's lazy
  chunk (`await import` through `components/Fft/useScene.ts`): X2b-1b: `fitYLim(scene, x)` (key Y: the shown traces'
  range on the moved Y axis over `x`, padded by the plotter's `AUTO_Y_PAD` on a linear axis); `sceneFigure(result, view, words, w, h, style, area, opts?)` (E1a: `SceneOptions.textSize`) →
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
- [plot/drag.ts](../../lib/fft/plot/drag.ts) (5.9, U8b, D41, [notes-U8b.md](notes-U8b.md)), part of the scene chunk
  (re-exported by scene.ts; not in view.ts, which is on the first load): `axisStripAt(area, px, py, right)` (`plot`, `x`:
  `X_STRIP_PX` 24 under the area, `y`: `Y_STRIP_PX` 48 beside it, right on Integrated noise, else null),
  `dragZoomAxes(area, start, end, strips)` and `dragZoomFrom(area, from, …)` → `DragZoom` (`x`, `y`, `rect`: from the
  area both axes clamped, a strip its axis, a side under `BOX_MIN` dropped, null when none), `dragZoomView`,
  `boxOutView(f, area, rect)` (Alt: the view into the box), `DRAG_PX` 5. Test `drag.test.ts` (equal to the plotter's
  `resolveBoxZoomRect` on 6000 drags, the Y strips, the zoom out on linear and log X).
- [plot/hover.ts](../../lib/fft/plot/hover.ts) (9.0, U2b-2, [notes-U2b-2.md](notes-U2b-2.md), E28): `sceneHover(scene,
  result, view, words, shade, px, py, exact)` → `SceneHover` (on the spectrum the highest bin in the shown unit among
  the pixel columns within `SNAP_PX` = 3 px of the pointer, each column's highest bin scanned once per scene and kept in
  a WeakMap, `peakBinNear`; `exact` (Alt): the bin under the pointer; elsewhere the nearest sample of the first visible
  trace; index, trace, units, snap, colours), `hoverXText`, `hoverYText` (dB with two decimals, else SI),
  `hoverBadges(hover, measure)` (the X badge under the plot at the point, the Y badge on the trace's axis in its
  colour, the plotter's `spreadAlong`, `inkOn`, `BADGE_H`), `badgeMeasure`, `firstTrace`; re-exports `BADGE_FONT`. Tests
  in `scene.test.ts` (a 2^18-sample tone: the peak bin from ±3 px, Alt's neighbour, the badges, a hidden series).
- [plot/cursorMarks.ts](../../lib/fft/plot/cursorMarks.ts) (8.0, U3b, [notes-U3b.md](notes-U3b.md)), part of the scene chunk
  (re-exported by scene.ts): `CursorKey`, `CursorPlace`, `CursorLine`, `CursorMarks`, `CURSOR_GRIP_PX` (5),
  `cursorMarks(scene, result, view, words, shade, place, df, measure)` (each placed cursor's line at k·df, its point on
  the trace read, the band between A and B clipped to the plot area, the X and Y badges in the plot theme's
  `cursorA`/`cursorB`, the plotter's badge look), `cursorAt(marks, x, y)` (the grip), `binAtPx`, `binsInView`,
  `levelText`; `cursorMarks.test.ts`.
- [plot/pinMarks.ts](../../lib/fft/plot/pinMarks.ts) (1.7, U3c, [notes-U3c.md](notes-U3c.md)), part of the scene chunk
  (re-exported by scene.ts): `PinnedPlace`, `PIN_HIT_PX` (8), `pinnedPlaces(scene)` (each `pin-<id>` marker of the
  figure inside the plot area in canvas px), `pinnedAt(places, x, y)` (the nearest within 8 px); `pinMarks.test.ts`
  (also the builder's pinned markers and cursors).
- [plot/labelMarks.ts](../../lib/fft/plot/labelMarks.ts) (U8c-1, D42, [notes-U8c-1.md](notes-U8c-1.md)), scene
  chunk (re-exported by scene.ts): `captionMeasure` (the caption font on a canvas; scene.ts's measure), `LabelPlace`,
  `labelPlaces(scene, measure?)` (the callouts' boxes as displayOverlay draws them, with pin and `moved`),
  `labelAt(places, x, y)` (topmost within `LABEL_HIT_PX` 3), `dragLabel(scene, place, p0, p)` (the new offset, clamped
  in the plot); `labelMarks.test.ts` (placement, display-list equality, SVG/TikZ/matplotlib leaders). U8c-2 (10.4):
  `labelGrip(host, canvas)` (the page's press, live frame, release entry, Escape, double-click reset, hover hand;
  modules-page-plot.md) and `labelsText` (`data-labels`); `labelGrip.test.ts`. U8d-1: dispatches `labelEdit`.
- U8d-1 (D43, [notes-U8d-1.md](notes-U8d-1.md)), scene chunk: [plot/figureNotes.ts](../../lib/fft/plot/figureNotes.ts)
  `noteAnnotations` (shown notes in view → PlotAnnotation, `subplot: 0`, `color: ''`, right axis on intnoise);
  [plot/noteMarks.ts](../../lib/fft/plot/noteMarks.ts) `notePlaces(scene, shade, measure?)`, `noteAt`, `dragNote`,
  `noteMeasure`; tests noteMarks.test.ts (display list within 0.5 px, hostile SVG/TikZ/matplotlib).
- [plot/legend.ts](../../lib/fft/plot/legend.ts) (1.2, U2b-2): `sceneLegend(scene, shade)` → `LegendLook` (every series
  with its shown colour, dashed or not and shown or hidden; the theme's legend background, border and ink; U7b,
  BL313: `notes`, the band the horizontal reference lines' labels take at the plot's right, placed as the plotter's
  display list places them, stacked by its `stackLabel` since U7c (BL317), which PlotLegend's first place keeps clear of).
- [plot/figureExport.ts](../../lib/fft/plot/figureExport.ts) (U2a-3b; E1a, [notes-E1a.md](notes-E1a.md); E1b,
  [notes-E1b.md](notes-E1b.md)): the figure
  exports, loaded at the first save: `exportLook(theme)`, `exportLayout(setup)` (the plotter's `setupLayout` at 4:3),
  `exportFigureOf(result, view, words, theme, layout?, extras?)` (`sceneFigure` at the layout's units, Default 960 × 720, with
  its `textSize`; U7g `legendClearOfNotes`, test `exportLegend.test.ts`; E1b: `extras.caption` (`FigureExtras`, the
  caption's `Words`) sets `FigureConfig.caption` to `captionText`, and the scene is laid out the caption's room
  (lib/plotter/scene/caption.ts `captionLayout`) less high, so its plot area is the one drawn with the caption; E1c-2:
  with it `captionedWords`, the short Y labels), `figureExportOpts(fig, setup?)`,
  `figureFileSteps(fig, fmt, base, setup?)` (`exportJob`: PNG, SVG, PDF, TikZ, `_matplotlib.zip`, `_bundle.zip`),
  `figurePreviewSteps(fig, setup, scale)`, `runSliced(steps, 8)`, `exportFigureFile(…, base, setup?)`. Test
  `figureExport.test.ts`; E1c: `parity.test.ts`, the FFT parity matrix ([notes-E1c.md](notes-E1c.md)).

### export/, state/, worker/

In [modules-state.md](modules-state.md) (split out in U3b when this file neared 40 kB): the results exports, the
document and its store (settings, doc, marks, history, store, session, storage, autosave, link), `layout.ts`,
`setupView.ts`, the analysis worker (protocol, core, client, dspWorker), and X2a's keys, auto choices and fingerprint.

## components/Fft/, styles and words — the page

In [modules-page.md](modules-page.md) (split out in U1c-1 when this file passed 40 kB): FftTool and its hooks (U1c-2c), FftShell, the title
bar, the panels, PlotStage, the dialogs, the waits, the FFT styles (on `styles/StudioTokens.module.css`) and the
words; U5b-2 split it into an index with the styles and words and three parts: [modules-page-shell.md](modules-page-shell.md)
(the tool, the shell, Data & Setup), [modules-page-plot.md](modules-page-plot.md) (the plot) and
[modules-page-panels.md](modules-page-panels.md) (Results, the dock's tabs, Theory, the waits). The phone layout (U5a: the
top bar, More, the sheets; U5b-1's touch; U5b-2's 40 px targets) in [modules-page-phone.md](modules-page-phone.md).

## lib/waveforms/ and the plotter harness's checks

In [modules-waveforms.md](modules-waveforms.md) (split out in U7h-2 when this file passed 40 kB): the FFT side of
Send to FFT in `lib/waveforms/` (shared with the plotter) and the FFT's checks in `scripts/harness/plotter/`.
