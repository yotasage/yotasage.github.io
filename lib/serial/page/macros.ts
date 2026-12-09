// Macros (S5p, D103; ux.md "Macros", D25): buttons that send a text (with escapes), with their own line end or the
// profile's, an optional F-key (F1–F12; one macro per key: giving a key to a macro takes it from the one that had it),
// a repeat (every N ms, a number of times or until clicked again) and the "send on connect" flag. Kept per profile in
// localStorage under MACROS_KEY in the checked form below. The repeat's timing runs where the port is (the worker); this
// module has its schedule (RepeatSchedule), which never sends a burst to catch up. Framework-free.

import type { MacroPreset } from '../devices';
import type { LineEnd } from '../profiles';
import { encodeSend, type Encoded } from './escapes';

export const MACROS_KEY = 'serial.macros';
export const MACROS_VERSION = 1;
export const MAX_MACROS = 64;
export const MAX_MACRO_NAME = 64;
export const MAX_MACRO_TEXT = 4096;
export const MIN_REPEAT_MS = 10;
export const MAX_REPEAT_MS = 86_400_000;
export const MAX_REPEAT_COUNT = 1_000_000;
export const MAX_MACRO_SETS = 64;
/** The commands on connect the port layer takes (D57). */
export const MAX_CONNECT = 16;

export interface Repeat {
  /** ms between sends (MIN_REPEAT_MS … MAX_REPEAT_MS). */
  every: number;
  /** Sends in all, counting the first; 0: until stopped. */
  count: number;
}

export interface Macro {
  /** Unique in its set: [A-Za-z0-9_-], 1–32 characters. */
  id: string;
  name: string;
  text: string;
  /** Escapes read in `text` (default on, as the send bar). */
  escapes: boolean;
  /** Its own line end, or 'profile' for the port's. */
  lineEnd: LineEnd | 'profile';
  /** F1–F12 as 1–12, or 0 for none. */
  key: number;
  repeat: Repeat | null;
  /** D25: sent after every open and reconnect. */
  onConnect: boolean;
}

const ID = /^[A-Za-z0-9_-]{1,32}$/;
const LINE_ENDS: readonly (LineEnd | 'profile')[] = ['none', 'cr', 'lf', 'crlf', 'profile'];

export function newMacroId(list: readonly Macro[]): string {
  const used = new Set(list.map((m) => m.id));
  for (let i = list.length + 1; ; i++) if (!used.has(`m${i}`)) return `m${i}`;
}

export function blankMacro(list: readonly Macro[]): Macro {
  return { id: newMacroId(list), name: '', text: '', escapes: true, lineEnd: 'profile', key: 0, repeat: null, onConnect: false };
}

/** An example's macro (devices/index.ts) as a Macro. */
export function macroFromPreset(p: MacroPreset, list: readonly Macro[]): Macro {
  return {
    ...blankMacro(list),
    name: p.label.slice(0, MAX_MACRO_NAME),
    text: p.text.slice(0, MAX_MACRO_TEXT),
    repeat: p.repeatMs ? { every: clampEvery(p.repeatMs), count: 0 } : null,
  };
}

const clampEvery = (ms: number) => Math.min(MAX_REPEAT_MS, Math.max(MIN_REPEAT_MS, Math.round(ms)));

/** The checked form of one macro, or null when it is not one (no id, no text and no name). */
export function checkMacro(x: unknown): Macro | null {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
  const o = x as Record<string, unknown>;
  if (typeof o.id !== 'string' || !ID.test(o.id)) return null;
  const name = typeof o.name === 'string' ? o.name.slice(0, MAX_MACRO_NAME) : '';
  const text = typeof o.text === 'string' ? o.text.slice(0, MAX_MACRO_TEXT) : '';
  if (name === '' && text === '') return null;
  const key = typeof o.key === 'number' && Number.isInteger(o.key) && o.key >= 1 && o.key <= 12 ? o.key : 0;
  let repeat: Repeat | null = null;
  const r = o.repeat as Record<string, unknown> | null | undefined;
  if (r && typeof r === 'object' && typeof r.every === 'number' && Number.isFinite(r.every) && r.every > 0) {
    const c = r.count;
    repeat = {
      every: clampEvery(r.every),
      count: typeof c === 'number' && Number.isInteger(c) && c > 0 ? Math.min(c, MAX_REPEAT_COUNT) : 0,
    };
  }
  return {
    id: o.id,
    name,
    text,
    escapes: o.escapes !== false,
    lineEnd: LINE_ENDS.includes(o.lineEnd as LineEnd) ? (o.lineEnd as LineEnd) : 'profile',
    key,
    repeat,
    onConnect: o.onConnect === true,
  };
}

/** A checked list: bad entries and repeated ids dropped, a key held twice kept by the first only, at most MAX_MACROS. */
export function checkMacros(x: unknown): Macro[] {
  if (!Array.isArray(x)) return [];
  const out: Macro[] = [];
  const ids = new Set<string>();
  const keys = new Set<number>();
  for (const e of x) {
    const m = checkMacro(e);
    if (!m || ids.has(m.id)) continue;
    if (m.key && keys.has(m.key)) m.key = 0;
    ids.add(m.id);
    if (m.key) keys.add(m.key);
    out.push(m);
    if (out.length >= MAX_MACROS) break;
  }
  return out;
}

/** Macros per profile id (or `device:<id>` for an example), the set used last at the end. */
export type MacroSets = Map<string, Macro[]>;

export function readMacroSets(json: string | null | undefined): MacroSets {
  const all: MacroSets = new Map();
  if (!json) return all;
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return all;
  }
  const sets = raw && typeof raw === 'object' ? (raw as { sets?: unknown }).sets : null;
  if (!Array.isArray(sets)) return all;
  for (const s of sets.slice(-MAX_MACRO_SETS)) {
    if (!Array.isArray(s) || typeof s[0] !== 'string' || s[0].length === 0 || s[0].length > 128) continue;
    all.delete(s[0]);
    all.set(s[0], checkMacros(s[1]));
  }
  return all;
}

/** The kept form: `{ v: 1, sets: [[profile id, macros], …] }`. */
export function writeMacroSets(all: MacroSets): string {
  const sets: [string, Macro[]][] = [];
  for (const [k, list] of all) if (list.length > 0) sets.push([k, list]);
  return JSON.stringify({ v: MACROS_VERSION, sets: sets.slice(-MAX_MACRO_SETS) });
}

// --- F-keys ----------------------------------------------------------------------------------------------------------

/** F-keys the browser or system may take before the page sees them (the editor warns; the key still works where the
 * browser lets the page have it). */
export const KEY_NOTES: Readonly<Record<number, 'help' | 'find' | 'reload' | 'caret' | 'fullscreen' | 'devtools'>> = {
  1: 'help', 3: 'find', 5: 'reload', 7: 'caret', 11: 'fullscreen', 12: 'devtools',
};

/** The F-key number of a KeyboardEvent's `key` ('F1'…'F12'), or 0. Keys with Ctrl, Alt or Meta are not macros'. */
export function fKey(e: { key: string; ctrlKey?: boolean; altKey?: boolean; metaKey?: boolean }): number {
  if (e.ctrlKey || e.altKey || e.metaKey) return 0;
  const m = /^F([1-9]|1[0-2])$/.exec(e.key);
  return m ? Number(m[1]) : 0;
}

/** The macro on each F-key (the first that holds it). */
export function keyMap(list: readonly Macro[]): Map<number, Macro> {
  const map = new Map<number, Macro>();
  for (const m of list) if (m.key && !map.has(m.key)) map.set(m.key, m);
  return map;
}

/** F-keys held by more than one macro (only in a list that was not checked). */
export function keyConflicts(list: readonly Macro[]): { key: number; ids: string[] }[] {
  const by = new Map<number, string[]>();
  for (const m of list) if (m.key) by.set(m.key, [...(by.get(m.key) ?? []), m.id]);
  return [...by].filter(([, ids]) => ids.length > 1).map(([key, ids]) => ({ key, ids }));
}

/** The list with `key` given to macro `id` (0 takes its key away); the macro that had the key loses it (`took`). */
export function assignKey(list: readonly Macro[], id: string, key: number): { list: Macro[]; took: Macro | null } {
  const k = Number.isInteger(key) && key >= 1 && key <= 12 ? key : 0;
  let took: Macro | null = null;
  const out = list.map((m) => {
    if (m.id === id) return m.key === k ? m : { ...m, key: k };
    if (k && m.key === k) {
      took = m;
      return { ...m, key: 0 };
    }
    return m;
  });
  return { list: out, took };
}

/** The lowest F-key no macro holds, or 0. */
export function freeKey(list: readonly Macro[]): number {
  const used = new Set(list.map((m) => m.key));
  for (let k = 1; k <= 12; k++) if (!used.has(k)) return k;
  return 0;
}

// --- sending ---------------------------------------------------------------------------------------------------------

/** The bytes a macro sends (an error names a bad escape). */
export function macroBytes(m: Macro, profileEnd: LineEnd): Encoded {
  return encodeSend(m.text, m.escapes, m.lineEnd === 'profile' ? profileEnd : m.lineEnd);
}

const strict = new TextDecoder('utf-8', { fatal: true });

/**
 * The texts for the port layer's commands on connect (SourceSpec.connectCommands, each already with its line end):
 * the flagged macros in order, at most MAX_CONNECT. A macro with a bad escape is left out (`bad`), and so is one whose
 * bytes are not UTF-8 (`\xFF`), which the string form cannot carry (`raw`; see notes-S5p.md).
 */
export function connectCommands(list: readonly Macro[], profileEnd: LineEnd): { texts: string[]; bad: string[]; raw: string[] } {
  const texts: string[] = [], bad: string[] = [], raw: string[] = [];
  for (const m of list) {
    if (!m.onConnect) continue;
    const e = macroBytes(m, profileEnd);
    if (!e.bytes) {
      bad.push(m.id);
      continue;
    }
    let t: string;
    try {
      t = strict.decode(e.bytes);
    } catch {
      raw.push(m.id);
      continue;
    }
    if (texts.length < MAX_CONNECT) texts.push(t);
  }
  return { texts, bad, raw };
}

// --- repeat ----------------------------------------------------------------------------------------------------------

/**
 * The schedule of a repeating macro: sends at start, start + every, start + 2·every … (no drift from late timers). When
 * a send is due more than one interval late (a sleeping tab, a busy port), the missed ones are skipped, counted in
 * `skipped` (not counted against `count`), and the next is the first one still ahead: a repeat never sends a burst to
 * catch up.
 */
export class RepeatSchedule {
  /** Sends made. */
  sent = 0;
  skipped = 0;
  /** When the next send is due (ms, the caller's clock); Infinity when done. */
  next: number;
  private k = 0;

  constructor(readonly repeat: Repeat, readonly start: number) {
    this.next = start;
  }

  get done(): boolean {
    return this.next === Infinity;
  }

  /** Is a send due at `now`? When true, the caller sends once and the schedule moves on. */
  take(now: number): boolean {
    if (now < this.next) return false;
    const every = this.repeat.every;
    const late = Math.floor((now - this.next) / every);
    if (late > 0) {
      this.k += late;
      this.skipped += late;
    }
    this.sent++;
    this.k++;
    const left = this.repeat.count === 0 ? Infinity : this.repeat.count - this.sent;
    this.next = left <= 0 ? Infinity : this.start + this.k * every;
    return true;
  }

  /** What the macro's button shows: sends made, and of how many (0: until stopped). */
  get label(): { sent: number; of: number } {
    return { sent: this.sent, of: this.repeat.count };
  }
}
