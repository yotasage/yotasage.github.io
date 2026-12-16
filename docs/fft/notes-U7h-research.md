# U7h research: the two-tone noise account (BL328)

Research for the coordinator's U7h brief. Marks: **V** verified in code or computed here, **S** from a cited source,
**G** guess or judgement. Scratch scripts (not in the repo): an engine run through the harness's `tsx` on synthetic
records, and a numpy reference sketch; their numbers are quoted below.

## 1. Where the engine computes it today

### The measurement (lib/dsp/, shared with the plotter)

- `lib/dsp/metrics.ts` (26.9 kB, **shared**: `lib/plotter/harmonics.ts:18,112` calls `measureSpectrumTone`, never
  with `twoTone`; the INL & DNL analyser imports no `lib/dsp/` file, V by grep of `lib/inl`, `components/Inl`).
  - `ToneMetricsInput` (l.154): `f0Bins` (the stronger tone), `harmonics` (H), `twoTone?` (l.182). V
  - `claimDcAndTone` (l.292) claims the stronger tone as `BIN_TONE`; `claimSecondTone` (l.339) takes the largest
    unclaimed band bin as tone 2 (`BIN_TONE2`, owner `OWNER_TONE2 = 99`, l.260) with its peak bin only (no refined
    centre). V
  - `claimHarmonics` (l.368): H2…H of **`inp.f0Bins` only** (the stronger tone), owner id = the order `h`. V
  - `account` (l.620): `ps = tone.power` (stronger tone only); `noisePower = Σ(BIN_NOISE + BIN_SPUR) + fill·claimed`;
    `sinadDb = ps/(noise + Σ harmonics)`; `thdDb = Σ harmonics/ps`; SFDR against the stronger tone. So in two-tone
    mode the IM products, found as D11 spurs (`findSpurs`, l.534), and the weaker tone's harmonics are **noise**;
    tone 2 is claimed (neither signal nor noise). V
  - `measureTone` (l.682) wires it; `measureAt` (l.729) gives a region's power with DC and tone bins left out
    (twoTone.ts's IM products). `leakageLeft(c, ps)` (l.585) models only the stronger tone's leakage. V
- `lib/dsp/estimate.ts`: `measureSpectrumTone(facts, est, options)` passes `twoTone` through (l.159, 192). V

### The FFT tool (lib/fft/, not shared)

- `lib/fft/metrics/measure.ts` `measureSpectrum` (l.105): `tone = toneInfo(tm.signalPower, …)` (the stronger tone);
  `harmonicInfos` (l.60) and `spurInfos` (l.79, labels `H${order}` or `Spur`); `bins.harmonicBins`. V
- `lib/fft/metrics/analyze.ts` `figures` (l.89–125): `pSig = tm.signalPower`, SNR by `conv.snrExcludesHarmonics`,
  `sndrDb = tm.sinadDb`, `thdnDb = (noise + harmonics)/pSig`, ENOB = (SINAD − 1.76 + 20·log10(FS/(2·A_pk)))/6.02 with
  `A_pk = m.tone.peakAmplitude` (the stronger tone), jitter from `m.tone.refinedFreqHz`, SFDR dBFS. V
- `lib/fft/metrics/twoTone.ts` `twoToneStage` (l.23): `secondTone` via `toneInfo`; **f₂'s centre is its peak bin
  whenever the stronger tone is coherent** (`coherent ? t2.peakBin : fitToneBin(…)`, l.31), so a coherent f₁ with a
  non-coherent f₂ reads f₂ at its integer bin (V in code, not run). The four products f₂ − f₁, f₁ + f₂, 2f₁ − f₂,
  2f₂ − f₁ by `measureAt`, dBc to the **weaker** tone (`refPow = min`, l.35); IMD3/IMD2 the worst of each order;
  OIP3 = P_weak(dBm) − IMD3/2; IIP3 = OIP3 − gain. V
- Cycles: `metricsList.ts` `fundamentalAndCombined` (l.103): M-CYCLES = `p.tone.cycles` (the stronger tone; equal
  tones flip with noise: 2111 on one synthetic record, 1999 on the next, V). M-FUND already shows f₁ (U7d).

### Consumers of these results

| Reader | File | What it takes |
|---|---|---|
| Rail | `lib/fft/metrics/metricsList.ts` M-SNR (l.194, convention `snr:excl-H2..H{n}`), M-SNDR (l.143), M-THDN (l.215), M-ENOB (l.162), M-CYCLES (l.129), M-JIT, M-NF, M-NINT; descriptions in English there and in `lib/ui/i18n/fftTheoryMetrics*.ts` | numbers, conventions |
| Strip | `lib/fft/stripView.ts` (M-SNR etc. tiles, `twoToneHarm` for harmonic tiles l.337, 417) | numbers |
| Harmonics table | `components/Fft/DockTables.tsx` l.18–46 (`H{order}`, ideal, folded, NZ, dBc, overlap); title `fft.results.harmonicsTitle` | `result.harmonics` |
| Markers tab, plot callouts | `components/Fft/MarkersTab.tsx` l.105–110, `lib/fft/plot/figure.ts` l.162–170 (IM0–IM3 on two tones already) and `harmonicsPart` l.255 (figure export's table) | `imTones`, `harmonics` |
| Text alternative | `lib/fft/plotSummary.ts` l.36 (no harmonics on two tones already) | — |
| Cursors | `lib/fft/cursors.ts` l.119–121 (band SNR adds counted harmonics in range when SNR counts them) | `harmonics` |
| Checks | `lib/fft/metrics/report.ts` C5 (l.176, overlaps), `lib/fft/checkFixes.ts` l.104–110 (fewer harmonics fix) | `harmonics` |
| Conditions line | `lib/fft/resultsWords.ts` l.37, `fft.cond.snrExcl/snrIncl` | H |
| Exports | `lib/fft/export/results.ts` l.65 (CSV harmonics block), l.112 (JSON `harmonics`); report | `harmonics` |
| Harness | `check-tone.mjs` A-IMD (l.272), `ref-metrics.py` two-tone family (l.270), fixture `two-tone` in `fixtures/families.mjs` l.251 (`TWO`, **no noise, no harmonics**) | — |

### What it gives today (V, engine through tsx, FS 2 Vpp, two-tone mode, Auto window)

| Record | Truth SNR / SINAD / ENOB | Engine SNR / SINAD / ENOB |
|---|---|---|
| coherent 1999/2111 of 16384, −7 dBFS each, IM3 −80, IM2 −90 dBc, σ 1e-4 | 72.93 / 72.08 / 12.343 | 69.06 / 69.06 / 12.341 |
| same + H2, H3 of each tone at −85 dBc | 72.92 / 71.65 / 12.271 | 68.85 / 68.68 / 12.277 |
| non-coherent 1999.37/2111.71, same content | 72.92 / 71.65 / 12.271 | 68.86 / 68.60 / 12.265 |
| same, Welch 8 segments | (as above) | 68.91 / 68.56 / 12.257; Cycles 464.0 |
| **Two-Tone example** (closed form, §3) | **91.48 / 69.24 / 11.861** | **66.39 / 66.21 / 11.858** |

SNR is low by 3.01 dB (one tone as the signal) plus the IM products counted as noise; on the Two-Tone example the
"SNR" is the IM products' level (P₂/(noise + products) = 66.41 dB in numpy, V), 25 dB under the true 91.5 dB. ENOB is
already right within 0.01 bit because with the full-scale correction it does not depend on the signal (§2).

## 2. The convention to adopt

Sources: web access was poor this session (analog.com timed out three times; the TI PDF fetched was the TSW1400
guide; IEEE's page served another standard). What is stated as S is from pages read; the rest is G (general knowledge,
consistent with the repo's own accuracy.md §1).

- **No standard SNR/SINAD for two tones.** IEEE 1241 and 1057 define SINAD, SNR, THD and ENOB for one sine (G; the
  repo's accuracy.md §1 notes the standard's text was not at hand in A2a either). MATLAB's `snr` and `sinad` take the
  largest component as the fundamental: "sinad fails if the fundamental is not the highest spectral component"; `snr`
  counts "the total noise power of the nonharmonic components", so a second tone is noise there (S, MathWorks `snr`,
  `sinad` pages; the second-tone reading is an inference). MATLAB's two-tone function is `toi` only (S, MathWorks
  `toi`: "fundpow" and "imodpow" of the lower and upper products 2f₁ − f₂, 2f₂ − f₁).
- **IMD** in ADC data sheets and ADI's tutorials: each tone a little more than 6 dB below full scale so their sum does
  not clip, products quoted in dBc to one tone or in dBFS, second order f₂ ± f₁, third order 2f₁ ± f₂, 2f₂ ± f₁
  (S-partial: ADI search abstract of "Defining and Testing Dynamic Parameters in High-Speed ADCs, Part 1" and MT-012,
  not read in full; G for the exact wording). Spectrum analyzers' TOI references each product to the tones' power (G).
- **What follows for this tool (G, the proposal):** a two-tone record is a two-component signal, so
  - signal P_s = P(f₁) + P(f₂), each with its D8 region (both window lobes);
  - distortion = every product m·f₁ + n·f₂ (m, n integers, |m| + |n| = order, positive frequency after folding) of
    orders 2…K: per order k there are k + 1 sums (k·f₁ … k·f₂, the tones' own harmonics included) and k − 1 differences
    |m·f₁ − n·f₂|, 2k products (order 2: 2f₁, f₁ + f₂, 2f₂, f₂ − f₁; order 3: 3f₁, 2f₁ + f₂, f₁ + 2f₂, 3f₂, 2f₁ − f₂,
    2f₂ − f₁; orders 2–5: 28; 2–10: 108). Harmonics of each tone are IM products with n = 0 or m = 0, so "the tones'
    harmonics" need no separate rule;
  - SNR = P_s / P_n (DC, both tones and the counted products out, D9 fill); SINAD = P_s / (P_n + P_d); THD+N its inverse;
    "THD" is the distortion over P_s (shown nowhere on two tones since U7g; call it total IMD in exports);
  - **ENOB** = log2(FSR / (√12·NAD_rms)) when the full scale is known (IEEE 1241's form, which the tool's
    (SINAD − 1.76 + 20·log10(FS/(2A)))/6.02 equals, accuracy.md §1): independent of the signal, so meaningful on two
    tones. The tool keeps its formula with A = √(2·P_s), the sine of the same total power; without a full scale ENOB =
    (SINAD − 1.76)/6.02 reads 0.5 bit low against a full-scale sine for two equal tones at a full-scale peak (their power
    is 3 dB under the sine's; G, arithmetic);
  - IMD3/IMD2, OIP3 stay dBc to the weaker tone (today's rule, A-IMD); SFDR stays dBc to the stronger tone, its spur now
    the worst product or spur (named as U7g);
  - jitter bound (M-JIT): with two tones use the power-weighted rms frequency √((P₁f₁² + P₂f₂²)/(P₁ + P₂)) (G);
  - Cycles: "M₁ = 919 · M₂ = 967", coherent only when both are (each tone's own coherence, not tone 1's);
  - the Harmonics table becomes "Distortion products (orders 2–K, folded)": product name (2f₁ − f₂, 2f₁), order,
    ideal and folded frequency, NZ, dBc to the weaker tone, overlap/≤; sorted by order, then frequency.
- **Highest order K:** reuse the existing `conventions.harmonicsCount` (H, default 10) as K on two tones: no new
  setting, session or link field (V: SINAD 71.725 / 71.725 / 71.725 dB for K = 3, 5, 10 on the coherent case, and
  71.740 / 71.740 / 71.739 non-coherent BH4; truth 71.742). Alternative: its own field, default 5.
- **No double count (V, important):** today's D9 fill adds the mean noise to every claimed bin's share of P_n while the
  counted harmonics' region sums carry their own noise, so SINAD's denominator counts the noise in distortion regions
  twice. With 108 products on a non-coherent BH4 record (1629 claimed bins of 8192) SINAD reads **0.61 dB low** (71.13
  against 71.74; K = 5: 0.19 dB low; coherent rectangular K = 10: 0.03 dB). So on two tones:
  P_NAD = Σ unclaimed + Σ counted products + fill·(bins of DC, the tones and left-out products), P_n = Σ unclaimed +
  fill·(every claimed bin). Applying the same to single tones would move single-tone SINAD by up to about +0.1 dB on
  wide windows (G from the bin counts); keep single tones bit for bit in U7h and log that as a backlog item.

### References (`references.bib`)

Already there: `IEEE1241` (1241-2023), `IEEE1057` (1057-2017), `KesterMT003` (ADI MT-003, 2009), `AD`, `Walden1999`,
`SchreierTemes2005`, `Harris1978`, `Welch1967` (V by grep). New, if the step cites them (fetch to confirm the
revision before adding; G for the bracketed parts):
- `KesterMT012`: Walt Kester, "Intermodulation Distortion Considerations for ADCs", Analog Devices tutorial MT-012
  [Rev. A, 10/2008], https://www.analog.com/media/en/training-seminars/tutorials/MT-012.pdf.
- `MathWorksToi`: The MathWorks, "toi: Third-order intercept point", Signal Processing Toolbox documentation,
  https://www.mathworks.com/help/signal/ref/toi.html (read 2026-12-09).

## 3. Accuracy rows (numpy reference, closed form)

Reference sketch (V, run here; scipy `get_window(…, fftbins=True)`, one-sided noise-correct P, fixed region ±R bins,
products of orders 2…K claimed in order, fill = mean of unclaimed band bins) on 16384 samples, −7 dBFS tones,
IM3 −80, IM2 −90, H2/H3 of each tone at −85 dBc, σ 1e-4 (numpy seed 1), truth from the components as added:

| Case | Truth SNR / SINAD / ENOB | Reference SNR / SINAD / ENOB |
|---|---|---|
| coherent 1999/2111, rectangular, R 0, K 5 | 73.042 / 71.742 / 12.286 | 73.040 / 71.725 / 12.284 |
| non-coherent 1999.37/2111.71, BH4, R 8, K 5 | 73.042 / 71.742 / 12.286 | 72.968 / 71.740 / 12.286 |

Two-Tone example (`lib/fft/data/presets.ts` l.265: n 8192, fs 100 MHz, bins 919/967, a 0.45, y = x + 3e-4x² − 1.4e-3x³,
σ 1.2e-5) in closed form from the noiseless polynomial (V, numpy): tones −6.941 dBFS each; products (bin, dBc to the
weaker tone) 48 −77.39, 871 −73.44, 1015 −73.44, 1838 −83.41, 1886 −77.39, 1934 −83.41, 2757 −82.98, 2805 −73.44,
2853 −73.44, 2901 −82.98; SNR 91.48 dB (σ nominal), SINAD 69.241, ENOB 11.861. The engine's IMD rows already agree
(−73.41/−73.46, −77.38/−77.35).

Proposed rows (check-tone.mjs, new budget **A-TWO**; fixtures in `fixtures/families.mjs` with the harness's own
generator, truth as added; numpy in `ref-metrics.py`'s two-tone family extended with the D45 account):

| Row | Fixture | Budget |
|---|---|---|
| A-TWO SNR, SINAD, THD+N, ENOB | `two-tone-noise` (coherent 1999/2111 of 16384, −7 dBFS, IM3 −80, IM2 −90, H2/H3 −85, σ 1e-4; Auto and Rectangular) | ±0.1 dB, ENOB ±0.02 bit; numpy ref equals truth ±0.05 dB |
| A-TWO non-coherent | `two-tone-nc` (1999.37/2111.71) with Auto, Hann, BH4 | SNR ±0.2 dB, SINAD ±0.1 dB, ENOB ±0.02 |
| A-TWO Welch | `two-tone-welch` (2^18 samples, 16 segments, Hann, tones non-coherent per segment) | SNR ±0.2, SINAD ±0.2 dB, IMD3 ±0.2 dB |
| A-TWO example | the Two-Tone starter | SNR 91.48 ±0.2, SINAD 69.24 ±0.05, ENOB 11.861 ±0.01, each of the 10 products ±0.05 dB, Cycles M₁ 919 and M₂ 967 coherent |
| A-TWO order | `two-tone-noise` with H = 3, 5, 10 | SINAD within 0.03 dB of each other |
| A-TWO swap | `two-tone-noise` with f₂ 0.01 dB stronger, then f₁ | SNR, SINAD, Cycles identical within 0.01 dB / the same text |
| A-IMD (kept) | `two-tone` | unchanged ±0.1 dB |
| Single tone (kept) | every A-row, FIG goldens, A-PLOTTER, the plotter's check (257 PASS) | bit for bit |

## 4. Proposed D45

| D45 | **A two-tone record's noise account has two signals** (BL328): in two-tone mode the signal is both tones (each with its D8 region), the distortion is every product m·f₁ + n·f₂ of orders 2…H (the Harmonics count; 2k products of order k, the tones' own harmonics included, folded, E15's overlap rule), SNR leaves them out (the SNR convention's switch counts them as noise), SINAD and THD+N count them with D9's fill only in the tones', DC's and left-out bins (no noise counted twice), ENOB keeps IEEE 1241's full-scale form with the amplitude of the total power, the Cycles row gives both tones' cycles, the Harmonics table lists the products, and IMD3/IMD2/OIP3 (weaker tone) and SFDR (stronger tone) keep their references | Proposed | MATLAB's snr/sinad and today's engine count the second tone's products as noise: 25 dB low on the Two-Tone example |

Alternatives: (a) keep one fundamental and only add f₂ to the signal (SNR still counts IM products as noise: the
example's SNR stays a distortion number); (b) IM orders 2–3 only (higher products, the tones' H4–H5 among them, stay in
the noise); (c) a separate IM-order setting, default 5 (more plumbing: session, link, undo, Customize); (d) the
no-double-count rule for single tones too (moves single-tone SINAD; later, its own backlog item).

**Coordinator's choice (2026-12-09, `-49`):** D45 as proposed: the highest IM order is the existing Harmonics count
(alternative (c) rejected: one setting fewer, and a visitor who lowers the Harmonics count lowers both). U7h is split
as §5 proposes (U7h-1 engine, U7h-2 page). The sources are weak (MT-012 not read): U7h-1 cites only what it has read.

### Words (EN and NB)

- `lib/ui/i18n/fftResults*.ts`: `fft.cond.snrExcl/snrIncl` ("SNR leaves out H2–H{n}") need two-tone forms ("SNR leaves
  out the IM products of orders 2–{n}" / "SNR utelater IM-produktene av orden 2–{n}"); `fft.results.harmonicsTitle`
  gets a two-tone title ("Distortion products (orders 2–{n}, folded)" / "Forvrengningsprodukter (orden 2–{n}, foldet)");
  `fft.m.cycles` gets "Cycles in record (M₁, M₂)".
- `lib/ui/i18n/fftSetup*.ts` `fft.setup.convSnrExcl` (l.60): add the two-tone reading or a second key.
- `lib/ui/i18n/fftTheoryMetrics*.ts` M-SNR, M-SNDR, M-THDN, M-ENOB, M-CYCLES (l.6–10) state one fundamental: add a
  two-tone sentence each (and the same English descriptions in `metricsList.ts`). The Theory tab's own text
  (`fftTheory*.ts`) does not state the single-tone convention for two tones (V by grep); add one short "Two tones"
  paragraph only if the step has room.
- `lib/ui/i18n/fftCursors*.ts` `fft.cursor.snrHarmonics`: "harmonics" → "distortion products" on two tones.
- `check-words.mjs` allows IMD, OIP, IIP already (l.41); new term "IM" may need the list.

## 5. Proposed code step U7h

Files and what each does:

1. `lib/dsp/metrics.ts` (shared): `claimProducts(c, f1Bins, f2Bins, K)` beside `claimHarmonics`, used only when
   `twoTone` and a tone 2 is found; `HarmonicMeasure` gains optional `m`, `n` (the product's coefficients); owner ids
   for products from 2 up and `OWNER_TONE2` moved out of their range (today 99 would collide with product 98 at K 10);
   tone 2 refined through a new optional input `refineBin(peakBin)` (estimate.ts passes `fitToneBin` with the
   prototype) so products sit at their true centres; `account` takes `ps = P(f₁) + P(f₂)` for SNR/SINAD/THD and the
   no-double-count NAD on two tones, SFDR and `leakageLeft` still against the stronger tone (add tone 2's leakage power
   sum if cheap). Single-tone path bit for bit (the plotter never sets `twoTone`). Tell the INL session: no INL import;
   the plotter's call is unchanged.
2. `lib/dsp/estimate.ts`: pass `refineBin`. Test `metrics.test.ts` / `estimate.test.ts`: the product list per order,
   folding, overlap, the K sweep, the swap.
3. `lib/fft/metrics/measure.ts`: `harmonicInfos` with `label` (2f₁ − f₂) on products, dBc to the weaker tone;
   `spurInfos` names products; `tone` keeps the stronger tone's info for the level rows, a new `signalPower` for both.
4. `lib/fft/metrics/analyze.ts` `figures`: `pSig` both tones, `A = √(2·pSig)` for the FS correction, jitter by the rms
   frequency. `lib/fft/types.ts`: `HarmonicInfo.label?`, `ToneInfo` coherence per tone.
5. `lib/fft/metrics/twoTone.ts`: f₂'s centre by its own coherence (the l.31 bug), IM rows from the product list
   (same values as `measureAt`, checked).
6. Harness: fixtures `two-tone-noise`, `two-tone-nc`, `two-tone-welch` (families.mjs), `ref-metrics.py` two-tone
   account, A-TWO rows in `check-tone.mjs`, accuracy.md §1 (a two-tone row) and §4 (A-TWO).
7. Page: `metricsList.ts` (conventions `snr:excl-IM2..IM{n}`, Cycles M₁/M₂, descriptions), `DockTables.tsx` (product
   names and order column on two tones), `cursors.ts` (products in range), `report.ts` C5 and `checkFixes.ts` (overlaps
   of products, the fix lowers H), `resultsWords.ts`, `export/results.ts` (CSV/JSON products with names),
   `plot/figure.ts` `harmonicsPart`, words EN/NB (§4), the Theory words; `npm run ui` rows in areas dock/strip/numbers
   (the example's table and rail).

**Done when** (numbers): A-TWO rows PASS as §3 (example SNR 91.48 ±0.2, SINAD 69.24 ±0.05, ENOB 11.861 ±0.01);
A-IMD unchanged; every single-tone A-row and FIG golden unchanged; plotter check 257 PASS; `npm test` +≥8 tests, 0
fail; the example's Harmonics table lists 10 products ≥ −85 dBc at the closed-form levels ±0.05 dB; B-JS within
+0.5 kB (engine code is in the worker; G).

**Size** (G): engine + tests + harness ≈ 90–110k tokens; page, words, table, exports, ui rows ≈ 70–90k. Over 130k, so
split: **U7h-1** engine, types, fixtures, numpy reference, A-TWO rows, unit tests (the rail shows the new numbers with
today's words); **U7h-2** words EN/NB, Cycles row, Harmonics table, cursors, checks C5/fix, exports, Theory words,
ui rows.
