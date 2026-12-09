// Captures (D6, D8, D26): values taken from a line become a logger's columns. A regex capture maps its groups to
// columns (named groups by default, in the order they appear; numbered groups `g1`… when it has no names); a group
// named `devtime` is the device's own time (D8: seconds, ms or h:mm:ss) and not a column. A values capture reads
// lines of comma, space or tab separated numbers and the Arduino plotter's `name:value` pairs (also `name=value`)
// without a regex (D26). Each `exec` fills reused arrays: the text of each column as it was on the line (so a CSV
// keeps `31.20` as sent) and its number (NaN when it is not one).

export type ColumnType = 'auto' | 'number' | 'text';

export interface ColumnSpec {
  name: string;
  /** Group name or number; default: the group called `name`. */
  group?: string | number;
  /** `auto` (default): a number when the text is one; `text`: never read as a number. */
  type?: ColumnType;
  unit?: string;
}

export type DeviceTimeFormat = 'seconds' | 'ms' | 'hms';

export interface RegexCaptureSpec {
  kind: 'regex';
  pattern: string;
  caseSensitive?: boolean;
  columns?: readonly ColumnSpec[];
  /** Format of the `devtime` group; default: hms when it holds a colon, else seconds. */
  deviceTime?: DeviceTimeFormat;
}

export interface ValuesCaptureSpec {
  kind: 'values';
  /** Column names: labels, or `v1`, `v2`… for unlabelled values by position; default: those of the first line. */
  names?: readonly string[];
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

  constructor(private readonly spec: RegexCaptureSpec) {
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
    for (let i = 0; i < idx.length; i++) {
      const v = m[idx[i]];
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

  constructor(spec: ValuesCaptureSpec) {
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
    for (let i = 0; i < texts.length; i++) {
      texts[i] = '';
      nums[i] = NaN;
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

export function createCapture(spec: CaptureSpec): Capture {
  return spec.kind === 'regex' ? new RegexCapture(spec) : new ValuesCapture(spec);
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
