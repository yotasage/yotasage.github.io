// The clocks of a group of logs (D19: "against the first log of a pair or group"; K1, BL242). Every log's clock is
// fitted onto one reference log, the one whose readings start first (the first of the given order on a tie), so the
// reference and every fit stay the same when P and N are swapped or the logs listed in another order, and a log keeps
// its correction. `LogClock` arithmetic (inverse, composition) and a fit turned around. Framework-free.
import type { ClockFit, ClockSettings } from './pairTypes';
import type { LogClock, LogView, StepsResult } from './types';

/** The clock that leaves a log's times as they are (the reference's own). */
export const IDENTITY_CLOCK: Readonly<LogClock> = Object.freeze({ offsetMs: 0, ratePpm: 0, refMs: null, auto: true });

/** Index of the reference log: the earliest first reading, the first in the list on a tie (and for logs without times). */
export function clockReference(views: ReadonlyArray<Pick<LogView, 'n' | 'tMs'>>): number {
  let best = 0;
  let at = Infinity;
  views.forEach((v, i) => {
    const t = v.n ? v.tMs[0] : NaN;
    if (t < at) {
      at = t;
      best = i;
    }
  });
  return best;
}

/** u = t + o + r·(t − m) as slope and intercept (u = k·t + c). `refMs` null (a log's first time) needs no value when the
 *  rate is 0, else `firstMs`. */
function linear(c: LogClock, firstMs = 0): { k: number; c: number } {
  const r = c.ratePpm * 1e-6;
  const m = c.refMs ?? firstMs;
  return { k: 1 + r, c: c.offsetMs - r * m };
}

/** A clock from slope and intercept, about `refMs` (null when the rate is 0). */
function fromLinear(k: number, c: number, refMs: number, auto: boolean): LogClock {
  const r = k - 1;
  if (r === 0) return { offsetMs: c, ratePpm: 0, refMs: null, auto };
  return { offsetMs: c + r * refMs, ratePpm: r * 1e6, refMs, auto };
}

/** The inverse: if `c` takes log X's times onto log Y's clock, the result takes Y's onto X's. */
export function invertClock(c: LogClock, firstMs = 0): LogClock {
  if (c.ratePpm === 0) return { offsetMs: -c.offsetMs, ratePpm: 0, refMs: null, auto: c.auto };
  // About X's reference instant mapped onto Y's clock (m + o), where the offset is again −o: exact, no cancellation.
  const k = 1 + c.ratePpm * 1e-6;
  const m = c.refMs ?? firstMs;
  return { offsetMs: -c.offsetMs, ratePpm: (1 / k - 1) * 1e6, refMs: m + c.offsetMs, auto: c.auto };
}

/** `outer` after `inner`: X → Y by `inner`, then Y → Z by `outer` (log X onto Z). */
export function composeClocks(outer: LogClock, inner: LogClock, firstMs = 0): LogClock {
  const i = linear(inner, firstMs);
  const o = linear(outer, firstMs);
  const ref = inner.refMs ?? outer.refMs ?? firstMs;
  return fromLinear(o.k * i.k, o.k * i.c + o.c, ref, inner.auto && outer.auto);
}

/** The clock of log N onto log P's from both logs' clocks onto one reference. */
export function pairClock(p: LogClock, n: LogClock): LogClock {
  return composeClocks(invertClock(p), n);
}

/**
 * A fit of `other` onto `ref` turned into a fit of `ref` onto `other`: the clock inverted, offsets and differences
 * negated, the rate's slope inverted, the edge counts swapped (`spanMs` of the new other log, for the rate's shift).
 */
export function flipFit(fit: ClockFit, spanMs: number): ClockFit {
  const s = fit.rate.ppm * 1e-6;
  const s2 = 1 / (1 + s) - 1;
  const iv = fit.vote.binMs;
  return {
    ...fit,
    clock: invertClock(fit.clock),
    aheadMs: -fit.aheadMs,
    edges: { ...fit.edges, ref: fit.edges.other, other: fit.edges.ref },
    vote: { ...fit.vote },
    candidates: fit.candidates.map((c) => ({ ...c, aheadMs: -c.aheadMs })),
    diffMs: { median: -fit.diffMs.median, min: -fit.diffMs.max, max: -fit.diffMs.min },
    rate: { ...fit.rate, ppm: s2 * 1e6, sePpm: fit.rate.sePpm / ((1 + s) * (1 + s)), shiftReadings: iv > 0 ? (Math.abs(s2) * spanMs) / iv : fit.rate.shiftReadings },
    residual: { ...fit.residual },
    notes: [...fit.notes],
  };
}

/** The settings of a fit turned around (the typed header offset belongs to the other log). */
export function flipClockSettings(cs: Partial<ClockSettings>): Partial<ClockSettings> {
  return cs.fallbackOffsetMs === undefined ? cs : { ...cs, fallbackOffsetMs: -cs.fallbackOffsetMs };
}

export interface GroupClocks {
  /** The reference log's index. */
  ref: number;
  /** Per log: its clock onto the reference's (the identity for the reference) and the fit (null for the reference). */
  clocks: LogClock[];
  fits: Array<ClockFit | null>;
}

/**
 * D19 for a group: every log fitted onto the reference (`clockReference`) by `fit` (pairs.ts `fitClock`, given so this
 * module stays small); `clocks[i]` then takes log i's times onto the reference clock, and `pairClock` gives any pair.
 */
export function fitGroupClocks(
  logs: ReadonlyArray<{ view: LogView; steps: StepsResult }>,
  fit: (ref: { view: LogView; steps: StepsResult }, other: { view: LogView; steps: StepsResult }) => ClockFit,
): GroupClocks {
  const ref = clockReference(logs.map((l) => l.view));
  const fits = logs.map((l, i) => (i === ref ? null : fit(logs[ref], l)));
  return { ref, clocks: fits.map((f) => (f ? f.clock : { ...IDENTITY_CLOCK })), fits };
}
