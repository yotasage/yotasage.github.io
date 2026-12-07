/**
 * The float64 copies and the times and samples an analysis job reads, made in steps (P3b4; moved out of analysis.ts
 * in O2e so the eye's shared fold, eyeFold.ts, reads the same ones): `copiesOf(tr)` is `tr.x` and `tr.y`, made in steps
 * of `COPY_CHUNK` samples when not cached and kept as the trace's cached copies (traceData.ts `keepMaterialX/Y`);
 * `timesOf` and `samplesOf` are `traceTimes` and `traceSamples` with a copy, where one is needed, made the same way.
 */

import { axisLength, type TimeAxis, type Values } from '../data/timeAxis';
import type { Samples, Times } from '../measurements';
import { cachedMaterialX, cachedMaterialY, keepMaterialX, keepMaterialY, traceSamples, traceTimes } from '../traceData';
import type { ResolvedTrace } from '../types';
import { reportProgress, scaledProgress } from './sliced';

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
    if (e < n) {
      reportProgress(e / n);
      yield;
    }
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
    if (e < n) {
      reportProgress(e / n);
      yield;
    }
  }
  keepMaterialY(values, gain, offset, out);
  return out;
}

/** `tr.x` and `tr.y`, made in steps when not cached yet. */
export function* copiesOf(tr: ResolvedTrace): Generator<void, { x: Float64Array; y: Float64Array }, void> {
  if (!tr.axis || !tr.values || !tr.transform) return { x: tr.x, y: tr.y };
  const t = tr.transform;
  // O3: each copy reports its position; the two are halves of this part's share.
  const x = yield* scaledProgress(materialXSliced(tr.axis, t.xOffset), 0, 0.5);
  const y = yield* scaledProgress(materialYSliced(tr.values, t.gain, t.offset), 0.5, 1);
  return { x, y };
}

/** `traceTimes(tr)` with a sampled axis's shifted copy made in steps (a uniform or unshifted axis needs none). */
export function* timesOf(tr: ResolvedTrace): Generator<void, Times, void> {
  const t = tr.transform;
  if (!tr.axis || !t || tr.axis.kind === 'uniform' || t.xOffset === 0) return traceTimes(tr);
  return yield* materialXSliced(tr.axis, t.xOffset);
}

/** `traceSamples(tr)` with the transformed copy made in steps (the stored values when the transform keeps Y). */
export function* samplesOf(tr: ResolvedTrace): Generator<void, Samples, void> {
  const t = tr.transform;
  if (!tr.values || !t || (t.gain === 1 && t.offset === 0)) return traceSamples(tr);
  return yield* materialYSliced(tr.values, t.gain, t.offset);
}

/**
 * O3: how many float64 copies `copiesOf` (`which` 'both'), `timesOf` ('times') or `samplesOf` ('samples') would still
 * make for `tr` (0–2; a kept copy or a trace read as it is makes none), so a job's progress gives them their share.
 */
export function copiesToMake(tr: ResolvedTrace, which: 'both' | 'times' | 'samples'): number {
  const t = tr.transform;
  if (!tr.axis || !tr.values || !t) return 0;
  let k = 0;
  if (which !== 'samples') {
    const needX = which === 'both' || (tr.axis.kind !== 'uniform' && t.xOffset !== 0);
    if (needX && !cachedMaterialX(tr.axis, t.xOffset)) k++;
  }
  if (which !== 'times') {
    const needY = which === 'both' || !(t.gain === 1 && t.offset === 0);
    if (needY && !cachedMaterialY(tr.values, t.gain, t.offset)) k++;
  }
  return k;
}
