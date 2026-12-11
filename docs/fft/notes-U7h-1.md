# U7h-1: the two-tone noise account, engine (BL328, D45)

milestones.md U7h. **Done** (engine, types, fixtures, numpy reference, A-TWO rows, unit tests). The page keeps
today's words: the rail and strip simply show the new numbers. U7h-2 does the words, the Cycles row, the products
table, cursors, checks, exports and ui rows (below). Plan: [notes-U7h-research.md](notes-U7h-research.md) §5 items 1–6.

## What was built

- **`lib/dsp/metrics.ts` (shared with the plotter).** `productCoefficients(H)` (2k products of order k: the k + 1
  sums, k·f1 first, then the k − 1 differences; 28 for orders 2–5, 108 for 2–10, 2548 for 2–50) and
  `productName(m, n)` ("2f1 − f2", "f1 + f2", "3f2"; f1 the lower tone). `claimHarmonics` became
  `claimComponents(c, wanted)` with `claimHarmonics` (H2…H, owner = order, exactly as before) and `claimProducts`
  (two tones and a tone 2 found: every product of orders 2…H at |m·f1 + n·f2|, folded, E15's overlap rule, the
  overlapping component named, e.g. "f1 + f2"; owners 2… in list order, `OWNER_TONE2` moved from 99 to 0x7fff, out of
  both ranges). `HarmonicMeasure` gains optional `m`, `n`; `ToneMetrics.tone2` is a `SecondToneRegion` (`centreBins`,
  `coherent`), from the new optional input `refineBin`; `ToneMetrics.nadPower` is SINAD's denominator.
  `account`: P_s = both tones, P_n as D9 (fill of every claimed bin), on two tones P_NAD = unclaimed + counted
  products + fill × (claimed bins − the products' bins); SFDR and the leakage limit against the stronger tone.
- **Tone 2's peak.** `claimSecondTone` takes the bin that stands highest over the first tone's leakage (an unclaimed
  bin, or one only in the first tone's skirt, its leakage modelled as `claimDcAndTone` does), and like a harmonic takes
  the unclaimed and skirt bins of its region. Before, a Blackman–Harris record at 90 dB, whose first tone's region
  reaches 256 bins, made the IM3 product "tone 2" (found by the new unit test).
- **`lib/dsp/estimate.ts`.** `peakPower` and `onBin` (D7) factored out of `estimateTone` (the same arithmetic);
  `secondToneCentre(facts, floor, peakBin)` = fitToneBin and D7 on tone 2's own peak; `measureSpectrumTone` passes it
  as `refineBin` when `twoTone`.
- **`lib/fft/`.** `measure.ts`: `Measured.signalPower` (both tones), `tone` the stronger tone's levels from
  `tm.tone.power`, `HarmonicInfo` with `m`, `n`, `label`, the ideal frequency |m·f1 + n·f2| and dBc to the weaker tone
  on two tones; `spurInfos` names products. `analyze.ts` `figures`: P_s both tones, THD+N and the SNR switch from
  `nadPower`, ENOB's FS correction with A = √(2·P_s), jitter by √((P₁f₁² + P₂f₂²)/(P₁ + P₂)). `twoTone.ts`: tone 2
  at the measurement's centre and coherence (the l.31 bug: a coherent f1 read f2 at its peak bin), IM rows from the
  counted products (else `measureAt`), signature `twoToneStage(raw, m, setup, fs)`. `types.ts`: `HarmonicInfo.m`,
  `n`, `label`.
- **Page (minimal, named for the coordinator).** `components/Fft/DockTables.tsx`: the Harmonics table's row key and
  head cell take `label ?? H{order}`, since two tones now have several rows per order (a duplicate React key).

## Measured against the closed form and the truth

| Case | SNR (truth) | SINAD (truth) | ENOB (truth) |
|---|---|---|---|
| Two-Tone example, Auto (rectangular) | 91.440 (91.475) | 69.224 (69.241) | 11.8583 (11.8612) |
| `two-tone-noise`, Auto and Rectangular | 73.026 (73.021) | 71.680 (71.726) | 12.2760 (12.2836) |
| `two-tone-nc`, Auto (Kaiser) / Hann / BH4 | 73.022 / 73.079 / 73.097 (73.041) | 71.683 / 71.747 / 71.742 (71.741) | 12.2765 / 12.2872 / 12.2863 (12.2861) |
| `two-tone-welch`, Hann, 16 segments | −0.004 off | −0.0006 off | IMD3 −79.950 (−80) |

Before U7h the example read 66.39 / 66.21 / 11.858 and `two-tone-noise`-like records about 69 / 69 dB (research §1).
The example's ten products of orders 2–3 read within 0.035 dB of the closed form (largest f1 + f2 at bin 1886, the
check computes the closed form by projecting the noiseless polynomial); both tones' cycles 919 and 967, each coherent.
SINAD at H = 3, 5, 10 on `two-tone-noise`: spread 1.6e-6 dB; either tone 0.01 dB stronger: 1.2e-8 dB apart, the same
pair of cycles. numpy's D45 account (`ref-metrics.py` `two_tone_account`): 73.023 / 71.680 coherent, 73.077 / 71.716
non-coherent BH (±8 bins), within 0.05 dB of the truth. A-IMD unchanged (−80.000, −90.000, 43.000).

`two-tone-noise`'s SINAD is 0.046 dB under the truth in the engine and numpy alike: the products' bins also hold the
noise's projection there, added coherently to each product (a realisation, not the account).

## Single tone unchanged

Every fast fixture's single-tone result (`runAnalysis`, Auto, Rectangular, Hann, BH4 and H 5 with SNR counting
harmonics) and the plotter's `harmonics()` on the same records equal 4ee7d3ad's as JSON, 164 of 164 (a scratch probe
against `git archive 4ee7d3ad lib`); every single-tone A-row and FIG golden unchanged; the plotter's check 257 PASS.

## For U7h-2

- On two tones `result.harmonics` holds the products (`m`, `n`, `label` "2f1 − f2" in plain digits, `order` =
  |m| + |n|, several per order, dBc to the weaker tone): the Harmonics table's title, an order column and the names
  with subscripts (f₁, f₂); the CSV/JSON (`export/results.ts` writes `HD${order}`), the figure export's table
  (`plot/figure.ts` `harmonicsPart`, x = order), `cursors.ts` (`H${order}` for every product), `report.ts` C5 and
  `checkFixes.ts` (overlapping products; the fix lowers H, which lowers the IM order) key on `order` today.
- `BinSets.harmonicBins` keeps `order` only; `topSpurs` label products by name; the SFDR row names its spur by
  `imProductAt` already.
- Cycles: `result.secondTone` has its own `cycles` and `isCoherent`; M-CYCLES still shows the stronger tone's.
- Words: M-SNR's convention `snr:excl-H2..H{n}` and the conditions line still say harmonics; the descriptions of M-SNR,
  M-SNDR, M-THDN, M-ENOB, M-CYCLES, M-JIT state one fundamental (research §4 has the EN/NB words).
- Left for the backlog (research §2 (d)): the no-double-count fill for one tone too.
