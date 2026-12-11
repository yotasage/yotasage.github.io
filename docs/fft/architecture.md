# FFT tool: architecture

## 1. The code today (2026-12-07, `b2d0858`)

| Layer | Files | What it does |
|---|---|---|
| Page | `pages/fft/main.tsx` (site `ToolHeader`, four workspaces), `components/Fft/FftTool.tsx` (about 30 `useState`s: data, setup, plot toggles, presets, handoff), `DataPanel`, `SetupPanel`, `PlotStage` (canvas, tabs, KPI strip, exports), `ResultsAndChecks`, `CoherentSetup`, `CompareWorkspace`, `TheoryWorkspace`, `WindowFigures`, `FftWait` | All state in one component; every change re-renders the workbench (P48) |
| Settings | `lib/fft/state/settings.ts` | Setup type, `sanitizeSetup`, the `#s=` link (solid), saved presets in `localStorage` (not sanitised, E38), the `/simsetup/main` link |
| Data | `lib/fft/data/open.ts` (A3: every file and paste through the plotter's readers in `lib/waveforms/`, pairs, errors with line and column), `signal.ts` (columns, defaults, the signal), `timegrid.ts` (resampling once per dataset and rate, anti-alias filter), `presets.ts` (6 examples), `handoff.ts` (Send to FFT) | Fixed in A3 (E20–E26) |
| DSP | `lib/fft/dsp/fft.ts` (radix-2, Bluestein, CZT), `windows.ts`, `windowFacts.ts` (exact), `spectrum.ts` (scaling, Welch), `coherent.ts`, `coherentRecord.ts`, `progress.ts` | Two window-facts paths (E2); copies in the plotter (E44) |
| Metrics | `lib/fft/metrics/analyze.ts` (`runAnalysis`, about 720 lines), `report.ts` (checks C1–C12), `windowView.ts`, `analysisPlan.ts` (cost model) | Wrong numbers E10–E17 |
| Worker | `lib/fft/worker/dspWorker.ts`, `client.ts` | Holds the last 3 datasets; results cloned (E33); no cancel (E34); N < 8192 on the page (E35) |
| Plot | `lib/fft/plot/engine.ts` (Canvas 2D, matplotlib look), `windowSpecs.ts`, `exporters.ts` (SVG, PDF, TikZ, matplotlib each on its own) | No zoom or pan (E28); exports differ (E31, E32) |
| Exports | `lib/fft/export/results.ts` | CSV, JSON, LaTeX, Markdown |
| Waits | `lib/fft/waits.ts` on `lib/waits/` | Good (O3c) |

## 2. Target overview

```
page (React)                          analysis worker                         shared
────────────                          ───────────────                         ──────
studio shell (plotter tokens)   ──►   dataset store (records once,      ◄──  lib/waveforms/ readers (streamed)
store: setup, signal, plot,           32/64-bit, resample cache)
  markers, undo, autosave       ◄──   analysis jobs (sliced, cancel,   ◄──  lib/dsp/ FFT plans, windows,
FFT figure builder → plotter          progress)                              window facts, tone metrics,
  scene → plotter renderer             result: power (transferred),            sine fit
cursors, markers, readouts            metrics, checks
export dialog → plotter exporters     units and reductions on request  ◄──  lib/plotter/scene/, render/, ticks,
                                                                              exportPresets (shared, unchanged
                                                                              for the plotter)
```

## 3. Shared DSP core `lib/dsp/` (A1, A2b; D4)

| Module | Exports (planned) |
|---|---|
| `fft.ts` | `fftPlan(n)` (radix-4/2 with 3 and 5 factors; Bluestein plan cached per n for the rest), `realFft(plan, x, out)` (packed half-length), `czt`, sliced variants as generators (`fftSteps`), `stageDone` progress hooks |
| `windows.ts` | `windowCoeffs(kind, n, params)` equal to scipy periodic (Chebyshev fixed, I0 by series), cached |
| `windowFacts.ts` | today's `lib/fft/dsp/windowFacts.ts` (FW1) moved, with its tests: Harris's figures on the exact DTFT; `responseAt(kind, params, δ)`; the bins a tone needs above a floor (D8) |
| `tone.ts` | `fitToneBin` (prototype fit), `sineFit3`, `sineFit4` (IEEE 1057), `foldFrequency` |
| `metrics.ts` | bins of DC, tone and harmonics from the response (D8), noise fill (D9), SNR/SINAD/THD/SFDR/ENOB/IMD, spur rule (D11), overlaps (E15) |
| `welch.ts` | segment layout (smooth lengths), detrend, averaging modes |
| `limits.ts` | every clamp the settings and the engine share (E39) |

The plotter's `harmonics.ts`, `spectrogram.ts` and `fftSliced.ts` call these; the INL & DNL analyser's ADC steps do
too. `lib/fft/dsp/` keeps only what is the FFT tool's own (coherent setup search, progress plan).

## 4. Data and worker (A3, P1; D12–D14)

- Files are read by `streamWaveform` in the worker (as the plotter's data core does), into a dataset store keyed by an
  id; pasted text by `loaders.ts`. RTB pairs by `pairRtbFiles` + the pair reader. Plotter sends arrive as today
  (IndexedDB or the channel, acked) and go straight into the store.
- **Protocol** (checked like the plotter's `checkRequest.ts`): `open`, `paste`, `receive`, `drop`, `analyse(setupKey)`
  → progress messages → `result`, `cancel(jobId)`, `series(view, unit, columns)` (the reduced plot series for a view),
  `query(f)` (the exact bin value and the peak in a column for hover and cursors), `bandPower(f1, f2)`.
- A job checks a cancel flag between slices; a new `analyse` cancels the previous one of the same panel.
- Fallback: without a worker, the same core runs on the page in slices with `setTimeout` yields.

## 5. State, undo and storage (U1a; D18–D21)

- One store (reducer with selectors; the plotter's `usePlotterSession` pattern) holding: `setup` (analysis),
  `signal` (columns, mode, gain, offset), `plot` (view kind, unit, scale, theme, legend), `markers` and `cursors`,
  `datasets` (metadata), `view` (limits, outside undo), `ui` (panels).
- Undo entries are labelled commits of `setup`, `signal`, `plot` and `markers`; drags are gestures (begin, update,
  commit; Escape cancels) as the plotter's B2.
- Autosave: settings and markers as small JSON; datasets natively in IndexedDB (the plotter's storage pattern), recent
  files with a spectrum thumbnail; restored on "Continue". `localStorage` keys `ys.fft.*`; old `fft:presets` read once
  and sanitised (E38).
- The settings link (`#s=`) carries everything but the samples (P27), says so when opened, and stays within 4 KiB.

## 6. Plot (U2a, U2b; D15–D17)

- `lib/fft/figure.ts` builds a plotter scene figure from a result and the plot state: the series (reduced per pixel
  column with peaks kept, log or linear X), markers for f₀, harmonics and spurs, the floor lines, the window views
  (FW1/FW2's specs ported), titles and labels through the translator, theme from the site theme.
- The plotter's renderer draws it on the page's canvas (or an `OffscreenCanvas` where the plotter does); the crosshair,
  cursors and badges draw on the overlay outside React; the view's limits live in the store's `view`.
- S0 checks how tightly `lib/plotter/scene/` and `render/` are bound to the plotter's data core and figure types; U2a
  makes the seam in `lib/plotter/` if needed (D15), with the plotter's checks green.

## 7. Exports (E1, E2; D24)

The scene's exporters (SVG, PDF with embedded fonts, PNG, TikZ, matplotlib) and `exportPresets.ts`; the conditions
caption is part of the figure. Results (CSV, JSON, LaTeX, Markdown) and a one-page report (PDF and HTML: figure,
metrics with conditions, checks, harmonics and spurs) from one result model, so every format shows the same numbers
(A-EXPORT).

## 8. Target module layout

| Folder | Holds |
|---|---|
| `lib/dsp/` | shared DSP core (§3) |
| `lib/fft/engine/` | `analyze` split by stage: record (clean, stats, resample), spectrum, tone, metrics, two-tone, interleave, checks |
| `lib/fft/worker/` | protocol, store, jobs, client |
| `lib/fft/state/` | store, undo, link, autosave, presets |
| `lib/fft/figure/` | the scene figure builder and window views |
| `lib/fft/export/` | results and report |
| `lib/fft/coherent/` | the coherent setup search and record fit |
| `components/Fft/` | shell, toolbar, Inspector sections, results rail, plot stage, dialogs, start screen |
