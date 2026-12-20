// The visits of the steps stage (moved out of steps.ts unchanged in K25b, BL248, so steps.ts stays under its budget):
// the stage's context, each visit's statistics from its settled readings (research-steps.md §5), the dwell classes,
// the schedule fit, the visits of a set of segments as a sliced job, and `visitMeasurer` for visitEdits.ts. steps.ts
// re-exports `dwellClasses`, `fitSchedule` and `visitMeasurer`. Framework-free.
import { median, medianSigma } from './robust';
import { CHUNK, drain, type Work } from './work';
import { maskBits } from './selection';
import { trimsAt, type Trims } from './settlingBands';
import { effAt, noisyAmong, typicalStep } from './stepsNoise';
import {
  DEFAULT_STEP_SETTINGS, VISIT_CUT, VISIT_DRIFTING, VISIT_FEW, VISIT_FLAGGED, VISIT_NOISY, VISIT_OUTLIERS,
  type DwellClass, type Edge, type LogView, type SampleMask, type Segment, type StepSchedule, type StepSettings, type StepsProgress, type Visit,
} from './types';

/** Work between two yields of the job (K25b: 2¹⁵, about 8 ms of the detector's work on a day-long log). */
export const SLICE = 1 << 15;

export interface Ctx {
  view: LogView;
  x: Float64Array;
  kept: Uint8Array;
  eff: Float64Array;
  floor: number;
  st: StepSettings;
  progress: StepsProgress;
  scratch: Float64Array;
}

export const grow = (ctx: Ctx, len: number): Float64Array => {
  if (ctx.scratch.length < len) ctx.scratch = new Float64Array(Math.max(len, ctx.scratch.length * 2));
  return ctx.scratch;
};

/** The values with every NaN replaced by the reading before it (the first finite one at the start); the view's own array when there is none. */
export function filled(v: Float64Array): Float64Array {
  return drain(filledJob(v));
}

/** `filled` as a sliced job (K25b): a yield every 2¹⁸ readings scanned and 2¹⁶ copied. */
export function* filledJob(v: Float64Array): Work<Float64Array> {
  let first = -1;
  let any = false;
  for (let i = 0; i < v.length; i++) {
    if ((i & 0x3ffff) === 0x3ffff) yield 0;
    if (v[i] !== v[i]) any = true;
    else if (first < 0) first = i;
    if (any && first >= 0) break;
  }
  if (!any) return v;
  const x = new Float64Array(v.length);
  let last = first >= 0 ? v[first] : 0;
  for (let i = 0; i < v.length; i++) {
    if ((i & 0xffff) === 0xffff) yield 0;
    const y = v[i];
    if (y === y) last = y;
    x[i] = last;
  }
  return x;
}

/** Statistics of one visit's settled readings (research-steps.md §5). */
export function visitStats(ctx: Ctx, seg: Segment, lead: number, trail: number, w: number, startEdge: boolean, endEdge: boolean, stepIn: number): Visit {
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
  return drain(fitScheduleJob(visits, classes, edges, intervalMs));
}

/** `fitSchedule` as a sliced job (K25b, BL248): a yield between its passes over the visits and edges. */
export function* fitScheduleJob(visits: Visit[], classes: DwellClass[], edges: Edge[], intervalMs: number): Work<StepSchedule | null> {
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
  yield 0.1;
  // Edges that start the class's visits (cut ones included when they start at an edge).
  const starts = visits.filter((v) => v.dwellClass === dom && Number.isFinite(v.stepIn)).map((v) => v.startMs);
  if (starts.length < 3) return null;
  yield 0.2;
  let P = L * intervalMs;
  const t0 = starts[0];
  let phase = t0;
  const use = starts.map(() => true);
  const ks = starts.map((t) => Math.round((t - t0) / P));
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
    // K25b: the passes over the starts in pieces of `CHUNK` (the same values as the maps they replace).
    const r = new Array<number>(starts.length);
    const abs = new Float64Array(starts.length);
    for (let i = 0; i < starts.length; i++) {
      if (i % CHUNK === CHUNK - 1) yield 0.2 + 0.15 * (it + (0.5 * i) / starts.length);
      ks[i] = Math.round((starts[i] - phase) / P);
      r[i] = starts[i] - phase - ks[i] * P;
      abs[i] = Math.abs(r[i]);
    }
    yield 0.2 + 0.15 * (it + 0.5);
    const mad = abs.length ? median(abs, abs.length) : 0;
    yield 0.2 + 0.15 * (it + 0.75);
    const tol = Math.max(1.5 * intervalMs, 4.5 * 1.4826 * mad);
    for (let i = 0; i < starts.length; i++) use[i] = Math.abs(r[i]) <= tol;
    yield 0.2 + 0.15 * (it + 1);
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
    if (e % CHUNK === 0) yield 0.8 + (0.2 * e) / edges.length;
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

export function lowerBound(t: Float64Array, v: number): number {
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
export function* visitsOf(ctx: Ctx, segments: Segment[], edges: Edge[], trims: Trims, w: number): Generator<StepsProgress, Visit[], void> {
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
    const [lead, trail] = trimsAt(trims, seg.end - seg.start);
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
  ctx.progress.done = segments.length;
  yield ctx.progress;
  const sig = new Float64Array(4);
  const step = typicalStep(edges);
  for (let i = 0; i < visits.length; i++) {
    if (noisyAmong(visits, i, step, ctx.eff[visits[i].settledStart >> 10], sig)) visits[i].quality |= VISIT_NOISY;
    if ((i + 1) % CHUNK === 0) yield ctx.progress;
  }
  return visits;
}

/**
 * L7b: measures a segment as the stage does (visitEdits.ts, after a hand split or merge); `w` and the trims as resolved,
 * `noise` the stage's σ_d per block (`StepsResult.noise.sigma`), which floors the clip of a visit under 8 readings.
 */
export function visitMeasurer(view: LogView, mask: SampleMask, settings: Partial<StepSettings> = {}, noise: ArrayLike<number> = []): (seg: Segment, lead: number, trail: number, w: number, startEdge: boolean, endEdge: boolean, stepIn: number) => Visit {
  const st: StepSettings = { ...DEFAULT_STEP_SETTINGS, ...settings };
  const eff = new Float64Array(noise.length);
  for (let b = 0; b < eff.length; b++) eff[b] = effAt(noise, b);
  const ctx: Ctx = { view, x: filled(view.values), kept: maskBits(mask), eff, floor: 0, st, progress: { stage: 'visits', pass: 0, done: 0, total: 0 }, scratch: new Float64Array(4096) };
  return (seg, lead, trail, w, startEdge, endEdge, stepIn) => visitStats(ctx, seg, lead, trail, w, startEdge, endEdge, stepIn);
}
