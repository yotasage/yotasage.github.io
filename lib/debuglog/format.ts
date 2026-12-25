// The debug log's text (docs/debug-log/plan.md, "Readable by a person"): the shape of Instrument control's events file
// (lib/bench/log/events.ts), one event a line, four fields split by a tab:
//
//   # Instrument control debug log, format 2, events
//   # columns: time<TAB>source<TAB>kind<TAB>details
//   # clock pair: unix_ms=1765787400000 stamp_ms=1765787400000.250 local=2026-12-15T09:30:00.000+01:00
//   # categories: lag, page, clocks, …
//   # meta: commit=5af6946e
//   2026-12-15T09:30:00.412+01:00<TAB>worker<TAB>late<TAB>late_ms=4312; due=2026-12-15T09:29:56.100+01:00
//
// Times are the PC's local date and time with the UTC offset and milliseconds; a line's monotonic time is turned into
// it with the last clock pair (written at the start, every hour and after a clock jump). Details are `key=value`
// pairs joined by `; ` (or free text). A tab, CR or LF inside a field is written as a space, so a line is always one
// event; a value holding `;`, `"` or a leading or trailing space, or an empty one, is quoted with `"` and `\"`, `\\`
// inside, so a user agent ("Windows NT 10.0; Win64; x64") stays one value. Numbers are rounded to 3 decimals, a
// number that is not finite, null and undefined are `?`, booleans `yes` and `no`.
//
// Format 2 (G6b): a debug session is two files, `events` (every category but the SCPI trace, and the log's own lines,
// `dropped` lines of both files among them) and `trace` (the SCPI trace in trace2.ts's lines: one line per exchange,
// repeats folded), each with this header and its name after the format (`format 2, trace`). A log with one sink writes
// both in one file (`format 2` alone). Format 1 (before G6b) was one file with `send` and `reply` lines; readers that
// look only at `reply` lines with `ms=` (scripts/harness/bench/analysis/lat.mjs) read the trace file of format 2 too.

import { clockLine, type ClockPair, type TimeZone } from '../serial/logger/format';

export const FORMAT_VERSION = 2;

export type DetailValue = string | number | boolean | null | undefined;
export type Details = string | Readonly<Record<string, DetailValue>>;

const SPACE_RE = /[\t\r\n]+/g;
/** A field of a line: tabs, CR and LF become a space. */
export const field = (s: string): string => s.replace(SPACE_RE, ' ');

const QUOTE_RE = /[;"]|^\s|\s$/;

/** A number as written: rounded to 3 decimals; `?` when not finite. */
export function numText(v: number): string {
  if (!Number.isFinite(v)) return '?';
  if (Number.isInteger(v)) return String(v);
  return String(Math.round(v * 1000) / 1000);
}

export function valueText(v: DetailValue): string {
  if (v === null || v === undefined) return '?';
  if (typeof v === 'number') return numText(v);
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  const s = field(v);
  if (s === '' || QUOTE_RE.test(s)) return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  return s;
}

/** Details as text: free text as it is (one line), pairs as `k=v; k=v`. Keys are written as given (keep them
 * plain words). */
export function detailsText(d: Details): string {
  if (typeof d === 'string') return field(d);
  let out = '';
  for (const k in d) {
    if (!Object.prototype.hasOwnProperty.call(d, k)) continue;
    out += `${out === '' ? '' : '; '}${field(k)}=${valueText(d[k])}`;
  }
  return out;
}

/** The comment lines at the head of a file; `which` names the file of a session of two (`events`, `trace`). */
export function headerText(
  tool: string,
  pair: ClockPair,
  zone: TimeZone,
  categories: readonly string[],
  meta: Readonly<Record<string, DetailValue>>,
  which?: string,
): string {
  let out = `# ${field(tool)} debug log, format ${FORMAT_VERSION}${which === undefined ? '' : `, ${field(which)}`}\n`;
  out += '# columns: time\tsource\tkind\tdetails\n';
  out += clockLine('text', pair, zone);
  out += `# categories: ${categories.join(', ')}\n`;
  for (const k in meta) {
    if (Object.prototype.hasOwnProperty.call(meta, k)) out += `# meta: ${field(k)}=${valueText(meta[k])}\n`;
  }
  return out;
}

/** Lines as comment lines (`# ` before each). */
export function commentText(lines: readonly string[]): string {
  let out = '';
  for (const l of lines) out += `# ${field(l)}\n`;
  return out;
}
