# INL & DNL analyser: notes of step L13a (DAC architecture view, engine)

Done 2026-12-08 on `inl-dnl`. Phase 3 now runs L13 → L12 → L11 (D24). Module lines are in [modules.md](modules.md).

## What was built

- `lib/inl/arch.ts`: major carries and segment boundaries (`carrySteps`), noise and effective resolution
  (`resolution`, `pairDiffNoise`), Allan deviation and batch means (`allanPlan`, `allanOf`, `allanCurve`, `allanGrid`,
  `allanResult`), polynomial INL (`polyInl`), `analyseArch` (a log) and `analysePairArch` (a pair's matched
  differential) → `ArchResult { carries, resolution, allan, poly, hints, ms }`.
- `lib/inl/hints.ts`: `archHints(bw, arch)` → `Hint[]`, each `{ key, severity: 'fact', params }`; thresholds in
  `HINT_THRESHOLDS`.
- The core's linearity stage (`linearityTicks` in `worker/core.ts`) returns `{ linearity, bitWeights, arch }` per log
  (with Allan curves, a tick every 4 series) and `{ …, arch }` per pair (the differential, `allan: null`, BL285); same
  cache key as before (arch depends only on what the levels key already covers). `protocol.ts` checks `arch`.
- Tests: `arch.test.ts` (6: Allan against its definition, white noise, a walk's minimum; the plan's bounds on a fake 10 M
  log; the owner-like synth's carries, prediction, moves and hints; a segmented DAC predicted exactly; bow and S;
  resolution), `core.test.ts` and `protocol.test.ts` extended. Harness: `ref.py arch` and `check-arch.mjs` in
  `npm run check` (numpy within 1.1·10⁻¹³ on the synth, A, B and A − B).

## Definitions

- **Major carry of bit k** (k ≥ 1): the step c − 1 → c with c mod 2^(k+1) = 2^k. DNL on the table's chosen line; the
  weights predict step = w_k − Σ_{i<k} w_i, DNL = step/LSB − 1 (signed LSB, so inverting outputs work). Segmented
  (typed thermometer MSBs s, B = n − s): boundaries c = j·2^B with step = W_j − Σ_{i<B} w_i, and binary carries k < B.
  A group lists at most 64 steps (the largest |DNL|) and says how many there are.
- **Effective resolution**: research-methods.md defines none. Here, as on ADC datasheets: log2(span/σ), span the
  measured range from the lowest to the highest measured code, σ one reading's (the per-code σ of `noisePoints`; overall
  the RMS over codes); noise-free resolution log2(span/(6.6σ)); level resolution log2(span/u) with u the pooled level's
  standard uncertainty (median over codes overall). It describes the meter's view of the output, not the DAC alone.
- **Allan deviation** (overlapping): σ²(m) = Σ_j (x_{j+2m} − 2x_{j+m} + x_j)² / (2m²(N − 2m + 1)) with x the cumulative
  sum of the mean-removed readings; τ = m·τ₀, τ₀ the log's median interval; m = round(2^(j/2)) up to N/4. **Batch
  means**: SE(m) = sd of ⌊N/m⌋ block means / √⌊N/m⌋, ratio = SE / (σ/√N) (1 for white noise; research-methods.md §2's
  1.52 at 100 readings). Series: the longest contiguous kept stretch of a visit's settled readings (clipping not applied,
  BL286), up to 3 visits per code, each cut to its middle 32 768 readings, 2^20 readings in all (codes thinned evenly,
  ends and mid-scale kept): a 10 M log stays at about 30 M operations in slices of 4 series.
- **Polynomial INL**: least squares of the chosen line's INL on 1, x, x², x³ with x = (code − centre)/half; explained
  = 1 − rms residual / rms INL (as the bit weights').

## The owner's numbers (A0, B0; terminal line)

| | A | B | A − B matched |
|---|---|---|---|
| Largest step error | bit 5 carry 31→32, DNL −0.2071 ± 0.0052, predicted −0.2077 | −0.2043 ± 0.0046, predicted −0.2044 | −0.2057 ± 0.0049, predicted −0.2060 |
| Bit 5 moved (long run 2 − 1) | +0.958 mV (z 189) | +0.632 mV (z 106) | +1.594 mV (z 299) |
| Bit 4 carries (2 steps) | worst 47→48 −0.0749 | worst 15→16 −0.0708 | worst 47→48 −0.0729 |
| σ RMS, span | 279 µV, 6.059 V | 271 µV, 6.060 V | 320 µV, 12.119 V |
| Effective / noise-free / level bits | 14.41 / 11.69 / 14.72 | 14.45 / 11.73 / 13.40 | 15.21 / 12.49 / 14.36 |
| Noise against level | 81.0 ppm of \|V\| | 77.0 ppm | 54.9 ppm + 136 µV |
| Allan at code 32 (1348 readings, τ₀ 1 s) | still falling at 256 s: 22.7 µV | minimum 31.6 µV at 91 s | — (BL285) |
| Batch-means ratio near 100 readings (median of codes) | 1.48 at 91 | 1.50 at 91 | — |
| Polynomial: 2nd / 3rd order explain | 24.1 % / 41.9 % | 23.5 % / 41.7 % | 23.8 % / 41.8 % |

Hints (A): `carryLargest` (bit 5, mid-scale), `bitMoved` (bit 5, same as the carry), `bitWeightsExplain` (97.1 %),
`noiseGrows` (81.0 ± 0.8 ppm), `effectiveResolution`, `averagingHelps` (code 32, 256 s), `slowNoise` (1.48). B: the
same with `averagingFloor` (91 s). A − B: the first five. No polynomial hint: the INL is the mid-scale step, not a bow.
Allan curves took 7 ms (A) and 4 ms (B) in Node.

## What L13b needs

- Data: `LogAnalysis.linearity.value.arch` and `PairAnalysis.linearity.value.arch` (`ArchResult`). Bits tab:
  `bitWeights.combined.weights` (± `errorU`) and `bitWeights.changes`; carries: `arch.carries.groups` (mark
  `steps[].code` on the DNL chart; `maxDnlAt`); residual INL: `bitWeights.combined.residualLsb` and
  `arch.poly.fits[].residual`; averaging time: `arch.allan.codes[].curves[]` (`tauS`, `adev`, `bmSe`, `bmRatio`,
  `sigmaV` for the white line σ/√m, `min`); resolution: `arch.resolution`.
- Hint keys to word (EN/NB): `carryLargest` (kind, index, code, prevCode, dnl, u, k, predicted, midScale, bits),
  `bitMoved` (kind, index, deltaV, deltaLsb, z, run, against, sameAsCarry), `bitWeightsExplain` / `bitWeightsPoor`
  (explained, residualRms, inlRms), `noiseGrows` (ppm, ppmU, offsetV, r2, codes), `noiseFlat` (sigmaV, codes),
  `effectiveResolution` (bits, noiseFreeBits, levelBits, dacBits, sigmaV, spanV), `inlBow` (explained, rmsInl,
  rmsResidual, curvature), `inlS` (explained3, explained2, cubic), `inlLocal` (explained3, rmsInl), `averagingFloor` /
  `averagingHelps` (code, tauS, m, adev, readings), `slowNoise` (block, ratio, codes). Runs are the engine's indices.
- Leftovers: BL285 (the differential's Allan curve), BL286 (Allan intervals, clipping), BL287 (weighted polynomial,
  order by test).
