# Plotter P1: main-thread quick wins

P1 was split by the coordinator into **P1a** (stop per-frame recomputation: F5, F6 per-frame part, F7, F9, F10) and
**P1b** (autosave split F4, worker transfers F11, minimap F12).

## P1a

**What changed**

- **F5:** `components/Plotter/useResolvedTraces.ts` builds `resolvedTraces` from `[datasets, traces, waterfallOffset]`
  only (never the view) through `TraceResolver` (`lib/plotter/traceResolve.ts`): a trace object is kept until its
  config object, arrays, kind, digital track or run label change, and the returned array is kept when no element
  changed, so `activeTrace` and every memo keyed on traces are stable during pans and zooms. `resolveTracesFromDatasets`
  is gone from `usePlotterStudioHelpers.ts`; `applyTraceTransforms` stays as the reference the harness compares with.
- **F6 (per-frame part):** the resolver keeps each transformed copy (X offset, Y gain, Y offset with the waterfall rank)
  until its source array or transform changes; an X copy survives a Y-only change. The pyramid and bounds caches now
  hit on every frame. The copies themselves remain (draw-time transforms are P2).
- **F7:** `windowMinMax` in `layout.ts` finds the window by binary search and asks `pyramidRangeMinMax`
  (`pyramid.ts`): full buckets of the level whose stride is near sqrt(span/2), the partial buckets at both edges
  scanned sample by sample, non-finite values skipped as the scan did. Used when X is sorted and all finite
  (`ArrayBounds.allFinite` is new); on a log axis it answers when the window's minimum is positive, otherwise the old
  scan runs. Histogram, eye and mini-FFT results inside `computePlotLayout` are memoised per (x, y, settings) too
  (`memoOnData`), so those modes no longer recompute per frame either.
- **F9:** `engineExtras.ts` caches decoded frames per (protocol, baud, source arrays) in a 16-entry LRU and
  `sliceAnalogToDigital` results per (y, x, threshold); the paint only reads them.
- **F10:** the Analysis memos moved to `components/Plotter/useAnalysisResults.ts`: each runs only while its tab is
  open (Measurements: readouts, measurements, delay, eye tiles; Stats: statistics and fit), keyed on the trace arrays
  rather than the object; the range bounds settle 120 ms after the view or cursors stop (`useSettled`), the scope
  switch applies at once. The Y-cursor defaults and edge jumps use `rangeYMinMax` (one pass, no sort) instead of the
  full statistics. `MultiTraceMatrix` settles its window the same way.
- **Found while measuring B-LONG:** the remaining 31 s task was opening the Matrix tab and the 13 s one going back to
  Measurements. `computeWaveformMeasurements` paired edges with `Array.find` from the start for every edge, quadratic
  in the number of edges: 35 s for one 10M-sample 1 MHz sine (100k edges). It now pairs sorted crossings with two
  forward pointers (the old search stays for unsorted crossings) and uses typed copies and the typed sort in
  `estimateLevels`; `computeStats` uses typed arrays and the typed sort (3.6 s to 0.7 s on 10M). Both were compared
  with the previous versions on 300 and 40 random cases (sine, square, noise, steps, NaN, jittered X, windows):
  identical JSON output. The only possible difference is `-0` against `0` in a percentile, which shows the same.

**Checks.** `npm run verify` passes. Harness `npm run check`: 73 PASS, 0 FAIL, 7 SKIP, 4 NOTE, with two new engine
checks: `zoomed auto-Y from the pyramid (F7)` (gen-1M-2ch-like data: 1M samples, a sine with noise and spikes, the
second channel with NaN, ±Infinity and a jittered time axis; 400 windows from one sample to past both ends, linear and
log axes, against brute force) and `stable traces (F5, F6)` (same numbers as `applyTraceTransforms`, identity kept,
only the changed trace's object and copy rebuilt). `npm run ui`: 132 PASS, 0 FAIL, 1 XFAIL (F44), 0 XPASS.

**A/B** (`npm run perf --only B-PAN,B-PAN-W,B-LONG,B-HOVER --runs 1`, interleaved head, P1a, head, P1a; `next start`
builds, P1a on 3026, `c14207d` in the `.ab-head` worktree on 3028; then two more P1a runs after the measurement fix).
Work per frame in the page's main thread; B-LONG on a fresh gen-10M-4ch page.

| Row | c14207d (run 1 / run 2) | P1a before the measurement fix (1 / 2) | P1a final (1 / 2) |
|---|---|---|---|
| B-PAN p50 / p95 | 15.0 s / 15.0 s; 15.1 s / 15.1 s (4 frames) | 2.8 / 4.1 ms; 2.9 / 4.5 ms (118 frames) | 2.9 / 4.3 ms; 2.8 / 4.2 ms |
| B-PAN-W p50 / p95 | 15.4 s / 15.5 s; 15.1 s / 15.3 s | 3.8 / 5.4 ms; 3.6 / 5.2 ms | 3.7 / 5.0 ms; 3.7 / 5.1 ms |
| B-HOVER p50 / p95 | 1.2 / 2.2 ms; 1.2 / 2.0 ms | 1.3 / 1.9 ms; 1.3 / 1.9 ms | 1.2 / 1.8 ms; 1.3 / 1.8 ms |
| B-LONG longest (count, total) | 34.3 s (15, 144.5 s); 34.3 s (15, 144.8 s) | 31.1 s (4, 47.0 s); 31.4 s (4, 47.3 s) | 2.6 s (4, 6.2 s); 2.6 s (4, 6.1 s) |

B-PAN and B-PAN-W went from about 15 s to about 3–4 ms per frame (a factor of about 5000) and now pass their
budgets; B-HOVER is unchanged (it passed before).

**Where B-LONG stands** (per step, a scratch script reading long tasks after each step): pan, zoom, hover, select and
the marker drag have no long task. Opening the Matrix tab is 2.6 s (four traces × statistics and measurements of 10M
samples), the Stats tab 0.8 s, back to Measurements 0.6 s. These run once per tab opening and data change, never per
frame; moving them off the main thread is P3b. The autosave step waits 60 s and sees no save: the 10M autosave still
fails inside its `try` (F4).

**For P1b**

- The autosave is the next long task (F4): on gen-10M-4ch it takes about 2 s and writes nothing. View changes are
  apart from the document since B2b; check whether a pan still schedules an autosave.
- "select" (a click on the canvas) takes 2.3 s of wall time with no long task over 50 ms; worth a look when
  measuring.
- The Analysis range settles 120 ms after the view stops (`SETTLE_MS` in `useAnalysisResults.ts`); the harness does
  not depend on it today.
- Opening the matrix and stats tabs is still seconds of main-thread work on 10M samples (P3b worker).

## P1b

**What changed**

- **F4 (autosave split):** `lib/plotter/idbAutosave.ts` was rewritten. The 800 ms timer now only builds the workspace
  JSON without samples (`serializeSessionMeta`: `ysplot-v2`, `datasets: []`, `datasetKeys`; about 5 kB with
  gen-10M-4ch) and stores it in IndexedDB `yotasage_plotter_studio_v1` (version 2) `sessions`/`workspace`. Datasets
  are stored natively: a manifest per dataset in `datasets` (names, units, digital labels, `{ $a, n }` array
  references) and each Float64Array in `chunks` as copies of 2^17 samples under `[array key, chunk]`, one transaction
  per chunk, each started from `requestIdleCallback` (500 ms timeout). Keys are per dataset object and per array
  (WeakMaps), so a view or style change writes no samples, and a dataset rebuilt around the same arrays writes only its
  manifest. After the workspace is written, manifests and arrays it no longer names are deleted. Saves run one at a
  time, the newest waiting one next. Saving starts only once the restore has finished, so a slow restore of a large
  session is never overwritten by the preset.
- **Copies removed:** the second copy (`localStorage` for ≤ 60 000 points) and the third (`ys_plotter_autosave_v1`
  when IndexedDB failed) are gone. **Choice:** without IndexedDB (or when its write fails) the page keeps the small
  `localStorage` copy of the whole session (`saveSessionAutosave`, ≤ 60 000 points, ≤ 3.5 MB) under
  `ys.plotter.autosave.v1`, since a workspace without its samples restores nothing.
- **Restore:** `loadAutosave` reads the split form and hands the workspace value with its arrays in place to
  `deserializeSession`, so `checkWorkspace` checks it like a file (`Checker.data` takes a Float64Array as it is and
  counts it against the cap; the reader also stops at the cap before allocating). A missing or damaged chunk throws and
  the page starts fresh. Older autosaves still restore: the pre-P1 string in `sessions`/`autosave_latest` (IndexedDB
  version 1 is upgraded in place), then `localStorage` `ys.plotter.autosave.v1` and `ys_plotter_autosave_v1`; all three
  are removed after the first save in the new form. `adoptRestored` gives the restored datasets their stored keys, so
  a reload writes no samples again.
- **F11:** `worker.ts` replies through `reply()`, which transfers every distinct ArrayBuffer of the dataset or values.
- **F12:** the minimap measures its canvas with a `ResizeObserver` and a `(resolution: …dppx)` media query and draws at
  CSS size × device pixel ratio (up to 3); its range is the X arrays' cached minimum and maximum (`getArrayBounds`,
  now exported from `layout.ts`), and its Y range the cached bounds too (was every 400th sample). **Unsorted X is drawn
  as dots** (at most 4000 per trace, evenly strided) rather than sorting a copy: no extra memory and no line scribbled
  back and forth. It also redraws after switching back from Histogram, Eye or XY mode (the canvas remounts).
- **B-LONG, cheap fixes on the main thread:** `lib/plotter/select.ts` (quickselect) replaces the full sorts: the five
  percentiles of `computeStats` are selected in place on its own copy (10M: 0.77 s to 0.25 s), `estimateLevels` selects
  its two percentiles and copies only when it needs them, the medians of edge deltas and periods are selected on a
  typed copy instead of a comparator sort, and the ten crossing lists of `computeWaveformMeasurements` come from one
  pass (`findCrossingsAt`; 10M: 0.64 s to 0.21 s). `computeScientificFit` and `computePolynomialRegression` collect
  into typed arrays (linear fit of 10M: 0.63 s to 0.27 s). Compared with f130620 on 1200 random cases (sine, square,
  noise, steps, few values, NaN, jittered and reversed X, windows) for measurements, statistics and delay, and 780 fit
  cases: identical JSON. The Matrix tab caches each trace's results per arrays and window and computes the first 1M
  samples while rendering, the rest one part per task (cells show "…" until done).
- **"select" taking 2.3 s:** not reproduced. Traced step by step 15 s after the load (scratch script, CDP trace), the
  click is 30 ms wall on both f130620 and P1b. The 2.3 s in P1a's B-LONG was the step waiting behind the load's
  2 s autosave callback (head's B-SAVE (10M) callback is 2.0 s), which F4 removed: B-LONG now runs all 7 steps in 3 s.

**Checks.** `npm run verify` passes. Harness `npm run check`: 74 PASS, 0 FAIL, 7 SKIP, 4 NOTE (new: quickselect's
quantiles and median against the typed sort on 72 arrays). `npm run ui`: 134 PASS, 0 FAIL, 1 XFAIL (F44), 0 XPASS;
new area `autosave` (`ui-autosave.mjs`): a pre-P1 autosave written directly in IndexedDB version 1 restores with
every sample (NaN too) and is migrated; gen-1M-2ch restores after a reload with the same keys and chunks and 64
probes per array equal to the file. `ui-lib.mjs` reads the autosave from IndexedDB now (`readAutosave`).

**A/B** (`npm run perf --only B-SAVE,B-LONG,B-PAN,B-HOVER --runs 1`, `next start` builds, P1b on 3026, f130620 in the
`.ab-head` worktree on 3028; interleaved head 1, P1b 1, head 2, P1b 2 with 4 MiB chunks, then P1b 3, head 3, P1b 4
with the final 1 MiB chunks written in idle time). Main-thread work; gen-10M-4ch unless noted.

| Row | f130620 (runs 1 / 2 / 3) | P1b, 4 MiB chunks (1 / 2) | P1b final (3 / 4) |
|---|---|---|---|
| B-SAVE, preset (callback + put) | 0.7 / 0.6 / 0.6 ms | 0.2 / 0.2 ms | 0.1 / 0.0 ms |
| B-SAVE (10M), JSON part | 2.0 s (callback; writes nothing) ×3 | 0.1 / 0.4 ms | 0.1 / 0.2 ms |
| B-SAVE (10M), dataset write | none (fails) | 100 puts, 475 ms, longest 5.4–5.9 ms | 385 puts, 258–260 ms, longest 3.6–4.0 ms, 3.5 s |
| B-LONG longest (count, total) | 2.5 s (4, 6.0 s); 2.5 s (4, 6.0 s); 2.7 s (4, 6.2 s) | 557 ms (5, 1.3 s); 551 ms (4, 1.2 s) | 545 ms (5, 1.3 s); 692 ms (5, 1.5 s) |
| B-PAN p50 / p95 | 2.7 / 5.1; 2.8 / 4.2; 2.8 / 3.8 ms | 3.9 / 15.3; 4.1 / 15.1 ms | 3.9 / 5.2; 4.0 / 5.3 ms |
| B-HOVER p50 / p95 | 1.2 / 1.9; 1.2 / 1.9; 1.3 / 1.8 ms | 1.2 / 1.8; 1.3 / 2.1 ms | 1.2 / 1.8; 1.3 / 2.0 ms |

B-SAVE passes on both rows (≤ 2 ms). B-PAN passes (p95 ≤ 8 ms) but is about 1 ms higher at p50 than f130620: B-PAN is
the first row after the load, so its frames overlap the 3.5 s dataset write, whose chunks run in the idle time after
each frame (rAF p95 stays 16.9 ms). The first try, 4 MiB chunks without idle scheduling, raised the pan p95 to 15 ms;
that is why the chunks are now 1 MiB and wait for idle time. B-HOVER is unchanged.

**B-LONG does not pass.** The longest task (0.55–0.69 s) is opening the Stats tab: `computeStats` and
`computeScientificFit` of one 10M-sample trace in one render (about 0.25 s each). Next: the Matrix parts (about
0.13 s each on the zoomed window), back to Measurements (0.33 s: measurements and propagation delay of 10M samples).
These are single passes and selections over 10M samples now; splitting them further on the main thread would mean
chunking each algorithm, which is what the P3b analysis worker replaces. Everything else in the session (pan, zoom,
hover, select, marker drag, autosave) has no long task.

**P1's Done when:** B-SAVE passes; B-PAN improved by the A/B (P1a: 15 s to 3–4 ms per frame); autosaves written before
P1 restore; `npm run verify` passes. **Not met:** B-LONG (Analysis tabs on 10M samples, 0.55–0.7 s; P3b).

**For P3b / later**

- The worker should hold and write the datasets (F4's remaining part: 385 chunk copies and clones, about 0.26 s of
  puts, still run on the main thread in idle time) and run the Analysis computations (B-LONG).
- architecture.md §9 plans a new database `ys-plotter`; P1b kept `yotasage_plotter_studio_v1` (bumped to version 2)
  so the old string sits next to the new stores and migrates in place.
- Two tabs of the plotter share one autosave; the last to save wins, and its clean-up may delete the other tab's
  stored datasets (that tab writes them again when its dataset list next changes). Before P1 the last save won too.
