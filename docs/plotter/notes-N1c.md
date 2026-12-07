# N1c notes: HDF5, MATLAB v7.3 (N1c-1); NI TDMS (N1c-2); Parquet (N1c-3, waits for the owner)

Contents: N1c-1 loading, mapping, caps and refusals, decisions, checks and results, the flaky unit test; N1c-2 TDMS.

## N1c-1: HDF5 and MATLAB v7.3 through h5wasm (2026-12-07)

### Loading

- `h5wasm` 0.10.3 (NIST; the HDF5 C library **2.0.0** compiled with Emscripten) is copied unmodified by
  `scripts/copy-h5wasm-assets.mjs` (postinstall) into `public/h5wasm/` (git-ignored, like `public/qr/`):
  `hdf5_hl.js` (the ES-module loader, 48 kB), `hdf5_util.js` (the Emscripten module with the WebAssembly inlined,
  4.15 MB, about 1 MB gzip), `file_handlers.js` and `LICENSE.txt`. Nothing of it is bundled.
- `lib/waveforms/h5runtime.ts` imports `/h5wasm/hdf5_hl.js` by URL (`import(/* webpackIgnore */ url)`) the first time
  an HDF5 or v7.3 file is read. The ES-module build is used, not the IIFE one: the plotter's data worker is already a
  module worker (Firefox has them since 114), and the ES build is 1.6 MB smaller. The FFT tool reads files on the page
  (its N1b-4 lazy path), where the same import works.
- **Reading a `File` in place works**: in the worker the `File` is mounted with `WORKERFS` (`FS.mount(WORKERFS,
  { blobs: [{ name, data }] }, '/h5inN')`), which reads the ranges HDF5 asks for with `FileReaderSync`; nothing is
  copied. The ui check reads the worker's `__plotterH5Open` (`mounted`). Without a worker (the FFT tool) or for bytes
  already in memory, the bytes go into MEMFS (`FS.writeFile`): one JavaScript copy of the file while it is read,
  capped at **1 GiB** (`H5_COPY_LIMIT`; past it the file is refused as not read, naming the reason).
- Values are read with `Module.get_dataset_data` in hyperslabs of about 1 MiB of raw little-endian bytes (h5wasm
  converts big-endian to little in its memory type) into a `_malloc`ed buffer, copied out and freed, then decoded by
  `decodeMat` (mat5.ts). Its return status is checked (h5wasm's own `slice` ignores it). So the wasm heap holds one
  piece plus HDF5's chunk cache, whatever the dataset's size.
- HDF5 prints its error stack (`HDF5-DIAG …`) to the console when a damaged file is opened; h5wasm offers no switch
  for it. The reader turns the failure into the usual "damaged" card.
- Node (unit tests, harness): `setH5Runtime(nodeH5Runtime)` (`lib/waveforms/h5node.ts`, h5wasm's Node build, a
  temporary copy of the bytes). The site never imports h5node.ts.

### Mapping (same rules as MATLAB v5, `mapMatParts` in stream/mat5.ts)

The walker (`stream/hdf5.ts`) lists the file's parts as `Mat5Array<H5Ref>`; the v5 mapper makes the dataset, so the
three formats read alike. The dims given to it are the HDF5 shape reversed: MATLAB's view of v7.3, and for NumPy's
C order the same bytes in column-major terms.

- **Plain HDF5**: integer and float datasets (1–8 bytes; half floats and 128-bit types listed as not read), h5py's
  boolean enum (`FALSE`/`TRUE`) as digital, complex compounds of two equal floats named `r`/`i` (h5py),
  `real`/`imag` (MATLAB) or `re`/`im` as `real(…)`/`imag(…)`. Names are the path without the leading `/`
  (`run1/v`); 2-D series along the longer side are named NumPy's way: `M[:, k]` for an (n, k) dataset, `W[k, :]`
  for a (k, n) one. String datasets are texts (fields; `v_unit` texts give units as in v5).
- **Attributes** (short list, decided here): `unit`/`units` text on a dataset is its unit, on a group the unit of
  every dataset in it without its own; numeric scalar attributes join the scalar variables for the time axis
  (`fs`, `dt`, `t0` and the v5 names, plus **NI `wf_increment`/`wf_start_offset`**, **SCPI `XINCrement`/`XORigin`**
  (`x_increment`, `xincrement`, …) and **LeCroy `HORIZ_INTERVAL`/`HORIZ_OFFSET`**: the names scope and DAQ exports
  write; added to the v5 lists too); every short scalar or text attribute is an info-dialog field `path@name` (`@name`
  at the root). `DIMENSION_LIST`, `REFERENCE_LIST`, `CLASS`, `NAME` and netCDF's `_Netcdf4…` are internals, skipped.
- **Dimension scales** (h5py's `dims[0].attach_scale`, netCDF-4): the scale attached to a dataset's longer axis is
  tried as X before any `t`/`time` name; it keeps its own name (`tau`) unless its unit is `s` or `Hz`.
- X candidates are now tried shallower first (`t` before `s.t`), so HDF5's alphabetical listing does not choose X;
  v5 files read as before.
- **MATLAB v7.3**: the variables are the root's links but `#refs#` and `#subsystem#`; `MATLAB_class` decides:
  numeric classes, `logical` (digital), `char` (UTF-16 code units, rows joined with `; `), complex (`real`/`imag`
  compound), `struct` groups (fields in `MATLAB_fields` order; a struct array's field is a dataset of references
  without `MATLAB_class`, one per element: `s(k).f`), `cell` datasets of references (`c{k}`), two container levels
  as in v5. `MATLAB_empty` is skipped silently; `MATLAB_sparse` groups ("a sparse matrix"), `function_handle`,
  anything with `MATLAB_object_decode` or a class such as `string`/`table`/`datetime` ("a MATLAB object …") are
  listed as not read. Top-level variables come in HDF5's (alphabetical) order, not the save order (v7.3 keeps none).
- Fields: `Header` (the 116-byte text of the v7.3 block), `Saved as` (`MATLAB 7.3 (-v7.3, HDF5)` or `HDF5`), the
  attributes, scalars and texts, `Not read`.

### Caps and refusals (checked before anything is read or listed)

- Per dataset: element size ≤ 64 KiB; chunk ≤ 64 MiB (`chunks of N MiB`); declared bytes ≤ min(`maxZipBytes`,
  max(1 MiB, file size × `maxZipRatio` 200)) (`N values, more than a file of B bytes can hold`: fill-value datasets
  and compression bombs); filters h5wasm has (deflate, shuffle, Fletcher-32, N-bit, scale-offset), others such as
  LZF, Blosc, Zstandard and szip named (`data compressed with lzf, which this HDF5 library lacks`).
- Per file: 10 000 objects, groups 8 levels deep, 64 attributes per object, 256 texts per string dataset, 32 768
  characters per text, references per cell/struct field against the channel cap; the v5 caps (rows, channels,
  values) in the mapper, which now also checks a named X's length before allocating it.
- Not read: compound tables (`a compound dataset (a table of 3 fields)`), object/region references, 3-D and larger,
  bit fields, opaque, variable-length and array types, links to other files (never followed), broken links.
- A file that HDF5 cannot open, or whose data fails to read (truncation, corruption, a bad checksum), is `damaged`.

### Decisions

- `mapMatParts` generic over the value reader instead of a second mapper: one set of rules for v5, v7.3 and HDF5.
- The `mat73` problem (the v7.3 refusal card of N1b-6) and its words are gone; detection is unchanged (`hdf5` and
  `mat73` are now in `READABLE_FORMATS`; the HDF5 signature at 0/512/1024/2048, the 4 KiB detection window).
- Raw hyperslab reads instead of h5wasm's `.value`/`slice`: no JavaScript arrays of arrays for compounds, no whole
  dataset in the wasm heap, and the read status checked.
- Licences: the scan does not see h5wasm (it is loaded by URL), so `collect-licenses.mjs` lists it explicitly
  (`NIST-PD`, with a "served unmodified … developed by NIST" note and its LICENSE.txt, which carries HDF5's 1.14
  licence and the LLNL notice) and a second entry "HDF5 (compiled into h5wasm)" 2.0.0 (BSD-3-Clause) with HDF5
  2.0.0's LICENSE and the LBNL notice `COPYING_LBNL_HDF5` (h5wasm's LICENSE points to it but does not ship it; HDF5
  2.0.0 no longer has the file, so the text of 1.14.6, its last release with it, is kept in `scripts/licenses/`).

### Checks and results

- Unit: `hdf5.test.ts` (4 tests; h5wasm's Node build writes the files), `detect.test.ts` (a v7.3 signature with
  nothing behind it is `damaged`). `npm test` 698 pass.
- Harness `check-hdf5.mjs` (7 checks, all PASS): 5 h5py-made files against their spec; 11 files against h5py 3.16.0
  (HDF5 2.0.0): every channel exact in float64, every series of X's length read (10 read alike, 1 with only texts);
  `matlab_v73.mat` and MATLAB's `rich_v73.mat` equal to their -v7 twins (26 variables: all channels, values, units,
  kinds, X, fields; not read: fh, nest.inner.deep, sp, st, tb, where v5 names the two objects `MCOS`); 23 hostile
  files; the FFT tool; 10 M gzip doubles in 0.37 s in Node (with the Node runtime's temporary copy).
- ui `formats`/`formatsnb`: `py_data.h5` opens with `run1/v` in V over Time and its `run1/v@unit` field,
  `matlab_v73.mat` with `s.v` and `vs`; `/h5wasm/hdf5_hl.js` and `hdf5_util.js` fetched only then, nothing from
  another origin; the worker mounted the File; `/licenses` lists h5wasm, NIST, the HDF Group, LBNL and LLNL.
- Build: h5wasm is in no chunk (`binaryDecode` and HDF5's strings appear nowhere in `.next/static`); the reader's own
  chunk (the URL string) is not in `/plotter/main`'s or `/fft/main`'s first-load list.

### For later

- Datasets are listed whole-file; a picker of datasets (groups as runs, one dataset per group) belongs to the mapping
  dialog of N2. Several `t` vectors of the same length in different groups: the shallowest is X, the others channels.
- Reading a column of an (n, k) dataset chunked across columns decompresses each chunk once per column (HDF5's
  1 MiB chunk cache); fine for k small.
- The optional `h5wasm-plugins` (Blosc, Zstandard, LZF, bzip2) would need a licence check of their own.

## The flaky unit test (from N1b-6's run)

The "case 962" failure was, by its numbers, `progress.test.ts`'s "fit gaussian: … at half the steps (962)": the 962 is the step
count, not a case number. That test then ran on the wall clock (performance.now) and failed under load; O4c
(cdb7301, merged into `plotter` before this step but after N1b-6 branched) moved it onto a counting clock, so it is
deterministic now. Nothing to change: the 1000-case tests (`sliced.test.ts`, whose case 962 is also a Gaussian
fit, and `worker.test.ts`) use fixed seeds and no clock; `sliced.test.ts` passed 6 runs in a row and V8 gave the
same `Math.exp`/`**`/`Math.pow` results with and without the JIT on 3 M inputs.

## N1c-2: NI TDMS, own reader (2026-12-07)

Parquet was left out of this step: it needs `hyparquet` (MIT), a new dependency the owner has not confirmed yet.

### Reading (`lib/waveforms/tdms.ts`, `lib/waveforms/stream/tdms.ts`)

- From NI's "TDMS File Format Internal Structure"; the DAQmx raw data index and the `NI_Scale[k]_…` properties as
  npTDMS's documentation and behaviour show them (npTDMS is LGPL-3.0: read to learn the layout, nothing copied; it is
  the harness's reference only). Versions 4712 and 4713, every segment in its own byte order (ToC bit 0x40; the
  version, offsets and metadata are in that order too, so `detect.ts` now reads the version so: npTDMS's
  `big_endian.tdms` was `unknown` before).
- Two passes: `scanTdms` reads only lead-ins and metadata (a 64 KiB window, so a logger's thousands of small segments
  cost few reads), merging the incremental metadata as NI describes it (no metadata: the last list; without the
  new-object-list bit: named objects change in place or join the end; index 0 "as before" from the object's last
  index in any earlier segment; 0xFFFFFFFF "no data here"; properties last-wins). Then the raw data is streamed in
  file order (`SeqReader`, about a chunk read at a time) straight into the columns.
- Layout per segment: contiguous (one block of rows per channel), interleaved (one block, rows of all channels), DAQmx
  (one block per raw buffer, each scaler at its byte offset in the row; the digital line scaler's bit). A chunk with a
  single block is read as one run of rows, so a cut chunk still gives its whole rows (interleaved, DAQmx, a lone
  channel); several blocks give whole chunks only. This is npTDMS's count except for a cut chunk of several
  contiguous channels (npTDMS gives each a share), where ours is a prefix of npTDMS's.
- Writer stopped (next offset all ones) or a next offset past the end: the last segment ends at the end of the file,
  with a warning naming the bytes after its last whole chunk. Metadata cut off: the segments before it are read.
- Types: i8–i64, u8–u64, SGL, DBL (also "with unit"), Boolean (digital), complex SGL/DBL (`real(…)`, `imag(…)`),
  time stamps (X, else not read), text (counted, named as not read). Extended floats and fixed point have no known
  size: a file with them in raw data or properties is `not-read`.
- **DAQmx: read, not refused.** The common case (`raw1.tdms`, DAQmx loggers) is linear or polynomial scaling over
  one format-changing scaler, small to read exactly; a scale chain is followed through `Input_Source`, and a scale
  without a type is the DAQmx scaler of that id (npTDMS's rule). Add/Subtract, thermocouple, RTD, table, strain,
  thermistor and unknown types are not applied: the channel's raw values are read with a warning and no unit (a
  thermocouple file shows its volts rather than nothing). DAQmx and other data in one segment: `not-read`.
- Scaling is looked up on the channel, then its group, then the file. `NI_Scaling_Status = scaled` means no scaling
  here; npTDMS then goes on to the group's scaling, which we do not (noted; the fixtures avoid that case).

### Mapping

- One dataset per file (a reader returns one). X is shared, so the channels of the length and `wf_increment` that
  hold the most values form it, with step-less channels of that length; others (another rate, Digital_Input's
  decimated groups) are named in "Not read" with their count and step, as v5/HDF5 series not as long as X are.
- Names: `channel`, or `group/channel` when the read channels come from several groups; duplicates get ` (2)`.
- X: `wf_start_offset + i·wf_increment` (`wf_xname`/`wf_xunit_string`, seconds by default); `wf_start_time` (not the
  zero time LabVIEW writes for relative waveforms) is `timeOrigin` for records of at least 0.1 s (LeCroy's rule), the
  epoch seconds as seconds − 2 082 844 800 + fraction. Channels whose start differs by more than 1/1000 of a step get
  a warning (DAQmx writes starts a few 2^-64 s apart). Without a step: a time stamp channel (X from its first value,
  which is the clock time), else a rising `t`/`time`/`zeit`/`tid` channel, else the sample number.
- Units from `unit_string`, DAQmx's words as symbols (Volts V, Amps A, Deg C °C, Pascals Pa, Newtons N …).
- Fields: Version, Segments, Layout, Time origin, Not read, then every property: `@name` (file), `group@name`,
  `label@name`; a later channel's property equal to the first channel's is not repeated.

### Caps (before anything is allocated)

4 194 304 segments, 65 536 objects, 64 MiB of metadata per segment, 256 kept properties per object, 64 scalers or raw
buffers per index, texts cut at 1024 characters; every count checked against the bytes left in its metadata (an object
needs ≥ 12 bytes, a property ≥ 8). Values per channel are counted from the data bytes, so a claimed 2^50 values per
chunk gives what the file holds; then the usual rows, channels and bytes caps.

### Checks and results

- Python has npTDMS 1.14.0 (installed before this step; nothing installed). `npm test` 705 pass (`stream/tdms.test.ts`
  4 tests). Harness `check-tdms.mjs` 7 checks PASS: 11 synthetic files exact against the generator; 16 files (11
  synthetic, the 4 public npTDMS test files now in the manifest, `py_data.tdms`), every channel exact against npTDMS,
  X and clock time too (npTDMS 1.14 reads no complex raw data: `complex.tdms` against the generator only); 886
  hostile, cut and flipped files stop with a reason or read; 80 MB in 250 segments in about 60 ms in Node.
- ui `formats`/`formatsnb`: `clock.tdms` opens with Ch1, Ch2 in V, clock time on X, its properties in the info
  dialog. The "recognised, not read" card is now shown with a Parquet file.
  A first ui run waited for "two traces" and read the page's demo traces: the check now waits for the file's own.
  The worktree had no `public/h5wasm` (postinstall had not run there), so N1c-1's HDF5 areas failed with a 404
  until it was linked to the main checkout's folder, as `public/qr` and the others are.
- Harness `npm run check`: 276 PASS, 0 FAIL (268 before: + 7 TDMS checks, + public files detected as tdms).
- Full `npm run ui`: 572 PASS, 0 FAIL (formats and formatsnb each add the TDMS area).

