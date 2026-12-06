# Plotter: notes of step N1r

Run by Claude (Claude Code, Opus 5.5) on the workstation (Windows 11, Node 26 locally; CI Node 22), branch `plotter`,
2026-12-06. N1r-a is the engine part, N1r-b the page part (both done).

## N1r-a: Rohde & Schwarz RTB2000 files in the data core

### What was confirmed, and what not

From the owner's RTB2004 files (firmware 02.202), checked on every file named in test-files.md:

- The header (`.BXM`/`.FXM`, 674–686 bytes, CRLF) is exactly `<?xml version="1.0" standalone="no"?>`, a blank line,
  `<Database FWVersion SaveItemType="Data">`, one `<Group Name="ReferenceCurveAttributes" NofSubGroups NofProperties>`
  and ten `<Prop Name Value [Unit]/>`: `Source`, `XStart`, `XStop`, `BaseYStart`, `BaseYStop`, `RecordLength`,
  `InterleavedTraceCount`, `MultiChannelExport`, `DataFormat`, `MSBFirst`.
- The data file is the bare samples, `RecordLength × 2` (UINT16) or `× 4` (REAL32) bytes, little-endian with
  `MSBFirst="0"`. Time: `XStart + i·(XStop − XStart)/(RecordLength − 1)`: WFMSS02 against its CSV within 1.06e-22 s.
- **UINT16 to volts is settled by the header itself**: `BaseYStop − BaseYStart` is `10 V × 65535/65536` (9.999847 V),
  so `BaseYStart + code·(BaseYStop − BaseYStart)/65535` and `BaseYStart + code·10 V/65536` are the same scale;
  BaseYStart is the value of code 0 and BaseYStop that of code 65535. The reader uses the first form (it holds for
  any span). WFMSS02.BIN matches WFMSS02.CSV within 4.73e-6 V, which is never more than 2.2e-8 V past half the CSV's
  last printed digit: the remainder is the header's 7 printed digits (the scope computes with the exact values; code
  26176 is −1/1024 V, which the CSV prints as `-9.76562E-04`).

Not found in R&S's documentation (a cheap web lookup, 2026-12-06: the RTB2000 manual's PDFs could not be read by the
fetcher, and no page quotes the `.BXM` layout): other `DataFormat` values in a header (8-bit codes), the meaning of
`MSBFirst="1"`, and the layout when `InterleavedTraceCount` > 1 or several channels are exported. A third-party
reader (RigolWFM's R&S module, MIT) reads the RTO/RTP `.bin` + `.Wfm.bin` pairs, a different format. So the reader:
takes UINT16 and REAL32 in both byte orders (`MSBFirst` 0 or 1, as its name says; only 0 is seen in real files),
ignores `MultiChannelExport`, and **refuses** any other `DataFormat` and `InterleavedTraceCount` ≠ 1 with a `format`
error (never guessed). N1a/N1b confirm these from the manual (or files the owner saves with those settings).

### What changed

- `lib/waveforms/rsRtb.ts`: `isRtbHeader(head)` (the signature in the first 512 bytes: XML declaration, `<Database …
  SaveItemType="Data">`, `<Group Name="ReferenceCurveAttributes"`), `parseRtbHeader` (a strict reader of this fixed
  layout: only the declaration, comments and the three elements in order, entities `&amp; &lt; &gt; &quot; &apos;`,
  each number matched as a decimal and finite, `RecordLength` a whole number ≥ 2, `XStop > XStart`, at most 64
  properties, unknown properties ignored, header at most 64 KiB), `checkRtbData` (the data size must be exactly
  `RecordLength ×` the sample size, then the row and byte caps, before anything is allocated), `rtbScale`,
  `rtbDataset`, `parseRtbPair` (whole-file), the pairing helpers `pairRtbFiles`, `rtbDataNames`, `rtbHeaderName`,
  `isRtbDataName`, and `RtbFileError`.
- `lib/waveforms/stream/rsRtb.ts`: `streamRtbPair` (P4a machinery: `ColumnSink` exact and lazy, `eachUnit`, samples at
  the chosen precision, time as start + i·step; the pyramid builders are made in a slice of their own).
- `streamWaveform` takes `options.companion { name, source }`; an RTB header or a `.BIN`/`.FLT` is recognised before
  any other reader: a header without companion, or a data file without a header companion, is refused naming the
  other file. A lone `.BIN`/`.FLT` therefore never reaches another reader. `parseWaveformFile` and
  `parseWaveformText` (whole-file) refuse them the same way.
- `inferUnitFromName` reads oscilloscope headers `<name> in <unit>` (`in s` → Time in s, `C2 in V` → C2 in V), so the
  scope's CSV needs no reader of its own.
- `WaveformFormat` gains `'rs-rtb'` (the workspace validator's list too).
- `loadDataset` / the `load` request take `companion?: { name, data: ArrayBuffer | Blob }` (checked as the main file:
  bytes or a `Blob`, name a non-empty string ≤ the label cap); `source.bytes` counts both files.

### API for N1r-b (the page)

1. **Pairing.** For every batch of files (drop, Open, recent files), read the first `RTB_SNIFF_BYTES` (512) of each and
   call `pairRtbFiles([{ name, size, head }])`. It returns `pairs: { header, data }[]` (indices), `missingData:
   { header, need }[]`, `missingHeader: { data, need }[]` and `others` (read as before). Headers are found by content
   (any name), data files by `.bin`/`.flt` and the header's base name, case-insensitive (`.BXM`→`.BIN`,
   `.FXM`→`.FLT`, any other header name → either).
2. **Load a pair** with one `load` request: `name` = the header's name, `data` = the header `File`, `companion: { name:
   dataFile.name, data: dataFile }` (a `File` is fine; it is read in slices). One dataset, `source.format 'rs-rtb'`,
   channel named after `Source` (e.g. `C2`) with the `Unit` of BaseYStart, X `Time` in s, uniform axis. Re-reading at
   another precision needs both files again (`replaceId` with the same companion).
3. **Messages.** Errors arrive as `{ code: 'rsRtb', params: { problem, file, need?, detail?, expected?, found? } }`
   with an English `message`; word them as `plotter.rsRtb.<problem>` in EN and NB:
   - `missing-data`: "*file* is the header of a Rohde & Schwarz waveform; open it together with its data file *need*."
     (offer to pick that file);
   - `missing-header`: "*file* holds bare samples; open it together with its header file *need*." (offer to pick it);
   - `header`: "*file* is not a Rohde & Schwarz waveform header that can be read: *detail*.";
   - `format`: "*file* uses a layout that cannot be read here yet: *detail*." (`DataFormat X` or `n interleaved channels`);
   - `size`: "*file* has *found* bytes, but its header describes *expected* bytes of samples, so it was not read."
   A `RecordLength` past the caps gives the usual limit error (`rows` or `values`, with the 32-bit offer).
4. The page should also accept `.bxm,.bin,.fxm,.flt` in its file input. **FFT tool:** it opens one file at a time
   through its own `parseUploadedFile`; `parseRtbPair(headerBytes, headerName, dataBytes, dataName)` is ready for it,
   but taking two files there is page work (N1r-b or later). Until then a lone `.BIN`/`.FLT` given to
   `parseWaveformFile` is refused with `missing-header`.

### Checks and numbers

- `lib/waveforms/rsRtb.test.ts` (5 tests, about 0.6 s): UINT16 and REAL32 in both byte orders read to the documented
  values exactly; streaming equals the whole read at 64-bit, 32-bit and Auto with 1-byte, 3-byte, random and 1 MiB
  chunks and with either file as the main one; the core's `load` with a `Blob` companion gives a uniform axis;
  pairing (case, a header with any name, a lone header, a lone `.FLT`, a `SaveItemType="Setup"` file left to others);
  a lone file refused by the streaming path, the core and the whole-file readers with the right `need`; hostile
  headers: size mismatch both ways, `RecordLength` 4e12 and 2^53+1 (size), past `maxRows` (limit error before
  allocating, whole and streaming), `UINT8` and two interleaved channels (`format`), 19 kinds of bad XML or values
  (`header`), invalid UTF-8, a header over 64 KiB (limit `header`); and the scope CSV header.
- Harness `check-rtb.mjs` (7 checks): WFMSS02 BIN against CSV (above); the WFMSS01 excerpts equal the originals'
  first 10 000 samples with the same step (when the owner's folder is here); a lone `.BIN`/`.BXM` through the core;
  the CSV through the core as C2 in V over s; the generated and the owner's 40 MB pairs through the core.
- Timings through the core (Node, `precision: 'auto'`, `setImmediate` pauses, workstation):

| File | Total | First overview | Longest reader slice | Longest task |
|---|---|---|---|---|
| `gen-rtb-flt-40MB` (10M REAL32) | 96–100 ms | 16 ms | 5.5–5.8 ms | 5.9–6.2 ms |
| `gen-rtb-bin-40MB` (20M UINT16) | 192–201 ms | 22 ms | 6.4–6.8 ms | 7.0–7.6 ms |
| owner `WFMSS01.FLT` | 96–99 ms | 19–20 ms | 9.3–10.0 ms | 9.8–10.4 ms |
| owner `WFMSS01.BIN` | 182–189 ms | 27–29 ms | 9.1–10.8 ms | 9.5–11.3 ms |

  B-OPEN-RAW is 2 s, so the 40 MB files open about ten times faster than the budget. The owner's files run after two
  other 40 MB loads, and Node's garbage collection of those lands in a slice; their check holds slices and tasks to
  16 ms (the task-gap rule of `check-stream.mjs`), the generated ones to 10 ms.

### Left and limits

- **The pyramid builder's first step**: `new PyramidBuilder(values)` fills every level's min/max arrays at once,
  about 6–9 ms for a 20M-sample channel in one step (seen here first because a 20M single-channel read is otherwise
  so light). The RTB reader gives it a slice of its own; filling the levels lazily in `advance` would remove it for
  every reader (a small change in `lib/plotter/data/pyramid.ts`, left for P-work or N1b).
- The time axis is written as a Float64Array (as every reader does) and found uniform again by `fromWaveformDataset`;
  a reader handing over a uniform axis directly would save 8 bytes per sample while loading.
- 8-bit codes, `MSBFirst="1"` on a real file, several channels per file, digital channels, math and reference sources:
  wait for N1a/N1b and files saved with those settings.
- The "Read as raw samples" fallback waits for N1b.

## N1r-b: the page

### What the page does

- **Every way in takes RTB files.** The Data tab's file input accepts `.bxm .bin .fxm .flt` (any case) besides the
  formats before; drop on the plot or the Data tab and the file input all reach `FileLoader.open` (architecture.md
  §11 rule 1).
- **Pairs load as one dataset.** When a name among the files opened together is an RTB name, `open` loads
  `components/Plotter/rtbFiles.ts` (`await import`), which reads the first 512 bytes of each file and pairs them with
  `pairRtbFiles` (headers by content, data files by name, case-insensitive; a pair takes the place of the first of
  its two files, so `WFMSS02.BIN` before `WFMSS02.BXM` is still one read). Each pair is one `load` request with the
  header as the file and the data file as `companion`; the dataset is named after the header (`WFMSS02`), its
  channel after `Source` (`C2 [V]` on the Data tab's chip), format `RS-RTB`. The data file is kept with the dataset's
  `File`, so "Read again" at another precision reads the pair again.
- **A lone header or data file.** It goes to the core like any file and is refused there by content and name
  (`code` 'rsRtb'). The card says, in the page's language, "WFMSS02.BIN holds bare samples; open it together with its
  header file WFMSS02.BXM." (or "… is the header of a Rohde & Schwarz waveform; open it together with its data file
  WFMSS01.FLT.") with a primary button "Choose WFMSS02.BXM…" (`plotter-load-pick`); its file input accepts the
  needed extension, and the picked file is read with the refused one as the pair, then any files opened after it.
  The other refusals (`header`, `format`, `size`) are worded from `plotter.rsRtb.*` too.
- **The scope's CSV** (`in s,C2 in V`) opens as channel `C2` in V (the engine's work in N1r-a; checked on the page).
- **First load.** The pairing, `pairRtbFiles` and the words (`lib/ui/i18n/plotterRtb.ts`, EN and NB in one file,
  registered by `lib/ui/i18nRegister/plotterRtb.ts` when `rtbFiles.ts` arrives) are one chunk loaded on first use, also when the
  core refuses an RTB file whose name gave no hint (a header renamed `.xml`). What stays in the first load is the
  name test, the units loop, `pickNeeded` and the companion kept per dataset.

### Checks and numbers

- `npm run perf -- --only B-JS,B-START` (Edge, worker host): B-JS **282.0 kB gzip** (906.7 kB raw, 18 scripts;
  HEAD before this step 281.7 kB, 905.9 kB raw), PASS at ≤ 282 000 bytes with almost nothing left; B-START drawn
  674 ms (648 / 681 / 674 ms), PASS. The next step that adds anything to the first load has to move something out
  first (P5's list: the site-wide i18n and `page-meta.json` in `_app` are the largest).
- `ui-rtb.mjs` (areas `rtb`, `rtbnb`; 10 checks plus the 4 session checks): 14 PASS, 0 FAIL in Edge with the worker
  host, in Edge with `PLOTTER_HOST=local` and in WebKit; every request same-origin. Full `npm run ui` in Edge (worker):
  172 PASS, 0 FAIL, 1 XFAIL (F44), 0 XPASS, 8 SKIP.
- **WebKit and the excerpts' file times.** Playwright's WebKit on Windows refuses to read a file picked from disk
  whose modification time is the one WFMSS02.* carry (the capture's, 2026-12-05 11:31:48): `NotFoundError` "The
  object can not be found here" for any read, also a lone `.BIN`. The same files with a fresh time, or handed over as
  bytes, read; so `ui-rtb.mjs` hands WebKit the files as bytes. Not a page problem (Edge reads the same files from disk).
- Harness `npm run check`: 158 PASS, 0 FAIL, 7 SKIP. The site's `npm run verify` passes (402 unit tests, check:repo,
  static export); `lib/ui/uiModules.test.ts` wants every i18n module named in `lib/ui/i18nRegister/`, hence
  `i18nRegister/plotterRtb.ts`, imported only by the lazy `rtbFiles.ts`.

### Left

- The FFT tool still opens one file at a time; opening an RTB pair there is BL225 (`parseRtbPair` is ready). The
  plotter's "Send to FFT Analyzer" carries an RTB trace over.
- The drop hint and the guide's list of formats do not name the RTB files yet: their English is in the first load,
  which has no room left (B-JS); the U-steps that rewrite those texts can add them.
