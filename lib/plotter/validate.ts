/**
 * Checks a workspace (`.ysplot.json`, the autosave, a style preset) before any of it reaches the page
 * (docs/plotter/security.md I1 and L2; findings F30 and F45). Everything is read into fresh objects field by field:
 * known fields only, own properties only (never `__proto__`, `constructor` or `prototype`), types and ranges checked,
 * colours through B3a's `parseColour`, ids as `[A-Za-z0-9_-]{1,64}`, enums from the lists below, arrays capped. A
 * missing field gets its default without a note (files from older versions lack newer fields); a present field that
 * is not valid gets its default and is counted in `repairs`. A newer schema or a file that is no workspace is refused
 * with a `WorkspaceError`. The figure, trace and cursor parts are in `validateFigure.ts`.
 */

import type { WaveformFormat } from '../waveforms/types';
import { BYTE_ORDERS, SOURCE_LIMITS, type InstrumentInfo, type SourceField } from '../waveforms/sourceInfo';
import { SWEEP_LIMITS, SWEEP_SOURCES, sweepTiles, type SweepInfo, type SweepRun } from '../waveforms/spiceSweep';
import type { PlotChannel, PlotDataset, PlotSource } from './data/dataset';
import { PRECISION_SETTINGS, getPrecisionSetting } from './data/precision';
import { axisLength, detectTimeAxis, type TimeAxis, type Values } from './data/timeAxis';
import { colourHex, parseColour } from './colour';

export type Obj = Record<string, unknown>;
export type Limits = [number, number];

/** The caps of a workspace (recorded in docs/plotter/notes-B3.md). */
export const WORKSPACE_LIMITS = Object.freeze({
  maxFigures: 64,
  maxDatasets: 256,
  maxChannels: 4096,
  maxTraces: 4096,
  /** Reference lines, regions, markers and annotations, each. */
  maxItems: 1000,
  maxDecoders: 64,
  maxBookmarks: 256,
  maxCursors: 256,
  maxWarnings: 100,
  /** Numbers of all datasets together (x, channel values, digital times): 2^26. */
  maxNumbers: 67_108_864,
  /** Free text (annotations, formulas). */
  maxText: 10_000,
  /** Labels, names, titles, units. */
  maxLabel: 1000,
  maxSubplot: 15,
  maxBusWidth: 4096,
});

export type WorkspaceErrorCode = 'invalid' | 'newer' | 'tooLarge';

/** A workspace that is refused as a whole; the page shows `plotter.ws.refused.<code>`. */
export class WorkspaceError extends Error {
  readonly code: WorkspaceErrorCode;
  readonly params: Record<string, string>;
  constructor(code: WorkspaceErrorCode, params: Record<string, string> = {}) {
    super(
      code === 'newer'
        ? `This workspace was saved by a newer version of the plotter (${params.schema}). Reload the page to get the newest version, then open it again.`
        : code === 'tooLarge'
          ? `This workspace holds more than ${params.limit} numbers, the most a workspace can have here.`
          : 'This file is not a plotter workspace that can be opened.'
    );
    this.name = 'WorkspaceError';
    this.code = code;
    this.params = params;
  }
}

/** What the checks changed: the count, and the first notes (`path: what`) for the console and tests. */
export interface Repairs {
  count: number;
  notes: string[];
}

const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

/** The own property `key` of `o` (never one inherited from `Object.prototype`). */
export function own(o: Obj, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(o, key) ? o[key] : undefined;
}

export function isPlainObject(v: unknown): v is Obj {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/** The keys of an exhaustive record as a typed list: TypeScript rejects a missing or extra member. */
export function members<T extends string>(record: Record<T, 1>): readonly T[] {
  return Object.freeze(Object.keys(record) as T[]);
}

const FORMATS = /* @__PURE__ */ members<WaveformFormat>({ csv: 1, tsv: 1, 'spice-raw': 1, vcd: 1, npy: 1, wav: 1, json: 1, touchstone: 1, preset: 1, 'rs-rtb': 1, 'raw-samples': 1, 'keysight-bin': 1, 'rigol-wfm': 1, mat5: 1, mat73: 1, hdf5: 1, tdms: 1, parquet: 1, 'tek-iq': 1, 'tek-r3f': 1, 'tek-wfm': 1, 'tek-isf': 1, 'lecroy-trc': 1 });
const RADIXES = /* @__PURE__ */ members<'hex' | 'dec' | 'bin'>({ hex: 1, dec: 1, bin: 1 });

/** Reads values with their checks and counts what it had to change. */
export class Checker {
  count = 0;
  notes: string[] = [];
  numbers = 0;

  fix(path: string, what: string): void {
    this.count++;
    if (this.notes.length < 50) this.notes.push(`${path}: ${what}`);
  }

  repairs(): Repairs {
    return { count: this.count, notes: this.notes.slice() };
  }

  /** An object, or `null` (missing silently, anything else with a note). */
  obj(path: string, v: unknown): Obj | null {
    if (v === undefined || v === null) return null;
    if (isPlainObject(v)) return v;
    this.fix(path, 'not an object');
    return null;
  }

  str(path: string, v: unknown, def: string, max: number = WORKSPACE_LIMITS.maxLabel): string {
    if (v === undefined) return def;
    if (typeof v !== 'string') {
      this.fix(path, 'not text');
      return def;
    }
    if (v.length > max) {
      this.fix(path, `longer than ${max}`);
      return v.slice(0, max);
    }
    return v;
  }

  optStr(path: string, v: unknown, max: number = WORKSPACE_LIMITS.maxLabel): string | undefined {
    return v === undefined || v === null ? undefined : this.str(path, v, '', max);
  }

  num(path: string, v: unknown, def: number, min = -Number.MAX_VALUE, max = Number.MAX_VALUE): number {
    if (v === undefined) return def;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) {
      this.fix(path, `not a number in ${min}..${max}`);
      return def;
    }
    return v;
  }

  optNum(path: string, v: unknown, min = -Number.MAX_VALUE, max = Number.MAX_VALUE): number | undefined {
    if (v === undefined || v === null) return undefined;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) {
      this.fix(path, `not a number in ${min}..${max}`);
      return undefined;
    }
    return v;
  }

  int(path: string, v: unknown, def: number, min: number, max: number): number {
    const n = this.num(path, v, def, min, max);
    if (Number.isInteger(n)) return n;
    this.fix(path, 'not a whole number');
    return def;
  }

  optInt(path: string, v: unknown, min: number, max: number): number | undefined {
    const n = this.optNum(path, v, min, max);
    if (n === undefined || Number.isInteger(n)) return n;
    this.fix(path, 'not a whole number');
    return undefined;
  }

  bool(path: string, v: unknown, def: boolean): boolean {
    if (v === undefined) return def;
    if (typeof v !== 'boolean') {
      this.fix(path, 'not true or false');
      return def;
    }
    return v;
  }

  optBool(path: string, v: unknown): boolean | undefined {
    return v === undefined || v === null ? undefined : this.bool(path, v, false);
  }

  pick<T extends string | number>(path: string, v: unknown, list: readonly T[], def: T): T {
    if (v === undefined) return def;
    if ((list as readonly unknown[]).includes(v)) return v as T;
    this.fix(path, 'not one of the allowed values');
    return def;
  }

  optPick<T extends string | number>(path: string, v: unknown, list: readonly T[]): T | undefined {
    if (v === undefined || v === null) return undefined;
    if ((list as readonly unknown[]).includes(v)) return v as T;
    this.fix(path, 'not one of the allowed values');
    return undefined;
  }

  /** A colour as `#rrggbb` or `#rrggbbaa`; `def` when missing or not a colour. */
  colour(path: string, v: unknown, def: string): string {
    if (v === undefined) return def;
    if (!parseColour(v)) {
      this.fix(path, 'not a colour');
      return def;
    }
    return colourHex(v, def);
  }

  optColour(path: string, v: unknown): string | undefined {
    if (v === undefined || v === null || v === '') return undefined;
    if (!parseColour(v)) {
      this.fix(path, 'not a colour');
      return undefined;
    }
    return colourHex(v, '#000000');
  }

  /** A required id; `null` (the item is dropped or gets a new id) when missing or not valid. */
  id(path: string, v: unknown): string | null {
    if (typeof v === 'string' && ID_RE.test(v)) return v;
    if (v !== undefined) this.fix(path, 'not a valid id');
    return null;
  }

  /** A reference to another item's id; `null` when missing or not valid. */
  ref(path: string, v: unknown): string | null {
    if (v === undefined || v === null) return null;
    return this.id(path, v);
  }

  optRef(path: string, v: unknown): string | null | undefined {
    if (v === undefined) return undefined;
    return this.ref(path, v);
  }

  /** Axis limits `[min, max]`, finite with `max > min`; `null` when missing or not valid. */
  lim(path: string, v: unknown): Limits | null {
    if (v === undefined || v === null) return null;
    if (Array.isArray(v) && v.length === 2 && typeof v[0] === 'number' && typeof v[1] === 'number' && Number.isFinite(v[0]) && Number.isFinite(v[1]) && v[1] > v[0]) {
      return [v[0], v[1]];
    }
    this.fix(path, 'not valid limits');
    return null;
  }

  /** Two finite numbers (a display range may run backwards). */
  pair(path: string, v: unknown): Limits | null {
    if (v === undefined || v === null) return null;
    if (Array.isArray(v) && v.length === 2 && typeof v[0] === 'number' && typeof v[1] === 'number' && Number.isFinite(v[0]) && Number.isFinite(v[1])) {
      return [v[0], v[1]];
    }
    this.fix(path, 'not two numbers');
    return null;
  }

  /** Home limits `[min | null, max | null]`. */
  homeLim(path: string, v: unknown): [number | null, number | null] | null {
    if (v === undefined || v === null) return null;
    const ok = (x: unknown) => x === null || (typeof x === 'number' && Number.isFinite(x));
    if (Array.isArray(v) && v.length === 2 && ok(v[0]) && ok(v[1])) return [v[0] as number | null, v[1] as number | null];
    this.fix(path, 'not valid limits');
    return null;
  }

  /** A list read item by item (`null` items dropped), cut at `max`. */
  list<T>(path: string, v: unknown, max: number, each: (item: unknown, path: string, index: number) => T | null): T[] {
    if (v === undefined || v === null) return [];
    if (!Array.isArray(v)) {
      this.fix(path, 'not a list');
      return [];
    }
    if (v.length > max) this.fix(path, `${v.length} items, cut to ${max}`);
    const out: T[] = [];
    const n = Math.min(v.length, max);
    for (let i = 0; i < n; i++) {
      const item = each(v[i], `${path}[${i}]`, i);
      if (item !== null) out.push(item);
    }
    return out;
  }

  /** Keys of a record that are whole numbers 0..maxSubplot, in order. */
  subplotKeys(path: string, o: Obj): number[] {
    const out: number[] = [];
    for (const k of Object.keys(o)) {
      if (FORBIDDEN.has(k) || !/^\d{1,2}$/.test(k) || Number(k) > WORKSPACE_LIMITS.maxSubplot) {
        this.fix(`${path}.${k.slice(0, 40)}`, 'not a lane number');
        continue;
      }
      out.push(Number(k));
    }
    return out;
  }

  /** Per-lane limits `{ 0: [min, max], … }`; `null` when missing or empty. */
  limitMap(path: string, v: unknown): Record<number, Limits> | null {
    const o = this.obj(path, v);
    if (!o) return null;
    let out: Record<number, Limits> | null = null;
    for (const k of this.subplotKeys(path, o)) {
      const lim = this.lim(`${path}.${k}`, o[k]);
      if (lim) (out ??= {})[k] = lim;
    }
    return out;
  }

  /**
   * Numbers of a dataset (`null` in JSON is a saved NaN); counted against the workspace's cap. A Float64Array (the
   * autosave's natively stored samples, P1b) is taken as it is: any double is a valid sample.
   */
  /** `data` for channel values: a Float32Array (a 32-bit dataset stored natively, P2c) is taken as it is too. */
  values(path: string, v: unknown): Values {
    if (v instanceof Float32Array) {
      this.numbers += v.length;
      if (this.numbers > WORKSPACE_LIMITS.maxNumbers) {
        throw new WorkspaceError('tooLarge', { limit: WORKSPACE_LIMITS.maxNumbers.toLocaleString('en-US') });
      }
      return v;
    }
    return this.data(path, v);
  }

  data(path: string, v: unknown): Float64Array {
    if (v === undefined || v === null) return new Float64Array(0);
    if (v instanceof Float64Array) {
      this.numbers += v.length;
      if (this.numbers > WORKSPACE_LIMITS.maxNumbers) {
        throw new WorkspaceError('tooLarge', { limit: WORKSPACE_LIMITS.maxNumbers.toLocaleString('en-US') });
      }
      return v;
    }
    if (!Array.isArray(v)) {
      this.fix(path, 'not a list of numbers');
      return new Float64Array(0);
    }
    this.numbers += v.length;
    if (this.numbers > WORKSPACE_LIMITS.maxNumbers) {
      throw new WorkspaceError('tooLarge', { limit: WORKSPACE_LIMITS.maxNumbers.toLocaleString('en-US') });
    }
    const out = new Float64Array(v.length);
    let bad = 0;
    for (let i = 0; i < v.length; i++) {
      const x = v[i];
      if (typeof x === 'number') out[i] = x;
      else {
        out[i] = NaN;
        if (x !== null) bad++;
      }
    }
    if (bad) this.fix(path, `${bad} values that are not numbers`);
    return out;
  }
}

/** A key of a record read from a file, as a fresh object's key: never one of the prototype names. */
export function safeKey(k: string): boolean {
  return !FORBIDDEN.has(k);
}

// ---------------------------------------------------------------------------------------------- datasets

function checkChannel(c: Checker, p: string, v: unknown): PlotChannel | null {
  const o = c.obj(p, v);
  if (!o) return null;
  const id = c.id(`${p}.id`, own(o, 'id'));
  if (!id) return null;
  const L = WORKSPACE_LIMITS;
  const values = c.values(`${p}.values`, own(o, 'values'));
  const ch: PlotChannel = {
    id,
    name: c.str(`${p}.name`, own(o, 'name'), id, L.maxLabel),
    unit: c.str(`${p}.unit`, own(o, 'unit'), '', L.maxLabel),
    kind: c.pick(`${p}.kind`, own(o, 'kind'), ['analog', 'digital'] as const, 'analog'),
    values,
    precision: values instanceof Float32Array ? 'f32' : 'f64',
  };
  const group = c.optStr(`${p}.group`, own(o, 'group'));
  if (group !== undefined) ch.group = group;
  const d = c.obj(`${p}.digital`, own(o, 'digital'));
  if (d) {
    ch.digital = {
      times: c.data(`${p}.digital.times`, own(d, 'times')),
      values: c.list(`${p}.digital.values`, own(d, 'values'), L.maxNumbers, (s, q) => c.str(q, s, '0', L.maxBusWidth)),
      width: c.int(`${p}.digital.width`, own(d, 'width'), 1, 1, L.maxBusWidth),
      scope: c.str(`${p}.digital.scope`, own(d, 'scope'), '', L.maxLabel),
      radix: c.pick(`${p}.digital.radix`, own(d, 'radix'), RADIXES, 'hex'),
    };
  }
  return ch;
}

/**
 * The time axis of a stored dataset: `time` as `{ t0, dt, n, maxError }` (a uniform axis, autosaved natively since
 * P2c), else the samples of `x` (workspace files and autosaves from before P2c), detected as files are.
 */
function checkTime(c: Checker, p: string, o: Obj): TimeAxis {
  const t = own(o, 'time');
  if (t && typeof t === 'object' && !Array.isArray(t)) {
    const to = t as Obj;
    const n = c.int(`${p}.time.n`, own(to, 'n'), 0, 0, WORKSPACE_LIMITS.maxNumbers);
    const t0 = c.num(`${p}.time.t0`, own(to, 't0'), 0);
    const dt = c.num(`${p}.time.dt`, own(to, 'dt'), 1, Number.MIN_VALUE);
    const maxError = c.num(`${p}.time.maxError`, own(to, 'maxError'), 0, 0);
    return { kind: 'uniform', t0, dt, n, maxError };
  }
  return detectTimeAxis(c.data(`${p}.x`, own(o, 'x')));
}

export function checkDataset(c: Checker, p: string, v: unknown): PlotDataset | null {
  const o = c.obj(p, v);
  if (!o) return null;
  const id = c.id(`${p}.id`, own(o, 'id'));
  if (!id) return null;
  const L = WORKSPACE_LIMITS;
  const name = c.str(`${p}.name`, own(o, 'name'), id, L.maxLabel);
  const time = checkTime(c, p, o);
  const channels = c.list(`${p}.channels`, own(o, 'channels'), L.maxChannels, (ch, q) => checkChannel(c, q, ch));
  // Values are kept as stored: 32-bit arrays of a native autosave stay 32-bit, numbers of a file are 64-bit.
  const precision = channels.some((ch) => ch.kind === 'analog' && ch.precision === 'f32') ? 'f32' : 'f64';
  const ds: PlotDataset = {
    id,
    name,
    runLabel: c.str(`${p}.runLabel`, own(o, 'runLabel'), name, L.maxLabel),
    time,
    xName: c.str(`${p}.xName`, own(o, 'xName'), 'X', L.maxLabel),
    xUnit: c.str(`${p}.xUnit`, own(o, 'xUnit'), '', L.maxLabel),
    channels,
    warnings: c.list(`${p}.warnings`, own(o, 'warnings'), L.maxWarnings, (w, q) => c.str(q, w, '', L.maxLabel)),
    precisionSetting: c.pick(`${p}.precisionSetting`, own(o, 'precisionSetting') ?? getPrecisionSetting(), PRECISION_SETTINGS, 'auto'),
    precision,
    maxError: time.kind === 'uniform' ? time.maxError : 0,
    source: { format: c.pick(`${p}.format`, own(o, 'format'), FORMATS, 'csv') },
  };
  const xLog = c.optBool(`${p}.xLogDefault`, own(o, 'xLogDefault'));
  if (xLog !== undefined) ds.xLogDefault = xLog;
  const origin = c.optNum(`${p}.timeOrigin`, own(o, 'timeOrigin'), -1e11, 1e11);
  if (origin !== undefined) ds.timeOrigin = origin;
  const rate = c.optNum(`${p}.sampleRateHz`, own(o, 'sampleRateHz'), Number.MIN_VALUE);
  if (rate !== undefined) ds.sampleRateHz = rate;
  checkSource(c, `${p}.source`, own(o, 'source'), ds.source);
  const sweep = checkSweep(c, `${p}.sweep`, own(o, 'sweep'), axisLength(time));
  if (sweep) ds.sweep = sweep;
  return ds;
}

/**
 * N2a: a stored sweep record (security.md L2): names and labels cut, counts capped (`SWEEP_LIMITS`), values numbers
 * (NaN for unknown is stored as null), and the runs must tile the dataset's samples in order; else it is dropped with a
 * repair (the dataset opens as one run, as before N2a). Absent (files from before N2a): undefined.
 */
export function checkSweep(c: Checker, p: string, v: unknown, n: number): SweepInfo | undefined {
  if (v === undefined) return undefined;
  const o = c.obj(p, v);
  if (!o) return undefined;
  const S = SWEEP_LIMITS;
  const params = c.list(`${p}.params`, own(o, 'params'), S.maxParams, (x, q) => c.str(q, x, '', S.maxName));
  const runs = c.list(`${p}.runs`, own(o, 'runs'), S.maxRuns, (x, q): SweepRun | null => {
    const r = c.obj(q, x);
    if (!r) return null;
    const vals = own(r, 'values');
    const values = Array.isArray(vals) && vals.length <= S.maxParams ? vals.map((e) => (typeof e === 'number' && Number.isFinite(e) ? e : Number.NaN)) : [];
    return { start: c.int(`${q}.start`, own(r, 'start'), -1, 0, Number.MAX_SAFE_INTEGER), count: c.int(`${q}.count`, own(r, 'count'), 0, 0, Number.MAX_SAFE_INTEGER), label: c.str(`${q}.label`, own(r, 'label'), '', S.maxLabel), values };
  });
  const s: SweepInfo = { params, runs, from: c.pick(`${p}.from`, own(o, 'from'), SWEEP_SOURCES, 'index') };
  if (!sweepTiles(s, n)) {
    c.fix(p, 'runs do not tile the samples: dropped');
    return undefined;
  }
  return s;
}

/**
 * The stored source record (O1c; security.md L2): file name and size, reader, instrument, header fields, byte order
 * and data format, each typed and cut to `SOURCE_LIMITS`, the fields capped in count; unknown keys are dropped and a
 * missing record (autosaves and workspace files from before O1c) leaves the format alone. Written into `into`.
 */
export function checkSource(c: Checker, p: string, v: unknown, into: PlotSource): void {
  const o = c.obj(p, v);
  if (!o) return;
  const S = SOURCE_LIMITS;
  const filename = c.optStr(`${p}.filename`, own(o, 'filename'), WORKSPACE_LIMITS.maxLabel);
  if (filename !== undefined) into.filename = filename;
  const bytes = c.optInt(`${p}.bytes`, own(o, 'bytes'), 0, Number.MAX_SAFE_INTEGER);
  if (bytes !== undefined) into.bytes = bytes;
  const reader = c.optStr(`${p}.reader`, own(o, 'reader'), S.text);
  const fieldsRaw = own(o, 'fields');
  if (reader === undefined && fieldsRaw === undefined) return;
  into.reader = reader ?? '';
  into.fields = c.list(`${p}.fields`, fieldsRaw, S.fields, (f, q) => {
    const fo = c.obj(q, f);
    if (!fo) return null;
    const field: SourceField = { key: c.str(`${q}.key`, own(fo, 'key'), '', S.key), value: c.str(`${q}.value`, own(fo, 'value'), '', S.value) };
    const unit = c.optStr(`${q}.unit`, own(fo, 'unit'), S.unit);
    if (unit) field.unit = unit;
    return field.key ? field : null;
  });
  const io = c.obj(`${p}.instrument`, own(o, 'instrument'));
  if (io) {
    const vendor = c.str(`${p}.instrument.vendor`, own(io, 'vendor'), '', S.text);
    if (vendor) {
      const ins: InstrumentInfo = { vendor };
      for (const k of ['family', 'model', 'serial', 'firmware'] as const) {
        const s = c.optStr(`${p}.instrument.${k}`, own(io, k), S.text);
        if (s) ins[k] = s;
      }
      into.instrument = ins;
    }
  }
  const order = c.optPick(`${p}.byteOrder`, own(o, 'byteOrder'), BYTE_ORDERS);
  if (order !== undefined) into.byteOrder = order;
  const fmt = c.optStr(`${p}.dataFormat`, own(o, 'dataFormat'), S.text);
  if (fmt) into.dataFormat = fmt;
}
