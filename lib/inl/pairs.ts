// The pairs and clocks stage of the INL & DNL analyser (step L3b of docs/inl-dnl/milestones.md; D18, D19;
// research-steps.md §9): the clock of one log against another from their edges (a vote on the edge time differences,
// the best peaks refined by matching each edge to the nearest edge of the other log, the offset as the median of the
// matched differences, a rate only when it is significant and moves the alignment by more than half a reading; the
// header clocks with a typed offset when the edges cannot be matched; on a staircase that repeats, where pairings whole
// runs apart match alike, the one nearest the header clocks), the P/N pair suggestion (coinciding edges and
// levels that mirror or follow each other), P and N visits paired by time on the corrected clock, and per paired visit
// the differential (P − N) and common mode ((P + N)/2) from readings paired in time over the overlap of the two visits,
// with the per-code inputs of both D18 results (matched in time and pooled separately). The pair uses P's code numbering.
// K1: the vote, edge lists and matching are in pairVote.ts, the checks of a staircase that repeats in pairRepeat.ts, and
// the clock is fitted onto the log whose readings start first (pairClocks.ts, BL242), so a swap of P and N keeps each
// log's correction; `PairResult.fit` is still N's clock onto P's. 
// K27d (BL704): a pair whose clocks' rates differ too much for one offset gets both from a search (pairRate.ts).
// K30 (BL714): a match is taken only when its edges say more than chance would let two unrelated logs' say (pairChance.ts).
// Framework-free. The vote is 512 × edges comparisons
// and the pairing linear in the readings (on the owner's A3/B3 1.2–2.5 s and 0.5–1.2 s), so `pairJob` and
// `fitClockJob` are generators that yield their progress after a bounded amount of work (BL514, as the steps stage's L5
// slicing) for the worker to drive in slices; `analysePair` and `fitClock` run them to the end.
// BL577: two logs stamped by a PC's clock (Instrument control's own files, `LogView.pcClock`) keep that clock (`knownClock`):
// no vote; the edges matched at it are reported as a fit's.
import type { LevelsResult } from './levelTypes';
import type {
  ClockCandidate, ClockFit, ClockSettings, LevelRelation, PairCode, PairedVisit, PairProgress, PairResult, PairSettings, PairSide, PairSuggestion,
} from './pairTypes';
import { clockReference, flipClockSettings, flipFit, IDENTITY_CLOCK, invertClock } from './pairClocks';
import { marksMatched, marksOf, nearHeader, wholeRuns } from './pairRepeat';
import { likelier, matchEvidenceJob, type Evidence } from './pairChance';
import { markOffsets, MAX_RATE, rateSearchJob, type RateSearch } from './pairRate';
import { edgeList, KEY_WORK, refine, voteJob, voteRows, type EdgeList, type Matches, type VoteResult } from './pairVote';
import { median, medianSigma } from './robust';
import { maskBits } from './selection';
import { VISIT_EXCLUDED, type LogClock, type LogView, type StepsResult } from './types';

export const DEFAULT_CLOCK_SETTINGS: Readonly<ClockSettings> = Object.freeze({
  maxVoteEdges: 512, candidates: 8, matchIntervals: 5, minMatchShare: 0.5, rate: 'auto', fallbackOffsetMs: 0,
} as ClockSettings);

export const DEFAULT_PAIR_SETTINGS: Readonly<PairSettings> = Object.freeze({
  clock: {}, useClock: null, relation: 'auto', pairWithin: 0.5, minPaired: 3, clipSigma: 5,
} as PairSettings);

/** Share of matched edges with one sign relation for the relation to count as `same` or `opposite`. */
const RELATION_SHARE = 0.9;
/** D18: the pair is suggested when at least this share of the smaller edge count coincides … */
const SUGGEST_COINCIDE = 0.8;
/** … and this share of the paired visits' levels follow one relation. */
const SUGGEST_RELATION = 0.9;

/** The clock fit's other work in vote comparisons (7–11 ns each on A3/B3), for the share done only: per edge of an edge
 *  list (filter, sort, median), per vote key ranked, and per edge of the two logs of a refined peak (two matchings, two
 *  medians; the pairing nearest the header clocks and the offset and rate count as one each). */
const LIST_WORK = 10;
const REFINE_WORK = 3;
/** Share of the pairs stage's work that is the clock fit (A3/B3: 1.8–2.5 s of 2.4–3.3 s), and readings paired between
 *  two yields. */
const CLOCK_SHARE = 0.7;
const PAIR_SLICE = 1 << 14;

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

/**
 * D19: the clock of `other` onto the clock of `ref` from their edges (research-steps.md §9, steps 1–2), or the header
 * clocks with `fallbackOffsetMs` when too few edges match. A sliced job (BL514): yields its progress after the edge
 * lists, after every `VOTE_SLICE` comparisons of the vote and `KEY_SLICE` keys ranked (pairVote.ts), after each refined peak, and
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
  const blank = { ...fit, edges: { ...fit.edges } };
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
  // BL577: two logs stamped by a PC's clock (Instrument control's own files) share it: the clock is known, no vote;
  // the edges matched at it are reported as a fit's would be.
  const known = knownClock(ref.view, other.view);
  if (known) {
    fit.known = 'pc-clock';
    fit.clock = known;
    fit.aheadMs = -known.offsetMs;
    if (minEdges < 3) {
      fit.notes.push(`too few edges to match (${a.t.length} and ${b.t.length}): the PC clocks`);
      return yield* finish();
    }
    total = cost.work + refineWork;
    const r = refine(a, b, -known.offsetMs, 0, tol, iv);
    cost.work += refineWork;
    yield progress();
    fit.candidates.push(r.cand);
    if (r.cand.matched < cs.minMatchShare * minEdges) fit.notes.push(`only ${r.cand.matched} of ${minEdges} edges match at the PC clocks`);
    else fromMatches(fit, a, b, r.mt, iv, other.view, cs, known);
    return yield* finish();
  }
  const sample = voteRows(a.t.length, cs.maxVoteEdges);
  rows = sample.length;
  if (minEdges < 3) return yield* header(`too few edges to match (${a.t.length} and ${b.t.length})`);
  // The vote's keys span at most the two logs' time differences in bins, two relations each.
  const keySpan = 2 * ((b.t[b.t.length - 1] - a.t[0] - (b.t[0] - a.t[a.t.length - 1])) / iv + 2);
  total = cost.work + rows * b.t.length + KEY_WORK * Math.min(rows * b.t.length, keySpan) + refineWork * (cs.candidates + 2);
  yield progress();

  // 1. Vote on every difference (a sample of the reference's edges against all of the other's), by sign relation; a bin
  //    with its better neighbour (a true offset straddles two bins); the best few, distinct, kept in order (pairVote.ts).
  const job = voteJob(a, b, sample, iv, cs.candidates, cost);
  let vr = job.next();
  for (; !vr.done; vr = job.next()) yield progress();
  const vote = vr.value as VoteResult;
  const picked = vote.picked;
  fit.vote.peak = vote.peak;
  fit.vote.next = vote.next;
  total = cost.work + refineWork * (picked.length + 2);
  yield progress();

  // 2. Refine each peak; the best matches the most edges that agree in sign relation and size.
  let best: { cand: ClockCandidate; mt: Matches } | null = null;
  const refined: Array<{ cand: ClockCandidate; mt: Matches }> = [];
  const score = (c: ClockCandidate) => c.matched + c.agree;
  // K30 (BL714): what a match says against chance (pairChance.ts).
  const spanOf = (v: LogView): [number, number] => [v.tMs[0], v.tMs[v.n - 1]];
  const [sa, sb] = [spanOf(ref.view), spanOf(other.view)];
  const dh = -cs.fallbackOffsetMs;
  const judge = function* (mt: Matches, relation: 'same' | 'opposite', leans = 2 * cs.matchIntervals): Generator<PairProgress, Evidence, void> {
    const job = matchEvidenceJob(a, sa, b, sb, mt, relation, iv, dh, leans);
    let q = job.next();
    for (; !q.done; q = job.next()) yield progress();
    cost.work += 2 * (a.t.length + b.t.length);
    return q.value as Evidence;
  };
  for (const e of picked) {
    const r = refine(a, b, (e.bin + 0.5) * iv, e.merged, tol, iv);
    cost.work += refineWork;
    yield progress();
    if (fit.candidates.some((c) => Math.abs(c.aheadMs - r.cand.aheadMs) < iv / 2)) continue;
    fit.candidates.push(r.cand);
    refined.push(r);
    if (!best || score(r.cand) > score(best.cand) || (score(r.cand) === score(best.cand) && r.cand.rmsReadings < best.cand.rmsReadings)) best = r;
  }
  fit.candidates.sort((x, y) => score(y) - score(x));
  // K27d (BL704): the rates may differ by more than one offset can follow; a rate is looked for then (pairRate.ts).
  const rateSearch = function* (): Generator<PairProgress, 'found' | 'unsure' | null, void> {
    if (cs.rate !== 'auto') return null;
    const job = rateSearchJob(a, b, iv, -cs.fallbackOffsetMs, cs.minMatchShare, cost);
    let q = job.next();
    for (; !q.done; q = job.next()) yield progress();
    const { found, unsureMs, note } = q.value as RateSearch;
    // K30: every rate within 2 % was tried, one a reading over the log apart.
    const e = found ? yield* judge(found.mt, found.rel, Math.max(2 * cs.matchIntervals, (2 * MAX_RATE * (sa[1] - sa[0])) / iv)) : null;
    if (e && !e.pass) {
      fit.notes.push(`${found!.good} edges match at a rate of ${((found!.rate - 1) * 1e6).toFixed(0)} ppm, too few to tell from chance`);
      return null;
    }
    if (found) {
      fit.notes = [];
      fromMatches(fit, a, b, found.mt, iv, other.view, cs, null);
      fit.chance = e!;
      fit.candidates = [{ aheadMs: fit.diffMs.median, votes: 0, matched: found.good, agree: found.good, relation: found.rel, rmsReadings: found.rms }];
      fit.notes.push(`the rate found by a search: ${found.good} edges match with ${found.misfit} misfits`);
    }
    if (note) fit.notes.push(note);
    return found ? 'found' : unsureMs > tol ? 'unsure' : null;
  };
  // 2a. The most edges within ±5 readings is not the likeliest match when the steps are short: another offset (of the
  //     vote's, or one that lets marks meet) is taken when its edges say much more.
  const ma = marksOf(a);
  const mb = marksOf(b);
  let said = best ? yield* judge(best.mt, best.cand.relation) : null;
  if (best && (!said!.pass || said!.cls < 0 || said!.met < 0.9 * said!.of)) {
    for (const p of markOffsets(a, ma, b, mb, dh, Math.min(tol, 1.5 * iv))) {
      if (refined.some((r) => Math.abs(r.cand.aheadMs - p.d) < iv)) continue;
      refined.push(refine(a, b, p.d, 0, tol, iv));
      cost.work += refineWork;
      yield progress();
    }
    let top = best;
    let topSaid = said!;
    for (const r of refined) {
      if (r.cand.matched < cs.minMatchShare * minEdges) continue;
      const e = yield* judge(r.mt, r.cand.relation);
      if (e.pass && (e.ln > topSaid.ln || !topSaid.pass)) [top, topSaid] = [r, e];
    }
    if (top !== best && topSaid.pass && (!said!.pass || topSaid.ln > said!.ln + likelier(said!.met))) {
      const c = top.cand;
      fit.notes.push(`an offset ${((c.aheadMs - best.cand.aheadMs) / 1000).toFixed(1)} s from the one with the most edges within ${cs.matchIntervals} readings is used: its edges meet far closer (${topSaid.met} of ${topSaid.of} where both logs run)`);
      fit.candidates = [c, ...fit.candidates.filter((x) => Math.abs(x.aheadMs - c.aheadMs) >= iv / 2)];
      best = top;
      said = topSaid;
    }
    yield progress();
  }
  if (!best || best.cand.matched < cs.minMatchShare * minEdges || !said!.pass) {
    if ((yield* rateSearch()) === 'found') return yield* finish();
    const few = !best || best.cand.matched < cs.minMatchShare * minEdges;
    return yield* header(few ? `only ${best?.cand.matched ?? 0} of ${minEdges} edges match at the best offset`
      : `${best!.cand.matched} of ${minEdges} edges match at the best offset, no better than two logs that share nothing would (${said!.met} of ${said!.of} meet closely, ln ${said!.ln.toFixed(1)} against ${said!.need.toFixed(1)}, classes ${said!.cls.toFixed(1)})`);
  }

  // 2b. A staircase that repeats: the pairing nearest the header clocks when it is as good (pairRepeat.ts).
  yield progress();
  const near = nearHeader(a, ma, b, mb, best, -cs.fallbackOffsetMs, tol, iv);
  cost.work += refineWork;
  yield progress();
  const nearSaid = near ? yield* judge(near.mt, near.cand.relation) : null;
  if (near && nearSaid!.pass) {
    const c = near.cand;
    c.votes = vote.votesAt(Math.floor(c.aheadMs / iv), c.relation === 'same' ? 0 : 1);
    fit.notes.push(`the staircase repeats: of the offsets whole runs apart that match alike, the one nearest the header clocks is used, ${((c.aheadMs - best.cand.aheadMs) / 1000).toFixed(1)} s from the one whose step sizes agree most (${c.matched} edges match against ${best.cand.matched})`);
    fit.candidates = [c, ...fit.candidates.filter((x) => Math.abs(x.aheadMs - c.aheadMs) >= iv / 2)];
    refined.push(near);
    best = near;
    said = nearSaid;
  }
  // Another offset as good is ambiguous, unless it pairs the same codes whole runs away (the log meets itself there)
  // or meets fewer of the marks (a sawtooth one code off matches every ordinary step but no reset).
  const sameTol = Math.min(2 * iv, ma.stepGap / 2) || iv;
  const bestMarks = marksMatched(ma, mb, best.mt, best.cand.relation);
  const rival = refined.filter((r) => Math.abs(r.cand.aheadMs - best!.cand.aheadMs) >= iv / 2 && score(r.cand) >= 0.9 * score(best!.cand)).sort((x, y) => score(y.cand) - score(x.cand))
    .find((r) => !wholeRuns(a, ma, r.cand.aheadMs - best!.cand.aheadMs, sameTol) && marksMatched(ma, mb, r.mt, r.cand.relation) >= 0.9 * bestMarks);
  if (rival) {
    fit.notes.push(`ambiguous: an offset ${((rival.cand.aheadMs - best.cand.aheadMs) / 1000).toFixed(1)} s away matches ${rival.cand.matched} edges against ${best.cand.matched}`);
  }
  yield progress();

  // 3. Offset (median) and rate (least squares of t_other − t_ref against t_ref, centred).
  fromMatches(fit, a, b, best.mt, iv, other.view, cs, null);
  fit.chance = said!;
  // K27d: a fit that leaves doubt (another offset as good, edges or readings far apart, a rate beyond the tolerance) is
  // looked at again with a rate. When that shows a large rate but not which steps meet, one offset is a wrong lock.
  if (rival || fit.edges.share < SUGGEST_COINCIDE || fit.residual.rmsReadings > 1 || fit.relation === 'mixed' || (fit.rate.kept && fit.rate.shiftReadings > cs.matchIntervals)) {
    if ((yield* rateSearch()) === 'unsure') {
      Object.assign(fit, { ...blank, notes: fit.notes, candidates: fit.candidates, vote: fit.vote, chance: undefined });
      return yield* header('the clocks run at rates too different for one offset');
    }
  }
  return yield* finish();
}

/** BL577: the clock of `other` onto `ref` when both are stamped by a PC's clock (the UTC offsets' difference), else null. */
export function knownClock(ref: LogView, other: LogView): LogClock | null {
  const a = ref.pcClock;
  const b = other.pcClock;
  if (!a || !b || !ref.timed || !other.timed) return null;
  const offsetMs = a.utcOffsetMin !== null && b.utcOffsetMin !== null ? (a.utcOffsetMin - b.utcOffsetMin) * 60_000 : 0;
  return { offsetMs, ratePpm: 0, refMs: null, auto: true };
}

/** Step 3 of the fit: offset (median) and rate (least squares of t_other − t_ref against t_ref, centred) from the
 *  matched edges, into `fit`; with a `known` clock (BL577) they are reported and the known clock is kept. */
function fromMatches(fit: ClockFit, a: EdgeList, b: EdgeList, mt: Matches, iv: number, ov: LogView, cs: ClockSettings, known: LogClock | null): void {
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
  const span = ov.n > 1 ? ov.tMs[ov.n - 1] - ov.tMs[0] : 0;
  const shift = (Math.abs(s) * span) / iv;
  const significant = se >= 0 && Math.abs(s) > 3 * se;
  const kept = !known && cs.rate === 'auto' && significant && shift > 0.5;
  fit.method = 'edges';
  fit.edges.matched = m;
  fit.edges.share = m / Math.min(fit.edges.ref, fit.edges.other);
  fit.relation = opposite >= RELATION_SHARE * m ? 'opposite' : m - opposite >= RELATION_SHARE * m ? 'same' : 'mixed';
  fit.diffMs = { median: c0, min: yMin, max: yMax };
  fit.rate = { ppm: s * 1e6, sePpm: se * 1e6, significant, shiftReadings: shift, kept };
  fit.residual = kept ? { rmsReadings: Math.sqrt(ss1 / m), maxReadings: max1, offsetOnlyRms: Math.sqrt(ss0 / m) } : { rmsReadings: Math.sqrt(ss0 / m), maxReadings: max0, offsetOnlyRms: Math.sqrt(ss0 / m) };
  if (known) {
    // BL577: the PC clock stays; the measured offset (`diffMs`) and rate are reported only.
    fit.clock = { ...known };
    fit.aheadMs = -known.offsetMs;
  } else if (kept) {
    // t_other = t_ref·(1 + s) + ym − s·xm, inverted about the other clock's time at the centre (xm + ym).
    fit.clock = { offsetMs: -ym, ratePpm: (1 / (1 + s) - 1) * 1e6, refMs: xm + ym, auto: true };
    fit.aheadMs = ym;
  } else {
    fit.clock = { offsetMs: -c0, ratePpm: 0, refMs: null, auto: true };
    fit.aheadMs = c0;
  }
  if (fit.residual.rmsReadings > 1) fit.notes.push(`residual ${fit.residual.rmsReadings.toFixed(2)} readings rms: the logs may not be one staircase, or a meter skipped readings`);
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
  // BL242: the clock is fitted onto the log whose readings start first, so a swap of P and N fits the same way round.
  const refN = clockReference([p.view, n.view]) === 1;
  const clockJob = refN ? fitClockJob(n, p, flipClockSettings(st.clock)) : fitClockJob(p, n, st.clock);
  let cr = clockJob.next();
  for (; !cr.done; cr = clockJob.next()) {
    const g = cr.value as PairProgress;
    yield { ...g, frac: CLOCK_SHARE * g.frac };
  }
  const raw = cr.value as ClockFit;
  const fit = refN ? flipFit(raw, p.view.n > 1 ? p.view.tMs[p.view.n - 1] - p.view.tMs[0] : 0) : raw;
  if (refN) fit.notes.push('fitted as P\'s clock onto N\'s (N\'s readings start first), shown as N\'s onto P\'s');
  const clock = st.useClock ?? fit.clock;
  const clocks = refN
    ? { ref: 'n' as const, p: st.useClock ? invertClock(st.useClock, n.view.n ? n.view.tMs[0] : 0) : raw.clock, n: { ...IDENTITY_CLOCK } }
    : { ref: 'p' as const, p: { ...IDENTITY_CLOCK }, n: clock };
  const notes: string[] = [];
  if (st.useClock) notes.push('N\'s clock is typed, not the fit');
  // K25b (BL248): yields between the pieces of the setup and the end, each about a pass over one log.
  const at = (frac: number): PairProgress => ({ phase: 'visits', done: 0, of: p.steps.visits.length, frac });
  yield at(CLOCK_SHARE);
  const tn = correctedTimes(n.view, clock);
  yield at(CLOCK_SHARE);
  const keep = (side: PairSide) => (side.mask ? maskBits(side.mask) : new Uint8Array(side.view.n).fill(1));
  const keepP = keep(p);
  yield at(CLOCK_SHARE);
  const keepN = keep(n);
  yield at(CLOCK_SHARE);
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

  yield { phase: 'visits', done: pv.length, of: pv.length, frac: 1 };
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

  yield { phase: 'visits', done: pv.length, of: pv.length, frac: 1 };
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
  yield { phase: 'visits', done: pv.length, of: pv.length, frac: 1 };
  const res: PairResult = {
    settings: st, fit, clock, clocks, relation, suggestion, pairs, codes, pairedReadings,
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
