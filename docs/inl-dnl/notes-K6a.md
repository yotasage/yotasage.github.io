# INL & DNL analyser: notes of step K6a (Uncertainty, research)

Research for K6 ([backlog-sweep.md](backlog-sweep.md)): BL244, BL247, BL291, BL246; no code changed. Numbers: scratch
numpy runs (owner-like 6-bit binary DAC, 64 codes, LSB 96.18 mV; run changes as in check-coverage.mjs:
offset 0.5 mV, top bit 0.6 mV, other bits 0.05 mV per run; visit SE 6 µV; 400–600 seeds; truth = the expected
transfer). Line numbers are of HEAD `2ff9d75c`. Sources: IEEE1241 (lines, INL, DNL), IEEE1658.

## What is computed today

- **Pooling** (`linearityPool.ts`): `codeStats` (36–74) gives a code's weighted mean, within SE and `own` = sample
  variance of the visit means − mean SE² (71); `pooledComponent` (79–88); `runTerm` (93–97) takes own (v − 1 df) when
  ≥ pooled, else pooled (df Σ(v − 1)), else within only; `buildLevels` (124–150) makes `parts` {w, o, p, g} per code,
  on the shape observations (each run divided by its own line `(mean − a)/b` onto the pooled levels,
  `linearity.ts` 381–410). `stepTerms` (181–229): per step the runs' own step changes, pooled by carry order.
- **Bars** (`linearityTable`, `linearity.ts` 161–310): per level W = w + o, P = p, T = W + P (188–204). Terminal INL
  (V²): `T[i] + (1 − f)²T[0] + f²T[L−1]` (223–234). Best fit: the hat-matrix form Σ R_ki² T_i in O(L) (236–277).
  DNL: the step's own run term (205–221). Ideal: the levels' `u` (282–303). `lineResult` (97–145) divides by q², adds
  the drift term (pooled − normalised INL, 112–125) and sets k = t₉₇₅(Welch–Satterthwaite df). INL of different codes
  is treated as independent; `maxInl` is the extreme code's own ±k·u (80–85).
- **Bit weights** (`bitweights.ts` 137–282): `uLevelsV` from A⁻¹MA⁻¹ with codes independent; `uRunsV` = SD of the
  runs' fitted weights / √R (255–265), `uV` the larger.
- **Drift** (`drift.ts`): the corrected visits (`mean − x_iθ`, 431–441) go through `linearityOfRecords` (442); the
  coefficient covariance `cov` = (X̃ᵀWX̃)⁻¹ (366–372) reaches only `levels[].uModel` = √(x̄_c Cov x̄_cᵀ) (413–428).
- **Coverage** (`check-coverage.mjs`): `ownerPairSpec`, runs 2 and 3, with/without drift (56–61), P and A − B matched;
  counts |INL − truth| ≤ k·u per code (31–52), DNL only for `span === 1` (49). `check.mjs` 232–240 asserts 88–99 %
  with drift, < 99.9 % without, 24 seeds.

## BL244: the LSB's own uncertainty and covariance across codes

**The LSB's own uncertainty is negligible.** The terminal formula is linear in V[0], V[k], V[L−1] and already carries
the end points; only the INL·δQ/Q term is left out. On A0's design (codes 0–23 one visit with τ_shape 195 µV, 24–63
two): u(Q)/Q = 3.9·10⁻⁵, so the term is 4·10⁻⁶ LSB at code 32 (|INL| 0.103) against a bar of 1.9 mLSB; a 200 000-draw
Monte Carlo of the exact nonlinear INL matches the linear bars within MC noise (< 6·10⁻⁶ LSB) at every code. Best fit
the same (INL·u(q)/q). K6 closes this part by one sentence in `UNCERTAINTY_MODEL` ("the LSB's own uncertainty adds
under 10⁻⁵ LSB and is left out"); no code.

**Covariance is what matters.** A run's change is one draw shared by every code it moves (the top bit moves all of
codes 32–63). D23's own-or-pooled rule reaches its average coverage by pooling τ over codes, which covers too little
exactly where the run change acts:

| case (terminal INL) | D23: coverage, mean 95 % half-width | at codes 31, 32 | run model (below) | at 31, 32 |
|---|---|---|---|---|
| 2 full runs | 92.6 %, 5.5 mLSB | 89.5 % | 93.8 %, 12.9 mLSB | 96.9 % |
| 3 full runs | 95.0 %, 3.2 | 93.8 % | 96.1 %, 4.0 | 95.4 % |
| 4 full runs | 94.9 %, 2.5 | 93.2 % | 94.8 %, 2.5 | 94.6 % |
| 2 runs, 2nd partial (A0) | 91.9 %, 5.7 | 85.8 % | 97.6 %, 16.6 | 99.2 % |
| 3 runs, partial | 92.1 %, 4.2 | 83.8 % | 97.2 %, 5.8 | 95.9 % |
| 3 runs, partial, gain 50 ppm/run | 91.7 %, 4.2 | 85.0 % | 97.3 %, 5.7 | 97.5 % |

(The run model here leaves out D23's pooled − normalised term; in raw rather than shape space it covered 99 % on the
partial cases, so stay in shape space; K6c measures whether the term is still wanted.) The max |INL| as argmax ± k·u covers the true max |INL| 91.5–93.5 % with D23 and 94.5–97.8 % with the run model, so no
Monte Carlo of the max is needed once the per-code bars are right.

**Proposed: one covariance, from the run model of BL247** (below), exposed as a function rather than an L × L matrix
(4096² doubles = 134 MB): `linearVariance(model, c)` gives Var(Σ_k c_k·level_k) and its df for any coefficient vector
c (an INL, a DNL, a difference of two codes, a bit weight). Within one log the per-code bars use it through
`linearityTable`; the max |INL| keeps argmax ± k·u.

## BL247: a run-to-run model of bit weights (the run model)

Model, in the space the table's levels are pooled in (the shape observations, as D23's INL terms):
z_r(k) = μ(k) + x(k)·β_r + η_rk, x(k) = [1, bits of k/codeStep…, thermometer segments] exactly the columns of
`fitBitWeights` (`activeColumns`, bitweights.ts 84; export it), β_r iid across runs with a **full** p × p covariance
Σβ, η_rk iid with variance ψ (includes the within-visit noise).

1. Per included run r, deviations d_r(k) = z_r(k) − z̄(k) on the codes held by ≥ 2 included runs (a code one run
   alone holds has d = 0 by construction: leave it out of the fit). OLS of d_r on x over those codes → β̂_r,
   residuals e_r. Drop columns the held codes cannot tell apart (Cholesky failure, as `fitBitWeights`; even codes with
   code step 2 drop bit 0).
2. Σ̂β = Σ_r (β̂_r − β̄)(β̂_r − β̄)ᵀ/(R − 1), df_s = R − 1. **Must be the full matrix**: a diagonal Σβ covered only
   88 % at every R (each run's own line moves weight between the columns, so they are correlated).
3. ψ̂ = Σ e² / (N_e − R·p) · R/(R − 1) (deviations about the mean lose 1/R; without the factor ψ is half at R = 2),
   df_ψ = N_e − R·p.
4. W_rk = the share of run r's visits in the pooled level of code k (readings or visits, as `settings.weights`);
   visits outside runs (run −1) are each a pseudo-run of their own.
5. For a coefficient vector c over the levels: Var_s = Σ_r a_rᵀ Σβ a_r with a_r = Σ_k c_k W_rk x(k);
   Var_ψ = ψ Σ_r Σ_k c_k² W_rk². **k95 = t(R − 1) when Var_s ≥ Var_ψ, else Welch–Satterthwaite** of the two (WS alone
   gave 90.5 % at R = 2: it is too kind to a 1-df term).
6. With one included run (R = 1) there is no run model: today's within-only path stays.

With full runs this equals the per-run INL spread / √R; the model's gain is that partial runs and codes one run holds
get the pattern (A0's codes 0–23, the end code 0).

**Fast forms** (do not build per (code, run) p-vectors for long logs). Terminal, c = e_i − (1 − f)e_0 − f e_{L−1}:
Var_s = Σ over the 3 × 3 pairs (u, v) ∈ {i, 0, L−1} of c_u c_v · x_uᵀΣβx_v · Σ_r W_ru W_rv: O(L(R + p²)). Best fit,
c_j = δ_ij − 1/L − d_i d_j/Sxx: precompute per run m_r = Σ_j W_rj x_j, n_r = Σ_j d_j W_rj x_j, then Σ_r W_ri², Σ_r W_ri
m_r, Σ_r W_ri n_r per code and the three p × p sums of m, n: O(L·R·p + L·p²). DNL: c = e_i − e_{i−1}.

**Cost:** 4096 codes, 3 runs, p = 13: about 2·10⁶ flops, under 10 ms. A8 (64 codes, 1 609 runs, 103 k visits, p = 7):
the β̂_r share one normal matrix when the runs are full: about 10⁶ flops; W as R × L Float64 0.8 MB. Worst case 4096
codes × 1 000 runs: W 33 MB (store W per run sparse over its own codes) and 5·10⁷ flops.

**On A0 (estimate from the design: run 1 all 64 codes, run 2 codes 24–63, top bit +0.958 mV, offset −0.973 mV):**
u(INL) at code 32 = 2.57 mLSB (D23 today 2.7), structured share 1.00, so k = t(1) = 12.7: the 95 % interval becomes
±0.033 LSB instead of ±0.0068; code 16 ±0.024, code 62 ±0.0013. With 3 runs the same DAC gives about 1.25× D23's
width; from 4 runs they agree. This is the honest price of seeing the top bit's change once (owner question Q1).

**Bit weights:** `uRunsV` (SD/√R of the runs' weights) is already this model's structured term for a weight; with the
run model, `uV` = √(Var_s + Var_ψ) of the weight's c (row of A⁻¹ on the levels) and its k from rule 5, so the bars of
the bit-weight table and the INL agree. Keep `uLevelsV` as is.

## BL291: the drift model's coefficient uncertainty in the corrected bars

The corrected level of code k is the pooled mean of x_i·θ̂-corrected visits, so its model error is a_k·(θ̂ − θ) with
a_k = Σ_{i∈k} w_i x_i / Σ w_i (**the pooled path's weights**, readings or visits, over the included runs' unique visits;
not `f.xbar`, which uses 1/(se² + τ²)). θ̂ is uncorrelated with the per-code means (X̃ is centred per code), so the
term adds: Cov_model = A Cov Aᵀ, independent of D23's terms, df = n − groups − p (the fit's residual df).

Per line, with g the p-vector: terminal g_i = a_i − (1 − f)a_0 − f a_{L−1}; best g_i = a_i − ā − d_i Σ_j d_j a_j/Sxx;
DNL a_i − a_{i−1}; ideal and the level bar a_i; variance gᵀ Cov g / q². O(L p²), p ≤ 6.

Size on A0's design (o degree 4, g 0, τ 119 µV): up to **1.34 mLSB at code 43, median 0.76 mLSB**, against D23 bars of
1.9–2.8 mLSB: +10–25 % in quadrature. Four full sawtooth or triangle runs (o 2, g 1): 0.01–0.03 mLSB. Two sawtooth
runs with o 2, g 1 are near-singular (uModel of 10⁸ µV): such a fit must already be refused (`singular`) or PRESS
must reject it; K6b checks that `cov` is finite and not huge (cap: skip the term and note it when √diag(Cov_model)
exceeds the level's span).

Data: `TableExtra.model?: { rows: Map<number, Float64Array>; cov: Float64Array; p: number; df: number }` built in
`analyseDrift` and passed through a new optional argument of `linearityOfRecords` (it already takes `fixed`).
Drop the "do not include" sentence of drift.ts 18–19 and of `UNCERTAINTY_MODEL`.

## BL246: the coverage study, wider

New cases in `check-coverage.mjs` (each P and A − B where a pair exists; terminal, best fit, DNL):

| case | synth needed |
|---|---|
| segmented: 2 thermometer MSBs + 4 binary, a segment moving between runs | `DacSpec.segmentErrorsV`/`thermometerMsbs`, `LevelShift.segmentsV` (synthBase.ts 50–76, synth.ts 24–27); the linearity settings' bit model told `thermometerMsbs: 2` |
| code step 2: a 7-bit DAC, runs skip odd codes, levels `codeStep: 2` | `skip` exists (synth.ts 34); truth on (code, level) pairs (a `linearityTruth` taking codes); count DNL where `span === codeStep` (cov.mjs 49) |
| gain and offset drift alone, partial runs | `LevelShift.gainPpm`; no bit shifts; the case L4b saw over-cover (~99 %) through the pooled − normalised term |
| 4 and 6 long runs | `ownerPairSpec({ runs })` |
| drift path: alternating runs with o(t), g(t) and random run shifts | `linkedFixtureParts`-like spec; records through `withTimes`, `analyseDrift`; coverage of `DriftResult.linearity` with and without BL291's term |

**Seeds:** codes of one seed share its run changes, so a share is worth about 2–3 independent draws per seed, not one
per code. ±1.5 % (2σ of a 95 ± 3 bar) needs about 200 seeds per case: the acceptance run is `--coverage 200`;
`npm run check` keeps 24 seeds with 88–99 %. Report, per case, D23 and the run model side by side and the coverage at
the codes of the moved bit (the table above shows the average hides 84–90 % there).

## Order, steps, questions

1. **K6b** (code, M): BL246's synth and cases (baseline with today's bars), BL291's term, the `UNCERTAINTY_MODEL`
   sentences. Files: `synthBase.ts`, `synth.ts`, `check-coverage.mjs`, `check.mjs`, `drift.ts`, `linearity.ts`
   (TableExtra and `linearityTable` only), tests in `drift.test.ts`. Bar: coverage table at 200 seeds; drift case
   with the term in 92–98 %; `check-drift.mjs` (ref.py) unchanged; A0/B0 drift bars before → after recorded.
2. **K6c** (code, L): BL247 + BL244, new `lib/inl/runModel.ts` (`fitRunModel(levels, runLevels, weightsByRun, cols)`,
   `linearVariance(model, c)`, the fast terminal and best-fit forms) and its use in `linearityTable` and
   `analyseBitWeights`; `LineResult` gains optional `inlUD23`/`inlKD23` (or the run model's) as Q1 decides;
   `ref.py` gets the same model (numpy, explicit per (code, run) sums) for check-linearity to 1e-9. Bar: every K6b
   case 95 ± 3 at 200 seeds, codes of the moved bit ≥ 92 %, A0/B0/A8 bars before → after. Needs K4's
   `linearity.ts`/`linearityPool.ts`/`core.ts` committed first (the bit model's settings must reach the linearity stage
   from `InlSettingsV1.bitWeights` in core.ts).

**Q1 (owner):** with two runs the run model's 95 % intervals at the codes the top bit moves are 4–5× today's (A0 code 32:
±0.033 LSB instead of ±0.0068), because that change is seen once (t with 1 df); today's narrower bars cover 84–90 % of
the truth at those codes. **Recommended:** the run model as the default bars for every run count, with a note on the
page when R = 2 ("one more run narrows these bars about 3×"); D23's bars kept in the result for the export and a test.
Alternative: the run model only from 3 runs.

**Q2 (owner, small):** the BL291 term widens the drift-corrected bars by 10–25 % on A0. Recommended: always on (it is
part of the same uncertainty); no switch.

Risks: wrong bit-model columns (a segmented DAC fitted as binary) put the moved segment in ψ, pooled over codes:
under-coverage (K6b's segmented case measures it); ψ's R/(R − 1) is exact only for full runs; ADC bars out of scope.
