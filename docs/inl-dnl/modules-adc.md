# INL & DNL analyser: module map, the ADC tests

Part of [modules.md](modules.md): one line per file of `lib/inl/adc/` (step L11a). The page's files (L11b: `adcRuns.ts`, `adcView.ts`, `AdcBox.tsx`, `InspectorAdc.tsx`, `AdcCodes.tsx`) are in [modules-page.md](modules-page.md), the charts (`chart/adc.ts`) in [modules-charts.md](modules-charts.md).

## lib/inl/adc/ (L11a: ADC tests, engine; D16, D24, research-methods.md §2–3)

- [types.ts](../../lib/inl/adc/types.ts): `AdcMode` (`histogram`, `stepped`), `AdcInput` (`ramp`, `sine`), `InlMode` (`dac-staircase`, `adc-histogram`, `adc-stepped`), `AdcSettings` (mode, input, bits, codeMin, line, groupTol; `DEFAULT_ADC_SETTINGS` all automatic), `AdcLine` (lsb, offset, DNL/INL per index with u, extremes, RMS DNL), `AdcTransitions` (T[k] and u in LSB or the input's unit, both lines, `missing` by eq. 44, `nonMonotonic`, `notFound`), `AdcHistogram` (counts, input assumed or typed with reason, end bins clipped, `AdcSine` amplitude/offset ± u and overdrive, ramp span, β99), `AdcStepped`, `AdcResult` (with `notes` as keys and numbers). Arrays are indexed by code − codeMin.
- [transitions.ts](../../lib/inl/adc/transitions.ts): `LevelCov` (`cumulative` multinomial g·g·c·F(1 − F), `independent`), `terminalLine`, `bestFitLine` (residual variances in O(M) by running sums), `transitionsResult`, `covEntry`, `MISSING_DNL`, `AdcError`. T1b: `AdcError` lives in [error.ts](../../lib/inl/adc/error.ts), re-exported here.
- [histogram.ts](../../lib/inl/adc/histogram.ts): `analyseHistogram(values, ranges, settings)`; `rampLevels` (IEEE 1241 eq. 20, end bins left out), `sineLevels` (eq. 27, amplitude and centre from the end bins), `guessInput` (the model with the smaller RMS terminal INL), `scanCodes`, `resolveCodes` (bits and codeMin typed or the fewest that hold the codes), `codeHistogram`, `forRanges`, `Z99`, `MAX_ADC_BITS` 24. T1b: `Z99`, `rampLevels` and `sineLevels` live in [density.ts](../../lib/inl/adc/density.ts) (with chart/adc.ts's `idealCounts`; pure, only error.ts), re-exported here, so the theory's figures load them without the rest of the ADC test.
- [stepped.ts](../../lib/inl/adc/stepped.ts): `analyseStepped(input, codeOf, ranges, settings)`; `stepGroups` (cut where the input moves more than `groupTol`, auto 8 × the median move), `steppedLevels` (T = x_last − ∫ share dx by trapezoids, the ½ crossing for symmetric noise, binomial u; dx²/12 added below `MIN_INSIDE` steps inside a transition), `shareAtLeast`.
- [detect.ts](../../lib/inl/adc/detect.ts): `detectMode(columns)` → `Detected` (mode, reason key `code-and-input`/`codes-only`/`levels-only`/`no-values` with numbers, the columns' `ColumnKind`), `classifyColumn` (whole-number share ≥ `CODE_SHARE` 0.999, 3+ codes, no physical unit unless named as a code; hold share), sampled to `DETECT_SAMPLES`.
- [analyse.ts](../../lib/inl/adc/analyse.ts): `analyseAdcLog(input, mask, codes, typed)` (detect, then the test; DAC staircase → null), `pairCodes` (by index when untimed and as long, else nearest time within one interval on the D19 clocks), `AdcRequestSettings`, `AdcPayload` (log, key, detected, result).
- [gain.ts](../../lib/inl/adc/gain.ts) (H1b, D47, D48): `adcGain` (called by `transitionsResult` into `AdcTransitions.gain`) and `gainLine`: a stepped test's gain error on both lines, (M − 2)(|b| − Q)/Q LSB and 100 × that/M % FS against Q = FS/M, FS = M × the terminal LSB snapped to a common full scale within 0.5 % (fullscale.ts `snapFullScale`, as D25); u = (M − 2)·u(b)/Q from the slope's u (`AdcLine.lsbU`: the terminal's Var(T_b − T_a)/(b − a)², the best fit's slope variance, both from the levels' covariance). None, with a reason: `gain-hist` (a histogram's levels are scaled by its end transitions), `gain-ends` (T[1] or T[M − 1] not found), `gain-fs` (no common full scale within 0.5 %).
- [synth.ts](../../lib/inl/adc/synth.ts): `adcLevels` (random widths, a bow, missing codes; T[1] = 0.5, T[M − 1] = M − 1.5), `adcTruth` (both lines from the definitions), `quantise`, `rampCodes`, `sineCodes` (random phases), `steppedAdc`, `adcFixtureParts` (`adc-sine`, `adc-in`, `adc-code`; `synth.ts`'s `plainPart` is exported for it). T1b: all but `adcFixtureParts` live in [synthCore.ts](../../lib/inl/adc/synthCore.ts) (on synthBase.ts), which this file re-exports.
- Tests: `gain.test.ts` (H1b: a known gain of 0, +0.3 % and −0.2 % on 6- and 8-bit stepped tests recovered on both lines within 4.5 u over 36 runs with mean z² near 1; the slopes' u against the dense covariance on both shapes; the three reasons), `adc.test.ts` (codes and bits; ramp, sine and stepped truths within 4.5 u with mean z² near 1; amplitude and offset; missing codes by all three; the overdrive note; O(M) variances against the dense matrix; masks), `detect.test.ts` (modes and column kinds; the owner-like HMC pair is a DAC staircase; the core's `adc` request on the fixture, both checks and the key).
## K21: the engine of the ADC items (2026-12-23, [notes-K21.md](notes-K21.md); its page is K22)

- `columns.ts` (K21, BL401): `keepColumns`, `pickColumns`, `joinColumn`, `xIsValues`, `ColumnPair`, `KEPT_COLUMNS`: which columns of a file are kept and which pair is the input and the codes.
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
## K22: the ADC page (2026-12-23, [notes-K22.md](notes-K22.md))

- `adcPart.tsx`: the part `adc` (`AdcPart`, `useAdcPart`). `adcModule.ts`: what it loads.
- `adcTiles.ts` (from adcView.ts): the ADC tiles, verdict (`limitsTile`), picked code, notes and `adcWarnings`.
- `adcView.ts`: only the logs shown (`AdcShown` with `limits`, `adcShownAll`, `adcShownOf`).
- `InspectorAdcMore.tsx`: the Test section's fields beyond mode and input; `columnsOf`.
- `AdcRange.tsx`: Codes ▾. `adcRuns.ts`: also the waits and the mode kept after a failure.
- Words: `inlAdc.ts` (first load), `inlAdc2.ts` (the rest; `i18nRegister/inlAdc2.ts`).
- lib/inl: `chart/adcRange.ts` (`codesOfView`, `goodRange`, `rangeView`); `headline/ownUnit.ts` (`unitPower`, `inUnit`); `headline/view.ts` `unitsHere`; `HeadLimit.own`.
## K23: script, export and report (2026-12-23, [notes-K23.md](notes-K23.md))

- `export/adcScript.ts`, `adcScriptParts.ts`: the numpy script (BL407). `export/adcTables.ts`: also `adcStepsText`, `adcResultsText`, `adcExtraOf`, the verdict in `AdcRow.limit`. `AdcStepped.readings` (`adc/types.ts`).
- `chart/adcLimits.ts`: `adcLimitLines`. `chart/adc.ts`: `LIMIT_TRACE`, `adcLimitName`.
- `export/k23Cases.ts`: seven ADC look cases (limits, codes). Tests: `adcScript.test.ts`, `k23.test.ts`.
- `components/Inl/adcSetWords.ts`: `typedSettings`, `typedLine`, `adcResultRows`.
- `components/Inl/export/pageCodes.ts`: `takesCodes`, `ownView`, `pageCodes`, `followPage`, `adcViewsKey`.
- `theoryTopics.ts`: ADC parts `offset`, `hysteresis`, `fit`.
- Harness: `py-adc.mjs` (the script against the engine), `py-more.mjs` (`batchCheck`, `theoryChecks`, out of check-py.mjs), `ui-k23.mjs` (parts of the areas adc, exports, report, exporttab and theory; `k23` alone).
