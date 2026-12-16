import { useRouter } from 'next/router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HMC8012_USB, realRefusal } from '../../lib/bench/scpi/policy';
import { REQUEST_FILTERS } from '../../lib/bench/transport/webserial';
import { type BenchSettings, DEFAULT_SETTINGS, parseSettings, serializeSettings, setBacks, setPageView, SETTINGS_KEY, showsBack, stopAfterMs } from '../../lib/bench/view/settings';
import { type BenchClient, type BenchSupport, benchSupport } from '../../lib/bench/worker/client';
import { type BusyView, errorText, type SimTest, type Snapshot } from '../../lib/bench/worker/protocol';
import { openBenchClient } from '../../lib/bench/worker/spawn';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';
import diagStyles from '../../styles/BenchDiag.module.css';
import tools from '../../styles/BenchTools.module.css';
import BenchDeck from './BenchDeck';
import BenchNote from './BenchNote';
import Busy from './Busy';
import Confirm from './Confirm';
import DebugDialog from './DebugDialog';
import ClocksSection from './Clocks';
import DiagnosticsDialog from './DiagnosticsDialog';
import { type DiagOpen, DiagOpenContext } from './diagOpen';
import FilesList from './FilesList';
import InstrumentPanel from './InstrumentPanel';
import { LookSwitch, ViewSwitch } from './LookPicker';
import { fmtDuration, LiveBus } from './live';
import { simNames, whyText } from './Nickname';
import SessionBar, { LogStrip } from './SessionBar';
import SettingsPanel from './SettingsPanel';

/** The page's own locks (D38): one for the tool's life (a second tab waits: two workers must not share the ports),
 * one while any log runs (Edge freezes a hidden tab after 900 s unless the *page* holds a lock). Neither starts with
 * `serial-journal:`, the prefix the store reads to find live sessions. */
const TAB_LOCK = 'bench-page';
const LOG_LOCK = 'bench-page-logging';
const STARTABLE = new Set(['starting', 'connected', 'paused', 'lost', 'notAnswering']);
const PORT_SHOWN = new Set(['opening', 'identifying', 'streaming', 'silent', 'unknown', 'duplicate', 'failed', 'frozen']);

const never = (): null => null;
const always = (): string => '';
/** `#sim` adds the simulated bench on load; K3's two test forms are for the browser harness: `#sim-stream` leaves the
 * second simulated meter streaming, `#sim-idle` adds the bench without connecting it (Connect on load's check);
 * M6a's `#sim-ownlog` has the second meter's own log running (Set clocks refusing it). */
const SIM_HASH: Readonly<Record<string, SimTest | null>> = { '#sim': null, '#sim-stream': 'stream', '#sim-idle': 'idle', '#sim-ownlog': 'own-log' };

/** K3 (D66): whether the stored settings ask to connect on load, read when the worker has started (the settings'
 * state may not be read yet then). */
function connectOnLoad(): boolean {
  try {
    return parseSettings(window.localStorage.getItem(SETTINGS_KEY)).connectOnLoad;
  } catch {
    return false;
  }
}
const NO_BUSY: readonly BusyView[] = [];

interface SerialLike {
  requestPort(options: { filters: readonly { usbVendorId: number }[] }): Promise<unknown>;
}

/**
 * Instrument control (B1a, P1): the page of instrument panels. All it knows of the instruments is the worker's
 * snapshot (docs/bench/modules-worker.md); the worker is made after mount only (a static export has no Worker on the
 * server). A snapshot renders the page; the numbers between snapshots go round React through `LiveBus`.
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
  const [loadConnected, setLoadConnected] = useState(false);
  // The view settings (lib/bench/view/settings.ts): read after mount (the export's HTML has the defaults), kept in
  // one versioned localStorage key, applied at once.
  const [settings, setSettings] = useState<BenchSettings>(DEFAULT_SETTINGS);
  const [settingsOpen, setSettingsOpen] = useState(false);
  useEffect(() => {
    try {
      setSettings(parseSettings(window.localStorage.getItem(SETTINGS_KEY)));
    } catch {
      // No storage (private mode): the defaults hold for this visit.
    }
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

  useEffect(() => {
    const sup = benchSupport();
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
        .then(
          () => {
            // D66: "Connect all" once, after recovery, when the setting is on (off by default); read-only as ever.
            if (dead || !connectOnLoad() || !(sup.serial || sim)) return;
            setLoadConnected(true);
            c.connect().catch((e) => {
              if (!dead) setActionError(errorText(e));
            });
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
        () => client.connect(),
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

  const [manageOpen, setManageOpen] = useState(false);
  // D66: the line "Connected on load (setting)" leads to the setting itself.
  const openLoadSetting = (): void => {
    setSettingsOpen(true);
    setTimeout(() => {
      const box = document.querySelector<HTMLInputElement>('#bench-set-connect-on-load input');
      if (box !== null) box.focus();
    }, 50);
  };
  // Step X5: the diagnostics view (on one instrument, or all with null) and "Copy debug", opened from the bar, an
  // instrument's Warnings block (DiagOpenContext) and from inside the diagnostics view.
  const [diagOpen, setDiagOpen] = useState<{ key: string | null } | null>(null);
  const [debugOpen, setDebugOpen] = useState(false);
  const opener = useMemo<DiagOpen>(() => ({ diagnostics: (key) => setDiagOpen({ key }), debug: () => setDebugOpen(true) }), []);
  const closeDiag = useCallback(() => setDiagOpen(null), []);
  const closeDebug = useCallback(() => setDebugOpen(false), []);
  const noSerial = support !== null && !support.serial;
  const ready = client !== null && snap !== null && snap.boot === 'ready';
  // Meters before supplies, each by serial: the order stays the same whatever connects first.
  const instruments = useMemo(
    () => (snap !== null ? [...snap.instruments].sort((a, b) => (a.model < b.model ? -1 : a.model > b.model ? 1 : a.serial < b.serial ? -1 : a.serial > b.serial ? 1 : 0)) : []),
    [snap],
  );
  const ports = snap !== null ? snap.ports.filter((p) => PORT_SHOWN.has(p.status) && (p.key === null || p.status !== 'frozen')) : [];
  // M6a: the clocks' and the combined file's waits show in their own sections (after 150 ms), not at the top.
  const pageBusy = snap !== null ? snap.busy.filter((b) => (b.key === null && b.what !== 'clocks' && b.what !== 'combine') || b.what === 'deleting' || b.what === 'stream-stop') : [];
  const canStart = instruments.some((i) => !i.logging && i.loggable);
  const anyLinked = instruments.some((i) => STARTABLE.has(i.status));
  const since = snap !== null && snap.logSince !== null ? snap.logSince : 0;
  sinceRef.current = logging ? since : 0;
  const deck = settings.view === 'bench';
  const allBack = instruments.length > 0 && instruments.every((i) => showsBack(settings, i.key));
  const unseen = instruments.reduce((n, i) => n + (i.diag !== undefined ? i.diag.unseen : 0), 0);
  let eventsBytes = 0;
  if (snap !== null) for (const f of snap.files) if (f.current && f.kind === 'events') eventsBytes += f.size;

  return (
    <DiagOpenContext.Provider value={opener}>
    <main className={styles.main}>
      <BenchNote />

      {support !== null && support.message !== null && <p className={styles.alert} role="alert">{t('bench.support.none', { why: support.message })}</p>}
      {support !== null && support.message === null && !support.serial && <p className={styles.warn}>{t('bench.support.noSerial')}</p>}
      {otherTab && <p className={styles.warn} role="status">{t('bench.boot.otherTab')}</p>}
      {bootError !== null && <p className={styles.alert} role="alert">{t('bench.boot.failed', { why: bootError })}</p>}
      {fatal !== null && <p className={styles.alert} role="alert">{t('bench.fatal', { why: fatal })}</p>}
      {snap !== null && snap.boot === 'ended' && <p className={styles.warn}>{t('bench.boot.ended')}</p>}
      {actionError !== null && (
        <p className={styles.alert} role="alert" data-testid="bench-action-error">
          {t('bench.actionError', { why: whyText(actionError, t) })}{' '}
          <button type="button" className={styles.linkBtn} onClick={() => setActionError(null)}>{t('bench.dismiss')}</button>
        </p>
      )}
      {snap !== null && snap.problems.length > 0 && (
        <div className={styles.alert}>
          <strong>{t('bench.problems')}</strong>
          <ul>{snap.problems.slice(-5).map((p, i) => <li key={i}>{p}</li>)}</ul>
        </div>
      )}
      {pageBusy.map((b) => <Busy key={b.id} busy={b} />)}

      <section className={styles.connect} aria-label={t('bench.connect.title')} data-testid="bench-connect">
        <div className={styles.connectRow}>
          <h2 className={styles.h2}>{t('bench.connect.title')}</h2>
          {/* A phone shows the bar's buttons on "Manage" (step U5), so the first reading is near the top; with
              nothing connected, Add instrument stays in sight. */}
          <button type="button" className={styles.manage} data-act="manage" aria-expanded={manageOpen} aria-controls="bench-manage" onClick={() => setManageOpen((o) => !o)}>{t('bench.connect.manage')}</button>
          <div className={styles.actions} id="bench-manage" data-closed={manageOpen ? undefined : ''}>
            <button type="button" data-keep={instruments.length === 0 ? '' : undefined} className={noSerial ? styles.btn : styles.btnPrimary} disabled={!ready || support === null || noSerial} onClick={addInstrument} title={t('bench.connect.addHelp')}>
              {t('bench.connect.add')}
            </button>
            <button type="button" className={styles.btn} disabled={!ready || support === null || noSerial} onClick={() => client !== null && run(() => client.connect())}>
              {t('bench.connect.all')}
            </button>
            <Confirm
              label={t('bench.connect.disconnectAll')}
              className={styles.btn}
              disabled={!ready || !anyLinked}
              act="disconnect-all"
              guard={guard}
              question={(time) => t('bench.guard.ends', { time })}
              yes={t('bench.guard.yes')}
              no={t('bench.guard.no')}
              onYes={() => client !== null && run(() => client.disconnect())}
            />
            <Confirm
              label={t(snap !== null && snap.simulated ? 'bench.connect.simOff' : 'bench.connect.sim')}
              className={noSerial && !(snap !== null && snap.simulated) ? styles.btnPrimary : styles.btn}
              disabled={!ready}
              testId="bench-sim"
              act="sim"
              guard={snap !== null && snap.simulated ? guard : never}
              question={(time) => t('bench.guard.ends', { time })}
              yes={t('bench.guard.yes')}
              no={t('bench.guard.no')}
              onYes={() => client !== null && snap !== null && run(() => client.simulate(!snap.simulated))}
            />
            <span className={styles.actionsEnd}>
              <ViewSwitch view={settings.view} onChange={(v) => update((s) => setPageView(s, v))} t={t} />
              {!deck && <LookSwitch settings={settings} update={update} t={t} />}
              {!deck && (
                <button type="button" className={styles.btn} data-act="all-faces" disabled={instruments.length === 0} onClick={() => update((s) => setBacks(s, instruments.map((i) => i.key), !allBack))}>
                  {t(allBack ? 'bench.view.allFront' : 'bench.view.allDetails')}
                </button>
              )}
              <button type="button" className={styles.btn} data-act="diagnostics" disabled={client === null} title={t('bench.diag.openHelp')} data-unseen={unseen > 0 ? unseen : undefined}
                aria-label={unseen === 0 ? undefined : unseen === 1 ? t('bench.diag.openNewOne') : t('bench.diag.openNewMany', { n: unseen })} onClick={() => setDiagOpen({ key: null })}>
                {t('bench.diag.open')}
                {unseen > 0 && <span className={diagStyles.barCount} aria-hidden="true"><span className={styles.troubleMark} /> {unseen}</span>}
              </button>
              <button type="button" className={styles.btn} data-act="debug" disabled={client === null} title={t('bench.debug.openHelp')} onClick={() => setDebugOpen(true)}>
                {t('bench.debug.open')}
              </button>
              <button type="button" className={styles.btn} data-act="settings" aria-expanded={settingsOpen} aria-controls="bench-settings" onClick={() => setSettingsOpen((o) => !o)}>
                {t('bench.view.settings')}
              </button>
            </span>
          </div>
        </div>
        {settingsOpen && <SettingsPanel settings={settings} update={update} models={instruments.map((i) => i.model)} connected={instruments.filter((i) => STARTABLE.has(i.status)).map((i) => i.key)} onClose={() => setSettingsOpen(false)} />}
        {snap !== null && snap.simulated && <p className={styles.simNote} data-closed={manageOpen ? undefined : ''}><span className={styles.simBadge}>{t('bench.sim.badge')}</span> {t('bench.connect.simNote')}</p>}
        {loadConnected && (
          <p className={tools.loaded} data-testid="bench-col-done">
            {t('bench.col.done')}{' '}
            <button type="button" className={styles.btnSmall} data-act="col-change" onClick={openLoadSetting}>{t('bench.col.change')}</button>
          </p>
        )}
        {ready && instruments.length === 0 && !deck && <p className={styles.hint}>{t('bench.connect.empty')}</p>}
        {ports.length > 0 && (
          <ul className={styles.ports} aria-label={t('bench.connect.ports')}>
            {ports.map((p) => (
              <li key={p.id} data-status={p.status} data-port={p.id}>
                <b>{p.label}</b>: {t(`bench.port.${p.status}`)}
                {p.message !== '' && p.status !== 'streaming' && <span className={styles.dim}> ({p.message})</span>}
                {p.status === 'streaming' && client !== null && p.usb !== HMC8012_USB && <span className={styles.dim} data-said="not-meter"> {t('bench.stream.notMeter')}</span>}
                {p.status === 'streaming' && client !== null && p.usb === HMC8012_USB && realRefusal('stream-stop', p.simulated) !== null && (
                  <>
                    {' '}
                    <button type="button" className={styles.btnSmall} data-act="stream-stop" disabled>{t('bench.stream.stop')}</button>
                    <span className={styles.dim} data-said="untried"> {t('bench.untried')}</span>
                  </>
                )}
                {p.status === 'streaming' && client !== null && p.usb === HMC8012_USB && realRefusal('stream-stop', p.simulated) === null && (
                  <>
                    {' '}
                    <Confirm
                      label={t('bench.stream.stop')}
                      className={styles.btnSmall}
                      act="stream-stop"
                      guard={always}
                      question={() => t('bench.stream.ask', { port: p.label })}
                      yes={t('bench.stream.yes')}
                      no={t('bench.stream.no')}
                      onYes={() => run(() => client.streamStop(p.id).catch((e: unknown) => { throw new Error(whyText(errorText(e), t)); }))}
                    />
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {client !== null && ready && (
        <SessionBar logging={logging} hasRun={snap !== null && snap.files.some((f) => f.current && f.kind === 'data')} since={since} runAll={snap !== null && snap.runAll} eventsBytes={eventsBytes} canStart={canStart} hiddenMs={hiddenMs} guard={guard} bus={bus} client={client} run={run} settings={settings} instruments={instruments} stopAt={snap !== null ? snap.stopAt : null} />
      )}

      {client !== null && ready && deck && (
        <BenchDeck
          instruments={instruments}
          busy={snap !== null ? snap.busy : NO_BUSY}
          guard={guard}
          bus={bus}
          client={client}
          run={run}
          settings={settings}
          update={update}
          onAdd={support !== null && !noSerial ? addInstrument : null}
          onSim={snap !== null && !snap.simulated ? () => run(() => client.simulate(true)) : null}
        />
      )}

      {client !== null && !deck && instruments.length > 0 && (
        <div className={styles.panels}>
          {instruments.map((inst) => <InstrumentPanel key={inst.key} inst={inst} busy={snap !== null ? snap.busy : []} guard={guard} bus={bus} client={client} run={run} settings={settings} update={update} />)}
        </div>
      )}

      {client !== null && ready && <ClocksSection instruments={instruments} busy={snap !== null ? snap.busy : NO_BUSY} client={client} />}
      {client !== null && ready && <FilesList files={snap !== null ? snap.files : []} logging={logging} bus={bus} client={client} run={run} folder={snap !== null ? snap.folder : null} busy={snap !== null ? snap.busy : NO_BUSY} />}
      {client !== null && ready && logging && since > 0 && <LogStrip since={since} guard={guard} bus={bus} client={client} run={run} />}
      {client !== null && diagOpen !== null && <DiagnosticsDialog client={client} instruments={instruments} start={diagOpen.key} onClose={closeDiag} onDebug={opener.debug} />}
      {client !== null && debugOpen && <DebugDialog client={client} settings={settings} view={{ view: settings.view, diagnosticsOpen: diagOpen !== null, simulated: snap !== null && snap.simulated, boot: snap !== null ? snap.boot : null }} onClose={closeDebug} />}
    </main>
    </DiagOpenContext.Provider>
  );
}
