import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CATEGORY_IDS, captureWatch, DEFAULT_CATEGORIES, DebugRelay, type DebugSettings, IdleProbe, pageProbes, realDebugClock, type CategoryId } from '../../lib/debuglog';
import type { IdleDetectorLike } from '../../lib/debuglog/probes/idle';
import { carriesOver, DEBUG_SESSION_KEY, parseDebugSession, serializeDebugSession } from '../../lib/bench/view/session';
import { policyText } from '../../lib/bench/log/compressPolicy';
import type { BenchSettings } from '../../lib/bench/view/settings';
import type { BenchClient } from '../../lib/bench/worker/client';
import { type DebugLogView, type DebugMarkReply, errorText } from '../../lib/bench/worker/protocol';
import { getPageHeadMeta } from '../../lib/ui/pageHeadMeta';

/** The idle tick's permission: not asked yet, being asked, allowed, refused by the browser, or no such API. */
export type IdleState = 'unasked' | 'asking' | 'granted' | 'refused' | 'missing';

/** G9b: Mark now as the chip's panel shows it: asked (the worker answers at once), writing (the capture's window is
 * being written: its count of finished captures has not yet grown past the one at the answer), written (its name),
 * no captures run (the worker said so), or an error. */
export type MarkState =
  | { state: 'asking' }
  | { state: 'writing'; name: string; base: number }
  | { state: 'written'; name: string }
  | { state: 'none' }
  | { state: 'failed'; why: string };

/** Whether the worker keeps capture windows with these ticks and settings (lib/debuglog captureLog.ts `capturesOn`:
 * the SCPI trace ticked and its mode not Off). */
export function capturesRun(ticks: readonly CategoryId[], s: DebugSettings): boolean {
  return ticks.includes('scpi') && s.trace !== 'off';
}

/** What Settings' card and the run bar's chip read and call (step G3, docs/debug-log/plan.md). */
export interface DebugLogControl {
  /** The worker's view of the log (`Snapshot.debug`), null before the first snapshot. */
  view: DebugLogView | null;
  /** The ticked categories (the running log's while on). */
  ticks: readonly CategoryId[];
  idle: IdleState;
  /** Started again after a reload of this tab (the chip and the card say so). */
  carried: boolean;
  pending: 'start' | 'stop' | null;
  error: string | null;
  start(): void;
  stop(): void;
  tick(id: CategoryId, on: boolean): void;
  /** G9b: Mark now (`debugMark`) and its state (null before the first). */
  mark(): void;
  marking: MarkState | null;
  /** G9b: the settings the page keeps (BenchSettings.debug), sent with each start and at once while on. */
  settings: DebugSettings;
}

interface IdleDetectorCtor {
  new (): IdleDetectorLike;
  requestPermission(): Promise<string>;
}

function idleApi(): IdleDetectorCtor | null {
  const c = (globalThis as unknown as { IdleDetector?: IdleDetectorCtor }).IdleDetector;
  return typeof c === 'function' && typeof c.requestPermission === 'function' ? c : null;
}

function readSession(): string | null {
  try {
    return window.sessionStorage.getItem(DEBUG_SESSION_KEY);
  } catch {
    return null;
  }
}

function writeSession(text: string | null): void {
  try {
    if (text === null) window.sessionStorage.removeItem(DEBUG_SESSION_KEY);
    else window.sessionStorage.setItem(DEBUG_SESSION_KEY, text);
  } catch {
    // No sessionStorage (private mode): the log stays on in this page only.
  }
}

/** Whether this document comes from a reload of the tool's page (lib/bench/view/session.ts `carriesOver`). */
export function reloadedHere(): boolean {
  try {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    return carriesOver(nav === undefined ? null : { type: nav.type, name: nav.name }, (document as { wasDiscarded?: boolean }).wasDiscarded === true, window.location.pathname);
  } catch {
    return false;
  }
}

/** What the page tells the log about itself, for the file's header (`# meta:` lines). */
function metaOf(s: BenchSettings): Record<string, string> {
  return {
    page: window.location.pathname,
    commit: getPageHeadMeta(window.location.pathname).commitShort,
    settings: `view=${s.view}; connectOnLoad=${s.connectOnLoad}; reconnect=${s.reconnect}; compress=${policyText(s.compression)}; stopAsk=${s.stopAsk}; stopMinutes=${s.stopMinutes}`,
  };
}

const order = (list: Iterable<CategoryId>): CategoryId[] => {
  const set = new Set(list);
  return CATEGORY_IDS.filter((c) => set.has(c));
};

/**
 * The page's side of the opt-in debug log. Nothing is recorded, listened to or stored before the visitor's Start:
 * then the worker's log is started (`debugStart`, a new file), the page's own probes run into a `DebugRelay` whose
 * lines go to the worker's file (`debugRelay`), and the on-state with its categories is kept in `sessionStorage` so
 * that a reload of this tab starts it again (`resume`, called by the page after `client.start()`). Stop ends both and
 * removes the kept state; so does leaving the page inside the site.
 */
export function useDebugLog(client: BenchClient | null, view: DebugLogView | null, settings: BenchSettings): DebugLogControl & { resume(c: BenchClient): Promise<void> } {
  const [ticks, setTicks] = useState<CategoryId[]>(() => [...DEFAULT_CATEGORIES]);
  const [idle, setIdle] = useState<IdleState>('unasked');
  const [carried, setCarried] = useState(false);
  const [pending, setPending] = useState<'start' | 'stop' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [marking, setMarking] = useState<MarkState | null>(null);
  const relay = useRef<DebugRelay | null>(null);
  const detector = useRef<IdleDetectorLike | null>(null);
  const idleAdded = useRef(false);
  const since = useRef(0);
  /** The worker has said `on` since the relay started (so an `off` after it is a stop from elsewhere). */
  const seen = useRef(false);
  /** G9b: the debug settings last sent to the worker (a change while on is sent once). */
  const sent = useRef<DebugSettings | null>(null);
  const kept = useRef<{ categories: CategoryId[]; since: number } | null | undefined>(undefined);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const on = view !== null && view.on;
  const ticksRef = useRef<CategoryId[]>(ticks);
  ticksRef.current = ticks;

  // At mount: what this tab kept, only after a reload of this page; anything else is a new visit and starts off.
  useEffect(() => {
    const k = reloadedHere() ? parseDebugSession(readSession()) : null;
    if (k === null) writeSession(null);
    kept.current = k;
    const flush = (): void => {
      if (relay.current !== null) relay.current.flush();
    };
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      // Left inside the site: the worker shuts down with the page, and the next visit starts off.
      if (relay.current !== null) relay.current.stop();
      relay.current = null;
      writeSession(null);
    };
  }, []);

  const begin = useCallback(async (c: BenchClient, cats: CategoryId[], at: number): Promise<void> => {
    const dbg = settingsRef.current.debug;
    await c.debugStart(cats, metaOf(settingsRef.current), undefined, dbg);
    sent.current = dbg;
    const r = new DebugRelay({ clock: realDebugClock(), post: (b) => c.debugRelay(b) });
    // The idle probe only with a detector the visitor allowed (added when it is allowed while on).
    r.add(...pageProbes({ source: 'page', extra: { commit: getPageHeadMeta(window.location.pathname).commitShort } }).filter((p) => p.category !== 'idle'));
    idleAdded.current = false;
    if (detector.current !== null) {
      r.add(new IdleProbe({ source: 'page', detector: detector.current }));
      idleAdded.current = true;
    }
    if (relay.current !== null) relay.current.stop();
    relay.current = r;
    // G7b: with the SCPI trace ticked the worker keeps capture windows; the page's probes report to their triggers.
    r.start(cats, captureWatch(cats, dbg.trace));
    since.current = at;
    seen.current = false;
    writeSession(serializeDebugSession(cats, at));
  }, []);

  // After a reload of this tab, once the worker has started: on again with the kept categories (a new file).
  const resume = useCallback(async (c: BenchClient): Promise<void> => {
    const k = kept.current;
    kept.current = null;
    if (k === null || k === undefined) return;
    let cats = k.categories;
    if (cats.includes('idle')) {
      // The permission was given at a click before the reload; without it now, idle stays off.
      const api = idleApi();
      let granted = false;
      try {
        const p = api !== null && navigator.permissions !== undefined ? await navigator.permissions.query({ name: 'idle-detection' as PermissionName }) : null;
        granted = p !== null && p.state === 'granted';
      } catch {
        granted = false;
      }
      if (api !== null && granted) {
        detector.current = new api();
        setIdle('granted');
      } else {
        cats = cats.filter((x) => x !== 'idle');
        setIdle(api === null ? 'missing' : 'refused');
      }
    }
    setTicks(cats);
    setCarried(true);
    setPending('start');
    try {
      await begin(c, cats, k.since > 0 ? k.since : Date.now());
    } catch (e) {
      setError(errorText(e));
      writeSession(null);
    } finally {
      setPending(null);
    }
  }, [begin]);

  const start = useCallback((): void => {
    if (client === null || ticks.length === 0 || pending !== null) return;
    setError(null);
    setCarried(false);
    setMarking(null);
    setPending('start');
    begin(client, order(ticks), Date.now()).then(
      () => setPending(null),
      (e) => { setPending(null); setError(errorText(e)); },
    );
  }, [begin, client, ticks, pending]);

  const stop = useCallback((): void => {
    if (client === null || pending !== null) return;
    setError(null);
    setPending('stop');
    const r = relay.current;
    relay.current = null;
    if (r !== null) r.stop();
    writeSession(null);
    client.debugStop().then(
      () => { setPending(null); setCarried(false); },
      (e) => { setPending(null); setError(errorText(e)); },
    );
  }, [client, pending]);

  const apply = useCallback((next: CategoryId[]): void => {
    setTicks(next);
    if (client === null || !on) return;
    // While on: the worker's log and the page's probes follow at once (a `categories` line in the file).
    const dbg = settingsRef.current.debug;
    client.debugStart(next, metaOf(settingsRef.current), undefined, dbg).then(
      () => {
        const r = relay.current;
        if (r !== null) {
          if (next.includes('idle') && detector.current !== null && !idleAdded.current) {
            r.add(new IdleProbe({ source: 'page', detector: detector.current }));
            idleAdded.current = true;
          }
          r.setWatch(captureWatch(next, dbg.trace));
          r.setCategories(next);
        }
        sent.current = dbg;
        writeSession(serializeDebugSession(next, since.current > 0 ? since.current : Date.now()));
      },
      (e) => setError(errorText(e)),
    );
  }, [client, on]);

  // G9b: a change of the debug log's settings while it is on reaches the worker at once (caps, triggers, windows and
  // episodes; the trace's mode with the page's watched probes), and the file notes it (a `settings` line).
  useEffect(() => {
    const dbg = settings.debug;
    if (client === null || !on || pending !== null || relay.current === null || sent.current === dbg) return;
    sent.current = dbg;
    const cats = ticksRef.current;
    client.debugStart(cats, metaOf(settingsRef.current), undefined, dbg).then(
      () => {
        if (relay.current !== null) relay.current.setWatch(captureWatch(cats, dbg.trace));
      },
      (e) => setError(errorText(e)),
    );
  }, [client, on, pending, settings.debug]);

  // G9b: Mark now. The worker answers when the capture begins; it is written once a finished capture more is counted.
  const mark = useCallback((): void => {
    if (client === null || !on) return;
    setMarking({ state: 'asking' });
    client.debugMark().then(
      (m: DebugMarkReply | null) => {
        if (m === null) {
          setMarking({ state: 'none' });
          return;
        }
        const c = view !== null && view.retention !== null ? view.retention.captures : null;
        setMarking({ state: 'writing', name: m.name, base: c === null ? 0 : c.kept + c.dropped });
      },
      (e) => setMarking({ state: 'failed', why: errorText(e) }),
    );
  }, [client, on, view]);

  useEffect(() => {
    if (marking === null || marking.state !== 'writing' || view === null || view.retention === null) return;
    const c = view.retention.captures;
    if (c.kept + c.dropped > marking.base || !view.on) setMarking({ state: 'written', name: marking.name });
  }, [marking, view]);

  const tick = useCallback((id: CategoryId, want: boolean): void => {
    setError(null);
    if (!want) {
      apply(order(ticks.filter((x) => x !== id)));
      return;
    }
    if (id !== 'idle') {
      apply(order([...ticks, id]));
      return;
    }
    // The browser's question, at this click (it needs the visitor's gesture).
    const api = idleApi();
    if (api === null) {
      setIdle('missing');
      return;
    }
    if (detector.current !== null) {
      apply(order([...ticks, id]));
      return;
    }
    setIdle('asking');
    let asked: Promise<string>;
    try {
      asked = api.requestPermission();
    } catch (e) {
      asked = Promise.reject(e);
    }
    asked.then(
      (state) => {
        if (state !== 'granted') {
          setIdle('refused');
          return;
        }
        detector.current = new api();
        setIdle('granted');
        apply(order([...ticks, id]));
      },
      () => setIdle('refused'),
    );
  }, [apply, ticks]);

  // The worker's log was stopped from elsewhere (it shut down): the page's probes stop too.
  useEffect(() => {
    if (view === null || relay.current === null) return;
    if (view.on) {
      seen.current = true;
      return;
    }
    if (seen.current && pending === null) {
      relay.current.stop();
      relay.current = null;
      seen.current = false;
      writeSession(null);
    }
  }, [view, pending]);

  const dbg = settings.debug;
  return useMemo(() => ({ view, ticks, idle, carried, pending, error, start, stop, tick, resume, mark, marking, settings: dbg }), [view, ticks, idle, carried, pending, error, start, stop, tick, resume, mark, marking, dbg]);
}
