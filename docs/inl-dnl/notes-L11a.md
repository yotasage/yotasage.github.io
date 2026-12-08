# INL & DNL analyser: notes of step L11a (ADC tests, engine)

Done 2026-12-08 on `inl-dnl`. Module lines are in [modules-adc.md](modules-adc.md) (`lib/inl/adc/`), [modules.md](modules.md)
(protocol and core) and [modules-harness.md](modules-harness.md) (`check-adc.mjs`). No page, no words yet (L11b).

## What was built

- **Code density** (`histogram.ts`, IEEE 1241 6.3/6.4): the codes of the log's kept readings are counted over M = 2^bits
  bins (bits and the lowest code typed, else the fewest that hold the codes; negative codes give a symmetric range).
  Ramp: eq. 20, H_ideal from the inner bins only. Sine: eq. 27 on the unit sine, mapped by the end transitions, so the
  amplitude and centre come from H[0] and H[M − 1] alone (no sine fit, D24). Both put T[1] = 0.5 and T[M − 1] = M − 1.5,
  so histogram levels are in LSB of the terminal line. The **input is guessed** by trying both models and keeping the one
  whose terminal INL has the smaller RMS (a sine read as a ramp bows by several LSB); it is marked `assumed` with both
  RMS values as the reason, and a typed input overrides. The **overdrive check**: `clipped.low/high` is false when an end
  bin is empty, with the note `adc-not-clipped` (which end, the lowest and highest code seen); the sine's overdrive in
  LSB past T[1] and T[M − 1] is given too. β99 (Doernberg et al. eq. 2.8) says how well the DNL is known.
- **Uncertainty of a histogram**: the counts are multinomial, so the levels have a "cumulative" covariance
  g_i·g_j·c·F_i(1 − F_j); the terminal and best-fit INL variances (the line's own estimate included) are exact for it in
  O(M) through running sums (`transitions.ts`). The ramp's levels are conditioned on the inner total, so T[1] and T[M − 1]
  have no spread and the terminal INL's u is 0 at both ends; the sine's ends carry the end bins' spread.
- **Stepped input** (`stepped.ts`): readings cut into steps where the input moves (auto: 8 × the median move, so an
  exact source setting splits on any change and a noisy meter stays within a step). Per transition the share of
  readings with code ≥ k at each step, joined by straight lines; T[k] is the balance point x_last − ∫ share dx. This is
  the ½ crossing for symmetric noise and, being linear in the shares, stays unbiased and honestly uncertain when noise
  puts neighbouring shares out of order. (A first version interpolated between the two steps around the ½ crossing and
  fitted a line over ±1σ: both were biased by the choice of steps and gave z up to 20 on fine steps; the sweep below
  is of the final form.) Steps coarser than the transition (fewer than 3 steps with a share strictly inside 0…1) add
  the step's dx²/12 and are counted `unresolved` (note `adc-unresolved`).
- **Lines and codes** (`transitions.ts`): DNL per code (k = 1 … M − 2), INL per transition (1 … M − 1), terminal and
  best fit, RMS DNL (eq. 45), missing codes by eq. 44 (terminal DNL ≤ −0.9), `nonMonotonic` for stepped tests (a level
  below the one before), `notFound` for transitions the input does not reach.
- **Detect** (`detect.ts`): a code column is ≥ 99.9 % whole numbers, 3+ distinct values, and no physical unit (V, A, …)
  unless its name says code/adc/count/lsb/…; code + input → `adc-stepped` (`code-and-input`), code alone →
  `adc-histogram` (`codes-only`), values alone → `dac-staircase` (`levels-only`, with the hold share), nothing →
  `no-values`. Columns are sampled to 200 000 values.

## Results

`npm run check` (check-adc.mjs), synth ADCs with a known transfer (random widths, a bow, missing codes):

| Case | Samples | Input guessed (RMS terminal INL ramp / sine) | Truth within (terminal, best fit) | Other |
|---|---|---|---|---|
| ramp, 6 bits | 300 000 | ramp (0.165 / 3.84 LSB) | 2.40 u, 2.31 u | span −1.5 … 64.5 LSB recovered; β99 0.038 LSB |
| sine, 8 bits | 1 M | sine (13.1 / 0.268 LSB) | 3.08 u, 3.08 u | A 130.010 ± 0.015 LSB (130), offset 0.308 ± 0.016 LSB (0.3) |
| ramp, 7 bits, codes 20 and 90 missing | 200 000 | ramp | 3.87 u, 3.83 u | missing [20, 90] |
| sine, 8 bits, code 77 missing (the fixture) | 400 000 | sine | 3.81 u, 2.95 u | missing [77] |
| stepped, 6 bits, 0.1 LSB steps × 50, noise 0.3 LSB, meter 20 µV | 32 550 | — | levels 2.53 u, lines 3.15 u | 651 steps found, missing [33] |
| sine not reaching the ends (120 LSB) | 300 000 | — | — | `adc-not-clipped` low and high, codes 8 … 247 seen |

A 12-bit sine of 10 M samples takes 175 ms (histogram, both input models, both lines). numpy (`ref.py adc`: eq. 20 and
27 from the counts, numpy's least squares, the INL's u from the dense multinomial covariance J·Σ·Jᵀ and R·Σ_T·Rᵀ)
agrees within 1.1·10⁻¹⁴ relative on the four histograms (DNL and INL relative to the levels they are differences of:
with a floor of 1e-6 of their own size, rounding of T ≈ 255 LSB showed as 4·10⁻⁸). A sweep of 20 seeds per setting
(not in the checks) gave a mean z² of the terminal INL of 0.94 (ramp) and 1.04 (sine), and for stepped levels 1.00,
1.07, 0.96, 0.65 (coarse 1 LSB steps, the dx²/12 term), 1.29 (5 readings a step) and 0.98 across step sizes 0.02–1 LSB
and noise 0.05–0.5 LSB.

The owner's A0 and B0 (DCV in V) are detected as `dac-staircase`, reason `levels-only`: 0.0007 % and 0 % whole numbers,
99.9 % of neighbouring readings holding their level (141 046 and 140 074 readings).

Unit tests: `adc.test.ts` (10) and `detect.test.ts` (4); `npm test` 938 passing.

## For L11b

- **Request**: `client.adc(logId, settings)` → `InlJob<AdcPayload>`; queued like `analyse` (no progress replies; a 12-bit
  histogram of 10 M samples takes 175 ms). `AdcRequestSettings` = `Partial<AdcSettings>` (`mode` `auto`/`histogram`/
  `stepped`, `input` `auto`/`ramp`/`sine`, `bits` 2–24 or null, `codeMin`, `line` `terminal`/`best-fit`, `groupTol`) plus
  `selection` (the log's, as in `LogSettings`) and `codes: { log, clock } | null` (the code log of a stepped test; the
  input log is the one asked about). The core keeps one result per log under `stageKey('adc', [group keys], settings)`;
  asking again with the same settings returns the kept object. `AdcError` (no codes, all in one code, no steps, no code
  log for `stepped`) comes back as `error { no-data }` with a plain message.
- **Payload**: `AdcPayload { log, key, detected: Detected, result: AdcResult | null }`; `result` is null when the mode is
  `auto` and the log is a DAC staircase. `detected.reason` and `histogram.inputReason` are `{ key, params }` like the hints.
  `result.settings` holds the resolved mode, input, bits and codeMin, so the switch can show "automatic: sine".
- **Words keys it will need** (`inl.adc.*`): the three modes; detect reasons `code-and-input`, `codes-only`,
  `levels-only`, `no-values`; input reasons `input-sine`, `input-ramp`, `input-few-codes`; notes `adc-not-clipped`,
  `adc-few-samples`, `adc-missing`, `adc-dropped`, `adc-unmatched`, `adc-not-found`, `adc-nonmonotonic`,
  `adc-unresolved`; tiles max |DNL|, max |INL|, missing codes, the sine's amplitude and offset (LSB) or the ramp's span,
  β99; units "LSB" for histograms and the input's unit for stepped levels (`transitions.unit`).
- Arrays are indexed by code − `codeMin`: `dnl[k]` is code k's width error (NaN at both end codes), `inl[k]` and `t[k]` the
  transition into code k (NaN at index 0). Missing codes are codes, not indices.
- The fixture `?inlFixture=adc` exists in the protocol and core (`adc-sine`: 8 bits, sine, code 77 missing; `adc-in` with
  its code log `adc-code`: 6 bits stepped, code 20 missing); the page only has to ask for it.
- `core.ts` is at 39.9 kB of the 40 kB budget: L11b should add nothing there (or move `stepTicks`/helpers out first).
- Work left: BL401 (input and code columns in one file), BL402 (ideal line in volts, gain and offset errors, sine fit),
  BL403 (skewed noise, hysteresis, correlated levels).
