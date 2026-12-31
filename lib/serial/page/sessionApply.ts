// The session file on the page (S5e2, D107, D195–D209): the page's setup as a Session (`sessionOf`), the regexes a
// file holds for the D45 trial (`sessionPatterns`), the entries a runaway leaves out (`withoutRunaways`), what the file
// would start, send and repeat (`sessionSummary`), and the hub's parts after "Open session" (`planOpen`), which the page
// applies as one undo entry. Framework-free (Node tests in sessionApply.test.ts).

import type { DeviceId } from '../devices';
import { MAX_PROFILES, type PortProfile } from '../profiles';
import type { Settings } from '../settings';
import { cleanSpec, newLoggerId, nextColour, uniqueName, type LoggerEntry } from '../../logging/page/loggers';
import { specPatterns } from '../../logging/page/loggerPreview';
import { migrate } from './captureMigrate';
import { newFilterId, type FilterSpec as ViewFilter } from './readingSettings';
import { emptySession, type FilterSpec, type Problem, type Session, type SessionLogger, type SessionPart, type SessionSource } from './session';

/** The hub's parts a session file sets. */
export type SessionParts = Pick<Settings, 'ports' | 'macros' | 'rules' | 'tiles' | 'loggers' | 'filters' | 'view' | 'captures'>;
export const SESSION_PARTS: readonly (keyof SessionParts)[] = ['ports', 'macros', 'rules', 'tiles', 'loggers', 'filters', 'view', 'captures'];

/** A source open on the page as the session sees it. */
export interface OpenSource {
  id: string;
  kind: 'device' | 'port';
  device?: DeviceId;
  /** D130's port key (`device:lab-board`, `usb:2e8a-000a`). */
  key: string;
  /** The profile's id of a port (null for an example or a port without one). */
  profile: string | null;
}

/** An example's source id on the page (SerialTool's openExample). */
export const exampleSourceId = (d: DeviceId | string): string => `dev-${d}`;

/** The page's setup as a session (never received data or the send history, D107). */
export function sessionOf(s: SessionParts, open: readonly OpenSource[]): Session {
  const out = emptySession();
  for (const o of open) {
    if (o.kind === 'device' && o.device) out.sources.push({ kind: 'device', device: o.device });
    else if (o.kind === 'port' && o.profile && s.ports.list.some((p) => p.id === o.profile)) out.sources.push({ kind: 'port', profile: o.profile });
  }
  out.profiles = s.ports.list.map((p) => ({ ...p }));
  out.loggers = s.loggers.list.map((e): SessionLogger => ({
    spec: e.spec, on: e.on, port: e.port, portName: e.portName, colour: e.colour, dest: e.dest, ...(e.values ? { values: e.values } : {}), ...(e.headers ? { headers: e.headers } : {}),
  }));
  out.captures = s.captures.list;
  out.macros = Object.entries(s.macros.sets).filter(([, l]) => l.length > 0);
  out.colours = s.rules.list;
  out.tiles = s.tiles.list;
  for (const [id, list] of Object.entries(s.filters.by)) {
    const src = open.find((o) => o.id === id);
    const key = src ? src.key : id.startsWith('dev-') ? `device:${id.slice(4)}` : '';
    if (!key) continue;
    for (const f of list) {
      if (!f.text) continue;
      const x: FilterSpec = { text: f.text, regex: f.regex, caseSensitive: f.caseSensitive, mode: f.mode, source: key };
      if (!f.on) x.on = false;
      out.filters.push(x);
    }
  }
  out.view = { ...s.view };
  return out;
}

/** A regex of the file for the trial: its part, its entry's place, the entry's name and where in the entry. */
export interface SessionPattern {
  part: 'loggers' | 'colours' | 'filters' | 'captures';
  index: number;
  name: string;
  where: string;
  pattern: string;
  flags: string;
}

export function sessionPatterns(s: Session): SessionPattern[] {
  const out: SessionPattern[] = [];
  s.loggers.forEach((l, i) => {
    for (const p of specPatterns(l.spec)) out.push({ part: 'loggers', index: i, name: l.spec.name, where: p.where, pattern: p.pattern, flags: p.flags });
  });
  // V2a: the list's regex captures (steps compile to regexes that cannot run away, D524)
  s.captures.forEach((c, i) => {
    if (c.kind === 'regex') out.push({ part: 'captures', index: i, name: c.id, where: 'pattern', pattern: c.pattern, flags: c.caseSensitive === false ? 'i' : '' });
    // BL666: the regexes of the lines it reads
    if (c.kind !== 'steps') for (const l of c.lines ?? []) if (l.regex) out.push({ part: 'captures', index: i, name: c.id, where: 'pattern', pattern: l.text, flags: l.caseSensitive === false ? 'i' : '' });
  });
  s.colours.forEach((r, i) => {
    if (r.regex && r.text) out.push({ part: 'colours', index: i, name: r.text, where: 'text', pattern: r.text, flags: r.caseSensitive ? '' : 'i' });
  });
  s.filters.forEach((f, i) => {
    if (f.regex) out.push({ part: 'filters', index: i, name: f.text, where: 'text', pattern: f.text, flags: f.caseSensitive ? '' : 'i' });
  });
  return out;
}

/**
 * Lines the trial runs every pattern over besides the ports' own newest lines (D197): long runs that make the common
 * catastrophic forms (`(.+)+X`, `(\w+\s?)*$`, `(\d+)*x`) take exponential time, so a runaway is caught even when no
 * port is open.
 */
export const STRESS_LINES: readonly string[] = [
  'x'.repeat(48),
  'a'.repeat(40) + '!',
  '1'.repeat(40) + 'x',
  'word '.repeat(12) + '!',
  'temp: 25.05 C hum: 40.1 % ' + '0.'.repeat(20) + '!',
];

/** A pattern that ran past the trial's limit (or did not compile), with what the review shows. */
export interface Runaway extends SessionPattern {
  ms: number;
  /** 'regex': it does not compile in the browser (the reader's own check passed it). */
  kind: 'runaway' | 'regex';
  message?: string;
}

/** The session without the entries whose patterns ran away, and their problems (code 'regex', the detail names it). */
export function withoutRunaways(s: Session, hits: readonly Runaway[]): { session: Session; problems: Problem[] } {
  const drop = (part: SessionPattern['part']) => new Set(hits.filter((h) => h.part === part).map((h) => h.index));
  const dl = drop('loggers'), dc = drop('colours'), df = drop('filters'), dk = drop('captures');
  const problems: Problem[] = [];
  const seen = new Set<string>();
  for (const h of hits) {
    const k = `${h.part}:${h.index}`;
    if (seen.has(k)) continue;
    seen.add(k);
    problems.push({ part: h.part as SessionPart, index: h.index, name: h.name, code: 'regex', detail: h.kind === 'runaway' ? `runaway:${h.where}:${Math.round(h.ms)}` : `error:${h.where}:${h.message ?? ''}` });
  }
  return {
    session: {
      ...s,
      loggers: s.loggers.filter((_, i) => !dl.has(i)),
      colours: s.colours.filter((_, i) => !dc.has(i)),
      filters: s.filters.filter((_, i) => !df.has(i)),
      captures: s.captures.filter((_, i) => !dk.has(i)),
    },
    problems,
  };
}

export interface SessionSummary {
  examples: DeviceId[];
  /** Ports by their profile's name. */
  ports: string[];
  loggers: string[];
  /** Loggers that start once their port is open (on, and not started by hand). */
  autoStart: string[];
  /** Loggers that save to a folder (the folder itself cannot be in a file, D201). */
  toFolder: string[];
  /** Texts sent on connect: each port profile's commands and the macros flagged "send on connect". */
  onConnect: { where: string; text: string }[];
  /** Macros that repeat, with their interval in ms. */
  repeating: { name: string; every: number }[];
  macros: number;
  colours: number;
  tiles: number;
  filters: number;
  view: boolean;
}

export function sessionSummary(s: Session, startLoggers = true): SessionSummary {
  const profileName = (id: string) => s.profiles.find((p) => p.id === id)?.name || id;
  const onConnect: SessionSummary['onConnect'] = [];
  for (const p of s.profiles) for (const c of p.connectCommands) onConnect.push({ where: p.name || p.id, text: c });
  for (const [key, list] of s.macros) for (const m of list) if (m.onConnect) onConnect.push({ where: key.startsWith('device:') ? key.slice(7) : profileName(key), text: m.text });
  const repeating: SessionSummary['repeating'] = [];
  for (const [, list] of s.macros) for (const m of list) if (m.repeat) repeating.push({ name: m.name, every: m.repeat.every });
  return {
    examples: s.sources.flatMap((x) => (x.kind === 'device' ? [x.device] : [])),
    ports: s.sources.flatMap((x) => (x.kind === 'port' ? [profileName(x.profile)] : [])),
    loggers: s.loggers.map((l) => l.spec.name),
    autoStart: startLoggers ? s.loggers.filter((l) => l.on && (!l.spec.start || l.spec.start.kind !== 'manual')).map((l) => l.spec.name) : [],
    toFolder: s.loggers.filter((l) => l.dest === 'folder').map((l) => l.spec.name),
    onConnect,
    repeating,
    macros: s.macros.reduce((n, [, l]) => n + l.length, 0),
    colours: s.colours.length,
    tiles: s.tiles.length,
    filters: s.filters.length,
    view: s.view !== null,
  };
}

export interface OpenOptions {
  /** The page's sources now (filters of a port find its source id here). */
  open: readonly OpenSource[];
  /** The port a logger without one goes to (the page's shown port), or null. */
  fallback: { key: string; name: string } | null;
  /** Off: every logger comes in stopped. */
  startLoggers: boolean;
  palette: readonly string[];
}

export interface OpenPlan {
  /** The parts after the open (the page restores them all as one undo entry). */
  after: SessionParts;
  /** Examples and port profiles to open that are not open yet. */
  examples: DeviceId[];
  ports: PortProfile[];
  /** Entries left out by the plan (a logger without a port, filters of a port that is not open). */
  problems: Problem[];
}

/**
 * The parts after opening `s` over `cur` (D195): loggers, colour rules, tiles and filters are the file's; profiles and
 * macro sets merge by id (the file's win); the view is the file's when it has one. Loggers get ids no logger has now, so
 * the worker sees new loggers, not edits.
 */
export function planOpen(s: Session, cur: SessionParts, o: OpenOptions): OpenPlan {
  const problems: Problem[] = [];
  // the file's profiles as they are, in its order, then the visitor's others
  const profiles = [...s.profiles, ...cur.ports.list.filter((p) => !s.profiles.some((x) => x.id === p.id))].slice(0, MAX_PROFILES);

  const sets = { ...cur.macros.sets };
  for (const [k, list] of s.macros) sets[k] = list;

  const loggers: LoggerEntry[] = [];
  const taken = [...cur.loggers.list];
  const firstSource = s.sources[0];
  const firstKey: { key: string; name: string } | null = firstSource
    ? firstSource.kind === 'device'
      ? { key: `device:${firstSource.device}`, name: firstSource.device }
      : { key: portKeyOfProfile(s.profiles.find((p) => p.id === firstSource.profile)), name: s.profiles.find((p) => p.id === firstSource.profile)?.name ?? '' }
    : null;
  s.loggers.forEach((l, i) => {
    const port = l.port ? { key: l.port, name: l.portName ?? '' } : o.fallback ?? firstKey;
    if (!port || !port.key) {
      problems.push({ part: 'loggers', index: i, name: l.spec.name, code: 'unknown', detail: 'port' });
      return;
    }
    const id = newLoggerId([...taken, ...loggers]);
    const spec = cleanSpec(l.spec);
    const e: LoggerEntry = {
      id, port: port.key, portName: port.name, spec: { ...spec, name: uniqueName(loggers, spec.name) },
      on: o.startLoggers && l.on, colour: l.colour ?? nextColour(loggers, o.palette), dest: l.dest ?? 'browser',
      ...(l.values ? { values: l.values } : {}), ...(l.headers ? { headers: l.headers } : {}),
    };
    loggers.push(e);
  });
  // V2a (D506, D568): the file's captures, loggers and tiles in the model (a file from before: its loggers' captures
  // join the list, its tiles become tiles of a port and a value)
  const model = migrate({ captures: s.captures, loggers, tiles: s.tiles });

  const by: Record<string, ViewFilter[]> = {};
  const idOfKey = (key: string): string | null => {
    const src = o.open.find((x) => x.key === key);
    if (src) return src.id;
    if (key.startsWith('device:')) return exampleSourceId(key.slice(7));
    return null;
  };
  s.filters.forEach((f, i) => {
    const id = f.source ? idOfKey(f.source) : null;
    if (!id) {
      problems.push({ part: 'filters', index: i, name: f.text, code: 'unknown', detail: 'port' });
      return;
    }
    const list = (by[id] ??= []);
    list.push({ id: newFilterId(list), text: f.text, regex: f.regex, caseSensitive: f.caseSensitive, mode: f.mode, on: f.on !== false });
  });

  const openKeys = new Set(o.open.map((x) => x.key));
  const openProfiles = new Set(o.open.map((x) => x.profile).filter((x): x is string => !!x));
  return {
    after: {
      ports: { list: profiles },
      macros: { sets },
      rules: { list: s.colours },
      tiles: { ...cur.tiles, list: model.tiles },
      loggers: { list: model.loggers },
      captures: { list: model.captures },
      filters: { by },
      view: s.view ?? cur.view,
    },
    examples: s.sources.flatMap((x: SessionSource) => (x.kind === 'device' && !openKeys.has(`device:${x.device}`) ? [x.device] : [])),
    ports: s.sources.flatMap((x: SessionSource) => {
      if (x.kind !== 'port' || openProfiles.has(x.profile)) return [];
      const p = profiles.find((q) => q.id === x.profile);
      return p ? [p] : [];
    }),
    problems,
  };
}

/** D130's key of a profile's port (`usb:vvvv-pppp`, `x` for an ID it lacks). */
export function portKeyOfProfile(p: PortProfile | undefined): string {
  if (!p) return '';
  const h = (n?: number) => (n === undefined ? 'x' : n.toString(16).padStart(4, '0'));
  return `usb:${h(p.ids.usbVendorId)}-${h(p.ids.usbProductId)}`;
}

/** The file's text without its save time, for comparing two saves (the round trip). */
export function normalSession(text: string): string {
  const o = JSON.parse(text) as Record<string, unknown>;
  delete o.saved;
  return JSON.stringify(o);
}
