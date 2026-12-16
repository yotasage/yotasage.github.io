/**
 * The noise scale and the dwell of the steps stage (moved out of steps.ts): σ_d per block of NOISE_BLOCK readings with
 * the readings' resolution (step 1 of the detector in steps.ts), and the median spacing of the jumps of the first
 * differences that sets the window when `w` is 'auto'. Framework-free; steps.ts re-exports NOISE_BLOCK.
 */
import { median, medianSigma } from './robust';
import type { Edge, StepsProgress } from './types';

/** Readings per noise block (σ_d); the block of reading i is i >> 10. */
export const NOISE_BLOCK = 1024;

/** √(χ²₀.₉₉₉(n − 1)/(n − 1)) for n = 2…7 readings. */
export const FEW_SIGMA = [1, 1, 3.291, 2.628, 2.329, 2.149, 2.026, 1.935];
/** BL516: a visit whose σ is over this share of the typical step… */
export const JUNK_STEP = 0.25;
/** …and over this many times the log's noise σ_d there (times FEW_SIGMA under 8 readings) is no level but junk. */
export const JUNK_NOISE = 20;

/** The noise the stage judges block b by: its σ_d, raised to the median of it and its two neighbours. */
export function effAt(sigma: ArrayLike<number>, b: number): number {
  const nb = sigma.length;
  if (b < 0 || b >= nb) return NaN;
  const p = sigma[Math.max(0, b - 1)];
  const c = sigma[b];
  const q = sigma[Math.min(nb - 1, b + 1)];
  return Math.max(c, Math.max(Math.min(p, c), Math.min(Math.max(p, c), q)));
}

/** The typical step: the median |step| of the edges (NaN when there is none). */
export function typicalStep(edges: readonly Edge[]): number {
  const d = new Float64Array(edges.length);
  let m = 0;
  for (const e of edges) {
    const a = Math.abs(e.stepV);
    if (Number.isFinite(a) && a > 0) d[m++] = a;
  }
  return m ? median(d, m) : NaN;
}

/**
 * BL516: a visit spread over a sizeable part of a step and far beyond the log's noise is junk (readings taken while
 * the source did something else), even when its neighbours are junk too and the neighbour test cannot see it. Both
 * bars: a fast run still settling has σ hundreds of times σ_d but well under a hundredth of a step (the owner's A0),
 * and a log whose noise is near the step has σ near σ_d.
 */
export function isJunk(sigma: number, n: number, step: number, noise: number): boolean {
  if (!(noise > 0) || !(step > 0)) return false;
  return sigma > JUNK_STEP * step && sigma > JUNK_NOISE * (n < 8 ? FEW_SIGMA[Math.max(0, n)] : 1) * noise;
}

/** What `jumpSpacing` reads of the stage's context. */
export interface JumpCtx {
  x: Float64Array;
  eff: Float64Array;
  kept: Uint8Array;
  st: { k: number };
}

/** Noise scale σ_d per block and the readings' resolution (half the smallest non-zero difference). */
export function* noiseBlocks(x: Float64Array, progress: StepsProgress): Generator<StepsProgress, { sigma: Float64Array; eff: Float64Array; floor: number }, void> {
  const n = x.length;
  const nb = Math.max(1, Math.ceil(n / NOISE_BLOCK));
  const sigma = new Float64Array(nb);
  const scratch = new Float64Array(NOISE_BLOCK);
  let qMin = Infinity;
  let maxAbs = 0;
  progress.total = nb;
  for (let b = 0; b < nb; b++) {
    const a = Math.max(1, b * NOISE_BLOCK);
    const e = Math.min(n, (b + 1) * NOISE_BLOCK);
    let m = 0;
    let q = Infinity;
    for (let i = a; i < e; i++) {
      const d = x[i] - x[i - 1];
      scratch[m++] = d;
      const ad = d < 0 ? -d : d;
      if (ad > 0 && ad < q) q = ad;
      const ax = x[i] < 0 ? -x[i] : x[i];
      if (ax > maxAbs) maxAbs = ax;
    }
    let sg = m ? medianSigma(scratch, m).sigma : NaN;
    // A dwell of a few readings: the steps widen the MAD. Over 5 % beyond 5σ: again from the rest (|Δ − median|).
    for (let round = 0; round < 3 && sg > 0; round++) {
      let k = 0;
      for (let i = 0; i < m; i++) if (scratch[i] <= 5 * sg) scratch[k++] = scratch[i];
      if (m - k <= 0.05 * m || k < 8) break;
      const s2 = 1.4826 * median(scratch, k);
      m = k;
      if (!(s2 > 0)) break;
      sg = s2;
    }
    sigma[b] = sg / Math.SQRT2;
    if (q < qMin) qMin = q;
    if (q < Infinity && sigma[b] < q / 2) sigma[b] = q / 2;
    if ((b & 63) === 63) {
      progress.done = b + 1;
      yield progress;
    }
  }
  const floor = Math.max(1e-15, 1e-12 * maxAbs, qMin < Infinity ? qMin / 2 : 0);
  let fill = floor;
  for (let b = 0; b < nb; b++) {
    if (!(sigma[b] >= floor)) sigma[b] = Number.isFinite(sigma[b]) ? floor : fill;
    fill = sigma[b];
  }
  const eff = new Float64Array(nb);
  for (let b = 0; b < nb; b++) eff[b] = effAt(sigma, b);
  progress.done = nb;
  return { sigma, eff, floor };
}

/**
 * The dwell in readings as the first differences show it: the median spacing of the jumps (differences beyond
 * k·√2·σ_d; neighbouring ones are one jump, an edge that fell inside a reading). 0 when there are too few to tell.
 */
export function jumpSpacing(ctx: JumpCtx, domains: ReadonlyArray<{ start: number; end: number }>): number {
  const { x, eff, kept } = ctx;
  const kq = ctx.st.k * Math.SQRT2;
  const hist = new Int32Array(66);
  let count = 0;
  for (const d of domains) {
    let prev = -1;
    let last = -2;
    for (let i = d.start + 1; i < d.end; i++) {
      const df = x[i] - x[i - 1];
      if ((df < 0 ? -df : df) <= kq * eff[i >> 10] || !kept[i] || !kept[i - 1]) continue;
      if (i - last > 1) {
        if (prev >= 0) {
          hist[Math.min(65, i - prev)]++;
          count++;
        }
        prev = i;
      }
      last = i;
    }
  }
  if (count < 8) return 0;
  let acc = 0;
  for (let g = 0; g < 66; g++) {
    acc += hist[g];
    if (2 * acc >= count) return g;
  }
  return 0;
}
