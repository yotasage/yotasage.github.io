// The levels stage of the INL & DNL analyser (step L3a of docs/inl-dnl/milestones.md): the long visits' means clustered
// into levels at the natural break, the runs of the staircase (direction, full or partial with the cause, dwell
// classes), the runs placed on one code axis (by the levels their visits fall in, or by run position with least squares
// over the visit means where the clustering is ambiguous), codes (D6: first code, step, direction or a typed list) and
// the non-monotonic and missing-code reports (research-steps.md §6–8, D6, D9, D20). Works on the visit table of
// `StepsResult`: O(V log V) plus the alignment, a few ms for the owner's logs and for 8 000 visits, half a second for the
// 100 000 of a day-long log: since K25b (BL248) `findLevelsJob` is a sliced job (work.ts) that yields every few
// thousand visits, so the worker runs it in slices; `findLevels` drains it. Inserting the yields changed no arithmetic.
import { DEFAULT_LEVEL_SETTINGS } from './levelTypes';
import type {
  AxisSupport, Level, LevelClustering, LevelSettings, LevelsResult, MissingCodes, NonMonotonic, Run, RunCause, RunClass, VisitAssignment,
} from './levelTypes';
import { noisyWeight, placeNoisy } from './levelsNoisy';
import { maxOf, median, minOf } from './robust';
import { effAt, isJunk, typicalStep } from './stepsNoise';
import { VISIT_CUT, VISIT_EXCLUDED, VISIT_FEW, VISIT_NOISY, type StepsResult, type Visit } from './types';
import { sortByKeyJob } from './sortJob';
import { CHUNK, drain, part, type Work } from './work';

export { DEFAULT_LEVEL_SETTINGS };

/** Natural-break ratio below which the value clustering is ambiguous (§6.2). */
const CLEAR_RATIO = 5;
/** Share of agreeing level votes that places a run by value (else by position). */
const VOTE_AGREEMENT = 0.6;
/** Window of recent members for a run's dwell while it is being read. */
const WINDOW = 15;
/** BL576: a code axis is said to rest on few runs when, of at least this many runs, under a quarter reach every code. */
const FEW_FULL_RUNS = 4;

const med = (xs: number[]): number => (xs.length ? median(Float64Array.from(xs), xs.length) : NaN);
const len = (v: Visit): number => v.end - v.start;
const atEdge = (v: Visit): boolean => Number.isFinite(v.stepIn);
const isCut = (v: Visit): boolean => (v.quality & VISIT_CUT) !== 0;

interface Segment {
  members: number[];
  startCause: RunCause;
  endCause: RunCause;
  sharedStart: boolean;
}

interface Placed {
  run: number;
  members: number[];
  p: number[];
  spans: number[];
  timed: boolean[];
  dir: 1 | -1;
  disorder: number;
  dwell: number;
  dwellMs: number;
  regular: boolean;
  seg: Segment;
  o: number;
  align: Run['align'];
  agreement: number;
  ambiguous: boolean;
  conflicts: number;
}

/** Clusters the long visits' means at the natural break (or a typed threshold) and matches the short visits after. */
export function clusterVisits(visits: Visit[], usable: boolean[], minLen: number, edgeStep: number, threshold: 'auto' | number): { clustering: LevelClustering; cluster: Int32Array } {
  return drain(clusterVisitsJob(visits, usable, minLen, edgeStep, threshold));
}

/** `clusterVisits` as a sliced job (K25b). */
export function* clusterVisitsJob(visits: Visit[], usable: boolean[], minLen: number, edgeStep: number, threshold: 'auto' | number): Work<{ clustering: LevelClustering; cluster: Int32Array }> {
  const cluster = new Int32Array(visits.length).fill(-1);
  const long: number[] = [];
  for (let i = 0; i < visits.length; i++) if (usable[i] && len(visits[i]) >= minLen) long.push(i);
  const mean = new Float64Array(visits.length);
  for (const i of long) mean[i] = visits[i].mean;
  yield* part(sortByKeyJob(long, mean), 0.1, 0.5);
  const gapsOrdered = new Float64Array(Math.max(0, long.length - 1));
  for (let i = 1; i < long.length; i++) gapsOrdered[i - 1] = visits[long[i]].mean - visits[long[i - 1]].mean;
  const gaps = gapsOrdered.slice().sort();
  let t = NaN;
  let ratio = NaN;
  let clear = false;
  const auto = threshold === 'auto';
  if (!auto) {
    t = threshold;
    clear = true;
  } else {
    const tiny = 1e-9 * Math.max(edgeStep, 1e-12);
    for (let i = 0; i + 1 < gaps.length; i++) {
      const lo = gaps[i];
      const hi = gaps[i + 1];
      if (hi < 0.25 * edgeStep || lo > 0.5 * edgeStep) continue;
      const r = hi / Math.max(lo, tiny);
      if (!(r > ratio) && Number.isFinite(ratio)) continue;
      ratio = r;
      t = Math.sqrt(Math.max(lo, hi * 1e-3) * hi);
    }
    if (Number.isFinite(ratio)) clear = ratio >= CLEAR_RATIO;
    // No within-level gaps (one visit per level): every long visit is a level of its own.
    else t = gaps.length ? 0.5 * gaps[0] : 0.5 * edgeStep;
  }
  yield 0.6;
  const centres: number[] = [];
  let from = 0;
  let work = 0;
  for (let i = 1; i <= long.length; i++) {
    if (i < long.length && gapsOrdered[i - 1] <= t) continue;
    const id = centres.length;
    for (let k = from; k < i; k++) cluster[long[k]] = id;
    centres.push(med(long.slice(from, i).map((k) => visits[k].mean)));
    work += i - from;
    from = i;
    if (work >= CHUNK) {
      work = 0;
      yield 0.6 + (0.3 * i) / long.length;
    }
  }
  // Short visits: the nearest level within half the smallest gap between levels (§6.1).
  let minGap = Infinity;
  for (let k = 1; k < centres.length; k++) minGap = Math.min(minGap, centres[k] - centres[k - 1]);
  const reach = Number.isFinite(minGap) ? 0.5 * minGap : 0.5 * edgeStep;
  yield 0.9;
  for (let i = 0; i < visits.length; i++) {
    if (!usable[i] || cluster[i] >= 0 || !centres.length) continue;
    const k = nearest(centres, visits[i].mean);
    if (Math.abs(visits[i].mean - centres[k]) <= reach) cluster[i] = k;
  }
  return { clustering: { long: long.length, minLen, gaps, threshold: t, ratio, clear, auto, centres: Float64Array.from(centres) }, cluster };
}

function nearest(sorted: ArrayLike<number>, x: number): number {
  let lo = 0;
  let hi = sorted.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && Math.abs(sorted[lo - 1] - x) <= Math.abs(sorted[lo] - x)) return lo - 1;
  return lo;
}

/** Splits the usable visits (time order) into runs: a run ends at a time gap, a dwell change, a jump, a reset or a reversal (§7). */
export function segmentRuns(visits: Visit[], seq: number[], gapBetween: (a: number, b: number) => boolean, edgeStep: number, dwellFactor: number): Segment[] {
  return drain(segmentRunsJob(visits, seq, gapBetween, edgeStep, dwellFactor));
}

/** `segmentRuns` as a sliced job (K25b): a yield every `CHUNK` visits. */
function* segmentRunsJob(visits: Visit[], seq: number[], gapBetween: (a: number, b: number) => boolean, edgeStep: number, dwellFactor: number): Work<Segment[]> {
  const segs: Segment[] = [];
  if (!seq.length) return segs;
  const s = edgeStep;
  let cur: Segment = { members: [seq[0]], startCause: 'log-start', endCause: 'log-end', sharedStart: false };
  let lens: number[] = [];
  let ivs: number[] = [];
  const note = (i: number) => {
    const m = cur.members;
    const v = visits[i];
    if (!isCut(v)) lens.push(len(v));
    if (m.length >= 2) {
      const a = visits[m[m.length - 2]];
      if (atEdge(a) && atEdge(v) && !isCut(a) && v.startMs > a.startMs) ivs.push(v.startMs - a.startMs);
    }
    if (lens.length > WINDOW) lens = lens.slice(-WINDOW);
    if (ivs.length > WINDOW) ivs = ivs.slice(-WINDOW);
  };
  note(seq[0]);
  const cause = (t: number): RunCause | null => {
    const m = cur.members;
    const ia = m[m.length - 1];
    const ib = seq[t];
    const a = visits[ia];
    const b = visits[ib];
    if (gapBetween(ia, ib)) return 'gap';
    const vc = stepCause(m, a, b, ib, t);
    if (vc) return vc;
    const ref = lens.length ? med(lens) : med(m.map((i) => len(visits[i])));
    const lb = len(b);
    if (lens.length && !(isCut(b) && lb < ref)) {
      const r = lb / ref;
      const k = Math.round(r);
      const multiple = r > 1 && k <= 4 && Math.abs(r - k) <= 0.15 * k;
      if ((r >= dwellFactor || r <= 1 / dwellFactor) && !multiple) return 'dwell';
    }
    return null;
  };
  const stepCause = (m: number[], a: Visit, b: Visit, ib: number, t: number): RunCause | null => {
    const dv = b.mean - a.mean;
    if (Math.abs(dv) < 0.2 * s) return null;
    const dir = m.length >= 2 ? Math.sign(a.mean - visits[m[0]].mean) : 0;
    if (dir === 0) return Math.abs(dv) > 3.5 * s ? 'jump' : null;
    if (dv * dir > 0) {
      const d = ivs.length >= 2 ? med(ivs) : NaN;
      const inc = Number.isFinite(d) && atEdge(a) ? Math.max(1, Math.round((b.startMs - a.startMs) / d)) : 1;
      return Math.abs(dv) > (inc + 2.5) * s ? 'jump' : null;
    }
    // Against the direction: a non-monotonic code when the next visit returns past the one before (§7).
    const ic = seq[t + 1];
    if (Math.abs(dv) <= 2 * s && ic !== undefined && !gapBetween(ib, ic)) {
      const c = visits[ic];
      if ((c.mean - b.mean) * dir > 0 && (c.mean - a.mean) * dir > 0.5 * s) return null;
    }
    return Math.abs(dv) > 2.5 * s ? 'reset' : 'reversal';
  };
  for (let t = 1; t < seq.length; t++) {
    if (t % CHUNK === 0) yield t / seq.length;
    const c = cause(t);
    if (c === null) {
      cur.members.push(seq[t]);
      note(seq[t]);
      continue;
    }
    // Two visits give no direction yet: the second starts the next run (the code before a fast run after a warm-up).
    const carry = (c === 'reversal' || c === 'reset') && cur.members.length === 2 && !cur.sharedStart;
    const last = cur.members[cur.members.length - 1];
    if (carry) cur.members.pop();
    cur.endCause = c;
    segs.push(cur);
    const ref = lens.length ? med(lens) : NaN;
    const r = len(visits[last]) / ref;
    const turn = c === 'reversal' && cur.members.length >= 3 && !isCut(visits[last]) && r >= 1.6 && r <= 2.5;
    cur = { members: turn || carry ? [last, seq[t]] : [seq[t]], startCause: carry ? cur.startCause : c, endCause: 'log-end', sharedStart: turn };
    lens = [];
    ivs = [];
    for (const i of cur.members) note(i);
  }
  segs.push(cur);
  return segs;
}

/** A run has at least 3 visits whose typical step is a step of the staircase (0.5–2 median edge steps). */
function isStaircase(visits: Visit[], members: number[], edgeStep: number): boolean {
  if (members.length < 3) return false;
  const d: number[] = [];
  for (let k = 1; k < members.length; k++) d.push(Math.abs(visits[members[k]].mean - visits[members[k - 1]].mean));
  const m = med(d);
  return m >= 0.5 * edgeStep && m <= 2 * edgeStep;
}

/** Positions inside a run: one per visit, more across a hole in time or for a visit that lasts several dwells (DNL = −1).
 *  `timed[k]` is set where the codes from visit k to the next were read from its start-to-start time; `fixed` gives
 *  that count for some timed visits however long they last (BL575: the runs' consensus between the same two levels). */
function positions(visits: Visit[], members: number[], edgeStep: number, sharedStart: boolean, fixed?: ReadonlyMap<number, number>): { p: number[]; spans: number[]; timed: boolean[]; dir: 1 | -1; disorder: number; dwell: number; dwellMs: number; regular: boolean } {
  const lens = members.filter((i) => !isCut(visits[i])).map((i) => len(visits[i]));
  const dwell = lens.length ? med(lens) : med(members.map((i) => len(visits[i])));
  const ivs: number[] = [];
  for (let k = 1; k < members.length; k++) {
    const a = visits[members[k - 1]];
    const b = visits[members[k]];
    if (atEdge(a) && atEdge(b) && !isCut(a) && b.startMs > a.startMs) ivs.push(b.startMs - a.startMs);
  }
  const d = med(ivs);
  const regular = ivs.length >= 2 && ivs.filter((x) => Math.abs(x - d) <= 0.15 * d).length >= 0.7 * ivs.length;
  const first = visits[members[0]].mean;
  const lastV = visits[members[members.length - 1]].mean;
  const dir: 1 | -1 = lastV >= first ? 1 : -1;
  const p = [0];
  const spans = new Array<number>(members.length).fill(1);
  const timed = new Array<boolean>(members.length).fill(false);
  let disorder = 0;
  for (let k = 1; k < members.length; k++) {
    const a = visits[members[k - 1]];
    const b = visits[members[k]];
    const dv = b.mean - a.mean;
    let inc = 1;
    if (Math.abs(dv) < 0.2 * edgeStep && !atEdge(b)) inc = 0;
    else if (regular) {
      const holes = Math.max(0, Math.round((b.startMs - a.endMs) / d));
      // A turnaround visit that starts the run holds the last code of the run before: count from its end.
      timed[k - 1] = atEdge(a) && !(k === 1 && sharedStart);
      const own = fixed?.get(k - 1);
      inc = !timed[k - 1] ? 1 + holes : own !== undefined ? own : Math.max(1, Math.round((b.startMs - a.startMs) / d));
      spans[k - 1] = Math.max(1, inc - holes);
    }
    if (inc > 0 && dv * dir < 0) disorder++;
    p.push(p[k - 1] + inc);
  }
  return { p, spans, timed, dir, disorder, dwell, dwellMs: Number.isFinite(d) ? d : NaN, regular };
}

/**
 * BL575: how many codes lie from a visit's level to the next visit's in a run is a property of the DAC (two codes at
 * one level, DNL = −1, or a code whose visit was too short to keep), the same in every run that steps between those
 * two levels; the start-to-start time of one visit, and the time hole after it, are not (a polled log's jittered rows
 * stretch them by half a dwell). Where the value clustering is clear, every timed step is given the count most runs'
 * timed steps between the same two levels (clusters) show, when that count has more votes than the step's own; a tie
 * keeps the time's reading, so a log of one or two runs reads as before. Returns the number of steps changed.
 */
function codesByConsensus(visits: Visit[], placed: Placed[], cluster: Int32Array, clear: boolean, edgeStep: number): number {
  if (!clear) return 0;
  const keyOf = (r: Placed, k: number): string | null => {
    if (!r.timed[k] || k + 1 >= r.members.length) return null;
    const a = cluster[r.members[k]];
    const b = cluster[r.members[k + 1]];
    return a >= 0 && b >= 0 ? `${a},${b}` : null;
  };
  const votes = new Map<string, Map<number, number>>();
  let mixed = false;
  for (const r of placed) {
    for (let k = 0; k < r.members.length; k++) {
      const key = keyOf(r, k);
      if (key === null) continue;
      let m = votes.get(key);
      if (!m) votes.set(key, (m = new Map()));
      const inc = r.p[k + 1] - r.p[k];
      m.set(inc, (m.get(inc) ?? 0) + 1);
      if (m.size > 1) mixed = true;
    }
  }
  if (!mixed) return 0;
  const mode = new Map<string, number>();
  for (const [key, m] of votes) {
    if (m.size < 2) continue;
    let best = 0;
    let n = -1;
    for (const [inc, cnt] of m) if (cnt > n) [best, n] = [inc, cnt];
    mode.set(key, best);
  }
  let changed = 0;
  for (const r of placed) {
    let fixed: Map<number, number> | null = null;
    for (let k = 0; k < r.members.length; k++) {
      const key = keyOf(r, k);
      const want = key === null ? undefined : mode.get(key);
      const inc = r.p[k + 1] - r.p[k];
      if (want === undefined || want === inc) continue;
      const m = votes.get(key!)!;
      if (m.get(want)! <= m.get(inc)!) continue;
      (fixed ??= new Map()).set(k, want);
    }
    if (!fixed) continue;
    changed += fixed.size;
    Object.assign(r, positions(visits, r.members, edgeStep, r.seg.sharedStart, fixed));
  }
  return changed;
}

/** D20: runs grouped by median dwell, a factor of `dwellFactor` apart is another class. */
export function runClasses(dwells: number[], readings: number[], dwellFactor: number): { classes: RunClass[]; of: number[] } {
  const order = dwells.map((_, i) => i).sort((a, b) => dwells[a] - dwells[b]);
  const classes: RunClass[] = [];
  const of = new Array<number>(dwells.length).fill(-1);
  let group: number[] = [];
  const close = () => {
    if (!group.length) return;
    const ds = group.map((i) => dwells[i]);
    for (const i of group) of[i] = classes.length;
    classes.push({ minDwell: minOf(ds), maxDwell: maxOf(ds), medianDwell: med(ds), runs: group.length, readings: group.reduce((s, i) => s + readings[i], 0), dominant: false });
    group = [];
  };
  for (const i of order) {
    if (group.length && dwells[i] >= dwellFactor * dwells[group[group.length - 1]]) close();
    group.push(i);
  }
  close();
  let best = -1;
  for (let c = 0; c < classes.length; c++) if (best < 0 || classes[c].readings > classes[best].readings) best = c;
  if (best >= 0) classes[best].dominant = true;
  return { classes, of };
}

/** The levels stage on a steps result: levels, runs, codes and the reports (D6, D9, D20). */
export function findLevels(steps: StepsResult, settings: Partial<LevelSettings> = {}): LevelsResult {
  return drain(findLevelsJob(steps, settings));
}

/** `findLevels` as a sliced job (K25b, BL248): yields its share done every `CHUNK` visits or so. */
export function* findLevelsJob(steps: StepsResult, settings: Partial<LevelSettings> = {}): Work<LevelsResult> {
  const t0 = performance.now();
  const set: LevelSettings = { ...DEFAULT_LEVEL_SETTINGS, ...settings };
  const visits = steps.visits;
  const nv = visits.length;
  // A junk visit the steps result does not mark (an older stage, an edit) is noisy here too (BL516).
  const firstStep = typicalStep(steps.edges);
  const sigmaD = steps.noise?.sigma ?? [];
  const noisy = new Array<boolean>(nv);
  const usable = new Array<boolean>(nv);
  for (let i = 0; i < nv; i++) {
    if (i % CHUNK === 0) yield 0.05 * (i / nv);
    const v = visits[i];
    noisy[i] = !!(v.quality & VISIT_NOISY) || isJunk(v.sigma, v.n, firstStep, effAt(sigmaD, v.settledStart >> 10));
    usable[i] = Number.isFinite(v.mean) && v.n > 0 && !noisy[i] && !(v.quality & VISIT_EXCLUDED);
  }
  // Runs are read from visits with at least 3 settled readings (the warm-up's 2-reading pieces are no staircase).
  const seq: number[] = [];
  for (let i = 0; i < nv; i++) if (usable[i] && !(visits[i].quality & VISIT_FEW)) seq.push(i);
  const notes: string[] = [];

  // Typical step: the median |step| of the edges (or of consecutive visit means).
  let edgeStep = firstStep;
  if (!(edgeStep > 0)) edgeStep = med(seq.slice(1).map((i, k) => Math.abs(visits[i].mean - visits[seq[k]].mean)).filter((x) => x > 0));
  if (!(edgeStep > 0)) edgeStep = 1;

  const dom = steps.classes.find((c) => c.dominant);
  const minLen = Math.max(1, Math.ceil(set.longFactor * (dom ? dom.medianLen : 1)));
  const { clustering, cluster } = yield* part(clusterVisitsJob(visits, usable, minLen, edgeStep, set.threshold), 0.05, 0.2);

  // Runs.
  const domainStarts = steps.domains.map((d) => d.start);
  const domainOf = (i: number): number => {
    let lo = 0;
    let hi = domainStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (domainStarts[mid] <= i) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  const gapBetween = (a: number, b: number): boolean => {
    if (!domainStarts.length) return false;
    const da = domainOf(visits[a].start);
    const db = domainOf(visits[b].start);
    for (let d = da + 1; d <= db; d++) if (steps.domains[d].after === 'gap') return true;
    return false;
  };
  const segs = yield* part(segmentRunsJob(visits, seq, gapBetween, edgeStep, set.dwellFactor), 0.2, 0.4);
  const placed: Placed[] = [];
  let work = 0;
  for (const seg of segs) {
    if ((work += seg.members.length) >= CHUNK) {
      work = 0;
      yield 0.45;
    }
    if (!isStaircase(visits, seg.members, edgeStep)) continue;
    const pos = positions(visits, seg.members, edgeStep, seg.sharedStart);
    placed.push({ run: placed.length, members: seg.members, ...pos, seg, o: 0, align: 'none', agreement: NaN, ambiguous: false, conflicts: 0 });
  }
  yield 0.5;
  const stretched = codesByConsensus(visits, placed, cluster, clustering.clear, edgeStep);
  yield 0.55;
  const runReadings = placed.map((r) => r.members.reduce((s, i) => s + len(visits[i]), 0));
  const rc = runClasses(placed.map((r) => r.dwell), runReadings, set.dwellFactor);

  // Place the runs on one code axis u (low voltage first): the longest run of the dominant class first.
  const axis = new Map<number, { sum: number; cnt: number }>();
  const clusterU = new Map<number, Map<number, number>>();
  const bestU = (c: number): number | null => {
    const m = clusterU.get(c);
    if (!m) return null;
    let u: number | null = null;
    let n = -1;
    for (const [k, cnt] of m) if (cnt > n) [u, n] = [k, cnt];
    return u;
  };
  const extent = (r: Placed) => r.p[r.p.length - 1] + r.spans[r.spans.length - 1];
  const put = (r: Placed) => {
    for (let k = 0; k < r.members.length; k++) {
      const v = visits[r.members[k]];
      for (let j = 0; j < r.spans[k]; j++) {
        const u = r.o + r.dir * (r.p[k] + j);
        const a = axis.get(u);
        if (a) {
          a.sum += v.mean;
          a.cnt++;
        } else axis.set(u, { sum: v.mean, cnt: 1 });
      }
      const c = cluster[r.members[k]];
      if (c >= 0) {
        const u = r.o + r.dir * r.p[k];
        let m = clusterU.get(c);
        if (!m) clusterU.set(c, (m = new Map()));
        m.set(u, (m.get(u) ?? 0) + 1);
      }
    }
  };
  const order = placed.map((_, i) => i).sort((a, b) => {
    const da = rc.classes[rc.of[a]].dominant ? 1 : 0;
    const db = rc.classes[rc.of[b]].dominant ? 1 : 0;
    return db - da || extent(placed[b]) - extent(placed[a]) || a - b;
  });
  let refStart = 0;
  work = 0;
  for (let q = 0; q < order.length; q++) {
    const r = placed[order[q]];
    if ((work += r.members.length) >= CHUNK) {
      work = 0;
      yield 0.55 + (0.15 * q) / order.length;
    }
    if (q === 0) {
      r.o = r.dir > 0 ? 0 : extent(r) - 1;
      r.align = 'reference';
      r.agreement = 1;
      refStart = r.o;
      put(r);
      continue;
    }
    let done = false;
    if (set.align !== 'position' && (clustering.clear || set.align === 'value')) {
      const tally = new Map<number, number>();
      let votes = 0;
      for (let k = 0; k < r.members.length; k++) {
        const c = cluster[r.members[k]];
        const u = c >= 0 ? bestU(c) : null;
        if (u === null) continue;
        const o = u - r.dir * r.p[k];
        tally.set(o, (tally.get(o) ?? 0) + 1);
        votes++;
      }
      let bo = 0;
      let bn = 0;
      for (const [o, n] of tally) if (n > bn) [bo, bn] = [o, n];
      if (votes > 0 && (set.align === 'value' || bn / votes >= VOTE_AGREEMENT)) {
        r.o = bo;
        r.align = 'value';
        r.agreement = bn / votes;
        done = true;
      }
    }
    if (!done) alignByPosition(r, axis, visits, refStart);
    if (r.align !== 'none') {
      for (let k = 0; k < r.members.length; k++) {
        const c = cluster[r.members[k]];
        const u = c >= 0 ? bestU(c) : null;
        if (u !== null && u !== r.o + r.dir * r.p[k]) r.conflicts++;
      }
      put(r);
    }
  }

  // Positions of the code axis: from the runs, or from the value clusters when there is no run.
  interface Pos { visit: number; u: number; run: number; shared: boolean }
  const pos: Pos[] = [];
  const aligned = placed.filter((r) => r.align !== 'none');
  // BL241: noisy visits that fill a run's hole exactly, when asked for.
  if (set.useNoisy) for (const r of aligned) placeNoisy(r, visits, noisy);
  if (aligned.length) {
    for (const r of aligned) {
      for (let k = 0; k < r.members.length; k++) for (let j = 0; j < r.spans[k]; j++) pos.push({ visit: r.members[k], u: r.o + r.dir * (r.p[k] + j), run: r.run, shared: j > 0 });
    }
  } else {
    for (let i = 0; i < nv; i++) if (cluster[i] >= 0) pos.push({ visit: i, u: cluster[i], run: -1, shared: false });
  }
  let umin = Infinity;
  let umax = -Infinity;
  for (const q of pos) {
    umin = Math.min(umin, q.u);
    umax = Math.max(umax, q.u);
  }
  const U = pos.length ? umax - umin + 1 : 0;
  const atU: Pos[][] = Array.from({ length: U }, () => []);
  for (const q of pos) atU[q.u - umin].push(q);
  const included = (run: number) => run < 0 || set.allClasses || rc.classes[rc.of[run]].dominant;
  interface Raw { value: number; se: number; spread: number; visits: number[]; runs: number[]; used: number; measured: boolean; shared: boolean }
  yield 0.7;
  const raw: Raw[] = new Array<Raw>(U);
  work = 0;
  for (let u = 0; u < U; u++) {
    if ((work += atU[u].length) >= CHUNK) {
      work = 0;
      yield 0.7 + (0.1 * u) / U;
    }
    raw[u] = rawLevel(atU[u]);
  }
  function rawLevel(list: Pos[]): Raw {
    const vs = [...new Set(list.map((q) => q.visit))];
    const runs = [...new Set(list.map((q) => q.run).filter((r) => r >= 0))];
    const inc = new Set(list.filter((q) => included(q.run)).map((q) => q.visit));
    let use = vs.filter((i) => inc.has(i));
    if (!use.length) use = vs;
    let sw = 0;
    let s = 0;
    let s2 = 0;
    let lo = Infinity;
    let hi = -Infinity;
    const ref = set.useNoisy && use.some((i) => noisy[i]) ? med(use.filter((i) => !noisy[i] && visits[i].sigma > 0).map((i) => visits[i].sigma)) : NaN;
    for (const i of use) {
      const v = visits[i];
      const w = noisyWeight(v, noisy[i], ref);
      sw += w;
      s += w * v.mean;
      s2 += (w * v.se) ** 2;
      lo = Math.min(lo, v.mean);
      hi = Math.max(hi, v.mean);
    }
    return { value: sw > 0 ? s / sw : NaN, se: sw > 0 ? Math.sqrt(s2) / sw : NaN, spread: use.length ? hi - lo : NaN, visits: vs, runs, used: use.length, measured: vs.length > 0, shared: list.length > 0 && list.every((q) => q.shared) };
  }
  yield 0.8;

  // The median step between neighbouring measured levels; gaps of about m steps (§8).
  const diffs: number[] = [];
  for (let u = 1; u < U; u++) if (raw[u].measured && raw[u - 1].measured && !raw[u].shared) diffs.push(raw[u].value - raw[u - 1].value);
  const levelStep = diffs.length ? med(diffs) : edgeStep;
  const extra = new Array<number>(U).fill(0);
  const gapAt: Array<{ u: number; r: number; m: number; near: boolean; filled: boolean }> = [];
  const down = (u: number) => u >= 1 && u < U && raw[u].measured && raw[u - 1].measured && raw[u].value <= raw[u - 1].value;
  for (let u = 1; u < U; u++) {
    // A step next to a non-monotonic code is no gap (the code sits on the other side of its neighbour).
    if (!raw[u].measured || !raw[u - 1].measured || raw[u].shared || down(u - 1) || down(u + 1)) continue;
    const r = (raw[u].value - raw[u - 1].value) / levelStep;
    if (!(r >= 1.75)) continue;
    const m = Math.round(r);
    const near = Math.abs(r - m) <= 0.25;
    gapAt.push({ u, r, m, near, filled: near && set.fillGaps });
    if (near && set.fillGaps) extra[u] = m - 1;
  }
  // BL240: with a typed code count, only as many codes as the axis is short of it, the steps nearest a whole number first.
  const want = set.expectedCodes;
  let filledN = 0;
  if (want !== null && !set.fillGaps && want > U) {
    let short = want - U;
    for (const g of gapAt.filter((q) => q.near).sort((x, y) => Math.abs(x.r - x.m) - Math.abs(y.r - y.m) || x.u - y.u)) {
      if (g.m - 1 > short) continue;
      extra[g.u] = g.m - 1;
      g.filled = true;
      short -= g.m - 1;
    }
  }
  for (const g of gapAt) if (g.filled) filledN += g.m - 1;
  const kOf = new Array<number>(U);
  let K = 0;
  for (let u = 0; u < U; u++) {
    K += extra[u];
    kOf[u] = K++;
  }
  let codeOf = (k: number) => (set.direction === 'up' ? set.firstCode + set.codeStep * k : set.firstCode + set.codeStep * (K - 1 - k));
  if (set.codes) {
    const list = set.codes;
    if (list.length === K) codeOf = (k: number) => list[k];
    else notes.push(`The typed list has ${list.length} codes, the runs ${K} levels: codes from the first code and the step.`);
  }
  const levels: Level[] = [];
  for (let u = 0; u < U; u++) {
    for (let j = extra[u]; j > 0; j--) {
      const k = kOf[u] - j;
      levels.push({ code: codeOf(k), value: NaN, se: NaN, spread: NaN, visits: [], runs: [], used: 0, measured: false, filled: true, shared: false, valueRank: -1 });
    }
    const w = raw[u];
    levels.push({ code: codeOf(kOf[u]), value: w.value, se: w.se, spread: w.spread, visits: w.visits, runs: w.runs, used: w.used, measured: w.measured, filled: false, shared: w.shared, valueRank: -1 });
  }
  const measured = levels.map((l, k) => k).filter((k) => levels[k].measured);
  measured.slice().sort((a, b) => levels[a].value - levels[b].value).forEach((k, rank) => (levels[k].valueRank = rank));

  // Reports: non-monotonic codes, gaps, codes no visit holds, two codes at one visit.
  const nonMonotonic: NonMonotonic[] = [];
  for (let q = 1; q < measured.length; q++) {
    const a = levels[measured[q - 1]];
    const b = levels[measured[q]];
    if (b.shared) continue;
    const dv = b.value - a.value;
    if (dv <= 0) nonMonotonic.push({ code: b.code, prevCode: a.code, deltaV: dv, steps: dv / levelStep });
  }
  const missing: MissingCodes[] = [];
  for (const g of gapAt) {
    const below = codeOf(kOf[g.u - 1]);
    const above = codeOf(kOf[g.u]);
    const codes: number[] = [];
    if (g.filled) for (let j = 1; j < g.m; j++) codes.push(codeOf(kOf[g.u - 1] + j));
    missing.push({ kind: 'gap', codes, below, above, steps: g.r, filled: g.filled });
  }
  // BL257: the codes still short of the typed count lie past the last code (the first code is the typed one).
  const usesList = !!set.codes && set.codes.length === K;
  const end = want !== null && K > 0 && want > K && !usesList ? want - K : 0;
  if (end > 0) {
    const last = set.firstCode + set.codeStep * (K - 1);
    const codes = Array.from({ length: end }, (_, j) => set.firstCode + set.codeStep * (K + j));
    missing.push({ kind: 'not-measured', codes, below: set.direction === 'up' ? last : NaN, above: set.direction === 'up' ? NaN : last, steps: NaN, filled: false });
  }
  for (let k = 0; k < levels.length; k++) {
    const l = levels[k];
    if (l.measured || l.filled) continue;
    let e = k;
    while (e + 1 < levels.length && !levels[e + 1].measured && !levels[e + 1].filled) e++;
    missing.push({ kind: 'not-measured', codes: levels.slice(k, e + 1).map((x) => x.code), below: k > 0 ? levels[k - 1].code : NaN, above: e + 1 < levels.length ? levels[e + 1].code : NaN, steps: NaN, filled: false });
    k = e;
  }
  for (let k = 1; k < levels.length; k++) if (levels[k].shared) missing.push({ kind: 'shared', codes: [levels[k - 1].code, levels[k].code], below: levels[k - 1].code, above: levels[k].code, steps: 0, filled: false });

  // Visits: roles and levels.
  const levelOfU = (u: number): number => kOf[u - umin];
  yield 0.85;
  const out: VisitAssignment[] = visits.map((v, i) => ({ role: v.quality & VISIT_EXCLUDED ? 'excluded' : !(Number.isFinite(v.mean) && v.n > 0) ? 'empty' : noisy[i] ? 'noisy' : 'unmatched', level: -1, run: -1, cluster: cluster[i] }));
  yield 0.9;
  for (const r of placed) {
    for (let k = 0; k < r.members.length; k++) {
      const a = out[r.members[k]];
      if (a.run >= 0) continue;
      if (r.align === 'none') {
        a.role = 'unaligned';
        a.run = r.run;
        continue;
      }
      a.role = 'run';
      a.run = r.run;
      a.level = levelOfU(r.o + r.dir * r.p[k]);
    }
  }
  if (!aligned.length) for (let i = 0; i < nv; i++) if (cluster[i] >= 0) out[i] = { role: 'outside-run', level: levelOfU(cluster[i]), run: -1, cluster: cluster[i] };
  let minLevelGap = Infinity;
  for (let q = 1; q < measured.length; q++) {
    const d = Math.abs(levels[measured[q]].value - levels[measured[q - 1]].value);
    if (d > 0) minLevelGap = Math.min(minLevelGap, d);
  }
  const reach = Number.isFinite(minLevelGap) ? 0.5 * minLevelGap : 0.5 * edgeStep;
  const byValue = measured.slice().sort((a, b) => levels[a].value - levels[b].value);
  const sortedValues = byValue.map((k) => levels[k].value);
  for (let i = 0; i < nv; i++) {
    const a = out[i];
    if (a.role !== 'unmatched') continue;
    a.role = 'outside-run';
    if (!sortedValues.length) continue;
    const q = nearest(sortedValues, visits[i].mean);
    if (Math.abs(visits[i].mean - sortedValues[q]) <= reach) a.level = byValue[q];
    else a.role = 'unmatched';
  }

  // Runs in the result.
  yield 0.95;
  const runs: Run[] = placed.map((r) => {
    const us = r.members.map((_, k) => r.o + r.dir * r.p[k]);
    const firstU = us[0];
    const lastU = us[us.length - 1] + r.dir * (r.spans[r.spans.length - 1] - 1);
    const lv = r.align === 'none' ? us.map(() => -1) : us.map((u) => levelOfU(u));
    const missingAtStart = r.align === 'none' ? NaN : r.dir > 0 ? firstU - umin : umax - firstU;
    const missingAtEnd = r.align === 'none' ? NaN : r.dir > 0 ? umax - lastU : lastU - umin;
    const firstCode = r.align === 'none' ? NaN : levels[lv[0]].code;
    const lastCode = r.align === 'none' ? NaN : levels[levelOfU(lastU)].code;
    const codeDir = (Math.sign(lastCode - firstCode) || (set.direction === 'up' ? r.dir : -r.dir)) as 1 | -1;
    const v0 = visits[r.members[0]];
    const v1 = visits[r.members[r.members.length - 1]];
    return {
      members: r.members, levels: lv, spans: r.spans, direction: r.dir, codeDirection: codeDir, firstCode, lastCode,
      full: missingAtStart === 0 && missingAtEnd === 0, startCause: r.seg.startCause, endCause: r.seg.endCause, missingAtStart, missingAtEnd,
      sharedStart: r.seg.sharedStart, dwell: r.dwell, dwellMs: r.dwellMs, regular: r.regular, dwellClass: rc.of[r.run],
      startMs: v0.startMs, endMs: v1.endMs, readings: runReadings[r.run], align: r.align, agreement: r.agreement, ambiguous: r.ambiguous,
      disorder: r.disorder, conflicts: r.conflicts,
    };
  });
  // BL576: what the code axis rests on (the page's notes say it in words): the dominant class's runs, and how many reach every code.
  let support: AxisSupport | null = null;
  if (aligned.length) {
    const dominant = runs.filter((q) => q.align !== 'none' && rc.classes[q.dwellClass]?.dominant);
    const full = dominant.filter((q) => q.full).length;
    support = { positions: U, clusters: clustering.clear ? clustering.centres.length : 0, runs: dominant.length, full, few: dominant.length >= FEW_FULL_RUNS && full * 4 < dominant.length, held: stretched };
  }
  for (const r of runs) if (r.ambiguous) notes.push(`A run was placed on the code axis by run position with a near tie (${r.align}); check its codes.`);
  return {
    settings: set, edgeStepV: edgeStep, levelStepV: levelStep, clustering, runs, runClasses: rc.classes, levels, visits: out, nonMonotonic, missing, notes, axis: support,
    expected: want === null ? null : { codes: want, found: U, filled: filledN, end },
    ms: performance.now() - t0,
  };
}

/** §6.3: places a run by least squares of its visit means against the axis so far; near ties prefer a place inside
 *  the axis and a start where the reference run starts (a run after a reset starts at the same code). */
function alignByPosition(r: Placed, axis: Map<number, { sum: number; cnt: number }>, visits: Visit[], refStart: number): void {
  let amin = Infinity;
  let amax = -Infinity;
  for (const u of axis.keys()) {
    amin = Math.min(amin, u);
    amax = Math.max(amax, u);
  }
  const dp = r.p.map((p) => r.dir * p);
  const lo = minOf(dp);
  const hi = maxOf(dp);
  const need = Math.min(3, r.members.length);
  const cands: Array<{ o: number; cost: number; inside: boolean; start: boolean }> = [];
  for (let o = amin - hi; o <= amax - lo; o++) {
    let n = 0;
    let s = 0;
    for (let k = 0; k < dp.length; k++) {
      const a = axis.get(o + dp[k]);
      if (!a) continue;
      const d = visits[r.members[k]].mean - a.sum / a.cnt;
      s += d * d;
      n++;
    }
    if (n < need) continue;
    cands.push({ o, cost: s / n, inside: o + lo >= amin && o + hi <= amax, start: o === refStart });
  }
  if (!cands.length) {
    r.align = 'none';
    return;
  }
  let best = cands[0];
  for (const c of cands) if (c.cost < best.cost) best = c;
  const near = cands.filter((c) => c.cost <= 1.2 * best.cost + 1e-30);
  near.sort((a, b) => Number(b.inside) - Number(a.inside) || Number(b.start) - Number(a.start) || a.cost - b.cost);
  const pick = near[0];
  let second = Infinity;
  for (const c of cands) if (c !== pick && c.cost < second) second = c.cost;
  r.o = pick.o;
  r.align = 'position';
  r.agreement = pick.cost > 0 ? second / pick.cost : Infinity;
  r.ambiguous = near.length > 1;
}
