/**
 * P1a (architecture.md §4, D13): the messages between the FFT page and its analysis worker, and `checkRequest`, the
 * worker's check of every page → worker message (types, sizes, ids; anything else is refused), after the plotter's
 * lib/plotter/worker/checkRequest.ts. Datasets are held once, in the worker, keyed by a number the page chose (received
 * sends by negative ones); jobs (analyses, tone fits) are numbered by the page and run in slices, a newer analysis of
 * the same panel cancelling the running one.
 */

import type { AnalysisResult, ColumnInfo, ParsedDataset, Setup, SignalDef, SpectrumScale, YAxisUnit } from '../types';
import type { AnalysisCount } from '../dsp/progress';
import type { RecordToneFit } from '../dsp/coherentRecord';
import type { SpectrumWire } from '../dsp/spectrum';
import type { CheckedHandoff } from '../../waveforms/fftChannel';
import { sanitizeSetup } from '../state/settings';
import { MAX_ARRAY_BYTES } from '../../waveforms/limits';
import type { ReadFix, ReadProblem } from '../data/open';
import type { CursorData, PeakDirection } from '../cursors';

export const PROTOCOL_LIMITS = {
  /** Columns of a dataset (lib/fft/data/signal.ts MAX_COLS). */
  columns: 512,
  /** Values of all of a dataset's columns together (the byte budget). */
  values: Math.floor(MAX_ARRAY_BYTES / 8),
  /** Names, ids and words. */
  text: 1024,
  /** Pixel columns of a reduced series. */
  pixels: 16384,
} as const;

/** A view of the spectrum for a reduced series or a column's peak: a frequency range on a linear or log axis. */
export interface SeriesView {
  f1: number;
  f2: number;
  log: boolean;
}

/** Page → worker. */
export type Request =
  | { t: 'open'; key: number; ds: ParsedDataset }
  | { t: 'read'; req: number; key: number; id: string; name: string; file: File; companion: File | null; fix: ReadFix }
  | { t: 'cancelRead'; req: number }
  | { t: 'drop'; key: number }
  | { t: 'receive'; hello: boolean; take: string | null }
  | { t: 'analyse'; job: number; panel: string; key: number; signal: SignalDef; setup: Setup }
  | { t: 'fit'; job: number; key: number; signal: SignalDef; setup: Setup }
  | { t: 'cancel'; job: number }
  | { t: 'query'; req: number; panel: string; f: number; unit: YAxisUnit; scale: SpectrumScale; view: SeriesView | null; columns: number }
  | { t: 'bandPower'; req: number; panel: string; f1: number; f2: number }
  /** U3a: what cursors A and B (bins of the panel's spectrum, null when not placed) read, in the plotted unit. */
  | { t: 'cursors'; req: number; panel: string; a: number | null; b: number | null; unit: YAxisUnit; scale: SpectrumScale }
  /** U3a: the peak search: the highest peak in bins first … last, or the next lower or higher one than bin `from`. */
  | { t: 'peak'; req: number; panel: string; dir: PeakDirection; from: number | null; first: number | null; last: number | null };

/** A result as posted: its spectrum is the power (transferred), the noise mask and the scalars (E33). */
export type AnalysisResultWire = Omit<AnalysisResult, 'spectrum'> & { spectrum: SpectrumWire };

export interface QueryData {
  bin: number;
  f: number;
  value: number;
  power: number;
  /** The highest bin in the pixel column that holds f (with a view). */
  peak: { bin: number; f: number; value: number } | null;
}

export interface BandPowerData {
  first: number;
  last: number;
  bins: number;
  /** Σ P[k] (unit², noise-calibrated) and its rms referred to the input (÷ the input gain). */
  power: number;
  rms: number;
}

/** U3a: the peak search's bin and its frequency (null: no peak there). */
export interface PeakData {
  bin: number | null;
  f: number | null;
}

/** What the worker tells the page about a plotter send (O1e, O3c). */
export type HandoffReply =
  | { t: 'handoff'; phase: 'reading'; samples: number; name?: string; bytes?: number }
  | { t: 'handoff'; phase: 'progress'; done: number }
  | { t: 'handoff'; phase: 'done'; key: number; p: CheckedHandoff; meta: ParsedDataset }
  | { t: 'handoff'; phase: 'bad' };

/** Worker → page. */
export type Reply =
  | { t: 'progress'; job: number; done: number; count?: AnalysisCount }
  | { t: 'result'; job: number; result: AnalysisResultWire }
  | { t: 'fitted'; job: number; fit: RecordToneFit }
  | { t: 'cancelled'; job: number }
  | { t: 'error'; job?: number; req?: number; code: 'bad' | 'notHeld' | 'failed'; error: string }
  | ({ t: 'query'; req: number } & QueryData)
  | ({ t: 'bandPower'; req: number } & BandPowerData)
  | ({ t: 'cursors'; req: number } & CursorData)
  | ({ t: 'peak'; req: number } & PeakData)
  | ReadReply
  | HandoffReply;

/**
 * P1b: a file read in the worker (lib/fft/data/open.ts there): the bytes read, then the dataset held under the page's
 * key (with its columns when under 4 MB, so the page keeps its own copy; else its metadata only, D13), or the problem.
 */
export type ReadReply =
  | { t: 'read'; req: number; phase: 'progress'; bytes: number; total: number }
  | { t: 'read'; req: number; phase: 'done'; ds: ParsedDataset; full: boolean }
  | { t: 'read'; req: number; phase: 'failed'; problem: ReadProblem };

const SIGNAL_KINDS = new Set(['single', 'diff', 'cm']);
const SIGNAL_UNITS = new Set(['V', 'A', 'code', 'none']);
const Y_UNITS = new Set(['dBFS', 'dBV', 'dBm', 'asd', 'nsd']);
const COLUMN_KINDS = new Set(['float', 'int', 'text']);
const PANEL = /^[A-Za-z0-9:._-]{1,64}$/;
/** The readers' delimiters a fix may set (lib/waveforms/stream/csv.ts `Delimiter`). */
const DELIMITERS = new Set([',', ';', '\t', 'ws']);
const TAKE = /^[A-Za-z0-9_-]{1,64}$/;

type Obj = Record<string, unknown>;

function plain(v: unknown): v is Obj {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isText = (v: unknown, max: number = PROTOCOL_LIMITS.text): v is string => typeof v === 'string' && v.length <= max;
const intIn = (v: unknown, lo: number, hi: number): v is number => isInt(v) && v >= lo && v <= hi;
/** U3a: a bin of a spectrum (at most a 2^32-point DFT's 2^31 + 1 bins) or null. */
const binOrNull = (v: unknown): v is number | null => v === null || intIn(v, 0, 2 ** 31);
const colOrNull = (v: unknown, cols: number) => v === null || intIn(v, 0, cols - 1);

function column(c: unknown, i: number): ColumnInfo | null {
  if (!plain(c) || c.index !== i || !isText(c.name) || (c.unit !== undefined && !isText(c.unit)) || !COLUMN_KINDS.has(c.kind as string)) return null;
  if (typeof c.min !== 'number' || typeof c.max !== 'number' || !intIn(c.nonFiniteCount, 0, Number.MAX_SAFE_INTEGER) || typeof c.isMonotonic !== 'boolean') return null;
  return { index: i, name: c.name, ...(c.unit !== undefined ? { unit: c.unit as string } : {}), kind: c.kind as ColumnInfo['kind'], min: c.min, max: c.max, nonFiniteCount: c.nonFiniteCount, isMonotonic: c.isMonotonic };
}

/** A dataset as sent: every field checked and copied; its columns Float64Array (or Float32Array) of `rows` values. */
export function checkDataset(d: unknown): ParsedDataset | null {
  if (!plain(d) || !isText(d.id) || !isText(d.name) || !isText(d.format, 32) || !intIn(d.rows, 1, PROTOCOL_LIMITS.values)) return null;
  const rows = d.rows;
  if (!Array.isArray(d.columns) || !Array.isArray(d.data) || d.columns.length < 1 || d.columns.length > PROTOCOL_LIMITS.columns) return null;
  if (d.data.length !== d.columns.length || rows * d.data.length > PROTOCOL_LIMITS.values) return null;
  const columns: ColumnInfo[] = [];
  for (let i = 0; i < d.columns.length; i++) {
    const c = column(d.columns[i], i);
    if (!c) return null;
    columns.push(c);
  }
  const data: Float64Array[] = [];
  for (const a of d.data) {
    if (!(a instanceof Float64Array) && !(a instanceof Float32Array)) return null;
    if (a.length !== rows) return null;
    // Held as received (D13); a 32-bit column is widened where it is read (every reader gives 64-bit today).
    data.push(a instanceof Float64Array ? a : Float64Array.from(a));
  }
  const cols = columns.length;
  if (!colOrNull(d.defaultTimeCol, cols) || !intIn(d.defaultSigACol, 0, cols - 1) || !colOrNull(d.defaultSigBCol, cols) || !SIGNAL_KINDS.has(d.defaultKind as string)) return null;
  const numOrNull = (v: unknown) => v === null || isNum(v);
  if (!numOrNull(d.defaultFs) || !numOrNull(d.defaultFullScale) || !numOrNull(d.defaultBits)) return null;
  const band = d.defaultBand;
  if (band !== null && !(Array.isArray(band) && band.length === 2 && isNum(band[0]) && isNum(band[1]))) return null;
  return {
    id: d.id,
    name: d.name,
    format: d.format as ParsedDataset['format'],
    rows,
    columns,
    data,
    defaultTimeCol: d.defaultTimeCol as number | null,
    defaultSigACol: d.defaultSigACol,
    defaultSigBCol: d.defaultSigBCol as number | null,
    defaultKind: d.defaultKind as ParsedDataset['defaultKind'],
    defaultFs: d.defaultFs as number | null,
    defaultFullScale: d.defaultFullScale as number | null,
    defaultBits: d.defaultBits as number | null,
    defaultBand: band as [number, number] | null,
  };
}

/** A signal definition: its kind, unit and finite gain and offset; columns are checked against the dataset in the core. */
export function checkSignal(s: unknown): SignalDef | null {
  if (!plain(s) || !SIGNAL_KINDS.has(s.kind as string) || !SIGNAL_UNITS.has(s.unit as string)) return null;
  const cols = PROTOCOL_LIMITS.columns;
  if (!colOrNull(s.timeCol, cols) || !intIn(s.colA, 0, cols - 1) || !colOrNull(s.colB, cols) || !isNum(s.gain) || !isNum(s.offset)) return null;
  return { kind: s.kind as SignalDef['kind'], timeCol: s.timeCol as number | null, colA: s.colA, colB: s.colB as number | null, gain: s.gain, offset: s.offset, unit: s.unit as SignalDef['unit'] };
}

function checkView(v: unknown): SeriesView | null {
  if (!plain(v) || !isNum(v.f1) || !isNum(v.f2) || !(v.f2 > v.f1) || typeof v.log !== 'boolean') return null;
  if (v.log && !(v.f1 > 0)) return null;
  return { f1: v.f1, f2: v.f2, log: v.log };
}

/** The checked request, or null: the worker refuses it (and says so when it carries a job or request id). */
export function checkRequest(raw: unknown): Request | null {
  if (!plain(raw) || typeof raw.t !== 'string') return null;
  const m = raw;
  switch (m.t) {
    case 'open': {
      const ds = isInt(m.key) ? checkDataset(m.ds) : null;
      return ds ? { t: 'open', key: m.key as number, ds } : null;
    }
    case 'drop':
      return isInt(m.key) ? { t: 'drop', key: m.key } : null;
    case 'read': {
      const isFile = (f: unknown): f is File => typeof File !== 'undefined' && f instanceof File;
      if (!intIn(m.req, 0, Number.MAX_SAFE_INTEGER) || !isInt(m.key) || !isText(m.id) || !isText(m.name) || !isFile(m.file)) return null;
      if (m.companion !== null && !isFile(m.companion)) return null;
      const f = m.fix;
      if (!plain(f)) return null;
      const fix: ReadFix = {};
      if (f.decimalComma !== undefined) {
        if (typeof f.decimalComma !== 'boolean') return null;
        fix.decimalComma = f.decimalComma;
      }
      if (f.delimiter !== undefined) {
        if (!DELIMITERS.has(f.delimiter as string)) return null;
        fix.delimiter = f.delimiter as ReadFix['delimiter'];
      }
      if (f.badLines !== undefined) {
        if (f.badLines !== 'skip' && f.badLines !== 'error') return null;
        fix.badLines = f.badLines;
      }
      return { t: 'read', req: m.req, key: m.key, id: m.id, name: m.name, file: m.file, companion: m.companion as File | null, fix };
    }
    case 'cancelRead':
      return intIn(m.req, 0, Number.MAX_SAFE_INTEGER) ? { t: 'cancelRead', req: m.req } : null;
    case 'receive':
      if (typeof m.hello !== 'boolean' || !(m.take === null || (typeof m.take === 'string' && TAKE.test(m.take)))) return null;
      return { t: 'receive', hello: m.hello, take: m.take as string | null };
    case 'analyse':
    case 'fit': {
      if (!intIn(m.job, 0, Number.MAX_SAFE_INTEGER) || !isInt(m.key) || !plain(m.setup)) return null;
      const signal = checkSignal(m.signal);
      if (!signal) return null;
      const setup = sanitizeSetup(m.setup);
      if (m.t === 'fit') return { t: 'fit', job: m.job, key: m.key, signal, setup };
      if (typeof m.panel !== 'string' || !PANEL.test(m.panel)) return null;
      return { t: 'analyse', job: m.job, panel: m.panel, key: m.key, signal, setup };
    }
    case 'cancel':
      return intIn(m.job, 0, Number.MAX_SAFE_INTEGER) ? { t: 'cancel', job: m.job } : null;
    case 'query': {
      if (!intIn(m.req, 0, Number.MAX_SAFE_INTEGER) || typeof m.panel !== 'string' || !PANEL.test(m.panel)) return null;
      if (!Y_UNITS.has(m.unit as string) || (m.scale !== 'tone' && m.scale !== 'noise') || !intIn(m.columns, 1, PROTOCOL_LIMITS.pixels)) return null;
      const unit = m.unit as YAxisUnit;
      const scale = m.scale as SpectrumScale;
      const view = m.view === null ? null : checkView(m.view);
      if ((m.view !== null && !view) || !isNum(m.f)) return null;
      return { t: 'query', req: m.req, panel: m.panel, f: m.f, unit, scale, view, columns: m.columns };
    }
    case 'bandPower':
      if (!intIn(m.req, 0, Number.MAX_SAFE_INTEGER) || typeof m.panel !== 'string' || !PANEL.test(m.panel) || !isNum(m.f1) || !isNum(m.f2) || m.f2 < m.f1) return null;
      return { t: 'bandPower', req: m.req, panel: m.panel, f1: m.f1, f2: m.f2 };
    case 'cursors': {
      if (!intIn(m.req, 0, Number.MAX_SAFE_INTEGER) || typeof m.panel !== 'string' || !PANEL.test(m.panel)) return null;
      if (!binOrNull(m.a) || !binOrNull(m.b) || !Y_UNITS.has(m.unit as string) || (m.scale !== 'tone' && m.scale !== 'noise')) return null;
      return { t: 'cursors', req: m.req, panel: m.panel, a: m.a, b: m.b, unit: m.unit as YAxisUnit, scale: m.scale };
    }
    case 'peak': {
      if (!intIn(m.req, 0, Number.MAX_SAFE_INTEGER) || typeof m.panel !== 'string' || !PANEL.test(m.panel)) return null;
      if (m.dir !== 'top' && m.dir !== 'lower' && m.dir !== 'higher') return null;
      if (!binOrNull(m.from) || (m.dir !== 'top' && m.from === null) || !binOrNull(m.first) || !binOrNull(m.last)) return null;
      if (m.first !== null && m.last !== null && m.first > m.last) return null;
      return { t: 'peak', req: m.req, panel: m.panel, dir: m.dir, from: m.from, first: m.first, last: m.last };
    }
    default:
      return null;
  }
}

/** The job or request id of a refused message, when it has a usable one (so the page's promise ends). */
export function refusedIds(raw: unknown): { job?: number; req?: number } {
  if (!plain(raw)) return {};
  return {
    ...(intIn(raw.job, 0, Number.MAX_SAFE_INTEGER) ? { job: raw.job } : {}),
    ...(intIn(raw.req, 0, Number.MAX_SAFE_INTEGER) ? { req: raw.req } : {}),
  };
}
