// Instrument control: the page's side of the diagnostic history and of "Copy debug" (step X5, R1's W1 and W2).
// Framework-free. The worker keeps each instrument's entries (worker/diagnostics.ts) and makes the debug report
// (worker/debug.ts); this file merges the entries the diagnostics view fetched, filters them, and turns the report
// plus the page's own state into the JSON and CSV the visitor copies or downloads, with only the parts chosen.

import type { DebugInstrument, DebugLogView, DebugReport, DiagEntry, DiagKind } from '../worker/protocol';

/** Every kind, in the order the diagnostics view lists them. */
export const DIAG_KINDS: readonly DiagKind[] = [
  'missed', 'fault', 'errorQueue', 'trip', 'lost', 'notAnswering', 'frozen', 'rxError',
  'hold', 'holdEnd', 'panel', 'panelEnd', 'portGone', 'connect', 'back', 'state', 'settings', 'disconnect',
];

/** The kinds the worker counts as warnings (X2). */
export const WARNING_KINDS: readonly DiagKind[] = ['missed', 'fault', 'errorQueue', 'trip', 'lost', 'notAnswering', 'frozen', 'rxError'];

/** The worker keeps this many entries per instrument (worker/diagnostics.ts `DIAG_MAX`); the page keeps no more. */
export const DIAG_KEEP = 2000;

/**
 * One instrument's entries, oldest first, with `add` merged in: sorted by `seq`, each `seq` once, the newest `keep`.
 * `old` is returned as it is when nothing new came, so a memo over it holds.
 */
export function mergeEntries(old: readonly DiagEntry[], add: readonly DiagEntry[], keep = DIAG_KEEP): readonly DiagEntry[] {
  if (add.length === 0) return old;
  const last = old.length > 0 ? old[old.length - 1].seq : -Infinity;
  let all: DiagEntry[];
  if (add.every((e, i) => e.seq > last && (i === 0 || e.seq > add[i - 1].seq))) all = old.concat(add);
  else {
    const bySeq = new Map<number, DiagEntry>();
    for (const e of old) bySeq.set(e.seq, e);
    for (const e of add) bySeq.set(e.seq, e);
    all = [...bySeq.values()].sort((a, b) => a.seq - b.seq);
    if (all.length === old.length && all.every((e, i) => e === old[i])) return old;
  }
  return all.length > keep ? all.slice(all.length - keep) : all;
}

/** What the view shows: every kind, the warnings, or one kind. */
export type KindFilter = 'all' | 'warnings' | DiagKind;

/**
 * The entries of the instruments in `keys` (all when null), newest first, that pass the kind filter and contain
 * `text` (case ignored) in the message, the raw text, the question asked, the instrument's key or the kind's words
 * (`words(kind)`, the visitor's language).
 */
export function filterEntries(
  byKey: ReadonlyMap<string, readonly DiagEntry[]>,
  keys: readonly string[] | null,
  kind: KindFilter,
  text: string,
  words: (kind: DiagKind) => string,
): DiagEntry[] {
  const lists: (readonly DiagEntry[])[] = [];
  for (const [k, list] of byKey) if (keys === null || keys.includes(k)) lists.push(list);
  const needle = text.trim().toLowerCase();
  const out: DiagEntry[] = [];
  for (const list of lists) {
    for (const e of list) {
      if (kind === 'warnings' ? !e.warning : kind !== 'all' && e.kind !== kind) continue;
      if (needle !== '' && ![e.message, e.raw, e.command ?? '', e.key.replace(':', ' '), words(e.kind)].some((s) => s.toLowerCase().includes(needle))) continue;
      out.push(e);
    }
  }
  return out.sort((a, b) => b.seq - a.seq);
}

const pad = (n: number, w = 2): string => String(n).padStart(w, '0');

/** Local time of day with milliseconds: 14:03:07.512. */
export function fmtClock(ms: number): string {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

/** Local date and time with milliseconds and the offset from UTC: 2026-12-15 14:03:07.512 +01:00. */
export function fmtStamp(ms: number): string {
  const d = new Date(ms);
  const off = -d.getTimezoneOffset();
  const sign = off < 0 ? '-' : '+';
  const a = Math.abs(off);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${fmtClock(ms)} ${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}

/** What "Copy debug" includes. `entries`: the newest diagnostic entries per instrument (0 to 2 000). */
export interface DebugParts {
  /** Identity, port, link state, the last state read, the last reading, logging. */
  instruments: boolean;
  /** Counters, latency, the driver's rates, the link's counters. */
  counters: boolean;
  /** The diagnostic entries (the newest `entries`) and their counts per kind. */
  diagnostics: boolean;
  entries: number;
  /** The session (logging, files listed without their contents), the ports, the worker's clock pair. */
  session: boolean;
  /** The page's settings and its environment (`PageInfo`). */
  page: boolean;
  /** G3: the opt-in debug log's state and summary (never its lines), when this tab has recorded one. */
  debugLog?: boolean;
}

export const DEFAULT_PARTS: DebugParts = { instruments: true, counters: true, diagnostics: true, entries: 200, session: true, page: true, debugLog: true };

/** The page's own state for the report: never a file's contents. */
export interface PageInfo {
  route: string;
  commit: string;
  lastChanged: string;
  userAgent: string;
  language: string;
  timeZone: string;
  screen: { width: number; height: number; pixelRatio: number };
  window: { width: number; height: number };
  theme: string;
  /** The view settings as stored (lib/bench/view/settings.ts). */
  settings: unknown;
  /** Which dialogs and views were open when it was made. */
  view: Record<string, unknown>;
}

const PART_NAMES: readonly (keyof Omit<DebugParts, 'entries'>)[] = ['instruments', 'counters', 'diagnostics', 'session', 'page'];

/** The report with only the parts chosen. The top (what it is, when, the protocol) is always there. `log` (G3): the
 * snapshot's debug log; its part is there when ticked and a log was recorded in this worker's life. */
export function debugExport(report: DebugReport, parts: DebugParts, page: PageInfo, log?: DebugLogView | null): Record<string, unknown> {
  const withLog = parts.debugLog === true && log !== undefined && log !== null && log.file !== null;
  const out: Record<string, unknown> = {
    kind: report.kind,
    format: report.format,
    protocol: report.protocol,
    t: report.t,
    iso: report.iso,
    included: withLog ? [...PART_NAMES.filter((p) => parts[p]), 'debugLog'] : PART_NAMES.filter((p) => parts[p]),
  };
  if (parts.session) {
    out.clock = report.clock;
    out.session = report.session;
    out.ports = report.ports;
  }
  if (parts.instruments || parts.counters || parts.diagnostics) {
    const n = Math.max(0, Math.min(DIAG_KEEP, Math.floor(parts.entries)));
    out.instruments = report.instruments.map((i) => instrumentPart(i, parts, n));
  }
  if (parts.page) out.page = page;
  if (withLog) {
    const l = log as DebugLogView;
    // G6b: the session's trace file (its own, format 2) and the trace mode beside the events file.
    const trace = (l.files ?? []).find((f) => f.which === 'trace');
    out.debugLog = { on: l.on, file: (l.file as { name: string }).name, traceFile: trace === undefined ? null : trace.name, traceMode: l.traceMode ?? null, since: l.since, categories: l.categories, bytes: l.bytes, lines: l.lines, dropped: l.dropped, error: l.error, summary: l.summary };
  }
  return out;
}

function instrumentPart(i: DebugInstrument, parts: DebugParts, n: number): Record<string, unknown> {
  const o: Record<string, unknown> = { key: i.key, model: i.model, serial: i.serial };
  if (parts.instruments) {
    Object.assign(o, {
      firmware: i.firmware, driver: i.driver, simulated: i.simulated, port: i.port, usb: i.usb, status: i.status, reason: i.reason,
      message: i.message, raw: i.raw, since: i.since, lastSeen: i.lastSeen, losses: i.losses, paused: i.paused, state: i.state,
      reading: i.reading, logging: i.logging,
    });
  }
  if (parts.counters) Object.assign(o, { counters: i.counters, latency: i.latency, driverStats: i.driverStats, link: i.link });
  if (parts.diagnostics) {
    const d = i.diagnostics;
    const entries = n === 0 ? [] : d.entries.slice(Math.max(0, d.entries.length - n));
    o.diagnostics = { ...d, entries, shown: entries.length };
  }
  return o;
}

/** A CSV field: quoted when it holds a comma, a quote or a line break. */
export function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Every plain value under `v` as a dotted path and its value; the diagnostic entries are left to their own rows. */
function flatten(v: unknown, path: string, out: [string, unknown][]): void {
  if (v !== null && typeof v === 'object') {
    const entries = Array.isArray(v) ? v.map((x, i) => [String(i), x] as const) : Object.entries(v as Record<string, unknown>);
    if (entries.length === 0) out.push([path, Array.isArray(v) ? '[]' : '{}']);
    for (const [k, x] of entries) {
      if (k === 'entries' && path.endsWith('.diagnostics')) continue;
      flatten(x, path === '' ? k : `${path}.${k}`, out);
    }
    return;
  }
  out.push([path, v]);
}

export const ENTRY_COLUMNS = ['seq', 'time', 'instrument', 'kind', 'warning', 'message', 'command', 'raw'] as const;

/**
 * The export as CSV: first `key,value` rows of everything but the entries (dotted paths), then, after an empty
 * line, one row per diagnostic entry, oldest first (`ENTRY_COLUMNS`; time is ISO 8601 in UTC with milliseconds).
 */
export function debugCsv(exported: Record<string, unknown>): string {
  const lines: string[] = ['key,value'];
  const flat: [string, unknown][] = [];
  flatten(exported, '', flat);
  for (const [k, v] of flat) lines.push(`${csvCell(k)},${csvCell(v)}`);
  const rows: DiagEntry[] = [];
  const insts = exported.instruments;
  if (Array.isArray(insts)) {
    for (const i of insts as { diagnostics?: { entries: DiagEntry[] } }[]) if (i.diagnostics !== undefined) rows.push(...i.diagnostics.entries);
  }
  const included = exported.included;
  if (rows.length > 0 || (Array.isArray(included) && included.includes('diagnostics'))) {
    rows.sort((a, b) => a.seq - b.seq);
    lines.push('', ENTRY_COLUMNS.join(','));
    for (const e of rows) {
      lines.push([e.seq, new Date(e.t).toISOString(), e.key, e.kind, e.warning ? 1 : 0, e.message, e.command ?? '', e.raw].map(csvCell).join(','));
    }
  }
  return `${lines.join('\r\n')}\r\n`;
}

/** bench-debug-20261215-140307.json: the report's local time. */
export function debugFileName(t: number, ext: 'json' | 'csv'): string {
  const d = new Date(t);
  return `bench-debug-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.${ext}`;
}
