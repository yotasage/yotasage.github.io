/**
 * K24b (BL296): whether an opened log can hold codes by clock time (a code log, codelog.ts), from its readings as they
 * are read, before anything is analysed: clock times and whole numbers only. A file with an input beside its codes is an
 * ADC test's (K21, adc/columns.ts) and never one. Whole numbers alone may also be an ADC's readings, so `codeKind` calls
 * a log a code log only beside a log it fits: it changes as often as that log steps, or it has one entry per change and
 * far fewer entries than that log has readings. Anything else is `either`, and the visitor chooses.
 */
import type { Part } from './types';

export interface CodeShape {
  entries: number;
  /** Entries whose code differs from the one before. */
  changes: number;
  distinct: number;
}

/** Codes counted at most. */
const DISTINCT_MAX = 1 << 16;

const shapes = new WeakMap<Part, CodeShape | null>();

/** The whole numbers of one part (null: it holds something else, has no clock times, or has an input column). */
export function partCodes(p: Part): CodeShape | null {
  let s = shapes.get(p);
  if (s === undefined) shapes.set(p, (s = scan(p)));
  return s;
}

function scan(p: Part): CodeShape | null {
  if (p.startMs === null || p.columns?.some((c) => c.kind === 'input')) return null;
  const seen = new Set<number>();
  let entries = 0;
  let changes = 0;
  let prev = NaN;
  for (let i = 0; i < p.values.length; i++) {
    const v = p.values[i];
    if (!Number.isFinite(v)) continue;
    if (!Number.isInteger(v)) return null;
    if (entries++ && v !== prev) changes++;
    prev = v;
    if (seen.size < DISTINCT_MAX) seen.add(v);
  }
  return seen.size >= 2 ? { entries, changes, distinct: seen.size } : null;
}

/** A log's codes over its parts (null when any part holds something else). */
export function logCodes(parts: readonly Part[]): CodeShape | null {
  const all = parts.map(partCodes);
  if (!all.length || all.some((s) => !s)) return null;
  return all.reduce<CodeShape>((a, s) => ({ entries: a.entries + s!.entries, changes: a.changes + s!.changes, distinct: Math.max(a.distinct, s!.distinct) }), { entries: 0, changes: 0, distinct: 0 });
}

interface Span { startMs: number | null; endMs: number | null }

/** `code-log`: `log` fits `other` as its code log; `either`: whole numbers only; null: no codes. `edges`: the steps
 *  found in `other`, when it has been analysed. */
export function codeKind(log: Span & { codes?: CodeShape }, other: Span & { n: number }, edges?: number): 'code-log' | 'either' | null {
  const c = log.codes;
  if (!c) return null;
  if (log.startMs === null || log.endMs === null || other.startMs === null || other.endMs === null) return 'either';
  const shared = Math.min(log.endMs, other.endMs) - Math.max(log.startMs, other.startMs);
  if (shared < 0.5 * Math.min(log.endMs - log.startMs, other.endMs - other.startMs) || shared < 0) return 'either';
  if (edges !== undefined && edges >= 3 && Math.abs(c.changes - edges) <= Math.max(1, 0.1 * edges)) return 'code-log';
  return c.entries >= 3 && c.changes >= 0.9 * (c.entries - 1) && c.entries <= other.n / 4 ? 'code-log' : 'either';
}
