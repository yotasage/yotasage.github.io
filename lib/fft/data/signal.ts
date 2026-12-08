// The FFT tool's dataset from columns (A3): column statistics, the default time column, signal pair and sample rate,
// and the 1-D signal an analysis runs on. Framework-free; the reading itself is lib/fft/data/open.ts (D12).

import { pairByPolarity } from '../../waveforms/diffPair';
import type { WaveformFormat } from '../../waveforms/types';
import type { ColumnInfo, ParsedDataset, ReadNote, SignalDef, SignalKind } from '../types';
import { timeGridOf } from './timegrid';

/** The most columns a dataset keeps (the rest are left out with a note). */
export const MAX_COLS = 512;

/** Names that make a monotonic column the default time column. */
const TIME_NAME = /^(t|time|sec|seconds|timestamp|x|time_s)$/i;

/** One column for `datasetFromColumns`: its name, unit, values and whether it may be the default time column. */
export interface ColumnSpec {
  name: string;
  unit?: string;
  values: Float64Array;
  /** False for a frequency axis: never the default time column. */
  timeCandidate?: boolean;
  /** True for an axis the reader marked as time (unit s): the default time column when it rises. */
  isTime?: boolean;
}

export function detectDifferentialPair(columns: readonly ColumnInfo[], timeCol: number | null): { colA: number; colB: number } | null {
  const candidates = columns.filter((c) => c.index !== timeCol && c.kind !== 'text');
  if (candidates.length < 2) return null;
  // The rule is shared with the plotter's Send to FFT dialog (lib/waveforms/diffPair.ts, O1e).
  const pair = pairByPolarity(candidates.map((c) => c.name));
  return pair ? { colA: candidates[pair.p].index, colB: candidates[pair.n].index } : null;
}

function columnInfo(index: number, spec: ColumnSpec): ColumnInfo {
  const arr = spec.values;
  const n = arr.length;
  // P2 (B-OPEN-WAV): three tight loops instead of one with every test; the integer and rising tests stop at their
  // first miss (noise is neither past its first samples; a WAV's time column rises to the end).
  let min = Infinity;
  let max = -Infinity;
  let nonFiniteCount = 0;
  for (let i = 0; i < n; i++) {
    const v = arr[i];
    if (v - v !== 0) {
      nonFiniteCount++;
      continue;
    }
    if (v < min) min = v;
    if (v > max) max = v;
  }
  let allInt = nonFiniteCount === 0;
  if (allInt) {
    for (let i = 0; i < n; i++) {
      if (!Number.isInteger(arr[i])) {
        allInt = false;
        break;
      }
    }
  }
  let monotonic = n >= 2 && nonFiniteCount === 0;
  if (monotonic) {
    let prev = arr[0];
    for (let i = 1; i < n; i++) {
      const v = arr[i];
      if (v <= prev) {
        monotonic = false;
        break;
      }
      prev = v;
    }
  }
  const name = spec.name.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 120) || `col_${index}`;
  return {
    index,
    name,
    unit: spec.unit || undefined,
    kind: allInt && nonFiniteCount < arr.length ? 'int' : 'float',
    min: Number.isFinite(min) ? min : 0,
    max: Number.isFinite(max) ? max : 0,
    nonFiniteCount,
    isMonotonic: monotonic,
  };
}

/**
 * A dataset from equal-length columns, with the defaults the page starts from: the time column (a rising column the
 * reader marked as time, else one named like time, else the first when it rises and there are others), a
 * differential pair by name, and fs (`explicitFs`, else from the time column's median step).
 */
export function datasetFromColumns(id: string, name: string, format: WaveformFormat, specs: readonly ColumnSpec[], explicitFs: number | null, readNotes: ReadNote[] = []): ParsedDataset {
  const columns = specs.map((s, i) => columnInfo(i, s));
  let defaultTimeCol: number | null = null;
  if (columns.length >= 2) {
    const ok = (i: number) => columns[i].isMonotonic && specs[i].timeCandidate !== false;
    const marked = columns.findIndex((c, i) => specs[i].isTime && ok(i));
    const named = columns.findIndex((c, i) => TIME_NAME.test(c.name) && ok(i));
    defaultTimeCol = marked >= 0 ? marked : named >= 0 ? named : ok(0) ? 0 : null;
  }
  const pair = detectDifferentialPair(columns, defaultTimeCol);
  let defaultKind: SignalKind = 'single';
  let defaultSigACol = defaultTimeCol === 0 && columns.length > 1 ? 1 : 0;
  let defaultSigBCol: number | null = null;
  if (pair) {
    defaultKind = 'diff';
    defaultSigACol = pair.colA;
    defaultSigBCol = pair.colB;
  }
  let defaultFs = explicitFs;
  if ((defaultFs === null || !(defaultFs > 0)) && defaultTimeCol !== null) {
    const grid = timeGridOf(specs[defaultTimeCol].values);
    defaultFs = grid.fs && Number.isFinite(grid.fs) && grid.fs > 0 ? grid.fs : null;
  }
  // Cells that are not numbers (E23): counted per column; the first is named in a note.
  const bad = columns.find((c) => c.index !== defaultTimeCol && c.nonFiniteCount > 0);
  const notes = [...readNotes];
  if (bad) {
    const arr = specs[bad.index].values;
    let row = 0;
    while (row < arr.length && arr[row] - arr[row] === 0) row++;
    const total = columns.reduce((s, c) => s + c.nonFiniteCount, 0);
    notes.push({ key: 'cells', params: { count: total, row: row + 1, column: bad.name } });
  }
  return {
    id,
    name: name.replace(/[\u0000-\u001F\u007F]/g, '').slice(0, 120) || 'untitled',
    format,
    rows: specs[0]?.values.length ?? 0,
    columns,
    data: specs.map((s) => s.values),
    defaultTimeCol,
    defaultSigACol,
    defaultSigBCol,
    defaultKind,
    defaultFs,
    defaultFullScale: null,
    defaultBits: null,
    defaultBand: null,
    ...(notes.length ? { readNotes: notes } : {}),
  };
}

/** Builds the active 1D waveform (single-ended, differential, or common-mode) plus optional CM monitor. */
export function buildSignalSamples(
  dataset: ParsedDataset,
  def: SignalDef,
): {
  time: Float64Array | null;
  samples: Float64Array;
  cmMonitor: Float64Array | null;
  label: string;
} {
  const colA = dataset.data[def.colA] ?? dataset.data[0];
  const colB = def.colB !== null ? (dataset.data[def.colB] ?? null) : null;
  const time = def.timeCol !== null ? (dataset.data[def.timeCol] ?? null) : null;
  const n = colA.length;
  let cmMonitor: Float64Array | null = null;

  const gain = Number.isFinite(def.gain) ? def.gain : 1;
  const offset = Number.isFinite(def.offset) ? def.offset : 0;
  const nameA = dataset.columns[def.colA]?.name ?? 'A';
  const nameB = def.colB !== null ? (dataset.columns[def.colB]?.name ?? 'B') : null;

  if (def.kind === 'diff' && colB) {
    const samples = new Float64Array(n);
    cmMonitor = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      samples[i] = (colA[i] - colB[i]) * gain + offset;
      cmMonitor[i] = 0.5 * (colA[i] + colB[i]);
    }
    return { time, samples, cmMonitor, label: `${nameA} − ${nameB}` };
  }

  if (def.kind === 'cm' && colB) {
    const samples = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      samples[i] = 0.5 * (colA[i] + colB[i]) * gain + offset;
    }
    return { time, samples, cmMonitor: null, label: `CM(${nameA}, ${nameB})` };
  }

  // P1a (E36): a plain column is the record itself (nothing writes to it).
  if (gain === 1 && offset === 0) return { time, samples: colA, cmMonitor: null, label: nameA };
  const samples = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    samples[i] = colA[i] * gain + offset;
  }
  return { time, samples, cmMonitor: null, label: nameA };
}
