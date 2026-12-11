# Notes from step U3a: cursors and markers, the engine

**Done**: the numbers behind ux.md §5 without a page change. `lib/fft/cursors.ts` reads cursors and searches peaks
in the worker; `lib/fft/state/marks.ts` keeps cursors and pinned markers in the document. U3b puts the cursors on
the page and U3c the markers and chips (milestones.md U3).

## 1. API (lib/fft/cursors.ts, the worker)

| Call | Gives |
|---|---|
| `cursorsAsync(panel, a, b, unit, scale)` (request `cursors`) | `CursorData`: `a`, `b` (`bin`, `f` = k·df, `level` in the plotted unit by `plotLevel`, `power`, `asd`, `nsdDb` by `unitLevel`: equal to the spectrum's own arrays) and with both placed `band` (`first`, `last`, `bins`, `df` = f_B − f_A, `dLevel` = level_B − level_A, `power` and `rms` by `binRangePower`, `noise`) |
| `band.noise` (`bandNoise`) | P_n counted as the analysis does (accuracy.md §1, D9) over the cursors' range within the analysis band: noise and spur bins at their power, claimed bins (DC, f0, harmonics, named in `excluded`, counted in `excludedBins`) filled at `noise.fillDensity` when `filled` (the noise fill convention), else left out; the floor clamp P_s·1e−30; `clipped` when the range passes the band. `rms` (V rms, input-referred), `meanAsd`, `meanNsdDb` (per bin ÷ df), `snrDb` = P_s / noise (plus the harmonics in range when the SNR convention counts them), `toneInBand` |
| `peakAsync(panel, dir, from, first, last)` (request `peak`) | `{ bin, f }`: `top` the highest peak in first … last (P), `lower` / `higher` the next one from bin `from` (N / Shift+N) |

A peak (`peaksOf`, cached per power array) stands above `conditions.floor.spurFactor · conditions.floor.perBin`
(the analysis's median floor and D11's 0.1 % false-alarm factor). In the analysis band each run of claimed bins gives
its top bin (so a window's main lobe or a harmonic's region is one peak); every other bin is a peak when it is a local
maximum (above the bin before, not under the bin after). Ordered by power, ties by bin. A cursor is a bin of
`r.spectrum` (DFT or Welch); a CZT zoom's own grid is not covered (for U3b to decide: cursors on the zoom's bins, or
the zoom shown without cursors).

`FftCore.bandPower` now sums with `binRangePower`, so the band power has one formula. No change to `lib/dsp/`
(`FLOOR_REL` is imported from it).

## 2. Store (lib/fft/state/)

`FftDoc` gains `markers: { id, bin, name? }[]` (at most 64, names 48 characters), `cursors: { a?, b?, active }` and
`binGrid: { df, bins } | null`, the grid their bins refer to. The provisional `Marker { freqHz }` and `Cursor { axis }`
of U1a are gone (no page used them).

| Action (`MarkAction`) | Label (`marksLabel`, through `describeEdit`) |
|---|---|
| `cursor {which, bin \| null, grid}` (also the active one) | `fft.undo.cursor` "Cursor A: 12.300 kHz → 12.500 kHz" (— when placed or removed) |
| `activeCursor {which}` | `fft.undo.cursorActive` "Active cursor: A → B" |
| `pinMarker {bin, grid, name?}` (id `m<n>`; none on a bin that has one, or past 64) | `fft.undo.markerPin` "Pin marker at 24.600 kHz" |
| `renameMarker {id, name}` | `fft.undo.markerRename` "Rename marker" |
| `removeMarker {id}` | `fft.undo.markerRemove` "Remove marker {name or f}" |
| `markers {markers, grid}`, `cursors {cursors, grid}` | `fft.undo.markers` / `fft.undo.cursors` ({count}) |

A drag is `begin` (no label), `cursor` moves, `commit`: one entry labelled from its start and end. Invalid input
(a bin off the grid, a bad grid, an unknown id) changes nothing and adds no entry. The words are in
`lib/ui/i18n/fftUndo.ts` / `fftUndoNb.ts` (with `fft.link.part.cursors`).

**The re-bin rule.** A result on another grid (fs or N changed) shows each mark at the same frequency: bin
round(k · df_old / df_new) (halves up), and a mark past the new grid's last bin is left out; `marksOn(doc, grid)`
gives both and `dropped` for the page's note. The document is not rewritten when the setup changes: the next mark edit
on the new grid re-bins it (dropping what is outside) inside that edit's own entry. So undoing a setup change gives
the marks back on their own grid exactly, and no entry is made behind the visitor's back.

Autosave keeps the three fields (`sanitizeDoc`: marks off the grid or without one dropped and named). The v2 link
carries `marks: { grid, markers (≤ 16), cursors }`; over 4 KiB the markers are halved first, then the cursors left
out (`dropped: 'cursors'`), then the name and the view, as before.

## 3. Checks

- Unit tests: `marks.test.ts` (300 random sessions of mark edits, drags, setup changes and grid changes undo to the
  first document and redo to the last; every label; the re-bin rule and exact undo; ids and the 64 limit; session and
  link round trips; hostile records), `core.test.ts` (the `cursors` and `peak` requests checked and refused; the core
  reads them), `autosave.test.ts`, `link.test.ts`, `store.test.ts` on the new shapes.
- `npm run check` group `cur` (`check-cur.mjs`, 13 rows, all PASS; whole run PASS 447, FAIL 0, XFAIL 1):

| Row | Result |
|---|---|
| `noise-white-1M` band power, 20–450 kHz (13 761 bins) | −0.0025 dB from truth (≤ 0.05) |
| `noise-white-1M` integrated noise (27 claimed bins filled) | −0.0028 dB from truth (≤ 0.05) |
| density at a cursor, `noise-white-1M` and `tone-coh-16` | equal to the spectrum's ASD, NSD and level arrays (0 relative) |
| mean density over the whole band | equal to the analysis's mean ASD |
| Δf, ΔdB | exact |
| SNR over the whole analysis band, `noise-white-1M`, `tone-coh-16`, `tone-nc-0.25-96`, `tone-harm` | equal to M-SNR (< 0.0001 dB), rms equal to M-NINT |
| `tone-harm` peak walk | P, N × 9: f0, H2, H3, H4, H5, the spur (−95 dBc), H6 … H9; Shift+N back; P in a range |
