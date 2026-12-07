# Plotter step O2: notes

Step O2 (milestones-2.md "O2: Edge and period counter; the eye's unit interval") is built in three parts: **O2a** the
framework-free engine (this note), **O2b** the counter's page (Calculator tab, Statistics tab, cursors A–B, EN/NB),
**O2c** the eye page (measured UI, Align to an edge, half-period UI, mask in the opening, the MASK FAIL badge; done, "O2c" below).

## O2a: the engine (2026-12-07)

Built: `lib/plotter/edges.ts` (the counter and the eye's UI helpers), `lib/plotter/eyeOpening.ts` (the measured eye
opening and the mask placed in it), the `edges` analysis job, the eye job's `opening`, `mask.place: 'opening'`, unit
tests `edges.test.ts` (6) and `eyeOpening.test.ts` (3), the counter and the opening mask in `sliced.test.ts` (bit for
bit at random steps; 10M job slices), and the harness area `check-edges.mjs` (7 checks).

### Edge definition (edges.ts)

Low level L, high level H (L ≤ H), mid level M.

- A sample is **at high** when y ≥ H and **at low** when y < L.
- The state starts **unknown**; the first sample at high or at low only arms it (no edge: the state before the record
  or a gap is not known).
- From low, the first sample at high counts a **rising** edge; from high, the first sample at low a **falling** edge.
- The edge's **time** is the last crossing of M in the edge's direction before that sample (up: y[i−1] < M ≤ y[i];
  down: y[i−1] ≥ M > y[i]), linearly interpolated between the two samples, so a noisy edge gives one time.
- A sample whose time or value is not finite, or whose time is outside [xMin, xMax], is a **gap**: the state becomes
  unknown, and no crossing or period spans it.
- A **period** is the time between two rising edges of one gap-free run; its high time runs from the first rising
  edge to the falling edge between them. Duty cycle = 100 · Σ high time / Σ period over those periods (mean high time
  over mean period). Period sd divides by n − 1. Frequency = 1 / mean period. Median by selection (`quantilesSl`).

Threshold modes (`EdgeThreshold`):

- `{ kind: 'single', level, margin }`: margin is the **total width** of the hysteresis band centred on `level`
  (L = level − margin/2, H = level + margin/2, M = level); margin 0 is a plain comparator.
- `{ kind: 'schmitt', high, low }`: swapped when high < low; M = (L + H)/2.
- `{ kind: 'auto' }`: p5 and p95 = the 5 % and 95 % quantiles (linear interpolation at p·(n − 1), by `quantilesSl`,
  no sort) of the finite samples in the range; M = (p5 + p95)/2, band 10 % of p95 − p5 centred on M.

The coordinator's independent count (2026-12-07) and this definition agree exactly on the owner's captures, so no
detail of the definition had to be decided differently.

### The owner's captures (check-edges.mjs, auto thresholds)

WFMSS16 (C3), WFMSS17 (C4) and C3 − C4: 10 M samples at 1.25 GSa/s, 8.000 ms, one time axis (equal sample by
sample). The harness's own count (full sort for the levels, a crossing list, then a Schmitt pass) gives the same
counts and period means (equal to the printed digits; within 0.1 ns is the check).

| Trace | Rising / falling | Period mean | Period sd | Duty | Levels L / M / H (V) |
|---|---|---|---|---|---|
| C3 | 400 / 399 | 19.999941 µs | 14.58 ns | 50.00 % | −3.3218 / −3.0293 / −2.7368 |
| C4 | 399 / 400 | 20.000033 µs | 15.17 ns | 50.05 % | −3.3262 / −3.0342 / −2.7422 |
| C3 − C4 | 400 / 399 | 19.999947 µs | 10.10 ns | 50.02 % | −0.5796 / 0.0049 / 0.5894 |

C4 lags C3 by 10.0078 µs (median, each C3 rising edge to the next C4 rising edge, 399 edges). C4's sd is 15.2 ns
against the coordinator's "about 14.6" (the check allows 10 %); its counts and mean agree exactly.

### Timing on 10M samples

- Harness, `edgesSl` stepped directly at the worker's step (2^15 samples): a generated 10M Float32 square wave (400
  periods, noise): auto 2082 steps, longest 1.42 ms, 284 ms in all (the copy for the quantiles and the selection
  are most of the steps); Schmitt 306 steps, longest 0.55 ms, 85 ms. The owner's C3: 3819 steps, longest 1.66 ms,
  264 ms.
- Through the data core (`sliced.test.ts`, with the trace's transformed copy made in steps): `edges` auto longest
  slice 3.25 ms, 56 slices, 206 ms; single 3.26 ms, 25 slices, 89 ms.

### API for O2b

- Job: `analyse` with `key.kind: 'edges'`, `key.range: [xMin | null, xMax | null] | null` (null: whole trace; the
  view or A–B as the range), `key.params.edges: { threshold: EdgeThreshold, cap?: number }` (`checkRequest` refuses
  non-finite levels, a negative margin and a cap over `EDGE_TIMES_CAP`). Any analog trace, formula traces included:
  the job reads the trace's own times and samples (`timesOf`, `samplesOf`), with its transforms.
- Result `EdgeResult`: `levels { low, mid, high, p5, p95 }` (`null`: no finite sample or a level not finite),
  `samples`, `rising`, `falling`, `periods`, `period { mean, median, min, max, sd } | null`, `frequency | null`,
  `dutyCyclePct | null`, `risingTimes` / `fallingTimes` (Float64Array, the first `cap` = 100 000 by default),
  `timesCapped` (true when a count exceeds `cap`; the counts and statistics always use every edge), `cap`,
  `firstTime` (the trace's first sample time, the eye fold's origin). Posted by structured clone, not transferred
  (the job cache keeps the result).
- The Statistics tab's estimates are the `auto` mode over the tab's range; the cursor measurements the same with
  `range: [A, B]`.
- `countEdges(x, y, opts)` is the same in one call (tests, small inputs).

### API for O2c (the eye)

- `eyeUiFromEdges(edges, { half?, phase?, uiSpan? })` → `{ uiPeriod, triggerOffset, uiSpan } | null`: UI = the
  median rising-edge period (`half`: half of it); the trigger offset puts the first counted rising edge at `phase` UI
  of the fold (default 0.5, half: 0) = "Use measured period" + "Align to an edge".
- **Half-period UI**: the existing fold (`eyeDiagramSl`) already folds at any `uiPeriod`, but it cuts windows of
  `uiSpan` UI one after another, so with UI = period/2 the two halves overlay only for an **odd** span (span 2 = one
  whole period per window, every window alike). `eyeUiFromEdges({ half: true })` returns span 1 (an even span is
  rounded down to odd). Nothing else was missing.
- `eyeUiFit(lists, ui, triggerOffset, firstTime)` → `{ edges, coherence, spreadRms, spreadPP, meanPhase, matches }`:
  the edges' phases mod UI (circular statistics); `matches` when spreadRms ≤ `UI_FIT_RMS` (5 %) of the UI. Pass
  `[risingTimes]` for a full-period UI and `[risingTimes, fallingTimes]` for a half-period UI. `!matches` is the
  page's "UI does not match" note.
- Eye job result: `{ metrics, mask, opening }`; `opening: EyeOpeningResult { opening: EyeOpening | null, reason,
  threshold, amplitude }`, `EyeOpening { x0, x1, width, centerX, top, bottom, height, centerY }` in the fold's
  coordinates (phase from the fold's start, values). Reasons (`EyeOpeningReason`): `noData` (fewer than two
  segments), `oneLevel` (a quarter of the phase bins or fewer hold samples on both sides of the threshold: likely a
  whole period per UI, offer the half-period UI), `closed` (no gap of 10 % of the amplitude over 4 bins in a row),
  `atEdge` (the only opening touches an end of the span: offer Align to an edge).
- **Mask placement**: `EyeMaskConfig.place?: 'centre' | 'opening'` (kept by `checkFigure`). Absent/`centre` is the
  old placement, unchanged (no harness expectation moved). `opening`: the hexagon centred in the opening, half width
  `marginX` × its width and half height `marginY` × its height (each clamped 0.05–0.45); with no opening the mask
  result is `{ polygon: [], violationCount: 0, passed: false, opening: null, reason }` (draw nothing, show the
  reason's note, no FAIL badge). The worker (`eyeMaskSl`) and the scene (`evaluateEyeMask` over segments, through
  `eyeOpeningOfSegments`) give the same result, bit for bit. O2c turns `place: 'opening'` on (for new eyes, or
  always) and must set it in the figure, since the scene draws the mask from `figure.eye`.

### Left for O2b and O2c

- O2b: the Calculator tab's form (mode, levels, range: view / whole / A–B), the result card with the edge list to
  copy (say when capped), the Statistics tab's auto estimates and the cursor measurements, EN/NB strings.
- O2c: open the eye with `eyeUiFromEdges` (the counter's job first, auto), the buttons, the half-period choice when
  the duty is near 50 % (span 1), `eyeUiFit` for the note, `place: 'opening'` and the reason notes, and the MASK FAIL
  badge kept clear of the legend; the eye of WFMSS16 opened with defaults shows one clean period (milestones-2.md O2
  "Done when").

## O2b: the page (2026-12-07)

Built: `components/Plotter/EdgeCounter.tsx` (the counter), `EdgeEstimates.tsx` (the auto estimates), `JobBusy.tsx`
(the busy note), `useHostJobsProgress` in `useHostJob.ts`, `PlotHostLink.analyse(…, onProgress)`, the core's
`jobProgress` reply, words in `lib/ui/i18n/plotterEdges.ts` (EN and NB, out of the first load), styles in
`styles/PlotterEdges.module.css`, the harness area `ui-edges.mjs` (`edges`, `edgesnb`).

### Where it lives, and why

- **The counter is a section at the end of the Calculator tab** (`plotter-edges`), not a seventh tab: the dock's
  strip and the closed dock's tabs on the status line already carry six, and a seventh crowds the status line and
  the phone strip; the milestone names the Calculator; and a formula made above it (C3 − C4) is counted right below.
- **It counts live, no Count button**: the job is sliced and cached, the number fields commit on Enter or blur, the
  View and A–B ranges settle 120 ms after the view or cursors rest (`useAnalysisRange`), and a job whose key is no
  longer wanted is cancelled (`useHostJobs`). Auto on 10 M samples takes about 0.36 s on the page with the busy note.
- Controls: trace (any analog trace, formula traces included; the active one until another is chosen), range (View /
  Whole trace / A–B; A–B is disabled with the hint "Place cursors A and B (C) to count between them." while the
  cursors are off), threshold (Auto; One threshold + margin; High and low), fields in the trace's unit, filled from
  the trace's auto levels once known (an auto job is asked while a manual mode's fields wait for them). Settings are
  kept in a module variable for the session (switching tabs keeps them; per trace for the levels).
- Results: rising, falling, complete periods, period mean/median/min/max/σ, frequency (1 / mean), duty cycle, the
  levels used. **Copy edge times**: one line per edge in time order, `rising` or `falling`, a tab, the time (full
  precision; the words are the same in both languages, as data); "Only the first 100 000 edges of each direction
  are copied." when `timesCapped`.
- **Statistics tab** (`plotter-edges-est-stats`, under the statistics tiles): auto levels over the tab's range:
  rising / falling edges, frequency from the median period, duty cycle.
- **Measurements tab** (`plotter-edges-est-ab`, under the cursor readout while the cursors are on): auto levels over
  A–B: edges, median period, frequency from it. The status line's ΔX readout is one line with no room; the dock's
  cursor tiles are where A–B is read, so no new panel.
- Every job is asked only while its tab is open. The counter and the estimates ask the same key for the same trace,
  range and mode, so one's result is the other's at once (the page's job cache).

### The busy note and progress (owner, 2026-12-07)

- While a job runs, its result area is `aria-busy=true` and shows only `JobBusy` (no stale numbers): what runs
  ("Counting edges of C3 − C4…", NB "Teller kanter i …"), the share done ("42 %") and a bar (indeterminate before the
  first report), and after 1 s with countable progress a rounded time left from the rate so far ("about 5 s left";
  under 10 s to the second, to 5 s under a minute, then minutes). `role=status`, polite.
- Progress path: a sliced computation calls `reportProgress(f)` (sliced.ts) before a `yield`; `JobQueue.slice`
  points the sink at the running job and calls `onProgress(job, done)` after a slice in which the share moved by 1 %
  (`PROGRESS_STEP`); the core posts `{ type: 'jobProgress', job, done }` for page jobs (checked by `checkReply`,
  0–1); `PlotHostLink.analyse(key, datasetId, onProgress)` listens for its job; `useHostJobsProgress` keeps a
  `JobProgress { done | null, startedAt }` per running job. At most about 100 messages per job.
- `edgesSl`'s shares, by the steps each part takes on 10 M samples: auto copies the finite samples (0–15 %),
  selects the quantiles (15–85 %, through `progressed(gen, from, to, expectedSteps)`, an estimate of 5 · k / step
  steps that never reports past 98 % of its share), scans (85–99 %); single and Schmitt scan (0–99 %).
- **For O3** (a site-wide indicator for every plotter calculation): any sliced job reports by calling
  `reportProgress` (or wrapping a part in `progressed`), nothing else; the page side is `useHostJobsProgress` and
  `<JobBusy what progress testId>`, which needs only a label and a `JobProgress`. The `plotter.job.*` words are in
  `plotterEdges.ts` (lazy); O3 should move them to a first-load file if the indicator is on the first screen.

### Fixed on the way

- `keyString` (core.ts), the core's result cache key, left out `params.edges` (O2a), so an `edges` job with another
  threshold on the same trace and range got the first threshold's cached result (High/low and One threshold showed
  the auto counts). It now holds `params.edges`; `worker.test.ts` checks five thresholds give five keys.

### Harness (ui-edges.mjs, 2026-12-07)

Square wave (CSV, 80 000 samples at 20 MS/s, 200 periods of 20 µs, 2 µs ramps, noise ±0.03): Auto 200/200/199
(levels 0.448–0.552); High/low filled 0.5522/0.4477, then 0.6/0.4: 200/200/199; One threshold 0.5, margin 0: 234/234;
Copy: 400 lines, first rising at 4.945 µs; A = 200 µs, B = 1 ms: 40/40/39, the A–B estimate 40/40, median 20 µs,
50 kHz; Stats estimate 200/200, 50 kHz, duty 50.01 %. 10 M-sample WAV (50 000 periods): busy note seen with
`aria-busy` and 55–61 rising percentages, result 50 000/50 000 after about 0.36 s. 390 px: the section is 374 px
wide in the window. Owner's WFMSS16 (C3) by exact path: 400/399/399. Full `npm run ui`: 475 PASS, 0 FAIL (486 checks, 786 s); `npm run verify` passes.

### Left for O2c

- The eye's measured UI: ask `edgesSpec(link, trace, null, { kind: 'auto' })` (EdgeEstimates.tsx) with
  `useHostJobsProgress`, show `JobBusy` while it runs, then `eyeUiFromEdges` / `eyeUiFit` as "API for O2c" above says.

## O2c: the eye's unit interval (2026-12-07)

Built: `lib/plotter/eyeUi.ts` (the measured UI, the half fold, the fit, the automatic UI), `lib/plotter/scene/eyeBadge.ts`
(the badge clear of the legend), session.ts `amend`, `components/Plotter/useEyeUi.ts`, `EyeUiStage.tsx` (lazy),
`EyeUiControls.tsx`, `EyeResults.tsx`, words `lib/ui/i18n/plotterEye.ts` (EN/NB, lazy), `styles/PlotterEye.module.css`;
tests `eyeUi.test.ts` (4) and `scene/eyeBadge.test.ts` (3); harness areas `eyeui` and `eyeuinb` (`ui-eye.mjs`).
Module map: [modules-page-eye.md](modules-page-eye.md).

### What the eye does now

- **Opening the eye** (or choosing another eye trace) runs the `edges` job with auto levels over the trace's whole
  record and sets UI = the median rising-edge period, span kept (2 by default), trigger offset with the first rising
  edge at 0.5 UI (`eyeUiFromEdges`). While it runs the plot shows `JobBusy` at its top ("Measuring the period of C3…",
  percentage, time left). The change has **no undo entry of its own** (`sess.amendFigure`, session.ts `amend`): it
  belongs to the edit that opened the eye or changed its trace, so Undo takes both back and the measurement is not
  run again in a loop (after Undo to an eye without a UI the cached job answers at once).
- **"Set by the visitor"** is `figure.eye.uiFrom`: absent (never set: measured when opened), `period` / `half`
  (measured on `uiTraceId`; measured again when the eye's trace differs), `visitor` (typed in the UI field: never
  replaced). Saved in workspaces and the autosave like every figure field; `checkFigure` keeps a known value, drops
  an unknown one (a repair), and **upgrades older saves**: no `uiFrom` and a UI other than the default 100 ps counts
  as `visitor` (a preset's or typed UI is kept); the default UI stays absent (measured). The SerDes example sets
  `uiFrom: 'visitor'` (its 10 Gbps NRZ UI is known; the rising-edge period of PRBS data is not its bit time).
- **Controls** in the dock's Measurements tab ("Unit interval" box above the eye tiles, `data-meas="eyeUi"`), in the
  Inspector's Figure › Mode (hidden in Quick mode, hence the dock) and as a UI chip on the plot (where the measurement
  chips are in the time modes; a click opens the dock box): the UI field with its source ("Measured: the period of
  C3", "Set by you"), offset, span, **Use measured period** and **Align to an edge** (one labelled undo entry each),
  **Whole / Half period** shown when the half fold fits (`halfFits`: rising and falling edges within 5 % RMS of one
  phase of a half-period fold, i.e. duty near 50 %) or is on; Half = UI P/2, span 1, a rising edge at the fold's start
  (O2a's odd span), the opening between the crossings.
- **The note** when the UI does not fit (`eyeUiFit` not matching; a UI of k whole periods is tested at UI/k, one under
  3/4 of the period against both edge lists as a half fold): "The unit interval does not match the signal's period
  (20 µs measured); edges are smeared across the eye." with Use measured period (the half fold kept when it was on),
  in the dock, the Inspector and on the plot.
- **Mask placement**: turning the mask on writes `place: 'opening'` (a Mask position list offers In the opening /
  Centred on the UI; saved masks without `place` keep the centre placement, so no older figure moves and the worker's
  `checkFigure` of job params is unchanged). With no opening: no polygon, no PASS/FAIL tile, no badge on the plot or in
  exports, and the dock's note per reason (`plotter-eye-mask-note`, noData / oneLevel ("…choose Half period") /
  closed / atEdge ("…use Align to an edge")).
- **The badge** (canvas, SVG, PNG, PDF from the display list; TikZ and matplotlib at the same box) goes to the first
  corner of the eye's lane, 10 px in, in the order upper left, upper right, lower left, lower right, whose box grown
  by 4 px does not meet the legend's box; else just below the legend, else above it, inside the lane
  (`placeEyeBadge`). Checked at every `LegendPosition`, two sizes and a dragged legend (unit test), and in the SVG
  export at upper left and upper right (harness).

### Fixed on the way

- `pickModeTrace` returns null when `figure.eye.traceId` is absent (no trace chosen yet), so the dock's eye tiles
  (`useAnalysisResults`) asked no eye job until a trace was picked; both the tiles and `useEyeUi` now read a missing
  id as "none chosen" (the first visible trace, as the eye draws it).
- `eyeOpeningSl` (O2a) cut a sparse eye's opening into pieces: with a few samples per UI at phases locked to it (the
  SerDes example, ~24 per UI at 64 bins per UI) empty bins broke every run, giving `closed`. Bins no sample falls in
  are now skipped (a run's width is from its first to its last open bin; the rails are read in its open bin nearest the
  middle; `oneLevel` counts against the bins that hold samples). Dense records are unchanged (`eyeOpening.test.ts`,
  `sliced.test.ts` bit for bit).
- Hooks asking the same job key ran it once each; `useHostJob.ts` now shares a job in flight between hooks
  (`joinJob`: started by the first, cancelled when the last stops wanting it), so the stage, dock and Inspector run
  one edge count.

### Harness (ui-eye.mjs, 2026-12-07)

50 kHz sine and square (CSV, 20 MS/s, 200 periods): UI 20.0007 µs (sine, spread 0.23 % of the UI) and 20.0005 µs
(square, 0.16 %), busy note seen; Half period 10.0002 µs span 1, mask in the opening, PASS; SVG badge clear of the
legend at upper left (badge moved to the upper right) and upper right; 15 µs typed: the note on dock and plot, fixed
to 20 µs, Undo back to 15 µs; Align: 3 µs → 13.31 µs (rising edge mid-UI), Undo; whole period with the mask: reason
oneLevel, no badge tile, no MASK in the SVG. 10 M-sample WAV: busy note with ~50 percentages, UI 19.99999 µs (the
mode switch, the 10 M fold and the autosave together about 11 s). Owner's WFMSS16 (C3) by exact path: default eye UI
20.0000333 µs, spread 0.059 % of the UI, one clean period per UI (two shown, span 2); Half period with the mask: in
the opening, MASK PASS, badge upper left with the legend upper right. EN and NB.
Full `npm run ui`: 486 PASS, 0 FAIL (498 checks, 839 s; no earlier expectation changed); `npm run check` 230 PASS; `npm run verify` passes.
