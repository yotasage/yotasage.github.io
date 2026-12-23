/**
 * K24b (BL293): the clock of a linked log (a reference voltage, a temperature) onto the analysed log's from what the two
 * share when neither shows the other's steps: the log's readings less their code's level still move with the reference,
 * and the two movements line up at one offset only. Both are put on a grid of the reading interval; for each of a few
 * time scales the change over the scale (the mean of the `w` readings after a time less that of the `w` before, which
 * takes out drift and slow wander) is correlated over every offset (FFT). An offset is taken only when its correlation
 * stands out from those of all the other offsets: `MIN_PEAK` times their own spread (measured on the data, so slow or
 * repeating signals raise the bar themselves), the next best offset under `MAX_NEXT` of it, and the agreement spread
 * over the log rather than from one shared jump. A steady reference shows only its own noise and gives none. The offset
 * and a rate are then refined from coarse to fine scales. Framework-free, sliced (work.ts).
 */
import { fftComplex, nextPow2 } from '../dsp/fft';
import { median } from './robust';
import type { LogClock } from './types';
import type { Work } from './work';

/** Peak over the spread of the other offsets' correlations, and the most the next best offset may have of it. */
export const MIN_PEAK = 8;
const MAX_NEXT = 0.7;
const SCALES = [1, 4, 16, 64, 256, 1024];
/** A scale needs this many of itself in the shorter log, or its spread says nothing. */
const MIN_SCALES = 96;
const MAX_GRID = 1 << 18;
const SEGMENTS = 8;
/** The largest clock rate looked for, and the gain in squared significance a rate must bring. */
const MAX_PPM = 500;
const RATE_GAIN = 16;

export interface Series {
  t: Float64Array;
  v: Float64Array;
}

export interface WanderFit {
  clock: LogClock;
  /** The offset's standard uncertainty (ms), the peak and the next best offset over the spread, and the scale (s). */
  seMs: number;
  peak: number;
  next: number;
  scaleS: number;
}

export type WanderMiss = 'short' | 'steady' | 'nothing' | 'ambiguous';

/** Means on a grid of `dt` from the first time; gaps up to `bridge` cells filled on a line, longer ones NaN. */
function grid(s: Series, dt: number, bridge: number): { t0: number; v: Float64Array } {
  // The first reading in the middle of its cell, so a stamp's jitter does not move readings into the next one.
  const t0 = s.t[0] - dt / 2;
  const n = Math.floor((s.t[s.t.length - 1] - t0) / dt) + 1;
  const sum = new Float64Array(n);
  const cnt = new Int32Array(n);
  for (let i = 0; i < s.t.length; i++) {
    const k = Math.floor((s.t[i] - t0) / dt);
    if (k >= 0 && k < n && Number.isFinite(s.v[i])) (sum[k] += s.v[i]), cnt[k]++;
  }
  const v = new Float64Array(n).fill(NaN);
  let last = -1;
  for (let k = 0; k < n; k++) {
    if (!cnt[k]) continue;
    v[k] = sum[k] / cnt[k];
    if (last >= 0 && k - last > 1 && k - last <= bridge) for (let j = last + 1; j < k; j++) v[j] = v[last] + ((v[k] - v[last]) * (j - last)) / (k - last);
    last = k;
  }
  return { t0, v };
}

/** Prefix sums of the values and of how many there are. */
function prefix(v: Float64Array): { s: Float64Array; c: Float64Array } {
  const s = new Float64Array(v.length + 1);
  const c = new Float64Array(v.length + 1);
  for (let i = 0; i < v.length; i++) {
    const ok = v[i] === v[i];
    s[i + 1] = s[i] + (ok ? v[i] : 0);
    c[i + 1] = c[i] + (ok ? 1 : 0);
  }
  return { s, c };
}

/** The change over `w` cells at cell boundary `x` (interpolated between boundaries); NaN off the data or in a gap. */
function change(p: { s: Float64Array; c: Float64Array }, x: number, w: number): number {
  const i = Math.floor(x);
  const one = (j: number) => {
    if (j - w < 0 || j + w >= p.s.length) return NaN;
    const na = p.c[j + w] - p.c[j];
    const nb = p.c[j] - p.c[j - w];
    return na >= 0.6 * w && nb >= 0.6 * w ? (p.s[j + w] - p.s[j]) / na - (p.s[j] - p.s[j - w]) / nb : NaN;
  };
  const f = x - i;
  const a = one(i);
  return f === 0 ? a : a * (1 - f) + one(i + 1) * f;
}

/** The changes every `q` cells, clipped at four of their own spread (one glitch is not agreement); null when they are all alike. */
function changes(p: { s: Float64Array; c: Float64Array }, w: number, q: number): { y: Float64Array; m: Float64Array; clip: number } | null {
  const n = Math.floor((p.s.length - 1) / q) + 1;
  const y = new Float64Array(n);
  const m = new Float64Array(n);
  const abs = new Float64Array(n);
  let k = 0;
  for (let i = 0; i < n; i++) {
    const d = change(p, i * q, w);
    if (d !== d) continue;
    y[i] = d;
    m[i] = 1;
    abs[k++] = Math.abs(d);
  }
  if (k < 16) return null;
  const clip = 4 * 1.4826 * median(abs, k);
  if (!(clip > 0)) return null;
  for (let i = 0; i < n; i++) y[i] = Math.max(-clip, Math.min(clip, y[i]));
  return { y, m, clip };
}

/** Σ a[i]·b[i + lag] for every lag from −(a.length − 1), as [lag + a.length − 1]. */
function correlate(a: Float64Array, b: Float64Array): Float64Array {
  const n = nextPow2(a.length + b.length);
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  // b in the real part and a turned round in the imaginary: the product of the two spectra comes from one transform.
  re.set(b);
  for (let i = 0; i < a.length; i++) im[i] = a[a.length - 1 - i];
  const z = fftComplex(re, im);
  for (let k = 0; k <= n >> 1; k++) {
    const j = (n - k) & (n - 1);
    const br = (z.re[k] + z.re[j]) / 2;
    const bi = (z.im[k] - z.im[j]) / 2;
    const ar = (z.im[k] + z.im[j]) / 2;
    const ai = (z.re[j] - z.re[k]) / 2;
    const r = ar * br - ai * bi;
    const i = ar * bi + ai * br;
    re[k] = r;
    im[k] = i;
    re[j] = r;
    im[j] = -i;
  }
  return fftComplex(re, im, true).re.slice(0, a.length + b.length - 1);
}

interface Peak { w: number; lag: number; peak: number; next: number; miss: WanderMiss | null; sign: 1 | -1 }

/** The best offset (cells) at one scale, with how far it stands out. */
function atScale(pa: ReturnType<typeof prefix>, pb: ReturnType<typeof prefix>, w: number, positive: boolean): Peak | null {
  const q = Math.max(1, w >> 2);
  const a = changes(pa, w, q);
  const b = changes(pb, w, q);
  if (!a || !b) return null;
  const c = correlate(a.y, b.y);
  const o = correlate(a.m, b.m);
  const count = (m: Float64Array) => m.reduce((s, x) => s + x, 0);
  const least = Math.max(32, 0.25 * Math.min(count(a.m), count(b.m)));
  const z = new Float64Array(c.length);
  const abs = new Float64Array(c.length);
  let k = 0;
  let best = -1;
  for (let i = 0; i < c.length; i++) {
    if (o[i] < least) {
      z[i] = NaN;
      continue;
    }
    z[i] = c[i] / Math.sqrt(o[i]);
    abs[k++] = Math.abs(z[i]);
    if (best < 0 || (positive ? z[i] > z[best] : Math.abs(z[i]) > Math.abs(z[best]))) best = i;
  }
  if (k < 200 || best < 0) return null;
  const sigma = 1.4826 * median(abs, k);
  if (!(sigma > 0)) return null;
  // Its own neighbourhood: the change over w cells is itself correlated over 2w each way.
  const near = Math.ceil((3 * w) / q);
  let next = 0;
  for (let i = 0; i < z.length; i++) if (z[i] === z[i] && Math.abs(i - best) > near) next = Math.max(next, Math.abs(z[i]));
  const lag = best - (a.y.length - 1);
  // Where the agreement comes from: spread over the log, not one stretch of it.
  const sign = z[best] < 0 ? -1 : 1;
  const parts = new Float64Array(SEGMENTS);
  const lo = Math.max(0, -lag);
  const hi = Math.min(a.y.length, b.y.length - lag);
  for (let i = lo; i < hi; i++) parts[Math.min(SEGMENTS - 1, Math.floor((SEGMENTS * (i - lo)) / (hi - lo)))] += sign * a.y[i] * b.y[i + lag];
  const all = parts.reduce((s, x) => s + x, 0);
  const spread = parts.filter((x) => x > 0).length >= SEGMENTS - 2 && Math.max(...parts) <= 0.6 * all;
  const peak = (sign * z[best]) / sigma;
  return { w, lag: lag * q, peak, next: next / sigma, sign, miss: peak < MIN_PEAK ? 'nothing' : next / sigma > MAX_NEXT * peak || !spread ? 'ambiguous' : null };
}

/** The refined line (offset at the middle in cells, rate) at scale `w` from a line good to about `w0` cells. */
function refine(pa: ReturnType<typeof prefix>, pb: ReturnType<typeof prefix>, w: number, sign: number, off: number, rate: number, w0: number): { off: number; rate: number; se: number; z: number } | null {
  const q = Math.max(1, w >> 3, Math.floor(pa.s.length / (1 << 16)));
  const ca = changes(pa, w, q);
  const cb = changes(pb, w, Math.max(1, w >> 2));
  if (!ca || !cb) return null;
  const n = ca.y.length;
  const mid = (pa.s.length - 1) / 2;
  const d = w / 4;
  const J = Math.ceil((1.5 * w0) / d);
  // Per segment of the log its correlation at offsets j·d about the line; and at far offsets, for the noise.
  const table = (from: number, count: number) => {
    const out = Array.from({ length: SEGMENTS }, () => new Float64Array(count));
    for (let i = 0; i < n; i++) {
      if (!ca.m[i]) continue;
      const x = i * q;
      const seg = out[Math.min(SEGMENTS - 1, Math.floor((SEGMENTS * i) / n))];
      const at = x + off + rate * (x - mid);
      for (let j = 0; j < count; j++) {
        const y = change(pb, at + (from + j) * d, w);
        if (y === y) seg[j] += sign * ca.y[i] * Math.max(-cb.clip, Math.min(cb.clip, y));
      }
    }
    return out;
  };
  const tb = table(-J, 2 * J + 1);
  const sum = (s: Float64Array[], j: number) => s.reduce((q0, x) => q0 + x[j], 0);
  const far = [table(J + 24, 48), table(-J - 72, 48)];
  let s2 = 0;
  let d2 = 0;
  let m = 0;
  for (const f of far) {
    for (let j = 1; j < 47; j++) {
      s2 += sum(f, j) ** 2;
      d2 += ((sum(f, j + 1) - sum(f, j - 1)) / (2 * d)) ** 2;
      m++;
    }
  }
  const sd = Math.sqrt(s2 / m);
  if (!(sd > 0)) return null;
  const segAt = (k: number, x: number) => {
    const u = x / d + J;
    const j = Math.floor(u);
    if (j < 0 || j + 1 > 2 * J) return NaN;
    return tb[k][j] + (tb[k][j + 1] - tb[k][j]) * (u - j);
  };
  const tau = Array.from({ length: SEGMENTS }, (_, k) => ((k + 0.5) / SEGMENTS - 0.5) * (pa.s.length - 1));
  const at = (o: number, r: number) => {
    let s = 0;
    for (let k = 0; k < SEGMENTS; k++) s += segAt(k, o + r * tau[k]);
    return s;
  };
  const span = pa.s.length - 1;
  const rMax = Math.min(MAX_PPM * 1e-6, ((J - 1) * d) / span);
  const steps = Math.min(20, Math.ceil((rMax * span) / d));
  let flat = { o: 0, r: 0, s: -Infinity };
  let tilt = flat;
  for (let j = -J; j <= J; j++) {
    for (let i = -steps; i <= steps; i++) {
      const r = steps ? (rMax * i) / steps : 0;
      const s = at(j * d, r);
      if (!(s === s)) continue;
      if (i === 0 && s > flat.s) flat = { o: j * d, r: 0, s };
      if (s > tilt.s) tilt = { o: j * d, r, s };
    }
  }
  const use = tilt.r !== 0 && (tilt.s / sd) ** 2 - (flat.s / sd) ** 2 > RATE_GAIN ? tilt : flat;
  // The top of a parabola through the best offset and its neighbours, over offset and then rate.
  const top = (f: (x: number) => number, x: number, h: number) => {
    const [l, c, r] = [f(x - h), f(x), f(x + h)];
    const k = l - 2 * c + r;
    return k < 0 ? { x: x + Math.max(-h, Math.min(h, ((l - r) / (2 * k)) * h)), k: -k / (h * h) } : { x, k: NaN };
  };
  const o = top((x) => at(x, use.r), use.o, 2 * d);
  const r = use.r ? top((x) => at(o.x, x), use.r, (2 * d) / span) : { x: 0 };
  if (!(use.s / sd >= 5) || !(o.k > 0)) return null;
  return { off: off + o.x, rate: rate + r.x, se: Math.sqrt(d2 / m) / o.k, z: use.s / sd };
}

/**
 * The clock that puts `b` (the linked log) on `a`'s clock (the analysed log's readings less their levels), or why there
 * is none. `positive`: b must move the same way as a (a reference voltage); else either way (a temperature).
 */
export function* wanderClockJob(series: readonly Series[], b: Series, intervalMs: number, positive: boolean): Work<WanderFit | WanderMiss> {
  const a0 = series[0];
  if (!a0 || a0.t.length < 256 || b.t.length < 256) return 'short';
  const span = Math.max(a0.t[a0.t.length - 1] - a0.t[0], b.t[b.t.length - 1] - b.t[0]);
  const dt = Math.max(intervalMs, span / MAX_GRID);
  if (!(dt > 0)) return 'short';
  const gb = grid(b, dt, 64);
  const pb = prefix(gb.v);
  yield 0.05;
  let best: { p: Peak; pa: ReturnType<typeof prefix>; t0: number } | null = null;
  let miss: WanderMiss = 'steady';
  let k = 0;
  for (const s of series) {
    const ga = grid(s, dt, 64);
    const pa = prefix(ga.v);
    const n = Math.min(ga.v.length, gb.v.length);
    if (n < SCALES[0] * MIN_SCALES) return 'short';
    for (const w of SCALES) {
      if (w * MIN_SCALES > n) break;
      const p = atScale(pa, pb, w, positive);
      yield 0.05 + (0.75 * ++k) / (series.length * SCALES.length);
      if (!p) continue;
      if (p.miss === 'ambiguous') miss = 'ambiguous';
      else if (p.miss && miss === 'steady') miss = p.miss;
      if (!p.miss && (!best || p.peak > best.p.peak)) best = { p, pa, t0: ga.t0 };
    }
  }
  if (!best) return miss;
  const { p, pa, t0 } = best;
  // The line in cells: a's cell x is b's cell x + off + rate·(x − middle).
  const mid = (pa.s.length - 1) / 2;
  let line = { off: p.lag, rate: 0, se: p.w, z: p.peak };
  let w0 = p.w;
  let scale = p.w;
  for (let w = p.w; w >= 1; w = w >> 2) {
    const r = refine(pa, pb, w, p.sign, line.off, line.rate, w0);
    yield 0.8 + 0.2 * (1 - w / (p.w + 1));
    // A finer scale is kept only while it knows better.
    if (!r || (w !== p.w && r.se > line.se)) break;
    line = r;
    scale = w;
    w0 = Math.max(w >> 1, Math.min(w, Math.ceil(4 * r.se)));
    if (w === 1) break;
  }
  // t_b = t0b + dt·(x + off + rate·(x − mid)) for t_a = t0a + dt·x, turned round about the middle.
  const mb = gb.t0 + dt * (mid + line.off);
  const ma = t0 + dt * mid;
  const clock: LogClock = { offsetMs: ma - mb, ratePpm: line.rate ? (1 / (1 + line.rate) - 1) * 1e6 : 0, refMs: line.rate ? mb : null, auto: true };
  return { clock, seMs: line.se * dt, peak: p.peak, next: p.next, scaleS: (scale * dt) / 1000 };
}
