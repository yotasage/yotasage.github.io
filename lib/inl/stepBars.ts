/**
 * K31 (BL587, notes-K31.md): the run-to-run term of a step between neighbouring codes, and the 95 % interval that goes
 * with it. With few runs the variance between them rests on one or two differences, and Welch–Satterthwaite with a pooled
 * floor held the true DNL in 91 % of the steps where 95 % was meant (notes-K27d.md, section 3).
 *
 * The steps that switch the same bits (one carry order, or one thermometer segment) share one change per run, D_r, and
 * each has a residual of its own: a random-effects analysis of variance. Over the group's n steps that the most runs R
 * hold, all by the same runs:
 *   D² = Σ_r D_r²/(R − 1), D_r the mean over the steps of their change in run r about their mean over the runs,
 *   S² = Σ (change − D_r)²/((n − 1)(R − 1)), m the mean within-visit variance of a change.
 * A group of one step (the middle of the range) takes S²/m of the other groups. The error of a pooled step then has the variance
 *   w + g·(max(0, D² − (S²/Y)/n)/X + max(0, S²/Y − m)),  X ~ χ²(R − 1)/(R − 1), Y ~ χ²((n − 1)(R − 1))/((n − 1)(R − 1)),
 * w its within-visit part and g the visits' share, X and Y what so few runs leave open. A group of one step has
 * max(0, D²/X − S²/Y) in place of the first part: with the noise taken off first, an estimate near zero would say that
 * nothing changed, and nothing else in the group speaks against it (the intervals then held 88 to 94 % of the steps). `half` is the h that a normal
 * error of that variance passes in 5 % (over X and Y too); the standard uncertainty is that of X = Y = 1. w is widened by
 * Student's t of its own degrees of freedom. Framework-free.
 */

/** A step's change in every run that holds it. */
export interface StepChanges {
  /** The runs' own steps (V), and which runs: a number that is the same for the same runs. */
  d: number[];
  runs: number;
  /** Mean within-visit variance of one run's step (V²). */
  m: number;
}

/** The nodes of ln X, X ~ χ²(ν)/ν, for the trapezoidal rule, with weights that sum to 1. */
interface Nodes { x: number[]; w: number[] }
const kept = new Map<number, Nodes>();

/** Beyond this many degrees of freedom the estimate is taken as known. */
const KNOWN_DF = 1000;
const LOW = -23;

function nodes(df: number): Nodes {
  if (!(df < KNOWN_DF)) return { x: [1], w: [1] };
  let q = kept.get(df);
  if (q) return q;
  // The density of u = ln X is exp(ν/2·(u − eᵘ)) up to a factor; its SD is near √(2/ν), its left tail e^(ν·u/2). The
  // mass left out below (under 1e-5) goes to the lowest node, where the error passes any width in question.
  const s = Math.sqrt(2 / df);
  const h = Math.min(0.35, 0.5 * s);
  const x: number[] = [];
  const w: number[] = [];
  for (let i = Math.floor(Math.min(LOW / df, -6 * s) / h); ; i++) {
    const u = i * h;
    const p = Math.exp((df / 2) * (u - Math.exp(u) + 1));
    if (u > 0 && p < 1e-9) break;
    x.push(Math.exp(u));
    w.push(p);
  }
  // Σ below the first node of e^(ν·u/2): a geometric series.
  const r = Math.exp((-df / 2) * h);
  w[0] += (w[0] * r) / (1 - r);
  const sum = w.reduce((a, b) => a + b, 0);
  q = { x, w: w.map((v) => v / sum) };
  kept.set(df, q);
  return q;
}

/** 2(1 − Φ(z)) for z ≥ 0 (Abramowitz & Stegun 7.1.26, within 1.5e-7). */
function tail(z: number): number {
  const x = z * Math.SQRT1_2;
  const t = 1 / (1 + 0.3275911 * x);
  return ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
}

/** One group's analysis: what its steps' intervals need. */
export interface StepGroup {
  /** The estimate of the variance from run to run per visit (V²): both parts at X = Y = 1. */
  tau2: number;
  df: number;
  /** The same at every node of X and Y, with its weight. */
  at: Float64Array;
  weight: Float64Array;
}

/** The grid's step in ln(variance), and its nodes: down to e^−55 of the largest variance, below which it is none. */
const GRID = 0.125;
const NODES = 440;

/** The same distribution on few nodes: the thousands of (X, Y) pairs of a group are shared by all of its steps, and what
 *  a step asks of them is a smooth function of ln(variance). Each weight goes to the four nearest nodes of an even grid
 *  in it (cubic Lagrange weights), which moves a half-width by under 1e-5 of itself; no variance stays a node of its own. */
function onGrid(at: Float64Array, weight: Float64Array): { at: Float64Array; weight: Float64Array } {
  let top = 0;
  for (let i = 0; i < at.length; i++) if (at[i] > top) top = at[i];
  if (!(top > 0) || at.length < 200) return { at, weight };
  // Node k holds the variance top·e^((k − NODES + 3)·GRID).
  const sum = new Float64Array(NODES + 1);
  let none = 0;
  for (let i = 0; i < at.length; i++) {
    const x = at[i] > 0 ? Math.log(at[i] / top) / GRID + NODES - 3 : 0;
    if (!(x >= 1)) {
      none += weight[i];
      continue;
    }
    const k = Math.floor(x);
    const t = x - k;
    const w = weight[i];
    const p = t + 1;
    const q = t - 1;
    const r = t - 2;
    sum[k - 1] -= (w * t * q * r) / 6;
    sum[k] += (w * p * q * r) / 2;
    sum[k + 1] -= (w * p * t * r) / 2;
    sum[k + 2] += (w * p * t * q) / 6;
  }
  const a: number[] = [0];
  const b: number[] = [none];
  for (let k = 0; k <= NODES; k++) {
    if (sum[k] === 0) continue;
    a.push(top * Math.exp((k - NODES + 3) * GRID));
    b.push(sum[k]);
  }
  return { at: Float64Array.from(a), weight: Float64Array.from(b) };
}

/** The groups' analyses, by key; none for a group without a step held by two runs. */
export function stepGroups(steps: ReadonlyArray<StepChanges & { key: string }>): Map<string, StepGroup> {
  const by = new Map<string, Map<number, StepChanges[]>>();
  for (const s of steps) {
    if (s.d.length < 2) continue;
    let g = by.get(s.key);
    if (!g) by.set(s.key, (g = new Map()));
    const l = g.get(s.runs);
    if (l) l.push(s);
    else g.set(s.runs, [s]);
  }
  const found = new Map<string, { R: number; n: number; D2: number; S2: number; dfS: number; m: number }>();
  let ssAll = 0;
  let dfAll = 0;
  for (const [key, sets] of by) {
    let l: StepChanges[] = [];
    for (const q of sets.values()) if (!l.length || q[0].d.length > l[0].d.length || (q[0].d.length === l[0].d.length && q.length > l.length)) l = q;
    const R = l[0].d.length;
    const n = l.length;
    const D = new Float64Array(R);
    let m = 0;
    const mean = l.map((s) => s.d.reduce((a, b) => a + b, 0) / R);
    l.forEach((s, i) => {
      m += s.m / n;
      for (let r = 0; r < R; r++) D[r] += (s.d[r] - mean[i]) / n;
    });
    let ss = 0;
    l.forEach((s, i) => {
      for (let r = 0; r < R; r++) ss += (s.d[r] - mean[i] - D[r]) ** 2;
    });
    let D2 = 0;
    for (const x of D) D2 += (x * x) / (R - 1);
    const dfS = (n - 1) * (R - 1);
    if (dfS && m > 0) {
      ssAll += ss / m;
      dfAll += dfS;
    }
    found.set(key, { R, n, D2, S2: dfS ? ss / dfS : NaN, dfS, m });
  }
  const out = new Map<string, StepGroup>();
  for (const [key, c] of found) {
    const alone = !c.dfS;
    if (alone) {
      c.S2 = dfAll ? (c.m * ssAll) / dfAll : c.m;
      c.dfS = dfAll || KNOWN_DF;
    }
    const X = nodes(c.R - 1);
    const Y = nodes(c.dfS);
    const at = new Float64Array(X.x.length * Y.x.length);
    const weight = new Float64Array(at.length);
    let i = 0;
    for (let b = 0; b < Y.x.length; b++) {
      const s = c.S2 / Y.x[b];
      const shared = Math.max(0, c.D2 - s / c.n);
      const own = Math.max(0, s - c.m);
      for (let a = 0; a < X.x.length; a++, i++) {
        at[i] = (alone ? Math.max(0, c.D2 / X.x[a] - s) : shared / X.x[a]) + own;
        weight[i] = X.w[a] * Y.w[b];
      }
    }
    out.set(key, { tau2: Math.max(0, c.D2 - c.S2 / c.n) + Math.max(0, c.S2 - c.m), df: c.R - 1, ...onGrid(at, weight) });
  }
  return out;
}

/** The half-width h (V) that an error of the variance w + share·(the group's) passes in 5 %; `from` a first guess. */
export function stepHalfWidth(g: StepGroup, w: number, share: number, from = 0): number {
  const N = g.at.length;
  const inv = new Float64Array(N);
  let top = 0;
  for (let i = 0; i < N; i++) {
    const v = w + share * g.at[i];
    top = Math.max(top, v);
    inv[i] = v > 0 ? 1 / Math.sqrt(v) : Infinity;
  }
  if (!(top > 0)) return 0;
  let lo = 0;
  let hi = 6 * Math.sqrt(top);
  const at1 = Math.sqrt(w + share * g.tau2);
  let h = from > 0 && from < hi ? from : 2 * at1 || hi / 2;
  // Newton on ln P against ln h, held inside the bracket.
  for (let k = 0; k < 60; k++) {
    let P = 0;
    let dP = 0;
    for (let i = 0; i < N; i++) {
      if (inv[i] === Infinity) continue;
      const z = h * inv[i];
      if (z > 9) continue;
      P += g.weight[i] * tail(z);
      dP += g.weight[i] * 0.7978845608028654 * Math.exp(-0.5 * z * z) * z;
    }
    if (P > 0.05) lo = h;
    else hi = h;
    let next = P > 0 && dP > 0 ? h * Math.exp((Math.log(P / 0.05) * P) / dP) : NaN;
    if (!(next > lo && next < hi)) next = (lo + hi) / 2;
    if (Math.abs(next - h) <= 1e-6 * h) return next; // Newton squares the error, so the next one is far smaller
    h = next;
  }
  return h;
}
