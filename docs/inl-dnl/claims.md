# INL & DNL analyser: claims checklist (theory and short lines)

Every factual sentence of the theory on `/inl-dnl/main` (components/Inl/Theory.tsx, words in
`lib/ui/i18n/inlTheory.ts` and `inlTheory2.ts`), with where it comes from. Written in step L14a.

**Kinds.** **S** a source of [research.md](research.md)'s S-list, cited on the page with its key in `references.bib`
and the clause, section or equation it was read for: S1 = `IEEE1241v2010` (read: clauses 6.3, 6.4, 7.4, 8.2, 8.4–8.6),
S2 = `IEEE1658` (not read: only that it exists), S3 = `TISLAA013` (read: §2–3.4; title checked in L14a from the PDF's
own metadata, "Understanding Data Converters", 1995), S4 = `Doernberg1984` (read: pp. 820–823), S5 = `Zieba2010`
(read: §1–3). **Def** a definition or the tool's wording. **T** describes the tool (the module named). **M** measured
on the owner's logs, as [test-files.md](test-files.md) and the step notes give it. **G** general knowledge, said
without a citation. S7, S8, S10 and S11 were only read through a summary and S6 not at all, so none of them is cited
(BL408).

**Checks.** Area `theory` of `npm run ui` (scripts/harness/inl/ui-theory.mjs): every citation number has its
reference at that place in the list, every listed reference is cited, the 18 equations are MathML with no KaTeX
error, the contents and the short lines' links open and reach their topic. `lib/referencesCatalog.test.ts`: the
references page lists `/inl-dnl/main` as citing `Doernberg1984`.

## 1 INL and DNL, the LSB and the lines

- p1: a DAC's level V[k]; an ADC's transition level T[k] — S1 (transition levels, 6.3). How this page measures — T
  (lib/inl/levels.ts, lib/inl/adc/).
- p2: the LSB from a line; three lines — Def, research-methods.md §2. Terminal and independently based names; the
  independently based line is meant unless said otherwise — S1 7.4. End-point line "the usual definition … verified more
  directly" — S3 §3.4. End-point first, both in the table — T (D10, lib/inl/linearity.ts).
- Equations Q_T, L_T and the least-squares line — Def (research-methods.md §2).
- p3: DNL and INL definitions — S1 8.2, eq. 40, 43 (ADC form); S3 §3.3, §3.4 (DAC form). INL as the running sum of
  DNL on the terminal line — S3 §3.4.
- p4: max |DNL|, max |INL| — S1 8.2; RMS DNL — S1 eq. 45; INL in % FS — S1 eq. 39.
- p5: offset and gain error — S3 §3.1, §3.2. Shown when the full scale is typed or assumed — T (D25). Measured lines
  leave offset and gain out — Def.
- p6: DNL < −1 LSB is a backward step — Def. "If the DNL exceeds 1 LSB … can become nonmonotonic" — S3 §3.3.
  Monotonic, inverting — S1 8.6. The N side of the differential DAC is one — M (owner's answer, D18).
- p7: IEEE 1658 is the DAC standard and was not read — S2 (existence and scope only).
- Figures (T2; words in `lib/ui/i18n/inlTheoryFig.ts`, every number from lib/inl/theory/linesFig.ts, which the unit
  tests compare with `linearityTable`; area `theoryfig` compares the drawn numbers with the engine's). **anatomy**: a
  3-bit DAC with errors far larger than a real one's (Def, D66); the step 3 → 4 of 1.35 LSB gives DNL[4] = +0.35 LSB
  and code 4 lies +0.55 LSB above the end-point line — computed (the p3 definitions, S1 8.2, S3 §3.3, §3.4).
  **lines**: the best-fit line by least squares lies closer to the levels as a whole, so the same levels' max |INL| is
  0.55 LSB against the end-point line and 0.31 LSB against the best fit, and a datasheet's end-point INL is the larger
  figure — computed on these levels (Def, research-methods.md §2; datasheets' end-point line S3 §3.4); that the
  best fit gives the smaller max |INL| holds for these levels (least squares minimises the squares, not the largest
  error) and the caption says it of "the same converter" shown. **sum**: each INL is the one before it plus its step's
  DNL — S3 §3.4 (terminal line); moving one level changes DNL[k] and DNL[k+1] by the same amount in opposite
  directions and INL[k] alone — follows from the p3 definitions with the end points fixed (Def); below −1.35 LSB the
  step to code 4 goes the wrong way — computed (DNL[4] = 0.35 + δ < −1, p6). **offsetGain** (T3; numbers from
  linesFig.ts, tested against `linearityTable` with the typed ideal line): offset +0.6 LSB (+7.5 % FS) and a span 8 % too
  large give a gain error of +0.56 LSB (+7 % FS) — computed; offset error is code 0 against the ideal line, gain error
  the last code against a line parallel to the ideal through the measured code 0 — S3 §3.1, §3.2; the ideal line from
  bits and full scale alone, INL and DNL against a line through the levels unchanged by either — Def (p2, p5).
  **nonMono** (T4; linesFig.ts, tested against `linearityTruth` and `linearityTable`): a 3-bit DAC whose step 4 → 5 is
  −0.40 LSB gives DNL[5] = −1.40 LSB, below −1 LSB, not monotonic at code 5 — computed (p6's rule, S3 §3.3); a falling
  staircase has a negative LSB (−1 LSB), max |DNL| 0.15 LSB, and is monotonic and inverting, as the engine reports it
  (`monotonic-inverting`) — computed and T; "monotonic, inverting" — S1 8.6; the N side of a differential DAC falls —
  Def (p6). The errors far larger than a real converter's — Def (D66).
  **dacAdc** (T5; linesFig.ts `DAC_ADC_E100`, `DAC_ADC_T100`, tested against adc/synth.ts `quantise`): a 3-bit DAC's
  levels, V[5] = 4.94 LSB; a 3-bit ADC's staircase, each transition level the input where the code changes from k − 1
  to k, T[3] = 2.60 LSB — computed; level and transition level as the same idea from either side — Def (p1, S1);
  the small errors made up — Def (D66).

## 2 Every visit counts, and the error bars

- p1: a code's level is the mean of its settled readings over every visit — T (D8, lib/inl/levels.ts).
- p2 and its equation: the variance of the mean of correlated readings, n_eff, the sample variance biased low — S5
  eq. 10, 12, §1.
- p3: ρ₁ ≈ 0.02; batch-means ratio 1.16, 1.26, 1.52 at 10, 30, 100 readings — M (research-methods.md §4). Batch means
  with b = ⌈√n⌉ — T (research-methods.md §4, lib/inl/levels.ts).
- p4: between-run change 5–150 × a visit's SE — M (research.md). The run-to-run term by the method of moments,
  Student t with Welch–Satterthwaite df — T (D23); the t and df themselves — G. Coverage 91.6–96.2 % (written 92–96 %)
  against 12 % — M on synth pairs (D23, notes-L4b.md).
- Figure **visits** (T3; poolFig.ts, seeded synth readings, tested against the steps stage and `poolLevel`): three
  runs (up, down, up to code 2), 12 readings a visit, the first 3 settling and left out — Def (the figure's input) and T
  (D8, the steps stage leaves settling readings out); code 2's visit means with 95 % bars (Student t on the visit's
  SE, σ/√n as the steps stage takes it for 9 readings, with its n − 1 = 8 degrees of freedom) and the level pooled from all 27 settled readings, 2.359 ± 0.080 LSB with the between-visit spread
  in its band — computed by `pool`, which the unit tests compare with `poolLevel` (T, D23). Topic 3 p1 links to it too.
- Figure **runTerm** (T4; poolFig.ts `RUN_TERM_SPEC`: 5 codes, 3 runs, a run-to-run shift of σ 0.06 LSB, a visit SE of
  0.008 LSB, seed 4; tested against `poolLevel`): per code the run means, the truth and the pooled level
  with two 95 % bars; the bar of the within-visit noise alone holds the truth at 0 of 5 codes, the bar with the
  run-to-run term at 5 of 5 — computed on this made-up input (Def); what the two bars are — T (D23, p4).
- Figure **blocks** (T5; poolFig.ts `BLOCKS_SPEC`: 240 readings of σ 10 µV, the second row plus a 0.9 µV random
  walk, seed 103; tested against the steps stage's `visitMeasurer` SE): 15 blocks of b = 16 with their means; the
  batch-means SE over σ/√n is 1.0 for white noise and 1.6 with slow noise — computed; σ/√n too small with slow noise —
  S5 §1 (as p2); batch means take the error bar from the blocks' scatter — T (p3, lib/inl/levels.ts).

## 3 Runs and drift

- p1, p2: runs, dwell classes, per-run results, pooled or normalised per run — T (D9).
- p3 and its equation: the drift model, degrees by leave-one-visit-out error, L at the middle of the span — T
  (notes-L12a.md, lib/inl/drift.ts).
- p4: the lower half moved about −0.85 mV between runs, a bit-weight change normalisation cannot remove — M
  (research-methods.md §5, test-files.md).
- Figure **topBit** (T4; poolFig.ts `TOP_BIT_SPEC`: a 6-bit DAC, the top bit's weight changed by 0.85 LSB between two
  runs, reading noise 0.02 LSB, seed 1; tested against `fitBitWeights` on each run): the run difference jumps at code
  32; its least-squares straight line (what normalising per run removes, T: runs.p2) rises
  +1.26 LSB across the codes and leaves the jump; the bit-weight fit of the difference gives the top bit +0.85 LSB and the
  others at most 0.01 LSB — computed; the same kind of change as p4's measured one, made up larger — Def (D66).
- Figure **normalise** (T5; poolFig.ts `NORMALISE_SPEC`: 8 codes, run 2 with +0.3 LSB offset and +4 % gain, noise
  0.025 LSB, seed 2; tested against chart/compareData.ts `runInl`): pooled, each run less the pooled level up to
  0.27 LSB; normalised (each run fitted onto the pooled levels by least squares, `runInl`'s rule), within 0.01 LSB —
  computed; what normalising per run takes away (each run's offset and gain) — T (runs.p2, D9).

- Figure **drift** (K20b; driftFig.ts `DRIFT_SPEC`: a made-up 4-bit DAC in four runs over 2.9 h; Figure 11): o(t) and
  g(t) with their 95 % bands, the visits, L taken at the middle of the span — computed by the drift model
  (lib/inl/drift.ts) on a made-up log; its numbers are the engine's — T (p3); no source.

## 4 Bit weights and major carries

- p1 and its equation: superposition, least squares for the weights, bit errors w_i/Q − 2^i — G (research-methods.md
  §6), T (lib/inl/bitweights.ts).
- p2 and its equation: the carry step is the new weight less the lower ones; the largest DNL often at mid-scale — G
  (research-methods.md §6, derived from p1's model).
- p3: carry 31 → 32, DNL about −0.21 LSB; weights explain the INL to about 3 % (1.7·10⁻³ against 0.058 LSB RMS) — M
  (research-methods.md §6, notes-L13a.md). Segmented DACs, segment bits typed — T (L13a).
- Figure **carry** (T3; bitsFig.ts, `dacLevels` with bit errors +0.02, −0.04, −0.10, −0.45 LSB, tested against the
  engine and `carrySteps`): DNL[8] = −0.30 LSB, the largest, at the major carry 0111 → 1000; DNL[4] = DNL[12] = −0.04 LSB where
  only the two lowest bits turn off — computed; why — G (p2's equation).
- Figure **weights** (T4; bitsFig.ts `WEIGHTS_SPEC`, `dacLevels`): a 3-bit DAC's levels as stacks of the weights of
  the bits that are on, w₀ = 1.08, w₁ = 1.94, w₂ = 4.10 LSB, code 111 at 7.12 LSB, their sum — computed (p1's model,
  G); the ideal staircase dashed — Def.

## 5 Averaging time and the Allan deviation

- p1: what the Allan deviation shows; 1/√τ for white noise — G (no source on the S-list; BL408).
- Equation (overlapping form) and p2 — T (notes-L13a.md, lib/inl/arch.ts; written with means of m readings, which is
  the cumulative-sum form there divided by m). Plain σ/√n too small with slow noise — S5 (§1, the sample variance biased
  low; eq. 10). Batch-means ratio — T.
- p3: code 32, 1348 readings; 22.7 µV still falling at 256 s; 31.6 µV minimum at 91 s — M (notes-L13a.md).
- p4: effective and noise-free resolution, 6.6 σ "as on ADC datasheets" — T (notes-L13a.md), G for the datasheet
  convention.
- Figure **allan** (T3; noiseFig.ts, 4096 seeded readings of σ = 30 µV white noise and the same plus a 1.2 µV random
  walk, curves by `allanCurve` on `allanGrid`, compared with ref.py's numpy by check-theoryfig.mjs): white noise along
  1/√τ — computed and G (p1); the slow-noise curve's minimum 6.3 µV at m = 45, the batch-means ratio near 1 for white
  noise and 16.2 at m = 1024 for slow noise — computed; "σ/√n that many times too small" — the ratio's definition (p2
  equation, T).
- Figure **resolution** (T5; noiseFig.ts `RESOLUTION_SPEC`: σ 30 µV, span 6.25 V; tested against arch.ts
  `resolution`): effective log₂(span/σ) = 17.7 bits, noise-free log₂(span/6.6σ) = 14.9 bits, 6.6 σ = 198 µV —
  computed; ±3.3 σ holds 99.9 % of Gaussian noise — G (99.90 %); the two numbers are what the tool shows — T (p4,
  notes-L13a.md).

## 6 ADC tests: histograms and steps

- p1: the code density test — S4 (read pp. 820–823), S1 6.3.
- p2 and its equations: ramp histogram, end bins left out, transitions from the cumulative count — S1 eq. 20; DNL from
  counts — S4 eq. 2.1.
- p3 and its equation: sine histogram T[k] = C − A cos(π H_c[k−1]/S) — S1 eq. 27; slight overdrive, A and C errors
  only gain and offset, monotonic and no hysteresis assumed — S1 6.4.
- p4: the input assumed by the smaller INL; the overdrive tile — T (lib/inl/adc/, D26 and notes-L11a.md).
- p5: missing code at DNL ≤ −0.9 — S1 eq. 44. Samples needed, 268 000 for 8 bits / 0.1 LSB / 99 % — S4 eq. 2.8
  (research-methods.md §3 reproduces the number). β99 — T.
- p6: the stepped test, the ½ crossing — T (notes-L11a.md). IEEE 1241's feedback-loop clause (6.2) was not read, so it
  is not cited.
- Figure **ramp** (T3; adcFig.ts, `adcLevels` seed 156 with code 11 missing, a seeded uniform ramp, tested against
  `analyseHistogram` at every slider position and against ref.py's numpy by check-theoryfig.mjs): counts in proportion
  to code width, DNL = count / ideal count − 1 with the end codes left out — S1 eq. 20, S4 eq. 2.1; code 24 true DNL
  +0.50 LSB, measured +0.44 LSB at 10⁴ samples; the readouts (measured max |DNL| without the missing code, the true
  one, the largest |measured − true| over all codes, β₉₉ = Z₉₉/√H_ideal as the tile gives it) — computed and T; more
  samples bring the measured DNL closer to the truth — S4 eq. 2.8 (p5), seen in the readouts (largest error 0.50 LSB at
  10³ samples, 0.01 LSB at 10⁶).
- Figure **sine** (T4; adcFig.ts, a seeded 6-bit ADC read by 10⁵ samples of `sineCodes`, tested against `sineLevels`,
  `analyseHistogram` (sine) and `idealCounts`, and against ref.py's numpy by check-theoryfig.mjs): amplitude 33.5 LSB
  around 31.8 LSB, overdrive up to 2.7 LSB, the middle code 946 samples, the end codes 11 654 and 12 926 — computed; a
  sine spends longest near its peaks, so the histogram is bathtub-shaped with the arcsine density, and the end codes
  take the clipped samples — S1 6.4 (eq. 27, p3), the ideal counts as chart/adc.ts draws them — T.
- Figure **stepped** (T4; adcFig.ts, `steppedAdc` with a 4-bit ADC, input noise σ 0.25 LSB, steps of 0.05 LSB, 40
  readings each, seeded; tested against `stepGroups` + `steppedLevels`): the share of a step's readings at code ≥ 8
  against the input, T[8] = 7.85 LSB where it crosses ½ against the true 7.84 LSB — computed; the share crossing ½ is
  the average code crossing k − ½ when only codes k − 1 and k occur — Def (p6, T: notes-L11a.md); the ideal noise
  curve Φ((x − T)/σ) of Gaussian noise — G.

## 7 The assumed full scale

- p1, p2 and the equation: bits from the code count, the median of the bit-0 steps, 2^N × LSB snapped within 0.5 %,
  the code nearest 0 V anchored within 1 % FS — T (D25, lib/inl/fullscale.ts).
- p3: "Assumed from the data" in the Inspector, "assumed line" on the tiles, typed values, Automatic and undo — T
  (`inl.fs.head`, `inl.fs.tag` in lib/ui/i18n/inlSettings.ts).
- p4: bit-0 steps 97.78–97.83 mV, within 0.2 % of 97.656 mV; 6.25 V per output, 12.5 V differential, code 63 at 0 V;
  gain error about −1.5 % FS — M (D25, notes-L13c.md).
- p5 and its equation: IEEE 1241's Q = FSR / number of codes — S1; TI's 1 LSB = FSR/(2^n − 1) — S3. Both offered in
  the Inspector — T (`inl.lin.divisorHint`).
- Figure **bit0** (T5; fullscaleFig.ts `BIT0_SPEC`, a 6-bit DAC of 6.25 V with bit errors; tested against
  `guessFullScale`): 32 bit-0 steps, their median Q₀ = 97.8 mV, 2⁶ · Q₀ = 6.26 V within 0.2 % of 6.25 V, assumed 6.25 V
  — computed and T (D25, p1, p2); an even → odd step changes bit 0 alone and crosses no carry, every odd → even step
  has a carry — Def (binary counting); the bit errors made up larger than a real one's — Def (D66).
- Figure **lsbDef** (T5; fullscaleFig.ts `LSB_DEF`, 2 bits, FSR = 1, by definition): IEEE 1241's Q = FSR/2^N = 0.25,
  the last level 1 LSB below FSR — S1; TI's Q = FSR/(2^N − 1) = 0.333, levels at both ends — S3; the two differ little
  with many bits and a lot with few — follows from 2^N against 2^N − 1 (Def).

## Short lines that link to a topic

T (components/Inl/theoryTopics.ts): the summary tiles' terms (LSB, zero, offset, gain, max |DNL|, max |INL|, RMS DNL,
monotonic, limits → 1; resolution → 5; runs → 3; readings and levels → 2; offset and gain against an assumed line → 7),
every ADC tile → 6, and each hint a "More on …" link (carry and bit hints → 4, noise and averaging hints → 5, slow
noise → 2, INL shape hints → 1).
