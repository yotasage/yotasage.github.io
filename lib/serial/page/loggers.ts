// The page's loggers (S5c2, D150–D158): what the Loggers panel lists and the settings hub keeps under `serial.loggers`
// (one entry per logger: its id, the port it logs by D130's port key, the engine's LoggerSpec, on or off, its colour,
// where it saves), the entries "Log this value" and Record make, and the plan that brings the worker's loggers in line
// with the entries (`planLoggers`): undo and redo only change the entries, and the plan adds, removes, starts and
// stops the worker's loggers to match. Framework-free (Node tests in loggers.test.ts).

import type { RegexCaptureSpec } from '../logger/capture';
import type { LoggerSpec } from '../logger/logger';
import type { RuleSuggestion } from '../logger/suggest';
import { checkLoggerSpec, MAX_LOGGER_NAME, MAX_LOGGERS } from './loggerCheck';

export const LOGGERS_KEY = 'serial.loggers';

/** Where a logger's files go besides the browser's journal, which keeps every line (D7, D157): nowhere else, the
 * picked folder (a disk copy every 10 s and at rotation), or a download of each finished file (S5e1). */
export type LoggerDest = 'browser' | 'folder' | 'download';
export const LOGGER_DESTS: readonly LoggerDest[] = ['browser', 'folder', 'download'];

/** The destination the worker gets: a folder where the browser has no folder picker (Firefox) becomes downloads
 * (research-storage-view §1.4), downloads where it has one stay downloads. */
export function effectiveDest(dest: LoggerDest, canPickFolder: boolean): LoggerDest {
  return dest === 'folder' && !canPickFolder ? 'download' : dest;
}

export interface LoggerEntry {
  /** Unique in the list (`l1`, `l2`…). */
  id: string;
  /** D130's port key (`device:lab-board`, `usb:2e8a-000a`): the logger follows its port across reopens and reloads. */
  port: string;
  /** The port's name when the logger was made, shown while the port is not open. */
  portName: string;
  /** The engine's spec without `rule.sources` (the plan adds the port's current source id). */
  spec: LoggerSpec;
  /** On: armed or running while its port is open (D153); off: stopped. */
  on: boolean;
  /** `#rrggbb`, the dot in the panel and later its tile's colour. */
  colour: string;
  dest: LoggerDest;
  /** Record's "include the lines already shown" (D28): the first start logs the store's lines first. Not kept. */
  history?: boolean;
}

export interface LoggersSettings {
  list: LoggerEntry[];
}

const HEX = /^#[0-9a-f]{6}$/;
const ID = /^l\d{1,6}$/;
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

/** The kept list: each entry checked on its own (the spec by S5p's checkLoggerSpec, D106); a bad one is left out. */
export function readLoggers(raw: string | null | undefined): LoggerEntry[] {
  if (!raw || raw.length > 1_000_000) return [];
  let x: unknown;
  try {
    x = JSON.parse(raw);
  } catch {
    return [];
  }
  const list = isObj(x) && Array.isArray(x.list) ? x.list : [];
  const out: LoggerEntry[] = [];
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const e of list) {
    if (out.length >= MAX_LOGGERS) break;
    if (!isObj(e) || typeof e.id !== 'string' || !ID.test(e.id) || ids.has(e.id)) continue;
    if (typeof e.port !== 'string' || e.port.length > 128 || e.port === '') continue;
    const c = checkLoggerSpec(e.spec);
    if (!c.value || names.has(c.value.name)) continue;
    const spec = c.value;
    if (spec.rule?.sources) {
      const { sources: _drop, ...rule } = spec.rule;
      spec.rule = rule;
    }
    ids.add(e.id);
    names.add(spec.name);
    out.push({
      id: e.id,
      port: e.port,
      portName: typeof e.portName === 'string' ? e.portName.slice(0, 128) : '',
      spec,
      on: e.on === true,
      colour: typeof e.colour === 'string' && HEX.test(e.colour) ? e.colour : '#0072b2',
      dest: LOGGER_DESTS.includes(e.dest as LoggerDest) ? (e.dest as LoggerDest) : 'browser',
    });
  }
  return out;
}

export function writeLoggers(list: readonly LoggerEntry[]): string {
  return JSON.stringify({
    v: 1,
    list: list.slice(0, MAX_LOGGERS).map(({ id, port, portName, spec, on, colour, dest }) => {
      const { history: _h, ...kept } = spec;
      return { id, port, portName, spec: kept, on, colour, dest };
    }),
  });
}

export function newLoggerId(list: readonly LoggerEntry[]): string {
  const used = new Set(list.map((e) => e.id));
  for (let i = list.length + 1; ; i++) if (!used.has(`l${i}`)) return `l${i}`;
}

/** `base`, or `base-2`, `base-3`… when another logger has the name (file names start with it, D10). */
export function uniqueName(list: readonly LoggerEntry[], base: string, except?: string): string {
  const b = (base.trim() || 'log').slice(0, MAX_LOGGER_NAME - 4);
  const used = new Set(list.filter((e) => e.id !== except).map((e) => e.spec.name));
  if (!used.has(b)) return b;
  for (let i = 2; ; i++) if (!used.has(`${b}-${i}`)) return `${b}-${i}`;
}

/** The colour a new logger gets: the first of `palette` no logger has, else by count. */
export function nextColour(list: readonly LoggerEntry[], palette: readonly string[]): string {
  const used = new Set(list.map((e) => e.colour.toLowerCase()));
  return palette.find((c) => !used.has(c.toLowerCase())) ?? palette[list.length % palette.length] ?? '#0072b2';
}

export interface PortRef {
  /** D130's key and the name shown. */
  key: string;
  name: string;
}

/**
 * "Log this value" (D46, D150): a CSV logger of the suggested capture, its time and value columns; the unit the line
 * writes after the value is the capture column's (S6c1, D281), so the tile it pins shows it.
 */
export function suggestedEntry(list: readonly LoggerEntry[], s: RuleSuggestion, port: PortRef, colour: string): LoggerEntry {
  const capture: RegexCaptureSpec = { kind: 'regex', pattern: s.pattern, ...(s.unit ? { columns: [{ name: s.name, unit: s.unit }] } : {}) };
  return {
    id: newLoggerId(list),
    port: port.key,
    portName: port.name,
    spec: { name: uniqueName(list, s.name), format: 'csv', capture, columns: s.columns },
    on: true,
    colour,
    dest: 'browser',
  };
}

/** Record (D28, D151): every line of the port as timestamped text; `history` takes the lines already shown first. */
export function recordEntry(list: readonly LoggerEntry[], port: PortRef, colour: string, history: boolean): LoggerEntry {
  return {
    id: newLoggerId(list),
    port: port.key,
    portName: port.name,
    spec: { name: uniqueName(list, 'record'), format: 'text' },
    on: true,
    colour,
    dest: 'browser',
    ...(history ? { history: true } : {}),
  };
}

/** The spec the worker gets: the entry's, listening to `source` only. */
export function workerSpec(e: LoggerEntry, source: string, history: boolean): LoggerSpec {
  const { history: _h, ...spec } = e.spec;
  return { ...spec, rule: { ...(spec.rule ?? {}), sources: [source] }, ...(history ? { history: true } : {}) };
}

/** What the page knows of a logger it gave the worker. */
export interface Placed {
  key: number;
  /** The source id it listens to and the JSON of its spec without `history` (a change means a new logger, D154). */
  source: string;
  spec: string;
  on: boolean;
  /** The destination the worker has (S5e1; a change is a `dest` op, not a new logger). */
  dest?: LoggerDest;
}

export type LoggerOp =
  | { op: 'remove'; id: string; key: number }
  | { op: 'add'; id: string; source: string; spec: LoggerSpec; history: boolean; dest: LoggerDest }
  | { op: 'arm' | 'stop'; id: string; key: number }
  | { op: 'dest'; id: string; key: number; dest: LoggerDest };

/**
 * The worker operations that bring `placed` in line with `entries` (D153, D154): a logger whose port has no source
 * open, or that was deleted, is removed (its file closes); a changed spec or source is removed and added again (a new
 * file); one not yet placed is added when it is on (off ones wait, stopped, until started); an on/off change arms or
 * stops it. `sourceOf(portKey)` gives the open source of a port or null; `historyUsed` holds the ids whose
 * "include the lines already shown" was spent (a Record takes the old lines once).
 */
export function planLoggers(
  entries: readonly LoggerEntry[], placed: ReadonlyMap<string, Placed>, sourceOf: (port: string) => string | null, historyUsed: ReadonlySet<string>,
  destOf: (e: LoggerEntry) => LoggerDest = (e) => e.dest,
): LoggerOp[] {
  const ops: LoggerOp[] = [];
  const ids = new Set(entries.map((e) => e.id));
  for (const [id, p] of placed) if (!ids.has(id)) ops.push({ op: 'remove', id, key: p.key });
  for (const e of entries) {
    const src = sourceOf(e.port);
    const p = placed.get(e.id);
    const spec = src ? workerSpec(e, src, false) : null;
    const json = spec ? JSON.stringify(spec) : '';
    if (p && (!src || p.source !== src || p.spec !== json)) ops.push({ op: 'remove', id: e.id, key: p.key });
    const kept = p && src && p.source === src && p.spec === json;
    if (!src) continue;
    if (!kept) {
      if (e.on) ops.push({ op: 'add', id: e.id, source: src, spec: workerSpec(e, src, !!e.history && !historyUsed.has(e.id)), history: !!e.history && !historyUsed.has(e.id), dest: destOf(e) });
      continue;
    }
    const dest = destOf(e);
    if ((p.dest ?? 'browser') !== dest) ops.push({ op: 'dest', id: e.id, key: p.key, dest });
    if (p.on !== e.on) ops.push({ op: e.on ? 'arm' : 'stop', id: e.id, key: p.key });
  }
  return ops;
}

/** The JSON a placed logger is compared by. */
export const placedSpec = (e: LoggerEntry, source: string): string => JSON.stringify(workerSpec(e, source, false));

/**
 * The editor's spec as it is saved (D156): empty rule steps left out, a start or stop at an empty pattern back to its
 * default, an empty throttle or rotation dropped, the name trimmed. The kept form's reader (D106) would refuse an empty
 * pattern, so a logger saved with one would be lost at the next visit.
 */
export function cleanSpec(spec: LoggerSpec): LoggerSpec {
  const out: LoggerSpec = { ...spec, name: spec.name.trim() };
  const steps = spec.rule?.steps?.filter((s) => s.text !== '');
  if (spec.rule) {
    const { steps: _s, ...rule } = spec.rule;
    out.rule = steps && steps.length > 0 ? { ...rule, steps } : rule;
    if (!out.rule.steps && !out.rule.sources) delete out.rule;
  }
  if (spec.start?.kind === 'pattern' && spec.start.pattern.text === '') delete out.start;
  if (spec.stop?.kind === 'pattern' && spec.stop.pattern.text === '') delete out.stop;
  if (spec.throttle) {
    const th = { ...spec.throttle };
    if (!th.every) delete th.every;
    if (!th.onChange) delete th.onChange;
    if (!th.nth || th.nth <= 1) delete th.nth;
    if (Object.keys(th).length === 0) delete out.throttle;
    else out.throttle = th;
  }
  if (spec.rotate && !spec.rotate.size && !spec.rotate.every && !spec.rotate.midnight) delete out.rotate;
  if (spec.capture?.kind === 'regex' && spec.capture.pattern === '') {
    delete out.capture;
    delete out.columns;
  }
  for (const k of Object.keys(out) as (keyof LoggerSpec)[]) if (out[k] === undefined) delete out[k];
  return out;
}
