/**
 * Touchstone reader (N1d-5): versions 1.x and 2.0 (IBIS Touchstone 2.0), every parameter type (S, Y, Z, H, G),
 * the formats RI, MA and DB, any frequency unit, any port count the channel limit allows, the 2.0 keywords
 * (`[Number of Ports]`, `[Two-Port Data Order]`, `[Number of Frequencies]`, `[Matrix Format]` Full/Lower/Upper,
 * `[Reference]`, `[Network Data]`, `[Noise Data]`, `[End]`, the information block skipped) and the 2-port noise
 * block, which is kept apart from the network data and not plotted (its frequencies are its own; the source record
 * says how many points it had). The whole text is scanned once, numbers straight into one growing Float64Array.
 *
 * Channels: per matrix entry two traces. S (and every dimensionless entry of H and G is shown as magnitude) as
 * `S21 [dB]` (20 log10 |S|, floor -360 dB) and `S21 [deg]`; Z, Y, H and G as the magnitude in its own unit (Ω, S,
 * or none) and the angle in degrees. Version 1.x Z, Y, H and G values are normalised to R (the spec) and are shown
 * de-normalised; version 2.0 values are not normalised. A 2-port lists S11, S21, S12, S22 (the Touchstone 1 order);
 * 3 ports and more row by row.
 */

import { checkCount, checkValues, waveformLimits } from './limits';
import { InstrumentInfo, SourceField, sourceField, sourceInfo } from './sourceInfo';
import { ParseOptions, WaveformChannel, WaveformDataset, basenameNoExt, makeWaveformId } from './types';

export type TouchstoneParameter = 'S' | 'Y' | 'Z' | 'H' | 'G';
export type TouchstoneDataFormat = 'RI' | 'MA' | 'DB';
type MatrixFormat = 'Full' | 'Lower' | 'Upper';

/** `.s1p` … `.s99p`. */
export const TOUCHSTONE_NAME = /\.s\d{1,2}p$/i;
const UNIT_SCALE: Record<string, number> = { hz: 1, khz: 1e3, mhz: 1e6, ghz: 1e9 };
const UNIT_NAME: Record<string, string> = { hz: 'Hz', khz: 'kHz', mhz: 'MHz', ghz: 'GHz' };
/** Magnitudes below this are shown at -360 dB (a zero would make the axis infinite). */
const MAG_FLOOR = 1e-18;
const DEG = 180 / Math.PI;

/** Whether an option line (`# GHz S MA R 50`): every token a unit, parameter, format or `R <number>`; two at least. */
function isOptionLine(line: string): boolean {
  let s = line.trim();
  if (s.charCodeAt(0) !== 35) return false;
  const bang = s.indexOf('!');
  if (bang >= 0) s = s.slice(0, bang);
  const toks = s.slice(1).trim().toLowerCase().split(/\s+/);
  if (toks.length < 2 || toks.length > 7) return false;
  let named = 0;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t in UNIT_SCALE || t === 's' || t === 'y' || t === 'z' || t === 'h' || t === 'g') named++;
    else if (t === 'r') {
      if (!Number.isFinite(Number(toks[++i]))) return false;
    } else if (t !== 'db' && t !== 'ma' && t !== 'ri') return false;
  }
  return named > 0;
}

/**
 * Whether text is Touchstone: an `.snp` name, a `[Version]` keyword line, or an option line among the first lines
 * of `head` (a `.ts` file has to say so by its content).
 */
export function looksTouchstone(head: string, filename: string): boolean {
  if (TOUCHSTONE_NAME.test(filename)) return true;
  if (/^[ \t]*\[version\][ \t]+[12]\.\d/im.test(head)) return true;
  let pos = 0;
  for (let k = 0; k < 200 && pos < head.length; k++) {
    let e = head.indexOf('\n', pos);
    if (e < 0) e = head.length;
    const line = head.slice(pos, e);
    pos = e + 1;
    const t = line.trimStart();
    if (t.startsWith('#')) return isOptionLine(t);
    if (t && !t.startsWith('!')) return false;
  }
  return false;
}

/** A growing array of numbers. */
class Nums {
  a = new Float64Array(4096);
  n = 0;
  push(v: number): void {
    if (this.n === this.a.length) {
      const b = new Float64Array(this.a.length * 2);
      b.set(this.a);
      this.a = b;
    }
    this.a[this.n++] = v;
  }
}

const VENDORS: [RegExp, string][] = [
  [/rohde/i, 'Rohde & Schwarz'],
  [/keysight/i, 'Keysight'],
  [/agilent/i, 'Agilent'],
  [/hewlett/i, 'Hewlett-Packard'],
  [/anritsu/i, 'Anritsu'],
  [/copper\s*mountain/i, 'Copper Mountain'],
  [/pico/i, 'Pico Technology'],
  [/siglent/i, 'Siglent'],
  [/tektronix/i, 'Tektronix'],
];
const RS_FAMILY = /^(ZNB|ZNA|ZNLE|ZNL|ZNC|ZND|ZVA|ZVB|ZVL|ZVT|ZVR|ZNH|ZVH)/i;

/** An instrument named by a comment: an `*IDN?` answer (`Vendor,Model,Serial,Firmware`) or a vendor's own line. */
function instrumentFrom(comments: readonly string[]): InstrumentInfo | undefined {
  let found: InstrumentInfo | undefined;
  for (const c of comments) {
    const idn = c.split(',');
    if (idn.length === 4 && idn[1].trim()) {
      const vendor = VENDORS.find(([re]) => re.test(idn[0]));
      if (vendor) {
        const model = idn[1].trim();
        const fam = vendor[1] === 'Rohde & Schwarz' ? RS_FAMILY.exec(model) : null;
        return { vendor: vendor[1], family: fam ? fam[1].toUpperCase() : undefined, model, serial: idn[2].trim(), firmware: idn[3].trim() };
      }
    }
    if (!found) {
      if (/picovna/i.test(c)) found = { vendor: 'Pico Technology', family: 'PicoVNA' };
      else if (/rohde\s*&\s*schwarz.*network analy[sz]er/i.test(c)) found = { vendor: 'Rohde & Schwarz' };
      else {
        const rs = /^\s*(ZV[A-Z]|ZN[A-Z]+)\b/.exec(c);
        if (rs && /\d/.test(c)) found = { vendor: 'Rohde & Schwarz', family: rs[1].toUpperCase() };
      }
    }
  }
  return found;
}

/** The unit of entry (i, j) (1-based) of a parameter matrix; '' for dimensionless. */
function entryUnit(p: TouchstoneParameter, i: number, j: number): string {
  if (p === 'Z') return 'Ω';
  if (p === 'Y') return 'S';
  if (p === 'H') return i === 1 && j === 1 ? 'Ω' : i === 2 && j === 2 ? 'S' : '';
  if (p === 'G') return i === 1 && j === 1 ? 'S' : i === 2 && j === 2 ? 'Ω' : '';
  return '';
}

/** Parse a Touchstone file (`.s1p` … `.s99p`, `.ts`, or text with an option line). */
export function parseTouchstoneText(text: string, filename: string, options: ParseOptions = {}): WaveformDataset {
  const extMatch = /\.s(\d{1,2})p$/i.exec(filename);
  const extPorts = extMatch ? Number.parseInt(extMatch[1], 10) : 0;
  let freqUnit = 'ghz';
  let param: TouchstoneParameter = 'S';
  let fmt: TouchstoneDataFormat = 'MA';
  let optionR = 50;
  let sawOption = false;
  let version = '1.x';
  let v2 = false;
  let kwPorts = 0;
  let order: '12_21' | '21_12' | '' = '';
  let nFreqKw = -1;
  let nNoiseKw = -1;
  let matrix: MatrixFormat = 'Full';
  let mixedMode = '';
  let reference: number[] | null = null;
  let refOpen = false;
  let inInfo = false;
  let section: 'net' | 'noise' = 'net';
  const net = new Nums();
  const noise = new Nums();
  const comments: string[] = [];
  const otherKeywords: string[] = [];
  const lim = waveformLimits();
  /** First line, ≥ 1, of every data line in the network section and its token count (v1 port count, noise split). */
  const lineFirst = new Nums();
  const lineCount = new Nums();

  const len = text.length;
  let pos = 0;
  let lineNo = 0;
  let nextBang = text.indexOf('!');
  while (pos < len) {
    let end = text.indexOf('\n', pos);
    if (end < 0) end = len;
    const lineStart = pos;
    pos = end + 1;
    lineNo++;
    let stop = end;
    if (nextBang >= 0 && nextBang < lineStart) nextBang = text.indexOf('!', lineStart);
    const bang = nextBang;
    if (bang >= 0 && bang < end) {
      if (comments.length < 24) {
        const c = text.slice(bang + 1, end).trim();
        if (c && !/^[-=*!\s]*$/.test(c)) comments.push(c);
      }
      stop = bang;
    }
    // Skip leading blanks.
    let s = lineStart;
    while (s < stop) {
      const ch = text.charCodeAt(s);
      if (ch !== 32 && ch !== 9 && ch !== 13 && ch !== 12) break;
      s++;
    }
    if (s >= stop) continue;
    const c0 = text.charCodeAt(s);
    if (c0 === 91 /* [ */) {
      const close = text.indexOf(']', s);
      if (close < 0 || close > stop) throw new Error(`Touchstone line ${lineNo}: a keyword without its closing "]".`);
      const kw = text.slice(s + 1, close).trim().toLowerCase().replace(/\s+/g, ' ');
      const rest = text.slice(close + 1, stop).trim();
      refOpen = false;
      if (inInfo) {
        if (kw === 'end information') inInfo = false;
        continue;
      }
      switch (kw) {
        case 'version':
          version = rest.split(/\s+/)[0] || '2.0';
          v2 = version.startsWith('2');
          break;
        case 'number of ports': {
          const n = Number(rest);
          if (!Number.isInteger(n) || n < 1) throw new Error(`Touchstone line ${lineNo}: [Number of Ports] "${rest.slice(0, 40)}" is not a port count.`);
          checkCount('channels', 2 * n * n, lim.maxChannels);
          kwPorts = n;
          break;
        }
        case 'two-port data order':
          if (/^12_21$/i.test(rest)) order = '12_21';
          else if (/^21_12$/i.test(rest)) order = '21_12';
          else throw new Error(`Touchstone line ${lineNo}: [Two-Port Data Order] must be 12_21 or 21_12, not "${rest.slice(0, 40)}".`);
          break;
        case 'number of frequencies':
        case 'number of noise frequencies': {
          const n = Number(rest);
          if (!Number.isInteger(n) || n < 0) throw new Error(`Touchstone line ${lineNo}: [${kw}] "${rest.slice(0, 40)}" is not a count.`);
          checkCount('rows', n, lim.maxRows);
          if (kw === 'number of frequencies') nFreqKw = n;
          else nNoiseKw = n;
          break;
        }
        case 'matrix format': {
          const m = rest.toLowerCase();
          matrix = m === 'lower' ? 'Lower' : m === 'upper' ? 'Upper' : m === 'full' ? 'Full' : (() => {
            throw new Error(`Touchstone line ${lineNo}: [Matrix Format] must be Full, Lower or Upper, not "${rest.slice(0, 40)}".`);
          })();
          break;
        }
        case 'reference':
          reference = [];
          for (const t of rest.split(/\s+/)) if (t) reference.push(Number(t));
          refOpen = kwPorts > 0 && reference.length < kwPorts;
          break;
        case 'mixed-mode order':
          mixedMode = rest;
          break;
        case 'begin information':
          inInfo = true;
          break;
        case 'network data':
          section = 'net';
          break;
        case 'noise data':
          section = 'noise';
          break;
        case 'end':
          pos = len;
          break;
        default:
          if (otherKeywords.length < 8) otherKeywords.push(kw);
      }
      continue;
    }
    if (inInfo) continue;
    if (c0 === 35 /* # */) {
      refOpen = false;
      if (sawOption) continue; // only the first option line counts
      sawOption = true;
      const toks = text.slice(s + 1, stop).trim().toLowerCase().split(/\s+/);
      for (let i = 0; i < toks.length; i++) {
        const t = toks[i];
        if (!t) continue;
        if (t in UNIT_SCALE) freqUnit = t;
        else if (t === 's' || t === 'y' || t === 'z' || t === 'h' || t === 'g') param = t.toUpperCase() as TouchstoneParameter;
        else if (t === 'db' || t === 'ma' || t === 'ri') fmt = t.toUpperCase() as TouchstoneDataFormat;
        else if (t === 'r') {
          const r = Number(toks[++i]);
          if (!Number.isFinite(r) || r <= 0) throw new Error(`Touchstone line ${lineNo}: the reference resistance "${toks[i] ?? ''}" is not a positive number.`);
          optionR = r;
        } else throw new Error(`Touchstone line ${lineNo}: "${t.slice(0, 20)}" is not an option-line word.`);
      }
      continue;
    }
    // A line of numbers.
    const target = refOpen ? null : section === 'net' ? net : noise;
    const before = target ? target.n : 0;
    let i = s;
    while (i < stop) {
      let ch = text.charCodeAt(i);
      if (ch === 32 || ch === 9 || ch === 13 || ch === 12) {
        i++;
        continue;
      }
      const t0 = i;
      while (i < stop) {
        ch = text.charCodeAt(i);
        if (ch === 32 || ch === 9 || ch === 13 || ch === 12) break;
        i++;
      }
      const tok = text.slice(t0, i);
      const v = Number(tok);
      if (v - v !== 0) {
        throw new Error(`Touchstone line ${lineNo}: "${tok.slice(0, 40)}" is not a number.`);
      }
      if (target) target.push(v);
      else (reference as number[]).push(v);
    }
    if (refOpen) {
      refOpen = (reference as number[]).length < kwPorts;
      continue;
    }
    if (target === net && net.n > before) {
      lineFirst.push(before);
      lineCount.push(net.n - before);
    }
  }

  // Port count: the keyword, the name, else the record length (a record starts at a line with an odd count).
  let ports = kwPorts || extPorts;
  if (!ports) {
    const firsts: number[] = [];
    for (let k = 0; k < lineCount.n && firsts.length < 2; k++) if (lineCount.a[k] % 2 === 1) firsts.push(lineFirst.a[k]);
    const recLen = firsts.length === 2 ? firsts[1] - firsts[0] : net.n;
    const p = Math.round(Math.sqrt((recLen - 1) / 2));
    if (p < 1 || 1 + 2 * p * p !== recLen) throw new Error('Touchstone: the port count could not be worked out (no [Number of Ports], no .snp name, and the rows do not form a square matrix).');
    ports = p;
  }
  if (kwPorts && extPorts && kwPorts !== extPorts) throw new Error(`Touchstone: [Number of Ports] says ${kwPorts}, the name .s${extPorts}p says ${extPorts}.`);
  checkCount('channels', 2 * ports * ports, lim.maxChannels);
  if ((param === 'H' || param === 'G') && ports !== 2) throw new Error(`Touchstone: ${param}-parameters are for 2-ports only, the file has ${ports}.`);
  if (matrix !== 'Full' && !v2) matrix = 'Full';
  const entries = matrix === 'Full' ? ports * ports : (ports * (ports + 1)) / 2;
  const recLen = 1 + 2 * entries;

  // Records; a 2-port noise block of version 1 starts where the frequency stops increasing.
  let recs = Math.floor(net.n / recLen);
  const warnings: string[] = [];
  let noiseStart = -1;
  if (ports === 2 && !v2) {
    for (let k = 1; k < recs; k++) {
      if (net.a[k * recLen] <= net.a[(k - 1) * recLen]) {
        noiseStart = k * recLen;
        recs = k;
        break;
      }
    }
  }
  let noisePts = 0;
  let noiseLo = NaN;
  let noiseHi = NaN;
  if (noiseStart >= 0 || noise.n > 0) {
    const src = noiseStart >= 0 ? net.a.subarray(noiseStart, net.n) : noise.a.subarray(0, noise.n);
    noisePts = Math.floor(src.length / 5);
    if (noisePts > 0) {
      noiseLo = src[0];
      noiseHi = src[(noisePts - 1) * 5];
    }
  } else if (net.n % recLen !== 0) {
    warnings.push(`The last ${net.n % recLen} value(s) do not make a whole frequency point and were left out.`);
  }
  if (nFreqKw >= 0 && nFreqKw !== recs) {
    if (nFreqKw < recs) recs = nFreqKw;
    warnings.push(`[Number of Frequencies] says ${nFreqKw}; ${recs} point(s) were read.`);
  }
  if (recs < 2) throw new Error(`Touchstone file contains fewer than 2 frequency points (${recs}).`);
  checkCount('rows', recs, lim.maxRows);
  checkValues(recs, 1 + 2 * ports * ports);

  // References: per port ([Reference]) or the option line's R for every port.
  let refs: number[];
  if (reference && reference.length > 0) {
    if (reference.length !== ports) throw new Error(`Touchstone: [Reference] has ${reference.length} value(s) for ${ports} port(s).`);
    refs = reference;
  } else refs = new Array<number>(ports).fill(optionR);

  // Offset of entry (i, j) (0-based) in a record's values.
  const offset = (i: number, j: number): number => {
    if (matrix === 'Full') {
      if (ports === 2 && order !== '12_21') return j * 2 + i; // 11 21 12 22
      return i * ports + j;
    }
    let r = i;
    let c = j;
    if (matrix === 'Lower' ? c > r : c < r) {
      r = j;
      c = i;
    }
    return matrix === 'Lower' ? (r * (r + 1)) / 2 + c : r * ports - (r * (r - 1)) / 2 + (c - r);
  };

  const scale = UNIT_SCALE[freqUnit];
  const data = net.a;
  const x = new Float64Array(recs);
  for (let k = 0; k < recs; k++) x[k] = data[k * recLen] * scale;

  const runLabel = options.runLabel || basenameNoExt(filename);
  const channels: WaveformChannel[] = [];
  const pairs: [number, number][] = [];
  if (ports === 2) pairs.push([0, 0], [1, 0], [0, 1], [1, 1]);
  else for (let i = 0; i < ports; i++) for (let j = 0; j < ports; j++) pairs.push([i, j]);
  const sep = ports > 9 ? '_' : '';
  for (const [i, j] of pairs) {
    const label = `${param}${i + 1}${sep}${j + 1}`;
    const unit = entryUnit(param, i + 1, j + 1);
    const asDb = param === 'S' || unit === '';
    // Version 1 Z, Y, H, G are normalised to R: Z·R, Y/R (H11, G22 impedances; H22, G11 admittances).
    let k = 1;
    if (!v2 && !asDb) k = unit === 'Ω' ? optionR : 1 / optionR;
    const mag = new Float64Array(recs);
    const ang = new Float64Array(recs);
    const o = 1 + 2 * offset(i, j);
    if (fmt === 'RI') {
      for (let n = 0, p = o; n < recs; n++, p += recLen) {
        const re = data[p];
        const im = data[p + 1];
        const m = Math.hypot(re, im);
        mag[n] = asDb ? 20 * Math.log10(m > MAG_FLOOR ? m : MAG_FLOOR) : m * k;
        ang[n] = Math.atan2(im, re) * DEG;
      }
    } else if (fmt === 'MA') {
      for (let n = 0, p = o; n < recs; n++, p += recLen) {
        const m = data[p];
        const a = m < 0 ? -m : m;
        mag[n] = asDb ? 20 * Math.log10(a > MAG_FLOOR ? a : MAG_FLOOR) : a * k;
        ang[n] = m < 0 ? data[p + 1] + 180 : data[p + 1];
      }
    } else {
      for (let n = 0, p = o; n < recs; n++, p += recLen) {
        mag[n] = asDb ? data[p] : 10 ** (data[p] / 20) * k;
        ang[n] = data[p + 1];
      }
    }
    const magUnit = asDb ? 'dB' : unit;
    channels.push({ id: makeWaveformId('ch', `${runLabel}:${label}:${asDb ? 'dB' : 'mag'}`), name: `${label} [${asDb ? 'dB' : unit}]`, unit: magUnit, kind: 'analog', values: mag, group: runLabel });
    channels.push({ id: makeWaveformId('ch', `${runLabel}:${label}:deg`), name: `${label} [deg]`, unit: 'deg', kind: 'analog', values: ang, group: runLabel });
  }

  if (noisePts > 0) {
    warnings.push(`The file's noise parameters (${noisePts} point(s), ${String(noiseLo * scale)} to ${String(noiseHi * scale)} Hz) are not plotted: they have frequencies of their own.`);
  }
  if (nNoiseKw >= 0 && nNoiseKw !== noisePts) warnings.push(`[Number of Noise Frequencies] says ${nNoiseKw}; the file has ${noisePts}.`);

  const fields: SourceField[] = [
    sourceField('Version', v2 ? version : '1.x'),
    sourceField('Parameter', param),
    sourceField('Data format', fmt),
    sourceField('Frequency unit', UNIT_NAME[freqUnit]),
    sourceField('Ports', ports),
    sourceField('Reference', refs.every((r) => r === refs[0]) ? String(refs[0]) : refs.join(', '), 'Ω'),
    sourceField('Frequencies', recs),
  ];
  if (ports === 2) fields.push(sourceField('Two-port data order', order === '12_21' ? '12_21' : '21_12'));
  if (v2) fields.push(sourceField('Matrix format', matrix));
  if (param !== 'S') fields.push(sourceField('Normalised', v2 ? 'no (version 2.0)' : `to R = ${optionR} Ω (version 1), shown de-normalised`));
  if (mixedMode) fields.push(sourceField('Mixed-mode order', mixedMode));
  if (noisePts > 0) fields.push(sourceField('Noise data', `${noisePts} point(s), not plotted`));
  if (otherKeywords.length) fields.push(sourceField('Other keywords', otherKeywords.join(', ')));
  for (let c = 0; c < comments.length && c < 6; c++) fields.push(sourceField('Comment', comments[c]));
  const instrument = instrumentFrom(comments);

  return {
    id: options.id || makeWaveformId('ds', `${filename}:${recs}`),
    name: filename,
    runLabel,
    format: 'touchstone',
    x,
    xName: 'Frequency',
    xUnit: 'Hz',
    xLogDefault: true,
    channels,
    warnings,
    sourceInfo: sourceInfo('touchstone', fields, { ...(instrument ? { instrument } : {}), dataFormat: fmt }),
  };
}
