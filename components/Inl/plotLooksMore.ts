/**
 * K12 (BL583): the trace ops of plotLooks.ts that only parts loaded later use (the Traces tab's solo and reset, the
 * report's legend), moved here so they are not on the page's first load; they change the looks through plotLooks.ts.
 */
import { reportFigure } from '../../lib/inl/export/reportLegend';
import type { DisplayList } from '../../lib/plotter/scene/list';
import type { ChartTheme } from '../../lib/inl/chart/theme';
import { resetLook, setHidden, type KindLook } from '../../lib/inl/plot/plotState';
import { byDefault, flushColour, getLooks, kindTraces, legendMeasure, legendMore, sendLook, traceHidden } from './plotLooks';

/**
 * W5b (D60): an Alt-click on a trace's eye in the Traces tab, as the plotter's: only it shown when another of `ids`
 * shows, else every one shown again; one undo entry ("show only B", "show every trace").
 */
export function soloTrace(kind: string, id: string, ids: readonly string[], name: string): void {
  flushColour();
  const others = ids.some((q) => q !== id && !traceHidden(kind, q));
  const want = (q: string): boolean => others && q !== id;
  const todo = ids.filter((q) => traceHidden(kind, q) !== want(q));
  if (!todo.length) return;
  sendLook(others ? { kind: 'solo', name } : { kind: 'allTraces' }, (p) => todo.reduce((q, r) => setHidden(q, kind, r, want(r), byDefault(kind, r)), p));
}

/** A kind's looks back to their defaults. */
export function resetKind(kind: string): void {
  flushColour();
  if (!getLooks()[kind]) return;
  sendLook({ kind: 'reset' }, (p) => resetLook(p, kind));
}

/** The report's chart of `make` with the kind's looks' legend, off the data and every word (reportLegend.ts, BL728). */
export function reportLegend(make: Parameters<typeof reportFigure>[0], th: ChartTheme, width: number, height: number, head: number | undefined, looks: Readonly<Record<string, KindLook>> | undefined, kind: string): DisplayList {
  return reportFigure(make, { traces: kindTraces(looks, kind) }, th, width, height, head, legendMeasure(th), legendMore());
}
