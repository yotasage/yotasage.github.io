/**
 * The Bode margins on the page (N6): the gain and phase pair (`findBodePair`: the active trace's pair, else the first
 * shown dB trace with its phase) and the data core's sliced `bodeMargins` job over the whole sweep. The dock's
 * Measurements tab and the measurement chips ask the same job, so they share one cache entry and show the same numbers.
 */
import { useMemo } from 'react';
import { findBodePair, type BodeMarginsResult } from '../../lib/plotter/bodeMargins';
import { formatEng, type CursorState, type FigureConfig } from '../../lib/plotter/types';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import { jobSpec, placeJob, useHostJobsProgress, type PlaceJob } from './useHostJob';
import type { PlotHostLink } from './usePlotHost';

/** A margin as words: its value with unit and its frequency. */
export interface MarginCrossingText {
  value: string;
  f: string;
}

export interface BodeMarginsState {
  /** The pair measured; `null` when the plot has no shown dB trace and phase trace (or is not a time plot). */
  pair: { gain: PageTrace; phase: PageTrace } | null;
  /** The answer: `undefined` while it is computed, `null` without a pair, without margins turned on or on failure. */
  result: BodeMarginsResult | null | undefined;
  /** O3: the job, for the block's busy note and Run again. */
  job: PlaceJob;
}

/** The pair and, when `cursors.bodeMargins` is on, the margins. */
export function useBodeMargins(plotHost: PlotHostLink, traces: readonly PageTrace[], activeId: string | null, figure: FigureConfig, cursors: CursorState): BodeMarginsState {
  const timeMode = figure.mode !== 'histogram' && figure.mode !== 'xy' && figure.mode !== 'eye';
  const pair = useMemo(() => {
    if (!timeMode) return null;
    const cands = traces.map((t) => ({ id: t.config.id, datasetId: t.config.datasetId, label: t.config.label, unit: t.config.unit, visible: t.config.visible, analog: t.kind === 'analog', t }));
    const p = findBodePair(cands, activeId);
    return p ? { gain: p.gain.t, phase: p.phase.t } : null;
  }, [traces, activeId, timeMode]);
  const on = cursors.bodeMargins === true;
  const specs = [on && pair ? jobSpec(plotHost, 'bodeMargins', pair.gain, null, { ref: pair.phase }) : null];
  const jr = useHostJobsProgress<BodeMarginsResult>(plotHost, specs);
  const [result] = jr.values;
  return { pair, result: on && pair ? result : null, job: placeJob(jr, specs, 0) };
}

/** "12.3 dB" / "45.2°" and the frequency in the X unit ("1.25 kHz"). */
export function marginText(c: { f: number; margin: number }, kind: 'gm' | 'pm', xUnit: string): MarginCrossingText {
  return { value: kind === 'gm' ? `${c.margin.toFixed(1)} dB` : `${c.margin.toFixed(1)}°`, f: formatEng(c.f, xUnit) };
}
