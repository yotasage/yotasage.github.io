/**
 * The data worker's copy jobs (P3b3; notes-P3a.md §2): `slice` (a dataset's times or a channel's samples, for the
 * data table, CSV export and the workspace file), `series` (each trace's drawn points over a window, for the SVG,
 * PDF and code exports) and `fftHandoff` (the FFT tool's payload, F39; `sendSpan`/`sendPlanOf` say what it sends, O1b). Each copies in steps of `COPY` samples, so a
 * frame or hover reply waits at most one step.
 */

import type { PlotDataset } from '../data/dataset';
import { axisLength, axisSorted, timeAt } from '../data/timeAxis';
import { traceAxis, traceSeries, traceValues, traceXf } from '../traceData';
import type { ResolvedTrace } from '../types';
import { fftHandoffSteps } from '../../waveforms/handoff';
import type { JobGen } from './jobs';
import type { SeriesPart } from './protocol';
import type { SendPlan } from '../sendFft';
import { planFromSpan } from '../sendPlan';

/** Samples copied per step (about 1–2 ms). */
export const COPY = 1 << 19;
/** The `traceSeries` buffer slot of exports (the frames use 0–5; the copy is made before the next call). */
const SERIES_SLOT = 6;

/** Times `i0..i1` of the dataset (`channelId` null) or the channel's samples at their stored precision. */
export function* sliceJob(ds: PlotDataset, channelId: string | null, i0: number, i1: number): JobGen {
  const n = axisLength(ds.time);
  const a = Math.min(i0, n);
  if (channelId === null) {
    const b = Math.min(i1, n);
    const out = new Float64Array(b - a);
    const t = ds.time;
    for (let s = a; s < b; s += COPY) {
      const e = Math.min(b, s + COPY);
      if (t.kind === 'uniform') for (let i = s; i < e; i++) out[i - a] = timeAt(t, i);
      else out.set(t.values.subarray(s, e), s - a);
      if (e < b) yield;
    }
    return out;
  }
  const ch = ds.channels.find((c) => c.id === channelId) as PlotDataset['channels'][number];
  const b = Math.min(i1, n, ch.values.length);
  const out = ch.values instanceof Float32Array ? new Float32Array(Math.max(0, b - a)) : new Float64Array(Math.max(0, b - a));
  for (let s = a; s < b; s += COPY) {
    const e = Math.min(b, s + COPY);
    out.set(ch.values.subarray(s, e), s - a);
    if (e < b) yield;
  }
  return out;
}

/** Each trace's points over `[xMin, xMax]` in `columns` columns, as `traceSeries` gives them, copied. */
export function* seriesJob(traces: ResolvedTrace[], xMin: number, xMax: number, columns: number): JobGen {
  const out: SeriesPart[] = [];
  for (let k = 0; k < traces.length; k++) {
    if (k > 0) yield;
    const { xs, ys, mode } = traceSeries(traces[k], xMin, xMax, columns, SERIES_SLOT);
    out.push({ traceId: traces[k].config.id, xs: xs.slice(), ys: ys.slice(), mode });
  }
  return out;
}

/** The samples of a trace inside `range` (O1b): `i0..i1` on a sorted axis (binary search), else every sample. */
export interface SendSpan {
  i0: number;
  i1: number;
  xAt: (i: number) => number;
  uniform: boolean;
}

export function sendSpan(tr: ResolvedTrace, range: [number | null, number | null] | null): SendSpan {
  const axis = traceAxis(tr);
  const values = traceValues(tr);
  const { xOffset } = traceXf(tr);
  const n = Math.min(axisLength(axis), values.length);
  let xAt: (i: number) => number;
  if (axis.kind === 'uniform') {
    const { t0, dt } = axis;
    xAt = (i) => t0 + i * dt + xOffset;
  } else {
    const t = axis.values;
    xAt = xOffset === 0 ? (i) => t[i] : (i) => t[i] + xOffset;
  }
  const rangeMin = range?.[0] ?? undefined;
  const rangeMax = range?.[1] ?? undefined;
  let i0 = 0;
  let i1 = n;
  if (axisSorted(axis)) {
    // x is non-decreasing in i: the first sample ≥ rangeMin and the first > rangeMax.
    const first = (pred: (x: number) => boolean) => {
      let lo = 0;
      let hi = n;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (pred(xAt(mid))) hi = mid;
        else lo = mid + 1;
      }
      return lo;
    };
    if (rangeMin !== undefined) i0 = first((x) => x >= rangeMin);
    if (rangeMax !== undefined) i1 = Math.max(i0, first((x) => x > rangeMax));
  }
  return { i0, i1, xAt, uniform: axis.kind === 'uniform' };
}

/**
 * What Send to FFT would send of a trace over `range` (the core's `sendPlan` analysis, O1b): the range's sample count
 * and ends from `sendSpan` (no copy), made into the plan `fftHandoffSteps` follows. A sampled axis that is not sorted
 * counts every sample over the record's ends.
 */
export function sendPlanOf(tr: ResolvedTrace, range: [number | null, number | null] | null, reduceTo: number | null = null, resampleRate: number | null = null): SendPlan | null {
  const { i0, i1, xAt, uniform } = sendSpan(tr, range);
  if (i1 <= i0) return null;
  let a = i0;
  let b = i1 - 1;
  while (a < b && !Number.isFinite(xAt(a))) a++;
  while (b > a && !Number.isFinite(xAt(b))) b--;
  return planFromSpan(i1 - i0, xAt(a), xAt(b), uniform, reduceTo, resampleRate, traceValues(tr) instanceof Float32Array);
}

/**
 * The FFT payload of a trace over `range` (O1d-1): every sample of the range as it is stored (on a sorted axis only
 * the range's samples are read), evenly spaced ones copied, others resampled to a uniform grid, and with `reduceTo`
 * decimated with an anti-alias filter (`fftHandoffSteps`, sliced like the other copy jobs); `resampleRate` (per X unit) the
 * uniform grid of an uneven axis (O1d-2; null: its average rate).
 */
export function* fftHandoffJob(tr: ResolvedTrace, range: [number | null, number | null], xUnit: string, reduceTo: number | null = null, resampleRate: number | null = null): JobGen {
  const values = traceValues(tr);
  const { gain, offset } = traceXf(tr);
  const { i0, i1, xAt, uniform } = sendSpan(tr, range);
  return yield* fftHandoffSteps({ values, i0, i1, xAt, uniform, gain, offset, xUnit, sourceLabel: tr.config.label, unit: tr.config.unit || 'V', reduceTo, resampleRate });
}
