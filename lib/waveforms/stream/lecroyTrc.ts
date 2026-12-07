/**
 * Teledyne LeCroy `.trc` waveform files (N1b-5): the `WAVEDESC` block, at byte 0 (saved by the scope) or after a SCPI
 * `#9nnnnnnnnn` prefix (read over a remote link), in the template `LECROY_2_x` (346 bytes; WaveRunner, WavePro, HDO,
 * WaveSurfer, …) or the older `LECROY_1_0` (320 bytes; the 7200 era). Offsets from LeCroy's template text (the 1_0
 * file is published with jonathanschilling/LeCroy7200A; the 2_3 one as RigolWFM's Kaitai files
 * `lecroy_{1_0,2_3}_{le,be}_trc.ksy`, BSD-3); notes-N1b.md "N1b-5" has the offsets and the decisions:
 *
 * - every header number is in the byte order of `COMM_ORDER` (0 big-endian, 1 little-endian); `COMM_TYPE` 0 is int8
 *   samples, 1 int16;
 * - the blocks follow `WAVEDESC` in this order: `USER_TEXT`, the trigger-time array (16 bytes per segment: the time
 *   from the first trigger and the trigger's offset to the segment's first sample), the RIS time array (2_x only),
 *   `WAVE_ARRAY_1`, `WAVE_ARRAY_2` (lengths in bytes in the descriptor);
 * - Y = `VERTICAL_GAIN·raw − VERTICAL_OFFSET` (1_0: `ACQ_VERT_OFFSET`, as the readers written with a 7200 do);
 *   X = `HORIZ_OFFSET + i·HORIZ_INTERVAL`, X = 0 at the trigger.
 *
 * One channel per file, named from `WAVE_SOURCE` (C1–C4, else the trace label). Sequence mode (`SUBARRAY_COUNT` > 1):
 * one channel per segment on the shared axis (each segment's time from its own trigger, as N1b-4's FastFrame).
 * Extrema (two arrays): max and min channels. Peak detect: array 1 only (its min/max pairs are at another step).
 * Complex FFT results, histograms, trends and filter coefficients are refused with the reason. The header is read
 * whole and every block checked against the file before anything is allocated; the samples stream into the columns.
 */

import { checkCount, waveformLimits, type StoragePrecision } from '../limits';
import { basenameNoExt, makeWaveformId, type ParseOptions, type WaveformChannel } from '../types';
import { sourceField, sourceInfo, type SourceField, type SourceInfo } from '../sourceInfo';
import { ColumnSink } from './columns';
import type { StreamedRead } from './csv';
import { eachRange } from './keysightBin';
import { type ByteSource, type StreamControl, Ticker } from './source';
import { axisName, fillAxis, ScaledPut, tekDamaged, tekNotRead, type TekSampleType } from './tekCommon';

/** `WAVEDESC` bytes per template. */
const DESC_BYTES = { v1: 320, v2: 346 } as const;
/** At most this much of `USER_TEXT` is read (the scope writes up to 160 bytes). */
const USER_TEXT_MAX = 1024;
/** The clock axis shows milliseconds: a single record shorter than this keeps seconds from its trigger. */
const CLOCK_MIN_SPAN = 0.1;

const RECORD_TYPES = ['single sweep', 'interleaved (RIS)', 'histogram', 'graph', 'filter coefficient', 'complex', 'extrema', 'sequence (obsolete)', 'centered RIS', 'peak detect'];
const PROCESSING = ['no processing', 'FIR filter', 'interpolated', 'sparsed', 'autoscaled', 'no result', 'rolling', 'cumulative'];
const COUPLING = ['DC 50 Ω', 'ground', 'DC 1 MΩ', 'ground', 'AC 1 MΩ'];
/** Record types read: single sweep, interleaved, extrema, centered RIS, peak detect. */
const READ_TYPES = new Set([0, 1, 6, 8, 9]);
/** Model prefixes of `INSTRUMENT_NAME` (after `LECROY`) and their families. */
const FAMILIES: readonly [RegExp, string][] = [
  [/^WR/i, 'WaveRunner'],
  [/^WP/i, 'WavePro'],
  [/^WS/i, 'WaveSurfer'],
  [/^WM/i, 'WaveMaster'],
  [/^WJ/i, 'WaveJet'],
  [/^HDO/i, 'HDO'],
  [/^SDA/i, 'SDA'],
  [/^DDA/i, 'DDA'],
  [/^MDA/i, 'MDA'],
  [/^LabMaster/i, 'LabMaster'],
  [/^72\d\d/, '7200'],
];

export interface LecroyStamp {
  seconds: number;
  minutes: number;
  hours: number;
  days: number;
  months: number;
  year: number;
}

export interface LecroyLayout {
  /** `LECROY_1_0` or `LECROY_2_x`. */
  template: string;
  v1: boolean;
  le: boolean;
  /** Where `WAVEDESC` starts (0, or 11 after a `#9` prefix). */
  at: number;
  /** The `#9` prefix's byte count, or null. */
  scpiCount: number | null;
  type: TekSampleType;
  descBytes: number;
  userTextBytes: number;
  trigTimeBytes: number;
  risTimeBytes: number;
  array1Bytes: number;
  array2Bytes: number;
  /** File offset of the first sample of `WAVE_ARRAY_1`. */
  dataAt: number;
  instrument: string;
  instrumentNumber: number;
  traceLabel: string;
  waveArrayCount: number;
  pointsPerScreen: number;
  firstValid: number;
  lastValid: number;
  sparsing: number;
  segmentIndex: number;
  subarrayCount: number;
  sweepsPerAcq: number;
  pointsPerPair: number;
  pairOffset: number;
  gain: number;
  /** The offset subtracted: `VERTICAL_OFFSET` (2_x) or `ACQ_VERT_OFFSET` (1_0). */
  offset: number;
  verticalOffset: number;
  acqVertOffset: number;
  maxValue: number;
  minValue: number;
  nominalBits: number;
  interval: number;
  horizOffset: number;
  pixelOffset: number;
  vertUnit: string;
  horUnit: string;
  horizUncertainty: number;
  stamp: LecroyStamp;
  acqDuration: number;
  recordType: number;
  processing: number;
  risSweeps: number;
  coupling: number;
  probe: number;
  bandwidthLimit: number;
  vernier: number;
  waveSource: number;
  userText: string;
  /** Points per array read (at most `WAVE_ARRAY_COUNT`, at most what `WAVE_ARRAY_1` holds). */
  points: number;
  /** Segments (1 unless sequence mode). */
  segments: number;
  /** Arrays read: 2 for extrema and other dual waveforms. */
  arrays: 1 | 2;
  /** Per segment: seconds from the first trigger and the trigger's offset to the segment's first sample (sequence). */
  trigTimes: Float64Array | null;
  trigOffsets: Float64Array | null;
}

function text(b: Uint8Array, at: number, n: number): string {
  let s = '';
  for (let i = at; i < at + n && i < b.length && b[i] !== 0; i++) s += String.fromCharCode(b[i]);
  return s.trim();
}

/** The trigger time stamp when every part is in range (a scope with its clock unset writes zeros). */
function stampOk(s: LecroyStamp): boolean {
  return Number.isFinite(s.seconds) && s.seconds >= 0 && s.seconds < 61 && s.minutes < 60 && s.hours < 24 && s.days >= 1 && s.days <= 31 && s.months >= 1 && s.months <= 12 && s.year >= 1980 && s.year <= 2200;
}

/** The trigger time as local epoch seconds (the scope's clock has no time zone), or null. */
export function lecroyTriggerEpoch(s: LecroyStamp): number | null {
  if (!stampOk(s)) return null;
  const whole = Math.floor(s.seconds);
  return new Date(s.year, s.months - 1, s.days, s.hours, s.minutes, whole).getTime() / 1000 + (s.seconds - whole);
}

/** "2023-05-16 18:51:19.888565341" from the stamp's own fields. */
function stampText(s: LecroyStamp): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const whole = Math.floor(s.seconds);
  const frac = (s.seconds - whole).toFixed(9).slice(1);
  return `${s.year}-${p(s.months)}-${p(s.days)} ${p(s.hours)}:${p(s.minutes)}:${p(whole)}${frac}`;
}

/** A unit text as the plotter writes it (`S` → `s`, `HZ` → `Hz`, `V` and others as they are). */
function unitText(u: string): string {
  if (/^s$/i.test(u)) return 's';
  if (/^hz$/i.test(u)) return 'Hz';
  return u;
}

/** Reads and checks the header (I3: every block against the file before anything is allocated). */
export async function readLecroyLayout(source: ByteSource, file: string): Promise<LecroyLayout> {
  const size = source.size;
  const head = await source.read(0, Math.min(size, 11 + DESC_BYTES.v2));
  const pre = head.length >= 19 && head[0] === 0x23 && head[1] === 0x39 && /^\d{9}WAVEDESC$/.test(text(head, 2, 17)) ? 11 : 0;
  const order = head[pre + 34] === 0 && head[pre + 35] === 0 ? 'be' : 'le';
  const bad = (detail: string, type?: TekSampleType) => tekDamaged('lecroy-trc', file, detail, type, order);
  if (text(head, pre, 8) !== 'WAVEDESC') throw bad('it has no WAVEDESC block at byte 0 or after a #9 prefix');
  if (head.length < pre + 36) throw bad('its WAVEDESC block ends past the end of the file');
  const template = text(head, pre + 16, 16);
  const v1 = template === 'LECROY_1_0';
  if (!v1 && !/^LECROY_2_\d$/.test(template)) throw tekNotRead('lecroy-trc', file, `the template ${template}`, undefined, order);
  const le = order === 'le';
  if (!(head[pre + 34] === (le ? 1 : 0) && head[pre + 35] === 0)) throw bad('its COMM_ORDER is neither 0 nor 1');
  const d = v1 ? DESC_BYTES.v1 : DESC_BYTES.v2;
  if (head.length < pre + d) throw bad('its WAVEDESC block ends past the end of the file');
  const v = new DataView(head.buffer, head.byteOffset + pre, d);
  const i16 = (o: number) => v.getInt16(o, le);
  const u16 = (o: number) => v.getUint16(o, le);
  const i32 = (o: number) => v.getInt32(o, le);
  const f32 = (o: number) => v.getFloat32(o, le);
  const f64 = (o: number) => v.getFloat64(o, le);
  const b = head.subarray(pre, pre + d);
  const commType = u16(32);
  const type: TekSampleType | undefined = commType === 0 ? 'int8' : commType === 1 ? 'int16' : undefined;
  if (!type) throw bad(`its COMM_TYPE ${commType} is neither 0 (bytes) nor 1 (words)`);
  const bps = type === 'int8' ? 1 : 2;
  const fail = (detail: string) => bad(detail, type);
  // Offsets of the two templates (LECROY_1_0: no RIS array, no first point/sparsing/segment index, s2 extremes).
  const L = v1
    ? { ut: 40, tt: 44, ris: -1, a1: 48, a2: 52, name: 56, num: 72, label: 76, count: 92, pps: 96, first: 100, last: 104, sub: 108, sweeps: 116, gain: 120, voff: 124, maxv: 128, minv: 130, bits: 132, hi: 134, ho: 138, px: 146, vu: 154, hu: 202, unc: -1, ts: 250, dur: 266, rt: 270, pd: 272, coup: 276, probe: 278, bw: 284, vern: 286, acq: 290, src: 296 }
    : { ut: 40, tt: 48, ris: 52, a1: 60, a2: 64, name: 76, num: 92, label: 96, count: 116, pps: 120, first: 124, last: 128, sub: 144, sweeps: 148, gain: 156, voff: 160, maxv: 164, minv: 168, bits: 172, hi: 176, ho: 180, px: 188, vu: 196, hu: 244, unc: 292, ts: 296, dur: 312, rt: 316, pd: 318, coup: 326, probe: 328, bw: 334, vern: 336, acq: 340, src: 344 };
  const descBytes = i32(36);
  const userTextBytes = i32(L.ut);
  const trigTimeBytes = i32(L.tt);
  const risTimeBytes = L.ris < 0 ? 0 : i32(L.ris);
  const array1Bytes = i32(L.a1);
  const array2Bytes = i32(L.a2);
  if (descBytes < d) throw fail(`its WAVE_DESCRIPTOR of ${descBytes} bytes is shorter than the ${d} bytes of ${template}`);
  for (const [k, n] of [['USER_TEXT', userTextBytes], ['TRIGTIME_ARRAY', trigTimeBytes], ['RIS_TIME_ARRAY', risTimeBytes], ['WAVE_ARRAY_1', array1Bytes], ['WAVE_ARRAY_2', array2Bytes]] as const) {
    if (n < 0) throw fail(`its ${k} length ${n} is negative`);
  }
  const dataAt = pre + descBytes + userTextBytes + trigTimeBytes + risTimeBytes;
  if (dataAt + array1Bytes > size) throw fail(`its WAVE_ARRAY_1 of ${array1Bytes} bytes at byte ${dataAt} ends past the end of the file (${size} bytes)`);
  if (dataAt + array1Bytes + array2Bytes > size) throw fail(`its WAVE_ARRAY_2 of ${array2Bytes} bytes ends past the end of the file (${size} bytes)`);
  if (array1Bytes % bps !== 0) throw fail(`its WAVE_ARRAY_1 of ${array1Bytes} bytes ends inside a sample`);

  const recordType = v1 ? i16(L.rt) : u16(L.rt);
  const rtName = RECORD_TYPES[recordType] ?? `record type ${recordType}`;
  if (!READ_TYPES.has(recordType) || (v1 && recordType === 3)) {
    const what = recordType === 5 ? 'a complex result (real and imaginary arrays)' : v1 && recordType === 3 ? 'a trend' : `a ${rtName} waveform`;
    throw tekNotRead('lecroy-trc', file, what, type, order);
  }
  const waveArrayCount = i32(L.count);
  const inArray = array1Bytes / bps;
  const points = waveArrayCount > 0 ? Math.min(waveArrayCount, inArray) : inArray;
  if (points < 1) throw fail('it holds no samples');
  const peak = recordType === 9;
  const arrays: 1 | 2 = array2Bytes > 0 && !peak ? 2 : 1;
  if (arrays === 2 && array2Bytes !== array1Bytes) throw fail(`its WAVE_ARRAY_2 of ${array2Bytes} bytes does not match WAVE_ARRAY_1 of ${array1Bytes}`);
  const subarrayCount = i32(L.sub);
  const segments = subarrayCount > 1 ? subarrayCount : 1;
  if (segments > points) throw fail(`its ${points} points do not split into ${segments} segments`);
  checkCount('channels', segments * arrays, waveformLimits().maxChannels);
  if (points % segments !== 0) throw fail(`its ${points} points do not split into ${segments} equal segments`);

  let trigTimes: Float64Array | null = null;
  let trigOffsets: Float64Array | null = null;
  if (segments > 1 && trigTimeBytes >= 16 * segments) {
    const t = await source.read(pre + descBytes + userTextBytes, 16 * segments);
    if (t.length < 16 * segments) throw fail('its trigger-time array ends past the end of the file');
    const tv = new DataView(t.buffer, t.byteOffset, t.byteLength);
    trigTimes = new Float64Array(segments);
    trigOffsets = new Float64Array(segments);
    for (let k = 0; k < segments; k++) {
      trigTimes[k] = tv.getFloat64(16 * k, le);
      trigOffsets[k] = tv.getFloat64(16 * k + 8, le);
    }
  }
  let userText = '';
  if (userTextBytes > 0) {
    const t = await source.read(pre + descBytes, Math.min(userTextBytes, USER_TEXT_MAX));
    userText = text(t, 0, t.length);
  }
  const verticalOffset = f32(L.voff);
  const acqVertOffset = f32(L.acq);
  return {
    template,
    v1,
    le,
    at: pre,
    scpiCount: pre ? Number(text(head, 2, 9)) : null,
    type,
    descBytes,
    userTextBytes,
    trigTimeBytes,
    risTimeBytes,
    array1Bytes,
    array2Bytes,
    dataAt,
    instrument: text(b, L.name, 16),
    instrumentNumber: i32(L.num),
    traceLabel: text(b, L.label, 16),
    waveArrayCount,
    pointsPerScreen: i32(L.pps),
    firstValid: i32(L.first),
    lastValid: i32(L.last),
    sparsing: v1 ? 1 : i32(136),
    segmentIndex: v1 ? 0 : i32(140),
    subarrayCount,
    sweepsPerAcq: i32(L.sweeps),
    pointsPerPair: v1 ? 0 : i16(152),
    pairOffset: v1 ? 0 : i16(154),
    gain: f32(L.gain),
    offset: v1 ? acqVertOffset : verticalOffset,
    verticalOffset,
    acqVertOffset,
    maxValue: v1 ? i16(L.maxv) : f32(L.maxv),
    minValue: v1 ? i16(L.minv) : f32(L.minv),
    nominalBits: i16(L.bits),
    interval: f32(L.hi),
    horizOffset: f64(L.ho),
    pixelOffset: f64(L.px),
    vertUnit: unitText(text(b, L.vu, 48)),
    horUnit: unitText(text(b, L.hu, 48)),
    horizUncertainty: L.unc < 0 ? NaN : f32(L.unc),
    stamp: { seconds: f64(L.ts), minutes: b[L.ts + 8], hours: b[L.ts + 9], days: b[L.ts + 10], months: b[L.ts + 11], year: i16(L.ts + 12) },
    acqDuration: f32(L.dur),
    recordType,
    processing: i16(L.pd),
    risSweeps: v1 ? 0 : i16(322),
    coupling: u16(L.coup),
    probe: f32(L.probe),
    bandwidthLimit: u16(L.bw),
    vernier: f32(L.vern),
    waveSource: i16(L.src),
    userText,
    points,
    segments,
    arrays,
    trigTimes,
    trigOffsets,
  };
}

/** The channel the trace came from: C1–C4 by `WAVE_SOURCE` (0-based in 2_x, 1-based in 1_0), else its label. */
export function lecroyChannelName(l: LecroyLayout): string {
  const k = l.v1 ? l.waveSource - 1 : l.waveSource;
  if (k >= 0 && k <= 3) return `C${k + 1}`;
  return l.traceLabel.slice(0, 32) || 'Trace';
}

/** The model from `INSTRUMENT_NAME` ("LECROYWR64Xi-A" → "WR64Xi-A") and its family by prefix. */
function model(name: string): { model?: string; family?: string } {
  const m = name.replace(/^lecroy\s*/i, '').trim();
  if (!m) return {};
  const fam = FAMILIES.find(([re]) => re.test(m));
  return fam ? { model: m, family: fam[1] } : { model: m };
}

/** The X = 0 clock time for O4a's clock axis: a single record in seconds, at least `CLOCK_MIN_SPAN` long. */
export function lecroyTimeOrigin(l: LecroyLayout): number | null {
  if (l.segments > 1 || l.horUnit !== 's' || !(l.interval > 0) || l.points * l.interval < CLOCK_MIN_SPAN) return null;
  return lecroyTriggerEpoch(l.stamp);
}

/** The header as the dataset's source record (O1c). */
export function lecroySourceInfo(l: LecroyLayout): SourceInfo {
  const fields: SourceField[] = [
    sourceField('Template', l.template),
    sourceField('Instrument name', l.instrument),
    sourceField('Instrument number', l.instrumentNumber),
    sourceField('Trace label', l.traceLabel),
    sourceField('Wave source', l.waveSource),
    sourceField('Record type', RECORD_TYPES[l.recordType] ?? String(l.recordType)),
    sourceField('Processing', PROCESSING[l.processing] ?? String(l.processing)),
    sourceField('Sample type', l.type),
    sourceField('Wave array count', l.waveArrayCount),
    sourceField('Points per screen', l.pointsPerScreen),
    sourceField('First valid point', l.firstValid),
    sourceField('Last valid point', l.lastValid),
    sourceField('Sweeps per acquisition', l.sweepsPerAcq),
    sourceField('Segments', l.segments),
    sourceField('Vertical gain', l.gain, l.vertUnit),
    sourceField('Vertical offset', l.verticalOffset, l.vertUnit),
    sourceField('Acquisition vertical offset', l.acqVertOffset, l.vertUnit),
    sourceField('Max value', l.maxValue),
    sourceField('Min value', l.minValue),
    sourceField('Nominal bits', l.nominalBits),
    sourceField('Horizontal interval', l.interval, l.horUnit),
    sourceField('Horizontal offset', l.horizOffset, l.horUnit),
    sourceField('Acquisition duration', l.acqDuration, 's'),
    sourceField('Coupling', COUPLING[l.coupling] ?? String(l.coupling)),
    sourceField('Probe attenuation', l.probe),
    sourceField('Bandwidth limit', l.bandwidthLimit === 1 ? 'on' : 'off'),
  ];
  if (!l.v1) {
    fields.push(sourceField('Sparsing factor', l.sparsing), sourceField('Horizontal uncertainty', l.horizUncertainty, l.horUnit), sourceField('RIS sweeps', l.risSweeps));
    if (l.recordType === 9) fields.push(sourceField('Points per pair', l.pointsPerPair), sourceField('Pair offset', l.pairOffset));
  }
  if (stampOk(l.stamp)) fields.push(sourceField('Trigger time (scope clock)', stampText(l.stamp)));
  if (l.trigTimes && l.trigOffsets && l.segments > 1) {
    const n = l.segments;
    let lo = Infinity;
    let hi = -Infinity;
    for (let k = 0; k < n; k++) {
      lo = Math.min(lo, l.trigOffsets[k]);
      hi = Math.max(hi, l.trigOffsets[k]);
    }
    fields.push(sourceField(`Segment ${n} trigger after segment 1`, l.trigTimes[n - 1] - l.trigTimes[0], 's'), sourceField('Segment trigger offsets', `${lo} … ${hi}`, 's'));
  }
  if (l.scpiCount !== null) fields.push(sourceField('SCPI block bytes', l.scpiCount));
  if (l.userText) fields.push(sourceField('User text', l.userText));
  const m = model(l.instrument);
  return sourceInfo('lecroyTrc', fields, {
    instrument: { vendor: 'Teledyne LeCroy', ...m, ...(l.instrumentNumber > 0 ? { serial: String(l.instrumentNumber) } : {}) },
    byteOrder: l.le ? 'little' : 'big',
    dataFormat: l.type,
  });
}

export async function streamLecroyTrc(
  source: ByteSource,
  filename: string,
  options: ParseOptions & { precision?: StoragePrecision } = {},
  control: StreamControl = {}
): Promise<StreamedRead> {
  const l = await readLecroyLayout(source, filename);
  const warnings: string[] = [];
  const runLabel = options.runLabel || basenameNoExt(filename);
  const base = lecroyChannelName(l);
  const bps = l.type === 'int8' ? 1 : 2;
  const n = l.points / l.segments;
  let dx = l.interval;
  let t0 = l.horizOffset;
  let indexAxis = false;
  if (!(Number.isFinite(dx) && dx > 0 && Number.isFinite(t0))) {
    indexAxis = true;
    dx = 1;
    t0 = 0;
    warnings.push(`${filename} has no usable time step; X is the sample number.`);
  }
  if (l.waveArrayCount > 0 && l.waveArrayCount !== l.array1Bytes / bps) warnings.push(`${filename} names ${l.waveArrayCount} points and holds ${l.array1Bytes / bps}; ${l.points} were read.`);
  if (l.recordType === 9 && l.array2Bytes > 0) warnings.push(`${filename} is a peak-detect capture; its min/max pairs (WAVE_ARRAY_2, another step) were left out.`);
  if (l.recordType === 6) warnings.push(`${filename} holds extrema: WAVE_ARRAY_1 is read as the max (roof) and WAVE_ARRAY_2 as the min (floor), from LeCroy's template text, which no sample file confirms.`);
  if (l.v1 && l.acqVertOffset !== l.verticalOffset) warnings.push(`${filename} is a LECROY_1_0 file: Y uses ACQ_VERT_OFFSET (${l.acqVertOffset}), as the readers written with a 7200 do; the template's comment names VERTICAL_OFFSET (${l.verticalOffset}).`);
  const arrayNames = l.arrays === 1 ? [''] : l.recordType === 6 ? [' max', ' min'] : [' array 1', ' array 2'];
  const names: string[] = [];
  for (let a = 0; a < l.arrays; a++) for (let s = 0; s < l.segments; s++) names.push(`${base}${arrayNames[a]}${l.segments > 1 ? ` segment ${s + 1}` : ''}`);
  checkCount('channels', names.length, waveformLimits().maxChannels);

  const ticker = new Ticker(control);
  const sink = new ColumnSink(names.length, options.precision ?? 'f64', n, names.length + 1, true, true);
  await sink.allocateSliced(ticker);
  await fillAxis(sink.x, t0, dx, () => ticker.tick());
  await ticker.pause();
  control.onRows?.(sink);
  await ticker.pause();

  const last = names.length - 1;
  for (let c = 0; c < names.length; c++) {
    const a = Math.floor(c / l.segments);
    const s = c % l.segments;
    const put = new ScaledPut([sink.channels[c]], l.type, l.le, l.gain, -l.offset);
    const advance = c === last;
    await eachRange(source, l.dataAt + a * l.array1Bytes + s * n * bps, n, bps, ticker, control, () => sink.rows, (b, count, first) => {
      put.put(b, count, first);
      if (advance) {
        sink.rows = first + count;
        control.onRows?.(sink);
      }
    });
  }
  sink.rows = n;
  control.onRows?.(sink);
  ticker.end();

  const channels: WaveformChannel[] = names.map((name, c) => ({
    id: makeWaveformId('ch', `${runLabel}:${name}`),
    name,
    unit: l.vertUnit,
    kind: 'analog' as const,
    values: sink.channels[c] as Float64Array,
    group: runLabel,
  }));
  const [xName, xUnit] = indexAxis ? ['Sample', ''] : axisName(l.horUnit);
  const origin = indexAxis ? null : lecroyTimeOrigin(l);
  return {
    ds: {
      id: options.id || makeWaveformId('ds', `${filename}:lecroy-trc:${n}`),
      name: filename,
      runLabel,
      format: 'lecroy-trc',
      x: sink.x,
      xName,
      xUnit,
      ...(xUnit === 's' ? { sampleRateHz: 1 / dx } : {}),
      ...(origin !== null ? { timeOrigin: origin } : {}),
      channels,
      warnings,
      sourceInfo: lecroySourceInfo(l),
    },
    skipped: { malformed: 0, empty: 0, first: null },
  };
}
