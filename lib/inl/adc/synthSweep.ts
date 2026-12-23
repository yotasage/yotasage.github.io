/**
 * Step K21 (BL403): synthetic stepped tests beyond synthCore.ts's `steppedAdc`, for the unit tests and check-adc-k21.mjs:
 * sweeps up and down over an ADC whose levels differ with the direction (hysteresis), and skewed input noise. The truth
 * is the levels handed in: with noise whose median is 0 the share at or above code k is ½ at T[k] exactly.
 */

import { normal, rng } from '../synthBase';
import { quantise } from './synthCore';

/** Skewed noise with median 0 and mean `s`·(e^0.18 − 1) (a shifted log-normal of shape 0.6), from a normal z. */
export const skewed = (s: number) => (z: number): number => s * (Math.exp(0.6 * z) - 1);
export const SKEW_MEAN = Math.exp(0.18) - 1;

export interface SweepSpec {
  fromLsb: number;
  toLsb: number;
  stepLsb: number;
  perStep: number;
  /** The sweeps in order, up (1) or down (−1). */
  sweeps: ReadonlyArray<1 | -1>;
  noise: (z: number) => number;
  seed: number;
  lsbV: number;
  zeroV: number;
}

/** Input (V) and codes, reading by reading; `up` and `down` the levels (LSB) for a rising and a falling input. */
export function sweptAdc(up: Float64Array, down: Float64Array, o: SweepSpec): { input: Float64Array; codes: Float64Array } {
  const z = normal(rng(o.seed));
  const steps = Math.floor((o.toLsb - o.fromLsb) / o.stepLsb + 1e-9) + 1;
  const n = steps * o.perStep * o.sweeps.length;
  const input = new Float64Array(n);
  const codes = new Float64Array(n);
  let i = 0;
  for (const dir of o.sweeps) for (let s = 0; s < steps; s++) {
    // A turn holds the same input again, which joins its step to the one before it.
    const x = o.fromLsb + (dir > 0 ? s : steps - 1 - s) * o.stepLsb;
    for (let j = 0; j < o.perStep; j++, i++) {
      input[i] = o.zeroV + x * o.lsbV;
      codes[i] = quantise(dir > 0 ? up : down, x + o.noise(z()));
    }
  }
  return { input, codes };
}
