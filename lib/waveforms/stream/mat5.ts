/**
 * MATLAB level 5 `.mat` files as a dataset (N1b-6; the elements are read by ../mat5.ts). How variables become
 * channels (docs/plotter/notes-N1b.md, N1b-6):
 *
 * - Series: a numeric or logical vector is one series named after its path (`v`, `s.ch1`, `c{2}`); a matrix of R rows
 *   and C columns gives its columns (`M(:,k)`) when R ≥ C, else its rows (`M(k,:)`), since samples run along the
 *   longer side; arrays with more than two non-singleton dimensions are not read. Complex series give two channels,
 *   `real(z)` and `imag(z)`: they keep the values exactly and the plotter's formulas make magnitude and phase from them.
 *   Logical series become digital channels.
 * - X: a real vector named `t` or `time` (any case, also a struct's field), else `x`, finite and never decreasing;
 *   else the first column of a two-column matrix (`[t y]`) when that column rises strictly; else the sample index,
 *   in seconds when a scalar `fs`/`Fs`/`sampleRate` (or `dt`/`Ts`, with `t0` as the start if there is one) gives the
 *   rate. Channels are the series as long as X; without a time vector, the length with the most samples in all
 *   (length × series) wins. Series of other lengths are left out with a warning naming them.
 * - Units: a text variable `<name>_unit(s)` or `<name>Unit(s)` gives the unit of `<name>`; a struct's `unit`/`units`
 *   text field the unit of its other fields; a struct `Units` of texts the unit of each field of the same name beside
 *   it (`s.Units.v` for `s.v`); `t_unit` the unit of X.
 * - Scalars and texts go into the dataset info dialog's fields (with the header text and what was not read).
 *
 * N1c-1: `mapMatParts` applies these rules to the parts of any reader (MATLAB v7.3 and HDF5 in ./hdf5.ts, with units,
 * time-axis scalars and dimension scales from HDF5 attributes added; docs/plotter/notes-N1c.md).
 */

import { FORMAT_NAMES } from '../detect';
import { checkCount, checkValues, storedValueBytes, waveformLimits, type StoragePrecision } from '../limits';
import { type DataRef, eachValues, type Mat5Array, type Mat5Skipped, matNotRead, scanMat5, CLASS_NAMES } from '../mat5';
import { sourceField, sourceInfo, type SourceField } from '../sourceInfo';
import { basenameNoExt, type DigitalTrack, makeWaveformId, type ParseOptions, type WaveformChannel, type WaveformFormat } from '../types';
import type { StreamedRead } from './csv';
import { type ByteSource, type StreamControl, Ticker } from './source';
import { axisName } from './tekCommon';

const TIME_NAMES = /^(t|time)$/i;
const X_NAMES = /^x$/i;
const RATE_NAMES = /^(fs|samplerate|sample_rate|samplingrate|sampling_rate|srate)$/i;
// N1c-1: also the names scope and DAQ files give their attributes (NI `wf_increment`/`wf_start_offset`, the SCPI
// `XINCrement`/`XORigin` of Keysight and Tektronix exports, LeCroy's `HORIZ_INTERVAL`/`HORIZ_OFFSET`).
const STEP_NAMES = /^(dt|ts|t_s|sampleinterval|sample_interval|deltat|delta_t|wf_increment|x_?increment|horiz_interval)$/i;
const START_NAMES = /^(t0|tstart|t_start|starttime|start_time|wf_start_offset|x_?origin|horiz_offset)$/i;
const UNIT_OF = /^(.+?)_?units?$/i;

/** One series of an array: `count` values from `from` (a vector or a column), or row `row` of `rows`. */
export interface Series<R = DataRef> {
  label: string;
  arr: Mat5Array<R>;
  from: number;
  len: number;
  /** Row mode: the matrix's row count and this series' row. */
  rows?: number;
  row?: number;
}

export type ArrayOut = Float64Array | Float32Array;

/** How a series is named: MATLAB's `M(:,k)` / `M(k,:)` (1-based), or NumPy's `M[:, k]` / `M[k, :]` for HDF5. */
export type SeriesStyle = 'matlab' | 'numpy';

/**
 * The series of an array (`dims` column-major, as MATLAB gives them; an HDF5 dataset's shape reversed). Samples run
 * along the longer side; more than two non-singleton dimensions are not read (the reason is returned).
 */
export function seriesOf<R>(a: Mat5Array<R>, style: SeriesStyle = 'matlab'): Series<R>[] | string {
  const big = a.dims.filter((d) => d > 1);
  if (big.length > 2) return `a ${(style === 'numpy' ? [...a.dims].reverse() : a.dims).join('×')} array`;
  const r = a.dims[0];
  const c = a.numel / r;
  if (r === 1 || c === 1) return [{ label: a.path, arr: a, from: 0, len: a.numel }];
  const out: Series<R>[] = [];
  // For NumPy's C order the reversed dims make MATLAB's column k NumPy's row k and MATLAB's row k NumPy's column k.
  const col = (k: number) => (style === 'numpy' ? `${a.path}[${k}, :]` : `${a.path}(:,${k + 1})`);
  const row = (k: number) => (style === 'numpy' ? `${a.path}[:, ${k}]` : `${a.path}(${k + 1},:)`);
  if (r >= c) for (let k = 0; k < c; k++) out.push({ label: col(k), arr: a, from: k * r, len: r });
  else for (let k = 0; k < r; k++) out.push({ label: row(k), arr: a, from: 0, len: c, rows: r, row: k });
  return out;
}

/** Reads the values of a file's parts (MATLAB v5 from the elements, HDF5 through h5wasm). */
export interface MatValues<R> {
  /** The first value of a part (its real part, or the member `ref` names). */
  scalar(ref: R): Promise<number>;
  /** A whole series into `out[0…s.len)`. */
  series(s: Series<R>, ref: R, out: ArrayOut): Promise<void>;
}

/** A file's parts and what the mapper needs besides (N1c-1: shared by MATLAB v5, v7.3 and HDF5). */
export interface MatParts<R> {
  format: WaveformFormat;
  /** `sourceInfo`'s reader name. */
  reader: string;
  /** The format's name for messages (`FORMAT_NAMES`). */
  formatName: string;
  arrays: Mat5Array<R>[];
  skipped: Mat5Skipped[];
  /** The header's fields, shown first in the info dialog. */
  fields: SourceField[];
  /** The separator between a part's parent and its name (`.` for MATLAB, `/` for HDF5). */
  sep: string;
  style: SeriesStyle;
  byteOrder: 'little' | 'big';
  values: MatValues<R>;
  /** Units known from elsewhere (HDF5 attributes), by part path; `<group>.*` for every part of a group. */
  units?: Map<string, string>;
  /** Named scalars known from elsewhere (HDF5 attributes), after the file's scalar variables. */
  scalars?: [string, number][];
  /** Paths of parts tried first as X (HDF5 dimension scales). */
  xFirst?: string[];
}

const fmtNum = (v: number) => (Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(15))));

export async function streamMat5(source: ByteSource, filename: string, options: ParseOptions & { precision?: StoragePrecision } = {}, control: StreamControl = {}): Promise<StreamedRead> {
  const ticker = new Ticker(control);
  const f = await scanMat5(source, filename, ticker);
  const values: MatValues<DataRef> = {
    async scalar(ref) {
      let v = NaN;
      await eachValues(source, ref, f.le, 0, 1, ticker, (vals) => (v = vals[0]));
      return v;
    },
    async series(s, ref, out) {
      if (s.rows === undefined) {
        await eachValues(source, ref, f.le, s.from, s.len, ticker, (v, first, n) => out.set(n === v.length ? v : v.subarray(0, n), first - s.from));
        return;
      }
      const rows = s.rows;
      const row = s.row as number;
      await eachValues(source, ref, f.le, 0, s.arr.numel, ticker, (v, first, n) => {
        for (let j = (row - (first % rows) + rows) % rows; j < n; j += rows) out[((first + j) / rows) | 0] = v[j];
      });
    },
  };
  const fields: SourceField[] = [];
  if (f.header) fields.push(sourceField('Header', f.header));
  fields.push(sourceField('Saved as', f.compressed ? 'MATLAB 7 (-v7, compressed)' : 'MATLAB 5/6 (-v6, not compressed)'));
  return mapMatParts(
    { format: 'mat5', reader: 'mat5', formatName: FORMAT_NAMES.mat5, arrays: f.arrays, skipped: f.skipped, fields, sep: '.', style: 'matlab', byteOrder: f.le ? 'little' : 'big', values },
    filename,
    options,
    ticker
  );
}

/** Makes a dataset of a file's parts by the rules of this file's comment (MATLAB v5, v7.3 and HDF5 alike). */
export async function mapMatParts<R>(f: MatParts<R>, filename: string, options: ParseOptions & { precision?: StoragePrecision }, ticker: Ticker): Promise<StreamedRead> {
  const runLabel = options.runLabel || basenameNoExt(filename);
  const warnings: string[] = [];
  const lim = waveformLimits();
  const sep = f.sep;
  const join = (parent: string | undefined, name: string) => (parent ? `${parent}${sep}${name}` : name);
  const unitsGroup = new RegExp(`^(?:(.*)${sep === '.' ? '\\.' : sep})?units?$`, 'i');
  const scalar = (ref: R) => f.values.scalar(ref);
  const readSeries = (s: Series<R>, ref: R, out: ArrayOut) => f.values.series(s, ref, out);

  // Units from text variables, scalars and texts as fields.
  const units = new Map<string, string>();
  const fields: SourceField[] = [...f.fields];
  const series: Series<R>[] = [];
  const scalars = new Map<string, number>();
  for (const a of f.arrays) {
    if (a.cls === 4) {
      const text = a.text ?? '';
      fields.push(sourceField(a.path, text));
      const m = UNIT_OF.exec(a.name);
      const u = text.trim();
      if (u && u.length <= 32 && !u.includes(';')) {
        const group = a.parent ? unitsGroup.exec(a.parent) : null;
        if (group) units.set(join(group[1], a.name), u);
        else if (/^units?$/i.test(a.name)) units.set(`${a.parent ?? ''}.*`, u);
        else if (m) units.set(join(a.parent, m[1]), u);
      }
      continue;
    }
    if (a.numel === 0) continue;
    if (a.numel === 1) {
      const re = await scalar(a.real as R);
      if (a.complex) {
        const im = await scalar(a.imag as R);
        fields.push(sourceField(a.path, `${fmtNum(re)} ${im < 0 ? '−' : '+'} ${fmtNum(Math.abs(im))}i`));
      } else {
        fields.push(sourceField(a.path, a.logical ? (re ? 'true' : 'false') : fmtNum(re)));
        if (!scalars.has(a.name)) scalars.set(a.name, re);
      }
      continue;
    }
    const s = seriesOf(a, f.style);
    if (typeof s === 'string') {
      f.skipped.push({ path: a.path, why: s });
      continue;
    }
    series.push(...s);
  }
  for (const [k, u] of f.units ?? []) if (!units.has(k)) units.set(k, u);
  for (const [k, v] of f.scalars ?? []) if (!scalars.has(k)) scalars.set(k, v);
  const unitOf = (a: Mat5Array<R>) => units.get(a.path) ?? units.get(`${a.parent ?? ''}.*`) ?? '';

  // X: a time vector, a rising first column, or the sample index (with a rate when one is given).
  let x: Float64Array | null = null;
  let xSeries: Series<R> | null = null;
  let xName = 'Sample';
  let xUnit = '';
  let rateHz: number | undefined;
  const vectorOK = (v: Float64Array, strict: boolean) => {
    if (v.length < 2) return false;
    for (let i = 0; i < v.length; i++) if (!Number.isFinite(v[i])) return false;
    for (let i = 1; i < v.length; i++) if (strict ? !(v[i] > v[i - 1]) : !(v[i] >= v[i - 1])) return false;
    return true;
  };
  const real = (s: Series<R>) => !s.arr.complex && !s.arr.logical && s.rows === undefined;
  const vector = (s: Series<R>) => real(s) && s.arr.numel === s.len;
  const first = f.xFirst ?? [];
  // A shallower part first (`t` before `s.t`), so the file's order (HDF5 lists names alphabetically) does not decide.
  const depth = (s: Series<R>) => s.arr.path.split(/[./{(]/).length;
  const byDepth = (list: Series<R>[]) => list.sort((a, b) => depth(a) - depth(b));
  const named = [
    ...series.filter((s) => vector(s) && first.includes(s.arr.path)),
    ...byDepth(series.filter((s) => vector(s) && TIME_NAMES.test(s.arr.name))),
    ...byDepth(series.filter((s) => vector(s) && X_NAMES.test(s.arr.name))),
  ];
  for (const s of named) {
    checkCount('rows', s.len, lim.maxRows);
    const v = new Float64Array(s.len);
    await readSeries(s, s.arr.real as R, v);
    if (vectorOK(v, false)) {
      x = v;
      xSeries = s;
      // Only a unit named for X itself (`t_unit`, `Units.time`): a struct's `unit` field is its channels' unit.
      const u = units.get(s.arr.path) ?? '';
      if (TIME_NAMES.test(s.arr.name)) [xName, xUnit] = u ? axisName(u) : ['Time', 's'];
      // A dimension scale keeps its own name unless its unit says time or frequency.
      else if (first.includes(s.arr.path)) [xName, xUnit] = u && axisName(u)[0] !== 'X' ? axisName(u) : [s.label, u];
      else [xName, xUnit] = [s.label, u];
      break;
    }
    if (TIME_NAMES.test(s.arr.name)) warnings.push(`${filename}: ${s.label} is not a rising time vector, so it is read as a channel.`);
  }
  if (!x) {
    for (const s of series) {
      if (!real(s) || s.from !== 0 || s.arr.numel !== 2 * s.len) continue;
      checkCount('rows', s.len, lim.maxRows);
      const v = new Float64Array(s.len);
      await readSeries(s, s.arr.real as R, v);
      if (vectorOK(v, true)) {
        x = v;
        xSeries = s;
        xName = s.label;
        xUnit = unitOf(s.arr);
        break;
      }
    }
  }
  let n: number;
  if (x) n = x.length;
  else {
    const score = new Map<number, number>();
    for (const s of series) score.set(s.len, (score.get(s.len) ?? 0) + s.len);
    n = 0;
    let best = 0;
    for (const [len, sc] of score) if (sc > best || (sc === best && len > n)) [n, best] = [len, sc];
  }

  const kept = series.filter((s) => s !== xSeries && s.len === n);
  const left = series.filter((s) => s !== xSeries && s.len !== n);
  if (left.length) {
    const names = left.slice(0, 6).map((s) => s.label).join(', ');
    warnings.push(`${filename}: ${left.length} series not as long as X (${n} values) ${left.length === 1 ? 'was' : 'were'} left out: ${names}${left.length > 6 ? ', …' : ''}.`);
  }
  if (f.skipped.length) {
    const list = f.skipped.map((s) => `${s.path} (${s.why})`);
    fields.push(sourceField('Not read', list.join('; ')));
    warnings.push(`${filename}: not read: ${list.slice(0, 6).join('; ')}${list.length > 6 ? '; …' : ''}.`);
  }
  if (kept.length === 0) {
    const why = f.skipped.length ? f.skipped.slice(0, 4).map((s) => `${s.why} (${s.path})`).join(', ') : f.arrays.length ? 'only scalars and text' : 'no variables';
    throw matNotRead(filename, why, f.formatName);
  }

  const names: string[] = [];
  for (const s of kept) {
    if (s.arr.complex) names.push(`real(${s.label})`, `imag(${s.label})`);
    else names.push(s.label);
  }
  checkCount('rows', n, lim.maxRows);
  checkCount('channels', names.length, lim.maxChannels);
  checkValues(n, names.length + 1);
  const precision = options.precision ?? 'f64';
  const f32 = storedValueBytes(precision, n) === 4;

  if (!x) {
    const rate = [...scalars].find(([k, v]) => RATE_NAMES.test(k) && v > 0 && Number.isFinite(v));
    const step = [...scalars].find(([k, v]) => STEP_NAMES.test(k) && v > 0 && Number.isFinite(v));
    const start = [...scalars].find(([k, v]) => START_NAMES.test(k) && Number.isFinite(v));
    const dx = rate ? 1 / rate[1] : step ? step[1] : 0;
    x = new Float64Array(n);
    if (dx > 0) {
      const t0 = start ? start[1] : 0;
      for (let i = 0; i < n; i++) x[i] = t0 + i * dx;
      [xName, xUnit] = ['Time', 's'];
      rateHz = rate ? rate[1] : 1 / dx;
    } else for (let i = 0; i < n; i++) x[i] = i;
    await ticker.tick();
  }

  const channels: WaveformChannel[] = [];
  let classes = new Set<string>();
  for (const s of kept) {
    classes.add(s.arr.logical ? 'logical' : CLASS_NAMES[s.arr.cls]);
    const parts: [string, R][] = s.arr.complex ? [[`real(${s.label})`, s.arr.real as R], [`imag(${s.label})`, s.arr.imag as R]] : [[s.label, s.arr.real as R]];
    for (const [name, ref] of parts) {
      const id = makeWaveformId('ch', `${runLabel}:${name}`);
      if (s.arr.logical) {
        const values = new Float64Array(n);
        await readSeries(s, ref, values);
        const times: number[] = [x[0]];
        const vals: string[] = [values[0] ? '1' : '0'];
        for (let i = 1; i < n; i++) if ((values[i] !== 0) !== (values[i - 1] !== 0)) {
          times.push(x[i]);
          vals.push(values[i] ? '1' : '0');
        }
        const digital: DigitalTrack = { times: Float64Array.from(times), values: vals, width: 1, scope: runLabel, radix: 'bin' };
        channels.push({ id, name, unit: 'bit', kind: 'digital', values, digital, group: runLabel });
        continue;
      }
      const values: ArrayOut = f32 ? new Float32Array(n) : new Float64Array(n);
      await readSeries(s, ref, values);
      channels.push({ id, name, unit: unitOf(s.arr), kind: 'analog', values: values as Float64Array, group: runLabel });
    }
  }
  ticker.end();
  if (classes.size > 4) classes = new Set([...classes].slice(0, 4));
  const fieldsOut = fields.slice(0, 64);
  return {
    ds: {
      id: options.id || makeWaveformId('ds', `${filename}:${f.format}:${n}`),
      name: filename,
      runLabel,
      format: f.format,
      x,
      xName,
      xUnit,
      ...(rateHz !== undefined ? { sampleRateHz: rateHz } : {}),
      channels,
      warnings,
      sourceInfo: sourceInfo(f.reader, fieldsOut, { byteOrder: f.byteOrder, dataFormat: [...classes].join(', ') }),
    },
    skipped: { malformed: 0, empty: 0, first: null },
  };
}
