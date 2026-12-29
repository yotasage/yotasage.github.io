import React, { memo, useEffect, useId, useLayoutEffect, useMemo, useRef } from 'react';
import { FixedFormat, fmtQuantity, meterUnit, ReadingFormat, type Units } from '../../lib/bench/view/format';
import { sensorLine } from '../../lib/bench/view/sensorView';
import { type BenchSettings, chainOf, inherited, instrumentScope, isSet, resolve, setView, showsBack, togglePin, TOOL } from '../../lib/bench/view/settings';
import type { BenchClient } from '../../lib/bench/worker/client';
import type { BusyView, InstrumentView } from '../../lib/bench/worker/protocol';
import { disconnectBeside, linkButton } from '../../lib/bench/view/linkSlot';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';
import card from '../../styles/BenchCard.module.css';
import frame from '../../styles/BenchFrame.module.css';
import tr from '../../styles/BenchTrend.module.css';
import ActionSlot, { type SlotGhost } from './ActionSlot';
import Busy from './Busy';
import { useCardFlag, useCardSize } from './cardPrefs';
import CompactFront from './CompactFront';
import Confirm from './Confirm';
import Icon from './frame/icons';
import { paintValues } from './frontPaint';
import Inspector from './Inspector';
import { NextTry, useConnect } from './LinkRetry';
import { CardMore, type CardPlace, RemoveButton } from './Remove';
import { ageOf, type Item, type ItemCtx, itemText, pinnedItems, troubleCount } from './items';
import { fmtCount, type LiveBus, LiveWriter } from './live';
import { StartButton } from './LogPlan';
import { secondsText } from '../../lib/bench/view/planMode';
import { instName } from './Nickname';
import ScreenFront, { readingEm } from './ScreenFront';
import { TrendView, trendCore } from './trend';
import { TrendLengthMenu } from './TrendLength';
import TrendPanel from './TrendPanel';
import { warnLabel } from './Warnings';

interface Props {
  inst: InstrumentView;
  busy: readonly BusyView[];
  /** The time a long run has logged for, else null: what would end this instrument's log then asks first. */
  guard: () => string | null;
  bus: LiveBus;
  client: BenchClient;
  run: (action: () => Promise<unknown>) => void;
  settings: BenchSettings;
  update: (change: (s: BenchSettings) => BenchSettings) => void;
  /** Opens this instrument's inspector (and closes the one that was open), or closes it. */
  onInspect: (key: string, open: boolean) => void;
  /** C7e: its place among the cards (0-based) and their count, and the view's move (one place either way). */
  place: number;
  count: number;
  onOrder: (key: string, delta: number) => void;
}

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** The front of a card, by the card's look (the view setting `look`): `StandardFront` below, or `ScreenFront`
 * for the Screen look. The file line and the pins under a face are the card's own (`FrontFoot`).
 * Whatever a face renders as `data-live` elements named in `paint` is kept up to date. */
export interface FrontFaceProps {
  inst: InstrumentView;
  units: Units;
  /** The meter's reading format (unit and width); null for a supply. */
  reading: ReadingFormat | null;
  pins: readonly Item[];
  ctx: ItemCtx;
  onUnpin: (id: string) => void;
}

function StandardFront({ inst, units, reading, ctx }: FrontFaceProps) {
  const t = ctx.t;
  const held = inst.meter !== null && inst.meter.held && ctx.read;
  const meter = inst.meter;
  const supply = inst.supply;
  const ageLine = (
    <p className={card.stdAge}>
      <span className={styles.srOnly}>{t('bench.log.last')}</span> <b data-live="age" />
    </p>
  );
  const funcKey = meter !== null ? `bench.func.${meter.func.toUpperCase()}` : '';
  const funcName = meter !== null ? t(funcKey) : '';
  const unit = meterUnit(meter);
  return (
    <div className={card.std} data-std={meter !== null ? 'meter' : 'supply'}>
      {meter !== null && reading !== null && (
        <>
          {ageLine}
          <p className={card.stdReading} style={{ '--rc': readingEm(reading, meter.range !== null && meter.func !== 'FREQ') } as React.CSSProperties}>
            {held && <b className={styles.heldTag} data-testid="bench-held">{t('bench.hold.mark')}</b>}
            <span data-live="value" className={card.value} style={{ minWidth: `${reading.width}ch` }} />
            <span className={card.unit} data-live="unit" />
          </p>
          {meter.sensor !== null && meter.sensor !== undefined && <p className={card.stdSensor} data-sensor="">{sensorLine(meter, t, units)}</p>}
          <dl className={card.strip} data-kind="settings" data-norange={meter.func === 'SENS' ? '' : undefined}>
            <div><dt>{t('bench.panel.function')}</dt><dd>{funcName === funcKey ? meter.func : funcName}</dd></div>
            {meter.func !== 'SENS' && <div><dt>{t('bench.panel.range')}</dt><dd>{meter.range !== null ? fmtQuantity(meter.range, unit, units) : '–'}</dd></div>}
            <div><dt>{t('bench.panel.rate')}</dt><dd>{meter.rate}</dd></div>
            <div><dt>{t('bench.panel.null')}</dt><dd>{meter.nullOn === null ? '–' : t(meter.nullOn ? 'bench.panel.on' : 'bench.panel.off')}</dd></div>
          </dl>
        </>
      )}
      {supply !== null && (
        <>
          {ageLine}
          <div className={card.channels}>
            {supply.channels.map((ch, n) => {
              const on = ch.armed && supply.master;
              return (
                <div key={n} className={card.channel} data-on={on ? '' : undefined} data-ch={n + 1}>
                  <p className={card.channelName}>
                    {t('bench.supply.channel', { n: n + 1 })}
                    {on && ch.mode !== 'off' && ch.mode !== '?' && <b className={card.mode}>{ch.mode}</b>}
                    {(ch.ovp || ch.opp || ch.fuse) && (
                      <span className={card.stdTrip}>
                        {[ch.ovp && t('bench.supply.ovp'), ch.opp && t('bench.supply.opp'), ch.fuse && t('bench.supply.fuse')].filter(Boolean).join(', ')}
                      </span>
                    )}
                  </p>
                  <p className={card.pair}>
                    <span className={card.value} data-live={n === 0 ? 'u1' : 'u2'} />
                    <span className={card.value2} data-live={n === 0 ? 'i1' : 'i2'} />
                  </p>
                  <p className={card.chSet}>{t('bench.look.set')} <b>{itemText(n === 0 ? 'set1' : 'set2', ctx)}</b></p>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

/**
 * The status in words, the same on a card and on a front: the status word once; for a link that ended, the reason in
 * the site's words (X2's `reason`; the browser's own text is only in the details, item `raw`); while a meter is
 * held at its panel, "Held on the instrument" and that no rows are written meanwhile.
 */
export function StatusWords({ inst, held, t, className, withReason = true }: { inst: InstrumentView; held: boolean; t: FrontFaceProps['ctx']['t']; className: string; withReason?: boolean }) {
  if (held) {
    return (
      <span data-held="">
        {t('bench.hold.status')}
        <span className={className}> {t('bench.hold.rows')}</span>
      </span>
    );
  }
  return (
    <span>
      {t(`bench.status.${inst.status}`)}
      {inst.reason !== null && inst.reason !== undefined ? (withReason &&
        <span className={className} data-reason={inst.reason}> {t(`bench.reason.${inst.reason}`)}</span>
      ) : inst.message !== '' ? (
        <span className={className}> ({inst.message})</span>
      ) : null}
    </span>
  );
}

/** Under every look's display: the pinned items. */
function Pins({ pins, ctx, onUnpin }: Pick<FrontFaceProps, 'pins' | 'ctx' | 'onUnpin'>) {
  const t = ctx.t;
  if (pins.length === 0) return null;
  return (
    <ul className={styles.pins} aria-label={t('bench.view.pinned')} data-testid="bench-pins">
      {pins.map((item) => {
        const name = item.label(ctx);
        return (
          <li key={item.id} data-pin={item.id} title={item.help !== undefined ? t(item.help) : undefined}>
            <span>{name}</span>
            {item.live ? <b data-live={`p:${item.id}`} /> : <b>{item.text(ctx)}</b>}
            <button type="button" className={styles.unpin} aria-label={t('bench.view.unpin', { name })} title={t('bench.view.unpin', { name })} onClick={() => onUnpin(item.id)}>
              <span aria-hidden="true">×</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * One instrument (D7) as a card. One skeleton for every look and every instrument, so a row of cards has one height:
 * the head (the state's mark, who it is, new warnings, Details), the display (by the card's look: `ScreenFront`, or
 * `StandardFront`, the tool's own readout), one status line (whether it logs; the link's words when they matter; the
 * file with its rows), the pinned items, and the actions: one main (Start or Stop logging, Connect, Resume), Pause
 * beside it, Disconnect at the row's end. Its details are the inspector (Inspector.tsx), part of the card in the
 * page's structure and drawn at the right of the view. Rendered again only when a snapshot or a setting arrives; the
 * numbers that move are written through `LiveWriter` into the empty `data-live` elements.
 */
function InstrumentPanel({ inst, busy, guard, bus, client, run, settings, update, onInspect, place, count, onOrder }: Props) {
  const { t } = useI18n();
  const root = useRef<HTMLDivElement | null>(null);
  const flip = useRef<HTMLButtonElement | null>(null);
  const writer = useRef<LiveWriter | null>(null);
  if (writer.current === null) writer.current = new LiveWriter();
  const paint = useRef<() => void>(() => {});
  const backId = useId();

  const meter = inst.meter;
  const supply = inst.supply;
  const key = inst.key;
  const read = inst.status === 'connected' || inst.status === 'starting';
  // C7f (BL547): Connect on a lost or not-answering card too, one press at a time.
  const connect = useConnect(client, run, inst, busy);

  const chain = useMemo(() => chainOf(inst.model, key), [inst.model, key]);
  const scope = instrumentScope(key);
  const units = resolve(settings, 'units', chain).value;
  const pinIds = resolve(settings, 'pins', chain);
  const look = resolve(settings, 'look', chain).value;
  const back = showsBack(settings, key);
  const pins = useMemo(() => pinnedItems(pinIds.value, inst), [pinIds.value, inst]);
  const unit = meterUnit(meter);
  // A frequency's range is that of its voltage input, not of the number shown.
  const range = meter !== null && meter.func !== 'FREQ' ? meter.range : null;
  const reading = useMemo(() => (meter !== null ? new ReadingFormat(unit, range, units) : null), [meter !== null, unit, range, units]);
  const fixed = useMemo(() => [new FixedFormat('V', 3, units), new FixedFormat('A', 4, units), new FixedFormat('V', 3, units), new FixedFormat('A', 4, units)], [units]);
  // A channel's power, V·I of the same answer, for the looks that show it (the instrument's own display does).
  const power = useMemo(() => [new FixedFormat('W', 4, units), new FixedFormat('W', 4, units), new FixedFormat('W', 4, units)], [units]);
  const watts = look !== 'standard';
  const ctx = useRef<ItemCtx>({ inst, l: undefined, clock: bus.clock, t, units, read });
  const c = ctx.current;
  c.inst = inst;
  c.t = t;
  c.units = units;
  c.read = read;
  c.l = bus.live.get(key);
  const stale = useRef({ stale: false });
  const rowsText = useRef<{ n: number; t: unknown; text: string }>({ n: -2, t: null, text: '' });
  const article = useRef<HTMLElement | null>(null);
  // C7a, C7b, the cards' trends (the experiments' option Sizes, the cards' one design since BL567): a Standard card
  // has a strip under the display that folds away and a second side of the display it turns to (the owner wanted
  // both, 2026-12-16); Compact has a small line instead, and Detailed its strip always open with its figures. Each
  // panel is drawn by a TrendView of its own from the page's trend core, on the live path below.
  const size = useCardSize();
  const [foldOpen, setFold] = useCardFlag('fold', key);
  const [turned, setTurn] = useCardFlag('flip', key);
  const trendKind = meter !== null ? 'meter' : supply !== null ? 'supply' : null;
  const trends = trendKind !== null;
  const canFlip = trends && size !== 'compact';
  const stripShown = trends && (size !== 'standard' || foldOpen);
  const stripView = useRef<TrendView | null>(null);
  const sideView = useRef<TrendView | null>(null);
  if (stripShown && stripView.current === null) stripView.current = new TrendView(trendCore(bus), key);
  if (canFlip && sideView.current === null) sideView.current = new TrendView(trendCore(bus), key);
  // Its own format: the labels' prefixes do not move the display's.
  const trendReading = useMemo(() => (meter !== null ? new ReadingFormat(unit, range, units) : null), [meter !== null, unit, range, units]);
  const trendId = useId();
  // C7c: how much a trend shows (its own length, else its model's or the tool's), and the label's menu to change it.
  // BL567: the trend under the display (the strip, Detailed's panel and figures, Compact's line) and the one on the
  // turned side have a length each, and each label's menu sets its own; the core keeps the longer of the two.
  const minutes = resolve(settings, 'trend', chain).value;
  const backMinutes = resolve(settings, 'trendBack', chain).value;
  const lenMenu = (name: 'trend' | 'trendBack', m: number): React.ReactNode => {
    const above = inherited(settings, name, chain, scope);
    return (
      <TrendLengthMenu
        minutes={m}
        value={isSet(settings, name, scope) ? m : undefined}
        above={{ level: above.from === TOOL ? t('bench.view.level.tool') : above.from.slice(2), minutes: above.value }}
        onChange={(v) => update((s) => setView(s, scope, name, v))}
        heading={t(name === 'trend' ? 'bench.trend.lenUnder' : 'bench.trend.lenBack')}
        which={name === 'trend' ? 'under' : 'back'}
        t={t}
      />
    );
  };
  const lengthMenu = trends && size !== 'compact' ? lenMenu('trend', minutes) : null;
  const backMenu = trends && size !== 'compact' ? lenMenu('trendBack', backMinutes) : null;

  paint.current = () => {
    const w = writer.current as LiveWriter;
    const l = bus.live.get(key);
    c.l = l;
    const trouble = troubleCount(inst);
    if (trouble > 0) w.set('trouble', fmtCount(trouble));
    paintValues(w, l, reading, supply, fixed, watts ? power : null, t);
    w.set('age', ageOf(c, stale.current));
    for (const tv of [stripView.current, sideView.current]) {
      if (tv === null) continue;
      tv.stale = stale.current.stale || !read;
      tv.request();
    }
    const a = article.current;
    if (a !== null && a.hasAttribute('data-stale') !== stale.current.stale) a.toggleAttribute('data-stale', stale.current.stale);
    if (inst.file !== null) {
      // The words only when the count (or the language) changed: this runs at the live rate.
      const n = l === undefined ? -1 : l.fileRows;
      const r = rowsText.current;
      if (r.n !== n || r.t !== t) {
        r.n = n;
        r.t = t;
        r.text = t('bench.view.rows', { n: n < 0 ? '–' : fmtCount(n) });
      }
      w.set('frows', r.text);
    }
    for (let i = 0; i < pins.length; i++) if (pins[i].live) w.set(`p:${pins[i].id}`, pins[i].text(c));
  };

  useIsoLayoutEffect(() => {
    (writer.current as LiveWriter).collect(root.current);
    const r = root.current;
    const sv = stripView.current;
    if (sv !== null) {
      sv.configure(trendKind ?? 'meter', trendReading, units, t, stripShown, look, minutes * 60_000);
      sv.attach(stripShown && r !== null ? r.querySelector<HTMLElement>('[data-trend-panel]:not([data-side])') : null);
    }
    const bv = sideView.current;
    if (bv !== null) {
      bv.configure(trendKind ?? 'meter', trendReading, units, t, canFlip && turned, look, backMinutes * 60_000);
      bv.attach(canFlip && r !== null ? r.querySelector<HTMLElement>('[data-trend-panel][data-side]') : null);
    }
    paint.current();
  });
  useEffect(() => () => {
    if (stripView.current !== null) stripView.current.attach(null);
    if (sideView.current !== null) sideView.current.attach(null);
  }, []);
  useEffect(() => bus.listen(() => paint.current()), [bus]);
  // The card whose inspector opens stays in sight (the cards beside it may have gone to a second row).
  useEffect(() => {
    if (back && article.current !== null) article.current.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [back]);

  // M6b: an open inspector draws its meter's file waits in "Files on the meter" itself.
  const mine = busy.filter((b) => b.key === key && !(back && (b.what === 'stick' || b.what === 'stick-list')));
  const files = inst.files === true; // BL537: Pause reading and Disconnect wait until its files are read
  const errors = meter !== null ? meter.errors : supply !== null ? supply.errors : [];
  const canLog = !inst.logging && inst.loggable;
  // HOLD at a meter's panel (F6): no rows are kept while it lasts, so a logging pill says paused.
  const held = meter !== null && meter.held && read;
  const pill = !inst.logging ? 'off' : !read || held || (supply !== null && !supply.anyLive) ? 'hold' : 'on';
  const pillText = !inst.logging ? 'bench.log.off' : !read || held ? 'bench.log.onPaused' : supply !== null && !supply.anyLive ? 'bench.log.onIdle' : 'bench.log.on';
  // L2: while it logs one reading every x s, its value comes as often (the driver is paced): said on the card.
  const lp = inst.logging ? inst.logPlan : null;
  const paced = lp !== null && lp.rate.kind === 'interval' ? t('bench.plan.paced', { s: secondsText(lp.rate.intervalS, t('bench.plan.decimal')) }) : null;
  const unseen = troubleCount(inst);
  const guardMine = (): string | null => (inst.logging ? guard() : null);
  const turn = (toBack: boolean): void => onInspect(key, toBack);
  const pinToggle = (id: string): void => update((s) => setView(s, scope, 'pins', togglePin(resolve(s, 'pins', chain).value, id)));
  // The link, for the mark's shape: fine, paused by the visitor, in need of a look, stuck, or not there.
  const link = read ? (held ? 'paused' : 'ok') : inst.status === 'paused' ? 'paused' : inst.status === 'frozen' ? 'bad' : inst.status === 'lost' || inst.status === 'notAnswering' ? 'attention' : 'none';
  const attention = !read || held;
  const tone = inst.status === 'frozen' ? 'bad' : link === 'attention' || link === 'paused' || pill === 'hold' ? 'warn' : inst.status === 'absent' || inst.status === 'disconnected' ? 'away' : pill === 'on' ? 'go' : undefined;
  // A supply with every output off writes nothing: said where the file would be named, in a few words.
  const idle = supply !== null && !supply.anyLive && read;
  const face = { inst, units, reading, pins, ctx: c, onUnpin: pinToggle };

  const compact = size === 'compact';
  const channels = supply !== null ? supply.channels.length : 1;
  // The actions: one row on the card, or in its ⋯ menu on a Compact card (C7b).
  const mainActs = (
    <>
          {inst.logging ? (
            <Confirm
              label={t('bench.log.stop')}
              className={styles.btn}
              act="stop"
              guard={guardMine}
              question={(time) => t('bench.guard.stopOne', { time })}
              yes={t('bench.guard.yesStop')}
              no={t('bench.guard.no')}
              onYes={() => run(() => client.stopLog([key]))}
            >
              <span className={styles.stopMark} aria-hidden="true" />
            </Confirm>
          ) : inst.status === 'paused' ? null : inst.status === 'disconnected' || inst.status === 'absent' ? null : (
            <StartButton inst={inst} settings={settings} client={client} run={run} className={styles.btnGo} disabled={!canLog} label={t('bench.log.start')} />
          )}
          {inst.status === 'paused' && !inst.logging && (
            <StartButton inst={inst} settings={settings} client={client} run={run} className={styles.btn} disabled={!canLog} label={t('bench.log.start')} />
          )}
    </>
  );
  // BL550 (C7e): Pause reading and Resume reading take turns in one place, and Connect and Disconnect in another, at
  // the row's right end (Remove, of a card that is not connected, stands left of them), so the pointer need not move.
  // C7f (BL547): a lost or not-answering card has Connect in the link's place (it tries its port at once) and
  // Disconnect in Pause reading's (its slot holds Disconnect's words too, so it is as wide either way): the row keeps
  // its boxes when the link ends or comes back, and a press of Connect leaves Disconnect under the pointer.
  const readGhosts: SlotGhost[] = [
    { className: styles.btnQuiet, label: t('bench.panel.give'), icon: 'pause', fold: true },
    { className: styles.btnPrimary, label: t('bench.panel.take'), icon: 'play', iconSize: 12, fold: true },
    { className: styles.btnQuiet, label: t('bench.panel.disconnect'), icon: 'unlink', fold: true },
  ];
  const linkGhosts: SlotGhost[] = [
    { className: styles.btnQuiet, label: t('bench.panel.disconnect'), icon: 'unlink', fold: true },
    { className: styles.btnPrimary, label: t('bench.panel.connect'), icon: 'link', fold: true },
  ];
  const beside = disconnectBeside(inst.status);
  const canRead = inst.status === 'connected' || inst.status === 'paused' || beside;
  const canLink = linkButton(inst.status) !== null;
  const disconnect = (
    <Confirm
      label={t('bench.panel.disconnect')}
      className={styles.btnQuiet}
      act="disconnect"
      fold
      disabled={files}
      title={files ? t('bench.stick.heldShort') : t('bench.panel.disconnect')}
      guard={guardMine}
      question={(time) => t('bench.guard.ends', { time })}
      yes={t('bench.guard.yes')}
      no={t('bench.guard.no')}
      onYes={() => run(() => client.disconnect(key))}
    >
      <Icon name="unlink" size={14} />
    </Confirm>
  );
  const readSlot = (
    <ActionSlot slot="read" ghosts={readGhosts}>
      {beside ? disconnect : inst.status === 'connected' ? (
        <button type="button" className={styles.btnQuiet} data-act="give" data-fold="" disabled={files} aria-label={t('bench.panel.give')} title={files ? t('bench.stick.heldShort') : `${t('bench.panel.give')}: ${t('bench.panel.giveHelp')}`} onClick={() => run(() => client.panel(key, true))}>
          <Icon name="pause" size={14} /><span data-lbl="">{t('bench.panel.give')}</span>
        </button>
      ) : (
        <button type="button" className={styles.btnPrimary} data-act="take" data-fold="" aria-label={t('bench.panel.take')} title={t('bench.panel.take')} onClick={() => run(() => client.panel(key, false))}>
          <Icon name="play" size={12} /><span data-lbl="">{t('bench.panel.take')}</span>
        </button>
      )}
    </ActionSlot>
  );
  const linkSlot = (
    <ActionSlot slot="link" ghosts={linkGhosts}>
      {linkButton(inst.status) === 'disconnect' ? disconnect : (
        <button type="button" className={styles.btnPrimary} data-act="connect" data-fold="" disabled={connect.waits} aria-busy={connect.waits || undefined} aria-label={t('bench.panel.connect')} title={beside ? t('bench.link.connectHelp') : t('bench.panel.connect')} onClick={connect.press}>
          <Icon name="link" size={14} /><span data-lbl="">{t('bench.panel.connect')}</span>
        </button>
      )}
    </ActionSlot>
  );
  const endActs = (
    <>
      {(inst.status === 'absent' || inst.status === 'disconnected') && <RemoveButton inst={inst} className={styles.btnQuiet} fold />}
      {canRead && readSlot}
      {canLink && linkSlot}
    </>
  );
  // A Compact card's ⋯ menu stays open on a press, so there every row keeps its place too (BL550): what cannot be done
  // now is shown dimmed rather than left out, Start's size an hour stands in Start's own row, and Remove… is the
  // menu's own, at its foot. Lost or not answering, its second row is Disconnect and its third Connect (C7f).
  const menuActs = (
    <>
      <span className={tr.menuStart}>
        {!inst.logging && (inst.status === 'disconnected' || inst.status === 'absent') ? (
          <button type="button" className={styles.btn} disabled>{t('bench.log.start')}</button>
        ) : mainActs}
      </span>
      {canRead ? readSlot : (
        <button type="button" className={styles.btnQuiet} disabled><Icon name="pause" size={14} /><span data-lbl="">{t('bench.panel.give')}</span></button>
      )}
      {canLink && linkSlot}
    </>
  );
  const order: CardPlace = { place, count, onOrder };

  return (
    <article
      className={card.card}
      data-status={inst.status}
      data-logging={inst.logging ? '' : undefined}
      data-face={back ? 'back' : 'front'}
      data-held={held ? '' : undefined}
      data-units={units}
      data-look={look}
      data-size={size !== 'standard' ? size : undefined}
      data-tone={tone}
      data-named={inst.nickname !== '' ? '' : undefined}
      data-trouble={unseen > 0 ? '' : undefined}
      ref={article}
      aria-label={instName(inst)}
      data-testid="bench-panel"
      data-order-key={key}
    >
      <div className={card.body} ref={root} data-face="front">
        <header className={card.head} data-drag-handle="">
          <span className={card.mark} data-state={pill} data-link={link}><span className={styles.srOnly}>{t(pillText)}</span></span>
          <span className={card.name}>
            {inst.nickname !== '' && <span className={card.nick} data-testid="bench-nick" title={inst.nickname}>{inst.nickname}</span>}
            <h3 className={card.model}>{inst.model}</h3>
            <span className={card.serial} title={`${t('bench.panel.serial')} ${inst.serial}`}><span className={styles.srOnly}>{t('bench.panel.serial')} </span><b>{inst.serial}</b></span>
            {inst.simulated && <span className={frame.tag} data-sim="" title={t('bench.sim.badge')}>{t('bench.sim.short')}<span className={styles.srOnly}> {t('bench.sim.badge')}</span></span>}
          </span>
          <span className={card.headEnd}>
            <button type="button" className={`${styles.trouble} ${card.trouble}`} data-act="trouble" title={warnLabel(unseen, t)} onClick={() => { turn(true); if (flip.current !== null) flip.current.focus(); }}>
              <span className={styles.troubleMark} aria-hidden="true" />
              <span data-live="trouble" />
              <span className={styles.srOnly}> {t(unseen === 1 ? 'bench.view.troubleOne' : 'bench.view.trouble')}</span>
            </button>
            {canFlip && (
              <button type="button" className={`${styles.flip} ${card.flip} ${tr.turnBtn}`} data-act="trend-flip" aria-pressed={turned} aria-label={t(turned ? 'bench.trend.flipBack' : 'bench.trend.flip')} title={t(turned ? 'bench.trend.flipBack' : 'bench.trend.flip')} onClick={() => setTurn(!turned)}>
                <Icon name="trend" size={14} />
              </button>
            )}
            <button type="button" ref={flip} className={`${styles.flip} ${card.flip}`} data-act="flip" aria-expanded={back} aria-controls={backId} title={t('bench.insp.open')} onClick={() => turn(!back)}>
              <Icon name="panel" size={14} />
              <span data-lbl="">{t('bench.view.details')}</span>
            </button>
            <CardMore inst={inst} order={order} extra={compact ? <div className={tr.menuActs} data-testid="card-acts">{menuActs}</div> : undefined} />
          </span>
        </header>

        {compact ? (
          <div className={`${card.display} ${tr.compact}`} data-look={look}>
            <CompactFront inst={inst} reading={reading} held={held} t={t} />
            {stripShown && trendKind !== null && <TrendPanel kind={trendKind} channels={channels} variant="mini" look={look} minutes={minutes} t={t} />}
          </div>
        ) : canFlip && trendKind !== null ? (
          <div className={`${card.display} ${tr.turn}`} data-turn={turned ? 'back' : 'front'}>
            <div className={tr.turner}>
              <div inert={turned}>{look === 'standard' ? <StandardFront {...face} /> : <ScreenFront {...face} />}</div>
              <div className={tr.back} inert={!turned}>
                <TrendPanel kind={trendKind} channels={channels} variant="side" look={look} minutes={backMinutes} menu={backMenu} t={t} />
              </div>
            </div>
          </div>
        ) : (
          <div className={card.display}>
            {look === 'standard' ? <StandardFront {...face} /> : <ScreenFront {...face} />}
          </div>
        )}
        {trends && trendKind !== null && size === 'detailed' && (
          <div className={tr.detail}>
            <TrendPanel kind={trendKind} channels={channels} variant="detail" look={look} minutes={minutes} menu={lengthMenu} t={t} />
          </div>
        )}
        {trends && trendKind !== null && size === 'standard' && (
          <div className={tr.fold}>
            <div className={tr.foldRow}>
              <Icon name="trend" size={13} />
              {lengthMenu}
              <button type="button" className={tr.foldBtn} data-act="trend-fold" aria-expanded={foldOpen} aria-controls={foldOpen ? trendId : undefined} aria-label={t(foldOpen ? 'bench.trend.close' : 'bench.trend.open')} title={t(foldOpen ? 'bench.trend.close' : 'bench.trend.open')} onClick={() => setFold(!foldOpen)}>
                <Icon name="chevron" size={13} />
              </button>
            </div>
            {foldOpen && (
              <div id={trendId}>
                <TrendPanel kind={trendKind} channels={channels} variant="strip" look={look} minutes={minutes} t={t} />
              </div>
            )}
          </div>
        )}

        <div className={card.statusRow}>
          <span className={card.logWord} data-state={pill} aria-hidden="true" title={paced ?? undefined}>{t(pillText)}</span>
          {!compact && <p className={card.fileLine} data-testid="bench-file-line" title={inst.file !== null ? inst.file : idle ? t('bench.supply.noLive') : undefined}>
            {inst.file !== null ? (
              <>
                <span data-live="frows" /> · <span className={card.fileName}>{inst.file}</span>
              </>
            ) : idle ? t('bench.supply.noLiveShort') : t('bench.view.noFile')}
          </p>}
        </div>
        {mine.map((b) => <Busy key={b.id} busy={b} />)}
        {!compact && meter !== null && meter.logging === true && <p className={card.note} title={t('bench.panel.ownLog')}>{t('bench.panel.ownLog')}</p>}
        {!compact && paced !== null && <p className={card.note} data-said="paced">{paced}</p>}
        {!compact && <Pins pins={pins} ctx={c} onUnpin={pinToggle} />}
        {errors.length > 0 && (
          <div className={styles.errors}>
            <strong>{t('bench.panel.errors')}</strong>
            <ul>{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
          </div>
        )}

        {!compact && (
          <div className={card.actions}>
            {mainActs}
            <span className={card.actionsEnd}>{endActs}</span>
          </div>
        )}
        {/* BL550: the link's words, a box while they need a look, stand under the actions, so a Pause, Resume,
            Connect or Disconnect that brings them or takes them away leaves the button under the pointer in place. */}
        <p className={card.status} role="status" data-attention={attention ? '' : undefined}>
          <StatusWords inst={inst} held={held} t={t} className={card.statusMessage} />
        </p>
        <NextTry inst={inst} waits={connect.waits} t={t} className={card.nextTry} />
      </div>
      <Inspector inst={inst} busy={busy} bus={bus} client={client} settings={settings} update={update} id={backId} open={back} onClose={() => { turn(false); if (flip.current !== null) flip.current.focus(); }} />
    </article>
  );
}

export default memo(InstrumentPanel);
