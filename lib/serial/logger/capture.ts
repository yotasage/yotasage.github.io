// Captures (D6, D8, D26): values taken from a line become a logger's columns. A regex capture maps its groups to
// columns (named groups by default, in the order they appear; numbered groups `g1`… when it has no names); a group
// named `devtime` is the device's own time (D8: seconds, ms or h:mm:ss) and not a column. A values capture reads
// lines of comma, space or tab separated numbers and the Arduino plotter's `name:value` pairs (also `name=value`)
// without a regex (D26). Each `exec` fills reused arrays: the text of each column as it was on the line (so a CSV
// keeps `31.20` as sent) and its number (NaN when it is not one). A logger holds a list of captures (U2a, R19, D360):
// one is used as it is; several are joined by CaptureList, whose row is made by a line any of them matches. V1a
// (D521, D522, D532): a column may have a `read` (hex, binary, h:mm:ss) and modifiers, run after the match by
// mods.ts when it is loaded (`registerMods`); a capture with none is the same as before.

import type { RuleStep } from './rule';

export type ColumnType = 'auto' | 'number' | 'text';

/** V1a (R25, D521): a modifier on a captured value, run in order after the match by mods.ts (`modValue`). */
export type ValueMod =
  | { kind: 'lower' }
  | { kind: 'upper' }
  | { kind: 'trim' }
  /** Every occurrence of `find` (plain text, case as typed) becomes `with`. */
  | { kind: 'replace'; find: string; with: string }
  /** number × factor ÷ div + offset. */
  | { kind: 'scale'; factor: number; div?: number; offset?: number }
  /** A text equal to one of the words (case and spaces around ignored) becomes its number: `ON` → 1. */
  | { kind: 'words'; words: readonly { text: string; value: number }[] }
  /** The number rounded to `places` decimals, written with exactly that many. */
  | { kind: 'decimals'; places: number };

/** V1a (D522): how a column's number is read from its text: hex (`0x` optional), binary (`0b` optional), h:mm:ss in seconds. */
export type NumberRead = 'hex' | 'binary' | 'hms';

export interface ColumnSpec {
  name: string;
  /** Group name or number; default: the group called `name`. */
  group?: string | number;
  /** `auto` (default): a number when the text is one; `text`: never read as a number. */
  type?: ColumnType;
  unit?: string;
  /** V1a: how the number is read (default: a decimal or `0x` hex number, `toNumber`). */
  read?: NumberRead;
  /** V1a: modifiers run on the value after the match, in order. */
  mods?: readonly ValueMod[];
}

export type DeviceTimeFormat = 'seconds' | 'ms' | 'hms';

export interface RegexCaptureSpec {
  kind: 'regex';
  pattern: string;
  caseSensitive?: boolean;
  columns?: readonly ColumnSpec[];
  /** Format of the `devtime` group; default: hms when it holds a colon, else seconds. */
  deviceTime?: DeviceTimeFormat;
  /** BL666 (D731): include and exclude steps of the capture's own: it reads only the lines that pass them (absent:
   * every line). Applied by mods.ts, as `as` and `units` are. */
  lines?: readonly RuleStep[];
}

export interface ValuesCaptureSpec {
  kind: 'values';
  /** Column names: labels, or `v1`, `v2`… for unlabelled values by position; default: those of the first line. */
  names?: readonly string[];
  /** V1a: modifiers of the values named (V1b: by their column names, `as` when given). */
  mods?: readonly { name: string; mods: readonly ValueMod[] }[];
  /** V1b (D545): the column of each of `names` by position, when it is not the label itself (a value renamed in
   * serial.captures) and its unit. Applied by mods.ts (the worker), as modifiers are (D532). */
  as?: readonly string[];
  units?: readonly string[];
  /** BL666: as in RegexCaptureSpec. */
  lines?: readonly RuleStep[];
}

export type CaptureSpec = RegexCaptureSpec | ValuesCaptureSpec;

export interface CaptureColumn {
  name: string;
  type: ColumnType;
  unit: string;
}

export interface Capture {
  readonly columns: readonly CaptureColumn[];
  /** Column texts of the last `exec` that returned true ('' for a column the line lacked). */
  readonly texts: string[];
  /** Column numbers of the last `exec` (NaN when not a number). */
  readonly nums: Float64Array;
  /** Device time in seconds from the last `exec`, NaN when none. */
  devTime: number;
  exec(text: string): boolean;
}

/** A decimal (optionally signed, with exponent) or hex number as text. */
export const NUMBER = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$|^[-+]?0[xX][0-9a-fA-F]+$/;
/** A number literal JSON accepts as it is. */
export const JSON_NUMBER = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][-+]?\d+)?$/;

export function toNumber(text: string | undefined): number {
  if (text === undefined || !NUMBER.test(text)) return NaN;
  const c = text.charCodeAt(0);
  // Number() rejects a signed hex literal; handle the sign ourselves.
  if ((c === 45 || c === 43) && (text.charCodeAt(2) | 32) === 120) return (c === 45 ? -1 : 1) * Number(text.slice(1));
  return Number(text);
}

/** Group names of a regex source by group number (index 0, the whole match, and unnamed groups: null). */
export function regexGroups(source: string): (string | null)[] {
  const names: (string | null)[] = [null];
  let inClass = false;
  for (let i = 0; i < source.length; i++) {
    const c = source.charCodeAt(i);
    if (c === 92) {
      i++;
      continue;
    }
    if (inClass) {
      if (c === 93) inClass = false;
      continue;
    }
    if (c === 91) inClass = true;
    else if (c === 40) {
      if (source.charCodeAt(i + 1) !== 63) names.push(null);
      else if (source.charCodeAt(i + 2) === 60) {
        const d = source.charCodeAt(i + 3);
        if (d !== 61 && d !== 33) names.push(source.slice(i + 3, source.indexOf('>', i + 3)));
      }
    }
  }
  return names;
}

/** Seconds from a device time text. */
export function parseDeviceTime(text: string | undefined, format?: DeviceTimeFormat): number {
  if (text === undefined || text === '') return NaN;
  const f = format ?? (text.includes(':') ? 'hms' : 'seconds');
  if (f === 'seconds') return toNumber(text);
  if (f === 'ms') return toNumber(text) / 1000;
  let s = 0;
  for (const part of text.split(':')) {
    const v = toNumber(part);
    if (Number.isNaN(v)) return NaN;
    s = s * 60 + v;
  }
  return s;
}

/**
 * A source's device-time rule (D8): a regex with a `devtime` group (seconds, ms or h:mm:ss) or with groups `h`, `m`,
 * `s` and `ms` (each optional). `read` gives seconds or NaN.
 */
export class DeviceTimeRule {
  private readonly re: RegExp;
  private readonly dev: number;
  private readonly parts: number[];

  constructor(pattern: string, private readonly format?: DeviceTimeFormat) {
    this.re = new RegExp(pattern);
    const g = regexGroups(pattern);
    this.dev = g.indexOf('devtime');
    this.parts = ['h', 'm', 's', 'ms'].map((n) => g.indexOf(n));
  }

  read(text: string): number {
    const m = this.re.exec(text);
    if (m === null) return NaN;
    if (this.dev > 0) return parseDeviceTime(m[this.dev], this.format);
    const [h, mi, s, ms] = this.parts;
    let any = false;
    let t = 0;
    const add = (i: number, k: number): void => {
      if (i > 0 && m[i] !== undefined) {
        any = true;
        t += Number(m[i]) * k;
      }
    };
    add(h, 3600);
    add(mi, 60);
    add(s, 1);
    add(ms, 0.001);
    return any ? t : NaN;
  }
}

class RegexCapture implements Capture {
  readonly columns: CaptureColumn[];
  readonly texts: string[];
  readonly nums: Float64Array;
  devTime = NaN;
  private readonly re: RegExp;
  private readonly index: Int32Array;
  private readonly isText: Uint8Array;
  private readonly dev: number;

  constructor(private readonly spec: RegexCaptureSpec, private readonly keep = false) {
    this.re = new RegExp(spec.pattern, spec.caseSensitive === false ? 'i' : '');
    let names = regexGroups(spec.pattern);
    const count = (new RegExp(`${spec.pattern}|`).exec('') as RegExpExecArray).length - 1;
    if (names.length - 1 !== count) names = [null, ...Array.from({ length: count }, () => null)];
    this.dev = names.indexOf('devtime');
    let cols: ColumnSpec[];
    if (spec.columns && spec.columns.length > 0) cols = [...spec.columns];
    else {
      cols = [];
      for (let i = 1; i < names.length; i++) if (names[i] !== null && names[i] !== 'devtime') cols.push({ name: names[i] as string, group: i });
      if (cols.length === 0) for (let i = 1; i < names.length; i++) if (i !== this.dev) cols.push({ name: `g${i}`, group: i });
      if (cols.length === 0) cols.push({ name: 'match', group: 0 });
    }
    this.columns = cols.map((c) => ({ name: c.name, type: c.type ?? 'auto', unit: c.unit ?? '' }));
    this.index = Int32Array.from(cols, (c) => {
      const g = c.group ?? c.name;
      const i = typeof g === 'number' ? g : names.indexOf(g);
      if (i < 0 || i > count) throw new SyntaxError(`The regex has no group ${typeof g === 'number' ? g : `“${g}”`}.`);
      return i;
    });
    this.isText = Uint8Array.from(cols, (c) => (c.type === 'text' ? 1 : 0));
    this.texts = cols.map(() => '');
    this.nums = new Float64Array(cols.length).fill(NaN);
  }

  exec(text: string): boolean {
    const m = this.re.exec(text);
    if (m === null) return false;
    const idx = this.index;
    const keep = this.keep;
    for (let i = 0; i < idx.length; i++) {
      const v = m[idx[i]];
      if (keep && (v === undefined || v === '')) continue;
      this.texts[i] = v ?? '';
      this.nums[i] = this.isText[i] ? NaN : toNumber(v);
    }
    this.devTime = this.dev > 0 ? parseDeviceTime(m[this.dev], this.spec.deviceTime) : NaN;
    return true;
  }
}

const SPLIT = /[\s,]+/;

/**
 * Reads a line of values (D26) into `labels` ('' for an unlabelled value) and `values` (their texts). Returns the
 * number of values, or −1 when a token is neither a number nor a label with a number.
 */
export function readValues(text: string, labels: string[], values: string[]): number {
  labels.length = 0;
  values.length = 0;
  const toks = text.split(SPLIT);
  let bad = false;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t === '') continue;
    if (NUMBER.test(t)) {
      labels.push('');
      values.push(t);
      continue;
    }
    const last = t.charCodeAt(t.length - 1);
    if ((last === 58 || last === 61) && t.length > 1 && i + 1 < toks.length && NUMBER.test(toks[i + 1])) {
      labels.push(t.slice(0, -1));
      values.push(toks[++i]);
      continue;
    }
    let k = t.indexOf(':');
    const e = t.indexOf('=');
    if (k < 0 || (e >= 0 && e < k)) k = e;
    if (k > 0 && NUMBER.test(t.slice(k + 1))) {
      labels.push(t.slice(0, k));
      values.push(t.slice(k + 1));
      continue;
    }
    bad = true;
  }
  return bad ? -1 : values.length;
}

const WIDE_SPACE = /\s/;
/** A character `SPLIT` splits at: a comma or white space (the rare ones beyond ASCII asked of the regex). */
const isSep = (c: number): boolean => c === 32 || c === 44 || (c >= 9 && c <= 13) || (c > 127 && WIDE_SPACE.test(String.fromCharCode(c)));

/**
 * BL628 (D729): `readValues` with where each value stands. Returns the number of values n (−1 for the lines
 * `readValues` gives −1), with their labels in `labels[0..n)` and a [start, end) pair each in `at[0..2n)`; what the
 * lists hold beyond that is left from before (they are not cut, which costs more than the reading of a short line).
 * The same reading token by token as `readValues`, which the logger's path keeps (it makes no positions). For the
 * terminal's marks and the builder's sample: it stops at the first token that is no value, so a line of words costs
 * one token.
 */
export function readValueSpans(text: string, labels: string[], at: number[]): number {
  const len = text.length;
  let p = 0;
  let n = 0;
  for (;;) {
    while (p < len && isSep(text.charCodeAt(p))) p++;
    if (p >= len) return n;
    const from = p;
    while (p < len && !isSep(text.charCodeAt(p))) p++;
    const t = text.slice(from, p);
    // a number starts with a digit, a sign or a point: the regex is asked only then
    const c0 = text.charCodeAt(from);
    if (((c0 >= 48 && c0 <= 57) || c0 === 43 || c0 === 45 || c0 === 46) && NUMBER.test(t)) {
      labels[n] = '';
      at[2 * n] = from;
      at[2 * n++ + 1] = p;
      continue;
    }
    const last = t.charCodeAt(t.length - 1);
    if ((last === 58 || last === 61) && t.length > 1) {
      // a label, then its number as the next token
      let q = p;
      while (q < len && isSep(text.charCodeAt(q))) q++;
      const nf = q;
      while (q < len && !isSep(text.charCodeAt(q))) q++;
      if (q > nf && NUMBER.test(text.slice(nf, q))) {
        labels[n] = t.slice(0, -1);
        at[2 * n] = nf;
        at[2 * n++ + 1] = q;
        p = q;
        continue;
      }
    }
    let k = t.indexOf(':');
    const e = t.indexOf('=');
    if (k < 0 || (e >= 0 && e < k)) k = e;
    if (k > 0 && NUMBER.test(t.slice(k + 1))) {
      labels[n] = t.slice(0, k);
      at[2 * n] = from + k + 1;
      at[2 * n++ + 1] = p;
      continue;
    }
    return -1;
  }
}

class ValuesCapture implements Capture {
  readonly columns: CaptureColumn[] = [];
  texts: string[] = [];
  nums = new Float64Array(0);
  devTime = NaN;
  /** Values whose label is not a column (counted, not written). */
  extra = 0;
  private readonly byName = new Map<string, number>();
  private readonly labels: string[] = [];
  private readonly values: string[] = [];
  private fixed: boolean;

  constructor(spec: ValuesCaptureSpec, private readonly keep = false) {
    this.fixed = !!spec.names && spec.names.length > 0;
    if (this.fixed) this.setColumns(spec.names as readonly string[]);
  }

  private setColumns(names: readonly string[]): void {
    for (const name of names) {
      this.byName.set(name, this.columns.length);
      this.columns.push({ name, type: 'auto', unit: '' });
    }
    this.texts = names.map(() => '');
    this.nums = new Float64Array(names.length).fill(NaN);
  }

  exec(text: string): boolean {
    const n = readValues(text, this.labels, this.values);
    if (n <= 0) return false;
    if (!this.fixed) {
      this.setColumns(this.labels.map((l, k) => l || `v${k + 1}`));
      this.fixed = true;
    }
    const texts = this.texts;
    const nums = this.nums;
    if (!this.keep) {
      for (let i = 0; i < texts.length; i++) {
        texts[i] = '';
        nums[i] = NaN;
      }
    }
    let found = 0;
    for (let k = 0; k < n; k++) {
      const i = this.byName.get(this.labels[k] || `v${k + 1}`);
      if (i === undefined) {
        this.extra++;
        continue;
      }
      texts[i] = this.values[k];
      nums[i] = toNumber(this.values[k]);
      found++;
    }
    return found > 0;
  }
}

/** One capture; `keep` (the logger's "Keep the last value", D362): a column the line gives no value keeps its last. */
export function createCapture(spec: CaptureSpec, keep = false): Capture {
  const c = spec.kind === 'regex' ? new RegexCapture(spec, keep) : new ValuesCapture(spec, keep);
  return modsRunner === null ? c : modsRunner(spec, c);
}

/**
 * V1a (D521, D532): modifiers and reads are run by mods.ts, which registers itself here when it loads (the worker's
 * core and the capture builder import it), so the page's first load does not carry them. Where it is not loaded a
 * capture gives its values as the line has them; a capture with none is the same object as before.
 */
export type ModsRunner = (spec: CaptureSpec, capture: Capture) => Capture;
let modsRunner: ModsRunner | null = null;
export function registerMods(run: ModsRunner): void {
  modsRunner = run;
}

/**
 * Several captures as one (U2a, R19, D360–D363): the columns are the captures' columns in order, a name two captures
 * share being one column (its type and unit from the first that gives them); every capture is tried on each line and
 * the line makes a row when any matched. A shared column takes the value of the first capture in order that matched
 * with one. A column no capture filled is emptied, or keeps its last value with `keep`. The device time is the first
 * matching capture's. Each capture must know its columns when it is made: a values capture needs its names (D361).
 */
class CaptureList implements Capture {
  readonly columns: CaptureColumn[] = [];
  readonly texts: string[];
  readonly nums: Float64Array;
  devTime = NaN;
  private readonly parts: Capture[];
  /** Per capture, the list column of each of its columns. */
  private readonly slots: Int32Array[];
  private readonly matched: Uint8Array;
  private readonly filled: Uint8Array;

  constructor(specs: readonly CaptureSpec[], private readonly keep: boolean) {
    this.parts = specs.map((sp) => createCapture(sp, keep));
    const byName = new Map<string, number>();
    this.slots = this.parts.map((p, n) => {
      if (p.columns.length === 0) throw new SyntaxError(`Capture ${n + 1} reads values without names: name them when a logger has several captures.`);
      return Int32Array.from(p.columns, (c) => {
        let k = byName.get(c.name);
        if (k === undefined) {
          k = this.columns.length;
          byName.set(c.name, k);
          this.columns.push({ ...c });
        } else if (!this.columns[k].unit && c.unit) this.columns[k].unit = c.unit;
        return k;
      });
    });
    this.texts = this.columns.map(() => '');
    this.nums = new Float64Array(this.columns.length).fill(NaN);
    this.matched = new Uint8Array(this.parts.length);
    this.filled = new Uint8Array(this.columns.length);
  }

  exec(text: string): boolean {
    const parts = this.parts;
    const matched = this.matched;
    let any = false;
    for (let n = 0; n < parts.length; n++) {
      const hit = parts[n].exec(text);
      matched[n] = hit ? 1 : 0;
      if (hit) any = true;
    }
    if (!any) return false;
    const texts = this.texts;
    const nums = this.nums;
    const filled = this.filled;
    filled.fill(0);
    let dev = NaN;
    for (let n = 0; n < parts.length; n++) {
      if (matched[n] === 0) continue;
      const p = parts[n];
      const slot = this.slots[n];
      for (let k = 0; k < slot.length; k++) {
        const s = slot[k];
        const v = p.texts[k];
        if (filled[s] === 1 && (v === '' || texts[s] !== '')) continue;
        texts[s] = v;
        nums[s] = p.nums[k];
        filled[s] = 1;
      }
      if (dev !== dev) dev = p.devTime;
    }
    this.devTime = dev;
    if (!this.keep) {
      for (let s = 0; s < filled.length; s++) {
        if (filled[s] === 1) continue;
        texts[s] = '';
        nums[s] = NaN;
      }
    }
    return true;
  }
}

/** A logger's spec as far as captures go: `captures`, or the single `capture` written before U2a (D360). */
export interface CapturesOf {
  captures?: readonly CaptureSpec[];
}

/** The captures of a spec: its list, or the single `capture` older specs hold read as a list of one (D360). */
export function capturesOf(spec: CapturesOf): readonly CaptureSpec[] {
  if (spec.captures) return spec.captures;
  const one = (spec as { capture?: CaptureSpec }).capture;
  return one ? [one] : [];
}

/** A logger's captures as one Capture (null: none); one capture is used as it is, so it costs what it did (D360). */
export function createCaptures(specs: readonly CaptureSpec[], keep = false): Capture | null {
  if (specs.length === 0) return null;
  if (specs.length === 1) return createCapture(specs[0], keep);
  return new CaptureList(specs, keep);
}

/** The editor's check of a capture: null when it works, else the message. */
export function captureError(spec: CaptureSpec): string | null {
  try {
    createCapture(spec);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

/** The check of a logger's captures together (each, then the list: a values capture among several needs names). */
export function capturesError(specs: readonly CaptureSpec[]): string | null {
  try {
    createCaptures(specs);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}
