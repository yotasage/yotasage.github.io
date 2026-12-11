# Notes from step P2: first-load trim, opening a WAV, and two harness gaps

**Done**: B-JS 225.6 kB gzip (target ≤ 251.5, S1c 335.3; 363.8 at the start of P2), B-OPEN-WAV 1.43 s (≤ 1.5 s;
1.67 s at the start), B-LONG judged without the first PDF export (B-LONG-PDF, XFAIL [E1]), and a `ui` check for a lost
worker, which found that a worker lost while idle left its files on the list (fixed). Phase 2 ("never stutters") is
done. Files in [modules.md](modules.md).

## 1. What moved behind first use

Found with a production build with browser source maps (a temporary `next.config.mjs` with
`productionBrowserSourceMaps` and its own `distDir`, removed after), each first-load chunk's sources listed.

| Part | How it loads now |
|---|---|
| KaTeX (77 kB gzip, the largest) | the metric info dialog's formula and the Theory workspace, through `components/Fft/lazy.tsx` (`next/dynamic`, `ssr: false`) |
| Compare, Examples (with every tool's example words, `toolExamples1/2`), Theory, Coherent setup, the Window tab's figures | `lazy.tsx`; "Loading…" after 150 ms (`FftLazyLoading`, `fft-lazy-loading`) |
| Figure writers and fflate; the results' CSV/JSON/LaTeX/Markdown writers | `await import` at the first save (PlotStage `loadExporters`, ResultsAndChecks `loadResults`) |
| The page's own receiving of a plotter send (`fftChannel`, `handoffStore`, `sendFft`, `plotter/types`) | `lib/fft/data/receivePage.ts`, loaded when the worker hands over a send, or at once without a worker; the worker listens itself, so a tab that never receives never loads it |
| Norwegian words (`fft`, `fftData`, `fftWaits`) | split into `*Nb.ts` and loaded by `registerI18nNbLoader` when Norwegian is chosen (the plotter's P5); the Examples tab label is `fft.ws.examples` now, so the tab bar needs no example words |
| Node's `Buffer` polyfill (6 kB gzip) | gone: `lib/fft/state/settings.ts` named `Buffer` in a fallback for runtimes without `btoa`/`atob`, which made Turbopack ship the polyfill |

B-JS per chunk (gzip kB; the six chunks shared with `/` are 127.5 kB with the build manifest, unchanged):

| Chunk (main sources) | Start of P2 | After |
|---|---|---|
| KaTeX | 76.7 | — |
| Page: FftTool, panels, PlotStage, exporters, CoherentSetup, Compare, Theory, `fft.ts` en+nb | 56.4 | 18.1 (FftTool, Setup, Data, PlotStage, Results) + 16.5 (engine, windowSpecs, presets, `fft.ts` en) |
| lib/fft engine on the page (core, analyze, coherent, open, …) | 29.7 | 13.0 + 17.6 (the same modules, regrouped) |
| lib/dsp | 14.8 | 16.2 (with `waveforms/limits`, `decimate`, `handoffBase`) |
| examples words, plotter types/escape, waits | 21.5 | — (waits registry and FftWait now with ToolHeader: 11.5) |
| fftChannel, sendFft, Buffer polyfill | 12.9 | — |
| fflate | 10.7 | — |
| ToolHeader, Bibliography, bibtex, PageHead | 8.8 | in the 11.5 above (Bibliography left) |
| **Total** | **363.8** | **225.6** |

What remains and why: the page's own analysis engine (FftCore and `analyze`, about 30 kB gzip) is the fallback when no
worker can be made and reduces series for results the worker does not hold; splitting it needs `client.ts`'s page core
made async (candidate for U1a/U2a, which rework that seam). `windowSpecs` (4 kB) is reached through `buildPlotSpec`;
the plotter's renderer replaces it in U2a.

Other routes: `/` 168.8 → 168.8 kB, `/plotter/main` 276.3 → 276.5 kB gzip with raw bytes 885 → 884.7 kB: modules the
FFT page no longer loads first (fftChannel, sendFft, plotter types and escape) left the chunks it shared with the
plotter, so Turbopack regrouped the plotter's two chunks (27.2 + 19.0 → 28.3 + 18.0); no code was added there.
`scripts/harness/site/firstload.mjs` after: `/` 168.8, `/text-case/main` 183.4, `/pdf/main` 200.5, `/plotter/main`
276.5, `/fft/main` 225.6 (no baseline of the first three before P2: a build of the old commit outside the worktree
cannot resolve `node_modules` through a junction under Turbopack).

## 2. B-OPEN-WAV: where the time went

Page timeline (Edge, `npm run perf`'s fixture, 40 MB float32 WAV, 10 M samples; Welch K = 64 with segments of 307 200,
Auto window): read in the worker ~220 ms, then the analysis, then ~40 ms to the painted result.

| Part (Node, warm, per open) | Before | After | Change |
|---|---|---|---|
| `columnInfo` over the WAV's time and audio columns | ~50 ms | ~25 ms | three tight loops; the integer and rising tests stop at their first miss |
| `impliedTime` when the worker holds the file (on the path to the first analysis) | ~90 ms | ~12 ms | the grid made in the verifying pass (uniform, its line's step as median) unless `timeGridOf` already had it; `analyseTimeGrid` copied and sorted 10 M steps |
| record statistics and clipping (`cleanAndStatsSteps`) | ~95 ms | ~48 ms | the loops moved out of the generator into plain functions (V8 ran them four times slower inside it); clipping skips samples well inside the extremes; same sums in the same order |
| Welch segment work besides the FFT (×128: probe and final) | ~150 ms | ~120 ms | `welchSegment` a plain function; energy summed while windowing; end bins out of the loop |
| FFT of 128 segments of 307 200 (5-smooth: radix 4, 2, 3, 5 passes) | ~800 ms | same | lib/dsp/fft.ts, shared with the plotter: not changed in P2 |

In the browser: B-OPEN-WAV 1.67 → **1.43 s** (analysis 1.28 → 1.19 s). What is left is mostly the FFT: the Auto
window's probe (Kaiser β 38) and the final pass are each a full Welch over 10 M samples, 64 FFTs of 307 200 points at
~6–7 ms where a power of two of 262 144 takes 4 ms (`pass5` is the costliest pass). A faster radix-5/3 in lib/dsp
(shared) or a probe on fewer segments (changes the picked β: a decision) would each give ~0.2–0.3 s more; neither is the FFT page's own code, so both are left for the coordinator.

## 3. B-LONG and the worker-lost check

- `perf.mjs`: B-LONG's session marks the window of its first Vector PDF export (click to download); the tasks inside it
  are row **B-LONG-PDF** (`from: 'B-LONG'`, XFAIL [E1], counted every run: 54 ms, one task), every other task stays in
  B-LONG at 50 ms (0 long tasks). Rows with `from` are read from that row's session, measured once.
- `ui-files.mjs` `workerLost`: an init script keeps every `Worker` the page makes; a 1 M-sample WAV is opened (held only
  in the worker), the worker is terminated and its `error` event dispatched; the notice names the file with "Open
  again…", the file is off the list, and the notice's input reads it again on the page. It failed first: the page
  showed the notice only when a pending job was lost, so a worker lost while idle left an unusable file on the list
  (E37's gap); FftTool now looks at `heldOnlyByWorker` on every loss.
- `ui-window.mjs`: the Norwegian check waits for the Window figures, which now arrive on first use.

## 4. Numbers (`npm run perf`, 5 runs, medians; P1b in brackets)

B-SETTING 158 ms (229; p95 291 with one slow run), B-WELCH 1.13 s (1.24), B-CANCEL 2.2 ms (13.1), B-LONG 0 tasks (1 ×
53 ms, now B-LONG-PDF 54 ms XFAIL [E1]), B-HOVER p95 2.0 ms (2.5), B-OPEN-CSV 1.37 s (1.61), B-OPEN-WAV 1.43 s (1.61,
PASS), B-MEM +98 MB (+98), B-START 267 ms, no long task (283), B-JS 225.6 kB (XPASS), B-PHONE p95 7.9 ms, B-COMPARE no
long task, B-EXPORT OVER as since S1c (the PDF's 55 ms task; SVG 83 ms now that the writers load at the first save).

Checks: `npm test` 846 pass; `npm run check` PASS 312, FAIL 0, XFAIL 1; `npm run ui` (every area) PASS 53, FAIL 0,
XFAIL 3; `npm run verify` passes.
