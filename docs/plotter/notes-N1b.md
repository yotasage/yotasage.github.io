# N1b: scope binaries and MATLAB v5 (steps)

Plan: [milestones-2.md](milestones-2.md) N1b; research and the split into steps: [notes-N1a.md](notes-N1a.md) §1, §5,
§6; module map: [modules-formats.md](modules-formats.md).

## N1b-1: recognition by content and the raw-samples fallback (2026-12-07)

Run: Claude Code, Opus 5.5, on the workstation, in the worktree `.claude/worktrees/n1b1` (branch `wt-n1b1` from
`plotter`), browser checks in Edge headless.

**Done.**

- `lib/waveforms/detect.ts`: `detectFormat(head, tail, size, name)` follows the table of notes-N1a §1 in order and
  reads at most the first 4 KiB and the last 8 bytes. Every header is checked for its own consistency before it is
  claimed (rows and checks in modules-formats.md). What the public files showed beyond notes-N1a: the RG01 `.bin` of
  the MSO5000 does not keep the file size in its header (so only Keysight's `AG` is held to it); `RG03` (DHO `.bin`) uses
  64-bit sizes like `AG03`; scipy's v7.3 file says "MATLAB 7.0 MAT-file" (so v7.3 is "MATLAB text, HDF5 at 512", not the
  literal `7.3`); DS1042C writes `A5 A5 00 00` (the DS1000E magic), DS1202CA `A1 A5 00 00`; the DS1000Z model string is
  at 8 (after a u16 and structure size 0x38), the others' at 4; LeCroy files from RigolWFM all carry the `#9` prefix and
  their counts do not match the (truncated) files, so the count is not checked; every DHO `.wfm` has a block length at 8
  and a zlib stream at 36, which is the check for its weak magic `02 00 00 00`.
- A weak magic (DS1000E/C, DHO) in a file whose name says another format is `ambiguous` (a MATLAB v4 sparse matrix
  also starts `02 00 00 00`); a binary file that no test claims is `unknown`; `PARE` and `TDSh` are refused with their
  own words (the TDMS index names the `.tdms` it belongs to).
- `streamWaveform` detects before the choice by name: a recognised format without a reader, an ambiguous file and an
  unknown binary file stop with `FormatError` (`code: 'format'`), so a binary file never reaches the CSV reader, and a
  Keysight `.bin` is no longer taken for a lone R&S data file. RTB data files (bare samples) keep their own message;
  `.raw/.npy/.npz/.wav` names keep their readers; WAV and NPY are also read by content under any name.
- "Read as raw samples": `stream/raw.ts` (eight sample types, both byte orders, bytes skipped, interleaved channels,
  interval, scale and a value offset; caps before allocating; `ColumnSink` at the chosen precision; one loop per type)
  and the card's form (`RawSamplesForm.tsx`, six fields, first guess from the detection: float32 for `.bin`, uint8 for
  Rigol, int16 for Tektronix/LeCroy, float64 for MATLAB/HDF5/TDMS/Parquet, else by the size), never chosen silently.
  The settings travel as the `load` request's `raw` (checked in `checkRequest.ts`) and are kept for a re-read at
  another precision. Words `plotter.formats.*` in `lib/ui/i18n/plotterFormats.ts`, EN and NB.

**Numbers.** Unit tests: `detect.test.ts` 7, `stream/raw.test.ts` 4 (`npm test` 488 in all). Harness `npm run check`:
"Formats (N1b-1)" 23 checks (10 over the public set, 13 over the generated and real fixtures: the MATLAB, HDF5,
Parquet and TDMS fixtures recognised, every readable one still reaching its reader). UI: areas `formats` (3 checks)
and `formatsnb` (1). Raw reading takes about 2.6 ns per sample in Node (20M float32 samples stored at 32-bit in 53 ms, no slice pauses).

**Downloaded set.** 46 files, 3.7 MB, all four sources with pinned commits (test-files.md "Public test files"):
RigolWFM (bin 9, wfm-tek 6, wfm 15, trc 5, rs 1), scipy (4 `.mat`), apache/parquet-testing (4), h5py (2). No SKIP on
2026-12-07.

**For N1b-2 onward.**

- A reader is plugged in by adding its format to `READABLE_FORMATS` (detect.ts) and a branch in `streamWaveform` on
  `det.format` (the detection gives `family`, `byteOrder` and `offset`); the harness check then still expects the same
  format, and `check-formats.mjs`'s "own fixtures" list needs no change.
- N1b-2 (Keysight/Rigol `.bin`): the public set has AG10 (1 and 2 waveforms), RG01 (MSO5000, MSO5074 with header size
  144) and RG03 (DHO, a different layout per notes-N1a; decide whether to read it or keep it recognised only). The
  RG01 file size field is not the file's size: read by the waveform and buffer headers only.
- N1b-3 (Rigol `.wfm`): families come from `detect.ts`; DS1042C is a DS1000E-family file, DS1202CA the `A1` magic.
- N1b-4 (Tektronix): every public `.wfm` is v3 little-endian; v1/v2 and big-endian need synthetic files. `.isf` has no
  public sample: the detection's ISF test already builds one from the documented layout.
- N1b-5 (LeCroy): the RigolWFM files are truncated captures behind `#9`; read only what WAVEDESC says fits.
- The FFT tool's whole-file `parseWaveformFile` (loaders.ts) does not detect yet; the readers should be shared there.

## N1b-2: Keysight/Agilent and Rigol `.bin` (2026-12-07)

Run: Claude Code, Opus 5.5, worktree `.claude/worktrees/n1b2` (branch `wt-n1b2`).

**Done.** `lib/waveforms/stream/keysightBin.ts` reads `AG01`, `AG03`, `AG10`, `RG01` and `RG03` (the DHO `.bin` has the
same layout as `AG03`, against notes-N1a; DHO824-ch1 equals RigolWFM). Headers are walked first, reading only them,
and every size is checked against the file before allocating; Rigol's file size is ignored. Decisions, as the dataset
model has one X axis and no envelope type:

- The first waveform sets the axis; a waveform on another axis, histograms (types 4, 5) and time buffers (type 4) are
  left out with a warning. Rigol's time is `−x_origin + i·dx` (as RigolWFM; with the trigger centred this is what the
  screen shows), Keysight's `x_origin + i·dx`.
- Peak detect: two traces "CH1 max" and "CH1 min". Segments: "CH1 seg n".
- Digital: a logic waveform or `POD`/`LA`/`D` label gives 8 (16) digital channels D(base + k), bit k = LSB-first as
  RigolWFM's MSO5000 reader, marked not confirmed in a warning; another digital buffer (Keysight's `EXT` in agilent_2,
  bytes 0/1) gives only the bits it uses, one channel named by its label. Rigol's float32 logic (type 5) is clipped to
  0–255 as RigolWFM does.
- MSO5074 "joined" files (144-byte header, samples not ending the file; RigolWFM refuses them too) and buffers past the
  end are `FormatError` `damaged` (new words `plotter.formats.damaged`, EN and NB), with the raw-samples offer.

**Numbers.** Unit tests `keysightBin.test.ts` 3 (`npm test` 509). Harness "Keysight/Rigol .bin (N1b-2)": 10/10
synthetic files; public: 8 files, 10 analog channels and 45 953 points equal to RigolWFM 1.6.0 (values within one
float32 ulp, in fact exact; start and step within 1e-12), MSO5074-A/B refused by both. RigolWFM was already installed
(user site; `-I` leaves it out, so `ref-keysight-bin.py` adds `site.getusersitepackages()` itself). UI: area `formats` has 4 checks (agilent_3.bin opens with CH1, CH2 and 4 000 points; the "not read yet" card now uses a Tektronix `.wfm`), `formatsnb` 1. Harness `npm run check`: 225 checks, no FAIL.

**For N1b-3 onward.** RigolWFM drops Keysight digital buffers, so the pod bit order is still unconfirmed: a real
Keysight MSO capture with a pod (and its CSV) would settle it. `readBinLayout` is exported for the FFT tool's loader.

## N1b-3a: Rigol `.wfm` DS1000Z/MSO1000Z and DS2000/MSO2000 (2026-12-07)

Run: Claude Code, Opus 5.5, worktree `.claude/worktrees/n1b3` (branch `wt-n1b3`).

**Done.** `lib/waveforms/stream/rigolWfm.ts` reads DS1000Z (`01 FF FF FF`) and DS2000 (`A5 A5 38 00`, not DS4/DS6)
`.wfm`; `detect.ts` has `READABLE_FAMILIES` (`rigol-wfm`: `ds1000z`, `ds2000`) and `isReadable`, so DS1000E/D, DS1000B/C,
DS4000 (its layout differs: `rigol_4000_wfm.py`), DS6000 and DHO stay "recognised, not read". Formulas of notes-N1a §2.4,
**confirmed against RigolWFM 1.6.0** (`channel.py`, `rigol_1000z_wfm.py`, `rigol_2000_wfm.py`):

- DS1000Z: codes interleaved, stride = enabled count (3 → 4), lanes CH4 CH3 CH2 CH1 at stride 4, at stride 2 the first
  enabled channel (by the channel heads' own flag) on the odd bytes; points = depth / stride.
  volts = (−v/20)·(127 − code) − (shift − v), v = ±scale (− inverted); firmware 00.04.04.SP3 with two channels uses
  shift − (shift < 0 ? v/5 : 0). Time = ps_offset·1e-12 − points·dt/2 + i·dt, dt = 1/(GHz·1e9).
- DS2000: the string at 4 is the serial (`DS2A152801714`), not the model; the family is shown as "DS2000/MSO2000".
  One block per channel at offset + zero point (`wfm_len` codes); interwoven: CH1's and CH2's blocks of `wfm_len/2`
  are the even and odd samples of every enabled channel. Channel heads with first byte 1 (older files) swap the
  inverted and unit bytes. volts = −(v/25)·(127 − code) − offset; time = (1e-12·ps_offset, but 0 for DS2A firmware
  00.03.00.01.03) + zpt·dt − storage_depth·dt/2 + i·dt, dt = 1/rate (float32).
- MSO1000Z logic: RigolWFM's heuristic only (at most one analog channel and the other byte lanes holding 0 and single
  bits, ≤ 8 values): D7–D0 and D15–D8 lanes, one lane when they mirror, analog on lane 1 of 4. **No public file has
  logic**; a warning says it is not confirmed. Unit tests cover it on synthetic data.

**Reference comparison.** `check-rigolwfm.mjs`: 6 public files (DS1054Z-A, DS1054Z-ch1SquareCH2Uart, DZ1104Z-A,
DS2000-A, DS2072A-5, DS2072A-8), 15 channels, 1 576 136 points: volts exact (0 ulp), start and step exact; the 9 other
Rigol `.wfm` stay `unsupported`; 6 hostile headers refused as `damaged`. RigolWFM is run by `ref-keysight-bin.py`
(it dumps any file) with `-E -P`. Unit tests `rigolWfm.test.ts` 4 (`npm test` 537). UI: area `formats` opens
DS1054Z-A.wfm (CH1–CH4, 278 points) and its info dialog shows "Rigol DS1000Z series DS1054Z, firmware 00.04.04.SP4".
`ui.mjs` lacked the import of `ui-bode.mjs` after the O1c merge (every `npm run ui` stopped); added.

**For N1b-3b.** DS1000E/D (`rigol_1000e_wfm.py`, midpoint 125 for C/D, probe divided out), DS1000B (offset + 1.12·v/div),
DS1000C, DS4000 (own header, `volt_signed/25` or `/32` by model), DS6000 (offset + zpt·dt as DS2000), DHO (zlib
blocks). Public files: DS1000E-A, DS1052E, DS1102D-A, DS1042C-A, DS1202CA-A, DS1204B-A, DS4022-A, DHO1074, DHO824-ch1.
Add the family to `READABLE_FAMILIES`; `check-rigolwfm.mjs`'s `READ` set then compares it.

## N1b-3b: the other Rigol `.wfm` families (2026-12-07)

Run: Claude Code, Opus 5.5, worktree `.claude/worktrees/n1b3b` (branch `wt-n1b3b`).

**Done.** Every Rigol `.wfm` family is read (`READABLE_FAMILIES` lists them all): `rigolWfmOld.ts` walks the DS1000E/D,
DS1000C, DS1000B, DS4000 and DS6000 headers into the `WfmLayout` that `streamRigolWfm` reads (one uint8 block per
channel), `rigolDho.ts` reads DHO800/DHO1000, `rigolWfmCommon.ts` holds what they share. Formulas are RigolWFM 1.6.0's
(auto detection), **confirmed on 12 public files**:

- DS1000E/D (data at 276): scale = (1e-6·scale_measured·probe)/25, never signed; offset = shift·scale; midpoint 125;
  time = offset − depth·dt/2 + i·dt; roll stop: depth − (roll + 2) codes and as many pad bytes after each block. RigolWFM
  reads D files as E (its `ds1000d` with the probe divided out is never reached in auto mode). Alternate trigger:
  CH2 with another offset or depth is left out with a warning (one axis per dataset). DS1000D logic: `depth` 16-bit words
  after the blocks, the bits of the header's mask as D0–D15; RigolWFM does not read them, **no public file has them**
  (marked not confirmed).
- DS1000C (`A1`, or `A5` with size 256/272 + channels·points: DS1042C-A is one): ±scale/25 signed, midpoint 125, data
  at 256 (+16 when the first byte is A5). DS1000B: four fixed slots at 420 + k·points, offset + 1.12·v/div,
  midpoint 127. Both on RigolWFM's `linspace(−h, h, n) + offset` axis, so the step is n·dt/(n − 1), not dt.
- DS4000: header to 584 bytes (the reader reads 600): −(±v/32) (v/25 only for a third model character 2), the
  channel's head and mask bit both needed; time from the actual offset at 568. DS6000: DS2000's header, present when the
  mask bit is set and the offset is not 0, −(±v/25), offset + zero point·dt − storage·dt/2. **No public DS6000 file**
  (RigolWFM has none): read by RigolWFM's layout, unit tests only.
- DHO: blocks (12-byte head, zlib content or raw when it does not inflate, fflate `unzlibSync`) to an empty block, zeros,
  a 40-byte data head; channels = round-half-even(total / points); volts = float32(scale·code + offset); channels named
  CH1… by position (RigolWFM's choice; a capture of CH1 and CH3 shows CH1, CH2); a warning says so.

**Reference comparison.** `check-rigolwfm.mjs` now covers all 18 public `.wfm` (the manifest gained DS1102E-E,
DS4024-A, DHO824-ch1234): 44 channels, 4 744 824 points, volts 0 ulp, start, step and last point exact (N1b-3b's
share: 12 files, 29 channels, 3 168 688 points); 17 hostile headers refused. Unit tests `rigolWfmOld.test.ts` 5
(`npm test` 542). UI: area `formats` opens DS1000E-A.wfm (CH1, CH2, 8192 points, "Rigol DS1000E/D series") and
DHO824-ch1.wfm (CH1, 10 000 points, "Rigol DHO800 series").

## N1b-4: Tektronix `.wfm` and `.isf` (2026-12-07)

Run: Claude Code, Opus 5.5, worktree `.claude/worktrees/n1b4` (branch `wt-n1b4`).

**Sources.** The layout of `.wfm` from RigolWFM 1.6.0's Kaitai files (`tektronix_wfm_00{1,2}_{le,be}_wfm.py`, made from
Tektronix's "Reference Waveform File Format" manual, BSD-3) and `tek.py`, read where pip installed it; the WFM#003
format codes from libtekwfm3's `wfm.h` (`https://github.com/nosoxon/libtekwfm3`, WTFPL, a transcription of the
manual; harness knowledge only). The manual PDF itself was not fetched. `.isf`: RigolWFM's `isf.py` and
`tektronix_internal_isf.ksy` (the programmer manuals' `WFMOutpre`/`CURVe`).

**Layout facts (answers notes-N1a §7's open question).** Static file information 78 bytes (byte order, `:WFM#00n`,
digits, bytes to EOF at 11, bytes per point at 15, curve offset at 16, label at 40, FastFrames − 1 at 72, header size
at 76); the waveform header at 78: reference data 88 bytes (WFM#001) or 90 (a summary-frame u16 from #002), two
explicit dimensions of 156 (160 in #003: the point density is f64), two implicit of 132 (136), two time bases (12),
the update spec (24) and the curve object (30: offsets at 10–29), so the header ends at 820, 822 or 838. FastFrame:
N−1 update specs then N−1 curve objects, ending at the curve offset; frames back to back, `end_of_curve_buffer`
bytes each (libtekwfm3 says `postcharge_stop`; equal in every file). Format codes 0–5 int16, int32, uint32, uint64,
float32, float64; WFM#003 adds 6 uint8 and 7 int8 (RigolWFM's Kaitai enum names them the other way, its `tek.py`
and the FastFrame sample agree with libtekwfm3); data type 6 = digital (#003). After the curve buffer an 8-byte
checksum, **the sum of every byte from offset 0** (not from the waveform header as libtekwfm3's comment says; all six
public files), and "bytes to EOF" counts to its end; newer scopes then write a `tekmeta!` block (count, key, tagged
value: 1 text, 2 i32, 3 f64, 4 u32) holding the digital line names (`d0`…) and IQ settings (`IQ_span`, …).

**Decisions.** FastFrame: one channel per frame (`CH1 frame k`) on the shared axis (each frame's time is from its own
trigger, as RigolWFM reads them; the trigger time and the last frame's offset go into the info dialog), because the
dataset has one X axis and frames overlaid is how a scope shows them; frames with another sample count are left out
with a warning; past 4096 frames the channel limit stops the file. Digital: one 0/1 channel per bit, named by
`tekmeta!` `dN` (`D0`… when empty), only the lines it lists. IQ (any `IQ_*` key): even samples I, odd Q, **the step is
two steps of the implicit dimension** (iq_waveform.wfm: 4e-7 s per value, `IQ_span` 1 MHz, so 1.25 MHz per pair and
the record centred on the trigger), where RigolWFM keeps one step per pair: values agree, the step is twice
RigolWFM's (a warning says so). Min/max storage (not IQ): two channels "min" and "max", first of each pair the
minimum (no sample file; a warning). `.isf`: `ENV` as min/max channels on two `XINCR`, RP unsigned and FP float
(RigolWFM reads both as signed integers), channel from `WFID` ("Ch2, …" → CH2). Refused with the new card
`not-read` ("… holds X, which the plotter cannot read yet", EN and NB): pixel maps, waveform databases, scalars,
histograms, row/column storage, several curves, XY (two explicit dimensions), other set types, `.isf` sizes other
than BYT_NR 1/2/4 (RI/RP) and 4/8 (FP), PT_FMT other than Y/ENV; `damaged` for every size, offset or count that does
not fit the file (I3). The FFT tool's `parseUploadedFile` now reads `.wfm`, `.isf` and the N1b-2/3 `.bin`/`.wfm` by
content through `streamWaveform` (loaded by `await import` only for such a file; time and analog columns), and its
file picker lists `.bin,.wfm,.isf`.

**Comparison.** RigolWFM 1.6.0 (already installed; `tm_data_types` is not installed, not used): the six public
`wfm-tek` files equal it (FF5MhzX100From5Series 100 frames × 2500, analog_waveform 50 000, data_test_waveform 1000,
golden_analog 6, iq_waveform I/Q × 3625, digital_waveform 8 lines × 2500): volts equal its float32 values after
rounding ours, digital lines exact, start and step within 1e-12 (IQ step × 2); decoded again in the harness from the
field order with a plain DataView, every value is exact in float64 and every checksum matches. The 44 synthetic
`.wfm` (WFM#001–#003 × both orders × every format, three FastFrame files) equal RigolWFM too (its #001 reader sees
frame 1 only), so the generator's layout and the Kaitai one agree; the 24 synthetic `.isf` are exact against the
manual's formula, and the 8 RI ones equal RigolWFM (not `isf-hash.isf`: RigolWFM ends the preamble at a quoted `#`).
Reading speed in Node: 20 M int16 samples (40 MB) in about 0.14 s for either format (B-OPEN-RAW: 2 s for 50 MB).

**Numbers.** Unit tests `tekWfm.test.ts` 4 (`npm test` 657). Harness `npm run check`: 244 PASS (section "Tektronix
.wfm and .isf (N1b-4)" 11). UI: area `formats` opens analog_waveform.wfm (CH1, 50 000 points) and a synthetic
`scope_ch2.isf` (CH2, 2500 points), both info dialogs naming Tektronix (full `npm run ui`: 526 PASS, 0 FAIL); the
"recognised, not read" card now uses a
synthetic LeCroy `.trc` (N1b-5 must move it again).

**For N1b-5.** `tekCommon.ts`'s `decodeSamples`/`ScaledPut` suit LeCroy's int8/int16 samples. When `.trc` is read,
the `formats:recognised` ui check and `detect.test.ts`'s "recognised, not read" case need another unread format
(MATLAB v5 until N1b-6). No public `.isf` or WFM#001/#002 or big-endian `.wfm` exists: those are covered by the
synthetic files only.

## N1b-5: LeCroy `.trc` (2026-12-07)

Run: Claude Code, Opus 5.5, worktree `.claude/worktrees/n1b5` (branch `wt-n1b5`).

**Sources.** LECROY_2_3: RigolWFM 1.6.0's Kaitai files (`lecroy_2_3_{le,be}_trc.py`, BSD-3, read where pip installed
it) and `lecroy.py`. LECROY_1_0: the template text LeCroy's 7200 sends (`template.txt` in jonathanschilling/LeCroy7200A,
fetched once for these notes) and that repository's `LeCroyTrace.py`. LeCroy's remote-control manual was not fetched.

**Layout facts.** `WAVEDESC` at 0, or at 11 after `#9` and nine digits (the digits count the bytes after the prefix:
346 + the arrays in lecroy_2–4). Every header number in the order of `COMM_ORDER` (u16 at 34: 0 BE, 1 LE); `COMM_TYPE`
(32) 0 int8, 1 int16. Blocks after the descriptor in this order: `USER_TEXT`, the trigger-time array (16 bytes per
segment: f64 seconds from the first trigger, f64 offset from that trigger to the segment's first sample), the RIS
time array (2_x only), `WAVE_ARRAY_1`, `WAVE_ARRAY_2`. 2_3 offsets: lengths 36–64, `INSTRUMENT_NAME` 76,
`INSTRUMENT_NUMBER` 92, `TRACE_LABEL` 96, `WAVE_ARRAY_COUNT` 116, `SUBARRAY_COUNT` 144, gain/offset f32 156/160,
`HORIZ_INTERVAL` f32 176, `HORIZ_OFFSET` f64 180, units 196/244, `TRIGGER_TIME` 296 (f64 seconds, u8 minutes, hours,
day, month, i16 year), `RECORD_TYPE` 316, `ACQ_VERT_OFFSET` 340, `WAVE_SOURCE` 344 (0-based). 1_0 (320 bytes):
lengths 36–52 (no RIS), name 56, count 92, gain 120, interval 134, offset f64 138, `TRIGGER_TIME` 250, record type
270, `ACQ_VERT_OFFSET` 290, `WAVE_SOURCE` 296 (1-based). No firmware anywhere in the header.

**Decisions.**
- *Y offset of 1_0:* the template's comment says `VERTICAL_GAIN·data − VERTICAL_OFFSET`, but both public readers
  (LeCroyTrace.py, written with a 7200A, and RigolWFM after it) subtract `ACQ_VERT_OFFSET`; ours follows them, with a
  warning naming both values when they differ (trace1.000: 2.5 against 0.125). In every 2_3 file the two are equal.
- *Sequence:* one channel per segment (`C2 segment k`) on the shared axis from `HORIZ_OFFSET`, as N1b-4's FastFrame:
  the dataset has one X axis, segments overlaid are how the scope shows them, and placing them at their trigger times
  would make one sparse axis of mostly gaps. The per-segment offsets differ by under a sample (lecroy_3: 20 segments);
  the last segment's trigger time after the first and the offset range go into the info dialog. Past 4096 segments the
  channel limit stops the file (before the trigger times are read).
- *Clock origin:* `TRIGGER_TIME` is the scope's own clock (no zone), so it is read as local time as the HMC logs are.
  It becomes `timeOrigin` (X = 0 is the trigger) only for a single record in seconds of at least 0.1 s, because O4a's
  clock axis shows milliseconds: a µs capture on a clock axis would show one time on every tick, and the scope clock
  cannot align two short captures anyway. Every file shows it in the info dialog as "Trigger time (scope clock)".
  None of the public files is long enough (lecroy_2: 10 ms).
- *Records:* single sweep, interleaved and centered RIS (read as uniform, the RIS array skipped), extrema
  (`WAVE_ARRAY_1` as `max`, `_2` as `min`, from the template's "roof"/"floor"; no sample, a warning says so), peak
  detect (array 1 only; its min/max pairs at another step are left out with a warning). Refused (`not-read`): complex
  (real and imaginary arrays), histogram, graph/trend, filter coefficients, the obsolete sequence type, templates other
  than LECROY_1_0 and LECROY_2_x. Another record with a second array of the same size reads as `array 1`/`array 2`.
- *Names:* C1–C4 from `WAVE_SOURCE` (LeCroy's own names; RigolWFM says CH2), else the trace label (math traces),
  else `Trace`. Instrument: vendor Teledyne LeCroy, model = `INSTRUMENT_NAME` without `LECROY`, family by prefix (WR
  WaveRunner, WP WavePro, WS WaveSurfer, HDO, …), serial = `INSTRUMENT_NUMBER` when not 0.
- *Truncated files* (lecroy_1.trc: a 357-byte header announcing 800 800 data bytes) are `damaged`, as RigolWFM refuses
  them; `WAVE_ARRAY_COUNT` below what the array holds reads that many with a warning.
- The plotter's file pickers also list `.wfm`, `.isf` (missed in N1b-4) and `.trc`; the FFT tool's lists `.trc`.

**Comparison.** RigolWFM 1.6.0 on the 5 public files: lecroy_2 (WavePro 254HD-MS, 100 002 int16), lecroy_3 (WaveRunner
64Xi-A, 20 segments × 502, against RigolWFM's one run of 10 040), lecroy_4 (502) and trace1.000 (LECROY_1_0, 7200,
5002) equal its float32 volts after rounding ours, start and step within 1e-12; lecroy_1 refused by both. Decoded again
in the harness from the template's offsets with a plain DataView: blocks add up to the file and the `#9` count, values
and axes exact in float64. 13 synthetic files (both templates, orders and sample sizes, prefix, sequence, extrema, a
math trace, a frequency axis) exact against the generator and equal to RigolWFM. Reading speed in Node: 20 M int16
samples (40 MB) in about 80 ms.

**Numbers.** Unit tests `lecroyTrc.test.ts` 4 (`npm test` 668). Harness `npm run check`: 252 PASS (section "LeCroy
.trc (N1b-5)" 8). UI: areas `formats` and `formatsnb` open lecroy_2.trc (C2, 100 002 points, "Teledyne LeCroy WavePro
series WP254HD-MS"); the "recognised, not read" card now uses a synthetic MATLAB v5 `.mat` (float64 guessed; N1b-6
must move it again, e.g. to an HDF5 or TDMS header until N1c). Full `npm run ui`: 542 PASS, 0 FAIL.

**For N1b-6.** `detect.test.ts`'s and `ui-formats.mjs`'s "recognised, not read" cases use a MATLAB v5 header: move
them to a format N1c reads later (HDF5, TDMS or Parquet).

## N1b-6: MATLAB v5 `.mat` (2026-12-07)

Run: Claude Code, Opus 5.5, worktree `.claude/worktrees/n1b6` (branch `wt-n1b6`).

**Sources.** MathWorks' "MAT-File Format" PDF was not fetched (N1a had a 403); the layout is notes-N1a.md §3.1, checked
by reading 75 files exactly as scipy 1.17.1's `loadmat` (BSD-3, installed, harness only) does, two of them made by
MATLAB R2023a (`matlab_v6.mat`, `matlab_v7.mat`).

**Layout facts.** Header: 116 bytes of text, 8 of subsystem offset, u16 version `0x0100` and `IM`/`MI` (both in the
file's order). Elements: tag u32 type + u32 bytes, data padded to 8; a "small element" has the byte count (1–4) in
the upper 16 bits of the first word and the data in the second. `miCOMPRESSED` (15) is a zlib stream (2-byte header,
deflate, big-endian Adler-32) holding one element and is **not** padded. `miMATRIX`: flags (class in the low byte,
0x800 complex, 0x200 logical), dims (int32; MATLAB and scipy also accept uint32), name (int8 or UTF-8), then per
class: numeric real and imaginary parts in any stored type (a double array of small integers is often uint8); char as
UTF-16 code units (or UTF-8, bytes); struct: field-name length (int32 small element), names (padded to that length,
NUL-filled), then one miMATRIX per field per element, column-major; cell: one miMATRIX per element, empty cells are
zero-byte miMATRIX elements. Sparse (5) adds `ir`/`jc` parts and nzmax in the flags' second word. A top-level array
with an empty name is subsystem data (function workspaces, MCOS objects): not a variable.

**Variables to channels** (also in the header comment of `stream/mat5.ts`):
- A vector is one series named by its path: `v`, `s.ch1`, `s(2).ch1` (struct arrays), `c{3}` (cells, 1-based linear).
  An R×C matrix gives its columns `M(:,k)` when R ≥ C, else its rows `M(k,:)` (samples run along the longer side).
  More than two non-singleton dimensions: not read. Containers are entered two levels deep (`sim.signals.values`, the
  Simulink "structure with time"); deeper ones are listed as not read.
- *Complex:* `real(z)` and `imag(z)`, not magnitude and phase: they keep the stored values exactly (integers too),
  both are linear so averaging and FFT behave, the names are MATLAB's own functions, and the plotter's formulas give
  `abs`/`angle` when wanted; magnitude/phase would lose the sign of a real part and wrap phase.
- *Logical:* a digital channel (transitions over X).
- *X:* a real vector named `t`/`time` (any case, also a struct field), else `x`, finite and never decreasing (a `t`
  that is not becomes a channel with a warning); else column 1 of a two-column `[t y]` matrix when it rises strictly;
  else the index, in seconds when a scalar `fs`/`Fs`/`sampleRate`/`srate` or `dt`/`Ts` exists (`t0` as the start).
  Channels are the series as long as X; without a time vector the length with the most samples in all (length ×
  series) wins. Other lengths are left out with a warning naming them (the dataset has one X).
- *Units:* a text `<name>_unit(s)`/`<name>Unit(s)`; a struct's text field `unit`/`units` for its other fields; a struct
  `Units` of texts beside the data (`Summary.Units.Depth` for `Summary.Depth`, as in scipy's nasty_duplicate_fieldnames.mat).
- *Fields of the info dialog:* the header text, "Saved as" (-v6 or -v7), every scalar (complex as `a + bi`) and text by
  path, and "Not read" with each part and why. Repeated field names get scipy's prefix (`_1_Station_Q`).

**Decisions.**
- Uncompressed values stay in the file and are read in 64 KiB pieces when a channel is filled; a compressed element
  is inflated once. Inflation is bounded twice: by the inner tag's declared size (output past it is `damaged`) and by
  `maxZipBytes` (2 GiB) for the file (new limit code `unpacked`, EN/NB); the inflater is fed 16 KiB at a time, so one
  push makes at most about 17 MB. The Adler-32 is checked (fflate's stream does not; scipy does by default).
- int64/uint64 become `hi·2³² + lo` in float64 (one rounding, equal to scipy's `astype(float64)`).
- A file with nothing to plot (only scalars and text, or only sparse/objects/function handles/3-D) is `not-read`
  naming what it holds; v7.3 (HDF5) gets the card "saved with -v7.3 … read when HDF5 support arrives" (`mat73`, N1c).
- The "recognised, not read" checks (`detect.test.ts`, `ui-formats.mjs`) now use an NI TDMS lead-in, until N1c.
- The FFT tool opens `.mat` through `parseScopeFile` (its picker lists `.mat`), as do the plotter's pickers.

**Comparison.** scipy 1.17.1 on 75 files: 24 synthetic (6 sets × both orders × compressed or not), 49 of scipy's own
test files (47 added to the public manifest, pinned at 7e70654) and MATLAB's two: 44 read alike (every channel's
values exact in float64, every series of X's length present), 26 hold nothing to plot for both, 5 refused by both
(corrupt zlib data and checksum, malformed1, bad_miuint32's negative dimension; bad_miutf8_array_name, whose
non-ASCII name scipy refuses and ours reads, holds only a scalar, so ours refuses it as `not-read`). Generator expectations exact in all
24 synthetic files and at float32. Reading speed in Node: 10 M doubles (80 MB, not compressed) in about 45 ms.

**Numbers.** Unit tests `mat5.test.ts` 5 (`npm test` 680). Harness `npm run check`: 259 PASS (section "MATLAB .mat v5
(N1b-6)" 7). UI: areas `formats` and `formatsnb` open bench.mat (scope.ch1, scope.ch2, 5000 points; gain and operator
in the info dialog). Full `npm run ui`: 554 PASS, 0 FAIL.
