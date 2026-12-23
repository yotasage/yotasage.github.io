/**
 * Step K21 (BL403): hysteresis of a stepped ADC test, from the steps reached with the input going up and those reached
 * going down, apart: H[k] = T_up[k] − T_down[k] per transition, positive when the code changes later in either direction
 * (a comparator with hysteresis). A step belongs to the direction of the move that led to it, the first step to that of
 * the move out of it; any number of sweeps each way are pooled per direction. The result's own levels, DNL and INL stay
 * those of all steps together. (IEEE 1241 has a clause on hysteresis, 8.7, which docs/inl-dnl/research-methods.md marks as
 * not read in full, so this definition is the tool's own.)
 */

import { shareAtLeast, type StepGroup } from './stepLevels';
import type { AdcHysteresis } from './types';

export interface DirectionLevels {
  t: Float64Array;
  u: Float64Array;
  /** The steps used and dT[k]/dshare per step, as levelCov.ts takes them. */
  gs: readonly StepGroup[];
  weights: ReadonlyArray<Float64Array | number>;
}

/** The steps by the direction they were reached in (`groups` in time order, x the input as it was). */
export function byDirection(groups: readonly StepGroup[]): { up: StepGroup[]; down: StepGroup[] } {
  const up: StepGroup[] = [];
  const down: StepGroup[] = [];
  groups.forEach((g, j) => (groups[Math.max(1, j)].x > groups[Math.max(1, j) - 1].x ? up : down).push(g));
  return { up, down };
}

/** The variance of the sum of the levels `on` (their covariances with it), without the matrix: a step adds the variance
 *  over its readings of Σ W[k] over the levels k at or below the code read, one pass over the codes it spans; what a
 *  level's u holds beyond its shares (a coarse step's dx²/12, a fit's own variance) is taken as independent. */
export function sumVariance({ u, gs, weights }: DirectionLevels, on: Uint8Array): number {
  let v = 0;
  for (let k = 0; k < on.length; k++) if (on[k]) v += u[k] * u[k];
  gs.forEach((g, j) => {
    const w = weights[j];
    let f = 0;
    let mean = 0;
    let sq = 0;
    let own = 0;
    let p = 1;
    for (let k = g.lo; k <= g.hi; k++) {
      if (k > g.lo && on[k]) {
        const wk = typeof w === 'number' ? w : w[k - g.lo - 1];
        f += wk;
        own += wk * wk * p * (1 - p);
      }
      const next = shareAtLeast(g, k + 1);
      mean += (p - next) * f;
      sq += (p - next) * f * f;
      p = next;
    }
    v += (sq - mean * mean - own) / g.n;
  });
  return Math.max(0, v);
}

/** H per transition with its u, the largest |H| and the mean; `lsb` the result's own mean code width. `levelsOf` gives
 *  one direction's levels in the input's unit. */
export function hysteresisOf(groups: readonly StepGroup[], codeMin: number, m: number, lsb: number, levelsOf: (gs: readonly StepGroup[]) => DirectionLevels): AdcHysteresis {
  const { up, down } = byDirection(groups);
  const steps = { up: up.length, down: down.length };
  if (up.length < 2 || down.length < 2) return { kind: 'none', why: { key: 'hyst-one-way', params: steps } };
  const [a, b] = [levelsOf(up), levelsOf(down)];
  const h = new Float64Array(m).fill(NaN);
  const hU = new Float64Array(m).fill(NaN);
  const on = new Uint8Array(m);
  let n = 0;
  let best = -1;
  let sum = 0;
  for (let k = 1; k < m; k++) if (a.t[k] === a.t[k] && b.t[k] === b.t[k]) {
    h[k] = a.t[k] - b.t[k];
    hU[k] = Math.hypot(a.u[k], b.u[k]);
    sum += h[k];
    on[k] = 1;
    n++;
    if (best < 0 || Math.abs(h[k]) > Math.abs(h[best])) best = k;
  }
  if (!n) return { kind: 'none', why: { key: 'hyst-no-common', params: steps } };
  // The directions share no readings, so their variances add.
  const v = sumVariance(a, on) + sumVariance(b, on);
  return {
    kind: 'hysteresis', steps, up: { t: a.t, u: a.u }, down: { t: b.t, u: b.u }, h, hU, compared: n, lsb: Math.abs(lsb),
    max: { k: best, code: codeMin + best, value: h[best], u: hU[best] }, mean: sum / n, meanU: Math.sqrt(v) / n,
  };
}
