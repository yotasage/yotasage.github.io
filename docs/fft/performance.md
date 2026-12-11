# FFT tool: performance

The goal's second point: **it never stutters** (plan.md). Every number below is **Proposed**: S1 measures today's page
against it and the coordinator records the baseline next to it; once set, a budget is a harness check that fails the
step that misses it (`npm run perf`, one table).

## 1. Budgets

Reference machine: the owner's workstation in Edge, `next start` (production build) on 3029, window 1440×900, DPR as
the screen. Phone budgets: Chromium's mobile emulation with 4× CPU slowdown.

| ID | What | Fixture | Budget |
|---|---|---|---|
| B-TYPE | Typing a value into a number field: no analysis until Enter or blur (D19) | any | 0 analyses during typing; no task over 16 ms |
| B-SETTING | A committed setting to the new spectrum and results shown | `tone-coh-16`, N = 2^20, DFT | ≤ 250 ms; no main-thread task over 50 ms |
| B-WELCH | Welch over a long record, setting to result | `noise-white` 10 M samples, K = 64 | ≤ 1.5 s; share shown from 150 ms, time left once the wait passes 1 s (the site's `ESTIMATE_AFTER_MS`, D32) |
| B-CANCEL | A newer setting while an analysis runs: the old one stops | `noise-white` 10 M, Welch | old work stops within 50 ms; the new result follows its own budget |
| B-LONG | Main-thread long tasks during a scripted session (open, change window, estimator, N, hover, pan, zoom, place cursors, switch views, export) | `noise-white` 10 M and `tone-coh-16` 2^20 | none over 50 ms (the first PDF export's tasks are row B-LONG-PDF, XFAIL [E1] until E1: D34, P2) |
| B-PAN | Frame time while panning and zooming the spectrum | 2^20-point DFT (524 289 bins) | p95 ≤ 8 ms, p99 ≤ 16 ms |
| B-HOVER | Pointer move to crosshair, peak-snapped readout and badges | same | p95 ≤ 4 ms main-thread work |
| B-OPEN-CSV | Open a 100 MB CSV: first spectrum shown / fully read | `gen-csv-100MB` (the plotter's) | ≤ 3 s / ≤ 8 s; no task over 50 ms |
| B-OPEN-WAV | Open a 40 MB WAV and show its spectrum | `noise-white` 10 M as WAV | ≤ 1.5 s (X1d, D46: median 1.14 s, 1.11–1.17, quiet; 1.77 s before) |
| B-RECEIVE | A 10 M-sample Send to FFT into an open tab and a new tab | `gen-10M-4ch` (the plotter's) | no task over 50 ms on either page (holds today, O1e) |
| B-MEM | Memory for a 10 M-sample record analysed by Welch | `noise-white` 10 M, 64-bit | the record once (80 MB) plus ≤ 25 MB; results per analysis ≤ 2 × (N/2+1) doubles. m0 is taken after the example has been analysed in the worker (`newPage` clicks it). F2: +101 MB (worker +96, page +5), after lib/dsp stopped keeping window responses over 4 MiB and the response's complex plan (+116 MB at CP3; notes-F2.md) |
| B-START | Cold start to a shown, interactive example (X1b-1a, the plotter's: the start screen's 12-bit ADC card shown, clicked at once, the result drawn) | — | ≤ 1.0 s; no task over 50 ms (P31 has 370 ms on dev today) |
| B-JS | First-load JavaScript of `/fft/main` (compressed) | — | ≤ 251.5 kB (S1c's 335.3 − 25 %, set by P2); a plain PASS/OVER since U5c |
| B-PHONE | Pan frame time on the phone: since U5b-1 a two-finger pan (two touch pointers dispatched on the canvas, one move each per frame; `driveTouchPan`) at 390 px and 4× CPU, before it the hover | 2^16-point DFT | p95 ≤ 16 ms |
| B-EXPORT | SVG and PDF of a 2^20-point spectrum (1600 px once U2/E1 add a size setting) | — | ≤ 1 s, no main-thread task over 50 ms, wait shown (D32) |
| B-EXPORT (report, note row `B-EXPORT-REPORT`) | E2c-2: Report (PDF), then Report (HTML), of a 2^20-point spectrum on a fresh page, from the format's click to the file made (the first also loads the report's chunk, pdf-lib and STIX Two) | tone 2^20, DFT | ≤ 1 s, no main-thread task over 50 ms, a wait shown when the span passes 250 ms (none under 140 ms) |
| B-COMPARE | Four 1 M-sample datasets overlaid with the shared setup | `tone-*` | each analysis in the worker; no task over 50 ms |

## 2. Memory and work rules

- Each record exists once, in the analysis worker (D13). The page holds the dataset's metadata and the shown result.
- A result carries one power array (Float64, transferred). Units, the cumulative noise and the decimated plot series
  are derived from it on demand and cached per view; never five unit arrays per analysis (E33).
- The window of length N is made once per (window, parameters, N) and cached; the FFT plan likewise (D4).
- Non-uniform records are resampled once per dataset and rate (D14). Non-finite samples are counted in one pass; the
  record is copied only when there are any (E36). Statistics, clip check and the time-plot reduction are one pass.
- The thread is chosen by the work (rows × passes, the plan's cost model in `analysisPlan.ts`), never by N alone (E35).
- Analyses run in slices of at most 8 ms, report their share (the waits of O3c), and stop at the next slice when a
  newer request arrives (E34).
- The plot's reduction is peak-preserving per output pixel column in axis coordinates, linear and log, cached per view,
  and shared by the canvas and every export (E28, E31).

## 3. Fixtures

The accuracy fixtures of [accuracy.md](accuracy.md) §3, plus, from the plotter's generator
(`scripts/harness/plotter/fixtures/generate.mjs`, reused, not copied): `gen-10M-4ch`, `gen-csv-100MB`,
`gen-csv-messy`, `gen-raw-50MB`, the RTB pairs `gen-rtb-flt-40MB` and `gen-rtb-bin-40MB`. Generated files are
git-ignored. Optional real files: the owner's RTB2004 captures and DAC signals in `E:\OneDrive - NTNU\MEAS`, read in place by
exact path (`docs/plotter/test-files.md`, S0's list), and LTspice `.raw` files made on the workstation.

## 4. How it is measured

`npm run perf` drives the page in Edge through `playwright-core`: `PerformanceObserver('longtask')` for long tasks,
`requestAnimationFrame` timestamps during scripted pans for frames, `performance.mark` pairs set by the page around
an analysis (the shell's `data-*` attributes and the wait registry give the start and end), `performance.memory` and
`measureUserAgentSpecificMemory` where present. Each budget runs five times; the median and p95 go into the table.
A budget a step changes is judged with the interleaved A/B timing of `docs/agent-workflow.md`.

## 5. Known hot spots and their fixes

| Hot spot | Today | Fix | Step |
|---|---|---|---|
| Bluestein for ordinary lengths | 170 MB and 12× the work near 2^20; per Welch segment of 20 000 | mixed-radix plans, cached Bluestein | A1 |
| Result arrays cloned | about 34 MB per analysis at 2^20 | one transferred array | P1 |
| No cancellation | a new setting waits behind a 10 M Welch | sliced, cancellable | P1 |
| Analysis per keystroke | "50e6" runs 3 analyses and ends at 506 Hz | draft and commit | A4 |
| First analysis twice | 370 ms on arrival (dev) | worker only, or the example's result built at build time | P1 (done P1b: worker only) |
| Compare on the page | every other dataset analysed in a `useMemo` | in the worker | P1 (done P1a, P1b) |
| Hover re-renders the stage | 16.5 ms a frame | overlay outside React | U2b |
