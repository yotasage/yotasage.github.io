/**
 * K13a (BL499): changes of the `plots` state (plotState.ts) that only parts loaded later use (the annotations' form;
 * the tests), out of plotState.ts so the page's first load does not carry them.
 */
import type { ChartView } from './frame';
import type { LegendPlace } from './legend';
import { PLOTS_LIMITS, type PlotNote, type PlotsState } from './plotState';

/** A kind's legend place, if the visitor placed it. */
export const legendOf = (p: PlotsState<PlotNote>, kind: string): LegendPlace | undefined => p.looks[kind]?.legend;

/** The view shown of a chart key set (an empty view removes it). */
export function setPlotView<A extends PlotNote>(p: PlotsState<A>, key: string, view: ChartView): PlotsState<A> {
  const views = { ...p.views };
  if (Object.keys(view.panels).length) views[key] = view;
  else delete views[key];
  return { ...p, views };
}

/** The annotations of a chart key set (an empty list removes it). */
export function setNotes<A extends PlotNote>(p: PlotsState<A>, key: string, list: readonly A[]): PlotsState<A> {
  const notes = { ...p.notes };
  if (list.length) notes[key] = list.slice(0, PLOTS_LIMITS.notes);
  else delete notes[key];
  return { ...p, notes };
}
