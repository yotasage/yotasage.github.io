# Plotter P2: data model (engine)

P2 was split by the coordinator into **P2a** (time axes, uniform detection, precision setting, dataset conversion,
reader caps), **P2b** (draw-time transforms, pyramid additions, digital window search, XY reduction) and **P2c**
(wire into the page, B-MEM measured).

## P2a

Engine only: framework-free code in `lib/plotter/data/`, checked by unit tests and the harness. The page is not wired
yet and still works on `WaveformDataset`; nothing existing imports the new modules.

### API

- **`timeAxis.ts`**: `TimeAxis = UniformAxis { kind: 'uniform', t0, dt, n, maxError } | SampledAxis { kind: 'samples',
  values: Float64Array, ascending }` and `Values = Float64Array | Float32Array` (architecture §5).
  `detectTimeAxis(x, tolerance = UNIFORM_TOLERANCE)` (one pass, stops at the first time out of tolerance; a sampled
  axis shares `x`), `measureSpacing(x)` (the spike's numbers, full pass), `isStrictlyAscending`, `uniformAxis(t0, dt, n)`
  (known step, no pass: WAV), `axisLength`, `axisSorted`, `timeAt(axis, i)` (reconstructed for uniform), `axisTimes`
  (a Float64Array, for exports), `axisBytes` (0 for uniform), `axisRange`, `lowerBound` / `upperBound` (first index with
  time ≥ / > t: arithmetic plus an exact correction step for uniform, bisection for ascending samples, first match in
  index order for unsorted), `nearestIndex` (lower index on a tie; linear scan only when unsorted), `indexWindow(axis,
  tMin, tMax, pad)` (half-open `[start, end)` of the samples inside, widened by `pad`; every sample when unsorted).
  NaN queries: bounds return n, `nearestIndex` −1.
- **`precision.ts`**: `PrecisionSetting = 'auto' | 'f64' | 'f32'` (D9), `PRECISION_STORAGE_KEY = 'ys.plotter.precision.v1'`
  (stored as the bare string), `getPrecisionSetting()` / `setPrecisionSetting(s)` (guarded: no `localStorage`, a throwing
  one, an invalid stored value → `auto`; the setter returns false), `resolvePrecision(setting, samples)` (`auto` →
  `f32` above `AUTO_F32_SAMPLES` = 20 000 000 samples per channel, at 20M exactly still `f64`), `bytesPerValue`,
  `precisionOf`, `toPrecision(values, p)` (same array when it already is; `new Float32Array(f64)` rounds to nearest).
  The 20M rule itself is `storedValueBytes` in `lib/waveforms/limits.ts`, so the readers' cap and the conversion
  cannot disagree.
- **`dataset.ts`**: `PlotDataset { id, name, runLabel, time, xName, xUnit, xLogDefault?, sampleRateHz?, channels:
  PlotChannel[], warnings, precisionSetting, precision, maxError, source: { format, filename?, bytes? } }`, `PlotChannel
  { id, name, unit, kind, values: Values, precision, digital?, group? }`. `fromWaveformDataset(ds, { precision,
  tolerance, filename, bytes })` (input unchanged; 64-bit arrays shared, 32-bit ones new; digital channels stay 64-bit
  because bus values may pass 2^24; a non-uniform time axis stays float64 at every precision), `toWaveformDataset(pd)`
  (float64 again, reconstructed times: for code that still takes a `WaveformDataset` until P2c/P3b), `datasetLength`,
  `datasetBytes` (time, values, digital, total; shared buffers counted once), `datasetTransferables` (distinct
  `ArrayBuffer`s, for `postMessage`), `analogPrecision`.

### Uniform detection: the tolerance spike

The architecture said "every step within a relative tolerance of the mean step". The spike measured both that and the
**reconstruction error** `max |x[i] − (x[0] + i·dt)|` with `dt = (x[n−1] − x[0]) / (n − 1)`, and the detection uses the
reconstruction error: it is what a drawn or measured sample is off by, it does not double the quantisation of text
times as a step difference does, and it catches a slow drift that every single step would pass. Steps must also be
> 0 (an axis going back, as LTspice's `.step` run, is never uniform).

| Fixture | n | Verdict | Max step deviation (÷ dt) | Max error (steps) |
|---|---|---|---|---|
| `gen-1M-2ch` (.npz, i / 1 MS/s) | 1 000 000 | uniform | 8.2e-11 | 1.1e-10 |
| `gen-10M-4ch` (WAV, i / fs) | 10 000 000 | uniform | 8.6e-10 | 1.4e-9 |
| `gen-xy-500k` (CSV t, 7 digits) | 500 000 | uniform | 2.9e-11 | 5.6e-11 |
| `gen-csv-100MB` (CSV time, 10 digits) | 1 887 382 | uniform | 1.8e-10 | 3.5e-10 |
| `gen-vcd-large` (changes every 10 ns) | 250 001 | uniform | 3.7e-11 | 4.3e-11 |
| `gen-10M-nonuniform` (1 ns ± 20 %) | 10 000 000 | samples | 0.40 | 0.23 |
| `gen-raw-50MB` (LTspice-style jitter) | 2 621 440 | samples | 0.30 | 0.19 |
| `gen-csv-messy` (timestamps read as NaN, F44) | 4 999 | samples | NaN | NaN |
| LTspice `tran`, `tran_ascii`, `rlc_double`, `long` | 2042–1 800 056 | samples | 1.0 | 20–26 |
| LTspice `ac`, ngspice `ac_ascii`, `ac_binary` (log frequency) | 41 | samples | 7.2 | 26 |
| LTspice `step` (time goes back twice, N2) | 772 | samples (not ascending) | 772 | 539 |
| ngspice `tran_ascii`, `tran_binary`, `loop_ascii` | 289–2073 | samples | 1.0 | 21–24 |
| MATLAB `matlab_v6.mat`, `matlab_v7.mat` (`t`, read by the harness's `mat5.mjs`) | 1000 | uniform | 1.3e-13 | 0 |
| Python `py_1d_f8.npy`, `py_2d_f4.npy` (index as X) | 1000 | uniform | 0 | 0 |
| Python `py_2d_f4.npy` column 0 (time stored as float32) | 1000 | uniform | 1.1e-4 | 9.1e-5 |
| Python `py_savez`, `py_savez_compressed`, `py_excel_no.csv` | 1000 | uniform | 1.3e-13 | 0 |
| Python `py_int16_stereo.wav`, `py_float32_mono.wav` | 1000 | uniform | ≤ 1.1e-13 | ≤ 1.7e-13 |

Not read (no reader, N1): `matlab_v73.mat`, `py_data.h5`, `.parquet`, `.tdms` (same `t` as the files above).

**Chosen: `UNIFORM_TOLERANCE = 1e-2`** (1 % of a step). Evenly sampled files reach at most 9.1e-5 (float32 time),
SPICE and jittered files at least 0.19, so anything from 1e-4 to 0.1 separates the fixtures; 1 % is invisible when drawn
or measured and still lets text times with about 9 significant digits on 1M samples count as uniform (the error of
d-digit text times on n samples is about 0.5·n·10^(1−d) steps). Text times with fewer digits on long records come out
as samples: correct, only 8 bytes per sample more and bisection instead of arithmetic. A wrong "uniform" would move
samples, so the side to err on is strict. `maxError` is the largest absolute difference and is not 0 for most files
(rounding of i·dt, about 1e-10 steps): the panel (P2c) should show it only when it is a visible fraction of a step,
for example ≥ 1e-6·dt.

### Reader caps (B3b revisited)

`lib/waveforms/limits.ts`:

| Cap | Before (B3b) | Now |
|---|---|---|
| `maxRows` | 20 000 000 | 268 435 456 (2^28): a bound on indices only |
| `maxValues` (rows × columns ≤ 2^27) | 134 217 728 | removed |
| `maxArrayBytes` | — | 1 610 612 736 (1.5 GiB, performance.md §2): the arrays kept after reading, X as float64 and the other columns at the precision in force |
| `precision` | — | `f64` by default (the FFT tool, and the plotter until P2c); `setReaderPrecision(p)` sets it, `withWaveformLimits({ precision })` in the harness |

`checkValues(rows, columns)` keeps its name, call sites and the `values` code (so the EN/NB texts stay): it throws when
`arrayBytes(rows, columns) = rows × (8 + (columns − 1) × storedValueBytes(precision, rows))` passes `maxArrayBytes`, with
the numbers a file of that many columns may hold as `limit`. What fits: at 64-bit about 201M numbers (was 134M), so
every file the FFT tool read before still reads; at 32-bit (or Auto above 20M rows) about 402M less the X column, e.g.
134M rows of time plus one channel, or 10M × 4 channels at 64-bit (400 MB). Header, entry, archive, VCD and channel
caps are unchanged; every check still runs before allocation.

**Known gap for P2c/P3b:** the readers still build float64 arrays, so reading a file that is stored at 32-bit peaks at
about twice its stored size (the float64 output plus the float32 copy until the first is dropped). The cap counts what
is kept, per the memory rule. A reader writing float32 directly (or converting one channel at a time and dropping its
float64 array) removes the peak; the plotter's worker should at least convert channel by channel.

### Checks

- Unit tests `lib/plotter/data/data.test.ts` (5 tests, `npm test`): detection (evenly spaced, float32 time, 9-digit
  text times, ±5 % jitter, one late sample, time going back, NaN, n 0 and 1, descending, constant, tolerance as a
  parameter, `measureSpacing`); `lowerBound`, `upperBound`, `nearestIndex`, `indexWindow` against brute force on 3000
  random queries for each of four axes (two uniform, ascending samples, unsorted); the precision rule and the
  `localStorage` getter/setter (absent, present, invalid value, throwing); conversion types, bytes, sharing,
  transferables, the input unchanged and the way back; the byte cap at 64-bit, 32-bit, Auto and through `parseDelimitedText`.
- Harness `check-data.mjs` (new; sections "data: uniform detection", "data: index lookup", "data: precision and
  memory"): the table above as 29 checks with each fixture's expected verdict (and the conversion agreeing, maxError
  within tolerance, reconstructed times within maxError); lookup on 18 fixture axes, 10 800 queries against a linear
  sweep, and nearest on the unsorted `gen-xy-500k` x against brute force; gen-10M-4ch at Auto, 64-bit and 32-bit: array
  types, 8.00 / 4.00 MB of values per M samples per channel, 0 bytes of time, and B-MEM's arithmetic with a 0.29 ×
  values pyramid (10.29 / 5.14 MB against 10.5 / 5.5). `check-limits.mjs`: the numbers case is now the byte cap at
  64-bit, plus 32-bit and Auto cases (25 checks). `mat5.mjs` (new): a minimal MAT v5 reader for the harness only.
- `npm run check` before: 78 PASS, 6 SKIP, 5 NOTE. After: 112 PASS, 0 FAIL, 0 XFAIL, 0 XPASS, 7 SKIP, 6 NOTE (about
  11 s). FFT handoff (F39) PASS. `npm run verify` passes.

### For P2b and P2c

- **P2b** builds on `TimeAxis`: draw-time transforms take `(axis, values, transform)` and use `indexWindow` with
  `pad = 1` for the visible window; the pyramid must take `Values` (Float32Array too) and store its min/max at the
  values' precision with a base bucket of 8 (today's `pyramid.ts` keeps float64 min/max and int32 indices per 4
  samples, about 12 bytes per sample: the B-MEM NOTE); F8 (typed-array decimation output) is P2b's. XY data is a
  `samples` axis with `ascending: false`: window = everything, reduction by P2b.
- **P2c** wires it: the worker calls `setReaderPrecision(setting)` before each read (it has no `localStorage`; the page
  sends `getPrecisionSetting()`), then `fromWaveformDataset(ds, { precision, filename, bytes })` and transfers
  `datasetTransferables(pd)`; the dataset panel shows `pd.precision` and `pd.maxError` (when visible, see above); a
  setting change offers to re-read files whose source is still there (architecture §5); exports write `axisTimes`.
  Autosave (`idbAutosave.ts`) stores `WaveformDataset` today: storing the `PlotDataset` (uniform axis as three numbers,
  Float32Array chunks) belongs with P3b's storage. Measure B-MEM in the browser on gen-10M-4ch once the pyramid of P2b
  is in. A refusal at the byte cap should offer 32-bit storage or every n-th sample (performance.md §2).
