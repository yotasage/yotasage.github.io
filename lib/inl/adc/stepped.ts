/**
 * Step L11a: an ADC driven by a stepped input (a source or DMM log with an input column and a code column, research-
 * methods.md §3, IEEE 1241 6.2's servo idea offline). Readings are cut into steps where the input moves by more than
 * `groupTol` from one reading to the next (`auto`: 8 × the median move, so a held input with meter noise stays one step;
 * an exact source setting splits on any change). Per step the share p_k of readings with code ≥ k, interpolated
 * linearly between the steps; T[k] is that curve's balance point (its ½ crossing for symmetric noise), see
 * `steppedLevels`. O(readings + steps + codes + the codes each step spans).
 *
 * Uncertainty: each share is binomial, p(1 − p)/n, carried through the trapezoid weights; steps coarser than the
 * transition add the step's dx²/12. Levels are taken as independent.
 */

import { CODE_TOL, forRanges, resolveCodes, scanCodes, type Ranges } from './histogram';
import { AdcError, transitionsResult } from './transitions';
import type { AdcReason, AdcResult, AdcSettings, AdcStepped } from './types';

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
export function steppedLevels(groups: StepGroup[], m: number): { t: Float64Array; u: Float64Array; unresolved: number } {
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
  return { t, u, unresolved };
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

/**
 * The stepped test of an input column and a code column. `codeOf(i)` gives reading i's code (NaN when no code reading
 * is paired with it); the readings are taken in the ranges' order (time order).
 */
export function analyseStepped(input: ArrayLike<number>, codeOf: (i: number) => number, ranges: Ranges, settings: AdcSettings): AdcResult {
  const n = input.length;
  const codes = new Float64Array(n).fill(NaN);
  let unmatched = 0;
  forRanges(n, ranges, (i) => {
    const c = codeOf(i);
    if (input[i] === input[i] && c === c) codes[i] = c;
    else unmatched++;
  });
  const scan = scanCodes(codes, ranges);
  if (!scan.whole) throw new AdcError('No reading of the input is paired with a whole-number code.');
  const { bits, codeMin } = resolveCodes(scan.lo, scan.hi, settings.bits, settings.codeMin);
  const m = 2 ** bits;
  const xs: number[] = [];
  const ks: number[] = [];
  let outside = 0;
  forRanges(n, ranges, (i) => {
    const c = codes[i];
    if (c !== c) return;
    const r = Math.round(c);
    if (Math.abs(c - r) > CODE_TOL) return;
    if (r < codeMin || r >= codeMin + m) {
      outside++;
      return;
    }
    xs.push(input[i]);
    ks.push(r - codeMin);
  });
  const { groups, tol } = stepGroups(Float64Array.from(xs), Int32Array.from(ks), settings.groupTol);
  if (groups.length < 2) throw new AdcError('The input never steps: a stepped test needs at least two input steps.');
  // K21: on an inverting ADC the codes fall as the input rises: the levels are found along −input and turned back.
  const falls = codesFall(groups);
  if (falls) for (const g of groups) g.x = -g.x;
  const { t, u, unresolved } = steppedLevels(groups, m);
  if (falls) {
    for (const g of groups) g.x = -g.x;
    for (let k = 1; k < m; k++) t[k] = -t[k];
  }
  const tr = transitionsResult(t, { kind: 'independent', u }, bits, codeMin, 'input', true, settings);
  const per = groups.map((g) => g.n).sort((a, b) => a - b);
  let from = Infinity;
  let to = -Infinity;
  for (const g of groups) {
    from = Math.min(from, g.x);
    to = Math.max(to, g.x);
  }
  const stepped: AdcStepped = { steps: groups.length, perStep: per[(per.length - 1) >> 1], groupTol: tol, inputFrom: from, inputTo: to, matched: xs.length, unmatched, unresolved };
  const notes: AdcReason[] = [];
  if (unmatched) notes.push({ key: 'adc-unmatched', params: { count: unmatched } });
  if (tr.notFound.length) notes.push({ key: 'adc-not-found', params: { count: tr.notFound.length, first: tr.notFound[0], last: tr.notFound[tr.notFound.length - 1] } });
  if (tr.missing.length) notes.push({ key: 'adc-missing', params: { count: tr.missing.length } });
  if (tr.nonMonotonic?.length) notes.push({ key: 'adc-nonmonotonic', params: { count: tr.nonMonotonic.length } });
  if (unresolved) notes.push({ key: 'adc-unresolved', params: { count: unresolved } });
  if (scan.nonInteger || outside) notes.push({ key: 'adc-dropped', params: { nonInteger: scan.nonInteger, outside } });
  return { mode: 'stepped', settings: { ...settings, mode: 'stepped', bits, codeMin }, histogram: null, stepped, transitions: tr, dropped: { nonInteger: scan.nonInteger, outside }, notes };
}
