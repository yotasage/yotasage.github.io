/**
 * The one Inspector's props and what it inspects (U2a, design.md §6): a trace, one cursor, marker, annotation or span,
 * several canvas items, or nothing (the Figure). `resolveTarget` is shared by the header (eager) and the body (lazy).
 */

import type { AlignControls } from '../useAlign';
import type { ClockControls } from '../useClockTime';
import { resolveCursorDescriptor, type ResolvedCursorDescriptor } from '../../../lib/plotter/cursors';
import type { ExtremumDirection, ExtremumKind } from '../../../lib/plotter/extrema';
import type { SelectedCanvasItem } from '../../../lib/plotter/overlayRenderer';
import {
  type SiteShade,
  resolvePlotTheme,
  type CursorState,
  type FigureConfig,
  type PlotAnnotation,
  type PlotMarker,
  type ShadedSpanItem,
  type TraceConfig,
} from '../../../lib/plotter/types';
import type { DatasetShell } from '../../../lib/plotter/data/shell';
import type { PageTrace } from '../../../lib/plotter/traceResolve';
import { currentTrace } from '../../../lib/plotter/currentTrace';
import type { HistoryLabel } from '../../../lib/plotter/history';
import type { PlotHostLink } from '../usePlotHost';
import type { SweepState } from '../useSweep';

export interface InspectorProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  traces: PageTrace[];
  datasets: DatasetShell[];
  selectedTraceId: string | null;
  /** True after the visitor picked a trace (Traces list, canvas); a canvas item or clearing the selection ends it. */
  traceInspected: boolean;
  selectedItems: SelectedCanvasItem[];
  figure: FigureConfig;
  cursors: CursorState;
  isSiteDark: SiteShade;
  xUnit: string;
  onUpdateTrace: (id: string, patch: Partial<TraceConfig>) => void;
  onRemoveTrace: (id: string) => void;
  onReevaluateDerivedTrace: (traceId: string, expr: string) => void;
  onSliceAnalogToDigital: (traceId: string) => void;
  onUpdateFigure: (patch: Partial<FigureConfig>, label?: HistoryLabel) => void;
  /** O2c: the data host (the eye's measured unit interval asks it for the trace's edges). */
  plotHost: PlotHostLink;
  onUpdateCursors: (patch: Partial<CursorState>) => void;
  onRemoveCursor: (id: string) => void;
  onJumpMarkerExtremum: (markerId: string, direction: ExtremumDirection, kind: ExtremumKind) => void;
  onDeleteSelected: () => void;
  onClearSelection: () => void;
  onSelectSpan: (id: string) => void;
  onResetZoom: () => void;
  onClearHomeLimits: () => void;
  /** O4a: clock time on X (the X axis switch and the alignment in Axes); absent in tests. */
  clock?: ClockControls;
  /** N4b: the trace's Align to… and Reset alignment (Data / Transform); absent in tests. */
  align?: AlignControls;
  /** N2b: families of runs (the Runs part of a stepped trace); absent in tests. */
  sweep?: SweepState;
}

export type InspectorTarget =
  | { kind: 'trace'; trace: PageTrace }
  | { kind: 'cursor'; cursor: ResolvedCursorDescriptor }
  | { kind: 'marker'; marker: PlotMarker }
  | { kind: 'annotation'; annotation: PlotAnnotation }
  | { kind: 'span'; span: ShadedSpanItem }
  | { kind: 'multi'; items: SelectedCanvasItem[] }
  | { kind: 'figure' };

type TargetInput = Pick<InspectorProps, 'traces' | 'selectedTraceId' | 'traceInspected' | 'selectedItems' | 'figure' | 'cursors' | 'isSiteDark'>;

function itemExists(p: TargetInput, it: SelectedCanvasItem): boolean {
  switch (it.kind) {
    case 'cursor':
      return resolveCursorDescriptor(p.cursors, it.id, null) !== null;
    case 'marker':
      return p.figure.markers.some((m) => m.id === it.id);
    case 'annotation':
      return p.figure.annotations.some((a) => a.id === it.id);
    case 'span':
      return p.figure.spans.some((s) => s.id === it.id);
  }
}

export function resolveTarget(p: TargetInput): InspectorTarget {
  const items = p.selectedItems.filter((it) => itemExists(p, it));
  if (items.length > 1) return { kind: 'multi', items };
  const it = items[0];
  if (it) {
    if (it.kind === 'cursor') {
      const cursor = resolveCursorDescriptor(p.cursors, it.id, null, resolvePlotTheme(p.figure.theme, p.isSiteDark));
      if (cursor) return { kind: 'cursor', cursor };
    } else if (it.kind === 'marker') {
      const marker = p.figure.markers.find((m) => m.id === it.id);
      if (marker) return { kind: 'marker', marker };
    } else if (it.kind === 'annotation') {
      const annotation = p.figure.annotations.find((a) => a.id === it.id);
      if (annotation) return { kind: 'annotation', annotation };
    } else {
      const span = p.figure.spans.find((s) => s.id === it.id);
      if (span) return { kind: 'span', span };
    }
  }
  if (p.traceInspected) {
    // The current trace (F2 fix): the one the trace list highlights and the status line and dock name.
    const trace = currentTrace(p.traces, p.selectedTraceId);
    if (trace) return { kind: 'trace', trace };
  }
  return { kind: 'figure' };
}

/** A span's colour as a hex value (spans may hold an rgba() fill from older workspaces). */
export function spanHex(span: ShadedSpanItem): string {
  return span.color.startsWith('#') ? span.color : '#10b981';
}

/** The colour of each selected item, as shown (cursors with the theme's defaults). */
export function itemColours(p: Pick<InspectorProps, 'figure' | 'cursors' | 'isSiteDark'>, items: SelectedCanvasItem[]): string[] {
  const theme = resolvePlotTheme(p.figure.theme, p.isSiteDark);
  const out: string[] = [];
  for (const it of items) {
    if (it.kind === 'cursor') {
      const c = resolveCursorDescriptor(p.cursors, it.id, null, theme);
      if (c) out.push(c.color);
    } else if (it.kind === 'marker') {
      const m = p.figure.markers.find((x) => x.id === it.id);
      if (m) out.push(m.color || '#059669');
    } else if (it.kind === 'annotation') {
      const a = p.figure.annotations.find((x) => x.id === it.id);
      if (a) out.push(a.color || (a.kind === 'textbox' ? theme.fg : theme.cursorA));
    } else {
      const s = p.figure.spans.find((x) => x.id === it.id);
      if (s) out.push(spanHex(s));
    }
  }
  return out;
}
