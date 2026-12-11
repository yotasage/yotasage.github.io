/**
 * P5a (D53), split from plotState.ts in P5b (B-JS): the setters of a trace's looks (width, line style, markers and
 * their size, opacity, legend name, reset), each `(p, kind, id, value | null)` with `null` its own again; a value that
 * is not allowed returns `p` unchanged. Only the trace inspector (components/Inl/TraceInspector.tsx, the part `look`)
 * changes these, so they stay out of the page's first load.
 */
import type { LineStyle, MarkerShape } from '../../plotter/types';
import { LINE_STYLES, LOOK_RANGE, MARKER_SHAPES } from './frame';
import { goodLabel, putTrace, type PlotNote, type PlotsState } from './plotState';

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
