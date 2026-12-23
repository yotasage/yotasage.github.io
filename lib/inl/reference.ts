/**
 * A second log as reference, an auxiliary value per visit, and the level against it (step L12a of
 * docs/inl-dnl/milestones.md; research-methods.md §5.4).
 *
 * Reference: another log (e.g. the reference voltage logged by a second meter) is put on the analysed log's clock by a
 * `LogClock` (the clock of L3b: typed, or fitted when both logs step; null takes the two clocks as one), then matched to
 * every kept reading: linearly interpolated between its two neighbours, or the nearest reading. A kept reading the
 * reference does not cover (before its first or after its last reading, or inside a gap longer than `maxGapS`) is an
 * error naming how many and where, never a silent extrapolation; readings the selection leaves out take the nearest
 * reference value so the view stays finite. The analysed log becomes V/Vref (`ratio`) or V − Vref (`difference`).
 *
 * Auxiliary (temperature or any value): a log's readings averaged over each visit's time span (interpolated at its
 * middle when no reading falls inside), then per code the visit means against the auxiliary value by least squares
 * (slope in V per unit with its standard uncertainty from the residuals, n − 2 df), and one slope shared by every code
 * (codes as fixed effects).
 */

import { correctedTimes } from './pairs';
import type { LinkClockReport } from './linkClock';
import type { LogClock, LogView, SampleMask } from './types';

export interface ReferenceSpec {
  /** The reference log's id. */
  log: string;
  mode: 'ratio' | 'difference';
  match: 'interpolate' | 'nearest';
  /** Puts the reference's stamps on the analysed log's clock; null: the same clock. */
  clock: LogClock | null;
  /** Largest gap between reference readings bridged, s; `auto`: 3 × the reference's median interval. */
  maxGapS: number | 'auto';
  /** K24b (BL293): fit the clock (linkClock.ts); `clock` is then the fallback, and tells offsets that fit alike apart. */
  fit?: boolean;
}

export const DEFAULT_REFERENCE: Readonly<Omit<ReferenceSpec, 'log'>> = Object.freeze({ mode: 'ratio', match: 'interpolate', clock: null, maxGapS: 'auto' });

export interface ReferenceReport {
  log: string;
  mode: ReferenceSpec['mode'];
  match: ReferenceSpec['match'];
  /** Kept readings matched, and the reference's span on the analysed clock. */
  matched: number;
  fromMs: number;
  toMs: number;
  maxGapMs: number;
  /** Median and range of the reference values used. */
  medianV: number;
  minV: number;
  maxV: number;
  /** K24b (BL293): how the clock was fitted, or why it was not (only when a fit was asked for). */
  clock?: LinkClockReport;
}

/** Why a log cannot be put on its reference: kept readings it does not cover (how many, the first and the last), under two
 *  readings, or 0 V where a ratio is taken; with the reference's span on the analysed clock and the gap bridged (NaN: none). */
export interface ReferenceGap {
  why: 'uncovered' | 'short' | 'zero';
  uncovered: number;
  firstMs: number;
  lastMs: number;
  fromMs: number;
  toMs: number;
  maxGapMs: number;
  /** A fit of the clock was asked for and not found, so the typed offset was used. */
  unfitted?: boolean;
}

export class ReferenceError extends Error {
  readonly uncovered: number;
  constructor(message: string, readonly gap: ReferenceGap) {
    super(message);
    this.uncovered = gap.uncovered;
  }
}

/** The reference's times on the analysed clock (sorted as the log is) and its values without non-finite readings. */
function aligned(ref: LogView, clock: LogClock | null): { t: Float64Array; v: Float64Array } {
  const t = clock ? correctedTimes(ref, clock) : ref.tMs;
  let n = 0;
  for (let i = 0; i < ref.n; i++) if (Number.isFinite(ref.values[i]) && Number.isFinite(t[i])) n++;
  const tt = new Float64Array(n);
  const vv = new Float64Array(n);
  let k = 0;
  for (let i = 0; i < ref.n; i++) {
    if (!Number.isFinite(ref.values[i]) || !Number.isFinite(t[i])) continue;
    tt[k] = t[i];
    vv[k++] = ref.values[i];
  }
  return { t: tt, v: vv };
}

function medianStep(t: Float64Array): number {
  if (t.length < 2) return NaN;
  const d = new Float64Array(t.length - 1);
  for (let i = 1; i < t.length; i++) d[i - 1] = t[i] - t[i - 1];
  d.sort();
  return d[d.length >> 1];
}

/** First index j with t[j] > x (t ascending). */
function upper(t: Float64Array, x: number): number {
  let lo = 0;
  let hi = t.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (t[m] <= x) lo = m + 1;
    else hi = m;
  }
  return lo;
}

const fmt = (ms: number) => new Date(ms).toISOString().replace('T', ' ').slice(0, 19);

/** The analysed log as V/Vref or V − Vref (`ReferenceError` when kept readings are not covered). */
export function applyReference(view: LogView, mask: SampleMask, ref: LogView, spec: ReferenceSpec): { view: LogView; report: ReferenceReport } {
  const { t, v } = aligned(ref, spec.clock);
  if (t.length < 2) throw new ReferenceError(`The reference log ${spec.log} has fewer than two readings.`, { why: 'short', uncovered: view.n, firstMs: NaN, lastMs: NaN, fromMs: NaN, toMs: NaN, maxGapMs: NaN });
  const maxGap = spec.maxGapS === 'auto' ? 3 * medianStep(t) : spec.maxGapS * 1000;
  const kept = new Uint8Array(view.n);
  for (let r = 0; r < mask.starts.length; r++) for (let i = mask.starts[r]; i < mask.ends[r]; i++) kept[i] = 1;
  const out = new Float64Array(view.n);
  const used: number[] = [];
  let uncovered = 0;
  let firstBad = NaN;
  let lastBad = NaN;
  for (let i = 0; i < view.n; i++) {
    const x = view.tMs[i];
    const j = upper(t, x);
    const inside = j > 0 && (t[j - 1] === x || (j < t.length && t[j] - t[j - 1] <= maxGap));
    let r: number;
    if (!inside) {
      if (kept[i]) {
        uncovered++;
        if (!(firstBad <= x)) firstBad = x;
        lastBad = x;
      }
      r = v[Math.min(t.length - 1, Math.max(0, j > 0 && j < t.length && x - t[j - 1] > t[j] - x ? j : j - 1))];
    } else if (j >= t.length || t[j - 1] === x) r = v[j - 1];
    else if (spec.match === 'nearest') r = x - t[j - 1] <= t[j] - x ? v[j - 1] : v[j];
    else r = v[j - 1] + ((v[j] - v[j - 1]) * (x - t[j - 1])) / (t[j] - t[j - 1]);
    if (kept[i] && inside) used.push(r);
    out[i] = spec.mode === 'ratio' ? view.values[i] / r : view.values[i] - r;
  }
  if (uncovered) {
    throw new ReferenceError(
      `The reference log ${spec.log} does not cover ${uncovered} kept reading(s) between ${fmt(firstBad)} and ${fmt(lastBad)} (it runs ${fmt(t[0])} to ${fmt(t[t.length - 1])}, gaps over ${(maxGap / 1000).toFixed(1)} s are not bridged): narrow the selection or check the clock.`,
      { why: 'uncovered', uncovered, firstMs: firstBad, lastMs: lastBad, fromMs: t[0], toMs: t[t.length - 1], maxGapMs: maxGap },
    );
  }
  if (spec.mode === 'ratio' && used.some((r) => r === 0)) throw new ReferenceError(`The reference log ${spec.log} reads 0 V where a ratio is taken.`, { why: 'zero', uncovered: 0, firstMs: NaN, lastMs: NaN, fromMs: t[0], toMs: t[t.length - 1], maxGapMs: maxGap });
  used.sort((a, b) => a - b);
  return {
    view: { ...view, values: out, ...(spec.mode === 'ratio' ? { unit: 'V/V' as const } : {}) },
    report: {
      log: spec.log, mode: spec.mode, match: spec.match, matched: used.length, fromMs: t[0], toMs: t[t.length - 1], maxGapMs: maxGap,
      medianV: used.length ? used[used.length >> 1] : NaN, minV: used.length ? used[0] : NaN, maxV: used.length ? used[used.length - 1] : NaN,
    },
  };
}

// ── Auxiliary column ─────────────────────────────────────────────────────────────────────────────────────────────

export interface AuxSpec {
  log: string;
  clock: LogClock | null;
  /** K24b (BL293): as in `ReferenceSpec`. */
  fit?: boolean;
}

export interface AuxCode {
  code: number;
  visits: number;
  /** Least-squares slope of the visit means against the auxiliary value (V per unit) and its standard uncertainty
   *  (NaN with fewer than three visits or no spread in the auxiliary value). */
  slope: number;
  slopeU: number;
  interceptV: number;
  auxMin: number;
  auxMax: number;
  /** Per visit: the auxiliary value and the visit's mean, its middle on the log's own clock and half its length. */
  points: Array<{ aux: number; v: number; atMs: number; halfMs: number }>;
}

export interface AuxResult {
  log: string;
  unit: string;
  codes: AuxCode[];
  /** One slope shared by every code (each code its own level) and its standard uncertainty. */
  slope: number;
  slopeU: number;
  df: number;
  /** Visits the auxiliary log does not cover (left out). */
  uncovered: number;
  /** K24b (BL293): how the clock was fitted, or why it was not. */
  clock?: LinkClockReport;
}

/** The auxiliary value of one visit: the mean of its readings in [fromMs, toMs], else interpolated at the middle. */
function auxAt(t: Float64Array, v: Float64Array, fromMs: number, toMs: number, maxGap: number): number {
  const a = upper(t, fromMs - 1e-9);
  const b = upper(t, toMs);
  if (b > a) {
    let s = 0;
    for (let i = a; i < b; i++) s += v[i];
    return s / (b - a);
  }
  const x = (fromMs + toMs) / 2;
  const j = upper(t, x);
  if (j <= 0 || j >= t.length || t[j] - t[j - 1] > maxGap) return NaN;
  return v[j - 1] + ((v[j] - v[j - 1]) * (x - t[j - 1])) / (t[j] - t[j - 1]);
}

/** Level against an auxiliary value per code. `visits`: each (visit, code) once with its time span and mean. */
export function auxiliaryFit(visits: ReadonlyArray<{ code: number; fromMs: number; toMs: number; mean: number }>, aux: LogView, spec: AuxSpec, unit = ''): AuxResult {
  const { t, v } = aligned(aux, spec.clock);
  const maxGap = 3 * medianStep(t);
  const by = new Map<number, AuxCode['points']>();
  let uncovered = 0;
  for (const q of visits) {
    const a = t.length ? auxAt(t, v, q.fromMs, q.toMs, maxGap) : NaN;
    if (!Number.isFinite(a)) {
      uncovered++;
      continue;
    }
    let list = by.get(q.code);
    if (!list) by.set(q.code, (list = []));
    list.push({ aux: a, v: q.mean, atMs: (q.fromMs + q.toMs) / 2, halfMs: (q.toMs - q.fromMs) / 2 });
  }
  const codes: AuxCode[] = [];
  let sxxAll = 0;
  let sxyAll = 0;
  const resid: Array<{ pts: AuxCode['points']; mx: number; my: number }> = [];
  for (const [code, pts] of [...by.entries()].sort((a, b) => a[0] - b[0])) {
    const n = pts.length;
    const mx = pts.reduce((s, p) => s + p.aux, 0) / n;
    const my = pts.reduce((s, p) => s + p.v, 0) / n;
    let sxx = 0;
    let sxy = 0;
    for (const p of pts) {
      sxx += (p.aux - mx) ** 2;
      sxy += (p.aux - mx) * (p.v - my);
    }
    sxxAll += sxx;
    sxyAll += sxy;
    resid.push({ pts, mx, my });
    const slope = sxx > 0 ? sxy / sxx : NaN;
    let ss = 0;
    for (const p of pts) ss += (p.v - my - slope * (p.aux - mx)) ** 2;
    let auxMin = Infinity;
    let auxMax = -Infinity;
    for (const p of pts) {
      if (p.aux < auxMin) auxMin = p.aux;
      if (p.aux > auxMax) auxMax = p.aux;
    }
    codes.push({
      code, visits: n, slope, slopeU: n >= 3 && sxx > 0 ? Math.sqrt(ss / (n - 2) / sxx) : NaN, interceptV: Number.isFinite(slope) ? my - slope * mx : NaN,
      auxMin, auxMax, points: pts,
    });
  }
  const slope = sxxAll > 0 ? sxyAll / sxxAll : NaN;
  let ss = 0;
  let nAll = 0;
  for (const r of resid) {
    for (const p of r.pts) ss += (p.v - r.my - slope * (p.aux - r.mx)) ** 2;
    nAll += r.pts.length;
  }
  const df = nAll - resid.length - 1;
  return { log: spec.log, unit, codes, slope, slopeU: df > 0 && sxxAll > 0 ? Math.sqrt(ss / df / sxxAll) : NaN, df: Math.max(0, df), uncovered };
}
