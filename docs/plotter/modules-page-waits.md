# Plotter module map: waits and their progress (O3)

Part of the module map ([modules.md](modules.md)); the page's other parts are in [modules-page.md](modules-page.md).
How each job counts its progress, the registry's API for O3b/O3c and the timings: [notes-O3.md](notes-O3.md).

## Framework-free (first load)

- [lib/plotter/waits.ts](../../lib/plotter/waits.ts) (O3a): the page's registry of waits. `waits` (the one
  `WaitRegistry`): `begin(what: WaitWhat, { cancel?, startedAt? })` → `WaitHandle { id, progress(done | null), end(),
  current, cancelled }`; `cancel(id)` (only a wait with `cancel`; it leaves the list, then its `cancel` runs);
  `list()` (a snapshot array, new on each change), `subscribe(fn)`. `WaitWhat { kind, trace?, ref?, model?, name? }`,
  `WaitProgress { done | null, startedAt, at?, firstAt?, firstDone? }` (= useHostJob.ts `JobProgress`), `advance`
  (never goes back; keeps the first report), `SHOW_AFTER_MS` = 150, `shownWaits(list, now)` (run ≥ 150 ms, the
  longest-running first). Tests `lib/plotter/waits.test.ts`.
- [lib/plotter/timeLeft.ts](../../lib/plotter/timeLeft.ts) (O3a): the one time-left estimate: `secondsLeft(p, now)`
  (the rate since the first report, else since the start; counted down from the last report; null before
  `ESTIMATE_AFTER_MS` = 1 s, without a count, or before 400 ms and 2 % since the first report), `roundTimeLeft`
  (whole seconds under 10 s, 5 s steps under 45 s, "under a minute", whole minutes), `estimateTimeLeft`.
- [lib/ui/i18n/plotterWaits.ts](../../lib/ui/i18n/plotterWaits.ts) (O3a): EN and NB together, registered at once by
  `lib/ui/i18nRegister/plotter.ts`: `plotter.wait.kind.<kind>` (every analysis kind, `formula`, `slice`, `eyeFold`,
  `other`), `plotter.wait.model.<model>`, the status item's words, "Cancelled: …" / "Run again", and `plotter.job.*`
  (moved from plotterEdges.ts).

## Page

- [components/Plotter/waitWords.ts](../../components/Plotter/waitWords.ts): `waitWhatText(t, what)` ("Fitting a
  Gaussian to C3"), `timeLeftWords(t, left)`, `timeLeftText(t, progress, now)`.
- [components/Plotter/useWaits.ts](../../components/Plotter/useWaits.ts): `useWaits()` (`useSyncExternalStore` on
  the registry).
- [components/Plotter/StatusWait.tsx](../../components/Plotter/StatusWait.tsx) (first load, in PlotterStatusLine.tsx
  after the hint): `plotter-status-wait` (`role=group`, focusable when cancellable, Escape cancels; `data-kind` of
  the shown wait, `data-kinds` of all shown, `data-progress`, `data-left`, `data-count`): a 48 px bar (moving when
  indeterminate, striped and still with Reduced Motion), `plotter-status-wait-what` ("Fitting a Gaussian to C3…",
  `role=status`), `-pct`, `-left` (not at phone width), `-more` ("+2 more", the others as its tooltip), `-cancel` (×).
  Hidden while no wait has run 150 ms; a 250 ms clock only while anything runs. Styles `.statusWait*` in
  PlotterShell.module.css.
- [components/Plotter/hostWaits.ts](../../components/Plotter/hostWaits.ts): `analysisWhat(traces, key)` (labels by
  id) and `withWait(host, what, run)` (a core job other than an analysis as a wait, its share from `jobProgress`).
  `PlotHostLink.analyse` returns `{ result, cancel, wait }`: every analysis is a cancellable wait; cancelled from the
  registry its promise rejects with `{ code: 'cancelled', byUser: true }`. `formula` and `sliceDigital` run through
  `withWait` (not cancellable). [hostEyePrep.ts](../../components/Plotter/hostEyePrep.ts): the frame's eye making
  (`eyePrep`) is the wait `eyeFold` while it runs. [hostFinite.ts](../../components/Plotter/hostFinite.ts): the
  document checks moved out of usePlotHost.ts (`sameDocFigure`, `finiteView`, `finiteCursors`) for its 40 kB budget.
- [useHostJob.ts](../../components/Plotter/useHostJob.ts) (O3a additions): `JobSpec.what` (made by `jobSpec`),
  `JobProgress` = `WaitProgress` (the shared job's `run.wait.current`), `JobsResult { values, progress, states,
  retry }` from `useHostJobsProgress` (`JobState` done / busy / cancelled / none; a key cancelled by the visitor is
  kept in `cancelledKeys` and not asked again until `retry(spec)`, which re-renders every hook), `PlaceJob` and
  `placeJob(r, specs, i)`.
- [JobBusy.tsx](../../components/Plotter/JobBusy.tsx) (O2b; O3a): `JobBusy` (laid out but `data-shown=false` and
  hidden for the wait's first 150 ms; `aria-busy`, `data-progress`, `data-left`; the estimate of timeLeft.ts),
  `useWaitClock(startedAt)`, `JobCancelled` ("Cancelled: … ." + Run again, `<testId>-again`), `JobStatus({ job,
  testId })` (busy note, cancelled note as `<testId>-cancelled`, or nothing), `WaitBusy({ kind, testId })` (the
  newest registry wait of a kind). Styles in PlotterEdges.module.css (`.busy[data-shown=false]`, the moving
  indeterminate bar, `.cancelled`).

## The result places

| Place | Test id of its busy note | Job |
| --- | --- | --- |
| Measurement chips | `plotter-chip-busy` (a chip; `plotter-chip-again` after a cancel) | `measurements` |
| Measurements tab | `plotter-meas-busy`, `plotter-delay-busy`, in Eye mode `plotter-eye-metrics-busy` (in `plotter-meas-jobs`) | `measurements`, `delay`, `eye` |
| Stats tab | `plotter-stats-rate-busy`, `plotter-stats-busy` (grid `plotter-stats-tiles`, `data-stats` busy/done) | `timing`, `stats` |
| Fit | `plotter-fit-busy` (result `plotter-fit-result`) | `fit` |
| Matrix | `plotter-matrix-busy` (rows `data-row-busy`) | `matrixRow` |
| Bode margins | `plotter-bode-busy` | `bodeMargins` |
| Calculator | `plotter-calc-busy` (`WaitBusy kind="formula"`) | `formula` |
| Edge counter, estimates | `plotter-edges-busy`, `plotter-edges-est-<v>-busy` (+ `-cancelled`) | `edges` |
| Eye stage | `plotter-eye-stage-busy`, `plotter-eye-stage-folding` (O2c, O2e) | `edges`, `eyePrep` |
| Status line only | Pin peaks, edge and extremum jumps, Fit Y, rise note, slice to digital, Send to FFT's plan | `peaks`, `edge`, `extremum`, `yFit`, `riseNote`, `slice`, `sendPlan` |

The Stats tab's first tiles are the sample rate and step (TraceRate.tsx `useTraceRate`, `rateTileList`; lib
`rateTiles` in rate.ts): `plotter-stats-rate` ("Sample rate" 1.25 GS/s, `data-uniform`), `plotter-stats-step`
("Sample step" 800 ps); an uneven axis "Average rate" and "Step" (min – max) with `plotter-stats-uneven` under the
grid (owner, 2026-12-07).

## Harness

`ui-progress.mjs` (areas `progress`, `progressnb`): [modules-harness-ui.md](modules-harness-ui.md) points here.
A recorder (MutationObserver) keeps per busy note whether it was shown, its texts, percentages and `aria-busy`, and
every change of the status item. On the 10 M-sample square WAV of ui-edges.mjs: the chips while the file opens; the
Stats tab (statistics and fit busy, then their numbers, "+1 more" on the status line); a Gaussian fit (about 10 s)
with its time left on the status line within a factor of two of the time it took; cancel (×) of a damped-sine fit,
"Cancelled: …" with Run again, the core idle, Run again, Escape on the status item; the Measurements tab over the
zoomed view (window Visible); the Matrix; the edge counter and a formula trace; the Eye. Short jobs on the
80 000-sample CSV: nothing shown. `progressnb`: the same up to the cancel, in Norwegian.
