/**
 * A trace the plotter sent (O1b, lib/waveforms/fftChannel.ts) as the FFT tool's dataset, and the words of the note
 * that says what was received and from which trace. The payload is already checked (`checkHandoffPayload`).
 */

import type { ParsedDataset } from '../types';
import type { CheckedHandoff } from '../../waveforms/fftChannel';
import { countText, secondsPerUnit } from '../../plotter/sendFft';

/** The dataset of a received payload: evenly spaced times from its rate, the samples as the one signal column. */
export function datasetFromHandoff(p: CheckedHandoff): ParsedDataset {
  const n = p.samples.length;
  const timeArr = new Float64Array(n);
  const valArr = p.samples;
  let minV = Infinity;
  let maxV = -Infinity;
  const dt = 1 / p.sampleRateHz;
  for (let i = 0; i < n; i++) {
    timeArr[i] = i * dt;
    const v = valArr[i];
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  return {
    id: `handoff-${p.sendId ?? p.createdAt}`,
    name: `${p.sourceLabel} (from Plotter)`,
    format: 'csv',
    rows: n,
    columns: [
      { index: 0, name: 'Time', unit: 's', kind: 'float', min: 0, max: timeArr[n - 1] ?? 0, nonFiniteCount: 0, isMonotonic: true },
      { index: 1, name: p.sourceLabel, unit: p.unit || 'V', kind: 'float', min: minV, max: maxV, nonFiniteCount: 0, isMonotonic: false },
    ],
    data: [timeArr, valArr],
    defaultTimeCol: 0,
    defaultSigACol: 1,
    defaultSigBCol: null,
    defaultKind: 'single',
    defaultFs: p.sampleRateHz,
    defaultFullScale: Math.max(Math.abs(minV), Math.abs(maxV)) || 1,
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

/** What the note shows: `fft.received` with its parameters, and the resampling note's count when resampled. */
export interface HandoffNote {
  range: 'view' | 'all';
  params: { trace: string; from: string; to: string; samples: string; rate: string };
  resampledFrom: string | null;
}

export function handoffNote(p: CheckedHandoff): HandoffNote {
  const info = p.info;
  const xUnit = info?.xUnit ?? 's';
  const fmt = (v: number) => siText(v, xUnit);
  // The rate is in Hz on a time axis (the plotter converts), else in samples per X unit.
  const rate = siText(p.sampleRateHz, secondsPerUnit(xUnit) !== null ? 'S/s' : xUnit ? `S/${xUnit}` : 'S');
  const n = p.samples.length;
  return {
    range: info?.range ?? 'all',
    params: {
      trace: info?.trace ?? p.sourceLabel,
      from: info ? fmt(info.from) : '0',
      to: info ? fmt(info.to) : fmt((n - 1) / p.sampleRateHz),
      samples: countText(n),
      rate,
    },
    resampledFrom: info && info.inRange > n ? countText(info.inRange) : null,
  };
}

/** This tab's `sessionStorage`, or null where reading it throws. */
export function sessionStore(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}
