/**
 * N7b: the harmonic and peak table's job (lib/plotter/harmonics.ts through the data core's `harmonics` analysis),
 * shared by the dock's table (HarmonicTable.tsx) and the marks on the FFT inset (SpecStage.tsx): both ask the same key,
 * so one job runs (useHostJob.ts `joinJob`). Which trace and range: in Spectrogram mode the spectrogram's trace over
 * the view; in the time modes with the FFT inset on, the inset's trace over its range (the whole record, or A to B
 * when the inset follows the cursors). The table's choices (harmonics counted, full scale) are kept for the page's
 * life here, so both places read the same.
 */
import { useSyncExternalStore } from 'react';
import type { HarmonicReason, HarmonicTable } from '../../lib/plotter/harmonics';
import { pickModeTrace } from '../../lib/plotter/layoutMap';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import type { CursorState, FigureConfig } from '../../lib/plotter/types';
import { useAnalysisRange, type RangeScope } from './useAnalysisResults';
import { jobSpec, placeJob, useHostJobsProgress, type PlaceJob } from './useHostJob';
import type { PlotHostLink } from './usePlotHost';

export interface HarmonicChoice {
  /** The highest harmonic order counted (2–50). */
  harmonics: number;
  /** Peak-to-peak full scale for dBFS and ENOB; null: none. */
  fullScale: number | null;
}

let choice: HarmonicChoice = { harmonics: 10, fullScale: null };
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export function setHarmonicChoice(patch: Partial<HarmonicChoice>): void {
  choice = { ...choice, ...patch };
  for (const fn of [...listeners]) fn();
}

export function useHarmonicChoice(): HarmonicChoice {
  return useSyncExternalStore(subscribe, () => choice, () => choice);
}

/** The trace and range scope the table reads, or a null trace where it has no place (no inset, not a time mode). */
export function harmonicSource(traces: PageTrace[], figure: FigureConfig): { trace: PageTrace | null; scope: RangeScope } {
  if (figure.mode === 'spectrogram') {
    const tr = pickModeTrace(traces, figure);
    return { trace: tr && tr.kind === 'analog' ? tr : null, scope: 'visible' };
  }
  const m = figure.miniFft;
  if (!m?.enabled || figure.mode === 'histogram' || figure.mode === 'eye' || figure.mode === 'xy') return { trace: null, scope: 'full' };
  const analog = traces.filter((tr) => tr.config.visible && tr.kind === 'analog');
  const tr = analog.find((x) => x.config.id === m.traceId) ?? analog[0] ?? null;
  return { trace: tr, scope: m.window === 'cursors' ? 'cursors' : 'full' };
}

export interface HarmonicsInfo {
  trace: PageTrace | null;
  scope: RangeScope;
  /** Whether the range is A to B (the inset follows the cursors and they are on). */
  byCursors: boolean;
  /** The table, `{ reason }` when there is no spectrum, `undefined` while it is computed, `null` without a trace. */
  value: HarmonicTable | { reason: HarmonicReason } | null | undefined;
  job: PlaceJob;
}

export function useHarmonics(plotHost: PlotHostLink, traces: PageTrace[], figure: FigureConfig, cursors: CursorState): HarmonicsInfo {
  const { trace, scope } = harmonicSource(traces, figure);
  const range = useAnalysisRange(figure, cursors, scope);
  const ch = useHarmonicChoice();
  const specs = [trace ? jobSpec(plotHost, 'harmonics', trace, range, { params: { harmonics: { harmonics: ch.harmonics, fullScale: ch.fullScale } } }) : null];
  const r = useHostJobsProgress<HarmonicTable | { reason: HarmonicReason }>(plotHost, specs);
  return { trace, scope, byCursors: scope === 'cursors' && cursors.enabled, value: r.values[0], job: placeJob(r, specs, 0) };
}
