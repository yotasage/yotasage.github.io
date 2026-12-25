import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HMC8012_USB, realRefusal } from '../../lib/bench/scpi/policy';
import { moveKey } from '../../lib/bench/view/order';
import { type BenchSettings, setBacks, setOrder, setPageView, showsBack, trendKeepMinutes } from '../../lib/bench/view/settings';
import type { BenchClient } from '../../lib/bench/worker/client';
import { type BusyView, errorText, type InstrumentView, type Snapshot } from '../../lib/bench/worker/protocol';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';
import card from '../../styles/BenchCard.module.css';
import frame from '../../styles/BenchFrame.module.css';
import BenchDeck from './BenchDeck';
import { NoteText } from './BenchNote';
import { useCardPrefsVersion, useCardSize } from './cardPrefs';
import Confirm from './Confirm';
import Icon from './frame/icons';
import Popover from './frame/Popover';
import InstrumentPanel from './InstrumentPanel';
import type { LiveBus } from './live';
import { LookSwitch, ViewSwitch } from './LookPicker';
import { instName, whyText } from './Nickname';
import { orderWords, useReorder } from './reorder';
import SizeSwitch from './SizeSwitch';
import { trendCore } from './trend';
import { useConnectedEver, useFit } from './useFit';
import ZoomControl from './ZoomControl';

interface Props {
  client: BenchClient | null;
  snap: Snapshot | null;
  /** The worker has started and recovered. */
  ready: boolean;
  /** The browser has Web Serial; null until that is known. */
  serial: boolean | null;
  /** The instruments in the cards' order (C7e). */
  instruments: readonly InstrumentView[];
  /** The same instruments in the bench view's order (C7e). */
  fronts: readonly InstrumentView[];
  /** Some instrument has a link: Disconnect all has something to do. */
  anyLinked: boolean;
  settings: BenchSettings;
  update: (change: (s: BenchSettings) => BenchSettings) => void;
  guard: () => string | null;
  bus: LiveBus;
  run: (action: () => Promise<unknown>) => void;
  onAdd: () => void;
  /** D66, G3: the instruments were connected by a setting (Connect on load, or Reconnect after a reload);
   * `onLoadSetting` leads to it. */
  loadConnected: 'load' | 'reload' | null;
  onLoadSetting: () => void;
  /** The bench view's "Skip the instruments": on to the files. */
  onSkip: () => void;
}

const PORT_SHOWN = new Set(['opening', 'identifying', 'streaming', 'silent', 'unknown', 'duplicate', 'failed', 'frozen']);
const NO_BUSY: readonly BusyView[] = [];
const never = (): null => null;
const always = (): string => '';
/** A card is never narrower than this when the columns are counted; the row then breaks into rows of equal length. */
const CARD_MIN = 300;
/** Option Sizes' Compact cards (C7b): more in a row. */
const COMPACT_MIN = 200;
/** The widest card (BL568: the stylesheet's `--bn-card-w` default; before, `--cols` × 732 px less a gap). */
const CARD_MOST = 720;
const COMPACT_MOST = 260;
/** BL568: the narrowest card Fit and the zoom make: its row of actions needs 277 px (narrower, its last button stands
 * past the card's edge and moves when Disconnect becomes Connect, BL550); Compact's as on a phone. */
const CARD_LO = 280;
const COMPACT_LO = 160;
const CARD_GAP = 12;

/**
 * The Instruments view: its bar (connecting at the left: Add instrument, Connect all, Disconnect all, the simulated
 * instruments; at the right how the instruments are shown: the look of the cards or the bench view's panels, then
 * Cards or Bench), the ports that need a word (a meter left streaming, with Stop the stream), and the stage: the cards
 * in rows of equal length, or the bench view, with one instrument's inspector at its right. With no instrument it is
 * the first visit's panel: what the tool is, and the two ways to begin.
 */
export default function InstrumentsView({ client, snap, ready, serial, instruments, fronts, anyLinked, settings, update, guard, bus, run, onAdd, loadConnected, onLoadSetting, onSkip }: Props) {
  const { t } = useI18n();
  const deck = settings.view === 'bench';
  const noSerial = serial === false;
  const simulated = snap !== null && snap.simulated;
  const [slot, setSlot] = useState<HTMLSpanElement | null>(null);
  const size = useCardSize();
  // C7e: the cards move by dragging their heads, Alt+ArrowLeft/Right or their menus; what moved is said here.
  const [said, setSaid] = useState('');
  const [grid, setGrid] = useState<HTMLDivElement | null>(null);
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const cardKeys = useMemo(() => instruments.map((i) => i.key), [instruments]);
  // BL568: the cards in rows of equal length, the widest no wider than lets the first row be seen whole (Fit), or
  // the tool's zoom of that width.
  const compact = size === 'compact';
  const prefs = useCardPrefsVersion();
  const connectedEver = useConnectedEver(instruments);
  const looks = useMemo(() => JSON.stringify([settings.tool, settings.levels]), [settings.tool, settings.levels]);
  const cols = useFit({
    scroller,
    grid,
    count: instruments.length,
    least: compact ? COMPACT_MIN : CARD_MIN,
    fixedCols: null,
    lo: compact ? COMPACT_LO : CARD_LO,
    most: compact ? COMPACT_MOST : CARD_MOST,
    gap: CARD_GAP,
    zoom: settings.zoom,
    on: !deck,
    order: cardKeys.join(),
    key: `${instruments.length}|${size}|${prefs}|${connectedEver}|${looks}`,
  });
  const words = useMemo(() => orderWords(t), [t]);
  const reorder = useReorder(deck ? null : grid, {
    keys: cardKeys,
    axis: 'x',
    onMove: (key, to) => update((s) => setOrder(s, 'cardOrder', moveKey(s.cardOrder, cardKeys, key, to))),
    name: (key) => {
      const i = instruments.find((x) => x.key === key);
      return i !== undefined ? instName(i) : key;
    },
    say: setSaid,
    words,
  });
  const onOrder = reorder.step;
  // C7a: the trend core keeps every instrument's last minute from here on, whether or not a card shows it.
  useEffect(() => {
    trendCore(bus);
  }, [bus]);
  // C7c: each instrument's rings hold its trend's length (its own, else the tool's), changed at once when chosen.
  // BL567: the longer of its two trends' (under the display and on the turned side); each draws its own window.
  useEffect(() => {
    trendCore(bus).setSpans((key) => trendKeepMinutes(settings, key) * 60_000);
  }, [bus, settings]);
  // C7c: the browser harness fills an hour of a simulated instrument's trend through the core (check-c7.mjs, cx12);
  // only on the simulated bench (`#sim…`), never with a real instrument on the page.
  useEffect(() => {
    if (!simulated || !window.location.hash.startsWith('#sim')) return undefined;
    const w = window as unknown as { __benchTrend?: unknown };
    w.__benchTrend = trendCore(bus);
    return () => {
      delete w.__benchTrend;
    };
  }, [bus, simulated]);
  // The inspector is fixed to the window (see BenchCard.module.css): the stage says where its own edges are.
  const stage = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = stage.current;
    if (el === null || typeof ResizeObserver === 'undefined') return undefined;
    const place = (): void => {
      const r = el.getBoundingClientRect();
      el.style.setProperty('--bn-stage-top', `${Math.round(r.top)}px`);
      el.style.setProperty('--bn-stage-bottom', `${Math.max(0, Math.round(window.innerHeight - r.bottom))}px`);
      // The room the card area keeps for its scroll bar on each side (none where scroll bars lie over the page).
      const area = el.firstElementChild instanceof HTMLElement ? el.firstElementChild : null;
      if (area !== null && area.offsetWidth > 0) el.style.setProperty('--bn-gutter', `${Math.max(0, Math.min(16, (area.offsetWidth - area.clientWidth) / 2))}px`);
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(el);
    window.addEventListener('resize', place);
    return () => {
      watch.disconnect();
      window.removeEventListener('resize', place);
    };
  }, [deck, instruments.length === 0]);
  const inspected = instruments.find((i) => showsBack(settings, i.key));
  // One inspector at a time: opening an instrument's closes the one that was open.
  const onInspect = useCallback((key: string, open: boolean): void => {
    update((s) => setBacks({ ...s, backs: [] }, open ? [key] : [], true));
  }, [update]);
  const ports = snap !== null ? snap.ports.filter((p) => PORT_SHOWN.has(p.status) && (p.key === null || p.status !== 'frozen')) : [];
  const busy = snap !== null ? snap.busy : NO_BUSY;
  const sim = (
    <Confirm
      label={t(simulated ? 'bench.connect.simOff' : 'bench.connect.sim')}
      className={simulated ? styles.btn : noSerial ? styles.btnPrimary : styles.btnQuiet}
      disabled={!ready}
      testId="bench-sim"
      act="sim"
      guard={simulated ? guard : never}
      question={(time) => t('bench.guard.ends', { time })}
      yes={t('bench.guard.yes')}
      no={t('bench.guard.no')}
      onYes={() => client !== null && snap !== null && run(() => client.simulate(!snap.simulated))}
    />
  );

  return (
    <>
      <div className={frame.toolbar} role="group" aria-label={t('bench.connect.title')} data-testid="bench-connect">
        <button type="button" className={noSerial ? styles.btn : styles.btnPrimary} disabled={!ready || serial !== true} onClick={onAdd} title={t('bench.connect.addHelp')}>
          <Icon name="plus" size={14} />
          {t('bench.connect.add')}
        </button>
        <button type="button" className={styles.btn} disabled={!ready || serial !== true} onClick={() => client !== null && run(() => client.connect())}>
          {t('bench.connect.all')}
        </button>
        <Confirm
          label={t('bench.connect.disconnectAll')}
          className={styles.btnQuiet}
          disabled={!ready || !anyLinked}
          act="disconnect-all"
          guard={guard}
          question={(time) => t('bench.guard.ends', { time })}
          yes={t('bench.guard.yes')}
          no={t('bench.guard.no')}
          onYes={() => client !== null && run(() => client.disconnect())}
        />
        {simulated ? (
          <Popover kind="tag" tone="sim" label={t('bench.sim.badge')} aria={`${t('bench.sim.badge')}: ${t('bench.connect.simOff')}`} act="sim-note" keep width={340}>
            <p className={frame.popText}>{t('bench.connect.simNote')}</p>
            <div className={frame.popRow}>{sim}</div>
          </Popover>
        ) : sim}
        {loadConnected !== null && (
          <span className={frame.viewNote} data-testid="bench-col-done" data-why={loadConnected}>
            {t(loadConnected === 'reload' ? 'bench.rec.done' : 'bench.col.done')}{' '}
            <button type="button" className={styles.linkBtn} data-act="col-change" onClick={onLoadSetting}>{t('bench.col.change')}</button>
          </span>
        )}
        <span className={frame.toolbarEnd}>
          <span ref={setSlot} className={frame.toolbarSlot} />
          {!deck && <LookSwitch settings={settings} update={update} t={t} />}
          {!deck && <SizeSwitch t={t} />}
          {!deck && <ZoomControl settings={settings} update={update} t={t} bar />}
          <ViewSwitch view={settings.view} onChange={(v) => update((s) => setPageView(s, v))} t={t} />
        </span>
      </div>

      {ports.length > 0 && client !== null && (
        <ul className={card.ports} aria-label={t('bench.connect.ports')}>
          {ports.map((p) => (
            <li key={p.id} data-status={p.status} data-port={p.id}>
              <span><b>{p.label}</b>: {t(`bench.port.${p.status}`)}</span>
              {p.message !== '' && p.status !== 'streaming' && <span className={styles.dim}>({p.message})</span>}
              {p.status === 'streaming' && p.usb !== HMC8012_USB && <span className={styles.dim} data-said="not-meter">{t('bench.stream.notMeter')}</span>}
              {p.status === 'streaming' && p.usb === HMC8012_USB && realRefusal('stream-stop', p.simulated) !== null && (
                <>
                  <button type="button" className={styles.btnSmall} data-act="stream-stop" disabled>{t('bench.stream.stop')}</button>
                  <span className={styles.dim} data-said="untried">{t('bench.untried')}</span>
                </>
              )}
              {p.status === 'streaming' && p.usb === HMC8012_USB && realRefusal('stream-stop', p.simulated) === null && (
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
              )}
            </li>
          ))}
        </ul>
      )}

      <div className={card.stage} ref={stage} data-inspecting={inspected !== undefined ? '' : undefined} data-view={settings.view}>
        {client !== null && ready && deck && (
          <BenchDeck
            instruments={fronts}
            busy={busy}
            guard={guard}
            bus={bus}
            client={client}
            run={run}
            settings={settings}
            update={update}
            onAdd={serial === true ? onAdd : null}
            onSim={!simulated ? () => run(() => client.simulate(true)) : null}
            slot={slot}
            onInspect={onInspect}
            onSkip={onSkip}
            say={setSaid}
          />
        )}

        {client !== null && !deck && instruments.length > 0 && (
          <div className={card.cards} ref={setScroller}>
            <div className={card.grid} ref={setGrid} style={{ '--cols': cols } as React.CSSProperties} data-count={instruments.length} data-size={size !== 'standard' ? size : undefined} data-testid="bench-card-grid">
              {instruments.map((inst, i) => <InstrumentPanel key={inst.key} inst={inst} busy={busy} guard={guard} bus={bus} client={client} run={run} settings={settings} update={update} onInspect={onInspect} place={i} count={instruments.length} onOrder={onOrder} />)}
            </div>
          </div>
        )}

        {ready && !deck && instruments.length === 0 && (
          <div className={card.empty}>
            <div className={card.emptyBox}>
              <div className={card.emptyArt} aria-hidden="true">
                <span><i /><b /></span>
                <span><i /><b /></span>
              </div>
              <h2 className={card.emptyTitle}>{t('bench.empty.title')}</h2>
              <p className={card.emptyText}>{t('bench.connect.empty')}</p>
              <div className={styles.actions}>
                <button type="button" className={noSerial ? styles.btn : styles.btnPrimary} disabled={serial !== true} onClick={onAdd}><Icon name="plus" size={14} />{t('bench.connect.add')}</button>
                <button type="button" className={noSerial ? styles.btnPrimary : styles.btn} data-act="empty-sim" onClick={() => client !== null && run(() => client.simulate(true))}>{t('bench.connect.sim')}</button>
              </div>
              <div className={card.emptyNote}><NoteText short /></div>
            </div>
          </div>
        )}
        <p className={styles.srOnly} aria-live="polite" data-testid="bench-order-said">{said}</p>
      </div>
    </>
  );
}
