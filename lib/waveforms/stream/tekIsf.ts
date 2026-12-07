/**
 * Tektronix `.isf` files (N1b-4): the scope's `WFMPre`/`WFMOutpre` preamble as ASCII `NAME value` fields separated by
 * `;` (long names such as `BYT_NR` or short ones such as `BYT_N`, after a `:WFMPRE:`, `:WFMP:` or `:WFMOUTPRE:` path),
 * then `:CURVE #<n><count>` and the samples (the programmer manuals' `WFMOutpre` and `CURVe` commands; RigolWFM's
 * `isf.py` reads the same fields, BSD-3). Samples: `BYT_NR` bytes, `BN_FMT` `RI` signed, `RP` unsigned, `FP` float,
 * `BYT_OR` `MSB` big-endian (the default) or `LSB`; values `YZERO + YMULT·(raw − YOFF)`, time
 * `XZERO + XINCR·(i − PT_OFF)`; `PT_FMT ENV` holds min/max pairs, read as two channels on a step of two `XINCR`.
 * The channel is named from `WFID` ("Ch1, DC coupling, …"). One waveform per file.
 */

import { checkCount, waveformLimits, type StoragePrecision } from '../limits';
import { basenameNoExt, makeWaveformId, type ParseOptions } from '../types';
import { sourceField, sourceInfo, type SourceInfo } from '../sourceInfo';
import { ColumnSink } from './columns';
import type { StreamedRead } from './csv';
import { eachRange } from './keysightBin';
import { type ByteSource, type StreamControl, Ticker } from './source';
import { axisName, fillAxis, ScaledPut, TEK_SAMPLE_BYTES, tekDamaged, tekNotRead, type TekSampleType } from './tekCommon';

/** The preamble is looked for in this many bytes (real ones are a few hundred). */
export const ISF_MAX_HEADER = 4096;

/** Long and short field names to one canonical name each. */
const ALIASES: Readonly<Record<string, string>> = {
  BYT_NR: 'BYT_NR', BYT_N: 'BYT_NR', BIT_NR: 'BIT_NR', BIT_N: 'BIT_NR', ENCDG: 'ENCDG', ENC: 'ENCDG', BN_FMT: 'BN_FMT', BN_F: 'BN_FMT',
  BYT_OR: 'BYT_OR', BYT_O: 'BYT_OR', WFID: 'WFID', WFI: 'WFID', NR_PT: 'NR_PT', NR_P: 'NR_PT', PT_FMT: 'PT_FMT', PT_F: 'PT_FMT',
  XUNIT: 'XUNIT', XUN: 'XUNIT', XINCR: 'XINCR', XIN: 'XINCR', XZERO: 'XZERO', XZE: 'XZERO', PT_OFF: 'PT_OFF', PT_O: 'PT_OFF',
  YUNIT: 'YUNIT', YUN: 'YUNIT', YMULT: 'YMULT', YMU: 'YMULT', YOFF: 'YOFF', YOF: 'YOFF', YZERO: 'YZERO', YZE: 'YZERO',
};

export interface IsfLayout {
  /** Every preamble field in the file's order (names as written, quotes removed). */
  fields: [string, string][];
  dataAt: number;
  blockBytes: number;
  type: TekSampleType;
  le: boolean;
  envelope: boolean;
  /** Samples read (before pairing an envelope). */
  samples: number;
  yzero: number;
  ymult: number;
  yoff: number;
  xzero: number;
  xincr: number;
  ptOff: number;
  xUnit: string;
  yUnit: string;
  wfid: string;
  channel: string;
  header: 'WFMPre' | 'WFMOutpre' | 'fields';
  warnings: string[];
}

/** The position of the first `#` outside double quotes, or −1. */
export function isfBlockStart(b: Uint8Array, limit = b.length): number {
  let quoted = false;
  for (let i = 0; i < limit; i++) {
    if (b[i] === 0x22) quoted = !quoted;
    else if (b[i] === 0x23 && !quoted) return i;
  }
  return -1;
}

/** The preamble's `;`-separated fragments (quotes kept together) as `[name, value]` with any command path removed. */
export function isfFields(header: string): [string, string][] {
  const out: [string, string][] = [];
  let quoted = false;
  let start = 0;
  const frags: string[] = [];
  for (let i = 0; i <= header.length; i++) {
    const c = header[i];
    if (c === '"') quoted = !quoted;
    else if ((c === ';' && !quoted) || i === header.length) {
      frags.push(header.slice(start, i));
      start = i + 1;
    }
  }
  for (const raw of frags) {
    const f = raw.trim().replace(/^:/, '').replace(/^(?:[A-Za-z]+:)+/, '');
    const m = /^([A-Za-z_][A-Za-z0-9_]*)(?:\s+([\s\S]*))?$/.exec(f);
    if (!m) continue;
    let value = (m[2] ?? '').trim();
    if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    out.push([m[1].toUpperCase(), value]);
  }
  return out;
}

const num = (s: string | undefined): number => (s === undefined || s.trim() === '' ? NaN : Number(s.trim()));

/** Reads the preamble and checks the block against the file. */
export async function readIsfLayout(source: ByteSource, file: string): Promise<IsfLayout> {
  const size = source.size;
  const head = await source.read(0, Math.min(size, ISF_MAX_HEADER + 16));
  const hash = isfBlockStart(head, Math.min(head.length, ISF_MAX_HEADER));
  if (hash < 0) throw tekDamaged('tek-isf', file, `its preamble has no #<digits><count> block in the first ${ISF_MAX_HEADER} bytes`, 'int16', 'be');
  let header = '';
  for (let i = 0; i < hash; i++) header += String.fromCharCode(head[i]);
  const fields = isfFields(header);
  const canon = new Map<string, string>();
  for (const [k, v] of fields) {
    const c = ALIASES[k];
    if (c && !canon.has(c)) canon.set(c, v);
  }
  const order = (canon.get('BYT_OR') ?? 'MSB').toUpperCase();
  const le = order === 'LSB';
  const bad = (detail: string) => tekDamaged('tek-isf', file, detail, 'int16', le ? 'le' : 'be');
  const d = head[hash + 1] - 0x30;
  if (!(d >= 1 && d <= 9) || hash + 2 + d > head.length) throw bad('its curve block has no byte count after #');
  let digits = '';
  for (let i = 0; i < d; i++) digits += String.fromCharCode(head[hash + 2 + i]);
  if (!/^\d+$/.test(digits)) throw bad(`its curve block's byte count "${digits}" is not a number`);
  const dataAt = hash + 2 + d;
  const blockBytes = Number(digits);
  if (blockBytes > size - dataAt) throw bad(`its curve block of ${blockBytes} bytes ends past the end of the file (${Math.max(0, size - dataAt)} bytes left)`);
  if (order !== 'MSB' && order !== 'LSB') throw bad(`its byte order "${order.slice(0, 16)}" is not MSB or LSB`);
  const enc = (canon.get('ENCDG') ?? 'BIN').toUpperCase();
  if (!/^BIN/.test(enc)) throw bad(`its encoding "${enc.slice(0, 16)}" is not binary`);
  const bytes = num(canon.get('BYT_NR') ?? '2');
  const fmt = (canon.get('BN_FMT') ?? 'RI').toUpperCase();
  const types: Record<string, Partial<Record<number, TekSampleType>>> = {
    RI: { 1: 'int8', 2: 'int16', 4: 'int32' },
    RP: { 1: 'uint8', 2: 'uint16', 4: 'uint32' },
    FP: { 4: 'float32', 8: 'float64' },
  };
  const type = types[fmt]?.[bytes];
  if (!type) throw tekNotRead('tek-isf', file, `samples of ${canon.get('BYT_NR') ?? '?'} byte(s) in format ${fmt.slice(0, 8)}`, 'int16', le ? 'le' : 'be');
  const ptFmt = (canon.get('PT_FMT') ?? 'Y').toUpperCase();
  if (ptFmt !== 'Y' && ptFmt !== 'ENV') throw tekNotRead('tek-isf', file, `points of format ${ptFmt.slice(0, 8)}`, type, le ? 'le' : 'be');
  const warnings: string[] = [];
  const bpp = TEK_SAMPLE_BYTES[type];
  let samples = Math.floor(blockBytes / bpp);
  if (blockBytes % bpp !== 0) warnings.push(`The curve block of ${file} ends inside a sample; the last ${blockBytes % bpp} byte(s) were left out.`);
  const nrPt = num(canon.get('NR_PT'));
  if (Number.isInteger(nrPt) && nrPt >= 0 && nrPt !== samples) {
    warnings.push(`${file} says ${nrPt} points and its curve block holds ${samples}; ${Math.min(nrPt, samples)} were read.`);
    samples = Math.min(nrPt, samples);
  }
  if (samples < 1) throw bad('its curve block holds no sample');
  const trail = size - dataAt - blockBytes;
  if (trail > 2) warnings.push(`${trail} byte(s) after the curve block of ${file} were left out.`);
  const scale = (k: string, dflt: number) => {
    const v = num(canon.get(k));
    if (Number.isFinite(v)) return v;
    warnings.push(`${file} has no usable ${k}; ${dflt} was used.`);
    return dflt;
  };
  const ymult = scale('YMULT', 1);
  const yoff = scale('YOFF', 0);
  const yzero = scale('YZERO', 0);
  const xzero = num(canon.get('XZERO'));
  const ptOff = num(canon.get('PT_OFF'));
  const wfid = canon.get('WFID') ?? '';
  const first = wfid.split(',')[0].trim();
  const ch = /^ch\s*(\d+)$/i.exec(first);
  const channel = ch ? `CH${ch[1]}` : first && first.length <= 24 ? first : 'CH1';
  const path = /:WFMO(?:UTPRE)?:/i.test(header) ? 'WFMOutpre' : /:WFMP(?:RE)?:/i.test(header) ? 'WFMPre' : 'fields';
  return {
    fields,
    dataAt,
    blockBytes,
    type,
    le,
    envelope: ptFmt === 'ENV',
    samples,
    yzero,
    ymult,
    yoff,
    xzero: Number.isFinite(xzero) ? xzero : 0,
    xincr: num(canon.get('XINCR')),
    ptOff: Number.isFinite(ptOff) ? ptOff : 0,
    xUnit: canon.get('XUNIT') ?? 's',
    yUnit: canon.get('YUNIT') ?? 'V',
    wfid,
    channel,
    header: path,
    warnings,
  };
}

export function isfSourceInfo(l: IsfLayout): SourceInfo {
  return sourceInfo('tekIsf', [sourceField('Preamble', l.header), ...l.fields.map(([k, v]) => sourceField(k, v))], {
    instrument: { vendor: 'Tektronix' },
    byteOrder: l.le ? 'little' : 'big',
    dataFormat: l.type,
  });
}

export async function streamTekIsf(
  source: ByteSource,
  filename: string,
  options: ParseOptions & { precision?: StoragePrecision } = {},
  control: StreamControl = {}
): Promise<StreamedRead> {
  const l = await readIsfLayout(source, filename);
  const warnings = l.warnings.slice();
  const runLabel = options.runLabel || basenameNoExt(filename);
  const lanes = l.envelope ? 2 : 1;
  const n = Math.floor(l.samples / lanes);
  if (n < 1) throw tekDamaged('tek-isf', filename, 'its envelope holds no whole min/max pair', l.type, l.le ? 'le' : 'be');
  const names = l.envelope ? [`${l.channel} min`, `${l.channel} max`] : [l.channel];
  if (l.envelope) warnings.push(`${filename} holds an envelope: the first of each pair is the minimum, the second the maximum.`);
  checkCount('channels', names.length, waveformLimits().maxChannels);
  let dx = l.xincr * lanes;
  let t0 = l.xzero - l.ptOff * l.xincr;
  let indexAxis = false;
  if (!(Number.isFinite(dx) && dx > 0 && Number.isFinite(t0))) {
    indexAxis = true;
    dx = 1;
    t0 = 0;
    warnings.push(`${filename} has no usable XINCR; X is the sample number.`);
  }
  const ticker = new Ticker(control);
  const sink = new ColumnSink(names.length, options.precision ?? 'f64', n, names.length + 1, true, true);
  await sink.allocateSliced(ticker);
  await fillAxis(sink.x, t0, dx, () => ticker.tick());
  await ticker.pause();
  control.onRows?.(sink);
  await ticker.pause();
  const put = new ScaledPut(sink.channels.slice(0, names.length), l.type, l.le, l.ymult, l.yzero, l.yoff);
  const bpp = TEK_SAMPLE_BYTES[l.type];
  await eachRange(source, l.dataAt, n, bpp * lanes, ticker, control, () => sink.rows, (b, count, first) => {
    put.put(b, count, first);
    sink.rows = first + count;
    control.onRows?.(sink);
  });
  sink.rows = n;
  control.onRows?.(sink);
  ticker.end();
  const [xName, xUnit] = indexAxis ? ['Sample', ''] : axisName(l.xUnit);
  return {
    ds: {
      id: options.id || makeWaveformId('ds', `${filename}:tek-isf:${n}`),
      name: filename,
      runLabel,
      format: 'tek-isf',
      x: sink.x,
      xName,
      xUnit,
      ...(xUnit === 's' ? { sampleRateHz: 1 / dx } : {}),
      channels: names.map((name, c) => ({ id: makeWaveformId('ch', `${runLabel}:${name}`), name, unit: l.yUnit, kind: 'analog' as const, values: sink.channels[c] as Float64Array, group: runLabel })),
      warnings,
      sourceInfo: isfSourceInfo(l),
    },
    skipped: { malformed: 0, empty: 0, first: null },
  };
}
