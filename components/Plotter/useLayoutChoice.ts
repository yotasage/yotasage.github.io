import { useMemo } from 'react';
import { type LaneLayout, laneLayoutOf, withDigitalShown, withLaneLayout } from '../../lib/plotter/laneLayout';
import type { usePlotterSession } from './usePlotterSession';

type PlotterSession = ReturnType<typeof usePlotterSession>;

/** The lane layout controls (O4b): what they show and the two edits, each one undo entry. */
export interface LayoutControls {
  /** The chip shows: a time plot with digital channels or stacked lanes. */
  shown: boolean;
  layout: LaneLayout;
  /** Some trace is of a digital channel ("Digital lanes" and "Show the digital channels" are offered). */
  hasDigital: boolean;
  /** Some digital trace is shown. */
  digitalShown: boolean;
  setLayout: (layout: LaneLayout) => void;
  setDigitalShown: (on: boolean) => void;
}

/**
 * The layout the plotter picks on opening (the digital lanes of the HMC logs' flag channels, Bode lanes, lanes by
 * unit; ux.md §1 "No forced modes", O4b): Digital lanes / Stacked lanes / One plot and the digital channels shown or
 * hidden, shared by the chip on the plot (LayoutChip.tsx) and the site palette. Each change is one undo entry.
 */
export function useLayoutChoice(sess: Pick<PlotterSession, 'datasets' | 'traces' | 'figure' | 'editDoc'>, nameOf: (layout: LaneLayout) => string): LayoutControls {
  const { datasets, traces, figure, editDoc } = sess;
  const state = useMemo(() => laneLayoutOf(figure, datasets, traces), [figure, datasets, traces]);
  return useMemo(
    () => ({
      ...state,
      setLayout: (layout) => {
        if (state.layout === layout) return;
        editDoc('plotter.edit.layout', { name: nameOf(layout) }, (prev) => ({ ...prev, figure: withLaneLayout(prev.figure, layout) }));
      },
      setDigitalShown: (on) => {
        editDoc(on ? 'plotter.edit.digitalShow' : 'plotter.edit.digitalHide', undefined, (prev) => ({ ...prev, traces: withDigitalShown(prev.traces, datasets, on) }));
      },
    }),
    [state, datasets, editDoc, nameOf]
  );
}
