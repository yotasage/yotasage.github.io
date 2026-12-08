# U2a-3b: the old plot engine removed (closes U2a)

milestones.md U2a-3b. No import of the old engine is left: `lib/fft/plot/engine.ts`, `windowSpecs.ts`,
`figureParity.ts` and the figure writers of `exporters.ts` are gone.

## What changed

- **Figure exports** (`lib/fft/plot/figureExport.ts`, loaded with `await import` at the first save): every item of the
  Export menu (PNG 300 dpi, SVG, Vector PDF, TikZ, the matplotlib ZIP) is the plotter's `exportJob`
  (worker/exportRun.ts) over the figure the page shows (`sceneFigure` at 960 × 720 figure units, the old exports'
  4:3, labels placed in that plot area), in the chosen look ('auto' as MPL Grid; MPL Grid, Matplotlib, MPL Dark as the
  plotter's `mpl-grid`, `mpl-default`, `dark-scope`). File names unchanged (`<name>_<tab>.png|svg|pdf|tex`,
  `<name>_<tab>_matplotlib.zip`). It runs on the page in slices of 8 ms (`runSliced`, a message turn between), so no
  task is long. Nothing stayed behind as an export-only part. E1 keeps the Export dialog, presets, preview, caption,
  the parity matrix and the TikZ/matplotlib polish. The ZIP now holds the plotter's bundle (`.py`, `_data.csv`, `.svg`).
- **Escapes** moved to `lib/fft/export/escape.ts` (the results' LaTeX and the SEC rows use them).
- **The FIG check without the old side** (`lib/fft/plot/figureCheck.ts`): `figureSummary` keeps what figureParity
  compared (axes, each series' length, ends, sums and range, markers, floors, spans, legend) as fixed values, written
  at 36a450f only after figureParity passed for every case (the 20 harness cases and the unit tests' 25 views):
  `scripts/harness/fft/fixtures/fig-golden.json` (FIG rows: still 120, `--write-fig-golden` rewrites, only on purpose)
  and `lib/fft/plot/figure.golden.json` (`FFT_FIG_GOLDEN=write`). The tests that read `buildPlotSpec`
  (windowView, spectrumY, fft, core) read the builder now; the reduced-series tests went with the series.
- **The worker's reduced series dropped**: `PlotHint`, the `series` request and reply, `SeriesData`, the core's
  `series`/`seriesOf`/`seriesView`/`seriesKey`, the client's `seriesAsync`/`seriesNow`/`seriesFor` and the page's
  `columnsRef` plumbing. `query` and `bandPower` stay (U3).
- **Shared plotter changes** (announced; the INL & DNL session cleared them): `formatEng` (lib/plotter/types.ts) puts
  no SI prefix on any unit starting with `dB`, so the spectrum's traces carry their unit again (callouts read
  "-0.5375 dBFS"); `scene/displayOverlay.ts` already drew the marker's leader to its box dashed when moved (since E2a),
  so only the rule changed: dashed when both `labelDx` and `labelDy` are set (as `computeMarkerLabelRect` places the
  box), solid at the default place. Tests `lib/plotter/formatEng.test.ts` and scene.test.ts's callout test. No
  golden rewritten.
- **The `fft.fig.*` English words** register with the scene's chunk (`lib/ui/i18nRegister/fftFigure.ts`, imported by
  scene.ts); Norwegian still loads with the tool's other words.

## B-SETTING

Median 195 ms (p95 207, 9 runs; 247 in U2a-3a), the page's share 11–12 ms in every run (29–43 before), no long task.
The share is the time not in the worker's analysis: it held the worker's reduction of the 2^20-bin spectrum to the
plot's columns after the analysis, its copy and transfer, and their receipt, made for every result and no longer read
by the page. Dropping them was the fix; no build or layout ran twice (the scene builds once per result, a second
cached build only when the plot area changes). The noise did not hide it, so no A/B was run.

## Checks

- `npm run verify` passes (910 unit tests).
- `scripts/harness/fft`: `npm run check` 434 PASS, 0 FAIL, 1 XFAIL (E2), the same count: the 120 FIG rows now compare
  with the fixed values. `npm run ui` whole: 146 PASS, 0 FAIL, 12 XFAIL, the export rows included.
- Plotter: `npm run check` 257 PASS, 0 FAIL; ui areas spec, bode, export, pubfont, presets, shell, sendfft: 81 PASS,
  0 FAIL.
- `npm run perf -- --budget=B-SETTING,B-HOVER,B-JS,B-EXPORT --runs=9`: B-SETTING above; B-HOVER p95 1.3 ms; B-JS
  238.8 kB gzip (241.0); B-EXPORT PASS for the first time: SVG 51–69 ms (main thread 16 ms), PDF 87–90 ms (main thread
  37–40 ms), no task over 50 ms (S1c–P2: PDF 120–129 ms with a 54–63 ms task).
- Shots `--step=U2a-3b`: Spectrum at 1440 Light shows the callouts with units and dashed leaders; an exported PNG
  (1920 × 1440) and SVG (960 × 720) of the 12-bit example in MPL Grid with "dBFS" callouts, looked at downscaled.
