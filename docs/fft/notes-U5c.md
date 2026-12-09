# U5c: First load back under budget

milestones.md U5c. Done when: B-JS ≤ 251.5 kB as a plain PASS/FAIL with no owner left over, every part moved out of
the first load still works on first use (the whole `npm run ui` passes), and B-OPEN-WAV's median over 5 runs is said
with its spread. **Done**: B-JS 267.5 → **246.8 kB** gzip (14 scripts), a plain PASS; B-OPEN-WAV median 1.41 s.

## 1. What grew (U2a-3b's 238.8 kB → U5b-2's 267.5 kB)

Found by building `75e84db2` (U2a-3b) and `d348325f` (U5b-2) in two temporary worktrees outside the repo folders, each a
`next build` with `productionBrowserSourceMaps` in its own `distDir`, then reading the scripts `/fft/main`'s HTML names
and sharing each chunk's gzip size among its sources by the bytes the source map gives them (sums 239.3 and 267.9 kB;
the harness, on the static export, measured 238.8 and 267.5). The growth, about 28.6 kB, is the page code of U2b–U5,
all of it new modules on the first load, none large on its own:

| kB gzip | Modules |
|---|---|
| 8.6 | the plot's hooks: `usePlotCursors` 1.6, `usePlotHover` 1.6, `usePlotView` 1.1, `usePlotPointer` 1.1, `usePlotTouch` 0.8, `usePlotMarkers` 0.8, `usePlotScene` 0.5, `usePlotKeys` 0.3, `lib/plotter/wheel` 0.3, `PlotViewBar` 0.4, `PlotExports` 0.3 |
| 3.9 | `CursorReadout` 2.2, `MarkersTab` 1.7 |
| 5.2 | `lib/fft/plot/view` 1.5, `state/marks` 1.4, `cursors` 0.9, `plot/spectrumY` 0.5, `PlotLegend` 1.1 (less `PlotChips` below) |
| 1.6 | `FftPhone` |
| 5.0 | words and results: `resultsWords` 1.0, `fftResults` 0.8, `fftChecks` 0.7, `fftCursors` 0.6, `fftMarkers` 0.4, `ChecksList` 0.9, `checkFixes` 0.7, `format` 0.8 (less 0.7 out of `fft.ts`, `settings.ts`, `ResultsAndChecks`) |
| 2.0 | `PlotChips` 0.6, `CoherenceBox` 0.4, `doc.ts` +0.4, smaller pieces |

Each of these is drawn or used by the first spectrum (the plot's tools, legend, readout host, Results and checks), so
moving them one by one buys little: a trial that made `CursorReadout` and `MarkersTab` `next/dynamic` parts (preloaded
when idle) saved only 1.5 kB net, cost two more scripts, and was dropped.

## 2. What moved

The largest part of the first load that the first spectrum does not need was older: the page's own analysis engine,
which P2 left on the first load (notes-P2.md, "What remains"). It was there twice over:

- `lib/fft/worker/client.ts` imported `FftCore` (`worker/core.ts`, and through it `metrics/analyze.ts` with every stage)
  for the page's analyses without a worker, and `fitRecordTone` (`dsp/coherentRecord.ts`) for short tone fits.
- The store, link, settings, session and the Setup sections imported `createDefaultSetup`, `MAX_FFT_N` and
  `plannedLength` from `metrics/analyze.ts` and `metrics/record.ts`, and `dsp/coherent.ts` imported `MAX_FFT_N` from
  `analyze.ts`; any of them alone kept the whole engine on the first load.

Now:

- **`lib/fft/metrics/setupDefaults.ts`** (new, 1.9 kB) holds `MAX_FFT_N`, `DEFAULT_CONVENTIONS`, `createDefaultSetup`
  and `plannedLength`; `analyze.ts` and `record.ts` re-export them (the tests and the harness import them there), and
  the page's importers take them from setupDefaults.ts.
- **`client.ts` loads the page core with `await import('./core')`** the first time the page analyses itself (no
  worker, or the worker lost while the page still has the data), and the record tone fit with
  `await import('../dsp/coherentRecord')` the first time the page fits a tone itself (a record up to 2^17 samples from
  Start, or no worker). With a worker, which every browser the site supports has, the engine is never loaded on the
  page. An analysis in slices that a newer one replaces while the core loads is never started; `queryAsync`,
  `bandPowerAsync`, `cursorsAsync` and `peakAsync` answer from the page core only once it holds a result (as before:
  until then there was none to answer from).

Out of the first load (source-map shares, kB gzip): `metricsList` 3.8, `lib/dsp/metrics` 3.6, `analyze` 3.0,
`worker/core` 1.9, `record` 1.3, `report` 1.1, `measure` 1.1, `windowView` 1.0, `cursors` 0.9, `lib/dsp/estimate` 0.9,
`spectrumStage` 0.8, `twoTone` 0.7, `lib/dsp/noise` 0.5, `tone` 0.5, `stageCache` 0.2; in: `setupDefaults` 0.3. Sum
267.9 → 247.1 kB in the source-map build; **246.8 kB** in `npm run perf` on the static export (774 kB raw, 14 scripts,
one fewer than before).

What waits now: nothing the visitor does with a worker. Without one, the first analysis on the page waits for one
chunk from the same origin (a few ms, cached afterwards); the page's analyses then run as before. The "Coherent setup…"
dialog's first fit of a short record loads `coherentRecord` (with `coherent.ts`, already in the dialog's own chunk),
under the 150 ms after which a wait is shown.

## 3. B-JS's row

`scripts/harness/fft/perf.mjs`: B-JS is a plain budget, ≤ 251.5 kB (S1c's 335.3 − 25 %), PASS or OVER, with no XFAIL
owner (P2 is long done); performance.md's table says so. 4.7 kB of room is left. Candidates if a later step needs more
(not done here): the phone layout (`FftPhone`, 1.6) only below 768 px, the touch hook (0.8) on the first touch, the
words of the Cursors and Markers tabs with those tabs.

## 4. Checks

- `npm run typecheck`, `npm test` (988 pass), `npm run check:repo`, `npm run build:export` pass.
- `scripts/harness/fft`: `npm run check` PASS 458, FAIL 0, XFAIL 1 (E2); `npm run ui` (whole) **PASS 246**, FAIL 0, XFAIL 0.
- `npm run perf` (5 runs, `next start`): PASS 14, OVER 0. B-JS 246.8 kB PASS; B-SETTING median 182 ms (U5b-2 206);
  B-HOVER 1.6 ms (1.4); B-PAN 1.4 ms (1.6); B-PHONE p95 5.9 ms (5.9); B-START 233 ms, no long task; B-LONG-PDF XPASS
  (0 ms; it is E1's row and unchanged by this step).
- **B-OPEN-WAV**, 5 runs: 1.43, 1.25, 1.22, 1.41, 1.50 s (analysis in the worker 1.19, 1.04, 1.02, 1.18, 1.19 s):
  **median 1.41 s**, spread 1.22–1.50 s, PASS (≤ 1.5 s). U5b-2's 1.55 s median was a busy machine, not the code: the
  open's time is the worker's Welch (two full passes, P2's notes §2), which this step does not touch, and the runs
  here match P2's 1.43 s. No profile needed and no owner to record.

## 5. Incident while cleaning up

Removing the second temporary worktree with `git worktree remove --force` deleted through its `node_modules` junction
into `E:\repos\yotasage-fft\node_modules` (about 28 of 53 direct dependencies lost their files). `npm ci` could not
replace `@next/swc-win32-x64-msvc` while the owner's dev server on 3032 held it, so `npm install` restored the
lockfile's packages in place (no new package; `package-lock.json` left as committed; `npm ls --all` reports only the
other platforms' optional packages). The dev server on 3032 was left running and still serves `/fft/main`. The checks
above were rerun after the restore (perf, build:export, typecheck, unit tests). Lesson for later steps: remove a
junction with `cmd /c rmdir` and check it is gone before removing a worktree, or give a scratch worktree a copy, never
a link.
