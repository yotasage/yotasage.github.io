/**
 * Pure client-side Radix-2 Cooley-Tukey Mini-FFT engine for the docked live spectrum subplot.
 */

export interface MiniFftResult {
  freqs: Float64Array;
  magDb: Float64Array;
  peakFreqHz: number;
  peakMagDb: number;
  sampleRateHz: number;
  nFft: number;
}

function radix2Fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >>> 1;
    while (j & bit) {
      j ^= bit;
      bit >>>= 1;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i]; re[i] = re[j]; re[j] = tr;
      const ti = im[i]; im[i] = im[j]; im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wLenRe = Math.cos(ang);
    const wLenIm = Math.sin(ang);
    const half = len >>> 1;
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + half] * wRe - im[i + j + half] * wIm;
        const vIm = re[i + j + half] * wIm + im[i + j + half] * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nextRe = wRe * wLenRe - wIm * wLenIm;
        wIm = wRe * wLenIm + wIm * wLenRe;
        wRe = nextRe;
      }
    }
  }
}

export function computeMiniFft(
  x: Float64Array,
  y: Float64Array,
  opts: { xMin?: number; xMax?: number; maxN?: number } = {}
): MiniFftResult | null {
  const len = Math.min(x.length, y.length);
  if (len < 16) return null;

  let i0 = 0;
  let i1 = len - 1;
  if (opts.xMin !== undefined && opts.xMax !== undefined && opts.xMax > opts.xMin) {
    while (i0 < len - 1 && x[i0] < opts.xMin) i0++;
    while (i1 > i0 && x[i1] > opts.xMax) i1--;
  }
  const sliceLen = i1 - i0 + 1;
  if (sliceLen < 16) return null;

  const spanX = x[i1] - x[i0];
  if (!Number.isFinite(spanX) || spanX <= 0) return null;

  const maxN = opts.maxN ?? 4096;
  let nFft = 16;
  while (nFft * 2 <= Math.min(sliceLen, maxN)) nFft *= 2;

  const dt = spanX / (nFft - 1);
  const sampleRateHz = 1 / dt;

  const re = new Float64Array(nFft);
  const im = new Float64Array(nFft);
  let mean = 0;
  let srcIdx = i0;
  for (let k = 0; k < nFft; k++) {
    const tx = x[i0] + k * dt;
    while (srcIdx + 1 < i1 && x[srcIdx + 1] < tx) srcIdx++;
    const x0 = x[srcIdx];
    const x1 = x[Math.min(i1, srcIdx + 1)];
    const y0 = y[srcIdx];
    const y1 = y[Math.min(i1, srcIdx + 1)];
    const alpha = x1 > x0 ? (tx - x0) / (x1 - x0) : 0;
    const val = Number.isFinite(y0) && Number.isFinite(y1) ? y0 + (y1 - y0) * alpha : 0;
    re[k] = val;
    mean += val;
  }
  mean /= nFft;

  let winSum = 0;
  for (let k = 0; k < nFft; k++) {
    const w = 0.5 * (1 - Math.cos((2 * Math.PI * k) / (nFft - 1)));
    re[k] = (re[k] - mean) * w;
    winSum += w;
  }

  radix2Fft(re, im);

  const bins = (nFft >>> 1) + 1;
  const freqs = new Float64Array(bins);
  const magDb = new Float64Array(bins);
  const norm = winSum > 0 ? 2 / winSum : 2 / nFft;
  let peakFreqHz = 0;
  let peakMagDb = -Infinity;

  for (let k = 0; k < bins; k++) {
    const f = (k * sampleRateHz) / nFft;
    const mag = Math.hypot(re[k], im[k]) * (k === 0 || k === bins - 1 ? norm * 0.5 : norm);
    const db = 20 * Math.log10(Math.max(mag, 1e-12));
    freqs[k] = f;
    magDb[k] = db;
    if (k > 0 && db > peakMagDb) {
      peakMagDb = db;
      peakFreqHz = f;
    }
  }

  return {
    freqs,
    magDb,
    peakFreqHz,
    peakMagDb: Number.isFinite(peakMagDb) ? peakMagDb : -240,
    sampleRateHz,
    nFft,
  };
}
