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
  step to code 4 goes the wrong way — computed (DNL[4] = 0.35 + δ < −1, p6).

## 2 Every visit counts, and the error bars

- p1: a code's level is the mean of its settled readings over every visit — T (D8, lib/inl/levels.ts).
- p2 and its equation: the variance of the mean of correlated readings, n_eff, the sample variance biased low — S5
  eq. 10, 12, §1.
- p3: ρ₁ ≈ 0.02; batch-means ratio 1.16, 1.26, 1.52 at 10, 30, 100 readings — M (research-methods.md §4). Batch means
  with b = ⌈√n⌉ — T (research-methods.md §4, lib/inl/levels.ts).
- p4: between-run change 5–150 × a visit's SE — M (research.md). The run-to-run term by the method of moments,
  Student t with Welch–Satterthwaite df — T (D23); the t and df themselves — G. Coverage 91.6–96.2 % (written 92–96 %)
  against 12 % — M on synth pairs (D23, notes-L4b.md).

## 3 Runs and drift

- p1, p2: runs, dwell classes, per-run results, pooled or normalised per run — T (D9).
- p3 and its equation: the drift model, degrees by leave-one-visit-out error, L at the middle of the span — T
  (notes-L12a.md, lib/inl/drift.ts).
- p4: the lower half moved about −0.85 mV between runs, a bit-weight change normalisation cannot remove — M
  (research-methods.md §5, test-files.md).

## 4 Bit weights and major carries

- p1 and its equation: superposition, least squares for the weights, bit errors w_i/Q − 2^i — G (research-methods.md
  §6), T (lib/inl/bitweights.ts).
- p2 and its equation: the carry step is the new weight less the lower ones; the largest DNL often at mid-scale — G
  (research-methods.md §6, derived from p1's model).
- p3: carry 31 → 32, DNL about −0.21 LSB; weights explain the INL to about 3 % (1.7·10⁻³ against 0.058 LSB RMS) — M
  (research-methods.md §6, notes-L13a.md). Segmented DACs, segment bits typed — T (L13a).

## 5 Averaging time and the Allan deviation

- p1: what the Allan deviation shows; 1/√τ for white noise — G (no source on the S-list; BL408).
- Equation (overlapping form) and p2 — T (notes-L13a.md, lib/inl/arch.ts; written with means of m readings, which is
  the cumulative-sum form there divided by m). Plain σ/√n too small with slow noise — S5 (§1, the sample variance biased
  low; eq. 10). Batch-means ratio — T.
- p3: code 32, 1348 readings; 22.7 µV still falling at 256 s; 31.6 µV minimum at 91 s — M (notes-L13a.md).
- p4: effective and noise-free resolution, 6.6 σ "as on ADC datasheets" — T (notes-L13a.md), G for the datasheet
  convention.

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

## 7 The assumed full scale

- p1, p2 and the equation: bits from the code count, the median of the bit-0 steps, 2^N × LSB snapped within 0.5 %,
  the code nearest 0 V anchored within 1 % FS — T (D25, lib/inl/fullscale.ts).
- p3: "Assumed from the data" in the Inspector, "assumed line" on the tiles, typed values, Automatic and undo — T
  (`inl.fs.head`, `inl.fs.tag` in lib/ui/i18n/inlSettings.ts).
- p4: bit-0 steps 97.78–97.83 mV, within 0.2 % of 97.656 mV; 6.25 V per output, 12.5 V differential, code 63 at 0 V;
  gain error about −1.5 % FS — M (D25, notes-L13c.md).
- p5 and its equation: IEEE 1241's Q = FSR / number of codes — S1; TI's 1 LSB = FSR/(2^n − 1) — S3. Both offered in
  the Inspector — T (`inl.lin.divisorHint`).

## Short lines that link to a topic

T (components/Inl/theoryTopics.ts): the summary tiles' terms (LSB, zero, offset, gain, max |DNL|, max |INL|, RMS DNL,
monotonic, limits → 1; resolution → 5; runs → 3; readings and levels → 2; offset and gain against an assumed line → 7),
every ADC tile → 6, and each hint a "More on …" link (carry and bit hints → 4, noise and averaging hints → 5, slow
noise → 2, INL shape hints → 1).
