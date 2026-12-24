/**
 * The Bode margins on the page (N6): the gain and phase pair (`findBodePair`: the active trace's pair, else the first
 * shown dB trace with its phase) and the data core's sliced `bodeMargins` job over the whole sweep. The dock's
 * Measurements tab and the measurement chips ask the same job, so they share one cache entry and show the same numbers.
 */
import { useMemo } from 'react';
import { findBodePair, type BodeMarginsResult } from '../../lib/plotter/bodeMargins';
import { formatEng, type CursorState, type FigureConfig } from '../../lib/plotter/types';
import { isFamily, runName, shownRuns } from '../../lib/plotter/sweepView';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import { jobSpec, placeJob, useHostJobsProgress, type PlaceJob } from './useHostJob';
import type { PlotHostLink } from './usePlotHost';

/** A margin as words: its value with unit and its frequency. */
export interface MarginCrossingText {
  value: string;
  f: string;
}

/** BL758: the runs measured: those shown on every family of the pair (nothing to say when that is every run). */
function runParams(pair: { gain: PageTrace; phase: PageTrace }): { sweep?: { runs: number[] } } | undefined {
  const fams = [pair.gain, pair.phase].filter((tr) => isFamily(tr.sweep));
  if (!fams.some((tr) => tr.config.sweepView?.hidden?.length)) return undefined;
  const hidden = new Set(fams.flatMap((tr) => tr.config.sweepView?.hidden ?? []));
  return { sweep: { runs: shownRuns(fams[0].sweep!, undefined).filter((k) => !hidden.has(k)) } };
}

export interface BodeMarginsState {
  /** The pair measured; `null` when the plot has no shown dB trace and phase trace (or is not a time plot). */
  pair: { gain: PageTrace; phase: PageTrace } | null;
  /** The answer: `undefined` while it is computed, `null` without a pair, without margins turned on or on failure. */
  result: BodeMarginsResult | null | undefined;
  /** BL758: the name of the run a margin was found in; `null` beside plain traces. */
  runOf: (c: { run?: number }) => string | null;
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
  const specs = [on && pair ? jobSpec(plotHost, 'bodeMargins', pair.gain, null, { ref: pair.phase, params: runParams(pair) }) : null];
  const jr = useHostJobsProgress<BodeMarginsResult>(plotHost, specs);
  const [result] = jr.values;
  const sweep = [pair?.gain.sweep, pair?.phase.sweep].find(isFamily);
  const runOf = (c: { run?: number }) => (sweep && c.run !== undefined ? runName(sweep, c.run) : null);
  return { pair, result: on && pair ? result : null, runOf, job: placeJob(jr, specs, 0) };
}

/** "12.3 dB" / "45.2°" and the frequency in the X unit ("1.25 kHz"). */
export function marginText(c: { f: number; margin: number }, kind: 'gm' | 'pm', xUnit: string): MarginCrossingText {
  return { value: kind === 'gm' ? `${c.margin.toFixed(1)} dB` : `${c.margin.toFixed(1)}°`, f: formatEng(c.f, xUnit) };
}
