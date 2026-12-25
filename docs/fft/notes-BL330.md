# BL330: one tone's SINAD and THD+N count no noise twice (D48)

Backlog row BL330, the alternative (d) that D45 left for later. **Done** (engine, the plotter's THD+N line, the cursors'
band SNR, numpy reference, a new fixture and budget A-NAD, unit tests, the page's words in English and Norwegian).

## The fault

`lib/dsp/metrics.ts` `account` gave a single-tone record SINAD = P_s / (P_n + Σ P_h): P_n with D9's fill in **every**
claimed bin, the harmonics' bins among them, and on top the harmonics' own region sums, which already hold the noise
of those bins. The noise in the counted harmonics' bins was counted twice, so SINAD read low and THD+N high by
10·log10(1 + fill · harmonic bins / P_NAD). Two-tone records were put right in U7h-1 (D45).

## What the independent references compute (written before the code was changed)

Record: `tone-harm-noise` (scripts/harness/fft/fixtures/families.mjs): 4096 samples, a coherent tone at bin 401,
−1 dBFS, H2…H10 at −50 dBc each (9·10⁻⁵ of the tone), white Gaussian noise 30 dB under the tone, every component given
17 bins (the tone-bins convention at ±8), so the nine harmonics hold 153 of 2049 bins.

| Source | What it is | SINAD (dB) |
|---|---|---|
| Closed form | −10·log10(10⁻³ + 9·10⁻⁵), the nominal powers | 29.626 |
| The record as made | P_s over the mean square of everything added to the tone (harmonics, noise, their cross term): IEEE 1241's noise and distortion in the time domain | **29.532** |
| numpy, 4-parameter sine fit (IEEE 1057) | the fit's amplitude over its residual: the standard's time-domain SINAD, no bins at all | 29.535 |
| numpy port of MATLAB's `sinad` | Kaiser β 38, DC and the fundamental removed and refilled with the median, everything else summed once (equal to MATLAB R2023a within 1e-6 dB on the 25 fixtures MATLAB was run on; MATLAB itself was not run on this record) | 29.492 |
| numpy, §1 as it was written (P_n + Σ P_h, ±8 bins) | the harness's own port of the old definition | 29.244 |
| The tool before | `account`, ±8 bins | 29.243 (−0.290) |
| numpy, §1 with D48 | fill outside the counted harmonics' bins | 29.534 |
| The tool after | ±8 bins / one bin each | **29.532** (+0.0004) / 29.531 (−0.0007) |

The two references that do not share the tool's definition (the time-domain residual, MATLAB's `sinad`) and the truth
agree with each other within 0.04 dB and stand 0.25–0.29 dB over the old account. The only source that agreed with the
old number was numpy's port of the same sentence of accuracy.md §1, which is not independent of it. IEEE 1241 defines
SINAD as the signal over everything but DC and the fundamental; no source counts a harmonic's noise twice. So this is
a fault, not a choice between conventions, and no decision asks the owner to choose (D45 listed it as a later backlog
item).

## What was changed

- **`lib/dsp/metrics.ts` `account`**: `nadPower` = unclaimed bins + counted harmonics (or products) + fill · (claimed
  bins − the counted components' bins), for one tone as for two (one expression; the two-tone branch went).
  `noisePower`, `snrDb`, `thdDb`, `harmonicPower`, `sfdr`, the regions, the floor and the spurs are untouched. No
  exported signature changed; `ToneMetrics.nadPower`'s comment says the new meaning.
- **`lib/plotter/harmonics.ts`, one line** (`thdnDb` from `tm.nadPower` in place of `tm.noisePower + tm.harmonicPower`).
  The step's brief said to leave the plotter's files alone; this line had to move with the engine, because the
  plotter's own test (`lib/plotter/spectrogram.test.ts`: its table equals the FFT tool's M-SNDR and M-THDN within
  1e-9 dB, A-PLOTTER's "one core") fails otherwise (seen: −61.8848 against −61.8891). The plotter's SINAD comes from
  the same `tm.sinadDb`, so its harmonic table moves exactly as the FFT tool's. Nothing else of the plotter was touched.
- **`lib/fft/metrics/measure.ts`, `lib/fft/cursors.ts`**: the spectrum's `noiseMask` marks a counted harmonic's or
  product's bin 2 (1 stays "counted as noise"; every reader tests for 1). With "SNR counts the harmonics" `bandNoise`
  takes those bins at their own power and fills only the other claimed bins, so the cursors' SNR over the whole band
  equals M-SNR (which is SINAD there) for one tone and for two; before, it added the harmonics to P_n (the same double
  count, on two tones since U7h-1).
- **Words** (`lib/fft/metrics/metricsList.ts`, `lib/ui/i18n/fftTheoryMetrics*.ts`, `fftResults*.ts`): SINAD's and
  THD+N's formulas are written with P_NAD (P_NAD = Σ P[k] outside DC and the signal + the fill); SINAD's description
  says the harmonics' bins are taken as measured and the noise filled only under DC, the fundamental and a harmonic
  left out; the conditions line (the rail, the report, the LaTeX caption, Markdown) reads "Noise under DC, the tone
  and the harmonics filled in from the rest; SINAD and THD+N take the harmonics' bins as measured" (NB: "…; SINAD og
  THD+N tar de harmoniskes bøtter slik de er målt").
- **numpy reference** (`ref-metrics.py` `tone_metrics`): SINAD as D48, ±R bins where the sidecar gives R, the sine
  fits also for `tone-harm-noise`; `ref/metrics.json` regenerated (Python 3.14.4, numpy 2.4.4, scipy 1.17.1, the
  versions it was made with). `ref/matlab.json` untouched (MATLAB was not run).
- **Harness**: fixture family `tone-harm-noise` (`toneHarmNoise`, `makeToneHarmNoise`, `HARM_NOISE`), budget **A-NAD**
  (7 rows, accuracy.md §4), `launchBrowser` starts Edge signed out and without sync
  (`--disable-sync --disable-features=msImplicitSignin`).

## Checks

- **Unit, `lib/dsp/metrics.test.ts`** ("one tone, no noise counted twice"): eight records of the kind above made by
  the test's own generator. Record by record against the time-domain noise and distortion, ±0.05 dB: the fill of the
  18 bins of DC and the tone scatters by 0.008 dB and the noise on the tone's bin by 0.004 dB, 0.0094 dB together
  (3000 records measured 0.0094 dB, the largest 0.041 dB), so the bound is five standard deviations. The mean of the
  eight against the closed form, ±0.1 dB: one record scatters by 0.096 dB (noise power √(2/N), cross term), the mean
  of eight by 0.034 dB (3000 records: mean +0.0010 dB, 0.099 dB each). **Seen failing before the fix**:

  | Seed | Time-domain truth | Before (off) | After (off) |
  |---|---|---|---|
  | 21 | 29.8277 | 29.5431 (−0.2846) | 29.8339 (+0.0061) |
  | 22 | 29.6354 | 29.3430 (−0.2924) | 29.6311 (−0.0043) |
  | 23 | 29.5227 | 29.2391 (−0.2836) | 29.5252 (+0.0025) |
  | 24 | 29.5626 | 29.2892 (−0.2735) | 29.5749 (+0.0123) |
  | 25 | 29.8292 | 29.5769 (−0.2523) | 29.8634 (+0.0343) |
  | 26 | 29.7260 | 29.4418 (−0.2841) | 29.7352 (+0.0092) |
  | 27 | 29.5051 | 29.2097 (−0.2955) | 29.5027 (−0.0024) |
  | 28 | 29.7374 | 29.4341 (−0.3033) | 29.7200 (−0.0174) |
  | mean, against the closed form 29.6257 | | 29.3846 (−0.2411) | 29.6733 (+0.0476) |

  THD+N is the same ratio (`nadPower`); the old test "one tone keeps its account" now asserts the new sum; without the
  fill nothing changes.
- **Unit, `lib/fft/twoToneWords.test.ts`**: with "SNR counts the harmonics" the cursors' band SNR over the whole band
  equals M-SNR, M-SNR equals M-SNDR and M-THDN = −M-SNDR within 1e-9 dB, one tone and two.
- **`npm run check`** (scripts/harness/fft): 805 PASS, 0 FAIL, 1 XFAIL (BL347, as before), 34 NOTE, 840 rows (825
  before, 792 PASS: A-NAD's 8 rows and the new fixture's REF, report and export rows). New rows:

  | Row | Value | Against | Off | P_n + Σ P_h would read |
  |---|---|---|---|---|
  | A-NAD `tone-harm-noise` (±8 bins) | 29.532 | 29.532 time domain | +0.0004 | −0.290 |
  | A-NAD `tone-harm-noise` (one bin each) | 29.531 | 29.532 | −0.0007 | −0.018 |
  | A-NAD numpy's account | 29.534 | 29.532 | +0.0023 | |
  | A-NAD the tool against numpy's 1057 fit | 29.532 | 29.535 | −0.0030 | −0.293 |
  | A-NAD MATLAB port (NOTE) | 29.492 | 29.532 | −0.040 | |
  | A-NAD mean of 256 × 1024 samples, Blackman–Harris (75 of 513 bins claimed) | | 0 | +0.027 (σ 0.015) | −0.435 |
  | A-NAD mean, Hann (51 bins) | | 0 | +0.013 (σ 0.012) | −0.200 |
  | A-NAD mean, Auto (74 bins) | | 0 | +0.027 (σ 0.014) | −0.435 |

  A scratch run of 600 such records read +0.006 ± 0.010 dB (Blackman–Harris) and −0.006 ± 0.008 dB (Hann): no bias.

## Rows and goldens that moved

No row changed its verdict and **no golden was edited** (`fixtures/fig-golden.json`, `lib/fft/plot/figure.golden.json`
hold no SINAD). SNR, THD, SFDR, every harmonic's level and every region are bit for bit as before on all 214 readings
of the 27 single-tone fixtures (Auto, Rectangular, Hann, Blackman–Harris, H 5 with SNR counting the harmonics, no
fill, and the plotter's table on two windows); 164 of them moved in SINAD, THD+N and ENOB, always up, the largest:

| Fixture | Window (claimed of band bins) | SINAD before | after | Truth | ENOB before → after |
|---|---|---|---|---|---|
| `tone-coh-8` | Blackman–Harris (74 of 2049) | 49.312 | 49.434 (+0.122) | 49.412 | 7.9812 → 8.0015 |
| `tone-coh-8` | Hann (32 of 2049) | 49.356 | 49.409 (+0.052) | 49.412 | 7.9883 → 7.9971 |
| `tone-coh-12` | Blackman–Harris (74 of 4097) | 73.455 | 73.522 (+0.066) | 73.547 | 11.9912 → 12.0023 |
| `tone-coh-12` | Hann | 73.506 | 73.535 (+0.029) | 73.547 | 11.9997 → 12.0044 |
| `adc-codes-ob`, `-tc` | Blackman–Harris (74 of 8193) | 85.034, 85.042 | 85.067, 85.075 (+0.033) | 85.061, 85.063 | 13.9975 → 14.0030 |
| `tone-nc-*-130` | Auto, Kaiser (158 of 32769) | | +0.018 | | +0.003 bit |
| `tone-nc-*-96` | Auto, Kaiser (137 of 32769) | | +0.015 | | +0.003 bit |
| `tone-nc-*-60` | Auto, Kaiser (95 of 32769) | | +0.011 | | +0.002 bit |
| coherent, Auto (rectangular, 11 bins) | | | under 0.0005 | | |

The rows whose printed text changed are the 30 A-MATLAB rows (their detail prints tool − MATLAB for SINAD): over the
25 fixtures MATLAB was run on, the tool's SINAD at six harmonics minus MATLAB's `sinad` went from −0.0120 to
−0.0072 dB in the mean (mean of the absolute differences 0.0159 → 0.0147 dB, the worst 0.088 dB both times: `tone-coh-8`,
where MATLAB's Kaiser window and the tool's rectangular one see different noise). `ref/metrics.json`: only `sinadDb` and
`enob` of the 25 single-tone fixtures changed (numpy's own double count, at most +0.029 dB on the Kaiser 38
references, which brings them nearer the truth: `tone-nc-0.25-96` −0.092 → −0.064 dB), and `tone-harm-noise` is new.

## The page

`node ui.mjs --area=numbers,strip,theory,report,cursors,dock` (the areas that read SINAD, THD+N, the conditions line
or the band SNR off the page; `next build`, then Edge against `next start` on 3029): 137 PASS, 0 FAIL, 3 NOTE (140
rows, 191 s). The other areas were not run.

## Left

- The plotter's own words and docs (docs/plotter) do not describe SINAD's fill; nothing to change there.
- BL330's row said "up to about 0.6 dB at 10 harmonics": that size is reached on short records with wide windows
  (0.44 dB at 1024 samples with Blackman–Harris here); on the fixtures the largest move is 0.12 dB.
- Found on the way (BL335's check): the TikZ and PDF figure files write a subscript digit as "?" (a two-tone
  product's callout "2f₁ − f₂" comes out "2f? − f?"); see [notes-BL335.md](notes-BL335.md).
