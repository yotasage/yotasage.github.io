# Notes from step H1b: an ADC gain error (engine and rail row)

Step H1b of [milestones-3.md](milestones-3.md), D47 (the owner's "Add ADC gain error") and D48 (what it is measured
against), 2026-12-09.

## What was built

- `lib/inl/adc/gain.ts`: `adcGain` into `AdcTransitions.gain` (made by `transitionsResult`, so the worker's `adc`
  request carries it with no change to `lib/inl/worker/core.ts`) and `gainLine`. `AdcLine.lsbU` is new: the terminal
  line's Var(T_b − T_a)/(b − a)², the best fit's slope variance (the `c11` bestFitLine already had), both from the
  levels' covariance (`cumulative` or `independent`).
- Gain error of a line with slope b: (M − 2)(|b| − Q)/Q LSB, 100 × that/M % FS (FS = M·Q), as the DAC side's
  `idealErrors` (span against the ideal span). u = (M − 2)·u(b)/Q, Q exact; the bar is 95 % (× 1.96) or u as every
  other ADC figure.
- Q = FS/M, FS = M × the terminal LSB snapped to a common full scale within 0.5 % (`snapFullScale`, D25's rule).
  None, with a reason: `gain-hist` (a histogram's levels are scaled by its own end transitions, so its terminal line
  is ideal by construction and the gain needs the input's amplitude in volts: BL445), `gain-ends` (T[1] or T[M − 1]
  not found), `gain-fs` (no common full scale within 0.5 %: BL444, a typed ADC full scale).
- The rail: adcView.ts `gainTile`, row `gain` after the offset in every ADC log's group (`ADC_TAIL`): on the fixture's
  adc-in "0.000 ± 0.078 LSB" (95 %), sub-line "0.000 ± 0.122 % FS · against 0.64 V full scale, assumed"; "–" with the reason as its
  sub-line and `data-why`. Words in `inlAdc.ts`/`inlAdcNb.ts` (first load, with the rest of the rail's ADC words).
- Headline: `FIGS.gain.adc = 'gain'` (LSB, % FS), ADC static `dnl, inl, missing, rms, offset, gain`; `tileView`
  gives a "–" row's own sub-line as the reason when it has `data-why` (the key `inl.head.why.notAdc` is gone).
- The status note and howto.md say a gain error comes only from a stepped test, an offset only from a sine.

## Results

- Unit tests (`gain.test.ts`): 36 stepped runs (6 bits at 0.64 V, 8 bits at 2.5 V; gain 0, +0.3 %, −0.2 %; six
  seeds) recover the truth on both lines within 4.5 u, mean z² near 1; the slopes' u equal the dense covariance on
  both shapes to 1e-12; the three reasons.
- `npm run check` (check-adc.mjs): stepped 6 bits +0.3 %: terminal +0.179 ± 0.031 LSB against +0.186 (−0.21 u), best
  fit +0.296 ± 0.010 against +0.302 (−0.61 u); 8 bits −0.2 %: −0.505 ± 0.033 against −0.508 (0.10 u), best fit
  −1.3801 ± 0.0050 against −1.3801; 8 bits at 2.048 V, no gain: +0.013 ± 0.032 against 0 (0.42 u). numpy (ref.py adc:
  dense covariance, its own snap) equals LSB, LSB u, full scale, gain in LSB and % FS and their u within 2.6e-12
  relative; the four histograms' LSB u too (the terminal one, zero by the normalisation, relative to the LSB). The
  ramp and sine histograms give `gain-hist` in both. Goldens unchanged.
- `npm run ui -- --area adc` passes (the sine's gain row "–" with `gain-hist`; adc-in's row 0.000 ± 0.078 LSB against
  0.64 V, within its u of the fixture's exact 10 mV width); `--area bjs`: B-JS 116.8 kB of 120 (116.4 before).
- The ramp and sine fixtures cannot "recover a known gain": a gain of the ADC against an input of unknown amplitude
  only rescales the code scale the end transitions define, which is why D48 gives them "–" (IEEE 1241 needs the
  stimulus amplitude for that; BL445).

## Left for later

BL444 (a typed ADC full scale, also for a gain over 0.5 % and an ADC offset against a typed zero), BL445 (a histogram's
gain from a typed input amplitude or span).
