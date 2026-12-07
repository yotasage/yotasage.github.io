/**
 * A trace the plotter sent (O1b, O1d-1; lib/waveforms/fftChannel.ts) as the FFT tool's dataset, and the words of the
 * note that says what was received, from which trace and whether and how it was reduced. The payload is checked
 * (`checkHandoffPayload`) and its samples scanned (`scanHandoffSteps`) first.
 */

import type { ParsedDataset } from '../types';
import type { CheckedHandoff, HandoffRange } from '../../waveforms/fftChannel';
import { secondsPerXUnit } from '../../waveforms/handoff';
import { countText } from '../../plotter/sendFft';

/**
 * The dataset of a received payload: the samples as its one column, with no time column (they are evenly spaced at
 * the payload's rate, which the analysis uses), so 10 M samples hold 80 MB, not 160.
 */
export function datasetFromHandoff(p: CheckedHandoff, scan: { values: Float64Array; min: number; max: number }): ParsedDataset {
  const n = scan.values.length;
  return {
    id: `handoff-${p.sendId ?? p.createdAt}`,
    name: `${p.sourceLabel} (from Plotter)`,
    format: 'csv',
    rows: n,
    columns: [{ index: 0, name: p.sourceLabel, unit: p.unit || 'V', kind: 'float', min: scan.min, max: scan.max, nonFiniteCount: 0, isMonotonic: false }],
    data: [scan.values],
    defaultTimeCol: null,
    defaultSigACol: 0,
    defaultSigBCol: null,
    defaultKind: 'single',
    defaultFs: p.sampleRateHz,
    defaultFullScale: Math.max(Math.abs(scan.min), Math.abs(scan.max)) || 1,
    defaultBits: null,
    defaultBand: null,
    notes: 'Imported directly from Plotter & Waveform Viewer',
  };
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
}

export function handoffNote(p: CheckedHandoff): HandoffNote {
  const info = p.info;
  const xUnit = info?.xUnit ?? 's';
  const fmt = (v: number) => siText(v, xUnit);
  // The rate is in Hz on a time axis (the plotter converts), else in samples per X unit.
  const rate = siText(p.sampleRateHz, secondsPerXUnit(xUnit) !== null ? 'S/s' : xUnit ? `S/${xUnit}` : 'S');
  const n = p.samples.length;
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
  };
}

/** A pause between slices of work on the page (a macrotask, so input and paint run between). */
export function pause(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}
