/**
 * L7b: the hand edits of one log's visits (exclude, split, merge; `VisitEdit` in types.ts), applied in order to a copy
 * of the steps stage's result. The core runs this as its own stage (`visits`, between `steps` and `levels`), so an edit
 * reruns the levels and what follows but never the detection. Each edit is keyed by a time on the log's own clock, so
 * it finds its visit again after the steps stage runs with other settings; one that finds none is counted as missed.
 * Split and merged visits are measured as the steps stage measures them (`visitMeasurer`), with its resolved window and
 * trims; dwell classes, the schedule (D21) and its off-schedule marks are worked out again for the edited visits.
 */
import { median } from './robust';
import { dwellClasses, fitSchedule, visitMeasurer } from './steps';
import { effAt, isJunk, typicalStep } from './stepsNoise';
import {
  VISIT_EXCLUDED, VISIT_NOISY, VISIT_OFF_SCHEDULE,
  type Edge, type LogView, type SampleMask, type Segment, type StepSettings, type StepsResult, type Visit, type VisitEdit,
} from './types';

/** The reading at or before `ms` (−1 before the first). */
function readingAt(t: Float64Array, ms: number): number {
  let lo = 0;
  let hi = t.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (t[mid] <= ms) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

/** The steps result with `edits` applied (the same object when there are none). */
export function applyVisitEdits(view: LogView, mask: SampleMask, base: StepsResult, settings: Partial<StepSettings>, edits: readonly VisitEdit[]): StepsResult {
  if (!edits.length) return base;
  const measure = visitMeasurer(view, mask, settings);
  const { w, leadTrim: lead, trailTrim: trail } = base.resolved;
  const t = view.tMs;
  const segs: Segment[] = base.segments.map((s) => ({ ...s }));
  const vOf: Array<Visit | null> = segs.map((s) => (s.visit >= 0 ? { ...base.visits[s.visit] } : null));
  let edges: Edge[] = base.edges.map((e) => ({ ...e }));
  const fresh = new Set<Visit>();
  let applied = 0;
  let missed = 0;

  /** The segment holding a visit at `ms`, −1 when none. */
  const segAt = (ms: number): number => {
    const i = readingAt(t, ms);
    if (i < 0) return -1;
    let lo = 0;
    let hi = segs.length - 1;
    let k = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (segs[mid].start <= i) {
        k = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return k >= 0 && i < segs[k].end && vOf[k] ? k : -1;
  };
  /** Measures segment k again; a segment without a settled reading the selection keeps is no visit. */
  const put = (k: number, stepIn: number, excluded: boolean) => {
    const seg = segs[k];
    const at = new Set(edges.map((e) => e.at));
    const v = measure(seg, lead, trail, w, at.has(seg.start), at.has(seg.end), stepIn);
    if (!v.n) {
      seg.kind = 'flagged';
      vOf[k] = null;
      return;
    }
    seg.kind = 'visit';
    if (excluded) v.quality |= VISIT_EXCLUDED;
    vOf[k] = v;
    fresh.add(v);
  };

  for (const e of edits) {
    const k = segAt(e.atMs);
    if (k < 0) {
      missed++;
      continue;
    }
    const old = vOf[k]!;
    const excluded = !!(old.quality & VISIT_EXCLUDED);
    if (e.kind === 'exclude') {
      vOf[k] = { ...old, quality: old.quality | VISIT_EXCLUDED };
      applied++;
    } else if (e.kind === 'split') {
      const seg = segs[k];
      const j = readingAt(t, e.atMs);
      const cut = t[j] === e.atMs ? j : j + 1;
      if (cut < seg.start + 2 || cut > seg.end - 2) {
        missed++;
        continue;
      }
      const edge: Edge = { at: cut, tMs: t[cut], stepV: NaN, strength: 0, flagged: false, placed: false, schedule: 'none' };
      edges.push(edge);
      edges.sort((a, b) => a.at - b.at);
      segs.splice(k, 1, { start: seg.start, end: cut, kind: 'visit', visit: -1 }, { start: cut, end: seg.end, kind: 'visit', visit: -1 });
      vOf.splice(k, 1, null, null);
      put(k, old.stepIn, excluded);
      put(k + 1, NaN, excluded);
      const a = vOf[k];
      const b = vOf[k + 1];
      if (a && b) edge.stepV = b.stepIn = b.mean - a.mean;
      applied++;
    } else {
      let k2 = k + 1;
      while (k2 < segs.length && !vOf[k2]) k2++;
      const a = segs[k];
      const b = segs[k2];
      // Only within one detection domain: a gap, a part boundary or an exclusion keeps two visits apart.
      if (!b || base.domains.some((d) => d.start > a.start && d.start < b.end)) {
        missed++;
        continue;
      }
      const both = excluded && !!(vOf[k2]!.quality & VISIT_EXCLUDED);
      edges = edges.filter((x) => !(x.at > a.start && x.at < b.end));
      segs.splice(k, k2 - k + 1, { start: a.start, end: b.end, kind: 'visit', visit: -1 });
      vOf.splice(k, k2 - k + 1, null);
      put(k, old.stepIn, both);
      applied++;
    }
  }

  const visits: Visit[] = [];
  for (let k = 0; k < segs.length; k++) {
    const v = vOf[k];
    segs[k].visit = v ? visits.length : -1;
    if (v) visits.push(v);
  }
  // The noisy mark of a new visit from its neighbours, as the steps stage gives it.
  const sig = new Float64Array(4);
  const step = typicalStep(edges);
  for (let i = 0; i < visits.length; i++) {
    const v = visits[i];
    if (!fresh.has(v)) continue;
    if (isJunk(v.sigma, v.n, step, effAt(base.noise.sigma, v.settledStart >> 10))) v.quality |= VISIT_NOISY;
    let m = 0;
    for (const j of [i - 2, i - 1, i + 1, i + 2]) if (j >= 0 && j < visits.length && visits[j].sigma > 0) sig[m++] = visits[j].sigma;
    if (m >= 2 && v.sigma > 3 * median(sig, m)) v.quality |= VISIT_NOISY;
  }
  const classes = dwellClasses(visits);
  for (const e of edges) if (!e.placed) e.schedule = 'none';
  const schedule = fitSchedule(visits, classes, edges, view.intervalMs);
  if (schedule) schedule.placed = base.schedule?.placed ?? 0;
  const at = new Map<number, Edge>();
  for (const e of edges) at.set(e.at, e);
  for (const v of visits) {
    v.quality &= ~VISIT_OFF_SCHEDULE;
    if (schedule && at.get(v.start)?.schedule === 'off') v.quality |= VISIT_OFF_SCHEDULE;
  }
  return { ...base, edges, segments: segs, visits, classes, schedule, visitEdits: { applied, missed } };
}
