# INL & DNL analyser: notes of step L13b (DAC architecture view, page)

Done 2026-12-08 on `inl-dnl`. Module lines are in [modules.md](modules.md), [modules-page.md](modules-page.md) and
[modules-harness.md](modules-harness.md) (split from modules.md in this step, which was near 40 kB).

## What was built

- Chart tabs **Bits** and **Averaging** (`lib/inl/chart/arch.ts`, drawn by `components/Inl/ArchBox.tsx`), offered where
  the source has bit weights or Allan curves. Bits: each weight's error against nominal in LSB with 1.96·u bars (or u),
  each counted run's own weights as dots beside, the residual INL the weights leave as a strip; "Change between runs"
  shows each weight's change in volts, the largest in the accent. Averaging: the picked code's (else mid-scale) Allan
  deviation, batch-means standard error and the white line σ/√m, log–log, the minimum ringed with "smallest … at …" or
  "still falling at …"; other visits of the code faded.
- DNL chart: a small triangle at the plot's edge for every major-carry and segment step (`carryMarks`), the worst step
  of the 3 largest groups named ("bit 5"), the major carry's label gets its bit; hover adds the weights' prediction.
- INL chart: "Curve fit" draws the 2nd (dashed) and 3rd (dotted) order polynomial INL; the note gives their shares.
- Tile `resolution`: effective and noise-free bits (also a row of the report's summary table).
- Notes tab: "What stands out" per source, the hints as sentences (`lib/inl/hintWords.ts`, words in
  `lib/ui/i18n/inlArch.ts`), each with a link that sets the source, picks the code and shows the chart
  (`components/Inl/chartLink.ts`). Facts only; runs counted from 1 as everywhere on the page.
- Exports: both new charts register the `chart` figure, so the chart bar's export button and the Export menu write
  them as PNG, SVG and PDF; the DNL and INL figures carry the carry marks and the curve fit as shown.

## The owner's numbers (A0, B0) as the page shows them

A: Bits b0…b5 with 6 intervals and 12 run dots, strip 64 codes, the weights explain 97.1 % (0.0017 LSB RMS left);
change view largest b5 +958 µV (+0.0100 LSB). DNL: 31 carry marks, named 24 (bit 3), 32 (bit 5), 48 (bit 4); hover at
32 "bit 5 carry, the weights predict −0.2077 LSB". Averaging code 32: 1348 readings (run 2), still falling at 256 s
(22.7 µV); B smallest 31.6 µV at 91 s. Curve fit: 24.1 % and 41.9 %. Tile 14.4 bits. Hints: "The largest step error is
bit 5's major carry 31→32: DNL −0.2071 ± 0.0662 LSB, where the bit weights predict −0.2077 LSB (the mid-scale step)."
and its Norwegian; "bit 5's weight moved +958 µV (+0.0100 LSB, 189 times its uncertainty) from run 2 to run 3".

## Checks

Unit tests `lib/inl/chart/arch.test.ts` (Bits, change, Averaging, carry marks, overlays, the hints' words in EN and
NB with the same placeholders). `npm run ui` area `arch` (`ui-arch.mjs`).

## Leftovers

BL288 (the architecture view in the report), BL289 (Averaging: code chooser, several codes), BL290 (the prediction
as a tick on the carry bars; P and N side by side on Bits). Still open from L13a: BL285–BL287.
