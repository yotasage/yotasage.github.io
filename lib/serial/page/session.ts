// The session file `.serial.json` (S5p, D107; D19, D28, milestones S5e): the whole setup (the sources that were open,
// port profiles, loggers, macros, colour rules, tiles, view filters and view settings), never received data or the
// send history (which can hold what was typed, such as passwords). Versioned JSON; the reader checks every part on its
// own and leaves out what is bad, naming it (`problems`), and refuses only a file that is not JSON, not a session or
// too large. Framework-free.

import type { DeviceId } from '../devices';
import type { LoggerSpec } from '../../logging/logger';
import { checkProfile, MAX_PROFILES, type PortProfile } from '../profiles';
import { parseView, type ViewSettings } from '../settings';
import { checkLoggerSpec, MAX_LOGGERS, MAX_PATTERN, type ProblemCode } from '../../logging/page/loggerCheck';
import type { LoggerDest } from '../../logging/page/loggers';
import { checkCaptureList } from '../../logging/page/captureCheck';
import { valuesOf, type ListCapture } from '../../logging/page/captureList';
import { checkRules, type ColorRule } from './colorRules';
import { checkMacros, MAX_MACRO_SETS, type Macro } from './macros';
import type { PortTileSpec, TileSpec } from './tiles';
import { checkAnyTiles } from './portTiles';
import { checkLoggerValues } from './loggerValues';
import { compilePattern } from '../../logging/stepsCompile';

export const SESSION_FORMAT = 'serial-monitor-session';
export const SESSION_VERSION = 1;
export const SESSION_EXT = '.serial.json';
/** Largest file the reader takes (characters). */
export const MAX_SESSION = 8 * 1024 * 1024;
export const MAX_SOURCES = 16;
export const MAX_FILTERS = 32;

/** The examples' ids (devices/index.ts; a test keeps them equal), so this module needs no device code. */
export const DEVICE_IDS: readonly DeviceId[] = ['lab-board', 'weather-station', 'gps-receiver', 'booting-gadget', 'command-console', 'flaky-sensor', 'fire-hose'];

export type SessionSource =
  /** An example (its id in the page's tabs is the device id). */
  | { kind: 'device'; device: DeviceId }
  /** A port, by its profile's id (`usb:2e8a:0009`): reopened as after a reload (D27), when the browser still grants it. */
  | { kind: 'port'; profile: string };

export interface SessionLogger {
  spec: LoggerSpec;
  /** It was running or armed when saved (started again once the visitor has seen what the file holds). */
  on: boolean;
  /** S5e2 (D196): the logger's port key (`device:lab-board`, `usb:2e8a-000a`) and name, colour and destination; absent
   * in a link (the page's port then) and in files written before S5e2. */
  port?: string;
  portName?: string;
  colour?: string;
  dest?: LoggerDest;
  /** V2a (D541, D568): the values of the captures list it picks, and its own headers. */
  values?: string[];
  headers?: Record<string, string>;
}

export interface FilterSpec {
  text: string;
  regex: boolean;
  caseSensitive: boolean;
  mode: 'show' | 'hide';
  /** The port it applies to (a source id), or '' for every tab. */
  source: string;
  /** S5e2: present (false) only for a filter that was turned off. */
  on?: false;
}

export interface Session {
  /** ISO time it was saved ('' when unknown). */
  saved: string;
  sources: SessionSource[];
  profiles: PortProfile[];
  loggers: SessionLogger[];
  /** Macros per profile id (or `device:<id>`). */
  macros: [string, Macro[]][];
  colours: ColorRule[];
  /** Tiles of a port and a value (V2a), or of a logger and column (files from before). */
  tiles: (TileSpec | PortTileSpec)[];
  filters: FilterSpec[];
  /** V2a (D500, D568): the captures list (files from before have none; their loggers' captures join it on open). */
  captures: ListCapture[];
  /** Null: the file had none (keep the visitor's own). */
  view: ViewSettings | null;
}

export type SessionPart = 'file' | 'sources' | 'profiles' | 'loggers' | 'macros' | 'colours' | 'tiles' | 'filters' | 'view' | 'captures';

export interface Problem {
  part: SessionPart;
  /** The entry's place in its list. */
  index?: number;
  /** The entry's name, when it has one. */
  name?: string;
  code: ProblemCode | 'newer';
  detail?: string;
}

export type ReadSession = { session: Session; problems: Problem[]; error?: undefined } | { session?: undefined; problems?: undefined; error: 'too-large' | 'not-json' | 'not-session' };

export function emptySession(): Session {
  return { saved: '', sources: [], profiles: [], loggers: [], macros: [], colours: [], tiles: [], filters: [], captures: [], view: null };
}

export function writeSession(s: Session, now = Date.now()): string {
  return JSON.stringify(
    {
      format: SESSION_FORMAT,
      v: SESSION_VERSION,
      saved: new Date(now).toISOString(),
      sources: s.sources,
      profiles: s.profiles,
      ...(s.captures.length ? { captures: s.captures } : {}),
      loggers: s.loggers,
      macros: s.macros,
      colours: s.colours,
      tiles: s.tiles,
      filters: s.filters,
      view: s.view,
    },
    null,
    1,
  );
}

/** `serial-2026-12-09-1530.serial.json` in local time. */
export function sessionFileName(wall = Date.now()): string {
  const d = new Date(wall);
  const p = (n: number) => String(n).padStart(2, '0');
  return `serial-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${SESSION_EXT}`;
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

export function checkFilter(x: unknown): FilterSpec | null {
  if (!isObj(x) || typeof x.text !== 'string' || x.text === '' || x.text.length > MAX_PATTERN) return null;
  const f: FilterSpec = {
    text: x.text,
    regex: x.regex === true,
    caseSensitive: x.caseSensitive !== false,
    mode: x.mode === 'hide' ? 'hide' : 'show',
    source: typeof x.source === 'string' && x.source.length <= 128 ? x.source : '',
  };
  if (x.on === false) f.on = false;
  if (f.regex) {
    try {
      new RegExp(f.text, 'm');
    } catch {
      return null;
    }
  }
  return f;
}

/**
 * Checks the parts a session and a link share. `problems` gets an entry for each left-out entry; each list is cut to
 * its limit.
 */
export function checkParts(
  o: Record<string, unknown>,
  problems: Problem[],
): Pick<Session, 'loggers' | 'colours' | 'tiles' | 'filters' | 'captures'> {
  const list = <T>(part: SessionPart, x: unknown, max: number, one: (e: unknown, i: number) => T | null): T[] => {
    if (x === undefined || x === null) return [];
    if (!Array.isArray(x)) {
      problems.push({ part, code: 'shape' });
      return [];
    }
    const out: T[] = [];
    let full = false;
    x.forEach((e, i) => {
      if (out.length >= max) {
        if (!full) problems.push({ part, index: i, code: 'limit' });
        full = true;
        return;
      }
      const v = one(e, i);
      if (v !== null) out.push(v);
    });
    return out;
  };
  // V2a (D568): the captures list, then loggers that pick its values
  let captures: ListCapture[] = [];
  if (o.captures !== undefined && o.captures !== null) {
    const c = checkCaptureList(o.captures, compilePattern);
    captures = c.list;
    for (const p of c.problems) problems.push({ part: 'captures', index: p.index, code: p.code, detail: p.detail });
  }
  const valueNames = new Set(valuesOf(captures).map((v) => v.name));
  const names = new Set<string>();
  const loggers = list<SessionLogger>('loggers', o.loggers, MAX_LOGGERS, (e, i) => {
    const spec = isObj(e) && 'spec' in e ? e.spec : e;
    const r = checkLoggerSpec(spec);
    const name = isObj(spec) && typeof spec.name === 'string' ? spec.name.slice(0, 64) : undefined;
    if (!r.value) {
      problems.push({ part: 'loggers', index: i, name, code: r.problem.code, detail: r.problem.detail });
      return null;
    }
    if (names.has(r.value.name)) {
      problems.push({ part: 'loggers', index: i, name: r.value.name, code: 'duplicate' });
      return null;
    }
    const v = checkLoggerValues(isObj(e) && 'spec' in e ? e : { spec }, r.value, valueNames);
    if (!v.value) {
      problems.push({ part: 'loggers', index: i, name: r.value.name, code: v.problem.code, detail: v.problem.detail });
      return null;
    }
    names.add(r.value.name);
    const { values, headers, template, when } = v.value;
    const sp = { ...r.value, ...(template !== undefined ? { template } : {}), ...(when ? { when } : {}) };
    const out: SessionLogger = { spec: sp, on: !(isObj(e) && e.on === false), ...(values ? { values } : {}), ...(headers ? { headers } : {}) };
    if (isObj(e) && 'spec' in e) {
      if (typeof e.port === 'string' && e.port !== '' && e.port.length <= 128) out.port = e.port;
      if (typeof e.portName === 'string') out.portName = e.portName.slice(0, 128);
      if (typeof e.colour === 'string' && /^#[0-9a-f]{6}$/.test(e.colour)) out.colour = e.colour;
      if (e.dest === 'browser' || e.dest === 'folder' || e.dest === 'download') out.dest = e.dest;
    }
    return out;
  });
  const counted = <T>(part: SessionPart, x: unknown, check: (x: unknown) => T[]): T[] => {
    const got = check(x);
    const n = Array.isArray(x) ? x.length : x === undefined || x === null ? 0 : 1;
    if (got.length < n) problems.push({ part, code: 'shape', detail: `${n - got.length} of ${n}` });
    return got;
  };
  const colours = counted('colours', o.colours, checkRules);
  const tiles = counted('tiles', o.tiles, checkAnyTiles);
  const filters = list<FilterSpec>('filters', o.filters, MAX_FILTERS, (e, i) => {
    const f = checkFilter(e);
    if (!f) problems.push({ part: 'filters', index: i, code: isObj(e) && e.regex === true ? 'regex' : 'shape' });
    return f;
  });
  return { loggers, colours, tiles, filters, captures };
}

/** Reads a session file's text. */
export function readSession(textIn: string): ReadSession {
  if (textIn.length > MAX_SESSION) return { error: 'too-large' };
  let raw: unknown;
  try {
    raw = JSON.parse(textIn.charCodeAt(0) === 0xfeff ? textIn.slice(1) : textIn);
  } catch {
    return { error: 'not-json' };
  }
  if (!isObj(raw) || raw.format !== SESSION_FORMAT) return { error: 'not-session' };
  const problems: Problem[] = [];
  if (!(typeof raw.v === 'number' && raw.v <= SESSION_VERSION)) problems.push({ part: 'file', code: 'newer', detail: String(raw.v) });
  const s = emptySession();
  s.saved = typeof raw.saved === 'string' && raw.saved.length <= 40 ? raw.saved : '';

  if (Array.isArray(raw.profiles)) {
    const seen = new Set<string>();
    raw.profiles.forEach((p, i) => {
      const c = checkProfile(p);
      if (!c) problems.push({ part: 'profiles', index: i, code: 'shape' });
      else if (seen.has(c.id) || s.profiles.length >= MAX_PROFILES) problems.push({ part: 'profiles', index: i, name: c.id, code: seen.has(c.id) ? 'duplicate' : 'limit' });
      else {
        seen.add(c.id);
        s.profiles.push(c);
      }
    });
  } else if (raw.profiles !== undefined) problems.push({ part: 'profiles', code: 'shape' });

  if (Array.isArray(raw.sources)) {
    raw.sources.forEach((x, i) => {
      if (s.sources.length >= MAX_SOURCES) return problems.push({ part: 'sources', index: i, code: 'limit' });
      if (isObj(x) && x.kind === 'device' && DEVICE_IDS.includes(x.device as DeviceId)) s.sources.push({ kind: 'device', device: x.device as DeviceId });
      else if (isObj(x) && x.kind === 'port' && typeof x.profile === 'string' && s.profiles.some((p) => p.id === x.profile)) s.sources.push({ kind: 'port', profile: x.profile });
      else problems.push({ part: 'sources', index: i, code: isObj(x) && x.kind === 'device' ? 'unknown' : 'shape' });
    });
  } else if (raw.sources !== undefined) problems.push({ part: 'sources', code: 'shape' });

  const parts = checkParts(raw, problems);
  s.loggers = parts.loggers;
  s.colours = parts.colours;
  s.tiles = parts.tiles;
  s.filters = parts.filters;
  s.captures = parts.captures;

  if (Array.isArray(raw.macros)) {
    for (const [i, e] of raw.macros.entries()) {
      if (s.macros.length >= MAX_MACRO_SETS) {
        problems.push({ part: 'macros', index: i, code: 'limit' });
        break;
      }
      if (!Array.isArray(e) || typeof e[0] !== 'string' || e[0] === '' || e[0].length > 128 || !Array.isArray(e[1])) {
        problems.push({ part: 'macros', index: i, code: 'shape' });
        continue;
      }
      const list = checkMacros(e[1]);
      if (list.length < e[1].length) problems.push({ part: 'macros', index: i, name: e[0], code: 'shape', detail: `${e[1].length - list.length} of ${e[1].length}` });
      s.macros.push([e[0], list]);
    }
  } else if (raw.macros !== undefined) problems.push({ part: 'macros', code: 'shape' });

  if (isObj(raw.view)) {
    const json = JSON.stringify(raw.view);
    s.view = parseView(json);
    const back = JSON.parse(JSON.stringify(s.view)) as Record<string, unknown>;
    const bad = Object.keys(back).filter((k) => k in (raw.view as object) && JSON.stringify((raw.view as Record<string, unknown>)[k]) !== JSON.stringify(back[k]));
    if (bad.length) problems.push({ part: 'view', code: 'shape', detail: bad.join(', ') });
  } else if (raw.view !== undefined && raw.view !== null) problems.push({ part: 'view', code: 'shape' });

  return { session: s, problems };
}
