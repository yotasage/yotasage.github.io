// The pairs and clocks stage of the INL & DNL analyser (step L3b of docs/inl-dnl/milestones.md; D18, D19;
// research-steps.md §9): the clock of one log against another from their edges (a vote on the edge time differences,
// the best peaks refined by matching each edge to the nearest edge of the other log, the offset as the median of the
// matched differences, a rate only when it is significant and moves the alignment by more than half a reading; the
// header clocks with a typed offset when the edges cannot be matched; on a staircase that repeats, where pairings whole
// runs apart match alike, the one nearest the header clocks), the P/N pair suggestion (coinciding edges and
// levels that mirror or follow each other), P and N visits paired by time on the corrected clock, and per paired visit
// the differential (P − N) and common mode ((P + N)/2) from readings paired in time over the overlap of the two visits,
// with the per-code inputs of both D18 results (matched in time and pooled separately). The pair uses P's code numbering.
// Framework-free. The vote is O(512 × edges) and the pairing linear in the readings (on the owner's A3/B3 1.2–2.5 s and
// 0.5–1.2 s), so `pairJob` and `fitClockJob` are generators that yield their progress after a bounded amount of work (BL514,
// as the steps stage's L5 slicing) for the worker to drive in slices; `analysePair` and `fitClock` run them to the end.
import type { LevelsResult } from './levelTypes';
import type {
  ClockCandidate, ClockFit, ClockSettings, LevelRelation, PairCode, PairedVisit, PairProgress, PairResult, PairSettings, PairSide, PairSuggestion,
} from './pairTypes';
import { median, medianSigma } from './robust';
import { maskBits } from './selection';
import { VISIT_EXCLUDED, type LogClock, type LogView, type StepsResult } from './types';

export const DEFAULT_CLOCK_SETTINGS: Readonly<ClockSettings> = Object.freeze({
  maxVoteEdges: 512, candidates: 8, matchIntervals: 5, minMatchShare: 0.5, rate: 'auto', fallbackOffsetMs: 0,
} as ClockSettings);

export const DEFAULT_PAIR_SETTINGS: Readonly<PairSettings> = Object.freeze({
  clock: {}, useClock: null, relation: 'auto', pairWithin: 0.5, minPaired: 3, clipSigma: 5,
} as PairSettings);

/** Two matched steps agree in size when their sizes (relative to each log's median step) differ by at most this share. */
const SIZE_AGREEMENT = 0.15;
/** Share of matched edges with one sign relation for the relation to count as `same` or `opposite`. */
const RELATION_SHARE = 0.9;
/** D18: the pair is suggested when at least this share of the smaller edge count coincides … */
const SUGGEST_COINCIDE = 0.8;
/** … and this share of the paired visits' levels follow one relation. */
const SUGGEST_RELATION = 0.9;

/** A step of at least this many median steps is a large one (the reset of a sawtooth). */
const LARGE_STEP = 3;
/** Share of the best offset's matched edges (and coinciding large steps) the pairing nearest the header clocks may lack.
 *  Its limit: on a log of over 1/share = 10 000 runs, a header clock off by whole runs loses less than this and wins. */
const NEAR_SLACK = 1e-4;

/** Work between two yields of the clock fit, in the vote's edge comparisons (13–25 ms on A3/B3; BL514), and vote keys
 *  ranked between two yields (about 16 ms). */
const CLOCK_SLICE = 1 << 21;
const KEY_SLICE = 1 << 20;
/** The clock fit's other work in vote comparisons (7–11 ns each on A3/B3), for the share done only: per edge of an edge
 *  list (filter, sort, median), per vote key ranked, and per edge of the two logs of a refined peak (two matchings, two
 *  medians; the pairing nearest the header clocks and the offset and rate count as one each). */
const LIST_WORK = 10;
const KEY_WORK = 2;
const REFINE_WORK = 3;
/** Share of the pairs stage's work that is the clock fit (A3/B3: 1.8–2.5 s of 2.4–3.3 s), and readings paired between
 *  two yields. */
const CLOCK_SHARE = 0.7;
const PAIR_SLICE = 1 << 16;

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** A view's times on the reference clock (D19), as `alignedTimes` in logs.ts (kept here so the stage needs no reader). */
export function correctedTimes(view: LogView, clock: LogClock): Float64Array {
  const t = view.tMs;
  const out = new Float64Array(view.n);
  const ref = clock.refMs ?? (view.n ? t[0] : 0);
  const r = clock.ratePpm * 1e-6;
  for (let i = 0; i < view.n; i++) out[i] = t[i] + clock.offsetMs + r * (t[i] - ref);
  return out;
}

interface EdgeList {
  t: Float64Array;
  /** Signed step ÷ the median |step|. */
  s: Float64Array;
}

/** The observed (not placed) edges in time order, steps relative to the median step. */
function edgeList(steps: StepsResult): EdgeList {
  const es = steps.edges.filter((e) => !e.placed && Number.isFinite(e.tMs) && Number.isFinite(e.stepV) && e.stepV !== 0).sort((a, b) => a.tMs - b.tMs);
  const t = new Float64Array(es.length);
  const s = new Float64Array(es.length);
  const mag = new Float64Array(es.length);
  es.forEach((e, i) => {
    t[i] = e.tMs;
    s[i] = e.stepV;
    mag[i] = Math.abs(e.stepV);
  });
  const m = es.length ? median(mag, es.length) : 1;
  for (let i = 0; i < s.length; i++) s[i] /= m || 1;
  return { t, s };
}

interface Matches {
  ia: Int32Array;
  ib: Int32Array;
  m: number;
}

/** Each edge of `a` matched to the nearest edge of `b` near `a + d` (within `tol`), one to one (the closer one wins). */
function matchEdges(a: EdgeList, b: EdgeList, d: number, tol: number): Matches {
  const ia = new Int32Array(a.t.length);
  const ib = new Int32Array(a.t.length);
  let m = 0;
  let j = 0;
  const nb = b.t.length;
  for (let i = 0; i < a.t.length; i++) {
    const target = a.t[i] + d;
    while (j + 1 < nb && b.t[j + 1] <= target) j++;
    let k = j;
    if (j + 1 < nb && Math.abs(b.t[j + 1] - target) < Math.abs(b.t[j] - target)) k = j + 1;
    if (!nb || !(Math.abs(b.t[k] - target) <= tol)) continue;
    if (m > 0 && ib[m - 1] === k) {
      if (Math.abs(b.t[k] - target) < Math.abs(b.t[k] - (a.t[ia[m - 1]] + d))) ia[m - 1] = i;
      continue;
    }
    ia[m] = i;
    ib[m] = k;
    m++;
  }
  return { ia, ib, m };
}

/** The vote's counts by key (bin × 2 + sign relation), in a typed array when the keys span at most 2²³ values, and the
 *  keys in the order first seen (the order a Map iterates in, so ties break as they did). Yields after every
 *  `CLOCK_SLICE` comparisons, counting the reference edges done and the comparisons in `at`. */
function* voteDiffs(a: EdgeList, b: EdgeList, stride: number, iv: number, at: { rows: number; work: number }): Generator<void, { keys: number[]; count: (key: number) => number }, void> {
  const na = a.t.length;
  const nb = b.t.length;
  const bt = b.t;
  const bs = b.s;
  const lo = Math.floor((bt[0] - a.t[na - 1]) / iv) * 2;
  const size = Math.floor((bt[nb - 1] - a.t[0]) / iv) * 2 + 2 - lo;
  const keys: number[] = [];
  const arr = size > 0 && size <= 1 << 23 ? new Uint32Array(size) : null;
  const map = arr ? null : new Map<number, number>();
  let since = 0;
  for (let q = 0; q < na; q += stride) {
    const i = Math.floor(q);
    const ta = a.t[i];
    const sa = a.s[i] > 0;
    for (let j0 = 0; j0 < nb;) {
      const j1 = Math.min(nb, j0 + CLOCK_SLICE - since);
      if (arr) {
        for (let j = j0; j < j1; j++) {
          const key = Math.floor((bt[j] - ta) / iv) * 2 + ((bs[j] > 0) === sa ? 0 : 1);
          if (arr[key - lo]++ === 0) keys.push(key);
        }
      } else {
        for (let j = j0; j < j1; j++) {
          const key = Math.floor((bt[j] - ta) / iv) * 2 + ((bs[j] > 0) === sa ? 0 : 1);
          const c = map!.get(key);
          if (c === undefined) keys.push(key);
          map!.set(key, (c ?? 0) + 1);
        }
      }
      since += j1 - j0;
      at.work += j1 - j0;
      j0 = j1;
      if (since >= CLOCK_SLICE) {
        since = 0;
        yield;
      }
    }
    at.rows++;
  }
  const count = arr ? (key: number) => (key >= lo && key < lo + size ? arr[key - lo] : 0) : (key: number) => map!.get(key) ?? 0;
  return { keys, count };
}

function medianDiff(a: EdgeList, b: EdgeList, mt: Matches): number {
  const y = new Float64Array(mt.m);
  for (let q = 0; q < mt.m; q++) y[q] = b.t[mt.ib[q]] - a.t[mt.ia[q]];
  return median(y, mt.m);
}

/** A vote peak refined: matched twice (around the bin, then around the median difference), scored by agreeing edges. */
function refine(a: EdgeList, b: EdgeList, d0: number, votes: number, tol: number, iv: number): { cand: ClockCandidate; mt: Matches } {
  let mt = matchEdges(a, b, d0, tol);
  let d = mt.m ? medianDiff(a, b, mt) : d0;
  mt = matchEdges(a, b, d, tol);
  if (mt.m) d = medianDiff(a, b, mt);
  let same = 0;
  for (let q = 0; q < mt.m; q++) if (Math.sign(a.s[mt.ia[q]]) === Math.sign(b.s[mt.ib[q]])) same++;
  const relation: 'same' | 'opposite' = same * 2 >= mt.m ? 'same' : 'opposite';
  let agree = 0;
  let ss = 0;
  for (let q = 0; q < mt.m; q++) {
    const sa = a.s[mt.ia[q]];
    const sb = b.s[mt.ib[q]];
    const isSame = Math.sign(sa) === Math.sign(sb);
    const ra = Math.abs(sa);
    const rb = Math.abs(sb);
    if (isSame === (relation === 'same') && Math.abs(ra - rb) <= SIZE_AGREEMENT * Math.max(ra, rb)) agree++;
    const e = (b.t[mt.ib[q]] - a.t[mt.ia[q]] - d) / iv;
    ss += e * e;
  }
  return { cand: { aheadMs: d, votes, matched: mt.m, agree, relation, rmsReadings: mt.m ? Math.sqrt(ss / mt.m) : NaN }, mt };
}

/** The large steps of a list. */
function largeEdges(e: EdgeList): EdgeList {
  let n = 0;
  for (let i = 0; i < e.s.length; i++) if (Math.abs(e.s[i]) >= LARGE_STEP) n++;
  const t = new Float64Array(n);
  const s = new Float64Array(n);
  n = 0;
  for (let i = 0; i < e.s.length; i++) {
    if (Math.abs(e.s[i]) >= LARGE_STEP) {
      t[n] = e.t[i];
      s[n++] = e.s[i];
    }
  }
  return { t, s };
}

/** Matched pairs in which both steps are large. */
function largeMatched(a: EdgeList, b: EdgeList, mt: Matches): number {
  let n = 0;
  for (let q = 0; q < mt.m; q++) if (Math.abs(a.s[mt.ia[q]]) >= LARGE_STEP && Math.abs(b.s[mt.ib[q]]) >= LARGE_STEP) n++;
  return n;
}

/**
 * The pairing nearest the header clocks (`dh`: other − ref), or null when it is not as good as `best`. A staircase that
 * repeats matches alike at offsets whole runs apart: the ordinary steps coincide at every one, and how well their sizes
 * agree follows the phase of the meters' readings against the steps, not the pairing (the owner's A3/B3: 60 to 100 %
 * of a 4 h stretch at any offset). Only the ends of the logs tell such offsets apart, so the large steps of the two
 * logs are matched around the header clocks, and that pairing is taken when it matches as many edges and as many
 * large steps as the best one (less `NEAR_SLACK`).
 */
function nearHeader(a: EdgeList, b: EdgeList, best: { cand: ClockCandidate; mt: Matches }, dh: number, tol: number, iv: number): { cand: ClockCandidate; mt: Matches } | null {
  const la = largeEdges(a);
  const lb = largeEdges(b);
  const nl = Math.min(la.t.length, lb.t.length);
  if (nl < 3) return null;
  const gaps = new Float64Array(la.t.length - 1);
  for (let i = 0; i < gaps.length; i++) gaps[i] = la.t[i + 1] - la.t[i];
  const period = median(gaps, gaps.length);
  if (!(Math.abs(best.cand.aheadMs - dh) > period / 2)) return null;
  const lm = matchEdges(la, lb, dh, period / 2);
  if (lm.m * 2 < nl) return null;
  const r = refine(a, b, medianDiff(la, lb, lm), 0, tol, iv);
  const c = r.cand;
  if (c.relation !== best.cand.relation || !(Math.abs(c.aheadMs - dh) < Math.abs(best.cand.aheadMs - dh) - period / 2)) return null;
  const lBest = largeMatched(a, b, best.mt);
  if (c.matched < best.cand.matched - Math.ceil(NEAR_SLACK * best.cand.matched)) return null;
  if (largeMatched(a, b, r.mt) < lBest - Math.ceil(NEAR_SLACK * lBest)) return null;
  return r;
}

/**
 * D19: the clock of `other` onto the clock of `ref` from their edges (research-steps.md §9, steps 1–2), or the header
 * clocks with `fallbackOffsetMs` when too few edges match. A sliced job (BL514): yields its progress after the edge
 * lists, after every `CLOCK_SLICE` comparisons of the vote and `KEY_SLICE` keys ranked, after each refined peak, and
 * last with `frac` 1.
 */
export function* fitClockJob(ref: { view: LogView; steps: StepsResult }, other: { view: LogView; steps: StepsResult }, settings: Partial<ClockSettings> = {}): Generator<PairProgress, ClockFit, void> {
  const t0 = now();
  const cs: ClockSettings = { ...DEFAULT_CLOCK_SETTINGS, ...settings };
  // The share done: work in vote comparisons over an estimate of the whole, which is known better as the fit goes on.
  const cost = { rows: 0, work: LIST_WORK * (ref.steps.edges.length + other.steps.edges.length) };
  let total = cost.work;
  let rows = 0;
  let frac = 0;
  const progress = (): PairProgress => {
    frac = Math.max(frac, Math.min(1, cost.work / total));
    return { phase: 'clock', done: cost.rows, of: rows, frac };
  };
  const a = edgeList(ref.steps);
  const b = edgeList(other.steps);
  const refineWork = REFINE_WORK * (a.t.length + b.t.length);
  const iv = Math.max(ref.view.intervalMs || 0, other.view.intervalMs || 0) || 1000;
  const tol = cs.matchIntervals * iv;
  const minEdges = Math.min(a.t.length, b.t.length);
  const fit: ClockFit = {
    method: 'header', clock: { offsetMs: cs.fallbackOffsetMs, ratePpm: 0, refMs: null, auto: false }, aheadMs: -cs.fallbackOffsetMs,
    edges: { ref: a.t.length, other: b.t.length, matched: 0, share: 0 }, vote: { binMs: iv, peak: 0, next: 0 }, candidates: [],
    relation: 'mixed', diffMs: { median: NaN, min: NaN, max: NaN }, rate: { ppm: 0, sePpm: NaN, significant: false, shiftReadings: 0, kept: false },
    residual: { rmsReadings: NaN, maxReadings: NaN, offsetOnlyRms: NaN }, notes: [], ms: 0,
  };
  const finish = function* (): Generator<PairProgress, ClockFit, void> {
    fit.ms = now() - t0;
    frac = 1;
    yield { phase: 'clock', done: rows, of: rows, frac };
    return fit;
  };
  const header = (why: string) => {
    fit.notes.push(`${why}: header clocks, typed offset`);
    return finish();
  };
  const stride = Math.max(1, a.t.length / cs.maxVoteEdges);
  for (let q = 0; q < a.t.length; q += stride) rows++;
  if (minEdges < 3) return yield* header(`too few edges to match (${a.t.length} and ${b.t.length})`);
  // The vote's keys span at most the two logs' time differences in bins, two relations each.
  const keySpan = 2 * ((b.t[b.t.length - 1] - a.t[0] - (b.t[0] - a.t[a.t.length - 1])) / iv + 2);
  total = cost.work + rows * b.t.length + KEY_WORK * Math.min(rows * b.t.length, keySpan) + refineWork * (cs.candidates + 2);
  yield progress();

  // 1. Vote on every difference (a sample of the reference's edges against all of the other's), by sign relation.
  const vote = voteDiffs(a, b, stride, iv, cost);
  let vr = vote.next();
  for (; !vr.done; vr = vote.next()) yield progress();
  const votes = vr.value as { keys: number[]; count: (key: number) => number };
  // A bin with its better neighbour (a true offset straddles two bins); the best few, distinct, kept in order.
  const K = cs.candidates * 3;
  const top: Array<{ merged: number; bin: number; rel: number }> = [];
  const keys = votes.keys;
  const keysFrom = cost.work;
  total = keysFrom + KEY_WORK * keys.length + refineWork * (cs.candidates + 2);
  for (let k = 0; k < keys.length; k++) {
    if (k > 0 && k % KEY_SLICE === 0) {
      cost.work = keysFrom + KEY_WORK * k;
      yield progress();
    }
    const key = keys[k];
    const v = votes.count(key);
    const rel = ((key % 2) + 2) % 2;
    const bin = (key - rel) / 2;
    const merged = v + Math.max(votes.count((bin - 1) * 2 + rel), votes.count((bin + 1) * 2 + rel));
    if (top.length === K && merged <= top[K - 1].merged) continue;
    let at = top.length;
    while (at > 0 && top[at - 1].merged < merged) at--;
    top.splice(at, 0, { merged, bin, rel });
    if (top.length > K) top.pop();
  }
  const picked: typeof top = [];
  for (const e of top) {
    if (picked.length >= cs.candidates) break;
    if (picked.some((p) => p.rel === e.rel && Math.abs(p.bin - e.bin) <= 1)) continue;
    picked.push(e);
  }
  fit.vote.peak = picked.length ? picked[0].merged : 0;
  fit.vote.next = top.find((e) => picked.length && Math.abs(e.bin - picked[0].bin) > 1)?.merged ?? 0;
  cost.work = keysFrom + KEY_WORK * keys.length;
  total = cost.work + refineWork * (picked.length + 2);
  yield progress();

  // 2. Refine each peak; the best matches the most edges that agree in sign relation and size.
  let best: { cand: ClockCandidate; mt: Matches } | null = null;
  const score = (c: ClockCandidate) => c.matched + c.agree;
  for (const e of picked) {
    const r = refine(a, b, (e.bin + 0.5) * iv, e.merged, tol, iv);
    cost.work += refineWork;
    yield progress();
    if (fit.candidates.some((c) => Math.abs(c.aheadMs - r.cand.aheadMs) < iv / 2)) continue;
    fit.candidates.push(r.cand);
    if (!best || score(r.cand) > score(best.cand) || (score(r.cand) === score(best.cand) && r.cand.rmsReadings < best.cand.rmsReadings)) best = r;
  }
  fit.candidates.sort((x, y) => score(y) - score(x));
  if (!best || best.cand.matched < cs.minMatchShare * minEdges) {
    return yield* header(`only ${best?.cand.matched ?? 0} of ${minEdges} edges match at the best offset`);
  }
  const voted = best.cand;
  const second = fit.candidates.find((c) => c !== voted);
  if (second && score(second) >= 0.9 * score(best.cand)) {
    fit.notes.push(`ambiguous: an offset ${((second.aheadMs - best.cand.aheadMs) / 1000).toFixed(1)} s away matches ${second.matched} edges against ${best.cand.matched}`);
  }

  // 2b. A staircase that repeats: the pairing nearest the header clocks when it is as good.
  const near = nearHeader(a, b, best, -cs.fallbackOffsetMs, tol, iv);
  cost.work += refineWork;
  yield progress();
  if (near) {
    const c = near.cand;
    const rel = c.relation === 'same' ? 0 : 1;
    const bin = Math.floor(c.aheadMs / iv);
    c.votes = votes.count(bin * 2 + rel) + Math.max(votes.count((bin - 1) * 2 + rel), votes.count((bin + 1) * 2 + rel));
    fit.notes.push(`the staircase repeats: of the offsets whole runs apart that match alike, the one nearest the header clocks is used, ${((c.aheadMs - best.cand.aheadMs) / 1000).toFixed(1)} s from the one whose step sizes agree most (${c.matched} edges match against ${best.cand.matched})`);
    fit.candidates = [c, ...fit.candidates.filter((x) => Math.abs(x.aheadMs - c.aheadMs) >= iv / 2)];
    best = near;
  }

  // 3. Offset (median) and rate (least squares of t_other − t_ref against t_ref, centred).
  const { mt } = best;
  const m = mt.m;
  const x = new Float64Array(m);
  const y = new Float64Array(m);
  let xm = 0;
  let ym = 0;
  let opposite = 0;
  for (let q = 0; q < m; q++) {
    x[q] = a.t[mt.ia[q]];
    y[q] = b.t[mt.ib[q]] - x[q];
    xm += x[q];
    ym += y[q];
    if (Math.sign(a.s[mt.ia[q]]) !== Math.sign(b.s[mt.ib[q]])) opposite++;
  }
  xm /= m;
  ym /= m;
  const ys = y.slice();
  const c0 = median(ys, m);
  let yMin = Infinity;
  let yMax = -Infinity;
  let sxx = 0;
  let sxy = 0;
  let ss0 = 0;
  let max0 = 0;
  for (let q = 0; q < m; q++) {
    const dx = x[q] - xm;
    sxx += dx * dx;
    sxy += dx * (y[q] - ym);
    const e0 = (y[q] - c0) / iv;
    ss0 += e0 * e0;
    max0 = Math.max(max0, Math.abs(e0));
    yMin = Math.min(yMin, y[q]);
    yMax = Math.max(yMax, y[q]);
  }
  const s = m >= 3 && sxx > 0 ? sxy / sxx : 0;
  let ss1 = 0;
  let max1 = 0;
  for (let q = 0; q < m; q++) {
    const e = (y[q] - ym - s * (x[q] - xm)) / iv;
    ss1 += e * e;
    max1 = Math.max(max1, Math.abs(e));
  }
  const se = m >= 3 && sxx > 0 ? Math.sqrt((ss1 * iv * iv) / (m - 2) / sxx) : NaN;
  const ov = other.view;
  const span = ov.n > 1 ? ov.tMs[ov.n - 1] - ov.tMs[0] : 0;
  const shift = (Math.abs(s) * span) / iv;
  const significant = se > 0 && Math.abs(s) > 3 * se;
  const kept = cs.rate === 'auto' && significant && shift > 0.5;
  fit.method = 'edges';
  fit.edges.matched = m;
  fit.edges.share = m / minEdges;
  fit.relation = opposite >= RELATION_SHARE * m ? 'opposite' : m - opposite >= RELATION_SHARE * m ? 'same' : 'mixed';
  fit.diffMs = { median: c0, min: yMin, max: yMax };
  fit.rate = { ppm: s * 1e6, sePpm: se * 1e6, significant, shiftReadings: shift, kept };
  fit.residual = kept ? { rmsReadings: Math.sqrt(ss1 / m), maxReadings: max1, offsetOnlyRms: Math.sqrt(ss0 / m) } : { rmsReadings: Math.sqrt(ss0 / m), maxReadings: max0, offsetOnlyRms: Math.sqrt(ss0 / m) };
  if (kept) {
    // t_other = t_ref·(1 + s) + ym − s·xm, inverted about the other clock's time at the centre (xm + ym).
    fit.clock = { offsetMs: -ym, ratePpm: (1 / (1 + s) - 1) * 1e6, refMs: xm + ym, auto: true };
    fit.aheadMs = ym;
  } else {
    fit.clock = { offsetMs: -c0, ratePpm: 0, refMs: null, auto: true };
    fit.aheadMs = c0;
  }
  if (fit.residual.rmsReadings > 1) fit.notes.push(`residual ${fit.residual.rmsReadings.toFixed(2)} readings rms: the logs may not be one staircase, or a meter skipped readings`);
  return yield* finish();
}

/** D19 in one call (tests, the harness; the worker drives `fitClockJob` in slices). */
export function fitClock(ref: { view: LogView; steps: StepsResult }, other: { view: LogView; steps: StepsResult }, settings: Partial<ClockSettings> = {}): ClockFit {
  const job = fitClockJob(ref, other, settings);
  for (;;) {
    const r = job.next();
    if (r.done) return r.value as ClockFit;
  }
}

/** Standard error of a mean by batch means (b = ⌈√n⌉), never below σ/√n. */
function batchSe(x: Float64Array, n: number, sigma: number): number {
  const white = sigma / Math.sqrt(n);
  const b = Math.ceil(Math.sqrt(n));
  const m = Math.floor(n / b);
  if (m < 2) return white;
  let sum = 0;
  let sum2 = 0;
  for (let q = 0; q < m; q++) {
    let acc = 0;
    for (let i = q * b; i < (q + 1) * b; i++) acc += x[i];
    const bm = acc / b;
    sum += bm;
    sum2 += bm * bm;
  }
  const v = Math.max(0, (sum2 - (sum * sum) / m) / (m - 1));
  return Math.max(white, Math.sqrt(v / m));
}

interface Scratch {
  pv: Float64Array;
  nv: Float64Array;
  d: Float64Array;
  c: Float64Array;
  w: Float64Array;
  idx: Int32Array;
  lag: Int32Array;
  skew: Float64Array;
}

/**
 * Readings of P's settled range [ps, pe) paired with N's [ns, ne) by time (N's corrected times `tn`), nearest within
 * `within` ms, one to one; the paired visit's statistics, or null with fewer than `minPaired` pairs.
 */
function pairReadings(
  p: LogView, keepP: Uint8Array, ps: number, pe: number, n: LogView, keepN: Uint8Array, tn: Float64Array, ns: number, ne: number,
  within: number, minPaired: number, clipSigma: number, sc: Scratch,
): Omit<PairedVisit, 'p' | 'n' | 'pLevel' | 'nLevel' | 'code' | 'pRun' | 'dominant' | 'consistent'> | null {
  const tp = p.tMs;
  let k = ns;
  let last = -1;
  let m = 0;
  for (let i = ps; i < pe; i++) {
    const t = tp[i];
    while (k + 1 < ne && tn[k + 1] <= t) k++;
    let j = k;
    if (j + 1 < ne && Math.abs(tn[j + 1] - t) < Math.abs(tn[j] - t)) j++;
    const dt = Math.abs(tn[j] - t);
    if (!(dt <= within) || j <= last) continue;
    last = j;
    const a = p.values[i];
    const b = n.values[j];
    if (!keepP[i] || !keepN[j] || Number.isNaN(a) || Number.isNaN(b)) continue;
    sc.pv[m] = a;
    sc.nv[m] = b;
    sc.idx[m] = i;
    sc.lag[m] = j - i;
    sc.skew[m] = dt;
    m++;
  }
  if (m < minPaired) return null;
  // Clip by the robust scale of the difference and of the common mode.
  for (let q = 0; q < m; q++) sc.w[q] = sc.pv[q] - sc.nv[q];
  const rd = medianSigma(sc.w, m);
  for (let q = 0; q < m; q++) sc.w[q] = (sc.pv[q] + sc.nv[q]) / 2;
  const rc = medianSigma(sc.w, m);
  let u = 0;
  for (let q = 0; q < m; q++) {
    const d = sc.pv[q] - sc.nv[q];
    const c = (sc.pv[q] + sc.nv[q]) / 2;
    if ((rd.sigma > 0 && Math.abs(d - rd.median) > clipSigma * rd.sigma) || (rc.sigma > 0 && Math.abs(c - rc.median) > clipSigma * rc.sigma)) continue;
    sc.d[u] = d;
    sc.c[u] = c;
    sc.pv[u] = sc.pv[q];
    sc.nv[u] = sc.nv[q];
    u++;
  }
  if (u < minPaired) return null;
  let sp = 0;
  let sn = 0;
  for (let q = 0; q < u; q++) {
    sp += sc.pv[q];
    sn += sc.nv[q];
  }
  const pm = sp / u;
  const nm = sn / u;
  let vpp = 0;
  let vnn = 0;
  let vpn = 0;
  for (let q = 0; q < u; q++) {
    const a = sc.pv[q] - pm;
    const b = sc.nv[q] - nm;
    vpp += a * a;
    vnn += b * b;
    vpn += a * b;
  }
  const den = u > 1 ? u - 1 : 1;
  const pSigma = Math.sqrt(vpp / den);
  const nSigma = Math.sqrt(vnn / den);
  const diffSigma = Math.sqrt(Math.max(0, vpp + vnn - 2 * vpn) / den);
  const cmSigma = Math.sqrt(Math.max(0, vpp + vnn + 2 * vpn) / den) / 2;
  const lags = new Float64Array(m);
  for (let q = 0; q < m; q++) lags[q] = sc.lag[q];
  const lag = median(lags, m);
  return {
    pFrom: sc.idx[0], pTo: sc.idx[m - 1] + 1, lag: Math.round(lag), skewMs: median(sc.skew, m), startMs: tp[sc.idx[0]], endMs: tp[sc.idx[m - 1]],
    count: u, clipped: m - u, diff: pm - nm, diffSigma, diffSe: batchSe(sc.d, u, diffSigma), cm: (pm + nm) / 2, cmSigma, cmSe: batchSe(sc.c, u, cmSigma),
    pMean: pm, pSigma, nMean: nm, nSigma, r: vpp > 0 && vnn > 0 ? vpn / Math.sqrt(vpp * vnn) : NaN,
  };
}

/** The relation of the levels from the paired visits: the most common k_P + k_N (mirror) or k_N − k_P (follow). */
export function levelRelation(pairs: ReadonlyArray<Pick<PairedVisit, 'pLevel' | 'nLevel'>>, nLevels: number): LevelRelation {
  const sums = new Map<number, number>();
  const diffs = new Map<number, number>();
  let total = 0;
  for (const q of pairs) {
    if (q.pLevel < 0 || q.nLevel < 0) continue;
    total++;
    sums.set(q.pLevel + q.nLevel, (sums.get(q.pLevel + q.nLevel) ?? 0) + 1);
    diffs.set(q.nLevel - q.pLevel, (diffs.get(q.nLevel - q.pLevel) ?? 0) + 1);
  }
  if (!total) return { kind: 'mirror', constant: nLevels - 1, pairs: 0, share: 0, from: 'assumed' };
  const mode = (mp: Map<number, number>) => [...mp].reduce((x, y) => (y[1] > x[1] ? y : x), [0, -1]);
  const [sk, sv] = mode(sums);
  const [dk, dv] = mode(diffs);
  return sv >= dv ? { kind: 'mirror', constant: sk, pairs: total, share: sv / total, from: 'pairs' } : { kind: 'follow', constant: dk, pairs: total, share: dv / total, from: 'pairs' };
}

const expectedN = (rel: LevelRelation, k: number) => (rel.kind === 'mirror' ? rel.constant - k : k + rel.constant);

function isDominant(lv: LevelsResult, visit: number): { run: number; dominant: boolean } {
  const a = lv.visits[visit];
  const run = a ? a.run : -1;
  return { run, dominant: !!a && a.role === 'run' && run >= 0 && !!lv.runClasses[lv.runs[run].dwellClass]?.dominant };
}

/**
 * D18 and D19 for two logs marked P and N: N's clock fitted onto P's (or `useClock`), the pair suggestion, the visits
 * paired by time with their differential and common mode from paired readings, and per code (P's numbering) the
 * matched result and the pooled-separately inputs. A sliced job (BL514): the clock fit's progress as `CLOCK_SHARE` of
 * the whole, then a yield after every `PAIR_SLICE` readings paired, and last with `frac` 1.
 */
export function* pairJob(p: PairSide, n: PairSide, settings: Partial<PairSettings> = {}): Generator<PairProgress, PairResult, void> {
  const t0 = now();
  const st: PairSettings = { ...DEFAULT_PAIR_SETTINGS, ...settings, clock: { ...DEFAULT_PAIR_SETTINGS.clock, ...settings.clock } };
  const clockJob = fitClockJob(p, n, st.clock);
  let cr = clockJob.next();
  for (; !cr.done; cr = clockJob.next()) {
    const g = cr.value as PairProgress;
    yield { ...g, frac: CLOCK_SHARE * g.frac };
  }
  const fit = cr.value as ClockFit;
  const clock = st.useClock ?? fit.clock;
  const notes: string[] = [];
  if (st.useClock) notes.push('N\'s clock is typed, not the fit');
  const tn = correctedTimes(n.view, clock);
  const keep = (side: PairSide) => (side.mask ? maskBits(side.mask) : new Uint8Array(side.view.n).fill(1));
  const keepP = keep(p);
  const keepN = keep(n);
  const iv = Math.max(p.view.intervalMs || 0, n.view.intervalMs || 0) || 1000;
  const within = st.pairWithin * iv;
  const pv = p.steps.visits;
  const nv = n.steps.visits;
  let maxLen = 0;
  for (const v of pv) maxLen = Math.max(maxLen, v.settledEnd - v.settledStart);
  const sc: Scratch = {
    pv: new Float64Array(maxLen), nv: new Float64Array(maxLen), d: new Float64Array(maxLen), c: new Float64Array(maxLen), w: new Float64Array(maxLen),
    idx: new Int32Array(maxLen), lag: new Int32Array(maxLen), skew: new Float64Array(maxLen),
  };

  // Visits overlapping in time (settled ranges, N on P's clock), swept in time order.
  const nStart = (j: number) => tn[nv[j].settledStart];
  const nEnd = (j: number) => tn[nv[j].settledEnd - 1];
  const pairs: PairedVisit[] = [];
  const pairedN = new Uint8Array(nv.length);
  let j0 = 0;
  let since = 0;
  for (let i = 0; i < pv.length; i++) {
    if (since >= PAIR_SLICE) {
      since = 0;
      yield { phase: 'visits', done: i, of: pv.length, frac: CLOCK_SHARE + ((1 - CLOCK_SHARE) * i) / pv.length };
    }
    const a = pv[i];
    if (a.settledEnd - a.settledStart < st.minPaired || a.quality & VISIT_EXCLUDED) continue;
    const from = p.view.tMs[a.settledStart] - within;
    const to = p.view.tMs[a.settledEnd - 1] + within;
    while (j0 < nv.length && (nv[j0].settledEnd <= nv[j0].settledStart || nEnd(j0) < from)) j0++;
    for (let j = j0; j < nv.length; j++) {
      const b = nv[j];
      if (b.settledEnd - b.settledStart < st.minPaired || b.quality & VISIT_EXCLUDED) continue;
      if (nStart(j) > to) break;
      since += a.settledEnd - a.settledStart + b.settledEnd - b.settledStart;
      const r = pairReadings(p.view, keepP, a.settledStart, a.settledEnd, n.view, keepN, tn, b.settledStart, b.settledEnd, within, st.minPaired, st.clipSigma, sc);
      if (!r) continue;
      const { run, dominant } = isDominant(p.levels, i);
      pairs.push({ p: i, n: j, pLevel: p.levels.visits[i]?.level ?? -1, nLevel: n.levels.visits[j]?.level ?? -1, code: NaN, pRun: run, dominant, consistent: false, ...r });
      pairedN[j] = 1;
    }
  }

  const relation: LevelRelation = st.relation === 'auto'
    ? levelRelation(pairs, n.levels.levels.length)
    : { kind: st.relation.kind, constant: st.relation.constant, pairs: 0, share: NaN, from: 'typed' };
  if (relation.from === 'assumed') notes.push('no visits overlap in time: levels assumed mirrored, only the pooled-separately result exists');
  const pLevels = p.levels.levels;
  const nLevels = n.levels.levels;
  for (const q of pairs) {
    q.code = q.pLevel >= 0 ? pLevels[q.pLevel].code : NaN;
    q.consistent = q.pLevel >= 0 && q.nLevel === expectedN(relation, q.pLevel);
  }
  if (relation.from === 'typed') {
    const withLevels = pairs.filter((q) => q.pLevel >= 0 && q.nLevel >= 0);
    relation.pairs = withLevels.length;
    relation.share = withLevels.length ? withLevels.filter((q) => q.consistent).length / withLevels.length : NaN;
  }

  // Per code: the matched result over the dominant class's consistent pairs and the pooled-separately inputs.
  const byLevel: number[][] = pLevels.map(() => []);
  pairs.forEach((q, k) => {
    if (q.consistent) byLevel[q.pLevel].push(k);
  });
  const codes: PairCode[] = pLevels.map((lp, k) => {
    const nl = expectedN(relation, k);
    let w = 0;
    let sd = 0;
    let sc2 = 0;
    let vd = 0;
    let vc = 0;
    let used = 0;
    for (const qi of byLevel[k]) {
      const q = pairs[qi];
      if (!q.dominant) continue;
      w += q.count;
      sd += q.count * q.diff;
      sc2 += q.count * q.cm;
      vd += q.count * q.count * q.diffSe * q.diffSe;
      vc += q.count * q.count * q.cmSe * q.cmSe;
      used++;
    }
    const ln = nl >= 0 && nl < nLevels.length ? nLevels[nl] : null;
    const pooledOk = ln && Number.isFinite(lp.value) && Number.isFinite(ln.value);
    return {
      code: lp.code, pLevel: k, nLevel: ln ? nl : -1, pairs: byLevel[k],
      matched: used ? { diff: sd / w, diffSe: Math.sqrt(vd) / w, cm: sc2 / w, cmSe: Math.sqrt(vc) / w, used } : null,
      pooled: pooledOk ? {
        p: lp.value, pSe: lp.se, n: ln.value, nSe: ln.se, diff: lp.value - ln.value, diffSe: Math.hypot(lp.se, ln.se), cm: (lp.value + ln.value) / 2, cmSe: Math.hypot(lp.se, ln.se) / 2,
      } : null,
    };
  });

  const coincide = fit.method === 'edges' ? fit.edges.share : 0;
  const reasons: string[] = [];
  if (fit.method !== 'edges') reasons.push('the edges do not match');
  else reasons.push(`${fit.edges.matched} of ${Math.min(fit.edges.ref, fit.edges.other)} edges coincide (${(coincide * 100).toFixed(0)} %)`);
  if (relation.from === 'pairs') reasons.push(`levels ${relation.kind === 'mirror' ? `mirror (k ↔ ${relation.constant} − k)` : `follow (k ↔ k ${relation.constant >= 0 ? '+' : '−'} ${Math.abs(relation.constant)})`} in ${(relation.share * 100).toFixed(0)} % of ${relation.pairs} paired visits`);
  const suggestion: PairSuggestion = {
    suggested: fit.method === 'edges' && coincide >= SUGGEST_COINCIDE && relation.from === 'pairs' && relation.share >= SUGGEST_RELATION && relation.pairs >= 3,
    coincide, reasons,
  };

  const pairedP = new Uint8Array(pv.length);
  let pairedReadings = 0;
  for (const q of pairs) {
    pairedP[q.p] = 1;
    pairedReadings += q.count;
  }
  const countUnpaired = (vs: StepsResult['visits'], flags: Uint8Array, lv: LevelsResult) => vs.reduce((s, v, k) => s + (!flags[k] && v.n > 0 && (lv.visits[k]?.level ?? -1) >= 0 ? 1 : 0), 0);
  const res: PairResult = {
    settings: st, fit, clock, relation, suggestion, pairs, codes, pairedReadings,
    unpairedP: countUnpaired(pv, pairedP, p.levels), unpairedN: countUnpaired(nv, pairedN, n.levels), notes, ms: now() - t0,
  };
  yield { phase: 'visits', done: pv.length, of: pv.length, frac: 1 };
  return res;
}

/** D18 and D19 in one call (tests, the harness; the worker drives `pairJob` in slices). */
export function analysePair(p: PairSide, n: PairSide, settings: Partial<PairSettings> = {}): PairResult {
  const job = pairJob(p, n, settings);
  for (;;) {
    const r = job.next();
    if (r.done) return r.value as PairResult;
  }
}
