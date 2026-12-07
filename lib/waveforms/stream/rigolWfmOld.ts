/**
 * Header walkers of the older Rigol `.wfm` families (N1b-3b; layouts and formulas of RigolWFM 1.6.0, BSD-3, read for
 * the facts: `rigol_1000e_wfm`, `rigol_1000c_wfm`, `rigol_1000b_wfm`, `rigol_4000_wfm`, `rigol_6000_wfm`, `channel.py`).
 * Each reads only the header, checks every block against the file and returns the `WfmLayout` that `streamRigolWfm`
 * reads one uint8 block per channel from; volts = scale·(mid − code) − offset in float64 exactly as RigolWFM.
 *
 * - DS1000E/D (`A5 A5 00 00`, data at 276): CH1 then CH2 (`depth − skip` codes each, skip = roll stop + 2 when rolling),
 *   then the logic analyser's 16-bit words (DS1000D; RigolWFM does not show them: read as D0–D15, not confirmed).
 *   scale = (1e-6·scale_measured·probe)/25 (never signed), offset = shift_measured·scale, mid 125; time =
 *   offset − depth·dt/2 + i·dt. RigolWFM reads DS1000D files as DS1000E (auto detection), so this does too.
 *   A file whose size is 256 or 272 + channels·points is a DS1000C file (RigolWFM's test), as is `A1 A5 00 00`.
 * - DS1000C: CH1 then CH2 at 256 (272 when the first byte is A5); scale = ±1e-6·scale_measured·probe/25 (− inverted),
 *   offset = shift·scale, mid 125; time = linspace(−h, h, n) + offset, h = n·dt/2 (RigolWFM).
 * - DS1000B (`A5 A5 A4 01`): four fixed slots at 420 + k·points; as DS1000C with offset + 1.12·volts per division,
 *   mid 127.
 * - DS4000/MSO4000: blocks at the channel positions, `mem_depth` codes; scale = −v/32 (v/25 when the model's third
 *   character is 2), v = ±volts per division; time = actual offset − depth·dt/2 + i·dt.
 * - DS6000/MSO6000: the DS2000 header without interweaving or legacy heads; a channel is present when its mask bit is
 *   set and its offset is not 0; time = offset + zero point·dt − storage depth·dt/2 + i·dt.
 */

import { sourceField, type SourceField } from '../sourceInfo';
import { COUPLING, damaged, f32, probe, s16, s32, s64, text, u16, u32, u64, UNITS, type WfmChannel, type WfmLayout } from './rigolWfmCommon';

const TRIGGERS = ['edge', 'pulse', 'slope', 'video', 'alternate', 'pattern', 'duration'];
const ACQ = ['normal', 'average', 'peak detect', 'high resolution'];

function block(file: string, k: number, at: number, codes: number, size: number): number {
  if (codes < 0 || at + codes > size) throw damaged(file, `the samples of CH${k} (${codes} bytes from byte ${at}) end past the end of the file`);
  return at;
}

function chFields(fields: SourceField[], k: number, vpd: number, offset: number, unit: string, extra: [string, string][]) {
  const p = `CH${k} `;
  fields.push(sourceField(`${p}Scale`, vpd, `${unit || 'U'}/div`), sourceField(`${p}Offset`, offset, unit));
  for (const [key, v] of extra) fields.push(sourceField(p + key, v));
}

/** RigolWFM's choice for `A5 A5 00 00`: a DS1000C file when the size is 256 or 272 + channels·points. */
export function isC1000BySize(h: Uint8Array, size: number): boolean {
  const pts = u32(h, 28);
  const n = (h[49] !== 0 ? 1 : 0) + (h[73] !== 0 ? 1 : 0);
  return pts > 0 && n > 0 && (size === 256 + n * pts || size === 272 + n * pts);
}

/** DS1000E/D. */
export function e1000(h: Uint8Array, size: number, file: string): WfmLayout {
  const roll = u32(h, 20);
  const skip = roll === 0 ? 0 : roll + 2;
  const depth1 = u32(h, 28);
  const on = [h[49] !== 0, h[73] !== 0];
  const tmp2 = u32(h, 232);
  const depth2 = on[1] && tmp2 === 0 ? depth1 : tmp2;
  const depths = [depth1, depth2];
  const rate = f32(h, 100);
  const dt = 1 / rate;
  const alt = h[142] === 4;
  const off1 = 1e-12 * s64(h, 112);
  const offs = [off1, alt ? 1e-12 * s64(h, 264) : off1];
  const fields: SourceField[] = [
    sourceField('Channels', on.map((e, k) => (e ? `CH${k + 1}` : '')).filter(Boolean).join(', ') || 'none'),
    sourceField('Memory depth', depth1, 'pts'),
    sourceField('Sample rate', rate, 'Sa/s'),
    sourceField('Time scale', 1e-12 * s64(h, 104), 's/div'),
    sourceField('Time offset', off1, 's'),
    sourceField('Trigger', TRIGGERS[h[142]] ?? String(h[142])),
  ];
  if (roll !== 0) fields.push(sourceField('Roll stop', roll));
  let at = 276;
  const channels: WfmChannel[] = [];
  const leftOut: string[] = [];
  let first = -1;
  for (let k = 0; k < 2; k++) {
    if (!on[k]) continue;
    const points = depths[k] - skip;
    const where = block(file, k + 1, at, points, size);
    at += points + skip;
    if (at > size) throw damaged(file, `the samples of CH${k + 1} end past the end of the file`);
    const o = 34 + 24 * k;
    const pv = f32(h, o + 10);
    const sm = s32(h, o + 18);
    const shift = s16(h, o + 22);
    const inverted = h[o + 16] !== 0;
    const scale = (1e-6 * sm * pv) / 25;
    chFields(fields, k + 1, (inverted ? -1e-6 * sm : 1e-6 * sm) * pv, shift * scale, 'V', [['Probe', `${pv}×`], ...(inverted ? [['Inverted', 'yes'] as [string, string]] : [])]);
    if (first >= 0 && (points !== depths[first] - skip || offs[k] !== offs[first] || depths[k] !== depths[first])) {
      leftOut.push(`CH${k + 1} (on another time axis, alternate trigger)`);
      continue;
    }
    if (first < 0) first = k;
    channels.push({ n: k + 1, unit: 'V', scale, offset: shift * scale, mid: 125, lane: 0, blocks: [where] });
  }
  const f = first < 0 ? 0 : first;
  const points = first < 0 ? depth1 : depths[f] - skip;
  let logic: WfmLayout['logic'] = null;
  if (h[120] & 1) {
    const words = depth1;
    if (at + 2 * words > size) leftOut.push('the logic channels (they end past the end of the file)');
    else if (words !== points) leftOut.push('the logic channels (another number of points than the analog channels)');
    else logic = { at, words, mask: u16(h, 122) };
    fields.push(sourceField('Logic channels', (u16(h, 122) >>> 0).toString(2).padStart(16, '0')));
  }
  return { family: 'ds1000e', model: '', serial: '', firmware: '', enabled: on.filter(Boolean).length, dataAt: 0, stride: 1, points, blockCodes: points, offset: offs[f], dt, depth: first < 0 ? depth1 : depths[f], logic, channels, leftOut, fields };
}

/** The volts per division of DS1000B/C heads (RigolWFM's sign and order of operations). */
const vpdOf = (inverted: boolean, sm: number, pv: number) => (inverted ? -1e-6 * sm : 1e-6 * sm) * pv;

/** DS1000C (`A1 A5 00 00`, or `A5 A5 00 00` by size). */
export function c1000(h: Uint8Array, size: number, file: string): WfmLayout {
  const points = u32(h, 28);
  const on = [h[49] !== 0, h[73] !== 0];
  const rate = f32(h, 100);
  const offset = 1e-12 * s64(h, 92);
  const fields: SourceField[] = [
    sourceField('Channels', on.map((e, k) => (e ? `CH${k + 1}` : '')).filter(Boolean).join(', ') || 'none'),
    sourceField('Points', points, 'pts'),
    sourceField('Sample rate', rate, 'Sa/s'),
    sourceField('Time scale', 1e-12 * u64(h, 84), 's/div'),
    sourceField('Time offset', offset, 's'),
    sourceField('Trigger', TRIGGERS[h[142]] ?? String(h[142])),
  ];
  let at = 256 + (h[0] === 0xa5 ? 16 : 0);
  const channels: WfmChannel[] = [];
  for (let k = 0; k < 2; k++) {
    if (!on[k]) continue;
    const where = block(file, k + 1, at, points, size);
    at += points;
    const o = 36 + 24 * k;
    const pv = f32(h, o + 8);
    const inverted = h[o + 14] !== 0;
    const vpd = vpdOf(inverted, s32(h, o + 16), pv);
    const scale = vpd / 25;
    const off = s16(h, o + 20) * scale;
    chFields(fields, k + 1, vpd, off, 'V', [['Probe', `${pv}×`], ...(inverted ? [['Inverted', 'yes'] as [string, string]] : [])]);
    channels.push({ n: k + 1, unit: 'V', scale, offset: off, mid: 125, lane: 0, blocks: [where] });
  }
  return { family: 'ds1000c', model: '', serial: '', firmware: '', enabled: channels.length, dataAt: 0, stride: 1, points, blockCodes: points, offset, dt: 1 / rate, depth: null, linspace: true, channels, leftOut: [], fields };
}

/** DS1000B (`A5 A5 A4 01`). */
export function b1000(h: Uint8Array, size: number, file: string): WfmLayout {
  const model = text(h, 4, 8);
  const points = u32(h, 60);
  const rate = f32(h, 180);
  const offset = 1e-12 * s64(h, 172);
  const fields: SourceField[] = [
    sourceField('Model', model),
    sourceField('Points', points, 'pts'),
    sourceField('Sample rate', rate, 'Sa/s'),
    sourceField('Time scale', 1e-12 * u64(h, 164), 's/div'),
    sourceField('Time offset', offset, 's'),
    sourceField('Trigger', TRIGGERS[h[222]] ?? String(h[222])),
  ];
  const channels: WfmChannel[] = [];
  for (let k = 0; k < 4; k++) {
    const o = 68 + 24 * k;
    if (h[o + 14] === 0) continue;
    const where = block(file, k + 1, 420 + points * k, points, size);
    const pv = f32(h, o + 8);
    const inverted = h[o + 15] !== 0;
    const vpd = vpdOf(inverted, s32(h, o + 16), pv);
    const scale = vpd / 25;
    const off = s16(h, o + 20) * scale + 1.12 * vpd;
    const c = h[216 + (k >> 1)];
    const mask = k & 1 ? 0x0c : 0xc0;
    chFields(fields, k + 1, vpd, off, 'V', [['Probe', `${pv}×`], ['Coupling', (c & mask) === mask ? 'DC' : 'AC'], ...(inverted ? [['Inverted', 'yes'] as [string, string]] : [])]);
    channels.push({ n: k + 1, unit: 'V', scale, offset: off, mid: 127, lane: 0, blocks: [where] });
  }
  return { family: 'ds1000b', model, serial: '', firmware: '', enabled: channels.length, dataAt: 0, stride: 1, points, blockCodes: points, offset, dt: 1 / rate, depth: null, linspace: true, channels, leftOut: [], fields };
}

/** The 28-byte channel head of DS4000 and DS6000 (and DS2000's newer one). */
function head28(h: Uint8Array, o: number, k: number, fields: SourceField[], div: number): Omit<WfmChannel, 'blocks'> {
  const vpd = f32(h, o + 8);
  const voff = f32(h, o + 12);
  const inverted = h[o + 16] !== 0;
  const unit = UNITS[h[o + 17]] ?? 'V';
  const scale = -((inverted ? -vpd : vpd) / div);
  chFields(fields, k, vpd, voff, unit, [
    ['Probe', `${probe(h[o + 4])}×`],
    ['Coupling', COUPLING[h[o + 1]] ?? String(h[o + 1])],
    ['Impedance', h[o + 7] === 0 ? '50 Ω' : '1 MΩ'],
    ...(inverted ? [['Inverted', 'yes'] as [string, string]] : []),
  ]);
  return { n: k, unit, scale, offset: voff, mid: 127, lane: 0 };
}

/** DS4000/MSO4000 (`h` holds at least 584 bytes). */
export function x4000(h: Uint8Array, size: number, file: string): WfmLayout {
  const model = text(h, 4, 20);
  const firmware = text(h, 24, 20);
  const mask = h[64];
  const rate = f32(h, 100);
  const depth = u32(h, 268);
  const offset = 1e-12 * s64(h, 568);
  const div = model.charAt(2) === '2' ? 25 : 32;
  const fields: SourceField[] = [
    sourceField('Model', model),
    sourceField('Firmware', firmware),
    sourceField('Memory depth', depth, 'pts'),
    sourceField('Sample rate', rate, 'Sa/s'),
    sourceField('Time scale', 1e-12 * u32(h, 544), 's/div'),
    sourceField('Time offset', offset, 's'),
  ];
  const channels: WfmChannel[] = [];
  const leftOut: string[] = [];
  let enabled = 0;
  for (let k = 0; k < 4; k++) {
    const o = 124 + 28 * k;
    if (h[o] === 0) continue;
    enabled++;
    const pos = u32(h, 68 + 4 * k);
    if (!(mask & (1 << k)) || pos === 0) {
      leftOut.push(`CH${k + 1} (no samples saved)`);
      continue;
    }
    channels.push({ ...head28(h, o, k + 1, fields, div), blocks: [block(file, k + 1, pos, depth, size)] });
  }
  return { family: 'ds4000', model, serial: '', firmware, enabled, dataAt: 0, stride: 1, points: depth, blockCodes: depth, offset, dt: 1 / rate, depth, channels, leftOut, fields };
}

/** DS6000/MSO6000. */
export function x6000(h: Uint8Array, size: number, file: string): WfmLayout {
  const model = text(h, 4, 20);
  const firmware = text(h, 24, 20);
  const mask = u16(h, 64);
  const rate = f32(h, 96);
  const dt = 1 / rate;
  const storage = u32(h, 244);
  const zpt = u32(h, 248);
  const len = u32(h, 252);
  const offset = 1e-12 * s64(h, 112) + zpt * dt;
  const fields: SourceField[] = [
    sourceField('Model', model),
    sourceField('Firmware', firmware),
    sourceField('File version', u16(h, 46)),
    sourceField('Memory depth', u32(h, 92), 'pts'),
    sourceField('Storage depth', storage, 'pts'),
    sourceField('Waveform length', len, 'pts'),
    sourceField('Zero point', zpt),
    sourceField('Sample rate', rate, 'Sa/s'),
    sourceField('Time scale', 1e-12 * u64(h, 104), 's/div'),
    sourceField('Time offset', 1e-12 * s64(h, 112), 's'),
    sourceField('Acquisition', ACQ[u16(h, 84)] ?? String(u16(h, 84))),
  ];
  const channels: WfmChannel[] = [];
  let enabled = 0;
  for (let k = 0; k < 4; k++) {
    const off = u32(h, 68 + 4 * k);
    if (!(mask & (1 << k)) || off === 0) continue;
    enabled++;
    channels.push({ ...head28(h, 120 + 28 * k, k + 1, fields, 25), blocks: [block(file, k + 1, off + zpt, len, size)] });
  }
  return { family: 'ds6000', model, serial: '', firmware, enabled, dataAt: 0, stride: 1, points: len, blockCodes: len, offset, dt, depth: storage, channels, leftOut: [], fields };
}
