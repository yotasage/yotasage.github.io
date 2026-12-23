/**
 * The steps of a held input and the transition levels from them (step L11a; split from stepped.ts in K21, which
 * re-exports all of it): `stepGroups` cuts the readings into steps, `steppedLevels` takes each level as the balance point
 * of the share of readings at or above the code. The other way to a level, the local ½ crossing, is in crossing.ts.
 */

import type { AdcStepReadings } from './types';

export interface StepGroup {
  /** Mean input, readings, the code range seen and the cumulative counts over it (cum[j] = readings with code < lo + j). */
  x: number;
  n: number;
  lo: number;
  hi: number;
  cum: Float64Array;
}

/** Share of the step's readings with code index ≥ k. */
export function shareAtLeast(g: StepGroup, k: number): number {
  if (k <= g.lo) return 1;
  if (k > g.hi) return 0;
  return 1 - g.cum[k - g.lo] / g.n;
}

/** Cuts paired readings (input, code index) into steps of a held input. */
export function stepGroups(x: Float64Array, k: Int32Array, tol: 'auto' | number): { groups: StepGroup[]; tol: number } {
  const n = x.length;
  let used = typeof tol === 'number' ? tol : 0;
  if (tol === 'auto' && n > 1) {
    const d = new Float64Array(n - 1);
    for (let i = 1; i < n; i++) d[i - 1] = Math.abs(x[i] - x[i - 1]);
    d.sort();
    used = 8 * d[(d.length - 1) >> 1];
  }
  const groups: StepGroup[] = [];
  let i0 = 0;
  for (let i = 1; i <= n; i++) {
    if (i < n && Math.abs(x[i] - x[i - 1]) <= used) continue;
    let lo = Infinity;
    let hi = -Infinity;
    let sx = 0;
    for (let j = i0; j < i; j++) {
      sx += x[j];
      if (k[j] < lo) lo = k[j];
      if (k[j] > hi) hi = k[j];
    }
    const cum = new Float64Array(hi - lo + 2);
    for (let j = i0; j < i; j++) cum[k[j] - lo + 1]++;
    for (let j = 1; j < cum.length; j++) cum[j] += cum[j - 1];
    groups.push({ x: sx / (i - i0), n: i - i0, lo, hi, cum });
    i0 = i;
  }
  return { groups, tol: used };
}

/** K23 (BL407): the steps' readings per code (types.ts `AdcStepReadings`), the codes counted from `codeMin`. */
export function stepReadings(groups: readonly StepGroup[], codeMin: number): AdcStepReadings {
  const start = new Int32Array(groups.length + 1);
  groups.forEach((g, j) => {
    let kinds = 0;
    for (let i = 1; i < g.cum.length; i++) if (g.cum[i] > g.cum[i - 1]) kinds++;
    start[j + 1] = start[j] + kinds;
  });
  const code = new Int32Array(start[groups.length]);
  const n = new Int32Array(code.length);
  let at = 0;
  for (const g of groups) for (let i = 1; i < g.cum.length; i++) if (g.cum[i] > g.cum[i - 1]) {
    code[at] = codeMin + g.lo + i - 1;
    n[at++] = g.cum[i] - g.cum[i - 1];
  }
  return { x: Float64Array.from(groups, (g) => g.x), start, code, n };
}

/** Fewer steps than this inside a transition (share strictly between 0 and 1) count as coarse: dx²/12 is added. */
export const MIN_INSIDE = 3;

/**
 * The transition levels (index 1 … m − 1) and their uncertainties from steps of a held input. The shares are joined
 * by straight lines between the steps (sorted by input) and T[k] is the balance point of that curve: T = x_last −
 * ∫ p_k dx (trapezoids), the mean of the transition's spread, which is its ½ crossing for symmetric noise. It is linear
 * in the shares, so noise that puts neighbouring shares out of order neither biases it nor hides its uncertainty:
 * Var T = Σ w_j²·p_j(1 − p_j)/n_j with w_j the trapezoid weights. A transition found needs steps with shares below
 * and at or above ½ (the rank c of steps below ½ in (0, steps)). With fewer than `MIN_INSIDE` steps inside the
 * transition the trapezoids cannot follow its shape: the median step's dx²/12 is added (`unresolved` counts them).
 */
export function steppedLevels(groups: readonly StepGroup[], m: number): { t: Float64Array; u: Float64Array; unresolved: number; gs: StepGroup[]; weights: number[] } {
  const gs = groups.slice().sort((a, b) => a.x - b.x);
  const G = gs.length;
  const w = new Float64Array(G);
  for (let j = 0; j < G; j++) w[j] = ((j + 1 < G ? gs[j + 1].x : gs[j].x) - (j > 0 ? gs[j - 1].x : gs[j].x)) / 2;
  const dxs = Float64Array.from({ length: G - 1 }, (_, j) => gs[j + 1].x - gs[j].x).sort();
  const dxMed = dxs.length ? dxs[(dxs.length - 1) >> 1] : 0;
  // Per k: whole steps (every code ≥ k) by their lowest code, the inside steps' sums, the rank by the upper median.
  const full = new Float64Array(m + 1);
  const part = new Float64Array(m);
  const vpart = new Float64Array(m);
  const inside = new Int32Array(m);
  const byMed = new Float64Array(m + 1);
  for (let j = 0; j < G; j++) {
    const g = gs[j];
    full[Math.min(m, g.lo)] += w[j];
    let med = g.lo;
    for (let k = g.lo + 1; k <= g.hi; k++) {
      const p = shareAtLeast(g, k);
      if (p >= 0.5) med = k;
      part[k] += w[j] * p;
      vpart[k] += (w[j] * w[j] * p * (1 - p)) / g.n;
      inside[k]++;
    }
    byMed[Math.min(m, med + 1)]++;
  }
  for (let k = m - 1; k >= 0; k--) full[k] += full[k + 1];
  const t = new Float64Array(m).fill(NaN);
  const u = new Float64Array(m).fill(NaN);
  let unresolved = 0;
  let below = byMed[0];
  const xLast = G ? gs[G - 1].x : NaN;
  for (let k = 1; k < m; k++) {
    below += byMed[k];
    if (below <= 0 || below >= G) continue;
    // Steps with lo ≥ k have share 1; full[k] sums their weights.
    t[k] = xLast - (full[k] + part[k]);
    let v = vpart[k];
    if (inside[k] < MIN_INSIDE) {
      v += (dxMed * dxMed) / 12;
      unresolved++;
    }
    u[k] = Math.sqrt(v);
  }
  return { t, u, unresolved, gs, weights: Array.from(w, (v) => -v) };
}

/** Whether the mean code falls as the input rises (their covariance over the steps). */
export function codesFall(groups: readonly StepGroup[]): boolean {
  const mean = groups.map((g) => {
    let s = g.hi;
    for (let j = 1; j < g.cum.length - 1; j++) s -= g.cum[j] / g.n;
    return s;
  });
  const mx = groups.reduce((s, g) => s + g.x, 0) / groups.length;
  const mc = mean.reduce((s, c) => s + c, 0) / groups.length;
  let sxy = 0;
  groups.forEach((g, j) => (sxy += (g.x - mx) * (mean[j] - mc)));
  return sxy < 0;
}
