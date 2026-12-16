/**
 * The pure Allan maths of arch.ts (step T1b of docs/inl-dnl/milestones-6.md): the averaging factors, the overlapping
 * Allan deviation with the batch-means SE, and the noise-free resolution's factor. Split out so the theory's figures
 * import them without the rest of the architecture stage; arch.ts re-exports them.
 */

/** Peak-to-peak factor of the noise-free resolution (±3.3 σ holds 99.9 % of Gaussian noise). */
export const NOISE_FREE_FACTOR = 6.6;

/** Averaging factors: about 2 per octave (round(2^(j/2)), distinct) from 1 up to ⌊N/4⌋. */
export function allanGrid(n: number): Int32Array {
  const ms: number[] = [];
  const top = Math.floor(n / 4);
  for (let j = 0; ; j++) {
    const m = Math.round(2 ** (j / 2));
    if (m > top) break;
    if (!ms.length || ms[ms.length - 1] !== m) ms.push(m);
  }
  return Int32Array.from(ms);
}

/**
 * Overlapping Allan deviation and batch-means SE of a series y (N readings) at the factors `ms`:
 *   σ²_A(m) = Σ_{j=0}^{N−2m} (x_{j+2m} − 2x_{j+m} + x_j)² / (2 m² (N − 2m + 1)),  x_k = Σ_{i<k} (y_i − ȳ);
 *   SE_bm(m) = sd(batch means of ⌊N/m⌋ batches of m) / √⌊N/m⌋ (ddof 1), ratio = SE_bm / (σ/√N).
 */
export function allanCurve(y: ArrayLike<number>, ms: ArrayLike<number>): { sigma: number; adev: Float64Array; bmSe: Float64Array; bmRatio: Float64Array } {
  const n = y.length;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += y[i];
  mean /= n;
  const x = new Float64Array(n + 1);
  let ss = 0;
  for (let i = 0; i < n; i++) {
    const d = y[i] - mean;
    x[i + 1] = x[i] + d;
    ss += d * d;
  }
  const sigma = Math.sqrt(ss / (n - 1));
  const white = sigma / Math.sqrt(n);
  const adev = new Float64Array(ms.length);
  const bmSe = new Float64Array(ms.length);
  const bmRatio = new Float64Array(ms.length);
  for (let q = 0; q < ms.length; q++) {
    const m = ms[q];
    let acc = 0;
    for (let j = 0; j + 2 * m <= n; j++) {
      const d = x[j + 2 * m] - 2 * x[j + m] + x[j];
      acc += d * d;
    }
    adev[q] = Math.sqrt(acc / (2 * m * m * (n - 2 * m + 1)));
    const b = Math.floor(n / m);
    if (b >= 2) {
      let s1 = 0;
      for (let j = 0; j < b; j++) s1 += (x[(j + 1) * m] - x[j * m]) / m;
      const bm = s1 / b;
      let s2 = 0;
      for (let j = 0; j < b; j++) s2 += ((x[(j + 1) * m] - x[j * m]) / m - bm) ** 2;
      bmSe[q] = Math.sqrt(s2 / (b - 1) / b);
      bmRatio[q] = bmSe[q] / white;
    } else {
      bmSe[q] = NaN;
      bmRatio[q] = NaN;
    }
  }
  return { sigma, adev, bmSe, bmRatio };
}
