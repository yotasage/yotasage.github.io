# U2a-2: the FFT figure builder (engine)

notes-S0.md §5 "The shape for U2a": a result and the page's view become the plotter's `FigureConfig`, `ResolvedTrace`s
and `CursorState` for every tab. No page change; the old engine (`engine.ts`, `windowSpecs.ts`) is untouched and is
the reference until U2a-3 removes it.

## API

`lib/fft/plot/figure.ts`:
`buildFftFigure(result, view, words = englishWords, options = {}) → { figure, traces, cursors }`.

- `view: FftView` (figureParts.ts): `tab`, `yUnit`, `scale?`, `xScale`, `xLim`, `yLim` (null: the home the builder
  works out; on Integrated noise `yLim` is the right axis), `markers`, `idealFloor`, `noiseFloor`, `windowView`,
  `windowCompare`, `windowed`, `windowAtF0`, `compare?`.
- `words: FigureWords` = `(key, params?) => string` over the keys of `lib/ui/i18n/fft.ts` and the new
  `fftFigure.ts`/`fftFigureNb.ts` (49 keys `fft.fig.*`, D25); the page passes its `t`.
- `options: { measure?(text, px), plot?: { width, height } }`: the label placement's text measure (the plotter's
  caption font: monospace, weight 600, at `px`) and the plot area in CSS px (default `fixedMeasure`, 720 × 380).
- `shownSpectrum(result, unit, scale)`: the spectrum in a unit, made once per (spectrum, unit, scale) and kept in a
  WeakMap by the spectrum (D13); a uniform axis `{ t0: 0, dt: df, n }`, so nothing else is copied. Its values equal
  `spectrumY`'s bit for bit (one loop, the same operations as `unitLevel`; `EPS_POWER` now exported by
  `lib/fft/dsp/spectrum.ts`).
- The figure: `createBaseFigure`, `theme: 'auto'`, `autoDualY: false`, `homeXLim`/`homeYLeftLim` = the old engine's
  limits, X labels with the unit in brackets (`Frequency [Hz]`, `Time [s]`), dB axes with `yTickFormat: 'plain'`.
  Colours are light-set slots of `DEFAULT_PALETTES`, so the scene shows Dark and HC by slot (P11). Cursors: off, at
  ⅓ and ⅔ of X (geometric on log X), for U3.

Files: `figure.ts` (Spectrum, Time, Harmonics, Integrated noise, the frame), `figureWindow.ts` (Shape, Response,
the windowed time, Window at f0), `figureLabels.ts` (`placeMarkerLabels`), `figureParts.ts` (types, words, colours,
`figureTrace`), `figureParity.ts` (the check against `buildPlotSpec`; goes with `engine.ts` in U2a-3).

## View → figure

| View | Traces | Markers, lines, spans |
|---|---|---|
| Spectrum | `primary` (CZT: the zoom's points), `cmp-<i>` per Compare result (their DFT/Welch), `win-at-f0` (dashed) | f0, f1, H2–H8, the worst spur (circle, triangle, diamond; labels placed); floors as refLines (dBFS only); `band`; `dc` (the DC bins left out of the noise, unlabelled) |
| Time | `signal`, `cm`; windowed: `signal-raw` (faint), `signal-windowed`, `win-env` (outline); Welch: `signal`, `segments` | `fft-span` (FFT window) |
| Harmonics | `harmonics`, `mode: 'stem'` with circles | — |
| Window, Shape | `win-rect`, `win-shape` (circles up to N = 128), `win-compare` | coherent gain and RMS lines |
| Window, Response | `win-freq`, `win-compare` | main lobe span, −3/−6 dB marks, the fundamental's 33 bins (only the middle one labelled), highest sidelobe line |
| Integrated noise | `density` (left, the view unit), `intnoise` (right) | `band` |

## Intended differences from `buildPlotSpec` (each named in its FIG row)

1. Axis units in brackets (`Time (s)` → `Time [s]`): the scene reads the bracket for ticks and captions (P12).
2. The floors are labelled on the plot, not in the legend (one trace + floors: no legend).
3. The DC bins left out of the noise are a shaded span (an excluded region, §5).
4. Harmonics are stems from 0 dBc: the plotter's bars and stems start at zero, so bars would hang from the top.
5. The Shape view's dots are the trace's circles, not 128 markers with captions.
6. The ±envelope is one closed outline and the Welch segment windows one trace joined along zero: the plotter has
   no per-trace legend switch (the old engine hid the second half from the legend).
7. Integrated noise: the cumulative curve on the right axis over the density on the left.
8. The compare title counts datasets, not the Window at f0 curve (the old title counted it).
9. No reduced series (P1b): every bin is a trace's value; the plotter's pyramid reduces when drawing.
10. dB traces carry no unit: `formatEng` prefixes any unit not in its list, so `-0.5 dBFS` would read
    `-500 mdBFS`. A plotter fix (skip units starting with `dB`) would let them carry it; not needed here.

## Checks

- `lib/fft/plot/figure.test.ts` (16 tests): parity per view (every unit and scale, log X, Window at f0, CZT, Compare
  of three, Welch 1 M, windowed time for DFT and Welch, Harmonics, Shape and Response with and without a compare
  window, short windows' dots, Integrated noise), the shown arrays bit for bit, the cache, the view limits, labels not
  overlapping or clipping at 720 × 380 and 340 × 220, the words in Norwegian.
- `npm run check` in `scripts/harness/fft`, group `fig` (`check-fig.mjs`): 20 cases × 6 aspects = 120 FIG rows, all
  PASS with values equal within 1e-9 relative; FIG-T two rows.

## Timing (FIG-T, Node, tone-coh-ideal: 524 289 bins)

The first build of a unit (its array, the pyramid the label placement reads, which the scene then reuses) 13–17 ms
median, 17–25 ms the worst of five units (≤ 30); a build with the unit cached 0.04 ms median (≤ 5). The per-bin
closure of `plotLevel` cost about 17 ms alone; the single loop halved it.

## For U2a-3

- Pass the page's `t` as `words`, `measure(text, px)` measuring in the scene's caption font
  (`600 ${px}px` + the mono family of `scene/displayOverlay.ts`), and `plot` = the analog subplot's rectangle from
  the layout; rebuild on resize (a cached build costs 0.04 ms).
- Draw with `renderPlotBaseCanvas(ctx, traces, figure, w, h, { isSiteDark: shade })`, shade from `useTheme`.
- Load the scene with `await import` (notes-U2a-1 "Weight"); `figure.ts` itself imports only `traceData.ts`,
  `data/draw.ts`, `data/timeAxis.ts`, `figureDefaults.ts` and `types.ts` of the plotter.
- The scene draws a callout with `labelDx`/`labelDy` with a dashed leader (its sign of a moved label); a plotter flag
  for "placed, not moved" would keep it solid. `formatEng` and dB units: point 10 above.
- The English words `fftFigure.ts` are registered in `lib/ui/i18nRegister/fft.ts` with the others (the i18n module
  test asks every module to be registered; Norwegian lazily): about 1.1 kB gzip of B-JS's 3.3 kB room, which the
  removal of `engine.ts` gives back.
- Remove `engine.ts`, `windowSpecs.ts`, `figureParity.ts` and the FIG group with them (or keep FIG's figure checks
  without the old side).
