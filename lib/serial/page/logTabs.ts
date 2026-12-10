// The Logs view's tabs (U3b, R17, D460–D464): which logs are open, which one is shown, and which one is the preview.
// A press on a file in the tree previews it in one reused tab (its name in italics), as code editors do; a
// double-click, Keep open, a find or a filter in it keeps it, and a kept tab stays until
// closed. At most MAX_TABS tabs and MAX_BYTES of read logs are open: opening one past either closes the tabs shown
// longest ago first (the preview before a kept one, never the one being opened). Framework-free; the view keeps the
// list in its module memory for the visit (D462).

export interface LogTab {
  /** The log's row key (`<session>/<journal id>`). */
  key: string;
  /** Kept tabs stay; the one preview tab is replaced by the next press. */
  preview: boolean;
  /** Bytes of the log as read (0 while unknown), counted against MAX_BYTES. */
  bytes: number;
  /** When it was last shown (a counter, larger is newer). */
  shown: number;
}

export interface TabList {
  tabs: readonly LogTab[];
  /** The shown tab's key, or null with no tab open. */
  active: string | null;
  /** The counter behind `shown`. */
  clock: number;
}

export const MAX_TABS = 8;
export const MAX_BYTES = 512 * 1024 * 1024;

export const NO_TABS: TabList = { tabs: [], active: null, clock: 0 };

export interface Opened {
  list: TabList;
  /** Tabs that closed to make room (their sources are to be closed). */
  closed: LogTab[];
  /** The log's tab is new (its log is to be read). */
  fresh: boolean;
}

const touch = (l: TabList, key: string, patch: Partial<LogTab> = {}): TabList => {
  const clock = l.clock + 1;
  return { clock, active: key, tabs: l.tabs.map((t) => (t.key === key ? { ...t, ...patch, shown: clock } : t)) };
};

/** Room for one more of `bytes`: the tabs shown longest ago go first, the preview before kept ones, never `keep`. */
function makeRoom(tabs: LogTab[], keep: string, bytes: number): LogTab[] {
  const closed: LogTab[] = [];
  const total = () => tabs.reduce((s, t) => s + t.bytes, 0) + bytes;
  while (tabs.length > MAX_TABS || (tabs.length > 1 && total() > MAX_BYTES)) {
    const order = tabs.filter((t) => t.key !== keep).sort((a, b) => Number(b.preview) - Number(a.preview) || a.shown - b.shown);
    const out = order[0];
    if (!out) break;
    closed.push(out);
    tabs.splice(tabs.indexOf(out), 1);
  }
  return closed;
}

/**
 * Opens the log `key` or brings its tab forward. `keep` false previews it (replacing the preview tab where there is one);
 * `keep` true opens it kept, or keeps its tab when it is already open.
 */
export function openTab(l: TabList, key: string, keep: boolean): Opened {
  const have = l.tabs.find((t) => t.key === key);
  if (have) return { list: touch(l, key, keep ? { preview: false } : {}), closed: [], fresh: false };
  const tab: LogTab = { key, preview: !keep, bytes: 0, shown: l.clock + 1 };
  const tabs = [...l.tabs];
  const closed: LogTab[] = [];
  const pv = keep ? -1 : tabs.findIndex((t) => t.preview);
  if (pv >= 0) {
    closed.push(tabs[pv]);
    tabs[pv] = tab;
  } else {
    const at = l.active ? tabs.findIndex((t) => t.key === l.active) : -1;
    tabs.splice(at >= 0 ? at + 1 : tabs.length, 0, tab);
  }
  closed.push(...makeRoom(tabs, key, 0));
  return { list: { tabs, active: key, clock: l.clock + 1 }, closed, fresh: true };
}

/** Keeps the tab of `key` (no longer the preview). */
export function keepTab(l: TabList, key: string): TabList {
  return l.tabs.some((t) => t.key === key && t.preview) ? { ...l, tabs: l.tabs.map((t) => (t.key === key ? { ...t, preview: false } : t)) } : l;
}

/** Shows the tab of `key`. */
export function showTab(l: TabList, key: string): TabList {
  return l.tabs.some((t) => t.key === key) ? touch(l, key) : l;
}

/** Sets the bytes a tab's log holds once read; returns the tabs that closed to make room. */
export function sizeTab(l: TabList, key: string, bytes: number): { list: TabList; closed: LogTab[] } {
  const tabs = l.tabs.map((t) => (t.key === key ? { ...t, bytes } : t));
  const closed = makeRoom(tabs, key, 0);
  return { list: { ...l, tabs, active: l.active && tabs.some((t) => t.key === l.active) ? l.active : key }, closed };
}

/** Closes the tab of `key`; the shown tab becomes the next one (else the one before). */
export function closeTab(l: TabList, key: string): TabList {
  const i = l.tabs.findIndex((t) => t.key === key);
  if (i < 0) return l;
  const tabs = l.tabs.filter((t) => t.key !== key);
  const active = l.active !== key ? l.active : (tabs[Math.min(i, tabs.length - 1)]?.key ?? null);
  return active && active !== l.active ? touch({ ...l, tabs }, active) : { ...l, tabs, active };
}

/** The WAI-ARIA tabs pattern's keys: ← → (wrapping), Home, End; null for other keys. */
export function tabMove(l: TabList, from: string | null, key: string): string | null {
  const n = l.tabs.length;
  if (!n) return null;
  const i = Math.max(0, l.tabs.findIndex((t) => t.key === from));
  if (key === 'ArrowRight') return l.tabs[(i + 1) % n].key;
  if (key === 'ArrowLeft') return l.tabs[(i - 1 + n) % n].key;
  if (key === 'Home') return l.tabs[0].key;
  if (key === 'End') return l.tabs[n - 1].key;
  return null;
}
