# Plotter module map: waits and their progress (O3)

Part of the module map ([modules.md](modules.md)); the page's other parts are in [modules-page.md](modules-page.md).
How each job counts its progress, the registry's API for O3b/O3c and the timings: [notes-O3.md](notes-O3.md).

## Framework-free (first load)

- [lib/waits/registry.ts](../../lib/waits/registry.ts) (O3a; O3c moved it from lib/plotter/ and shares it with the
  FFT tool, whose own registry is `fftWaits` in lib/fft/waits.ts) and [lib/plotter/waits.ts](../../lib/plotter/waits.ts)
  (re-exports it and holds the plotter's `waits`, the one `WaitRegistry`): the page's registry of waits. `begin(what: WaitWhat, { cancel?, startedAt? })` → `WaitHandle { id, progress(done | null), end(),
  current, cancelled }`; `cancel(id)` (only a wait with `cancel`; it leaves the list, then its `cancel` runs);
  `list()` (a snapshot array, new on each change), `subscribe(fn)`. `WaitWhat { kind, trace?, ref?, model?, name? }`,
  `WaitProgress { done | null, startedAt, at?, firstAt?, firstDone? }` (= useHostJob.ts `JobProgress`), `advance`
  (never goes back; keeps the first report), `SHOW_AFTER_MS` = 150, `shownWaits(list, now)` (run ≥ 150 ms, the
  longest-running first). O3c: `WaitWhat.samples` (a send's count), `WaitCount.unit` also `segments`, `stages`,
  `samples` (the FFT tool's). Tests `lib/plotter/waits.test.ts`, `lib/waits/registry.test.ts` (O3c: one implementation
  behind both paths, the two registries apart, a segment-counted estimate).
- [lib/waits/timeLeft.ts](../../lib/waits/timeLeft.ts) (O3a, moved in O3c; lib/plotter/timeLeft.ts re-exports it):
  the one time-left estimate, the plotter's and the FFT tool's: `secondsLeft(p, now)`
  (the rate since the first report, else since the start; counted down from the last report; null before
  `ESTIMATE_AFTER_MS` = 1 s, without a count, or before 400 ms and 2 % since the first report), `roundTimeLeft`
  (whole seconds under 10 s, 5 s steps under 45 s, "under a minute", whole minutes), `estimateTimeLeft`.
- [lib/ui/i18n/plotterWaits.ts](../../lib/ui/i18n/plotterWaits.ts) (O3a): English, registered at once by
  `lib/ui/i18nRegister/plotter.ts`: `plotter.wait.kind.<kind>` (every analysis kind, `formula`, `slice`, `eyeFold`,
  `other`), `plotter.wait.model.<model>`, the status item's words, "Cancelled: …" / "Run again", and `plotter.job.*`
  (moved from plotterEdges.ts). Norwegian in `plotterWaitsNb.ts`, and the clock words' (`plotterClock.ts`, O4a) in
  `plotterClockNb.ts`, loaded with the plotter's other Norwegian only when Norwegian is chosen (O4c).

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
| Send to FFT (O3c) | the status line; the Advanced dialog's `plotter-send-busy` (`WaitBusy`, Cancel `plotter-send-busy-cancel`, then `plotter-send-cancelled`) | `sendFft` (core job `fftHandoff`, cancellable), `sendFftTab`, `sendFftOpen` (page waits in fftSender.ts `deliver`) |

The Stats tab's first tiles are the sample rate and step (TraceRate.tsx `useTraceRate`, `rateTileList`; lib
`rateTiles` in rate.ts): `plotter-stats-rate` ("Sample rate" 1.25 GS/s, `data-uniform`), `plotter-stats-step`
("Sample step" 800 ps); an uneven axis "Average rate" and "Step" (min – max) with `plotter-stats-uneven` under the
grid (owner, 2026-12-07).

## O3b: loads, the restore, the workspace file and exports

- Lib: `WaitWhat` gains `bytes`, `files`, `format`, `index`, `count`; `WaitCount { n, of, unit: bytes | rows | items |
  datasets, sets? }` rides on `WaitProgress.count` (`handle.progress(done, count)`); the core's `ProgressCount`
  (worker/sliced.ts: `reportProgress(f, count?)`, `ProgressSink`) through `JobQueue` (`count`, also `finishedProgress`
  and the harness's `testStepMs`) and `jobProgress.count` (protocol.ts, checked). Exports count in
  [scene/stepsProgress.ts](../../lib/plotter/scene/stepsProgress.ts) (`countItems`, `itemsCounted`), exportPdf.ts,
  exporters.ts (PNG), exportSteps.ts (rows, the ZIP) and worker/exportRun.ts (SVG, preview); the restore in
  storage/workspace.ts (`restore(legacy, onProgress)`) and datasets.ts (`storedBytes`, `read(…, onBytes)`).
- [waitWords.ts](../../components/Plotter/waitWords.ts): `bytesText` (moved from LoadPanel.tsx, re-exported there),
  `countText` ("1 200", "2.10 M"), `countWords(t, count)`, `waitWhatText(t, what, count?)` with the kinds `load`
  (`loadOf`, `loadPair`, `loadPairOf`), `parse`, `restore` (`restoreOne`, `restoreOf` from the count), `workspaceSave`,
  `workspaceOpen`, `preview` and `export` (`plotter.wait.export.<format>`).
- [hostWaits.ts](../../components/Plotter/hostWaits.ts) `withWait(() => host, what, run, cancel?)`: listens on the host
  that posted the job (a restore asked before the host is open counts), passes the count, and `cancel(job)` makes the
  wait cancellable. usePlotHost.ts: `exportRun` (kind `export` with its format, cancellable; `preview` not) and
  `restore` (kind `restore`) through it; `window.__plotter.slow(ms)` posts the harness's `slow`.
- [fileLoad.ts](../../components/Plotter/fileLoad.ts) `read`: one wait per file (kind `load`, cancel = the card's),
  `LoadingState.progress`; [LoadPanel.tsx](../../components/Plotter/LoadPanel.tsx): the card `data-shown` (hidden for
  150 ms, `.card[data-shown='false']`), `data-left`, `plotter-load-left`. recentFiles.ts `open`, usePlotterData.ts
  (`handleLoadWorkspaceFile`: `workspaceOpen`; `handleImportMappedCsv`: `parse`), usePlotterSession.ts `workspaceJson`
  (`workspaceSave`, by datasets).
- Places: the Data tab `WaitBusy kind="load restore workspaceOpen"` (`plotter-data-loading`); the Export dialog
  `WaitBusy kind="export workspaceSave" cancel` (`plotter-export-busy`, `-cancel`; `.busyRow`), `plotter-export-
  preview-busy`, `plotter-export-status`; `WaitBusy` takes kinds separated by spaces and `cancel`; JobBusy and the
  status item show the count (`data-count-text`, `plotter-status-wait-count`).

## Harness

`ui-progress.mjs` (areas `progress`, `progressnb`): [modules-harness-ui.md](modules-harness-ui.md) points here.
A recorder (MutationObserver) keeps per busy note whether it was shown, its texts, percentages and `aria-busy`, and
every change of the status item. On the 10 M-sample square WAV of ui-edges.mjs: the chips while the file opens; the
Stats tab (statistics and fit busy, then their numbers, "+1 more" on the status line); a Gaussian fit (about 10 s)
with its time left on the status line within a factor of two of the time it took; cancel (×) of a damped-sine fit,
"Cancelled: …" with Run again, the core idle, Run again, Escape on the status item; the Measurements tab over the
zoomed view (window Visible); the Matrix; the edge counter and a formula trace; the Eye. Short jobs on the
80 000-sample CSV: nothing shown. `progressnb`: the same up to the cancel, in Norwegian.

`ui-waits2.mjs` (areas `waits2`, `waits2nb`, O3b): a recorder from the page's start (an init script, so a reload's
restore is seen) of the status item, the load card, the Data tab's read and the Export dialog's note and button. The
100 MB CSV with the core slowed (`__plotter.slow(15)`): words, MB of MB rising, the card's time left, the Data tab, the
first time left within a factor of two; two RTB pairs ("File 2 of 2"); a small CSV shows nothing; a reload's restore;
a 10 M-sample WAV's PDF (40 ms per step) and CSV export with rising shares and the busy button, and a CSV export
cancelled in the dialog (no download, the core idle).
