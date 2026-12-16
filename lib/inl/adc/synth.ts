/**
 * Step L11a: synthetic ADCs with a known transfer, for the unit tests, `npm run check` (check-adc.mjs) and L11b's
 * `?inlFixture=adc`. Transition levels are in LSB on the code scale (an ideal ADC has T[k] = k − 0.5); `adcTruth`
 * computes the terminal and best-fit DNL and INL straight from the definitions (research-methods.md §2), apart from
 * transitions.ts. The inputs are random (uniform ramp positions, sine phases, Gaussian noise), so the counts are truly
 * multinomial and a recovered value must lie within its uncertainty of the truth.
 */

import { plainPart } from '../synth';
import type { Part } from '../types';
import { adcLevels, sineCodes, steppedAdc } from './synthCore';

export * from './synthCore';

/** Fixture logs for the core and L11b (`?inlFixture=adc`): a sine histogram (`adc-sine`, 8 bits, a missing code 77),
 *  and a stepped test as an input log (`adc-in`, V) with its code log (`adc-code`), one reading a second. */
export function adcFixtureParts(): Part[] {
  const t = adcLevels({ bits: 8, seed: 11, dnlSigma: 0.08, bowLsb: 0.6, missing: [77] });
  const start = Date.UTC(2026, 11, 8, 9);
  const times = (n: number) => Float64Array.from({ length: n }, (_, i) => start + 1000 * i);
  const sine = sineCodes(t, { n: 400_000, amplitudeLsb: 130, centreLsb: 127.8, seed: 12 });
  const t6 = adcLevels({ bits: 6, seed: 13, dnlSigma: 0.1, missing: [20] });
  const st = steppedAdc(t6, { fromLsb: -1, toLsb: 64, stepLsb: 0.1, perStep: 20, noiseLsb: 0.3, seed: 14, lsbV: 0.01, zeroV: 0 });
  const tm = times(st.input.length);
  return [plainPart('adc-sine', times(sine.length), sine, 'Code', ''), plainPart('adc-in', tm, st.input, 'DCV', 'V'), plainPart('adc-code', tm, st.codes, 'Code', '')];
}
