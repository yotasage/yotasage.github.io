/**
 * Step K21 (BL403): the covariance of a stepped test's transition levels. Neighbouring transitions within the noise share
 * their steps' readings, and a step's shares at or above two codes a < b are nested: Cov(p_a, p_b) = p_b(1 − p_a)/n. A
 * level is (to first order) a weighted sum of shares, so Cov(T_a, T_b) = Σ_steps W_a·W_b·p_b(1 − p_a)/n: positive, and it
 * makes the DNL (a difference of neighbours) less uncertain than independent levels would, the INL more.
 * A band matrix: two levels share a step only when one step holds codes on both sides of both.
 */

import { shareAtLeast, type StepGroup } from './stepLevels';
import type { LevelCov } from './transitions';

/** Most entries of the band (64 MB); a wider spread is cut to what fits (`cut`). */
export const BAND_MAX = 2 ** 23;

/** The levels' covariance from the steps sorted by input, dT[k]/dshare per step (`weights[j][k − lo − 1]`, or one
 *  number per step for all its codes) and the levels' own u (the diagonal). */
export function bandedCov(gs: readonly StepGroup[], weights: ReadonlyArray<Float64Array | number>, u: Float64Array): { cov: LevelCov; cut: boolean } {
  const m = u.length;
  let widest = 0;
  for (const g of gs) widest = Math.max(widest, g.hi - g.lo - 1);
  const bw = Math.max(0, Math.min(widest, Math.floor(BAND_MAX / m) - 1));
  const c = new Float64Array(m * (bw + 1));
  gs.forEach((g, j) => {
    const w = weights[j];
    for (let a = g.lo + 1; a < g.hi; a++) {
      const wa = typeof w === 'number' ? w : w[a - g.lo - 1];
      if (!wa || u[a] !== u[a]) continue;
      const qa = (1 - shareAtLeast(g, a)) / g.n;
      const end = Math.min(g.hi, a + bw);
      for (let b = a + 1; b <= end; b++) if (u[b] === u[b]) c[a * (bw + 1) + b - a] += wa * (typeof w === 'number' ? w : w[b - g.lo - 1]) * shareAtLeast(g, b) * qa;
    }
  });
  for (let k = 0; k < m; k++) c[k * (bw + 1)] = u[k] === u[k] ? u[k] * u[k] : 0;
  return { cov: { kind: 'banded', bw, c }, cut: bw < widest };
}
