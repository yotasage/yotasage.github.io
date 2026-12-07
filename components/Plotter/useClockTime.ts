import { useMemo } from 'react';
import { clockState, withClockAlign, withClockShown, type ClockState, type XTimeAxis } from '../../lib/plotter/clock';
import type { DatasetShell } from '../../lib/plotter/data/shell';
import type { usePlotterSession } from './usePlotterSession';

type PlotterSession = ReturnType<typeof usePlotterSession>;

/** The clock-time controls (O4a): what they show and the three edits, each one undo entry. */
export interface ClockControls extends ClockState {
  setAxis: (axis: XTimeAxis) => void;
  setAlign: (on: boolean) => void;
  /** "Show clock time": the clock axis with the dated datasets placed by their clock time. */
  showClock: () => void;
  /** O4b: the day marks shown (the figure's `xDayMarks`, absent: shown) and their switch. */
  dayMarks: boolean;
  setDayMarks: (on: boolean) => void;
}

/**
 * Clock time on X (O4a, ux.md §1 "No forced modes"): the X axis switch (Clock time / Seconds from start), the
 * alignment by clock time and the note's "Show clock time", shared by the chip on the plot (ClockChip.tsx), the
 * Inspector's Axes section, the canvas's right-click menu and the site palette. The view is not touched, so a switch
 * of the axis keeps the same samples in view.
 */
export function useClockTime(sess: Pick<PlotterSession, 'datasets' | 'traces' | 'figure' | 'editDoc'>, nameOf: (axis: XTimeAxis) => string): ClockControls {
  const { datasets, traces, figure, editDoc } = sess;
  const state = useMemo(() => clockState(figure, datasets, traces), [figure, datasets, traces]);
  const dayMarks = figure.xDayMarks !== false;
  return useMemo(() => {
    const ds: DatasetShell[] = datasets;
    return {
      ...state,
      setAxis: (axis) => {
        if (state.axis === axis) return;
        editDoc('plotter.edit.clockAxis', { name: nameOf(axis) }, (prev) => ({ ...prev, figure: { ...prev.figure, xTimeAxis: axis } }));
      },
      setAlign: (on) => {
        if (state.aligned === on) return;
        editDoc(on ? 'plotter.edit.clockAlignOn' : 'plotter.edit.clockAlignOff', undefined, (prev) => ({ ...prev, ...withClockAlign(prev.traces, ds, prev.figure, on) }));
      },
      showClock: () => editDoc('plotter.edit.showClock', undefined, (prev) => ({ ...prev, ...withClockShown(prev.traces, ds, prev.figure) })),
      dayMarks,
      setDayMarks: (on) => {
        if (dayMarks === on) return;
        editDoc(on ? 'plotter.edit.dayMarksOn' : 'plotter.edit.dayMarksOff', undefined, (prev) => {
          const { xDayMarks: _d, ...rest } = prev.figure;
          return { ...prev, figure: on ? rest : { ...rest, xDayMarks: false } };
        });
      },
    };
  }, [state, dayMarks, datasets, editDoc, nameOf]);
}
