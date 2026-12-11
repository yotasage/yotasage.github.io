// Send history (S5p, D102): per port (the profile's id, or `device:<id>` for an example), the newest 200 texts as
// typed (escapes unread), a text sent again moved to the newest place instead of kept twice. Up and Down walk it (a
// walk keeps the draft and gives it back past the newest), optionally only the entries that start with what was typed
// (prefix walk); Ctrl+R searches back for a part of the text. Kept in localStorage under HISTORY_KEY in the checked form
// below (the 64 ports used last). Framework-free.

export const HISTORY_KEY = 'serial.history';
export const HISTORY_VERSION = 1;
export const HISTORY_LIMIT = 200;
export const MAX_ENTRY = 4096;
export const MAX_HISTORY_PORTS = 64;

export class SendHistory {
  private list: string[];

  constructor(entries: readonly string[] = [], readonly limit = HISTORY_LIMIT) {
    this.list = [];
    for (const e of entries) this.add(e);
  }

  /** Oldest first. */
  get entries(): readonly string[] {
    return this.list;
  }

  get length(): number {
    return this.list.length;
  }

  /** Adds a sent text as the newest; false for '' (nothing kept). Texts longer than MAX_ENTRY are not kept either. */
  add(text: string): boolean {
    if (text === '' || text.length > MAX_ENTRY) return false;
    const at = this.list.lastIndexOf(text);
    if (at === this.list.length - 1 && at >= 0) return true;
    if (at >= 0) this.list.splice(at, 1);
    this.list.push(text);
    if (this.list.length > this.limit) this.list.splice(0, this.list.length - this.limit);
    return true;
  }

  remove(index: number): void {
    if (index >= 0 && index < this.list.length) this.list.splice(index, 1);
  }

  clear(): void {
    this.list = [];
  }

  /**
   * Ctrl+R: the newest entry before `before` (default: the end) that contains `query` (case folded unless
   * `caseSensitive`); −1 when none. Repeating with the found index steps further back.
   */
  search(query: string, before = this.list.length, caseSensitive = false): number {
    const q = caseSensitive ? query : query.toLowerCase();
    for (let i = Math.min(before, this.list.length) - 1; i >= 0; i--) {
      const e = this.list[i];
      if ((caseSensitive ? e : e.toLowerCase()).includes(q)) return i;
    }
    return -1;
  }

  /** Entries that start with `prefix`, newest first. */
  withPrefix(prefix: string): string[] {
    const out: string[] = [];
    for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i].startsWith(prefix)) out.push(this.list[i]);
    return out;
  }
}

/**
 * One walk through the history from the send bar (made on the first Up; dropped when the visitor types). `up()` and
 * `down()` give the text to show, or null when there is nothing further that way.
 */
export class HistoryWalk {
  /** The entry shown (history.length: the draft). */
  index: number;
  private readonly prefix: string;

  constructor(private readonly history: SendHistory, readonly draft: string, prefixWalk = false) {
    this.index = history.length;
    this.prefix = prefixWalk ? draft : '';
  }

  private fits(i: number): boolean {
    const e = this.history.entries[i];
    return e.startsWith(this.prefix) && e !== this.draft;
  }

  up(): string | null {
    for (let i = this.index - 1; i >= 0; i--) {
      if (this.fits(i)) {
        this.index = i;
        return this.history.entries[i];
      }
    }
    return null;
  }

  down(): string | null {
    const n = this.history.length;
    if (this.index >= n) return null;
    for (let i = this.index + 1; i < n; i++) {
      if (this.fits(i)) {
        this.index = i;
        return this.history.entries[i];
      }
    }
    this.index = n;
    return this.draft;
  }
}

/** Every port's history, the one used last at the end of the map. */
export type Histories = Map<string, SendHistory>;

/** The history of `key` (made when missing), moved to the newest place. */
export function historyFor(all: Histories, key: string): SendHistory {
  let h = all.get(key);
  if (h) all.delete(key);
  else h = new SendHistory();
  all.set(key, h);
  while (all.size > MAX_HISTORY_PORTS) all.delete(all.keys().next().value as string);
  return h;
}

/** Reads the kept form (a JSON string or null): bad parts dropped, never throws. */
export function readHistories(json: string | null | undefined): Histories {
  const all: Histories = new Map();
  if (!json) return all;
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return all;
  }
  const ports = raw && typeof raw === 'object' ? (raw as { ports?: unknown }).ports : null;
  if (!Array.isArray(ports)) return all;
  for (const p of ports.slice(-MAX_HISTORY_PORTS)) {
    if (!Array.isArray(p) || typeof p[0] !== 'string' || p[0].length === 0 || p[0].length > 128 || !Array.isArray(p[1])) continue;
    const entries = (p[1] as unknown[]).filter((e): e is string => typeof e === 'string');
    all.delete(p[0]);
    all.set(p[0], new SendHistory(entries.slice(-HISTORY_LIMIT)));
  }
  return all;
}

/** The kept form: `{ v: 1, ports: [[key, [oldest … newest]], …] }`, the port used last at the end. */
export function writeHistories(all: Histories): string {
  const ports: [string, readonly string[]][] = [];
  for (const [k, h] of all) if (h.length > 0) ports.push([k, h.entries]);
  return JSON.stringify({ v: HISTORY_VERSION, ports: ports.slice(-MAX_HISTORY_PORTS) });
}
