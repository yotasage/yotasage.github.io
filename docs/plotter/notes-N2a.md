# Plotter N2a: sweeps and corners, the engine

Step N2a of [milestones-2.md](milestones-2.md) "N2" (BL221): stepped SPICE runs read as one **family**, the envelope and
a per-run measurement table as data-worker jobs. No page UI: N2b builds it (below). Done 2026-12-07.

## Fixtures

- **LTspice, made on the workstation** by `npm run real` (`fixtures/make-real.mjs`, LTspice 26.1.1 at
  `%LOCALAPPDATA%\Programs\ADI\LTspice\LTspice.exe`; about 10 s for every LTspice job). New netlists in
  `scripts/harness/plotter/fixtures/real/` (committed):
  - `lt_rc_step4.net`: RC low-pass, 100 nF, 0–1 V pulse 2 ms high, `.step param R list 1k 2k 4.7k 10k`,
    `.tran 0 4m 0 20u`, `.options plotwinsize=0`. Commands: `LTspice.exe -b <work>\ltspice_step4.net` →
    `ltspice_step4.raw` (27.5 kB, 948 points, 4 × 237) and `.log`; `LTspice.exe -b -ascii <work>\ltspice_step4_ascii.net`
    → `ltspice_step4_ascii.raw` (142 kB) and `.log`.
  - `lt_rc_step4_ac.net`: the same RC with `V1 in 0 AC 1`, `.step param R list 1k 2k 4.7k 10k`,
    `.step param C list 100n 220n` (8 runs), `.ac dec 10 10 1Meg`: `ltspice_step4_ac.raw` (40 kB) and `.log`.
  - The older `ltspice_step.raw` (R = 500, 1k, 2k) and ngspice's `ngspice_loop_ascii.raw` (three appended plots) are
    read as families too.
  Outputs stay in the git-ignored `fixtures/out/real/` (test-files.md: nothing generated is committed); the checks
  SKIP when LTspice is missing.
- **Synthetic** (`fixtures/sweeps.mjs`; `npm run sweeps` writes them into `fixtures/out/sweeps/`, the checks make them
  in memory): an RC step response per R = 1k, 2k, 4.7k, 10k on uneven X grids of their own, as one ngspice-style file
  of appended plots (binary float64 and ASCII) and as four separate ngspice-style binary files (several `.raw` of one
  circuit). The unit tests build LTspice-style stepped files (UTF-16 header, float64 time and float32 values; ASCII;
  complex AC) of their own.

## Header facts found

- LTspice: `Flags: real forward nocompression stepped` (AC: `complex forward log stepped`); `No. Points` is the sum of
  every step; all steps in one block, time going back to 0 (AC: frequency back to the start) at each new step. The
  header has **no** step values: `Title`, `Date`, `Plotname`, `Offset`, `Command: Linear Technology Corporation
  LTspice`, the variables.
- The `.log` is UTF-8 in 26.1.1 (older versions wrote UTF-16LE; both read) and has one line per step in run order:
  `.step r=1000` or, for nested steps, `.step r=1000 c=1e-07` (names lower-cased, values in plain numbers; the inner
  `.step` of the netlist varies fastest: R changes first).
- ngspice's `appendwrite` loop writes a whole header and body per run; nothing in the header names the altered value.

## Reader behaviour (lib/waveforms/spiceRaw.ts, spiceSweep.ts, stream/binary.ts, stream/index.ts)

- A file is read plot by plot (`readRawBlocks`): after the first plot, each plot that starts with `Title:` (single-byte
  or UTF-16) and has the same variables is joined end to end as a run; a plot with other variables or a damaged header
  ends the list with a warning; plots are capped at `SWEEP_LIMITS.maxRuns` (100 000) and rows in total at the usual
  row cap. ASCII bodies end at the next `Title:` line.
- A `stepped` file's runs start where X steps against the record's direction (`findRunStarts`: the direction of its
  first two different X values, so a DC sweep run downwards works; equal X never starts a run).
- Parameter values: from the `.log` given as the load request's `companion` (either file may be the main one); when
  its `.step` lines do not match the runs in number, a warning and runs counted. Else plot names when appended plots
  have distinct ones (`from: 'header'`), else `run 1…n` (`from: 'index'`). Labels `r=4.7k, c=100n` (`engText`).
- Complex plots unwrap the phase afresh at each run start.
- The streaming reader keeps streaming a single binary plot and reads a file of several plots whole.
- Fixed on the way: the LTspice mixed float64/float32 layout is now assumed only for LTspice headers (UTF-16 or
  `Command: … LTspice`), so a cut ngspice binary file is no longer misread as one.

## Model (backward compatible)

- `WaveformDataset.sweep?` and `PlotDataset.sweep?`: `SweepInfo { params, runs: { start, count, label, values }[],
  from: 'log' | 'header' | 'index' }`; X and every channel hold the runs end to end (as before N2a, so files and
  workspaces from before open as they did). Stored with the autosave manifest and the workspace file;
  `checkSweep` (validate.ts) cuts names and labels, caps counts and drops a record whose runs do not tile the samples
  (the dataset then opens as one run). The page's dataset shell carries it, and so does every resolved trace
  (`TraceInfo.sweep`, set by both trace resolvers).
- `joinRuns(datasets, name)` joins several datasets with the same channels (name and unit) and X unit into one family,
  one run per dataset labelled by its run label; nothing on the page calls it yet.

## Engine (lib/plotter/sweep.ts; data-worker jobs)

- **Envelope rule** (`envelopeSl`): each chosen run read in its X order (reversed when its last X is below its first;
  runs are taken as monotonic), non-finite samples left out; the grid is the sorted union of the chosen runs' X in the
  range, equal values once; at each grid X every run whose X span covers it counts, with its own sample(s) there or the
  straight line between its neighbours; `min`, `max`, `count` per grid X. Past 50 M lookups (grid × runs) the grid is
  evenly spaced (`uniform: true`). 8 runs × 1M samples: about 450 ms in 1770 steps, the longest about 4 ms.
- **Run table** (`sweepTableSl`): `measurementsSl` (= `computeWaveformMeasurements`) per chosen run, in the range, rows
  `{ run, label, values, m }`; progress weighted by each run's samples.
- Jobs `analyse sweepEnvelope` and `analyse sweepTable` (protocol.ts; `params.sweep.runs` the chosen run indices,
  absent: every run) on the trace's display X and Y, with the copies and progress of the other analysis jobs.

## Checks

- Unit tests: `lib/waveforms/spiceSweep.test.ts` (8: numbers, `.log`, run starts, LTspice binary/ASCII with the `.log`
  either way round and streaming = whole, stepped AC phase, ngspice appended binary/ASCII, joined files, stored record,
  hostile inputs) and `lib/plotter/sweep.test.ts` (4: envelope = brute force on 400 random families at slice step 3,
  sample-wise on a shared grid with rising progress, run table = `computeWaveformMeasurements` per run, uniform axis
  cut).
- Harness `npm run check`, section "sweeps" (`check-sweeps.mjs`): every LTspice family against its `.log` and the
  analytic RC response (binary and ASCII within 1e-3, binary = ASCII to 3e-8; AC within 1e-13 dB), ngspice's real
  loop, the synthetic files, the jobs through the trace resolver against a brute-force envelope and per-run
  measurements, and the time of both on 8 × 1M samples (NOTE).

## What N2b needs

- **Pairing on the page**: `components/Plotter/rtbFiles.ts` `pairFiles` pairs RTB and Tektronix files; add `.raw` +
  `.log` of one base name as a unit (`companion: the .log`) so values reach the reader. Today a `.raw` opened alone
  gives `run 1…n` (and the error card's "pick the file it needs" could offer the `.log`).
- **Drawing**: the trace's samples hold every run end to end; draw each run (`tr.sweep.runs[k]`: `start`, `count`) as
  its own polyline (the pyramid of the whole record joins run ends to the next run's start: split per run, or break
  the line at run starts). Hover, snap and cursors should read the run under the pointer.
- **Colour by parameter**: a sequential ramp over `values[k]` of the chosen parameter (log spacing when the values
  span a decade or more), a legend scale; `from: 'index'` colours by run number.
- **Show/hide runs**: the run indices go to the jobs as `params.sweep.runs`; store them per trace (undoable).
- **Envelope band**: `analyse sweepEnvelope` → `{ x, min, max, count, uniform }`; shade where `count ≥ 2`.
- **Run table**: `analyse sweepTable` → rows `{ run, label, values, m }`; columns per parameter, then the measurements.
- **Several files as one family**: `joinRuns` in the data core (a "Join as family" action over selected datasets).
- N8's ±σ across runs can reuse the envelope's grid and lookup.
