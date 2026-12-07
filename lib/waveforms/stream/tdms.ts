/**
 * NI TDMS (`.tdms`, N1c-2) as a dataset: ../tdms.ts reads the segments' metadata, this file picks the channels and the
 * X axis and streams the raw data into the columns (notes-N1c.md "N1c-2"):
 *
 * - One dataset per file; channels are named `channel`, or `group/channel` when the read channels come from more than
 *   one group. A dataset has one X, so the channels that share the most values form it: those of the same length and
 *   step (`wf_increment`), with channels of that length without a step; the others (another rate, a decimated copy)
 *   are named as not read, as MATLAB's and HDF5's series not as long as X are.
 * - X: `wf_start_offset + i·wf_increment` (named by `wf_xname`/`wf_xunit_string`, seconds when they are missing), and
 *   `wf_start_time` is the clock time of X = 0 (`timeOrigin`, O4's clock axis) for a record of at least 0.1 s; else a
 *   time stamp channel (seconds from its first value, which is the clock time), else a rising channel named `t` or
 *   `time`; else the sample number. Units from `unit_string` (DAQmx's words `Volts`, `Amps`, `Deg C` … as symbols).
 * - Values: every integer and float type, booleans as digital, complex as real(…) and imag(…). DAQmx raw data is read
 *   through its scalers (format-changing and digital line) and NI's scaling properties: linear and polynomial chains
 *   are applied as NI's readers apply them; another scale type (thermocouple, RTD, table, strain …) leaves the
 *   channel's values unscaled, with a warning and no unit. Text channels and other time stamp channels are not read.
 * - Every property of the file, the groups and the read channels is a field of the info dialog (`@name`,
 *   `group@name`, `label@name`; a channel's property equal to the first channel's is listed once).
 */

import { checkCount, checkValues, storedValueBytes, type StoragePrecision, waveformLimits } from '../limits';
import { sourceField, sourceInfo, type SourceField } from '../sourceInfo';
import { basenameNoExt, type DigitalTrack, makeWaveformId, type ParseOptions, type WaveformChannel } from '../types';
import {
  channelScaling,
  DAQMX_RAW_TYPE,
  DEC_BYTES,
  type Dec,
  decOf,
  isTime,
  type Part,
  type PropValue,
  type ScaleStep,
  scanTdms,
  type TdmsTime,
  tdmsDamaged,
  tdmsEpoch,
  tdmsNotRead,
  tdmsTimeText,
  TDMS_EPOCH_1970,
  type TObj,
} from '../tdms';
import type { StreamedRead } from './csv';
import { type ByteSource, PIECE_BYTES, type StreamControl, Ticker } from './source';
import { axisName } from './tekCommon';

const CLOCK_MIN_SPAN = 0.1;
const TIME_NAMES = /^(t|time|zeit|tid)$/i;
const UNIT_WORDS: Readonly<Record<string, string>> = { volts: 'V', volt: 'V', amps: 'A', amperes: 'A', ohms: 'Ω', watts: 'W', hertz: 'Hz', seconds: 's', newtons: 'N', pascals: 'Pa', 'deg c': '°C', 'deg f': '°F', kelvins: 'K', kelvin: 'K', 'meters': 'm', 'metres': 'm' };
const TYPE_WORDS: Readonly<Partial<Record<Dec, string>>> = { i8: 'I8', i16: 'I16', i32: 'I32', i64: 'I64', u8: 'U8', u16: 'U16', u32: 'U32', u64: 'U64', f32: 'SGL', f64: 'DBL', bool: 'Boolean', ts: 'Timestamp', c64: 'CSG', c128: 'CDB' };
const HOST_LE = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

/** What a channel becomes. */
interface Cand {
  obj: number;
  o: TObj;
  label: string;
  kind: 'num' | 'digital' | 'complex' | 'ts';
  dt: number | null;
  t0: number;
  start: TdmsTime | null;
  unit: string;
  steps: ScaleStep[];
  /** The DAQmx scaler (or 0 for plain data) whose values the channel holds. */
  role: number;
  type: string;
}

/** A column being filled. */
interface Dest {
  arr: Float64Array | Float32Array;
  pos: number;
  steps: ScaleStep[];
  ts: boolean;
  base: number;
}

const fmtNum = (v: number) => (Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(15))));
const num = (v: PropValue | undefined): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const text = (v: PropValue | undefined): string => (typeof v === 'string' ? v.trim() : '');

function propText(v: PropValue): string {
  if (isTime(v)) return tdmsTimeText(v);
  if (typeof v === 'number') return fmtNum(v);
  return String(v);
}

function unitOf(u: string): string {
  return UNIT_WORDS[u.toLowerCase()] ?? u;
}

/** Reads the file in order, from a buffer of about a chunk, so the many small segments of a log cost few reads. */
class SeqReader {
  private buf: Uint8Array = new Uint8Array(0);
  private bufAt = 0;
  pos = 0;
  constructor(private readonly src: ByteSource, private readonly chunk: () => number, private readonly file: string) {}
  async take(n: number): Promise<Uint8Array> {
    const rel = this.pos - this.bufAt;
    if (rel >= 0 && rel + n <= this.buf.length) {
      this.pos += n;
      return this.buf.subarray(rel, rel + n);
    }
    const got = await this.src.read(this.pos, Math.max(n, this.chunk()));
    if (got.length < n) throw tdmsDamaged(this.file, 'the file ended while it was read');
    this.buf = got;
    this.bufAt = this.pos;
    this.pos += n;
    return got.subarray(0, n);
  }
}

/** `m` rows of `width` bytes: the part's values into `out` as float64 (before scaling). */
function decodePart(b: Uint8Array, m: number, width: number, p: Part, le: boolean, d: Dest, out: Float64Array): void {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const o = p.off;
  if (p.bit >= 0) {
    const at = o + (le ? 0 : DEC_BYTES[p.dec] - 1);
    for (let i = 0, k = at; i < m; i++, k += width) out[i] = (b[k] >> p.bit) & 1;
    return;
  }
  const size = DEC_BYTES[p.dec];
  if (width === size && le && HOST_LE && (b.byteOffset + o) % size === 0 && size > 1) {
    let a: Int16Array | Uint16Array | Int32Array | Uint32Array | Float32Array | Float64Array | null = null;
    if (p.dec === 'f64') a = new Float64Array(b.buffer, b.byteOffset, m);
    else if (p.dec === 'f32') a = new Float32Array(b.buffer, b.byteOffset, m);
    else if (p.dec === 'i16') a = new Int16Array(b.buffer, b.byteOffset, m);
    else if (p.dec === 'u16') a = new Uint16Array(b.buffer, b.byteOffset, m);
    else if (p.dec === 'i32') a = new Int32Array(b.buffer, b.byteOffset, m);
    else if (p.dec === 'u32') a = new Uint32Array(b.buffer, b.byteOffset, m);
    if (a) {
      for (let i = 0; i < m; i++) out[i] = a[i];
      return;
    }
  }
  switch (p.dec) {
    case 'i8':
      for (let i = 0, k = o; i < m; i++, k += width) out[i] = (b[k] << 24) >> 24;
      return;
    case 'u8':
      for (let i = 0, k = o; i < m; i++, k += width) out[i] = b[k];
      return;
    case 'bool':
      for (let i = 0, k = o; i < m; i++, k += width) out[i] = b[k] !== 0 ? 1 : 0;
      return;
    case 'i16':
      for (let i = 0, k = o; i < m; i++, k += width) out[i] = v.getInt16(k, le);
      return;
    case 'u16':
      for (let i = 0, k = o; i < m; i++, k += width) out[i] = v.getUint16(k, le);
      return;
    case 'i32':
      for (let i = 0, k = o; i < m; i++, k += width) out[i] = v.getInt32(k, le);
      return;
    case 'u32':
      for (let i = 0, k = o; i < m; i++, k += width) out[i] = v.getUint32(k, le);
      return;
    case 'i64':
      for (let i = 0, k = o; i < m; i++, k += width) out[i] = v.getInt32(k + (le ? 4 : 0), le) * 4294967296 + v.getUint32(k + (le ? 0 : 4), le);
      return;
    case 'u64':
      for (let i = 0, k = o; i < m; i++, k += width) out[i] = v.getUint32(k + (le ? 4 : 0), le) * 4294967296 + v.getUint32(k + (le ? 0 : 4), le);
      return;
    case 'f32':
      for (let i = 0, k = o; i < m; i++, k += width) out[i] = v.getFloat32(k, le);
      return;
    case 'f64':
      for (let i = 0, k = o; i < m; i++, k += width) out[i] = v.getFloat64(k, le);
      return;
    case 'ts':
      for (let i = 0, k = o; i < m; i++, k += width) {
        const s = le ? v.getInt32(k + 12, true) * 4294967296 + v.getUint32(k + 8, true) : v.getInt32(k, false) * 4294967296 + v.getUint32(k + 4, false);
        const f = (le ? v.getUint32(k + 4, true) * 4294967296 + v.getUint32(k, true) : v.getUint32(k + 8, false) * 4294967296 + v.getUint32(k + 12, false)) / 18446744073709551616;
        if (Number.isNaN(d.base)) d.base = s;
        out[i] = s - d.base + f;
      }
      return;
    default:
      throw new Error(`TDMS: no decoder for ${p.dec}`);
  }
}

/** NI's scaling, step by step as NI's readers compute it (a linear step as `x·slope + intercept`, Horner for polynomials). */
function scale(out: Float64Array, m: number, steps: readonly ScaleStep[]): void {
  for (const s of steps) {
    if (s.kind === 'linear') {
      const { a, b } = s;
      for (let i = 0; i < m; i++) out[i] = out[i] * a + b;
    } else {
      const c = s.c;
      const n = c.length;
      if (n === 0) {
        out.fill(0, 0, m);
        continue;
      }
      for (let i = 0; i < m; i++) {
        const x = out[i];
        let y = c[n - 1];
        for (let k = n - 2; k >= 0; k--) y = c[k] + y * x;
        out[i] = y;
      }
    }
  }
}

function digitalTrack(values: Float64Array, x: Float64Array, scope: string): DigitalTrack {
  const n = values.length;
  const times: number[] = n ? [x[0]] : [];
  const vals: string[] = n ? [values[0] ? '1' : '0'] : [];
  for (let i = 1; i < n; i++) if ((values[i] !== 0) !== (values[i - 1] !== 0)) {
    times.push(x[i]);
    vals.push(values[i] ? '1' : '0');
  }
  return { times: Float64Array.from(times), values: vals, width: 1, scope, radix: 'bin' };
}

export async function streamTdms(source: ByteSource, filename: string, options: ParseOptions & { precision?: StoragePrecision } = {}, control: StreamControl = {}): Promise<StreamedRead> {
  const ticker = new Ticker(control);
  const scan = await scanTdms(source, filename, () => ticker.tick());
  const { objs } = scan;
  const warnings = [...scan.warnings];
  const runLabel = options.runLabel || basenameNoExt(filename);
  const groupObj = new Map<string, TObj>();
  let rootObj: TObj | undefined;
  for (const o of objs) {
    if (o.group === null && o.channel === null) rootObj = o;
    else if (o.channel === null && o.group !== null) groupObj.set(o.group, o);
  }
  const pathLabel = (o: TObj) => (o.group !== null ? `${o.group}/${o.channel}` : (o.channel ?? o.path));

  // The channels, and why the others are not read.
  const notRead: string[] = [];
  const cands: Cand[] = [];
  objs.forEach((o, k) => {
    if (o.channel === null || o.total === 0) return;
    if (o.problem) return void notRead.push(`${pathLabel(o)} (${o.problem})`);
    const dec = o.type === DAQMX_RAW_TYPE ? 'f64' : decOf(o.type);
    if (dec === 'str') return void notRead.push(`${pathLabel(o)} (text)`);
    if (dec === undefined || dec === 'void') return;
    const p = o.props;
    const inc = num(p.get('wf_increment'));
    const st = p.get('wf_start_time');
    const c: Cand = {
      obj: k,
      o,
      label: '',
      kind: dec === 'ts' ? 'ts' : dec === 'bool' ? 'digital' : dec === 'c64' || dec === 'c128' ? 'complex' : 'num',
      dt: inc !== null && inc > 0 ? inc : null,
      t0: num(p.get('wf_start_offset')) ?? 0,
      start: isTime(st) && tdmsEpoch(st) !== null ? st : null,
      unit: unitOf(text(p.get('unit_string'))),
      steps: [],
      role: 0,
      type: o.daqmx ? `DAQmx ${o.type === DAQMX_RAW_TYPE ? 'raw' : TYPE_WORDS[dec]}` : (TYPE_WORDS[dec] ?? dec),
    };
    if (c.kind === 'num' || (o.daqmx && c.kind === 'digital')) {
      const s = channelScaling(o, o.group !== null ? groupObj.get(o.group) : undefined, rootObj);
      if (s && s.unsupported) {
        warnings.push(`${filename}: ${pathLabel(o)} uses ${s.unsupported}, which the plotter does not apply; its values are unscaled.`);
        c.unit = '';
      } else if (s) c.steps = s.steps;
      if (o.daqmx) {
        c.role = s && s.root >= 0 ? s.root : o.sid;
        if (o.type === DAQMX_RAW_TYPE && !(s && s.root >= 0 && !s.unsupported)) {
          if (!s) warnings.push(`${filename}: ${pathLabel(o)} holds DAQmx raw samples without NI's scaling properties; its values are unscaled.`);
          c.unit = '';
        }
      }
      if (o.daqmx && o.digitalLine && c.steps.length === 0) c.kind = 'digital';
    }
    cands.push(c);
  });
  if (cands.length === 0) throw tdmsNotRead(filename, notRead.length ? notRead.slice(0, 4).join(', ') : 'no channel with values');

  // The channels that share the most values form the dataset.
  const key = (c: Cand) => `${c.o.total}|${c.dt ?? ''}`;
  const score = new Map<string, number>();
  for (const c of cands) if (c.kind !== 'ts') score.set(key(c), (score.get(key(c)) ?? 0) + c.o.total * (c.kind === 'complex' ? 2 : 1));
  let best = '';
  let top = -1;
  for (const [k, s] of score) if (s > top) [best, top] = [k, s];
  if (top < 0) best = key(cands[0]);
  const n = Number(best.slice(0, best.indexOf('|')));
  const bestDt = best.endsWith('|') ? null : Number(best.slice(best.indexOf('|') + 1));
  const inX = (c: Cand) => c.o.total === n && (c.dt === bestDt || c.dt === null);
  const chosen = cands.filter(inX);
  for (const c of cands) {
    if (inX(c)) continue;
    notRead.push(`${pathLabel(c.o)} (${c.kind === 'ts' ? 'time stamps' : `${c.o.total} values${c.dt !== null ? ` at a step of ${fmtNum(c.dt)}` : ''}, not as X`})`);
  }

  // X.
  const ref = chosen.find((c) => c.dt !== null) ?? null;
  let xCand: Cand | null = null;
  if (!ref) xCand = chosen.find((c) => c.kind === 'ts') ?? chosen.find((c) => c.kind === 'num' && TIME_NAMES.test(c.o.channel ?? '') && c.steps.length === 0) ?? null;
  const ys = chosen.filter((c) => c !== xCand && !(c.kind === 'ts'));
  for (const c of chosen) if (c.kind === 'ts' && c !== xCand) notRead.push(`${pathLabel(c.o)} (time stamps)`);
  if (ys.length === 0) throw tdmsNotRead(filename, notRead.slice(0, 4).join(', ') || 'no channel with values');
  if (ref) {
    // DAQmx writes each channel's start a few 2^-64 s apart: only a difference of a thousandth of a step counts.
    const late = (c: Cand) => (c.start && ref.start ? c.start.s - ref.start.s + (c.start.f - ref.start.f) : 0) + (c.t0 - ref.t0);
    const off = ys.filter((c) => c.dt !== null && Math.abs(late(c)) > Math.max(1e-12, ref.dt! * 1e-3));
    if (off.length) warnings.push(`${filename}: ${off.length} channel${off.length === 1 ? '' : 's'} (${off.slice(0, 3).map((c) => pathLabel(c.o)).join(', ')}) start${off.length === 1 ? 's' : ''} at another time than ${pathLabel(ref.o)}, whose start X shows.`);
  }

  // Names.
  const groups = new Set(ys.map((c) => c.o.group));
  const used = new Map<string, number>();
  for (const c of [...(xCand ? [xCand] : []), ...ys]) {
    let name = groups.size > 1 ? pathLabel(c.o) : (c.o.channel ?? c.o.path);
    const k = used.get(name) ?? 0;
    used.set(name, k + 1);
    if (k) name = `${name} (${k + 1})`;
    c.label = name;
  }

  // Columns.
  const lim = waveformLimits();
  const names = ys.flatMap((c) => (c.kind === 'complex' ? [`real(${c.label})`, `imag(${c.label})`] : [c.label]));
  checkCount('rows', n, lim.maxRows);
  checkCount('channels', names.length, lim.maxChannels);
  checkValues(n, names.length + 1);
  const f32 = storedValueBytes(options.precision ?? 'f64', n) === 4;
  const dests = new Map<number, Map<number, Dest>>();
  const make = (c: Cand, role: number, wide: boolean): Dest => {
    const d: Dest = { arr: wide || !f32 ? new Float64Array(n) : new Float32Array(n), pos: 0, steps: c.steps, ts: c.kind === 'ts', base: NaN };
    let m = dests.get(c.obj);
    if (!m) dests.set(c.obj, (m = new Map()));
    m.set(role, d);
    return d;
  };
  const xDest = xCand ? make(xCand, xCand.role, true) : null;
  const yDests: Dest[][] = [];
  for (const c of ys) {
    yDests.push(c.kind === 'complex' ? [make(c, 0, false), make(c, 1, false)] : [make(c, c.role, c.kind === 'digital')]);
    await ticker.tick();
  }

  // The raw data, segment by segment.
  const rd = new SeqReader(source, () => ticker.chunk(), filename);
  const scratch = new Float64Array(Math.max(1, PIECE_BYTES));
  const tick = async () => {
    if (!ticker.due()) return;
    control.onProgress?.({ bytes: rd.pos, total: source.size, rows: 0 });
    await ticker.pause();
  };
  let short = 0;
  for (const seg of scan.segments) {
    rd.pos = seg.dataAt;
    const active = seg.blocks.map((b) => b.parts.flatMap((p) => {
      const d = dests.get(p.obj)?.get(p.role);
      return d ? [[p, d] as const] : [];
    }));
    for (let c = 0; c < seg.chunks; c++) {
      for (let bi = 0; bi < seg.blocks.length; bi++) {
        const b = seg.blocks[bi];
        const act = active[bi];
        if (act.length === 0) {
          rd.pos += b.rows * b.width;
          continue;
        }
        const per = Math.max(1, Math.min(scratch.length, Math.floor(PIECE_BYTES / b.width)));
        for (let r = 0; r < b.rows; r += per) {
          const m = Math.min(per, b.rows - r);
          const bytes = await rd.take(m * b.width);
          for (const [p, d] of act) {
            const k = Math.min(m, d.arr.length - d.pos);
            if (k < m) short++;
            if (k <= 0) continue;
            decodePart(bytes, k, b.width, p, seg.le, d, scratch);
            if (d.steps.length) scale(scratch, k, d.steps);
            d.arr.set(k === scratch.length ? scratch : scratch.subarray(0, k), d.pos);
            d.pos += k;
          }
          await tick();
        }
      }
    }
  }
  control.onProgress?.({ bytes: source.size, total: source.size, rows: n });
  if (short) warnings.push(`${filename}: some DAQmx scalers hold more values than their channel; the extra values were left out.`);

  // X and the clock time.
  let x: Float64Array;
  let xName = 'Sample';
  let xUnit = '';
  let origin: number | null = null;
  let rate: number | undefined;
  if (ref) {
    const dt = ref.dt!;
    x = new Float64Array(n);
    for (let i = 0; i < n; i++) x[i] = ref.t0 + i * dt;
    const xu = text(ref.o.props.get('wf_xunit_string')) || 's';
    [xName, xUnit] = axisName(xu);
    const xn = text(ref.o.props.get('wf_xname'));
    if (xName === 'X' && xn) xName = xn;
    if (xUnit === 's') {
      rate = 1 / dt;
      if (ref.start && n * dt >= CLOCK_MIN_SPAN) origin = tdmsEpoch(ref.start);
    }
  } else if (xCand && xDest) {
    const v = xDest.arr as Float64Array;
    if (xCand.kind === 'ts') {
      x = new Float64Array(n);
      const f0 = v[0];
      for (let i = 0; i < n; i++) x[i] = v[i] - f0;
      [xName, xUnit] = ['Time', 's'];
      if (n > 1 && x[n - 1] >= CLOCK_MIN_SPAN) origin = xDest.base - TDMS_EPOCH_1970 + f0;
      else if (n) warnings.push(`${filename}: ${xCand.label} spans less than ${CLOCK_MIN_SPAN} s, so X shows seconds from its first time stamp.`);
    } else {
      let rising = true;
      for (let i = 1; i < n && rising; i++) if (!(v[i] >= v[i - 1])) rising = false;
      if (rising && n > 0 && Number.isFinite(v[0]) && Number.isFinite(v[n - 1])) {
        x = v;
        [xName, xUnit] = axisName(xCand.unit || 's');
        if (xName === 'X') xName = xCand.label;
      } else {
        warnings.push(`${filename}: ${xCand.label} is not a rising time vector, so it is read as a channel.`);
        x = Float64Array.from({ length: n }, (_, i) => i);
        ys.unshift(xCand);
        names.unshift(xCand.label);
        yDests.unshift([xDest]);
      }
    }
  } else x = Float64Array.from({ length: n }, (_, i) => i);
  await ticker.tick();

  const channels: WaveformChannel[] = [];
  ys.forEach((c, i) => {
    const ds = yDests[i];
    const parts: [string, Dest][] = c.kind === 'complex' ? [[`real(${c.label})`, ds[0]], [`imag(${c.label})`, ds[1]]] : [[c.label, ds[0]]];
    for (const [name, d] of parts) {
      const id = makeWaveformId('ch', `${runLabel}:${name}`);
      if (c.kind === 'digital') {
        const values = d.arr as Float64Array;
        channels.push({ id, name, unit: 'bit', kind: 'digital', values, digital: digitalTrack(values, x, runLabel), group: runLabel });
      } else channels.push({ id, name, unit: c.unit, kind: 'analog', values: d.arr as Float64Array, group: runLabel });
    }
  });
  ticker.end();

  // The info dialog's fields.
  const fields: SourceField[] = [
    sourceField('Version', `TDMS ${scan.version === 4713 ? '2.0' : scan.version === 4712 ? '1.0' : scan.version} (${scan.version})`),
    sourceField('Segments', scan.count),
    sourceField('Layout', [...scan.layouts].join(', ') || 'no raw data'),
  ];
  if (origin !== null) fields.push(sourceField('Time origin', new Date(origin * 1000).toISOString()));
  if (notRead.length) fields.push(sourceField('Not read', notRead.join('; ')));
  const listProps = (o: TObj | undefined, prefix: string, skip?: Map<string, PropValue>) => {
    if (!o) return;
    for (const [k, v] of o.props) {
      if (skip && skip !== o.props && skip.has(k) && propText(skip.get(k)!) === propText(v)) continue;
      fields.push(sourceField(`${prefix}@${k}`, propText(v)));
    }
  };
  listProps(rootObj, '');
  for (const g of new Set([...(xCand ? [xCand] : []), ...ys].map((c) => c.o.group))) if (g !== null) listProps(groupObj.get(g), g);
  const first = (xCand ?? ys[0]).o.props;
  for (const c of [...(xCand ? [xCand] : []), ...ys]) listProps(c.o, c.label, first);
  if (notRead.length) warnings.push(`${filename}: not read: ${notRead.slice(0, 6).join('; ')}${notRead.length > 6 ? '; …' : ''}.`);
  const types = [...new Set(chosen.map((c) => c.type))].slice(0, 4).join(', ');
  const orders = [...scan.orders];

  return {
    ds: {
      id: options.id || makeWaveformId('ds', `${filename}:tdms:${n}`),
      name: filename,
      runLabel,
      format: 'tdms',
      x,
      xName,
      xUnit,
      ...(rate !== undefined && Number.isFinite(rate) ? { sampleRateHz: rate } : {}),
      ...(origin !== null ? { timeOrigin: origin } : {}),
      channels,
      warnings,
      sourceInfo: sourceInfo('tdms', fields, { ...(orders.length === 1 ? { byteOrder: orders[0] } : {}), dataFormat: types }),
    },
    skipped: { malformed: 0, empty: 0, first: null },
  };
}
