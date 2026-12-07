# Plotter: module map (file formats, N1b–N1d)

Recognition by content and the readers of the scope and data formats of N1 (plan in [milestones-2.md](milestones-2.md),
research in [notes-N1a.md](notes-N1a.md), steps in [notes-N1b.md](notes-N1b.md)). Linked from [modules.md](modules.md).

## lib/waveforms/

- [detect.ts](../../lib/waveforms/detect.ts) (20.0 kB, N1b-1): `detectFormat(head, tail, size, name)` (the table of
  notes-N1a §1 in order: HDF5 at 0/512/1024/2048 and MATLAB v7.3 (`MATLAB … MAT-file` text with HDF5 after it),
  Parquet (`PAR1` at both ends, footer length inside the file; a `PARE` footer refused), TDMS (`TDSm`, version 4712/4713,
  the version in the byte order the ToC gives; `TDSh` refused naming the `.tdms`), MATLAB v5 (version and `IM`/`MI`), `AGnn`/`RGnn` `.bin`
  (waveform count and header size; Keysight's file size must equal the file's, Rigol's is not kept; `03` = 64-bit sizes,
  family `rigol-dho`), Tektronix `.wfm` (`0F0F`/`F0F0` + `:WFM#00n`), LeCroy (`WAVEDESC` at 0 or after `#9nnnnnnnnn`,
  `LECROY_n_n`, COMM_ORDER), Tektronix `.isf` (fields up to a `#` block whose count matches the size, `BYT_OR`), Rigol
  `.wfm` (DS1000Z structure size and model, DS2000/4000/6000 and DS1000B model strings, DS1000E/C blank block and point
  count, DHO block length and zlib at 36; the last two weak), then WAV, NPY, NPZ (zip named `.npz`), SPICE raw (`Title:`
  in ASCII or UTF-16), binary (NUL or over 5 % control bytes in the first 4 KiB) → `unknown`, the R&S header, VCD, text).
  Returns `FormatMatch` (`format`, `family`, `byteOrder`, `offset`, `weak`, `reason`), `unknown`, `ambiguous` (two
  claims, or a weak magic in a file whose name says another format) or `refused` (`parquet-encrypted`, `tdms-index`).
  `detectSource` (reads 4 KiB + the last 8 bytes), `READABLE_FORMATS`, `READABLE_FAMILIES` and `isReadable` (`rigol-wfm`: every family since N1b-3b), `refusesRead`, `FORMAT_NAMES`, `rawGuess`,
  `RAW_SAMPLE_TYPES`, `FormatError` (`code: 'format'`, `params.problem`: `unsupported`, `unknown`, `ambiguous`,
  `parquet-encrypted`, `tdms-index`, `raw-options`, `raw-empty`, `damaged` (N1b-2, words `plotter.formats.damaged`); `fixes: 'raw-samples'`, `rawType`, `rawOrder`),
  `formatError`.
- [stream/raw.ts](../../lib/waveforms/stream/raw.ts) (6.9 kB, N1b-1): `streamRawSamples` ("Read as raw samples":
  int8…float64, either byte order, bytes skipped, interleaved channels, interval, `raw · scale + offsetValue`; options
  checked by `rawOptionsProblem`, channels/rows/bytes caps before allocating, `ColumnSink` exact and lazy, one tight
  DataView loop per type, a partial last frame left out with a warning; format `raw-samples`), `rawFrames`,
  `RAW_SAMPLE_BYTES`, `RawSampleOptions`.
- [sourceInfo.ts](../../lib/waveforms/sourceInfo.ts) (O1c): `SourceInfo` (reader, instrument, header fields, byte order, data format) that readers put on `WaveformDataset.sourceInfo` and `PlotSource` carries; `SOURCE_LIMITS`, `sourceField`, `sourceInfo` (cut and capped), `cleanText`. Filled by `rtbSourceInfo` (rsRtb.ts), `binSourceInfo` (keysightBin.ts), `tekWfmSourceInfo`/`isfSourceInfo` (N1b-4), `lecroySourceInfo` (N1b-5), the delimited, WAV, npy and binary SPICE readers; `streamWaveform` names the reader of any other. Read back by `checkSource` in lib/plotter/validate.ts; tests in lib/plotter/sourceInfo.test.ts.
- [stream/keysightBin.ts](../../lib/waveforms/stream/keysightBin.ts) (N1b-2): `readBinLayout` walks the file header, every waveform header (140 or 144 bytes, up to 4096) and data header (12, or 16 with 64-bit sizes) reading only headers, each size checked against the file (`FormatError` `damaged` with `detail`, and the raw-samples offer); RG01 file size ignored; the MSO5074's joined files (144-byte header, samples not ending the file) refused as RigolWFM refuses them. `streamKeysightBin`: the first waveform sets the axis (`t0 + i·dx`, Keysight `t0 = x_origin`, Rigol `−x_origin`), others on another axis or histograms left out with a warning; float32/float64/int16/uint8 buffers into `ColumnSink` (typed-array copies when aligned), peak detect as "max"/"min" traces, digital buffers (uint8, uint16, Rigol float32 logic) as one digital channel per bit (pods D(base+k), not confirmed; EXT only the bits used), segments named "seg n"; format `keysight-bin`.
- [stream/rigolWfm.ts](../../lib/waveforms/stream/rigolWfm.ts) (N1b-3a): `readRigolWfmLayout` reads only the header (512 bytes): DS1000Z (mask, depth, GHz, 28-byte channel heads, data after the horizontal block, lanes by stride) or DS2000 (per-channel offsets + zero point, interwoven CH1/CH2 blocks, legacy channel heads), every block checked against the file (`FormatError` `damaged`). `streamRigolWfm`: RigolWFM's MSO1000Z logic test (`looksLikeLogic`, `mirrored`) when at most one analog channel, then one pass over the interleaved block (DS1000Z) or the blocks in file order (DS2000), codes through a 256-entry float64 table per channel (RigolWFM's volts exactly) into `ColumnSink`; axis `offset − depth·dt/2 + i·dt`; logic lanes as D channels by `bitChannel`; `rigolSourceInfo` (Rigol, DS1000Z/MSO1000Z with model or DS2000/MSO2000 with serial, firmware, depth, rate, time scale and offset, per-channel scale, offset, probe, coupling); format `rigol-wfm`. `eachRange` and `bitChannel` are exported by keysightBin.ts for it. N1b-3b: the dispatcher sends `01 FF FF FF`, `A5 A5 38 00` (DS4/MSO4 → `x4000` reading 600 bytes, DS6/MSO6 → `x6000`, else DS2000), `A5 A5 A4 01` and `A5 A5 00 00`/`A1 A5 00 00` (DS1000C by RigolWFM's size test, else DS1000E/D) to their walkers and `02 00 00 00` to rigolDho.ts; the block path reads every family but DS1000Z (per-channel `mid` 127 or 125; B/C on RigolWFM's linspace axis, last point h + offset; DS1000D logic words as D channels by the header's mask, not confirmed).
- [stream/rigolWfmCommon.ts](../../lib/waveforms/stream/rigolWfmCommon.ts) (N1b-3b): byte helpers, `damaged`, `WfmLayout`/`WfmChannel`, `head`, `rigolSourceInfo` (family names per layout).
- [stream/rigolWfmOld.ts](../../lib/waveforms/stream/rigolWfmOld.ts) (N1b-3b): header walkers `e1000` (DS1000E/D: roll skip, CH2 on another axis left out, logic words), `c1000`, `b1000` (fixed slots, +1.12·v/div), `x4000` (/32, /25 for a third model character 2; header and mask), `x6000` (mask and offset ≠ 0, zero point), `isC1000BySize`; every block checked against the file.
- [stream/tekWfm.ts](../../lib/waveforms/stream/tekWfm.ts) (N1b-4): `readTekWfmLayout` reads the static file information and the waveform header (838 bytes for WFM#003, 822/820 for #002/#001), the FastFrame table before the curve buffer and the `tekmeta!` block after the checksum (`parseTekMeta`, capped), every offset and size checked against the file (`damaged`), XY, pixel maps, histograms, several curves and other set types refused as `not-read`. `streamTekWfm`: analog (`scale·raw + offset`, X `offset + i·scale`), FastFrame as one channel per frame (`<label> frame k`), digital (data type 6) as one 0/1 channel per bit named by `tekmeta!` `dN`, IQ (`IQ_*` keys) as I and Q on two steps per pair, min/max storage as two channels; `tekWfmSourceInfo` (family guessed by version, scales, charge points, trigger time, `tekmeta!` values); format `tek-wfm`, reader `tekWfm`.
- [stream/tekIsf.ts](../../lib/waveforms/stream/tekIsf.ts) (N1b-4): `isfBlockStart` (first `#` outside quotes), `isfFields` (`;`-split outside quotes, command paths removed), `readIsfLayout` (preamble ≤ 4 KiB, long and short names, BYT_NR 1/2/4 RI and RP, 4/8 FP, MSB/LSB, ENV pairs; block checked against the file, NR_PT mismatch read to the block with a warning), `streamTekIsf` (`YZERO + YMULT·(raw − YOFF)`, X `XZERO + XINCR·(i − PT_OFF)`, channel from `WFID`), `isfSourceInfo`; format `tek-isf`, reader `tekIsf`.
- [stream/tekCommon.ts](../../lib/waveforms/stream/tekCommon.ts) (N1b-4, shared with lecroyTrc.ts): `TekSampleType`, `decodeSamples` (typed views when aligned little-endian, else one DataView loop per type), `ScaledPut` (interleaved lanes), `fillAxis`, `axisName`, `tekDamaged`/`tekNotRead` (`FormatError` `damaged`/`not-read`, words `plotter.formats.not-read` EN and NB).
- [stream/lecroyTrc.ts](../../lib/waveforms/stream/lecroyTrc.ts) (N1b-5): `readLecroyLayout` reads `WAVEDESC` (at 0 or after `#9nnnnnnnnn`; LECROY_2_x 346 bytes, LECROY_1_0 320 bytes, other templates `not-read`), the byte order from `COMM_ORDER`, int8/int16 from `COMM_TYPE`, every block length (`USER_TEXT`, trigger times, RIS times, `WAVE_ARRAY_1`/`_2`) checked against the file and the segment count against the channel limit before anything is allocated (`damaged`); complex, histogram, graph/trend and filter-coefficient records `not-read`. `streamLecroyTrc`: `VERTICAL_GAIN·raw − VERTICAL_OFFSET` (1_0: `ACQ_VERT_OFFSET`), X `HORIZ_OFFSET + i·HORIZ_INTERVAL`, channel C1–C4 from `WAVE_SOURCE` (else the trace label), sequence segments as `<C> segment k`, extrema as `max`/`min`, peak detect array 1 only; `lecroyTimeOrigin` (a single record ≥ 0.1 s in seconds: `TRIGGER_TIME` as local clock time); `lecroySourceInfo` (vendor Teledyne LeCroy, model and family from `INSTRUMENT_NAME`, serial from `INSTRUMENT_NUMBER`, the header fields, segment trigger spread, user text); format `lecroy-trc`, reader `lecroyTrc`.
- [mat5.ts](../../lib/waveforms/mat5.ts) (N1b-6): `scanMat5` lists a MATLAB v5 file's parts (`Mat5Array`: path `v`/`s.f`/`s(2).f`/`c{3}`, class, dims, `DataRef` to the values left in the file or in an inflated element; texts decoded; sparse, objects, function handles, MCOS and containers past two levels as `skipped` with the reason); `miCOMPRESSED` inflated with fflate's `Unzlib` in 16 KiB pushes, the output bounded by the inner tag's size and `maxZipBytes` in all (limit `unpacked`), Adler-32 checked; every tag against its parent, dims against data bytes; `decodeMat`/`eachValues` (any stored type to float64, int64 as hi·2³²+lo); `matDamaged`/`matNotRead`.
- [stream/mat5.ts](../../lib/waveforms/stream/mat5.ts) (N1b-6, shared in N1c-1): `streamMat5` lists the parts; `mapMatParts<R>` maps any reader's parts (`MatParts`: arrays, skipped, header fields, path separator, `seriesOf` style `matlab`/`numpy`, a `MatValues<R>` reader, units, scalars and dimension-scale paths from HDF5 attributes) to a dataset (series, X, units and fields as notes-N1b.md N1b-6 and notes-N1c.md say); `mat5.ts`'s `Mat5Array<R>` is generic over where the values are.
- [h5runtime.ts](../../lib/waveforms/h5runtime.ts) (N1c-1): h5wasm loaded by URL from `/h5wasm/hdf5_hl.js` (ES module, wasm inlined) on first use (`h5Runtime`, cached, retried after a failure); `open` mounts a `ByteSource`'s `Blob` with `WORKERFS` in a worker, else copies the bytes into MEMFS (`H5_COPY_LIMIT` 1 GiB); the minimal h5wasm types it uses; `setH5Runtime` for Node. Sets `globalThis.__plotterH5Open` (`mounted`/`copied`) for the harness.
- [h5node.ts](../../lib/waveforms/h5node.ts) (N1c-1, tests and harness only): `nodeH5Runtime`, h5wasm's Node build reading a temporary copy of the bytes.
- [stream/parquet.ts](../../lib/waveforms/stream/parquet.ts) (N1c-3): `streamParquet`: the footer read from the end and parsed by hyparquet (`await import('hyparquet')`; `hyparquet-compressors` imported only for compressed chunks, each codec wrapped to cap a page's unpacked size by its chunk's); top-level columns classified (`classify`: analog, digital, time; lists, maps, structs, texts, binary, encrypted and LZO columns listed as not read); X the first timestamp/date column (stored integers, exact relative seconds, `timeOrigin` UTC or local), else `t`/`time`/`timestamp`, else the row number; one column chunk per row group at a time through an `AsyncBuffer` over the `ByteSource` into a `ColumnSink`; the `parquet-codec` refusal. Format and reader `parquet`.
- [stream/hdf5.ts](../../lib/waveforms/stream/hdf5.ts) (N1c-1): `streamHdf5(source, name, 'hdf5' | 'mat73')`: the `Walker` lists plain HDF5 datasets (numeric, h5py bool enum, complex compound; texts; attributes as units, time-axis scalars and `path@name` fields; dimension scales as X) or MATLAB v7.3 variables (`MATLAB_class`, structs, struct arrays and cells through references, char, logical, complex; sparse, objects, function handles listed), with caps checked before listing (element size, 64 MiB chunks, declared bytes against the file's size × `maxZipRatio`, filters h5wasm lacks, 10 000 objects, 8 group levels, two MATLAB container levels); `h5Values` reads 1 MiB hyperslabs of raw little-endian bytes through `Module.get_dataset_data` (status checked) and decodes them with `decodeMat`; then `mapMatParts`. Formats `hdf5`/`mat73`, readers `hdf5`/`mat73`.
- [tdms.ts](../../lib/waveforms/tdms.ts) (N1c-2): `scanTdms` reads every segment's lead-in and metadata through a 64 KiB window (not the raw data): objects (`/`, `/'g'`, `/'g'/'c'`; `splitPath`), merged properties (every TDMS type; 256 kept per object), raw data indexes (plain, "as before", none, DAQmx format-changing and digital line scalers with their raw buffers), incremental object lists, and per segment the `Block`s (rows of `width` bytes, each `Part` an object's value at a byte offset; one block's chunks joined into one run of rows) and the values per channel counted from the bytes there are (a cut or odd chunk left out with a warning). `channelScaling` follows NI's `NI_Scale[k]` chain (linear, polynomial, AdvancedAPI, DAQmx scaler roots; other types `unsupported`), from the channel, else its group, else the file. `tdmsDamaged`/`tdmsNotRead`, `tdmsEpoch`, `tdmsTimeText`.
- [stream/tdms.ts](../../lib/waveforms/stream/tdms.ts) (N1c-2): `streamTdms`: the channels sharing the most values (same length and `wf_increment`, with step-less ones of that length) form the dataset, the rest named as not read; X from `wf_start_offset + i·wf_increment` (clock time from `wf_start_time` for ≥ 0.1 s), else a time stamp channel, else a rising `t`/`time` channel, else the sample number; `SeqReader` reads the segments in order and `decodePart` decodes each part (typed views when aligned, DataView otherwise, bits of digital lines, time stamps relative to the first) with NI's scaling applied step by step; text and extra time stamp channels not read; fields `@name`, `group@name`, `label@name` (a channel's property equal to the first channel's listed once).
- [stream/rigolDho.ts](../../lib/waveforms/stream/rigolDho.ts) (N1b-3b): `readDhoLayout` (metadata blocks ≤ 16 MiB inflated with fflate `unzlibSync`, raw when they do not inflate; DHO800 type-5 or DHO1000 type-9 calibration; the zero run; the 40-byte data head; channels by Python's round-half-even; model search) and `streamRigolDho` (interleaved uint16, `fround(scale·code + offset)`, warning that the layout is RigolWFM's reverse engineering).
- [touchstone.ts](../../lib/waveforms/touchstone.ts) (N1d-5, moved out of loaders.ts, which re-exports it):
  `parseTouchstoneText` scans the text once into one growing Float64Array: version 1.x and 2.0 (`[Version]`,
  `[Number of Ports]`, `[Two-Port Data Order]` 12_21/21_12, `[Number of Frequencies]`, `[Matrix Format]`
  Full/Lower/Upper, per-port `[Reference]` also on the next lines, `[Mixed-Mode Order]` kept, the information block
  skipped, `[Network Data]`, `[Noise Data]`, `[End]`); the port count from the keyword, the `.s1p`–`.s99p` name, else
  the record length (a record starts at a line with an odd count); S/Y/Z/H/G with units (Ω, S; dimensionless entries
  and S as dB), version 1 Z/Y/H/G de-normalised by R, RI/MA/DB, Hz–GHz; a 2-port noise block (v1: the frequency stops
  increasing; v2: `[Noise Data]`) left out with a warning and a source field; caps: channels 2N² ≤ `maxChannels`,
  points ≤ `maxRows`, `checkValues`. `sourceInfo('touchstone')`: version, parameter, format, unit, ports, reference,
  order, matrix, comments, the instrument from an `*IDN?` comment (`Rohde-Schwarz,ZNB8-4Port,…`) or PicoVNA.
  `looksTouchstone(head, name)` (name, `[Version]`, or an option line of option words only), `TOUCHSTONE_NAME`.
- [znbCsv.ts](../../lib/waveforms/znbCsv.ts) (N1d-5): the R&S VNA ASCII export (notes-N1d §3.7, test T6):
  `isZnbCsv` (a `freq`/`power`/`time`/`trigger` header line ending in its separator with a `re`/`im`, `mag`/`ang` or
  `db`/`ang` pair), `parseZnbCsv` (separator `;` `,` tab or space, decimal comma, pairs as `<trace> [dB]`/`[deg]`, `Z…`
  in Ω and `Y…` in S, single formatted columns kept; format `csv`, reader `rsZnbCsv`, instrument Rohde & Schwarz ZNB).
  `parseWaveformText` and `streamWaveform` try Touchstone before JSON (`[Version]` starts with `[`) and the ZNB
  header before the delimited reader; both are read whole.
- [hmcLog.ts](../../lib/waveforms/hmcLog.ts) (N1d-4): the R&S HMC8012 and HMC8041/8042/8043 logging files (notes-N1d
  §3.5, §3.6, tests T4 and T5): `isHmcLog` (the title `Rohde&Schwarz HMC80xx -Log-File`, or `#Device;…HMC80xx` with a
  `#Format;LOG` line; no `FormatId`, the text path asks it as it asks `isZnbCsv`), `HmcReader` (one linear pass: header
  lines (`#Key;value`, `Key: value`, `#Key -----`, and the owner's quoted `"Key:"; value`, N1d-6; ≤ 1 MiB) up to the
  column line, then rows into `ColumnSink`; the separator `;`, tab or `,` from the column line, decimal comma or point
  per field, quoted names and title, any column not `Timestamp`/`Flag…` a value with its `[unit]` (`Ohm` → Ω), ragged
  lines skipped and counted, `#` lines after the header kept; N1d-6: a flagged row keeps its reading, each flag text
  (`Overrange`, `Clipped`, `clipped`; up to 7, the rest `Other flags`) a bit per row in a `Uint8Array` beside the sink
  and at the end a digital channel of its own (unit `bit`, 0/1 values and a `DigitalTrack`, `flagChannels`), only a
  value that is not a number a gap), `hmcTimeMs` (`hh:mm:ss:mmm`, a char-code fast path), X in seconds
  after the first row (a step back of more than 12 h adds a day), `timeOrigin` from `Date`/`#Date` and the first time
  (local, as X4), without a date seconds only, without a `Timestamp` column the logging interval; `streamHmcLog`
  (sliced, `streamWaveform` asks before the whole-text formats), `parseHmcLog` (whole text, `parseWaveformText`).
  `sourceInfo('rsHmcLog')`: layout, separator, decimal mark, columns, rows, functions (HMC8012), time origin,
  `Flagged rows` (`39 (Overrange 38, Clipped 1)`, also a warning), then every header field with its unit; instrument Rohde & Schwarz, model, serial (not `NO SERIAL NUMBER`),
  firmware from `#Version`. Header counts (`Actual Count`) are compared with the rows, never allocated from.
- [stream/tekIq.ts](../../lib/waveforms/stream/tekIq.ts) (N1d-2): `parseTiqHeader` (line 1's nine-digit offset ≤ 16 MiB, leaves of `DataDescription`/`DataSet`/`ProductSpecific` from at most the first MiB, any namespace prefix), `parseSiqHeader` (`RSASIQHT:<size>,<version>`, ≤ 1 MiB, `key:value` lines, padding skipped), `readTiqLayout`/`readSiqLayout`/`readSiqPairLayout`, every size checked before allocating (`damaged`), `streamIq` (I and Q, `ColumnSink` exact and lazy, one DataView loop per type, X = i / rate), `streamTiq`, `streamSiq`, `streamSiqPair`, `iqDataset` (format `tek-iq`, reader `tekIq`). Names: [tekIqNames.ts](../../lib/waveforms/tekIqNames.ts) (`siqPartner`, used by the page's pairing in `components/Plotter/rtbFiles.ts`). detect.ts: `tek-tiq` and `tek-siq` (family `siq` or `siqh`).
- [stream/index.ts](../../lib/waveforms/stream/index.ts): `streamWaveform` runs `options.raw` first, a companion SIQ or RTB
  pair next (N1d-2: a lone `.siqd` or `.siqh` throws `RtbFileError` `siq-missing-*`), then `detectSource`: refused, ambiguous, recognised-without-reader and unknown binary files (except RTB
  data names and `.raw/.npy/.npz/.wav`) throw `formatError`; WAV and NPY are read by content under any name.
  `ImportFixId` (stream/csv.ts) has `raw-samples`.
- The data core: `LoadInput.raw` (worker/load.ts), the `load` request's `raw` (protocol.ts), checked in
  `checkRequest.ts` (type, byte order, offset, channels 1–4096, interval > 0, finite scale and offset).

## The page

- [RawSamplesForm.tsx](../../components/Plotter/RawSamplesForm.tsx) (4.8 kB, N1b-1): the form in the import error card
  (`plotter-raw-form`; `plotter-raw-type`, `-order`, `-offset`, `-channels`, `-interval`, `-scale`, the frame count
  `plotter-raw-frames`, `plotter-raw-read`), first values from `params.rawType`/`rawOrder`; `FileLoader.readRaw`
  (fileLoad.ts) reads the file again with `raw` (kept for a re-read at another precision). `LoadPanel.tsx` shows
  `plotter.formats.<problem>` for a `format` failure (`data-problem` on `plotter-load-message`) and the form when
  `fixes` has `raw-samples`. Styles `.raw*` in `styles/PlotterLoad.module.css` (tokens only; the site's
  `components/UI/Fields.tsx` was not used: its CSS module is the site's card style, not the plotter's tokens).
- Words: [lib/ui/i18n/plotterFormats.ts](../../lib/ui/i18n/plotterFormats.ts) (`plotter.formats.*`, EN and NB),
  registered by `lib/ui/i18nRegister/plotterFormats.ts` when the form's module loads (the load panel's chunk).

## Tests and harness

- [touchstone.test.ts](../../lib/waveforms/touchstone.test.ts) (8 tests, N1d-5): 12_21 with reference, information
  block and `[End]`; Lower/Upper; noise blocks of both versions; Y/Z/H/G units and normalisation; port count from the
  rows, 10 ports, negative MA, the -360 dB floor; recognition; refusals; the ZNB CSV (manual example, decimal comma,
  power sweep, streamed).
- [hmcLog.test.ts](../../lib/waveforms/hmcLog.test.ts) (6 tests, N1d-4, N1d-6): recognition and near-misses, the time
  parser; the HMC8012 manual example (decimal comma, units, `clipped` as a digital channel, clock time); the owner's
  form (quoted header into the record, LF and CRLF, padded count, two midnights across a year, `Overrange`/`Clipped`
  channels, a non-number value a gap, streamed at 1–1 MiB chunks at f32, a count mismatch, 9 flag texts); an HMC8043 across midnight,
  streamed at 1–1 MiB chunks equal to the whole text, a Latin-1 `®`; tab, comma, typographic quotes, extra columns, no
  date, no timestamp; ragged lines, huge counts, refusals, a header past 1 MiB.
- [detect.test.ts](../../lib/waveforms/detect.test.ts) (7 tests): every row on synthetic headers with the endianness
  variants and the rejected near-misses, the formats read before, `formatError`, and `streamWaveform` refusing binary.
- [stream/keysightBin.test.ts](../../lib/waveforms/stream/keysightBin.test.ts) (3 tests): AG01/AG03/AG10/RG01/RG03 at random chunks and every precision; peak, pods, EXT, segments, codes, another axis and `loadDataset`; hostile sizes refused after reading only headers.
- [stream/rigolWfmOld.test.ts](../../lib/waveforms/stream/rigolWfmOld.test.ts) (5 tests, N1b-3b): DS1000E/D (roll, alternate CH2, logic, DS1000C by size), DS1000C/B (linspace, slots, coupling), DS4000/DS6000, DHO800/DHO1000 (zlib and plain blocks, rounded channel count, model), hostile headers of each family.
- [stream/rigolWfm.test.ts](../../lib/waveforms/stream/rigolWfm.test.ts) (4 tests): DS1000Z lanes at 1–4 channels, inverted, the SP3 offset, random chunks, f32; MSO1000Z logic lanes and mirrored lanes; DS2000 blocks, interwoven, legacy heads, zero point, the DS2A offset, a missing block, `loadDataset`; hostile sizes refused after ≤ 512 bytes.
- [stream/tekIq.test.ts](../../lib/waveforms/stream/tekIq.test.ts) (5 tests, N1d-2): TIQ Int32/Int16 × both orders and SIQ Int16/Int32/Single at 37-byte chunks, exact values, source record; the pair in both orders and either file alone; hostile sizes with the bytes read bounded; `loadDataset` uniform at f32.
- [stream/tekWfm.test.ts](../../lib/waveforms/stream/tekWfm.test.ts) (4 tests, N1b-4): WFM#003 both orders with charge points at 37-byte chunks and f32; FastFrame, digital lines from `tekmeta!`, IQ; hostile headers; `.isf` long/short names, RI/RP, ENV, a quoted `#`, BYT_NR 3.
- [stream/lecroyTrc.test.ts](../../lib/waveforms/stream/lecroyTrc.test.ts) (4 tests, N1b-5): LECROY_2_3 both orders, int8/int16, `#9` prefix at 333-byte chunks and f32; the clock origin of a long single record only; sequence segments and extrema; complex, histogram, truncated, odd and hostile headers.
- [hdf5.test.ts](../../lib/waveforms/hdf5.test.ts) (4 tests, N1c-1): files written by h5wasm's Node build: groups, chunked gzip, 2-D both ways, units and X from datasets and attributes, `dt`/`t0`; a v7.3 layout behind the 512-byte block; truncation and a 2^33-value dataset refused.
- [stream/tdms.test.ts](../../lib/waveforms/stream/tdms.test.ts) (4 tests, N1c-2): contiguous segments with and without metadata at random chunks (X, clock time, units, text not read); big-endian interleaved data with "as before" indexes and an added shorter channel; DAQmx raw data through a linear scale and cut-off segments (whole rows, whole chunks); hostile metadata.
- [parquet.test.ts](../../lib/waveforms/parquet.test.ts) (4 tests, N1c-3): two small pyarrow files as base64 (zstd row groups with nulls, a local ms time): X and origin, nulls, digital, int64, not read; LZO per column and per file, a footer past the file, garbage, the row cap, a cancel.
- [stream/mat5.test.ts](../../lib/waveforms/stream/mat5.test.ts) (5 tests, N1b-6): every class both orders compressed and not at 333-byte chunks; structs, cells, complex, logical, matrices, `fs`; `[t y]` and rows at f32; not-read refusals; hostile sizes, bombs, checksum.
- [stream/raw.test.ts](../../lib/waveforms/stream/raw.test.ts) (4 tests): 8 types × 2 orders × (1 ch, 3 ch with a
  header) × f64/f32 with random chunks; partial frame; bad settings; caps on a 1 TiB source before any read; the
  request check.
- Harness: `fixtures/public-manifest.json`, `fixtures/public.mjs` (`npm run public`), `check-formats.mjs` and `check-tek.mjs` (in
  `npm run check`), `ui-formats.mjs` (areas `formats`, `formatsnb`); see modules-harness.md and modules-harness-ui.md.
- `ui-realfiles.mjs` (N1d-6): areas `realfiles` and `realfilesnb` (`UI_ONLY=realfiles,realfilesnb`), the owner's files
  by exact path (`MEAS` of `fixtures/make-rtb-excerpts.mjs`; SKIP each one missing): B0.CSV gives one dataset of every
  row, the traces DCV [V], Overrange and Clipped [bit], `xTimeOrigin` the header date and first row, and its info
  dialog "Rohde & Schwarz HMC8012", reader `rsHmcLog`, the rows and the header fields (Date, Start/Stop Time, ADC
  Rate, AC Filter, Input Imp., Mode, Logging Interval in s, Actual Count, Flagged rows) equal to a plain split of the
  file; WFMSS01_VIS.CSV gives one dataset of 125 000 rows, traces C3 and C4 [V], and Send to FFT › Advanced ›
  Differential pair (all samples) opens a new FFT page with Diff (C3 − C4), the CM monitor, 125 000 samples and
  "Differential pair: C3 − C4". `realfilesnb`: the dialog's and the send dialog's words and the FFT note in Norwegian.
