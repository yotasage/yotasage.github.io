# FFT tool: notes from S0 (survey)

Step S0 of [milestones.md](milestones.md), 2026-12-07, on `fft` at `6825b02` in the worktree `E:\repos\yotasage-fft`.
A research step: docs only, no product code changed. Each section answers one item of the step.

## 1. The Suspected rows

| Row | Result | Evidence |
|---|---|---|
| E37 worker crash | **Verified.** `onerror` rejects every pending request and sets `workerFailed` (`client.ts:101-108`); `FftTool.tsx:263-265` swallows the rejection under the wrong comment "Fallback already handled inside runAnalysisAsync". So the running analysis is lost: the wait ends, the plot keeps the previous result until the next setting (which then runs on the page); the Coherent setup's fit shows "no signal" (`CoherentSetup.tsx:133`); a plotter send being received in the worker is neither ended (`receiver.bad()` is not called) nor listened for again on the page | code read |
| P11 High Contrast | **Measured.** The site theme is `localStorage['site.theme']` (`light`, `dark`, `hc`; `lib/ui/theme.tsx` `ThemeProvider`, applied as `html[data-ds-theme]`), so an init script that sets it before load works (the review's failure was setting it after the page had read it). With `hc` the page background is `rgb(0, 0, 0)` and the plot canvas `(255, 255, 255)` at its corner and middle; Dark the same over `rgb(9, 9, 11)`. No file in `components/Fft/` calls `useTheme`; the plot's `plotTheme` state starts at `mpl-grid` (`FftTool.tsx:100`) | production build, screenshot `04-arrive-1440-hc.png` |
| P14 slow devices | **Wrong.** The review's 16.5 ms per hover was the frame interval of its loop (one `requestAnimationFrame` per move), not the work. Measured with CDP `Performance.getMetrics` (`TaskDuration` over 60 dispatched moves on the 1 M Welch spectrum): 1.2 ms per move at 1× CPU, 5.9 ms at 4× (1440×900), 4.9 ms at 4× (390×844), no long task, 60 frames per second kept. The structure (React state per move, whole `PlotStage` render) is still U2b's to replace, but it does not stutter today | production build |
| P32 Compare blocking | **Measured (blocking).** Two 1 M-sample WAVs open (both selected in Compare), switching to Compare: one long task of 182–186 ms at 1× CPU, 784–796 ms at 4×, no wait shown (`fft-wait` absent); with Compare open, a changed window runs it again (150 ms). It is O(record), so about ten times that at 10 M samples | production build |

No Suspected label is left in findings.md or findings-page.md. P31's row has the production numbers added.

## 2. Measurements on a production build

Machine: the workstation (AMD Ryzen 9 7950X, 31 GB, Windows 11), Node 26.12.1. Build: `next build` (Next.js
16.4.6, plain, not the static export; passed first time) in the worktree, served by `next start -p 3029`.
Browser: Edge 158.0.4370.61 headless through `playwright-core` from the plotter harness's `node_modules`. Fixtures:
two generated 1 048 576-sample 16-bit mono WAVs at 1 MS/s (12 345.6 Hz and 23 456.7 Hz tones, −60 dB second
harmonic, seeded noise). Scripts and results (not in the repo): scratch `s0/s0measure.mjs`, `s0/s0hover.mjs`,
`s0-results.json`, `s0-hover.json`; six screenshots ≤ 1000 px.

| What | Review (next dev) | Production (S0) | 4× CPU (S0) |
|---|---|---|---|
| Arrival to settled, 1440×900 | 1612 ms | 1123–1319 ms (3 runs) | 2267 ms |
| Long tasks on arrival, 1440 | 61, 370, 92, 65 ms | 1–2 tasks: 62+79, 61+55, 57 ms | 92, 92, 243, 179, 70 ms |
| Long tasks on arrival, 390×844 | — | 54 ms | 91, 91, 241, 168, 68 ms |
| Plot (canvas) share of 1440×900 | 39.1 % (938×540 at y 246) | 39.1 %, same box | — |
| Plot share of 390×844, first view | 0 (canvas at y 2065, 330×320) | 0; canvas at y 2065, 330×320 = 32 % of the window once scrolled to | — |
| Page height 1440 / 390 | 1912 / 3867 px | 1912 / 3867 px | — |
| Open the 1 M WAV (pick → settled) | 513 ms | 504–512 ms | 635–649 ms |
| Its analysis (`data-ms`, Welch, worker) | 155 ms | 147–153 ms | 154–160 ms (worker unthrottled) |
| Long tasks while opening | none | none | one 66–71 ms |
| Hover, main-thread work per move | "16.5 ms a frame" (see P14) | 1.2 ms | 5.9 ms (1440), 4.9 ms (390) |
| Compare with two 1 M records | — | one 182–186 ms task, no wait | 784–796 ms |

CPU throttling applies to the page's thread only, so the worker's analysis time stays the same at 4×. The build
left `next-env.d.ts` unchanged.

## 3. Module map

Written: [modules.md](modules.md) (one line per file of `lib/fft/`, `components/Fft/`, `pages/fft/`, the three
styles, the i18n files, the FFT side of `lib/waveforms/` and the harness scripts). The FFT lines of
`docs/plotter/modules-handoff.md` (its `lib/fft/data/handoff.ts`, "The FFT tool's side of long records", Coherent
setup, window view FW1/FW2, the FFT tool's waits) are replaced there by one pointer. Notes for later steps:
`lib/plotter/` imports `lib/fft/types.ts` (`ResolvedWindowKind`: types.ts, specConfig.ts, harmonics.ts,
spectrogram.ts), `lib/fft/dsp/windows.ts` (harmonics.ts, spectrogram.ts) and `lib/fft/dsp/fft.ts` (spectrogram.ts),
so A1's move to `lib/dsp/` changes those imports and runs the plotter's checks. The shell's `data-*` attributes are
read by the plotter's `sendfft`, `waits3` and `realfiles` areas: a page step that renames them updates those scripts.

## 4. Backlog

`docs/backlog/fft.md` made (header only). BL225 (→ A3), BL228 (→ N1), BL229 (→ the whole plan) and BL230 (→ U2 and
U5) removed from `docs/backlog/plotter.md`, the move recorded in `done.md`, the index lists `fft.md`. Next free stays
BL238. The index's counts were corrected while there (plotter 8, Smith chart 21 rows as its file holds; total 182).

## 5. The renderer seam (D15): verdict **small seam**

**What is bound to what.** The plotter's drawing has three levels:

1. **Display list and its writers** (`scene/list.ts`, `canvas.ts`, `svg.ts`, `pdf.ts`, `steps.ts`): take a
   `DisplayList` only. Imports: `richText`, `escape`, `fonts/*`, `render/ctx`. Fully reusable as they are.
2. **The semantic figure** (`scene/figure.ts` `buildFigure(doc, view, data, size, theme)`, `display.ts`
   `toDisplayList`, `displayPlot.ts`, `displayOverlay.ts`, `export.ts` `exportDisplayList`/`exportFigure`, and the code
   writers `tikz.ts`, `matplotlib.ts`, `code.ts`) take a `FigureConfig` (`types.ts:307`), a `CursorState` and
   `ResolvedTrace[]`. A `ResolvedTrace` may be **built from bare arrays** (`axis`, `values`, `transform` optional;
   `traceData.ts` `makeTrace`, `arrayAxis`; the render fixtures do this) or from a `UniformAxis { t0, dt, n }` with a
   `Float32Array`/`Float64Array` of values. Its reduction (`traceSeries` → `data/draw.ts` `drawSeries` over
   `data/pyramid.ts` `getPyramid`, built on first use and cached per array) is plain code on any thread. **Nothing in
   this level needs the data worker, `DataCore`, `PlotDataset` or the plotter's session**: `render/base.ts`
   `renderPlotBaseCanvas(ctx, traces, figure, w, h, opts)` draws on the page, and the exporters
   (`exportSvg.ts`, `exportPdf.ts` with `@cantoo/pdf-lib` on use, `exportCode.ts`, `exporters.ts` PNG,
   `exportSteps.ts` bundle) take the same `(traces, figure, cursors, …)`. The data core only calls them.
3. **The page** (`components/Plotter/`: stage, gestures, Export dialog, parity notes): not reusable as is; U2b, U3
   and E1 take the patterns or a shared component, not U2a.

`ticks.ts` is pure (only a type import). `exportPresets.ts` is pure but stores under the plotter's key
(`ys.plotter.exportSetup.v1`). `resolvePlotTheme(choice, siteShade)` (`types.ts:702`) already returns
`HC_PLOT_THEME` for `'hc'` and `dark-scope`/`mpl-grid` for `auto`: P11 is solved by passing the site theme.
`renderPlotOverlayCanvas` (`engine.ts:59`: crosshair, A/B cursors, badges, markers) takes the layout, `TraceInfo`,
the figure and cursors: usable by U2b/U3.

**What does not fit yet** (the seam U2a adds, each small, with the plotter's `npm run check` and golden tests):

- **Log X reduction.** `drawSeries` makes linear columns (`width = (xMax − xMin) / columns`, `data/draw.ts:367`)
  even on a log X axis, so on a 0–500 kHz spectrum drawn log the decades below a few kHz fall into one or two
  columns. Add `DrawWindow.logX` (columns equal in log10 X; each column's index range by binary search as today,
  min and max from the pyramid) and pass `xd.log` from `displayPlot.ts` `seriesItems`, `fillItems` and the hover path
  (line 641) and from `code.ts` `seriesColumns`. The plotter's Bode and transfer plots gain the same. Peaks are kept
  either way (min/max per column; dB is monotonic in power).
- **Figure defaults without the readers.** `createBaseFigure` lives in `presets.ts`, which imports the VCD reader
  and `data/dataset.ts`. Move it to `lib/plotter/figureDefaults.ts` (re-exported by presets.ts).
- **Export setup storage key.** `loadSetup(key = EXPORT_SETUP_STORAGE_KEY)` / `saveSetup(s, key)` so the FFT tool
  keeps `ys.fft.exportSetup.v1`.
- **Bundle weight (measure, then decide).** `scene/figure.ts` imports `features.ts` (curve fits, the four protocol
  decoders) and `worker/eyeFold.ts` (eye persistence, sliced eye) statically, about 70 kB of source the FFT never
  draws. U2a measures the FFT chunk; if it costs more than P2's budget allows, it turns those into hooks the plotter
  registers (`registerSceneFeatures({ fit, decode, eye })`), a change inside `lib/plotter/scene/` only.

Not needed in U2a: marker label placement (the FFT builder computes `labelDx`/`labelDy` for its harmonic and spur
markers with `size.measure`, so labels do not overlap or clip, P12); a conditions caption under the plot (D24) is
an E1 addition to the scene (`FigureConfig.caption`, drawn by every writer, one parity row).

**The shape for U2a.**

- `lib/fft/plot/figure.ts` (new; the FFT figure builder, framework-free):
  `buildFftFigure(result: AnalysisResult, view: FftView, words: (key) => string): { figure: FigureConfig; traces:
  ResolvedTrace[]; cursors: CursorState }` with `FftView = { tab, yUnit, xScale, xLim, yLim, markers, idealFloor,
  noiseFloor, windowView, windowCompare, windowed, windowAtF0, compare?: AnalysisResult[] }`. Per tab:
  - Spectrum: one analog trace per result on a `UniformAxis { t0: 0, dt: fs/N (or the Welch segment's), n: N/2+1 }`
    with the chosen unit's values (D13: one power array, the unit derived; the builder makes the shown array once per
    unit and caches it by the result); floors as `refLines` (labelled), the band and excluded regions as `spans`,
    tone, harmonics and spurs as `markers` (shape and colour by kind, offsets from the builder's own placement),
    "Window at f₀" as a second trace; `xScale` and log ticks from the figure.
  - Time: the record (or the time plot's min/max) and the windowed overlay as traces; the FFT span as a span.
  - Harmonics: `mode: 'bar'` (or stems) over harmonic order with labels.
  - Window (Shape, Response) and the window compare: traces and markers from `windowView`, as `windowSpecs.ts` does
    today.
  - Integrated noise: the cumulative curve on `yRight`.
  Titles, axis labels and legend names through `words` (D25). The theme is `'auto'`; the site theme is passed as
  `SiteShade` at draw time.
- Drawing: `renderPlotBaseCanvas(ctx, traces, figure, w, h, { isSiteDark: shade })` on the page (or the FFT worker
  with an `OffscreenCanvas` later); the hover and cursors through `renderPlotOverlayCanvas` in U2b/U3.
- Exports (E1): `exportPlotSvg`, `exportPlotPdf`, `exportPlotTikz`, `generateMatplotlibCode`, the PNG steps, with
  `exportPresets.ts` (own key); the FFT's `plot/exporters.ts` and `plot/engine.ts` are removed when every view is
  drawn (U2a's done-when compares series and markers per view against today's `buildPlotSpec`).
- Seam files changed in `lib/plotter/`: `data/draw.ts` (+`logX`), `scene/displayPlot.ts`, `scene/code.ts`,
  `figureDefaults.ts` (new) with `presets.ts`, `exportPresets.ts` (key parameter); optionally `scene/figure.ts` and
  `scene/features.ts` (hooks). Checks: the plotter's `npm run check`, `render.test.ts` goldens (a fixture with log X
  changes on purpose and is rewritten with the reason), `scene.test.ts`, `svg/pdf/code/parity` tests, and the `ui`
  areas `spec`, `bode`, `export`, `pubfont`, `presets`.

D15 stays Chosen with S0's verdict: reuse, with the small seam above; nothing is copied.

## 6. Reference tools on the workstation

| Tool | Found | Note for S1 |
|---|---|---|
| Python | `C:\Python314\python.exe` 3.14.4 (also `py -3.12`) | numpy and scipy are in the **user** site-packages (`%APPDATA%\Python\Python314\site-packages`), which `python -I` hides: run the reference scripts with `python -E -P` (no environment variables, no script folder on the path, user site kept), from the harness folder |
| numpy, scipy | 2.4.4, 1.17.1 | |
| MATLAB | `C:\Program Files\MATLAB\R2023a\bin\matlab` (R2023a Update 2, 9.14.0.2254940) | `matlab -batch` works (about a minute to start) |
| Signal Processing Toolbox | **Installed and licensed** (`license('test','Signal_Toolbox')` = 1); also DSP System, Control System, Curve Fitting, Statistics and Machine Learning | `snr`, `sinad`, `thd`, `sfdr`, `toi`, `pwelch` available for `ref-matlab.m` |
| Ports | 3029 and 3030 free before S0's server; 3029 freed again after | |

## 7. The owner's DAC signals (Q5, D31)

From `E:\OneDrive - NTNU\MEAS\notes.txt` (read by exact path), the two test-files docs, and the `.FXM` headers read by
exact name (the 684-byte XML only; data files only `stat`-ed for size). Every capture is an R&S RTB2004 `.FXM` +
`.FLT` pair: REAL32 little-endian volts, 10 000 000 samples (40 MB), no header in the data file. The DAC is 6 bits
(GP0–5, 64 levels), clocked at 25 MS/s from a buffer of 4–200 000 samples (the RC32504A clock), so a sine's frequency
is 25 MHz / (samples per period). C3 is J5 (P), C4 is J6 (N), one acquisition per pair; C3 − C4 is the differential.

| Files | What | Rate, span | For a spectrum |
|---|---|---|---|
| WFMSS12/13 | sine "SIN 10000": 10 kHz (2500 samples), LBS=1, RST=1, CDS0=1, IRS=0 | 1.25 GS/s, 8 ms (80 periods) | **Yes** (P, N, P − N) |
| WFMSS14/15 | sine 25 kHz (1000 samples) | 1.25 GS/s, 8 ms (200 periods) | **Yes** |
| WFMSS16/17 | sine 50 kHz (500 samples); plotter test-files.md: the differential pair, never re-aligned | 1.25 GS/s, 8 ms (400 periods) | **Yes**, the main fixture (as `ui-realfiles`) |
| WFMSS18/19 | sine 99 206.352 Hz (252 samples), U10 30.98 °C | 1.25 GS/s, 8 ms | **Yes** |
| WFMSS20/21 | sine 201 612.906 Hz (124 samples) | 1.25 GS/s, 8 ms | **Yes** |
| WFMSS22/23 | sine 347 222.219 Hz (72 samples) | 1.25 GS/s, 8 ms | **Yes** |
| WFMSS24/25 | sine 125 Hz (200 000 samples) | 625 MS/s, 16 ms (2 periods) | Weak (2 periods, 62.5 Hz bins); good for a sine fit and N1's decimation |
| WFMSS03/04, 08/09 | fixed code 32, AC coupled (03/04 LBS=0, ±25/±50 mV range; 08/09 LBS=1, ±5 mV): op-amp chopping at 200/400 kHz, 25 MHz clock spikes under 3 mV | 1.25 GS/s, 8 ms | **Yes** for the noise floor and spur hunting (N8), no tone |
| WFMSS01/02, 10/11 | DC coupled, LBS=0 and LBS=1, no signal named | 1.25 GS/s, 8 ms | Unknown content; a spectrum of whatever was playing |
| WFMSS05, 06 | DAC core clock, DAC data clock (C2) | 2.5 GS/s, 4 ms | Yes for clock spurs and phase noise (N6), not a DAC output |
| WFMSS07 | N0 node and U19 (C2), 0.25–0.35 V range | 2.5 GS/s, 4 ms | Bias noise spectrum |
| WFMSS26/27 | RAMP 125 Hz, digital bits D0 and D1 (C2), ±5 V | 2.5 GS/s, 4 ms | No (logic levels of two data bits) |
| WFMSS01–04 `.BXM`/`.BIN` | UINT16 codes of the same captures (01, 03, 04: 20 M samples; 02: 1258) | | As their `.FLT` |
| WFMSS01.CSV, WFMSS02.CSV, WFMSS01_VIS.CSV | the scope's CSVs (01: 39.9 MB; VIS: C3 and C4, 125 000 rows at 4.8 ns) | | VIS: a short pair, yes |
| A0.CSV, B0.CSV | HMC8012 multimeter logs: P and N of the same DAC as a slow staircase, 1 reading per second, 64 levels of 1350 s | 1 S/s, about 39 h | **No** (a staircase, the INL & DNL analyser's) |

The sine captures are not coherent with the scope's clock (separate clocks), so they test the non-coherent path
(D7, D8, A2b) and the decimation of N1 (at 1.25 GS/s a 50 kHz period is 25 000 samples). A 6-bit DAC's ideal SINAD is
about 37.9 dB, a useful sanity value. One header detail: `WFMSS01.FXM` names its source `C3`, while the plotter's
test-files.md lists `WFMSS01.CSV` as `C2 in V`; the two may be different saves, so S1 reads the source from the header.

## 8. The FFT scripts in the plotter's harness

| Script (area) | What it checks | Decision |
|---|---|---|
| `ui-fft.mjs` (`precision`) | the plotter's 32-bit setting; Send to FFT opens `/fft/main` | **Stays** (the plotter's side) |
| `ui-fftwindow.mjs` (standalone; not in `ui.mjs`'s list) | FW2's window view on a generated `.npy` | **Moves** in S1 to the FFT area `window`; removed from the plotter's harness and its module map |
| `ui-fftcoherent.mjs` (standalone) | the Coherent setup panel | **Moves** in S1 to the FFT area `coherent` |
| `ui-sendfft.mjs`, `ui-sendfft-pair.mjs` (`sendfft`, `sendfftnb`) | Quick and Advanced sends, ranges, reduction, pairs; asserts on the FFT shell's `data-*` | **Stay**; **mirrored** by an FFT area `receive` (a send arriving, the dataset, the pair as Diff, the note) with the FFT harness's selectors, so FFT page steps check their own end |
| `ui-waits3.mjs` (`waits3`, `waits3nb`) | the send's waits (plotter) and the FFT tool's read and Welch waits | **Split** in S1: the read-a-40 MB-WAV and Welch wait part moves to the FFT area `waits`; the send's waits, "Receiving … from the plotter" included, stay |
| `ui-realfiles.mjs` (`fftPair`) | the owner's C3/C4 pair opened in the FFT tool | **Stays; mirrored** by an FFT area `realfiles` (D31, §7's files) |

When a page step renames the FFT shell's test ids, it updates the plotter scripts that stay in the same commit.
