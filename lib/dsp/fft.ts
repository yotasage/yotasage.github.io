// Float64 FFTs of every length (D4; E3, E4). Framework-free.
//
// A length is planned once and the plan is kept (twiddles, chirps, the chirp's transform):
// - smooth lengths 2^a 3^b 5^c: Stockham autosort passes of radix 4, 2, 3 and 5 (natural order in and out, no
//   bit reversal), twiddles from exact cos/sin per index;
// - a length S·R with S > 1 the smooth part and R the rest: S-point passes over the R interleaved columns, a
//   twiddle, then one Bluestein transform of R per row (real input needs only the rows up to S/2, the others are
//   their mirror image);
// - any other length (primes, products of primes above 5): Bluestein's chirp-z convolution on the next smooth length
//   ≥ 2N − 1, with the chirp and the chirp's transform kept in the plan.
// Real input of even length is packed into a complex FFT of half the length. Each pass of a counted transform calls
// the stage hook (`setFftStageHook`), which the FFT tool's progress (lib/fft/dsp/progress.ts) listens to;
// `realFftShape` and `cztShape` say how many it will hear.

import { CZT_POINTS } from './limits';

const TWO_PI = 2 * Math.PI;

/** True when n is a positive power of two. */
export function isPowerOfTwo(n: number): boolean {
  return n > 0 && (n & (n - 1)) === 0;
}

/** Smallest power of two ≥ n. */
export function nextPow2(n: number): number {
  if (n <= 1) return 1;
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

/** True when n ≥ 1 has no prime factor above 5. */
export function isSmooth(n: number): boolean {
  if (!(n >= 1) || !Number.isInteger(n)) return false;
  let m = n;
  for (const p of [2, 3, 5]) while (m % p === 0) m /= p;
  return m === 1;
}

/** Smallest 2^a 3^b 5^c ≥ n. */
export function nextSmooth(n: number): number {
  const target = Math.max(1, Math.ceil(n));
  let best = nextPow2(target);
  for (let p5 = 1; p5 < best; p5 *= 5) {
    for (let p35 = p5; p35 < best; p35 *= 3) {
      let v = p35;
      while (v < target) v *= 2;
      if (v < best) best = v;
    }
  }
  return best;
}

/** Largest 2^a 3^b 5^c ≤ n (1 for n < 2). */
export function prevSmooth(n: number): number {
  const target = Math.floor(n);
  if (target < 2) return 1;
  let best = 1;
  for (let p5 = 1; p5 <= target; p5 *= 5) {
    for (let p35 = p5; p35 <= target; p35 *= 3) {
      let v = p35;
      while (v * 2 <= target) v *= 2;
      if (v > best) best = v;
    }
  }
  return best;
}

// --- stage hook ------------------------------------------------------------------------------------------------

type StageHook = (points: number) => void;
let stageHook: StageHook | null = null;
let muted = 0;

/** Sets the function told of every pass (with the points of the transform it belongs to); returns the previous one. */
export function setFftStageHook(fn: StageHook | null): StageHook | null {
  const prev = stageHook;
  stageHook = fn;
  return prev;
}

/** Runs `fn` with the stage hook silent (small helper transforms that are not the work being counted). */
export function quietFft<T>(fn: () => T): T {
  muted++;
  try {
    return fn();
  } finally {
    muted--;
  }
}

function stage(points: number): void {
  if (stageHook !== null && muted === 0) stageHook(points);
}

// --- plans -----------------------------------------------------------------------------------------------------

interface Pass {
  radix: 2 | 3 | 4 | 5;
  /** Length of the sub-transform this pass splits. */
  len: number;
  /** cos and −sin of 2π p k / len for p < len / radix and k = 1..radix − 1, interleaved. */
  tw: Float64Array;
}

interface SmoothPlan {
  kind: 'smooth';
  n: number;
  passes: Pass[];
}

interface BluesteinPlan {
  kind: 'bluestein';
  n: number;
  m: number;
  inner: SmoothPlan;
  /** e^(−jπ k² / n), k < n. */
  chirpRe: Float64Array;
  chirpIm: Float64Array;
  /** The transform of the conjugate chirp wrapped to length m, divided by m. */
  bRe: Float64Array;
  bIm: Float64Array;
}

interface SplitPlan {
  kind: 'split';
  n: number;
  /** Smooth part S and the rest R (n = S·R). */
  s: number;
  r: number;
  cols: SmoothPlan;
  rows: BluesteinPlan;
  /** cos and sin of 2π j / n for j ≤ n / 2. */
  rootCos: Float64Array;
  rootSin: Float64Array;
}

/** A complex FFT of one length. */
export type FftPlan = SmoothPlan | BluesteinPlan | SplitPlan;

/** A real FFT of one length: packed into half the length when even (from 4), else complex with real input. */
export interface RealFftPlan {
  n: number;
  inner: FftPlan;
  packed: boolean;
  /** Packed: cos and sin of 2π k / n for k < n / 2. */
  cos: Float64Array | null;
  sin: Float64Array | null;
  /**
   * Packed on a smooth half and n ≤ REAL_SCRATCH_MAX: the packed input and the inner transform's work arrays (n / 2 each), kept so the
   * many short transforms of a Welch average or a spectrogram allocate nothing (no collector pauses).
   */
  scratch: Float64Array[] | null;
}

/** The longest real FFT whose work arrays its plan keeps. */
const REAL_SCRATCH_MAX = 1 << 16;

function radices(n: number): (2 | 3 | 4 | 5)[] | null {
  const out: (2 | 3 | 4 | 5)[] = [];
  let m = n;
  while (m % 4 === 0) {
    out.push(4);
    m /= 4;
  }
  if (m % 2 === 0) {
    out.push(2);
    m /= 2;
  }
  while (m % 3 === 0) {
    out.push(3);
    m /= 3;
  }
  while (m % 5 === 0) {
    out.push(5);
    m /= 5;
  }
  return m === 1 ? out : null;
}

/** The smooth part of n (its factors 2, 3 and 5). */
function smoothPart(n: number): number {
  let s = 1;
  let m = n;
  for (const p of [2, 3, 5]) {
    while (m % p === 0) {
      m /= p;
      s *= p;
    }
  }
  return s;
}

/** The smooth plan's twiddles, yielding after about `work` of them (never with `work` = Infinity). */
function* smoothTablesSl(n: number, work: number): Generator<void, SmoothPlan, void> {
  const rs = radices(n);
  if (!rs) throw new Error(`not a smooth length: ${n}`);
  const passes: Pass[] = [];
  let len = n;
  let done = 0;
  for (const radix of rs) {
    const m = len / radix;
    const tw = new Float64Array(2 * (radix - 1) * m);
    for (let p = 0, t = 0; p < m; p++) {
      for (let k = 1; k < radix; k++, t += 2) {
        const a = (TWO_PI * p * k) / len;
        tw[t] = Math.cos(a);
        tw[t + 1] = -Math.sin(a);
      }
      done += radix - 1;
      if (done >= work) {
        done = 0;
        yield;
      }
    }
    passes.push({ radix, len, tw });
    len = m;
  }
  return { kind: 'smooth', n, passes };
}

function buildSmooth(n: number): SmoothPlan {
  const r = smoothTablesSl(n, Infinity).next();
  if (!r.done) throw new Error('smooth tables yielded');
  return r.value;
}

function buildBluestein(n: number): BluesteinPlan {
  const m = nextSmooth(2 * n - 1);
  const inner = getSmooth(m);
  const chirpRe = new Float64Array(n);
  const chirpIm = new Float64Array(n);
  const twoN = 2 * n;
  for (let k = 0; k < n; k++) {
    // k² mod 2n keeps the argument small (exact while k² < 2^53).
    const a = (Math.PI * ((k * k) % twoN)) / n;
    chirpRe[k] = Math.cos(a);
    chirpIm[k] = -Math.sin(a);
  }
  const bRe = new Float64Array(m);
  const bIm = new Float64Array(m);
  bRe[0] = chirpRe[0];
  bIm[0] = -chirpIm[0];
  for (let k = 1; k < n; k++) {
    bRe[k] = bRe[m - k] = chirpRe[k];
    bIm[k] = bIm[m - k] = -chirpIm[k];
  }
  const wRe = new Float64Array(m);
  const wIm = new Float64Array(m);
  quietFft(() => runSmooth(inner, 1, bRe, bIm, wRe, wIm, 0, true));
  const inv = 1 / m;
  for (let i = 0; i < m; i++) {
    bRe[i] *= inv;
    bIm[i] *= inv;
  }
  return { kind: 'bluestein', n, m, inner, chirpRe, chirpIm, bRe, bIm };
}

function buildSplit(n: number, s: number): SplitPlan {
  const r = n / s;
  const half = Math.floor(n / 2);
  const rootCos = new Float64Array(half + 1);
  const rootSin = new Float64Array(half + 1);
  for (let j = 0; j <= half; j++) {
    const a = (TWO_PI * j) / n;
    rootCos[j] = Math.cos(a);
    rootSin[j] = Math.sin(a);
  }
  return { kind: 'split', n, s, r, cols: getSmooth(s), rows: getBluestein(r), rootCos, rootSin };
}

// Plans kept by length, oldest dropped first past 24 plans or about 160 MB of tables.
const plans = new Map<string, { plan: FftPlan | RealFftPlan; bytes: number }>();
let planBytes = 0;
const PLAN_BYTES_MAX = 160 * 2 ** 20;

function planSize(p: FftPlan | RealFftPlan): number {
  if ('packed' in p) return 8 * ((p.cos?.length ?? 0) + (p.sin?.length ?? 0) + (p.scratch ? 2 * p.n : 0));
  if (p.kind === 'smooth') return p.passes.reduce((s, x) => s + 8 * x.tw.length, 0);
  if (p.kind === 'bluestein') return 8 * (2 * p.n + 2 * p.m);
  return 16 * p.rootCos.length;
}

function cached<T extends FftPlan | RealFftPlan>(key: string, make: () => T): T {
  const hit = plans.get(key);
  if (hit) {
    plans.delete(key);
    plans.set(key, hit);
    return hit.plan as T;
  }
  const plan = make();
  const bytes = planSize(plan);
  plans.set(key, { plan, bytes });
  planBytes += bytes;
  while (plans.size > 1 && (plans.size > 24 || planBytes > PLAN_BYTES_MAX)) {
    const [k, v] = plans.entries().next().value as [string, { bytes: number }];
    plans.delete(k);
    planBytes -= v.bytes;
  }
  return plan;
}

function getSmooth(n: number): SmoothPlan {
  return cached(`s${n}`, () => buildSmooth(n));
}

function getBluestein(n: number): BluesteinPlan {
  return cached(`b${n}`, () => buildBluestein(n));
}

/** The plan of a complex FFT of length n ≥ 1 (kept for the next call). */
export function fftPlan(n: number): FftPlan {
  if (!(n >= 1) || !Number.isInteger(n)) throw new Error(`bad FFT length ${n}`);
  if (isSmooth(n)) return getSmooth(n);
  const s = smoothPart(n);
  return s > 1 ? cached(`x${n}`, () => buildSplit(n, s)) : getBluestein(n);
}

/**
 * F2 (B-MEM): the plan of a complex FFT of length n for a transform made once: the kept plan when there is one, else
 * for a smooth n the same tables made for this call only and not kept (a window's off-grid response of a 307 200-point
 * Welch segment left 4.6 MB of tables in the FFT tool's worker); other lengths as `fftPlan`.
 */
export function fftPlanOnce(n: number): FftPlan {
  if (!(n >= 1) || !Number.isInteger(n)) throw new Error(`bad FFT length ${n}`);
  if (!isSmooth(n)) return fftPlan(n);
  const hit = plans.get(`s${n}`);
  return hit ? hit.plan as SmoothPlan : buildSmooth(n);
}

/** Whether a plan of a complex FFT of length n is kept (the unit tests of what is held). */
export function fftPlanKept(n: number): boolean {
  return plans.has(`s${n}`) || plans.has(`x${n}`) || plans.has(`b${n}`);
}

/** The plan of a real FFT of length n ≥ 1. */
export function realFftPlan(n: number): RealFftPlan {
  return cached(`r${n}`, () => {
    if (n >= 4 && n % 2 === 0) {
      const half = n / 2;
      const cos = new Float64Array(half);
      const sin = new Float64Array(half);
      for (let k = 0; k < half; k++) {
        const a = (TWO_PI * k) / n;
        cos[k] = Math.cos(a);
        sin[k] = Math.sin(a);
      }
      const inner = fftPlan(half);
      const scratch = n <= REAL_SCRATCH_MAX && inner.kind === 'smooth' ? [0, 1, 2, 3].map(() => new Float64Array(half)) : null;
      return { n, inner, packed: true, cos, sin, scratch };
    }
    return { n, inner: fftPlan(n), packed: false, cos: null, sin: null, scratch: null };
  });
}

// --- passes ----------------------------------------------------------------------------------------------------

// Stockham DIF pass of radix R over `s` interleaved sequences of length len = R·m: inputs at q + s(p + r m), outputs
// at q + s(R p + k), each output k times the twiddle of (p, k). A call does the butterflies p0 ≤ p < p1, q0 ≤ q < q1
// (the whole pass: 0, m, 0, s; `fftSmoothSl` runs a pass in chunks).

function pass2(m: number, s: number, p0: number, p1: number, q0: number, q1: number, tw: Float64Array, xr: Float64Array, xi: Float64Array, yr: Float64Array, yi: Float64Array): void {
  const ms = m * s;
  for (let p = p0; p < p1; p++) {
    const wr = tw[2 * p];
    const wi = tw[2 * p + 1];
    const ib = s * p;
    const ob = 2 * s * p;
    for (let q = q0; q < q1; q++) {
      const i0 = ib + q;
      const i1 = i0 + ms;
      const ar = xr[i0];
      const ai = xi[i0];
      const br = xr[i1];
      const bi = xi[i1];
      const o0 = ob + q;
      yr[o0] = ar + br;
      yi[o0] = ai + bi;
      const tr = ar - br;
      const ti = ai - bi;
      yr[o0 + s] = tr * wr - ti * wi;
      yi[o0 + s] = tr * wi + ti * wr;
    }
  }
}

function pass4(m: number, s: number, p0: number, p1: number, q0: number, q1: number, tw: Float64Array, xr: Float64Array, xi: Float64Array, yr: Float64Array, yi: Float64Array): void {
  const ms = m * s;
  for (let p = p0; p < p1; p++) {
    const t = 6 * p;
    const w1r = tw[t];
    const w1i = tw[t + 1];
    const w2r = tw[t + 2];
    const w2i = tw[t + 3];
    const w3r = tw[t + 4];
    const w3i = tw[t + 5];
    const ib = s * p;
    const ob = 4 * s * p;
    for (let q = q0; q < q1; q++) {
      const i0 = ib + q;
      const i1 = i0 + ms;
      const i2 = i1 + ms;
      const i3 = i2 + ms;
      const ar = xr[i0];
      const ai = xi[i0];
      const br = xr[i1];
      const bi = xi[i1];
      const cr = xr[i2];
      const ci = xi[i2];
      const dr = xr[i3];
      const di = xi[i3];
      const apcR = ar + cr;
      const apcI = ai + ci;
      const amcR = ar - cr;
      const amcI = ai - ci;
      const bpdR = br + dr;
      const bpdI = bi + di;
      const bmdR = br - dr;
      const bmdI = bi - di;
      const o0 = ob + q;
      const o1 = o0 + s;
      const o2 = o1 + s;
      const o3 = o2 + s;
      yr[o0] = apcR + bpdR;
      yi[o0] = apcI + bpdI;
      let tr = amcR + bmdI;
      let ti = amcI - bmdR;
      yr[o1] = tr * w1r - ti * w1i;
      yi[o1] = tr * w1i + ti * w1r;
      tr = apcR - bpdR;
      ti = apcI - bpdI;
      yr[o2] = tr * w2r - ti * w2i;
      yi[o2] = tr * w2i + ti * w2r;
      tr = amcR - bmdI;
      ti = amcI + bmdR;
      yr[o3] = tr * w3r - ti * w3i;
      yi[o3] = tr * w3i + ti * w3r;
    }
  }
}

const S3 = Math.sqrt(3) / 2;

function pass3(m: number, s: number, p0: number, p1: number, q0: number, q1: number, tw: Float64Array, xr: Float64Array, xi: Float64Array, yr: Float64Array, yi: Float64Array): void {
  const ms = m * s;
  for (let p = p0; p < p1; p++) {
    const t = 4 * p;
    const w1r = tw[t];
    const w1i = tw[t + 1];
    const w2r = tw[t + 2];
    const w2i = tw[t + 3];
    const ib = s * p;
    const ob = 3 * s * p;
    for (let q = q0; q < q1; q++) {
      const i0 = ib + q;
      const i1 = i0 + ms;
      const i2 = i1 + ms;
      const ar = xr[i0];
      const ai = xi[i0];
      const t1r = xr[i1] + xr[i2];
      const t1i = xi[i1] + xi[i2];
      const t2r = S3 * (xr[i1] - xr[i2]);
      const t2i = S3 * (xi[i1] - xi[i2]);
      const cr = ar - 0.5 * t1r;
      const ci = ai - 0.5 * t1i;
      const o0 = ob + q;
      const o1 = o0 + s;
      const o2 = o1 + s;
      yr[o0] = ar + t1r;
      yi[o0] = ai + t1i;
      let tr = cr + t2i;
      let ti = ci - t2r;
      yr[o1] = tr * w1r - ti * w1i;
      yi[o1] = tr * w1i + ti * w1r;
      tr = cr - t2i;
      ti = ci + t2r;
      yr[o2] = tr * w2r - ti * w2i;
      yi[o2] = tr * w2i + ti * w2r;
    }
  }
}

const C51 = Math.cos(TWO_PI / 5);
const C52 = Math.cos((2 * TWO_PI) / 5);
const S51 = Math.sin(TWO_PI / 5);
const S52 = Math.sin((2 * TWO_PI) / 5);

function pass5(m: number, s: number, p0: number, p1: number, q0: number, q1: number, tw: Float64Array, xr: Float64Array, xi: Float64Array, yr: Float64Array, yi: Float64Array): void {
  const ms = m * s;
  for (let p = p0; p < p1; p++) {
    const t = 8 * p;
    const w1r = tw[t];
    const w1i = tw[t + 1];
    const w2r = tw[t + 2];
    const w2i = tw[t + 3];
    const w3r = tw[t + 4];
    const w3i = tw[t + 5];
    const w4r = tw[t + 6];
    const w4i = tw[t + 7];
    const ib = s * p;
    const ob = 5 * s * p;
    for (let q = q0; q < q1; q++) {
      const i0 = ib + q;
      const i1 = i0 + ms;
      const i2 = i1 + ms;
      const i3 = i2 + ms;
      const i4 = i3 + ms;
      const ar = xr[i0];
      const ai = xi[i0];
      const t1r = xr[i1] + xr[i4];
      const t1i = xi[i1] + xi[i4];
      const t2r = xr[i2] + xr[i3];
      const t2i = xi[i2] + xi[i3];
      const t3r = xr[i1] - xr[i4];
      const t3i = xi[i1] - xi[i4];
      const t4r = xr[i2] - xr[i3];
      const t4i = xi[i2] - xi[i3];
      const u1r = ar + C51 * t1r + C52 * t2r;
      const u1i = ai + C51 * t1i + C52 * t2i;
      const u2r = ar + C52 * t1r + C51 * t2r;
      const u2i = ai + C52 * t1i + C51 * t2i;
      const v1r = S51 * t3r + S52 * t4r;
      const v1i = S51 * t3i + S52 * t4i;
      const v2r = S52 * t3r - S51 * t4r;
      const v2i = S52 * t3i - S51 * t4i;
      const o0 = ob + q;
      const o1 = o0 + s;
      const o2 = o1 + s;
      const o3 = o2 + s;
      const o4 = o3 + s;
      yr[o0] = ar + t1r + t2r;
      yi[o0] = ai + t1i + t2i;
      let tr = u1r + v1i;
      let ti = u1i - v1r;
      yr[o1] = tr * w1r - ti * w1i;
      yi[o1] = tr * w1i + ti * w1r;
      tr = u2r + v2i;
      ti = u2i - v2r;
      yr[o2] = tr * w2r - ti * w2i;
      yi[o2] = tr * w2i + ti * w2r;
      tr = u2r - v2i;
      ti = u2i + v2r;
      yr[o3] = tr * w3r - ti * w3i;
      yi[o3] = tr * w3i + ti * w3r;
      tr = u1r - v1i;
      ti = u1i + v1r;
      yr[o4] = tr * w4r - ti * w4i;
      yi[o4] = tr * w4i + ti * w4r;
    }
  }
}

function runPass(
  ps: Pass,
  m: number,
  s: number,
  p0: number,
  p1: number,
  q0: number,
  q1: number,
  xr: Float64Array,
  xi: Float64Array,
  yr: Float64Array,
  yi: Float64Array,
): void {
  if (ps.radix === 4) pass4(m, s, p0, p1, q0, q1, ps.tw, xr, xi, yr, yi);
  else if (ps.radix === 2) pass2(m, s, p0, p1, q0, q1, ps.tw, xr, xi, yr, yi);
  else if (ps.radix === 3) pass3(m, s, p0, p1, q0, q1, ps.tw, xr, xi, yr, yi);
  else pass5(m, s, p0, p1, q0, q1, ps.tw, xr, xi, yr, yi);
}

/**
 * The passes of `plan` over `base` interleaved sequences, ping-ponging between (xr, xi) and (yr, yi). Reports each
 * pass with `points` (0: none). With `toX` the result ends in (xr, xi), else wherever the last pass put it; returns
 * true when that is (yr, yi).
 */
function runSmooth(
  plan: SmoothPlan,
  base: number,
  xr: Float64Array,
  xi: Float64Array,
  yr: Float64Array,
  yi: Float64Array,
  points: number,
  toX: boolean,
): boolean {
  let ar = xr;
  let ai = xi;
  let br = yr;
  let bi = yi;
  let s = base;
  for (const ps of plan.passes) {
    const m = ps.len / ps.radix;
    runPass(ps, m, s, 0, m, 0, s, ar, ai, br, bi);
    s *= ps.radix;
    const tr = ar;
    const ti = ai;
    ar = br;
    ai = bi;
    br = tr;
    bi = ti;
    if (points > 0) stage(points);
  }
  const inY = plan.passes.length % 2 === 1;
  if (inY && toX) {
    xr.set(yr.subarray(0, xr.length));
    xi.set(yi.subarray(0, xi.length));
    return false;
  }
  return inY;
}

/** Scratch of one Bluestein transform of `plan`. */
interface BluesteinScratch {
  aRe: Float64Array;
  aIm: Float64Array;
  wRe: Float64Array;
  wIm: Float64Array;
}

function bluesteinScratch(plan: BluesteinPlan): BluesteinScratch {
  const m = plan.m;
  return { aRe: new Float64Array(m), aIm: new Float64Array(m), wRe: new Float64Array(m), wIm: new Float64Array(m) };
}

/**
 * Bluestein: reads n values from (inRe, inIm) at `inOff + k·inStep`, writes X[k] to (outRe, outIm) at
 * `outOff + k·outStep`. Reports each of its two transforms' passes with `points` (0: none).
 */
function runBluestein(
  plan: BluesteinPlan,
  sc: BluesteinScratch,
  inRe: Float64Array,
  inIm: Float64Array,
  inOff: number,
  inStep: number,
  outRe: Float64Array,
  outIm: Float64Array,
  outOff: number,
  outStep: number,
  points: number,
): void {
  const { n, m, chirpRe, chirpIm, bRe, bIm, inner } = plan;
  const { aRe, aIm, wRe, wIm } = sc;
  for (let k = 0, j = inOff; k < n; k++, j += inStep) {
    const xr = inRe[j];
    const xi = inIm[j];
    const cr = chirpRe[k];
    const ci = chirpIm[k];
    aRe[k] = xr * cr - xi * ci;
    aIm[k] = xr * ci + xi * cr;
  }
  aRe.fill(0, n);
  aIm.fill(0, n);
  let inY = runSmooth(inner, 1, aRe, aIm, wRe, wIm, points, false);
  let pr = inY ? wRe : aRe;
  let pi = inY ? wIm : aIm;
  // Inverse transform as the conjugate of a forward transform of the conjugate; 1/m is in b.
  for (let i = 0; i < m; i++) {
    const xr = pr[i];
    const xi = pi[i];
    const br = bRe[i];
    const bi = bIm[i];
    pr[i] = xr * br - xi * bi;
    pi[i] = -(xr * bi + xi * br);
  }
  inY = inY
    ? !runSmooth(inner, 1, wRe, wIm, aRe, aIm, points, false)
    : runSmooth(inner, 1, aRe, aIm, wRe, wIm, points, false);
  pr = inY ? wRe : aRe;
  pi = inY ? wIm : aIm;
  for (let k = 0, j = outOff; k < n; k++, j += outStep) {
    const yr = pr[k];
    const yi = -pi[k];
    const cr = chirpRe[k];
    const ci = chirpIm[k];
    outRe[j] = yr * cr - yi * ci;
    outIm[j] = yr * ci + yi * cr;
  }
}

/** Split plan in place on (re, im) with work buffers (wr, wi); `realIn`: only the rows up to S/2, the rest mirrored. */
function runSplit(plan: SplitPlan, re: Float64Array, im: Float64Array, wr: Float64Array, wi: Float64Array, realIn: boolean, points: number): void {
  const { n, s, r, cols, rows, rootCos, rootSin } = plan;
  // Columns: S-point transforms of the R interleaved sequences x[R t1 + t2] → Z[k1 R + t2].
  const zInW = runSmooth(cols, r, re, im, wr, wi, points, false);
  const zr = zInW ? wr : re;
  const zi = zInW ? wi : im;
  const or = zInW ? re : wr;
  const oi = zInW ? im : wi;
  const lastRow = realIn ? Math.floor(s / 2) : s - 1;
  const half = n / 2;
  const sc = bluesteinScratch(rows);
  // Progress: the rows count as 2 × the inner passes, spread over the rows.
  const rowStages = points > 0 ? 2 * rows.inner.passes.length : 0;
  let reported = 0;
  for (let k1 = 0; k1 <= lastRow; k1++) {
    const off = k1 * r;
    // Twiddle e^(−j 2π t2 k1 / n).
    if (k1 > 0) {
      let j = 0;
      for (let t2 = 1; t2 < r; t2++) {
        j += k1;
        if (j >= n) j -= n;
        let c: number;
        let sn: number;
        if (j <= half) {
          c = rootCos[j];
          sn = -rootSin[j];
        } else {
          c = rootCos[n - j];
          sn = rootSin[n - j];
        }
        const xr = zr[off + t2];
        const xi = zi[off + t2];
        zr[off + t2] = xr * c - xi * sn;
        zi[off + t2] = xr * sn + xi * c;
      }
    }
    // Row: R-point transform → X[k1 + S k2].
    runBluestein(rows, sc, zr, zi, off, 1, or, oi, k1, s, 0);
    if (rowStages > 0) {
      const due = Math.floor(((k1 + 1) * rowStages) / (lastRow + 1));
      for (; reported < due; reported++) stage(points);
    }
  }
  if (realIn) {
    // X[k1 + S k2] = conj X[n − k1 − S k2] = conj X[(S − k1) + S (R − 1 − k2)] for the rows above S/2.
    for (let k1 = lastRow + 1; k1 < s; k1++) {
      for (let k2 = 0; k2 < r; k2++) {
        const k = k1 + s * k2;
        const src = n - k;
        or[k] = or[src];
        oi[k] = -oi[src];
      }
    }
  }
  if (zInW) return; // the output is (re, im)
  re.set(wr);
  im.set(wi);
}

/** In place on (re, im); `realIn` lets a split plan skip the rows the mirror image gives. */
function transform(plan: FftPlan, re: Float64Array, im: Float64Array, realIn: boolean, work?: Float64Array[] | null): void {
  const n = plan.n;
  if (n <= 1) return;
  if (plan.kind === 'smooth') {
    runSmooth(plan, 1, re, im, work ? work[2] : new Float64Array(n), work ? work[3] : new Float64Array(n), n, true);
  } else if (plan.kind === 'bluestein') {
    runBluestein(plan, bluesteinScratch(plan), re, im, 0, 1, re, im, 0, 1, plan.m);
  } else {
    runSplit(plan, re, im, new Float64Array(n), new Float64Array(n), realIn, n);
  }
}

/**
 * In-place complex FFT of (re, im) with `plan` (lengths equal to plan.n): forward, or inverse with 1/N
 * (Σ X e^(+j2πkn/N) / N).
 */
export function fftInPlace(plan: FftPlan, re: Float64Array, im: Float64Array, inverse = false): void {
  if (re.length !== plan.n || im.length !== plan.n) throw new Error(`FFT plan of ${plan.n} given ${re.length}`);
  if (!inverse) {
    transform(plan, re, im, false);
    return;
  }
  const n = plan.n;
  for (let i = 0; i < n; i++) im[i] = -im[i];
  transform(plan, re, im, false);
  const inv = 1 / n;
  for (let i = 0; i < n; i++) {
    re[i] *= inv;
    im[i] = -im[i] * inv;
  }
}

/** Complex FFT of any positive length into new arrays (forward, or inverse with 1/N). */
export function fftComplex(inRe: Float64Array, inIm: Float64Array, inverse = false): { re: Float64Array; im: Float64Array } {
  const n = inRe.length;
  const re = new Float64Array(inRe);
  const im = new Float64Array(n);
  im.set(inIm.subarray(0, n));
  if (n > 0) fftInPlace(fftPlan(n), re, im, inverse);
  return { re, im };
}

/**
 * Real FFT with `plan`: bins 0..floor(N/2) of x (length plan.n) into `out` (new arrays when not given, of
 * floor(N/2) + 1 values).
 */
export function realFft(
  plan: RealFftPlan,
  x: ArrayLike<number>,
  out?: { re: Float64Array; im: Float64Array },
): { re: Float64Array; im: Float64Array } {
  const n = plan.n;
  const bins = Math.floor(n / 2) + 1;
  const outRe = out?.re ?? new Float64Array(bins);
  const outIm = out?.im ?? new Float64Array(bins);
  if (n === 1) {
    outRe[0] = x[0];
    outIm[0] = 0;
    return { re: outRe, im: outIm };
  }
  if (!plan.packed) {
    const re = new Float64Array(n);
    for (let i = 0; i < n; i++) re[i] = x[i];
    const im = new Float64Array(n);
    transform(plan.inner, re, im, true);
    outRe.set(re.subarray(0, bins));
    outIm.set(im.subarray(0, bins));
    return { re: outRe, im: outIm };
  }
  const half = n / 2;
  const sc = plan.scratch;
  const zRe = sc ? sc[0] : new Float64Array(half);
  const zIm = sc ? sc[1] : new Float64Array(half);
  for (let k = 0; k < half; k++) {
    zRe[k] = x[2 * k];
    zIm[k] = x[2 * k + 1];
  }
  transform(plan.inner, zRe, zIm, false, sc);
  const cos = plan.cos as Float64Array;
  const sin = plan.sin as Float64Array;
  outRe[0] = zRe[0] + zIm[0];
  outIm[0] = 0;
  outRe[half] = zRe[0] - zIm[0];
  outIm[half] = 0;
  for (let k = 1; k < half; k++) {
    const mk = half - k;
    const zr = zRe[k];
    const zi = zIm[k];
    const zmr = zRe[mk];
    const zmi = zIm[mk];
    const evenRe = 0.5 * (zr + zmr);
    const evenIm = 0.5 * (zi - zmi);
    const oddRe = 0.5 * (zi + zmi);
    const oddIm = -0.5 * (zr - zmr);
    const wr = cos[k];
    const wi = -sin[k];
    outRe[k] = evenRe + (wr * oddRe - wi * oddIm);
    outIm[k] = evenIm + (wr * oddIm + wi * oddRe);
  }
  return { re: outRe, im: outIm };
}

/** Real-input FFT of any length: bins 0..floor(N/2) in new arrays. */
export function fftReal(input: ArrayLike<number>): { re: Float64Array; im: Float64Array } {
  const n = input.length;
  if (n === 0) return { re: new Float64Array(0), im: new Float64Array(0) };
  return realFft(realFftPlan(n), input);
}

// --- resumable transforms (the plotter's data worker: one chunk per step) --------------------------------------

/** A resumable computation: yields between chunks of work, the result at the end. */
export type Resumable<T> = Generator<void, T, void>;

/**
 * The complex FFT of (re, im) in place for a smooth length n = 2^a 3^b 5^c, resumable: forward, or inverse with 1/N,
 * the same numbers as `fftInPlace` bit for bit whatever `work`. It yields after about `work` points of work (butterfly
 * points of a pass, copied or scaled values; a twiddle made when the plan is not kept counts two, its cos and sin),
 * calling `tick` before every yield; `fftSmoothSlSteps` counts the yields.
 */
export function* fftSmoothSl(re: Float64Array, im: Float64Array, inverse: boolean, work: number, tick?: () => void): Resumable<void> {
  const n = re.length;
  if (im.length !== n) throw new Error(`FFT of ${n} real and ${im.length} imaginary values`);
  if (n <= 1) return;
  if (!isSmooth(n)) throw new Error(`fftSmoothSl needs a 2^a 3^b 5^c length, got ${n}`);
  const w = Math.max(1, Math.floor(work));
  const key = `s${n}`;
  let plan: SmoothPlan;
  if (plans.has(key)) plan = getSmooth(n);
  else {
    const g = smoothTablesSl(n, Math.max(1, w >>> 1));
    let r: IteratorResult<void, SmoothPlan>;
    while (!(r = g.next()).done) {
      tick?.();
      yield;
    }
    const made = r.value;
    plan = cached(key, () => made);
  }
  const yr = new Float64Array(n);
  const yi = new Float64Array(n);
  tick?.();
  yield;
  if (inverse) {
    for (let a = 0; a < n; a += w) {
      const e = Math.min(n, a + w);
      for (let i = a; i < e; i++) im[i] = -im[i];
      tick?.();
      yield;
    }
  }
  let ar: Float64Array = re;
  let ai: Float64Array = im;
  let br: Float64Array = yr;
  let bi: Float64Array = yi;
  let s = 1;
  for (const ps of plan.passes) {
    const m = ps.len / ps.radix;
    const b = Math.max(1, Math.floor(w / ps.radix));
    if (s >= b) {
      for (let p = 0; p < m; p++) {
        for (let q = 0; q < s; q += b) {
          runPass(ps, m, s, p, p + 1, q, Math.min(s, q + b), ar, ai, br, bi);
          tick?.();
          yield;
        }
      }
    } else {
      const pc = Math.floor(b / s);
      for (let p = 0; p < m; p += pc) {
        runPass(ps, m, s, p, Math.min(m, p + pc), 0, s, ar, ai, br, bi);
        tick?.();
        yield;
      }
    }
    stage(n);
    s *= ps.radix;
    const tr = ar;
    const ti = ai;
    ar = br;
    ai = bi;
    br = tr;
    bi = ti;
  }
  // The result is in (ar, ai): copied back to (re, im) when the passes are odd, with the inverse's conjugate and 1/N.
  if (ar === re && !inverse) return;
  const inv = 1 / n;
  for (let a = 0; a < n; a += w) {
    const e = Math.min(n, a + w);
    if (!inverse) {
      re.set(ar.subarray(a, e), a);
      im.set(ai.subarray(a, e), a);
    } else {
      for (let i = a; i < e; i++) {
        re[i] = ar[i] * inv;
        im[i] = -ai[i] * inv;
      }
    }
    if (e < n) {
      tick?.();
      yield;
    }
  }
}

/** The yields of `fftSmoothSl(n, inverse, work)` (for progress; the plan's when it is not kept). */
export function fftSmoothSlSteps(n: number, work: number, inverse = false): number {
  if (n <= 1 || !isSmooth(n)) return 0;
  const w = Math.max(1, Math.floor(work));
  const rs = radices(n) as (2 | 3 | 4 | 5)[];
  let steps = 1 + (inverse ? Math.ceil(n / w) : 0);
  let tables = 0;
  let len = n;
  let s = 1;
  for (const radix of rs) {
    const m = len / radix;
    tables += (radix - 1) * m;
    const b = Math.max(1, Math.floor(w / radix));
    steps += s >= b ? m * Math.ceil(s / b) : Math.ceil(m / Math.floor(b / s));
    s *= radix;
    len = m;
  }
  if (!plans.has(`s${n}`)) steps += Math.floor(tables / Math.max(1, w >>> 1));
  if (rs.length % 2 === 1 || inverse) steps += Math.ceil(n / w) - 1;
  return steps;
}

// --- shapes (for progress) -------------------------------------------------------------------------------------

function passCount(n: number): number {
  return radices(n)?.length ?? 0;
}

/** The passes a complex FFT of n reports and the points it reports them with. */
export function fftShape(n: number): { stages: number; points: number } {
  if (!(n >= 2)) return { stages: 0, points: 0 };
  if (isSmooth(n)) return { stages: passCount(n), points: n };
  const s = smoothPart(n);
  if (s > 1) return { stages: passCount(s) + 2 * passCount(nextSmooth(2 * (n / s) - 1)), points: n };
  const m = nextSmooth(2 * n - 1);
  return { stages: 2 * passCount(m), points: m };
}

/** The passes `fftReal` of n samples reports (packed into n/2 complex points when even from 4) and their points. */
export function realFftShape(n: number): { stages: number; points: number } {
  if (!(n >= 2)) return { stages: 0, points: 0 };
  return fftShape(n >= 4 && n % 2 === 0 ? n / 2 : n);
}

// --- chirp-z ---------------------------------------------------------------------------------------------------

function cztLength(n: number, points: number): { m: number; l: number } {
  const m = Math.max(2, Math.min(CZT_POINTS.max, Math.floor(points)));
  return { m, l: nextSmooth(n + m - 1) };
}

/** The passes `czt` of n samples and `points` points reports: three transforms of one smooth length. */
export function cztShape(n: number, points: number): { stages: number; points: number } {
  const { l } = cztLength(n, points);
  return { stages: 3 * passCount(l), points: l };
}

/**
 * Chirp-z transform (zoom FFT): the DTFT of `samples` at `points` (2..CZT_POINTS.max) evenly spaced frequencies from f1 to f2
 * (Hz, sample rate fs), by one convolution on a smooth length ≥ N + points − 1.
 */
export function czt(
  samples: ArrayLike<number>,
  fs: number,
  f1: number,
  f2: number,
  points: number,
): { freqs: Float64Array; re: Float64Array; im: Float64Array } {
  const n = samples.length;
  const { m, l } = cztLength(n, points);
  const freqs = new Float64Array(m);
  const outRe = new Float64Array(m);
  const outIm = new Float64Array(m);
  if (n === 0 || fs <= 0 || f2 <= f1) return { freqs, re: outRe, im: outIm };

  const df = (f2 - f1) / (m - 1);
  for (let k = 0; k < m; k++) freqs[k] = f1 + k * df;
  const theta0 = (TWO_PI * f1) / fs;
  const dTheta = (TWO_PI * df) / fs;

  const yRe = new Float64Array(l);
  const yIm = new Float64Array(l);
  for (let i = 0; i < n; i++) {
    const phi = -(theta0 * i + 0.5 * dTheta * i * i);
    yRe[i] = samples[i] * Math.cos(phi);
    yIm[i] = samples[i] * Math.sin(phi);
  }
  const vRe = new Float64Array(l);
  const vIm = new Float64Array(l);
  for (let k = 0; k < m; k++) {
    const phi = 0.5 * dTheta * k * k;
    vRe[k] = Math.cos(phi);
    vIm[k] = Math.sin(phi);
  }
  for (let k = 1; k < n; k++) {
    const phi = 0.5 * dTheta * k * k;
    vRe[l - k] = Math.cos(phi);
    vIm[l - k] = Math.sin(phi);
  }

  const plan = fftPlan(l);
  fftInPlace(plan, yRe, yIm);
  fftInPlace(plan, vRe, vIm);
  for (let i = 0; i < l; i++) {
    const yr = yRe[i];
    const yi = yIm[i];
    const vr = vRe[i];
    const vi = vIm[i];
    yRe[i] = yr * vr - yi * vi;
    yIm[i] = yr * vi + yi * vr;
  }
  fftInPlace(plan, yRe, yIm, true);

  for (let k = 0; k < m; k++) {
    const phi = -0.5 * dTheta * k * k;
    const c = Math.cos(phi);
    const s = Math.sin(phi);
    const gr = yRe[k];
    const gi = yIm[k];
    outRe[k] = gr * c - gi * s;
    outIm[k] = gr * s + gi * c;
  }
  return { freqs, re: outRe, im: outIm };
}
