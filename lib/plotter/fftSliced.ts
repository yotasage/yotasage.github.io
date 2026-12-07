/**
 * N4a: an in-place radix-2 complex FFT as a resumable computation, for the cross-correlations of the alignment
 * (xcorr.ts): a 2^21-point transform is about 22 M butterflies, far more than one step of the data worker may take, so
 * the twiddle table, the bit-reversal permutation and every stage yield after about `2 · sliceStep()` butterflies
 * (2^16, 1–4 ms: the middle stages read their twiddles far apart). The arithmetic is the textbook iterative Cooley–Tukey with exact cos/sin twiddles (no recurrence
 * drift), so a transform cut at any step size gives the same numbers bit for bit.
 */

import { sliceStep, type Sl } from './worker/sliced';

interface Tables {
  n: number;
  cos: Float64Array;
  sin: Float64Array;
}

/** The newest table (a job makes its forward and inverse transforms of one size). */
let kept: Tables | null = null;

/** Butterflies (or table entries, or swaps) per step. */
function work(): number {
  return 2 * sliceStep();
}

function* tablesSl(n: number): Sl<Tables> {
  if (kept && kept.n === n) return kept;
  const half = n >>> 1;
  const cos = new Float64Array(half);
  yield;
  const sin = new Float64Array(half);
  yield;
  const step = (2 * Math.PI) / n;
  const w = work();
  for (let s = 0; s < half; s += w) {
    const e = Math.min(half, s + w);
    for (let k = s; k < e; k++) {
      const a = step * k;
      cos[k] = Math.cos(a);
      sin[k] = Math.sin(a);
    }
    if (e < half) yield;
  }
  kept = { n, cos, sin };
  return kept;
}

/** Steps `fftSl` takes for `n` points (for progress): the table (when not kept), the permutation, the stages and the inverse's scaling. */
export function fftSteps(n: number, inverse = false): number {
  const w = work();
  const stages = Math.max(0, Math.round(Math.log2(Math.max(1, n))));
  return 2 + Math.ceil(n / 2 / w) + Math.ceil(n / Math.max(1, w >>> 2)) + Math.ceil((stages * (n / 2)) / w) + (inverse ? Math.ceil(n / w) : 0);
}

/**
 * `re + i·im` transformed in place (`n` a power of two): forward with e^(−2πi·jk/n), or with `inverse` e^(+2πi·jk/n)
 * divided by n. `tick` is called before every yield (the caller's progress).
 */
export function* fftSl(re: Float64Array, im: Float64Array, inverse: boolean, tick?: () => void): Sl<void> {
  const n = re.length;
  if (n <= 1) return;
  if ((n & (n - 1)) !== 0) throw new Error(`fftSl needs a power-of-two length, got ${n}`);
  const tg = tablesSl(n);
  let tr: IteratorResult<void, Tables>;
  while (!(tr = tg.next()).done) {
    tick?.();
    yield;
  }
  const { cos, sin } = tr.value;
  const w = work();

  // Bit reversal by a reversed counter carried across steps, a quarter of the work per step: its swaps reach across
  // the whole array (the first steps of a 2^21-point transform took 11–14 ms at the full step).
  let j = 0;
  const wr = Math.max(1, w >>> 2);
  for (let s = 0; s < n; s += wr) {
    const e = Math.min(n, s + wr);
    for (let i = s; i < e; i++) {
      if (i < j) {
        const a = re[i];
        re[i] = re[j];
        re[j] = a;
        const b = im[i];
        im[i] = im[j];
        im[j] = b;
      }
      let bit = n >>> 1;
      while (j & bit) {
        j ^= bit;
        bit >>>= 1;
      }
      j |= bit;
    }
    if (e < n) {
      tick?.();
      yield;
    }
  }

  const sign = inverse ? 1 : -1;
  let done = 0;
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >>> 1;
    const stride = n / size;
    for (let start = 0; start < n; start += size) {
      for (let k0 = 0; k0 < half; k0 += w) {
        const k1 = Math.min(half, k0 + w);
        for (let k = k0; k < k1; k++) {
          const idx = k * stride;
          const wr = cos[idx];
          const wi = sign * sin[idx];
          const ev = start + k;
          const od = ev + half;
          const or = re[od];
          const oi = im[od];
          const xr = wr * or - wi * oi;
          const xi = wr * oi + wi * or;
          re[od] = re[ev] - xr;
          im[od] = im[ev] - xi;
          re[ev] += xr;
          im[ev] += xi;
        }
        done += k1 - k0;
        if (done >= w) {
          done = 0;
          tick?.();
          yield;
        }
      }
    }
  }

  if (inverse) {
    const inv = 1 / n;
    for (let s = 0; s < n; s += w) {
      const e = Math.min(n, s + w);
      for (let i = s; i < e; i++) {
        re[i] *= inv;
        im[i] *= inv;
      }
      if (e < n) {
        tick?.();
        yield;
      }
    }
  }
}

/** The smallest power of two ≥ n. */
export function pow2AtLeast(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}
