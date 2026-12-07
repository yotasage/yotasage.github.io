/**
 * The ASCII export of Rohde & Schwarz vector network analysers (ZNB user manual 4.4.2.2, notes-N1d section 3.7,
 * N1d-5): a header line `freq;reTrc1_S21;imTrc1_S21;…;` (stimulus `freq`, `power`, `time` or `trigger`, then per
 * trace `re`/`im`, `mag`/`ang` or `db`/`ang` + the trace name), separator `;` `,` tab or space, decimal point or
 * comma, and a separator ending every line. Recognised by its header line (test T6); trace pairs become `<trace>
 * [dB]` and `[deg]` as Touchstone's S-parameters do (impedance traces `Z…` in Ω, admittance traces `Y…` in S), a
 * single formatted column stays one trace. VNA sweeps are small, so the text is read whole.
 */

import { checkCount, checkValues, waveformLimits } from './limits';
import { InstrumentInfo, SourceField, sourceField, sourceInfo } from './sourceInfo';
import { ParseOptions, WaveformChannel, WaveformDataset, basenameNoExt, makeWaveformId } from './types';

const STIMULUS = /^(freq|power|time|trigger)([;,\t ])/;
const PART = /^(re|im|mag|ang|db)(.+)$/;
const STIM_AXIS: Record<string, [string, string]> = { freq: ['Frequency', 'Hz'], power: ['Power', 'dBm'], time: ['Time', 's'], trigger: ['Trigger', ''] };
/** Lines before the header line that are looked at (and kept as header fields). */
const MAX_PRE = 16;
const MAG_FLOOR = 1e-18;
const DEG = 180 / Math.PI;

interface ZnbHeader {
  /** Index of the header line among the lines of the text. */
  line: number;
  sep: string;
  names: string[];
  pre: string[];
}

function splitFields(line: string, sep: string): string[] {
  const parts = sep === ' ' ? line.trim().split(/ +/) : line.split(sep);
  while (parts.length && parts[parts.length - 1].trim() === '') parts.pop();
  return parts;
}

/** The header line of an R&S VNA ASCII export among the first lines of `head`, or null. */
function findHeader(head: string): ZnbHeader | null {
  const lines = head.split('\n', MAX_PRE + 1);
  const pre: string[] = [];
  for (let i = 0; i < lines.length && i <= MAX_PRE; i++) {
    const raw = lines[i].replace(/\r$/, '');
    const m = STIMULUS.exec(raw.trimStart());
    if (m) {
      const sep = m[2];
      const t = raw.trimStart();
      if (t[t.length - 1] !== sep && !(sep === ' ' && /\s$/.test(raw))) return null;
      const names = splitFields(t, sep).map((n) => n.trim());
      if (names.length < 2) return null;
      let paired = false;
      for (let k = 1; k < names.length; k++) {
        const a = PART.exec(names[k]);
        if (!a) continue;
        const b = k + 1 < names.length ? PART.exec(names[k + 1]) : null;
        if (b && a[2] === b[2] && ((a[1] === 're' && b[1] === 'im') || ((a[1] === 'mag' || a[1] === 'db') && b[1] === 'ang'))) paired = true;
      }
      return paired ? { line: i, sep, names, pre } : null;
    }
    if (raw.trim()) pre.push(raw.trim());
    // A line of numbers before the header: not this format.
    if (/^[\s\d.,;eE+-]+$/.test(raw) && /\d/.test(raw)) return null;
  }
  return null;
}

/** Whether `head` (the start of a text) is an R&S VNA ASCII export (test T6). */
export function isZnbCsv(head: string): boolean {
  return findHeader(head) !== null;
}

/** `Trc1_S21` → `Trc1 S21`; `Mem2[Trc1]_S21` → `Mem2[Trc1] S21`. */
function traceLabel(rest: string): { label: string; meas: string } {
  const u = rest.lastIndexOf('_');
  return u > 0 ? { label: `${rest.slice(0, u)} ${rest.slice(u + 1)}`, meas: rest.slice(u + 1) } : { label: rest, meas: rest };
}

/** Parse an R&S VNA ASCII export (`.csv`). */
export function parseZnbCsv(text: string, filename: string, options: ParseOptions = {}): WaveformDataset {
  const h = findHeader(text.slice(0, 1 << 16));
  if (!h) throw new Error('Not a Rohde & Schwarz VNA ASCII export: no "freq;re…;im…;" header line.');
  const lim = waveformLimits();
  const { sep, names } = h;
  const cols = names.length;
  checkCount('channels', cols, lim.maxChannels);
  const stim = /^(\w+)/.exec(names[0])?.[1] ?? 'freq';
  const [xName, xUnit] = STIM_AXIS[stim] ?? ['X', ''];

  // Body: columns into growing arrays; decimal comma when the separator is not a comma and a field has one.
  let cap = 1024;
  let data: Float64Array[] = Array.from({ length: cols }, () => new Float64Array(cap));
  let rows = 0;
  let bad = 0;
  let dc: boolean | null = sep === ',' ? false : null;
  let pos = 0;
  for (let i = 0; i <= h.line; i++) {
    const e = text.indexOf('\n', pos);
    pos = e < 0 ? text.length : e + 1;
  }
  const len = text.length;
  while (pos < len) {
    let end = text.indexOf('\n', pos);
    if (end < 0) end = len;
    const line = text.slice(pos, end);
    pos = end + 1;
    if (!line.trim()) continue;
    const f = splitFields(line, sep);
    if (f.length !== cols) {
      bad++;
      continue;
    }
    if (dc === null) dc = f.some((t) => t.indexOf(',') >= 0);
    if (rows === cap) {
      checkCount('rows', rows + 1, lim.maxRows);
      cap *= 2;
      data = data.map((a) => {
        const b = new Float64Array(cap);
        b.set(a);
        return b;
      });
    }
    let ok = true;
    for (let c = 0; c < cols; c++) {
      const t = f[c].trim();
      const v = Number(dc ? t.replace(',', '.') : t);
      if (t === '' || v - v !== 0) {
        ok = false;
        break;
      }
      data[c][rows] = v;
    }
    if (ok) rows++;
    else bad++;
  }
  if (rows < 2) throw new Error('The R&S VNA export has fewer than 2 data rows.');
  checkCount('rows', rows, lim.maxRows);
  checkValues(rows, cols);

  const runLabel = options.runLabel || basenameNoExt(filename);
  const channels: WaveformChannel[] = [];
  let traces = 0;
  const push = (label: string, kind: string, unit: string, values: Float64Array) => {
    channels.push({ id: makeWaveformId('ch', `${runLabel}:${label}:${kind}`), name: `${label} [${unit || kind}]`, unit, kind: 'analog', values, group: runLabel });
  };
  for (let k = 1; k < cols; k++) {
    const a = PART.exec(names[k]);
    const b = k + 1 < cols ? PART.exec(names[k + 1]) : null;
    const pair = a && b && a[2] === b[2] ? (a[1] === 're' && b[1] === 'im' ? 'RI' : (a[1] === 'mag' || a[1] === 'db') && b[1] === 'ang' ? (a[1] === 'db' ? 'DB' : 'MA') : null) : null;
    if (!a || !pair) {
      push(names[k] || `col_${k}`, 'value', '', data[k].slice(0, rows));
      traces++;
      continue;
    }
    const { label, meas } = traceLabel(a[2]);
    const unit = /^Z/i.test(meas) ? 'Ω' : /^Y/i.test(meas) ? 'S' : '';
    const p = data[k];
    const q = data[k + 1];
    const mag = new Float64Array(rows);
    const ang = new Float64Array(rows);
    for (let n = 0; n < rows; n++) {
      let m: number;
      if (pair === 'RI') {
        m = Math.hypot(p[n], q[n]);
        ang[n] = Math.atan2(q[n], p[n]) * DEG;
      } else {
        m = pair === 'DB' ? 10 ** (p[n] / 20) : p[n];
        ang[n] = q[n];
      }
      mag[n] = unit ? m : pair === 'DB' ? p[n] : 20 * Math.log10(m > MAG_FLOOR ? m : MAG_FLOOR);
    }
    push(label, unit ? 'mag' : 'dB', unit || 'dB', mag);
    push(label, 'deg', 'deg', ang);
    traces++;
    k++;
  }

  const warnings: string[] = [];
  if (bad > 0) warnings.push(`Skipped ${bad} line(s) that did not have ${cols} numbers.`);
  const pre = h.pre.join(' ');
  const fam = /\b(ZNA|ZNB|ZNC|ZND|ZNL|ZNLE|ZVA|ZVB|ZVT|ZVL)\b/.exec(pre);
  const instrument: InstrumentInfo = { vendor: 'Rohde & Schwarz', family: fam ? fam[1] : 'ZNB' };
  const sepName = sep === ';' ? 'semicolon' : sep === ',' ? 'comma' : sep === '\t' ? 'tab' : 'space';
  const fields: SourceField[] = [
    sourceField('Layout', 'R&S VNA ASCII export'),
    sourceField('Stimulus', stim, xUnit),
    sourceField('Separator', sepName),
    sourceField('Decimal comma', dc ? 'yes' : 'no'),
    sourceField('Traces', traces),
    sourceField('Points', rows),
    sourceField('Column names', names.join(', ')),
  ];
  for (let i = 0; i < h.pre.length && i < 8; i++) fields.push(sourceField('Header', h.pre[i]));
  return {
    id: options.id || makeWaveformId('ds', `${filename}:${rows}`),
    name: filename,
    runLabel,
    format: 'csv',
    x: data[0].slice(0, rows),
    xName,
    xUnit,
    xLogDefault: stim === 'freq',
    channels,
    warnings,
    sourceInfo: sourceInfo('rsZnbCsv', fields, { instrument }),
  };
}
