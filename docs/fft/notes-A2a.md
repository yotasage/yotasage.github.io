# FFT tool: notes from A2a (metric definitions and reference behaviour)

A research step: every rule A2b implements, with its formula, its constants and the fixture that checks it. Scripts
for the studies were run with numpy 2.4.4 / scipy 1.17.1 (`python -E -P`) on the harness fixtures (`npm run fixtures`)
and are not kept, except the MATLAB port, which went into `scripts/harness/fft/ref-metrics.py` (below). Sources:
MATLAB R2023a's own help text and source (`help snr`, `snr.m`, `sinad.m`, `thd.m`, `sfdr.m`, `toi.m`, `bandpower.m`,
`+signal/+internal/getToneFromPSD.m`), read on the workstation: **confirmed**. IEEE Std 1241 and 1057 were not at
hand: what is said of them is **General knowledge**, as is everything about Harris (1978) beyond his printed figures.

## 1. Definitions and MATLAB's behaviour

**IEEE 1241 / 1057 (General knowledge).** accuracy.md §1 stands with three corrections, made there: noise P_n is
everything in the band except DC, the fundamental and harmonics 2…H, **spurs included** (so SINAD = P_s/(P_n + ΣP_hk),
not "+ spurs" again); NSD is the noise-correct power per bin ÷ (fs/N), or the amplitude-scale power ÷ (ENBW·fs/N);
OIP3 = P_tone + (P_tone − P_IMD3)/2 in dB. ENOB = (SINAD − 1.76 + 20·log10(A_FS/A))/6.02 equals 1241's
log2(FSR/(NAD_rms·√12)) when A_FS = FSR/2. The 1057 3- and 4-parameter fits are as `ref-metrics.py` has them.

**MATLAB (confirmed from source).** `snr`, `sinad`, `thd` and `toi` remove the mean; `sfdr` does not. All use a
**symmetric** `kaiser(n, 38)` (first null 12.1 bins, highest sidelobe −305.6 dB: research.md §7's "under −250 dB" holds),
a one-sided PSD, DC doubled and its lobe removed. A component's bins come from `getToneFromPSD`: the largest bin (the
fundamental) or the largest of the bins next to k·F (a harmonic), **rolled down to the first local minimum** on each
side; its power is df·Σ; its frequency the power centroid. Harmonics k = 2…6 by default ("6 including the
fundamental"); past Nyquist they are **noise** in `snr` and **ignored** in `thd` unless `'aliased'` folds them; no
overlap check (with `'aliased'`, `tone-overlap`'s H5 on the fundamental gives `thd` 0 dB). Removed bins are refilled
with the **median** of the rest (not ÷ ln 2: they read 1.59 dB low, so SNR reads high by about +0.007 dB at N = 65 536 and up to +0.1 dB at
4096: `tone-coh-8` +0.078) capped by the original PSD, then integrated as df·Σ. `sinad`: everything but DC and the fundamental. `sfdr`:
fundamental's lobe power over the lobe power around the largest remaining bin: harmonics count, and with no spur it
is a noise bump's few bins (no detection threshold). `toi`: in dB of the signal's own unit² (no 50 Ω), the mean of
the two tones and of the two products in dB.

**The port.** `ref-metrics.py` now writes `matlabLike` (snr, sinad, thd, sfdr, snrAliased, thdAliased) per fixture;
`ref-matlab.m` adds `snrAliased` and `thdAliased`. The port equals MATLAB within **5.4·10⁻⁸ dB** on all 25 single-tone
fixtures (SNR under 250 dB; `tone-overlap`'s 292 dB is round-off). Every MATLAB difference is therefore explained:

| Row | MATLAB | Tool / numpy | Why |
|---|---|---|---|
| `tone-harm` snr | 88.455 | 94.850 | H5–H9 fold past Nyquist: noise to `snr`; `snr(…,'aliased')` = **94.850** |
| `tone-coh-12-m60` snr | 15.325 | 15.447 | H5 past Nyquist; `'aliased'` = **15.449** |
| THD, SFDR NOTE rows | e.g. −130.0 | −140.4 | harmonics under the noise: each program sums noise in its own bins (MATLAB's rolled-down lobe of ~25 bins); MATLAB's SFDR is a noise bump |
| `two-tone` toi | 29.99 | 43.00 dBm | 10·log10(1000/50) = 13.01 dB |

**For A2b:** compare the tool's 6-harmonic SNR and THD with `snrAliased`/`thdAliased` (the two XFAIL A2a rows pass
then: 0.000 and 0.002 dB); compare THD and SFDR only where every harmonic counted is detected (§5 below), else keep
the NOTE with the words "under the noise"; add a REF row "port = MATLAB" (|Δ| ≤ 10⁻⁶ dB, SNR < 250 dB).

## 2. The noise floor estimate

- **Rule:** floor per bin = median of the band's unclaimed bins ÷ c(ν); ν = 2 for one periodogram (c = ln 2), ν =
  2·K_eff for Welch with K_eff = K/(1 + 2·Σ_{j=1}^{K−1}(1 − j/K)·ρ(j)²), ρ(j) the overlap correlation at shift j
  (`overlapCorrelation` in windowFacts.ts; only j = 1 matters at ≤ 50 % overlap); c(ν) = (1 − 2/(9ν))³ (Wilson–Hilferty)
  for ν > 2. Used for thresholds (D7, D8, D11). The **noise power** itself uses the mean (§5, D9).
- **Bias:** none for χ² bins: on `noise-white-1M` (16 records of 65 536) median/ln 2 − mean = +0.001 dB (rect), +0.005
  (Hann), +0.010 (Kaiser 19), +0.006 (Kaiser 30). Welch with Hann 50 %: measured median/mean 0.9163, 0.9740, 0.9918 for
  K = 4, 16, 64 against Wilson–Hilferty 0.9157, 0.9782, 0.9945 (within 0.02 dB).
- **Bins needed:** relative SD of median/ln 2 ≈ 1.44·√(ENBW/M) (measured 0.026 dB rect, 0.072 dB Kaiser 19 at M =
  32 767). Thresholds need ±1 dB: M ≥ 64·ENBW bins; below that, use every band bin and say "few bins" in the checks.
- **Clamp:** floor ≥ P_s·10⁻³⁰ per bin (float64's reach; noise-free records otherwise give 300 dB SNRs and round-off
  "spurs" at −314 dBc on `tone-harm`). SNR above 250 dB is shown as "> 250 dB (no noise in the record)".

## 3. D7: coherence by leakage

- **Rectangular leakage at offset δ (bins):** P[k] = P_s·sin²(πδ)/(N²·sin²(π(k − f0)/N)) ≈ P_s·sin²(πδ)/(π·(k − f0))²;
  total outside the tone's bin L = P_s·(1 − sinc²δ) ≈ P_s·π²δ²/3.
- **Refinement of D7:** "10 dB under the floor" per bin is too strict to test (the offset's own noise is
  σ_δ = √(3·ENBW/(π²·SNR·N)) is 1.2 × that limit for the rectangular window) and 10 dB under the **total** noise is too loose (+0.41 dB of error).
  **Rule:** coherent iff L ≤ 0.01·P_n (20 dB under the total noise: bias ≤ 0.043 dB) **or** |δ| ≤ max(3σ_δ, 10⁻⁹),
  **and** (U7d) 1 − sinc²δ ≤ 0.01 (|δ| ≤ 0.0551 bin: a tone under the total noise passed the first branch at any δ);
  then f0 is the integer bin and the tone is one bin. δ comes from `fitToneBin` on the first-pass Kaiser 30 spectrum
  (§4), not from the 4-parameter fit, which harmonics bias (δ = −1.0·10⁻⁷ on noise-free `tone-harm`, within A-F0's
  1e-5 but 100 × σ). P_n = floor·(N/2) from that pass.
- **Checks:** every `tone-coh-*`, `adc-codes-*`, `tone-harm`, `tone-overlap` coherent; `tone-nc-1e-5-60` coherent
  (L is 35 dB under P_n) and right (59.992 vs 59.994); every other `tone-nc` not. E10's δ 1e-4 at 96 dB: L/P_n = +21 dB.
- **Coherent setup search (E18):** target δ_max = √(0.03/π²)·10^(−SNR/20) = 0.0551·10^(−SNR/20) cycles with SNR =
  6.02·b + 1.76 dB, i.e. **leakage ≤ −(6.02·b + 1.76) − 20 dBc** (total, independent of N): 8 bits 1.8e-4 cycles,
  12 bits 1.1e-5, 14 bits 2.8e-6, 16 bits 6.9e-7 (−118 dBc), 24 bits 2.7e-9. `leakageDbc` must be this total
  10·log10(1 − sinc²δ).

## 4. D8: the tone's bins and the Auto window

- **Leakage of a component** (both images, as the spectrum adds them in power near the tone):
  L[k] = P_c·|W(k − f)|²/(N·S2), all bins in **one FFT** of the modulated window: |W(j − frac)| = |FFT_j(w·e^{2πi·frac·n/N})|
  (`dtftMag` per bin is O(N) each; this is O(N log N) for all). Values under 10⁻³⁰·max are zero.
- **Region rule:** bins from the peak outward to the **last** bin within the cap where L > floor/10, never fewer than the
  main lobe (⌈first null⌉ − 1 bins each side); the cap is max(lobe, N/64) per side. DC the same from bin 0 with P_c =
  P[0]·N·S2/S1² (one image, mean not removed). Harmonics from their folded centre, scaled to their peak bin.
- **Auto:** (1) pass 1 with Kaiser β = 30 (KAISER_BETA.max): floor_1 from §2 outside DC ±12 and the tone ±12 bins;
  (2) coherent by §3 → **rectangular**; (3) else the needed sidelobe SL = 10·log10(P_s/(ENBW_β·floor_1)) + 10 dB (the
  tone's peak bin is P_s/ENBW in the noise-correct scale), β from **Kaiser & Schafer (1980)**: 0 for SL < 13.26;
  0.76609·(SL − 13.26)^0.4 + 0.09834·(SL − 13.26) to 60 dB; 0.12438·(SL + 6.3) above; three rounds (ENBW depends on β),
  clamped to [0, 30]. Measured: the formula gives the exact highest sidelobe's β within 0.06 up to β 24 (−188 dB) and
  0.42 at β 30 (−238 dB, conservative). **Kaiser only**: its β is continuous, so the main lobe (first null
  √(1 + (β/π)²) bins) is never wider than the floor needs, it reaches −238 dB at β 30 where a 7-term Blackman–Harris
  stops at about −180 dB with a similar 7-bin lobe, and it is MATLAB's family. The chip: "Kaiser β 19.1: sidelobes
  −147 dB, 10 dB under the noise floor" or "Rectangular: coherent (leakage −118 dBc, 20 dB under the noise)".
- **Results (A-SNR-NC):** Auto picks β 14.7 (60 dB), 19.1 (96 dB), 23.3 (130 dB) on N = 65 536; every `tone-nc-*`
  within **−0.045…+0.067 dB** of the truth; `tone-coh-*` and `adc-codes-*` rectangular within 0.015 dB.
- **Leakage-limited (fixed windows):** leakage left in the unclaimed bins U from the **complex** model with the fitted
  amplitude and phase, X[k] = c·W(k − f0) + c*·W(k + f0), c = (a − ib)/2 (far from the tone the two images interfere
  coherently: a power sum is wrong by +3 dB to −∞ there). L_u = Σ_U 2|X|²/(N·S2). Fires when L_u ≥ 0.047·P_n (0.2 dB),
  with **limit = 10·log10(P_s·M_U/(L_u·M))**, M band bins, M_U unclaimed (the fill spreads the leakage over the
  claimed bins too). On 5 `tone-nc` fixtures × 13 windows (65 rows: rectangular, Hann, Hamming, Blackman,
  Blackman–Harris, Nuttall, flat-top, Kaiser 14, Chebyshev 100, Gaussian 0.4, Tukey 0.5, Bartlett, Auto) every row is
  within ±0.2 dB of the truth or fires with the measured SNR within **−0.058…+0.160 dB** of
  −10·log10(10^(−SNR_true/10) + 10^(−limit/10)). The region growth alone rescues Hann, Blackman and Tukey at 96 dB (E11's
  33–58 dB readings become 96.0).
- **For A2b:** A-SNR-W's budget becomes that combination (accuracy.md §4).

## 5. D9 fill, D10 tone estimator, D11 spurs and harmonics

- **D9:** fill density = mean of the unclaimed bins outside spur regions; P_n = Σ_{unclaimed band bins} P + fill ×
  (claimed band bins: DC, tone, harmonics, overlaps). Spurs count once, at their own bins. `tone-harm` reads 95.000 dB
  (its only noise is the −95 dBc spur) instead of 94.850 (spur smeared into the fill). Nyquist's bin has weight 1.
- **D10:** peak bin of the pass-1 spectrum → `fitToneBin` (exact response) → **4-parameter fit** (IEEE 1057) by
  Gauss–Newton on the normal equations: columns cos ωt, sin ωt, 1, t·(−a sin ωt + b cos ωt) with t = (n − (N − 1)/2)/N
  centred, sums in Float64 (pairwise or Neumaier), cos/sin by an angle recurrence re-seeded every 1024 samples; stop when
  |Δω| < 10⁻¹³·ω, at most 8 iterations; then the 3-parameter solve at the final ω gives a, b, offset, and the residual's
  mean square gives SINAD_fit. Seen: 1–5 iterations from a start within 0.5 bin. If the step grows, the residual rises
  or 8 iterations pass: keep `fitToneBin`'s f0 and say "sine fit did not converge". Record: the analysed record itself
  (≤ FFT_N.max = 2^20 samples, an estimated 10 ms per iteration in JS, so ≤ 100 ms in 8-ms slices, inside B-SETTING's 250 ms);
  Welch mode fits the first 2^20 samples and labels it. Fit SINAD equals the truth within 0.003 dB on `tone-nc-*` at 96
  and 130 dB. The f0 hint only picks the starting bin (E12).
- **D11 spurs:** candidates are unclaimed bins with P > q·floor_loc. floor_loc = median of a 513-bin window of
  unclaimed bins **shifted inside the band at the edges** (padding the edges with the last value gave false spurs at
  bin 32 734 in 5 of 16 white records) ÷ c(ν). q = −ln(p)·(1 + 3·1.44·√(ENBW/513)) with p = 0.001/M_U (false-alarm
  probability 0.1 % per record; the second factor covers the local floor's own error; for ν > 2 use the χ² survival
  with even ν, Σ_{j<ν/2} e^{−x/2}(x/2)^j/j!, inverted by bisection). Each spur's region by §4 at its own level, minus
  claimed bins. Replaces "3σ of the log-noise", which is 14.2 dB above the mean for ν = 2 but only 1.6 dB at ν = 128
  (dozens of false spurs per record). Checks: no false spur on 64 white records (4 windows) and on every `tone-nc` with Auto;
  `tone-harm`'s spur at bin 5000 at −95.000 dBc; the quantisation spurs of `tone-coh-8` (−66.7 dBc) are real.
- **SFDR:** P_s over the largest **detected** component's region power (harmonics and spurs), dBc and dBFS, with its
  peak-bin value beside it; with none detected, "SFDR > X dBc (no spur above the noise)", X from the largest unclaimed
  bin. (D11 said "against the peak bin": the region power is exact at any δ, the peak bin is low by up to the window's
  scalloping; both are shown.)
- **Harmonics:** H default **10** (H2–H10), MATLAB's 6 in the convention line. Folded with `foldFrequency`; labelled
  "H5, aliased from 616.3 kHz (zone 2)". At DC or Nyquist: "at DC" / "at Nyquist", left out. A region sharing bins with
  DC, the fundamental or an earlier harmonic: "overlaps H2" (or "the fundamental", "DC"), left out of THD and SINAD's
  harmonic sum, its bins claimed (filled). Under the noise when its region power < floor·m·(1 + 3√(ENBW/m)) (m bins):
  shown as "≤ X dBc", still summed (IEEE, MATLAB), and THD says "includes noise". Coherent quantised records keep
  their single-bin truths (`tone-coh-16` THD −134.99 = truth).

## 6. D6: plot scaling

- **Amplitude scale** (default for dBFS, dBV, dBm, V): P_amp[k] = 2|X[k]|²/S1² (1× at DC and Nyquist), so a tone of
  peak A reads A²/2 at δ = 0 whatever the window, and lower by the scalloping |W(δ)|/S1 elsewhere. dBFS =
  10·log10(P_amp/(A_FS²/2)). Checked: Kaiser 19 on `tone-nc-1e-5-96` reads −0.5000 dBFS (truth −0.5000), on
  `tone-nc-0.5-96` −1.0352 = −0.5000 − 0.5352 scalloping (Δ 4e-7 dB); rectangular at δ 0.25 Δ 1e-3 dB (the other image).
  Axis: "Tone level, dBFS (peak-calibrated, window: …)".
- **Noise scale** (ASD, NSD, "Power per bin"): P_nc = 2|X|²/(N·S2) = P_amp/ENBW; NSD = P_nc/(fs/N) = P_amp/(ENBW·fs/N).
  Checked on `noise-white-1M`: both forms within 0.014 dB of the truth. Axes: "Noise density, dBFS/Hz (ENBW
  corrected)", "V/√Hz"; "Power per bin, dBFS (noise-calibrated, ENBW 2.56 bins)".

## 7. Harris (1978) Table 1, the NOTE rows

Exact values at N = 4096 (numpy, the tool's periodic windows), against the figures in `check-dsp.mjs`. Sidelobes are
printed in whole dB (Bartlett −26.5 → −27, Hamming −42.7 → −43): tolerance 1 dB. The rest:

| Row | Harris | Exact | Verdict for A2b |
|---|---|---|---|
| Bartlett 6 dB width | 1.78 | 1.772 (tool 1.769) | rounded up: PASS within 0.015 |
| Hamming scalloping | 1.78 | 1.751 (analytic: 20·log10(0.54/(0.54·2/π + 0.23·4/(3π)))) | exception: misprint |
| Blackman 3 / 6 dB | 1.68 / 2.35 | 1.644 / 2.299 (same at N = 64) | exception: both 2.2 % wide |
| Blackman–Harris 6 dB | 2.72 | 2.666 | exception: 2.0 % wide |
| Chebyshev 60 dB sidelobe, scalloping | −60, 1.44 | −56.62, 1.421 | exception: −60 is the symmetric window's design ripple (scipy `chebwin(M)`: −60.000 for any M); the periodic window, `chebwin(N + 1)` without its last point, has −56.6 at 4096, −55.1 at 64 |
| Gaussian α 2.5 / 3.0 | all six | −43.25, 0.495, 1.446, 1.373, 1.921, 1.580 / −56.07, 0.417, 1.702, 1.604, 2.259, 1.163 | exception: his CG, ENBW, widths and scalloping fit σ ≈ 0.417 / 0.346 of the half length (α ≈ 2.40 / 2.89), his sidelobes neither; cause unknown without the paper |

**For A2b:** give HARRIS entries an `except` map {figure: [exact, reason]}; the row is PASS when every other figure is
within one printed unit (sidelobe 1 dB, Bartlett's 6 dB 0.015) and each excepted figure is within 0.005 of its exact
value; the reason goes in the detail. No NOTE left.

## 8. Interleaving spurs

Offset spurs at k·fs/M, gain and timing spurs at ±f0 + k·fs/M (M channels), measured like harmonics (region power).
Budget **A-ILV: level ±0.05 dB** (as A-HARM: the same region measurement; S1a's ±0.1 dB was a placeholder) and the
position at the predicted bin (±0.5 bin when not coherent). Today 4e-12 dB on `interleave-4`. **For A2b:** rename the
`A-ILV*` rows to `A-ILV` with ±0.05 dB, and put `A-ILV` in `order` in `lib.mjs` (it skips `A-ILV*` today).

## 9. Left for later

The 4-parameter fit's harmonic bias (10⁻⁷ bin at −60 dBc H2) could be removed by fitting the harmonics too
(multi-harmonic fit); not needed for any budget. IEEE 1241's own fill recommendation, HSDC Pro's and VisualAnalog's
defaults stay unconfirmed (no texts here).
