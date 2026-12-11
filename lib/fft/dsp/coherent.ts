// Coherent-sampling helper for the FFT tool (BL227): fits a record's tone frequency over every
// level crossing, and finds record lengths N that hold a whole, coprime number of periods M, so
// the tone lands exactly on a bin (no leakage) and every sample hits a distinct phase.
// Framework-free; no UI strings. The page's "Coherent setup…" dialog is built on this.

import { gcd } from '../../dsp/tone';
import { MAX_FFT_N } from '../metrics/setupDefaults';

// ---------------------------------------------------------------------------------------------
// Tone frequency from level crossings
// ---------------------------------------------------------------------------------------------

/** Why a fit gave no frequency: flat record, fewer than about 3 cycles, or crossings with no steady period. */
export type ToneFitReason = 'no-signal' | 'too-few-crossings' | 'irregular';

export interface ToneFit {
  ok: true;
  /** Fitted tone frequency (Hz). */
  f0: number;
  /** Fitted period (s). */
  period: number;
  /** Fitted period in samples (not rounded). */
  periodSamples: number;
  /** The crossing level (sample units). */
  level: number;
  /** Crossings (rising + falling) used in the final fit. */
  crossings: number;
  /** Crossings left out as outliers (glitches, edges off the period grid). */
  dropped: number;
  /** Standard error of f0 from the fit's residuals (Hz). */
  stdErrHz: number;
  /** RMS residual of the crossing times about the fitted lines (s). */
  rmsJitterS: number;
}

export interface ToneFitFailure {
  ok: false;
  reason: ToneFitReason;
  /** Crossings found before giving up. */
  crossings: number;
}

export interface ToneFitOptions {
  /** First sample index (inclusive). Default 0. */
  start?: number;
  /** Last sample index (exclusive). Default samples.length. */
  end?: number;
  /** Half-width of the hysteresis band as a fraction of the robust peak-to-peak. Default 0.15. */
  hysteresis?: number;
}

const PCT_LO = 0.005;
const PCT_HI = 0.995;
const RANGE_PICKS = 1 << 17;
const OUTLIER_FRAC = 0.25;
const MAX_DROPPED_FRAC = 0.25;
const MAX_RMS_FRAC = 0.08;

/** In-place quickselect (Hoare partition, median-of-three pivot): the k-th smallest of a. */
function select(a: Float64Array, k: number): number {
  let l = 0;
  let r = a.length - 1;
  while (r > l) {
    const mid = (l + r) >> 1;
    let x = a[l], y = a[mid], z = a[r];
    if (x > y) { const t = x; x = y; y = t; }
    if (y > z) { y = z; if (x > y) y = x; }
    const pivot = y;
    let i = l;
    let j = r;
    while (i <= j) {
      while (a[i] < pivot) i++;
      while (a[j] > pivot) j--;
      if (i <= j) {
        const t = a[i]; a[i] = a[j]; a[j] = t;
        i++;
        j--;
      }
    }
    if (k <= j) r = j;
    else if (k >= i) l = i;
    else return a[k];
  }
  return a[k];
}

/**
 * Robust low and high levels: the 0.5 % and 99.5 % points of up to 131 072 finite samples, picked one
 * per stride at a pseudo-random offset inside it (no aliasing with a period that divides the stride).
 */
function robustRange(s: ArrayLike<number>, start: number, end: number): { lo: number; hi: number } | null {
  const len = end - start;
  const stride = Math.max(1, Math.floor(len / RANGE_PICKS));
  const picks = Math.floor(len / stride);
  const vals = new Float64Array(picks);
  let c = 0;
  let seed = 0x9e3779b9;
  for (let j = 0; j < picks; j++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const x = s[start + j * stride + (stride > 1 ? seed % stride : 0)];
    if (x - x === 0) vals[c++] = x;
  }
  if (c < 2) return null;
  const a = vals.subarray(0, c);
  const lo = select(a, Math.floor(PCT_LO * (c - 1)));
  const hi = select(a, Math.ceil(PCT_HI * (c - 1)));
  return { lo, hi };
}

/** Growable Float64Array (crossings are few next to samples; no per-sample allocation). */
class Grow {
  a = new Float64Array(256);
  n = 0;
  push(v: number): void {
    if (this.n === this.a.length) {
      const b = new Float64Array(this.n * 2);
      b.set(this.a);
      this.a = b;
    }
    this.a[this.n++] = v;
  }
}

/**
 * Numbers the crossings t[0..n) in cycles of P0 from an anchor whose two neighbours are one P0 away,
 * walking outwards and measuring each step from the last crossing that sat on the grid (so a slightly
 * wrong P0 never accumulates over the record). Off-grid crossings get ok = 0. Returns the anchor or -1.
 */
function numberCrossings(t: Float64Array, n: number, p0: number, k: Float64Array, ok: Uint8Array): number {
  let s = -1;
  for (let i = 0; i + 2 < n; i++) {
    if (Math.abs((t[i + 1] - t[i]) / p0 - 1) < 0.1 && Math.abs((t[i + 2] - t[i + 1]) / p0 - 1) < 0.1) {
      s = i;
      break;
    }
  }
  ok.fill(0, 0, n);
  if (s < 0) return -1;
  k[s] = 0;
  ok[s] = 1;
  let ref = s;
  for (let j = s + 1; j < n; j++) {
    const f = (t[j] - t[ref]) / p0;
    const r = Math.round(f);
    if (r >= 1 && Math.abs(f - r) < OUTLIER_FRAC) {
      k[j] = k[ref] + r;
      ok[j] = 1;
      ref = j;
    }
  }
  ref = s;
  for (let j = s - 1; j >= 0; j--) {
    const f = (t[ref] - t[j]) / p0;
    const r = Math.round(f);
    if (r >= 1 && Math.abs(f - r) < OUTLIER_FRAC) {
      k[j] = k[ref] - r;
      ok[j] = 1;
      ref = j;
    }
  }
  return s;
}

interface Group {
  t: Float64Array;
  n: number;
  k: Float64Array;
  ok: Uint8Array;
}

interface LineFit {
  p: number;
  a: number[];
  used: number;
  sxx: number;
  sse: number;
}

/**
 * Least squares of t = a_g + P·k over the groups (rising, falling): parallel lines with one shared
 * slope P and an offset each, so the duty cycle (the gap between the lines) cannot bias P.
 * Centred sums: P = Σ_g Σ (k − k̄_g)(t − t̄_g) / Σ_g Σ (k − k̄_g)².
 */
function fitLines(groups: Group[]): LineFit | null {
  const kb: number[] = [];
  const tb: number[] = [];
  const cnt: number[] = [];
  let used = 0;
  for (const g of groups) {
    let sk = 0, st = 0, c = 0;
    for (let i = 0; i < g.n; i++) {
      if (g.ok[i]) { sk += g.k[i]; st += g.t[i]; c++; }
    }
    cnt.push(c);
    kb.push(c > 0 ? sk / c : 0);
    tb.push(c > 0 ? st / c : 0);
    used += c;
  }
  let sxx = 0, sxy = 0;
  for (let gi = 0; gi < groups.length; gi++) {
    const g = groups[gi];
    if (cnt[gi] < 2) continue;
    const km = kb[gi], tm = tb[gi];
    for (let i = 0; i < g.n; i++) {
      if (!g.ok[i]) continue;
      const dk = g.k[i] - km;
      sxx += dk * dk;
      sxy += dk * (g.t[i] - tm);
    }
  }
  if (!(sxx > 0)) return null;
  const p = sxy / sxx;
  const a = tb.map((tm, gi) => tm - p * kb[gi]);
  let sse = 0;
  for (let gi = 0; gi < groups.length; gi++) {
    const g = groups[gi];
    if (cnt[gi] < 2) continue;
    const ag = a[gi];
    for (let i = 0; i < g.n; i++) {
      if (!g.ok[i]) continue;
      const r = g.t[i] - ag - p * g.k[i];
      sse += r * r;
    }
  }
  // Groups with a single crossing carry no slope information; leave them out of the count.
  for (let gi = 0; gi < groups.length; gi++) if (cnt[gi] < 2) used -= cnt[gi];
  return { p, a, used, sxx, sse };
}

/**
 * Fits the frequency of the tone in samples[start, end) over every crossing of the record.
 *
 * Level: the midpoint of the 0.5 % and 99.5 % points, not the mean. The mean of a square wave moves
 * with its duty cycle (a 10 % duty square has its mean near the low level, inside the noise), while
 * the midpoint stays in the middle of the edges for any duty cycle, and for a sine it is the mean.
 * Hysteresis of ±15 % of that peak-to-peak keeps noise near the level from making extra crossings:
 * a crossing counts once the signal has gone through the whole band, at the last level crossing
 * before it left (linear interpolation between the two samples around it, NaN/Inf skipped).
 *
 * Fit: a first period from the median spacing of the rising crossings; cycle numbers k walking from
 * crossing to crossing; least squares of rising and falling crossings as two parallel lines with a
 * shared slope P; crossings off the fitted grid by more than min(0.25 P, max(8 σ, 0.01 P)) (σ from
 * the median absolute residual) are dropped and the lines refitted once. f0 = fs / P.
 *
 * Fails with 'no-signal' (flat or empty record), 'too-few-crossings' (fewer than 3 rising and 3
 * falling crossings: under about 3 cycles) or 'irregular' (no steady period: more than 25 % of the
 * crossings off the grid, or the residual rms over 8 % of the period, as with noise only).
 * One pass over the samples plus a 131 072-point pick for the levels.
 */
export function fitToneFrequency(
  samples: ArrayLike<number>,
  fs: number,
  opts: ToneFitOptions = {},
): ToneFit | ToneFitFailure {
  const len = samples.length;
  const start = Math.min(len, Math.max(0, Math.floor(opts.start ?? 0)));
  const end = Math.min(len, Math.max(start, Math.floor(opts.end ?? len)));
  if (!(fs > 0) || !Number.isFinite(fs) || end - start < 2) return { ok: false, reason: 'no-signal', crossings: 0 };
  const range = robustRange(samples, start, end);
  if (!range) return { ok: false, reason: 'no-signal', crossings: 0 };
  const span = range.hi - range.lo;
  if (!(span > 1e-9 * Math.max(Math.abs(range.hi), Math.abs(range.lo)))) {
    return { ok: false, reason: 'no-signal', crossings: 0 };
  }
  const level = 0.5 * (range.lo + range.hi);
  const hFrac = Math.min(0.45, Math.max(0.01, opts.hysteresis ?? 0.15));
  const hiTh = level + hFrac * span;
  const loTh = level - hFrac * span;

  // ---- The crossing scan (the only pass over every sample). ----
  const rising = new Grow();
  const falling = new Grow();
  let state = 0; // -1 below the band, 1 above it, 0 not yet known
  let prev = 0;
  let prevI = -1;
  let lastUp = NaN;
  let lastDown = NaN;
  for (let i = start; i < end; i++) {
    const x = samples[i];
    if (x - x !== 0) continue;
    if (prevI >= 0) {
      if (prev < level) {
        if (x >= level) lastUp = prevI + ((i - prevI) * (level - prev)) / (x - prev);
      } else if (x < level) {
        lastDown = prevI + ((i - prevI) * (prev - level)) / (prev - x);
      }
    }
    if (x > hiTh) {
      if (state < 0) rising.push(lastUp);
      state = 1;
    } else if (x < loTh) {
      if (state > 0) falling.push(lastDown);
      state = -1;
    }
    prev = x;
    prevI = i;
  }

  const nr = rising.n;
  const nf = falling.n;
  const total = nr + nf;
  if (nr < 3 || nf < 3) return { ok: false, reason: 'too-few-crossings', crossings: total };

  // First period: the median spacing of the rising crossings.
  const sp = new Float64Array(nr - 1);
  for (let i = 1; i < nr; i++) sp[i - 1] = rising.a[i] - rising.a[i - 1];
  const p0 = select(sp, (sp.length - 1) >> 1);
  if (!(p0 > 0)) return { ok: false, reason: 'irregular', crossings: total };

  const groups: Group[] = [
    { t: rising.a, n: nr, k: new Float64Array(nr), ok: new Uint8Array(nr) },
    { t: falling.a, n: nf, k: new Float64Array(nf), ok: new Uint8Array(nf) },
  ];
  for (const g of groups) numberCrossings(g.t, g.n, p0, g.k, g.ok);
  const fit1 = fitLines(groups);
  if (!fit1 || !(fit1.p > 0)) return { ok: false, reason: 'irregular', crossings: total };

  // Renumber every crossing on the fitted grid and drop those off it.
  const p1 = fit1.p;
  const absRes = new Float64Array(total);
  let ai = 0;
  for (let gi = 0; gi < 2; gi++) {
    const g = groups[gi];
    const ag = fit1.a[gi];
    for (let i = 0; i < g.n; i++) {
      const kk = Math.round((g.t[i] - ag) / p1);
      g.k[i] = kk;
      absRes[ai++] = Math.abs(g.t[i] - ag - p1 * kk);
    }
  }
  const absCopy = absRes.slice();
  const sigma = 1.4826 * select(absCopy, (total - 1) >> 1);
  const thr = Math.min(OUTLIER_FRAC * p1, Math.max(8 * sigma, 0.01 * p1));
  ai = 0;
  for (const g of groups) {
    for (let i = 0; i < g.n; i++) g.ok[i] = absRes[ai++] <= thr ? 1 : 0;
  }
  const fit = fitLines(groups);
  if (!fit || !(fit.p > 0)) return { ok: false, reason: 'irregular', crossings: total };
  const used = fit.used;
  const dropped = total - used;
  const params = 3;
  if (used < 6 || dropped > MAX_DROPPED_FRAC * total) return { ok: false, reason: 'irregular', crossings: total };
  const s2 = fit.sse / Math.max(1, used - params);
  const rms = Math.sqrt(s2);
  if (rms > MAX_RMS_FRAC * fit.p) return { ok: false, reason: 'irregular', crossings: total };
  const p = fit.p;
  const seP = Math.sqrt(s2 / fit.sxx);
  return {
    ok: true,
    f0: fs / p,
    period: p / fs,
    periodSamples: p,
    level,
    crossings: used,
    dropped,
    stdErrHz: (fs * seP) / (p * p),
    rmsJitterS: rms / fs,
  };
}

// ---------------------------------------------------------------------------------------------
// Coherent setups
// ---------------------------------------------------------------------------------------------

export interface CoherentSetup {
  /** Whole periods in the record. */
  m: number;
  /** Record length (samples), coprime with m. */
  n: number;
  /** Cycles in the record minus m: N·f0/fs − M (negative when the record holds slightly fewer). */
  errorCycles: number;
  /** fs / N (Hz). */
  binWidthHz: number;
  /** N / fs (s). */
  spanS: number;
  /** Rectangular-window leakage of errorCycles (dBc), see toneLeakageDbc; −Infinity when exact. */
  leakageDbc: number;
}

export interface CoherentSetupOptions {
  /** Longest N. Default MAX_FFT_N (2^20). */
  maxN?: number;
  /** Shortest N. Default 16. */
  minN?: number;
  /** Largest |errorCycles| that still counts as coherent. Default 1e-3 (the tool's coherenceTol), or with `bits`
   * the smaller of it and coherentTolForBits(bits). */
  tol?: number;
  /** The ADC's bits: the search then keeps the rectangular leakage under coherentTargetDbc(bits) (E18). */
  bits?: number | null;
  /** Farthest nudge from round(M·fs/f0) tried for gcd(M, N) = 1. Default 16. */
  maxNudge?: number;
}

export interface CoherentOptions extends CoherentSetupOptions {
  fs: number;
  f0: number;
  /** Keep prime M only. */
  primeOnly?: boolean;
  mMin?: number;
  mMax?: number;
}

/** What a setup should be near: a number of periods, or a record length (from a locked record
 * length, bin width N = fs/Δf or time span N = span·fs). */
export type CoherentTarget = { m: number } | { n: number };

/**
 * Leakage of a tone δ cycles off a whole number in a rectangular window, as the fraction of its power
 * outside its own bin: 1 − sinc²(δ), sinc(x) = sin(πx)/(πx) (the bin's share |D(δ)|² of the Dirichlet
 * kernel for large N; the rest spreads over the other bins by Parseval), in dB: 10·log10(1 − sinc²(δ)).
 * For small u = πδ the series u²/3 − 2u⁴/45 + u⁶/315 − 2u⁸/14175 avoids the cancellation of 1 − sinc²
 * (≈ (πδ)²/3). −Infinity for δ = 0.
 */
export function toneLeakageDbc(delta: number): number {
  const d = Math.abs(delta);
  if (!Number.isFinite(d)) return NaN;
  if (d === 0) return -Infinity;
  const u = Math.PI * d;
  let frac: number;
  if (u < 0.1) {
    const u2 = u * u;
    frac = u2 * (1 / 3 - u2 * (2 / 45 - u2 * (1 / 315 - u2 * (2 / 14175))));
  } else {
    const s = Math.sin(u) / u;
    frac = 1 - s * s;
  }
  return 10 * Math.log10(frac);
}

/**
 * The Coherent setup search's leakage target for an ADC of `bits` (notes-A2a §3, E18): 20 dB under the ideal
 * quantiser's SNR, −(6.02·bits + 1.76) − 20 dBc of total rectangular leakage, whatever N.
 */
export function coherentTargetDbc(bits: number): number {
  return -(6.020599913279624 * bits + 1.7609125905568124) - 20;
}

/**
 * The largest |errorCycles| whose leakage toneLeakageDbc stays under coherentTargetDbc(bits): (πδ)²/3 ≥ 1 − sinc²δ
 * gives δ = √(3·10^(L/10))/π = 0.0551·10^(−SNR/20) (8 bits 1.8e-4, 16 bits 6.9e-7). NaN for bits that are not a
 * positive finite number.
 */
export function coherentTolForBits(bits: number | null | undefined): number {
  if (typeof bits !== 'number' || !(bits > 0) || !Number.isFinite(bits)) return NaN;
  return Math.sqrt(3 * 10 ** (coherentTargetDbc(bits) / 10)) / Math.PI;
}

/** The tolerance a search uses: `tol` (default 1e-3), tightened by the ADC's bits when given. */
function searchTol(opts: CoherentSetupOptions): number {
  const tol = opts.tol ?? 1e-3;
  const byBits = coherentTolForBits(opts.bits);
  return byBits < tol ? byBits : tol;
}

/** True when m is a prime (trial division by 6k ± 1). */
export function isPrime(m: number): boolean {
  if (!Number.isInteger(m) || m < 2) return false;
  if (m < 4) return true;
  if (m % 2 === 0 || m % 3 === 0) return false;
  for (let d = 5; d * d <= m; d += 6) {
    if (m % d === 0 || m % (d + 2) === 0) return false;
  }
  return true;
}

/**
 * The best record length for m whole periods: N* = M·fs/f0, then round(N*), then the nearest others
 * in order of distance to N* (±1, ±2, … up to maxNudge) until gcd(M, N) = 1. Null when no such N lies
 * in [minN, maxN], or when the nearest coprime N leaves |errorCycles| over tol: a one-sample nudge
 * moves the error by f0/fs cycles, so with f0 near fs/2 many M have no coherent N and are skipped.
 */
export function coherentSetupFor(
  m: number,
  fs: number,
  f0: number,
  opts: CoherentSetupOptions = {},
): CoherentSetup | null {
  if (!Number.isInteger(m) || m < 1 || !(fs > 0) || !(f0 > 0) || !Number.isFinite(fs) || !Number.isFinite(f0)) {
    return null;
  }
  const maxN = Math.floor(opts.maxN ?? MAX_FFT_N);
  const minN = Math.max(1, Math.ceil(opts.minN ?? 16));
  const tol = searchTol(opts);
  const maxNudge = Math.max(0, Math.floor(opts.maxNudge ?? 16));
  const nStar = (m * fs) / f0;
  if (!Number.isFinite(nStar)) return null;
  const n0 = Math.round(nStar);
  const side = nStar >= n0 ? 1 : -1;
  for (let d = 0; d <= 2 * maxNudge; d++) {
    const step = (d + 1) >> 1;
    const n = d === 0 ? n0 : d & 1 ? n0 + side * step : n0 - side * step;
    if (n < minN || n > maxN) continue;
    if (gcd(m, n) !== 1) continue;
    const err = (n * f0 - m * fs) / fs;
    if (!(Math.abs(err) <= tol)) return null;
    return { m, n, errorCycles: err, binWidthHz: fs / n, spanS: n / fs, leakageDbc: toneLeakageDbc(err) };
  }
  return null;
}

interface Ctx {
  fs: number;
  f0: number;
  setup: CoherentSetupOptions;
  primeOnly: boolean;
  mLo: number;
  mHi: number;
}

function makeCtx(o: CoherentOptions): Ctx | null {
  if (!(o.fs > 0) || !(o.f0 > 0) || !Number.isFinite(o.fs) || !Number.isFinite(o.f0)) return null;
  const maxN = Math.floor(o.maxN ?? MAX_FFT_N);
  const maxNudge = Math.max(0, Math.floor(o.maxNudge ?? 16));
  const ratio = o.f0 / o.fs;
  const mLo = Math.max(1, Math.ceil(o.mMin ?? 1));
  const mHi = Math.min(Math.floor(o.mMax ?? Infinity), Math.floor((maxN + maxNudge + 1) * ratio));
  return {
    fs: o.fs,
    f0: o.f0,
    setup: { maxN, minN: o.minN, tol: searchTol(o), maxNudge },
    primeOnly: !!o.primeOnly,
    mLo,
    mHi,
  };
}

/** The first valid setup from m (inclusive) walking in dir. */
function firstValid(m: number, dir: 1 | -1, c: Ctx): CoherentSetup | null {
  if (dir > 0 && m < c.mLo) m = c.mLo;
  if (dir < 0 && m > c.mHi) m = c.mHi;
  for (; m >= c.mLo && m <= c.mHi; m += dir) {
    if (c.primeOnly && !isPrime(m)) continue;
    const s = coherentSetupFor(m, c.fs, c.f0, c.setup);
    if (s) return s;
  }
  return null;
}

/** The previous (direction −1) or next (+1) valid setup from M = current; null at the ends. */
export function stepCoherent(current: number, direction: number, opts: CoherentOptions): CoherentSetup | null {
  const c = makeCtx(opts);
  if (!c || direction === 0 || !Number.isFinite(current)) return null;
  const dir: 1 | -1 = direction > 0 ? 1 : -1;
  return firstValid(Math.round(current) + dir, dir, c);
}

function nearestIn(target: CoherentTarget, c: Ctx): CoherentSetup | null {
  const byM = 'm' in target;
  const mStar = byM ? target.m : (target.n * c.f0) / c.fs;
  if (!Number.isFinite(mStar)) return null;
  const base = Math.floor(mStar);
  const below = firstValid(base, -1, c);
  const above = firstValid(base + 1, 1, c);
  if (!below || !above) return below ?? above;
  const dist = (s: CoherentSetup) => (byM ? Math.abs(s.m - mStar) : Math.abs(s.n - (target as { n: number }).n));
  return dist(above) < dist(below) ? above : below;
}

/** The valid setup nearest the target (by |M − m| or |N − n|; a tie goes to the smaller M). */
export function nearestCoherent(target: CoherentTarget, opts: CoherentOptions): CoherentSetup | null {
  const c = makeCtx(opts);
  return c ? nearestIn(target, c) : null;
}

/**
 * Up to count valid setups ordered by M, centred on the one nearest `around` (default: the longest
 * record, N = maxN); when one end runs out the window takes more from the other side.
 */
export function coherentCandidates(
  opts: CoherentOptions & { around?: CoherentTarget; count?: number },
): CoherentSetup[] {
  const c = makeCtx(opts);
  if (!c) return [];
  const count = Math.max(1, Math.floor(opts.count ?? 15));
  const centre = nearestIn(opts.around ?? { n: c.setup.maxN ?? MAX_FFT_N }, c);
  if (!centre) return [];
  const lower: CoherentSetup[] = [];
  const upper: CoherentSetup[] = [];
  let lowEnd = false;
  let upEnd = false;
  let lm = centre.m;
  let um = centre.m;
  const wantLow = (count - 1) >> 1;
  while (lower.length + upper.length < count - 1 && !(lowEnd && upEnd)) {
    const takeLow = !lowEnd && (upEnd || lower.length < wantLow || lower.length < upper.length);
    if (takeLow) {
      const s = firstValid(lm - 1, -1, c);
      if (s) { lower.push(s); lm = s.m; } else lowEnd = true;
    } else {
      const s = firstValid(um + 1, 1, c);
      if (s) { upper.push(s); um = s.m; } else upEnd = true;
    }
  }
  lower.reverse();
  return [...lower, centre, ...upper];
}
