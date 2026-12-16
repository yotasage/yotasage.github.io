# U7g: two-tone mode's rail, C1 on Welch, the band's words, the exported legend (BL324, BL323, BL326, BL327)

milestones.md U7g. **Done.** No shared plotter code changed.

## BL324: a two-tone record has no harmonic rows

- `buildMetricsList` (lib/fft/metrics/metricsList.ts), with `tonePair`: `M-FUND2` "Upper tone (f₂)" / "Øvre tone (f₂)"
  right after f₁ (level in the sub-line, convention `tone:upper`); THD, HD2/HD3 and the worst non-harmonic spur are
  left out; SFDR's spur is named by the IM product it is at (`imProductAt`, `imName` in tonePair.ts) or "Spur", never
  "Hn", convention `worst:non-harm`; M-IMD's sub-line lists the four products, worst first per order
  ("2f₁ − f₂ -73.4 · 2f₂ − f₁ -73.5 · f₁ + f₂ -77.4 · f₂ − f₁ -77.4 dBc" on the Two-Tone example).
- The rail's heading takes f₂, IMD3 / IMD2 and OIP3 / IIP3 after f₁ (`HEAD_IDS` in plotSummary.ts, which the text alternative reads too; it lists no harmonics on two tones).
- Strip (D38 amended): figure `M-FUND2` ("f₂") and preset `twotone` = f₁, f₂, IMD3 / IMD2, OIP3 / IIP3 (four: the pairs of values are wide, six would scroll at 1024 px).
  `stripForTwoTone` (strip.ts), called by store.ts `applyDocAction` when two-tone mode changes (an example's own setup,
  D44, or the setup box): the **untouched** ADC preset (no limits) becomes the two-tone preset and back, in the same
  undo entry; any other strip stays the visitor's (no forced mode: Customize… and undo). A harmonic tile kept on a
  two-tone record (THD, HD2, HD3, worst non-harmonic spur) shows "—" with "Not on a two-tone record: see IMD3 / IMD2".
- Customize… names the figures by `tileName` (f₁, f₂, "Level of f₁"). The Markers tab's dBc head names the stronger
  tone, "dBc to f₂" / "dBc til f₂" (the existing words with f₀ replaced, no new key).
- Left: the engine still counts the stronger tone's harmonics in SNR, SINAD and the Harmonics table (BL328).

## BL323

A check may carry `words`, its sentence key; C1 on Welch is `fft.checks.C1seg` ("…in each Welch segment…",
"…i hvert Welch-segment…"), read by ChecksList and CompareDock.

## BL326

`fmtBandLabel` (lib/fft/format.ts), used by fftStore's `valueText` for the field `band`: "0–100770" reads
"0–100.77 kHz" (the upper edge's prefix, the lower's unit dropped when it is the same), so the 12-bit example's widen
fix and its undo are "Band 0–100.77 kHz → 0–22 MHz".

## BL327

`legendClearOfNotes` (lib/fft/plot/figureExport.ts) gives the export figure a `legendOffset` by PlotLegend's `home`
rule against sceneLegend's `notes` (corner, else 4 px under the labels when it fits); every writer follows. Shape view,
Rectangular: legend top 56 → 97.5. pdflatex: legend under "RMS 1"; matplotlib (Agg): legend 587–622 px, "RMS 1" 624–634.

## Checks

- Unit tests: twoToneRail (5), exportLegend (2), checkFixes +2; `npm test` 1060 pass. Plotter check 257 PASS.
- FFT check 474 PASS, 1 XFAIL (E2), FIG goldens unchanged. `npm run ui` 396 PASS, 0 FAIL (+4 strip, +1 band; a first
  run's a11y text-alternative and compare-3 layout fails fixed by the shared `HEAD_IDS` and the four-tile preset).
- B-JS 250.6 kB (+0.4). tsc and check:repo clean. U1–U6 moved to milestones-done.md (milestones.md was 40.4 kB).
