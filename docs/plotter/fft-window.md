# FFT tool: seeing the window (plan)

Asked by the owner on 2026-12-07: show the window the FFT tool actually uses, its effect on the time-domain signal, and
anything else that helps understand it. Before this, the Time tab drew the raw signal with a shaded "FFT window" span
(the record, not the window's shape), the Window tab drew only |W(f)| (`buildPlotSpec` in `lib/fft/plot/engine.ts`),
and `WindowMetrics.shapeX/shapeY` (`lib/fft/dsp/windows.ts`) were computed but never drawn.

Built in two steps, each by one agent, each committed on branch `plotter`: **FW1** engine (data, figures, plot specs,
unit tests; no page), **FW2** page (controls, figure strip, texts EN/NB, browser harness, docs). Notes FW1 leaves for
FW2 go in `docs/plotter/notes-FW1.md`.

## What the visitor gets

1. **Window tab, two views** (a small pill switch in the plot controls, `Shape` | `Response`, default Shape):
   - **Shape:** w[n] of the window in use over the record (x: sample 0…N−1, or the segment length L in Welch, title
     says "each of K segments"), exact values of the real window sampled at ≤ 1 024 points (dots on the line when
     N ≤ 128). Dashed lines at the coherent gain (mean of w: the share of a tone's amplitude kept) and at the rms
     of w (√(S2/N): the share of noise power's root kept), each labelled. Rectangular drawn faintly at 1 for reference.
   - **Response:** |W(f)| in dB over ±16 bins (fix today's mismatch: data covers ±12, axis ±16), with the highest
     sidelobe line (kept), the −3 dB and −6 dB widths and the first-null main-lobe width as labelled spans or marks,
     and **where the fundamental's DFT bins fall**: one marker per integer k in −16…16 at k − δ, where δ is the
     fundamental's fractional bin offset (refined tone frequency × N / fs minus its nearest integer), with the
     response evaluated exactly there (DTFT of the prototype, not interpolated). Coherent sampling puts every marker but
     the centre on a null; δ = 0.5 shows the scalloping loss and the leakage skirt. Markers below the axis floor are
     drawn at the floor or left out (pick one, say which).
   - **Compare with** (a select, default none): a second window's shape or response drawn dashed in a second colour,
     with its own parameters from the setup (Kaiser β etc.).
   - **Window figures** strip under the plot (both views): Harris's table for the window in use, at the record's N
     (Welch: L): coherent gain (linear and dB), ENBW (bins and Hz = ENBW · fs/N), −3 dB width and −6 dB width (bins),
     scalloping loss (dB), worst-case processing loss (dB = 10·log10 ENBW + scalloping loss), highest sidelobe (dB),
     main-lobe half width to first null (bins), overlap correlation at 50 % and 75 % (and at the Welch overlap in
     use). Each with a one-sentence tooltip in plain words. Cite Harris1978 (already in `references.bib`).
2. **Time tab, "Windowed"** (a checkbox in the plot controls, default off; when on, the view zooms to the FFT span):
   - DFT and CZT: the signal over the span as the transform sees it, x[n]·w[n] (min-max decimated, ≤ ~1 800 points),
     over the raw signal drawn faintly, and the window's envelope ±w[n]·peak|x| dashed.
   - Welch: each segment's window (scaled to peak|x|) as faint curves over the raw signal (every segment up to 64,
     then a note "showing 64 of K"), with "K segments of L samples, X % overlap" in the title; segments are
     detrended before windowing, so x·w is not drawn.
3. **Spectrum tab, "Window at f₀"** (a checkbox in the spectrum controls, default off; DFT and Welch only, hidden for
   CZT): |W(f − f_tone)| over ±16 bins around the fundamental, dashed, placed so its value at the peak bin equals the
   peak bin's level, in the y unit shown (dB units: add dB; linear units: multiply). The leakage skirt of a
   non-coherent tone then lies on it.

## Rules

- No extra full-length allocations: the analysis already makes w for N (up to 2^20 and more on long records); the
  time overlay is built where that w exists (or from a sampled evaluation), never a second `generateWindow` of N.
  A 10 M-sample analysis must not get more than ~5 % slower.
  The compare window and the window facts use a prototype of ≤ 4 096 points when N is larger (the figures converge;
  ENBW at 4 096 differs from N → ∞ by < 0.1 %).
- Files stay under 40 kB: `lib/fft/plot/engine.ts` (32.7 kB) and `lib/fft/metrics/analyze.ts` (31.6 kB) get only
  small hooks; new code goes in new files (`lib/fft/dsp/windowFacts.ts`, `lib/fft/metrics/windowView.ts`,
  `lib/fft/plot/windowSpecs.ts`, names may change).
- Exports (PNG, SVG, PDF, TikZ, Matplotlib) take whatever `PlotSpec` is shown, so every new view must be a plain
  `PlotSpec` (add fields to `PlotSpec` only if the exporters in `lib/fft/plot/exporters.ts` draw them too).
- EN/NB texts in `lib/ui/i18n/fft.ts`; plot titles follow the existing pattern in `engine.ts`.

## Status

| Step | Scope | State |
| --- | --- | --- |
| FW1 | engine, figures, specs, tests | done ([notes-FW1.md](notes-FW1.md)) |
| FW2 | page, harness, docs | done (As built below) |

## As built (FW2)

The page has what the plan lists, with these differences: the plot titles and series labels stay in English, as every
other plot title of the tool (`engine.ts`), and only the page's controls, the figure strip, its tooltips, the window
line and the theory sentence are in English and Norwegian. The four new options live in `FftTool.tsx` with the other
plot toggles, which are not persisted either (not in the settings link or `localStorage`). The strip cites Harris
(1978) as the full IEEE reference line (`Reference` from `components/Bibliography.tsx`, from the `references` the page
already loads in `getStaticProps`) rather than a numbered `bib.cite`, since the Window tab has no reference list of
its own to number into. Its tile labels are not upper case (the KPI tiles' style otherwise), so "dB" reads right.
One engine fix the page showed: a plot title wider than a phone's canvas (the Response title with δ) was cut off at
both edges; `drawCanvasTitle` in `engine.ts` now centres it on the canvas, shrinks it and wraps it to two lines.
The "Window at f₀" curve covers ±16 bins, so on a full-span linear spectrum of a long record it lies on the tone's
line (±16 of 32 768 bins at N = 65 536); its skirt is plain to see on short records (a few thousand samples), and the
spectrum plot has no zoom yet. Checked by
`scripts/harness/plotter/ui-fftwindow.mjs` (all checks pass; since FFT step S1b `scripts/harness/fft/ui-window.mjs`,
area `window` of the FFT harness's `npm run ui`).
