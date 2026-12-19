/**
 * L8c (F20, F26): the noise against level and the limit check of the INL & DNL analyser, framework-free.
 *
 * Noise: every placed visit's σ (the standard deviation of its kept readings) against its mean, the per-code σ (the
 * median of its visits' σ weighted by readings, so a short visit caught in the settling does not move it) and the line
 * σ = a + b·|V| fitted by least squares on the per-code σ, so codes visited often do not outweigh the rest; b·10⁶ is the
 * noise in ppm of the level (test-files.md: about 80 ppm on the owner's meter). Limits: a code passes a typed ± limit
 * (LSB) only when its whole 95 % interval |value| + k·u lies inside it, the INL at the code and the DNL of the step
 * into it each on its own (E7a: in limits.ts, which the page's first load needs while this file is the worker's and
 * the exports').
 */
import type { LevelsResult } from './levelTypes';
import type { PairResult } from './pairTypes';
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
  /** K7 (BL272): per visit the batch-means ratio SE·√n/σ (1 for white noise, above 1 with 1/f noise or a walk), and per
   *  code its median weighted as the σ (NaN without a finite ratio): the 1/f part per code. */
  ratio: Float64Array;
  codeRatio: Float64Array;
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
  const rs: number[] = [];
  const byCode = new Map<number, { sx: number; k: number; s: number[]; w: number[]; r: number[]; rw: number[] }>();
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
    const ratio = v.sigma > 0 ? (v.se * Math.sqrt(v.n)) / v.sigma : NaN;
    rs.push(ratio);
    const q = byCode.get(code) ?? { sx: 0, k: 0, s: [], w: [], r: [], rw: [] };
    q.sx += v.mean;
    q.k++;
    q.s.push(v.sigma);
    q.w.push(v.n - 1);
    if (finite(ratio)) (q.r.push(ratio), q.rw.push(v.n - 1));
    byCode.set(code, q);
  }
  const keys = [...byCode.keys()].sort((p, q) => p - q);
  return {
    x: Float64Array.from(xs), sigma: Float64Array.from(ss), n: Float64Array.from(ns), code: Float64Array.from(cs),
    codes: Float64Array.from(keys), codeX: Float64Array.from(keys, (c) => byCode.get(c)!.sx / byCode.get(c)!.k),
    codeSigma: Float64Array.from(keys, (c) => weightedMedian(byCode.get(c)!.s, byCode.get(c)!.w)),
    ratio: Float64Array.from(rs), codeRatio: Float64Array.from(keys, (c) => (byCode.get(c)!.r.length ? weightedMedian(byCode.get(c)!.r, byCode.get(c)!.rw) : NaN)),
  };
}

export interface PairNoise {
  /** P − N and (P + N)/2 of each consistent paired visit (≥ 3 paired readings), as `NoisePoints` (σ over its paired
   *  readings, n the paired readings, the batch-means ratio), per code as a log's. Both against the differential's
   *  level (x the visit's P − N, `codeX` its code's mean), the pair's own level axis (the common mode stays near one
   *  value in a mirror pair, so a fit against it says nothing); the common mode's own values in `cmValue` and
   *  `cmCodeValue`. σ = a + b·|V| fitted on each against the differential's level. `diff.codeSigma` equals arch.ts
   *  `pairDiffNoise`. */
  diff: NoisePoints;
  cm: NoisePoints;
  cmValue: Float64Array;
  cmCodeValue: Float64Array;
  diffFit: NoiseFit | null;
  cmFit: NoiseFit | null;
}

/** K7 (BL272): the noise of a pair's differential and common mode against level (see `PairNoise`). */
export function pairNoise(pair: PairResult): PairNoise {
  const make = (pick: (q: PairResult['pairs'][number]) => { x: number; s: number; se: number; v: number }): NoisePoints & { v: number[]; cv: number[] } => {
    const vs: number[] = [];
    const cvs: number[] = [];
    const xs: number[] = [];
    const ss: number[] = [];
    const ns: number[] = [];
    const cs: number[] = [];
    const rs: number[] = [];
    const codes: number[] = [];
    const cx: number[] = [];
    const csg: number[] = [];
    const cr: number[] = [];
    for (const pc of pair.codes) {
      let sx = 0;
      let sv = 0;
      const s: number[] = [];
      const w: number[] = [];
      const r: number[] = [];
      const rw: number[] = [];
      for (const i of pc.pairs) {
        const q = pair.pairs[i];
        if (!q || !(q.count >= 3)) continue;
        const v = pick(q);
        if (!finite(v.s)) continue;
        const ratio = v.s > 0 ? (v.se * Math.sqrt(q.count)) / v.s : NaN;
        xs.push(v.x);
        ss.push(v.s);
        ns.push(q.count);
        cs.push(pc.code);
        rs.push(ratio);
        vs.push(v.v);
        sx += v.x;
        sv += v.v;
        s.push(v.s);
        w.push(q.count - 1);
        if (finite(ratio)) (r.push(ratio), rw.push(q.count - 1));
      }
      if (!s.length) continue;
      codes.push(pc.code);
      cx.push(sx / s.length);
      csg.push(weightedMedian(s, w));
      cr.push(r.length ? weightedMedian(r, rw) : NaN);
      cvs.push(sv / s.length);
    }
    return {
      v: vs, cv: cvs,
      x: Float64Array.from(xs), sigma: Float64Array.from(ss), n: Float64Array.from(ns), code: Float64Array.from(cs), ratio: Float64Array.from(rs),
      codes: Float64Array.from(codes), codeX: Float64Array.from(cx), codeSigma: Float64Array.from(csg), codeRatio: Float64Array.from(cr),
    };
  };
  const { v: _dv, cv: _dcv, ...diff } = make((q) => ({ x: q.diff, s: q.diffSigma, se: q.diffSe, v: q.diff }));
  const { v: cmV, cv: cmCv, ...cm } = make((q) => ({ x: q.diff, s: q.cmSigma, se: q.cmSe, v: q.cm }));
  return {
    diff, cm, cmValue: Float64Array.from(cmV), cmCodeValue: Float64Array.from(cmCv),
    diffFit: noiseFit(diff.codeX, diff.codeSigma), cmFit: noiseFit(cm.codeX, cm.codeSigma),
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
