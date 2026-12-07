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
