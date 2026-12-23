# Notes K21: the ADC tests' engine (BL401, BL402, BL403, BL443, BL444, BL445), 2026-12-23

Step K21 of [backlog-sweep.md](backlog-sweep.md): engine, unit tests and numpy references. Nothing of it shows on the page
yet; that is K22.

| item | commit | state |
|---|---|---|
| BL401 input and codes as two columns of one file | 92d80a42 | done |
| BL444 typed full scale and low end; gain and offset | de1057ca | done, with a fix (section 1) |
| BL445 histogram gain and offset from a typed sine or ramp | 1cedf32f | done |
| BL402 | de1057ca (typed ideal), 1cedf32f (volts), 1f4fc947 (sine fit) | done |
| BL403 ½ crossing, hysteresis, correlated levels | 0d9ec785, 04c4026d (faster) | done, limits in section 3 |
| BL443 limits verdict | 8f0adc8b | done |

## 1. A bug found on the way

An ADC whose codes fall as the input rises had its transition levels mirrored in the input's range. Its DNL and INL were
right. Fixed in de1057ca; such an ADC now has a negative LSB. No golden holds one, so no golden changed.

## 2. Decisions

- **Columns are kept only when a file has a code column** (at most four, `KEPT_COLUMNS`). Other logs take the memory they
  took before.
- **Automatic mode is as it was (D26).** Columns are looked at only when the stepped test is chosen. Typed columns go before
  a linked code log; columns are found automatically only when no code log is linked.
- **The input range is mid-tread:** the first ideal transition is `rangeLow` + Q/2. For an ADC specified with its first
  transition at Q, type `rangeLow` half an LSB higher.
- **IEEE 1241's G and V_os (eq. 37, 38)** are the standard's on the terminal line. On the best-fit line the same formulas
  use that line's slope and first transition. That is the tool's own choice: I did not check it against the
  standard's regression text.
- **A typed sine and ramp are separate settings**, so switching the input never reads one as the other. The typed uncertainty
  scales the levels about the sine's centre or the ramp's start.
- **The histogram's full scale** may be typed or assumed (the 0.5 % rule of D48), as in the stepped test.
- **The sine fit** starts from `fftReal` and `sineFit4` of `lib/dsp/`, called as they are. The last rounds are the step's own
  Gauss–Newton, because `sineFit4` takes no gaps and an overdriven sine must leave readings out. They are left out by
  where the fit lies: leaving them out by the code read pulled the amplitude down (mean z² 2.4).
- **Hysteresis is H = T_up − T_down**, always worked out when the input goes both ways. IEEE 1241 has a clause on it (8.7),
  which research-methods.md marks as not read in full, so the page must call this the tool's own definition.
- **`level` and `correlated` are off by default**, so today's results stay the same.
- **Limits:** the INL at index k is that of the transition into the code, the DNL that of the code. |value| + 1.96·u, as
  the ADC charts' bars. "Pass" needs everything a limit applies to found; a fail is a fail anyway.

## 3. What the ½ crossing can and cannot do

`level: 'half'` fits a logistic curve with a quadratic exponent to the shares near ½. Measured on 31 levels, 0.1 LSB steps
and 20 to 60 seeds; the script was thrown away, `steppedK21.test.ts` keeps one case. z² is the squared error over u²,
1 when u is right.

| noise | readings per step | mean z² | mean error, LSB | mean u, LSB |
|---|---|---|---|---|
| normal, 0.4 LSB | 10 / 20 / 40 / 200 | 1.38 / 1.25 / 1.15 / 0.97 | within 0.004 | 0.064 to 0.015 |
| normal, 1 LSB | 10 / 20 / 40 / 200 | 1.14 / 1.10 / 1.06 / 1.08 | within 0.005 | 0.102 to 0.023 |
| normal, 0.2 LSB | 10 / 20 / 40 / 200 | 1.53 / 1.15 / 1.17 / 1.13 | within 0.001 | 0.046 to 0.011 |
| skewed, scale 0.6 LSB | 10 / 20 / 40 / 200 | 1.36 / 1.36 / 1.31 / 1.37 | −0.005 to −0.015 | 0.052 to 0.012 |
| skewed, scale 0.3 LSB | 10 / 20 / 40 / 200 | 1.54 / 1.16 / 1.35 / 1.37 | −0.001 to −0.008 | 0.039 to 0.010 |

- **Its u is up to about 20 % too small** with few readings per step or skewed noise, and up to 1 % of the levels at 10
  readings per step lie more than 4 u off. The balance point's error with the skewed noise of scale 0.6 is 0.12 LSB.
- **It needs about 6 input steps inside the noise.** With fewer, dx²/12 is added and the code counts as unresolved, so the
  note `adc-unresolved` comes sooner than with `mean`.
- With hysteresis and skewed noise together, the level over both directions is not the middle of the two. The two
  directions' own levels are right.

## 4. Checks

`check-adc-k21.mjs` (called by `check-adc.mjs`) compares every figure with `ref_k21.py`, which starts from the raw readings
and uses dense matrices. Allowed: 1e-9, for the sine fit 1e-8.

| case | the truth within | numpy within |
|---|---|---|
| one file, three column orders, code 33 missing | 3.58 u | 1.7e-14 |
| typed range: +2.1 % and +13 mV; −8 % and −50 mV; inverting | 3.15 u | 5.3e-14 |
| typed sine and ramp, with and without an uncertainty, missing codes | 2.06 u | 4.2e-15 |
| sine fit: 3 % over, 60 % over with code 77 missing, inside | 131.5005 ± 0.0033 against 131.5 codes | 2.0e-13 |
| two sweeps each way, code 33 missing: normal and skewed noise, with and without hysteresis | 3.85 u | 3.4e-14 |
| limits per code: a curve in % FS and one in volts, code −14 missing | verdict of every code the same | 3.3e-14 |

The reference for the ½ crossing uses the same window rule as the engine (it is the definition) and its own solver. The
correlated uncertainties are also checked against the scatter of 300 runs: the variance over u² is within 0.8 to 1.25.

**Time**, 16 bits, 1.3 million readings, sweeps both ways, noise over many codes: 0.4 s at the defaults, 1.6 s with
`correlated`, 2.4 s with `half`, 3.6 s with both. The core's `adc` request has never reported progress (section 7).

**Everything on 04c4026d:** typecheck, `check:repo`, the 677 INL unit tests on Node 22 and the ui areas adc, memory and bjs
(B-JS 113.3 kB, bar 113.5) pass. `npm run check` with the owner's logs fails only on the ten known t-factor differences (3.1 to
3.9e-9); an earlier run on 8f0adc8b also had the known B-SETTING time, 115.5 ms.

**Files outside `lib/inl/adc/` changed:** `lib/inl/types.ts`, `lib/inl/logs.ts`, `lib/inl/worker/core.ts` and
`protocol.ts`, `lib/inl/export/session.ts`, `lib/inl/memory/prefs.ts`, `components/Inl/adcRuns.ts`,
`scripts/harness/inl/check.mjs` and `check-adc.mjs`. Nothing shared with the other studio tools.

**The lock:** early in the step two runs of the numpy check and several short statistics scripts ran without it. All
later builds, checks and timings held it.

## 5. For K22

**Settings.** They are fields of the `adc` request's `settings`. On the page they live in `AdcEdit.more`
([more.ts](../../lib/inl/adc/more.ts)), which the session, the settings link and the kept settings already read and write.
Use `tidyAdcMore` before storing: a default is left out, and an entry without any is as before.

| setting | type | default | range | used by | suggested words |
|---|---|---|---|---|---|
| `bits` | whole number or null | null (from the codes) | 2 … 24 | both | Bits |
| `codeMin` | whole number or null | null (0, or −2^(bits − 1)) | ± 2^31 | both | Lowest code |
| `groupTol` | number or `auto` | `auto` | from 0, input's unit | stepped | A new step starts at |
| `columns` | {input, codes} or absent | absent (found) | names in the file | stepped | Input column, Code column |
| `fullScale` | number or null | null (assumed) | 1e-12 … 1e12, input's unit | both | Full scale |
| `rangeLow` | number or null | null | ± 1e12, input's unit | both | Range starts at |
| `sine` | {amplitude, centre or null, u or null} or null | null | amplitude > 0, u ≥ 0 | histogram, sine | Amplitude (peak), Centre, Uncertainty (u) |
| `ramp` | {from, to, u or null} or null | null | to > from, u ≥ 0 | histogram, ramp | Lowest input, Highest input, Uncertainty (u) |
| `sineFit` | true or false | false | | histogram, sine | Fit the sine in time |
| `level` | `mean` or `half` | `mean` | | stepped | Level: mean of the transition, ½ crossing |
| `correlated` | true or false | false | | stepped | Neighbouring levels share readings |

**Things the page must do with them**

- `InspectorAdc.tsx`'s `set` deletes the log's entry when mode and input are null: it must keep one with `more`.
- With the stepped test chosen and no code log, `adcRequestOf` still gives `need-code` unless `more.columns` is set. Offer
  the columns of `PartInfo.columns` ({name, unit, kind}) there, or send `columns` when there is one code column and one
  value column.
- The input's unit of a two-column file is `payload.columns.inputUnit`, not the log's own (`adcShownAll`).

**Results and when they are absent** (all in `AdcResult`, [types.ts](../../lib/inl/adc/types.ts))

| field | what | absent |
|---|---|---|
| `AdcPayload.columns` | the columns used and whether they were typed | the test did not use two columns |
| `transitions.gain.from` | `typed` or `assumed` | `gain.kind` is `none` |
| `transitions.offset` | per line the offset (unit, LSB, % FS), G, V_os, each with u | `kind: 'none'` with `why` |
| `histogram.known` | levels and LSB in the input's unit; `positioned` false: counted from the sine's centre | null: nothing typed, or an end code is empty |
| `histogram.fit` | sine fitted in time: amplitude, offset, cycles, residual, readings used and left out | null: not asked for or a ramp; `kind: 'none'` with `why` |
| `stepped.hysteresis` | H and u per transition, both directions' levels, largest, mean | `kind: 'none'` with `why` |

**The verdict:** `checkAdcLimits(result, 'terminal' or 'bestFit', limits)` of [limits.ts](../../lib/inl/adc/limits.ts), with
the page's own `Limits`. It is pure: call it on the page when a limit or the line changes, from an ADC chunk and not the
first load. null: no limit typed. `pass` null: not everything could be checked; say why from `why` and `noValue`. A limit
in V is in the input column's unit here (as BL442). Then BL448 can close too.

**New reasons and notes** (keys as `why.key` or in `notes`)

| key | where | suggested English |
|---|---|---|
| `gain-clip` | gain, offset | The input as typed does not fill both end codes, so the levels cannot be put in its unit |
| `offset-hist` | offset | A histogram's levels are on the code scale; type the input's amplitude or range to get an offset |
| `offset-range` | offset | Type where the ADC's range starts to get an offset error |
| `offset-centre` | offset | Type the sine's centre to get an offset error |
| `gain-ends`, `gain-fs` | offset too | the gain's words |
| `fit-few` | sine fit | Too few readings in a row for a fit |
| `fit-no-sine` | sine fit | The readings are not one evenly sampled sine |
| `hyst-one-way` | hysteresis | The input only went one way ({up} steps up, {down} down) |
| `hyst-no-common` | hysteresis | No transition was found both ways |
| `adc-corr-cut` | note | The noise spans so many codes that only levels up to {band} codes apart are correlated |
| `limit-volts` | verdict | A limit in the input's unit needs the histogram's input typed |

`inl.adc.gain.gain-hist` should now add that the input's amplitude or range can be typed. `adc-unresolved` says "within one
input step"; with `level: 'half'` it means "too few input steps to see the transition's shape".

## 6. For the owner

1. **Should `correlated` be on by default?** It is the truer uncertainty: independent levels overstate the DNL's where the
   noise spans several codes. It would change today's bars and some verdicts, so it is off.
2. **Is the ½ crossing worth a place in the Inspector?** It matters only for skewed noise, and its uncertainty is a little too
   small (section 3). I suggest showing it under the advanced settings.

## 7. For the coordinator to merge

**Module map** (`modules-adc.md`)

- `columns.ts` (K21, BL401): `keepColumns`, `pickColumns`, `joinColumn`, `xIsValues`, `ColumnPair`, `KEPT_COLUMNS`: which columns
  of a file are kept and which pair is the input and the codes.
- `more.ts` (K21): `AdcMore`, `tidyAdcMore`, `readAdcMore`: the typed settings beyond mode and input, for session, link and prefs.
- `gain.ts`: also `adcOffset`, `offsetLine`, `AdcIdeal`, `NO_IDEAL` (K21, BL444).
- `known.ts` (K21, BL445): `knownInput`: a histogram's levels in the input's unit, gain and offset from a typed sine or ramp.
- `sineFit.ts` (K21, BL402): `fitCodeSine`: the sine of a histogram test fitted to the codes in time.
- `stepLevels.ts` (K21, split from stepped.ts, which re-exports it): `stepGroups`, `shareAtLeast`, `steppedLevels`, `codesFall`.
- `crossing.ts` (K21, BL403): `halfLevels`: the ½ crossing by a local logistic fit.
- `levelCov.ts` (K21, BL403): `bandedCov`, `BAND_MAX`: the covariance of neighbouring levels, `LevelCov` kind `banded`.
- `hysteresis.ts` (K21, BL403): `byDirection`, `hysteresisOf`, `sumVariance`.
- `limits.ts` (K21, BL443): `checkAdcLimits`, `limitScale`.
- `synthSweep.ts` (K21, tests and harness): `sweptAdc`, `skewed`: sweeps both ways, hysteresis, skewed noise.
- Tests: `columns`, `more`, `offset`, `known`, `sineFit`, `steppedK21`, `limits` (`.test.ts`).
- Harness (`modules-harness.md`): `check-adc-k21.mjs` and `ref_k21.py`, run by `check-adc.mjs`.

**Backlog**

- Engine done, page left for K22: BL401, BL402, BL403, BL443, BL444, BL445. Narrow each to its fields and words.
- BL448 waits only for BL443's page part.

**New, without ids**

- The core's `adc` request reports no progress (it never has). Up to 3.6 s in the worst case measured above, only with the
  new options; about 0.4 s without. The page should at least show that it is working.
- The export and the report know nothing of the offset, the levels in volts, the hysteresis or the ADC verdict (K23,
  with BL407).
- The ½ crossing's u with few readings per step (section 3).
