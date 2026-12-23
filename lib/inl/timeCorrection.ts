/**
 * K27a (BL581): a typed correction of a log's time stamps, for someone who knows the real timing. With t0 the log's
 * first reading, a stamp t becomes t0 + (t − t0)·factor + offsetMs. It is applied in one place, to the joined `LogView`
 * (worker/core.ts `joined`), so everything after the grouping stage (steps, dwell, gaps, schedule, rates per hour,
 * drift, Allan τ, the pair's clock and pairing, linked logs, tables, exports) reads corrected times and nothing else has to know.
 *
 * What the page keeps on a log's own clock (its range, left-out stretches, visit edits, a typed clock's reference time, markers on a visit or a time)
 * is on the corrected clock while a correction is on; `withTimes` moves it along when the correction changes.
 */

import type { InlEditState } from '../../components/Inl/useInlSession';
import type { LogInfo } from './worker/protocol';
import type { LogView } from './types';

export interface TimeCorrection {
  /** Seconds of real time per second on the stamps (1: as stamped). */
  factor: number;
  /** Added to every stamp, ms. */
  offsetMs: number;
}

/** The correction a log is shown with, and the stamp of its first reading before it (`LogInfo.time`). */
export interface AppliedTime extends TimeCorrection {
  t0Ms: number;
}

export type TimeCorrections = Readonly<Record<string, TimeCorrection>>;

export const FACTOR_RANGE: readonly [number, number] = [0.01, 100];
/** About 300 years, so a corrected stamp stays a date. */
export const OFFSET_MAX_MS = 1e13;

export const timeChanges = (c: TimeCorrection | null | undefined): c is TimeCorrection => !!c && (c.factor !== 1 || c.offsetMs !== 0);

export const timeOk = (factor: unknown, offsetMs: unknown): boolean =>
  typeof factor === 'number' && factor >= FACTOR_RANGE[0] && factor <= FACTOR_RANGE[1] && typeof offsetMs === 'number' && Math.abs(offsetMs) <= OFFSET_MAX_MS;

/** Only the entries that change something; undefined when none does. */
export function typedTimes(times: TimeCorrections | undefined): Record<string, TimeCorrection> | undefined {
  const out: Record<string, TimeCorrection> = {};
  for (const [id, c] of Object.entries(times ?? {})) if (timeChanges(c)) out[id] = { factor: c.factor, offsetMs: c.offsetMs };
  return Object.keys(out).length ? out : undefined;
}

export const sameTimes = (a: TimeCorrections | undefined, b: TimeCorrections | undefined): boolean => {
  if (a === b) return true;
  const x = typedTimes(a) ?? {};
  const y = typedTimes(b) ?? {};
  const k = Object.keys(x);
  return k.length === Object.keys(y).length && k.every((id) => y[id] && x[id].factor === y[id].factor && x[id].offsetMs === y[id].offsetMs);
};

/** A stamp corrected (a factor of 1 adds the offset alone, with no rounding of its own). */
export function correctTime(t: number, c: TimeCorrection | null | undefined, t0Ms: number): number {
  if (!c) return t;
  return (c.factor === 1 ? t : t0Ms + (t - t0Ms) * c.factor) + c.offsetMs;
}

/** The stamp behind a corrected time: the one on a 0.001 ms grid when that maps back to exactly `t`. */
export function stampedTime(t: number, c: TimeCorrection | null | undefined, t0Ms: number): number {
  if (!timeChanges(c)) return t;
  const raw = t0Ms + (t - c.offsetMs - t0Ms) / c.factor;
  const grid = Math.round(raw * 1000) / 1000;
  return correctTime(grid, c, t0Ms) === t ? grid : raw;
}

/**
 * The view with its times corrected (the same object without a correction). The parts' own arrays are left as they are.
 * `pcClock` (BL577: two logs stamped by one PC keep that clock, unfitted) no longer holds for corrected stamps, so the
 * pair's clock is then fitted from the two logs' own steps, on the corrected times, as for two meters.
 */
export function correctedView(view: LogView, c: TimeCorrection | null | undefined): LogView {
  if (!timeChanges(c) || view.n === 0) return view;
  const src = view.tMs;
  const tMs = new Float64Array(view.n);
  const t0 = src[0];
  for (let i = 0; i < view.n; i++) tMs[i] = correctTime(src[i], c, t0);
  return { ...view, tMs, intervalMs: view.intervalMs * c.factor, pcClock: null };
}

/** The interval between readings as shown (the file's, corrected). */
export const shownIntervalS = (intervalS: number, log: Pick<LogInfo, 'time'> | null | undefined): number => intervalS * (log?.time?.factor ?? 1);

/** The edit with these corrections; what it keeps on each changed log's clock moves along, so it stays on the same readings. */
export function withTimes(edit: InlEditState, logs: readonly LogInfo[], next: TimeCorrections | undefined): InlEditState {
  const times = typedTimes(next);
  const { times: before, ...rest } = edit;
  const out: InlEditState = { ...rest, ...(times ? { times } : {}) };
  for (const log of logs) {
    const a = before?.[log.id];
    const b = times?.[log.id];
    if (sameTimes(a && { x: a }, b && { x: b })) continue;
    const t0 = log.time?.t0Ms ?? log.startMs ?? 0;
    const move = (t: number) => correctTime(stampedTime(t, a, t0), b, t0);
    const sel = out.selections[log.id];
    if (sel) {
      out.selections = {
        ...out.selections,
        [log.id]: { ...sel, fromMs: sel.fromMs === null ? null : move(sel.fromMs), toMs: sel.toMs === null ? null : move(sel.toMs), exclusions: sel.exclusions.map(([p, q]): [number, number] => [move(p), move(q)]) },
      };
    }
    const visits = out.visitEdits[log.id];
    if (visits?.length) out.visitEdits = { ...out.visitEdits, [log.id]: visits.map((e) => ({ ...e, atMs: move(e.atMs) })) };
    for (const [k, clock] of Object.entries(out.clocks)) {
      if (clock.refMs !== null && k.endsWith(`|${log.id}`)) out.clocks = { ...out.clocks, [k]: { ...clock, refMs: move(clock.refMs) } };
    }
    // K27c (BL598): the markers kept by a visit or a time (pyspec/marks.ts) on this log's charts, and on those of a pair on its clock.
    const keys = [log.id, ...(out.pairs ?? []).filter((q) => q.p === log.id).map((q) => q.as ?? 'pair')].flatMap((id) => ['drift', 'aux', 'model'].map((k) => `${k}:${id}`));
    const had = out.plots?.notes;
    const moved = keys.filter((k) => had?.[k]?.some((n) => n.kind === 'marker'));
    if (had && out.plots && moved.length) {
      out.plots = { ...out.plots, notes: { ...had, ...Object.fromEntries(moved.map((k) => [k, had[k].map((n) => (n.kind === 'marker' ? { ...n, code: Math.round(move(n.code as number)) } : n))])) } };
    }
  }
  return out;
}

/** One log's correction changed (null: none). */
export function withTime(edit: InlEditState, logs: readonly LogInfo[], id: string, c: TimeCorrection | null): InlEditState {
  const next: Record<string, TimeCorrection> = { ...edit.times };
  if (c) next[id] = c;
  else delete next[id];
  return withTimes(edit, logs, next);
}
