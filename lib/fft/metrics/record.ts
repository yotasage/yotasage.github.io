// The record stage of an analysis (architecture.md §8): the time grid and resampling, the slice [start, start + n),
// the clean copy with its statistics and clipping count, and the decimated time plot.

import { FFT_N } from '../../dsp/limits';
import { resampleSignal } from '../data/timegrid';
import type { ResampleReport, Setup, SignalStats, TimeGrid } from '../types';
import { enterPhase, type AnalysisPhaseName, type PlannedPhase } from './analysisPlan';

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

/** The record's statistics, clean copy and clipped samples (C3, C12). */
function cleanAndStats(record: Float64Array, fullScale: number | null): { clean: Float64Array; stats: SignalStats; fsHalf: number | null } {
  const n = record.length;
  let nonFiniteCount = 0;
  let sum = 0;
  let sumSq = 0;
  let min = Infinity;
  let max = -Infinity;
  const clean = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const v = record[i];
    if (!Number.isFinite(v)) {
      nonFiniteCount++;
      continue;
    }
    clean[i] = v;
    sum += v;
    sumSq += v * v;
    if (v < min) min = v;
    if (v > max) max = v;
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
  for (let i = 0; i < n; i++) {
    const v = clean[i];
    if (fsHalf !== null) {
      if (Math.abs(v - mean) >= fsHalf * (1 - 1e-4)) clippedCount++;
    } else if (peakToPeak > 0 && i > 0) {
      const prev = clean[i - 1];
      const bothMax = Math.abs(v - max) <= railEps && Math.abs(prev - max) <= railEps;
      const bothMin = Math.abs(v - min) <= railEps && Math.abs(prev - min) <= railEps;
      if (bothMax || bothMin) clippedCount++;
    }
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

/** Time grid, resampling of an uneven grid, the slice and its statistics. */
export function prepareRecord(input: RecordInput, setup: Setup, timeGrid: TimeGrid, plan: Plan): PreparedRecord {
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
  const total = samplesFull.length;
  const start = Math.max(0, Math.min(Math.max(0, total - 2), Math.floor(setup.start)));
  // One FFT (DFT, CZT) is at most MAX_FFT_N points; Welch averages segments over any record length (O1d-1).
  const nCap = setup.estimator === 'welch' ? total : MAX_FFT_N;
  const n = Math.max(4, Math.min(total - start, nCap, Math.floor(setup.n)));
  enterPhase(plan, 'stats');
  const { clean, stats, fsHalf } = cleanAndStats(samplesFull.subarray(start, start + n), setup.fullScale);
  return { fs, start, n, clean, samplesFull, timeFull, cmFull, resample, timeGrid, stats, fsHalf };
}

/** The phases' input: the record length the analysis will use (before the record is made). */
export function plannedLength(rows: number, setup: Setup): number {
  return Math.max(4, Math.min(rows - Math.max(0, Math.floor(setup.start)), setup.estimator === 'welch' ? rows : MAX_FFT_N, Math.floor(setup.n)));
}

/** Decimates a time-domain signal to at most ~1800 points (min-max envelope per bucket) for the time plot. */
export function buildTimePlotData(
  fullTIn: Float64Array | null,
  fs: number,
  fullY: Float64Array,
  fullCm: Float64Array | null,
  startIdx: number,
  n: number,
) {
  const len = fullY.length;
  // Without a time column the times are i / fs (O1d-1: no array of 10 M times).
  const at = fullTIn ? (i: number) => fullTIn[i] : (i: number) => i / fs;
  const activeStartT = len > 0 ? at(Math.min(len - 1, Math.max(0, startIdx))) : 0;
  const activeEndT = len > 0 ? at(Math.min(len - 1, Math.max(0, startIdx + n - 1))) : 0;
  const maxPts = 1800;
  if (len <= maxPts) {
    let t = fullTIn;
    if (!t) {
      t = new Float64Array(len);
      for (let i = 0; i < len; i++) t[i] = i / fs;
    }
    return { t, y: fullY, cm: fullCm, activeStartT, activeEndT, fullCount: len };
  }
  const buckets = Math.floor(maxPts / 2);
  const outT = new Float64Array(buckets * 2);
  const outY = new Float64Array(buckets * 2);
  const outCm = fullCm ? new Float64Array(buckets * 2) : null;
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
  }
  return { t: outT, y: outY, cm: outCm, activeStartT, activeEndT, fullCount: len };
}
