/**
 * The lane layout as one choice (O4b, ux.md §1 "No forced modes"): the plotter opens digital channels in the digital
 * lanes, a gain and phase pair in Bode lanes and three or more units in lanes by unit (defaults.ts); these are ways
 * out of it: Digital lanes / Stacked lanes / One plot, and the digital channels hidden or shown. Pure, for the page
 * (useLayoutChoice.ts, LayoutChip.tsx, the palette) and the unit tests.
 */
import type { FigureConfig, PlotMode, TraceConfig } from './types';

export type LaneLayout = 'digital' | 'stacked' | 'single';
export const LANE_LAYOUTS: readonly LaneLayout[] = ['digital', 'stacked', 'single'];

/** The plot types the lanes apply to (time plots); the others have their own view. */
const TIME_MODES = new Set<PlotMode>(['line', 'scatter', 'step', 'stem', 'bar', 'area', 'digital']);

interface ChannelsLike {
  id: string;
  channels: ReadonlyArray<{ id: string; kind: 'analog' | 'digital' }>;
}

/** Whether the trace shows a digital channel. */
export function digitalTraceTest(datasets: ReadonlyArray<ChannelsLike>): (t: Pick<TraceConfig, 'datasetId' | 'channelId'>) => boolean {
  const dig = new Set<string>();
  for (const ds of datasets) for (const ch of ds.channels) if (ch.kind === 'digital') dig.add(`${ds.id}\u0000${ch.id}`);
  return (t) => dig.has(`${t.datasetId}\u0000${t.channelId}`);
}

export interface LaneLayoutState {
  shown: boolean;
  layout: LaneLayout;
  hasDigital: boolean;
  digitalShown: boolean;
}

/** The figure's lane layout and what the chip offers. */
export function laneLayoutOf(figure: Pick<FigureConfig, 'mode' | 'subplotMode'>, datasets: ReadonlyArray<ChannelsLike>, traces: ReadonlyArray<Pick<TraceConfig, 'datasetId' | 'channelId' | 'visible'>>): LaneLayoutState {
  const isDig = digitalTraceTest(datasets);
  const dig = traces.filter(isDig);
  const layout: LaneLayout = figure.mode === 'digital' ? 'digital' : figure.subplotMode === 'stacked' ? 'stacked' : 'single';
  const hasDigital = dig.length > 0;
  return {
    shown: traces.length > 0 && TIME_MODES.has(figure.mode) && (hasDigital || layout !== 'single'),
    layout,
    hasDigital,
    digitalShown: dig.some((t) => t.visible),
  };
}

/** The figure with the lane layout `layout`: leaving the digital lanes makes a line plot, other plot types stay. */
export function withLaneLayout<F extends Pick<FigureConfig, 'mode' | 'subplotMode'>>(figure: F, layout: LaneLayout): F {
  if (layout === 'digital') return { ...figure, mode: 'digital', subplotMode: 'stacked' };
  const mode: PlotMode = figure.mode === 'digital' ? 'line' : figure.mode;
  return { ...figure, mode, subplotMode: layout === 'stacked' ? 'stacked' : 'single' };
}

/** Every trace of a digital channel shown (`on`) or hidden; the others unchanged (the same array when nothing changes). */
export function withDigitalShown(traces: TraceConfig[], datasets: ReadonlyArray<ChannelsLike>, on: boolean): TraceConfig[] {
  const isDig = digitalTraceTest(datasets);
  let changed = false;
  const out = traces.map((t) => {
    if (!isDig(t) || t.visible === on) return t;
    changed = true;
    return { ...t, visible: on };
  });
  return changed ? out : traces;
}
