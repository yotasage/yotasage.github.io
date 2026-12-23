/**
 * Step K21 (BL403): hysteresis of a stepped ADC test, from the steps reached with the input going up and those reached
 * going down, apart: H[k] = T_up[k] − T_down[k] per transition, positive when the code changes later in either direction
 * (a comparator with hysteresis). A step belongs to the direction of the move that led to it, the first step to that of
 * the move out of it; any number of sweeps each way are pooled per direction. The result's own levels, DNL and INL stay
 * those of all steps together. (IEEE 1241 has a clause on hysteresis, 8.7, which docs/inl-dnl/research-methods.md marks as
 * not read in full, so this definition is the tool's own.)
 */

import { covEntry, type LevelCov } from './transitions';
import type { StepGroup } from './stepLevels';
import type { AdcHysteresis } from './types';

export interface DirectionLevels {
  t: Float64Array;
  u: Float64Array;
  cov: LevelCov;
}

/** The steps by the direction they were reached in (`groups` in time order, x the input as it was). */
export function byDirection(groups: readonly StepGroup[]): { up: StepGroup[]; down: StepGroup[] } {
  const up: StepGroup[] = [];
  const down: StepGroup[] = [];
  groups.forEach((g, j) => (groups[Math.max(1, j)].x > groups[Math.max(1, j) - 1].x ? up : down).push(g));
  return { up, down };
}

/** H per transition with its u, the largest |H| and the mean; `lsb` the result's own mean code width. `levelsOf` gives
 *  one direction's levels in the input's unit. */
export function hysteresisOf(groups: readonly StepGroup[], codeMin: number, m: number, lsb: number, levelsOf: (gs: StepGroup[]) => DirectionLevels): AdcHysteresis {
  const { up, down } = byDirection(groups);
  const steps = { up: up.length, down: down.length };
  if (up.length < 2 || down.length < 2) return { kind: 'none', why: { key: 'hyst-one-way', params: steps } };
  const [a, b] = [levelsOf(up), levelsOf(down)];
  const h = new Float64Array(m).fill(NaN);
  const hU = new Float64Array(m).fill(NaN);
  const both: number[] = [];
  let best = -1;
  let sum = 0;
  for (let k = 1; k < m; k++) if (a.t[k] === a.t[k] && b.t[k] === b.t[k]) {
    h[k] = a.t[k] - b.t[k];
    hU[k] = Math.hypot(a.u[k], b.u[k]);
    sum += h[k];
    both.push(k);
    if (best < 0 || Math.abs(h[k]) > Math.abs(h[best])) best = k;
  }
  if (!both.length) return { kind: 'none', why: { key: 'hyst-no-common', params: steps } };
  // The mean's variance: every covariance within the band, once per direction (the directions share no readings).
  let v = 0;
  for (const { cov } of [a, b]) {
    const bw = cov.kind === 'banded' ? cov.bw : 0;
    both.forEach((k, i) => {
      v += covEntry(cov, k, k);
      for (let q = i + 1; q < both.length && both[q] - k <= bw; q++) v += 2 * covEntry(cov, k, both[q]);
    });
  }
  const n = both.length;
  return {
    kind: 'hysteresis', steps, up: { t: a.t, u: a.u }, down: { t: b.t, u: b.u }, h, hU, compared: n, lsb: Math.abs(lsb),
    max: { k: best, code: codeMin + best, value: h[best], u: hU[best] }, mean: sum / n, meanU: Math.sqrt(Math.max(0, v)) / n,
  };
}
