/**
 * K30 (BL714): whether two logs' edges meet better than chance would let them. The vote's best offset always matches
 * something: with ±5 readings allowed and 10 readings a code every edge has a neighbour. So a match is judged by what it
 * says for "the two saw the same steps" against "they share nothing", as a log likelihood ratio over the time both logs
 * cover (`evidence`):
 *  - an edge that meets one of the other log: how much likelier its distance is for two meters on one step (`near`: about
 *    half a reading, now and then two) than for an edge that falls anywhere, one a step (so short dwells say little);
 *  - an edge of either log that meets none counts against;
 *  - whether the two are of one class (sign relation, large or not): resets and turning points that meet count for, ones
 *    that meet ordinary steps against. Kept apart (`cls`), as two unrelated staircases of one pace meet in time all along.
 * The mean of a likelihood ratio under chance is 1, so it passes e^x with a probability of at most e^−x; with `trials`
 * places tried, a chance match gets past ln(trials) + ln(1/`CHANCE`) at most `CHANCE` of the time. Steps that are evenly
 * spaced are likelier to meet than that when one pace is a multiple of the other, at most every second one then: hence
 * `MIN_MET`. Framework-free.
 */
import { classOf } from './pairRepeat';
import { MAX_RATE } from './pairRate';
import { matchEdges, medianDiff, type EdgeList, type Matches } from './pairVote';

/** Accepted probability that logs which share nothing match somewhere. */
export const CHANCE = 0.05;
/** Edges met, as a share of the log with more edges in the time both cover. Half: one pace twice the other. */
const MIN_MET = 0.6;
/** The classes alone may speak against the match by this much (ln). */
const MIN_CLS = -3;
/** Edges met that are of one class; one that is not is always allowed. Less is a mix of relations, no pair. */
const MIN_SAME = 0.9;
/** Another offset is taken for the vote's own when it is this much likelier (ln): 1000 times, and more than the late and
 *  missed edges make two offsets a step apart differ by themselves (about one an edge, so its root). */
export const likelier = (met: number): number => Math.log(1000) + 3 * Math.sqrt(met);
/** Distance in readings of two meters' edges at one step: a narrow part and a wide one (a late edge, a clock that bends). */
const NARROW = 0.5;
const WIDE = 2;
const WIDE_SHARE = 0.2;
const REACH = 3;
/** Shares of edges one log lacks, tried. */
const MISSED = [0.02, 0.1, 0.3];
/** Two large steps of one class differ by at most a quarter in size (in median steps), as in pairRate.ts. */
const LARGE_SIZE = Math.log(1.25);
/** Edges between two yields (a few ms). */
const SLICE = 1 << 14;
/** A large step that meets another class (one log lacks it and has a stray edge there), and the most ordinary ones that do. */
const LARGE_WRONG = 0.02;
const MOST_WRONG = 0.05;

export interface Evidence {
  /** ln of the likelihood ratio, the part of it from the classes, and what it must pass. */
  ln: number;
  cls: number;
  need: number;
  /** Edges met, and the edges of the log with more of them, in the time both logs cover. */
  met: number;
  of: number;
  pass: boolean;
}

const gauss = (e: number, s: number) => Math.exp((-e * e) / (2 * s * s)) / (s * Math.sqrt(2 * Math.PI));
const near = (e: number) => (1 - WIDE_SHARE) * gauss(e, NARROW) + WIDE_SHARE * gauss(e, WIDE);

/** The step around edge i in readings: half the time between its neighbours (the one gap at the ends), at least a reading. */
function stepAt(t: Float64Array, i: number, iv: number): number {
  const n = t.length;
  if (n < 2) return 1;
  return Math.max(1, (t[Math.min(n - 1, i + 1)] - t[Math.max(0, i - 1)]) / (i > 0 && i < n - 1 ? 2 : 1) / iv);
}

/** A map t_b = t_a·rate + shift, with t taken from `x0`. */
export interface EdgeMap {
  x0: number;
  at: number;
  rate: number;
}

/** The time a log covers (its first and last reading, ms). */
export type Span = readonly [number, number];

/**
 * What the edges of `a` and `b` say for the map `m` and the sign relation (1 same, −1 opposite), over the time both logs
 * cover, in readings of `iv` ms. `trials` places were tried to find the map.
 */
export function* evidenceJob(a: EdgeList, sa: Span, b: EdgeList, sb: Span, m: EdgeMap, rel: 1 | -1, iv: number, trials: number): Generator<void, Evidence, void> {
  const f = (t: number) => m.at + m.rate * (t - m.x0);
  // Both logs' common time, less the readings at its ends where an edge of one may be the other's last or first reading.
  const lo = Math.max(sb[0], f(sa[0])) + REACH * iv;
  const hi = Math.min(sb[1], f(sa[1])) - REACH * iv;
  const inside = (t: number) => t >= lo && t <= hi;
  const at = new Float64Array(a.t.length);
  for (let i = 0; i < at.length; i++) at[i] = f(a.t[i]);
  yield;
  const mt = matchEdges({ t: at, s: a.s }, b, 0, REACH * iv);
  yield;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < at.length; i++) if (inside(at[i])) na++;
  // How often each class occurs in `b` there: what a chance meeting would show.
  const seen = new Float64Array(5).fill(0.25);
  for (let j = 0; j < b.t.length; j++) {
    if (!inside(b.t[j])) continue;
    nb++;
    seen[classOf(b.s[j]) + 2]++;
  }
  const all = nb + 1;
  yield;
  let time = 0;
  let met = 0;
  let conflicts = 0;
  let others = 0;
  const pairs = new Int8Array(3 * mt.m);
  for (let q = 0; q < mt.m; q++) {
    if ((q & (SLICE - 1)) === SLICE - 1) yield;
    const i = mt.ia[q];
    const j = mt.ib[q];
    if (!inside(at[i]) || !inside(b.t[j])) continue;
    const e = (b.t[j] - at[i]) / iv;
    time += Math.log(near(e) * Math.min(stepAt(a.t, i, iv), stepAt(b.t, j, iv)));
    const ca = classOf(a.s[i]);
    const cb = classOf(b.s[j]);
    const same = cb === rel * ca && (Math.abs(ca) !== 2 || Math.abs(Math.log(Math.abs(a.s[i] / b.s[j]))) <= LARGE_SIZE);
    if (!same && Math.abs(ca) !== 2 && Math.abs(cb) !== 2) conflicts++;
    if (!same) others++;
    pairs[3 * met] = same ? 1 : 0;
    pairs[3 * met + 1] = ca;
    pairs[3 * met + 2] = cb;
    met++;
  }
  const wrong = Math.min(MOST_WRONG, (conflicts + 0.5) / (met + 1));
  let cls = 0;
  for (let q = 0; q < 3 * met; q += 3) {
    if (((q / 3) & (SLICE - 1)) === SLICE - 1) yield;
    const same = pairs[q];
    const ca = pairs[q + 1];
    const cb = pairs[q + 2];
    const large = Math.abs(ca) === 2 || Math.abs(cb) === 2;
    if (same) cls += Math.log((1 - (large ? LARGE_WRONG : wrong)) / (seen[cb + 2] / all));
    else cls += large ? Math.log(LARGE_WRONG) : Math.min(0, Math.log(wrong / Math.max(1e-9, 1 - seen[rel * ca + 2] / all)));
  }
  const lost = na + nb - 2 * met;
  let ln = -Infinity;
  for (const x of MISSED) ln = Math.max(ln, time + met * Math.log(1 - x) + lost * Math.log(x));
  ln += cls;
  const need = Math.log(Math.max(1, trials) * MISSED.length) - Math.log(CHANCE);
  const of = Math.max(na, nb);
  return { ln, cls, need, met, of, pass: met >= 3 && ln >= need && cls >= MIN_CLS && met >= MIN_MET * of && others <= Math.max(1, (1 - MIN_SAME) * met) };
}

/** Least squares of the matched edges' times that lie within `reach` of the map, or null with fewer than three. */
function lineOf(a: EdgeList, b: EdgeList, mt: Matches, x0: number, from: EdgeMap | null, reach: number): EdgeMap | null {
  let m = 0;
  let xm = 0;
  let ym = 0;
  let sxx = 0;
  let sxy = 0;
  // Running means: the times are 1.8e12 ms, their squares lose the readings.
  for (let q = 0; q < mt.m; q++) {
    const x = a.t[mt.ia[q]] - x0;
    const y = b.t[mt.ib[q]] - x0;
    if (from && Math.abs(y + x0 - from.at - from.rate * x) > reach) continue;
    m++;
    const dx = x - xm;
    xm += dx / m;
    ym += (y - ym) / m;
    sxx += dx * (x - xm);
    sxy += dx * (y - ym);
  }
  if (m < 3 || !(sxx > 0)) return null;
  const rate = sxy / sxx;
  return { x0, at: x0 + ym - rate * xm, rate };
}

/**
 * The evidence of a match as the fit found it (`mt`, its edges within a few readings), by one offset or by the line
 * through them, whichever says more. The places looked at: every offset at which the logs overlap or, when that is
 * fewer, those no farther than this one from where a pair would be looked for first (the header clocks, `dh` = b − a;
 * the two logs' first edges meeting, or their last), by both sign relations; a line may also lean by some readings (`leans`).
 */
export function* matchEvidenceJob(a: EdgeList, sa: Span, b: EdgeList, sb: Span, mt: Matches, relation: 'same' | 'opposite', iv: number, dh: number, leans: number): Generator<void, Evidence, void> {
  const x0 = a.t[0];
  const everywhere = (sa[1] - sa[0] + sb[1] - sb[0]) / iv;
  const likely = [dh, b.t[0] - a.t[0], b.t[b.t.length - 1] - a.t[a.t.length - 1]];
  const places = (m: EdgeMap) => 2 * Math.min(everywhere, ...likely.map((d) => likely.length * (2 * (Math.abs(m.at - x0 - d) / iv) + 1)));
  const rel = relation === 'same' ? 1 : -1;
  const flat: EdgeMap = { x0, at: x0 + (mt.m ? medianDiff(a, b, mt) : dh), rate: 1 };
  yield;
  let best = yield* evidenceJob(a, sa, b, sb, flat, rel, iv, places(flat));
  let line = lineOf(a, b, mt, x0, null, 0);
  for (let k = 0; k < 2 && line; k++) {
    yield;
    line = lineOf(a, b, mt, x0, line, REACH * iv);
  }
  if (line && Math.abs(line.rate - 1) <= MAX_RATE) {
    const e = yield* evidenceJob(a, sa, b, sb, line, rel, iv, places(line) * leans);
    if (e.ln - e.need > best.ln - best.need) best = e;
  }
  return best;
}
