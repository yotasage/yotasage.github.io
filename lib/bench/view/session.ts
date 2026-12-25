// Instrument control, step G3 (docs/debug-log/plan.md): what one tab keeps across a reload of itself, in
// `sessionStorage` (never `localStorage`: a new tab, a new window or a new visit starts without it). Framework-free.
//
// - The debug log's on-state and its categories (owner's answer 2): written at the visitor's Start (and when a tick
//   changes while it is on), removed at Stop. After a reload of that tab the page starts the log again (a new file).
// - The keys of the connected instruments ("Reconnect after a reload"): written as they change while the setting is
//   on. After a reload of that tab the page asks the worker to connect those again, and only those.
//
// Both are read only when this document was loaded by a reload of the tool's own page (`carriesOver`): a page
// reached by a link, a duplicated tab or the back button starts as a new visit does.

import { CATEGORY_IDS, isCategory, type CategoryId } from '../../debuglog';
import type { InstrumentStatus } from '../worker/protocol';

export const DEBUG_SESSION_KEY = 'bench.debugLog';
export const CONNECTED_KEY = 'bench.connected';
const VERSION = 1;
const MAX_KEYS = 64;

/** The debug log as the tab left it: on, with these categories (in the order of CATEGORY_IDS). */
export interface DebugSession {
  categories: CategoryId[];
  /** Unix ms of the visitor's Start (the first one of the chain of reloads). */
  since: number;
}

export function serializeDebugSession(categories: readonly CategoryId[], since: number): string {
  return JSON.stringify({ v: VERSION, on: true, categories: CATEGORY_IDS.filter((c) => categories.includes(c)), since });
}

/** The stored text as the debug log's on-state, or null (none, another version, nothing valid in it). */
export function parseDebugSession(text: string | null | undefined): DebugSession | null {
  if (text === null || text === undefined || text === '') return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (raw === null || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (o.v !== VERSION || o.on !== true || !Array.isArray(o.categories)) return null;
  const categories = CATEGORY_IDS.filter((c) => (o.categories as unknown[]).some((x) => isCategory(x) && x === c));
  if (categories.length === 0) return null;
  const since = typeof o.since === 'number' && Number.isFinite(o.since) && o.since > 0 ? o.since : 0;
  return { categories, since };
}

/** The statuses that count as connected for "Reconnect after a reload": the link is there or is being looked for
 * again by itself. Not an instrument only remembered, given back or closed by the visitor. */
const KEPT: ReadonlySet<InstrumentStatus> = new Set<InstrumentStatus>(['starting', 'connected', 'paused', 'lost', 'notAnswering', 'frozen']);

/** The keys to keep for a reload: the instruments connected now, sorted, at most 64. */
export function connectedKeys(instruments: readonly { key: string; status: InstrumentStatus }[]): string[] {
  const out: string[] = [];
  for (const i of instruments) if (KEPT.has(i.status) && !out.includes(i.key)) out.push(i.key);
  return out.sort().slice(0, MAX_KEYS);
}

export function serializeKeys(keys: readonly string[]): string {
  return JSON.stringify({ v: VERSION, keys: keys.slice(0, MAX_KEYS) });
}

/** The stored text as instrument keys (`<model>:<serial>`); [] for anything else. */
export function parseKeys(text: string | null | undefined): string[] {
  if (text === null || text === undefined || text === '') return [];
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return [];
  }
  if (raw === null || typeof raw !== 'object' || (raw as { v?: unknown }).v !== VERSION) return [];
  const keys = (raw as { keys?: unknown }).keys;
  if (!Array.isArray(keys)) return [];
  const out: string[] = [];
  for (const k of keys) if (typeof k === 'string' && /^[^:\s]{1,40}:[^\s]{1,80}$/.test(k) && !out.includes(k) && out.length < MAX_KEYS) out.push(k);
  return out;
}

/** What the browser says about how this document was loaded (`performance.getEntriesByType('navigation')[0]`). */
export interface NavigationLike {
  type: string;
  name: string;
}

/**
 * Whether what the tab kept may be used: the document was loaded by a reload (F5, the browser's reload, the reload
 * after a crash of the tab) or brought back after the browser discarded it, and at the tool's own page (not a page
 * reloaded elsewhere and then left for this one inside the site). `path` is `location.pathname` now.
 */
export function carriesOver(nav: NavigationLike | null | undefined, wasDiscarded: boolean, path: string): boolean {
  if (nav === null || nav === undefined) return false;
  if (nav.type !== 'reload' && !wasDiscarded) return false;
  try {
    return new URL(nav.name).pathname === path;
  } catch {
    return false;
  }
}
