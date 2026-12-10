// Find and filters in the Logs view's shown tab (U3b, D466): the Monitor's find (D127) and view filters (D128) over the
// worker's queries, for the view's own terminal. One find for the view (it runs again on the tab shown, as the
// Monitor's does across its tabs); each tab's filters are its own (kept with the tab in logViewer.ts, not in the page's
// settings, so the Monitor's hook never runs them), one query per tab with filters on. The bars are the Monitor's
// (FindBar.tsx) through FindHost and FilterHost. A find or a filter keeps a previewed tab (D460).
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import type { QueryHandle, SerialClient } from '../../lib/serial/client';
import { compileQuery, type Matcher, type Query } from '../../lib/serial/find';
import type { SourceMirror } from '../../lib/serial/mirror';
import type { FilterSpec } from '../../lib/serial/page/readingSettings';
import type { TFunc } from '../../lib/ui/i18n';
import type { WaitHandle } from '../../lib/waits/registry';
import type { FilterHost, FindHost } from './FindBar';
import type { TerminalView } from './terminalView';
import type { FilterInfo, FindInfo, FindState } from './useReading';
import { waits } from './waits';

interface Deps {
  t: TFunc;
  client: () => SerialClient | null;
  viewRef: MutableRefObject<TerminalView | null>;
  /** The shown tab's key and source, its mirror once read, and its filters. */
  tab: string | null;
  src: string | null;
  mirror: SourceMirror | null;
  filters: readonly FilterSpec[];
  setFilters: (tab: string, list: FilterSpec[]) => void;
  /** A find or a filter keeps the tab (D460). */
  keep: (tab: string) => void;
  say: (text: string, kind?: 'info' | 'error') => void;
}

interface Run {
  h: QueryHandle | null;
  matcher: Matcher | null;
  current: number;
  wait: WaitHandle | null;
  timer: number;
}

const now = (): number => performance.now();
const queryOf = (f: Pick<FilterSpec, 'text' | 'regex' | 'caseSensitive'>): Query => ({ text: f.text, regex: f.regex, caseSensitive: f.caseSensitive });
const filterKey = (list: readonly FilterSpec[]): string => JSON.stringify(list.filter((f) => f.on && f.text).map((f) => [f.text, f.regex, f.caseSensitive, f.mode]));
const NO_SEAL = { seal: () => undefined };

export function useLogReading(d: Deps): FindHost & FilterHost & { openFind: () => void; openFilter: () => void } {
  const { t, viewRef, tab, src, mirror, filters, say } = d;
  const live = useRef(d);
  live.current = d;
  const [find, setFindState] = useState<FindState>({ open: false, text: '', regex: false, caseSensitive: false });
  const [findInfo, setFindInfo] = useState<FindInfo | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterInfo, setFilterInfo] = useState<FilterInfo | null>(null);
  const run = useRef<Run>({ h: null, matcher: null, current: -1, wait: null, timer: 0 });
  const fr = useRef<{ key: string; src: string; h: QueryHandle; t0: number; wait: WaitHandle | null } | null>(null);
  const findFocus = useRef<(() => void) | null>(null);

  // --- find --------------------------------------------------------------------------------------------------------
  const endFind = useCallback(() => {
    const r = run.current;
    if (r.h) live.current.client()?.endQuery(r.h);
    r.wait?.end();
    window.clearTimeout(r.timer);
    Object.assign(r, { h: null, matcher: null, current: -1, wait: null });
  }, []);

  const showInfo = useCallback(() => {
    const r = run.current, h = r.h;
    if (!h) return;
    if (h.done) {
      r.wait?.end();
      r.wait = null;
    } else r.wait?.progress(h.total > 0 ? h.scanned / h.total : null);
    const i = r.current >= 0 ? h.list.lowerBound(r.current) : -1;
    setFindInfo({
      matches: h.list.length, index: i >= 0 && i < h.list.length && h.list.at(i) === r.current ? i + 1 : 0, done: h.done,
      share: h.total > 0 ? Math.min(1, h.scanned / h.total) : 0, error: h.error, slow: !h.done,
    });
  }, []);

  const goTo = useCallback(async (from: number, dir: 1 | -1, first = false) => {
    const c = live.current.client(), r = run.current, h = r.h, m = live.current.mirror;
    if (!c || !h || !m) return;
    let line = await c.nearest(h, from, dir);
    if (run.current.h !== h) return;
    if (line < 0 && !first) {
      line = await c.nearest(h, dir > 0 ? m.first : m.end - 1, dir);
      if (run.current.h !== h) return;
      if (line >= 0) live.current.say(live.current.t(dir > 0 ? 'serialSend.find.wrapTop' : 'serialSend.find.wrapEnd'));
    } else if (line < 0) line = await c.nearest(h, dir > 0 ? m.end - 1 : m.first, -dir as 1 | -1);
    if (run.current.h !== h) return;
    if (line >= 0) {
      r.current = line;
      viewRef.current?.setFind(r.matcher, line);
      viewRef.current?.scrollToLine(line, 'center');
    }
    showInfo();
  }, [showInfo, viewRef]);

  useEffect(() => {
    endFind();
    const v = viewRef.current, c = d.client();
    if (!find.open || !find.text || !mirror || !src || !c) {
      v?.setFind(null);
      setFindInfo(null);
      return;
    }
    const q = compileQuery({ text: find.text, regex: find.regex, caseSensitive: find.caseSensitive });
    if (q.error !== undefined) {
      v?.setFind(null);
      setFindInfo({ matches: 0, index: 0, done: true, share: 1, error: q.error, slow: false });
      return;
    }
    const r = run.current;
    r.matcher = q.matcher;
    r.h = c.find(src, q.matcher.query);
    r.wait = waits.begin({ kind: 'find', name: find.text });
    r.timer = window.setTimeout(showInfo, 160);
    v?.setFind(q.matcher, -1);
    if (tab) d.keep(tab);
    const following = v?.following ?? true;
    void goTo(following ? mirror.end - 1 : Math.max(mirror.first, v?.topLine() ?? mirror.first), following ? -1 : 1, true);
    // the mirror's own lines grow while it is read; the query follows them in the worker
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [find, src, mirror, endFind, goTo, showInfo, viewRef]);

  const setFind = useCallback((patch: Partial<FindState>) => setFindState((f) => ({ ...f, ...patch })), []);
  const findNext = useCallback((dir: 1 | -1) => {
    const r = run.current, m = live.current.mirror;
    if (!r.h) return;
    void goTo(r.current >= 0 ? r.current + dir : dir > 0 ? m?.first ?? 0 : (m?.end ?? 1) - 1, dir);
  }, [goTo]);
  const openFind = useCallback(() => {
    setFindState((f) => (f.open ? f : { ...f, open: true }));
    requestAnimationFrame(() => findFocus.current?.());
  }, []);
  const focusView = () => document.querySelector<HTMLElement>('[data-testid=serial-logtab-body] [data-testid=serial-scroller]')?.focus({ preventScroll: true });
  const closeFind = useCallback(() => {
    setFindState((f) => ({ ...f, open: false }));
    focusView();
  }, []);

  // --- filters -----------------------------------------------------------------------------------------------------
  const filterStats = useCallback(() => {
    const f = fr.current, m = live.current.mirror;
    const errors: Record<string, string> = {};
    for (const x of live.current.filters) {
      if (!x.on || !x.text) continue;
      const q = compileQuery(queryOf(x));
      if (q.error !== undefined) errors[x.id] = q.error;
    }
    if (!f || !m || f.src !== live.current.src) {
      setFilterInfo(Object.keys(errors).length ? { visible: 0, hidden: 0, done: true, share: 1, slow: false, errors } : null);
      return;
    }
    const h = f.h;
    if (h.done) {
      f.wait?.end();
      f.wait = null;
    } else f.wait?.progress(h.total > 0 ? h.scanned / h.total : null);
    setFilterInfo({
      visible: h.list.length, hidden: Math.max(0, Math.min(m.size, h.scanned) - h.list.length), done: h.done,
      share: h.total > 0 ? Math.min(1, h.scanned / h.total) : 0, slow: !h.done && now() - f.t0 > 150, errors,
    });
  }, []);

  const fKey = filterKey(filters);
  useEffect(() => {
    const c = d.client(), f = fr.current;
    if (f && (f.key !== fKey || f.src !== src)) {
      c?.endQuery(f.h);
      f.wait?.end();
      fr.current = null;
    }
    if (c && src && mirror && fKey !== '[]' && !fr.current) {
      const qs = live.current.filters.filter((x) => x.on && x.text && compileQuery(queryOf(x)).error === undefined).map((x) => ({ query: queryOf(x), mode: x.mode }));
      if (qs.length) fr.current = { key: fKey, src, h: c.filter(src, qs), t0: now(), wait: waits.begin({ kind: 'filter' }) };
    }
    viewRef.current?.setRows(fr.current ? fr.current.h.list : null);
    filterStats();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fKey, src, mirror, filterStats, viewRef]);

  // query updates: the counts and the view
  const c0 = d.client();
  useEffect(() => {
    if (!c0) return undefined;
    let raf = 0;
    const off = c0.on('query', (h: QueryHandle) => {
      if (h === run.current.h || h === fr.current?.h) {
        viewRef.current?.refresh();
        if (!raf) raf = requestAnimationFrame(() => {
          raf = 0;
          showInfo();
          filterStats();
        });
      }
    });
    return () => {
      off();
      cancelAnimationFrame(raf);
    };
  }, [c0, viewRef, showInfo, filterStats]);

  useEffect(() => () => {
    endFind();
    const f = fr.current;
    if (f) {
      live.current.client()?.endQuery(f.h);
      f.wait?.end();
      fr.current = null;
    }
  }, [endFind]);

  const setFilters = useCallback((list: FilterSpec[]) => {
    const k = live.current.tab;
    if (k) live.current.setFilters(k, list);
  }, []);
  const openFilter = useCallback(() => {
    setFilterOpen(true);
    const k = live.current.tab;
    if (k && !live.current.filters.length) live.current.setFilters(k, [{ id: 'f1', text: '', regex: false, caseSensitive: false, mode: 'show', on: true }]);
  }, []);

  return useMemo(() => ({
    t, find, setFind, findInfo, findNext, closeFind, findFocus, openFind,
    filterList: filters as FilterSpec[], filterInfo, active: tab, filterOpen, setFilterOpen, setFilters, openFilter, history: NO_SEAL,
  }), [t, find, setFind, findInfo, findNext, closeFind, openFind, filters, filterInfo, tab, filterOpen, setFilters, openFilter]);
}
