# F4: short labels for callouts with no room (BL341)

Fix step F4 after Checkpoint 3: at the IEEE one column preset (3.5 in) a harmonics figure labelled only f₀ and H2;
the callouts of H3–H6 (and H7, H8, the spur) had no room and were left out (their pins stayed), so benchmark T1's
check_pdf.py, which wants H2–H6 named, failed.

## 1. What a short label is

When a marker's full callout ("H3 (458.4 kHz, −80.3 dBFS)") has no free place, its short form is tried: the marker's
own label alone ("H3", "Spur", a pinned marker's name, f0 as the tones' own label), placed by the same rule as the
callouts (lib/fft/plot/figureLabels.ts `placeMarkerLabels`): inside the plot, off the other labels, the floors'
labels and the legend; over the curve and other pins only at a cost (4 per row the curve reaches into, 200 per pin).
Only when the short form has no room either is the label left out, as before.

- **No plotter change.** The plotter draws a marker's caption always as "<label> (<x>, <y>)", so a short label is
  drawn as the plotter's text box: a `PlotAnnotation` (`kind: 'textbox'`, id `short:<marker id>`) with no fill
  (`bgOpacity: 0`), no border, left-aligned, padding 1, at the callouts' 10.5 units (a preset's floor raises it to 11
  = 8 pt). Every writer draws text boxes (the parity matrix's `textBoxes` is full in PNG, SVG, PDF, TikZ and Python),
  and with no fill or border only the text shows, starting 1 unit right of the anchor in each of them, whatever the
  box's own minimum width (36). The marker keeps `showLabel: false`, so its pin is drawn without a callout.
- **Its room** is the text only: the caption font's (monospace) width × 1.2, since a proportional font's capitals are
  wider than a monospace advance ("H" is 0.72 em in Helvetica against 0.6), and 13 units tall.
- **Its places**: with no leader, a short label must touch its pin's neighbourhood to read as the pin's: every box on
  a 2-unit grid within 16 units of the pin's centre that keeps off the pin's square (±8), ranked by distance (¼ per
  unit), below the pin +1.5, and ½ per 25 units its centre is aside; then straight above it, one and two boxes higher.
  The grid for a box size is made once and kept (`shortPlaces`, at most 64 sizes). The curve's top over a box's
  columns is looked up once per left edge.
- **The order.** First the full callouts exactly as before F4 (same order, same places), then the short forms of
  the ones without room in the same priority order. Only when that leaves a name out are other placements tried: the
  short form placed right after its callout failed (interleaved), then the full callouts made short one at a time from
  the lowest priority up (never a tone's: f0, f1, f2), each both ways; the placement naming the most markers wins (ties:
  the higher priorities named, so H6 before H8 when the two pins coincide, then the most full callouts), and the search
  stops when all are named. Names come before numbers: the numbers are in the
  results and the report. Where every full callout fits, nothing changes: no short label is made and the figure is the
  one before F4 (`annotations` is the notes' own array).
- The short labels come first in the figure's `annotations`, so the visitor's notes are drawn over them.

## 2. The dialog's note

`labelRoom(figure)` (figureLabels.ts, re-exported by figureExport.ts) counts the labelled markers (`of`), the short ones
(`short`: an annotation `short:<id>`) and the ones left out (`out`: `showLabel: false` with no short label). The Export
dialog shows `fft-export-short-labels` ("{n} of {of} marker labels are short at this size, the name alone; their numbers
are in the results and the report.", EN and NB in lib/ui/i18n/fftExport.ts) and `fft-export-no-room` only for the
labels left out entirely; its root carries `data-labels-short` and `data-labels-hidden` as `n/of`. The conditions
caption does not hold the harmonics' levels, so the note names the results and the report, not the caption.

## 3. The page

The live plot uses the same placement: lib/fft/plot/scene.ts builds the figure with `buildFftFigure` for the canvas's
plot area and draws it with the overlay's items (`toDisplayList(fig, { overlay: true })`), which draw the text boxes.
So on a narrow canvas (the phone, a narrow window) the callouts without room are named short there too. Two things on
the page needed care:

- **Notes.** The notes' tools find notes among the figure's annotations (lib/fft/plot/noteMarks.ts `notePlaces`), so it
  now skips the short labels (`isShortLabel`): they cannot be selected, dragged or edited as notes. (noteMarks.ts and
  figure.ts were outside the step's list of files; both changes are a few lines.)
- **Callout drag** (labelMarks.ts) reads only markers with `showLabel` not false, so a short label is not draggable;
  a callout the visitor moved is placed first and never made short.

## 4. Checks

- **Unit tests** (lib/fft/plot/figureLabels.test.ts, new, 3 tests): at IEEE one column on a tone like the harness's
  tone-harm (H2–H9 at −60…−130 dBc, a spur), the export's display list names H2–H6 (callout or short text), every
  label inside the plot, none over another or the legend, `labelRoom` equal to the figure; at the Default size no short
  label on the spectrum, the harmonics view and with a pinned marker; the fallback on a synthetic frame (none when all
  fit, short next to its pin when tight, left out when even that has no room). figureExport.test.ts's IEEE row and
  parity.test.ts's look-only row now say that at 3.5 in every marker is named (full callouts may be none: names first).
- **FIG goldens and Default exports**: figure.golden.json, check-fig's goldens and figureExport.test.ts's Default
  SVG/TikZ/PDF byte-for-byte row pass unchanged.
- **FFT check, `exp`**: a new row per IEEE PDF case with harmonic markers, "H2–H6 named" (full or short): PASS on
  f0w notes, dBm, Kaiser and pinned+AB; **XFAIL BL347** on "harm caption": with the caption the plot is 80 units tall
  and H5 has no room even short (the f0 callout above, the floors' labels under it, the neighbours' short labels
  beside). Every IEEE PDF still has no text under 8 pt.
- **UI**, area `export`: a new row: at IEEE one column on the 12-bit ADC example the PDF names H2–H6 and the note
  counts the short ones; `fft-export-no-room` counts only the labels left out (there H8, whose pin sits on H6's).
- **Benchmark T1**: see §5.

## 5. Results

- **Benchmark T1** (`npm run bench -- --task=T1` against `next start` on 3029): the FFT tool's PDF is 3.5 × 2.5 in,
  text 8 and 8.73 pt (the title), and names `f0 (152.7 kHz, -1.206 dBFS)`, `H2 (305.6 kHz, -85.26 dBFS)` in full and
  `H3`, `H4`, `H5`, `H6`, `H7` short; check_pdf.py says `ok: true`, marks 2–6, in 3 of 3 runs. 6/6 right; 14 actions,
  0.54 s page work (median of 3). (out/bench/t1-fft.pdf at the folder's top is an older file; the runs write
  fft-run1…3/t1-fft.pdf.)
- **Unit tests** (`npm test`): PASS 1245 of 1245 (F3: 1242; +3 in figureLabels.test.ts).
- **FFT check** (`npm run check`): PASS 792, FAIL 0, XFAIL 1 (the new "harm caption" row, BL347), NOTE 32 (825 rows;
  F3: 788 PASS; +4 PASS and the XFAIL from the new EXP-PDF rows).
- **UI**: areas `export,labels,markers` PASS 57, FAIL 0, NOTE 1; the whole `npm run ui` PASS 720, FAIL 0, NOTE 11
  (731 rows, 1123 s).
- **B-EXPORT** (`perf.mjs --budget=EXPORT`): PASS, median 82.4 ms, p95 92.9 ms, no task over 50 ms.
- **FIG goldens and Default files**: unchanged (figure.golden.json, check-fig, the Default byte-for-byte row).
- **`npm run verify`**: passes (typecheck, 1245 unit tests, check:repo, the static export). A first run had one
  plotter timing test over its 10 ms slice under load (lib/plotter/worker/sliced.test.ts, untouched here); it passed
  alone and in the second whole run.

## 6. Left for later

- BL347: at IEEE one column with the conditions caption (plot 80 units tall) one harmonic of tone-harm has no room
  even short. docs/BACKLOG.md's next free id (BL347 there) must become BL348; this step does not touch the index.
- A short label is not draggable on the page; the visitor can only move full callouts.
