/**
 * The steps stage of the INL & DNL analyser (step L2; docs/inl-dnl/research-steps.md §3–5, decisions D7, D11, D20,
 * D21): the robust edge detector, segments and visits with their statistics, dwell classes, the schedule fit and the
 * settling trims. Framework-free; `stepsJob` is a generator that yields after a bounded amount of work so the worker
 * (L5) can run it in slices with progress, and `detectSteps` runs it to the end.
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
 * d < 15 readings apart: at w = 5 such a staircase is a ramp, one constant score) and reruns with clamp(⌊d_min/3⌋, 2, 32) until w is stable (three passes at most).
 */
import { median, medianSigma, quantile } from './robust';
import { maskBits } from './selection';
import { settlingJob, type SettlingSpan } from './settling';
import {
  DEFAULT_STEP_SETTINGS, VISIT_CUT, VISIT_DRIFTING, VISIT_FEW, VISIT_FLAGGED, VISIT_NOISY, VISIT_OFF_SCHEDULE, VISIT_OUTLIERS,
  type BoundaryKind, type DwellClass, type Edge, type LogView, type SampleMask, type Segment, type SettlingProfile, type StepSchedule, type StepSettings, type StepsProgress,
  type StepsResult, type Visit,
} from './types';

export { DEFAULT_STEP_SETTINGS };

/** Readings per noise block (σ_d). */
export const NOISE_BLOCK = 1024;
/** Work between two yields of the job. */
const SLICE = 1 << 16;
const MAX_W = 32;
/** √(χ²₀.₉₉₉(n − 1)/(n − 1)) for n = 2…7 readings. */
const FEW_SIGMA = [1, 1, 3.291, 2.628, 2.329, 2.149, 2.026, 1.935];

interface Domain {
  start: number;
  end: number;
  after: BoundaryKind | null;
}

const now = () => globalThis.performance.now();
const clampW = (w: number) => Math.max(2, Math.min(MAX_W, Math.floor(w)));

/** The values with every NaN replaced by the reading before it (the first finite one at the start); the view's own array when there is none. */
function filled(v: Float64Array): Float64Array {
  let first = -1;
  let any = false;
  for (let i = 0; i < v.length; i++) {
    if (v[i] !== v[i]) any = true;
    else if (first < 0) first = i;
    if (any && first >= 0) break;
  }
  if (!any) return v;
  const x = new Float64Array(v.length);
  let last = first >= 0 ? v[first] : 0;
  for (let i = 0; i < v.length; i++) {
    const y = v[i];
    if (y === y) last = y;
    x[i] = last;
  }
  return x;
}

/** Noise scale σ_d per block and the readings' resolution (half the smallest non-zero difference). */
function* noiseBlocks(x: Float64Array, progress: StepsProgress): Generator<StepsProgress, { sigma: Float64Array; eff: Float64Array; floor: number }, void> {
  const n = x.length;
  const nb = Math.max(1, Math.ceil(n / NOISE_BLOCK));
  const sigma = new Float64Array(nb);
  const scratch = new Float64Array(NOISE_BLOCK);
  let qMin = Infinity;
  let maxAbs = 0;
  progress.total = nb;
  for (let b = 0; b < nb; b++) {
    const a = Math.max(1, b * NOISE_BLOCK);
    const e = Math.min(n, (b + 1) * NOISE_BLOCK);
    let m = 0;
    let q = Infinity;
    for (let i = a; i < e; i++) {
      const d = x[i] - x[i - 1];
      scratch[m++] = d;
      const ad = d < 0 ? -d : d;
      if (ad > 0 && ad < q) q = ad;
      const ax = x[i] < 0 ? -x[i] : x[i];
      if (ax > maxAbs) maxAbs = ax;
    }
    let sg = m ? medianSigma(scratch, m).sigma : NaN;
    // A dwell of a few readings: the steps widen the MAD. Over 5 % beyond 5σ: again from the rest (|Δ − median|).
    for (let round = 0; round < 3 && sg > 0; round++) {
      let k = 0;
      for (let i = 0; i < m; i++) if (scratch[i] <= 5 * sg) scratch[k++] = scratch[i];
      if (m - k <= 0.05 * m || k < 8) break;
      const s2 = 1.4826 * median(scratch, k);
      m = k;
      if (!(s2 > 0)) break;
      sg = s2;
    }
    sigma[b] = sg / Math.SQRT2;
    if (q < qMin) qMin = q;
    if (q < Infinity && sigma[b] < q / 2) sigma[b] = q / 2;
    if ((b & 63) === 63) {
      progress.done = b + 1;
      yield progress;
    }
  }
  const floor = Math.max(1e-15, 1e-12 * maxAbs, qMin < Infinity ? qMin / 2 : 0);
  let fill = floor;
  for (let b = 0; b < nb; b++) {
    if (!(sigma[b] >= floor)) sigma[b] = Number.isFinite(sigma[b]) ? floor : fill;
    fill = sigma[b];
  }
  const eff = new Float64Array(nb);
  for (let b = 0; b < nb; b++) {
    const p = sigma[Math.max(0, b - 1)];
    const c = sigma[b];
    const q = sigma[Math.min(nb - 1, b + 1)];
    const med = Math.max(Math.min(p, c), Math.min(Math.max(p, c), q));
    eff[b] = Math.max(c, med);
  }
  progress.done = nb;
  return { sigma, eff, floor };
}

/** Detection domains: the mask's kept ranges joined over short all-flagged gaps, split at part starts and time gaps. */
function buildDomains(view: LogView, mask: SampleMask, maxFlaggedGap: number, gapFactor: number): Domain[] {
  const { n, values: v, flags: f, tMs: t } = view;
  const splits: Array<{ at: number; kind: BoundaryKind }> = [];
  for (let k = 0; k < view.partStarts.length; k++) if (view.partStarts[k] > 0) splits.push({ at: view.partStarts[k], kind: 'part' });
  const lim = view.intervalMs > 0 ? gapFactor * view.intervalMs : Infinity;
  for (let i = 1; i < n; i++) if (t[i] - t[i - 1] > lim) splits.push({ at: i, kind: 'gap' });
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

interface Ctx {
  view: LogView;
  x: Float64Array;
  kept: Uint8Array;
  eff: Float64Array;
  floor: number;
  st: StepSettings;
  progress: StepsProgress;
  scratch: Float64Array;
}

const grow = (ctx: Ctx, len: number): Float64Array => {
  if (ctx.scratch.length < len) ctx.scratch = new Float64Array(Math.max(len, ctx.scratch.length * 2));
  return ctx.scratch;
};

/**
 * Adds the peak of a run of above-threshold scores; a peak of the same sign within w of the previous one is the same
 * edge (non-maximum suppression within ±w), so the larger of the two is kept.
 */
/**
 * The dwell in readings as the first differences show it: the median spacing of the jumps (differences beyond
 * k·√2·σ_d; neighbouring ones are one jump, an edge that fell inside a reading). 0 when there are too few to tell.
 */
function jumpSpacing(ctx: Ctx, domains: Domain[]): number {
  const { x, eff, kept } = ctx;
  const kq = ctx.st.k * Math.SQRT2;
  const hist = new Int32Array(66);
  let count = 0;
  for (const d of domains) {
    let prev = -1;
    let last = -2;
    for (let i = d.start + 1; i < d.end; i++) {
      const df = x[i] - x[i - 1];
      if ((df < 0 ? -df : df) <= kq * eff[i >> 10] || !kept[i] || !kept[i - 1]) continue;
      if (i - last > 1) {
        if (prev >= 0) {
          hist[Math.min(65, i - prev)]++;
          count++;
        }
        prev = i;
      }
      last = i;
    }
  }
  if (count < 8) return 0;
  let acc = 0;
  for (let g = 0; g < 66; g++) {
    acc += hist[g];
    if (2 * acc >= count) return g;
  }
  return 0;
}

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

/** Statistics of one visit's settled readings (research-steps.md §5). */
function visitStats(ctx: Ctx, seg: Segment, lead: number, trail: number, w: number, startEdge: boolean, endEdge: boolean, stepIn: number): Visit {
  const { view, x, kept } = ctx;
  const f = view.flags;
  const t = view.tMs;
  let ss = seg.start + lead;
  let se = seg.end - trail;
  for (let i = seg.start; i < Math.min(seg.end, seg.start + w); i++) if (f[i]) ss = Math.max(ss, i + 1);
  for (let i = seg.end - 1; i >= Math.max(seg.start, seg.end - w); i--) if (f[i]) se = Math.min(se, i);
  if (se < ss) se = ss;
  const len = se - ss;
  const buf = grow(ctx, 4 * len + 4);
  const vals = buf.subarray(0, len);
  const work = buf.subarray(len, 2 * len);
  const tv = buf.subarray(2 * len, 3 * len);
  const res = buf.subarray(3 * len, 4 * len);
  let m = 0;
  let flaggedOut = 0;
  const t0 = ss < view.n ? t[ss] : 0;
  for (let i = ss; i < se; i++) {
    if (kept[i]) {
      vals[m] = x[i];
      tv[m] = (t[i] - t0) / 1000;
      m++;
    } else if (f[i]) flaggedOut++;
  }
  let quality = 0;
  for (let i = seg.start; i < seg.end; i++) {
    if (f[i]) {
      quality |= VISIT_FLAGGED;
      break;
    }
  }
  if (!startEdge || !endEdge) quality |= VISIT_CUT;
  const v: Visit = {
    start: seg.start, end: seg.end, startMs: t[seg.start], endMs: t[seg.end - 1], settledStart: ss, settledEnd: se, n: 0, clipped: 0, flaggedOut,
    mean: NaN, median: NaN, sigma: NaN, se: NaN, nEff: 0, rho1: NaN, tauInt: NaN, slope: NaN, sigmaSlope: NaN, stepIn, quality, dwellClass: -1,
  };
  if (!m) return v;
  // Two rounds of median ± clip·σ_r, then the mean of the rest.
  const clip = ctx.st.clipSigma;
  for (let i = 0; i < m; i++) work[i] = vals[i];
  const r1 = medianSigma(work, m);
  // The MAD of under 8 readings is no scale: the clip goes by the noise there at least.
  const least = m < 8 ? ctx.eff[ss >> 10] || 0 : 0;
  if (r1.sigma < least) r1.sigma = least;
  let k = 0;
  for (let i = 0; i < m; i++) if (Math.abs(vals[i] - r1.median) <= clip * r1.sigma) work[k++] = vals[i];
  const r2 = k ? medianSigma(work, k) : r1;
  if (r2.sigma < least) r2.sigma = least;
  const lim = clip * r2.sigma;
  let n = 0;
  for (let i = 0; i < m; i++) {
    if (Math.abs(vals[i] - r2.median) <= lim) {
      vals[n] = vals[i];
      tv[n] = tv[i];
      n++;
    }
  }
  if (!n) return v;
  v.n = n;
  v.clipped = m - n;
  v.median = r2.median;
  let sum = 0;
  let st = 0;
  for (let i = 0; i < n; i++) {
    sum += vals[i];
    st += tv[i];
  }
  const mean = sum / n;
  const tm = st / n;
  let sxx = 0;
  let stt = 0;
  let sxt = 0;
  for (let i = 0; i < n; i++) {
    const dx = vals[i] - mean;
    const dt = tv[i] - tm;
    sxx += dx * dx;
    stt += dt * dt;
    sxt += dx * dt;
  }
  const sigma = n > 1 ? Math.sqrt(sxx / (n - 1)) : 0;
  const slope = stt > 0 ? sxt / stt : 0;
  let srr = 0;
  for (let i = 0; i < n; i++) {
    const r = vals[i] - mean - slope * (tv[i] - tm);
    res[i] = r;
    srr += r * r;
  }
  // Batch means with b = ⌈√n⌉, from four batches up (the scatter of two or three means is no standard error).
  const b = Math.ceil(Math.sqrt(n));
  const nb = Math.floor(n / b);
  let seMean = n > 1 ? sigma / Math.sqrt(n) : 0;
  let seDrift = seMean;
  if (nb >= 2) {
    let s1 = 0;
    let s2 = 0;
    for (let q = 0; q < nb; q++) {
      let bs = 0;
      for (let i = q * b; i < (q + 1) * b; i++) bs += vals[i];
      const bm = bs / b;
      s1 += bm;
      s2 += bm * bm;
    }
    const bmean = s1 / nb;
    const bvar = Math.max(0, (s2 - nb * bmean * bmean) / (nb - 1));
    seDrift = Math.sqrt(bvar / nb);
    if (nb >= 4) seMean = seDrift;
  }
  // Autocorrelation of the residuals about the line: lag 1 and the integrated time (Sokal's window, c = 5).
  let rho1 = 0;
  let tau = 1;
  if (srr > 0 && n > 2) {
    const c0 = srr / n;
    const maxLag = Math.min(n - 1, 200);
    let M = 1;
    tau = 1;
    for (; M <= maxLag; M++) {
      let acc = 0;
      for (let i = 0; i + M < n; i++) acc += res[i] * res[i + M];
      const rho = acc / n / c0;
      if (M === 1) rho1 = rho;
      tau += 2 * rho;
      if (M >= 5 * tau) break;
    }
    if (tau < 0.5) tau = 0.5;
  }
  v.mean = mean;
  v.sigma = sigma;
  v.se = seMean;
  v.nEff = seMean > 0 ? Math.min(n * 100, (sigma * sigma) / (seMean * seMean)) : n;
  v.rho1 = rho1;
  v.tauInt = tau;
  v.slope = slope;
  v.sigmaSlope = n > 2 ? Math.sqrt(srr / (n - 2)) : 0;
  const dur = n > 1 ? tv[n - 1] - tv[0] : 0;
  if (n < 3) v.quality |= VISIT_FEW;
  if (Math.abs(slope) * dur > 3 * seDrift && n >= 8) v.quality |= VISIT_DRIFTING;
  if (v.clipped > 0.01 * m) v.quality |= VISIT_OUTLIERS;
  return v;
}

/**
 * Classes of visit length (D20 at the level of visits): sorted lengths split where one is more than 1.5 × the one
 * before; cut visits join their neighbour's class. L3 groups runs by median dwell (a factor of 3) on top of these.
 */
export function dwellClasses(visits: Visit[]): DwellClass[] {
  const whole = visits.map((v, i) => i).filter((i) => !(visits[i].quality & VISIT_CUT));
  const pool = whole.length ? whole : visits.map((_, i) => i);
  const lens = pool.map((i) => visits[i].end - visits[i].start).sort((a, b) => a - b);
  const classes: DwellClass[] = [];
  const members: number[][] = [];
  for (const L of lens) {
    const c = classes[classes.length - 1];
    if (c && L <= 1.5 * c.maxLen) {
      c.maxLen = L;
      members[members.length - 1].push(L);
    } else {
      classes.push({ minLen: L, maxLen: L, medianLen: L, visits: 0, readings: 0, dominant: false });
      members.push([L]);
    }
  }
  for (let c = 0; c < classes.length; c++) classes[c].medianLen = members[c][members[c].length >> 1];
  const find = (L: number) => {
    for (let c = 0; c < classes.length; c++) if (L >= classes[c].minLen && L <= classes[c].maxLen) return c;
    return -1;
  };
  for (let i = 0; i < visits.length; i++) {
    const v = visits[i];
    const L = v.end - v.start;
    let c = find(L);
    if (c < 0) {
      // A cut visit: the class of the visit next to it when it is no longer than that class allows, else the nearest class.
      const nb = visits[i + 1] && !(visits[i + 1].quality & VISIT_CUT) ? visits[i + 1] : visits[i - 1];
      const cn = nb ? find(nb.end - nb.start) : -1;
      if (cn >= 0 && L <= classes[cn].maxLen + 1) c = cn;
      else {
        let best = Infinity;
        for (let q = 0; q < classes.length; q++) {
          const d = Math.abs(Math.log(L / classes[q].medianLen));
          if (d < best) {
            best = d;
            c = q;
          }
        }
      }
    }
    v.dwellClass = c;
    if (c >= 0) {
      classes[c].visits++;
      classes[c].readings += L;
    }
  }
  let dom = -1;
  for (let c = 0; c < classes.length; c++) if (dom < 0 || classes[c].readings > classes[dom].readings) dom = c;
  if (dom >= 0) classes[dom].dominant = true;
  return classes;
}

/** D21: period and phase of the dominant class's edges when ≥ 80 % of its whole visits share one length (± 1 reading). */
export function fitSchedule(visits: Visit[], classes: DwellClass[], edges: Edge[], intervalMs: number): StepSchedule | null {
  const dom = classes.findIndex((c) => c.dominant);
  if (dom < 0 || !(intervalMs > 0)) return null;
  const vs = visits.filter((v) => v.dwellClass === dom && !(v.quality & VISIT_CUT));
  if (vs.length < 3) return null;
  const counts = new Map<number, number>();
  for (const v of vs) counts.set(v.end - v.start, (counts.get(v.end - v.start) ?? 0) + 1);
  let L = 0;
  let best = -1;
  for (const len of counts.keys()) {
    const c = (counts.get(len - 1) ?? 0) + (counts.get(len) ?? 0) + (counts.get(len + 1) ?? 0);
    if (c > best || (c === best && (counts.get(len) ?? 0) > (counts.get(L) ?? 0))) {
      best = c;
      L = len;
    }
  }
  const share = best / vs.length;
  if (share < 0.8) return null;
  // Edges that start the class's visits (cut ones included when they start at an edge).
  const starts = visits.filter((v) => v.dwellClass === dom && Number.isFinite(v.stepIn)).map((v) => v.startMs);
  if (starts.length < 3) return null;
  let P = L * intervalMs;
  const t0 = starts[0];
  let phase = t0;
  let use = starts.map(() => true);
  let ks = starts.map((t) => Math.round((t - t0) / P));
  for (let it = 0; it < 4; it++) {
    let n = 0;
    let sk = 0;
    let st = 0;
    let skk = 0;
    let skt = 0;
    for (let i = 0; i < starts.length; i++) {
      if (!use[i]) continue;
      const k = ks[i];
      const tt = starts[i] - t0;
      n++;
      sk += k;
      st += tt;
      skk += k * k;
      skt += k * tt;
    }
    const den = n * skk - sk * sk;
    if (n < 2 || den <= 0) return null;
    P = (n * skt - sk * st) / den;
    phase = t0 + (st - P * sk) / n;
    ks = starts.map((t) => Math.round((t - phase) / P));
    const r = starts.map((t, i) => t - phase - ks[i] * P);
    const abs = Float64Array.from(r, Math.abs);
    const mad = abs.length ? median(abs.slice(), abs.length) : 0;
    const tol = Math.max(1.5 * intervalMs, 4.5 * 1.4826 * mad);
    use = r.map((x) => Math.abs(x) <= tol);
  }
  const res = starts.map((t, i) => t - phase - ks[i] * P);
  const tol = Math.max(1.5 * intervalMs, 4 * Math.sqrt(res.reduce((a, r, i) => a + (use[i] ? r * r : 0), 0) / Math.max(1, use.filter(Boolean).length)));
  // Edges that wander by an eighth of the period (rms) keep no schedule: slots would be shared and skipped.
  if (2 * tol > P && tol > 1.5 * intervalMs) return null;
  let firstK = Infinity;
  let lastK = -Infinity;
  for (let i = 0; i < ks.length; i++) {
    if (!use[i]) continue;
    if (ks[i] < firstK) firstK = ks[i];
    if (ks[i] > lastK) lastK = ks[i];
  }
  const lo = phase + firstK * P - tol;
  const hi = phase + lastK * P + tol;
  const seen = new Set<number>();
  const off: number[] = [];
  let on = 0;
  let sr = 0;
  for (let e = 0; e < edges.length; e++) {
    const ed = edges[e];
    if (ed.tMs < lo || ed.tMs > hi) continue;
    const k = Math.round((ed.tMs - phase) / P);
    const r = ed.tMs - phase - k * P;
    if (Math.abs(r) <= tol) {
      ed.schedule = 'on';
      seen.add(k);
      on++;
      sr += r * r;
    } else {
      ed.schedule = 'off';
      off.push(e);
    }
  }
  const missingMs: number[] = [];
  for (let k = firstK; k <= lastK; k++) if (!seen.has(k)) missingMs.push(phase + k * P);
  return { dwellClass: dom, lengthReadings: L, share, periodMs: P, phaseMs: phase, firstK, lastK, residualMs: on ? Math.sqrt(sr / on) : 0, onSchedule: on, off, missingMs, placed: 0 };
}

function lowerBound(t: Float64Array, v: number): number {
  let lo = 0;
  let hi = t.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (t[mid] < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Visits with statistics from the segments, plus the noisy-visit flag from each visit's neighbours. */
function* visitsOf(ctx: Ctx, segments: Segment[], edges: Edge[], lead: number, trail: number, w: number): Generator<StepsProgress, Visit[], void> {
  const at = new Map<number, Edge>();
  for (const e of edges) at.set(e.at, e);
  const visits: Visit[] = [];
  ctx.progress.stage = 'visits';
  ctx.progress.done = 0;
  ctx.progress.total = segments.length;
  let work = 0;
  for (let s = 0; s < segments.length; s++) {
    const seg = segments[s];
    seg.visit = -1;
    if (seg.kind === 'transitional') continue;
    const ein = at.get(seg.start);
    const v = visitStats(ctx, seg, lead, trail, w, !!ein, at.has(seg.end), ein ? ein.stepV : NaN);
    if (!v.n) {
      seg.kind = 'flagged';
      continue;
    }
    seg.kind = 'visit';
    seg.visit = visits.length;
    visits.push(v);
    work += seg.end - seg.start;
    if (work >= SLICE) {
      work = 0;
      ctx.progress.done = s;
      yield ctx.progress;
    }
  }
  const sig = new Float64Array(4);
  for (let i = 0; i < visits.length; i++) {
    let m = 0;
    for (const j of [i - 2, i - 1, i + 1, i + 2]) if (j >= 0 && j < visits.length && visits[j].sigma > 0) sig[m++] = visits[j].sigma;
    if (m < 2) continue;
    const v = visits[i];
    let ref = median(sig, m);
    let lim = 3;
    if (v.n < 8) {
      // σ of a few readings scatters (99.9 % point), the neighbours' too: they count as the noise there at least.
      lim *= FEW_SIGMA[v.n];
      const least = ctx.eff[v.settledStart >> 10] || 0;
      if (ref < least) ref = least;
    }
    if (v.sigma > lim * ref) v.quality |= VISIT_NOISY;
  }
  return visits;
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
  const x = filled(view.values);
  const kept = maskBits(mask);
  const nz = yield* noiseBlocks(x, progress);
  lap('noise');
  const ctx: Ctx = { view, x, kept, eff: nz.eff, floor: nz.floor, st, progress, scratch: new Float64Array(4096) };
  let w = st.w === 'auto' ? 5 : clampW(st.w);
  if (st.w === 'auto') {
    const sp = jumpSpacing(ctx, buildDomains(view, mask, 3 * w, st.gapFactor));
    if (sp > 0 && sp < 15) w = clampW(sp / 3);
  }
  let passes = 0;
  let domains: Domain[] = [];
  let res: PassResult = { edges: [], minStep: 0 };
  let segments: Segment[] = [];
  for (;;) {
    passes++;
    progress.pass = passes;
    domains = buildDomains(view, mask, 3 * w, st.gapFactor);
    res = yield* pass(ctx, domains, w);
    segments = segmentsOf(domains, res.edges, w);
    lap('detect');
    if (st.w !== 'auto' || passes >= 3) break;
    const lens: number[] = [];
    for (const s of segments) if (s.kind === 'visit') lens.push(s.end - s.start);
    if (!lens.length) break;
    const arr = Float64Array.from(lens);
    const w2 = clampW(Math.floor(quantile(arr, arr.length, 0.05) / 3));
    if (w2 === w) break;
    w = w2;
  }
  // Settling from the edge-aligned visits.
  progress.stage = 'settling';
  const at = new Map<number, Edge>();
  for (const e of res.edges) at.set(e.at, e);
  const spans: SettlingSpan[] = [];
  for (const s of segments) {
    if (s.kind !== 'visit') continue;
    spans.push({ start: s.start, end: s.end, stepIn: at.get(s.start)?.stepV ?? NaN, stepOut: at.get(s.end)?.stepV ?? NaN });
  }
  const tolLsb = st.settling.mode === 'auto' ? st.settling.tolLsb : 0.1;
  const sjob = settlingJob(x, spans, { tolLsb, sigmaFloor: nz.floor, intervalMs: view.intervalMs });
  let settling: SettlingProfile;
  progress.total = view.n;
  for (;;) {
    const r = sjob.next();
    if (r.done) {
      settling = r.value as SettlingProfile;
      break;
    }
    progress.done = Math.round((r.value as number) * view.n);
    yield progress;
  }
  let lead: number;
  let trail: number;
  if (st.settling.mode === 'auto') {
    lead = settling.leadTrim;
    trail = settling.trailTrim;
  } else {
    const iv = view.intervalMs > 0 ? view.intervalMs : 1000;
    lead = Math.max(0, Math.ceil((st.settling.leadS * 1000) / iv - 1e-9));
    trail = Math.max(0, Math.ceil((st.settling.trailS * 1000) / iv - 1e-9));
  }
  lap('settling');
  yield progress;
  let visits = yield* visitsOf(ctx, segments, res.edges, lead, trail, w);
  let classes = dwellClasses(visits);
  let schedule = fitSchedule(visits, classes, res.edges, view.intervalMs);
  if (schedule && st.placeOnSchedule && schedule.missingMs.length) {
    // D21: place the expected edges the detector did not find, then segment and measure again.
    for (const ms of schedule.missingMs) {
      const i = lowerBound(view.tMs, ms);
      if (i <= 0 || i >= view.n || at.has(i)) continue;
      const e: Edge = { at: i, tMs: view.tMs[i], stepV: NaN, strength: 0, flagged: false, placed: true, schedule: 'on' };
      res.edges.push(e);
      at.set(i, e);
    }
    res.edges.sort((a, b) => a.at - b.at);
    segments = segmentsOf(domains, res.edges, w);
    visits = yield* visitsOf(ctx, segments, res.edges, lead, trail, w);
    classes = dwellClasses(visits);
    const placed = res.edges.filter((e) => e.placed).length;
    schedule = fitSchedule(visits, classes, res.edges, view.intervalMs);
    if (schedule) schedule.placed = placed;
  }
  if (schedule) {
    for (const v of visits) if (at.get(v.start)?.schedule === 'off') v.quality |= VISIT_OFF_SCHEDULE;
  }
  lap('visits');
  const sig = nz.sigma.slice().sort();
  return {
    resolved: { w, k: st.k, minStep: res.minStep, leadTrim: lead, trailTrim: trail, passes, settling: st.settling.mode },
    noise: { blockSize: NOISE_BLOCK, sigma: nz.sigma, min: sig[0], median: sig[sig.length >> 1], max: sig[sig.length - 1] },
    domains: domains.map((d) => ({ start: d.start, end: d.end, after: d.after })),
    edges: res.edges,
    segments,
    visits,
    classes,
    schedule,
    settling,
    timings,
  };
}

/** L7b: measures a segment as the stage does (visitEdits.ts, after a hand split or merge); `w` and the trims as resolved. */
export function visitMeasurer(view: LogView, mask: SampleMask, settings: Partial<StepSettings> = {}): (seg: Segment, lead: number, trail: number, w: number, startEdge: boolean, endEdge: boolean, stepIn: number) => Visit {
  const st: StepSettings = { ...DEFAULT_STEP_SETTINGS, ...settings };
  const ctx: Ctx = { view, x: filled(view.values), kept: maskBits(mask), eff: new Float64Array(0), floor: 0, st, progress: { stage: 'visits', pass: 0, done: 0, total: 0 }, scratch: new Float64Array(4096) };
  return (seg, lead, trail, w, startEdge, endEdge, stepIn) => visitStats(ctx, seg, lead, trail, w, startEdge, endEdge, stepIn);
}

/** Runs the steps stage to the end (tests, the harness; the worker drives `stepsJob` in slices). */
export function detectSteps(view: LogView, mask: SampleMask, settings: Partial<StepSettings> = {}): StepsResult {
  const job = stepsJob(view, mask, settings);
  for (;;) {
    const r = job.next();
    if (r.done) return r.value;
  }
}
