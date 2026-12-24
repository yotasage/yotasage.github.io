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
import { traceAxis } from '../traceData';
import { COPY_CHUNK, copiesOf, copiesToMake, samplesOf, timesOf } from './copies';
import { axisTimingSl } from '../axisTiming';
import { bodeMarginsSl } from '../bodeMargins';
import { bodeRunsSl } from '../bodeRuns';
import { isFamily } from '../sweepView';
import { measuredTrace } from '../measuredRun';
import { sendPlanOf } from './exportJobs';
import type { CurveFitModel, ResolvedTrace } from '../types';
import { findDirectionalExtremum, findNextThresholdCrossing } from '../extrema';
import type { Steps } from '../scene/steps';
import { eyeFoldSl, eyeMaskFor, eyeOpeningFor } from './eyeFold';
import { counted, reportProgress, scaledProgress, type Sl } from './sliced';
import { TIMING_CHUNK } from '../axisTiming';
import type { AnalysisKey } from './protocol';
import { delaySl, measurementsSl } from './slicedMeasure';
import { edgesSl } from '../edges';
import { alignEdgeSl, sameTimeAxis } from '../alignEdge';
import { alignXcorrSl } from '../xcorr';
import { spectrogramSl } from '../spectrogram';
import { harmonicsSl } from '../harmonics';
import { envelopeSl, sweepTableSl } from '../sweep';
import { shownRecord } from '../shownRecord';
import { familyExtremes, measuredBeside, runAtPoint, shownY } from './measuredRuns';
import { rememberEnvelope } from '../sweepCache';
import { scientificFitSl, statsSl } from './slicedStats';

export { COPY_CHUNK };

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
    if (e < n) {
      reportProgress(e / n);
      yield;
    }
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
    if (e < n) {
      reportProgress(e / n);
      yield;
    }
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

/**
 * O3: a job's progress in parts by passes over the samples: the float64 copies it still has to make (`copiesToMake`, one
 * pass each) come first, then its computation (`passes`). `at(k)` is the share after `k` passes; `copy(g)` runs the next
 * copy (none to make: no share) and `rest(g)` the computation, each reporting into its part.
 */
function parts(copies: number, passes: number): { copy<T>(g: Sl<T>, makes: number): Sl<T>; rest<T>(g: Sl<T>, from?: number, to?: number): Sl<T> } {
  const all = copies + passes;
  let k = 0;
  return {
    copy(g, makes) {
      const a = k / all;
      k += makes;
      return scaledProgress(g, a, k / all);
    },
    rest(g, from = 0, to = 1) {
      const a = copies / all;
      return scaledProgress(g, a + (1 - a) * from, a + (1 - a) * to);
    },
  };
}

/** O3: passes of the computations over the samples, by their cost on 10M samples (see `parts`). */
const MEASURE_PASSES = 7;
const DELAY_PASSES = 7;
const STATS_ALL = 10;

/** BL765: the kinds that read a family of runs whole or run by run themselves; every other reads the measured run. */
const WHOLE: ReadonlySet<AnalysisKey['kind']> = new Set(['rangeY', 'yFit', 'yFitLog', 'bodeMargins', 'sendPlan', 'sweepEnvelope', 'sweepTable', 'peaks']);

/** The job for `key`. Throws (the job ends in `error`) when the key lacks what its kind needs. */
export function* analysisJob({ key, trace: whole, ref: wholeRef, others }: AnalysisInput): Steps<unknown> {
  const tr = WHOLE.has(key.kind) ? whole : measuredTrace(whole);
  const ref = wholeRef && !WHOLE.has(key.kind) ? measuredBeside(whole, wholeRef) : wholeRef;
  const lo = key.range?.[0] ?? undefined;
  const hi = key.range?.[1] ?? undefined;
  switch (key.kind) {
    case 'measurements': {
      const ct = copiesToMake(tr, 'times');
      const cs = copiesToMake(tr, 'samples');
      const p = parts(ct + cs, MEASURE_PASSES);
      const xt = yield* p.copy(timesOf(tr), ct);
      const ys = yield* p.copy(samplesOf(tr), cs);
      return yield* p.rest(measurementsSl(xt, ys, lo, hi));
    }
    case 'delay': {
      if (!ref) throw new Error('delay needs refTraceId');
      const c = [copiesToMake(ref, 'times'), copiesToMake(ref, 'samples'), copiesToMake(tr, 'times'), copiesToMake(tr, 'samples')];
      const p = parts(c[0] + c[1] + c[2] + c[3], DELAY_PASSES);
      const xr = yield* p.copy(timesOf(ref), c[0]);
      const yr = yield* p.copy(samplesOf(ref), c[1]);
      const xt = yield* p.copy(timesOf(tr), c[2]);
      const yt = yield* p.copy(samplesOf(tr), c[3]);
      return yield* p.rest(delaySl(xr, yr, xt, yt));
    }
    case 'rangeY': {
      const c = tr.kind === 'analog' ? copiesToMake(tr, 'both') : 0;
      return yield* parts(c, 1).rest(rangeYSliced(tr, lo, hi));
    }
    case 'yFit':
    case 'yFitLog': {
      // O1a Fit Y: the pyramid's exact bounds with the transforms (one step), of a family's shown runs (BL769).
      if (tr.kind !== 'analog') return null;
      const b = shownY(tr, lo, hi, key.kind === 'yFitLog');
      return Number.isFinite(b.min) && Number.isFinite(b.max) ? { min: b.min, max: b.max } : null;
    }
    case 'timing': {
      const axis = traceAxis(tr);
      return yield* counted(axisTimingSl(axis), 0, 1, 1, axis.kind === 'uniform' ? 1 : axis.values.length, TIMING_CHUNK);
    }
    case 'bodeMargins': {
      // N6: gain and phase margins of the gain trace (dB, else linear) and the phase trace `ref` (deg, else rad), over
      // the whole sweep (the copies in steps, the two scans in steps of sliceStep()).
      if (!ref) throw new Error('bodeMargins needs refTraceId');
      if (tr.kind !== 'analog' || ref.kind !== 'analog') return null;
      const cg = copiesToMake(tr, 'both');
      const cp = copiesToMake(ref, 'both');
      const pt = parts(cg + cp, 6);
      const g = yield* pt.copy(copiesOf(tr), cg);
      const p = yield* pt.copy(copiesOf(ref), cp);
      const units = { gainDb: tr.config.unit === 'dB', phaseRad: ref.config.unit === 'rad' };
      // BL758: beside a family each shown run is measured on its own.
      const sl = isFamily(tr.sweep) || isFamily(ref.sweep)
        ? bodeRunsSl({ ...g, sweep: tr.sweep }, { ...p, sweep: ref.sweep }, key.params?.sweep?.runs ?? null, units)
        : bodeMarginsSl(g.x, g.y, p.x, p.y, units);
      return yield* pt.rest(counted(sl, 0, 1, 2, Math.max(g.x.length, p.x.length)));
    }
    case 'sendPlan':
      // O1b: what Send to FFT sends over the range (counts and ends only, two binary searches); O1d-2: reduced, or resampled at a rate.
      return tr.kind === 'analog' ? sendPlanOf(tr, key.range, key.params?.send?.reduceTo ?? null, key.params?.send?.rate ?? null, others ?? [], key.params?.send?.run) : null;
    case 'eye': {
      const eye = key.params?.eye;
      if (!eye) throw new Error('eye needs params.eye');
      if (tr.kind !== 'analog') return null;
      // O2e: the fold shared with the frame (eyeFold.ts: made once, a fold already running waited for); O2a: the
      // measured opening (eyeOpening.ts) always; the mask uses it with `mask.place: 'opening'` (O2c turns it on).
      const fold = yield* scaledProgress(eyeFoldSl(tr, eye), 0, 0.85);
      const opening = yield* scaledProgress(eyeOpeningFor(fold, eye), 0.85, 0.92);
      return { metrics: fold.metrics, mask: yield* scaledProgress(eyeMaskFor(fold, eye), 0.92, 1), opening };
    }
    case 'stats': {
      // BL769: `params.sweep` asks for the statistics of every shown run together, the samples the histogram counts.
      const over = key.params?.sweep ? shownRecord(whole) : tr;
      const c = copiesToMake(over, 'both');
      const p = parts(c, STATS_ALL);
      const { x, y } = yield* p.copy(copiesOf(over), c);
      if (!isFamily(whole.sweep) || key.params?.sweep) return yield* p.rest(statsSl(x, y, lo, hi));
      // BL765: the run's statistics, and beside them the lowest, highest and count of every shown run.
      const st = yield* p.rest(statsSl(x, y, lo, hi), 0, 0.7);
      const family = yield* p.rest(familyExtremes(whole, lo, hi), 0.7, 1);
      return st && family ? { ...st, family } : st;
    }
    case 'fit': {
      const reg = key.params?.regression;
      const model: CurveFitModel = reg?.model ?? 'poly';
      const c = copiesToMake(tr, 'both');
      // The copies are a small part of a fit (its model's passes, slicedStats.ts FIT_PASSES).
      const p = parts(c, model === 'poly' ? 8 : model === 'power' ? 5 : 30);
      const { x, y } = yield* p.copy(copiesOf(tr), c);
      return postableFit(yield* p.rest(scientificFitSl(x, y, model, reg?.degree ?? 1, lo, hi)));
    }
    case 'matrixRow': {
      const c = copiesToMake(tr, 'both');
      const p = parts(c, STATS_ALL + MEASURE_PASSES);
      const { x, y } = yield* p.copy(copiesOf(tr), c);
      const cut = STATS_ALL / (STATS_ALL + MEASURE_PASSES);
      const stats = yield* p.rest(statsSl(x, y, lo, hi), 0, cut);
      return { stats, meas: yield* p.rest(measurementsSl(x, y, lo, hi), cut, 1) };
    }
    case 'edge': {
      // The Measurements tab's edge jump: the next crossing right of cursor A of the range's mid level (one step).
      const at = key.params?.at;
      if (!at?.edge) throw new Error('edge needs params.at.edge');
      const mm = yield* parts(tr.kind === 'analog' ? copiesToMake(tr, 'both') : 0, 1).rest(rangeYSliced(tr, lo, hi), 0, 0.98);
      if (!mm) return null;
      const { x, y } = yield* copiesOf(tr);
      return findNextThresholdCrossing(x, y, at.x, 0.5 * (mm.min + mm.max), 'right', at.edge);
    }
    case 'extremum': {
      // A marker's jump to the next peak or pit (one step).
      const at = key.params?.at;
      if (!at?.dir || !at.extremum) throw new Error('extremum needs params.at.dir and extremum');
      if (tr.kind !== 'analog') return null;
      // BL765: on a family the run the marker stands on.
      const { x, y } = yield* scaledProgress(copiesOf(at.y === undefined ? tr : runAtPoint(whole, at.x, at.y)), 0, 0.98);
      return x.length < 3 ? null : findDirectionalExtremum(x, y, at.x, at.extremum, at.dir);
    }
    case 'peaks': {
      if (isFamily(whole.sweep)) {
        // BL765: over the shown runs only (a peak of a hidden run would stand on nothing).
        const f = yield* familyExtremes(whole, lo, hi);
        return f && { minX: f.minX, minVal: f.min, maxX: f.maxX, maxVal: f.max };
      }
      const c = tr.kind === 'analog' ? copiesToMake(tr, 'both') : 0;
      return yield* parts(c, 1).rest(peaksSliced(tr, lo ?? -Infinity, hi ?? Infinity));
    }
    case 'edges': {
      // O2a: the edge and period counter over the key's range (edges.ts), on the trace's own times and samples.
      const ep = key.params?.edges;
      if (!ep) throw new Error('edges needs params.edges');
      if (tr.kind !== 'analog') return null;
      const ct = copiesToMake(tr, 'times');
      const cs = copiesToMake(tr, 'samples');
      const p = parts(ct + cs, 4);
      const xt = yield* p.copy(timesOf(tr), ct);
      const ys = yield* p.copy(samplesOf(tr), cs);
      return yield* p.rest(edgesSl(xt, ys, { threshold: ep.threshold, xMin: lo, xMax: hi, cap: ep.cap }));
    }
    case 'alignEdge':
    case 'alignXcorr': {
      // N4a: the shift that puts this trace on the reference `ref` (alignEdge.ts, xcorr.ts), on both traces' display
      // times (offsets included), so `xOffset` is this trace's X offset after the alignment (its current one + shift).
      if (!ref) throw new Error(`${key.kind} needs refTraceId`);
      if (tr.kind !== 'analog' || ref.kind !== 'analog') return null;
      const edge = key.kind === 'alignEdge';
      const ap = key.params?.align;
      if (edge && !ap) throw new Error('alignEdge needs params.align');
      const c = [copiesToMake(ref, 'times'), copiesToMake(ref, 'samples'), copiesToMake(tr, 'times'), copiesToMake(tr, 'samples')];
      const p = parts(c[0] + c[1] + c[2] + c[3], edge ? 4 : 12);
      const xr = yield* p.copy(timesOf(ref), c[0]);
      const yr = yield* p.copy(samplesOf(ref), c[1]);
      const xt = yield* p.copy(timesOf(tr), c[2]);
      const yt = yield* p.copy(samplesOf(tr), c[3]);
      const res = edge && ap
        ? yield* p.rest(alignEdgeSl({ x: xr, y: yr }, { x: xt, y: yt }, ap, lo, hi))
        : yield* p.rest(alignXcorrSl({ x: xr, y: yr }, { x: xt, y: yt }, { lo, hi, maxLag: key.params?.xcorr?.maxLag ?? null }));
      // N4c: `sameAxis` when both have the same stored time axis. BL237: `oneCapture` only when they are also channels
      // of one dataset: two files of two captures at one scope setting have the same axis too, and nothing a dataset
      // keeps tells them from two files of one capture, so for those the page says what the shift is in either case.
      const sameAxis = sameTimeAxis(wholeRef?.axis, whole.axis);
      return { ...res, xOffset: res.shift === null ? null : (tr.transform?.xOffset ?? 0) + res.shift, sameAxis, oneCapture: sameAxis && ref.config.datasetId === tr.config.datasetId };
    }
    case 'spectrogram':
    case 'harmonics': {
      // N7a: the STFT raster of the range (spectrogram.ts) or the harmonic table of its spectrum (harmonics.ts).
      if (tr.kind !== 'analog') return null;
      const ct = copiesToMake(tr, 'times');
      const cs = copiesToMake(tr, 'samples');
      const p = parts(ct + cs, key.kind === 'spectrogram' ? 6 : 2);
      const xt = yield* p.copy(timesOf(tr), ct);
      const ys = yield* p.copy(samplesOf(tr), cs);
      return key.kind === 'spectrogram'
        ? yield* p.rest(spectrogramSl(xt, ys, lo, hi, key.params?.spectrogram ?? {}))
        : yield* p.rest(harmonicsSl(xt, ys, lo, hi, key.params?.harmonics ?? {}));
    }
    case 'sweepEnvelope':
    case 'sweepTable': {
      // N2a: the runs of a stepped trace (sweep.ts), on the trace's display X and Y.
      if (tr.kind !== 'analog' || !tr.sweep) return null;
      const ct = copiesToMake(tr, 'times');
      const cs = copiesToMake(tr, 'samples');
      const p = parts(ct + cs, key.kind === 'sweepTable' ? MEASURE_PASSES : 3);
      const xt = yield* p.copy(timesOf(tr), ct);
      const ys = yield* p.copy(samplesOf(tr), cs);
      const runs = key.params?.sweep?.runs ?? null;
      if (key.kind === 'sweepTable') return yield* p.rest(sweepTableSl(xt, ys, tr.sweep.runs, runs, lo, hi));
      const env = yield* p.rest(envelopeSl(xt, ys, tr.sweep.runs, runs, lo, hi));
      // N2b: an envelope over the whole record is kept for the scene's band (sweepCache.ts).
      if (!key.range) rememberEnvelope(tr, runs, env);
      return env;
    }
    case 'riseNote': {
      // The rise-time note: the measurements, and the record's ends and middle sample for its place.
      if (tr.kind !== 'analog') return null;
      const c = copiesToMake(tr, 'both');
      const p = parts(c, MEASURE_PASSES);
      const { x, y } = yield* p.copy(copiesOf(tr), c);
      const m = yield* p.rest(measurementsSl(x, y, lo, hi));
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
