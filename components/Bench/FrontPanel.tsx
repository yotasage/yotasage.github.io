import React, { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { isOutputAction, requestControl } from '../../lib/bench/view/control';
import { FixedFormat, fmtQuantity, ReadingFormat, unitOf } from '../../lib/bench/view/format';
import { arrowKind, type FrontKey, type FrontKind, frontOf, type FrontState, functionKey, keyAction, type KeyKind, SIDE_KEYS, SOFT_PAGES, type SoftMenu, softKeys } from '../../lib/bench/view/fronts';
import { type BenchSettings, chainOf, resolve } from '../../lib/bench/view/settings';
import { RunStats } from '../../lib/bench/view/stats';
import type { BenchClient } from '../../lib/bench/worker/client';
import type { BusyView, InstrumentView } from '../../lib/bench/worker/protocol';
import { useI18n } from '../../lib/ui/i18n';
import bench from '../../styles/Bench.module.css';
import styles from '../../styles/BenchDeck.module.css';
import Busy from './Busy';
import Confirm from './Confirm';
import { paintValues } from './frontPaint';
import { MeterTerminals, SupplyTerminals } from './FrontTerminals';
import { ageOf, type ItemCtx } from './items';
import { type LiveBus, LiveWriter } from './live';
import ScreenFront from './ScreenFront';

/** What a panel shows that is the page's own (never the instrument's): kept by the bench while a panel is not
 * drawn (single mode), gone with the visit. */
export interface PanelView {
  menu: SoftMenu;
  page: number;
  help: boolean;
  /** The channel a supply's soft keys refer to. */
  ch: 1 | 2;
}

/** The bench's memory of its panels: their view states, and the running statistics of the meters that show them
 * (a meter has an entry while its Stats are on). */
export interface DeckMemory {
  views: Map<string, PanelView>;
  stats: Map<string, RunStats>;
}

interface Props {
  inst: InstrumentView;
  busy: readonly BusyView[];
  guard: () => string | null;
  bus: LiveBus;
  client: BenchClient;
  run: (action: () => Promise<unknown>) => void;
  settings: BenchSettings;
  memory: DeckMemory;
}

interface Said {
  n: number;
  name: string;
  /** The chip: a key kind, or `output`. */
  chip: 'view' | 'control' | 'output' | 'local' | 'link';
  text: string;
}

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const LIVE_STATES = new Set(['starting', 'connected', 'paused', 'lost', 'notAnswering']);
const NEW_VIEW: PanelView = { menu: 'main', page: 0, help: false, ch: 1 };
const STAT_NAMES = ['min', 'max', 'mean', 'sd', 'pk', 'n'] as const;
const STAT_LABELS = ['Min', 'Max', 'Mean', 'StdDev', 'PktoPk', 'Count'];
const ARROWS: readonly (readonly [string, string])[] = [['up', 'M3 9.5 8 4l5 5.5z'], ['left', 'M9.5 3 4 8l5.5 5z'], ['right', 'M6.5 3 12 8l-5.5 5z'], ['down', 'M3 6.5 8 12l5-5.5z']];

const asShown = (word: string): string => (word === '' ? '' : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());

/**
 * One instrument as its whole front panel (step U4): the display at its place with the live Screen face and the
 * soft-key labels, the soft keys, the key block, the menu keys, the knob with its arrows, the power key and the
 * terminals, as the manuals' figures have them, in the site's own flat style. Every key is a button of one of
 * three kinds (lib/bench/view/fronts.ts): a view key changes this page only, a control key asks `requestControl`
 * and says in the strip under the front that the tool is read-only, a local key is drawn and cannot be pressed.
 * The numbers go round React as on the cards (`LiveWriter`); a press renders this one panel.
 */
function FrontPanel({ inst, busy, guard, bus, client, run, settings, memory }: Props) {
  const { t } = useI18n();
  const root = useRef<HTMLElement | null>(null);
  const writer = useRef<LiveWriter | null>(null);
  if (writer.current === null) writer.current = new LiveWriter();
  const paint = useRef<() => void>(() => {});
  const sayId = useId();

  const key = inst.key;
  const meter = inst.meter;
  const supply = inst.supply;
  const kind: FrontKind = inst.driver === 'hmc8042' || supply !== null ? 'supply' : 'meter';
  const spec = frontOf(kind);
  const live = LIVE_STATES.has(inst.status);
  const read = inst.status === 'connected' || inst.status === 'starting';
  const name = `${inst.model} ${inst.serial}`;

  const [view, setViewState] = useState<PanelView>(() => memory.views.get(key) ?? NEW_VIEW);
  const [statsOn, setStatsOn] = useState(() => memory.stats.has(key));
  const [said, setSaid] = useState<Said | null>(null);
  const setView = (change: Partial<PanelView>): void => {
    const next = { ...view, ...change };
    memory.views.set(key, next);
    setViewState(next);
  };

  const units = resolve(settings, 'units', useMemo(() => chainOf(inst.model, key), [inst.model, key])).value;
  const unit = meter !== null ? unitOf(meter.func) : '';
  const range = meter !== null && meter.func !== 'FREQ' ? meter.range : null;
  const reading = useMemo(() => (meter !== null ? new ReadingFormat(unit, range, units) : null), [meter !== null, unit, range, units]);
  // The statistics' own format: the reading's keeps the prefix its last value chose.
  const statFormat = useMemo(() => (meter !== null ? new ReadingFormat(unit, range, units) : null), [meter !== null, unit, range, units]);
  const fixed = useMemo(() => [new FixedFormat('V', 3, units), new FixedFormat('A', 4, units), new FixedFormat('V', 3, units), new FixedFormat('A', 4, units)], [units]);
  const power = useMemo(() => [new FixedFormat('W', 4, units), new FixedFormat('W', 4, units)], [units]);
  const ctx = useRef<ItemCtx>({ inst, l: undefined, t, units, read });
  const c = ctx.current;
  c.inst = inst;
  c.t = t;
  c.units = units;
  c.read = read;
  c.l = bus.live.get(key);
  const stale = useRef({ stale: false });
  const statCount = useRef(-1);

  paint.current = () => {
    const w = writer.current as LiveWriter;
    const l = bus.live.get(key);
    c.l = l;
    paintValues(w, l, reading, supply, fixed, power, t);
    w.set('age', ageOf(c, stale.current));
    w.flag('data-stale', stale.current.stale);
    const st = memory.stats.get(key);
    if (st !== undefined && statFormat !== null) {
      if (l !== undefined && read) st.add(l.t, l.value);
      if (st.count !== statCount.current) {
        statCount.current = st.count;
        const f = (v: number): string => (Number.isFinite(v) ? `${statFormat.format(v)} ${statFormat.unit}` : '–');
        w.set('s:min', f(st.count > 0 ? st.min : NaN));
        w.set('s:max', f(st.count > 0 ? st.max : NaN));
        w.set('s:mean', f(st.count > 0 ? st.mean : NaN));
        w.set('s:sd', f(st.sd));
        w.set('s:pk', f(st.peak));
        w.set('s:n', String(st.count));
      }
    }
  };

  useIsoLayoutEffect(() => {
    (writer.current as LiveWriter).collect(root.current);
    statCount.current = -1;
    paint.current();
  });
  useEffect(() => bus.listen(() => paint.current()), [bus]);

  const state: FrontState = {
    nullOn: meter !== null && meter.nullOn === true,
    armed: supply !== null ? [supply.channels[0].armed, supply.channels[1].armed] : [false, false],
    master: supply !== null && supply.master,
    channel: view.ch,
  };
  const menu: SoftMenu = kind === 'meter' ? view.menu : 'main';
  const soft = softKeys(kind, menu, view.page, read, statsOn);
  const litFunction = meter !== null ? functionKey(meter.func) : '';

  /** A key's light: '' off, else `on`, `armed` (amber) or `live` (green). Null: the key has no light. The lights
   * that tell the instrument's state are dark while it is not read: what they last said may no longer hold. */
  const litOf = (id: string): string | null => {
    if (id === 'help') return view.help ? 'on' : '';
    if (kind === 'meter' && id === 'meas') return menu === 'meas' ? 'on' : '';
    const lit = stateLight(id);
    return lit === null || read ? lit : '';
  };
  const stateLight = (id: string): string | null => {
    if (kind === 'meter') {
      if (id === 'null') return state.nullOn ? 'on' : '';
      if (id === 'hold' || id === 'trig') return null;
      return spec.block.some((b) => b.id === id) ? (id === litFunction ? 'on' : '') : null;
    }
    if (supply === null) return id === 'ch1' || id === 'ch2' || id === 'out1' || id === 'out2' || id === 'master' ? '' : null;
    switch (id) {
      case 'ch1': return supply.selected === 1 ? 'on' : '';
      case 'ch2': return supply.selected === 2 ? 'on' : '';
      case 'out1': return supply.channels[0].armed ? (supply.master ? 'live' : 'armed') : '';
      case 'out2': return supply.channels[1].armed ? (supply.master ? 'live' : 'armed') : '';
      case 'master': return supply.master ? 'live' : '';
    }
    return null;
  };

  const say = (who: string, chip: Said['chip'], text: string): void => setSaid((s) => ({ n: s === null ? 1 : s.n + 1, name: who, chip, text }));

  /** A press. With HELP on, every key only says what it does. */
  const press = (id: string, keyKind: KeyKind, who: string, helpKey: string, output: boolean): void => {
    const what = t(helpKey);
    if (id === 'help') {
      setView({ help: !view.help });
      say(who, 'view', t(view.help ? 'bench.deck.help.off' : 'bench.deck.help.on'));
      return;
    }
    if (view.help) {
      say(who, output ? 'output' : keyKind, `${what} ${t(`bench.deck.say.${keyKind}`)}`);
      return;
    }
    if (keyKind === 'control') {
      const action = keyAction(kind, id, state);
      const result = action !== null ? requestControl(key, action) : null;
      // Read-only today: the refusal is said where the key is. The control step acts on `ok` here.
      if (result === null || !result.ok) say(who, action !== null && isOutputAction(action) ? 'output' : 'control', `${what} ${t('bench.deck.readOnly')}`);
      return;
    }
    if (keyKind === 'link') {
      if (inst.status === 'connected') {
        run(() => client.panel(key, true));
        say(who, 'link', t('bench.deck.link.gave'));
      } else if (inst.status === 'paused') {
        run(() => client.panel(key, false));
        say(who, 'link', t('bench.deck.link.took'));
      } else say(who, 'link', t('bench.deck.link.none'));
      return;
    }
    switch (id) {
      case 'page': {
        const page = (view.page + 1) % SOFT_PAGES;
        setView({ page });
        say(who, 'view', t('bench.deck.page', { n: page + 1, of: SOFT_PAGES }));
        break;
      }
      case 'meas':
        setView({ menu: menu === 'meas' ? 'main' : 'meas' });
        say(who, 'view', t(menu === 'meas' ? 'bench.deck.back' : 'bench.deck.meas'));
        break;
      case 'back':
        if (menu !== 'main') setView({ menu: 'main' });
        say(who, 'view', t(menu !== 'main' ? 'bench.deck.back' : 'bench.deck.backNone'));
        break;
      case 'stats':
        if (statsOn) memory.stats.delete(key);
        else memory.stats.set(key, new RunStats());
        setStatsOn(!statsOn);
        say(who, 'view', t(statsOn ? 'bench.deck.stats.off' : 'bench.deck.stats.on'));
        break;
      case 'stats.reset':
        memory.stats.get(key)?.reset();
        statCount.current = -1;
        paint.current();
        say(who, 'view', t('bench.deck.stats.reset'));
        break;
      case 'ch1':
      case 'ch2':
        setView({ ch: id === 'ch1' ? 1 : 2, page: 0 });
        say(who, 'view', t('bench.deck.ch', { n: id === 'ch1' ? 1 : 2, sel: supply !== null ? supply.selected : '?' }));
        break;
    }
  };

  const describe = (keyKind: KeyKind): string => `${sayId}-${keyKind}`;

  const renderKey = (k: FrontKey, group: 'block' | 'side'): React.ReactNode => {
    const who = k.id === 'diode' ? t('bench.deck.name.diode') : k.id === 'ohm' ? t('bench.deck.name.ohm') : k.legend2 !== undefined ? `${k.legend} ${k.legend2}` : k.legend;
    const lit = litOf(k.id);
    const helpKey = group === 'block' ? `bench.deck.k.${kind}.${k.id}` : `bench.deck.k.${k.id}`;
    const local = k.kind === 'local';
    return (
      <button
        key={k.id}
        type="button"
        className={styles.key}
        data-key={k.id}
        data-kind={k.kind}
        data-output={k.output ? '' : undefined}
        data-lit={lit === null || lit === '' ? undefined : lit}
        disabled={local}
        aria-label={local ? `${who}. ${t(helpKey)} ${t('bench.deck.say.local')}` : lit !== null && lit !== '' ? `${who}, ${t(`bench.deck.lit.${lit}`)}` : who}
        aria-describedby={local ? undefined : describe(k.kind)}
        title={t(helpKey)}
        onClick={local ? undefined : () => press(k.id, k.kind, who, helpKey, k.output === true)}
      >
        {group === 'block' && k.shift !== undefined && <i className={styles.shift} aria-hidden="true">{k.shift}</i>}
        {lit !== null && <i className={styles.lamp} aria-hidden="true" />}
        {k.id === 'diode' ? (
          <svg className={styles.glyph} viewBox="0 0 34 16" aria-hidden="true">
            <path d="M1 8h6M7 3v10l8-5zM15 3v10M15 8h5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
            <path d="M24 5.5a3.6 3.6 0 0 1 0 5M27 3.2a6.8 6.8 0 0 1 0 9.6M30 1a10 10 0 0 1 0 14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        ) : (
          <span className={styles.legend} data-big={k.id === 'ohm' ? '' : undefined}>{k.legend}</span>
        )}
        {k.legend2 !== undefined && <span className={styles.legend2}>{k.legend2}</span>}
      </button>
    );
  };

  /** What a soft-key label says under its name: the instrument's own state, where the driver reads it. */
  const softSub = (id: string): string => {
    if (meter !== null) {
      if (id === 'rate') return asShown(meter.rate);
      if (id === 'range.auto') return meter.autoRange === null ? '' : t(meter.autoRange ? 'bench.panel.on' : 'bench.panel.off');
      return '';
    }
    if (supply !== null) {
      const ch = supply.channels[view.ch - 1];
      if (id === 'volt') return ch.setV !== null ? `CH${view.ch} ${fmtQuantity(ch.setV, 'V', units)}` : `CH${view.ch}`;
      if (id === 'curr') return ch.setI !== null ? `CH${view.ch} ${fmtQuantity(ch.setI, 'A', units)}` : `CH${view.ch}`;
      if (id === 'charb' || id === 'chfuse') return `CH${view.ch}`;
    }
    return '';
  };
  const softHelp = (id: string): string => (id === 'link' ? (read ? 'bench.deck.s.link.give' : 'bench.deck.s.link.take') : `bench.deck.s.${id}`);

  const mine = busy.filter((b) => b.key === key);
  const errors = meter !== null ? meter.errors : supply !== null ? supply.errors : [];
  const canLog = !inst.logging && inst.loggable;
  const pill = !inst.logging ? 'off' : !read || (supply !== null && !supply.anyLive) ? 'hold' : 'on';
  const pillText = !inst.logging ? 'bench.log.off' : !read ? 'bench.log.onPaused' : supply !== null && !supply.anyLive ? 'bench.log.onIdle' : 'bench.log.on';
  const guardMine = (): string | null => (inst.logging ? guard() : null);
  const off = !read;
  const hot = (n: number): boolean => supply !== null && supply.master && supply.channels[n].armed && read;

  return (
    <article
      className={styles.unit}
      data-status={inst.status}
      data-logging={inst.logging ? '' : undefined}
      data-front={kind}
      data-help={view.help ? '' : undefined}
      ref={root}
      aria-label={name}
      data-testid="bench-front"
    >
      <header className={styles.slim}>
        <h3 className={styles.unitName}>{inst.model}</h3>
        <span className={styles.ident}>{t('bench.panel.serial')} <b>{inst.serial}</b></span>
        {inst.simulated && <span className={bench.simBadge}>{t('bench.sim.badge')}</span>}
        <span className={bench.pill} data-state={pill}>
          <span className={bench.mark} aria-hidden="true" />
          {t(pillText)}
        </span>
        {inst.file !== null && <span className={styles.file}>{inst.file}</span>}
      </header>
      <div className={styles.row2}>
      <p className={styles.state} role="status">
        <span className={styles.stateMark} aria-hidden="true" />
        <span>
          {t(`bench.status.${inst.status}`)}
          {inst.message !== '' && <span className={bench.dim}> ({inst.message})</span>}
        </span>
      </p>
        <span className={styles.slimEnd}>
          {inst.logging ? (
            <Confirm label={t('bench.log.stop')} className={bench.btnSmall} act="stop" guard={guardMine} question={(time) => t('bench.guard.stopOne', { time })} yes={t('bench.guard.yesStop')} no={t('bench.guard.no')} onYes={() => run(() => client.stopLog([key]))} />
          ) : (
            <button type="button" className={bench.btnSmall} data-act="start" data-primary="" disabled={!canLog} onClick={() => run(() => client.startLog([key]))}>{t('bench.log.start')}</button>
          )}
          {inst.status === 'connected' && <button type="button" className={bench.btnSmall} data-act="give" title={t('bench.panel.giveHelp')} onClick={() => run(() => client.panel(key, true))}>{t('bench.panel.give')}</button>}
          {inst.status === 'paused' && <button type="button" className={bench.btnSmall} data-act="take" data-primary="" onClick={() => run(() => client.panel(key, false))}>{t('bench.panel.take')}</button>}
          {live && <Confirm label={t('bench.panel.disconnect')} className={bench.btnSmall} act="disconnect" guard={guardMine} question={(time) => t('bench.guard.ends', { time })} yes={t('bench.guard.yes')} no={t('bench.guard.no')} onYes={() => run(() => client.disconnect(key))} />}
          {inst.status === 'disconnected' && <button type="button" className={bench.btnSmall} data-act="connect" data-primary="" onClick={() => run(() => client.connect(key))}>{t('bench.panel.connect')}</button>}
          {(inst.status === 'absent' || inst.status === 'disconnected') && !inst.simulated && <button type="button" className={bench.btnSmall} onClick={() => run(() => client.forget(key))}>{t('bench.panel.forget')}</button>}
        </span>
      </div>
      {mine.map((b) => <Busy key={b.id} busy={b} />)}

      <div className={styles.front} data-deck="" data-off={off ? '' : undefined} role="group" aria-label={t('bench.deck.front', { name })}>
        <div className={styles.body}>
          <div className={styles.display} data-stats={statsOn && meter !== null ? '' : undefined}>
            <div className={styles.scr}>
              <ScreenFront inst={inst} units={units} reading={reading} pins={[]} ctx={c} onUnpin={() => {}} bezel={false} />
              {statsOn && meter !== null && (
                <div className={styles.stats} data-testid="bench-front-stats">
                  <p><b>{t('bench.deck.stats.title')}</b> · {t('bench.deck.stats.note')}</p>
                  <dl>{STAT_NAMES.map((n, i) => <div key={n}><dt>{STAT_LABELS[i]}:</dt><dd data-live={`s:${n}`} /></div>)}</dl>
                </div>
              )}
              {off && <p className={styles.plate}><span aria-hidden="true">!</span> {t(`bench.status.${inst.status}`)}</p>}
            </div>
            <ol className={styles.softLabels} aria-hidden="true">
              {soft.map((sk, i) => (
                <li key={i} data-kind={sk !== null ? sk.kind : undefined} data-empty={sk === null ? '' : undefined}>
                  {sk !== null && <span>{sk.label}</span>}
                  {sk !== null && softSub(sk.id) !== '' && <small>{softSub(sk.id)}</small>}
                </li>
              ))}
            </ol>
          </div>

          <div className={styles.softCol} role="group" aria-label={t('bench.deck.softkeys')}>
            {soft.map((sk, i) => sk === null ? (
              <button key={i} type="button" className={styles.softKey} data-soft={i + 1} disabled aria-label={t('bench.deck.softEmpty', { n: i + 1 })} />
            ) : (
              <button
                key={i}
                type="button"
                className={styles.softKey}
                data-soft={i + 1}
                data-key={sk.id}
                data-kind={sk.kind}
                aria-label={t('bench.deck.soft', { n: i + 1, label: softSub(sk.id) !== '' ? `${sk.label}, ${softSub(sk.id)}` : sk.label })}
                aria-describedby={describe(sk.kind)}
                title={t(softHelp(sk.id))}
                onClick={() => press(sk.id, sk.kind, sk.id === 'stats' ? 'Stats' : sk.label, softHelp(sk.id), false)}
              >
                <i aria-hidden="true" />
              </button>
            ))}
          </div>

          <div className={styles.under}>
            <button type="button" className={styles.power} data-key="standby" data-kind="local" disabled aria-label={`${t('bench.deck.name.standby')}. ${t('bench.deck.k.standby')} ${t('bench.deck.say.local')}`}>
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.2v5.2M4.6 4.4a5 5 0 1 0 6.8 0" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
            </button>
            <span className={styles.underLabel} aria-hidden="true">POWER</span>
            <span className={styles.usb} aria-hidden="true" title={t('bench.deck.name.usb')}><i /></span>
          </div>
          <button type="button" className={styles.backKey} data-key="back" data-kind="view" aria-label={t('bench.deck.name.back')} aria-describedby={describe('view')} title={t('bench.deck.k.back')} onClick={() => press('back', 'view', t('bench.deck.name.back'), 'bench.deck.k.back', false)}>
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6.5 4 3 7.5 6.5 11M3.4 7.5h6.1a3.5 3.5 0 0 1 0 7H7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" transform="translate(0 -1.5)" /></svg>
          </button>

          <div className={styles.right}>
            <p className={styles.title} aria-hidden="true"><b>{inst.model}</b><span>{t(`bench.deck.title.${kind}`)}</span></p>
            <div className={styles.keys}>
              <div className={styles.block} role="group" aria-label={t('bench.deck.group.block')}>{spec.block.map((k) => renderKey(k, 'block'))}</div>
              <div className={styles.side} role="group" aria-label={t('bench.deck.group.side')}>{SIDE_KEYS.map((k) => renderKey(k, 'side'))}</div>
              <div className={styles.nav} role="group" aria-label={t('bench.deck.group.nav')}>
                {ARROWS.map(([id, d]) => {
                  const ak = arrowKind(kind, id);
                  const who = t(`bench.deck.name.${id}`);
                  const helpKey = id === 'left' || id === 'right' ? `bench.deck.k.${id}` : `bench.deck.k.${kind}.${id}`;
                  return (
                    <button key={id} type="button" className={styles.arrow} data-key={id} data-kind={ak} disabled={ak === 'local'} aria-label={ak === 'local' ? `${who}. ${t(helpKey)}` : who} aria-describedby={ak === 'local' ? undefined : describe(ak)} title={t(helpKey)} onClick={ak === 'local' ? undefined : () => press(id, ak, who, helpKey, false)}>
                      <svg viewBox="0 0 16 16" aria-hidden="true"><path d={d} /></svg>
                    </button>
                  );
                })}
                <button type="button" className={styles.knob} data-key="knob" data-kind="control" aria-label={t('bench.deck.name.knob')} aria-describedby={describe('control')} title={t(`bench.deck.k.${kind}.knob`)} onClick={() => press('knob', 'control', t('bench.deck.name.knob'), `bench.deck.k.${kind}.knob`, false)}>
                  <i aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className={styles.terminals}>
              {kind === 'meter' ? <MeterTerminals /> : <SupplyTerminals hot1={hot(0)} hot2={hot(1)} />}
              <p className={bench.srOnly}>{t(`bench.deck.terminals.${kind}`)}</p>
            </div>
          </div>
        </div>
      </div>

      <div className={styles.strip} data-testid="bench-front-msg" data-said={said !== null ? said.chip : undefined}>
        <div role="status" aria-label={t('bench.deck.msg.label')} className={styles.stripText}>
          {said !== null ? (
            <p key={said.n} className={styles.saidLine}>
              <span className={styles.chip} data-chip={said.chip}>{t(`bench.deck.kind.${said.chip}`)}</span>
              <b>{said.name}</b> <span>{said.text}</span>
            </p>
          ) : (
            <p className={styles.legendLine}>
              <span><i className={styles.swatch} data-chip="view" aria-hidden="true" /><b>{t('bench.deck.kind.view')}</b> {t('bench.deck.legend.view')}</span>
              <span><i className={styles.swatch} data-chip="control" aria-hidden="true" /><b>{t('bench.deck.kind.control')}</b> {t('bench.deck.legend.control')}</span>
              {kind === 'supply' && <span><i className={styles.swatch} data-chip="output" aria-hidden="true" /><b>{t('bench.deck.kind.output')}</b> {t('bench.deck.legend.output')}</span>}
            </p>
          )}
        </div>
        {said !== null && <button type="button" className={styles.clear} data-act="msg-clear" onClick={() => setSaid(null)}>{t('bench.deck.msg.clear')}</button>}
      </div>
      <p hidden id={describe('view')}>{t('bench.deck.say.view')}</p>
      <p hidden id={describe('control')}>{t('bench.deck.say.control')}</p>
      <p hidden id={describe('link')}>{t('bench.deck.say.link')}</p>

      {meter !== null && meter.logging === true && <p className={bench.hint}>{t('bench.panel.ownLog')}</p>}
      {supply !== null && !supply.anyLive && <p className={bench.hint}>{t('bench.supply.noLive')}</p>}
      {inst.status === 'paused' && <p className={bench.hint}>{t('bench.panel.giveHelp')}</p>}
      {errors.length > 0 && (
        <div className={bench.errors}>
          <strong>{t('bench.panel.errors')}</strong>
          <ul>{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
        </div>
      )}
    </article>
  );
}

export default memo(FrontPanel);
