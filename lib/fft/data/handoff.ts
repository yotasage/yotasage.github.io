/**
 * A trace the plotter sent (O1b, O1d-1; lib/waveforms/fftChannel.ts) as the FFT tool's dataset, and the words of the
 * note that says what was received, from which trace and whether and how it was reduced. The payload is checked
 * (`checkHandoffPayload`) and its samples scanned (`scanHandoffSteps`) first.
 */

import type { ParsedDataset } from '../types';
import type { CheckedHandoff, ColumnScan, HandoffRange } from '../../waveforms/fftChannel';
import { secondsPerXUnit } from '../../waveforms/handoffBase';
import { countText } from '../../plotter/sendFft';

/**
 * The dataset of a received payload: each column's samples (O1e: several traces, or a differential pair P and N) with
 * no time column (they are evenly spaced at the payload's rate, which the analysis uses), so 10 M samples hold 80 MB,
 * not 160. A pair opens as Diff (P − N, with the common-mode monitor); several traces with the first selected. Named
 * after the trace(s) and the range.
 */
export function datasetFromHandoff(p: CheckedHandoff, scans: readonly ColumnScan[]): ParsedDataset {
  const n = scans[0].values.length;
  const pair = p.pair && scans.length >= 2;
  let full = 0;
  for (const c of scans) full = Math.max(full, Math.abs(c.min), Math.abs(c.max));
  const xUnit = p.info?.xUnit ?? 's';
  const range = p.info ? ` · ${siText(p.info.from, xUnit)} to ${siText(p.info.to, xUnit)}` : '';
  return {
    id: `handoff-${p.sendId ?? p.createdAt}`,
    name: `${p.sourceLabel}${range} (from Plotter)`,
    format: 'csv',
    rows: n,
    columns: scans.map((c, k) => ({ index: k, name: p.names[k] ?? `Column ${k + 1}`, unit: p.unit || 'V', kind: 'float' as const, min: c.min, max: c.max, nonFiniteCount: 0, isMonotonic: false })),
    data: scans.map((c) => c.values),
    defaultTimeCol: null,
    defaultSigACol: 0,
    defaultSigBCol: scans.length >= 2 ? 1 : null,
    defaultKind: pair ? 'diff' : 'single',
    defaultFs: p.sampleRateHz,
    defaultFullScale: (pair ? 2 * full : full) || 1,
    defaultBits: null,
    defaultBand: null,
    notes: 'Imported directly from Plotter & Waveform Viewer',
  };
}

/**
 * Bytes a dataset's columns hold (8 per value): what the kept received datasets are capped by (O1e). By its columns'
 * metadata (P1a: the page may hold none of the samples, D13).
 */
export function datasetBytes(ds: ParsedDataset): number {
  return ds.rows * ds.columns.length * 8;
}

/**
 * The received datasets kept when `add` arrives (O1e): every dataset not received from the plotter stays; received
 * ones (ids `handoff-`, newest first in `list`) are kept while they and `add` fit in `budget` bytes, the oldest dropped
 * first; `replace` drops the newest received one first. Returns the new list (`add` first) and how many were dropped
 * for room (not counting the replaced one).
 */
export function keepReceived(list: readonly ParsedDataset[], add: ParsedDataset, replace: boolean, budget: number): { next: ParsedDataset[]; dropped: number; replaced: string | null } {
  const received = list.filter((d) => d.id.startsWith('handoff-'));
  const replaced = replace && received.length > 0 ? received[0].id : null;
  let room = budget - datasetBytes(add);
  const keep = new Set<string>();
  let dropped = 0;
  for (const d of received) {
    if (d.id === replaced) continue;
    const b = datasetBytes(d);
    if (b <= room) {
      keep.add(d.id);
      room -= b;
    } else dropped++;
  }
  const next = [add, ...list.filter((d) => !d.id.startsWith('handoff-') || keep.has(d.id))];
  return { next, dropped, replaced };
}

const PREFIXES: ReadonlyArray<readonly [number, string]> = [[1e12, 'T'], [1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p'], [1e-15, 'f']];

/** 4 significant digits with an SI prefix and no trailing zeros, as the plotter writes them (1 MS/s, 3.6 ms, 20 ms). */
export function siText(v: number, unit: string): string {
  if (!Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  if (a === 0) return `0 ${unit}`.trim();
  for (const [scale, p] of PREFIXES) if (a >= scale * 0.9999 && a < scale * 1000 * 0.9999) return `${Number((v / scale).toPrecision(4))} ${p}${unit}`;
  return `${Number(v.toPrecision(4))} ${unit}`.trim();
}

/** Which `fft.received.*` sentence says how the samples were reduced. */
export type ReceivedKind = 'none' | 'decimated' | 'resampled' | 'resampledDecimated';

/** What the note shows: `fft.received` with its parameters, the reduction's sentence and the filled gaps. */
export interface HandoffNote {
  range: HandoffRange;
  kind: ReceivedKind;
  params: { trace: string; from: string; to: string; samples: string; rate: string; factor: string; n: string };
  filled: string | null;
  /** O1e: the columns' names (several traces), the pair's P and N, how many were mapped onto the first one's grid. */
  names: string[];
  pair: { p: string; n: string } | null;
  mapped: { n: string; first: string; filtered: boolean } | null;
}

export function handoffNote(p: CheckedHandoff, samples = p.samples.length): HandoffNote {
  const info = p.info;
  const xUnit = info?.xUnit ?? 's';
  const fmt = (v: number) => siText(v, xUnit);
  // The rate is in Hz on a time axis (the plotter converts), else in samples per X unit.
  const rate = siText(p.sampleRateHz, secondsPerXUnit(xUnit) !== null ? 'S/s' : xUnit ? `S/${xUnit}` : 'S');
  // P1a: the samples' count is given when the page holds only the metadata (the worker keeps the samples).
  const n = samples;
  const r = p.reduction;
  const kind: ReceivedKind = r.kind === 'none' ? 'none' : r.kind === 'decimated' ? 'decimated' : r.factor > 1 ? 'resampledDecimated' : 'resampled';
  return {
    range: info?.range ?? 'all',
    kind,
    params: {
      trace: info?.trace ?? p.sourceLabel,
      from: info ? fmt(info.from) : '0',
      to: info ? fmt(info.to) : fmt((n - 1) / p.sampleRateHz),
      samples: countText(n),
      rate,
      factor: r.kind === 'none' ? '1' : String(r.factor),
      n: countText(info?.inRange ?? n),
    },
    filled: p.filled > 0 ? countText(p.filled) : null,
    names: p.names.length > 1 ? p.names : [],
    pair: p.pair && p.names.length >= 2 ? { p: p.names[0], n: p.names[1] } : null,
    mapped: p.mapped > 0 ? { n: String(p.mapped), first: p.names[0], filtered: p.filtered } : null,
  };
}

/** A pause between slices of work on the page (a macrotask, so input and paint run between). */
export function pause(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}
