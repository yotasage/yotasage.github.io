# X1d: B-OPEN-WAV under budget

Step X1d of the FFT plan ([status.md](status.md), research [notes-X1-research.md](notes-X1-research.md) §5). Decision
**D46** ([decisions.md](decisions.md)). An engine step: nothing on the page changed.

## Measurements

`npm run perf` (`next build` + `next start` on 3029, Edge 158, Ryzen 9 7950X), `B-OPEN-WAV`: the 40 MB float32 WAV of
`noise-white` 10 M, Welch K = 64 (segments of 307 200), Auto window. Load from `Win32_Processor.LoadPercentage`
sampled during the runs.

| Build | Runs | Median | Range | Analysis in the worker | Load |
|---|---|---|---|---|---|
| Before (HEAD b09941a4) | 5 | **1.77 s** | 1.74–1.82 s | 1.44–1.49 s | 12, 0 % |
| Before, again (D46 off: `AUTO_PROBE_SEGMENTS = Infinity`) | 7 | 1.80 s | 1.58–2.58 s | 1.31–2.06 s | 3–83 % (busy at times) |
| After (D46) | 7 | **1.09 s** | 1.05–1.16 s | 0.78–0.87 s | 0–28 % |
| After, the bar's run (with B-WELCH, B-SETTING) | 5 | **1.14 s** | 1.11–1.17 s | 0.83–0.90 s | 2–33 % |

The first visit's start screen (X1b-1a) did not bring the open under budget by itself: before D46 the quiet median was
1.77 s (U5c measured 1.41 s on an older Edge). The gain is the probe's 56 segments of 64: about 0.6 s of the analysis.
The page's round trip (research §5.3) was not needed and not touched; neither was lib/dsp/fft.ts.

The bar's other budgets in the same run: B-WELCH median 705 ms (PASS; its Hann window has no probe), B-SETTING
median 250 ms at the edge in that run and 224 ms in a rerun of 7 (PASS; a DFT, whose path D46 leaves as it was:
its runs are bimodal, 124–150 or 207–300 ms in the worker, with the machine, not the code), B-JS 250.7 kB (unchanged).

## D46 in short

- `computeWelchSpectrumSteps(…, maxSegments)` (lib/fft/dsp/spectrum.ts) averages segments j·(K − 1)/7, rounded, for
  j = 0…7 (the first and the last included); `welch.hop` is their spacing, so ν (`spectrumDof`) is the subset's.
- `probeSegments(setup, n)` (lib/fft/metrics/spectrumStage.ts): 8 in Welch mode when the layout has more than 8
  segments, else every segment (the DFT path and short layouts as before). The probe's cache key ends in `|of8`.
- `probeUnsure`: the probe runs again on every segment (in the `tone` phase) for a tone that stands above the noise
  (D11's spur factor, as D7) when its sine fit did not converge or the full average could call it coherent; never on
  noise alone, where the fit never converges and a re-run would take the whole gain.
- analysisPlan.ts: the probe counted at 8/K of a pass and the analysed pass in full (it always runs after a subset).
  The progress test's half-time share (0.25–0.75) holds.

## The old and the new probe compared

lib/fft/metrics/spectrumStage.test.ts runs both on the same records (window kind and coherence must match on all):

| Records | Probe again | β differs | Tones read within 0.1 bin by the old | SNR / SINAD differences (median, p95, max) | Over an A-table tolerance |
|---|---|---|---|---|---|
| A-table families: `tone-welch` (2^20 in 32 segments, weak and strong, δ 0, 0.23, 0.5, two seeds) and `noise-w` (2^16, K 15, four seeds) | 4 (the δ 0 tones, coherent) | 8 of 16: weak non-coherent tones by 0.03, noise alone by up to 0.33 | 12 | 0.000, 0.000, 0.000 dB both; level 0.001 dB; f₀ 0.0000 bin | 0 |
| Random, the test's 48 (n 2^14–2^17, K 9–128, overlap 0, ½, ¾, tone −1…−60 dBFS with H2, H3 in noise) | — | 37 of 48, by up to 0.08 | 48 | SNR max 0.008 dB, SINAD 0.000 | 0 |
| Random, 1 500 (`D46_RANDOM=1500`) | 102 | 990, by up to 0.78 | 1 462 | 0.000, 0.000, 0.190 / 0.000, 0.000, 0.250 dB; level max 0.10 dB, f₀ max 0.30 bin | 3 |

The three over a tolerance: random 560 and 1436 (segments of 512 and 600, β 8.89 → 8.87 and 8.85 → 8.89) read the
same SNR, level and f₀, and SINAD 0.25 and 0.22 dB apart: a harmonic's discrete claim turns on that small β change.
Random 675 (a tone 16 dB under the total noise on segments of 900) is found by both probes but its sine fit
converges from neither, so f₀ comes from the peak search: 0.06 bin off on all 71 segments, 0.25 bin on 8. The 38
records the old probe itself reads over 0.1 bin off are tones at the detection limit; the test only counts them.

The test asserts: on the families every reading within the A-table's tolerances (level, SNR, SINAD ±0.2 dB, f₀
±0.1 bin); on the random records no window or coherence change, at most 1 % over a tolerance and the p95 of the SNR
and SINAD differences within 0.05 dB.

## Checks

- `npm run typecheck` clean; `npm test` 1158 pass, 0 fail (3 new).
- FFT `npm run check`: PASS 487, FAIL 0, XFAIL 1 (E2); every A-row PASS.
- FFT `npm run ui -- --area=numbers,waits`: PASS 23, FAIL 0.
- `npm run perf`: as above.
