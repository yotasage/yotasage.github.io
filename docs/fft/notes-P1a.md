# Notes from step P1a: the analysis worker (engine half)

**Done**: the worker's protocol with a validator, the dataset store (D13), sliced cancellable jobs (E34), one
transferred power array (E33), the spectrum cache (E48), the thread by the work and fewer passes and copies (E35,
E36), the crash fallback (E37) and the cost model per stage (E49). Files in [modules.md](modules.md) (worker,
metrics, dsp). P1b does the page half.

## 1. The protocol as built (`lib/fft/worker/protocol.ts`)

Page → worker, every message through `checkRequest` (plain objects only; safe-integer ids; panel names
`[A-Za-z0-9:._-]{1,64}`; datasets copied field by field with each column a Float64Array or Float32Array of exactly
`rows` values, at most 512 columns and the byte budget's values; signals with known kinds and units and finite gain
and offset; a setup through `sanitizeSetup`; views with f2 > f1 and f1 > 0 on a log axis; at most 16 384 pixel
columns). A refused message gets `error` with code `bad` and its job or request id when it has one.

| Request | Reply | What |
|---|---|---|
| `open(key, ds)` | — | the dataset into the store; columns transferred when ≥ 4 MB (the page keeps the metadata) |
| `drop(key)` | — | the page no longer lists it; its cached stages go too |
| `receive(hello, take)` | `handoff` reading / progress / done(key, p, meta) / bad | the plotter's sends, held under negative keys; only metadata comes back |
| `analyse(job, panel, key, signal, setup)` | `progress`… then `result`, `cancelled` or `error` (`notHeld`, `failed`) | a sliced job; a newer one of the same panel cancels it |
| `fit(job, key, signal, setup)` | `fitted` | the record's tone fit (BL227) |
| `cancel(job)` | `cancelled` | stops it at the next slice |
| `series(req, panel, unit, scale, view, columns)` | `series` x, lo, hi, peak, exact | peak-preserving per pixel column, linear or log, cached per view |
| `query(req, panel, f, unit, scale, view, columns)` | `query` bin, f, value, power, peak | the exact bin and the peak of its pixel column |
| `bandPower(req, panel, f1, f2)` | `bandPower` first, last, bins, power, rms | the power of the bins in the band |

The core (`core.ts`, `FftCore` and `JobQueue`) is the same on the page: the client runs a job there when the cost
model gives under 6 ms and the page has the data, or when there is no worker. An evenly spaced time column (to 1e-6
of its step) is held as t0 and dt: the WAV opener's 10 M times were the other 80 MB of B-MEM.

## 2. The bisect (E49)

The `waits` area (25 M-sample WAV, Welch at 75 % overlap, Auto) on builds of each commit in a temporary worktree:

| Commit | First time left | Result |
|---|---|---|
| 7077560 (A1b) | (notes-A4b) | PASS |
| 08d1eee (A2b-2) | "about 7 s left" at 1.0 s (12 %) | PASS |
| **809b01f (A3)** | "about 2 min left" at 3.5 s (2 %), took 7.5 s (ratio 16) | **FAIL** |
| ed5b435, ea14260 | (notes-A4b) | FAIL |

A3 opens the WAV through lib/waveforms with its time column, and Auto's second pass now runs on that fixture: in Node
the analysis is stats 0.25 s, probe 3.25 s, tone 0.05 s, second pass 3.1 s, measurement 0.4 s (7.2 s) while the old
model priced a point-stage at 5 ns (5× too much) and the measurement at 220 ns a bin. Its first share came at 2 % after
3.5 s: the worker still ran the previous analysis (no cancel), so the new one started late and its rate looked slow.
P1a removes both: the older job is cancelled, and the model below.

## 3. The cost model (`analysisPlan.ts`)

Measured per stage in Node (`phaseProbe`) on synthetic tones and the waits fixture: two record passes 8 ns a sample;
a radix stage 1.0 ns a complex point plus 21 ns a Welch segment sample (35 ns a DFT sample: window, metrics, overlay);
the tone estimate 20 ns a fitted sample (at most 2^20) plus 20 ns a bin; the measurement 260 ns a bin (DFT) or 800 ns
(Welch: the floor's medians over more bins); the time plot 1.8 ns a row and the window view 3 ns a point; 2 ms fixed.
Auto's second pass is counted at half its cost (it is skipped when β 30 is kept, which pass 1 decides): the first
estimate is within a factor of 1.5 either way. Phases found in the record's cache cost nothing. `analysisCostNs` is
the client's page-or-worker rule (E35).

## 4. Numbers (Edge, workstation; `npm run perf`, 5 runs, medians)

| Budget | Before (e2bf880) | After (P1a) | |
|---|---|---|---|
| B-SETTING ≤ 250 ms | 427 ms (worker 387) | 288 ms (worker 262) | OVER: see below |
| B-WELCH ≤ 1.5 s | 1.33 s, time left at 1.02 s | 1.36 s, share at 191 ms; no time left (ends before 1.5 s, the site's rule) | PASS with the judge fixed |
| B-CANCEL ≤ 50 ms | no cancellation | **4.4 ms** (p95 9.3); a rerun with the judge fixed: 6.6 ms (p95 7.6), newer result 977 ms after the setting | PASS |
| B-LONG none > 50 ms | 106 ms, 2 tasks | 54 ms, 1 task (p95 66) | better; P1b |
| B-MEM ≤ 105 MB | +341 MB (window 171, worker 170) | **+103 MB** (window +5, worker +98) | PASS |

B-SETTING: the worker's 262 ms is the same work Node does in 105 ms warm (spectrum 32, tone fit 22, measurement 47);
each perf run is a fresh page, so the worker runs cold. What is left is lib/dsp (the noise floor's `selectInPlace`
19 ms, the sine fit 17 ms, radix-4 passes 20 ms) and 26–33 ms on the page (hydrate, plot): P1b and a lib/dsp step.

E48: a band change on the 10 M-sample record (Welch K = 64): in Node the first analysis takes 959 ms and a band change 34–123 ms with no new transform (the tone estimate and the measurement only); before P1a each band edit was a full Welch (S2b: 3.65 s of page work). The unit test counts no new transform for a
band, a convention or the harmonics count, and one for a window or segment change.

Checks: `npm test` 841 pass (core.test.ts: the validator on 30 hostile messages, the cache key, cancel, the transfer
with a detached posted buffer, the implied time column, series, query and band power); `npm run check` PASS 312,
FAIL 0, XFAIL 1 (E2); `npm run ui` (every area) PASS 50, FAIL 0, XFAIL 3 (P8, P25, P11), the `waits` area's first
estimate "about 6 s left" at 1.0 s (14 %): PASS (E49). The harness: B-CANCEL measured (the client's marks
`fft-cancel-asked` / `fft-cancel-done`), and B-WELCH's judge follows the site's time-left rule.

## 5. For P1b

- Move the plot, hover and cursors onto `seriesAsync`, `queryAsync` and `bandPowerAsync` (panel `main`); the page then
  reads no unit arrays at all, and `spectrumFromWire` makes none.
- End the double first analysis (the useState initialiser and the effect), and the open's 54–66 ms task (the reader
  on the page; B-LONG).
- Compare runs through the client now (panel `compare:<id>`, in the worker when large), but each dataset with its own
  default setup as before (N2).
- Datasets moved to the worker are lost when it dies (the page says so, `fft.worker.lost`); small ones rerun on the page.
- The slices are a Welch segment, 2^18 record samples or one FFT: a single 2^20 FFT (about 25 ms) or a 1.5 M-point
  segment (about 50 ms) is one slice; slicing inside an FFT needs a hook in lib/dsp.
