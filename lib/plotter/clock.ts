/**
 * Clock time on X across datasets (O4a, owner 2026-12-07; ux.md §1 "No forced modes"). Pure rules shared by the
 * ingest (`defaults.ts`), the layout (`layout.ts`), the readouts and the page's controls (`useClockTime.ts`).
 *
 * - `FigureConfig.xTimeOrigin`: the epoch second of X = 0 (the earliest origin of the dated datasets; X4). It exists
 *   while any dataset has an origin and goes with the last one (`withoutClockIfUndated`).
 * - `FigureConfig.xTimeAxis`: 'clock' (dates and times on the ticks and readouts) or 'seconds' (plain SI seconds from
 *   the origin); absent reads as 'clock', so a save from before O4 keeps its clock axis.
 * - `FigureConfig.xClockAlign`: whether each dated dataset's traces carry its origin − the figure's as X offset
 *   (`withClockAlign`; absent reads as on, as X4 placed them). Off puts every dataset at its own start. Data without
 *   an origin is never shifted. Toggling adds or takes away only the clock part of an offset, so a deskew stays.
 */

import { formatEng, type FigureConfig, type TraceConfig } from './types';

export type XTimeAxis = 'clock' | 'seconds';
export const X_TIME_AXES: readonly XTimeAxis[] = ['clock', 'seconds'];

type ClockFields = Pick<FigureConfig, 'xTimeOrigin' | 'xTimeAxis' | 'xClockAlign'>;
type ViewFields = ClockFields & Pick<FigureConfig, 'xScale' | 'mode' | 'xDisplayRange'>;

/** What the clock rules need of a dataset. */
export interface DatedLike {
  id: string;
  timeOrigin?: number;
}

/** True when the figure has a clock origin (some dataset has one). */
export function hasClock(f: Pick<FigureConfig, 'xTimeOrigin'>): boolean {
  return typeof f.xTimeOrigin === 'number' && Number.isFinite(f.xTimeOrigin);
}

/** The X axis chosen: clock time or seconds from start ('seconds' also when there is no origin). */
export function clockAxisOf(f: ClockFields): XTimeAxis {
  return hasClock(f) && f.xTimeAxis !== 'seconds' ? 'clock' : 'seconds';
}

/** Whether the dated datasets are placed by their clock time. */
export function clockAligned(f: ClockFields): boolean {
  return hasClock(f) && f.xClockAlign !== false;
}

/**
 * The origin when the X ticks and readouts show clock time, else null: the choice is Clock time and the axis is a
 * linear time axis (not log X, X-Y, histogram, eye or a remapped display range; the layout's conditions).
 */
export function clockOrigin(f: ViewFields): number | null {
  if (clockAxisOf(f) !== 'clock') return null;
  if (f.xScale === 'log' || f.mode === 'xy' || f.mode === 'histogram' || f.mode === 'eye' || f.xDisplayRange) return null;
  return f.xTimeOrigin as number;
}

/** A dataset's clock offset in this figure: its origin − the figure's when aligned, else 0. */
export function clockOffsetOf(ds: { timeOrigin?: number }, f: ClockFields): number {
  return clockAligned(f) && ds.timeOrigin !== undefined ? ds.timeOrigin - (f.xTimeOrigin as number) : 0;
}

/** The earliest origin of `list`, or null when none has one. */
export function earliestOrigin(list: ReadonlyArray<{ timeOrigin?: number }>): number | null {
  let m = Infinity;
  for (const d of list) if (d.timeOrigin !== undefined && d.timeOrigin < m) m = d.timeOrigin;
  return Number.isFinite(m) ? m : null;
}

const p2 = (n: number) => (n < 10 ? `0${n}` : String(n));
const p3 = (n: number) => (n < 10 ? `00${n}` : n < 100 ? `0${n}` : String(n));

/** X value `x` (seconds after `origin`) as local clock time "2026-12-05 23:18:38.997". */
export function formatClockTime(x: number, origin: number): string {
  if (!Number.isFinite(x)) return '—';
  const ms = Math.round((origin + x) * 1000);
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}.${p3(d.getMilliseconds())}`;
}

/** An X value as the readouts show it: clock time when `origin` is given, else SI with the unit. */
export function formatXValue(x: number, unit: string, origin: number | null): string {
  return origin !== null ? formatClockTime(x, origin) : formatEng(x, unit);
}

/** Each dated dataset's traces shifted by `sign` × (its origin − `origin`); other traces unchanged. */
function shiftTraces(traces: TraceConfig[], datasets: ReadonlyArray<DatedLike>, origin: number, sign: 1 | -1): TraceConfig[] {
  const by = new Map(datasets.map((d) => [d.id, d.timeOrigin]));
  let changed = false;
  const out = traces.map((tr) => {
    const o = by.get(tr.datasetId);
    if (o === undefined || o === origin) return tr;
    changed = true;
    const v = (tr.xOffset ?? 0) + sign * (o - origin);
    if (v !== 0) return { ...tr, xOffset: v };
    const { xOffset: _drop, ...rest } = tr;
    return rest;
  });
  return changed ? out : traces;
}

/** Turns the alignment by clock time on or off (one undo entry where the page calls it). */
export function withClockAlign<F extends FigureConfig>(traces: TraceConfig[], datasets: ReadonlyArray<DatedLike>, figure: F, on: boolean): { traces: TraceConfig[]; figure: F } {
  if (!hasClock(figure) || clockAligned(figure) === on) return { traces, figure: hasClock(figure) ? { ...figure, xClockAlign: on } : figure };
  return { traces: shiftTraces(traces, datasets, figure.xTimeOrigin as number, on ? 1 : -1), figure: { ...figure, xClockAlign: on } };
}

/** "Show clock time": the clock axis with the dated datasets placed by their clock time. */
export function withClockShown<F extends FigureConfig>(traces: TraceConfig[], datasets: ReadonlyArray<DatedLike>, figure: F): { traces: TraceConfig[]; figure: F } {
  const r = withClockAlign(traces, datasets, figure, true);
  return { traces: r.traces, figure: { ...r.figure, xTimeAxis: 'clock' } };
}

/** The figure without its clock when no dataset of `datasets` has an origin (X in seconds again). */
export function withoutClockIfUndated<F extends FigureConfig>(figure: F, datasets: ReadonlyArray<DatedLike>): F {
  if (!hasClock(figure) || datasets.some((d) => d.timeOrigin !== undefined)) return figure;
  const { xTimeAxis: _a, xClockAlign: _b, ...rest } = figure;
  return { ...rest, xTimeOrigin: null } as F;
}

/**
 * The clock settings after opening data (the O4a rule): a figure with an origin keeps it; otherwise the earliest
 * origin of the dated datasets becomes it, on a clock axis with alignment when no shown dataset is in seconds only,
 * else on a seconds axis without alignment (the page then offers "Show clock time"). `alignExisting`: the earlier
 * dated datasets' traces need their clock offset added (`alignedTraces`; they had none).
 */
export function clockAfterOpen(
  prev: ClockFields,
  replace: boolean,
  existing: ReadonlyArray<DatedLike>,
  existingTraces: ReadonlyArray<Pick<TraceConfig, 'datasetId' | 'visible'>>,
  incoming: ReadonlyArray<DatedLike & { channels: ReadonlyArray<unknown> }>
): { fields: ClockFields; alignExisting: boolean } {
  if (!replace && hasClock(prev)) return { fields: { xTimeOrigin: prev.xTimeOrigin, xTimeAxis: prev.xTimeAxis, xClockAlign: prev.xClockAlign }, alignExisting: false };
  const kept = replace ? [] : existing;
  const origin = earliestOrigin([...kept, ...incoming]);
  if (origin === null) return { fields: { xTimeOrigin: null, xTimeAxis: undefined, xClockAlign: undefined }, alignExisting: false };
  const shownIds = new Set((replace ? [] : existingTraces).filter((t) => t.visible).map((t) => t.datasetId));
  const undatedShown = kept.some((d) => d.timeOrigin === undefined && shownIds.has(d.id)) || incoming.some((d) => d.timeOrigin === undefined && d.channels.length > 0);
  return undatedShown
    ? { fields: { xTimeOrigin: origin, xTimeAxis: 'seconds', xClockAlign: false }, alignExisting: false }
    : { fields: { xTimeOrigin: origin, xTimeAxis: 'clock', xClockAlign: true }, alignExisting: kept.some((d) => d.timeOrigin !== undefined) };
}

/** Shifts the traces of the dated datasets by their clock offset (used when an origin is first set over them). */
export function alignedTraces(traces: TraceConfig[], datasets: ReadonlyArray<DatedLike>, origin: number): TraceConfig[] {
  return shiftTraces(traces, datasets, origin, 1);
}

export interface ClockState {
  /** Some dataset has an origin: the switch and the toggle show. */
  shown: boolean;
  axis: XTimeAxis;
  aligned: boolean;
  /** How many datasets have an origin (the toggle shows with two or more). */
  dated: number;
  /** A dataset without an origin has a visible trace (the note's case). */
  undatedShown: boolean;
  origin: number | null;
}

/** What the page's controls show. */
export function clockState(figure: ClockFields, datasets: ReadonlyArray<DatedLike>, traces: ReadonlyArray<Pick<TraceConfig, 'datasetId' | 'visible'>>): ClockState {
  const shownIds = new Set(traces.filter((t) => t.visible).map((t) => t.datasetId));
  const dated = datasets.filter((d) => d.timeOrigin !== undefined).length;
  return {
    shown: hasClock(figure) && dated > 0,
    axis: clockAxisOf(figure),
    aligned: clockAligned(figure),
    dated,
    undatedShown: datasets.some((d) => d.timeOrigin === undefined && shownIds.has(d.id)),
    origin: hasClock(figure) ? (figure.xTimeOrigin as number) : null,
  };
}
