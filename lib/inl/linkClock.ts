/**
 * K24b (BL293, BL296): the clock of a linked log (reference, auxiliary or code log) onto the analysed log's, fitted when
 * asked for. In order: two logs stamped by one PC clock need no fit; a log that shows the analysed log's steps (a code
 * log's changes of code, a second meter on the same output) is placed by them as a pair's logs are (pairs.ts `fitClock`);
 * else by the slow movement the two share (linkWander.ts). A wrong lock is worse than none: steps that fit at another
 * offset nearly as well are refused unless a typed offset says which, and a movement must stand out clearly. Without a
 * fit the typed offset is used and the report says why. Framework-free, sliced (work.ts).
 */
import type { LevelsResult } from './levelTypes';
import { knownClock, fitClockJob } from './pairs';
import type { ClockFit } from './pairTypes';
import { marksOf } from './pairRepeat';
import { edgeList, refine } from './pairVote';
import { defaultSelection, selectionMask } from './selection';
import { stepsJob } from './steps';
import { DEFAULT_STEP_SETTINGS, type LogClock, type LogView, type StepsResult } from './types';
import { wanderClockJob, type Series, type WanderMiss } from './linkWander';
import { part, type Work } from './work';

/** `adcCodes` (K30, BL824): an ADC's codes against its input. Codes that stop at the ends of the ADC's range, its offset and
 *  its hysteresis move the turns of the codes against the input's, so a turn does not tell two offsets apart there. */
export type LinkKindOf = 'reference' | 'auxiliary' | 'codeLog' | 'adcCodes';

export interface LinkClockReport {
  /** How the clock was had; `typed`: no fit, the typed offset (or one clock) is used and `why` says why. */
  method: 'pc-clock' | 'steps' | 'wander' | 'typed';
  /** The clock used (null: one clock). */
  clock: LogClock | null;
  /** Standard uncertainty of the offset, ms (steps: from the residual's scatter over the matched steps). */
  seMs: number;
  /** `repeats`: steps or movement fit at another offset as well; `steady`: the linked log does not move; `nothing`: no
   *  offset stands out; `short`: too few readings. */
  why?: 'repeats' | WanderMiss;
  /** Steps matched and the share of the shorter log's (`steps`), the peak over the other offsets' spread (`wander`). */
  matched?: number;
  share?: number;
  peak?: number;
  /** The offsets between which the steps cannot choose, ms (`repeats`). */
  rivals?: number[];
}

/** A step match is taken with this many steps and this share of the shorter log's. */
const MIN_STEPS = 8;
const MIN_SHARE = 0.7;
/** Another offset with this much of the best one's score is as good. */
const RIVAL = 0.9;

/** A code log's changes of code as steps, on the analysed log's reading interval (its entries may be a visit apart). */
function codeSteps(view: LogView, intervalMs: number): { view: LogView; steps: StepsResult } {
  const at: Array<{ t: number; c: number }> = [];
  for (let i = 0; i < view.n; i++) if (Number.isFinite(view.tMs[i]) && Number.isInteger(view.values[i])) at.push({ t: view.tMs[i], c: view.values[i] });
  at.sort((a, b) => a.t - b.t);
  const edges = [];
  for (let i = 1; i < at.length; i++) {
    if (at[i].c !== at[i - 1].c) edges.push({ at: i, tMs: at[i].t, stepV: at[i].c - at[i - 1].c, strength: 100, flagged: false, placed: false, schedule: 'none' as const });
  }
  return { view: { ...view, intervalMs }, steps: { edges } as unknown as StepsResult };
}

const score = (c: ClockFit['candidates'][number]) => c.matched + c.agree;

/** An ADC's codes: the offset taken only when no other matches as many steps, or the typed one is clearly nearest it. */
function adcSteps(fit: ClockFit, typedMs: number, ivMs: number): LinkClockReport | null {
  if (fit.method !== 'edges' || fit.edges.matched < MIN_STEPS || fit.edges.share < MIN_SHARE || fit.relation === 'mixed') return null;
  const top = Math.max(...fit.candidates.map((c) => c.matched));
  const alike = fit.candidates.filter((c) => c.matched >= RIVAL * top && c.relation === fit.relation).sort((x, y) => Math.abs(-x.aheadMs - typedMs) - Math.abs(-y.aheadMs - typedMs));
  const share = (m: number) => m / Math.min(fit.edges.ref, fit.edges.other);
  if (alike.length < 2) return { method: 'steps', clock: fit.clock, seMs: (fit.residual.rmsReadings * ivMs) / Math.sqrt(fit.edges.matched), matched: fit.edges.matched, share: fit.edges.share };
  const c = alike[0];
  const gap = Math.min(...alike.slice(1).map((q) => Math.abs(q.aheadMs - c.aheadMs)));
  if (typedMs !== 0 && Math.abs(-c.aheadMs - typedMs) < gap / 4) {
    return { method: 'steps', clock: { offsetMs: -c.aheadMs, ratePpm: 0, refMs: null, auto: true }, seMs: (c.rmsReadings * ivMs) / Math.sqrt(c.matched), matched: c.matched, share: share(c.matched) };
  }
  return { method: 'typed', clock: null, seMs: NaN, why: 'repeats', matched: c.matched, share: share(c.matched), rivals: alike.map((q) => -q.aheadMs) };
}

/** The step fit as a report when it is safe to use, `repeats` when another offset is as good, else null. */
function fromSteps(fit: ClockFit, log: StepsResult, other: StepsResult, typedMs: number, ivMs: number): LinkClockReport | null {
  if (fit.method !== 'edges' || fit.edges.matched < MIN_STEPS || fit.edges.share < MIN_SHARE || fit.relation === 'mixed') return null;
  const used = fit.aheadMs;
  const best = fit.candidates.find((c) => Math.abs(c.aheadMs - used) < 2 * ivMs) ?? fit.candidates[0];
  // Another code's step (fitClock says "ambiguous"), or the same steps whole runs away, where only the logs' ends tell.
  const rivals = fit.notes.some((n) => n.startsWith('ambiguous')) ? fit.candidates.filter((c) => Math.abs(c.aheadMs - used) >= 2 * ivMs && score(c) >= RIVAL * score(best)) : [];
  const a = edgeList(log);
  const b = edgeList(other);
  const { period } = marksOf(a);
  if (period > 0) {
    for (const k of [-2, -1, 1, 2]) {
      const r = refine(a, b, used + k * period, 0, 5 * ivMs, ivMs).cand;
      if (Math.abs(r.aheadMs - used) > period / 2 && score(r) >= RIVAL * score(best)) rivals.push(r);
    }
  }
  // The typed offset decides between offsets that fit alike, and only when it is clearly nearest one of them.
  const dist = (c: { aheadMs: number }) => Math.abs(-c.aheadMs - typedMs);
  const near = Math.abs(-used - typedMs);
  const gap = Math.min(...rivals.map((c) => Math.abs(c.aheadMs - used)));
  const told = typedMs !== 0 && near < gap / 4 && rivals.every((c) => dist(c) > near);
  if (rivals.length && !told) {
    return { method: 'typed', clock: null, seMs: NaN, why: 'repeats', matched: fit.edges.matched, share: fit.edges.share, rivals: [used, ...rivals.map((c) => c.aheadMs)].map((v) => -v) };
  }
  return { method: 'steps', clock: fit.clock, seMs: (fit.residual.rmsReadings * ivMs) / Math.sqrt(fit.edges.matched), matched: fit.edges.matched, share: fit.edges.share };
}

/** The log's readings less their code's level, as they are and weighed by the level (a reference scales a level, a
 *  temperature may add to it), over the settled readings of its visits. */
function deviations(view: LogView, steps: StepsResult, levels: LevelsResult): Series[] {
  let n = 0;
  let top = 0;
  for (const v of steps.visits) n += Math.max(0, v.settledEnd - v.settledStart);
  for (const l of levels.levels) if (Number.isFinite(l.value)) top = Math.max(top, Math.abs(l.value));
  const t = new Float64Array(n);
  const d = new Float64Array(n);
  const w = new Float64Array(n);
  let k = 0;
  steps.visits.forEach((v, i) => {
    const li = levels.visits[i]?.level ?? -1;
    const lv = li >= 0 ? levels.levels[li]?.value : NaN;
    if (!Number.isFinite(lv) || !(v.n > 0)) return;
    // Clipped at five of the visit's own σ: a glitch is no movement of the reference.
    const lim = Math.abs(v.mean - lv) + 5 * (v.sigma > 0 ? v.sigma : Infinity);
    for (let r = v.settledStart; r < v.settledEnd; r++) {
      const x = view.values[r] - lv;
      if (!Number.isFinite(x) || Math.abs(x) > lim || !Number.isFinite(view.tMs[r])) continue;
      t[k] = view.tMs[r];
      d[k] = x;
      w[k++] = top > 0 ? (x * lv) / top : x;
    }
  });
  const tt = t.subarray(0, k);
  return [{ t: tt, v: d.subarray(0, k) }, { t: tt, v: w.subarray(0, k) }];
}

function seriesOf(view: LogView): Series {
  const t = new Float64Array(view.n);
  const v = new Float64Array(view.n);
  let k = 0;
  for (let i = 0; i < view.n; i++) if (Number.isFinite(view.values[i]) && Number.isFinite(view.tMs[i])) (t[k] = view.tMs[i]), (v[k++] = view.values[i]);
  return { t: t.subarray(0, k), v: v.subarray(0, k) };
}

/** The linked log's clock onto the analysed log's; `typed` is used when there is no fit, and tells repeats apart. */
export function* linkClockJob(log: { view: LogView; steps: StepsResult; levels: LevelsResult }, link: LogView, kind: LinkKindOf, typed: LogClock | null): Work<LinkClockReport> {
  const none = (why: LinkClockReport['why'], more: Partial<LinkClockReport> = {}): LinkClockReport => ({ ...more, method: 'typed', clock: typed, seMs: NaN, why });
  const known = knownClock(log.view, link);
  if (known) return { method: 'pc-clock', clock: known, seMs: 0 };
  if (link.n < 2 || log.view.n < 2) return none('short');
  let other: { view: LogView; steps: StepsResult };
  const codes = kind === 'codeLog' || kind === 'adcCodes';
  if (codes) other = codeSteps(link, log.view.intervalMs);
  else {
    const mask = selectionMask(link, defaultSelection());
    const job = stepsJob(link, mask, DEFAULT_STEP_SETTINGS);
    let r = job.next();
    for (; !r.done; r = job.next()) yield 0.1;
    other = { view: link, steps: r.value as StepsResult };
  }
  const typedMs = typed?.offsetMs ?? 0;
  const iv = Math.max(log.view.intervalMs, other.view.intervalMs);
  let repeats: LinkClockReport | null = null;
  if (other.steps.edges.length >= MIN_STEPS && log.steps.edges.length >= MIN_STEPS) {
    const job = fitClockJob(log, other, { fallbackOffsetMs: typedMs });
    let r = job.next();
    for (; !r.done; r = job.next()) yield 0.3 + 0.2 * (r.value as { frac: number }).frac;
    const f = kind === 'adcCodes' ? adcSteps(r.value as ClockFit, typedMs, iv) : fromSteps(r.value as ClockFit, log.steps, other.steps, typedMs, iv);
    if (f?.method === 'steps') return f;
    repeats = f;
  }
  if (codes) return repeats ? none('repeats', repeats) : none('nothing');
  const w = yield* part(wanderClockJob(deviations(log.view, log.steps, log.levels), seriesOf(link), iv, kind === 'reference'), 0.5, 1);
  if (typeof w !== 'string') return { method: 'wander', clock: w.clock, seMs: w.seMs, peak: w.peak };
  return repeats ? none('repeats', repeats) : none(w === 'ambiguous' ? 'repeats' : w);
}
