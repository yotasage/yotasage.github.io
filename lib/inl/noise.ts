/**
 * L8c (F20, F26): the noise against level and the limit check of the INL & DNL analyser, framework-free.
 *
 * Noise: every placed visit's σ (the standard deviation of its kept readings) against its mean, the per-code σ (the
 * median of its visits' σ weighted by readings, so a short visit caught in the settling does not move it) and the line
 * σ = a + b·|V| fitted by least squares on the per-code σ, so codes visited often do not outweigh the rest; b·10⁶ is the
 * noise in ppm of the level (test-files.md: about 80 ppm on the owner's meter). Limits: a code passes a typed ± limit
 * (LSB) only when its whole 95 % interval |value| + k·u lies inside it, the INL at the code and the DNL of the step
 * into it each on its own.
 */
import type { LevelsResult } from './levelTypes';
import type { LinearityTable } from './linearityTypes';
import type { StepsResult } from './types';

export interface NoisePoints {
  /** Per visit: its mean (V), σ (V), readings and code. */
  x: Float64Array;
  sigma: Float64Array;
  n: Float64Array;
  code: Float64Array;
  /** Per code, sorted by code: the mean of its visits' means (V) and its σ (the weighted median, V). */
  codes: Float64Array;
  codeX: Float64Array;
  codeSigma: Float64Array;
}

export interface NoiseFit {
  /** σ ≈ a + b·|V|: a in V, b dimensionless (V per V), with standard errors. */
  a: number;
  b: number;
  seA: number;
  seB: number;
  /** b in ppm of the level, the coefficient of determination and the codes fitted. */
  ppm: number;
  r2: number;
  n: number;
}

const finite = Number.isFinite;

/** The median of `v` weighted by `w`: a short visit caught in the settling (a few readings, a large σ) does not move it. */
function weightedMedian(v: number[], w: number[]): number {
  const idx = v.map((_, i) => i).sort((p, q) => v[p] - v[q]);
  let total = 0;
  for (const x of w) total += x;
  let acc = 0;
  for (const i of idx) {
    acc += w[i];
    if (acc >= total / 2) return v[i];
  }
  return v[idx[idx.length - 1]];
}

/** The visits a levels result placed at a level (not left out by hand, not empty), with a finite σ from ≥ 3 readings. */
export function noisePoints(steps: StepsResult, levels: LevelsResult): NoisePoints {
  const xs: number[] = [];
  const ss: number[] = [];
  const ns: number[] = [];
  const cs: number[] = [];
  const byCode = new Map<number, { sx: number; k: number; s: number[]; w: number[] }>();
  for (let i = 0; i < steps.visits.length; i++) {
    const a = levels.visits[i];
    if (!a || a.level < 0 || a.role === 'excluded' || a.role === 'empty') continue;
    const v = steps.visits[i];
    if (!(v.n >= 3) || !finite(v.sigma) || !finite(v.mean)) continue;
    const code = levels.levels[a.level]?.code;
    if (code === undefined) continue;
    xs.push(v.mean);
    ss.push(v.sigma);
    ns.push(v.n);
    cs.push(code);
    const q = byCode.get(code) ?? { sx: 0, k: 0, s: [], w: [] };
    q.sx += v.mean;
    q.k++;
    q.s.push(v.sigma);
    q.w.push(v.n - 1);
    byCode.set(code, q);
  }
  const keys = [...byCode.keys()].sort((p, q) => p - q);
  return {
    x: Float64Array.from(xs), sigma: Float64Array.from(ss), n: Float64Array.from(ns), code: Float64Array.from(cs),
    codes: Float64Array.from(keys), codeX: Float64Array.from(keys, (c) => byCode.get(c)!.sx / byCode.get(c)!.k),
    codeSigma: Float64Array.from(keys, (c) => weightedMedian(byCode.get(c)!.s, byCode.get(c)!.w)),
  };
}

/** Least squares of σ on |V| (null with fewer than 3 points or no spread in |V|). */
export function noiseFit(x: ArrayLike<number>, sigma: ArrayLike<number>): NoiseFit | null {
  let n = 0;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < x.length; i++) {
    if (!finite(x[i]) || !finite(sigma[i])) continue;
    n++;
    mx += Math.abs(x[i]);
    my += sigma[i];
  }
  if (n < 3) return null;
  mx /= n;
  my /= n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < x.length; i++) {
    if (!finite(x[i]) || !finite(sigma[i])) continue;
    const dx = Math.abs(x[i]) - mx;
    const dy = sigma[i] - my;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  if (!(sxx > 0)) return null;
  const b = sxy / sxx;
  const a = my - b * mx;
  const sse = Math.max(0, syy - b * sxy);
  const s2 = n > 2 ? sse / (n - 2) : NaN;
  const seB = Math.sqrt(s2 / sxx);
  const seA = Math.sqrt(s2 * (1 / n + (mx * mx) / sxx));
  return { a, b, seA, seB, ppm: b * 1e6, r2: syy > 0 ? 1 - sse / syy : NaN, n };
}

// ---- Limits (F26) ----

export interface Limits {
  /** ± LSB; null: none typed. */
  inl: number | null;
  dnl: number | null;
}

export type LimitState = 'pass' | 'fail' | null;

export interface LimitCheck {
  /** Per level of the table (its order): the INL and the DNL of the step into the code, null where not checked. */
  inl: LimitState[];
  dnl: LimitState[];
  /** Codes failing either limit, and the counts. */
  failCodes: number[];
  inlFails: number;
  dnlFails: number;
  checked: number;
}

const state = (v: number, k: number, u: number, lim: number | null): LimitState => {
  if (lim === null || !finite(v)) return null;
  const bar = finite(k) && finite(u) ? k * u : 0;
  return Math.abs(v) + bar <= lim ? 'pass' : 'fail';
};

/** Each code of `table` against the limits on its chosen line: passes only when |value| + k·u (the 95 % interval) is inside. */
export function checkLimits(table: LinearityTable, limits: Limits): LimitCheck | null {
  const line = table.chosen;
  if (!line || (limits.inl === null && limits.dnl === null)) return null;
  const stepOf = new Map(table.steps.map((q, j) => [q.code, j]));
  const inl: LimitState[] = [];
  const dnl: LimitState[] = [];
  const failCodes: number[] = [];
  let inlFails = 0;
  let dnlFails = 0;
  table.levels.forEach((lv, i) => {
    const a = state(line.inl[i], line.inlK[i], line.inlU[i], limits.inl);
    const j = stepOf.get(lv.code);
    const b = j === undefined ? null : state(line.dnl[j], line.dnlK[j], line.dnlU[j], limits.dnl);
    inl.push(a);
    dnl.push(b);
    if (a === 'fail') inlFails++;
    if (b === 'fail') dnlFails++;
    if (a === 'fail' || b === 'fail') failCodes.push(lv.code);
  });
  return { inl, dnl, failCodes, inlFails, dnlFails, checked: table.levels.length };
}
