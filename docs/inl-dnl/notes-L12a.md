# INL & DNL analyser: notes of step L12a (Drift and reference, engine)

Done 2026-12-08 on `inl-dnl`. Module lines are in [modules.md](modules.md) and [modules-harness.md](modules-harness.md).

## The model

level(code, t) = L(code) + o(t) + g(t)·(code − c0), c0 the middle code, fitted on every visit of the counted runs (each
(visit, code) once). o and g are polynomials in s = (t − tRef)/halfSpan **without a constant**, so o(tRef) = g(tRef) = 0
at the middle of the visits' span: that fixes the degeneracy of L's own offset and gain with o and g, and L(code) is the
transfer at tRef (the INL and DNL of L do not depend on it). L(code) are fixed effects (each drift column and the means
centred per code, the small system by Cholesky; numpy instead puts the codes in as dummy columns of one matrix).
Weights 1/(se² + τ²), τ² the run-to-run variance per visit the model leaves (moments on an equal-weight first pass:
Σr²/(N − K) − mean se²).

**Rule for the degrees** (in place of knots): every pair o 0…4, g 0…2 is fitted, and the one with the smallest
leave-one-visit-out error (PRESS of the equal-weight fit, r/(1 − h); visits alone at their code carry no drift and are
left out of it) wins unless a model with fewer terms is within 1 %. A model whose matrix is singular (o or g not
separable from the INL, e.g. runs all in one direction at one pace) is skipped and counted in a note. Polynomials over
knots: with two runs a knot per run gives more terms than the repeated visits can separate; piecewise and spline bases
are BL292.

The corrected visits (mean − o(t) − g(t)·(code − c0)) go through `linearityOfRecords`, so the table, its D23 bars and
the run-to-run spread come from the same code as the pooled path. The bars leave out the coefficients' uncertainty
(`levels[].uModel` has it per code; BL291).

## Checks

- Synth (32 codes, 4 alternating runs, o = 2 mV/h − 0.6 mV/h², g = 8 µV/code/h): degrees o 2, g 1 found; o and g
  within 0.53 and 0.44 u of the truth; run-to-run spread RMS 546.6 → 0.5 µV; INL error max 0.0457 → 0.0023 LSB; the
  corrected INL inside its 95 % interval at every code.
- numpy (`ref.py drift`): worst relative difference 5.3·10⁻¹⁰ (synth), 2.6·10⁻¹¹ (A), 2.3·10⁻¹¹ (B), 3.1·10⁻¹¹ (A − B)
  over coefficients, covariance, L(code), τ and PRESS.

## The owner's logs (A0, B0; dominant runs, terminal line)

| | degrees o, g | o range | τ none → model | spread per code max | spread RMS | max \|INL\| | max \|DNL\| |
|---|---|---|---|---|---|---|---|
| A | 4, 0 | −1.10 … +0.27 mV | 267 → 119 µV | 648 → 376 µV | 267 → 113 µV | −0.1063 (32) → +0.1044 (31) | −0.2071 → −0.2076 |
| B | 4, 0 | −0.64 … +1.06 mV | 630 → 133 µV | 954 → 334 µV | 630 → 127 µV | −0.1078 → −0.1072 | −0.2043 → −0.2047 |
| A − B | 4, 0 | −1.54 … +0.88 mV | 707 → 248 µV | 963 → 707 µV | 707 → 235 µV | +0.1043 → +0.1058 | −0.2057 → −0.2062 |

Honestly: the owner's run change is mostly **bit 5's weight** (+0.96 mV in A between the long runs, L4b), not a smooth
offset or gain. A degree-4 o(t) takes the offset part (the spread's RMS falls by more than half) but cannot remove a
change that only the lower half of the codes makes, so the largest spread stays at 0.3–0.7 mV and the INL and DNL
barely move (A's largest |INL| moves from code 32 to 31 by 0.002 LSB). The run difference fitted with bit weights is
L4b's `bitWeights.changes` and L13a's `bitMoved` hint; a joint fit with a bit-weight term is BL292.

## Reference, code log, auxiliary

- Reference (`reference.ts`, core stage `reference` after `select`): another open log by id, on the analysed clock by a
  typed `LogClock` or the same clock (a reference voltage has no steps for L3b's clock fit; BL293), interpolated or
  nearest; the log becomes V/Vref or V − Vref. Kept readings it does not cover (before, after or in a gap over 3× its
  median interval, or a typed `maxGapS`) are a request error (`no-data`) naming how many and the time range.
- Code log (D6, `codelog.ts`, in `levels`): a log whose value column is the code; each visit takes the code in effect at
  its settled readings, each level its visits' majority; changing, uncovered, conflicting and duplicate codes reported
  in `levels.codeLog`. Only the level's code is replaced (BL295).
- Auxiliary (`auxiliaryFit`, in `linearity`): per visit the auxiliary log's mean over its span (interpolated at the
  middle when empty), per code the slope (V per unit) ± u (n − 2 df), and one slope shared by every code.

## BL300 (generic CSV with decimal commas)

Space-separated "0 1,50" lines read through `readPart` come back **wrong**: 39 readings of 40 with values 50 (the comma
is taken as the delimiter). The cause is BL300 on the `fft` branch (`lib/waveforms`' delimited readers); not changed
here. Our row BL294 points to it; `check-drift.mjs` prints the result, so it shows when the fix reaches `main`.

## What L12b needs

- Data: `LogAnalysis.linearity.value.drift` and `PairAnalysis.linearity.value.drift` (`DriftResult`): "Combine runs:
  drift model" shows `drift.linearity` (a whole `LinearityResult`, like the pooled one) in place of `linearity`; INL
  before/after from the two tables; the o(t)/g(t) chart from `drift.curve` (`tMs` on the log's clock, `o`/`oU` V,
  `g`/`gU` V per code) with `tRefMs` marked; the Inspector shows `offsetDegree`, `gainDegree`, `models` (PRESS per pair,
  singular ones), `tauNoneV` → `tauV`, `before`/`after` and `notes`. Settings: `InlSettingsV1.drift` (`offsetDegree`,
  `gainDegree`: `auto` or 0…6, the maxima).
- Reference: `LogSettings.reference` per log (`{ log, mode, match, clock, maxGapS }`), its report in
  `LogAnalysis.reference`, the error message as it comes. Code log: `LogSettings.codeLog` (`{ log, clock }`), report
  `levels.value.codeLog`. Auxiliary: `LogSettings.auxiliary`, result `linearity.value.aux` (`codes[].points` for the
  level vs temperature chart, `slope`/`slopeU` per code and shared, `unit` empty: the page has the log's unit).
- Leftovers: BL291 (model uncertainty in the bars), BL292 (other bases, bit-weight term), BL293 (clock fit for the
  linked logs, defaults), BL294 (BL300 pointer), BL295 (code log per visit).
