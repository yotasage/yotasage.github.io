/**
 * Step K21 (BL403): a stepped test's transition levels as the ½ crossing itself, fitted where the share of readings at or
 * above the code goes through ½. The balance point of stepLevels.ts is the mean of the transition's spread and equals
 * the ½ crossing only when the noise is symmetric; with skewed noise the two differ by its mean less its median.
 *
 * Per code: the window is centred between the two steps where the shares pass ½ (by rank, so shares out of order do not
 * move it) and reaches `REACH` times half the width of the steps with shares from `LOW` to 1 − `LOW`, the median of
 * that width over the code and its neighbours. The shares in it are fitted by a logistic curve with a quadratic exponent
 * (binomial maximum likelihood; a linear exponent with fewer than `CURVED` steps), whose ½ crossing is T. With fewer
 * than three steps T is the straight line between the two steps about ½. With fewer than `CURVED` steps the shape cannot
 * be seen, so the step's dx²/12 is added to the variance and the code counts as unresolved.
 *
 * T is linear in the shares to first order, T ≈ T₀ + Σ W·δp, and the weights W go out with it for the uncertainty and
 * the covariances of neighbouring levels (levelCov.ts).
 *
 * K30 (BL813): u is that of the fit in the window it got. The window's centre and width come from the same readings, which
 * u does not know: over 200 seeds of 31 levels, 10 to 200 readings a step, T ± 1.96 u holds the truth in 89 to 94 %, not
 * 95 (mean z² 1.08 to 1.57). No correction tried holds for every noise and count (scripts/harness/inl/study-k30-half.mjs,
 * docs/inl-dnl/notes-K30.md), so none is made.
 */

import { MIN_INSIDE, shareAtLeast, type StepGroup } from './stepLevels';

const LOW = 0.16;
const CUTS = [LOW, 0.5, 1 - LOW];
/** Measured over 31-level ADCs at 0.1 LSB steps (docs/inl-dnl/notes-K21.md): 1.25 and 1.6 left outliers and 5 u² with
 *  narrow skewed noise, 2 gives a mean z² of 1.0 to 1.5 for normal and skewed noise. The window's half width in that of the steps from LOW to 1 − LOW (about one standard deviation of the noise). */
const REACH = 2;
/** Fewest steps in the window for a curved exponent. */
const CURVED = 6;
/** Slope the fit starts from: a logistic curve of the window's noise. */
const START = 1.7 * REACH;
/** Neighbours each side whose windows' median a code takes. */
const NEAR = 5;

export interface WeightedLevels {
  t: Float64Array;
  u: Float64Array;
  unresolved: number;
  /** The steps by input, and dT[k]/dshare per step for k = lo + 1 … hi (index k − lo − 1). */
  gs: StepGroup[];
  weights: Float64Array[];
}

/** One fit's ½ crossing, its variance and the coefficients of its derivative by each share. */
interface Crossing {
  z0: number;
  v: number;
  c0: number;
  c1: number;
  c2: number;
}

/** The ½ crossing of `count` shares p at z (n readings each) by a logistic curve whose exponent is a polynomial of z of
 *  degree 1 or 2 (maximum likelihood by iterated weighted least squares); null when it does not settle or has no
 *  rising crossing within ± 1. Its derivative by share i is −n[i]·(c0 + c1·z + c2·z²). No allocation per round: a 16-bit
 *  log has 65 535 of these, twice more for a hysteresis. */
function crossing(z: Float64Array, p: Float64Array, n: Float64Array, count: number, deg: 1 | 2): Crossing | null {
  let a0 = 0;
  let a1 = START;
  let a2 = 0;
  for (let round = 0; round < 40; round++) {
    let [s0, s1, s2, s3, s4, r0, r1, r2] = [0, 0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < count; i++) {
      const x = z[i];
      const eta = a0 + x * (a1 + x * a2);
      const q = 1 / (1 + Math.exp(-eta));
      const w = Math.max(1e-12, q * (1 - q)) * n[i];
      const y = w * eta + (p[i] - q) * n[i];
      const wx = w * x;
      const wxx = wx * x;
      s0 += w;
      s1 += wx;
      s2 += wxx;
      s3 += wxx * x;
      s4 += wxx * x * x;
      r0 += y;
      r1 += y * x;
      r2 += y * x * x;
    }
    // N⁻¹ of the normal equations, symmetric.
    let i00: number;
    let i01: number;
    let i11: number;
    let [i02, i12, i22] = [0, 0, 0];
    if (deg === 1) {
      const d = s0 * s2 - s1 * s1;
      if (!(d > 1e-12 * s0 * s2)) return null;
      i00 = s2 / d;
      i01 = -s1 / d;
      i11 = s0 / d;
    } else {
      const c00 = s2 * s4 - s3 * s3;
      const c01 = s2 * s3 - s1 * s4;
      const c02 = s1 * s3 - s2 * s2;
      const d = s0 * c00 + s1 * c01 + s2 * c02;
      if (!(d > 1e-12 * s0 * s2 * s4)) return null;
      i00 = c00 / d;
      i01 = c01 / d;
      i02 = c02 / d;
      i11 = (s0 * s4 - s2 * s2) / d;
      i12 = (s1 * s2 - s0 * s3) / d;
      i22 = (s0 * s2 - s1 * s1) / d;
    }
    const b0 = i00 * r0 + i01 * r1 + i02 * r2;
    const b1 = i01 * r0 + i11 * r1 + i12 * r2;
    const b2 = i02 * r0 + i12 * r1 + i22 * r2;
    const moved = Math.max(Math.abs(b0 - a0), Math.abs(b1 - a1), Math.abs(b2 - a2));
    a0 = b0;
    a1 = b1;
    a2 = b2;
    if (!(moved < 1e3)) return null;
    if (moved > 1e-11 * Math.max(1, Math.abs(a0), Math.abs(a1), Math.abs(a2))) continue;
    const disc = a1 * a1 - 4 * a2 * a0;
    if (!(a1 > 0) || !(disc >= 0)) return null;
    const z0 = (-2 * a0) / (a1 + Math.sqrt(disc));
    const slope = a1 + 2 * a2 * z0;
    if (!(Math.abs(z0) <= 1) || !(slope > 0)) return null;
    const zz = z0 * z0;
    const l0 = i00 + i01 * z0 + i02 * zz;
    const l1 = i01 + i11 * z0 + i12 * zz;
    const l2 = i02 + i12 * z0 + i22 * zz;
    return { z0, v: (l0 + l1 * z0 + l2 * zz) / (slope * slope), c0: l0 / slope, c1: l1 / slope, c2: l2 / slope };
  }
  return null;
}

/** The ½ crossings (index 1 … m − 1) of steps of a held input whose codes rise with it. */
export function halfLevels(groups: readonly StepGroup[], m: number): WeightedLevels {
  const gs = groups.slice().sort((a, b) => a.x - b.x);
  const G = gs.length;
  const dxs = Float64Array.from({ length: Math.max(0, G - 1) }, (_, j) => gs[j + 1].x - gs[j].x).sort();
  const dxMed = dxs.length ? dxs[(dxs.length - 1) >> 1] : 0;
  // Steps with a share below LOW, ½ and 1 − LOW per code (those wholly below it by their highest code).
  const below = CUTS.map(() => new Int32Array(m + 1));
  const inside = new Int32Array(m);
  for (const g of gs) {
    for (const b of below) b[Math.min(m, g.hi + 1)]++;
    for (let k = g.lo + 1; k <= g.hi; k++) {
      const p = shareAtLeast(g, k);
      inside[k]++;
      // Counted at k alone: added here, taken back at k + 1 (the running sum below).
      for (let i = 0; i < 3; i++) if (p < CUTS[i]) {
        below[i][k]++;
        below[i][k + 1]--;
      }
    }
  }
  for (const b of below) for (let k = 1; k <= m; k++) b[k] += b[k - 1];
  const t = new Float64Array(m).fill(NaN);
  const u = new Float64Array(m).fill(NaN);
  const weights = gs.map((g) => new Float64Array(g.hi - g.lo));
  let unresolved = 0;
  // The window's half width: the median over the code and its neighbours, as one code's own is as noisy as its shares.
  const own = new Float64Array(m).fill(NaN);
  for (let k = 1; k < m; k++) if (below[1][k] > 0 && below[1][k] < G) own[k] = (gs[Math.min(G - 1, below[2][k] - 1)].x - gs[below[0][k]].x) / 2;
  const width = (k: number): number => {
    const near = Array.from(own.subarray(Math.max(1, k - NEAR), k + NEAR + 1)).filter((v) => v === v).sort((a, b) => a - b);
    return near[near.length >> 1];
  };
  let [z, p, n] = [new Float64Array(64), new Float64Array(64), new Float64Array(64)];
  for (let k = 1; k < m; k++) {
    const c = below[1][k];
    if (c <= 0 || c >= G) continue;
    const xc = (gs[c - 1].x + gs[c].x) / 2;
    const h = REACH * width(k);
    let from = c;
    let to = c;
    while (from > 0 && xc - gs[from - 1].x <= h * (1 + 1e-9)) from--;
    while (to < G && gs[to].x - xc <= h * (1 + 1e-9)) to++;
    const count = to - from;
    if (count > z.length) [z, p, n] = [new Float64Array(2 * count), new Float64Array(2 * count), new Float64Array(2 * count)];
    for (let i = 0; i < count; i++) {
      const g = gs[from + i];
      z[i] = (g.x - xc) / h;
      p[i] = shareAtLeast(g, k);
      n[i] = g.n;
    }
    let v = 0;
    const put = (j: number, w: number) => {
      const g = gs[j];
      const q = shareAtLeast(g, k);
      if (k > g.lo && k <= g.hi) weights[j][k - g.lo - 1] = w;
      v += (w * w * q * (1 - q)) / g.n;
    };
    const curved = count >= CURVED ? crossing(z, p, n, count, 2) : null;
    const fit = curved ?? (count >= 3 ? crossing(z, p, n, count, 1) : null);
    if (fit) {
      t[k] = xc + h * fit.z0;
      for (let i = 0; i < count; i++) put(from + i, -h * n[i] * (fit.c0 + z[i] * (fit.c1 + z[i] * fit.c2)));
      v = h * h * fit.v;
    } else {
      const [a, b] = [gs[c - 1], gs[c]];
      const [pa, pb] = [shareAtLeast(a, k), shareAtLeast(b, k)];
      const dx = b.x - a.x;
      const dp = pb - pa;
      if (pa < 0.5 && pb >= 0.5) {
        t[k] = a.x + ((0.5 - pa) / dp) * dx;
        put(c - 1, (-dx * (pb - 0.5)) / (dp * dp));
        put(c, (-dx * (0.5 - pa)) / (dp * dp));
      } else t[k] = xc;
    }
    // Too few steps to see the curve's shape: the ½ crossing may lie anywhere the step's width allows.
    if (!curved || inside[k] < MIN_INSIDE) {
      v += (dxMed * dxMed) / 12;
      unresolved++;
    }
    u[k] = Math.sqrt(v);
  }
  return { t, u, unresolved, gs, weights };
}
