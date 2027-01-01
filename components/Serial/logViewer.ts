// The Logs view's open tabs and what each holds (U3b, R17, D460–D466): a store outside React, so a read goes on while
// the visitor is on the Monitor (the view unmounts there) and the tabs are found as left for the rest of the visit
// (D462; a reload starts with none). Each tab's log is read into a worker source of its own (`log-<n>-<t>`, through
// useLogFile's `logReader`, D463) that only the view draws: no Monitor tab, logger, session or value sees it. A log
// still being written is read up to the moment it was opened, through the worker's journal handle (`readOpen`, D465);
// Reload reads it again. A tab holds its lines in the worker's store (up to the scrollback, the newest kept past it)
// and a window of them on the page; closing it closes the source and frees both (D464).
import type { SerialClient } from '../../lib/serial/client';
import { keptLength } from '../../lib/logging/download';
import type { SourceMirror } from '../../lib/serial/mirror';
import { closeTab, keepTab, NO_TABS, openTab, showTab, sizeTab, type LogTab, type TabList } from '../../lib/serial/page/logTabs';
import type { LogRow } from '../../lib/logging/page/logs';
import type { FilterSpec } from '../../lib/serial/page/readingSettings';
import { advance, type WaitProgress } from '../../lib/waits/registry';
import { logReader } from './useLogFile';

export type TabPhase = 'copying' | 'reading' | 'ready' | 'stopped' | 'empty' | 'raw' | 'failed';

/** What one tab holds now. */
export interface TabRun {
  /** The worker source of the current read (null before it starts or for a log not read). */
  src: string | null;
  phase: TabPhase;
  /** Bytes done of the step under way (the copy of a log being written, then the read), and its progress for the time left. */
  done: number;
  of: number;
  progress: WaitProgress;
  mirror: SourceMirror | null;
  lines: number;
  /** The oldest lines were dropped past the scrollback (`max` lines). */
  cut: boolean;
  max: number;
  /** Bytes read (after the cut at the last whole record). */
  bytes: number;
  /** When its bytes were taken (Date.now()). */
  readAt: number;
  /** Read while its logger still wrote it. */
  writing: boolean;
  error: string | null;
  /** The tab's view filters (D128's, kept with the tab, not in the page's settings). */
  filters: FilterSpec[];
  /** The line at the top of the view when the tab was last left (-1: at the end). */
  top: number;
}

export interface ViewerState {
  list: TabList;
  runs: Readonly<Record<string, TabRun>>;
  /** Each open tab's row as it was when last opened or reloaded (its name, format, times). */
  rows: Readonly<Record<string, LogRow>>;
  /** The last thing said about the tabs (tabs closed to make room), or null. */
  note: { text: 'room'; names: string[] } | null;
  /** Details shown in the tab heads (one choice for every tab). */
  details: boolean;
}

let state: ViewerState = { list: NO_TABS, runs: {}, rows: {}, note: null, details: false };
const subs = new Set<() => void>();
let seq = 0;
let client: SerialClient | null = null;

const emit = () => {
  for (const f of subs) f();
};
const put = (patch: Partial<ViewerState>) => {
  state = { ...state, ...patch };
  emit();
};
const putRun = (key: string, src: string | null, patch: Partial<TabRun>) => {
  const r = state.runs[key];
  if (!r || r.src !== src) return false;
  put({ runs: { ...state.runs, [key]: { ...r, ...patch } } });
  return true;
};

export const viewer = {
  subscribe(f: () => void): () => void {
    subs.add(f);
    return () => subs.delete(f);
  },
  get: (): ViewerState => state,
  /** The client the tabs' sources live in (known once a read began). */
  client: (): SerialClient | null => client,
};

const nameOf = (r: LogRow) => (r.status === 'folder' && r.entry.target ? r.entry.target : r.entry.name);

/** Closes a source the view no longer shows (stops its read first). */
function drop(src: string | null): void {
  if (!src) return;
  logReader.current?.stop(src);
  const c = client;
  if (!c) return;
  void c.closeSource(src).catch(() => undefined).then(() => c.removeSource(src));
}

/** Closes tabs closed by the list (to make room, or the preview replaced); the names of those that held a log. */
function dropTabs(closed: readonly LogTab[], except: string): string[] {
  if (!closed.length) return [];
  const runs = { ...state.runs };
  const rows = { ...state.rows };
  const names: string[] = [];
  for (const t of closed) {
    if (t.key === except) continue;
    drop(runs[t.key]?.src ?? null);
    if (rows[t.key]) names.push(nameOf(rows[t.key]));
    delete runs[t.key];
    delete rows[t.key];
  }
  put({ runs, rows });
  return names;
}

export interface OpenDeps {
  /** What was kept of a closed log (useLogs' `kept`). */
  kept: (r: LogRow) => Promise<Blob>;
  /** The page's client (useLogs' `client`), whose worker reads a log it is still writing. */
  client: () => SerialClient | null;
}

function freshRun(filters: FilterSpec[] = []): TabRun {
  return {
    src: null, phase: 'copying', done: 0, of: 0, progress: { done: null, startedAt: performance.now() }, mirror: null, lines: 0, cut: false, max: 0,
    bytes: 0, readAt: Date.now(), writing: false, error: null, filters, top: -1,
  };
}

/** Reads `row` into its tab (new or reloaded). */
async function load(row: LogRow, d: OpenDeps): Promise<void> {
  const key = row.key;
  const src = `log-${++seq}-${Date.now().toString(36)}`;
  const old = state.runs[key];
  drop(old?.src ?? null);
  put({ runs: { ...state.runs, [key]: { ...freshRun(old?.filters), src } }, rows: { ...state.rows, [key]: row } });
  const step = (done: number, of: number) => {
    const r = state.runs[key];
    if (r?.src === src) putRun(key, src, { done, of, progress: advance(r.progress, of > 0 ? done / of : null, performance.now()) });
  };
  try {
    if (row.entry.format === 'raw') {
      putRun(key, src, { phase: 'raw' });
      return;
    }
    let blob: Blob;
    let writing = false;
    const readAt = Date.now();
    if (row.status === 'writing') {
      const c = d.client();
      if (!row.live || !c?.canReadOpen) throw Object.assign(new Error('elsewhere'), { words: 'elsewhere' });
      const got = await c.readOpen(row.entry.id, step);
      writing = got.open;
      blob = got.blob.slice(0, await keptLength(got.blob, row.entry.format));
    } else blob = await d.kept(row);
    if (state.runs[key]?.src !== src) return;
    const sized = sizeTab(state.list, key, blob.size);
    put({ list: sized.list });
    const gone = dropTabs(sized.closed, key);
    if (gone.length) put({ note: { text: 'room', names: gone } });
    if (!putRun(key, src, { phase: blob.size ? 'reading' : 'empty', bytes: blob.size, readAt, writing, done: 0, of: blob.size, progress: { done: null, startedAt: performance.now() } }) || !blob.size) return;
    const reader = logReader.current;
    if (!reader) throw new Error('the page is not ready to read logs');
    const res = await reader.read(src, blob, nameOf(row), row.end || row.start || readAt, {
      onMirror: (c, m) => {
        client = c;
        putRun(key, src, { mirror: m });
      },
      onProgress: step,
    });
    if (state.runs[key]?.src !== src) {
      drop(src);
      return;
    }
    putRun(key, src, { phase: res.stopped ? 'stopped' : 'ready', lines: res.lines, cut: res.cut, max: res.max, done: blob.size, of: blob.size });
  } catch (e) {
    const words = (e as { words?: string }).words;
    putRun(key, src, { phase: 'failed', error: words ? `@${words}` : e instanceof Error ? e.message : String(e) });
  }
}

/** Opens `row` (previewed, or kept) or brings its tab forward. */
export function openLog(row: LogRow, keep: boolean, d: OpenDeps): void {
  const o = openTab(state.list, row.key, keep);
  put({ list: o.list, note: null });
  // the preview replaced is not said; tabs closed past the limits are
  const pv = o.closed.find((t) => t.preview);
  dropTabs(pv ? [pv] : [], row.key);
  const gone = dropTabs(o.closed.filter((t) => t !== pv), row.key);
  if (gone.length) put({ note: { text: 'room', names: gone } });
  if (o.fresh) void load(row, d);
}

/** Reads the log of the tab again (a log being written: up to now). */
export function reloadLog(row: LogRow, d: OpenDeps): void {
  if (state.list.tabs.some((t) => t.key === row.key)) void load(row, d);
}

export function keepLog(key: string): void {
  put({ list: keepTab(state.list, key) });
}

export function showLog(key: string): void {
  put({ list: showTab(state.list, key) });
}

/** Closes the tab of `key` (a closed or deleted log). */
export function closeLog(key: string): void {
  if (!state.list.tabs.some((t) => t.key === key)) return;
  const runs = { ...state.runs };
  const rows = { ...state.rows };
  drop(runs[key]?.src ?? null);
  delete runs[key];
  delete rows[key];
  put({ list: closeTab(state.list, key), runs, rows });
}

/** Stops the read of the tab (what came stays, with a way to read it all). */
export function stopLog(key: string): void {
  const src = state.runs[key]?.src;
  if (src) logReader.current?.stop(src);
}

export function setFilters(key: string, filters: FilterSpec[]): void {
  const r = state.runs[key];
  if (r) put({ runs: { ...state.runs, [key]: { ...r, filters } }, list: filters.length ? keepTab(state.list, key) : state.list });
}

/** Remembers where the view was in a tab (no emit: nothing shown changes). */
export function setTop(key: string, top: number): void {
  const r = state.runs[key];
  if (r) state = { ...state, runs: { ...state.runs, [key]: { ...r, top } } };
}

export function setDetails(on: boolean): void {
  put({ details: on });
}

export function clearNote(): void {
  if (state.note) put({ note: null });
}
