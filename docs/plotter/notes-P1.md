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
