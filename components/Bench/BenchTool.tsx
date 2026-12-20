import { useRouter } from 'next/router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { REQUEST_FILTERS } from '../../lib/bench/transport/webserial';
import { connectedKeys, CONNECTED_KEY, parseKeys, serializeKeys } from '../../lib/bench/view/session';
import { ordered } from '../../lib/bench/view/order';
import type { FileSort } from '../../lib/bench/view/fileFilter';
import { type BenchSettings, DEFAULT_SETTINGS, parseSettings, serializeSettings, setBacks, setFilesSort, SETTINGS_KEY, showsBack, stopAfterMs } from '../../lib/bench/view/settings';
import { type BenchClient, type BenchSupport, benchSupport } from '../../lib/bench/worker/client';
import { type BusyView, errorText, type HiddenView, type SimTest, type Snapshot } from '../../lib/bench/worker/protocol';
import { openBenchClient } from '../../lib/bench/worker/spawn';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';
import frame from '../../styles/BenchFrame.module.css';
import BenchNote from './BenchNote';
import Busy from './Busy';
import ClocksSection from './Clocks';
import DebugDialog from './DebugDialog';
import { DEBUG_CARD_ID } from './DebugLogCard';
import { type DebugLogControl, reloadedHere, useDebugLog } from './debugLog';
import DiagnosticsDialog from './DiagnosticsDialog';
import { type DiagOpen, DiagOpenContext } from './diagOpen';
import { RemoveHost } from './Remove';
import FilesList from './FilesList';
import AppBar, { BENCH_TABS, type BenchTab, tabId, viewId } from './frame/AppBar';
import Rail from './frame/Rail';
import InstrumentsView from './InstrumentsView';
import { fmtDuration, LiveBus } from './live';
import { simNames, whyText } from './Nickname';
import SessionBar, { LogStrip } from './SessionBar';
import { RunStopContext, soonestStop } from './StopAfter';
import { useCompressSync, usePlanSync } from './LogPlan';
import SettingsPanel from './SettingsPanel';

/** The page's own locks (D38): one for the tool's life (a second tab waits: two workers must not share the ports),
 * one while any log runs (Edge freezes a hidden tab after 900 s unless the *page* holds a lock). Neither starts with
 * `serial-journal:`, the prefix the store reads to find live sessions. */
const TAB_LOCK = 'bench-page';
const LOG_LOCK = 'bench-page-logging';
const STARTABLE = new Set(['starting', 'connected', 'paused', 'lost', 'notAnswering']);
/** The view shown is kept for the tab's life (a reload comes back to it). */
const TAB_KEY = 'bench.tab';
/** `#sim` adds the simulated bench on load; K3's two test forms are for the browser harness: `#sim-stream` leaves the
 * second simulated meter streaming, `#sim-idle` adds the bench without connecting it (Connect on load's check);
 * M6a's `#sim-ownlog` has the second meter's own log running (Set clocks refusing it); BL566b's `#sim-sensor` has both
 * meters on SENSOR (meter 1 in °F, meter 2 in 4W on a 2-wire sensor: SENSOR?). */
const SIM_HASH: Readonly<Record<string, SimTest | null>> = { '#sim': null, '#sim-stream': 'stream', '#sim-idle': 'idle', '#sim-ownlog': 'own-log', '#sim-sensor': 'sensor' };

/** K3 (D66), G3: the stored settings, read when the worker has started (the settings' state may not be read yet then). */
function storedSettings(): BenchSettings {
  try {
    return parseSettings(window.localStorage.getItem(SETTINGS_KEY));
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/** G3: the instruments this tab had connected before its reload ([] when it was not reloaded: a new visit). */
function keptKeys(): string[] {
  try {
    if (reloadedHere()) return parseKeys(window.sessionStorage.getItem(CONNECTED_KEY));
    window.sessionStorage.removeItem(CONNECTED_KEY);
  } catch {
    // No sessionStorage: nothing to reconnect.
  }
  return [];
}
const NO_BUSY: readonly BusyView[] = [];
const NO_HIDDEN: readonly HiddenView[] = [];

interface SerialLike {
  requestPort(options: { filters: readonly { usbVendorId: number }[] }): Promise<unknown>;
}

/**
 * Instrument control (B1a, P1): the page's state and its frame. All it knows of the instruments is the worker's
 * snapshot (docs/bench/modules-worker.md); the worker is made after mount only (a static export has no Worker on the
 * server). A snapshot renders the page; the numbers between snapshots go round React through `LiveBus`.
 *
 * The frame is as high as the window (less the site's footer, which is measured and stays in sight): the top bar
 * across it, the left rail (the five views as tabs, the instruments, theme and language; C1), and right of the rail
 * the run bar, what the visitor must be told, and one view at a time: Instruments
 * (cards or the bench view), Files, Clocks, Diagnostics, Settings. Instruments, Files and Clocks stay mounted
 * while another view shows (a meter's statistics, a file's wait and the clocks' ages go on); Diagnostics and
 * Settings are mounted while shown.
 */
export default function BenchTool() {
  const { t } = useI18n();
  const router = useRouter();
  const bus = useMemo(() => new LiveBus(), []);
  const [support, setSupport] = useState<BenchSupport | null>(null);
  const [client, setClient] = useState<BenchClient | null>(null);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [otherTab, setOtherTab] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [hiddenMs, setHiddenMs] = useState(0);
  const [loadConnected, setLoadConnected] = useState<'load' | 'reload' | null>(null);
  // G3: the keys of the connected instruments are written for a reload once the reload's own reconnect is done.
  const [tracking, setTracking] = useState(false);
  // The view settings (lib/bench/view/settings.ts): read after mount (the export's HTML has the defaults), kept in
  // one versioned localStorage key, applied at once.
  const [settings, setSettings] = useState<BenchSettings>(DEFAULT_SETTINGS);
  const [tab, setTabState] = useState<BenchTab>('instruments');
  useEffect(() => {
    try {
      setSettings(parseSettings(window.localStorage.getItem(SETTINGS_KEY)));
    } catch {
      // No storage (private mode): the defaults hold for this visit.
    }
    try {
      const kept = window.sessionStorage.getItem(TAB_KEY) as BenchTab | null;
      if (kept !== null && BENCH_TABS.includes(kept)) setTabState(kept);
    } catch {
      // The Instruments view, then.
    }
  }, []);
  const setTab = useCallback((next: BenchTab): void => {
    setTabState(next);
    try {
      window.sessionStorage.setItem(TAB_KEY, next);
    } catch {
      // Kept for this page only.
    }
  }, []);
  // The frame is the window less the site's footer (pages/_app.tsx puts it under every page): measured, so the
  // footer stays in sight and the document does not scroll. A phone's document scrolls as usual.
  const shell = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = shell.current;
    const page = el !== null ? el.parentElement : null;
    const footer = page !== null && page.parentElement !== null ? page.parentElement.querySelector<HTMLElement>(':scope > footer') ?? document.querySelector<HTMLElement>('footer') : null;
    if (page === null || footer === null || typeof ResizeObserver === 'undefined') return undefined;
    const set = (): void => page.style.setProperty('--bn-footer', `${Math.ceil(footer.getBoundingClientRect().height)}px`);
    set();
    const watch = new ResizeObserver(set);
    watch.observe(footer);
    return () => watch.disconnect();
  }, []);
  const update = useCallback((change: (s: BenchSettings) => BenchSettings): void => {
    setSettings((s) => {
      const next = change(s);
      try {
        window.localStorage.setItem(SETTINGS_KEY, serializeSettings(next));
      } catch {
        // Kept for this visit only.
      }
      return next;
    });
  }, []);

  // C9: the Files view's sort, kept in the settings.
  const setFilesSortCb = useCallback((next: FileSort): void => update((s) => setFilesSort(s, next)), [update]);

  // G3: the opt-in debug log (off until the visitor's Start; on again after a reload of this tab that had it on).
  const debugLog = useDebugLog(client, snap !== null ? snap.debug : null, settings);
  const resume = useRef(debugLog.resume);
  resume.current = debugLog.resume;

  useEffect(() => {
    const sup = benchSupport();
    const kept = keptKeys();
    setSupport(sup);
    if (sup.message !== null) return undefined;
    let dead = false;
    let made: BenchClient | null = null;
    let unsubscribe = (): void => {};
    let release = (): void => {};
    const begin = (): void => {
      setOtherTab(false);
      let c: BenchClient;
      try {
        c = openBenchClient();
      } catch (e) {
        setBootError(errorText(e));
        return;
      }
      made = c;
      let lastState: Snapshot | null = null;
      let lastError: string | null = null;
      unsubscribe = c.subscribe((view) => {
        if (view.state !== lastState) setSnap((lastState = view.state));
        if (view.error !== lastError) setFatal((lastError = view.error));
        bus.push(view.live);
      });
      setClient(c);
      const hash = window.location.hash;
      const sim = Object.prototype.hasOwnProperty.call(SIM_HASH, hash);
      c.start()
        .then(() => (!dead && sim ? c.simulate(true, SIM_HASH[hash] ?? undefined) : undefined))
        // G3: the debug log on again first (a reload of a tab that had it on), so what follows is in it.
        .then(() => (dead ? undefined : resume.current(c)))
        .then(
          () => {
            if (dead) return;
            const stored = storedSettings();
            // D66: "Connect all" once, after recovery, when the setting is on (off by default); read-only as ever.
            // It covers G3's reconnect too: never both.
            if (stored.connectOnLoad && (sup.serial || sim)) {
              setLoadConnected('load');
              setTracking(true);
              c.connect().catch((e) => {
                if (!dead) setActionError(errorText(e));
              });
              return;
            }
            // G3: after a reload of this tab, the instruments it had connected, and only those (on by default).
            if (!stored.reconnect || kept.length === 0) {
              setTracking(true);
              return;
            }
            setLoadConnected('reload');
            c.reconnect(kept).then(
              () => { if (!dead) setTracking(true); },
              (e) => {
                if (dead) return;
                setTracking(true);
                setActionError(errorText(e));
              },
            );
          },
          (e) => {
            if (!dead) setBootError(errorText(e));
          },
        );
    };
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
    if (locks !== undefined) {
      let granted = false;
      const late = setTimeout(() => {
        if (!granted && !dead) setOtherTab(true);
      }, 400);
      void locks.request(TAB_LOCK, () => {
        granted = true;
        clearTimeout(late);
        if (dead) return undefined;
        begin();
        return new Promise<void>((resolve) => {
          release = resolve;
        });
      });
    } else begin();
    const tick = setInterval(() => bus.emit(), 1000);
    const leave = (): void => {
      if (made !== null) void made.shutdown().catch(() => {});
    };
    window.addEventListener('pagehide', leave);
    return () => {
      dead = true;
      clearInterval(tick);
      window.removeEventListener('pagehide', leave);
      // Left inside the site: a later visit is a new one, with nothing to reconnect.
      try { window.sessionStorage.removeItem(CONNECTED_KEY); } catch { /* none kept */ }
      unsubscribe();
      if (made !== null) void made.shutdown().catch(() => {}).then(() => release());
      else release();
    };
  }, [bus]);

  const logging = snap !== null && snap.logging;
  const leaveText = useRef('');
  leaveText.current = t('bench.session.leave');

  // While any log runs (D38, D51): the page's Web Lock, the screen wake lock (taken again when the page shows
  // again: the browser drops it when the page hides), a question before leaving, and a count of the hidden time.
  useEffect(() => {
    if (!logging) return undefined;
    let dead = false;
    let release = (): void => {};
    let sentinel: WakeLockSentinel | null = null;
    let hiddenAt = document.visibilityState === 'hidden' ? Date.now() : 0;
    if (navigator.locks !== undefined) {
      void navigator.locks.request(LOG_LOCK, { mode: 'shared' }, () =>
        dead ? undefined : new Promise<void>((resolve) => {
          release = resolve;
        }));
    }
    const wake = (): void => {
      if (dead || document.visibilityState !== 'visible' || navigator.wakeLock === undefined) return;
      navigator.wakeLock.request('screen').then(
        (s) => {
          if (dead) void s.release().catch(() => {});
          else sentinel = s;
        },
        () => {},
      );
    };
    const visibility = (): void => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt !== 0) {
        const was = Date.now() - hiddenAt;
        hiddenAt = 0;
        setHiddenMs((ms) => ms + was);
      }
      wake();
    };
    const before = (e: BeforeUnloadEvent): void => {
      e.preventDefault();
      e.returnValue = '';
    };
    const route = (): void => {
      if (window.confirm(leaveText.current)) return;
      router.events.emit('routeChangeError');
      // The Pages Router has no other way to stop a navigation than an error thrown from this event.
      throw 'Instrument control: navigation cancelled while logging';
    };
    wake();
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('beforeunload', before);
    router.events.on('routeChangeStart', route);
    return () => {
      dead = true;
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('beforeunload', before);
      router.events.off('routeChangeStart', route);
      if (sentinel !== null) void (sentinel as WakeLockSentinel).release().catch(() => {});
      release();
    };
  }, [logging, router.events]);

  const sinceRef = useRef(0);
  // From this long on, what would end a run asks first (Confirm.tsx): a stray click must not put a gap in a run
  // of hours. The visitor's setting: on or off, and the minutes (10 unless changed).
  const stopMs = useRef(0);
  stopMs.current = stopAfterMs(settings);
  const guard = useCallback((): string | null => {
    if (sinceRef.current <= 0) return null;
    const ms = Date.now() - sinceRef.current;
    return ms >= stopMs.current ? fmtDuration(ms) : null;
  }, []);

  const run = useCallback((action: () => Promise<unknown>): void => {
    setActionError(null);
    action().catch((e) => setActionError(errorText(e)));
  }, []);

  const addInstrument = (): void => {
    if (client === null) return;
    const serial = (navigator as unknown as { serial: SerialLike }).serial;
    run(() =>
      serial.requestPort({ filters: REQUEST_FILTERS }).then(
        // `added`: a hidden or forgotten instrument on the port just granted comes back as new (C6, the owner after R4).
        () => client.connect(undefined, { added: true }),
        (e: unknown) => {
          // Closing the browser's port list without a choice is not an error.
          if ((e as { name?: string } | null)?.name === 'NotFoundError') return undefined;
          throw e;
        },
      ),
    );
  };

  // K3: the names given to simulated instruments in this visit, given to the worker again after a reload.
  const restored = useRef(new Set<string>());
  useEffect(() => {
    if (client === null || snap === null) return;
    for (const i of snap.instruments) {
      if (!i.simulated || i.nickname !== '' || restored.current.has(i.key)) continue;
      const name = simNames()[i.key];
      if (name === undefined) continue;
      restored.current.add(i.key);
      client.nickname(i.key, name).catch(() => restored.current.delete(i.key));
    }
  }, [client, snap]);

  // G3: the keys of the connected instruments, kept for a reload of this tab while the setting is on.
  const keysText = useRef<string | null>(null);
  useEffect(() => {
    if (!tracking || snap === null || snap.boot !== 'ready') return;
    const text = settings.reconnect ? serializeKeys(connectedKeys(snap.instruments)) : null;
    if (text === keysText.current) return;
    keysText.current = text;
    try {
      if (text === null) window.sessionStorage.removeItem(CONNECTED_KEY);
      else window.sessionStorage.setItem(CONNECTED_KEY, text);
    } catch {
      // No sessionStorage: a reload connects nothing by itself.
    }
  }, [tracking, snap, settings.reconnect]);

  // D66, G3: the line "Connected on load (setting)" or "Reconnected after the reload (setting)" leads to its setting.
  const openLoadSetting = (): void => {
    setTab('settings');
    const which = loadConnected === 'reload' ? '#bench-set-reconnect input' : '#bench-set-connect-on-load input';
    setTimeout(() => {
      const box = document.querySelector<HTMLInputElement>(which);
      if (box !== null) box.focus();
    }, 80);
  };
  // G3: the debug log's chip leads to its card in Settings.
  const toDebugCard = useCallback((): void => {
    setTab('settings');
    setTimeout(() => {
      const card = document.getElementById(DEBUG_CARD_ID);
      if (card !== null) {
        card.scrollIntoView({ block: 'start' });
        card.focus({ preventScroll: true });
      }
    }, 80);
  }, [setTab]);
  // Step X5: the diagnostics view (on one instrument, or all with null) and "Copy debug", opened from the tab, the run
  // bar's warnings, an instrument's Warnings block (DiagOpenContext) and from inside the diagnostics view.
  const [diagKey, setDiagKey] = useState<{ key: string | null; n: number }>({ key: null, n: 0 });
  const [debugOpen, setDebugOpen] = useState(false);
  const opener = useMemo<DiagOpen>(() => ({
    diagnostics: (key) => { setDiagKey((d) => ({ key, n: d.n + 1 })); setTab('diagnostics'); },
    debug: () => setDebugOpen(true),
  }), [setTab]);
  const closeDebug = useCallback(() => setDebugOpen(false), []);
  // From the Files view to one meter's own files: its inspector, at that part.
  const toMeterFiles = useCallback((key: string): void => {
    update((st) => setBacks({ ...st, backs: [] }, [key], true));
    setTab('instruments');
    setTimeout(() => {
      const part = document.querySelector<HTMLElement>(`[data-inspector="${CSS.escape(key)}"] [id$="-files"]`);
      if (part !== null) part.scrollIntoView({ block: 'start' });
    }, 120);
  }, [setTab, update]);
  // C1: a press on the rail's roster: that instrument's inspector, in the Instruments view.
  const toInstrument = useCallback((key: string): void => {
    update((st) => setBacks({ ...st, backs: [] }, [key], true));
    setTab('instruments');
  }, [setTab, update]);
  // The bench view's "Skip the instruments": the Files view, with the focus on its list.
  const toFiles = useCallback((): void => {
    setTab('files');
    setTimeout(() => {
      const files = document.getElementById('bench-files');
      if (files !== null) files.focus({ preventScroll: true });
    }, 80);
  }, [setTab]);
  // The Diagnostics tab itself shows every instrument (an instrument's "Show the history" shows that one).
  const pickTab = useCallback((next: BenchTab): void => {
    if (next === 'diagnostics') setDiagKey((d) => (d.key === null ? d : { key: null, n: d.n + 1 }));
    setTab(next);
  }, [setTab]);
  const toWarnings = useCallback(() => { setDiagKey((d) => ({ key: null, n: d.n + 1 })); setTab('diagnostics'); }, [setTab]);
  const ready = client !== null && snap !== null && snap.boot === 'ready';
  usePlanSync(client, ready, settings); // BL530
  useCompressSync(client, ready, settings.compression); // BL552, L3, BL558
  // Meters before supplies, each by serial: the order stays the same whatever connects first.
  const instruments = useMemo(
    () => (snap !== null ? [...snap.instruments].sort((a, b) => (a.model < b.model ? -1 : a.model > b.model ? 1 : a.serial < b.serial ? -1 : a.serial > b.serial ? 1 : 0)) : []),
    [snap],
  );
  // C7e: the visitor's two orders, the cards' (the rail's roster follows it) and the bench view's fronts'.
  const byCards = useMemo(() => ordered(instruments, settings.cardOrder), [instruments, settings.cardOrder]);
  const byFronts = useMemo(() => ordered(instruments, settings.frontOrder), [instruments, settings.frontOrder]);
  // M6a: the clocks' and the combined file's waits show in their own views (after 150 ms), not in the tray.
  const pageBusy = snap !== null ? snap.busy.filter((b) => (b.key === null && b.what !== 'clocks' && b.what !== 'combine') || b.what === 'deleting' || b.what === 'stream-stop') : [];
  const canStart = instruments.some((i) => !i.logging && i.loggable);
  const anyLinked = instruments.some((i) => STARTABLE.has(i.status));
  const since = snap !== null && snap.logSince !== null ? snap.logSince : 0;
  sinceRef.current = logging ? since : 0;
  const unseen = instruments.reduce((n, i) => n + (i.diag !== undefined ? i.diag.unseen : 0), 0);
  let eventsBytes = 0;
  if (snap !== null) for (const f of snap.files) if (f.current && f.kind === 'events') eventsBytes += f.size;
  const writing = logging && snap !== null && snap.files.some((f) => f.current && f.kind === 'data' && f.state === 'writing');
  const inspectedInst = instruments.find((i) => showsBack(settings, i.key));
  const inspected = inspectedInst !== undefined ? inspectedInst.key : null;
  const view = (id: BenchTab): { role: 'tabpanel'; id: string; 'aria-labelledby': string; hidden: boolean; className: string; 'data-bench-view': BenchTab } =>
    ({ role: 'tabpanel', id: viewId(id), 'aria-labelledby': tabId(id), hidden: tab !== id, className: frame.view, 'data-bench-view': id });

  return (
    <DiagOpenContext.Provider value={opener}>
      <RunStopContext.Provider value={snap !== null ? snap.stopAt : null}>
      <RemoveHost client={client} instruments={instruments} guard={guard}>
      <div className={frame.shell} ref={shell} data-bench-tab={tab}>
        <AppBar tab={tab} note={<BenchNote />} />
        <div className={frame.body}>
          <Rail tab={tab} onTab={pickTab} unseen={unseen} writing={writing} instruments={byCards} inspected={inspected} onInstrument={toInstrument} />
          <div className={frame.main}>
            {client !== null && ready ? (
              <SessionBar logging={logging} hasRun={snap !== null && snap.files.some((f) => f.current && f.kind === 'data')} since={since} runAll={snap !== null && snap.runAll} eventsBytes={eventsBytes} canStart={canStart} hiddenMs={hiddenMs} guard={guard} bus={bus} client={client} run={run} settings={settings} instruments={instruments} stopAt={snap !== null ? snap.stopAt : null} unseen={unseen} onWarnings={toWarnings} debugLog={debugLog} onDebugCard={toDebugCard} />
            ) : (
              <div className={frame.run} aria-hidden="true">
                <p className={frame.runState} data-state="off"><span className={frame.runMark} />{t('bench.log.off')}</p>
              </div>
            )}

            <div className={frame.notices}>
              {support !== null && support.message !== null && <p className={frame.notice} data-tone="bad" role="alert">{t('bench.support.none', { why: support.message })}</p>}
              {support !== null && support.message === null && !support.serial && <p className={frame.notice}>{t('bench.support.noSerial')}</p>}
              {otherTab && <p className={frame.notice} role="status">{t('bench.boot.otherTab')}</p>}
              {bootError !== null && <p className={frame.notice} data-tone="bad" role="alert">{t('bench.boot.failed', { why: bootError })}</p>}
              {fatal !== null && <p className={frame.notice} data-tone="bad" role="alert">{t('bench.fatal', { why: fatal })}</p>}
              {snap !== null && snap.boot === 'ended' && <p className={frame.notice}>{t('bench.boot.ended')}</p>}
              {actionError !== null && (
                <p className={frame.notice} data-tone="bad" role="alert" data-testid="bench-action-error">
                  <span>{t('bench.actionError', { why: whyText(actionError, t) })}</span>
                  <button type="button" className={styles.linkBtn} onClick={() => setActionError(null)}>{t('bench.dismiss')}</button>
                </p>
              )}
              {snap !== null && snap.problems.length > 0 && (
                <div className={frame.notice} data-tone="bad">
                  <strong>{t('bench.problems')}</strong>
                  <ul>{snap.problems.slice(-5).map((p, i) => <li key={i}>{p}</li>)}</ul>
                </div>
              )}
            </div>

            <main className={frame.views} id="main-content">
              <section {...view('instruments')}>
                <InstrumentsView client={client} snap={snap} ready={ready} serial={support !== null ? support.serial : null} instruments={byCards} fronts={byFronts} anyLinked={anyLinked} settings={settings} update={update} guard={guard} bus={bus} run={run} onAdd={addInstrument} loadConnected={loadConnected} onLoadSetting={openLoadSetting} onSkip={toFiles} />
              </section>
              <section {...view('files')}>
                {client !== null && ready && <FilesList files={snap !== null ? snap.files : []} logging={logging} bus={bus} client={client} run={run} folder={snap !== null ? snap.folder : null} busy={snap !== null ? snap.busy : NO_BUSY} instruments={instruments} onMeterFiles={toMeterFiles} sort={settings.filesSort} onSort={setFilesSortCb} debug={snap !== null ? snap.debug : null} />}
              </section>
              <section {...view('clocks')}>
                {client !== null && ready && <ClocksSection instruments={instruments} busy={snap !== null ? snap.busy : NO_BUSY} client={client} />}
              </section>
              <section {...view('diagnostics')}>
                {client !== null && tab === 'diagnostics' && <DiagnosticsDialog key={diagKey.n} client={client} instruments={instruments} start={diagKey.key} onDebug={opener.debug} />}
              </section>
              <section {...view('settings')}>
                {tab === 'settings' && <SettingsPanel settings={settings} update={update} models={instruments.map((i) => i.model)} connected={instruments.filter((i) => STARTABLE.has(i.status)).map((i) => i.key)} onDebug={client !== null ? opener.debug : null} hidden={snap !== null ? snap.hidden : NO_HIDDEN} client={client} debugLog={ready ? (debugLog as DebugLogControl) : null} onFiles={toFiles} />}
              </section>
              {pageBusy.length > 0 && <div className={frame.tray}>{pageBusy.map((b) => <Busy key={b.id} busy={b} />)}</div>}
            </main>
          </div>
        </div>

        {client !== null && ready && logging && since > 0 && <LogStrip since={since} guard={guard} bus={bus} client={client} run={run} stop={soonestStop(snap !== null ? snap.stopAt : null, instruments)} />}
        {client !== null && debugOpen && <DebugDialog client={client} settings={settings} log={snap !== null ? snap.debug : null} view={{ view: settings.view, diagnosticsOpen: tab === 'diagnostics', simulated: snap !== null && snap.simulated, boot: snap !== null ? snap.boot : null }} onClose={closeDebug} />}
      </div>
      </RemoveHost>
      </RunStopContext.Provider>
    </DiagOpenContext.Provider>
  );
}
