// The logger editor's live preview (S5c2, D155; ux.md "Log the temperature"): the spec runs in a LoggerSet over a
// MemorySink on the page, over the port's last 200 lines (their own times and flags), and the editor shows how many
// lines it matched, the range of each captured value ("temp: 25.03 … 25.41"), the file's first rows as written and a
// CSV sample of the captures. Its regexes are tried first in S4c's trial worker (D45, D113: `trialPatterns`), so a
// runaway one never runs here. Framework-free.

import { capturesOf, createCapture, regexGroups, type Capture } from '../capture';
// V4 (D605): the captures' modifiers, units and renamed pairs run here as in the worker, so the file's rows are the
// engine's (this file is loaded with the logger editor only)
import '../mods';
import { LoggerSet, type Logger, type LoggerSpec } from '../logger';
import { MemorySink } from '../sink';
import { Rule, type PatternSpec } from '../rule';
import type { TimeZone } from '../format';
import { ArraySource } from '../arraySource';

/** The CSV sample's own logger (a name no visitor gives). */
const SAMPLE = '__csv sample__';

export interface PreviewLine {
  /** As a source of lines gives it: no raw LF or CR (source.ts). */
  text: string;
  /** The line clock's time (D8) and the line's flags (lineFlags.ts: SENT, NOTE…). */
  time: number;
  flags: number;
}

export interface ValueRange {
  name: string;
  min: string;
  max: string;
}

/** S6c1 (D282): one of the last lines as the preview marks it: whether the rule takes it, the capture's match, its groups. */
export interface MarkedLine {
  /** The line's text, cut at MARK_CHARS. */
  text: string;
  taken: boolean;
  /** The capture's whole match [start, end) in `text`, when it matched. */
  match?: [number, number];
  /** Each group that took part, by its column name, [start, end) in `text`. */
  groups: { name: string; start: number; end: number }[];
}

/** U2b (D396): one capture's part of the preview: how many of the lines the rule took it matched, the last of them
 * marked with its own groups, and, for a values capture without names, the names its first line gave. */
export interface CapturePreview {
  matched: number;
  marked: MarkedLine[];
  learned?: string[];
}

/** The preview's marked lines: how many of the last, and how much of each line. */
export const MARK_LINES = 6;
export const MARK_CHARS = 240;

export interface LoggerPreview {
  /** Lines given, lines the rule took, records written, lines a capture did not match. */
  given: number;
  lines: number;
  records: number;
  unmatched: number;
  /** The first file's name and, as written, its lines before the first row (the clock pair line, a CSV header) and
   * then its newest rows (V4, D605: the file's next lines as they will be written). */
  file: string;
  head: string[];
  /** V4: rows written before those in `head` and left out of it. */
  skipped: number;
  /** The CSV sample: header and the first rows (captures; or the time and line without them). */
  columns: string[];
  rows: string[][];
  ranges: ValueRange[];
  /** S6c1 (D282): the last lines with what the rule takes and the capture's match and groups marked. */
  marked: MarkedLine[];
  /** U2b (R19, D367, D396): per capture, the lines it matched and the last of them with its groups marked. */
  caps: CapturePreview[];
  /** The engine refused the spec (a bad column, a regex the trial let through as untried). */
  error?: string;
}

/** The patterns of a spec that are regexes (rule steps, the captures: `capture`, then `capture.1`… (U2a), start and
 * stop), for the trial. */
export function specPatterns(spec: LoggerSpec): { pattern: string; flags: string; where: string }[] {
  const out: { pattern: string; flags: string; where: string }[] = [];
  const add = (p: PatternSpec | undefined, where: string) => {
    if (p && p.regex && p.text) out.push({ pattern: p.text, flags: p.caseSensitive === false ? 'i' : '', where });
  };
  spec.rule?.steps?.forEach((s, i) => add(s, `rule.${i}`));
  capturesOf(spec).forEach((c, i) => {
    const where = i === 0 ? 'capture' : `capture.${i}`;
    if (c.kind === 'regex' && c.pattern) out.push({ pattern: c.pattern, flags: c.caseSensitive === false ? 'i' : '', where });
    c.lines?.forEach((l) => add(l, where));
  });
  if (spec.start?.kind === 'pattern') add(spec.start.pattern, 'start');
  if (spec.stop?.kind === 'pattern') add(spec.stop.pattern, 'stop');
  return out;
}

/** RFC 4180 rows of a CSV text, `#` lines outside quotes skipped. */
export function csvSample(text: string, delimiter = ','): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let f = '';
  let q = false;
  let start = true;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          f += '"';
          i++;
        } else q = false;
      } else f += c;
      continue;
    }
    if (start && c === '#') {
      while (i < text.length && text[i] !== '\n') i++;
      continue;
    }
    start = false;
    if (c === '"') q = true;
    else if (c === delimiter) {
      row.push(f);
      f = '';
    } else if (c === '\r' || c === '\n') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(f);
      rows.push(row);
      row = [];
      f = '';
      start = true;
    } else f += c;
  }
  if (f !== '' || row.length > 0) {
    row.push(f);
    rows.push(row);
  }
  return rows;
}

/**
 * Runs `spec` over `lines` (oldest first). A start by hand or at a clock time becomes "now" (the preview shows what
 * the rule and captures make); rotation is left out (the first rows are what matters); the file's rows and the CSV
 * sample stop at `rows`.
 */
export function previewLogger(spec: LoggerSpec, lines: readonly PreviewLine[], o: { rows?: number; zone?: TimeZone; marked?: number } = {}): LoggerPreview {
  const max = o.rows ?? 8;
  const t0 = lines.length > 0 ? lines[0].time : 0;
  const sink = new MemorySink();
  const set = new LoggerSet({ sink, ...(o.zone ? { zone: o.zone } : {}), clock: () => ({ stamp: t0, wall: t0 }), batchLimit: 1e9, shareLimit: 1e9 });
  const { history: _h, rotate: _r, ...base } = spec;
  const start = !base.start || base.start.kind === 'manual' || base.start.kind === 'at' ? { kind: 'now' as const } : base.start;
  const stop = base.stop?.kind === 'at' ? undefined : base.stop;
  const own: LoggerSpec = { ...base, rule: { steps: base.rule?.steps }, start, stop, save: true };
  const out: LoggerPreview = { given: lines.length, lines: 0, records: 0, unmatched: 0, file: '', head: [], skipped: 0, columns: [], rows: [], ranges: [], marked: [], caps: [] };
  let lg: Logger;
  let twin: Logger;
  try {
    lg = set.add({ ...own, name: own.name || 'log' });
    twin = spec.format === 'csv' ? lg : set.add({ ...own, name: SAMPLE, format: 'csv', sent: false, columns: csvColumns(own) });
  } catch (e) {
    out.error = e instanceof Error ? e.message : String(e);
    return out;
  }
  out.marked = markLines(spec, lines, o.marked ?? MARK_LINES);
  out.caps = previewCaptures(spec, lines);
  const source = new ArraySource();
  for (const l of lines) source.add(l.text, l.time, l.flags);
  set.lines(source, source.first, source.end);
  set.stopAll();
  out.lines = lg.lines;
  out.records = lg.records;
  out.unmatched = lg.unmatched;
  const f = sink.files.find((x) => x.logger === lg.spec.name);
  if (f) {
    out.file = f.name;
    if (spec.format !== 'raw') {
      // each record is one line of the file (a line never holds a line break); the lines before them are the file's
      // own (the clock pair line, the CSV header written with the first row)
      const all = sink.text(f).split('\n').map((l) => l.replace(/\r$/, ''));
      if (all.at(-1) === '') all.pop();
      const pre = Math.max(0, all.length - f.records);
      const rows = all.length - pre;
      out.skipped = Math.max(0, rows - max);
      out.head = [...all.slice(0, pre), ...all.slice(all.length - Math.min(rows, max))];
    }
  }
  const tf = sink.files.find((x) => x.logger === twin.spec.name);
  if (tf) {
    const rows = csvSample(sink.text(tf), spec.delimiter ?? ',');
    out.columns = rows[0] ?? [];
    out.rows = rows.slice(1, max + 1);
    const names = twin.capture ? twin.capture.columns.map((c) => c.name) : [];
    for (const name of names) {
      const k = out.columns.findIndex((c) => c === name || c.startsWith(`${name} [`));
      if (k < 0) continue;
      let lo = '', hi = '', a = Infinity, b = -Infinity;
      for (const r of rows.slice(1)) {
        const v = Number(r[k]);
        if (r[k] === undefined || r[k] === '' || !Number.isFinite(v)) continue;
        if (v < a) [a, lo] = [v, r[k]];
        if (v > b) [b, hi] = [v, r[k]];
      }
      if (lo !== '') out.ranges.push({ name, min: lo, max: hi });
    }
  }
  return out;
}

/** The CSV sample's columns for a non-CSV spec: time, then the captures (or the line). */
function csvColumns(spec: LoggerSpec): string[] | undefined {
  return spec.columns && spec.columns.length > 0 ? [...spec.columns] : undefined;
}

/**
 * S6c1 (D282): the last `n` non-empty lines (oldest first) with what the spec's rule takes and, on those, the regex
 * captures' match and groups (named groups by name; unnamed ones as `g1`… as the capture names its columns). The
 * regexes were tried in the trial worker first, as for the rest of the preview. With several captures (U2a, D367) the
 * match is the first capture's that matched and the groups are every matching capture's; `only` marks one capture
 * (its index), for the editor's row of that capture.
 */
export function markLines(spec: LoggerSpec, lines: readonly PreviewLine[], n = MARK_LINES, only?: number): MarkedLine[] {
  const pick: string[] = [];
  for (let i = lines.length - 1; i >= 0 && pick.length < n; i--) if (lines[i].text !== '') pick.unshift(lines[i].text);
  let rule: Rule;
  try {
    rule = new Rule({ steps: spec.rule?.steps });
  } catch {
    return pick.map((text) => ({ text: text.slice(0, MARK_CHARS), taken: false, groups: [] }));
  }
  // what is past the cut is not shown, so a span ends there and one that starts there is none
  const cut = (at: [number, number] | undefined): [number, number] | null => (at && at[0] < MARK_CHARS ? [at[0], Math.min(at[1], MARK_CHARS)] : null);
  const caps: { re: RegExp; names: string[]; lines: Rule | null }[] = [];
  capturesOf(spec).forEach((cap, k) => {
    if (cap.kind !== 'regex' || !cap.pattern || (only !== undefined && only !== k)) return;
    try {
      const re = new RegExp(cap.pattern, cap.caseSensitive === false ? 'di' : 'd');
      const g = regexGroups(cap.pattern);
      const named = g.some((x, i) => i > 0 && x !== null);
      caps.push({ re, names: g.map((x, i) => (i === 0 ? '' : named ? x ?? '' : `g${i}`)), lines: cap.lines ? new Rule({ steps: cap.lines }) : null });
    } catch {
      // left unmarked
    }
  });
  // the whole line is searched, as it was in the trial: a cut line is another line, on which the same regex may run away
  // (BL854)
  return pick.map((text) => {
    const taken = rule.test(text);
    const m: MarkedLine = { text: text.slice(0, MARK_CHARS), taken, groups: [] };
    if (!taken) return m;
    for (const { re, names, lines: own } of caps) {
      if (own && !own.test(text)) continue;
      const r = re.exec(text) as (RegExpExecArray & { indices?: ([number, number] | undefined)[] }) | null;
      const whole = cut(r?.indices?.[0]);
      if (!r?.indices || !whole) continue;
      if (!m.match) m.match = whole;
      for (let i = 1; i < r.indices.length; i++) {
        const at = cut(r.indices[i]);
        if (at && names[i] && at[1] > at[0]) m.groups.push({ name: names[i], start: at[0], end: at[1] });
      }
    }
    return m;
  });
}

/** Lines a capture's row shows (U2b). */
export const CAPTURE_LINES = 3;

/**
 * U2b (R19, D396): each capture on its own over the lines the rule takes: how many it matched and the last `n` of them
 * marked with that capture's groups only (`markLines(…, only)`), so a capture whose kind of line is rare still shows
 * its own lines. A values capture without names reports the names its first matching line gave (`learned`). The
 * regexes were tried in the trial worker first, as for the rest of the preview.
 */
export function previewCaptures(spec: LoggerSpec, lines: readonly PreviewLine[], n = CAPTURE_LINES): CapturePreview[] {
  const specs = capturesOf(spec);
  if (specs.length === 0) return [];
  let rule: Rule;
  try {
    rule = new Rule({ steps: spec.rule?.steps });
  } catch {
    return specs.map(() => ({ matched: 0, marked: [] }));
  }
  const taken = lines.filter((l) => l.text !== '' && rule.test(l.text));
  return specs.map((c, k): CapturePreview => {
    if (c.kind === 'regex' && !c.pattern) return { matched: 0, marked: [] };
    let cap: Capture;
    try {
      cap = createCapture(c);
    } catch {
      return { matched: 0, marked: [] };
    }
    const hits: PreviewLine[] = [];
    let matched = 0;
    for (const l of taken) {
      if (!cap.exec(l.text)) continue;
      matched++;
      hits.push(l);
      if (hits.length > n) hits.shift();
    }
    const out: CapturePreview = { matched, marked: markLines(spec, hits, n, k) };
    if (c.kind === 'values' && !c.names?.length && cap.columns.length > 0) out.learned = cap.columns.map((x) => x.name);
    return out;
  });
}
