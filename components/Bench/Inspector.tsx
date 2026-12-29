import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { Units } from '../../lib/bench/view/format';
import { hasClock } from '../../lib/bench/view/clocks';
import { type BenchSettings, chainOf, inherited, instrumentScope, isSet, modelScope, resolve, setView, togglePin, TOOL } from '../../lib/bench/view/settings';
import type { BenchClient } from '../../lib/bench/worker/client';
import type { BusyView, InstrumentView } from '../../lib/bench/worker/protocol';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';
import card from '../../styles/BenchCard.module.css';
import frame from '../../styles/BenchFrame.module.css';
import { ClockLine } from './Clocks';
import Console from './Console';
import Icon from './frame/icons';
import { type ItemCtx, itemsFor, pinnedItems } from './items';
import { type LiveBus, LiveWriter } from './live';
import { PlanField } from './LogPlan';
import { LookSelect } from './LookPicker';
import { TrendLengthPicker } from './TrendLength';
import MeterFiles from './MeterFiles';
import { NicknameField } from './Nickname';
import { RemoveButton } from './Remove';
import Warnings from './Warnings';

interface Props {
  inst: InstrumentView;
  /** The page's waits, where this draws its meter's file waits itself (a card); the bench view's front draws them. */
  busy?: readonly BusyView[];
  bus: LiveBus;
  client: BenchClient;
  settings: BenchSettings;
  update: (change: (s: BenchSettings) => BenchSettings) => void;
  /** The element's id: what the Details button controls. */
  id: string;
  open: boolean;
  onClose: () => void;
  /** In the bench view: pinned items first, no card look, the bench view's test id. */
  deck?: boolean;
}

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const PIN_PATH = 'M10.2 1.6 14.4 5.8 13 6.4 10.6 8.8 10.9 12 9.8 13.1 6.4 9.7 2.6 13.9 2 14 2.1 13.4 6.3 9.6 2.9 6.2 4 5.1 7.2 5.4 9.6 3z';
const sameList = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * One instrument's details (what a card's back held): its warnings, every item of `items.ts` with a pin, how it
 * logs and its own stop time, its name, units and look on the page, its clock, the console and a meter's own files.
 * It belongs to its card or front in the page's structure (the Details button controls it, the tab order goes from
 * the card into it) and is drawn at the right of the Instruments view, so the readings stay in sight beside it; under
 * 1100 px it lies over the view, on a phone it is a sheet. The list of items is always in the page (only not shown);
 * the heavier parts are mounted while it is open. Escape or its × closes it.
 */
export default function Inspector({ inst, busy, bus, client, settings, update, id, open, onClose, deck = false }: Props) {
  const { t } = useI18n();
  const root = useRef<HTMLElement | null>(null);
  const body = useRef<HTMLDivElement | null>(null);
  const writer = useRef<LiveWriter | null>(null);
  if (writer.current === null) writer.current = new LiveWriter();
  const paint = useRef<() => void>(() => {});
  const key = inst.key;
  const chain = useMemo(() => chainOf(inst.model, key), [inst.model, key]);
  const scope = instrumentScope(key);
  const units = resolve(settings, 'units', chain).value;
  const pinIds = resolve(settings, 'pins', chain);
  const all = itemsFor(inst);
  const items = useMemo(() => (deck ? [...all.filter((i) => pinIds.value.includes(i.id)), ...all.filter((i) => !pinIds.value.includes(i.id))] : all), [all, pinIds.value, deck]);
  const pins = useMemo(() => pinnedItems(pinIds.value, inst), [pinIds.value, inst]);
  const ctx = useRef<ItemCtx>({ inst, l: undefined, clock: bus.clock, t, units, read: false });
  const c = ctx.current;
  c.inst = inst;
  c.t = t;
  c.units = units;
  c.read = inst.status === 'connected' || inst.status === 'starting';
  c.l = bus.live.get(key);

  paint.current = () => {
    if (!open) return;
    const w = writer.current as LiveWriter;
    c.l = bus.live.get(key);
    for (let i = 0; i < items.length; i++) if (items[i].live) w.set(`b:${items[i].id}`, items[i].text(c));
  };
  useIsoLayoutEffect(() => {
    (writer.current as LiveWriter).collect(root.current);
    paint.current();
  });
  useEffect(() => bus.listen(() => paint.current()), [bus]);

  const pinToggle = (itemId: string): void => update((s) => setView(s, scope, 'pins', togglePin(resolve(s, 'pins', chain).value, itemId)));
  const unitsOwn = isSet(settings, 'units', scope);
  const unitsAbove = inherited(settings, 'units', chain, scope);
  const pinsOwn = pinIds.from === scope;
  const pinsAbove = inherited(settings, 'pins', chain, scope);
  const levelName = (from: string): string => (from === TOOL ? t('bench.view.level.tool') : from.slice(2));
  const unitsWord = (u: Units): string => t(u === 'si' ? 'bench.view.units.siShort' : 'bench.view.units.baseShort');
  const clock = hasClock(inst);
  // C7c: this instrument's trend length; BL567: one for the trend under the display and one for the turned side's.
  const trendRow = (name: 'trend' | 'trendBack'): React.ReactNode => {
    const above = inherited(settings, name, chain, scope);
    return (
      <div className={styles.own} data-own={name}>
        <label>
          <span>{t(name === 'trend' ? 'bench.trend.lenHere' : 'bench.trend.lenBackHere')}</span>
          <TrendLengthPicker
            value={isSet(settings, name, scope) ? resolve(settings, name, [scope]).value : undefined}
            above={{ level: levelName(above.from), minutes: above.value }}
            onChange={(m) => update((s) => setView(s, scope, name, m))}
            t={t}
            act={name === 'trend' ? 'trend-here' : 'trend-back-here'}
          />
        </label>
      </div>
    );
  };
  const jump = (part: string): void => {
    const el = document.getElementById(`${id}-${part}`);
    if (el !== null) el.scrollIntoView({ block: 'start', behavior: 'auto' });
  };
  const parts: readonly [string, string][] = [
    ['warn', t('bench.warn.title')],
    ['items', t('bench.insp.nav.items')],
    ['log', t('bench.log.title')],
    ['page', t('bench.insp.nav.page')],
    ...(clock ? [['clock', t('bench.clock.line')] as [string, string]] : []),
    ['console', t('bench.con.title')],
    ['files', t('bench.insp.nav.files')],
  ];

  return (
    <aside
      className={card.inspector}
      data-no-order=""
      id={id}
      ref={root}
      hidden={!open}
      tabIndex={-1}
      data-face={deck ? undefined : 'back'}
      data-inspector={key}
      data-testid={deck ? 'bench-deck-details' : undefined}
      aria-label={t('bench.deck.detailsOf', { name: inst.nickname !== '' ? `${inst.nickname} (${inst.model} ${inst.serial})` : `${inst.model} ${inst.serial}` })}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.defaultPrevented) return;
        const tag = (e.target as HTMLElement).tagName;
        if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
        onClose();
      }}
    >
      <header className={card.inspHead}>
        <span className={card.inspTitle}>
          <b>{inst.nickname !== '' ? inst.nickname : inst.model}</b>
          <small>{inst.nickname !== '' ? `${inst.model} · ` : ''}{inst.serial}{inst.simulated ? ` · ${t('bench.sim.badge')}` : ''}</small>
        </span>
        <button type="button" className={frame.iconBtn} data-act="inspector-close" aria-label={t('bench.insp.close')} title={t('bench.insp.close')} onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      {open && (
        <nav className={card.inspNav} aria-label={t('bench.insp.jump')}>
          {parts.map(([part, word]) => <button key={part} type="button" onClick={() => jump(part)}>{word}</button>)}
        </nav>
      )}
      <div className={card.inspBody} ref={body}>
        <section className={card.sect} id={`${id}-warn`} hidden={!open}>
          {open && <Warnings inst={inst} client={client} t={t} onAcked={() => { if (root.current !== null) root.current.focus(); }} />}
        </section>
        <section className={card.sect} id={`${id}-items`}>
          <h4 className={card.sectTitle}>{t('bench.insp.items')}</h4>
          <dl className={styles.items}>
            {items.map((item) => {
              const name = item.label(c);
              const pinned = pinIds.value.includes(item.id);
              const word = t(pinned ? 'bench.view.unpin' : 'bench.view.pin', { name });
              return (
                <div key={item.id} data-item={item.id} data-pinned={pinned ? '' : undefined} data-wide={item.id === 'file' || item.id === 'port' ? '' : undefined} data-rate={item.id === 'rate' ? (inst.logging ? 'rows' : 'readings') : undefined} title={item.help !== undefined ? t(item.help) : undefined}>
                  <dt>
                    <button type="button" className={styles.pin} aria-pressed={pinned} aria-label={word} title={word} data-pin={item.id} onClick={() => pinToggle(item.id)}>
                      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d={PIN_PATH} /></svg>
                    </button>
                    <span>{name}</span>
                  </dt>
                  {item.live ? <dd data-live={`b:${item.id}`} /> : <dd>{item.text(c)}</dd>}
                </div>
              );
            })}
          </dl>
          <div className={styles.own} data-own="pins">
            <span className={styles.backNote}>
              {t('bench.view.pinsHere')}: <b>{pins.length > 0 ? pins.map((p) => p.label(c)).join(', ') : t('bench.view.pinsNone')}</b>{' '}
              ({pinsOwn ? t('bench.view.pinsOwn') : t('bench.view.inherit', { level: levelName(pinIds.from) })})
            </span>
            {pinsOwn && (
              <button type="button" className={styles.btnSmall} data-act="pins-inherit" onClick={() => update((s) => setView(s, scope, 'pins', undefined))}>
                {t('bench.view.inherit', { level: levelName(pinsAbove.from) })}
              </button>
            )}
            {pinsOwn && !sameList(pinIds.value, resolve(settings, 'pins', [modelScope(inst.model)]).value) && (
              <button type="button" className={styles.btnSmall} data-act="pins-model" onClick={() => update((s) => setView(setView(s, modelScope(inst.model), 'pins', pinIds.value), scope, 'pins', undefined))}>
                {t('bench.view.pinsToModel', { model: inst.model })}
              </button>
            )}
          </div>
        </section>
        <section className={card.sect} id={`${id}-log`} hidden={!open}>
          <h4 className={card.sectTitle}>{t('bench.log.title')}</h4>
          {open && <PlanField inst={inst} settings={settings} update={update} client={client} />}
        </section>
        <section className={card.sect} id={`${id}-page`} hidden={!open}>
          <h4 className={card.sectTitle}>{t('bench.insp.page')}</h4>
          {open && <NicknameField inst={inst} client={client} />}
          <div className={styles.own} data-own="units">
            <label>
              <span>{t('bench.view.unitsHere')}</span>
              <select
                className={styles.select}
                value={unitsOwn ? units : ''}
                onChange={(e) => {
                  const v = e.target.value;
                  update((s) => setView(s, scope, 'units', v === 'si' || v === 'base' ? v : undefined));
                }}
              >
                <option value="">{t('bench.view.as', { level: levelName(unitsAbove.from), value: unitsWord(unitsAbove.value) })}</option>
                <option value="si">{t('bench.view.units.si')}</option>
                <option value="base">{t('bench.view.units.base')}</option>
              </select>
            </label>
            {unitsOwn && (
              <button type="button" className={styles.btnSmall} data-act="units-inherit" onClick={() => update((s) => setView(s, scope, 'units', undefined))}>
                {t('bench.view.inherit', { level: levelName(unitsAbove.from) })}
              </button>
            )}
          </div>
          <div className={styles.own} data-own="look">
            <label>
              <span>{t('bench.look.here')}</span>
              <LookSelect settings={settings} update={update} scope={scope} chain={chain} className={styles.select} levelName={levelName} t={t} />
            </label>
            {isSet(settings, 'look', scope) && (
              <button type="button" className={styles.btnSmall} data-act="look-inherit" onClick={() => update((s) => setView(s, scope, 'look', undefined))}>
                {t('bench.view.inherit', { level: levelName(inherited(settings, 'look', chain, scope).from) })}
              </button>
            )}
          </div>
          {trendRow('trend')}
          {trendRow('trendBack')}
          {open && (
            <div className={styles.own} data-own="remove">
              <span className={styles.backNote}>{t('bench.rm.menuNote')}</span>
              <RemoveButton inst={inst} className={styles.btnSmall} />
            </div>
          )}
        </section>
        {clock && (
          <section className={card.sect} id={`${id}-clock`} hidden={!open}>
            {open && <ClockLine inst={inst} client={client} />}
          </section>
        )}
        <section className={card.sect} id={`${id}-console`} hidden={!open}>
          {open && <Console inst={inst} client={client} />}
        </section>
        <section className={card.sect} id={`${id}-files`} hidden={!open}>
          {open && <MeterFiles inst={inst} client={client} busy={busy} />}
        </section>
      </div>
    </aside>
  );
}
