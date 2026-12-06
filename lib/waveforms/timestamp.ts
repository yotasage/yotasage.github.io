/**
 * Date-time fields in delimited files (X4, F44): ISO-like `2026-12-04 10:00:00.040` / `2026-12-04T10:00:00,040Z` /
 * `2026/12/04 10:00`, the Norwegian and German `04.12.2026 10:00:00,040`, and a bare time of day `10:00:00,040`.
 * The fraction may follow a full stop or a comma (Norwegian Excel writes `,040`). Without a zone the time is local, as
 * a spreadsheet means it. The readers keep the first timestamp as the dataset's time origin (epoch seconds of X = 0)
 * and store X as seconds after it, so 32-bit storage and the tick rules (`lib/plotter/ticks.ts` `timeTicks`) work.
 */

const DATE_TIME =
  /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T ]+(\d{1,2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,9}))?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/;
const DMY = /^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:[T ]+(\d{1,2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,9}))?)?)?$/;
const TIME_OF_DAY = /^(\d{1,2}):(\d{2}):(\d{2})(?:[.,](\d{1,9}))?$/;

/** What a field holds: a date and time (epoch milliseconds), a time of day (milliseconds after midnight) or neither. */
export type TimestampKind = 'date' | 'time' | null;

function unquote(raw: string): string {
  let s = raw.trim();
  const c = s.charCodeAt(0);
  if ((c === 34 || c === 39) && s.length > 1 && s.charCodeAt(s.length - 1) === c) s = s.slice(1, -1).trim();
  return s;
}

function fracMs(f: string | undefined): number {
  return f ? Number(`0.${f}`) * 1000 : 0;
}

/** The kind of timestamp a field is, without its value. */
export function timestampKind(raw: string): TimestampKind {
  const s = unquote(raw);
  if (s.length < 7 || s.length > 40) return null;
  if (DATE_TIME.test(s) || DMY.test(s)) return Number.isFinite(parseTimestampMs(s)) ? 'date' : null;
  if (TIME_OF_DAY.test(s)) return 'time';
  return null;
}

let cacheKey = '';
let cacheBase = 0;

function local(y: number, mo: number, d: number, h: number, mi: number): number {
  // Local time of the date and hour, cached: rows of a log share them (one Date per hour, not per row).
  const key = `${y}-${mo}-${d} ${h}`;
  if (key !== cacheKey) {
    const t = new Date(y, mo - 1, d, h, 0, 0, 0);
    if (t.getFullYear() !== y || t.getMonth() !== mo - 1 || t.getDate() !== d) return Number.NaN;
    cacheKey = key;
    cacheBase = t.getTime();
  }
  return cacheBase + mi * 60000;
}

/**
 * Milliseconds of a timestamp field: since the epoch for a date (local time unless it carries `Z` or an offset),
 * since midnight for a bare time of day; NaN for anything else (also impossible dates and times).
 */
export function parseTimestampMs(raw: string): number {
  const s = unquote(raw);
  let m = DATE_TIME.exec(s);
  let y: number, mo: number, d: number;
  if (m) {
    y = +m[1];
    mo = +m[2];
    d = +m[3];
  } else {
    m = DMY.exec(s);
    if (!m) {
      const t = TIME_OF_DAY.exec(s);
      if (!t || +t[2] > 59 || +t[3] > 60 || +t[1] > 23) return Number.NaN;
      return ((+t[1] * 60 + +t[2]) * 60 + +t[3]) * 1000 + fracMs(t[4]);
    }
    d = +m[1];
    mo = +m[2];
    y = +m[3];
  }
  const h = m[4] ? +m[4] : 0;
  const mi = m[5] ? +m[5] : 0;
  const sec = m[6] ? +m[6] : 0;
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || sec > 60) return Number.NaN;
  const zone = m[8];
  const extra = sec * 1000 + fracMs(m[7]);
  if (zone) {
    let off = 0;
    if (zone !== 'Z') {
      const sign = zone[0] === '-' ? -1 : 1;
      const digits = zone.slice(1).replace(':', '');
      off = sign * (+digits.slice(0, 2) * 60 + +digits.slice(2));
    }
    const t = Date.UTC(y, mo - 1, d, h, mi, 0, 0);
    if (new Date(t).getUTCDate() !== d) return Number.NaN;
    return t - off * 60000 + extra;
  }
  return local(y, mo, d, h, mi) + extra;
}

/**
 * Reads timestamp fields as seconds after the first one (the origin). `origin` is the epoch second of X = 0 for
 * dates and null for times of day (no date to show).
 */
export class TimestampColumn {
  private first = Number.NaN;
  constructor(readonly kind: 'date' | 'time') {}

  /** Seconds after the first timestamp read; NaN for a field that is not one. */
  read(raw: string): number {
    const ms = parseTimestampMs(raw);
    if (!(ms - ms === 0)) return Number.NaN;
    if (this.first !== this.first) this.first = ms;
    return (ms - this.first) / 1000;
  }

  get origin(): number | null {
    return this.kind === 'date' && Number.isFinite(this.first) ? this.first / 1000 : null;
  }
}
