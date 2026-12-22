/**
 * The steps stage of the INL & DNL analyser (step L2; docs/inl-dnl/research-steps.md §3–5, decisions D7, D11, D20,
 * D21): the robust edge detector, segments and visits with their statistics, dwell classes, the schedule fit and the
 * settling trims. Framework-free; `stepsJob` is a generator that yields after a bounded amount of work so the worker
 * (L5) can run it in slices with progress, and `detectSteps` runs it to the end. The noise blocks (σ_d) and the jump
 * spacing of `w: 'auto'` are in stepsNoise.ts, the trims per band of visit lengths in settlingBands.ts, the visits'
 * statistics, dwell classes and schedule in stepsVisits.ts.
 *
 * Detector, in one linear pass per window size:
 *   1. noise σ_d = 1.4826 · MAD(Δx)/√2 per block of 1024 readings (taken again without the differences beyond 5σ
 *      when they are over 5 % of the block: a dwell of a few readings), raised to the median of its neighbours;
 *   2. running median M[i] of x[i … i+w) on a sorted window, score s[i] = M[i] − M[i−w];
 *   3. candidates where |s| > k · 1.25 · √(2/w) · σ_d: one peak per run of scores of one sign, a new one only after
 *      the score dipped below half the peak and rose to twice the dip (prominence), then non-maximum suppression
 *      within w;
 *   4. minimum step Δ_min = 0.2 × the median candidate step; edges keep |s| ≥ Δ_min;
 *   5. edge position: the most likely single change of mean (two-segment least squares over up to 4w readings on
 *      each side) within ±w of the peak; for a sharp edge (one first difference carries
 *      half the step) the reading after the largest difference within ±1 of it (the first reading of the new level; the
 *      one before it when that already left the old level by 6 σ_d, a reading the edge fell inside), for
 *      a gradual one the first reading that left the old level by max(3 σ_d, 2 % of the step); readings are clamped
 *      to the two levels' range first, so spikes do not move the edge;
 *   6. confirmation: neighbouring segments whose medians differ by no more than max(Δ_min, 6·√2·min(SE₁, SE₂)) merge
 *      (the quieter side's SE: with √(SE₁² + SE₂²) a ramp or a burst of noise swallows the visits next to it);
 *   7. segments shorter than max(2, w) are transitional;
 *   8. flagged readings are hints only (D11): within ±w of an edge they are trimmed with it;
 *   9. part boundaries, time gaps over gapFactor × the median interval, exclusions and flagged stretches longer than
 *      3w end a domain (detection never crosses them).
 * With `w: 'auto'` it starts at 5 (at clamp(⌊d/3⌋, 2, 32) when the jumps of the first differences are a median of
 * d < 15 readings apart: at w = 5 such a staircase is a ramp, one constant score) and reruns with clamp(⌊d_min/3⌋, 2, 32) until w is stable (three passes at most),
 * then once more at the window of a shorter staircase that w swallowed (`swallowedWindow`, a log of two dwells).
 */
import { median, medianSigma, quantile } from './robust';
import { maskBits } from './selection';
import { settlingStage, type SettlingStageResult } from './settlingBands';
import { jumpSpacingJob, NOISE_BLOCK, noiseBlocks, swallowedWindowJob } from './stepsNoise';
import type { Work } from './work';
import { dwellClasses, filledJob, fitSchedule, fitScheduleJob, grow, lowerBound, SLICE, visitMeasurer, visitsOf, type Ctx } from './stepsVisits';
import {
  DEFAULT_STEP_SETTINGS, VISIT_OFF_SCHEDULE,
  type BoundaryKind, type Edge, type LogView, type SampleMask, type Segment, type StepSettings, type StepsProgress, type StepsResult,
} from './types';

export { DEFAULT_STEP_SETTINGS, dwellClasses, fitSchedule, NOISE_BLOCK, visitMeasurer };

const MAX_W = 32;

interface Domain {
  start: number;
  end: number;
  after: BoundaryKind | null;
}

const now = () => globalThis.performance.now();
const clampW = (w: number) => Math.max(2, Math.min(MAX_W, Math.floor(w)));

/** Detection domains: the mask's kept ranges joined over short all-flagged gaps, split at part starts and time gaps. */
function* buildDomains(view: LogView, mask: SampleMask, maxFlaggedGap: number, gapFactor: number): Work<Domain[]> {
  const { n, values: v, flags: f, tMs: t } = view;
  const splits: Array<{ at: number; kind: BoundaryKind }> = [];
  for (let k = 0; k < view.partStarts.length; k++) if (view.partStarts[k] > 0) splits.push({ at: view.partStarts[k], kind: 'part' });
  const lim = view.intervalMs > 0 ? gapFactor * view.intervalMs : Infinity;
  for (let i = 1; i < n; i++) {
    // K25b (BL248): a yield every 2¹⁶ readings.
    if ((i & 0xffff) === 0) yield 0;
    if (t[i] - t[i - 1] > lim) splits.push({ at: i, kind: 'gap' });
  }
  splits.sort((a, b) => a.at - b.at);
  const splitIn = (a: number, b: number): BoundaryKind | null => {
    // A split at an index in (a, b].
    for (const s of splits) if (s.at > a && s.at <= b) return s.kind;
    return null;
  };
  const joined: Domain[] = [];
  let cur: Domain | null = null;
  for (let r = 0; r < mask.starts.length; r++) {
    const s = mask.starts[r];
    const e = mask.ends[r];
    if (cur) {
      const sp = splitIn(cur.end - 1, s);
      let allFlag = true;
      for (let i = cur.end; i < s; i++) {
        if (!(f[i] !== 0 || v[i] !== v[i])) {
          allFlag = false;
          break;
        }
      }
      if (!sp && allFlag && s - cur.end <= maxFlaggedGap) {
        cur.end = e;
        continue;
      }
      joined.push(cur);
      cur = { start: s, end: e, after: sp ?? (allFlag ? 'flagged' : 'excluded') };
    } else cur = { start: s, end: e, after: null };
  }
  if (cur) joined.push(cur);
  const out: Domain[] = [];
  let si = 0;
  for (const d of joined) {
    let start = d.start;
    let after = d.after;
    while (si < splits.length && splits[si].at <= d.start) si++;
    while (si < splits.length && splits[si].at < d.end) {
      const sp = splits[si++];
      if (sp.at > start) {
        out.push({ start, end: sp.at, after });
        start = sp.at;
        after = sp.kind;
      }
    }
    out.push({ start, end: d.end, after });
  }
  return out;
}

/**
 * Adds the peak of a run of above-threshold scores; a peak of the same sign within w of the previous one is the same
 * edge (non-maximum suppression within ±w), so the larger of the two is kept.
 */
function emit(out: { at: number[]; s: number[]; thr: number[] }, at: number, s: number, thr: number, w: number): void {
  const k = out.at.length - 1;
  if (k >= 0 && at - out.at[k] <= w && (out.s[k] > 0) === (s > 0)) {
    if (Math.abs(s) > Math.abs(out.s[k])) {
      out.at[k] = at;
      out.s[k] = s;
      out.thr[k] = thr;
    }
    return;
  }
  out.at.push(at);
  out.s.push(s);
  out.thr.push(thr);
}

/** Candidates of one pass: peak index, score and threshold (non-maximum suppression within w, by sign). */
function* scan(ctx: Ctx, domains: Domain[], w: number, out: { at: number[]; s: number[]; thr: number[] }): Generator<StepsProgress, void, void> {
  const { x, eff } = ctx;
  const kq = ctx.st.k * 1.25 * Math.sqrt(2 / w);
  const win = new Float64Array(w);
  const ring = new Float64Array(w);
  const odd = (w & 1) === 1;
  const h = w >> 1;
  let work = 0;
  for (const d of domains) {
    const a = d.start;
    const b = d.end;
    if (b - a < 2 * w + 1) {
      work += b - a;
      continue;
    }
    for (let j = 0; j < w; j++) win[j] = x[a + j];
    win.sort();
    let open = false;
    let peakAt = 0;
    let peakS = 0;
    let peakThr = 0;
    let last = 0;
    let sign = 0;
    let valley = 0;
    for (let i = a; i <= b - w; i++) {
      if (i > a) {
        // Slide: drop x[i−1], insert x[i+w−1], keeping `win` sorted.
        const old = x[i - 1];
        const nu = x[i + w - 1];
        let p = 0;
        while (win[p] !== old) p++;
        if (nu >= old) {
          while (p + 1 < w && win[p + 1] < nu) {
            win[p] = win[p + 1];
            p++;
          }
        } else {
          while (p > 0 && win[p - 1] > nu) {
            win[p] = win[p - 1];
            p--;
          }
        }
        win[p] = nu;
      }
      const M = odd ? win[h] : (win[h - 1] + win[h]) / 2;
      const r = i % w;
      if (i >= a + w) {
        const s = M - ring[r];
        const thr = kq * eff[i >> 10];
        const as = s < 0 ? -s : s;
        if (as > thr) {
          const sg = s > 0 ? 1 : -1;
          const pk = peakS < 0 ? -peakS : peakS;
          if (open && sg === sign && i - last <= 1 && !(valley < 0.5 * pk && as > 2 * valley)) {
            if (as > pk) {
              peakAt = i;
              peakS = s;
              peakThr = thr;
              valley = as;
            } else if (as < valley) valley = as;
          } else {
            if (open) emit(out, peakAt, peakS, peakThr, w);
            open = true;
            sign = sg;
            peakAt = i;
            peakS = s;
            peakThr = thr;
            valley = as;
          }
          last = i;
        }
      }
      ring[r] = M;
      if (++work >= SLICE) {
        ctx.progress.done += work;
        work = 0;
        yield ctx.progress;
      }
    }
    if (open) emit(out, peakAt, peakS, peakThr, w);
    work += w;
  }
  ctx.progress.done += work;
}

/** The edge of a peak: the most likely change point within ±w, refined by the largest difference or, for a gradual edge, the first reading that left the old level. */
function placeEdge(ctx: Ctx, p: number, s: number, lo: number, hi: number, w: number): number {
  const { x } = ctx;
  const sg = s > 0 ? 1 : -1;
  const ra = Math.max(lo, p - 4 * w);
  const rb = Math.min(hi, p + 4 * w);
  const pre = grow(ctx, rb - ra + 3 * w + 3);
  const tmp = pre.subarray(rb - ra + 1);
  // Readings are clamped to the two levels' range (± 10 % of the step) so a spike cannot pull the change point.
  let m = 0;
  for (let i = Math.max(ra, p - w); i < p; i++) tmp[m++] = x[i];
  const before = m ? median(tmp, m) : x[p - 1];
  m = 0;
  for (let i = p; i < Math.min(rb, p + w); i++) tmp[m++] = x[i];
  const after = m ? median(tmp, m) : x[p];
  const margin = 0.1 * Math.abs(s);
  const cLo = Math.min(before, after) - margin;
  const cHi = Math.max(before, after) + margin;
  const cx = (i: number) => {
    const v = x[i];
    return v < cLo ? cLo : v > cHi ? cHi : v;
  };
  pre[0] = 0;
  for (let i = ra; i < rb; i++) pre[i - ra + 1] = pre[i - ra] + cx(i);
  // The most likely single change of mean in [ra, rb) within ±w of the peak (two-segment least squares).
  const tot = pre[rb - ra];
  const len = rb - ra;
  let c0 = p;
  let best = -Infinity;
  for (let c = Math.max(ra + 1, p - w); c <= Math.min(rb - 1, p + w); c++) {
    const k = c - ra;
    const con = sg * ((tot - pre[k]) / (len - k) - pre[k] / k) * Math.sqrt((k * (len - k)) / len);
    if (con > best) {
      best = con;
      c0 = c;
    }
  }
  if (c0 <= lo) c0 = lo + 1;
  // A sharp edge (one difference carries half the step or more): the reading after the largest difference near c0.
  let at = c0;
  let bd = -Infinity;
  for (let i = Math.max(lo + 1, c0 - 1); i <= Math.min(rb - 1, c0 + 1); i++) {
    const d = sg * (cx(i) - cx(i - 1));
    if (d > bd) {
      bd = d;
      at = i;
    }
  }
  if (bd >= 0.5 * Math.abs(s)) {
    // A reading the edge fell inside starts the new level whichever level is nearer, so the lead trim removes it:
    // one 6 σ_d off the mean of 2–4 old-level readings (not `lo`, perhaps such a reading) that agree within 6 σ_d.
    const from = Math.max(lo + 1, at - 5);
    const m = at - 1 - from;
    if (m >= 2) {
      const lim = 6 * ctx.eff[at >> 10];
      let sum = 0;
      let mn = Infinity;
      let mx = -Infinity;
      for (let i = from; i < at - 1; i++) {
        const v = x[i];
        sum += v;
        if (v < mn) mn = v;
        if (v > mx) mx = v;
      }
      if (mx - mn <= lim && sg * (x[at - 1] - sum / m) >= lim) return at - 1;
    }
    return at;
  }
  // Old level: the readings well before the edge.
  const ob = Math.max(lo + 1, c0 - w);
  const oa = Math.max(lo, Math.min(ob - 1, c0 - 3 * w));
  m = 0;
  for (let i = oa; i < ob; i++) tmp[m++] = x[i];
  const old = median(tmp, m);
  // A gradual edge (settling over several readings): back to the first reading that left the old level.
  const thr = Math.max(3 * ctx.eff[c0 >> 10], 0.02 * Math.abs(s));
  let c = c0;
  if (sg * (x[c] - old) < thr && c + 1 < rb && sg * (x[c + 1] - old) >= thr) c++;
  const g = Math.max(lo + 1, c0 - w);
  while (c > g && sg * (x[c - 1] - old) >= thr) c--;
  return c;
}

/** Median and its standard error of a segment's inner readings (for the confirmation test). */
function quickLevel(ctx: Ctx, a: number, b: number, w: number): { mu: number; se: number } {
  const len = b - a;
  const q = Math.min(w, len >> 2);
  const n = len - 2 * q;
  const buf = grow(ctx, n);
  for (let i = 0; i < n; i++) buf[i] = ctx.x[a + q + i];
  const { median: mu, sigma } = medianSigma(buf, n);
  return { mu, se: (1.2533 * sigma) / Math.sqrt(Math.max(1, n)) };
}

interface PassResult {
  edges: Edge[];
  minStep: number;
}

/** One detection pass at window w: candidates, Δ_min, edge positions and the confirmation merges. */
function* pass(ctx: Ctx, domains: Domain[], w: number): Generator<StepsProgress, PassResult, void> {
  const { view, st } = ctx;
  ctx.progress.stage = 'scan';
  ctx.progress.done = 0;
  ctx.progress.total = view.n;
  const cand = { at: [] as number[], s: [] as number[], thr: [] as number[] };
  yield* scan(ctx, domains, w, cand);
  let minStep: number;
  if (st.minStep === 'auto') {
    const abs = new Float64Array(cand.s.length);
    for (let k = 0; k < abs.length; k++) abs[k] = Math.abs(cand.s[k]);
    minStep = abs.length ? 0.2 * median(abs, abs.length) : 0;
  } else minStep = st.minStep;
  ctx.progress.stage = 'segments';
  ctx.progress.done = 0;
  ctx.progress.total = cand.at.length;
  const dAbs = Math.max(2, w);
  const edges: Edge[] = [];
  let ci = 0;
  for (const d of domains) {
    // Peaks in this domain at or above the minimum step.
    const peaks: number[] = [];
    while (ci < cand.at.length && cand.at[ci] < d.start) ci++;
    while (ci < cand.at.length && cand.at[ci] < d.end) {
      if (Math.abs(cand.s[ci]) >= minStep) peaks.push(ci);
      ci++;
    }
    // Positions.
    const at: number[] = [];
    const ks: number[] = [];
    let lo = d.start;
    let placing = 0;
    for (let q = 0; q < peaks.length; q++) {
      const k = peaks[q];
      const p = cand.at[k];
      const hi = q + 1 < peaks.length ? Math.max(p + 1, cand.at[peaks[q + 1]] - w) : d.end;
      const e = placeEdge(ctx, p, cand.s[k], lo, hi, w);
      // L5: placing thousands of edges is work too; yield between them like the scan.
      placing += hi - lo;
      if (placing >= SLICE) {
        placing = 0;
        ctx.progress.done = k;
        yield ctx.progress;
      }
      if (e <= lo || e >= d.end) continue;
      at.push(e);
      ks.push(k);
      lo = e;
    }
    // Confirmation: merge neighbours whose levels do not differ (transitional segments stand between and are kept).
    const keep = new Uint8Array(at.length).fill(1);
    let segA = d.start;
    let lev: { mu: number; se: number } | null = null;
    let work = 0;
    for (let q = 0; q <= at.length; q++) {
      const segB = q < at.length ? at[q] : d.end;
      work += segB - segA;
      if (work >= SLICE) {
        work = 0;
        ctx.progress.done = ci;
        yield ctx.progress;
      }
      if (q > 0 && segB - segA >= dAbs && lev) {
        // Segment [segA, segB) against the open one before edge q − 1.
        const cur = quickLevel(ctx, segA, segB, w);
        if (Math.abs(cur.mu - lev.mu) <= Math.max(minStep, 6 * Math.SQRT2 * Math.min(cur.se, lev.se))) {
          keep[q - 1] = 0;
          // Merge: the open segment now runs from its own start to segB.
          let s0 = d.start;
          for (let r = q - 2; r >= 0; r--) {
            if (keep[r]) {
              s0 = at[r];
              break;
            }
          }
          lev = quickLevel(ctx, s0, segB, w);
          segA = segB;
          continue;
        }
        lev = cur;
      } else if (segB - segA >= dAbs) lev = quickLevel(ctx, segA, segB, w);
      else lev = null;
      segA = segB;
    }
    for (let q = 0; q < at.length; q++) {
      if (!keep[q]) continue;
      const k = ks[q];
      const e = at[q];
      let flagged = false;
      for (let i = Math.max(d.start, e - w); i < Math.min(d.end, e + w); i++) {
        if (view.flags[i]) {
          flagged = true;
          break;
        }
      }
      edges.push({ at: e, tMs: view.tMs[e], stepV: cand.s[k], strength: Math.abs(cand.s[k]) / cand.thr[k], flagged, placed: false, schedule: 'none' });
    }
    ctx.progress.done = ci;
  }
  return { edges, minStep };
}

/** Segments of the domains cut at the edges; short ones are transitional (`edges` loses those inside a transitional stretch). */
function segmentsOf(domains: Domain[], edges: Edge[], w: number): Segment[] {
  const out: Segment[] = [];
  const dAbs = Math.max(2, w);
  let e = 0;
  for (const d of domains) {
    let a = d.start;
    while (e < edges.length && edges[e].at <= d.start) e++;
    while (e < edges.length && edges[e].at < d.end) {
      const b = edges[e++].at;
      out.push({ start: a, end: b, kind: b - a < dAbs ? 'transitional' : 'visit', visit: -1 });
      a = b;
    }
    out.push({ start: a, end: d.end, kind: d.end - a < dAbs ? 'transitional' : 'visit', visit: -1 });
  }
  // Neighbouring transitional segments are one stretch; the edges inside it are dropped.
  const merged: Segment[] = [];
  let inner = false;
  for (const s of out) {
    const p = merged[merged.length - 1];
    if (p && p.kind === 'transitional' && s.kind === 'transitional' && p.end === s.start) {
      p.end = s.end;
      inner = true;
    } else merged.push(s);
  }
  if (inner) {
    let k = 0;
    let m = 0;
    for (const e of edges) {
      while (k < merged.length && merged[k].end <= e.at) k++;
      if (k < merged.length && e.at > merged[k].start && merged[k].kind === 'transitional') continue;
      edges[m++] = e;
    }
    edges.length = m;
  }
  return merged;
}

/** The steps stage as a sliced job: each `next()` does a bounded amount of work and yields its progress. */
export function* stepsJob(view: LogView, mask: SampleMask, settings: Partial<StepSettings> = {}): Generator<StepsProgress, StepsResult, void> {
  const st: StepSettings = { ...DEFAULT_STEP_SETTINGS, ...settings };
  const timings: Record<string, number> = {};
  let t = now();
  const lap = (name: string) => {
    const t2 = now();
    timings[name] = (timings[name] ?? 0) + (t2 - t);
    t = t2;
  };
  const progress: StepsProgress = { stage: 'noise', pass: 0, done: 0, total: view.n };
  const x = yield* withProgress(filledJob(view.values), progress);
  yield progress;
  const kept = maskBits(mask);
  yield progress;
  const nz = yield* noiseBlocks(x, progress);
  lap('noise');
  const ctx: Ctx = { view, x, kept, eff: nz.eff, floor: nz.floor, st, progress, scratch: new Float64Array(4096) };
  let w = st.w === 'auto' ? 5 : clampW(st.w);
  if (st.w === 'auto') {
    const sp = yield* withProgress(jumpSpacingJob(ctx, yield* withProgress(buildDomains(view, mask, 3 * w, st.gapFactor), progress)), progress);
    if (sp > 0 && sp < 15) w = clampW(sp / 3);
  }
  let passes = 0;
  let domains: Domain[] = [];
  let res: PassResult = { edges: [], minStep: 0 };
  let segments: Segment[] = [];
  for (;;) {
    passes++;
    progress.pass = passes;
    domains = yield* withProgress(buildDomains(view, mask, 3 * w, st.gapFactor), progress);
    yield progress;
    res = yield* pass(ctx, domains, w);
    segments = segmentsOf(domains, res.edges, w);
    lap('detect');
    yield progress;
    if (st.w !== 'auto' || passes >= 3) break;
    const lens: number[] = [];
    for (const s of segments) if (s.kind === 'visit') lens.push(s.end - s.start);
    if (!lens.length) break;
    const arr = Float64Array.from(lens);
    const w2 = clampW(Math.floor(quantile(arr, arr.length, 0.05) / 3));
    if (w2 === w) break;
    w = w2;
  }
  // S4: a staircase of a shorter dwell than the rest of the log is one long visit at this window: once more at its own.
  const ws = st.w === 'auto' ? yield* withProgress(swallowedWindowJob(ctx, segments, w), progress) : 0;
  yield progress;
  if (ws) {
    w = ws;
    progress.pass = ++passes;
    domains = yield* withProgress(buildDomains(view, mask, 3 * w, st.gapFactor), progress);
    yield progress;
    res = yield* pass(ctx, domains, w);
    segments = segmentsOf(domains, res.edges, w);
    lap('detect');
    yield progress;
  }
  // Settling from the edge-aligned visits, per band of visit lengths (K2, settlingBands.ts).
  progress.stage = 'settling';
  progress.total = view.n;
  const sjob = settlingStage(x, segments, res.edges, st.settling, { sigmaFloor: nz.floor, intervalMs: view.intervalMs });
  let sr: SettlingStageResult;
  for (;;) {
    const r = sjob.next();
    if (r.done) {
      sr = r.value as SettlingStageResult;
      break;
    }
    progress.done = Math.round((r.value as number) * view.n);
    yield progress;
  }
  const { settling, settlingBands, trims } = sr;
  const at = new Map<number, Edge>();
  for (const e of res.edges) at.set(e.at, e);
  lap('settling');
  yield progress;
  let visits = yield* visitsOf(ctx, segments, res.edges, trims, w);
  let classes = dwellClasses(visits);
  yield progress;
  let schedule = yield* withProgress(fitScheduleJob(visits, classes, res.edges, view.intervalMs), progress);
  if (schedule && st.placeOnSchedule && schedule.missingMs.length) {
    // D21: place the expected edges the detector did not find, then segment and measure again.
    for (const ms of schedule.missingMs) {
      const i = lowerBound(view.tMs, ms);
      if (i <= 0 || i >= view.n || at.has(i)) continue;
      const e: Edge = { at: i, tMs: view.tMs[i], stepV: NaN, strength: 0, flagged: false, placed: true, schedule: 'on' };
      res.edges.push(e);
      at.set(i, e);
    }
    yield progress;
    res.edges.sort((a, b) => a.at - b.at);
    segments = segmentsOf(domains, res.edges, w);
    yield progress;
    visits = yield* visitsOf(ctx, segments, res.edges, trims, w);
    classes = dwellClasses(visits);
    yield progress;
    const placed = res.edges.filter((e) => e.placed).length;
    schedule = yield* withProgress(fitScheduleJob(visits, classes, res.edges, view.intervalMs), progress);
    if (schedule) schedule.placed = placed;
  }
  if (schedule) {
    for (const v of visits) if (at.get(v.start)?.schedule === 'off') v.quality |= VISIT_OFF_SCHEDULE;
  }
  lap('visits');
  const sig = nz.sigma.slice().sort();
  return {
    resolved: { w, k: st.k, minStep: res.minStep, ...trims, passes, settling: st.settling.mode },
    noise: { blockSize: NOISE_BLOCK, sigma: nz.sigma, min: sig[0], median: sig[sig.length >> 1], max: sig[sig.length - 1] },
    domains: domains.map((d) => ({ start: d.start, end: d.end, after: d.after })),
    edges: res.edges,
    segments,
    visits,
    classes,
    schedule,
    settling, ...(settlingBands ? { settlingBands } : {}),
    timings,
  };
}

/** A sliced job (work.ts) inside the steps job: each of its yields is one of the steps job's, with its progress (K25b). */
function* withProgress<T>(job: Work<T>, progress: StepsProgress): Generator<StepsProgress, T, void> {
  for (;;) {
    const r = job.next();
    if (r.done) return r.value;
    yield progress;
  }
}

/** Runs the steps stage to the end (tests, the harness; the worker drives `stepsJob` in slices). */
export function detectSteps(view: LogView, mask: SampleMask, settings: Partial<StepSettings> = {}): StepsResult {
  const job = stepsJob(view, mask, settings);
  for (;;) {
    const r = job.next();
    if (r.done) return r.value;
  }
}
