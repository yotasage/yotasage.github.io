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
 */

import { MIN_INSIDE, shareAtLeast, type StepGroup } from './stepLevels';

const LOW = 0.16;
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

/** Least squares of deg + 1 powers of z with weights w: the coefficients and N⁻¹ (deg 1 or 2); null when singular. */
function powers(z: number[], p: number[], w: number[], deg: 1 | 2): { a: number[]; inv: number[][] } | null {
  const s = [0, 0, 0, 0, 0];
  const r = [0, 0, 0];
  z.forEach((zi, i) => {
    let q = w[i];
    for (let e = 0; e <= 2 * deg; e++, q *= zi) {
      s[e] += q;
      if (e <= deg) r[e] += q * p[i];
    }
  });
  let inv: number[][];
  if (deg === 1) {
    const d = s[0] * s[2] - s[1] * s[1];
    if (!(d > 1e-12 * s[0] * s[2])) return null;
    inv = [[s[2] / d, -s[1] / d], [-s[1] / d, s[0] / d]];
  } else {
    const c00 = s[2] * s[4] - s[3] * s[3];
    const c01 = s[2] * s[3] - s[1] * s[4];
    const c02 = s[1] * s[3] - s[2] * s[2];
    const d = s[0] * c00 + s[1] * c01 + s[2] * c02;
    if (!(d > 1e-12 * s[0] * s[2] * s[4])) return null;
    const c12 = s[1] * s[2] - s[0] * s[3];
    inv = [[c00 / d, c01 / d, c02 / d], [c01 / d, (s[0] * s[4] - s[2] * s[2]) / d, c12 / d], [c02 / d, c12 / d, (s[0] * s[2] - s[1] * s[1]) / d]];
  }
  return { a: inv.map((row) => row.reduce((q, v, e) => q + v * r[e], 0)), inv };
}

/** The ½ crossing of the shares p at z by a logistic curve whose exponent is a polynomial of z (maximum likelihood by
 *  iterated weighted least squares), its derivative by each share and its variance; null when it does not settle or has
 *  no rising crossing within ± 1. */
function crossing(z: number[], p: number[], n: number[], deg: 1 | 2): { z0: number; d: number[]; v: number } | null {
  let a = [0, START, 0];
  for (let round = 0; round < 40; round++) {
    const eta = z.map((x) => a[0] + a[1] * x + a[2] * x * x);
    const q = eta.map((e) => 1 / (1 + Math.exp(-e)));
    const w = q.map((v, i) => Math.max(1e-12, v * (1 - v)) * n[i]);
    const fit = powers(z, eta.map((e, i) => e + ((p[i] - q[i]) * n[i]) / w[i]), w, deg);
    if (!fit) return null;
    const next = [fit.a[0], fit.a[1], fit.a[2] ?? 0];
    const moved = Math.max(...next.map((v, i) => Math.abs(v - a[i])));
    a = next;
    if (!(moved < 1e3)) return null;
    if (moved > 1e-11 * Math.max(1, ...a.map(Math.abs))) continue;
    const disc = a[1] * a[1] - 4 * a[2] * a[0];
    if (!(a[1] > 0) || !(disc >= 0)) return null;
    const z0 = (-2 * a[0]) / (a[1] + Math.sqrt(disc));
    const slope = a[1] + 2 * a[2] * z0;
    if (!(Math.abs(z0) <= 1) || !(slope > 0)) return null;
    const e = deg === 2 ? [1, z0, z0 * z0] : [1, z0];
    const l = e.map((_, i) => e.reduce((s, v, j) => s + v * fit.inv[i][j], 0));
    return { z0, d: z.map((x, i) => (-n[i] * (l[0] + l[1] * x + (l[2] ?? 0) * x * x)) / slope), v: e.reduce((s, x, i) => s + x * l[i], 0) / (slope * slope) };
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
  const below = [LOW, 0.5, 1 - LOW].map(() => new Int32Array(m + 1));
  const inside = new Int32Array(m);
  for (const g of gs) {
    for (const b of below) b[Math.min(m, g.hi + 1)]++;
    for (let k = g.lo + 1; k <= g.hi; k++) {
      const p = shareAtLeast(g, k);
      inside[k]++;
      // Counted at k alone: added here, taken back at k + 1 (the running sum below).
      [LOW, 0.5, 1 - LOW].forEach((q, i) => {
        if (p < q) {
          below[i][k]++;
          below[i][k + 1]--;
        }
      });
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
  for (let k = 1; k < m; k++) {
    const c = below[1][k];
    if (c <= 0 || c >= G) continue;
    const xc = (gs[c - 1].x + gs[c].x) / 2;
    const h = REACH * width(k);
    let from = c;
    let to = c;
    while (from > 0 && xc - gs[from - 1].x <= h * (1 + 1e-9)) from--;
    while (to < G && gs[to].x - xc <= h * (1 + 1e-9)) to++;
    const steps = gs.slice(from, to);
    const p = steps.map((g) => shareAtLeast(g, k));
    const z = steps.map((g) => (g.x - xc) / h);
    const n = steps.map((g) => g.n);
    let v = 0;
    const put = (j: number, w: number) => {
      const g = gs[j];
      const q = shareAtLeast(g, k);
      if (k > g.lo && k <= g.hi) weights[j][k - g.lo - 1] = w;
      v += (w * w * q * (1 - q)) / g.n;
    };
    const curved = steps.length >= CURVED ? crossing(z, p, n, 2) : null;
    const fit = curved ?? (steps.length >= 3 ? crossing(z, p, n, 1) : null);
    if (fit) {
      t[k] = xc + h * fit.z0;
      fit.d.forEach((d, i) => put(from + i, h * d));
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
    if (!curved || inside[k] < MIN_INSIDE) v += (dxMed * dxMed) / 12;
    if (!curved || inside[k] < MIN_INSIDE) unresolved++;
    u[k] = Math.sqrt(v);
  }
  return { t, u, unresolved, gs, weights };
}
