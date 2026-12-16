# U7h-2: the two-tone noise account, page (BL328, D45)

milestones.md U7h. **Done.** U7h-1 ([notes-U7h-1.md](notes-U7h-1.md)) made the engine measure both tones as the signal
and every product m·f₁ + n·f₂ of orders 2…H (the Harmonics count) as the distortion; this step words it on the page, in
the exports and in the checks, in English and Norwegian. No engine number changed (A-TWO as U7h-1 left it).

## What was built

- **Names.** `lib/fft/tonePair.ts` `harmonicName(h)`: a two-tone product by its engine label with subscripts
  ("2f₁ − f₂", through `imName`), else "H3". Everything that keyed on `order` alone now keys on the product:
  - the dock's table (`components/Fft/DockTables.tsx`): on two tones "Distortion products (orders 2–{n}, folded)" /
    "Forvrengningsprodukter (orden 2–{n}, foldet)", a Product column and an Order column (`|m| + |n|`), rows
    `data-m`, `data-n`; one tone unchanged. An overlap names the product it falls on with subscripts (`overlapWords`).
  - the figure's Harmonics view (`lib/fft/plot/figure.ts` `productsPart`): the products as stems in the list's order
    (by order, sums before differences), the first 28 (orders 2–5) called out by name, "Distortion products ({count} of
    orders 2–{n}, dBc to the weaker tone)"; the x axis "Product, by order". One tone keeps `harmonicsPart`.
  - cursors (`lib/fft/cursors.ts`): on two tones the claimed bins between the cursors are named f₁, f₂ and the counted
    products ("2f₁ − f₂"); the note says "distortion products" (`fft.cursor.snrProducts`); the band's SNR takes both
    tones' power as P_s, so over the whole band it equals the analysis's SNR (unit test, 1e-9 dB).
  - the results CSV (`lib/fft/export/results.ts`): `Product,2f1 − f2,<dBc>,dBc,m=2;n=-1;order=3;folded=…` rows in
    place of `Harmonic,HD…`; the JSON's `harmonics` already carry `m`, `n`, `label`.
  - check C5 (`metrics/report.ts`, `analyze.ts` `productOverlaps`): on two tones `fft.checks.C5im` names the products
    that fall on a tone or an earlier product ("IM products fall on a tone or on each other (…), so they are left out
    of SINAD and THD+N"). Its fix (`checkFixes.ts`) needed no change: the list is ordered by order and a product is
    left out only for a lower-or-equal one, so lowering the Harmonics count to the order before the first overlap
    clears it, as for harmonics.
- **Cycles row** (`metricsList.ts` `cyclesPair`): "Cycles in record (M₁, M₂)" / "Perioder i opptaket (M₁, M₂)", the
  value "919, 967" (f₁ first), the unit "coherent", "non-coherent", or "f₁ coherent" / "f₂ coherent" when only one
  is; on Welch "Cycles per segment (M₁, M₂)". The strip's tile is named the same (`stripView.ts` `tileName`).
- **SNR convention.** On two tones the code is `snr:excl-IM2..IM{n}` (or `snr:incl-im`), worded "Leaves out the IM
  products of orders 2–{n}" in the row's tooltip, "SNR leaves out the IM products of orders 2–{n}" / "SNR utelater
  IM-produktene av orden 2–{n}" under Results, "Without IM products 2–{n}" on the strip, and the Conventions
  section's switch "SNR leaves out the IM products of orders 2–{n}; off, they count as noise".
- **Theory.** M-SNR, M-SNDR, M-THDN, M-ENOB and M-CYCLES each gain one "With two tones …" sentence, the same English in
  `metricsList.ts` (the exports) and `fftTheoryMetrics.ts`, Norwegian in `fftTheoryMetricsNb.ts`. No citation: no
  source in references.bib defines the two-tone account (D45).

## Where the words load (B-JS)

The rail's, dock's and conditions' words are in `fftResults*.ts` (first load, as their single-tone forms); the check's
in `fftCheckText*.ts`, the strip's in `fftStripView*.ts`, the figure's in `fftFigure*.ts` and the Theory's in
`fftTheoryMetrics*.ts`, all loaded later. B-JS 250.5 kB of 251.5 (250.0 before).

## Checks

- Unit: `lib/fft/twoToneWords.test.ts` (6 tests: the convention in EN and NB, the Cycles row, the CSV rows, the cursors'
  names and SNR, the figure's callouts, one tone unchanged); `tonePair.test.ts` names the Welch and record Cycles tiles.
- ui (area `numbers`, `scripts/harness/fft/ui-twotone.mjs`, 6 rows): the 12-bit example as before; the Two-Tone
  example's 108 products of orders 2–10 by name with each order `|m| + |n|`, its 10 products of orders 2–3 at the
  closed form (largest difference 0.038 dB, f₁ + f₂, shown to 2 decimals), SNR 91.4 and SINAD 69.2 dB, the Cycles row
  "919, 967 coherent", the SNR line, the CSV's 108 `Product` rows; the Norwegian table title, Cycles row and SNR line.

## Left

- The Harmonics count is also the highest IM order (D45); the example counts 10, so its table lists 108 products, most
  under the noise. A separate IM order stays rejected (D45 (c)).
- The Theory tab's own text has no "Two tones" paragraph (research §4 "only if the step has room").
- C5's "what to look at" (`fft.look.C5`, shown when no fix applies) still speaks of harmonics.
- BL329, BL330 untouched.
