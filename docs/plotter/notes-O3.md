# Notes O3: every wait shows what runs, how far it is and how long is left

The owner (2026-12-07): "When the tool is performing any calculations, that should be shown anywhere clearly. If
possible, also show the progress." and "Let people know what they are waiting for and give them a sense of how long it
might take." [milestones-2.md](milestones-2.md) O3. Split in three: **O3a** the data core's analysis jobs and the
status line (this part), **O3b** file loads, workspace and autosave restore, exports and their preview, **O3c** Send
to FFT and the FFT tool's side. Module map: [modules-page-waits.md](modules-page-waits.md),
[modules-engine.md](modules-engine.md) and, for O3c, [modules-handoff.md](modules-handoff.md).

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
- O3b (below) and O3c: Send to FFT and the FFT tool.

## O3b: file loads, the restore, the workspace file and exports (2026-12-07)

### Two fixes first (on 536f493, after merging O3a and N1d-6)

- **ui-info's `runInfo` threw** `Cannot read properties of undefined (reading 'time')`: the harness's `readAutosave`
  (ui-lib.mjs) reads the workspace, then each dataset it names, each in its own transaction; a save running between
  them (the dropped pair replaces the example: a new key set, then `collect` deletes the old manifests) left a named
  manifest missing. The page is right (datasets are written before the workspace that names them, old ones deleted
  after; a probe saw one key-set change after the drop and none after). The check now reads again when a named
  manifest is gone (up to 20 times, 100 ms apart).
- **progress.test.ts's `bodeMargins: last 0.78`**: the last *throttled* report depends on the clock (the job took 7 ms,
  three 2 ms slices, so the finishing slice held a fifth of it). `JobQueue.finishedProgress` (the share the job itself
  had reported when it finished) is now what must reach 85 %, and the last report may not pass it; the Bode case runs on
  five times the samples (16–18 reports over 27 ms) so its "at least 5 reports" holds too.

### What each wait shows (words in plotterWaits.ts, EN and NB, in the first load)

- **A file read** (fileLoad.ts `read`, every format, streamed): "Reading gen-csv-100MB.csv (100 MB)", a pair "Reading
  WFMSS16 (2 files, 80 MB)", several files "File 2 of 3: reading …"; the share is the bytes read (`loadProgress`), the
  count "12 MB of 40 MB". On the status line (with × = the card's Cancel), on the load card (now laid out at once but
  shown after 150 ms, `data-shown`; the time left after the rows, `plotter-load-left`) and in the Data tab's list
  (`plotter-data-loading`, a busy note at the top). A recent file's open (`recentFiles.ts`) is a read without a share.
- **The autosave's restore** (`PlotHostLink.restore` through `withWait`): "Restoring the last session (4 datasets,
  300 MB)", the share by bytes read: `WorkspaceStore.restore(legacy, onProgress)` sums the manifests' array bytes
  first (`DatasetStore.storedBytes`), then counts each batch of chunks; the core posts them as `jobProgress` with
  `count { n, of, unit: 'bytes', sets }`. Also in the Data tab.
- **The workspace file**: saving (`workspaceJson`, also the Export dialog's workspace format) counts the datasets
  copied from the core ("dataset 2 of 3"); opening a `.ysplot.json` and a mapped CSV import (one call in the core) are
  waits without a share (a moving bar). Their final text step (JSON parse or serialize) runs on the page in one call:
  the page cannot paint during it.
- **Exports** (`PlotHostLink.exportRun` through `withWait`, cancellable): "Building the PDF", "Drawing the PNG",
  "Writing the SVG", "Writing CSV" (TSV, TikZ, matplotlib, "Packing the matplotlib bundle"), and "Drawing the preview"
  (not cancellable: it is asked again). In the Export dialog `plotter-export-busy` with its own Cancel
  (`plotter-export-busy-cancel`), the preview's `plotter-export-preview-busy` under it, "Export cancelled; nothing was
  saved." (`plotter-export-status`), and on the status line with the count (`plotter-status-wait-count`, hidden at
  phone width). The Export button was already disabled ("Exporting…"); a ref now also stops a second click before the
  re-render.

### How an export counts (scene/stepsProgress.ts; sliced.ts `ProgressCount`)

`reportProgress(f, count?)` carries what was counted; `JobQueue` keeps it with the share and `jobProgress` sends it.
A display-list writer yields once per item (a clip group once after its items): `itemsCounted(writer, countItems(list),
from, to)` reports items against the list's items ("page items 12 of 32"). Shares: PDF 5 % after pdf-lib and the fonts,
15 % after the figure, items to 85 %, the save the rest; PNG figure 15 %, items to 70 %, the browser's encoding the
rest; SVG figure 20 %, items to 100 %; the preview figure 30 %, items to 100 %; CSV/TSV by rows (2048 per step); the
ZIP bundle rows 2–90 %, its SVG's items to 98 %, the copy the rest. TikZ and matplotlib are one step (a few ms).

### Timings (production build, Edge 158; the checks' machine)

- gen-csv-100MB.csv reads in 0.9 s, under the 1 s before an estimate: the check slows the core (`__plotter.slow(15)`,
  15 ms between the read's slices, as a slow machine), then 3.2 s, "about 2 s left" at 1.1 s (32 %) with 2.1 s left in
  fact (ratio 0.97). Two RTB pairs of 40 MB: 0.7 s. A small CSV: nothing shown.
- Restore of 4 datasets (300 MB) after a reload: 0.4 s shown, 10–12 rising shares.
- A 10 M-sample WAV: the PDF is 32 page items, about 0.1 s (nothing shown); written with 40 ms per step 1.9 s with a
  rising share. CSV 10 M rows 2.2–2.4 s ("9.98 M of 10.0 M rows"); cancelled in the dialog: the core idle at once.

### Found besides (the owner's rule, "anything else over about 150 ms")

- **Fixed**: the Export dialog's code preview (CSV/TSV write every row: 2.3 s on 10 M samples) ran again on every
  render of the page, because the page hands `workspace={{ … }}` as a new object; its dependency is now the workspace
  writer only for the workspace format.
- Covered: recent-file opens (above); Fit Y, Pin peaks and the jumps were O3a's (status line only).
- Not covered: the minimap's first build and a dataset's pyramids after a restore (the core's `progress` replies,
  quick here), and copying the data table dialog's rows (one call on the page). The built-in examples are small.

### Checks

`npm test` 653 pass (waitsLoad.test.ts new: words EN/NB, two files' waits and their shares, cancel from the registry,
CSV rows, writer items, restore bytes); `npm run check` 233 PASS; full `npm run ui` 523 PASS 1 FAIL: eyeuinb read
the eye's busy note with `innerText`, empty while a short job's note is hidden (O3a's 150 ms), so ui-eye.mjs now
reads `textContent` as ui-edges.mjs does; then `UI_ONLY=eyeui,eyeuinb,waits2,waits2nb,info,infonb` 45 PASS.
`npm run perf` 14 PASS, 1 OVER, 1 NOTE: B-JS 275.1 of 282 kB (the words, +1.6 kB); B-MEM 10.50–10.52 MB over three
runs, median 10.52 against 10.5 (O3a 10.49; 06fa9d4 had 10.49–10.52): nothing new is kept per sample, so read as
noise, to watch. The harness's `slow` request
(protocol.ts, checkRequest.ts; `JobQueue.testStepMs`, a busy wait after each step, and the read's pauses) is never sent
by the site.

## O3c: Send to FFT and the FFT tool (2026-12-07)

### What each wait shows

- **Preparing the send** (plotter, kind `sendFft`, the core's `fftHandoff` job through `withWait`, cancellable):
  "Preparing Ch 1 for the FFT tool (10.0 M samples)" (the plan's count; without one "Preparing Ch 1 for the FFT tool")
  with its share and time left on the status line, and in the Advanced dialog, which now stays open while the send is
  prepared (`plotter-send-busy` with Cancel); a cancelled send leaves "Send to FFT cancelled; nothing was sent." in the
  dialog (and as a toast for Quick), nothing reaches the FFT tab. A send under 150 ms shows nothing, as before.
- **Delivering it** (page waits in fftSender.ts `deliver`, no share): "Sending Ch 1 to the open FFT tab" until that
  tab acks, else "Opening the FFT tool with Ch 1" until the new tab has taken the send: the FFT tool now posts an `ack`
  for the URL's send id once it has taken it from IndexedDB and checked it (`ackTaken`, in its worker or on the page),
  heard by `FftSender.taken()` (30 s at most). The toast comes as the tab opens, as before.
- **The FFT tool** (its own registry `fftWaits`, lib/fft/waits.ts; a floating pill at the bottom, `FftWaitBar`, so a
  wait never moves the page; hidden for 150 ms; × where cancellable):
  - "Receiving Ch 1 from the plotter (80 MB)" from the page's start when the URL names a send (first without the name:
    "Receiving a trace from the plotter"), or from the worker's `reading`; its share while every sample is checked
    (to 85 %), then the copy for the page. The old "Reading N samples from the Plotter…" banner is gone.
  - "Computing the Welch spectrum of X" with "segment 12 of 73", "Computing the FFT of X (1.05 M points)" with "FFT
    stage 10 of 19", "Computing the zoom FFT (CZT) of X", each with its share and time left; the "Coherent setup…"
    panel's "Computing the spectrum…" adds the same share and time left (its N log N guess until the estimate is
    steady). "Fitting the tone's frequency…" stays the panel's own note (about 70 ms per 10 M samples).
  - "Reading waits3-40MB.wav (40 MB)" ("File 2 of 3: reading …") with "12 MB of 40 MB", cancellable; the scope
    readers report their bytes and now pause between slices when watched, so the page paints.
- The plotter's registry and estimate moved to `lib/waits/` (registry.ts, timeLeft.ts); lib/plotter/waits.ts and
  timeLeft.ts re-export them, so the FFT tool imports no plotter code for its waits.

### How the shares count

- **Send** (handoff.ts `Tally`): the work in one unit: a copied sample 3 (`W_COPY`), a grid point of an uneven axis 6
  (`W_INTERP`), a mapped column's copy, grid and taps, the decimation's folded multiply-adds (decimate.ts
  `decimationWork`, ticked per slice by `decimateSteps`). Node, 4 M samples: the share at half the time 0.46 (copy),
  0.41–0.42 (×10), 0.52–0.61 (×160), 0.44–0.48 (6 M uneven).
- **Analysis** (dsp/progress.ts, metrics/analysisPlan.ts): `runAnalysis` enters phases whose shares come from a cost
  model measured in Node: 10 M Welch 944 ms (statistics scan 122, 75 segments 742, metrics 37, time plot 20); 40 M
  Welch 4.2 s; 2^20 DFT 354 ms (Hann probe 82, spectrum 90, metrics 120); 1 M DFT (Bluestein) 1.16 s; 2^20 CZT of 4 096
  points 709 ms (CZT 499). So: 12 ns per sample scanned, 5 ns per complex point and radix-2 stage, 3 ns per windowed
  sample, 220 ns per bin of metrics, 2 ns per time-plot sample. Inside, Welch reports its segments and one FFT its
  stages (only stages of the main FFT's size: the window's 4 096-point figures are not counted). The worker posts the
  share at most every 40 ms; without a sink every report is a no-op (the page's own short analyses, the tests).

### Timings (production build, Edge 158; `ui-waits3.mjs`)

- 10 M samples sent whole with the core slowed by 15 ms a step (as a slow machine; unslowed the copy takes about
  0.1 s and shows nothing): 30 status changes, 23 % … 99 %, then "Opening the FFT tool with Ch 1". The new tab's
  "Receiving Ch 1 from the plotter (80 MB)" ran 0.19–0.20 s (shown; one share, the scan is under 40 ms), then the Welch
  analysis (worker 1.2 s).
- The 40 MB WAV (reads slowed to 40 ms per MiB): 25–26 changes in 0.9 s, "131 kB of 40 MB" … "40 MB of 40 MB".
- Welch over 10 M samples at 75 % overlap (73 segments of 2^19): 2.1–2.7 s; "about 2 s left" at 1.0 s (36 %), 1.7 s
  left in fact (ratio 1.19); another run "about 1 s left" at 1.0 s with 1.1 s left (0.89).
- A 20 000-sample file: 8 waits laid out, none shown.

### Checks

Unit tests: progress.test.ts (stages counted equal `realFftShape` for 2, 4, 1 000, 1 024, 4 097, 65 536; Welch's
segments; the plan's shares; a counted 4 M Welch never goes back, ≥ 20 reports, ends ≥ 95 %, share at half time
0.25–0.75, the same result as uncounted; a DFT's 2 × 17 stages), handoffProgress.test.ts (copy, ×10, ×160, uneven:
the same payload, rising to 1, at half time 0.25–0.75), registry.test.ts, fftChannel.test.ts (`taken`, `ackTaken`, a
hostile id, blocked, `close`). `npm test` 724 pass; typecheck; check:repo (usePlotHost.ts kept under 40 kB).
`UI_ONLY=waits3,waits3nb,sendfft,sendfftnb,precision` 37 PASS (the first cancel check found the Cancel button gone
between "visible" and the click: it now clicks in the page once the share is in); ui-fftcoherent.mjs and
ui-fftwindow.mjs all pass; harness `npm run check` 305 PASS; the full `npm run ui` 585 PASS 0 FAIL.

### Leftovers

- An analysis is one call in the FFT tool's worker: no cancel (stopping it means ending the worker, which holds the
  received datasets and the plotter's channel). The Compare workspace analyses its datasets on the page in one call,
  and a file's parse after its read (CSV text, WAV) is one call too: neither can show a share.
- The FFT tool's exports (spectrum bins) were not measured; the receive's share is coarse (the scan is quick).

## O3d: the B-PHONE and B-MEM OVERs after the O3b merge (2026-12-07)

`npm run perf` on af6af55 gave B-PHONE OVER (p95 16.5 / 17.7 / 18.0 ms) and B-MEM OVER (10.5 / 10.5 / 14.5 MB per
M samples; the 14.5 run with the worker +579 MB). O3a's run at 199fe7c had B-PHONE 12.7–13.3 ms and B-MEM 10.49.

### A/B, interleaved (agent-workflow.md "Timing a step against the commit before it")

Production builds of both commits (`next build`, `next start`: af6af55 on 3046, 199fe7c in `.ab-head` on 3047), the
same `perf.mjs` of af6af55 run against each in turn with `--only … --runs 1`, alternating, the order swapped between sets.

| Row | 199fe7c (before N1d-6, the FFT commits and O3b) | af6af55 (the O3b merge) |
|---|---|---|
| B-MEM, MB per M samples, 16 runs each | 10.49–10.52, median 10.495 | 10.49–10.52 and one 14.50, median 10.50 |
| B-PHONE p95, ms, 16 runs each | 14.1–30.4, median 16.1 | 13.9–19.4, median 16.4 |
| B-PHONE p50, ms, last 8 runs each | 11.3–14.2, median 12.5 | 11.2–13.1, median 12.5 |

Paired by round, B-PHONE's p95 differs by −15.6 to +3.6 ms (median +0.4 ms over the 16 pairs); the p50 are the same. The
older commit is as far over 16 ms as the new one on this machine today, against 12.7–13.3 ms in O3a's own run: the
baseline drifted (notes-M4.3a.md), the code did not move it. B-MEM's 10.52 runs are +1.1 MB of worker jitter seen on
both commits (the budget sits between 10.49 and 10.52). The single 14.50 run (+160 MB in the worker, the size of
gen-10M-4ch.wav; seen once in 16 af6af55 runs here and once in the owner's three) did not come back in 8 more B-MEM
runs per commit nor in a probe that measured the worker every 0.7 s for 6 s after the autosave (418–419 MB on both
commits each time): transient garbage of the streamed read (the read's buffers are freed, not kept) that the worker
had not collected when the row measured. The forced GC of `memoryNow` (perf-lib.mjs, `HeapProfiler.collectGarbage`
through the page's CDP session) reaches the page's heap, not the worker's. Nothing O3b, N1d-6 or the FFT commits
changed reads files, keeps samples or runs per frame (the waits change only on a job's share, none of which runs
while panning).

### Outcome

No code change: the A/B shows the machine, not the code. Final `npm run perf` against the af6af55 build: 14 PASS,
1 OVER, 1 NOTE: B-MEM 10.50 / 10.50 / 10.50 (PASS), B-PHONE p95 23.6 / 19.0 / 15.7 ms (OVER; the row last after
every other row; alone right after: 17.3 / 18.2 / 15.1). If the spurious B-MEM outlier recurs, a later step could
force a GC in the worker too (a CDP session attached to the worker target), which measures the row as its budget
says ("after GC") without loosening it.

### Checks

`npm run typecheck` clean, `npm test` 653 pass, `npm run check:repo` 9 checks pass; `PLOTTER_PORT=3046
UI_ONLY=progress,progressnb,waits2,waits2nb,phone,touch npm run ui` 54 PASS 0 FAIL. No page code changed, so the
full `npm run ui` was not run again.
