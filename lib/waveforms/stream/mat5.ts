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
 */

import { checkCount, checkValues, storedValueBytes, waveformLimits, type StoragePrecision } from '../limits';
import { type DataRef, eachValues, type Mat5Array, matNotRead, scanMat5, CLASS_NAMES } from '../mat5';
import { sourceField, sourceInfo, type SourceField } from '../sourceInfo';
import { basenameNoExt, type DigitalTrack, makeWaveformId, type ParseOptions, type WaveformChannel } from '../types';
import type { StreamedRead } from './csv';
import { type ByteSource, type StreamControl, Ticker } from './source';
import { axisName } from './tekCommon';

const TIME_NAMES = /^(t|time)$/i;
const X_NAMES = /^x$/i;
const RATE_NAMES = /^(fs|samplerate|sample_rate|samplingrate|sampling_rate|srate)$/i;
const STEP_NAMES = /^(dt|ts|t_s|sampleinterval|sample_interval|deltat|delta_t)$/i;
const START_NAMES = /^(t0|tstart|t_start|starttime|start_time)$/i;
const UNIT_OF = /^(.+?)_?units?$/i;

/** One series of an array: `count` values from `from` (a vector or a column), or row `row` of `rows`. */
interface Series {
  label: string;
  arr: Mat5Array;
  from: number;
  len: number;
  /** Row mode: the matrix's row count and this series' row. */
  rows?: number;
  row?: number;
}

type ArrayOut = Float64Array | Float32Array;

function seriesOf(a: Mat5Array): Series[] | string {
  const big = a.dims.filter((d) => d > 1);
  if (big.length > 2) return `a ${a.dims.join('×')} array`;
  const r = a.dims[0];
  const c = a.numel / r;
  if (r === 1 || c === 1) return [{ label: a.path, arr: a, from: 0, len: a.numel }];
  const out: Series[] = [];
  if (r >= c) for (let k = 0; k < c; k++) out.push({ label: `${a.path}(:,${k + 1})`, arr: a, from: k * r, len: r });
  else for (let k = 0; k < r; k++) out.push({ label: `${a.path}(${k + 1},:)`, arr: a, from: 0, len: c, rows: r, row: k });
  return out;
}

const fmtNum = (v: number) => (Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(15))));

export async function streamMat5(source: ByteSource, filename: string, options: ParseOptions & { precision?: StoragePrecision } = {}, control: StreamControl = {}): Promise<StreamedRead> {
  const ticker = new Ticker(control);
  const f = await scanMat5(source, filename, ticker);
  const runLabel = options.runLabel || basenameNoExt(filename);
  const warnings: string[] = [];
  const lim = waveformLimits();

  /** One value of a scalar array (real part). */
  const scalar = async (ref: DataRef) => {
    let v = NaN;
    await eachValues(source, ref, f.le, 0, 1, ticker, (vals) => (v = vals[0]));
    return v;
  };
  /** A whole series as float64. */
  const readSeries = async (s: Series, ref: DataRef, out: ArrayOut) => {
    if (s.rows === undefined) {
      await eachValues(source, ref, f.le, s.from, s.len, ticker, (v, first, n) => out.set(n === v.length ? v : v.subarray(0, n), first - s.from));
      return;
    }
    const rows = s.rows;
    const row = s.row as number;
    await eachValues(source, ref, f.le, 0, s.arr.numel, ticker, (v, first, n) => {
      for (let j = (row - (first % rows) + rows) % rows; j < n; j += rows) out[((first + j) / rows) | 0] = v[j];
    });
  };

  // Units from text variables, scalars and texts as fields.
  const units = new Map<string, string>();
  const fields: SourceField[] = [];
  if (f.header) fields.push(sourceField('Header', f.header));
  fields.push(sourceField('Saved as', f.compressed ? 'MATLAB 7 (-v7, compressed)' : 'MATLAB 5/6 (-v6, not compressed)'));
  const series: Series[] = [];
  const scalars = new Map<string, number>();
  for (const a of f.arrays) {
    if (a.cls === 4) {
      const text = a.text ?? '';
      fields.push(sourceField(a.path, text));
      const m = UNIT_OF.exec(a.name);
      const u = text.trim();
      if (u && u.length <= 32 && !u.includes(';')) {
        const group = a.parent ? /^(?:(.*)\.)?units?$/i.exec(a.parent) : null;
        if (group) units.set(group[1] ? `${group[1]}.${a.name}` : a.name, u);
        else if (/^units?$/i.test(a.name)) units.set(`${a.parent ?? ''}.*`, u);
        else if (m) units.set(a.parent ? `${a.parent}.${m[1]}` : m[1], u);
      }
      continue;
    }
    if (a.numel === 0) continue;
    if (a.numel === 1) {
      const re = await scalar(a.real as DataRef);
      if (a.complex) {
        const im = await scalar(a.imag as DataRef);
        fields.push(sourceField(a.path, `${fmtNum(re)} ${im < 0 ? '−' : '+'} ${fmtNum(Math.abs(im))}i`));
      } else {
        fields.push(sourceField(a.path, a.logical ? (re ? 'true' : 'false') : fmtNum(re)));
        if (!scalars.has(a.name)) scalars.set(a.name, re);
      }
      continue;
    }
    const s = seriesOf(a);
    if (typeof s === 'string') {
      f.skipped.push({ path: a.path, why: s });
      continue;
    }
    series.push(...s);
  }
  const unitOf = (a: Mat5Array) => units.get(a.path) ?? units.get(`${a.parent ?? ''}.*`) ?? '';

  // X: a time vector, a rising first column, or the sample index (with a rate when one is given).
  let x: Float64Array | null = null;
  let xSeries: Series | null = null;
  let xName = 'Sample';
  let xUnit = '';
  let rateHz: number | undefined;
  const vectorOK = (v: Float64Array, strict: boolean) => {
    if (v.length < 2) return false;
    for (let i = 0; i < v.length; i++) if (!Number.isFinite(v[i])) return false;
    for (let i = 1; i < v.length; i++) if (strict ? !(v[i] > v[i - 1]) : !(v[i] >= v[i - 1])) return false;
    return true;
  };
  const real = (s: Series) => !s.arr.complex && !s.arr.logical && s.rows === undefined;
  const named = [...series.filter((s) => real(s) && s.arr.numel === s.len && TIME_NAMES.test(s.arr.name)), ...series.filter((s) => real(s) && s.arr.numel === s.len && X_NAMES.test(s.arr.name))];
  for (const s of named) {
    const v = new Float64Array(s.len);
    await readSeries(s, s.arr.real as DataRef, v);
    if (vectorOK(v, false)) {
      x = v;
      xSeries = s;
      // Only a unit named for X itself (`t_unit`, `Units.time`): a struct's `unit` field is its channels' unit.
      const u = units.get(s.arr.path) ?? '';
      if (TIME_NAMES.test(s.arr.name)) [xName, xUnit] = u ? axisName(u) : ['Time', 's'];
      else [xName, xUnit] = [s.label, u];
      break;
    }
    if (TIME_NAMES.test(s.arr.name)) warnings.push(`${filename}: ${s.label} is not a rising time vector, so it is read as a channel.`);
  }
  if (!x) {
    for (const s of series) {
      if (!real(s) || s.from !== 0 || s.arr.numel !== 2 * s.len) continue;
      const v = new Float64Array(s.len);
      await readSeries(s, s.arr.real as DataRef, v);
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
    throw matNotRead(filename, why);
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
    const parts: [string, DataRef][] = s.arr.complex ? [[`real(${s.label})`, s.arr.real as DataRef], [`imag(${s.label})`, s.arr.imag as DataRef]] : [[s.label, s.arr.real as DataRef]];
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
      id: options.id || makeWaveformId('ds', `${filename}:mat5:${n}`),
      name: filename,
      runLabel,
      format: 'mat5',
      x,
      xName,
      xUnit,
      ...(rateHz !== undefined ? { sampleRateHz: rateHz } : {}),
      channels,
      warnings,
      sourceInfo: sourceInfo('mat5', fieldsOut, { byteOrder: f.le ? 'little' : 'big', dataFormat: [...classes].join(', ') }),
    },
    skipped: { malformed: 0, empty: 0, first: null },
  };
}
