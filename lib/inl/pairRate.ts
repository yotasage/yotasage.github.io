// The clock fit when the two logs' clocks run at rates too different for one offset (K27d, BL704): the vote of
// pairVote.ts looks for one offset, so it loses the pair once the rate moves the logs more than a few readings apart.
// Here the map t_other = at + rate·(t_ref − x0) is found by a search over rates (within ±`MAX_RATE`) on short stretches
// of the reference's edges, where a rate moves little, against all of the other log's edges; the best are grown from
// the stretch outwards, refitted as they grow, and every map is then judged over the whole logs.
//
// A staircase's edges are nearly periodic, so a map one step off matches almost as many edges as the true one, and a
// wrong lock by whole steps is worse than none. So a map is judged by its misfits (edges inside both logs that meet no
// edge, or one of another sign or class) as much as by its matches, and it is taken only when no other map explains the
// logs about as well (`decide`): the marks (turning points, resets), holds and changes of dwell must rule the others
// out. A map whole runs away pairs the same codes and does not count against it (as in pairRepeat.ts). Framework-free.
import { classOf, marksMatched, marksOf, nearSlack, wholeRuns, type Marks } from './pairRepeat';
import { median } from './robust';
import { lowerBound, matchEdges, voteJob, voteRows, type EdgeList, type Matches } from './pairVote';

/** Largest rate difference looked for (2 %): a meter whose nominal interval is off by as much is not one to pair. */
export const MAX_RATE = 0.02;
/** Edges of the reference in one stretch, the stretches tried (until a line grown from one fits), and the fewest edges a log needs. */
const SEED_EDGES = 32;
const SEEDS = 6;
const MIN_EDGES = 8;
/** An edge matches within this many readings, or a third of a step when that is less. */
const TOL_READINGS = 1.5;
const TOL_STEP = 1 / 3;
/** A stretch is voted within this share of a step when that is more: fewer rates then cover the range. */
const SEED_STEP = 1 / 16;
/** Kept per rate and stretch, grown per stretch, and rates judged over the whole logs. */
const PER_RATE = 3;
/** Edges of the other log a stretch is held against, around the header clocks' place when the log has more: on so long a
 *  log the runs repeat, so the rate is the same wherever they meet, and step 3 looks at every offset. */
const SEED_OTHER = 1 << 12;
const GROWN = 24;
const RATES = 4;
/** Logs of more edges are judged at one rate when it fits: a step slipped along them leaves many misfits. */
const SMALL = 256;
/** Offsets judged at each of those rates. */
const OFFSETS = 24;
/** Marks of each log paired for the offsets of `markOffsets`, and offsets taken per relation from each of its two orders. */
const PAIRED = 128;
const BY_MARKS = 4;
/** Accepted: rms of the matched edges in readings (0.41 for two meters that each see an edge at their next reading;
 *  edges that meet by chance within the tolerance of a short step scatter by 0.6 or more), misfits per matched edge. */
const MAX_RMS = 0.5;
const MAX_MISFIT = 0.1;
/** Edges that meet in time with another class stay under half the marks met (turning points, resets): the marks tell one
 *  staircase from another with the same steps, whose resets meet ordinary steps. (A stray edge or two of a stretch that
 *  is no staircase, as in the owner's A0, meets another class too.) */
const MAX_CONFLICT = 0.5;
/** Another map is ruled out by at least this many more misfits, times the root of the misfits of the map found (stray
 *  edges miss at both maps, and by chance as many more or fewer as their root) … */
const MORE_MISFITS = 3;
/** … or when the map found covers at least `FULL` of both logs' edges and the other `LESS` fewer (or has two misfits or
 *  more against none), when the header clocks do not speak for the other. */
const FULL = 0.98;
const LESS = 0.1;
const LESS_EDGES = 8;

/** The other log's time of the reference's time t: at + rate·(t − x0). */
interface Line {
  at: number;
  rate: number;
}

export interface RateMatch extends Line {
  x0: number;
  rel: 'same' | 'opposite';
  /** The matched edges of the same class (sign relation and large or not), for the offset and rate. */
  mt: Matches;
  good: number;
  misfit: number;
  rms: number;
}

export interface RateSearch {
  found: RateMatch | null;
  /** With none taken because another map explains the logs as well: how far apart the best map's rate moves the logs
   *  over the reference (ms), so the caller knows that one offset cannot hold either; else 0. */
  unsureMs: number;
  /** Why none is taken, or what else to know of the one taken. */
  note: string | null;
}

/** Work done in vote comparisons, as in pairs.ts. */
interface Cost {
  rows: number;
  work: number;
}

/** Two large steps are of one class when their sizes (in median steps) are within a quarter: a reset over 32 codes is not
 *  one over 64. */
const LARGE_SIZE = Math.log(1.25);

/** The part [lo, hi) of `a` in the other log's times. */
function mapped(a: EdgeList, lo: number, hi: number, l: Line, x0: number): EdgeList {
  const t = new Float64Array(hi - lo);
  for (let i = lo; i < hi; i++) t[i - lo] = l.at + l.rate * (a.t[i] - x0);
  return { t, s: a.s.subarray(lo, hi) };
}

/** Matches of [lo, hi) of `a` whose classes agree with the relation, and all matched. */
function matchLine(a: EdgeList, ca: Int8Array, b: EdgeList, cb: Int8Array, lo: number, hi: number, l: Line, x0: number, rel: number, tol: number): { mt: Matches; all: number } {
  const mt = matchEdges(mapped(a, lo, hi, l, x0), b, 0, tol);
  let m = 0;
  for (let q = 0; q < mt.m; q++) {
    const i = mt.ia[q] + lo;
    const j = mt.ib[q];
    if (ca[i] !== rel * cb[j]) continue;
    if (Math.abs(ca[i]) === 2 && Math.abs(Math.log(Math.abs(a.s[i] / b.s[j]))) > LARGE_SIZE) continue;
    mt.ia[m] = i;
    mt.ib[m++] = j;
  }
  return { mt: { ia: mt.ia, ib: mt.ib, m }, all: mt.m };
}

/** Least squares of the matched edges' times; the line itself with fewer than three. */
function refit(a: EdgeList, b: EdgeList, mt: Matches, l: Line, x0: number): Line {
  if (mt.m < 3) return l;
  let xm = 0;
  let ym = 0;
  for (let q = 0; q < mt.m; q++) {
    xm += a.t[mt.ia[q]] - x0;
    ym += b.t[mt.ib[q]] - x0;
  }
  xm /= mt.m;
  ym /= mt.m;
  let sxx = 0;
  let sxy = 0;
  for (let q = 0; q < mt.m; q++) {
    const dx = a.t[mt.ia[q]] - x0 - xm;
    sxx += dx * dx;
    sxy += dx * (b.t[mt.ib[q]] - x0 - ym);
  }
  if (!(sxx > 0)) return l;
  const rate = sxy / sxx;
  return { at: x0 + ym - rate * xm, rate };
}

/** A line found on [lo, hi) of `a`, refitted while the stretch doubles, as long as most edges inside `b` still match. */
function grow(a: EdgeList, ca: Int8Array, b: EdgeList, cb: Int8Array, lo: number, hi: number, l0: Line, x0: number, rel: number, wide: number, tol: number, cost: Cost): { l: Line; m: number } {
  const n = a.t.length;
  const nb = b.t.length;
  let l = l0;
  let m = 0;
  for (let w = wide; w > tol; w /= 2) {
    l = refit(a, b, matchLine(a, ca, b, cb, lo, hi, l, x0, rel, w).mt, l, x0);
    cost.work += hi - lo + nb;
  }
  for (;;) {
    let next = l;
    let got = 0;
    for (let k = 0; k < 2; k++) {
      const r = matchLine(a, ca, b, cb, lo, hi, next, x0, rel, tol);
      cost.work += hi - lo + nb;
      got = r.mt.m;
      next = refit(a, b, r.mt, next, x0);
    }
    let inside = 0;
    for (let i = lo; i < hi; i++) {
      const t = next.at + next.rate * (a.t[i] - x0);
      if (t >= b.t[0] - tol && t <= b.t[nb - 1] + tol) inside++;
    }
    if (got < 0.6 * inside || got < 3 || Math.abs(next.rate - 1) > 1.1 * MAX_RATE) return { l, m };
    l = next;
    m = got;
    if (lo === 0 && hi === n) return { l, m };
    const w = hi - lo;
    lo = Math.max(0, lo - (w >> 1) - 1);
    hi = Math.min(n, hi + (w >> 1) + 1);
  }
}

/** Offsets (ms) that let a mark of `a` meet one of its class in `b`: per relation those with the most marks and those
 *  nearest the header clocks. The vote over all edges returns the neighbours of its best offset, a step apart, and can
 *  leave out the mirrored or the partly overlapping map that decides whether the best one can be trusted. */
export function markOffsets(a: EdgeList, ma: Marks, b: EdgeList, mb: Marks, dh: number, tol: number): Array<{ d: number; rel: number }> {
  const at = (m: Marks) => {
    const all: number[] = [];
    for (let i = 0; i < m.cls.length; i++) if (m.cls[i] !== 0) all.push(i);
    const k = Math.max(0, (all.length - PAIRED) >> 1);
    return all.slice(k, k + PAIRED);
  };
  const ia = at(ma);
  const ib = at(mb);
  const out: Array<{ d: number; rel: number }> = [];
  for (const rel of [1, -1]) {
    const bins = new Map<number, { d: number; m: number }>();
    for (const i of ia) for (const j of ib) {
      if (mb.cls[j] !== rel * ma.cls[i]) continue;
      const d = b.t[j] - a.t[i];
      const k = Math.round(d / (2 * tol));
      const e = bins.get(k);
      if (e) e.m++;
      else bins.set(k, { d, m: 1 });
    }
    const all = [...bins.values()];
    all.sort((x, y) => y.m - x.m);
    const most = all.slice(0, BY_MARKS);
    all.sort((x, y) => Math.abs(x.d - dh) - Math.abs(y.d - dh));
    for (const e of new Set([...most, ...all.slice(0, BY_MARKS)])) out.push({ d: e.d, rel });
  }
  return out;
}

interface Judged extends RateMatch {
  /** Marks met by one of their class, and edges met by one of another class. */
  marks: number;
  conflict: number;
  /** Matched edges as a share of the larger log's. */
  cover: number;
  /** The clocks' difference at the reference's first edge (ms), before the rate has moved them apart. */
  ahead: number;
}

/** A line over the whole logs: its matches, misfits and scatter. */
function judge(a: EdgeList, ca: Int8Array, ma: Marks, b: EdgeList, cb: Int8Array, mb: Marks, l: Line, x0: number, rel: number, tol: number, iv: number, cost: Cost): Judged {
  const na = a.t.length;
  const nb = b.t.length;
  const { mt, all } = matchLine(a, ca, b, cb, 0, na, l, x0, rel, tol);
  cost.work += 2 * (na + nb);
  const f = (t: number) => l.at + l.rate * (t - x0);
  let inA = 0;
  for (let i = 0; i < na; i++) if (f(a.t[i]) >= b.t[0] - tol && f(a.t[i]) <= b.t[nb - 1] + tol) inA++;
  let inB = 0;
  const [lo, hi] = [f(a.t[0]) - tol, f(a.t[na - 1]) + tol];
  for (let j = 0; j < nb; j++) if (b.t[j] >= lo && b.t[j] <= hi) inB++;
  let ss = 0;
  for (let q = 0; q < mt.m; q++) {
    const e = (b.t[mt.ib[q]] - f(a.t[mt.ia[q]])) / iv;
    ss += e * e;
  }
  return {
    marks: marksMatched(ma, mb, mt, rel > 0 ? 'same' : 'opposite'), conflict: all - mt.m,
    ...l, x0, rel: rel > 0 ? 'same' : 'opposite', mt, good: mt.m, misfit: Math.max(0, inA - all) + Math.max(0, inB - all) + (all - mt.m),
    rms: mt.m ? Math.sqrt(ss / mt.m) : NaN, cover: mt.m / Math.max(na, nb), ahead: l.at - x0,
  };
}

/** Whether a map matches the logs at all: enough edges, few misfits, the marks met, the scatter of two meters' readings. */
const fits = (r: Judged, minGood: number): boolean =>
  r.good >= minGood && r.misfit <= MAX_MISFIT * r.good && (r.conflict === 0 || r.conflict < MAX_CONFLICT * r.marks) && r.rms <= MAX_RMS && Math.abs(r.rate - 1) <= MAX_RATE;

/** The best map, unless another that is not whole runs away explains the logs about as well. */
function decide(all: Judged[], a: EdgeList, ma: Marks, dh: number, tol: number, minGood: number): RateSearch {
  const ok = all.filter((r) => fits(r, minGood));
  if (!ok.length) return { found: null, unsureMs: 0, note: 'no rate within 2 % matches the edges' };
  ok.sort((x, y) => y.good - y.misfit - (x.good - x.misfit) || x.rms - y.rms);
  let w = ok[0];
  const runTol = Math.min(2 * tol, ma.stepGap / 2) || tol;
  // How far apart two maps pair the reference with itself, at the logs' middle.
  const mid = (a.t[a.t.length - 1] - w.x0) / 2;
  const moved = (r: Judged) => (r.at - w.at + (r.rate - w.rate) * mid) / w.rate;
  const runsApart = (r: Judged) => r.rel === w.rel && wholeRuns(a, ma, moved(r), runTol);
  // Whole runs apart and as good: the one nearest the header clocks (the rule of pairRepeat.ts `nearHeader`).
  const slack = nearSlack(w.good, ma.edgesPerRun);
  let runs = ok.filter((r) => r !== w && runsApart(r));
  const near = runs.filter((r) => r.good - r.misfit >= w.good - w.misfit - slack).sort((x, y) => Math.abs(x.ahead - dh) - Math.abs(y.ahead - dh))[0];
  if (near && Math.abs(near.ahead - dh) < Math.abs(w.ahead - dh)) w = near;
  runs = ok.filter((r) => r !== w && Math.abs(moved(r)) > tol && r.cover > w.cover - LESS && runsApart(r));
  const ends = (r: Judged) => Math.max(Math.abs(r.at - w.at), Math.abs(r.at - w.at + (r.rate - w.rate) * (a.t[a.t.length - 1] - w.x0)));
  // The header clocks plainly speak for another map: it is far nearer them than the two are apart.
  const header = (r: Judged) => Math.abs(r.ahead - dh) < Math.abs(r.ahead - w.ahead) / 4;
  const others = all.filter((r) => r !== w && ends(r) > tol
    && !(r.misfit - w.misfit >= MORE_MISFITS * Math.sqrt(Math.max(1, w.misfit)))
    && !(r.good < w.good / 2 && !(header(r) && r.good >= MIN_EDGES))
    && !runsApart(r));
  // Told apart by the overlap alone: a staircase of even steps that fits whole here and in part elsewhere.
  const rival = others.find((r) => !(w.cover >= FULL && !header(r) && ((r.cover <= w.cover - LESS && r.good <= w.good - LESS_EDGES) || (w.misfit === 0 && r.misfit > 1))));
  if (rival) {
    return { found: null, unsureMs: Math.abs(w.rate - 1) * (a.t[a.t.length - 1] - a.t[0]), note: `the edges match at a rate of ${((w.rate - 1) * 1e6).toFixed(0)} ppm, but as well ${(moved(rival) / 1000).toFixed(1)} s away (${w.good} edges with ${w.misfit} misfits, ${rival.good} with ${rival.misfit}), so neither is used` };
  }
  if (others.length) return { found: w, unsureMs: 0, note: `fewer of the edges match as well ${(moved(others[0]) / 1000).toFixed(1)} s away (${others[0].good} against ${w.good}); the match over the whole logs is used` };
  return { found: w, unsureMs: 0, note: runs.length ? 'the staircase repeats: which of its runs meet is told only by the logs\' ends and the header clocks' : null };
}

/**
 * The map of the reference's times (`a`) onto the other log's (`b`) with a rate, or none. A sliced job: yields after
 * each rate and stretch voted, each stretch's lines grown and each offset judged. `dh` is the header clocks' difference
 * (other − ref) and `minShare` the share of the smaller log's edges that must match.
 */
export function* rateSearchJob(a: EdgeList, b: EdgeList, iv: number, dh: number, minShare: number, cost: Cost): Generator<void, RateSearch, void> {
  const na = a.t.length;
  const nb = b.t.length;
  const minEdges = Math.min(na, nb);
  const minGood = Math.max(MIN_EDGES, minShare * minEdges);
  if (minEdges < MIN_EDGES) return { found: null, unsureMs: 0, note: null };
  const ma = marksOf(a);
  const mb = marksOf(b);
  const gap = Math.min(ma.stepGap, mb.stepGap);
  const tol = Math.min(TOL_READINGS * iv, gap > 0 ? gap * TOL_STEP : Infinity);
  const cls = (e: EdgeList) => Int8Array.from(e.s, classOf);
  const ca = cls(a);
  const cb = cls(b);
  const x0 = a.t[0];

  // 1. Short stretches of `a` against all of `b`, rate by rate: the differences left by the rate, by bins of `wide`.
  const K = Math.min(SEED_EDGES, na);
  // From the middle outwards, where the logs most likely overlap.
  const starts = new Set<number>();
  for (const q of [3, 2, 4, 1, 5, 0]) starts.add(Math.round(((na - K) * q) / (SEEDS - 1)));
  const lines: Array<{ l: Line; rel: number; m: number }> = [];
  let cnt = new Uint16Array(0);
  for (const lo of starts) {
    const hi = lo + K;
    // The stretch's own step: a log can hold runs of very different dwells.
    const own = Float64Array.from({ length: K - 1 }, (_, i) => a.t[lo + i + 1] - a.t[lo + i]);
    const wide = Math.max(tol, median(own, K - 1) * SEED_STEP);
    const mid = (a.t[lo] + a.t[hi - 1]) / 2;
    const half = (a.t[hi - 1] - a.t[lo]) / 2;
    const j0 = nb <= SEED_OTHER ? 0 : Math.max(0, Math.min(nb - SEED_OTHER, lowerBound(b.t, mid + dh) - SEED_OTHER / 2));
    const j1 = Math.min(nb, j0 + SEED_OTHER);
    const base = b.t[j0] - mid - (1 + MAX_RATE) * half - 2 * wide;
    const bins = Math.ceil((b.t[j1 - 1] - b.t[j0] + 2 * (1 + MAX_RATE) * half) / wide) + 5;
    if (cnt.length < 2 * bins) cnt = new Uint16Array(2 * bins);
    const keys = new Int32Array(K * (j1 - j0));
    // Neighbouring rates differ by one bin over the stretch's halves, so the true rate is at most half a bin away.
    const steps = Math.ceil((MAX_RATE * half) / wide);
    const top: Array<{ v: number; l: Line; rel: number; bin: number }> = [];
    for (let g = -steps; g <= steps; g++) {
      const rate = 1 + (steps ? (MAX_RATE * g) / steps : 0);
      let nk = 0;
      for (let i = lo; i < hi; i++) {
        const ti = mid + rate * (a.t[i] - mid) + base;
        const c = ca[i];
        for (let j = j0; j < j1; j++) {
          const cj = cb[j];
          if (cj !== c && cj !== -c) continue;
          const k = 2 * Math.floor((b.t[j] - ti) / wide) + (cj === c ? 0 : 1);
          cnt[k]++;
          keys[nk++] = k;
        }
      }
      const best: typeof top = [];
      for (let q = 0; q < nk; q++) {
        const k = keys[q];
        const l = cnt[k - 2];
        const r = cnt[k + 2];
        const w = cnt[k] + Math.max(l, r);
        if (best.length === PER_RATE && w <= best[PER_RATE - 1].v) continue;
        const bin = k >> 1;
        const seen = best.findIndex((x) => x.rel === (k & 1) && Math.abs(x.bin - bin) <= 1);
        if (seen >= 0 && best[seen].v >= w) continue;
        if (seen >= 0) best.splice(seen, 1);
        const d = base + (bin + 0.5 + (r > l ? 0.5 : l > 0 ? -0.5 : 0)) * wide;
        best.push({ v: w, l: { at: mid + d + rate * (x0 - mid), rate }, rel: k & 1, bin });
        best.sort((x, y) => y.v - x.v);
        if (best.length > PER_RATE) best.pop();
      }
      for (let q = 0; q < nk; q++) cnt[keys[q]] = 0;
      top.push(...best);
      cost.work += 3 * K * (j1 - j0);
      yield;
    }
    // 2. The best of the stretch grown over the logs.
    top.sort((x, y) => y.v - x.v);
    for (const s of top.slice(0, GROWN)) {
      const r = grow(a, ca, b, cb, lo, hi, s.l, x0, s.rel ? -1 : 1, wide, tol, cost);
      if (r.m >= Math.min(MIN_EDGES, K)) lines.push({ l: r.l, rel: s.rel ? -1 : 1, m: r.m });
    }
    yield;
    const l = lines.reduce((x, y) => (y.m > (x?.m ?? 0) ? y : x), lines[0]);
    if (l && l.m >= minGood && fits(judge(a, ca, ma, b, cb, mb, l.l, x0, l.rel, tol, iv, cost), minGood)) break;
  }

  // 3. The rates of the longest lines (one a bin over the logs apart), and at each every offset the whole logs vote for.
  lines.sort((x, y) => y.m - x.m);
  const span = Math.max(a.t[na - 1] - a.t[0], b.t[nb - 1] - b.t[0]);
  const rates: number[] = [];
  const judged: Judged[] = [];
  const add = (l: Line, rel: number) => {
    let next = l;
    for (let k = 0; k < 3; k++) next = refit(a, b, matchLine(a, ca, b, cb, 0, na, next, x0, rel, tol).mt, next, x0);
    const r = judge(a, ca, ma, b, cb, mb, next, x0, rel, tol, iv, cost);
    if (judged.some((q) => q.rel === r.rel && Math.abs(q.at - r.at) < tol && Math.abs(q.rate - r.rate) * span < tol)) return;
    judged.push(r);
  };
  for (const s of lines) {
    if (rates.length >= RATES || (minEdges > SMALL && judged.some((q) => fits(q, minGood)))) break;
    if (rates.some((r) => Math.abs(r - s.l.rate) * span < 2 * tol)) continue;
    rates.push(s.l.rate);
    add(s.l, s.rel);
    const scaled = mapped(a, 0, na, { at: x0, rate: s.l.rate }, x0);
    const vote = yield* voteJob(scaled, b, voteRows(na, 512), iv, OFFSETS, cost);
    for (const p of vote.picked) {
      add({ at: x0 + (p.bin + 0.5) * iv, rate: s.l.rate }, p.rel ? -1 : 1);
      yield;
    }
    for (const p of markOffsets(scaled, ma, b, mb, dh, tol)) {
      add({ at: x0 + p.d, rate: s.l.rate }, p.rel);
      yield;
    }
  }
  return decide(judged, a, ma, dh, tol, minGood);
}
