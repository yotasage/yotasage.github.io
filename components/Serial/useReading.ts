// S5b's page logic between the controls and the engine: find (D127) and filters (D128) over the worker's queries,
// bookmarks (D133), colour rules drawn by the view (D129), the macro and send-end choices of the source shown, the
// page's undo history joined to S5a1's settings hub (D134), and the page-wide keys (Ctrl+F, Ctrl+Shift+F, Ctrl+B,
// Alt+↓/↑, F1–F12, Ctrl+Z). The controls (FindBar, FilterBar, SendBar, MacroRow, ReadingTools) read what it returns.
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import type { QueryHandle, SerialClient } from '../../lib/serial/client';
import type { DeviceEntry } from '../../lib/serial/devices';
import { compileQuery, type Matcher, type Query } from '../../lib/serial/find';
import type { SourceMirror } from '../../lib/serial/mirror';
import type { PatternMarks } from '../../lib/logging/worker/patternMarks';
import { ColorRuleSet } from '../../lib/serial/page/colorRules';
import type { Model } from './modelLoad';
import { defaultSendEnd } from '../../lib/serial/page/escapes';
import { connectCommands, fKey, keyMap, type Macro } from '../../lib/serial/page/macros';
import { HeldFilters } from '../../lib/serial/page/heldFilters';
import { portKey, type FilterSpec } from '../../lib/serial/page/readingSettings';
import { attachHub, UndoHistory } from '../../lib/serial/page/undo';
import type { LineEnd } from '../../lib/serial/profiles';
import type { Settings, SettingsHub } from '../../lib/serial/settings';
import { BOOKMARK } from '../../lib/serial/store';
import type { TFunc } from '../../lib/ui/i18n';
import { CURATED_SWATCHES } from '../../lib/ui/swatches';
import type { ResolvedTheme } from '../../lib/ui/theme';
import type { WaitHandle } from '../../lib/waits/registry';
import { loadPatternMarks, PatternFind } from './patternFind';
import type { TerminalView } from './terminalView';
import type { SourceEntry } from './types';
import { waits } from './waits';
import { monitorShown } from './useSerialLayout';

export interface ReadingDeps {
  t: TFunc;
  hub: SettingsHub;
  settings: Settings;
  theme: ResolvedTheme;
  clientRef: MutableRefObject<SerialClient | null>;
  viewRef: MutableRefObject<TerminalView | null>;
  entry: SourceEntry | null;
  mirror: SourceMirror | null;
  active: string | null;
  say: (text: string, kind?: 'info' | 'error') => void;
}

export interface FindState {
  open: boolean;
  text: string;
  regex: boolean;
  caseSensitive: boolean;
}

/** The line a pattern ran away on, and the ms until it was stopped (BL856, BL857); no text: it is held since the serial
 * engine stood still with it. */
export interface RanAway {
  line: string;
  ms: number;
}

/** What the find bar shows: matching lines, the current one's place, the scan's share, an error, a pattern stopped. */
export interface FindInfo {
  matches: number;
  index: number;
  done: boolean;
  share: number;
  error: string | null;
  slow: boolean;
  stuck: RanAway | null;
}

export interface FilterInfo {
  visible: number;
  hidden: number;
  done: boolean;
  share: number;
  slow: boolean;
  errors: Record<string, string>;
  /** The filters left out because their pattern ran away. */
  stuck: Record<string, RanAway>;
}

interface FindRun {
  h: QueryHandle | null;
  /** What the view searches in its rows itself; null for a pattern marked by a worker (patternFind.ts). */
  matcher: Matcher | null;
  current: number;
  t0: number;
  firstMs: number;
  doneMs: number;
  wait: WaitHandle | null;
  /** Shows the progress at 150 ms even when no update comes then (every wait is shown). */
  timer: number;
}

interface FilterRun {
  key: string;
  h: QueryHandle;
  /** The filters it runs, in their order. */
  ran: FilterSpec[];
  t0: number;
  doneMs: number;
  wait: WaitHandle | null;
}

const now = (): number => performance.now();
const PALETTE = CURATED_SWATCHES.map((c) => c.hex);
const editable = (el: Element | null): boolean =>
  !!el && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el as HTMLElement).isContentEditable);
export const filterKey = (list: readonly FilterSpec[]): string => JSON.stringify(list.filter((f) => f.on && f.text).map((f) => [f.text, f.regex, f.caseSensitive, f.mode]));
export const queryOf = (f: Pick<FilterSpec, 'text' | 'regex' | 'caseSensitive'>): Query => ({ text: f.text, regex: f.regex, caseSensitive: f.caseSensitive });

/** What a filter query runs (a pattern that does not compile is left out and shown as an error). */
export const filterRuns = (list: readonly FilterSpec[]): FilterSpec[] => list.filter((f) => compileQuery(queryOf(f)).error === undefined);
/** May it have held the worker that ran it? */
export const riskyFilter = (f: FilterSpec): boolean => compileQuery(queryOf(f)).matcher?.bounded === false;
/** What each filter of a source says in the bar. */
export function filterNotes(list: readonly FilterSpec[], source: string, held: HeldFilters): Pick<FilterInfo, 'errors' | 'stuck'> & { any: boolean } {
  const errors: Record<string, string> = {}, stuck: Record<string, RanAway> = {};
  let any = false;
  for (const f of list) {
    if (!f.on || !f.text) continue;
    const q = compileQuery(queryOf(f)), s = held.why(source, f);
    if (q.error !== undefined) errors[f.id] = q.error;
    if (s) stuck[f.id] = s;
    any ||= q.error !== undefined || !!s;
  }
  return { errors, stuck, any };
}

const NO_SLOW: ReadonlyMap<string, number> = new Map();

export function useReading(d: ReadingDeps) {
  const { t, hub, settings, clientRef, viewRef, entry, mirror, active, say } = d;
  const [history] = useState(() => new UndoHistory());
  const [, setUndoTick] = useState(0);
  const [find, setFindState] = useState<FindState>({ open: false, text: '', regex: false, caseSensitive: false });
  const [findInfo, setFindInfo] = useState<FindInfo | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterInfo, setFilterInfo] = useState<FilterInfo | null>(null);
  const [typing, setTyping] = useState(false);
  const [marksTick, setMarksTick] = useState(0);
  /** The macro whose editor is open (here, so it outlives a re-mount of the macro row). */
  const [macroEdit, setMacroEditState] = useState<string | null>(null);
  /** S6d2 (D323): Inspector › Colour rules is open. U1b (D381): it and a macro's section are tabs of their own, both
   * open at once. */
  const [rulesOpen, setRulesOpenState] = useState(false);
  /** Counts the openings of either section and says which was opened last, so the page shows a hidden Inspector again
   * for each and selects that section's tab (SerialTool.tsx). */
  const [inspect, setInspect] = useState<{ n: number; what: 'colours' | 'macro' }>({ n: 0, what: 'colours' });
  const setMacroEdit = useCallback((id: string | null) => {
    setMacroEditState(id);
    if (id) setInspect((x) => ({ n: x.n + 1, what: 'macro' }));
  }, []);
  /** `show` false (a kept Colours tab brought back on load, D383) opens the section without showing the Inspector. */
  const setRulesOpen = useCallback((on: boolean, show = true) => {
    setRulesOpenState(on);
    if (on && show) setInspect((x) => ({ n: x.n + 1, what: 'colours' }));
  }, []);
  const inspectTick = inspect.n;
  const inspectWhat = inspect.what;
  const run = useRef<FindRun>({ h: null, matcher: null, current: -1, t0: 0, firstMs: -1, doneMs: -1, wait: null, timer: 0 });
  const [patternFind] = useState(() => new PatternFind());
  const [heldFilters] = useState(() => new HeldFilters());
  const [heldRev, setHeldRev] = useState(0);
  const filterTimer = useRef(0);
  const filters = useRef(new Map<string, FilterRun>());
  const live = useRef({ mirror, active, entry, settings });
  live.current = { mirror, active, entry, settings };
  const findFocus = useRef<(() => void) | null>(null);
  const sendFocus = useRef<(() => void) | null>(null);
  const macroSend = useRef<((m: Macro) => void) | null>(null);
  /** S6c1: examples set up in this page when the browser keeps nothing (seedExample). */
  const seededHere = useRef(new Set<string>());

  // --- undo (D134): S5p's history over S5a1's hub ----------------------------------------------------------------------
  useEffect(() => {
    const detach = attachHub(history, hub);
    const off = history.subscribe(() => setUndoTick((n) => n + 1));
    return () => {
      detach();
      off();
    };
  }, [history, hub]);
  const undo = useCallback(() => {
    const l = history.undo();
    say(l ? t('serialSend.undo.done', { what: l }) : t('serialSend.undo.none'));
  }, [history, say, t]);
  const redo = useCallback(() => {
    const l = history.redo();
    say(l ? t('serialSend.redo.done', { what: l }) : t('serialSend.redo.none'));
  }, [history, say, t]);

  // --- the send line end ---------------------------------------------------------------------------------------------
  const detected = mirror?.counters?.lineEnd ?? null;
  const autoEnd: LineEnd = defaultSendEnd(detected, 'lf', entry?.usb?.vendorId);
  const sendEnd: LineEnd = settings.send.lineEnd === 'auto' ? autoEnd : settings.send.lineEnd;
  const macroKey = entry ? portKey(entry) : null;
  const macros = useMemo(() => (macroKey ? settings.macros.sets[macroKey] ?? [] : []), [macroKey, settings.macros.sets]);

  const setMacros = useCallback((list: Macro[], label: string) => {
    const k = live.current.entry ? portKey(live.current.entry) : null;
    if (!k) return;
    hub.set('macros', { sets: { ...hub.get().macros.sets, [k]: list } }, label);
  }, [hub]);

  /** D25: the flagged macros of a port's set as its commands on connect (SerialTool's connect path). */
  const connectFor = useCallback((key: string): Uint8Array[] | undefined => {
    const list = hub.get().macros.sets[key];
    if (!list?.some((m) => m.onConnect)) return undefined;
    const s = hub.get().send.lineEnd;
    return connectCommands(list, s === 'auto' ? 'lf' : s).commands;
  }, [hub]);

  // --- colour rules (D129) ---------------------------------------------------------------------------------------------
  // BL668 (D727): a rule the set turned off as too slow (D721) is told: the status line says so once, and Inspector ›
  // Colour rules shows it on the rule with "Turn on again" (`slowRules`: id → ms of the search that did it). One set
  // serves the Monitor's and the Logs tab's terminals, so a rule is off, and on again, in both.
  const [slowRules, setSlowRules] = useState<ReadonlyMap<string, number>>(NO_SLOW);
  const [rulesRev, setRulesRev] = useState(0);
  const told = useRef({ say, t });
  told.current = { say, t };
  /** BL858: where the patterns that could run away are searched, loaded with the first of them. */
  const ruleMarks = useRef<{ pm: PatternMarks | null; loading: boolean; set: ColorRuleSet | null }>({ pm: null, loading: false, set: null });
  const ruleSet = useMemo(() => {
    const list = settings.rules.list.filter((r) => r.on);
    if (!list.length) return null;
    const set = new ColorRuleSet(list, d.theme);
    if (set.patterns().length) set.tried = ruleMarks.current.pm;
    return set;
  }, [settings.rules.list, d.theme]);
  /** The set's rows drawn again, in both terminals. */
  const redrawRules = useCallback((set: ColorRuleSet) => {
    setRulesRev((n) => n + 1);
    viewRef.current?.setRules(set, true);
  }, [viewRef]);
  /** The set's patterns to the worker, as they are now. */
  const feedRules = useCallback((set: ColorRuleSet | null) => {
    const m = ruleMarks.current, list = set?.patterns() ?? [];
    m.set = set;
    if (m.pm) {
      m.pm.onstuck = (i, _, ms) => set?.pause(i, ms);
      m.pm.onslow = (i, ms) => set?.pause(i, ms);
      m.pm.set(list, true);
      return;
    }
    if (!list.length || m.loading) return;
    m.loading = true;
    void loadPatternMarks().then((pm) => {
      if (ruleMarks.current !== m) return pm.dispose();
      m.pm = pm;
      const now = m.set;
      feedRules(now);
      if (!now?.patterns().length) return;
      now.tried = pm;
      redrawRules(now);
    }, () => void (m.loading = false));
  }, [redrawRules]);
  useEffect(() => () => {
    ruleMarks.current.pm?.dispose();
    ruleMarks.current = { pm: null, loading: false, set: null };
  }, []);
  useEffect(() => {
    setSlowRules(NO_SLOW);
    if (ruleSet) ruleSet.onPause = (id) => {
      setSlowRules(new Map(ruleSet.paused));
      told.current.say(told.current.t('serialSend.rules.slowSay', { what: live.current.settings.rules.list.find((r) => r.id === id)?.text ?? '' }));
      feedRules(ruleSet);
      redrawRules(ruleSet);
    };
    feedRules(ruleSet);
    viewRef.current?.setRules(ruleSet);
  }, [ruleSet, viewRef, feedRules, redrawRules]);
  /** "Turn on again": the rule searches again, judged anew; the rows in view are drawn again with it. */
  const resumeRule = useCallback((id: string) => {
    if (!ruleSet?.resume(id)) return;
    setSlowRules(new Map(ruleSet.paused));
    feedRules(ruleSet);
    redrawRules(ruleSet);
  }, [ruleSet, feedRules, redrawRules]);

  /** An example's macros, colour rules, filters, loggers and tiles when it opens (model.ts `openExample`). */
  const seedExample = useCallback((id: string, dev: DeviceEntry, md: Model) => {
    md.openExample(hub, history, seededHere.current, id, dev, PALETTE, t);
  }, [history, hub, t]);

  // --- find (D127) -----------------------------------------------------------------------------------------------------
  const endFind = useCallback(() => {
    const r = run.current;
    if (r.h) clientRef.current?.endQuery(r.h);
    r.wait?.end();
    window.clearTimeout(r.timer);
    r.h = null;
    r.matcher = null;
    r.current = -1;
    r.wait = null;
  }, [clientRef]);

  const showInfo = useCallback(() => {
    const r = run.current, h = r.h;
    if (!h) return;
    if (h.done && r.doneMs < 0) {
      r.doneMs = now() - r.t0;
      r.wait?.end();
      r.wait = null;
    } else if (!h.done) r.wait?.progress(h.total > 0 ? h.scanned / h.total : null);
    const i = r.current >= 0 ? h.list.lowerBound(r.current) : -1;
    setFindInfo({
      matches: h.list.length, index: i >= 0 && i < h.list.length && h.list.at(i) === r.current ? i + 1 : 0, done: h.done,
      share: h.total > 0 ? Math.min(1, h.scanned / h.total) : 0, error: h.error, slow: !h.done && now() - r.t0 > 150, stuck: null,
    });
  }, []);

  /** Steps to the match nearest `from` in `dir`, wrapping once; `first`: the query's first answer (B-FIND's time). */
  const goTo = useCallback(async (from: number, dir: 1 | -1, first = false) => {
    const c = clientRef.current, r = run.current, h = r.h, m = live.current.mirror;
    if (!c || !h || !m) return;
    let line = await c.nearest(h, from, dir);
    if (run.current.h !== h) return;
    if (line < 0 && !first) {
      line = await c.nearest(h, dir > 0 ? m.first : m.end - 1, dir);
      if (run.current.h !== h) return;
      if (line >= 0) say(t(dir > 0 ? 'serialSend.find.wrapTop' : 'serialSend.find.wrapEnd'));
    } else if (line < 0) line = await c.nearest(h, dir > 0 ? m.end - 1 : m.first, -dir as 1 | -1);
    if (run.current.h !== h) return;
    if (line >= 0) {
      r.current = line;
      const v = viewRef.current;
      v?.setFind(r.matcher, line, patternFind.marks);
      v?.scrollToLine(line, 'center');
      if (first) requestAnimationFrame(() => requestAnimationFrame(() => {
        if (run.current.h === h && r.firstMs < 0) r.firstMs = now() - r.t0;
      }));
    } else if (first && r.firstMs < 0) r.firstMs = now() - r.t0;
    showInfo();
  }, [clientRef, patternFind, say, showInfo, t, viewRef]);

  /** BL856, BL857: the pattern ran away on a line, in the rows or in the search: the find stops and says so. */
  const stopFind = useCallback((s: RanAway) => {
    endFind();
    patternFind.end();
    viewRef.current?.setFind(null);
    setFindInfo({ matches: 0, index: 0, done: true, share: 1, error: null, slow: false, stuck: s });
  }, [endFind, patternFind, viewRef]);

  const startFind = useCallback((f: FindState) => {
    endFind();
    const v = viewRef.current;
    const { mirror: m, active: id } = live.current;
    const c = clientRef.current;
    if (!f.open || !f.text || !m || !id || !c) {
      patternFind.end();
      v?.setFind(null);
      setFindInfo(null);
      return;
    }
    const q = compileQuery({ text: f.text, regex: f.regex, caseSensitive: f.caseSensitive });
    if (q.error !== undefined) {
      patternFind.end();
      v?.setFind(null);
      setFindInfo({ matches: 0, index: 0, done: true, share: 1, error: q.error, slow: false, stuck: null });
      return;
    }
    const r = run.current;
    r.t0 = now();
    r.firstMs = -1;
    r.doneMs = -1;
    r.matcher = q.matcher.bounded ? q.matcher : null;
    if (r.matcher) patternFind.end();
    else patternFind.start(q.matcher, () => viewRef.current?.setFind(null, run.current.current, patternFind.marks), stopFind);
    r.h = c.find(id, q.matcher.query);
    r.wait = waits.begin({ kind: 'find', name: f.text });
    r.timer = window.setTimeout(() => showInfo(), 160);
    v?.setFind(r.matcher, -1, patternFind.marks);
    const following = v?.following ?? true;
    void goTo(following ? m.end - 1 : Math.max(m.first, v?.topLine() ?? m.first), following ? -1 : 1, true);
  }, [clientRef, endFind, goTo, patternFind, showInfo, stopFind, viewRef]);

  const setFind = useCallback((patch: Partial<FindState>) => setFindState((f) => ({ ...f, ...patch })), []);
  useEffect(() => {
    startFind(find);
  }, [find, active, startFind]);
  /** "Turn on again" of a find that was stopped. */
  const findAgain = useCallback(() => startFind(find), [find, startFind]);
  const findNext = useCallback((dir: 1 | -1) => {
    const r = run.current;
    if (!r.h) return;
    const m = live.current.mirror;
    const from = r.current >= 0 ? r.current + dir : dir > 0 ? m?.first ?? 0 : (m?.end ?? 1) - 1;
    void goTo(from, dir);
  }, [goTo]);
  const openFind = useCallback(() => {
    setFindState((f) => (f.open ? f : { ...f, open: true }));
    requestAnimationFrame(() => findFocus.current?.());
  }, []);
  const closeFind = useCallback(() => {
    setFindState((f) => ({ ...f, open: false }));
    document.querySelector<HTMLElement>('[data-testid=serial-scroller]')?.focus({ preventScroll: true });
  }, []);

  // --- filters (D128) ----------------------------------------------------------------------------------------------------
  const filterList = useMemo(() => (active ? settings.filters.by[active] ?? [] : []), [active, settings.filters.by]);
  const setFilters = useCallback((list: FilterSpec[], label: string) => {
    const id = live.current.active;
    if (!id) return;
    hub.set('filters', { by: { ...hub.get().filters.by, [id]: list } }, label);
  }, [hub]);

  const filterStats = useCallback(() => {
    const id = live.current.active, m = live.current.mirror;
    const fr = id ? filters.current.get(id) : undefined;
    const { errors, stuck, any } = filterNotes((id ? hub.get().filters.by[id] : undefined) ?? [], id ?? '', heldFilters);
    if (!fr || !m) {
      setFilterInfo(any ? { visible: 0, hidden: 0, done: true, share: 1, slow: false, errors, stuck } : null);
      return;
    }
    const h = fr.h;
    if (h.done && fr.doneMs < 0) {
      fr.doneMs = now() - fr.t0;
      fr.wait?.end();
      fr.wait = null;
    } else if (!h.done) fr.wait?.progress(h.total > 0 ? h.scanned / h.total : null);
    const scanned = Math.min(m.size, h.scanned);
    setFilterInfo({
      visible: h.list.length, hidden: Math.max(0, scanned - h.list.length), done: h.done,
      share: h.total > 0 ? Math.min(1, h.scanned / h.total) : 0, slow: !h.done && now() - fr.t0 > 150, errors, stuck,
    });
  }, [heldFilters, hub]);

  // One query per source with filters on; the view draws the shown source's list.
  useEffect(() => {
    const c = clientRef.current;
    const by = settings.filters.by;
    for (const [id, fr] of filters.current) {
      if (filterKey(heldFilters.use(id, by[id] ?? [])) !== fr.key || !c) {
        c?.endQuery(fr.h);
        fr.wait?.end();
        filters.current.delete(id);
      }
    }
    if (c) {
      for (const [id, all] of Object.entries(by)) {
        const list = heldFilters.use(id, all), key = filterKey(list);
        if (key === '[]' || filters.current.has(id) || !c.mirrors.has(id)) continue;
        const ran = filterRuns(list);
        if (!ran.length) continue;
        // D135: a paused view's filter scans out from the line at its top, so its first rows are where the eye is.
        const v = id === active ? viewRef.current : null;
        const top = v && !v.following ? v.topLine() : -1;
        filters.current.set(id, { key, ran, h: c.filter(id, ran.map((f) => ({ query: queryOf(f), mode: f.mode })), top >= 0 ? top : undefined), t0: now(), doneMs: -1, wait: waits.begin({ kind: 'filter' }) });
      }
    }
    const fr = active ? filters.current.get(active) : undefined;
    viewRef.current?.setRows(fr ? fr.h.list : null);
    filterStats();
    window.clearTimeout(filterTimer.current);
    if (fr && !fr.h.done) filterTimer.current = window.setTimeout(filterStats, 160);
  }, [settings.filters.by, active, mirror, clientRef, viewRef, filterStats, heldFilters, heldRev]);
  /** "Turn on again" of a filter left out. */
  const filterAgain = useCallback((f: FilterSpec) => {
    if (live.current.active) heldFilters.free(live.current.active, f);
    setHeldRev((n) => n + 1);
  }, [heldFilters]);

  // Query updates: the counts and the view (a filter's list grows between batches).
  useEffect(() => {
    const c = clientRef.current;
    if (!c) return;
    let raf = 0;
    const off = c.on('query', (h: QueryHandle) => {
      if (h.stuck) {
        // BL857: a pattern that ran away on a line; of the filters, that one is left out from now on
        if (h === run.current.h) return stopFind(h.stuck);
        for (const [id, f] of filters.current) if (f.h === h) {
          heldFilters.hold(id, f.ran, h.stuck, riskyFilter);
          setHeldRev((n) => n + 1);
        }
      }
      if (h === run.current.h || [...filters.current.values()].some((f) => f.h === h)) {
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
  }, [clientRef, mirror, viewRef, showInfo, filterStats, heldFilters, stopFind]);

  useEffect(() => () => {
    endFind();
    patternFind.dispose();
    window.clearTimeout(filterTimer.current);
    for (const fr of filters.current.values()) {
      clientRef.current?.endQuery(fr.h);
      fr.wait?.end();
    }
    filters.current.clear();
  }, [clientRef, endFind, patternFind]);

  const openFilter = useCallback(() => {
    setFilterOpen(true);
    const list = live.current.active ? hub.get().filters.by[live.current.active] ?? [] : [];
    if (!list.length && live.current.active) setFilters([{ id: 'f1', text: '', regex: false, caseSensitive: false, mode: 'show', on: true }], t('serialSend.undo.filterAdd'));
  }, [hub, setFilters, t]);

  // --- bookmarks (D133) ----------------------------------------------------------------------------------------------------
  const setMark = useCallback((line: number, on: boolean) => {
    const c = clientRef.current, id = live.current.active;
    if (!c || !id) return;
    c.setFlag(id, line, BOOKMARK, on);
    viewRef.current?.refresh();
    setMarksTick((n) => n + 1);
  }, [clientRef, viewRef]);
  const toggleMark = useCallback((at?: number) => {
    const m = live.current.mirror, id = live.current.active, v = viewRef.current;
    if (!m || !id || m.size === 0) return;
    let line = at ?? v?.cursorLine() ?? -1;
    if (line < m.first || line >= m.end) line = m.end - 1;
    const on = !(m.has(line) && (m.flags(line) & BOOKMARK));
    setMark(line, on);
    const label = t(on ? 'serialSend.undo.markOn' : 'serialSend.undo.markOff', { n: (line + 1).toLocaleString() });
    history.push({ label, undo: () => setMark(line, !on), redo: () => setMark(line, on) });
    say(label);
  }, [history, say, setMark, t, viewRef]);
  const jumpMark = useCallback((dir: 1 | -1) => {
    const m = live.current.mirror, v = viewRef.current;
    if (!m || !v) return;
    const cur = v.cursorLine();
    const from = cur >= 0 ? cur + dir : dir > 0 ? Math.max(m.first, v.topLine() + 1) : v.bottomLine() - 1;
    let n = m.findFlag(from, BOOKMARK, dir);
    if (n < 0) n = m.findFlag(dir > 0 ? m.first : m.end - 1, BOOKMARK, dir);
    if (n < 0) {
      say(t('serialSend.marks.none'));
      return;
    }
    v.scrollToLine(n, 'center');
    run.current.current = -1;
  }, [say, t, viewRef]);
  /** Bookmarked lines from the oldest kept, at most `max`. */
  const markList = useCallback((max = 200): number[] => {
    const m = live.current.mirror;
    const out: number[] = [];
    if (!m) return out;
    for (let n = m.findFlag(m.first, BOOKMARK, 1); n >= 0 && out.length < max; n = m.findFlag(n + 1, BOOKMARK, 1)) out.push(n);
    return out;
  }, []);

  // --- page keys -------------------------------------------------------------------------------------------------------------
  const keyRefs = useRef({ openFind, openFilter, toggleMark, jumpMark, undo, redo, macros, typing });
  keyRefs.current = { openFind, openFilter, toggleMark, jumpMark, undo, redo, macros, typing };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // U1a (D349): the Monitor's keys act while its tab is shown
      if (e.defaultPrevented || !monitorShown()) return;
      const k = keyRefs.current, mod = e.ctrlKey || e.metaKey, key = e.key.toLowerCase();
      const inField = editable(document.activeElement);
      const fk = fKey(e);
      if (fk) {
        const m = keyMap(k.macros).get(fk);
        if (m && macroSend.current) {
          e.preventDefault();
          macroSend.current(m);
        }
        return;
      }
      if (k.typing && (document.activeElement as HTMLElement | null)?.dataset?.testid === 'serial-scroller') return;
      if (mod && !e.altKey && key === 'f') {
        e.preventDefault();
        if (e.shiftKey) k.openFilter();
        else k.openFind();
      } else if (mod && !e.altKey && !e.shiftKey && key === 'b') {
        e.preventDefault();
        k.toggleMark();
      } else if (e.altKey && !mod && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault();
        k.jumpMark(e.key === 'ArrowDown' ? 1 : -1);
      } else if (mod && !e.altKey && !inField && (key === 'z' || key === 'y')) {
        e.preventDefault();
        if (key === 'y' || e.shiftKey) k.redo();
        else k.undo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // The harness's look at find and filter times (B-FIND).
  useEffect(() => {
    (window as unknown as { __serialReading?: unknown }).__serialReading = {
      find: () => ({ ...run.current, h: run.current.h && { matches: run.current.h.list.length, done: run.current.h.done }, wait: !!run.current.wait }),
      filter: (id: string) => {
        const f = filters.current.get(id);
        return f ? { t0: f.t0, doneMs: f.doneMs, visible: f.h.list.length, done: f.h.done, dropped: f.h.list.dropped } : null;
      },
      history,
    };
  }, [history]);

  return {
    t, hub, settings, history, entry, mirror, active, clientRef, viewRef, say,
    find, setFind, findInfo, findNext, findAgain, openFind, closeFind, findFocus,
    filterOpen, setFilterOpen, filterList, setFilters, filterInfo, filterAgain, openFilter,
    typing, setTyping, sendFocus, macroEdit, setMacroEdit, rulesOpen, setRulesOpen, ruleSet, rulesRev, slowRules, resumeRule, inspectTick, inspectWhat, sendEnd, autoEnd, macros, setMacros, macroKey, macroSend, connectFor, seedExample,
    toggleMark, jumpMark, markList, marksTick, undo, redo,
    /** S5e2: the shown port's filter query (its visible lines in `list`, `done` once scanned), or null with no filter on. */
    filterHandle: (): QueryHandle | null => {
      const id = live.current.active;
      return id ? filters.current.get(id)?.h ?? null : null;
    },
  };
}

export type Reading = ReturnType<typeof useReading>;
