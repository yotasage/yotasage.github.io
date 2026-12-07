/**
 * O2c: the eye's unit interval on the page. Asks the data core's `edges` job with automatic levels over the eye
 * trace's whole record (the same key as the edge counter's and the estimates' whole-trace auto count, so one answers
 * the others) while the plot is in Eye mode, and turns it into the measured UI, the half-period fold and the fit of the
 * figure's own UI (lib/plotter/eyeUi.ts). Used by the stage (EyeUiStage.tsx: the automatic UI, the busy note, the
 * chips), the dock's eye results and the Inspector (EyeUiControls.tsx); each asks the same job, run once.
 */
import { useMemo } from 'react';
import type { EdgeResult, EdgeThreshold } from '../../lib/plotter/edges';
import { eyeUiState, type EyeUiState } from '../../lib/plotter/eyeUi';
import { pickModeTrace } from '../../lib/plotter/layout';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import type { FigureConfig } from '../../lib/plotter/types';
import { edgesSpec } from './EdgeEstimates';
import { useHostJobsProgress, type JobProgress } from './useHostJob';
import type { PlotHostLink } from './usePlotHost';

const AUTO: EdgeThreshold = { kind: 'auto' };

export interface EyeUiInfo {
  /** The analog trace the eye folds, `null` outside Eye mode or without one. */
  trace: PageTrace | null;
  /** The edges of the whole trace: `undefined` while the job runs, `null` when it failed. */
  edges: EdgeResult | null | undefined;
  progress: JobProgress | null;
  busy: boolean;
  st: EyeUiState;
}

export function useEyeUi(plotHost: PlotHostLink, traces: PageTrace[], figure: FigureConfig): EyeUiInfo {
  // The trace the eye folds: the chosen one, else the first visible (as layout.ts draws it; a missing `traceId` is
  // read as none chosen).
  const used = figure.mode === 'eye' ? pickModeTrace(traces, { mode: 'eye', histogram: figure.histogram, eye: { ...figure.eye, traceId: figure.eye.traceId ?? null } }) : null;
  const trace = used && used.kind === 'analog' ? used : null;
  const { values, progress } = useHostJobsProgress<EdgeResult>(plotHost, [edgesSpec(plotHost, trace, null, AUTO)]);
  const edges = values[0];
  const st = useMemo(() => eyeUiState(edges, figure.eye), [edges, figure.eye]);
  return { trace, edges, progress: progress[0], busy: trace !== null && edges === undefined, st };
}
