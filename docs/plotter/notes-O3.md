# Notes O3: every wait shows what runs, how far it is and how long is left

The owner (2026-12-07): "When the tool is performing any calculations, that should be shown anywhere clearly. If
possible, also show the progress." and "Let people know what they are waiting for and give them a sense of how long it
might take." [milestones-2.md](milestones-2.md) O3. Split in three: **O3a** the data core's analysis jobs and the
status line (this part), **O3b** file loads, workspace and autosave restore, exports and their preview, **O3c** Send
to FFT and the FFT tool's side. Module map: [modules-page-waits.md](modules-page-waits.md) and
[modules-engine.md](modules-engine.md).

## O3a: the analyses and the status line (2026-12-07)

### What shows where

- **Where the result will appear**: every place of an analysis shows its job while it runs, in place of its numbers
  (never older numbers shown as current): the busy note `JobBusy` ("Fitting a Gaussian to C3…", the share as a
  percentage and a bar, the time left once steady), `aria-busy` around it, `role=status`. The places and their test
  ids are the table in modules-page-waits.md: the measurement chips (a busy chip), the Measurements tab
  (measurements, delay, eye tiles), the Stats tab (rate tiles, statistics, fit), the Matrix (one note above the
  table, the rows `data-row-busy`), the Bode margins, the Calculator (the formula trace), the edge counter and
  estimates (O2b), the Eye stage (O2c, O2e).
- **Once for the whole page on the status line** (StatusWait.tsx): the longest-running wait ("Fitting a Gaussian to
  C3… · 42 % · about 3 s left"), "+2 more" when several run (their words as the tooltip), a thin bar, and × (Escape
  while the item has focus) where the wait can be cancelled. Searches that answer in place of a result (Pin peaks,
  the edge and peak jumps, Fit Y, the rise note, slicing to digital, Send to FFT's plan) show only there.
- **Short waits show nothing**: a wait is shown once it has run 150 ms (`SHOW_AFTER_MS`); the busy note is laid out
  before that but hidden (`data-shown=false`), so a short job does not flicker and the layout does not jump twice.
- **Cancel** (analyses only: they are sliced jobs, cancelling one leaves nothing half-made): the job stops in the
  core (the next slice is not run), its key is remembered, and every place that wanted it says "Cancelled: Fitting a
  damped sine to C3." with **Run again** (which asks it again in every place). A key the page no longer wants is
  cancelled silently as before. The formula and the digital slice are one call in the core and are not cancellable.
- **Indeterminate** jobs show a moving bar; with Reduced Motion a still striped bar (CSS only).
- **The sample rate as tiles** (owner, 2026-12-07, added to O3a): the Stats grid's first tiles are "Sample rate"
  1.25 GS/s and "Sample step" 800 ps (`plotter-stats-rate`, `plotter-stats-step`), for an uneven axis "Average rate"
  and "Step" (min – max) with "The samples are not evenly spaced." under the grid, from the core's `timing` job with
  the same busy state as the others (`plotter-stats-rate-busy`). The line of O1a is gone; the dataset info dialog
  keeps its line (`rateLine`).

### How each job counts (lib/plotter/worker)

Every share comes from the job's own position: elements processed against the elements of its passes. A job whose
first part is a float64 copy of the trace gives each copy still to make one pass of the share (`copiesToMake`, then
`parts(copies, passes)` in analysis.ts); a kept copy takes no share, so the bar does not jump.

| Job | Counted by | Notes |
| --- | --- | --- |
| measurements, riseNote | window copy 0–18 %, levels to 45 % (min/max, histogram, else copy and selection), crossings to 78 %, pairs to 83 %, settling's two passes to 100 % | `measurementsSl`, `estimateLevelsSl` |
| delay | each trace's levels, then its crossings, by its samples; the matching last | `delaySl` |
| stats | the window copy as one pass of the record, then `STATS_PASSES` = 9 over what it kept (three sums, five quantiles) | `counted` (steps) |
| fit | the window copy, then the model's passes (`FIT_PASSES`: poly 7, power 4, exp 33, Gaussian 113, damped sine 258) by steps | exp reports its own position (it skips the trial fits of candidates that keep too few samples) |
| matrixRow | stats then measurements (10 : 7) | |
| rangeY, peaks | position in the scan (steps of 2^17) | under 150 ms on 10 M samples |
| edges | O2b (levels, scan) after the copies | |
| eye | the shared fold 0–85 % (its copies first, eyeFold.ts), opening to 92 %, mask to 100 % | the dock's job waiting for a fold already running reports the fold's share |
| eyePrep (the frame's eye) | O2e's share (fold, mask, picture) | the wait `eyeFold` on the status line |
| bodeMargins | copies, then the two scans (6 passes) | |
| timing | position in the axis scan (steps of 2^17) | a uniform axis answers at once |
| formula | tokens consumed / tokens, then 1, posted while the one call runs (a worker's messages reach the page while it computes) | coarse: each token is a pass over the samples |
| sliceDigital | indeterminate (`done: null`) | one call; the page shows the moving bar on the status line |
| edge, extremum, yFit, sendPlan | one step after the copies | never shown |

`progress.test.ts` runs every kind on 400 000 samples with the real clock: never going back, at least 5 reports, the
last 85 % or more, and between 15 % and 85 % at half the job's time.

### The registry and the estimate (the API for O3b and O3c)

- `waits.begin(what, { cancel?, startedAt? })` → handle; `handle.progress(done | null)` (share 0–1, null = cannot be
  counted; never goes back); `handle.end()` when finished, failed or cancelled. With `cancel` the status line offers ×
  and `waits.cancel(id)` calls it (then the wait is gone; the owner of the work makes the place say so). `what.kind`
  names the words `plotter.wait.kind.<kind>` in lib/ui/i18n/plotterWaits.ts (O3b adds e.g. `load` with `name` the file
  and MB in its own words, `export`, `restore`; O3c `sendFft`, `fftAnalysis`), `waitWhatText` gives the words.
- A core job: `withWait(host, what, (onJob) => link.job(msg, type, onJob))` (hostWaits.ts) takes its `jobProgress`
  replies; a page-side wait (a file read in the page, an export's encoding) calls `progress` itself.
- The estimate: `estimateTimeLeft(progress, now)` (timeLeft.ts) and `timeLeftWords`; `JobBusy` and the status line use
  them, so a place and the status line always say the same.
- `JobBusy what progress testId` stays the busy note of any place; `WaitBusy kind testId` shows the newest wait of a
  kind from the registry (for places that do not own the job).

### Timings (production build, Edge 158, 10 M-sample WAV)

- Measurement chips on opening: busy chip with 57–65 percentages; statistics and the polynomial fit together about
  0.5 s; the Matrix row about 0.5 s; the formula trace (6 operations) shows 3 %, 6 %, … by tokens.
- Gaussian fit: 10.0–11.2 s; the status line said "about 10 s left" at 1.3 s (9 %) when 8.7–9.9 s were left (ratio
  1.01–1.14), then counted down ("about 9 s left" at 2 s …).
- Cancel of a damped-sine fit: the core idle at once (`whenIdle` within 3 s), the place "Cancelled: Fitting a damped
  sine to Audio." with Run again.

### Checks (2026-12-07; a second agent ran its browser checks on the same machine, so timings may be disturbed)

`npm test` 621 pass (progress.test.ts and waits.test.ts new); `UI_ONLY=progress,progressnb` 15 PASS; full `npm run ui`
502 PASS and 1 FAIL: the lazy check's probes "gain and phase margins of" and "Counting edges of" are now also the
status line's words (first load), so ui-lazy.mjs finds plotterBode.ts and plotterEdges.ts by strings of their own,
and `UI_ONLY=lazy,edges` then passed (27 PASS); ui-edges.mjs reads the busy note's text with `textContent` (a short
job's note is hidden). `npm run check` 230 PASS; `npm run perf` 15 PASS, 1 NOTE (B-JS 273.5 of 282 kB gzip with the
registry, the status item and the words in the first load; B-PHONE p95 12.7–13.3 ms; B-MEM 10.49 MB; B-LONG no long
task); `npm run verify` passes.

### Leftovers

- The formula and the digital slice are single calls in the core: not cancellable, the formula's share by tokens.
  Making the evaluator resumable (BL candidate) would give both a true share and cancel.
- O3b/O3c: file loads (the load panel's progress gains the file name, MB of MB and the time left through the
  registry), workspace and autosave restore, exports and their preview, Send to FFT and the FFT tool.
