# FFT tool: accuracy

The goal's first point: **the numbers are right** (plan.md). This file says what "right" means for each number, what it
is checked against, on which signals, and how close is close enough. Every budget below is a check in the harness
(`npm run check`, the A-table) that fails the step that breaks it. S1 writes the checks with today's failures as
expected failures naming their finding; A1 and A2b turn them green.

## 1. Definitions (D5)

IEEE Std 1241 terms for a sampled record of one tone of frequency f0 (General knowledge: the standard's text was not at
hand in A2a; MATLAB's behaviour is confirmed from its source, §2; the rules behind each number are in
[notes-A2a.md](notes-A2a.md)):

| Number | Definition used |
|---|---|
| Signal power P_s | Power of the fundamental: its bins (D8: out to where its leakage falls under the floor − 10 dB) summed, or the sine fit's A²/2 |
| Harmonic power P_hk | Power of the k-th harmonic, at k·f0 folded into the first Nyquist zone, its bins summed; harmonics 2…H (H default 10, MATLAB's 6 shown in the convention line) |
| Noise power P_n | Everything else in the band except DC, the fundamental and harmonics 2…H, **spurs included**, with the excluded bins filled at the mean noise per bin of the bins outside every component (D9) |
| SNR | 10·log10(P_s / P_n) |
| SINAD (SNDR) | 10·log10(P_s / P_NAD), signal to everything else but DC: P_NAD = the bins outside every component + Σ P_hk + the fill only in the bins of DC, the fundamental and the harmonics left out (D48). A counted harmonic's bins hold their own noise, so P_NAD is P_n + Σ P_hk less the fill of those bins: no noise is counted twice |
| THD | 10·log10(Σ P_hk / P_s) (dBc) and its % |
| THD+N | the inverse of SINAD, in dB and % |
| SFDR | level of the fundamental minus the largest other detected component (harmonic or spur, D11, its bins' power; its peak bin beside it), in dBc; also in dBFS; "> X dBc" when none stands above the noise |
| ENOB | (SINAD − 1.76 dB + full-scale correction) / 6.02 dB, the correction 20·log10(FS / A_peak) shown and switchable; equals IEEE 1241's log2(FSR / (NAD_rms·√12)) when FS = FSR/2 |
| Noise floor / NSD / ASD | mean noise power per bin; per hertz: the noise-scale power per bin ÷ fs/N (= the amplitude-scale power ÷ ENBW·fs/N, D6); its square root; in V/√Hz, dBFS/Hz, dBm/Hz |
| Integrated noise | √(Σ noise PSD · Δf) over a band, in V rms |
| IMD2, IMD3, OIP3 | two tones f1, f2: products at f2 ± f1, 2f1 − f2, 2f2 − f1 relative to the tones; OIP3 = P_tone + (P_tone − P_IMD3)/2 in dB, the weaker tone and the stronger product |
| Two tones (D45) | P_s = P(f1) + P(f2); the distortion every product m·f1 + n·f2 of orders 2…H (H the Harmonics count, folded, the tones' harmonics included), dBc to the weaker tone; P_n as above without the products; SINAD = P_s / P_NAD with P_NAD as for one tone: unclaimed bins + counted products + fill · (DC's, the tones' and the left-out products' bins); THD+N its inverse; ENOB with A = √(2·P_s); SFDR to the stronger tone |

The sine fit (IEEE 1057, 3-parameter at a known f0, 4-parameter with f0 free) gives A, phase, offset and f0; its
residual's rms gives SINAD and ENOB independently of any window, as the standard's time-domain method.

## 2. Differences from other programs

MATLAB's rows are confirmed from its R2023a source and help (Signal Processing Toolbox 9.2) and reproduced by a numpy
port (`matlabLike` in `ref/metrics.json`) within 5.4·10⁻⁸ dB on every single-tone fixture; the rest is General
knowledge. Details and numbers: [notes-A2a.md](notes-A2a.md) §1.

| Program | What differs from §1 | Effect on the fixtures |
|---|---|---|
| MATLAB `snr`, `sinad`, `thd` | (`sinad` removes only DC and the fundamental before it refills, so it counts a harmonic's noise once, as the tool since D48.) Symmetric Kaiser β = 38 always (no rectangular for coherent records), mean removed, DC's lobe removed; each component's bins: the peak rolled down to the first local minimum on each side; f0 the power centroid; harmonics 2…6 ("6 including the fundamental"); harmonics past Nyquist are **noise** in `snr` and **ignored** in `thd` unless `'aliased'`; no overlap check; removed bins refilled with the median of the rest (no ln 2 correction, so SNR reads high by +0.007 dB at N = 65 536, up to +0.1 dB at 4096) | `tone-harm` SNR 88.45 (94.85 with `'aliased'`, = the tool with 6 harmonics); `tone-coh-12-m60` 15.33 (15.45 aliased, tool 15.45); with `'aliased'` a harmonic folding onto the tone gives THD 0 dB (`tone-overlap`) |
| MATLAB `sfdr` | Mean kept; the largest bin after DC and the fundamental, its rolled-down lobe's power: harmonics count, and on a spur-free record the "spur" is a noise bump of a few bins (no threshold) | THD and SFDR differ wherever the harmonics are under the noise: each program sums noise in its own bins (NOTE rows in A-MATLAB) |
| MATLAB `toi` | dB of the signal's unit² (no 50 Ω); mean of the two tones and of the two products, in dB | `two-tone` 29.99 against 43.00 dBm: 10·log10(1000/50) = 13.01 dB |
| scipy / numpy scripts | No standard routine: each script chooses its window and bins; the harness's numpy reference follows §1 (SINAD's P_NAD as D48 since BL330; before, P_n + Σ P_hk as the tool) | — |
| Oscilloscope FFTs (the owner's RTB2004) | Usually flat-top or Hann, peak per bin, often in dBm; no SNR or ENOB (General knowledge) | not compared |
| ADC evaluation software (TI HSDC Pro, ADI VisualAnalog/ACE) | Coherent captures, rectangular window, a set number of bins around DC and the tone, noise compensation (General knowledge, not confirmed: no manuals here) | not compared |

The page's convention line names where the tool's choice differs from MATLAB's ("10 harmonics, aliased ones folded;
MATLAB's `thd` uses 6 and ignores those past Nyquist unless 'aliased'"), so the visitor can match either.

## 3. Signals with a known answer

Generated by `scripts/harness/fft/fixtures/generate.mjs` (Node, fixed seed); the noise is added sample by sample, so
its power **as added** (not the nominal σ) is the truth the checks compare with. Each fixture writes a JSON sidecar
with its truth.

| Name | Content | Truth |
|---|---|---|
| `tone-coh-<bits>` | coherent sine, 8/12/16/24-bit quantised and ideal, N = 4096…2^20, amplitude −0.5…−60 dBFS | SNR, SINAD, ENOB from the added noise and the quantisation error computed sample by sample |
| `tone-nc-<δ>` | non-coherent sine, fractional offset δ = 1e-5…0.5 bins, true SNR 60, 96, 130 dB | SNR as added; the tone's f0 |
| `tone-harm` | sine with H2…H9 at −60…−130 dBc, phases random, some aliased past Nyquist, one non-harmonic spur | each harmonic's level, THD, SFDR |
| `tone-overlap` | a tone whose 5th harmonic folds onto the fundamental's bins | the overlap reported, THD without it |
| `tone-harm-noise` | a coherent tone (bin 401 of 4096, −1 dBFS) with H2…H10 at −50 dBc each in white noise 30 dB under it; for A-NAD's means also 256 records of 1024 samples made in the check (101.37 cycles, harmonics −60 dBc, noise 40 dB under) | SINAD and THD+N from the mean square of everything added to the tone (IEEE 1241's time-domain noise and distortion); the closed form −10·log10(10⁻³ + 9·10⁻⁵) = 29.626 dB beside it |
| `two-tone` | two tones with IMD2 and IMD3 products at known levels | IMD2, IMD3, OIP3 |
| `two-tone-noise`, `-nc`, `-welch` | two tones at −7 dBFS (bins 1999/2111 of 16384; 1999.37/2111.71; the same on 2^18 samples in 16 Hann segments), IM3 −80, IM2 −90, each tone's H2/H3 −85 dBc, σ 1e-4 | SNR, SINAD, ENOB of D45 from the components as added; numpy's D45 account (`ref-metrics.py`) equals it within ±0.05 dB |
| `noise-white` / `noise-pink` | Gaussian noise of known density, 1 M and 10 M samples, 32- and 64-bit | NSD, ASD, integrated noise over set bands |
| `tone-nonuniform` | a sine sampled at jittered times (SPICE-like), 2 M points | f0, level after resampling; no alias above −100 dBc |
| `interleave-4` | a 4-way interleaved ADC with offset, gain and timing mismatch | the interleaving spurs' positions and levels |
| `adc-codes` | integer codes (offset binary and two's complement) of a 14-bit ADC | as `tone-coh` |
| hostile | NaN, Inf, constant, all zeros, N of 1, 2, 3, prime N, 2^22 + 1 | no crash; the checks C1–C12 fire as listed |

Windows and the FFT are checked against vectors from scipy and numpy (`scripts/harness/fft/ref-*.py`, run with
`python -I`); MATLAB's numbers come from `ref-matlab.m` through `matlab -batch` where S0 finds the toolbox, stored as
JSON so the checks run without MATLAB.

## 4. Budgets

| ID | What | Signals | Budget |
|---|---|---|---|
| A-WIN | Every window equals scipy's `get_window(…, fftbins=True)` | N = 7, 8, 1025, 4096, 65 535; every window and parameter set | max \|Δ\| ≤ 1e-12 |
| A-FACTS | Coherent gain, ENBW, −3/−6 dB widths, scalloping, highest sidelobe | every window | equal to the exact DTFT (numpy) within the printed digit, and to Harris 1978 Table 1 within one printed unit (sidelobes 1 dB) except his documented misprints (notes-A2a.md §7), each within 0.005 of its exact value; one module for metrics and view (E2) |
| A-FFT | FFT of any length equals numpy's | N = 2^k, 3·2^k, 5·2^k, 15·2^k, primes up to 2^20 + 7 | rms relative error ≤ 1e-13·log2 N |
| A-SNR-C | SNR, SINAD, ENOB on coherent tones | `tone-coh-*`, N ≥ 4096 | within ±0.1 dB, ENOB ±0.02 bit |
| A-SNR-NC | SNR on non-coherent tones with the Auto window | `tone-nc-*`, true SNR up to 130 dB | within ±0.2 dB |
| A-SNR-W | SNR with each fixed window | `tone-nc-*` | within ±0.2 dB, **or** the check "leakage-limited" fires naming the window's limit L (dB) and the measured SNR is within ±0.2 dB of −10·log10(10^(−SNR_true/10) + 10^(−L/10)) |
| A-HARM | Harmonic levels, THD, SFDR | `tone-harm` | each harmonic ±0.05 dB, THD ±0.1 dB, SFDR ±0.1 dB; the spur found at its frequency ±0.5 bin |
| A-NAD | No noise counted twice on one tone (D48, BL330) | `tone-harm-noise` with 17 bins a component (the tone-bins convention at ±8) and with one bin each; numpy's account and numpy's 4-parameter sine fit on the same record; the mean of 256 records of 1024 samples with 4-term Blackman–Harris, Hann and Auto | SINAD ±0.05 dB of the record's time-domain noise and distortion (rectangular and coherent the bins sum to it exactly but for DC's and the tone's, whose fill scatters by 0.008 dB), THD+N = −SINAD, ENOB ±0.01 bit, SNR ±0.1 dB; numpy's account ±0.05 dB; the tool within ±0.05 dB of the sine fit's residual; each mean within ±0.1 dB (six standard deviations of the mean of 256). P_n + Σ P_hk reads 0.29 dB low on the first and 0.20–0.44 dB low on the means |
| A-NOSPUR | No false spurs | `tone-coh-*` and `tone-nc-*` without spurs | SFDR within 1 dB of the peak-bin value; no sidelobe reported as a spur (where C10 "leakage-limited" fires, the skirt is everywhere: then only no sidelobe reported as a spur or harmonic) |
| A-F0 | Reported tone frequency | `tone-nc-*` at SNR ≥ 60 dB | within 1e-3 bin for every window, within 1e-5 bin with the sine fit; never the typed hint (E12) |
| A-SINE | IEEE 1057 sine fit | `tone-*` | A, offset within 1e-6 relative, f0 as A-F0, SINAD from the residual within ±0.1 dB of truth |
| A-DENS | NSD, ASD, integrated noise; every Y unit's conversion | `noise-*`, Welch with K ≥ 64 | NSD ±0.1 dB; conversions exact to 1e-12 |
| A-LEVEL | A tone's peak on the plot (D6) | full-scale tone, every window, δ = 0 and 0.5 | 0 dBFS ±0.01 dB at δ = 0; the scalloping of the window at δ = 0.5 ±0.05 dB |
| A-WELCH-TONE | A tone's level and frequency on a Welch average (U7d, BL320) | `tone-welch-<δ>-<weak\|strong>`: 30 µVpk (16.5 dB under the total noise, the bench's T2) or 30 mVpk in 200 nV/√Hz, 2^20 samples in 32 segments of 62 500; Auto, Hann, 4-term Blackman–Harris | level ±0.2 dB, f0 ±0.1 bin of the segment at δ = 0, 0.23 and 0.5 |
| A-WELCH-COH | No false coherence (U7d, BL321) | the same, `tone-weak-dft-0.23`, `tone-nc-0.25-96`, `tone-nc-0.5-96` | `tone.isCoherent` only when \|δ\| ≤ 0.0551 (every segment then has whole cycles), a strong tone at δ = 0 coherent; the Cycles row on Welch says "Cycles per segment (M)" |
| A-LEVEL-LOW | A weak tone on one DFT (U7d) | `tone-weak-dft-0.23` (2^18 samples, as A-WELCH-TONE's weak tone) | level ±0.2 dB, f0 ±0.1 bin |
| A-NOISE-COH | No coherent claim without a tone (U7e, BL325) | white noise alone (σ 1 mV) at seeds 1–8 on one DFT of 8192 (Auto, Rectangular, Hann) and 1–4 on Welch of 2^16 (Auto, Hann); the SPICE var-step example with the band 0–100.77 kHz (Auto, Rectangular, Hann, BH4, flat top), whose in-band peak is the tone's skirt | `tone.isCoherent` false in every reading (Hann and BH4 read "6 coherent" on the skirt before); every tone row unchanged |
| A-IMD | IMD2, IMD3, OIP3 | `two-tone` | ±0.1 dB |
| A-TWO | The two-tone noise account (D45, U7h) | `two-tone-noise` (Auto, Rectangular), `two-tone-nc` (Auto, Hann, BH4), `two-tone-welch`; the Two-Tone example in closed form (its noiseless polynomial projected, σ nominal); `two-tone-noise` at H = 3, 5, 10 and with either tone 0.01 dB stronger | coherent: SNR, SINAD ±0.1 dB, ENOB ±0.02 bit; non-coherent: SNR ±0.2, SINAD ±0.1, ENOB ±0.02; Welch: SNR, SINAD, IMD3 ±0.2 dB; example: SNR 91.48 ±0.2, SINAD 69.24 ±0.05, ENOB 11.861 ±0.01, its 10 products ±0.05 dB, both tones' cycles 919 and 967 coherent; THD+N = −SINAD; the order sweep within 0.03 dB; the swap within 0.01 dB and the same pair of cycles |
| A-RESAMPLE | Resampled non-uniform records | `tone-nonuniform` | level ±0.05 dB; alias products under −100 dBc |
| A-MATLAB | The same numbers as MATLAB where the conventions are set to match (6 harmonics against `snr`/`thd` with `'aliased'`; THD and SFDR only where every counted harmonic stands above the noise) | `tone-*`, `two-tone` | ±0.1 dB, or the difference explained in §2; the numpy port equals MATLAB within 1e-6 dB (SNR < 250 dB) |
| A-ILV | Interleaving spurs: offset at k·fs/M, gain and timing at ±f0 + k·fs/M | `interleave-4` | each at its predicted bin (±0.5 bin when not coherent), level ±0.05 dB |
| A-PLOTTER | The plotter's harmonic table and the FFT tool agree (E44) | `tone-harm` sent through Send to FFT | identical numbers (one core, D4) |
| A-READ | Every format gives the same samples as the plotter's reader | the plotter's format fixtures | bit-identical |
| A-EXPORT | Numbers in CSV, JSON, LaTeX, Markdown and the report equal those shown (E2a: every string the page shows, read back from CSV, JSON, LaTeX, Markdown and the Compare CSV and LaTeX by a reader of each format, equals what the page's own functions give, in English and Norwegian; raw values in CSV and JSON exactly the engine's; a hostile name read back whole; group `report`, check-report.mjs. E2b: the report's PDF, read by pdf.js, and HTML, read by its `data-k` cells, on every fixture in EN and NB, the PDF's sub- and superscripts and thin spaces normalised on both sides and the rows its one-page fit cuts named by the pointer line with their count) | every fixture, EN and NB | identical strings at the shown precision |

## 5. How it is checked

`npm run check` in `scripts/harness/fft/` compiles `lib/dsp/` and `lib/fft/` as the site's unit tests do, runs every
fixture through the same entry the worker uses (`runAnalysis` today), and prints one table: budget, fixture, value,
truth, difference, PASS / FAIL / XFAIL (expected failure with its finding id). The unit tests under `lib/**/*.test.ts`
keep a small fast subset (one fixture per budget) so `npm run verify` and CI catch a regression without the harness.
