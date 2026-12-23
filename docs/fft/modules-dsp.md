# FFT tool: module map, the shared DSP core

Part of the [module map](modules.md) (split off in U1a when modules.md reached 40 kB). Read the part you need here
rather than the code.

## lib/dsp/ — the shared DSP core (framework-free; A1a, D4)

- [fft.ts](../../lib/dsp/fft.ts) (33.5): `isPowerOfTwo`, `nextPow2`, `isSmooth`, `nextSmooth`, `prevSmooth`,
  `setFftStageHook`, `quietFft(fn)`, `FftPlan`, `RealFftPlan`, `fftPlan(n)` (kept per length: `smooth` 2^a 3^b 5^c,
  Stockham passes of radix 4, 2, 3, 5; `split` S·R, S-point passes over R columns, a twiddle, one Bluestein row per
  k1, only the rows up to S/2 for real input; `bluestein` on nextSmooth(2N − 1) with the chirp and its transform
  kept), F2's `fftPlanOnce(n)` (the kept plan, else a smooth plan made for that call and not kept) and `fftPlanKept(n)`, `realFftPlan(n)` (even from 4: packed into n/2), `fftInPlace(plan, re, im, inverse)`, `fftComplex`,
  `realFft(plan, x, out)` (plans to 2^16 keep their work arrays: no allocation per call), `fftReal`, `Resumable`,
  `fftSmoothSl(re, im, inverse, work, tick)` / `fftSmoothSlSteps` (A1b: a smooth complex FFT in chunks of about
  `work` points, plan tables included, bit for bit `fftInPlace`; the plotter's alignment), `fftShape`, `realFftShape`,
  `cztShape` (passes and points the stage hook hears), `czt(samples, fs, f1, f2, points)` (on a smooth length). Test
  `fft.test.ts` (direct DFT for every kind; the resumable FFT at any work and its yield count).
- [tone.ts](../../lib/dsp/tone.ts) (9.9, A1b, A2b-1): `gcd`, `foldFrequency` (the FFT tool, coherent.ts and the
  plotter's harmonics.ts import them), `kaiserBetaForSidelobe` (Kaiser and Schafer, clamped 0–30), `kaiserEnbw`,
  `SineFit`, `SINE_FIT_MAX_ITER`, `sineFit3(x, cycles)`, `sineFit4(x, cycles0)` (IEEE 1057, D10: Gauss–Newton on the
  normal equations, t centred, block sums of 1024 with the angle recurrence re-seeded per block, stop at
  |Δω| < 1e-13·ω, `converged: false` and the start's 3-parameter fit when the step grows, the residual rises or 8
  iterations pass; a, b at the first sample). Test `tone.test.ts`.
- [noise.ts](../../lib/dsp/noise.ts) (4.8, A2b-1): `SPUR_WINDOW` (513), `SPUR_FALSE_ALARM` (0.001), `medianFactor(ν)`
  (ln 2, Wilson–Hilferty above ν = 2), `shiftCorrelation`, `welchDof(w, K, hop)` (ν = 2·K_eff), `selectInPlace`,
  `medianInPlace`, `chi2SurvivalEven`, `chi2InverseSurvival`, `spurThreshold(ν, M_U, ENBW)` (D11's q). Tested in
  `metrics.test.ts`.
- [estimate.ts](../../lib/dsp/estimate.ts) (9.8, A2b-1): `SpectrumFacts` (a spectrum with its window's sums, first null,
  prototype, ν, band), `ToneEstimate`, `estimateTone(facts, record, hintBin)` (peak or ±2 bins of the typed f0, E12;
  fitToneBin; P_s and the floor; D7, with U7d's 1 − sinc²δ ≤ 1 % and U7e's peak over D11's spur factor and Welch σ_δ over √(ν/2), BL325 (test `estimate.test.ts`); `sineFit4` on the record's first 2^20 samples), `MeasureOptions`,
  `secondToneCentre(facts, floor, peakBin)` (U7h, D45: fitToneBin and D7 on the second tone's own peak, the integer bin
  when coherent), `measureSpectrumTone(facts, estimate, options)` (the window's responses, then `measureTone`; with
  `twoTone` it passes `refineBin` = secondToneCentre). The FFT tool
  (`lib/fft/metrics/tone.ts`, `measure.ts`) and the plotter's `harmonics.ts` both call these (E44).
- [metrics.ts](../../lib/dsp/metrics.ts) (36.1, A2b-1; F1: the leakage left in the noise summed in chunks of 4 096 bins by `leakFitChunk` and `leakPowerChunk`, each index walked instead of two modulos a bin, the same sums in the same order): the tone metrics on plain arrays (notes-A2a §2–§5), for the FFT
  tool and, from A2b-2, the plotter. `FLOOR_REL`, `SNR_MAX_DB`, `REGION_BELOW_FLOOR`, `LEAKAGE_LIMITED_SHARE`, the bin
  labels `BIN_*`, `WindowResponse` and `windowResponse(w, frac, s1, s2, rect)` (W(j − frac) for every j from one FFT of
  the modulated window; the rectangular window at frac 0 needs none, and a cosine-sum window at frac 0 is written in closed form, P1b; the last two
  kept while they hold at most F2's `RESPONSE_KEEP_BYTES`, 4 MiB, with `keptResponseBytes()`; the off-grid transform on `fftPlanOnce`), `responseAt`, `RegionRule`
  (D8 extents by binary search on the outer envelope of |W|², at least the main lobe, at most N/64), `ToneMetricsInput`,
  `BinRegion`, `HarmonicMeasure` (U7h: optional `m`, `n`), `SecondToneRegion`, `ToneMetrics` (U7h: `nadPower`),
  `productCoefficients(H)`, `productName(m, n)`, `measureTone(input, toneResponse, dcResponse)`: DC (one image, P[0]·N·S2/S1²) and the
  tone (both images) by D8, tone 2 for two-tone records (the bin highest over the first tone's leakage, its centre by
  `refineBin`; D45: the signal both tones, `claimProducts` the products m·f1 + n·f2 of orders 2…H in place of the
  harmonics, SINAD's fill only outside the counted products: `nadPower`; owner ids 2… for products, tone 2 0x7fff), H2…H from their folded centres (left out at DC, Nyquist, out of
  band, or when its main lobe meets an earlier component's; otherwise it takes its region's unclaimed and skirt bins), the
  floor (median ÷ c(ν), clamped at P_s·1e−30), D11's local floor (513 unclaimed bins, exact at the bins over half the
  threshold of a grid every 256, decided there by counting the window's bins under the threshold instead of selecting
  its median: `LocalFloor.exceeds`, P1b), harmonics under that local floor marked, spurs with their regions, noise with fill (D9;
  `account`: `nadPower`, SINAD's and THD+N's denominator, is the unclaimed bins + the counted harmonics or products + the fill only in
  the other claimed bins, for one tone as for two, D48 and BL330: lib/fft's `figures` and the plotter's harmonic table divide by it, and
  lib/fft/metrics/measure.ts marks the counted components' bins 2 in the spectrum's `noiseMask` so lib/fft/cursors.ts `bandNoise` takes
  them at their own power where the SNR convention counts the harmonics),
  SNR, SINAD, THD, SFDR (or its bound), the leakage left in the unclaimed bins (complex two-image model with the fit's
  a, b on one DFT, a power sum for Welch) and its limit, and `measureAt(centre)` for IMD products and interleaving spurs.
  Test `metrics.test.ts`.
- [windows.ts](../../lib/dsp/windows.ts) (8.1): `WindowKind`, `WindowParams`, `DEFAULT_WINDOW_PARAMS`,
  `WINDOW_CATALOGUE`, `WINDOW_OPTIONS`, `besselI0` (power series, E9), `generateWindow(kind, n, params)` (scipy's
  periodic windows, Chebyshev as `chebwin(N + 1)` without its last point, E1; the last 8 kept by kind, parameter and
  length: never write into one); P1b: cosine sums by one cosine a sample, the Chebyshev recurrence and the symmetry,
  `cosineSumTerms(w)`, `paramOf(kind, params)`. Test `windows.test.ts` (stored scipy values, limits, Welch layout).
- [windowFacts.ts](../../lib/dsp/windowFacts.ts) (14.6, FW1, moved from lib/fft/dsp in A1a): `WindowFacts`,
  `FACTS_PROTO_MAX`, `RESPONSE_SPAN_BINS`, `RESPONSE_STEPS_PER_BIN`, `RESPONSE_FLOOR_DB`, `dtftMag`,
  `windowResponseDb`, `responseGrid`, `overlapCorrelation`, `factsPrototype`, `windowKey` (P1b: by the kind's own parameter only; 24 shapes kept), `computeWindowFacts`
  (grid of 1/32 bin so Kaiser's first null is found to β 30, E46), `fitToneBin(power, k0, proto, firstNullBins)`.
  Test `windowFacts.test.ts`.
- [limits.ts](../../lib/dsp/limits.ts) (1.7): `Limit`, `KAISER_BETA` (0–30), `CHEBYSHEV_DB` (20–180),
  `GAUSSIAN_SIGMA` (0.05–2), `TUKEY_ALPHA`, `CZT_POINTS` (64–8192), `WELCH_SEGMENTS` (1–128), `WELCH_OVERLAP`
  (0–0.9), `WELCH_MIN_SEGMENT`, `FFT_N` (16–2^20), `clampTo`: what the settings (lib/fft/state/settings.ts) and the
  engine both clamp with (E39).
- [welch.ts](../../lib/dsp/welch.ts) (1.9): `WelchLayout`, `welchLayout(nTotal, segments, overlap)` (smooth segment
  lengths, never Bluestein, E4; exactly the segments asked for, E5).

Imported by the FFT tool (lib/fft, components/Fft for `WINDOW_CATALOGUE`), the signal generator
(`lib/stimulus/generate.ts`, `fftReal`) and the plotter (A1b): `spectrogram.ts` and `harmonics.ts` (`realFft`,
windows, `WindowKind`, tone.ts), `xcorr.ts` (`fftSmoothSl`, `nextPow2`), `transfer.ts` (`fftInPlace`, the Hann
window); `fftSliced.ts` is gone. Since A2b-1 `harmonics.ts` measures with `estimate.ts` and `metrics.ts` (its peak
refiners and table are gone; the table step is split in three: tone and sine fit, measurement, table). Since A2b-2
`miniFft.ts` (the docked live spectrum) transforms with `realFft` on a kept plan; its symmetric Hann stays its own.
