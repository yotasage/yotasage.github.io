/**
 * BL765: what reads a trace as one record reads **one run** of a family. The X of a family goes back at every run start,
 * so a record of all runs has as many times the real rate as it has runs, edges and pulses from one run's end into the
 * next, and a value of some other run at a cursor. The run is `sweepView.run` when it is shown, else the first shown one
 * (`measuredRun`, sweepView.ts): the dock's Run list chooses it, and the readings carry its name.
 *
 * Read in the run: the measurements, delay, statistics, fit, matrix rows, edges, rate, harmonics, FFT inset, spectrogram,
 * eye, decoders, digital slice, alignment, cursors A and B with their linked rows (BL769: a cursor that snapped to the
 * closest trace reads the run it snapped to, `cursorTrace`). Over all runs, on purpose: the automatic Y range; per run:
 * the envelope, the run table and the Bode margins; over the shown runs: the histogram and Fit Y (BL769, shownRecord.ts)
 * and the family's lowest, highest and number of samples (`familyExtremes`: the Stats tab and Pin peaks).
 * This file is in the page's first load; what only the worker reads is in worker/measuredRuns.ts.
 */
import { isFamily, measuredRun, readRun, runName } from './sweepView';
import { makeTrace, traceRunView, traceXf } from './traceData';
import type { ResolvedTrace } from './types';

const KEPT = new WeakMap<ResolvedTrace, Map<string, ResolvedTrace>>();

/** Run `k` of a family as a trace of its own (views of the record, kept per trace); any other trace as it is. `named`: its label carries the run's name. */
export function runTrace(tr: ResolvedTrace, k: number, named = false): ResolvedTrace {
  if (tr.kind !== 'analog' || !isFamily(tr.sweep)) return tr;
  let m = KEPT.get(tr);
  if (!m) KEPT.set(tr, (m = new Map()));
  const key = `${k}${named ? 'n' : ''}`;
  let out = m.get(key);
  if (!out) {
    const v = traceRunView(tr, k);
    if (!v) return tr;
    const config = named ? { ...tr.config, label: `${tr.config.label} (${runName(tr.sweep, k)})` } : tr.config;
    out = makeTrace(config, v.axis, v.values, traceXf(tr), 'analog', undefined, tr.runLabel);
    m.set(key, out);
  }
  return out;
}

/** The run measured of a family as a trace of its own; any other trace as it is. */
export const measuredTrace = (tr: ResolvedTrace, named = false): ResolvedTrace =>
  tr.kind === 'analog' && isFamily(tr.sweep) ? runTrace(tr, measuredRun(tr.sweep, tr.config.sweepView), named) : tr;

/** BL769: what a cursor reads of a trace: of a family the run it snapped to (`run`) while that is shown, else the measured one. */
export const cursorTrace = (tr: ResolvedTrace, run: number | undefined): ResolvedTrace =>
  tr.kind === 'analog' && isFamily(tr.sweep) ? runTrace(tr, readRun(tr.sweep, tr.config.sweepView, run)) : tr;
