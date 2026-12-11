// Tone arithmetic shared by the FFT tool and the plotter (D4, E44): folding, the Kaiser β a sidelobe level needs, and
// the IEEE 1057 sine fits (D10, docs/fft/notes-A2a.md §5). Framework-free, plain arrays.

import { besselI0 } from './windows';

/** Greatest common divisor of two integers (rounded first). */
export function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

/** Folds a frequency f into [0, fs/2] and returns its Nyquist zone (1-based). */
export function foldFrequency(f: number, fs: number): { folded: number; zone: number } {
  if (fs <= 0) return { folded: 0, zone: 1 };
  const af = Math.abs(f);
  const nyq = fs / 2;
  const zone = Math.floor(af / nyq) + 1;
  const rem = af % fs;
  const folded = rem <= nyq ? rem : fs - rem;
  return { folded, zone };
}

// --- Kaiser β for a sidelobe level (D8) ---------------------------------------------------------------------------

/** Largest Kaiser β the tool uses (lib/dsp/limits.ts KAISER_BETA.max). */
const BETA_MAX = 30;

/**
 * Kaiser and Schafer (1980): the β whose highest sidelobe is `sidelobeDb` dB under the main lobe: 0 under 13.26 dB,
 * 0.76609 (A − 13.26)^0.4 + 0.09834 (A − 13.26) to 60 dB, 0.12438 (A + 6.3) above; clamped to [0, 30].
 */
export function kaiserBetaForSidelobe(sidelobeDb: number): number {
  const a = sidelobeDb;
  let beta: number;
  if (!(a > 13.26)) beta = 0;
  else if (a <= 60) beta = 0.76609 * Math.pow(a - 13.26, 0.4) + 0.09834 * (a - 13.26);
  else beta = 0.12438 * (a + 6.3);
  return Math.max(0, Math.min(BETA_MAX, beta));
}

/** ENBW in bins of a Kaiser window of parameter β (on 2048 points: within 1e-3 of any length the tool uses). */
export function kaiserEnbw(beta: number): number {
  const m = 2048;
  const i0b = besselI0(beta);
  let s1 = 0;
  let s2 = 0;
  for (let i = 0; i < m; i++) {
    const r = (2 * i) / m - 1;
    const v = besselI0(beta * Math.sqrt(Math.max(0, 1 - r * r))) / i0b;
    s1 += v;
    s2 += v * v;
  }
  return (m * s2) / (s1 * s1);
}

// --- IEEE 1057 sine fits (D10) ------------------------------------------------------------------------------------

/** A fitted sine x[n] ≈ a·cos(2π·cycles·n/N) + b·sin(2π·cycles·n/N) + offset (time origin at the first sample). */
export interface SineFit {
  /** Cycles in the record: f0·N/fs. */
  cycles: number;
  a: number;
  b: number;
  offset: number;
  /** Peak amplitude √(a² + b²). */
  amplitude: number;
  /** Mean square of the residual x − fit. */
  residualMs: number;
  /** 10·log10((A²/2) / residual mean square). */
  sinadDb: number;
  /** Gauss–Newton iterations taken (0 for the 3-parameter fit). */
  iterations: number;
  converged: boolean;
  /** Samples fitted. */
  samples: number;
}

/** Samples per block: the angle recurrence is re-seeded and the block's sums added to the totals (two-level sums). */
const BLOCK = 1024;
/** Most Gauss–Newton iterations of the 4-parameter fit; it stops when |Δω| < STOP·ω. */
export const SINE_FIT_MAX_ITER = 8;
const STOP = 1e-13;

/**
 * One pass over x with the model a·cos ωt + b·sin ωt + c, t = (n − (N − 1)/2)/N, ω in radians per record: the normal
 * equations of the residual r = x − model in the columns cos, sin, 1 and (when `four`) t·(−a sin + b cos), into
 * out = [JᵀJ upper triangle (10, row by row), Jᵀr (4), Σr²].
 */
function fitPass(x: ArrayLike<number>, len: number, omega: number, a: number, b: number, c: number, four: boolean, out: Float64Array): void {
  out.fill(0);
  const tc = (len - 1) / 2;
  const inv = 1 / len;
  const dphi = omega * inv;
  const cd = Math.cos(dphi);
  const sd = Math.sin(dphi);
  for (let b0 = 0; b0 < len; b0 += BLOCK) {
    const end = Math.min(len, b0 + BLOCK);
    const ang = omega * ((b0 - tc) * inv);
    let cs = Math.cos(ang);
    let sn = Math.sin(ang);
    let scc = 0, scs = 0, sc1 = 0, scg = 0, sss = 0, ss1 = 0, ssg = 0, s1g = 0, sgg = 0;
    let rc = 0, rs = 0, r1 = 0, rg = 0, rr = 0;
    if (four) {
      for (let i = b0; i < end; i++) {
        const r = x[i] - (a * cs + b * sn + c);
        const g = (i - tc) * inv * (b * cs - a * sn);
        scc += cs * cs;
        scs += cs * sn;
        sc1 += cs;
        sss += sn * sn;
        ss1 += sn;
        scg += cs * g;
        ssg += sn * g;
        s1g += g;
        sgg += g * g;
        rc += cs * r;
        rs += sn * r;
        r1 += r;
        rg += g * r;
        rr += r * r;
        const nc = cs * cd - sn * sd;
        sn = sn * cd + cs * sd;
        cs = nc;
      }
    } else {
      for (let i = b0; i < end; i++) {
        const r = x[i] - (a * cs + b * sn + c);
        scc += cs * cs;
        scs += cs * sn;
        sc1 += cs;
        sss += sn * sn;
        ss1 += sn;
        rc += cs * r;
        rs += sn * r;
        r1 += r;
        rr += r * r;
        const nc = cs * cd - sn * sd;
        sn = sn * cd + cs * sd;
        cs = nc;
      }
    }
    out[0] += scc;
    out[1] += scs;
    out[2] += sc1;
    out[3] += scg;
    out[4] += sss;
    out[5] += ss1;
    out[6] += ssg;
    out[7] += end - b0;
    out[8] += s1g;
    out[9] += sgg;
    out[10] += rc;
    out[11] += rs;
    out[12] += r1;
    out[13] += rg;
    out[14] += rr;
  }
}

const IDX = [
  [0, 1, 2, 3],
  [1, 4, 5, 6],
  [2, 5, 7, 8],
  [3, 6, 8, 9],
];

/** Solves the symmetric system of `size` (3 or 4) from fitPass's sums by Gaussian elimination with partial pivoting. */
function solveNormal(s: Float64Array, size: number): number[] | null {
  const m: number[][] = [];
  for (let i = 0; i < size; i++) {
    const row: number[] = [];
    for (let j = 0; j < size; j++) row.push(s[IDX[i][j]]);
    row.push(s[10 + i]);
    m.push(row);
  }
  for (let col = 0; col < size; col++) {
    let piv = col;
    for (let r = col + 1; r < size; r++) if (Math.abs(m[r][col]) > Math.abs(m[piv][col])) piv = r;
    if (!(Math.abs(m[piv][col]) > 0)) return null;
    [m[col], m[piv]] = [m[piv], m[col]];
    for (let r = col + 1; r < size; r++) {
      const f = m[r][col] / m[col][col];
      for (let j = col; j <= size; j++) m[r][j] -= f * m[col][j];
    }
  }
  const out = new Array<number>(size).fill(0);
  for (let i = size - 1; i >= 0; i--) {
    let v = m[i][size];
    for (let j = i + 1; j < size; j++) v -= m[i][j] * out[j];
    out[i] = v / m[i][i];
  }
  return out.every(Number.isFinite) ? out : null;
}

/** The fit with (a, b) of the centred time t moved to the time origin n = 0. */
function result(len: number, omega: number, a: number, b: number, c: number, rss: number, iterations: number, converged: boolean): SineFit {
  const th = (-omega * ((len - 1) / 2)) / len;
  const co = Math.cos(th);
  const si = Math.sin(th);
  const amp = Math.hypot(a, b);
  const ms = Math.max(rss / len, ((amp * amp) / 2) * 1e-40, 1e-300);
  return {
    cycles: omega / (2 * Math.PI),
    a: a * co + b * si,
    b: b * co - a * si,
    offset: c,
    amplitude: amp,
    residualMs: Math.max(0, rss / len),
    sinadDb: 10 * Math.log10((amp * amp) / 2 / ms),
    iterations,
    converged,
    samples: len,
  };
}

/** The 3-parameter solve at ω in centred time: [a, b, c] and the residual Σx² − pᵀJᵀx. */
function solve3(x: ArrayLike<number>, len: number, omega: number, s: Float64Array): { p: number[]; rss: number } | null {
  fitPass(x, len, omega, 0, 0, 0, false, s);
  const p = solveNormal(s, 3);
  if (!p) return null;
  return { p, rss: Math.max(0, s[14] - (p[0] * s[10] + p[1] * s[11] + p[2] * s[12])) };
}

/** IEEE 1057 3-parameter fit at a known frequency (`cycles` in the record of x.length samples). */
export function sineFit3(x: ArrayLike<number>, cycles: number): SineFit | null {
  const len = x.length;
  if (len < 4) return null;
  const omega = 2 * Math.PI * cycles;
  const r = solve3(x, len, omega, new Float64Array(15));
  return r ? result(len, omega, r.p[0], r.p[1], r.p[2], r.rss, 0, true) : null;
}

/**
 * IEEE 1057 4-parameter fit (D10) by Gauss–Newton from `cycles0` (fitToneBin's estimate): a 3-parameter solve at the
 * start, then steps on the normal equations in cos, sin, 1 and t·(−a sin + b cos), t centred, sums over blocks of 1024
 * samples (two-level), cos and sin by an angle recurrence re-seeded every block; it stops when |Δω| < 1e−13·ω. The
 * last step, with Δω under that, is the 3-parameter solve at the final ω to rounding, and its residual is the pass's
 * Σr² less Δᵀ·Jᵀr. Returns `converged: false` with the start's 3-parameter fit when the step grows, the residual
 * rises or 8 iterations pass.
 */
export function sineFit4(x: ArrayLike<number>, cycles0: number): SineFit | null {
  const len = x.length;
  if (len < 8 || !(cycles0 > 0)) return null;
  const s = new Float64Array(15);
  const omega0 = 2 * Math.PI * cycles0;
  const start = solve3(x, len, omega0, s);
  if (!start) return null;
  const fallback = (): SineFit => result(len, omega0, start.p[0], start.p[1], start.p[2], start.rss, 0, false);
  let [a, b, c] = start.p;
  let omega = omega0;
  let prevRss = Infinity;
  let prevStep = Infinity;
  for (let it = 1; it <= SINE_FIT_MAX_ITER; it++) {
    fitPass(x, len, omega, a, b, c, true, s);
    const rss = s[14];
    if (rss > prevRss * (1 + 1e-9) + 1e-300) return fallback();
    const d = solveNormal(s, 4);
    if (!d) return fallback();
    const step = Math.abs(d[3]);
    if (it > 1 && step > prevStep && step >= STOP * Math.abs(omega)) return fallback();
    a += d[0];
    b += d[1];
    c += d[2];
    omega += d[3];
    if (step < STOP * Math.abs(omega)) {
      const after = rss - (d[0] * s[10] + d[1] * s[11] + d[2] * s[12] + d[3] * s[13]);
      return result(len, omega, a, b, c, Math.max(0, after), it, true);
    }
    prevRss = rss;
    prevStep = step;
  }
  return fallback();
}
