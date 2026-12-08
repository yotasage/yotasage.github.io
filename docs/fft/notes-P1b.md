# Notes from step P1b: the page on the analysis worker, and B-SETTING under budget

**Done**: the plot, hover and Compare draw the worker's reduced series; the example is analysed once, in the worker
(P31); files are read in the worker; every analysis runs in the worker when there is one; the worker-lost notice
(E37); B-SETTING 229 ms. Files in [modules.md](modules.md) (worker, dsp, plot, components/Fft).

## 1. The page on the worker

- An `analyse` carries a `PlotHint` (Y unit, scale, log X, the plot's width in columns: `plotColsRef`, kept by
  PlotStage). The worker posts the whole spectrum's reduced series (`seriesOf`: per column lo, hi, the peak bin and its
  frequency, and the Y range from bin 1) with the result; the client keeps series per result object (`seriesNow`), and
  asks the worker for another unit, scale, axis or width (`seriesFor`), the plot keeping its last picture meanwhile.
  For a result the worker does not hold (newer one in, worker gone) the page reduces the result's power itself.
- `buildPlotSpec(…, { reduced })`: the series as lo/hi pairs per column; limits from `vmin`/`vmax`; markers and Window at
  f₀ read their bins' power through `plotLevel` (a unit test: the same limits, markers, floors and label as from every
  bin). No unit array is made on the page for the spectrum tab. Figure exports still build every bin when saved (E1, E31).
- Hover (`PlotSpec.hoverPeaks`): the highest bin among the columns inside the pointer's pixel column, at its exact
  frequency (a unit test at the tone). Part of E28; zoom and pan stay U2.
- Compare (P32): each entry's reduced series from its panel (`panels`); B-COMPARE passes (XFAIL removed).
- P31: `result` starts null (`fft-first` holds the place, "Analysing the example…"); one analysis, in the worker.
- With a worker, small analyses run there too: the page's first run of the analysis code was the 60–64 ms task of
  B-COMPARE (the chunk loaded and compiled cold: Long Animation Frame attribution). Without a worker the cost model
  rule of P1a stays.
- Files: `readFileAsync` sends the `File` to the worker (`read`, checked: fix fields, `File` instances), which reads it
  with lib/fft/data/open.ts and holds it under the page's key; the page gets the columns only under 4 MB. Problems come
  back as `ReadProblem` (`ReadFailed`); the wait's × cancels at the next progress; if the worker stops mid-read the file
  is read again on the page.
- Worker lost (E37): the datasets only it held are taken off the list (the example comes back if none is left) and a
  notice (`fft-worker-lost`) names them with "Open again…" (`fft-open-again`, a file picker) and Dismiss; plotter sends
  are named as "send again". Not covered by `npm run ui` (no way to kill the worker from the page): BL candidate.

## 2. B-SETTING: where the time went (Node, the BH run after Hann, cold as in the browser)

| Part | Before | After | Change |
|---|---|---|---|
| Window made (`cosineSum`, 2^20 BH) | 33–45 ms | ~4 ms | one cosine a sample, Chebyshev recurrence for the multiples, symmetry |
| Window response for the measurement (`windowResponse`, frac 0) | ~30 ms (an FFT) | <3 ms | closed form for cosine sums: N·a₀ at 0, (−1)^k N·a_k/2 at ±k |
| Spur candidates' local medians (`selectInPlace`) | ~35 ms | ~10 ms | `LocalFloor.exceeds`: count the window's bins under the threshold (exact, monotone) |
| Window shape figures (first use of a kind) | ~19 ms | 0 | the worker works them out for the fixed windows while idle after the first result; key by the kind's own parameter |
| Page after the result (hydrate, React, plot) | 26–44 ms | ~23 ms | reduced series posted with the result |

What is left (Node, cold): FFT 2^20 ~25 ms, the sine fit 20 ms (4 passes; kept: A-SINE's data are the record), the
measurement ~45 ms, the grid medians and the global median ~15 ms. `npm run check` PASS 312, FAIL 0 after every change.

## 3. Numbers (`npm run perf`, Edge, workstation, 5 runs, medians)

| Budget | P1a | P1b | |
|---|---|---|---|
| B-SETTING ≤ 250 ms | 288 ms (worker 262) | **229 ms** (worker 205; p95 243); one whole run gave 255 (first run of five slow, max/min 1.8) | PASS |
| B-START | 312 ms, task 83 ms | **283 ms, no long task** | PASS |
| B-COMPARE | task 448–511 (S1c), XFAIL | **no long task** | PASS |
| B-LONG | 54 ms, 1 task | 53 ms, 1 task | OVER: see below |
| B-WELCH | 1.36 s | 1.24 s | PASS |
| B-CANCEL | 6.6 ms | 13.1 ms | PASS |
| B-MEM | +103 MB | +98 MB | PASS |
| B-HOVER | — | p95 2.5 ms | PASS |
| B-OPEN-WAV | (S1c 1.37 / 1.56 s) | 1.61 s (analysis 1.24) | OVER, as S1c's run B |
| B-OPEN-CSV | — | 1.61 s, no long task | PASS |

**B-LONG** is not the file read (now in the worker; no task while reading): its one task is the PDF export's first
load of `@cantoo/pdf-lib` (a 564 kB chunk; Long Animation Frame: "classic-script 50 ms" at the click). It goes with
B-EXPORT's "off the main thread" (export in the worker, step E1 or a P step); preloading it in idle time would only move
the task. Proposed for the coordinator: B-LONG judged without the first PDF export until that step.

Checks: `npm test` 846 pass (new: reduced spec against every bin, the hover's peak, the plot hint and `read` refused
when bad, cosine sums and their closed-form response against the FFT); `npm run check` PASS 312, FAIL 0, XFAIL 1 (E2);
`npm run ui` (every area) PASS 50, FAIL 0, XFAIL 3; `npm run verify` passes.
