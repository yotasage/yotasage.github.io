# FFT tool: notes from A3 (every file through lib/waveforms)

An engine step with a small page part (D12, D14). `lib/fft/data/parsers.ts` is gone; `lib/waveforms/` is unchanged.

## What changed

- **One opener, `lib/fft/data/open.ts`.** Files go to the plotter's `streamWaveform` (64-bit values, `badLines:
  'error'`, progress and cancel through the existing `read` wait, a new task between slices); the readers are loaded
  with `await import` on the first file, as before for the scope formats. `pairFiles` puts RTB header and data files
  together by `pairRtbFiles` (BL225, R3), and the `.siqh`/`.siqd`, `.r3h`/`.r3a` and `.raw`/`.log` pairs by name, as the
  plotter's `components/Plotter/rtbFiles.ts` does (copied, framework-free; that file is page code). `readProblem` turns
  the readers' errors (`importLine`, `format`, `rsRtb`, limit errors) into a word key with values, line, column and
  fixes. Every format the plotter reads opens; complex I/Q stays N3 (I and Q arrive as two real columns).
- **Mapping (`datasetFromWaveform`).** X is the first column unless it is the reader's own sample index (`Sample`, no
  unit, 0, 1, 2 …), so a one-column file has no time column and no fs, as before. A frequency X (unit Hz or a log
  default) is never the default time column and gets a note. A stepped record keeps its first run (note `firstRun`);
  digital lines are left out (note); a digital-only file is refused (`digital`). fs comes from the reader when X is
  in seconds, else from the median step. Column statistics and defaults moved to `lib/fft/data/signal.ts`
  (`datasetFromColumns`, the old `finalizeDataset` rule plus "a rising X the reader marked as time"), with
  `buildSignalSamples`. `ParsedDataset.format` is now `WaveformFormat` ('scope' is gone); `readNotes` carries the notes.
- **Pasted text** goes through the same `streamWaveform` (the text's bytes as `pasted.txt`) rather than
  `parseWaveformText` directly, which the brief named: only the streamed reader takes a delimiter, which E22 needs, and
  it gives the same line-and-column errors and fixes as a file. JSON, Touchstone and SPICE text still reach
  `parseWaveformText`, which `streamWaveform` calls for them.
- **E22.** The plotter's delimited readers (streamed and whole) read "0 1,5" as comma-separated too: X NaN, the value
  5. The opener sniffs the first 64 KiB (`looksSpacedDecimalComma`: every one of the first 12 data lines is numbers
  separated by spaces with commas only between digits, no points) and then passes `delimiter: 'ws'` and
  `decimalComma: true`. The detection itself belongs in `lib/waveforms`: BL300.
- **E23.** A line with too few fields, or with nothing that reads as a number, stops the read with its line and
  column; the readers' fixes ("Skip unreadable lines", decimal comma, another delimiter) are buttons that read the
  same file again with that option. A single cell that is not a number in a line that has numbers is the plotter's
  gap (NaN); the opener names the first such cell (row and column) in a note, and the analysis counts it (C12).
  "Read as raw samples" is not offered yet: its form is X1's.
- **Resampling (D14, E26), `timegrid.ts`.** `uniformDataset` resamples the time column and the columns the signal
  uses once per dataset, time column, method and rate (WeakMap per dataset; another rate or method replaces it), and
  `analyzeDataset` passes the result to `runAnalysis` with its time grid and report, so the record stage does not
  resample again. A direct `runAnalysis` with a non-uniform time (the harness, the plotter's spectrogram test) still
  resamples in `prepareRecord`. When the target rate is coarser than the median step, the interpolant is taken on a
  grid `factor` = ⌈rate_median / fs⌉ (2–64) times finer and filtered by `kaiserLowpass` of
  `lib/waveforms/decimate.ts` (passband to 0.8·fs/2, 66 dB from fs/2, the decimator's last-stage design), in blocks of
  4096 outputs, centred, so no delay; about 40 multiply-adds per input sample. Beyond ×64 the fine grid itself is
  coarser than the samples and can alias (not met by any fixture). The cap is the byte budget over four columns
  (`RESAMPLE_MAX_SAMPLES` = 50.3 M) instead of 2^20; `wantedSamples` says what the span asked for. New checks: C14
  (warn, the record was cut) and C15 (info, the filter ran), words in `lib/ui/i18n/fftData.ts`.
- **Page.** `FftTool.tsx`: `readUnits` (pairs, then one wait per read; a failure keeps a `retry` closure with the fix
  added), paste through `openText` with the same retry. `DataPanel.tsx`: the input takes `OPEN_ACCEPT` (the plotter's
  list plus `.dat`), the drop zone names the format families (`fft.data.formats`, replacing `fft.data.dropHint`), each
  failed read is a banner with the file, line, column, the line's text and the fix buttons, and the active dataset's
  notes sit under the file list. `fft.wait.readCancelled` moved to `fft.data.err.cancelled`.

## Measured

- B-OPEN-CSV (101 MB, 4.75 M rows, one run): 1.59 s to the spectrum, one task of 80 ms (S1c: 2.36 s with one task of
  1.66 s). The budget's "no task over 50 ms" is P1's; the 80 ms is likely the column statistics and the first
  analysis's setup on the page.
- A-RESAMPLE: the 2^21-point jittered record keeps all 2 097 151 samples; the anti-alias row reads −91.3 dBc at the
  folded frequency (budget −60); a second analysis of the same dataset and rate reuses the arrays (20 ms, then 7 ms).

## For later steps

- X1: the error card's design, "Read as raw samples" with the plotter's `RawSamplesForm`, "pick the missing file" for
  a lone header or data file, the readers' English `detail` texts (limit and damaged-file messages) in Norwegian.
- P1: the 80 ms task; reading could move into the worker (the worker already holds datasets).
- N3: I/Q and complex SPICE as one complex signal.
- `lib/waveforms/diffPair.ts`'s comment still names `detectDifferentialPair` in parsers.ts (now signal.ts); it is
  read-only for this plan, so the comment waits for a plotter step.

## Checks

- `npm run check` (FFT harness): PASS 310, FAIL 0, XFAIL 3 (E2's export, E38, E47), XPASS 0. A-READ: 21 rows, all
  PASS (19 families bit-identical with `streamWaveform`, E22, the line error); A-RESAMPLE: 5 rows PASS.
- `npm run ui -- --area=files,today`: files 4 PASS (LTspice names, RTB pair from the input, line and column, the fix);
  today unchanged (7 XFAIL, the plotter's send PASS); the session's no-request, no-error rows PASS.
- The plotter's checks that open files through the FFT tool (check-tek, -lecroy, -mat5, -hdf5, -tdms, -parquet) now
  call `openFile` and pass; their one FAIL is the real `py_data.tdms` that `npm run real` was not run for.
- Unit tests: `lib/fft/data/open.test.ts` (5), `fft.test.ts` and `lib/stimulus/stimulus.test.ts` read through the
  opener. `npm run verify` passes.
