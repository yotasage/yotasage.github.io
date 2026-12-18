/**
 * The chosen part of a log → a sample mask (docs/inl-dnl/architecture.md §3 stage 3; decision D11).
 *
 * A selection is a time range, excluded time ranges and the flag kinds whose readings are left out (all by default,
 * D11). It is applied to a log view's times (or the times on the reference clock, `alignedTimes`, when one range is
 * chosen for a pair) and gives the kept samples as sorted, disjoint index ranges, with counts of why the others were
 * left out. A reading that is not a number is never kept.
 */

import { ALL_FLAGS, type SampleMask, type Selection } from './types';
import { drain, type Work } from './work';

/** Everything, flagged readings left out (D11). */
export function defaultSelection(): Selection {
  return { fromMs: -Infinity, toMs: Infinity, exclusions: [], flagMask: ALL_FLAGS };
}

/** Sorts and merges ranges given as [from, to] in any order; drops ranges with a bound that is not a number. */
export function mergeRanges(ranges: ReadonlyArray<readonly [number, number]>): Array<[number, number]> {
  const r = ranges
    .filter(([a, b]) => a === a && b === b)
    .map(([a, b]): [number, number] => (a <= b ? [a, b] : [b, a]))
    .sort((x, y) => x[0] - y[0]);
  const out: Array<[number, number]> = [];
  for (const [a, b] of r) {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/** A selection with its range in order, its exclusions merged and its flag mask a byte (settings from a link or a file). */
export function normalizeSelection(s: Partial<Selection>): Selection {
  let from = typeof s.fromMs === 'number' && s.fromMs === s.fromMs ? s.fromMs : -Infinity;
  let to = typeof s.toMs === 'number' && s.toMs === s.toMs ? s.toMs : Infinity;
  if (from > to) [from, to] = [to, from];
  const ex = Array.isArray(s.exclusions) ? s.exclusions.filter((e): e is [number, number] => Array.isArray(e) && e.length === 2 && typeof e[0] === 'number' && typeof e[1] === 'number') : [];
  const flagMask = typeof s.flagMask === 'number' && Number.isInteger(s.flagMask) ? s.flagMask & ALL_FLAGS : ALL_FLAGS;
  return { fromMs: from, toMs: to, exclusions: mergeRanges(ex), flagMask };
}

/** Whether time `t` is inside one of the merged, sorted `ranges` (binary search). */
function inRanges(ranges: ReadonlyArray<readonly [number, number]>, t: number): boolean {
  let lo = 0;
  let hi = ranges.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const r = ranges[mid];
    if (t < r[0]) hi = mid - 1;
    else if (t > r[1]) lo = mid + 1;
    else return true;
  }
  return false;
}

/**
 * The kept samples of a view under a selection. `times` defaults to the view's own times; pass `alignedTimes(view,
 * clock)` when the range was chosen on the reference clock. Times need not be in order.
 */
export function selectionMask(view: { n: number; values: Float64Array; tMs: Float64Array; flags: Uint8Array }, selection: Selection, times: Float64Array = view.tMs): SampleMask {
  return drain(selectionMaskJob(view, selection, times));
}

/** Readings between two yields of `selectionMaskJob` (about 1 ms of work). */
const MASK_CHUNK = 1 << 18;

/** `selectionMask` sliced (K4, BL248): a yield after every `MASK_CHUNK` readings. */
export function* selectionMaskJob(view: { n: number; values: Float64Array; tMs: Float64Array; flags: Uint8Array }, selection: Selection, times: Float64Array = view.tMs): Work<SampleMask> {
  const sel = normalizeSelection(selection);
  const ex = sel.exclusions;
  const fm = sel.flagMask;
  const n = view.n;
  const starts: number[] = [];
  const ends: number[] = [];
  const dropped = { nan: 0, range: 0, excluded: 0, flagged: 0 };
  let open = -1;
  const v = view.values;
  const f = view.flags;
  for (let i = 0; i < n; i++) {
    if ((i & (MASK_CHUNK - 1)) === MASK_CHUNK - 1) yield i / n;
    const x = v[i];
    const t = times[i];
    let keep = false;
    if (x !== x) dropped.nan++;
    else if (!(t >= sel.fromMs && t <= sel.toMs)) dropped.range++;
    else if (ex.length && inRanges(ex, t)) dropped.excluded++;
    else if (f[i] & fm) dropped.flagged++;
    else keep = true;
    if (keep) {
      if (open < 0) open = i;
    } else if (open >= 0) {
      starts.push(open);
      ends.push(i);
      open = -1;
    }
  }
  if (open >= 0) {
    starts.push(open);
    ends.push(n);
  }
  let kept = 0;
  for (let k = 0; k < starts.length; k++) kept += ends[k] - starts[k];
  return { n, starts: Int32Array.from(starts), ends: Int32Array.from(ends), kept, dropped };
}

/** The mask as one byte per sample (1 = kept). */
export function maskBits(mask: SampleMask): Uint8Array {
  const out = new Uint8Array(mask.n);
  for (let k = 0; k < mask.starts.length; k++) out.fill(1, mask.starts[k], mask.ends[k]);
  return out;
}

/** Whether sample `i` is kept (binary search over the ranges). */
export function maskHas(mask: SampleMask, i: number): boolean {
  let lo = 0;
  let hi = mask.starts.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (i < mask.starts[mid]) hi = mid - 1;
    else if (i >= mask.ends[mid]) lo = mid + 1;
    else return true;
  }
  return false;
}

/** The kept samples within [from, to) (a visit's samples that the selection keeps). */
export function keptIn(mask: SampleMask, from: number, to: number): number {
  let sum = 0;
  for (let k = 0; k < mask.starts.length; k++) {
    const a = Math.max(from, mask.starts[k]);
    const b = Math.min(to, mask.ends[k]);
    if (b > a) sum += b - a;
  }
  return sum;
}

/** Samples kept by both masks of the same view (the reasons for dropping are not carried over: all zero). */
export function intersectMasks(a: SampleMask, b: SampleMask): SampleMask {
  if (a.n !== b.n) throw new Error('Masks of different views.');
  const starts: number[] = [];
  const ends: number[] = [];
  let i = 0;
  let j = 0;
  let kept = 0;
  while (i < a.starts.length && j < b.starts.length) {
    const s = Math.max(a.starts[i], b.starts[j]);
    const e = Math.min(a.ends[i], b.ends[j]);
    if (e > s) {
      starts.push(s);
      ends.push(e);
      kept += e - s;
    }
    if (a.ends[i] < b.ends[j]) i++;
    else j++;
  }
  return { n: a.n, starts: Int32Array.from(starts), ends: Int32Array.from(ends), kept, dropped: { nan: 0, range: 0, excluded: 0, flagged: 0 } };
}
