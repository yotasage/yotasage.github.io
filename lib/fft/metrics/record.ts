// The record stage of an analysis (architecture.md §8): the time grid and resampling, the slice [start, start + n),
// the clean copy with its statistics and clipping count, and the decimated time plot.

import { FFT_N } from '../../dsp/limits';
import { resampleSignal } from '../data/timegrid';
import type { ResampleReport, Setup, SignalStats, TimeGrid } from '../types';
import { drain } from '../dsp/progress';
import { enterPhase, type AnalysisPhaseName, type PlannedPhase } from './analysisPlan';
import type { StageCache } from './stageCache';

/** The longest single FFT (DFT, CZT); Welch averages segments over longer records (O1d-1). */
export const MAX_FFT_N = FFT_N.max;

export interface RecordInput {
  time: Float64Array | null;
  samples: Float64Array;
  cmMonitor: Float64Array | null;
  /** A3 (D14): the record was resampled already (`uniformDataset`, cached per dataset and rate): its report. */
  resampled?: ResampleReport;
}

export interface PreparedRecord {
  fs: number;
  start: number;
  n: number;
  /** The record with non-finite samples replaced by 0. */
  clean: Float64Array;
  samplesFull: Float64Array;
  timeFull: Float64Array | null;
  cmFull: Float64Array | null;
  resample: ResampleReport | null;
  timeGrid: TimeGrid;
  stats: SignalStats;
  /** Half the full scale, null without one. */
  fsHalf: number | null;
}

type Plan = Map<AnalysisPhaseName, PlannedPhase> | null;

/** Samples per slice of the record's passes (P1a, E34: a few ms each). */
export const RECORD_SLICE = 1 << 18;

/**
 * The record's statistics and clipped samples (C3, C12), in slices (P1a). One pass counts the non-finite samples and
 * sums the statistics; the record is copied (non-finite samples as 0) only when there are any (E36), and a second
 * pass counts the clipped samples, which needs the mean and the extremes.
 */
/**
 * One slice of the first pass: `acc` holds [sum, sum of squares, min, max, non-finite count] and goes on from where
 * the last slice left it (the same sums in the same order as one loop). P2: the loops are plain functions, which V8
 * optimises fully, where the same loop in the generator ran four times slower (B-OPEN-WAV).
 */
function statsSlice(record: Float64Array, lo: number, hi: number, acc: Float64Array): void {
  let sum = acc[0];
  let sumSq = acc[1];
  let min = acc[2];
  let max = acc[3];
  let nonFiniteCount = acc[4];
  for (let i = lo; i < hi; i++) {
    const v = record[i];
    if (v - v !== 0) {
      nonFiniteCount++;
      continue;
    }
    sum += v;
    sumSq += v * v;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  acc[0] = sum;
  acc[1] = sumSq;
  acc[2] = min;
  acc[3] = max;
  acc[4] = nonFiniteCount;
}

/** The clipped samples of one slice at the full-scale rail (|x − mean| ≥ rail). */
function railSlice(clean: Float64Array, lo: number, hi: number, mean: number, rail: number): number {
  let c = 0;
  for (let i = lo; i < hi; i++) if (Math.abs(clean[i] - mean) >= rail) c++;
  return c;
}

/**
 * The samples of one slice stuck with the one before at the record's max or min (within `eps`). A sample well inside
 * (min + 2ε, max − 2ε) is at neither, so most skip the four exact tests (P2).
 */
function stuckSlice(clean: Float64Array, lo: number, hi: number, min: number, max: number, eps: number): number {
  const inLo = min + 2 * eps;
  const inHi = max - 2 * eps;
  let c = 0;
  for (let i = Math.max(1, lo); i < hi; i++) {
    const v = clean[i];
    if (v > inLo && v < inHi) continue;
    const prev = clean[i - 1];
    const bothMax = Math.abs(v - max) <= eps && Math.abs(prev - max) <= eps;
    const bothMin = Math.abs(v - min) <= eps && Math.abs(prev - min) <= eps;
    if (bothMax || bothMin) c++;
  }
  return c;
}

function* cleanAndStatsSteps(record: Float64Array, fullScale: number | null): Generator<void, { clean: Float64Array; stats: SignalStats; fsHalf: number | null }> {
  const n = record.length;
  const acc = new Float64Array([0, 0, Infinity, -Infinity, 0]);
  for (let lo = 0; lo < n; lo += RECORD_SLICE) {
    statsSlice(record, lo, Math.min(n, lo + RECORD_SLICE), acc);
    yield;
  }
  const [sum, sumSq] = acc;
  let min = acc[2];
  let max = acc[3];
  const nonFiniteCount = acc[4];
  let clean = record;
  if (nonFiniteCount > 0) {
    clean = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const v = record[i];
      if (v - v === 0) clean[i] = v;
    }
    yield;
  }
  const validCount = Math.max(1, n - nonFiniteCount);
  const mean = sum / validCount;
  const rms = Math.sqrt(sumSq / validCount);
  const acRms = Math.sqrt(Math.max(0, sumSq / validCount - mean * mean));
  if (!Number.isFinite(min)) min = 0;
  if (!Number.isFinite(max)) max = 0;
  const peakToPeak = max - min;
  // Clipping: at the full-scale rail when it is known, else consecutive samples stuck at the record's extremes.
  const railEps = Math.max(1e-12, peakToPeak * 1e-6);
  let clippedCount = 0;
  const fsHalf = fullScale && fullScale > 0 ? fullScale / 2 : null;
  for (let lo = 0; lo < n; lo += RECORD_SLICE) {
    const hi = Math.min(n, lo + RECORD_SLICE);
    if (fsHalf !== null) clippedCount += railSlice(clean, lo, hi, mean, fsHalf * (1 - 1e-4));
    else if (peakToPeak > 0) clippedCount += stuckSlice(clean, lo, hi, min, max, railEps);
    yield;
  }
  const stats: SignalStats = {
    count: n,
    mean,
    rms,
    acRms,
    min,
    max,
    peakToPeak,
    crestFactorDb: acRms > 0 ? 20 * Math.log10(Math.max(Math.abs(max - mean), Math.abs(min - mean)) / acRms) : 0,
    clippedCount,
    clippedPercent: (100 * clippedCount) / n,
    nonFiniteCount,
    parsevalRelError: 0,
  };
  return { clean, stats, fsHalf };
}

/** The rate a non-uniform record is resampled to: the typed one, else the median step's. */
export function resampleTarget(setup: Setup, timeGrid: TimeGrid, fallback: number): number {
  return setup.resampleFs && setup.resampleFs > 0 ? setup.resampleFs : (timeGrid.fs ?? fallback);
}

/** Time grid, resampling of an uneven grid, the slice and its statistics (P1a: sliced, the statistics kept in `cache`). */
export function* prepareRecordSteps(input: RecordInput, setup: Setup, timeGrid: TimeGrid, plan: Plan, cache: StageCache | null = null): Generator<void, PreparedRecord> {
  enterPhase(plan, 'resample');
  let samplesFull = input.samples;
  let timeFull = input.time;
  let cmFull = input.cmMonitor;
  let fs = setup.fs > 0 ? setup.fs : (timeGrid.fs ?? 1);
  let resample: ResampleReport | null = null;
  if (input.resampled) {
    resample = input.resampled;
    fs = resample.targetFs;
  } else if (timeGrid.kind === 'nonuniform' && input.time) {
    const targetFs = resampleTarget(setup, timeGrid, fs);
    const res = resampleSignal(input.time, input.samples, setup.resampleMethod, targetFs, undefined, timeGrid.dtMedian);
    timeFull = res.tUniform;
    samplesFull = res.yUniform;
    resample = res.report;
    fs = targetFs;
    if (input.cmMonitor) cmFull = resampleSignal(input.time, input.cmMonitor, setup.resampleMethod, targetFs, undefined, timeGrid.dtMedian).yUniform;
  }
  // One FFT (DFT, CZT) is at most MAX_FFT_N points; Welch averages segments over any record length (O1d-1).
  const { start, n } = sliceOf(samplesFull.length, setup);
  enterPhase(plan, 'stats');
  // P1a (E48): the statistics of the same slice and full scale are kept with the record.
  const key = statsKey(start, n, setup, resample);
  type Stats = { clean: Float64Array; stats: SignalStats; fsHalf: number | null };
  let got = cache?.get<Stats>(key);
  if (!got) {
    const slice = samplesFull.subarray(start, start + n);
    got = yield* cleanAndStatsSteps(slice, setup.fullScale);
    cache?.set(key, got, got.clean === slice ? 64 : got.clean.byteLength);
  }
  const { clean, stats, fsHalf } = got;
  return { fs, start, n, clean, samplesFull, timeFull, cmFull, resample, timeGrid, stats, fsHalf };
}

/** The cache key of a slice's statistics (P1a). */
export function statsKey(start: number, n: number, setup: Setup, resample: ResampleReport | null): string {
  return `stats|${start}|${n}|${setup.fullScale}|${resample ? `${resample.targetFs}|${setup.resampleMethod}` : ''}`;
}

/** The cache key of the time plot's envelope (P1a): the record, and fs when the times are i / fs. */
export function plotKey(hasTime: boolean, fs: number): string {
  return `plot|${hasTime ? '' : fs}`;
}

/** The slice [start, start + n) a setup takes of a record of `total` samples (as `prepareRecordSteps`). */
export function sliceOf(total: number, setup: Setup): { start: number; n: number } {
  const start = Math.max(0, Math.min(Math.max(0, total - 2), Math.floor(setup.start)));
  const nCap = setup.estimator === 'welch' ? total : MAX_FFT_N;
  return { start, n: Math.max(4, Math.min(total - start, nCap, Math.floor(setup.n))) };
}

/** `prepareRecordSteps` at once. */
export function prepareRecord(input: RecordInput, setup: Setup, timeGrid: TimeGrid, plan: Plan): PreparedRecord {
  return drain(prepareRecordSteps(input, setup, timeGrid, plan));
}

/** The phases' input: the record length the analysis will use (before the record is made). */
export function plannedLength(rows: number, setup: Setup): number {
  return Math.max(4, Math.min(rows - Math.max(0, Math.floor(setup.start)), setup.estimator === 'welch' ? rows : MAX_FFT_N, Math.floor(setup.n)));
}

export interface TimePlotData {
  t: Float64Array;
  y: Float64Array;
  cm: Float64Array | null;
  activeStartT: number;
  activeEndT: number;
  fullCount: number;
}

/** Decimates a time-domain signal to at most ~1800 points (min-max envelope per bucket) for the time plot. */
export function buildTimePlotData(
  fullTIn: Float64Array | null,
  fs: number,
  fullY: Float64Array,
  fullCm: Float64Array | null,
  startIdx: number,
  n: number,
): TimePlotData {
  return drain(buildTimePlotSteps(fullTIn, fs, fullY, fullCm, startIdx, n, null));
}

/**
 * `buildTimePlotData` in slices (P1a): the envelope depends only on the record (and fs without a time column), so it
 * is kept in `cache` and a new setting on the same record does not scan it again; the active span is set per call.
 */
export function* buildTimePlotSteps(
  fullTIn: Float64Array | null,
  fs: number,
  fullY: Float64Array,
  fullCm: Float64Array | null,
  startIdx: number,
  n: number,
  cache: StageCache | null,
): Generator<void, TimePlotData> {
  const len = fullY.length;
  // Without a time column the times are i / fs (O1d-1: no array of 10 M times).
  const at = fullTIn ? (i: number) => fullTIn[i] : (i: number) => i / fs;
  const activeStartT = len > 0 ? at(Math.min(len - 1, Math.max(0, startIdx))) : 0;
  const activeEndT = len > 0 ? at(Math.min(len - 1, Math.max(0, startIdx + n - 1))) : 0;
  const key = plotKey(!!fullTIn, fs);
  type Env = { t: Float64Array; y: Float64Array; cm: Float64Array | null };
  let env = cache?.get<Env>(key);
  if (!env) {
    env = yield* envelopeSteps(fullTIn, fs, fullY, fullCm, at);
    cache?.set(key, env, env.y === fullY ? 64 : 3 * env.y.byteLength);
  }
  return { t: env.t, y: env.y, cm: env.cm, activeStartT, activeEndT, fullCount: len };
}

function* envelopeSteps(
  fullTIn: Float64Array | null,
  fs: number,
  fullY: Float64Array,
  fullCm: Float64Array | null,
  at: (i: number) => number,
): Generator<void, { t: Float64Array; y: Float64Array; cm: Float64Array | null }> {
  const len = fullY.length;
  const maxPts = 1800;
  if (len <= maxPts) {
    let t = fullTIn;
    if (!t) {
      t = new Float64Array(len);
      for (let i = 0; i < len; i++) t[i] = i / fs;
    }
    return { t, y: fullY, cm: fullCm };
  }
  const buckets = Math.floor(maxPts / 2);
  const outT = new Float64Array(buckets * 2);
  const outY = new Float64Array(buckets * 2);
  const outCm = fullCm ? new Float64Array(buckets * 2) : null;
  let scanned = 0;
  for (let b = 0; b < buckets; b++) {
    const lo = Math.floor((b * len) / buckets);
    const hi = Math.max(lo + 1, Math.floor(((b + 1) * len) / buckets));
    let minIdx = lo;
    let maxIdx = lo;
    let minV = fullY[lo];
    let maxV = minV;
    for (let i = lo + 1; i < hi; i++) {
      const v = fullY[i];
      if (v < minV) {
        minV = v;
        minIdx = i;
      }
      if (v > maxV) {
        maxV = v;
        maxIdx = i;
      }
    }
    const first = Math.min(minIdx, maxIdx);
    const second = Math.max(minIdx, maxIdx);
    outT[2 * b] = at(first);
    outY[2 * b] = fullY[first];
    outT[2 * b + 1] = at(second);
    outY[2 * b + 1] = fullY[second];
    if (outCm && fullCm) {
      outCm[2 * b] = fullCm[first];
      outCm[2 * b + 1] = fullCm[second];
    }
    scanned += hi - lo;
    if (scanned >= RECORD_SLICE) {
      scanned = 0;
      yield;
    }
  }
  return { t: outT, y: outY, cm: outCm };
}
