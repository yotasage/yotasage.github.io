// The debug log's categories (docs/debug-log/plan.md, "What it records"): ids and one English line each, as data.
// The page's own words (English and Norwegian) come with the page (step G3). The generic probes of lib/debuglog/probes
// serve lag, page, clocks, computer, otherTabs, environment, errors and idle; storage, links and scpi are a tool's own
// (Instrument control's worker, step G2). `log` is the recorder's own: on whenever the log is on, never offered.

export const CATEGORY_IDS = [
  'lag', 'page', 'clocks', 'storage', 'links', 'computer', 'otherTabs', 'environment', 'errors', 'idle', 'scpi',
] as const;
export type CategoryId = (typeof CATEGORY_IDS)[number];

/** The recorder's own category: its slow writes and flushes, parts dropped by the cap, start and stop. */
export const SELF = 'log';
/** What a line can be recorded under. */
export type LineCategory = CategoryId | typeof SELF;

export interface CategoryInfo {
  id: CategoryId;
  /** One line on what it holds (English). */
  text: string;
  /** Ticked when the visitor first sees the list. */
  byDefault: boolean;
  /** Needs a browser permission, asked at the visitor's click. */
  permission: boolean;
  /** Can grow large. */
  large: boolean;
}

export const CATEGORIES: readonly CategoryInfo[] = [
  { id: 'lag', text: 'Event-loop lag: a 100 ms heartbeat in the page and the worker, every tick over 50 ms late, and a line a minute.', byDefault: true, permission: false, large: false },
  { id: 'page', text: 'Page lifecycle: visibility, focus, freeze and resume, page hide and show, discarded at load.', byDefault: true, permission: false, large: false },
  { id: 'clocks', text: "The PC's clock against the monotonic clock each minute, and every jump over 50 ms (sleep, a clock set).", byDefault: true, permission: false, large: false },
  { id: 'storage', text: 'Storage writes and flushes over 20 ms, a line a minute, the quota each hour.', byDefault: true, permission: false, large: false },
  { id: 'links', text: 'Per instrument a line a minute: replies, latency, timeouts, bytes; ports added and removed.', byDefault: true, permission: false, large: false },
  { id: 'computer', text: 'CPU pressure, battery charging and level, and the page heap each minute, where the browser has them.', byDefault: true, permission: false, large: false },
  { id: 'otherTabs', text: "Each minute, the names of the site's Web Locks held and waited for (other tabs of the site).", byDefault: true, permission: false, large: false },
  { id: 'environment', text: 'At start: browser and version, operating system, cores, memory class, screen, language and time zone.', byDefault: true, permission: false, large: false },
  { id: 'errors', text: 'Uncaught errors and rejected promises: message and source only.', byDefault: true, permission: false, large: false },
  { id: 'idle', text: 'User idle and screen locked (Idle Detection; the browser asks for permission).', byDefault: false, permission: true, large: false },
  { id: 'scpi', text: 'Every command sent and every reply received, with its time. Large.', byDefault: false, permission: false, large: true },
];

/** The categories ticked by default: everything but idle and scpi. */
export const DEFAULT_CATEGORIES: readonly CategoryId[] = CATEGORIES.filter((c) => c.byDefault).map((c) => c.id);

const IDS = new Set<string>(CATEGORY_IDS);
export function isCategory(id: unknown): id is CategoryId {
  return typeof id === 'string' && IDS.has(id);
}
