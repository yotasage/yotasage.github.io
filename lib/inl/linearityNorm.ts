// The normalised combination of runs (D9; BL270, step K5 of docs/inl-dnl/backlog-sweep.md): every run's levels are
// fitted by least squares onto the pooled levels (v ≈ a + b·P on the codes they share), its visits mapped back,
// z = (v − a)/b, and pooled again. One pass fits onto the levels pooled over the raw visits, which a partial run's
// offset or gain bends (the codes it holds move, the others do not), so the fits and the pool are alternated until the
// pool settles. Each pass keeps the pool in the frame of the raw pooled levels: the new pool is fitted onto them
// (Pt ≈ α + β·P0 over the codes) and every fitted run's (a, b) takes that map in (a + b·α, b·β), so the normalised
// levels keep the raw pool's overall offset and gain and only the bend goes. Framework-free; sliced (work.ts).
import type { Obs } from './linearityPool';
import { type Work } from './work';

/** A run's fit onto the pooled levels (identity when not fitted: fewer than 3 shared codes or no spread). */
export interface RunFit { a: number; b: number; codes: number; fitted: boolean }

/** At most this many passes; the pool counts as settled when no level moves more than `NORM_TOL` × its largest |level|. */
export const NORM_MAX_PASSES = 200;
export const NORM_TOL = 1e-13;

export interface NormResult {
  /** Per run (by index), the fit of the last pass. */
  fits: RunFit[];
  passes: number;
  settled: boolean;
  /** Largest move of a level between the first pass (the one-pass normalisation) and the last, V. */
  movedV: number;
  /** Largest move of a level in the last pass, V. */
  lastV: number;
}

/** Least squares y = a + b·x in centred form (the order of the one-pass code before K5, so pass 1 is unchanged). */
function fitLine(xs: ArrayLike<number>, ys: ArrayLike<number>, n: number): { a: number; b: number } | null {
  if (n < 3) return null;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) mx += xs[i];
  for (let i = 0; i < n; i++) my += ys[i];
  mx /= n;
  my /= n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (xs[i] - mx) ** 2;
    sxy += (xs[i] - mx) * (ys[i] - my);
  }
  if (!(sxx > 0)) return null;
  return { a: my - (sxy / sxx) * mx, b: sxy / sxx };
}

/**
 * The fits of every run onto the normalised pool. `byCode`: the included visits per code (each once, raw);
 * `runLevels[run]`: the run's own levels (code, value), included or not; `weights` as the pooling's.
 */
export function* normaliseJob(
  byCode: ReadonlyMap<number, ReadonlyArray<Obs>>, runLevels: ReadonlyArray<ReadonlyArray<{ code: number; value: number }>>, weights: 'readings' | 'visits',
): Work<NormResult> {
  const codes = [...byCode.keys()];
  const C = codes.length;
  const idx = new Map<number, number>();
  for (let i = 0; i < C; i++) idx.set(codes[i], i);
  // Per code, Σw and Σw·mean of each run's visits there (run −1: visits outside a run, never mapped).
  const start = new Int32Array(C + 1);
  const eRun: number[] = [];
  const eW: number[] = [];
  const eS: number[] = [];
  for (let i = 0; i < C; i++) {
    start[i] = eRun.length;
    const at = new Map<number, number>();
    for (const o of byCode.get(codes[i])!) {
      const w = weights === 'readings' ? o.n : 1;
      const run = o.run >= 0 ? o.run : -1;
      let k = at.get(run);
      if (k === undefined) {
        at.set(run, (k = eRun.length));
        eRun.push(run);
        eW.push(0);
        eS.push(0);
      }
      eW[k] += w;
      eS[k] += w * o.mean;
    }
  }
  start[C] = eRun.length;
  const R = runLevels.length;
  const A = new Float64Array(R);
  const B = new Float64Array(R).fill(1);
  const pool = (): Float64Array => {
    const P = new Float64Array(C);
    for (let i = 0; i < C; i++) {
      let W = 0;
      let s = 0;
      for (let k = start[i]; k < start[i + 1]; k++) {
        const r = eRun[k];
        W += eW[k];
        s += r >= 0 ? (eS[k] - A[r] * eW[k]) / B[r] : eS[k];
      }
      P[i] = s / W;
    }
    return P;
  };
  // Each run's levels on the pooled codes, in its levels' order.
  const runIdx: Int32Array[] = [];
  const runVal: Float64Array[] = [];
  let most = 0;
  for (let r = 0; r < R; r++) {
    const lv = runLevels[r];
    const ii: number[] = [];
    const vv: number[] = [];
    for (const l of lv) {
      const i = idx.get(l.code);
      if (i !== undefined) {
        ii.push(i);
        vv.push(l.value);
      }
    }
    runIdx.push(Int32Array.from(ii));
    runVal.push(Float64Array.from(vv));
    most = Math.max(most, ii.length);
  }
  const xs = new Float64Array(most);
  const fits: RunFit[] = new Array(R);
  const fitAll = (P: Float64Array): void => {
    for (let r = 0; r < R; r++) {
      const ii = runIdx[r];
      const n = ii.length;
      for (let k = 0; k < n; k++) xs[k] = P[ii[k]];
      const f = fitLine(xs, runVal[r], n);
      if (f) {
        A[r] = f.a;
        B[r] = f.b;
      } else {
        A[r] = 0;
        B[r] = 1;
      }
      fits[r] = { a: A[r], b: B[r], codes: n, fitted: !!f };
    }
  };

  // P0: the levels pooled over the raw visits (A = 0, B = 1).
  const P0 = pool();
  let scale = 0;
  for (let i = 0; i < C; i++) scale = Math.max(scale, Math.abs(P0[i]));
  const tol = NORM_TOL * scale;
  let m0 = 0;
  for (let i = 0; i < C; i++) m0 += P0[i];
  m0 /= C || 1;
  let s00 = 0;
  for (let i = 0; i < C; i++) s00 += (P0[i] - m0) ** 2;
  let P = P0;
  let P1: Float64Array | null = null;
  let passes = 0;
  let settled = false;
  let lastV = NaN;
  fitAll(P0);
  for (;;) {
    passes++;
    // The pool of this pass, put back in P0's frame (Pt ≈ α + β·P0), the map taken into every fitted run's (a, b).
    const Pt = pool();
    let mt = 0;
    for (let i = 0; i < C; i++) mt += Pt[i];
    mt /= C || 1;
    let s0t = 0;
    for (let i = 0; i < C; i++) s0t += (P0[i] - m0) * (Pt[i] - mt);
    const beta = s00 > 0 ? s0t / s00 : 1;
    const alpha = s00 > 0 ? mt - beta * m0 : 0;
    for (let r = 0; r < R; r++) {
      if (!fits[r].fitted) continue;
      A[r] += B[r] * alpha;
      B[r] *= beta;
      fits[r] = { a: A[r], b: B[r], codes: fits[r].codes, fitted: true };
    }
    const Pn = pool();
    let d = 0;
    for (let i = 0; i < C; i++) d = Math.max(d, Math.abs(Pn[i] - P[i]));
    P = Pn;
    lastV = d;
    if (!P1) P1 = Pn;
    if (d <= tol || !(d === d)) {
      settled = d <= tol;
      break;
    }
    if (passes >= NORM_MAX_PASSES) break;
    yield passes / NORM_MAX_PASSES;
    fitAll(P);
  }
  let movedV = 0;
  for (let i = 0; i < C; i++) movedV = Math.max(movedV, Math.abs(P[i] - P1![i]));
  return { fits, passes, settled, movedV, lastV };
}
