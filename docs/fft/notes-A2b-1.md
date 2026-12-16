# FFT tool: notes from A2b-1 (the tone metrics made right)

An engine step: notes-A2a's rules (D7–D11) built into a shared core on plain arrays, `analyze.ts` split by stage, the
leakage-limited check, and the IEEE 1057 sine fit. No page change; the page and the worker read the same `runAnalysis`
result, with four new fields.

## What changed

- **lib/dsp/** (shared, for the plotter in A2b-2): `noise.ts` (median ÷ c(ν), Welch ν, selection, χ² survival, the
  spur threshold), `metrics.ts` (`windowResponse`: W(j − frac) for every j from one FFT of the modulated window;
  `RegionRule`; `measureTone`: DC, tone, tone 2, harmonics, floor, local floor, spurs, fill, SNR/SINAD/THD/SFDR,
  leakage left and its limit, `measureAt` for IMD and interleaving products), `tone.ts` (`sineFit3`, `sineFit4`,
  `kaiserBetaForSidelobe`, `kaiserEnbw`). Tests `metrics.test.ts`, `tone.test.ts` (fast, synthetic tones).
- **lib/fft/metrics/** split (E43): `analyze.ts` (entry, 12.9 kB), `record.ts`, `spectrumStage.ts`, `tone.ts`,
  `measure.ts`, `twoTone.ts`, `report.ts` (checks), `metricsList.ts`. No function over 107 lines.
- **Result** (`lib/fft/types.ts`): `conditions` (estimator, transform and record length, segments, window, Kaiser β,
  `windowReason` {id 'fixed' | 'auto-coherent' | 'auto-kaiser', leakageDbc, marginDb, sidelobeDb}, ENBW, ν, band,
  harmonics, fill, floor {perBin, fewBins, spurFactor, falseAlarm}, tone {estimator, coherentBy, δ, σ_δ, leakageDbc,
  fit converged/iterations/samples, hintStart}), `sineFit` (f0, A, offset, phase, SINAD, iterations, converged,
  samples), `leakage` {power, limitDb, fires}, `noise` (floor, fill, P_n, bins, thdIncludesNoise, snrCapped,
  sfdrBound, sfdrPeakBinDbc). HarmonicInfo adds `counted`, `underNoise`, `leftOut`, `bins`; SpurInfo adds `bins`,
  `peakBinDbc`; CheckResult adds `name` and `action` (`CheckAction`: window-auto, coherent-setup, harmonics-count,
  full-scale, two-tone, resample, record-clean). `result.setup.windowParams` are now the ones used (Auto's β).
- **Defaults**: noise fill on (D9); `coherenceTol` is no longer read (kept so saved settings load).
- **Checks**: C1 (not coherent by D7) is info unless C10 fires; **C10 is the leakage-limited check** (`name:
  'leakage-limited'`, params window, sidelobeDb, floorDbc as today's text reads them, plus `limitDb`). The id stays C10
  so the page's words still show; they do not name the limit yet (page step). C5 fires on overlaps only. "Few bins" and
  "sine fit did not converge" are in `conditions` (no new check ids: no words for them in this step).
- **lib/dsp/estimate.ts** (`SpectrumFacts`, `estimateTone`, `measureSpectrumTone`): the tone and the measurement of a
  spectrum, called by the FFT tool's `metrics/tone.ts` and `measure.ts` and by the plotter's `harmonics.ts`.
- **lib/plotter/harmonics.ts** (the plotter half of A2b-2, brought forward by the coordinator; E44): `harmonicTable`
  (one optional trailing `record` argument) and `harmonicsSl` measure with `estimate.ts` and `metrics.ts`; `refineLog`
  and `refineHann` and the table's own bin sums are gone. Exported names, signatures and the table's shape are kept;
  `overlapped` is 'dc', 'fundamental' or 'harmonic' (a harmonic at Nyquist reads 'harmonic'); `spur` is null when no
  component stands above the noise (SFDR is then the bound). The complex plan, the tone with its sine fit and the
  measurement each take a step of their own.
- **Harness**: A-SNR-W judges "within ±0.2 dB, or C10 fires and the SNR is within ±0.2 dB of the truth combined with
  its limit"; A-F0 has a sine-fit row; A-SINE has a row per `tone-*` fixture (f0 judged at SINAD ≥ 60 dB as A-F0);
  A-NOSPUR accepts "C10 fires and nothing detected" (accuracy.md §4 says so now); A-ILV is ±0.05 dB and in `order`;
  A-MATLAB compares with `snrAliased`/`thdAliased` (plain `thd` where the tool leaves an overlapping harmonic out);
  REF "port = MATLAB" (144 figures, largest 5.4e-8 dB).

## The A table

| | PASS | FAIL | XFAIL | XPASS | NOTE | rows |
|---|---|---|---|---|---|---|
| before (169e1f0) | 202 | 0 | 73 | 0 | 32 | 307 |
| after | 278 | 0 | 19 | 0 | 32 | 329 |

A-SNR-C, A-SNR-NC, A-SNR-W, A-HARM, A-NOSPUR, A-F0, A-SINE, A-IMD, A-ILV, A-MATLAB and A-PLOTTER all PASS. Auto picks Kaiser β
14.7 / 19.1 / 23.3 at 60 / 96 / 130 dB and rectangular for `tone-nc-0.00001-60` (coherent by leakage), as A2a
predicted; every `tone-nc` within −0.045…+0.067 dB. A-SNR-W: Hann, Blackman, Blackman–Harris, Kaiser, Tukey within
0.05 dB; rectangular, Hamming, Chebyshev, Gaussian, Nuttall, flat-top, Bartlett and Welch fire C10 and sit within
−0.059…+0.020 dB of the combination. Sine fit: f0 within 3.1e-6 bin at 60 dB, A and offset ≤ 7.5e-8 at 96 dB and up,
SINAD within 0.001 dB, 1–3 iterations. Remaining XFAIL: A-LEVEL ×12 (**A2b-2**), A-RESAMPLE (E26),
A-READ (E22, E20, A3), A-EXPORT (step E2), SEC (E38, E47). The UI areas window, coherent, today: PASS 35, FAIL 0,
XFAIL 7 (unchanged).

## Speed (Node, `runAnalysis`, 2^20 samples, 16 runs, three alternating rounds)

| Record | before (median / min) | after (median / min) |
|---|---|---|
| coherent tone, Auto → rectangular | 158–176 / 145–148 ms | 156–187 / 131–140 ms |
| tone 0.3 bin off, Auto | 185 / 158 ms (Blackman–Harris) | 209 / 149 ms (Kaiser) |

Within the 30 % (the coherent case is no slower). The 4-parameter fit takes about 10 ms at 2^20 (2–3 passes of about
3 ms after a 3-parameter pass), so it runs on the whole record without slicing; Welch fits its first 2^20 samples.
The spur rule's local medians (a grid every 256 unclaimed bins, exact medians only at bins over half the threshold)
take about 15 ms at 2^20; a grid every 64 took 60 ms. A non-coherent record adds one complex FFT of N (the tone's
response) and one real FFT (DC's), both outside the counted progress.

## Where notes-A2a was read one way (not new rules; say so if another reading is wanted)

1. **Harmonics "under the noise"** compare with D11's local floor at the harmonic, not the global floor: with the
   global one, a Hamming record's harmonics in the leakage skirt were "detected" (E13's failure under another name).
2. **Overlap** (E15) is "the main lobes meet" (centres within twice the lobe), not "any shared region bin": with the
   region cap of N/64, a leaking window's skirt covered H2 and left a −40 dBc harmonic out of THD (THD −49.6 instead
   of −39.5 dB). A harmonic that does not overlap takes the unclaimed bins and the other components' skirt bins of its
   region; the tone's power is then summed over what it keeps.
3. **Regions of harmonics, spurs, IMD and interleaving products** use the tone's response, scaled to their own peak bin
   ("scaled to their peak bin", §4); DC uses the frac-0 response.
4. **A typed window** has no Kaiser-30 pass: its own spectrum is pass 1 (δ, floor, P_s from fitToneBin and the exact
   response). Auto in Welch mode runs a full Welch average with Kaiser β 30 first (twice the Welch time for Auto).
5. **The sine fit's last step** (|Δω| < 1e-13·ω) is used as the 3-parameter solve at the final ω, its residual from
   the normal equations (Σr² − Δᵀ·Jᵀr): equal to rounding, two passes fewer.
6. **SFDR with nothing detected** is the tone's peak bin over the largest unclaimed bin (a peak-bin bound).

## For A2b-2 and the page steps

- **The plotter's table against the FFT tool and the truth.** A-PLOTTER `tone-nc-0.25-96` (four windows): before, the
  plotter's f0 was off the FFT tool's by 3.1e-3 bin (Blackman–Harris), 8.8e-8 (Hann), −0.5 (rectangular: Hann's
  formula on a rectangular spectrum) and 0.14 (flat-top), and its THD by 1.486, 3.142, 1.001 and 2.722 dB; now both
  are 0 (one core), and f0 is the sine fit's, within 1.2e-8 bin of the truth. A-PLOTTER `tone-harm` stays 0. The
  plotter harness's checks (bode, align, spectrogram; `NODE_PATH` to the FFT harness's node_modules, no install):
  7 PASS, 3 NOTE as in A1b; the N7a table on its known harmonics reads THD −39.547 dB (error 0.0000) and SFDR 40.000 dBc
  at H2, the same digits as before; the 2^16 harmonics job takes 10 steps, longest 3.8 ms warm (A1b: 7, 1.89 ms); its
  first, cold run had a 13.7 ms step, which the check's retry absorbs (16 ms before the table was split in three).
  `lib/plotter/spectrogram.test.ts` passes unchanged (its 1e-9 dB identity with the FFT tool holds again).
- `miniFft.ts` (the docked live spectrum) is still the plotter's own radix 2: A2b-2.
- Page: the window chip from `conditions.windowReason` ("Kaiser β 19.1: sidelobes −147 dB, 10 dB under the noise
  floor" / "Rectangular: coherent (leakage −118 dBc, 20 dB under the noise)"); C10's words with `{limitDb}`; buttons
  from `check.action`; "≤" for `underNoise` harmonics; the reason of `leftOut` harmonics; `conditions` in exports.
- Left: Harris's `except` map (notes-A2a §7, the NOTE rows), D6 amplitude scale (A-LEVEL), CZT units, the Coherent
  setup search (E18) and the record fit of `coherent.ts` on `sineFit4` (E19, in part).
