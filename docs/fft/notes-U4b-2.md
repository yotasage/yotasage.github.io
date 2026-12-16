# Notes from step U4b-2: the other duplicates get one home each (D36; P59, P60)

**Done**: milestones.md U4b-2, and with it U4b. The cycles in the record M, HD2 and HD3, ENBW and removing a dataset
are each in one place on the page; onehome's P59 and P60 rows left `KNOWN` and pass as plain rows that also want the
place to be the chosen home. P59 and P60 are fixed. The only `KNOWN` row left is P2 (U4c).

## 1. The decision (D36)

| What | Home | The other places |
|---|---|---|
| Cycles in the record M | The results rail's "Cycles in record (M)" row (value, coherent or not as its unit, its "i" with the formula), first under "More figures of merit", just below the f₀ row | The f₀ row's coherence line (P2's entry point, `fft-coherence-badge`) says "Coherent" / "Non-coherent" ("Koherent" / "Ikke-koherent") without M; the status line's summary ends in "coherent" / "not coherent" ("koherent" / "ikke koherent") without M |
| HD2 and HD3 | The dock's Harmonics table (every harmonic with ideal and folded frequency, zone, level and overlap) | The rail's "HD2 / HD3" row is left out (`NOT_IN_RAIL` in `ResultsList.tsx`); the results exports keep `M-HD2` |
| ENBW | The dock's Window figures (with coherent gain, scalloping, −3/−6 dB width, first null, sidelobes) | The conditions' window line says the window and whether Auto chose it: "Window: Rectangular, chosen by Auto" ("Vindu: …, valgt av Auto") |
| Removing a dataset | The Datasets section's × (one undo entry "Remove …", as before; the last dataset stays) | The Compare dock tab's table has no remove column; a line under it (`fft-compare-remove-note`, `fft.compare.removeWhere`) says "Datasets are opened and removed in the Datasets section (Data & Setup)." |

Why no pointer for HD2/HD3 (D35's rule allows one): the rail row showed both levels at 0.1 dB, "≤" for a harmonic
under the noise and "(H3)" for one that overlaps another, while the table shows each level at 0.01 dB with the overlap
in its own column. A pointer has to show its home's value exactly, so it would have been a new row form for little
gain; THD's row stays in the headline with its "i", and the table is one click away (the dock's Harmonics tab).
Why the Cycles row and not the coherence line as M's home: the line is one of P2's four coherence entry points, which
U4c reworks; the Cycles row is a metric with its formula and convention, and it stays when U4c changes the entry
points.

## 2. What changed

- `components/Fft/ResultsList.tsx`: the coherence line in words only; `NOT_IN_RAIL` (`M-HD2`).
- `lib/fft/layout.ts` `analysisSummary`: the coherence part without M (`fft.shell.coherent` / `nonCoherent` have no
  parameter any more); `layout.test.ts` updated.
- `lib/fft/resultsWords.ts` `conditionsLines`: the window line without ENBW (`fft.cond.bin` / `bins` went, unused);
  `resultsWords.test.ts` wants `^Window: [^,]+(, chosen by Auto)?$` and no "ENBW" in any line of the seven analyses,
  EN and NB.
- `components/Fft/CompareDock.tsx`: the × column and its `remove` went; the line under the table.
- `components/Fft/WindowFigures.tsx`, now ENBW's one home: a width of exactly one bin reads "1 bin" ("1 bøtte"; the
  tiles said "1 bins" for the rectangular window's ENBW and first null), new key `fft.win.bin`.
- Words: `lib/ui/i18n/fftShell*.ts`, `fftResults*.ts`, `fft.ts` / `fftNb.ts` (`fft.compare.removeWhere`).

## 3. Checks

- `onehome`: P59 ×3 and P60 left `KNOWN` for `HOMES`, plain rows (finding and D36 in the name) that want each key in
  exactly one place and that place the chosen one (`Results: full list`, `Dock: Harmonics table`,
  `Dock: Window figures`, `Setup: datasets`). Stricter than before where the old test was loose: the coherence line
  counts as a place of M only when it shows a digit (it was counted whenever visible, so it had to change with the
  words), and the status summary counts when it shows "M = n", "n cycles" / "n perioder" or any number in its
  coherence part (the old test matched only "M = n", so "not coherent, 437.37 cycles" was never counted).
- `compare`: removal now goes through the Datasets section's × ("Remove … noncoherent"), with the same row count,
  dataset count, undo label and undo; a new PASS row wants no button in the Compare table and the line naming the
  Datasets section.
- `coherent`: "Lock M = 41" reads M from the rail's Cycles row (`41 coherent`) and wants the badge to be exactly
  "Coherent" (before: `M=41` in the badge).
- `numbers`: the conditions check wants the window line as `^Window: [^,]+(, chosen by Auto)?$` and
  `^Vindu: [^,]+(, valgt av Auto)?$` and no "ENBW" in any line, EN or NB (before: `^Window: .+, ENBW …$`, NB only
  `^Vindu: `).
- Counts: `npm test` 978 tests, 976 pass, 0 fail (2 skipped as before; assertions added to `layout.test.ts` and
  `resultsWords.test.ts`); `npm run typecheck` and `npm run check:repo` pass; `npm run check` 453 PASS, 0 FAIL,
  1 XFAIL (E2); `npm run ui` whole: 208 PASS, 0 FAIL, 1 XFAIL (P2), 5 NOTE (203 and 5 XFAIL before: P59 ×3 and P60
  now PASS, plus compare's new row); onehome lists 164 controls and 24 metrics; `npm run build:export` passes
  (68 routes).
- `npm run perf -- --budget=B-SETTING,B-HOVER --runs=9`: B-SETTING median 239 ms (PASS; p95 287 ms, worker
  132–271 ms, the page's share 12.2–17.6 ms, 13.7 ms at the median), B-HOVER p95 1.6 ms at the median (PASS).
- Screenshots (scratchpad only): the rail (Coherent without M, the Cycles row first under "More figures of merit", no
  HD row), the status line ("DFT · N 8192 · Rectangular · coherent"), the conditions ("Window: Rectangular, chosen by
  Auto"), the dock's Harmonics and Window figures tabs, and the page with two datasets (the Datasets list's two ×,
  the Compare table without a remove column and its line under it).

## 4. For U4c

- P2's `KNOWN` row is the last one. The f₀ row's coherence line (`fft-coherence-badge`, built in `ResultsList`'s
  `row()`) now says "Coherent" / "Non-coherent" only; M is the Cycles row's. If U4c moves or removes the line, keep
  M out of whatever replaces it (onehome's `HOMES` counts the line as a place of M as soon as it shows a digit), and
  update `ui-coherent.mjs`'s badge reads (lines 93, 121–125, 167).
- The status summary's coherence part has no number; onehome reads its last "·" part.
- The metric labels (`metricsList.ts`) are still English in code (U6), and so is the Cycles row's unit
  ("coherent" / "non-coherent").
