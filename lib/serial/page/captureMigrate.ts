// Old setups read the same (V1b, D506, D551): the one entry point the page calls on the parts a kept setup, a
// session or a link gives (after their own readers: readLoggers, checkTiles, session.ts, link.ts, planOpen), before
// they become the hub's parts. Each logger's captures join serial.captures (the same recipe, under any names, is
// joined once; a name taken by a different capture gets the logger's name in front, made a valid unique name:
// `temperature temp` → `temperature_temp`), the logger picks those values, with its old column names kept as headers
// where a value's name differs, so it writes the same bytes; its pinned columns become tiles of its port and value;
// and today's watches (`save: false`) become captures with tiles, the watch itself leaving the list; a watch's include
// and exclude steps go into its regex captures (BL620, D722: `withLines`) or, where a regex cannot hold them exactly
// (label=value pairs and the like), beside the capture as its `lines` (BL666, D731), so its tiles see the lines they saw. A
// logger whose captures cannot be picked as values (a values capture without names, a column named as a logger's own
// column, a column its spec names that no capture has) keeps them inline, unchanged (D551). Pure and idempotent.

import { escapeRegExp } from '../find';
import { capturesOf, regexGroups, type CaptureSpec, type ColumnSpec, type RegexCaptureSpec } from '../../logging/capture';
import type { LegacyLoggerSpec, LoggerSpec } from '../../logging/logger';
import type { RuleStep } from '../../logging/rule';
import { nameProblem } from '../../logging/steps';
import { uniqueValueName } from '../../logging/page/captureCheck';
import {
  captureValues, MAX_LIST_CAPTURES, MAX_LIST_VALUES, newCaptureId, regexColumns, valuesOf,
  type ListCapture, type PairValue,
} from '../../logging/page/captureList';
import { ROW_FIELDS } from '../../logging/page/capturePlan';
import { MAX_PATTERN } from '../../logging/page/loggerCheck';
import type { LoggerEntry } from '../../logging/page/loggers';
import type { ModelParts } from './modelParts';
import type { PortTileSpec, StripTileSpec, TileSpec, ValueTileSpec } from './tiles';

export interface MigrateNote {
  /** inline: a logger kept its captures (D551); watch: a watch left the loggers; tile: a tile with nothing to show was
   * left out; limit: the list was full. */
  kind: 'inline' | 'watch' | 'tile' | 'limit';
  logger?: string;
  tile?: string;
  detail: string;
}

export interface OldParts {
  captures?: readonly ListCapture[];
  loggers: readonly LoggerEntry[];
  tiles: readonly (TileSpec | StripTileSpec)[];
}

/** Names a header must not have: the engine's own columns and the template's fields (D547). */
export const HEADER_TAKEN: ReadonlySet<string> = new Set([...ROW_FIELDS, 'port']);
// eslint-disable-next-line no-control-regex
const HEADER_BAD = /[{}\u0000-\u001f]/;
export const headerProblem = (h: string): boolean => h === '' || h.length > 64 || HEADER_TAKEN.has(h) || HEADER_BAD.test(h);

// --- recipes: what a capture does, without its names --------------------------------------------------------------

function groupIndex(pattern: string, g: string | number | undefined): string | number {
  if (typeof g === 'number' || g === undefined) return g ?? -1;
  try {
    const i = regexGroups(pattern).indexOf(g);
    return i >= 0 ? i : g;
  } catch {
    return g;
  }
}

const regexRecipe = (pattern: string, caseSensitive: boolean | undefined, deviceTime: string | undefined, cols: readonly ColumnSpec[]): string =>
  JSON.stringify(['r', pattern, caseSensitive === false, deviceTime ?? '', cols.map((c) => [groupIndex(pattern, c.group), c.type ?? 'auto', c.unit ?? '', c.read ?? '', c.mods ?? []])]);

/** The lines a capture reads, as part of its recipe (BL666). */
const linesRecipe = (lines: readonly RuleStep[] | undefined): string =>
  lines && lines.length > 0 ? JSON.stringify(lines.map((s) => [s.kind, s.text, !!s.regex, s.caseSensitive !== false])) : '';

/** The recipe of an engine capture (null: a values capture without names, whose values are known only at run time). */
function specRecipe(s: CaptureSpec): string | null {
  if (s.kind === 'regex') return regexRecipe(s.pattern, s.caseSensitive, s.deviceTime, regexColumns(s.pattern, s.columns)) + linesRecipe(s.lines);
  if (!s.names || s.names.length === 0) return null;
  const mods = new Map((s.mods ?? []).map((m) => [m.name, m.mods]));
  return JSON.stringify(['p', s.names.map((n, i) => [n, s.units?.[i] ?? '', mods.get(s.as?.[i] || n) ?? []])]) + linesRecipe(s.lines);
}

function listRecipe(c: ListCapture): string {
  if (c.kind === 'regex') return regexRecipe(c.pattern, c.caseSensitive, c.deviceTime, regexColumns(c.pattern, c.columns)) + linesRecipe(c.lines);
  if (c.kind === 'pairs') return JSON.stringify(['p', c.values.map((v) => [v.label ?? v.name, v.unit ?? '', v.mods ?? []])]) + linesRecipe(c.lines);
  return JSON.stringify(['s', c.steps, c.unit ?? '', c.mods ?? []]);
}

/** An engine capture's column names, as the engine makes them. */
function specColumns(s: CaptureSpec): string[] {
  return s.kind === 'regex' ? regexColumns(s.pattern, s.columns).map((c) => c.name) : [...(s.names ?? [])];
}

// --- a watch's include and exclude steps as part of its captures (BL620, D722) -----------------------------------------

/** What the `i` flag compares two characters by (ECMAScript's Canonicalize without the `u` flag). */
function canon(c: number): number {
  const u = String.fromCharCode(c).toUpperCase();
  if (u.length !== 1) return c;
  const k = u.charCodeAt(0);
  return c >= 128 && k < 128 ? c : k;
}

/** By canonical character: the characters the `i` flag takes for each other (only those with more than one). */
let folds: Map<number, string> | null = null;

/** A plain text as a regex source that matches it in any case without the `i` flag, exactly as the flag would. */
function anyCase(text: string): string {
  if (folds === null) {
    const of = new Uint16Array(0x10000);
    const n = new Uint16Array(0x10000);
    for (let c = 0; c < 0x10000; c++) n[(of[c] = canon(c))]++;
    folds = new Map();
    for (let c = 0; c < 0x10000; c++) if (n[of[c]] > 1) folds.set(of[c], (folds.get(of[c]) ?? '') + String.fromCharCode(c));
  }
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const set = folds.get(canon(text.charCodeAt(i)));
    out += set === undefined ? escapeRegExp(text[i]) : `[${set}]`;
  }
  return out;
}

const groupCount = (source: string): number => (new RegExp(`${source}|`).exec('') as RegExpExecArray).length - 1;

/**
 * A capture that takes only the lines a watch's rule took (D722): each step is a lookahead over the whole line at its
 * start, as the steps' compiler writes which-lines steps (stepsCompile.ts), then the regex is looked for as before,
 * so its groups, their numbers and what they hold are the same. null when that cannot be said exactly: a values
 * capture (no regex), a regex step with groups of its own (they would be columns), a step and a capture that differ
 * in minding case where no class of letters can say it, a column that is the whole match of a regex with groups, or a
 * result over the list's pattern length. The steps are then kept beside the capture (its `lines`, BL666).
 */
export function withLines(s: CaptureSpec, steps: readonly RuleStep[]): RegexCaptureSpec | null {
  if (s.kind !== 'regex') return null;
  const loose = s.caseSensitive === false;
  let head = '^';
  try {
    for (const st of steps) {
      const stepLoose = st.caseSensitive === false;
      let src: string;
      if (st.regex) {
        if (stepLoose !== loose || groupCount(st.text) !== 0) return null;
        src = st.text;
      } else if (stepLoose === loose) src = escapeRegExp(st.text);
      else if (stepLoose) src = anyCase(st.text);
      else return null;
      head += `${st.kind === 'include' ? '(?=' : '(?!'}[\\s\\S]*?(?:${src}))`;
    }
    head += '[\\s\\S]*?';
    const cols = regexColumns(s.pattern, s.columns);
    let out: RegexCaptureSpec;
    if (!cols.some((c) => c.group === 0)) out = { ...s, pattern: `${head}(?:${s.pattern})` };
    // the whole match as a column: the regex becomes group 1, which only a regex without groups (and without `\\1`) allows
    else if (cols.every((c) => c.group === 0) && groupCount(s.pattern) === 0 && !/\\[1-9]/.test(s.pattern)) out = { ...s, pattern: `${head}(${s.pattern})`, columns: cols.map((c) => ({ ...c, group: 1 })) };
    else return null;
    if (out.pattern.length > MAX_PATTERN) return null;
    new RegExp(out.pattern, loose ? 'i' : '');
    return out;
  } catch {
    return null;
  }
}

// --- the migration -------------------------------------------------------------------------------------------------

class Joiner {
  readonly list: ListCapture[];
  private readonly taken = new Set<string>();
  private readonly recipes = new Map<string, string>();
  private values: number;

  constructor(start: readonly ListCapture[], readonly notes: MigrateNote[]) {
    this.list = [...start];
    for (const c of this.list) this.recipes.set(listRecipe(c), c.id);
    const vs = valuesOf(this.list);
    for (const v of vs) this.taken.add(v.name);
    this.values = vs.length;
  }

  /** A column's value name for a new capture of logger `ln` (D506, D552). */
  private nameFor(col: string, ln: string): string {
    if (!nameProblem(col) && !this.taken.has(col)) return col;
    const own = uniqueValueName(col, new Set());
    if (!this.taken.has(own)) return own;
    const pre = uniqueValueName(ln, new Set()).slice(0, Math.max(1, 31 - own.length));
    return uniqueValueName(`${pre}_${own}`, this.taken);
  }

  /** The capture joined (or found): its value names by the spec's column position, or null. */
  join(s: CaptureSpec, ln: string): string[] | null {
    const key = specRecipe(s);
    if (key === null) return null;
    const cols = specColumns(s);
    const found = this.recipes.get(key);
    if (found !== undefined) {
      const c = this.list.find((x) => x.id === found) as ListCapture;
      const names = captureValues(c).map((v) => v.name);
      return names.length === cols.length ? names : null;
    }
    if (this.list.length >= MAX_LIST_CAPTURES || this.values + cols.length > MAX_LIST_VALUES) {
      this.notes.push({ kind: 'limit', logger: ln, detail: `The captures list is full: “${ln}” keeps its captures.` });
      return null;
    }
    const names = cols.map((n) => {
      const v = this.nameFor(n, ln);
      this.taken.add(v);
      return v;
    });
    const id = newCaptureId(this.list);
    let c: ListCapture;
    if (s.kind === 'regex') {
      c = { id, kind: 'regex', pattern: s.pattern };
      if (s.caseSensitive === false) c.caseSensitive = false;
      if (s.deviceTime) c.deviceTime = s.deviceTime;
      if (names.some((v, i) => v !== cols[i])) c.columns = regexColumns(s.pattern, s.columns).map((col, i) => ({ ...col, name: names[i] }));
      else if (s.columns && s.columns.length > 0) c.columns = s.columns.map((col) => ({ ...col }));
    } else {
      const mods = new Map((s.mods ?? []).map((m) => [m.name, m.mods]));
      c = {
        id, kind: 'pairs',
        values: cols.map((label, i): PairValue => {
          const v: PairValue = names[i] === label ? { name: label } : { name: names[i], label };
          const m = mods.get(label);
          if (m && m.length > 0) v.mods = m;
          return v;
        }),
      };
    }
    if (s.lines && s.lines.length > 0) c.lines = [...s.lines];
    this.list.push(c);
    this.recipes.set(key, id);
    this.values += cols.length;
    return names;
  }
}

/** The logger in V1b's form (values, headers; spec without captures and named by value), or null to keep it inline. */
function asPicks(e: LoggerEntry, specs: readonly CaptureSpec[], joined: (string[] | null)[]): LoggerEntry | null {
  if (joined.some((j) => j === null)) return null;
  const colMap = new Map<string, string>();
  const values: string[] = [];
  const headers: Record<string, string> = {};
  for (let k = 0; k < specs.length; k++) {
    const cols = specColumns(specs[k]);
    const names = joined[k] as string[];
    for (let i = 0; i < cols.length; i++) {
      if (headerProblem(cols[i])) return null;
      if (!colMap.has(cols[i])) colMap.set(cols[i], names[i]);
      if (values.includes(names[i])) continue;
      values.push(names[i]);
      if (names[i] !== cols[i]) headers[names[i]] = cols[i];
    }
  }
  const { capture: _one, captures: _many, ...spec } = e.spec as LegacyLoggerSpec;
  const out: LoggerSpec = spec;
  if (spec.columns) {
    if (spec.columns.some((n) => !colMap.has(n) && !ROW_FIELDS.includes(n))) return null;
    out.columns = spec.columns.map((n) => colMap.get(n) ?? n);
  }
  const oc = spec.throttle?.onChange;
  if (spec.throttle && Array.isArray(oc)) {
    out.throttle = { ...spec.throttle, onChange: (oc as readonly string[]).filter((n) => colMap.has(n)).map((n) => colMap.get(n) as string) };
  }
  const r: LoggerEntry = { ...e, spec: out, values };
  if (Object.keys(headers).length > 0) r.headers = headers;
  return r;
}

const isOldTile = (t: TileSpec | StripTileSpec): t is ValueTileSpec => t.kind === 'value' && 'logger' in t;

/**
 * Old parts in V1b's model (D506, D551): captures joined to the list, loggers picking values (or kept inline), watches
 * left out, tiles of a port and a value. Parts already in the new form pass unchanged, so a second run changes nothing.
 */
export function migrate(parts: OldParts): ModelParts & { notes: MigrateNote[] } {
  const notes: MigrateNote[] = [];
  const j = new Joiner(parts.captures ?? [], notes);
  const pinned = new Map<string, string[]>();
  for (const t of parts.tiles) if (isOldTile(t)) pinned.set(t.logger, [...(pinned.get(t.logger) ?? []), t.column]);
  /** Per logger name: its port and the value of each of its columns (for its tiles). */
  const cols = new Map<string, { e: LoggerEntry; map: Map<string, string> }>();
  const loggers: LoggerEntry[] = [];
  for (const e of parts.loggers) {
    if (e.values) {
      loggers.push(e);
      continue;
    }
    let specs = capturesOf(e.spec);
    // BL620, BL666 (D722, D731): a watch's steps go with each of its captures, in its regex or beside it
    const steps = e.spec.save === false ? e.spec.rule?.steps : undefined;
    if (steps && steps.length > 0) specs = specs.map((s) => withLines(s, steps) ?? { ...s, lines: steps });
    const joined = specs.map((s) => j.join(s, e.spec.name));
    const map = new Map<string, string>();
    specs.forEach((s, k) => {
      const names = joined[k];
      if (names) specColumns(s).forEach((c, i) => map.has(c) || map.set(c, names[i]));
      else if (s.kind === 'values' && (!s.names || s.names.length === 0)) {
        // the values come from the first line: the columns pinned as tiles are the labels to read (for the tiles)
        const labels = [...new Set(pinned.get(e.spec.name) ?? [])].filter((l) => !map.has(l));
        if (labels.length === 0) return;
        const got = j.join({ kind: 'values', names: labels, ...(s.lines ? { lines: s.lines } : {}) }, e.spec.name);
        if (got) labels.forEach((l, i) => map.set(l, got[i]));
      }
    });
    cols.set(e.spec.name, { e, map });
    if (e.spec.save === false) {
      notes.push({ kind: 'watch', logger: e.spec.name, detail: `The watch “${e.spec.name}” became captures with tiles.` });
      continue;
    }
    const picks = asPicks(e, specs, joined);
    if (picks) loggers.push(picks);
    else {
      loggers.push(e);
      notes.push({ kind: 'inline', logger: e.spec.name, detail: `“${e.spec.name}” keeps its own captures.` });
    }
  }
  const tiles: StripTileSpec[] = [];
  for (const t of parts.tiles) {
    if (!isOldTile(t)) {
      tiles.push(t);
      continue;
    }
    const c = cols.get(t.logger);
    const value = c?.map.get(t.column);
    if (!c || value === undefined) {
      notes.push({ kind: 'tile', tile: t.id, logger: t.logger, detail: `The tile “${t.label || t.column}” has no logger or column to show.` });
      continue;
    }
    const { logger: _l, column: _c, kind, id, ...look } = t;
    const pt: PortTileSpec = { kind, id, port: c.e.port, portName: c.e.portName, value, ...look };
    tiles.push(pt);
  }
  return { captures: j.list, loggers, tiles, notes };
}
