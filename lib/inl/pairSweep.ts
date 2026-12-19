/**
 * The pair's differential sweep (step V2a, D34, notes-V0.md §4): a reading-by-reading P − N and (P + N)/2 over the
 * whole time, transitions included, as log views on P's times, so the overview (`overview.ts`) draws them as it draws
 * a log: pan, zoom, P's run bands, the range drag and the exclusions on P's clock work unchanged.
 *
 * Pairing is the pairs stage's own rule (`pairs.ts` `pairReadings`), over the whole logs instead of one visit pair:
 * N's times corrected by the pair's clock, each P reading paired with N's nearest reading when they are within
 * `pairWithin` × the larger interval, one to one (an N reading already taken leaves the next P reading unpaired), NaN
 * where nothing pairs; when N is read more slowly than P, nearest without the one-to-one rule (K9, BL423). Nothing is clipped and no mask applies (it is the raw signal; the pair's analysis keeps its own
 * clipping and selection). Flags are the union of the two readings' flags, N's flag names joined after P's.
 *
 * One merge pass, O(nP + nN). Framework-free.
 */

import { correctedTimes } from './pairs';
import { MAX_FLAG_BITS, type LogClock, type LogView } from './types';
import { pairLaneId } from './pairLane';

export { pairLaneId, parsePairLaneId, type PairLaneKind } from './pairLane';

/** The pairing distance in ms: `pairWithin` × the larger of the two intervals (1 s when neither is known). */
export function pairWithinMs(p: LogView, n: LogView, pairWithin: number): number {
  return pairWithin * (Math.max(p.intervalMs || 0, n.intervalMs || 0) || 1000);
}

/**
 * K9 (BL423): whether the sweep pairs one to one (the pairs stage's rule): when N is read at least as often as P
 * (within 5 %), or either interval is unknown. When N is slower, each P reading takes N's nearest reading without the
 * rule, so the A − B line has no holes where N is slower (its visit means then differ from `PairedVisit.diff`).
 */
export function oneToOne(p: LogView, n: LogView): boolean {
  const a = p.intervalMs || 0;
  const b = n.intervalMs || 0;
  return !(a > 0 && b > 0) || b <= a * 1.05;
}

/**
 * For each P reading, the index of the N reading it pairs with, or −1. `tn` is N's times on P's clock
 * (`correctedTimes`). The same loop as the pairs stage's `pairReadings`, over every reading of both logs; `unique`
 * false (K9, BL423) lets several P readings take the same N reading.
 */
export function pairPartners(p: LogView, tn: Float64Array, nN: number, withinMs: number, unique = true): Int32Array {
  const tp = p.tMs;
  const nP = p.n;
  const out = new Int32Array(nP).fill(-1);
  if (!nN) return out;
  let k = 0;
  let last = -1;
  for (let i = 0; i < nP; i++) {
    const t = tp[i];
    while (k + 1 < nN && tn[k + 1] <= t) k++;
    let j = k;
    if (j + 1 < nN && Math.abs(tn[j + 1] - t) < Math.abs(tn[j] - t)) j++;
    if (!(Math.abs(tn[j] - t) <= withinMs) || (unique && j <= last)) continue;
    last = j;
    out[i] = j;
  }
  return out;
}

/** P's flag names followed by N's that P lacks (at most MAX_FLAG_BITS), and N's bit map into them. */
function joinFlags(p: LogView, n: LogView): { names: string[]; nBit: Uint8Array } {
  const names = p.flagNames.slice(0, MAX_FLAG_BITS);
  const nBit = new Uint8Array(256);
  const map: number[] = [];
  n.flagNames.forEach((name, b) => {
    let at = names.indexOf(name);
    if (at < 0 && names.length < MAX_FLAG_BITS) at = names.push(name) - 1;
    // A name beyond the bits left shares the last bit (still flagged, under another name).
    map[b] = at < 0 ? MAX_FLAG_BITS - 1 : at;
  });
  for (let f = 1; f < 256; f++) {
    let o = 0;
    for (let b = 0; b < 8; b++) if (f & (1 << b)) o |= 1 << (map[b] ?? b);
    nBit[f] = o;
  }
  return { names, nBit };
}

/** A view on P's times with `values` and `flags` (P's times, parts and interval shared, not copied). */
function viewOf(p: LogView, id: string, values: Float64Array, flags: Uint8Array, flagNames: string[]): LogView {
  return { log: id, n: p.n, values, tMs: p.tMs, timed: p.timed, flags, flagNames, partStarts: p.partStarts, partIds: p.partIds, intervalMs: p.intervalMs };
}

/** The sweep's views, each when asked for. */
export interface PairSweep {
  diff: LogView | null;
  cm: LogView | null;
  /** Readings of P paired with one of N. */
  paired: number;
}

/**
 * The pair's sweep: `pair:diff` (P − N) and `pair:cm` ((P + N)/2), as `make` asks, on P's times, each P reading
 * paired with N's nearest reading in corrected time within `pairWithin` (`clock`: N's clock onto P's, the pairs
 * stage's). `ids` gives the views' `log` (the lane ids; default `pairLaneId` of the two logs).
 */
export function pairSweepViews(
  p: LogView, n: LogView, clock: LogClock, pairWithin: number, make: 'diff' | 'cm' | 'both' = 'diff', ids?: { diff: string; cm: string },
): PairSweep {
  const tn = correctedTimes(n, clock);
  const partner = pairPartners(p, tn, n.n, pairWithinMs(p, n, pairWithin), oneToOne(p, n));
  const nP = p.n;
  const pv = p.values;
  const nv = n.values;
  const pf = p.flags;
  const nf = n.flags;
  const { names, nBit } = joinFlags(p, n);
  const diff = make === 'cm' ? null : new Float64Array(nP);
  const cm = make === 'diff' ? null : new Float64Array(nP);
  const flags = new Uint8Array(nP);
  let paired = 0;
  for (let i = 0; i < nP; i++) {
    const j = partner[i];
    if (j < 0) {
      if (diff) diff[i] = NaN;
      if (cm) cm[i] = NaN;
      flags[i] = pf[i];
      continue;
    }
    const a = pv[i];
    const b = nv[j];
    if (diff) diff[i] = a - b;
    if (cm) cm[i] = (a + b) / 2;
    flags[i] = pf[i] | nBit[nf[j]];
    paired++;
  }
  const id = ids ?? { diff: pairLaneId('diff', p.log, n.log), cm: pairLaneId('cm', p.log, n.log) };
  return { diff: diff ? viewOf(p, id.diff, diff, flags, names) : null, cm: cm ? viewOf(p, id.cm, cm, flags, names) : null, paired };
}
