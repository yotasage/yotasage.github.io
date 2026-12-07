# INL & DNL analyser: research, part 1: standards and methods

Part of [research.md](research.md) (step L0, 2026-12-07). Source keys (S1…) are listed in research.md with what each
may be cited for and whether it was read. Formulas are written out; symbols are defined where they first appear.

## 1. The standards

| Standard | What it covers | Read? |
|---|---|---|
| IEEE Std 1241-2010, *Terminology and Test Methods for Analog-to-Digital Converters* (S1) | ADC transition levels (feedback loop, ramp histogram, sine histogram), static gain and offset (independently based and terminal based), INL, DNL, missing codes, monotonicity, hysteresis, noise | **Read**: clauses 6.3, 6.4, 7.4, 8.2, 8.4, 8.5, 8.6 |
| IEEE Std 1658-2011, *Terminology and Test Methods for Digital-to-Analog Converter Devices* (S2); revised as 1658-2023 | DAC terms and test methods; restricted to monolithic, hybrid and module DACs | **Not read** (paywalled; only the scope on standards.ieee.org). Its static DAC definitions are taken to mirror IEEE 1241 with output levels in place of transition levels (General knowledge, consistent with S3 and S6); L14 must not quote it |
| IEEE Std 1057 (digitizing waveform recorders) | Sine fitting (3- and 4-parameter), effective bits, histogram tests of recorders | **Not read**; only relevant to L11 (sine amplitude and offset for the histogram) |

**Consequence for D10:** the tool names its lines with IEEE 1241's words: **terminal based** (the "end-point" line of
datasheets) and **independently based** (least-squares, the "best fit" of datasheets). The UI shows both names. IEEE
1241 7.4: "Unless otherwise specified, static gain and offset will be taken to mean independently based"; TI's
SLAA013 (S3, §3.4) calls end-point linearity "the usual definition adopted since it can be verified more directly".
Datasheets of precision DACs mostly quote end-point INL (General knowledge). Decision (D10): end-point (terminal
based) is the default because it is what datasheets and the owner compare with; both are always in the table.

## 2. Definitions (written for a DAC staircase; the ADC form follows)

Measured output levels V[k] for codes k = 0 … M−1 (M = 2^N for an N-bit DAC; codes may be missing from the data).

**Ideal LSB** Q (IEEE 1241: "the full-scale range divided by the total number of codes"; S3: "1 LSB = FSR/(2^n − 1)"
for the step between the first and last code). The tool offers three LSBs:

- terminal based (end-point): Q_T = (V[M−1] − V[0]) / (M − 1), line L_T[k] = V[0] + k·Q_T;
- independently based (least squares): minimise Σ_k (V[k] − a − b·k)², then Q_I = b, line L_I[k] = a + b·k;
- ideal: Q_0 = FSR/M or FSR/(M−1) as typed (bits and full scale), line L_0[k] = V_zero + k·Q_0.

**Offset error** (S3 §3.1: "the difference between the nominal and actual offset points … for a DAC it is the step
value when the digital input is zero"): E_off = V[0] − V_nominal[0], in V and in LSB (÷ Q_0).

**Gain error** (S3 §3.2: "the difference between the nominal and actual gain points … after the offset error has been
corrected to zero"): E_gain = (V[M−1] − V[0]) − (V_nom[M−1] − V_nom[0]), in V, LSB and % of full scale. IEEE 1241
(eq. 37, 38) gives the terminal-based gain G = Q·(2^N − 2) / (T[2^N−1] − T[1]) and offset V_os = T₁ − G·T[1] for an ADC.

**DNL** (IEEE 1241 eq. 43 for an ADC: DNL[k] = (W[k] − Q)/Q with W[k] = G·(T[k+1] − T[k]); S3 §3.3 for a DAC: "the
difference between an actual … step height … and the ideal value of 1 LSB"):

    DNL[k] = (V[k] − V[k−1]) / Q − 1,   k = 1 … M−1   (in LSB; Q the chosen LSB)

With the terminal-based Q, Σ DNL = 0. Where code k−1 or k is missing from the data the DNL is a gap, and across a gap
the step is spread: DNL over a gap of g codes = (V[k] − V[k−g])/(g·Q) − 1 per code, marked as such.

**INL** (IEEE 1241 8.2: "the difference between the ideal and measured code transition levels after correcting for
static gain and offset"; eq. 40 ε[k] = (G·T[k] + V_os − T_nom[k])/Q; S3 §3.4 for a DAC: "for the DAC they are measured
at each step"):

    INL[k] = (V[k] − L[k]) / Q   (in LSB; L the chosen line)

With the terminal-based line, INL[k] = Σ_{j=1}^{k} DNL[j] exactly (S3 §3.4: "the summation of the differential
nonlinearities from the bottom up to a particular step determines the value of the integral nonlinearity").
IEEE 1241 eq. 39 also gives INL in % of full scale: 100 · INL[k] · Q / V_FS. A single INL figure is
max_k |INL[k]| (IEEE 1241 8.2), a single DNL figure max_k |DNL[k]|, and IEEE 1241 eq. 45 adds the RMS DNL:
DNL_RMS = sqrt( Σ_{k=1}^{2^N−2} DNL[k]² / (2^N − 2) ).

**Monotonicity.** A DAC is monotonic when V[k] moves in one direction as k increases, i.e. every DNL[k] > −1 LSB (S3
§3.3: "If the DNL exceeds 1 LSB, there is a possibility that the converter can become nonmonotonic"). IEEE 1241 8.6
also defines a monotonic *inverting* converter (output falls as input rises): the owner's logs are the P and N outputs of one
differential DAC (owner, 2026-12-07): as the code rises one falls while the other rises, so one side is "monotonic,
inverting" and the tool says so rather than calling it an error.

**Missing codes** (ADC only): IEEE 1241 eq. 44, a code k is missing if DNL[k] ≤ −0.9. For a DAC every code has an
output; "missing" in this tool means "not in the data" (never visited), shown as such.

**Hysteresis** (IEEE 1241 8.7, not read in full): levels reached from below and from above differ. For a DAC
staircase run in both directions the tool can show V_up[k] − V_down[k] per code (feature F27 in research-tools.md).

## 3. ADC methods (for L11)

From IEEE 1241 6.3 and 6.4 (S1) and Doernberg, Lee and Hodges 1984 (S4):

- **Ramp histogram** (IEEE 1241 eq. 20): T[k] = C + A·H_c[k−1] for k = 1 … 2^N − 1, with H[i] the count in code i,
  H_c[j] = Σ_{i=0}^{j} H[i], S = Σ H[i], A a gain and C an offset factor. DNL[k] = H[k]/H_ideal − 1 with
  H_ideal = (S − H[0] − H[2^N−1])/(2^N − 2) (the end bins excluded; S4 eq. 2.1 writes DN(i) = (H(i)/N_t)/P(i) − 1).
- **Sine histogram** (IEEE 1241 eq. 27): T[k] = C − A·cos(π·H_c[k−1]/S). The input is "a pure sine wave of amplitude
  sufficient to slightly overdrive the ADC"; errors in A and C "only induce gain and offset errors" in T[k], so the
  DNL and INL from T[k] are unaffected (IEEE 1241 6.4). The test "assumes that the ADC is monotonic and has no
  hysteresis". S4 (eq. 4.1–4.5) estimates the offset from the fractions p_p and p_n of samples above and below zero,
  V_o = A·sin((π/2)(p_p − p_n)) (reconstructed from a poorly extracted scan: check the paper before quoting it); the
  cosine form above with the measured cumulative counts does not need it.
- **Sample count** (S4 eq. 2.8, checked against its numbers): N_t = π·2^{N−1}·Z²_{α/2} / β² for DNL known to ±β LSB
  with confidence 1 − α. S4: 268 000 samples for 8 bits, β = 0.1, 99 %; 4.2 million for 12 bits. (π·128·2.576²/0.01 =
  266 800 and π·2048·2.576²/0.01 = 4.27 M reproduce them.) The tool shows the β reached for the samples given.
- **Stepped ADC input** (a DMM or source log with an input column and a code column): T[k] by interpolating where the
  average code crosses k − ½ (IEEE 1241 6.2's feedback-loop idea, offline); then DNL and INL as above.

## 4. Uncertainty of a stepped DMM measurement

For n readings x_i of one visit with autocorrelation ρ_k, Zięba 2010 (S5, eq. 10–12; after Bayley and Hammersley 1946):

    σ²(x̄) = (σ²/n²) · [ n + 2 Σ_{k=1}^{n−1} (n − k) ρ_k ] = σ² / n_eff
    n_eff = n / [ 1 + 2 Σ_{k=1}^{n−1} (1 − k/n) ρ_k ]

For an AR(1) process ρ_k = ρ^k, so n_eff ≈ n (1 − ρ)/(1 + ρ) for large n (General knowledge; S5 §2 discusses AR(1)).
S5 notes that n_eff "replaces the real number of observations n" in σ²(x̄) = σ²/n_eff, and that the usual sample
variance is biased low for autocorrelated data (S5 §1, §4).

**What the owner's logs show (Measured, test-files.md):** lag-1 ρ ≈ 0.02, so AR(1) gives n_eff ≈ 0.96 n, but the
batch-means ratio is 1.16, 1.26 and 1.52 for blocks of 10, 30 and 100 readings: the noise has a 1/f-like part that
lag-1 cannot see. **Recommendation (L2):** the standard error of a visit's mean is the **batch-means** estimate
SE = s_B / √m, with m = ⌊n/b⌋ non-overlapping blocks of b = ⌈√n⌉ readings (37 for 1348) and s_B the standard deviation
of the block means; n_eff = σ²/SE² is reported for reference with the lag-1 and integrated-τ values. When m < 8 (short
visits) fall back to σ·√(τ/n) with the integrated autocorrelation time τ = 1 + 2 Σ ρ_k summed until ρ_k first turns
negative (Sokal's window; General knowledge).

**Between visits:** with v visits of a code, the pooled level's standard error is the standard deviation of the visit
means ÷ √v when v ≥ 2 (D8). With v = 2 this has one degree of freedom; the tool then shows the half-difference of the
two visits as the "run-to-run" figure and labels it so, instead of a ±1σ claim. In the owner's logs the between-run
differences (29 µV median in the upper half, 0.83–0.9 mV in the lower half) are 5–150 × a visit's SE: the between-run
term decides the error bars, and drift is shown, not averaged away (R3, goal 2).

**DNL and INL uncertainty:** DNL[k] uses two levels, so u(DNL[k]) = sqrt(u²(V[k]) + u²(V[k−1])) / Q when the visits
are independent; for the terminal-based INL, u(INL[k]) also carries the end points: INL[k] = (V[k] − V[0] − k·Q_T)/Q_T
with Q_T = (V[M−1] − V[0])/(M−1) is linear in V[0], V[k], V[M−1], so u² = (1/Q²)·[(1 − k/(M−1))²·u²(V[0]) + u²(V[k]) +
(k/(M−1))²·u²(V[M−1])] (first order, ignoring the small change of Q). The best-fit INL takes its uncertainty from the
least-squares hat matrix. Covariance between codes measured in the same run (common drift) is not modelled in L4; the
per-run results and the drift model (L12) show it instead.

## 5. Drift in long stepped tests

Known techniques (General knowledge unless a source is named):

1. **Repeat and reverse.** Run the staircase several times and in both directions; average up and down runs to cancel
   linear drift (xdevs, S7, repeats sweeps and compares; one test used a random point order).
2. **Normalise per run.** Fit each run's own terminal or least-squares line, then average the INL (D9's "normalised per
   run"): removes offset and gain drift between runs.
3. **Return to a reference code.** Measure a fixed code (e.g. mid-scale or zero) between steps and subtract its
   interpolated drift. Needs the test script to do it; the tool can use any code visited more than once (L12).
4. **Ratio to a reference.** Log the reference (or a second meter) at the same time and work with the ratio (xdevs, S7,
   averages tandem 3458A meters; L12's reference log).
5. **Model it.** V(k, t) = V[k] + o(t) + g(t)·k, smooth o and g fitted to repeated visits (L12).

**Measured on the owner's logs:** the drift is neither offset nor gain: the lower half of the levels moved by about
−0.85 mV against the upper half between runs (test-files.md). Per-run normalisation (2) cannot remove it; a
**bit-weight drift** term (the run difference fitted with the same bit pattern as the INL, §6) does. L12 adds it.

## 6. Bit-weight (superposition) models

For a binary-weighted DAC with bits b_i(k) ∈ {0, 1} of code k (General knowledge; the basis of "major-carry" testing
and of reduced-code DAC tests, which measure only the codes needed to find the weights):

    V(k) = V_0 + Σ_{i=0}^{N−1} b_i(k) · w_i + r(k)

Least squares over all measured codes gives V_0 and the weights w_i (N + 1 unknowns, M ≥ N + 1 equations); r(k) is
what superposition cannot explain (switch resistance, code-dependent loading, settling). Bit errors in LSB:
e_i = w_i / Q − 2^i. The DNL at a major carry from code 2^j − 1 to 2^j is (w_j − Σ_{i<j} w_i)/Q − 1, which is why the
largest DNL sits at mid-scale. For a **segmented** DAC with s thermometer-coded MSBs and binary LSBs:
V(k) = V_0 + Σ_{j=1}^{⌊k/2^B⌋} W_j + Σ_{i=0}^{B−1} b_i(k mod 2^B)·w_i + r(k), one weight W_j per segment (2^s − 1
unknowns) plus B binary weights; the segment count s is typed (L13).

**Measured on the owner's logs:** a 6-bit binary model on the level number explains the INL with a residual of
1.7·10⁻³ LSB rms (A) and 2.3·10⁻³ (B) against an INL rms of 0.058: superposition holds to 3 %. The residual includes
the run-to-run drift of the top bit, so the bit-weight view (L4 `bitweights.ts`, L13) is worth having early.

## 7. What a static test shows and what it does not (for the theory, L14)

- The end-point and best-fit lines differ in offset and slope; the best-fit max |INL| is never larger than the
  end-point one (MathWorks S8: best fit gives "a lower linearity error"); datasheets say which one they use.
- DNL and INL depend on the LSB chosen; ideal LSB results include the gain error, line-based ones do not.
- A 1 s DMM reading averages the DAC's noise over the meter's integration time: the static levels are measured, not
  glitches or settling (S8's model has a settling time and a hold-off; the owner's logs settle within one reading).
