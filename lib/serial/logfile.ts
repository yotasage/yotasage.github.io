// A saved log opened as a read-only source (S5d3, D250–D253): the time of each line, read from the line where the file
// has one, else none (NaN). Knows the logger's own files (lib/serial/logger: text rows `<time> <line>`, CSV with a
// `time` column, JSON lines with `"time"`, the D8 clock pair line), the page's "Save the terminal" files (absolute
// times, with or without the date) and any text whose lines start with an ISO 8601 time or Unix seconds. A text line's
// leading time is taken off (the terminal's time column shows it); CSV and JSON rows stay whole. Framework-free.

export type LogKind = 'text' | 'csv' | 'json';

/** Extensions a saved log may have (the open dialog's filter). */
export const LOG_EXTENSIONS = ['.txt', '.log', '.csv', '.jsonl', '.tsv'] as const;

export function logKindOf(name: string): LogKind {
  const n = name.toLowerCase();
  if (n.endsWith('.csv') || n.endsWith('.tsv')) return 'csv';
  if (n.endsWith('.jsonl') || n.endsWith('.ndjson')) return 'json';
  return 'text';
}

const ISO = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:[.,](\d{1,9}))?(Z|[+-]\d{2}:?\d{2})?/;
const CLOCK = /^(\d{2}):(\d{2}):(\d{2})(?:[.,](\d{1,9}))?/;
const NUM = /^\d{1,12}(?:\.\d{1,9})?/;
const PAIR = /^# clock pair: unix_ms=(\d+)/;
const JSON_TIME = /"time"\s*:\s*(?:"([^"]*)"|(-?\d+(?:\.\d+)?))/;
const JSON_PAIR = /^\{"clock":\{"unix_ms":(\d+)/;
/** Unix seconds from 2001 on; smaller numbers are seconds since the logger started (D9's `since`). */
const UNIX_MIN = 1e9;

function frac(s: string | undefined): number {
  return s ? Number(`0.${s}`) * 1000 : 0;
}

/** ms since 1970 of an ISO 8601 match (local time when it has no zone). */
function isoTime(m: RegExpExecArray): number {
  const [, y, mo, d, h, mi, s, f, z] = m;
  const ms = frac(f);
  if (!z) return new Date(+y, +mo - 1, +d, +h, +mi, +s).getTime() + ms;
  let base = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s) + ms;
  if (z !== 'Z') {
    const sign = z[0] === '-' ? -1 : 1;
    const hh = +z.slice(1, 3);
    const mm = +z.slice(z.length - 2);
    base -= sign * (hh * 60 + mm) * 60_000;
  }
  return base;
}

export class LogTimes {
  readonly kind: LogKind;
  /** The D8 clock pair's PC time (the start of a `since` time), NaN before one is read. */
  private pair = NaN;
  /** CSV: the header is read, the time column and the delimiter. */
  private header = false;
  private col = -1;
  private delim = ',';
  /** Midnight (local) of the day a time-only line belongs to, and the last time-only time (rolls over midnight). */
  private day: number;
  private lastClock = -1;
  /** Lines that had a time. */
  timed = 0;

  constructor(name: string, lastModified = 0) {
    this.kind = logKindOf(name);
    const d = new Date(lastModified || Date.now());
    this.day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    if (name.toLowerCase().endsWith('.tsv')) this.delim = '\t';
  }

  /** A number column or token: Unix seconds, or seconds since the start (with a clock pair). */
  private seconds(v: number): number {
    if (v >= UNIX_MIN) return v * 1000;
    return this.pair === this.pair ? this.pair + v * 1000 : NaN;
  }

  /** A field's time (CSV and JSON values). */
  private value(s: string): number {
    const m = ISO.exec(s);
    if (m) return isoTime(m);
    if (NUM.test(s) && NUM.exec(s)![0].length === s.length) return this.seconds(Number(s));
    return NaN;
  }

  /**
   * The line's time (NaN: none) and its text as the terminal shows it (`cut` characters taken off its start: a text
   * line's leading time and the space after it).
   */
  read(line: string): { t: number; cut: number } {
    const r = this.kind === 'csv' ? this.csv(line) : this.kind === 'json' ? this.json(line) : this.text(line);
    if (r.t === r.t) this.timed++;
    return r;
  }

  private text(line: string): { t: number; cut: number } {
    const p = PAIR.exec(line);
    if (p) {
      this.pair = Number(p[1]);
      return { t: this.pair, cut: 0 };
    }
    let m: RegExpExecArray | null = ISO.exec(line);
    if (m && (line.length === m[0].length || line.charCodeAt(m[0].length) === 32)) return { t: isoTime(m), cut: Math.min(line.length, m[0].length + 1) };
    m = CLOCK.exec(line);
    if (m && (line.length === m[0].length || line.charCodeAt(m[0].length) === 32)) {
      let tod = ((+m[1] * 60 + +m[2]) * 60 + +m[3]) * 1000 + frac(m[4]);
      if (this.lastClock >= 0 && tod < this.lastClock - 43_200_000) this.day += 86_400_000;
      this.lastClock = tod;
      tod += this.day;
      return { t: tod, cut: Math.min(line.length, m[0].length + 1) };
    }
    m = NUM.exec(line);
    if (m && line.charCodeAt(m[0].length) === 32 && m[0].includes('.')) {
      const t = this.seconds(Number(m[0]));
      if (t === t) return { t, cut: m[0].length + 1 };
    }
    return { t: NaN, cut: 0 };
  }

  private csv(line: string): { t: number; cut: number } {
    const p = PAIR.exec(line);
    if (p) {
      this.pair = Number(p[1]);
      return { t: this.pair, cut: 0 };
    }
    if (!this.header) {
      if (line === '' || line.startsWith('#')) return { t: NaN, cut: 0 };
      this.header = true;
      if (!line.includes(this.delim)) for (const d of [';', '\t']) if (line.includes(d)) this.delim = d;
      const names = splitFields(line, this.delim, 64).map((n) => n.trim().toLowerCase());
      this.col = names.findIndex((n) => n === 'time' || n === 'timestamp' || n === 'datetime' || n === 'date_time');
      if (this.col >= 0) return { t: NaN, cut: 0 };
      // no header: a first column that is a time counts
      this.col = Number.isNaN(this.value(names[0] ?? '')) ? -1 : 0;
      if (this.col < 0) return { t: NaN, cut: 0 };
    }
    if (this.col < 0) return { t: NaN, cut: 0 };
    const f = splitFields(line, this.delim, this.col + 1)[this.col];
    return { t: f === undefined ? NaN : this.value(f.trim()), cut: 0 };
  }

  private json(line: string): { t: number; cut: number } {
    const p = JSON_PAIR.exec(line);
    if (p) {
      this.pair = Number(p[1]);
      return { t: this.pair, cut: 0 };
    }
    const m = JSON_TIME.exec(line);
    if (!m) return { t: NaN, cut: 0 };
    return { t: m[1] !== undefined ? this.value(m[1]) : this.seconds(Number(m[2])), cut: 0 };
  }
}

/** The first `max` fields of a CSV row (RFC 4180 quotes). */
export function splitFields(line: string, delim: string, max: number): string[] {
  const out: string[] = [];
  let i = 0;
  const n = line.length;
  while (out.length < max && i <= n) {
    if (line.charCodeAt(i) === 34) {
      let s = '';
      i++;
      while (i < n) {
        const c = line[i];
        if (c === '"') {
          if (line[i + 1] === '"') {
            s += '"';
            i += 2;
            continue;
          }
          i++;
          break;
        }
        s += c;
        i++;
      }
      out.push(s);
      const k = line.indexOf(delim, i);
      i = k < 0 ? n + 1 : k + delim.length;
    } else {
      const k = line.indexOf(delim, i);
      out.push(k < 0 ? line.slice(i) : line.slice(i, k));
      i = k < 0 ? n + 1 : k + delim.length;
    }
  }
  return out;
}
