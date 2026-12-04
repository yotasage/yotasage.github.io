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

## P2b

Engine only, in `lib/plotter/data/` (framework-free, checked by unit tests and the harness); nothing existing imports
the new modules yet: P2c wires them.

### API

- **`pyramid.ts`**: `Pyramid { n, built, levels: PyramidLevel { size, min, max, minPos }[], done, posCache }`. Base
  bucket 8 samples, factor 8 (level k: buckets of 8^(k+1)); only complete buckets are stored (`floor(n / size)`), so
  the ragged ends of any window are answered by finer levels and finally by the samples: every query is exact. The
  arrays have the values' type (Float32Array levels for 32-bit data, exact since each stored number is a value). An
  empty bucket (no finite value) is +Inf / −Inf; NaN and ±Infinity never enter min/max (as today's pyramid).
  `minPos` (smallest positive value) from level 1 up; level 0 rereads its 8 samples. `PyramidBuilder(values)` with
  `advance(end)` (progressive: fills every bucket inside `[0, end)`; queries clamp to `built`; chunks give the same
  arrays as one build), `buildPyramid`, `buildPyramidChunked(values, chunk, onChunk(pyramid, built))`, `getPyramid`
  (WeakMap per array, the replacement of `getOrBuildPyramid`), `pyramidBytes`, `rangeMinMax(p, values, a, b)`
  (inclusive; full buckets of the coarsest level with one, then a descent at both ends: at most about 16 buckets per
  level plus 14 samples), `rangeMinMaxT` / `mapMinMax` (through `y · gain + offset`, swapped for a negative gain),
  `minPositive(p, values, a, b, { gain, offset })` (exact: buckets wholly above or below 0 after the map answer from
  min/max, with gain > 0 and offset 0 a bucket crossing 0 answers from `minPos`, otherwise it is opened),
  `minPositiveAll` (every sample, cached per `gain|offset`, architecture §6).
- **`draw.ts`**: `Transform { xOffset, gain, offset }`, `IDENTITY_TRANSFORM`, `isIdentity`, `traceTransform(cfg, rank,
  waterfallOffset)` (what `TraceResolver` applies: X offset, Y gain, Y offset + rank × waterfall for visible traces;
  non-finite fields count as unset), `shiftedBound(axis, edge, xOffset, strict)` (first index with
  `timeAt(i) + xOffset` ≥ / > edge: a raw guess, then galloping on the transformed times, so window edges equal those
  of a materialised copy even when a large offset rounds many times together), `transformedXRange`,
  `transformedBounds` (raw bounds mapped), `windowMinMax(p, values, axis, t, xMin, xMax, positiveOnly)` (zoomed
  auto-Y; unsorted axes scanned), `columnEdge(xMin, xMax, columns, c)` = `xMin + c · ((xMax − xMin) / columns)`,
  `columnStarts`, `columnMinMax(..., columns, buf, positiveOnly)` (into `buf.colMin` / `buf.colMax`; one pyramid level
  per column, the one with the fewest reads: span / size + size), `SeriesBuffer` (reusable Float64Arrays `xs`, `ys`,
  `length`, grown by doubling) and `drawSeries(p, values, axis, t, { xMin, xMax, columns }, buf)` → `'raw'` (every
  finite sample of the window plus the neighbour outside each edge, transformed, when the window holds ≤ 2 per
  column, or every sample when the axis is unsorted) or `'columns'` (neighbour before; per non-empty column its min
  and max at the column centre, one point when equal, ordered first → A → B → last by least vertical travel;
  neighbour after). The points are those of a materialised copy; non-positive ones included on a log axis (the
  renderer clamps them, as today), because a column's smallest positive value after an offset can cost a scan.
- **`digital.ts`**: `visibleTransitions(times, xMin, xMax, xOffset = 0)` → `[start, end)`: exactly the segments the
  engine draws (`t1 < xMin || t0 > xMax` skipped), two bisections.
- **`xy.ts`**: `XYReducer.reduce(x, y, { xMin, xMax, yMin, yMax, width, height, logX?, logY? }, { lines = true, n,
  xMap, yMap })` → count; `indices` (Int32Array, `-1` = pen up). Keeps every point in a cell no earlier point fell in;
  with lines also a point after a jump of more than one cell, and before a kept point whose predecessor was dropped,
  a pen-up and that predecessor, so every drawn segment is an original one and every dropped one joins neighbouring
  cells that are drawn already. Inputs of at most W·H points come back whole (the brief's "exact for small inputs").
  Visited map reused (W·H bytes).

### Checks and numbers

- `lib/plotter/data/draw.test.ts` (8 tests, about 2 s): **10 000 random (transform, window, fixture) cases** on 30
  synthetic fixtures (uniform and jittered sampled axes, 64-bit and 32-bit, four signal shapes, NaN and ±Infinity,
  gains 1, negative, 0 and positive, offsets, X offsets up to ±500 s on µs data, windows beyond the edges, 1–400
  columns, a quarter positive only): every column's min/max, the window's min/max and smallest positive and the
  drawing series equal those of a materialised copy, exactly (every path taken ≥ 100 times); progressive = full
  build on 40 arrays with queries on partial builds; `minPositive` and `rangeMinMax` on 1800 random ranges; bytes;
  `shiftedBound` on 8000 edges; digital on 9000 windows; XY on 16 curves, both modes. All pass.
- Harness `check-draw.mjs` (10 checks): 3360 more cases on gen-1M-2ch, LTspice `long` and `tran`, ngspice binary and
  a WAV at both precisions (up to 2000 columns) PASS; progressive build of gen-1M-2ch in 65 537-sample chunks equals
  one build PASS; B-MEM bytes; digital on gen-vcd-large PASS; XY on gen-xy-500k at 600 × 400: 500 000 → 81 184 points
  (39 708 pen-ups), every one of 41 476 cells, 12 ms PASS. `npm run check`: 121 PASS, 0 FAIL, 0 XFAIL, 0 XPASS, 7 SKIP,
  6 NOTE (16 s; the P2a NOTE on today's pyramid is gone). `npm run verify` passes.
- **Pyramid bytes: 0.304 × values at 64-bit and at 32-bit** (2/7 for min/max, 1/56 for the smallest positive
  values): 2.43 bytes per sample at 64-bit against today's 12.00; values + pyramid 10.43 MB per M samples per channel
  at 64-bit (budget 10.5), 5.21 MB at 32-bit (budget 5.5).
- **Node timings on gen-10M-4ch** (median, this PC; the NOTE line in `npm run check` repeats them):

| | New (`data/pyramid.ts`, `draw.ts`) | Today (`pyramid.ts`) |
|---|---|---|
| Build, per 10M channel | 24–26 ms (64-bit and 32-bit) | 38–54 ms |
| Pan frame, 4 channels, 1920 columns, whole record | 2.2–3.0 ms (32-bit 2.1–2.6) | 1.0–1.1 ms (approximate: whole buckets cross column edges) |
| Pan frame, 10 % window | 1.4–1.9 ms | 1.1–1.2 ms |
| Pan frame, 0.1 % window (raw samples) | 0.26 ms | — |
| Pan frame with gain −2, offset 0.25, X offset 0.1 ms | 1.5–2.0 ms, no copy | a copy per channel and change: 14–17 ms and 80 MB |
| `minPositive` over 4 × 10M, offset 0 / offset 0.1 on data crossing 0 | 0.03–0.07 ms / 54–57 ms (then cached by `minPositiveAll`) | `getArrayBounds` scan |

The new frame is exact at every column edge and stays far inside B-PAN's 8 ms; today's is faster only because a
bucket straddling a column boundary counts for both columns.

### For P2c

Replace the copies and old pyramid in the page's path (line numbers as of `2f67a65`):

- `lib/plotter/traceResolve.ts:34-77` (`resolve`), `:79-121` (`transformed`): stop making transformed copies; `ResolvedTrace` carries the
  channel's `axis` and `values` (and the `Pyramid` from `getPyramid`) plus `traceTransform(cfg, rank, wf)`; keep the
  object-identity rules (a transform change makes a new trace object, the arrays stay). `applyTraceTransforms`
  (`layout.ts:65-92`) goes with it (the harness's `applyTraceTransforms` check moves to `traceTransform`).
- `lib/plotter/layout.ts:106-128` (`getArrayBounds` on transformed copies): Y bounds from `transformedBounds`, log
  from `minPositiveAll`, X from `transformedXRange`; `:159-191` `windowMinMax` and its call at `:795` →
  `data/draw.ts` `windowMinMax(p, values, axis, t, xMin, xMax, isLogAxis)`; bounds at `:670-677`, `:781-795`.
- `lib/plotter/layout.ts:420-498` `decimateSeries` → `drawSeries` with a `SeriesBuffer` per trace (F8); its callers
  `engine.ts:408`, `overlayRenderer.ts:123`, `engineExtras.ts:296-297`, `components/Plotter/OverviewMinimap.tsx:126`
  (the FFT's `engineExtras.ts:200` can keep the old path or take an identity transform over a sampled axis). Columns =
  the subplot's width in device pixels (today `maxBuckets` = 1.4 × CSS width).
- `lib/plotter/engine.ts:159`, `:179` (digital loops) → `for (i = start; i < end; i++)` from `visibleTransitions`.
- `lib/plotter/engine.ts:376-397` (XY) → `XYReducer.reduce(xSrc values, tr values, grid in device pixels, { lines })`,
  drawing `indices` with `moveTo` after each `-1`; with gain/offset pass `xMap` / `yMap`.
- `lib/plotter/pyramid.ts` can go once nothing imports it (the old harness checks of `decimateWithPyramid` and
  `pyramidRangeMinMax` in `check-engine.mjs` go with it, `check-draw.mjs` keeps the comparison NOTE until then).
- Progressive overview: the worker drives a `PyramidBuilder` while it loads and posts `built`; the minimap draws
  `drawSeries` over `[0, built)`.
- Known cost: `windowMinMax(..., positiveOnly)` and `columnMinMax(..., positiveOnly)` with an offset that moves data
  across 0 open every crossing bucket (worst case a scan of the window, ~1.4 ns per sample); P2c should take the log
  auto range from `minPositiveAll` (cached) when the window is the whole record and throttle zoomed log auto-Y to
  the 120 ms rest of P1a, or leave it to the worker (P3).

## P2c

The page runs on the data model of P2a and P2b, on the main thread (P3 moves it into a worker).

### What changed

- **Datasets are `PlotDataset`s** everywhere in the page (`usePlotterSession`, panels, studio helpers, workspace,
  autosave). They are made where loader output arrives: the worker sets the reader precision from the request
  (`setReaderPrecision`), converts with `fromWaveformDataset(ds, { precision, filename, bytes })` and transfers
  `datasetTransferables`; small files and the fallback do the same on the main thread with the reader precision set
  for that read only (`workerClient.ts`). Presets are built as reader datasets and converted at 64-bit.
- **Traces carry `axis`, `values` and `transform`** (`traceResolve.ts`, `traceData.ts` new). `TraceResolver` makes no
  copies; `tr.x` / `tr.y` are getters that materialise a transformed float64 copy on first read, cached per (axis,
  X offset) and per (values, gain, offset), at most 4 each. Only analyses read them: measurements, statistics, fits
  and delay (now only while their tab is open), eye, histogram and mini FFT, decoders, the data table, CSV export,
  the FFT handoff, formula evaluation (the catalogue's signals are getters too). Hand-built traces (tests, FFT view)
  keep working through `arrayAxis`.
- **Drawing**: `traceSeries` (`drawSeries` into a `SeriesBuffer` per trace and slot) at one column per device pixel
  (`contextScale`) in `engine.ts`, the hovered trace (`overlayRenderer.ts`), fill-between bands, the minimap
  (260 columns) and the SVG, PDF and code exports; digital lanes from `visibleTransitions`; XY through `XYReducer` on
  the device-pixel grid with the transforms as axis maps, drawing `indices` with a `moveTo` after each `-1`.
- **Bounds** (`layout.ts`): X from `traceXRange` (log: the first positive transformed time by `shiftedBound`), Y of
  the whole record from `traceYRange` (`transformedBounds`; log from `minPositiveAll`, cached), zoomed from
  `traceWindowY` (`windowMinMax`). Brute-force empty windows give NaN, which the comparisons skip as Infinity did.
- **Hover, snapping, readouts** (`interaction.ts`, `useAnalysisResults.ts`): `traceNearestIndex`, `traceTimeAt`,
  `traceValueAt`, `traceSampleAt` (the same interpolation as `sampleAtX` on the copy).
- **Retired**: `lib/plotter/pyramid.ts`, `applyTraceTransforms`, `getArrayBounds`, the old `windowMinMax` and binary
  searches in `layout.ts`; `decimateSeries` remains for bare arrays (through `arraySeries`).
- **Precision setting** (Data panel, `plotter-precision-select`, EN/NB in `plotterShell.ts`): Auto (32-bit above 20M
  samples) / Always 64-bit / Always 32-bit, stored by `setPrecisionSetting`. **It applies to files opened from then
  on**; the hint under the select says so. Re-reading open files was not chosen: the page does not keep a file's
  bytes after reading it (a 50 MB capture would double its memory), so only a restore could offer it, and P3b's
  storage is the place for that. Each dataset lists its precision and, for a uniform axis whose `maxError` is not
  zero, "even steps, times within … s".
- **Autosave** stores the new form natively: a uniform axis as `time: { t0, dt, n, maxError }` (no chunks), each
  array with its type (`t: 'f32'` on the reference, chunks of 4-byte values). `checkDataset` gives a `PlotDataset`:
  a stored `time` as it is, else `x` detected as files are; values stay at the precision they were stored in.
  Autosaves and workspaces from before P2c restore (X detected, values 64-bit). Workspace files (`ysplot-v2`) still
  write every time (`axisTimes`), so files from either side open in the other.
- **Measurements without copies**: `computeWaveformMeasurements` and `computePropagationDelay` take `Times` (a
  float64 array or a uniform axis as `{ t0, dt, off, length }`) and `Samples` (any array-like, the stored 32-bit
  values too); `traceTimes` / `traceSamples` hand them the trace's own data. The first B-MEM run showed why: the
  Measurements tab, open by default, read `tr.x` and two `tr.y`, 80 MB each (12.5 / 11.2 MB per M per channel).

### Checks and numbers

- `npm test` 353 pass. `npm run check`: 121 PASS, 0 FAIL, 0 XFAIL, 0 XPASS, 7 SKIP, 6 NOTE; FFT handoff (F39) PASS.
  New `check-autosave.mjs` (native form at 64-bit and 32-bit, pre-P2c autosave); `check-engine.mjs`'s transform and
  resolver checks now compare the draw-time transforms with the formula, zoomed auto-Y goes through `traceWindowY`;
  the old pyramid's checks went with it. `npm run ui`: 136 PASS, 0 FAIL, 1 XFAIL (F44), 0 XPASS; new area
  `precision` (32-bit open, the Data panel, Send to FFT Analyzer opens `/fft/main` with the trace); `ui-autosave`
  and `ui-lib` read the native form. `npm run verify` passes.
- **A/B** (`npm run perf --only B-MEM,B-MEM-32,B-PAN,B-PAN-W,B-HOVER,B-OPEN-RAW --runs 1`, `next start` builds,
  `f16e186` in `.ab-head` on 3028, P2c on 3026; interleaved head 1, P2c 1, head 2, P2c 2, then two P2c runs after the
  measurement fix above; B-MEM-32 sets "Always 32-bit", which the head ignores):

| Row | f16e186 (run 1 / 2) | P2c final (run 3 / 4) | Budget |
|---|---|---|---|
| B-MEM (Auto = 64-bit) | 22.0 / 22.0 MB (+881 MB) | **10.45 / 10.45 MB** (+418 MB) | ≤ 10.5 |
| B-MEM-32 | 22.0 / 22.0 MB | **5.25 / 5.25 MB** (+210 MB) | ≤ 5.5 |
| B-PAN p50 / p95 / p99 | 4.3 / 5.5 / 5.7; 4.2 / 5.8 / 6.2 ms | 4.2 / 5.8 / 6.5; 4.3 / 5.8 / 6.7 ms | p95 ≤ 8 |
| B-PAN-W p50 / p95 / p99 | 4.0 / 5.2 / 5.6; 3.9 / 4.8 / 5.1 ms | 4.3 / 6.1 / 6.8; 4.1 / 6.3 / 7.0 ms | p95 ≤ 8 |
| B-HOVER p50 / p95 | 1.6 / 2.2; 1.7 / 2.5 ms | 1.8 / 2.5; 1.9 / 2.7 ms | p95 ≤ 4 |
| B-OPEN-RAW drawn / loaded | 292 / 227; 298 / 232 ms | 250 / 217; 260 / 225 ms | ≤ 2 s |

B-MEM passes at both precisions (values + pyramid only: the time axis is three numbers, no copy is kept). B-PAN is
unchanged within noise. B-PAN-W's p95 is about 1 ms higher (6.1–6.5 against 4.8–5.5 ms): the columns of
`drawSeries` are exact at every edge and each transformed trace maps its pyramid answers, where the head drew from
ready copies; it stays inside its budget. B-HOVER is about 0.3 ms higher at p95 (the nearest-sample search gallops on
transformed times), far inside 4 ms. B-OPEN-RAW is a little faster (no X copy kept for the uniform axis).

### Left for later

- Re-reading open files when the precision changes (needs the source bytes or the stored dataset: P3b's storage).
- A refusal at the byte cap does not yet offer 32-bit storage or every n-th sample (performance.md §2).
- The progressive overview (minimap over `[0, built)` while the worker builds the pyramid) belongs with the worker
  of P3; on the main thread the pyramid is built on first draw (`getPyramid`).
- Statistics, fits, eye, histogram, decoders, the data table, CSV export, the FFT handoff and formulas still read
  float64 copies (`tr.x` / `tr.y`, cached per channel and transform) when they run; zoomed log auto-Y with an offset
  that moves data across 0 can scan a window (P2b's known cost), not throttled yet.
- Strictly ascending is required for a sorted sampled axis (`isStrictlyAscending`); a sampled axis with repeated
  times is drawn as unsorted (every sample). No fixture has one; P3 should accept non-decreasing axes.
