# T2: time out of `npm test` (2026-12-23)

What was done for T2 of [review-2026-12.md](review-2026-12.md), for whoever meets a timing test next. The rule itself
is in [guide.md](guide.md), "Stop doing" 1.

## The scheme

- `lib/**/*.test.ts`: what the code computes. `npm test` and CI run these. No limit on real time.
- `lib/**/*.timing.test.ts`: how long real work takes. Only `npm run test:timing` runs these
  (`scripts/run-unit-tests.mjs --timing`): the same compile and `node:test`, **one file at a time**
  (`--test-concurrency=1`, since files side by side time each other), then a line of its own with the counts, which
  fails when no test ran. Not in `verify`, not in CI. A file named on the command line runs whichever kind it is:
  `node scripts/run-unit-tests.mjs lib/plotter/ticks.timing.test.ts`.
- `npm run check:repo` (rule 10, `checkTestClocks`) keeps them apart, see "The guard" below.
- The runner now removes its temp folder when it ends (it left every one behind before: `process.exit()` inside
  `try` skips `finally`; 2 194 small folders named `yotasage-unit-tests-*` are in the PC's temp folder and can be
  deleted by hand).

## How a limit was made exact

The plotter's `DataCore` takes its clock from `env.now`, so a test gives it **a clock that counts its own reads**
(`now: () => tick++`). A step of a job then lasts 1, and `JobQueue` (budget 6, reserve 3) ends every slice after its
second step on any machine and under any load. Three things are then exact:

1. **Two steps a slice.** A queue that no longer keeps its budget runs more (broken on purpose: budget × 2 gives 5).
2. **A floor on a job's steps.** A step that did more of the work would make the job finish in fewer steps. The floor
   is three quarters of the count on 2026-12-23, so a step of twice the work fails, and a fit that converges a pass
   sooner on another Node does not (the counts were equal on Node 22 and 26). A job that honestly needs fewer steps
   gets a new floor after its longest step was looked at in the timing run.
3. **A hover before the job's next step.** The queue's step count when the hover's reply is posted equals the count
   when it was sent.

What a counting clock cannot see is one step that is slow for its size. That is what the timing run is for.

## Each test

"Broken" is what was changed on purpose to see the exact test fail, then restored.

| Test file | Was | Now in `npm test` | Timing file | Broken to see it fail |
| --- | --- | --- | --- | --- |
| `lib/plotter/worker/sliced.test.ts` | every analysis job on 10M samples: slice ≤ 10 ms, hover ≤ 16 ms (BL600; failed under load) | 11 job kinds on 2M samples: two steps a slice, a floor on steps each, the hover before the next step | `sliced.timing.test.ts` (the old test) | queue budget × 2; a slice run before the hover; `sliceStep` × 2 |
| `lib/plotter/worker/worker.test.ts` | pyramid, rangeY, stats slices ≤ 10 ms | the same three in counted steps (pyramid: at most 2^19 samples a step), cancel within a slice as before | `worker.timing.test.ts` | queue budget × 2 |
| `lib/plotter/worker/eyeFold.test.ts` | no slice of 50 ms (BL510) | counting clock: two steps a slice, at least 1404 steps | `eyeFold.timing.test.ts` | queue budget × 2; the picture's step × 2 |
| `lib/plotter/worker/specFrame.test.ts` | no slice of 50 ms (BL510; failed under load) | counting clock: two steps a slice, at least 255 steps | `specFrame.timing.test.ts` | queue budget × 2; the spectrogram's step × 2 |
| `lib/plotter/worker/exportRun.test.ts` | exports on 10M × 4: p99 ≤ 12 ms, longest ≤ 50 ms, hover ≤ 50 ms | exports on 250k × 4: results equal the one-go exporters, at most two steps a slice, a floor on steps, the hover before the next step | `exportRun.timing.test.ts` (the old file, moved) | queue budget × 2; CSV rows a step × 2 |
| `lib/plotter/history.test.ts` | 3000 random sessions within 10 s | the property, no limit; the sessions moved to `historyTestKit.ts` | `history.timing.test.ts` | (limit only) |
| `lib/plotter/packets.test.ts` | 100 000 frames built ≤ 3 s, filtered ≤ 1 s | built whole; the filter's total equals a count over every frame | `packets.timing.test.ts` | (limit only) |
| `lib/plotter/ticks.test.ts` | 20M samples: constructor < 2 ms, step < 3 ms | a new builder has built nothing; out of time a step builds one piece and no more; with time, the samples asked; the pieces give the same pyramid | `ticks.timing.test.ts` | the step ignoring its deadline |
| `lib/plotter/waitsLoad.test.ts` | a pause of 3 ms, then the load's wait was expected | waits for the wait itself to be listed | none | (a wait, no limit) |
| `lib/waveforms/handoffProgress.test.ts` | the share between 25 % and 75 % at half the time | the same at half the steps (17 to 61 steps, each a bounded piece) | `handoffProgress.timing.test.ts` (the old file, moved) | the share cubed |
| `lib/fft/data/fingerprint.test.ts` | ≤ 5 ms on 10 M samples | reads counted through a proxy: 1024 samples of each of the first 16 columns, the first and the last among them | `fingerprint.timing.test.ts` | twice the samples read |
| `lib/fft/state/notes.test.ts` | 100 000 notes in < 50 ms | entries read counted: 64 good ones, or 256 bad ones | `notes.timing.test.ts` | 8 × NOTES_MAX read |
| `lib/fft/dsp/coherent.test.ts` | 10 M samples fitted in < 1 s | the fit's accuracy, no limit | `coherent.timing.test.ts` | (limit only) |
| `lib/fft/worker/core.test.ts` | a band change in < 1 s | no new transform (was there already) | `core.timing.test.ts` | (limit only) |
| `lib/debuglog/captureBudget.test.ts` | a slice's mean under 15 ms | a slice is at most 2 000 lines (was there already) | `captureBudget.timing.test.ts` | (limit only) |
| `lib/serial/logger/logger.test.ts` | the day through four loggers < 5 s; a regex that really stalls, on the real clock | the day's records, no limit | `logger.timing.test.ts` (both) | (limit only; the checks' arithmetic is in `slow.test.ts`, on scripted clocks) |
| `lib/serial/logger/testkit.ts` (`Rig`) | the loggers' time checks read the real clock in over thirty test rigs | **the clock stands still unless a test gives one** | | a clock of 60 ms a read (a busy machine): 15 of the 56 tests in nine logger and page test files fail |
| `lib/serial/page/colorRules.test.ts` | 60 rows a frame under 1 ms; two rule sets on the real clock | the two sets on a still clock | `colorRules.timing.test.ts` | (limit only) |
| `lib/serial/port.test.ts` | `alive()` ends a wait within 1 s | it ends stopped and before the time it was to wait for | none | `waitUntil` ignoring `alive()` |
| `lib/serial/worker/trial.test.ts` | a runaway stopped: took < 1 s | stopped by the limit (only the limit can end that run), having waited at least it | `trial.timing.test.ts` | (limit only) |
| `lib/serial/worker/core.test.ts` | DTR within 500 ms, a break's start within 150 ms; 1.2 s of fire hose, no batch of 50 ms; a stall within 2 s; a 60 ms busy-wait in a sink | each wait is for the batch itself (limit 5 s: on a silent source a change that waited for data never comes); waits for 12 000 lines; waits for the stall; a clock only the sink moves | `core.timing.test.ts` (three tests) | the sink's time counted as the rule's |

**BL544 and BL545** (`colorRules.test.ts`, `captureMigrate.test.ts`, each failed once in a full run): the cause was the
real clock in the time checks. A logger pauses when a batch takes over 50 ms, and a colour rule is turned off when a
search is slow; on a busy machine that happened in tests that count records or compare colours. The serial monitor's
fix of 2026-12-23 (BL617, BL703) made both checks forgiving and put the brute-force colour test on a still clock. This
step makes the rig's clock stand still for every logger test and gives the two remaining rule sets a still clock.

**BL509** is not a timing failure (its row says so): a sliced Gaussian fit that was not deep-equal to the one-step fit
in one loaded run. Nothing in that test reads a clock, and it did not show in any run here. Left open.

## The guard

`scripts/check-repo.mjs`, rule 10. It fails on a `*.test.ts` file under `lib/` with:

- an `assert` line holding `performance.now() - x` or `Date.now() - x` under an upper limit (`<`, `<=` a number or a
  CONSTANT);
- an `assert` line that puts such a limit on a name the file assigned an elapsed real time to
  (`const ms = performance.now() - t0`, `worst = Math.max(worst, performance.now() - s)`);
- an `assert` line with `.maxSliceMs`, `.sliceMsMean` or `.sliceMsMax` under an upper limit (production statistics
  that are elapsed times);
- an import of the plotter's `timingTest` (`timedRetry`).

It also fails when `test`, `verify`, `build`, `build:export` or `postinstall` in `package.json`, or a file in
`.github/workflows/`, runs the timing tests.

**It lets through, on purpose:** lower limits ("never early", `>=`), a wait with a limit that throws
(`if (Date.now() - t0 > ms) throw`), busy-waits, clocks the test made itself (`clock.now()`, a counter), CPU time
(`process.cpuUsage()`), and whatever is spread over several lines, kept in an array (`frames.push(...)`) or measured
by production code under another name (`g.lv.ms`, `c.recv.max`). On the tree before this step it finds 14 of the
lines moved here; it would not have found the eye's and spectrogram's `maxSliceMs` without the third pattern, nor the
colour rules' median, the handoff's share or the capture's mean at all. A miss costs less than a false alarm that
stops a deploy.

**Allow-list** (`WALL_CLOCK_ALLOWED`, a count per file that may not grow), all in `lib/bench`, not touched here:

| File | Line | Why it is there |
| --- | --- | --- |
| `lib/bench/log/store.test.ts` | `ms < 60_000` for 500 000 rows | loose, but a limit on real time |
| `lib/bench/transport/webserial.test.ts` | `performance.now() - t0 < 500` | a close given up after 80 ms on the real clock |
| `lib/bench/log/combinePerf.test.ts` | `ms < BUDGET_MS` | D73's time budget for a night of logs |

## Seen and not touched

**`lib/inl` and `lib/bench`** (by grep only; for their own sessions):

- (Done 2026-12-25, with the sine fit and the clock vote, in `lib/inl/**/*.timing.test.ts`.) `lib/inl/levels.test.ts:127`: `g.lv.ms < 2000` for 16 bits. **Failed in the loaded run before this step**
  (2184 ms) and can fail again; the guard does not match it (the time is measured in `lib/inl/levels.ts`).
- `lib/inl/theory/figures.test.ts:82–93`: two times measured around the figures; check whether they are asserted.
- `lib/bench/log/combinePerf.test.ts:137–139`: `ms < BUDGET_MS`, `gap < 1000` (progress at least every second).
- `lib/bench/log/gzip.test.ts:143–144`: a timer must run at least every 50 ms of the compression, longest gap
  under 250 ms. `lib/bench/log/live.test.ts:150–159` measures the same kind of gap.
- `lib/bench/log/store.test.ts:317`, `lib/bench/transport/webserial.test.ts:211`: the allow-list above.
- `lib/bench/worker/debugcaptures.test.ts:258–262`: real slice times fed into a fake clock.
- `lib/bench/worker/console.test.ts:88` (`q.ms < 100`) and `stick.test.ts:75` read the rig's own clock: fine.

**`lib/smith`, `lib/emsim`:** no unit test there reads a clock. Their harnesses do (`scripts/harness/emsim`, one
15 ms limit of 54 212 checks failed on a busy PC, review T4); harnesses were not part of this step.

**Kept as they are, outside those folders:**

- `lib/serial/worker/core.test.ts`, `dest.test.ts`, `move.test.ts`, `pause.test.ts`, `repeats.test.ts`: the core with
  simulated devices on **real timers**. Their waits are for the thing itself with a limit of 4 to 8 s, and their
  fixed pauses check that nothing happens, but some counts depend on what a device sent in a fixed real time
  (`pause.test.ts`: over 100 lines of fire hose in 300 ms; "Resumed after 0.x s"). None failed in the loaded runs.
  Making them exact needs the core's devices and timers on a fake clock: a step of its own (backlog row below).
- `lib/fft/worker/core.test.ts`, the job queue's two tests: real timers, but the work is a busy-wait of 1 ms a step
  and the slice is 8 ms, so the steps a slice are the same on a slow machine; the cancel is checked in steps.
- `lib/fft/dsp/progress.test.ts`: the share at half the **CPU** time of the thread (the process's on Node 22), not
  the wall clock. Another process cannot stretch it.
- `lib/waveforms/fftChannel.test.ts`: pauses of 10 and 20 ms over a fake bus. Messages and timers are ordered by the
  event loop, so the outcome does not depend on speed; two of them check that nothing comes.
- `lib/serial/port.test.ts`: "never early" and "piece k not before 15·k ms" are lower limits.
- Benchmarks that only print (`lib/serial/view/copy.test.ts`, `rows.test.ts`, `lib/debuglog/trace2.test.ts`,
  `episode.test.ts`).
- `lib/plotter/worker/timingTest.ts` still prints a warning in place of failing when `CI=true`. Nothing in CI reaches
  it now.

## Numbers

- Before: 2 578 tests in `npm test` (413 files). Under 12 CPU burners (32 logical cores), one run: 3 failed, the two
  plotter limits (`sliced.test.ts`: a stats slice of 13.8 ms against 10 after three tries; `specFrame.test.ts`: 77.1 ms
  against 50) and `lib/inl/levels.test.ts` (2 184 ms against 2 000).
- After: 2 576 tests in `npm test` (two tests were only a time limit and moved whole: the stalling regex on the real
  clock and the colour rules' frame) and 23 in `npm run test:timing` (18 files, 32 s, all passed on this PC while the
  other agents' work was paused by the lock): 2 599, the 2 578 from before and 21 new timing tests split off tests
  that stayed.
- `npm test`: 2 576 passed on Node 26.12.1 and on Node 22.24.0. Three runs under 12 CPU burners: 2 576 passed in each
  (the `lib/inl` limit above happened to hold in all three).
- In the history: the tests are in `660f3249`. The two renames (`exportRun.test.ts` and `handoffProgress.test.ts` to
  their `.timing` names) are in the commit before it, `ad210614`, a backlog commit of another session: `git mv` had
  staged them in the shared checkout and that commit took the index with it. In a checkout shared with other
  agents, stage nothing before your own commit.
