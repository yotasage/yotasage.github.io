// What a logger writes (D6, D8, D9, D40): times, CSV fields, JSON values and the clock pair line. Times are local
// ISO 8601 with offset and milliseconds by default (rounded to the nearest ms), or UTC, seconds since the logger
// started, Unix seconds, or none. The ISO text of a second is built once and reused for every line in that second.
// Time zones are an interface so tests can use fixed rules; the page uses the browser's (LOCAL_ZONE).

import { JSON_NUMBER, NUMBER } from './capture';

export type LogFormat = 'raw' | 'text' | 'csv' | 'json';
export type TimeKind = 'iso' | 'utc' | 'since' | 'unix' | 'none';

/** A zone: minutes east of UTC at an instant (ms since 1970). */
export interface TimeZone {
  offset(wall: number): number;
}

export const LOCAL_ZONE: TimeZone = { offset: (wall) => -new Date(wall).getTimezoneOffset() || 0 };

export function fixedZone(minutes: number): TimeZone {
  return { offset: () => minutes };
}

/** D8: a reading of the PC's clock (`Date.now()`) and the line clock (`timeOrigin + performance.now()`) together. */
export interface ClockPair {
  stamp: number;
  wall: number;
}

/** File extension per format. */
export const EXTENSION: Readonly<Record<LogFormat, string>> = { raw: 'bin', text: 'txt', csv: 'csv', json: 'jsonl' };
/** Line end per format: CRLF for CSV (RFC 4180), LF otherwise. */
export const EOL: Readonly<Record<LogFormat, string>> = { raw: '', text: '\n', csv: '\r\n', json: '\n' };

const p2 = (n: number): string => (n < 10 ? `0${n}` : `${n}`);
const p3 = (n: number): string => (n < 10 ? `00${n}` : n < 100 ? `0${n}` : `${n}`);

export function offsetText(minutes: number): string {
  const a = Math.abs(minutes);
  return `${minutes < 0 ? '-' : '+'}${p2(Math.floor(a / 60))}:${p2(a % 60)}`;
}

/** Local calendar fields of an instant: a Date whose UTC fields are the local ones. */
export function localFields(wall: number, zone: TimeZone): Date {
  return new Date(wall + zone.offset(wall) * 60_000);
}

/** `YYYY-MM-DD` and `HH:mm:ss` of a Date's UTC fields. */
export function dateText(d: Date): string {
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
}
export function clockText(d: Date, sep = ':'): string {
  return `${p2(d.getUTCHours())}${sep}${p2(d.getUTCMinutes())}${sep}${p2(d.getUTCSeconds())}`;
}

/** Local ISO 8601 with offset and milliseconds: `2026-12-09T14:03:21.512+01:00`. */
export function isoLocal(wall: number, zone: TimeZone): string {
  return new TimeWriter('iso', zone).write(wall, 0);
}

export class TimeWriter {
  private sec = NaN;
  private prefix = '';
  private suffix = '';

  constructor(
    readonly kind: TimeKind,
    private readonly zone: TimeZone,
  ) {}

  /** The time of a line at clock time `wall`, `since` ms after the logger started. */
  write(wall: number, since: number): string {
    switch (this.kind) {
      case 'iso':
      case 'utc': {
        const r = Math.round(wall);
        const sec = Math.floor(r / 1000);
        if (sec !== this.sec) {
          this.sec = sec;
          const at = sec * 1000;
          const off = this.kind === 'iso' ? this.zone.offset(at) : 0;
          const d = new Date(at + off * 60_000);
          this.prefix = `${dateText(d)}T${clockText(d)}.`;
          this.suffix = this.kind === 'iso' ? offsetText(off) : 'Z';
        }
        return this.prefix + p3(r - sec * 1000) + this.suffix;
      }
      case 'since':
        return (since / 1000).toFixed(3);
      case 'unix':
        return (Math.round(wall) / 1000).toFixed(3);
      default:
        return '';
    }
  }
}

/** CSV fields (RFC 4180) with the formula guard of D40. */
export class CsvWriter {
  private readonly quote: RegExp;

  constructor(
    readonly delimiter = ',',
    private readonly guard = true,
  ) {
    this.quote = new RegExp(`["\\r\\n${delimiter.replace(/[\\\]^-]/g, '\\$&')}]`);
  }

  /** A text field: a leading = + - @ TAB or CR gets a ' unless the field is a number; quoted when needed. */
  field(s: string): string {
    let v = s;
    if (this.guard && v.length > 0) {
      const c = v.charCodeAt(0);
      if ((c === 61 || c === 43 || c === 45 || c === 64 || c === 9 || c === 13) && !NUMBER.test(v)) v = `'${v}`;
    }
    return this.quote.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  }

  header(names: readonly string[]): string {
    return names.map((n) => this.field(n)).join(this.delimiter);
  }
}

/** A value as JSON: a number literal when the text is a number, else a string ('' and NaN: null). */
export function jsonValue(text: string, num: number, numeric: boolean): string {
  if (numeric) {
    if (JSON_NUMBER.test(text)) return text;
    if (Number.isFinite(num)) return String(num);
  }
  return text === '' ? 'null' : JSON.stringify(text);
}

/** The clock pair line (D8) at the top of a text, CSV or JSON lines file and after every rotation. */
export function clockLine(format: LogFormat, pair: ClockPair, zone: TimeZone): string {
  const unix = Math.round(pair.wall);
  const stamp = pair.stamp.toFixed(3);
  const local = isoLocal(pair.wall, zone);
  if (format === 'json') return `{"clock":{"unix_ms":${unix},"stamp_ms":${stamp},"local":"${local}"}}${EOL.json}`;
  return `# clock pair: unix_ms=${unix} stamp_ms=${stamp} local=${local}${EOL[format]}`;
}
