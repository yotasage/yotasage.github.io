# Plotter: notes of step P4

P4 (streaming load, [milestones.md](milestones.md) "P4") was split by the coordinator into **P4a** (streaming readers
in the data core, engine only, checked in Node) and **P4b** (the page: progress, Cancel, early overview, the error
panel with its fixes, precision offers; the budgets in the browser).

## P4a

### What changed

- **`lib/waveforms/stream/`** (new; framework-free, beside the whole-file readers, whose API and results are unchanged
  for the FFT tool):
  - `source.ts`: `ByteSource` and `byteSource(Blob | ArrayBuffer | Uint8Array)` (a `Blob` is read by `slice`, 1 MiB per
    read by default); `StreamControl` (`signal { aborted }`, `onProgress { bytes, total, rows }`, `onRows(cols)`,
    `pause()` = a new task, `now`, `budgetMs` (6), `chunkBytes` (a number or a function: the tests' random sizes),
    `stats { slices, maxSliceMs }`); `LoadCancelledError`; `Ticker` (slices, cancel checks); `eachChunk`;
    `LineSplitter` (lines across chunk boundaries, numbered as in the file).
  - `columns.ts`: `ColumnSink`: X float64 and the channels written directly at the precision for the rows so far
    (32-bit never passes through 64-bit; Auto stays 64-bit up to 20M rows and turns 32-bit at the growth past it, the
    rule of `resolvePrecision`), capacity from an estimate (CSV: file size over the first lines' length × 1.05) or
    `exact` (binary formats), caps (`checkCount` rows, `checkValues` bytes) checked before every allocation and as
    rows arrive; `finishSliced` cuts to length in pieces of 2^20 values.
  - `csv.ts`: `streamDelimited`, the rules of `parseDelimitedText` line by line (BOM, CRLF, comments, delimiter,
    decimal comma and header from the first 12 lines, quotes through `splitDelimitedLine`, plain fields through
    `Number` with `parseNumericToken` as fallback, so values are identical). Options `delimiter`, `decimalComma`,
    `badLines: 'skip' | 'error'` (skip is the default and the whole-file behaviour). `ImportLineError` (`code
    'importLine'`, `issue`, string `params` so it crosses the protocol as a limit error does) with `ImportIssue {
    line, column, excerpt, problem: 'columns' | 'number', expected, found, decimalComma, fixes, message }`;
    `ImportFixId` = `skip-bad-lines`, `decimal-comma`, `delimiter-semicolon|tab|comma`; `fixOptions(fix)` gives the
    options a fix sets. With `skip`, `SkippedLines { malformed, empty, first }` comes back beside the dataset.
  - `binary.ts`: `streamWav`, `streamNpy` (C and Fortran order), `streamSpiceRaw` (binary, real: LTspice mixed,
    double, float); headers through the whole-file readers' own code (`npyLayout` in `loaders.ts`, `spiceRawLayout`
    in `spiceRaw.ts`, both new and used by the whole-file readers too); complex or ASCII `.raw` and a WAV whose data
    chunk starts past 1 MiB are read whole.
  - `index.ts`: `streamWaveform(source, name, options, control)`: by name (`.raw`, `.npy`, `.wav`, `.npz` whole),
    then by text: `$enddefinitions` in the first 1 MiB → `streamVcd`; JSON, Touchstone and SPICE text by the
    patterns of `parseWaveformText` in the first 64 KiB → read whole; else CSV. `streamVcd` uses `vcdReader()` (the
    VCD parser split into `header`, `line`, `finish`; `parseVcdText` uses it too).
- **`lib/plotter/data/pyramid.ts`**: `PyramidBuilder.source`, `rebase(values)` (a builder over a grown or cut array
  keeping what is built; a change of type starts over), `adoptBuilder(values, b)` (registers it as the cached pyramid).
- **`lib/plotter/worker/load.ts`**: `loadDataset(input, hooks)` streams bytes and `File`s (text and CSV-mapped files
  are read whole as before); `LoadInput` gains `decimalComma`, `delimiter`, `badLines`; `LoadHooks` (`signal`,
  `pause`, `now`, `budgetMs`, `chunkBytes`, `stats`, `onProgress { bytes, total, rows, built }`, `onSkipped`,
  `onRows(cols, builders)`); `StreamPyramids` advances each channel's pyramid after every piece read (at most 2^19
  samples per step), rebases it when an array grows, and hands it to the final array, so the core's
  `buildPyramids` continues it (or posts `progress { built: 1 }` at once when it is complete).
- **Protocol and core**: `load` takes `progress?`, `decimalComma?`, `delimiter?`, `badLines?`; new reply
  `loadProgress { job, bytes, total, rows, built }` (only with `progress: true`, so today's page is unchanged); the
  load pauses on the core's `schedule` with a 5 ms reading budget per slice; `cancel` of a load job sets its flag,
  the load stops at the next slice and answers `cancelled` (nothing is added; every array it made is dropped);
  import errors reach the page as `error { code: 'importLine', message, params }`; `core.loadStats`.

### Checks and numbers

- Unit test `lib/waveforms/stream/stream.test.ts` (7 tests, about 14 s): streaming equals the whole-file read plus
  `fromWaveformDataset` (deep equality, ids without their random suffix) on every generated fixture and every real one
  present, at 64-bit, 32-bit and Auto (Auto for files ≤ 20 MB), with random chunks up to 9000 bytes on files ≤ 20 MB;
  on 17 synthetic files (BOM, CRLF, quotes, comments, UTF-8 header across chunks, semicolons with decimal and
  thousands commas, whitespace, one column, tab, empty, one line, small and broken VCD, WAV 8/16/24/32-bit and
  float64 with a LIST chunk, `.npy` C f4, Fortran i2, big-endian f8) and every fixture ≤ 300 KB with 1-byte chunks
  (≤ 64 KiB) and random 1–64 and 1–3000 byte chunks at both precisions; cancel after the third progress: stops,
  every array and pyramid seen in `onRows` is collected (WeakRef after gc), array-buffer memory back within 4 MB of
  the baseline; progress bytes and rows never go back, `built` in 0–1 and past 0.5 before the last rows; the pyramid
  built while reading equals `buildPyramid` (64- and 32-bit); the messy CSV (below); caps (rows, bytes, channels)
  refused mid-stream with `WaveformLimitError`, a WAV over the row cap before allocation; Auto's switch at 20M rows.
- **gen-csv-messy**: with `badLines: 'error'`: "Line 1042, column 3: "#REF!" is not a number, and the line has 3 of 5
  columns." (fixes `skip-bad-lines`); with `decimalComma: false`: "Line 2, column 2: "0,00" looks like a number with a
  decimal comma." (fixes `decimal-comma`, …); with the fixes (decimal commas, `;`, skip) it loads 4999 rows equal to
  the whole-file reader, `onSkipped` = 1 malformed, first at line 1042.
- Harness `check-stream.mjs` (new, section "stream: streaming load through the core"; the core's pauses as
  `setImmediate` tasks, garbage of earlier checks collected first): **gen-csv-100MB** total 0.53 s, first pyramid data
  after 23 ms, longest task 5.9 ms (reader slices ≤ 5.8 ms, 100 slices), 96 progress replies; **gen-raw-50MB** total
  58 ms, first pyramid data 14 ms, longest task 8.6 ms. Budgets B-OPEN-CSV (8 s, first overview 3 s) and B-OPEN-RAW
  (2 s) pass in Node; the browser figures are P4b's. The messy CSV through the protocol; Cancel answers `cancelled`
  after about 40 ms and adds nothing. Without the gc first, one CSV slice took 21 ms in the full run (a collection
  of the earlier checks' garbage), which a worker's own heap does not carry.
- `npm test` 393 pass. `npm run check`: 151 PASS, 0 FAIL, 0 XFAIL, 0 XPASS, 7 SKIP, 9 NOTE (was 147 PASS; the
  worker check's load waits now pump the core); the FFT handoff check (F39) passes. `npm run ui`: 136 PASS, 0 FAIL,
  1 XFAIL (F44, as before), 7 NOTE; the page is unchanged (it sends no `progress`, and `badLines` stays `skip`).
  `npm run verify` passes.

### Left and limits

- **F44** (timestamps with decimal-comma milliseconds) stays with X4: it changes what the whole-file reader returns
  for the FFT tool too, so it is not "the same code path" cheaply. `gen-csv-messy`'s X is still NaN by the auto reader.
- Read whole, as before: text pasted or given as a string, files mapped by the CSV import dialog
  (`parseDelimitedWithMapping`; streaming it needs the mapping as reader options), `.npz`, JSON, Touchstone, complex
  and ASCII `.raw`. A file whose format the first 64 KiB (1 MiB for `$enddefinitions`) do not show is read as CSV
  where the whole-file reader would have looked at all of it.
- Single steps that grow with the file: the CSV arrays' growth when the estimate is short (one copy of what is read;
  the estimate has a 5 % margin), the conversion after the read (`detectTimeAxis`, `estimateSampleRate`: about 3 ms
  per 2M rows, so about 30 ms at 20M), `vcdReader.finish` (sort and projection; gen-vcd-large is 250k steps), the
  allocation of the columns of a binary file.
- `progress.built` is the share of the rows so far whose pyramid is built; it can drop when rows arrive faster than
  the pyramid step or after Auto's switch to 32-bit (the builder starts over). Bytes and rows only grow.

### For P4b

- Send `load` with `progress: true` and `data` as the `File` (no `arrayBuffer()` on the page); show file name,
  `bytes / total`, `rows` and Cancel (`cancel { job }` → `cancelled`); expect `loadProgress` until `result`.
- Early overview: the core has the columns and their pyramids while reading (`LoadHooks.onRows(cols, builders)`;
  the core passes no `onRows` yet). P4b adds a reply or a frame of the partial dataset (a temporary uniform or
  sampled axis over `x.subarray(0, rows)`) and draws it with the overview.
- Errors: `error { code: 'importLine', params { line, column, excerpt, problem, expected, found, fixes } }`; offer
  each fix as a button that re-sends `load` with `fixOptions(fix)` merged (and `badLines: 'error'` the first time if
  the page wants to stop at bad lines; the default `skip` loads and the page should then show "N lines skipped" —
  add `skipped` to the `result` reply from `onSkipped`). Texts EN/NB for `plotter.limit.importLine` or a panel of
  their own (design.md §10).
- Precision offers (P2c's leftovers): re-read with another `precision` when the bytes are still there; a refusal at
  the byte cap offers 32-bit.
- Run `npm run ui` with a large file once with `?plotterHost=local` (the page's own core pauses on its schedule).

## P4b

### What changed

- **Page** (`components/Plotter/`): `fileLoad.ts` (`FileLoader`, state outside React so ~100 progress replies of a
  100 MB file render only the panel) and `LoadPanel.tsx` over the plot (`studioCenter`, `styles/PlotterLoad.module.css`).
  Every opened file goes through `PlotHostLink.loadFile` (the `File` itself, `progress: true`); there is **no size
  threshold**: a small file is one slice, and pasted text and the CSV mapper's import are still read whole by `load`.
  - **Progress** (design.md §10 Loading): file name (and "file i of n"), a `<progress>` bar, bytes of total and rows,
    the early overview and Cancel (a button; Enter or Space on it, the harness uses Enter). Cancel sends `cancel { job }`;
    the core drops what it read and answers `cancelled`; the page says "Stopped reading …; nothing was added." Files
    opened together after it are not opened.
  - **Early overview**: the core's `LoadPreviewer` (lib/plotter/worker/loadPreview.ts) posts `loadPreview` from
    P4a's `onRows`: min and max of 240 columns for up to 4 channels from the pyramids built so far, spread over the rows
    the whole file is expected to hold (from the bytes read), the first as soon as any pyramid data exists, then every
    120 ms, each made in a core task of its own after the reader slice; the panel draws it (theme palette, each channel scaled to its own range) and it fills left to right.
    `previewLanes` costs about 0.1 ms on 2.6M rows. The plot itself shows the dataset once it is read (0.7 s for
    gen-csv-100MB), so the overview lives in the panel rather than in a temporary dataset.
  - **Import errors** (F48, D29, ux.md §5): the first read of a file uses `badLines: 'error'`, so a bad line stops it and
    the error card says "<file> could not be read", "Line L, column C: <problem>" (columns found of expected, not a
    number, or looks like a decimal comma), "Found: <excerpt>", and one button per fix from `params.fixes` ("Skip
    lines that cannot be read", "Read decimal commas", "Split at semicolons/tabs/commas"), each reading the file again
    with `fixPatch(fix)` merged into its options. A read that skipped lines leaves the note "N lines of <file> could
    not be read and were skipped (the first is line L)" (`result.value.skipped { malformed, empty, firstLine }`).
    Limit and other errors show their message in the same card.
  - **Precision offers**: the page keeps the `File` of each dataset opened in this visit. Changing the precision
    select lists the open datasets the new setting would store otherwise: those with a `File` are offered "Read again"
    (each read with `replaceId`, so the dataset keeps its id, name, channel ids and formula channels, and its traces
    stay); those without (restored after a reload, examples, pasted text) are named in a sentence saying to open the
    file again. A `values` refusal whose arrays would fit at 32-bit carries `f32: 'yes'` (`checkValues`), and the card
    offers "Read at 32-bit" with the reason.
- **Core and protocol**: `load` takes `replaceId` and `maxArrayBytes` (lower only; the harness's
  `window.__plotter.lowerCap`), the reply `loadPreview { job, rows, estRows, width, lanes }` (checked: Float32Array,
  width ≤ 2048, ≤ 4 lanes); `result.value.skipped`; errors keep their `params` on the page.
- **Texts** `plotter.load.*` EN/NB in `lib/ui/i18n/plotterShell.ts`; the precision hint now says open files keep
  their precision until read again.

### Checks and numbers

- `npm run perf --only B-OPEN-CSV,B-OPEN-RAW,B-CANCEL,B-LONG,B-PAN --runs 1` (Edge 158, Ryzen 9 7950X, final code):
  **B-OPEN-CSV** first overview 64 ms / loaded 692 ms (drawn 717 ms), 0 long tasks; **B-OPEN-RAW** drawn 216 ms;
  **B-CANCEL** (new: Cancel at 41 % on the COOP/COEP proxy) 1.4 MB above the baseline by
  `measureUserAgentSpecificMemory`, dataset list unchanged; B-PAN p95 2.0 ms, p99 2.4 ms; B-LONG 0 long tasks. All PASS.
- Unit test `lib/plotter/worker/loadPreview.test.ts` (4 tests): the overview equals a scan of the built rows (64- and
  32-bit, NaN past them), a load with `progress` posts overviews and says 2 skipped lines (first line 1043), `replaceId`
  keeps id and channel ids at 32-bit with a new revision, a lowered cap refuses 64-bit with `f32: 'yes'` and passes
  32-bit (no hint for a 32-bit refusal). `npm test` 397 pass.
- `npm run ui`: Edge (worker) 150 PASS, 0 FAIL, 1 XFAIL (F44), 8 NOTE; Edge `PLOTTER_HOST=local` 150 PASS, 0 FAIL,
  1 XFAIL, 8 NOTE; WebKit 150 PASS, 0 FAIL, 1 XFAIL, 1 SKIP (copy PNG toast), 8 NOTE. The areas `load`/`loadnb`
  (ui-load.mjs, 14 checks) pass on all three; gen-csv-messy in `open` now goes through its skip fix (F44 stays XFAIL).
- `npm run shots P4b`: `loading` shows the progress card with the overview filling over the plot, `error` the
  gen-csv-messy card (line 1042, column 3, "Found: #REF!", the skip and dismiss buttons). At 390 and 1024 px the plot
  is below the Data panel, so a new card is scrolled into view (`scrollIntoView({ block: 'nearest' })`).
- `npm run verify` passes. `npm run check`: 150 PASS, **1 FAIL**, 7 SKIP, 9 NOTE: check-stream's gen-raw-50MB
  "longest task ≤ 10 ms" (10.3 ms; reader slice 9.2 ms). It fails at HEAD 3eec646 too on this machine today
  (10.1 ms, slice 8.8 ms; P4a measured 8.6 ms): the slice that allocates the binary columns at once (P4a "Left and
  limits") is near the bound. The overview costs ≈ 0.1 ms and runs in its own task. In the browser B-OPEN-RAW shows no
  long task.
- **Coordinator fix after P4b:** the binary readers (WAV, `.npy`, SPICE `.raw`) now allocate their columns one per
  slice (`ColumnSink` with `lazy` and `allocateSliced`), and check-stream holds the reader's own slices to 10 ms and the
  event-loop gap, which also holds Node's garbage collection, to one 16 ms frame. `npm run check`: 151 PASS, 0 FAIL;
  `npm run ui` in Edge: 150 PASS, 1 XFAIL (F44); `npm run verify` passes.

### Left and limits

- check-stream's raw timing above: allocating a binary file's columns in pieces (one tick per array) would give it
  room; left for P5 or a hygiene step.
- The overview lives in the load panel, not in the plot (a temporary dataset would need the page to add and remove
  traces during the read); the plot shows the dataset once it is read.
- The first read of a file stops at a bad line (`badLines: 'error'`), so a real file with a few junk lines now asks
  once ("Skip lines that cannot be read"); with that fix it loads as before and says how many lines were skipped.
- A file opened before a reload has no `File` on the page: the offer names those datasets and asks to open the file
  again. Files opened together after a refused or cancelled one are opened only after a fix of the refused one.
