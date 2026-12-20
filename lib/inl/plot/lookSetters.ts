/**
 * P5a (D53), split from plotState.ts in P5b (B-JS): the setters of a trace's looks (width, line style, markers and
 * their size, opacity, legend name, reset), each `(p, kind, id, value | null)` with `null` its own again; a value that
 * is not allowed returns `p` unchanged. Only the trace inspector (components/Inl/TraceInspector.tsx, the part `look`)
 * changes these, so they stay out of the page's first load.
 */
import type { LineStyle, MarkerShape } from '../../plotter/types';
import { LINE_STYLES, LOOK_RANGE, MARKER_SHAPES } from './frame';
import { goodLabel, goodTrace, PLOTS_LIMITS, putTrace, type PlotNote, type PlotsState } from './plotState';

const clamp = (v: number, r: readonly [number, number]): number => Math.min(r[1], Math.max(r[0], v));

/** P5a: a trace's line width in px (`null`: its own), clamped to `LOOK_RANGE.width`; not a finite number: no change. */
export function setWidth<A extends PlotNote>(p: PlotsState<A>, kind: string, id: string, width: number | null): PlotsState<A> {
  if (width !== null && !Number.isFinite(width)) return p;
  return putTrace(p, kind, id, (s) => ({ ...s, width: width === null ? undefined : clamp(width, LOOK_RANGE.width) }));
}

/** P5a: a trace's line style (`null`: its own); not one of `LINE_STYLES`: no change. */
export function setDash<A extends PlotNote>(p: PlotsState<A>, kind: string, id: string, dash: LineStyle | null): PlotsState<A> {
  if (dash !== null && !LINE_STYLES.includes(dash)) return p;
  return putTrace(p, kind, id, (s) => ({ ...s, dash: dash ?? undefined }));
}

/** P5a: a trace's markers (`null`: its own; `none`: none on a line); not one of `MARKER_SHAPES`: no change. */
export function setMarker<A extends PlotNote>(p: PlotsState<A>, kind: string, id: string, marker: MarkerShape | null): PlotsState<A> {
  if (marker !== null && !MARKER_SHAPES.includes(marker)) return p;
  return putTrace(p, kind, id, (s) => ({ ...s, marker: marker ?? undefined }));
}

/** P5a: a trace's marker radius in px (`null`: its own), clamped to `LOOK_RANGE.markerSize`. */
export function setMarkerSize<A extends PlotNote>(p: PlotsState<A>, kind: string, id: string, size: number | null): PlotsState<A> {
  if (size !== null && !Number.isFinite(size)) return p;
  return putTrace(p, kind, id, (s) => ({ ...s, markerSize: size === null ? undefined : clamp(size, LOOK_RANGE.markerSize) }));
}

/** P5a: a trace's opacity 0.1–1 (`null` or 1: fully opaque, as drawn), clamped. */
export function setOpacity<A extends PlotNote>(p: PlotsState<A>, kind: string, id: string, opacity: number | null): PlotsState<A> {
  if (opacity !== null && !Number.isFinite(opacity)) return p;
  return putTrace(p, kind, id, (s) => ({ ...s, opacity: opacity === null ? undefined : clamp(opacity, LOOK_RANGE.opacity) }));
}

/** P5a: a trace's name in the legend (`null`, empty or only spaces: its own), trimmed and cut to `LOOK_RANGE.label`
 * characters; with a control character: no change. */
export function setLabel<A extends PlotNote>(p: PlotsState<A>, kind: string, id: string, label: string | null): PlotsState<A> {
  const t = label === null ? '' : label.trim().slice(0, LOOK_RANGE.label);
  if (t && !goodLabel(t)) return p;
  return putTrace(p, kind, id, (s) => ({ ...s, label: t || undefined }));
}

/** P5a: a trace's looks back to its own in a kind (colour, width, dash, markers, opacity, name); hidden or shown kept. */
export const resetTrace = <A extends PlotNote>(p: PlotsState<A>, kind: string, id: string): PlotsState<A> =>
  putTrace(p, kind, id, (s) => ({ hidden: s.hidden, shown: s.shown }));

/** K13b (BL451): where the trace inspector moves a trace: one up (earlier in the legend, drawn under one more), one
 * down (later, drawn over one more), or to the front (drawn last, over every other; the legend's last row). */
export type TraceMove = 'up' | 'down' | 'front';

/**
 * K13b (BL451): a trace of a chart kind moved in its chart's order (`ids`: the chart's traces as drawn now, the order
 * already applied); kept as the kind's whole order. A move that changes nothing (the first one up, the last one down or
 * to the front, an id not in `ids`) returns `p` unchanged.
 */
export function moveTrace<A extends PlotNote>(p: PlotsState<A>, kind: string, ids: readonly string[], id: string, how: TraceMove): PlotsState<A> {
  const i = ids.indexOf(id);
  if (i < 0 || !goodTrace(id)) return p;
  const next = ids.filter((q) => q !== id);
  const j = how === 'up' ? Math.max(0, i - 1) : how === 'down' ? Math.min(next.length, i + 1) : next.length;
  if (j === i) return p;
  next.splice(j, 0, id);
  const look = p.looks[kind] ?? { traces: {} };
  return { ...p, looks: { ...p.looks, [kind]: { ...look, order: next.filter(goodTrace).slice(0, PLOTS_LIMITS.traces) } } };
}
