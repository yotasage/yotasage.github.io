/**
 * The Analysis panel's computations as data-worker jobs (P3b2, P3b4): measurements, propagation delay, eye metrics
 * and mask, statistics, curve fit, the Y range of a window and a row of the multi-trace matrix. Each is a generator
 * for `JobQueue`: the float64 copies the computation reads (`tr.x`, `tr.y`) are made in steps of `COPY_CHUNK` samples
 * and kept as the trace's cached copies, the Y range is scanned in such steps, and the computations themselves are
 * the resumable versions of `sliced.ts`, `slicedMeasure.ts` and `slicedStats.ts` (steps of `sliceStep()` elements),
 * so no step takes more than about 2 ms on 10M samples. Every value equals what the page computes directly
 * (useAnalysisResults.ts, MultiTraceMatrix.tsx), bit for bit: the same arithmetic on the same copies.
 */

import type { ScientificFitResult } from '../curveFit';
import type { Samples, Times } from '../measurements';
import { axisLength, type TimeAxis, type Values } from '../data/timeAxis';
import { cachedMaterialX, cachedMaterialY, keepMaterialX, keepMaterialY, traceAxis, traceSamples, traceTimes, traceWindowY, traceYRange } from '../traceData';
import { axisTimingSl } from '../axisTiming';
import { bodeMarginsSl } from '../bodeMargins';
import { sendPlanOf } from './exportJobs';
import type { CurveFitModel, ResolvedTrace } from '../types';
import { findDirectionalExtremum, findNextThresholdCrossing } from '../extrema';
import type { JobGen } from './jobs';
import type { AnalysisKey } from './protocol';
import { delaySl, eyeDiagramSl, eyeMaskSl, eyeOpeningOf, measurementsSl } from './slicedMeasure';
import { edgesSl } from '../edges';
import { scientificFitSl, statsSl } from './slicedStats';

/** Samples per step of a copy or a scan (up to about 1.5 ms: a new copy's first touch of its pages costs the most; 2^19 until P3b4). */
export const COPY_CHUNK = 1 << 17;

function* materialXSliced(axis: TimeAxis, off: number): Generator<void, Float64Array, void> {
  const hit = cachedMaterialX(axis, off);
  if (hit) return hit;
  const n = axisLength(axis);
  const out = new Float64Array(n);
  for (let s = 0; s < n; s += COPY_CHUNK) {
    const e = Math.min(n, s + COPY_CHUNK);
    if (axis.kind === 'uniform') {
      const { t0, dt } = axis;
      for (let i = s; i < e; i++) out[i] = t0 + i * dt + off;
    } else {
      const v = axis.values;
      for (let i = s; i < e; i++) out[i] = v[i] + off;
    }
    if (e < n) yield;
  }
  keepMaterialX(axis, off, out);
  return out;
}

function* materialYSliced(values: Values, gain: number, offset: number): Generator<void, Float64Array, void> {
  const hit = cachedMaterialY(values, gain, offset);
  if (hit) return hit;
  const n = values.length;
  const out = new Float64Array(n);
  const plain = gain === 1 && offset === 0;
  for (let s = 0; s < n; s += COPY_CHUNK) {
    const e = Math.min(n, s + COPY_CHUNK);
    if (plain) for (let i = s; i < e; i++) out[i] = values[i];
    else for (let i = s; i < e; i++) out[i] = values[i] * gain + offset;
    if (e < n) yield;
  }
  keepMaterialY(values, gain, offset, out);
  return out;
}

/** `tr.x` and `tr.y`, made in steps when not cached yet. */
export function* copiesOf(tr: ResolvedTrace): Generator<void, { x: Float64Array; y: Float64Array }, void> {
  if (!tr.axis || !tr.values || !tr.transform) return { x: tr.x, y: tr.y };
  const t = tr.transform;
  const x = yield* materialXSliced(tr.axis, t.xOffset);
  const y = yield* materialYSliced(tr.values, t.gain, t.offset);
  return { x, y };
}

/** `traceTimes(tr)` with a sampled axis's shifted copy made in steps (a uniform or unshifted axis needs none). */
function* timesOf(tr: ResolvedTrace): Generator<void, Times, void> {
  const t = tr.transform;
  if (!tr.axis || !t || tr.axis.kind === 'uniform' || t.xOffset === 0) return traceTimes(tr);
  return yield* materialXSliced(tr.axis, t.xOffset);
}

/** `traceSamples(tr)` with the transformed copy made in steps (the stored values when the transform keeps Y). */
function* samplesOf(tr: ResolvedTrace): Generator<void, Samples, void> {
  const t = tr.transform;
  if (!tr.values || !t || (t.gain === 1 && t.offset === 0)) return traceSamples(tr);
  return yield* materialYSliced(tr.values, t.gain, t.offset);
}

/** Min and max of the finite samples in [lo, hi], as `computeStats` finds them, without copying or sorting. */
export function rangeYMinMax(tr: ResolvedTrace | null, lo: number | undefined, hi: number | undefined): { min: number; max: number } | null {
  if (!tr || tr.kind !== 'analog') return null;
  const { x, y } = tr;
  const n = Math.min(x.length, y.length);
  let min = Infinity;
  let max = -Infinity;
  let count = 0;
  for (let i = 0; i < n; i++) {
    const xv = x[i];
    const yv = y[i];
    if (!Number.isFinite(xv) || !Number.isFinite(yv)) continue;
    if (lo !== undefined && xv < lo) continue;
    if (hi !== undefined && xv > hi) continue;
    count++;
    if (yv < min) min = yv;
    if (yv > max) max = yv;
  }
  return count > 0 ? { min, max } : null;
}

function* rangeYSliced(tr: ResolvedTrace, lo: number | undefined, hi: number | undefined): Generator<void, { min: number; max: number } | null, void> {
  if (tr.kind !== 'analog') return null;
  const { x, y } = yield* copiesOf(tr);
  const n = Math.min(x.length, y.length);
  let min = Infinity;
  let max = -Infinity;
  let count = 0;
  for (let s = 0; s < n; s += COPY_CHUNK) {
    const e = Math.min(n, s + COPY_CHUNK);
    for (let i = s; i < e; i++) {
      const xv = x[i];
      const yv = y[i];
      if (!Number.isFinite(xv) || !Number.isFinite(yv)) continue;
      if (lo !== undefined && xv < lo) continue;
      if (hi !== undefined && xv > hi) continue;
      count++;
      if (yv < min) min = yv;
      if (yv > max) max = yv;
    }
    if (e < n) yield;
  }
  return count > 0 ? { min, max } : null;
}

/** The fit without its `evaluate` closure, which cannot be posted (the panel shows equation, R² and RMSE). */
/** The largest and smallest sample in [lo, hi] and where (the first of equals), as Pin peaks marks them. */
function* peaksSliced(tr: ResolvedTrace, lo: number, hi: number): Generator<void, { minX: number; minVal: number; maxX: number; maxVal: number } | null, void> {
  if (tr.kind !== 'analog') return null;
  const { x, y } = yield* copiesOf(tr);
  const n = x.length;
  let minVal = Infinity;
  let maxVal = -Infinity;
  let minX = 0;
  let maxX = 0;
  for (let s = 0; s < n; s += COPY_CHUNK) {
    const e = Math.min(n, s + COPY_CHUNK);
    for (let i = s; i < e; i++) {
      const xv = x[i];
      const yv = y[i];
      if (!Number.isFinite(xv) || !Number.isFinite(yv) || xv < lo || xv > hi) continue;
      if (yv < minVal) { minVal = yv; minX = xv; }
      if (yv > maxVal) { maxVal = yv; maxX = xv; }
    }
    if (e < n) yield;
  }
  if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) return null;
  return { minX, minVal, maxX, maxVal };
}

export function postableFit(fit: ScientificFitResult | null): Omit<ScientificFitResult, 'evaluate'> | null {
  if (!fit) return null;
  const { evaluate: _evaluate, ...rest } = fit;
  return rest;
}

/** A job's input: the key's trace (and the delay's reference) as the core resolved them. */
export interface AnalysisInput {
  key: AnalysisKey;
  trace: ResolvedTrace;
  ref?: ResolvedTrace | null;
  /** O1e: a send's further traces (`params.send.others`). */
  others?: ResolvedTrace[];
}

/** The job for `key`. Throws (the job ends in `error`) when the key lacks what its kind needs. */
export function* analysisJob({ key, trace: tr, ref, others }: AnalysisInput): JobGen {
  const lo = key.range?.[0] ?? undefined;
  const hi = key.range?.[1] ?? undefined;
  switch (key.kind) {
    case 'measurements':
      return yield* measurementsSl(yield* timesOf(tr), yield* samplesOf(tr), lo, hi);
    case 'delay':
      if (!ref) throw new Error('delay needs refTraceId');
      return yield* delaySl(yield* timesOf(ref), yield* samplesOf(ref), yield* timesOf(tr), yield* samplesOf(tr));
    case 'rangeY':
      return yield* rangeYSliced(tr, lo, hi);
    case 'yFit':
    case 'yFitLog': {
      // O1a Fit Y: the pyramid's exact bounds with the transforms (one step), as the automatic Y reads them.
      if (tr.kind !== 'analog') return null;
      const pos = key.kind === 'yFitLog';
      const b = lo === undefined && hi === undefined ? traceYRange(tr, pos) : traceWindowY(tr, lo ?? -Infinity, hi ?? Infinity, pos);
      return Number.isFinite(b.min) && Number.isFinite(b.max) ? { min: b.min, max: b.max } : null;
    }
    case 'timing':
      return yield* axisTimingSl(traceAxis(tr));
    case 'bodeMargins': {
      // N6: gain and phase margins of the gain trace (dB, else linear) and the phase trace `ref` (deg, else rad), over
      // the whole sweep (the copies in steps, the two scans in steps of sliceStep()).
      if (!ref) throw new Error('bodeMargins needs refTraceId');
      if (tr.kind !== 'analog' || ref.kind !== 'analog') return null;
      const g = yield* copiesOf(tr);
      const p = yield* copiesOf(ref);
      return yield* bodeMarginsSl(g.x, g.y, p.x, p.y, { gainDb: tr.config.unit === 'dB', phaseRad: ref.config.unit === 'rad' });
    }
    case 'sendPlan':
      // O1b: what Send to FFT sends over the range (counts and ends only, two binary searches); O1d-2: reduced, or resampled at a rate.
      return tr.kind === 'analog' ? sendPlanOf(tr, key.range, key.params?.send?.reduceTo ?? null, key.params?.send?.rate ?? null, others ?? []) : null;
    case 'eye': {
      const eye = key.params?.eye;
      if (!eye) throw new Error('eye needs params.eye');
      if (tr.kind !== 'analog') return null;
      const { x, y } = yield* copiesOf(tr);
      const data = yield* eyeDiagramSl(x, y, eye);
      if (!data) return null;
      // O2a: the measured opening (eyeOpening.ts) always; the mask uses it with `mask.place: 'opening'` (O2c turns it on).
      const opening = yield* eyeOpeningOf(data.folded, eye, data.metrics);
      return { metrics: data.metrics, mask: yield* eyeMaskSl(data.folded, eye, data.metrics, opening), opening };
    }
    case 'stats': {
      const { x, y } = yield* copiesOf(tr);
      return yield* statsSl(x, y, lo, hi);
    }
    case 'fit': {
      const reg = key.params?.regression;
      const model: CurveFitModel = reg?.model ?? 'poly';
      const { x, y } = yield* copiesOf(tr);
      return postableFit(yield* scientificFitSl(x, y, model, reg?.degree ?? 1, lo, hi));
    }
    case 'matrixRow': {
      const { x, y } = yield* copiesOf(tr);
      const stats = yield* statsSl(x, y, lo, hi);
      return { stats, meas: yield* measurementsSl(x, y, lo, hi) };
    }
    case 'edge': {
      // The Measurements tab's edge jump: the next crossing right of cursor A of the range's mid level (one step).
      const at = key.params?.at;
      if (!at?.edge) throw new Error('edge needs params.at.edge');
      const mm = yield* rangeYSliced(tr, lo, hi);
      if (!mm) return null;
      const { x, y } = yield* copiesOf(tr);
      return findNextThresholdCrossing(x, y, at.x, 0.5 * (mm.min + mm.max), 'right', at.edge);
    }
    case 'extremum': {
      // A marker's jump to the next peak or pit (one step).
      const at = key.params?.at;
      if (!at?.dir || !at.extremum) throw new Error('extremum needs params.at.dir and extremum');
      if (tr.kind !== 'analog') return null;
      const { x, y } = yield* copiesOf(tr);
      return x.length < 3 ? null : findDirectionalExtremum(x, y, at.x, at.extremum, at.dir);
    }
    case 'peaks':
      return yield* peaksSliced(tr, lo ?? -Infinity, hi ?? Infinity);
    case 'edges': {
      // O2a: the edge and period counter over the key's range (edges.ts), on the trace's own times and samples.
      const ep = key.params?.edges;
      if (!ep) throw new Error('edges needs params.edges');
      if (tr.kind !== 'analog') return null;
      return yield* edgesSl(yield* timesOf(tr), yield* samplesOf(tr), { threshold: ep.threshold, xMin: lo, xMax: hi, cap: ep.cap });
    }
    case 'riseNote': {
      // The rise-time note: the measurements, and the record's ends and middle sample for its place.
      if (tr.kind !== 'analog') return null;
      const { x, y } = yield* copiesOf(tr);
      const m = yield* measurementsSl(x, y, lo, hi);
      if (!m) return null;
      const n = x.length;
      return {
        riseTime1090: m.riseTime1090,
        overshootPct: m.overshootPct,
        settlingTime: m.settlingTime,
        highLevel: m.highLevel,
        x0: n > 0 ? x[0] : null,
        x1: n > 0 ? x[n - 1] : null,
        yMid: y.length > 0 ? y[Math.floor(y.length / 2)] : null,
      };
    }
  }
}
