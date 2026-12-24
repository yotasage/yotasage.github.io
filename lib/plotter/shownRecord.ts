/**
 * BL769: the samples of a family's shown runs as one record, for what counts every shown sample (the histogram and its
 * statistics). Its X goes back at every run start, so nothing that reads X in order may use it.
 */
import { isFamily, shownRuns } from './sweepView';
import { makeTrace, traceRunView, traceValues, traceXf } from './traceData';
import type { ResolvedTrace } from './types';

const KEPT = new WeakMap<ResolvedTrace, ResolvedTrace>();

/** Every sample of the shown runs in their order; `tr` itself when it is no family or no run is hidden. */
export function shownRecord(tr: ResolvedTrace): ResolvedTrace {
  if (tr.kind !== 'analog' || !isFamily(tr.sweep) || !tr.config.sweepView?.hidden?.length) return tr;
  const ks = shownRuns(tr.sweep, tr.config.sweepView);
  if (ks.length === tr.sweep.runs.length) return tr;
  let out = KEPT.get(tr);
  if (!out) {
    const views = ks.map((k) => traceRunView(tr, k)!);
    const n = views.reduce((sum, v) => sum + v.values.length, 0);
    const values = traceValues(tr) instanceof Float32Array ? new Float32Array(n) : new Float64Array(n);
    const x = new Float64Array(n);
    let at = 0;
    for (const { axis, values: y } of views) {
      values.set(y, at);
      if (axis.kind === 'samples') x.set(axis.values.subarray(0, y.length), at);
      else for (let i = 0; i < y.length; i++) x[at + i] = axis.t0 + i * axis.dt;
      at += y.length;
    }
    out = makeTrace(tr.config, { kind: 'samples', values: x, ascending: false }, values, traceXf(tr), 'analog', undefined, tr.runLabel);
    KEPT.set(tr, out);
  }
  return out;
}

/** The shown runs as stretches [start, end) of the record, neighbours joined; null when every sample is shown. */
export function shownSpans(tr: ResolvedTrace): [number, number][] | null {
  if (shownRecord(tr) === tr) return null;
  const out: [number, number][] = [];
  for (const k of shownRuns(tr.sweep!, tr.config.sweepView)) {
    const { start, count } = tr.sweep!.runs[k];
    const last = out[out.length - 1];
    if (last && last[1] === start) last[1] = start + count;
    else out.push([start, start + count]);
  }
  return out;
}
