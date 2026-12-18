// BL241 (step K3 of docs/inl-dnl/backlog-sweep.md): visits the steps stage marked noisy inside a run (a fast run's
// visit still settling, a short visit with a large σ) leave a hole in the run's codes. With `LevelSettings.useNoisy`
// the levels stage places them in that hole when they fill it exactly (as many usable visits between the two members
// as codes missing there, every one of them noisy), and weighs each by its own σ against the level's other visits
// (`noisyWeight`). Framework-free; levels.ts calls it once per aligned run.
import { VISIT_EXCLUDED, type Visit } from './types';

/** What `placeNoisy` changes of a run (levels.ts's `Placed`). */
export interface RunSlots {
  members: number[];
  p: number[];
  spans: number[];
  timed: boolean[];
}

/**
 * Places the noisy visits that fill a hole of the run exactly, one code each in time order, into its members (not
 * timed). A hole with another visit in it (excluded, a 2-reading piece) or with more or fewer noisy visits than codes
 * stays a hole. Returns how many were placed.
 */
export function placeNoisy(r: RunSlots, visits: readonly Visit[], noisy: readonly boolean[]): number {
  let placed = 0;
  const between: number[] = [];
  for (let k = r.members.length - 2; k >= 0; k--) {
    const a = r.members[k];
    const b = r.members[k + 1];
    const at = r.p[k] + r.spans[k];
    const hole = r.p[k + 1] - at;
    if (hole < 1 || b - a - 1 < hole) continue;
    between.length = 0;
    let other = false;
    for (let i = a + 1; i < b && !other; i++) {
      const v = visits[i];
      if (!(Number.isFinite(v.mean) && v.n > 0)) continue;
      if (noisy[i] && !(v.quality & VISIT_EXCLUDED)) between.push(i);
      else other = true;
    }
    if (other || between.length !== hole) continue;
    r.members.splice(k + 1, 0, ...between);
    r.p.splice(k + 1, 0, ...between.map((_, j) => at + j));
    r.spans.splice(k + 1, 0, ...between.map(() => 1));
    r.timed.splice(k + 1, 0, ...between.map(() => false));
    placed += between.length;
  }
  return placed;
}

/**
 * A visit's weight in its level's value: its readings n, and for a noisy visit n·(σ_ref/σ)² with σ_ref the median σ of
 * the level's other visits, so it counts as its readings would at their noise (inverse variance; n alone is that for
 * visits of one noise). A level of noisy visits only weighs them by n.
 */
export function noisyWeight(v: Visit, noisy: boolean, sigmaRef: number): number {
  return noisy && sigmaRef > 0 && v.sigma > sigmaRef ? v.n * (sigmaRef / v.sigma) ** 2 : v.n;
}
