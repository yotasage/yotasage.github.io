# Notes from E2: exporters on the figure description

Module map: [modules-scene.md](modules-scene.md). What E1 left for this step: [notes-E1.md](notes-E1.md) "What E2 must do".


- [notes-E2-abc.md](notes-E2-abc.md): E2a (SVG from the display list), E2b (PDF and PNG), E2c (TikZ and matplotlib from
  the semantic figure), with each format's numbers and what it cannot express.

## E2d: parity matrix, dialog notes, sliced export jobs (engine)

Run: Claude Code (Opus 5.5) on the workstation, branch `plotter`, Edge 158 headless.

### What was done

- **Parity matrix** (`scene/parity.ts`, asserted by `parity.test.ts`): 39 features × PNG, SVG, PDF, TikZ, matplotlib.
  Counts (full / approx / none): PNG 39/0/0, SVG 38/1/0, PDF 35/3/1, TikZ 23/14/2, matplotlib 32/5/2; in all
  167 / 23 / 5. The approximate and missing cells are E2a–E2c's lists (fonts everywhere but PNG; PDF shadow, characters,
  no transparent page; TikZ's reduced series, lanes, X-Y, eye and decoders, no shadow; matplotlib's lanes, eye
  histogram and decoders, no shadow; code exports always draw the background).
- **Dialog notes**: the Export dialog lists, for the chosen format, the figure's cells that are not `full`
  (`figureFeatures` → `parityNotes`), EN and NB in `lib/ui/i18n/plotterExport.ts`.
- **Sliced exports**: every data-worker export is a `JobQueue` job (`exportJob`): figure, list, one item per step,
  deflate (`zlibSteps`), the eye's PNG and base64, the PDF's image planes and content stream in chunks; CSV/TSV 2048
  rows per step read straight from axis and values (no 10M-sample copies; a preview keeps only `limit` characters);
  the ZIP streamed through fflate's `Zip` (its CSV at level 1: 1M rows in 1.9 s instead of 6.6 s). Steps may yield a
  promise (pdf-lib's load and `save({ objectsPerTick: 20 })`, the canvas's `convertToBlob`): the job is parked.
- **Fixed**: `cleanForExport` spread each resolved trace, which called its `x`/`y` getters: every export of a
  10M-sample trace made float64 copies (80 MB and tens of ms per trace). Now the properties are copied as they are.
- **Harness**: B-CANCEL's spread is printed in MB (it was ms); booleans across runs are true only when all are, text
  shows each run's value; the baseline count waits until the Data panel's list holds (an early 0 read "0 → 3" and
  made the row OVER at 1.4 MB). ui-export.mjs checks the parity note.

### Numbers

- `exportRun.test.ts` (Node, 10M samples × 4 channels, hover every 5 drains): SVG 2–3 slices, longest 3–4 ms; PDF
  6–7 slices, longest 4.6–11 ms; TikZ and matplotlib one step of 4–6 and 1.4–1.9 ms; CSV (1M rows) ~105 slices,
  longest 4–5 ms; ZIP (1M rows) ~520 slices, p99 5 ms, longest 17–35 ms (garbage collection of its strings); hover
  answered within 8–15 ms (ZIP up to 25 ms). The first PDF of a thread: one 200–300 ms step in Node (pdf-lib's import
  evaluates inside it; in the browser it is a chunk of its own) and up to tens of ms per standard font's metrics, one
  font per step.
- `npm run perf` (3 runs): B-EXPORT SVG 41 ms, PDF 92 ms, longest page task 0 (PASS); B-HOVER p95 1.5 ms (PASS);
  B-CANCEL 1.4 MB (OVER from the count race above; PASS 3 of 3 after the fix). B-MEM-32 read 14 MB in two runs of the
  full table and 5.2 MB in each of 3 runs alone (left as a note).
- Unchanged: `vector-compare.mjs` (same shares as E2b), `code-run.mjs` 72 PASS, harness check 204 PASS.

### Not sliced

The figure itself (one step, up to ~8 ms on 10M × 4 in Node), the TikZ and matplotlib writers (one pass, capped),
pdf-lib's module evaluation and a font's first metrics, and the copy to the page of a whole CSV string.
