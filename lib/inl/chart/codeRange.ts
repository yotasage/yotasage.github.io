/**
 * K28 (BL715): the codes a DAC chart shows, typed (components/Inl/DacRange.tsx), on the charts drawn against the code:
 * Transfer, INL, DNL and the comparisons of INL lines. The view is an ordinary one of the chart, as adcRange.ts makes the
 * ADC charts': `codesX` is its x axis, then `fitYs` fits every plot's value axis to what is drawn at those codes.
 */
import type { DisplayItem } from '../../plotter/scene/list';
import type { ChartPanel, ChartView } from '../plot/frame';
import { viewDomain } from '../plot/frame';
import { panelItems } from '../plot/legend';
import { fitY, itemsYExtent } from '../plot/fitView';
import { ownerOf } from '../plot/view';

const CODES = new Set(['transfer', 'inl', 'dnl', 'runs', 'updown', 'logs', 'pair']);
/** Whether chart `kind` is drawn against the code. */
export const typesCodes = (kind: string): boolean => CODES.has(kind);

/** The first and last code of the lists, or null when they hold fewer than two. */
export function codeSpan(lists: ReadonlyArray<ArrayLike<number>>): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (const l of lists) for (let i = 0; i < l.length; i++) {
    if (l[i] < lo) lo = l[i];
    if (l[i] > hi) hi = l[i];
  }
  return hi > lo ? [lo, hi] : null;
}

/** The codes of `all` whose middle the view shows, or null when it shows none. */
export function codesInView(view: ChartView | null | undefined, all: readonly [number, number]): [number, number] | null {
  const x = viewDomain(view, 'main', 'x');
  if (!x) return [all[0], all[1]];
  const a = Math.max(all[0], Math.ceil(x[0]));
  const b = Math.min(all[1], Math.floor(x[1]));
  return a <= b ? [a, b] : null;
}

/** The x axis of codes a to b, with the room at the ends the charts give all their codes. */
export const codesX = (a: number, b: number): ChartView => ({ panels: { main: { x: [a - 0.75, b + 0.75] } } });

/** `view` with the value axis of every plot that has the codes on its x axis fitted to what it draws there. */
export function fitYs(view: ChartView, panels: readonly ChartPanel[], items: readonly DisplayItem[]): ChartView {
  let v = view;
  for (const p of panels) if (ownerOf(panels, p.id, 'x') === 'main') v = fitY(v, panels, p.id, () => itemsYExtent(panelItems(items, p), p));
  return v;
}
