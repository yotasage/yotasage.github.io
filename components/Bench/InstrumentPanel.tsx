import React, { memo, useEffect, useId, useLayoutEffect, useMemo, useRef } from 'react';
import { FixedFormat, fmtQuantity, ReadingFormat, type Units, unitOf } from '../../lib/bench/view/format';
import { type BenchSettings, chainOf, inherited, instrumentScope, isSet, modelScope, resolve, setBacks, setView, showsBack, togglePin, TOOL } from '../../lib/bench/view/settings';
import type { BenchClient } from '../../lib/bench/worker/client';
import type { BusyView, InstrumentView } from '../../lib/bench/worker/protocol';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';
import Busy from './Busy';
import Confirm from './Confirm';
import { ClockLine } from './Clocks';
import MeterFiles from './MeterFiles';
import Console from './Console';
import { ageOf, type Item, type ItemCtx, itemsFor, pinnedItems, troubleCount } from './items';
import { paintValues } from './frontPaint';
import { fmtCount, type LiveBus, LiveWriter } from './live';
import { LookSelect } from './LookPicker';
import { PlanField, StartButton } from './LogPlan';
import { Ident, instName, NicknameField } from './Nickname';
import ScreenFront from './ScreenFront';
import Warnings, { warnLabel } from './Warnings';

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
}

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const LIVE_STATES = new Set(['starting', 'connected', 'paused', 'lost', 'notAnswering']);
const PIN_PATH = 'M10.2 1.6 14.4 5.8 13 6.4 10.6 8.8 10.9 12 9.8 13.1 6.4 9.7 2.6 13.9 2 14 2.1 13.4 6.3 9.6 2.9 6.2 4 5.1 7.2 5.4 9.6 3z';
const sameList = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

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
    <p className={styles.age}>
      <span>{t('bench.log.last')}</span> <b data-live="age" />
    </p>
  );
  const funcKey = meter !== null ? `bench.func.${meter.func.toUpperCase()}` : '';
  const funcName = meter !== null ? t(funcKey) : '';
  const unit = meter !== null ? unitOf(meter.func) : '';
  return (
    <>
      {meter !== null && reading !== null && (
        <>
          <div className={styles.reading}>
            <p className={styles.readingMain}>
              {held && <b className={styles.heldTag} data-testid="bench-held">{t('bench.hold.mark')}</b>}
              <span data-live="value" className={styles.value} style={{ minWidth: `${reading.width}ch` }} />
              <span className={styles.unit} data-live="unit" />
            </p>
            {ageLine}
          </div>
          <dl className={styles.strip} data-kind="settings">
            <div><dt>{t('bench.panel.function')}</dt><dd>{funcName === funcKey ? meter.func : funcName}</dd></div>
            <div><dt>{t('bench.panel.range')}</dt><dd>{meter.range !== null ? fmtQuantity(meter.range, unit, units) : '–'}</dd></div>
            <div><dt>{t('bench.panel.rate')}</dt><dd>{meter.rate}</dd></div>
            <div><dt>{t('bench.panel.null')}</dt><dd>{meter.nullOn === null ? '–' : t(meter.nullOn ? 'bench.panel.on' : 'bench.panel.off')}</dd></div>
          </dl>
        </>
      )}
      {supply !== null && (
        <>
          <div className={styles.channels}>
            {supply.channels.map((ch, n) => {
              const on = ch.armed && supply.master;
              return (
                <div key={n} className={styles.channel} data-on={on ? '' : undefined}>
                  <span className={styles.channelName}>
                    {t('bench.supply.channel', { n: n + 1 })}
                    {on && ch.mode !== 'off' && ch.mode !== '?' && <b className={styles.mode}>{ch.mode}</b>}
                  </span>
                  <span className={styles.value} data-live={n === 0 ? 'u1' : 'u2'} />
                  <span className={styles.value2} data-live={n === 0 ? 'i1' : 'i2'} />
                  {(ch.ovp || ch.opp || ch.fuse) && (
                    <span className={styles.trip}>
                      {[ch.ovp && t('bench.supply.ovp'), ch.opp && t('bench.supply.opp'), ch.fuse && t('bench.supply.fuse')].filter(Boolean).join(', ')}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          {ageLine}
        </>
      )}
    </>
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

/** Under every look's face: the file with its rows, and the pinned items. */
function FrontFoot({ inst, pins, ctx, onUnpin }: FrontFaceProps) {
  const t = ctx.t;
  return (
    <>
      <p className={styles.fileLine} data-testid="bench-file-line">
        {inst.file !== null ? (
          <>
            <span className={styles.fileName}>{inst.file}</span> · <span data-live="frows" />
          </>
        ) : t('bench.view.noFile')}
      </p>
      {pins.length > 0 && (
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
      )}
    </>
  );
}

/**
 * One instrument (D7) as a card with two faces (step U2). Always there: who it is, whether it logs (a pill with a
 * mark and words), its state in plain words, what needs attention, and its buttons. The front has the reading in
 * large with its age, the settings that say what the number means, the file with its rows, and the pinned items;
 * the back has every item of `items.ts` with a pin each, and this instrument's own view settings. "Details" in the
 * head turns the card. Rendered again only when a snapshot or a setting arrives; the numbers that move are written
 * through `LiveWriter` into the empty `data-live` elements, and only those of the face that shows.
 */
function InstrumentPanel({ inst, busy, guard, bus, client, run, settings, update }: Props) {
  const { t } = useI18n();
  const root = useRef<HTMLElement | null>(null);
  const flip = useRef<HTMLButtonElement | null>(null);
  const writer = useRef<LiveWriter | null>(null);
  if (writer.current === null) writer.current = new LiveWriter();
  const paint = useRef<() => void>(() => {});
  const backId = useId();

  const meter = inst.meter;
  const supply = inst.supply;
  const key = inst.key;
  const live = LIVE_STATES.has(inst.status);
  const read = inst.status === 'connected' || inst.status === 'starting';

  const chain = useMemo(() => chainOf(inst.model, key), [inst.model, key]);
  const scope = instrumentScope(key);
  const units = resolve(settings, 'units', chain).value;
  const pinIds = resolve(settings, 'pins', chain);
  const look = resolve(settings, 'look', chain).value;
  const back = showsBack(settings, key);
  const items = itemsFor(inst);
  const pins = useMemo(() => pinnedItems(pinIds.value, inst), [pinIds.value, inst]);
  const unit = meter !== null ? unitOf(meter.func) : '';
  // A frequency's range is that of its voltage input, not of the number shown.
  const range = meter !== null && meter.func !== 'FREQ' ? meter.range : null;
  const reading = useMemo(() => (meter !== null ? new ReadingFormat(unit, range, units) : null), [meter !== null, unit, range, units]);
  const fixed = useMemo(() => [new FixedFormat('V', 3, units), new FixedFormat('A', 4, units), new FixedFormat('V', 3, units), new FixedFormat('A', 4, units)], [units]);
  // A channel's power, V·I of the same answer, for the looks that show it (the instrument's own display does).
  const power = useMemo(() => [new FixedFormat('W', 4, units), new FixedFormat('W', 4, units), new FixedFormat('W', 4, units)], [units]);
  const watts = look !== 'standard';
  const ctx = useRef<ItemCtx>({ inst, l: undefined, t, units, read });
  const c = ctx.current;
  c.inst = inst;
  c.t = t;
  c.units = units;
  c.read = read;
  c.l = bus.live.get(key);
  const stale = useRef({ stale: false });
  const rowsText = useRef<{ n: number; t: unknown; text: string }>({ n: -2, t: null, text: '' });

  paint.current = () => {
    const w = writer.current as LiveWriter;
    const l = bus.live.get(key);
    c.l = l;
    const trouble = troubleCount(inst);
    w.flag('data-trouble', trouble > 0);
    if (trouble > 0) w.set('trouble', fmtCount(trouble));
    if (back) {
      for (let i = 0; i < items.length; i++) if (items[i].live) w.set(`b:${items[i].id}`, items[i].text(c));
      return;
    }
    paintValues(w, l, reading, supply, fixed, watts ? power : null, t);
    w.set('age', ageOf(c, stale.current));
    w.flag('data-stale', stale.current.stale);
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
    paint.current();
  });
  useEffect(() => bus.listen(() => paint.current()), [bus]);

  // M6b: a card's back draws its meter's file waits in "Files on the meter" itself.
  const mine = busy.filter((b) => b.key === key && !(back && (b.what === 'stick' || b.what === 'stick-list')));
  const files = inst.files === true; // BL527: Pause reading and Disconnect wait until its files are read
  const errors = meter !== null ? meter.errors : supply !== null ? supply.errors : [];
  const canLog = !inst.logging && inst.loggable;
  // HOLD at a meter's panel (F6): no rows are kept while it lasts, so a logging pill says paused.
  const held = meter !== null && meter.held && read;
  const pill = !inst.logging ? 'off' : !read || held || (supply !== null && !supply.anyLive) ? 'hold' : 'on';
  const pillText = !inst.logging ? 'bench.log.off' : !read || held ? 'bench.log.onPaused' : supply !== null && !supply.anyLive ? 'bench.log.onIdle' : 'bench.log.on';
  const unseen = troubleCount(inst);
  const guardMine = (): string | null => (inst.logging ? guard() : null);
  const turn = (toBack: boolean): void => update((s) => setBacks(s, [key], toBack));
  const pinToggle = (id: string): void => update((s) => setView(s, scope, 'pins', togglePin(resolve(s, 'pins', chain).value, id)));

  const unitsOwn = isSet(settings, 'units', scope);
  const unitsAbove = inherited(settings, 'units', chain, scope);
  const pinsOwn = pinIds.from === scope;
  const pinsAbove = inherited(settings, 'pins', chain, scope);
  const levelName = (from: string): string => (from === TOOL ? t('bench.view.level.tool') : from.slice(2));
  const unitsWord = (u: Units): string => t(u === 'si' ? 'bench.view.units.siShort' : 'bench.view.units.baseShort');

  return (
    <article
      className={styles.panel}
      data-status={inst.status}
      data-logging={inst.logging ? '' : undefined}
      data-face={back ? 'back' : 'front'}
      data-held={held ? '' : undefined}
      data-units={units}
      data-look={look}
      ref={root}
      aria-label={instName(inst)}
      data-testid="bench-panel"
    >
      <header className={styles.panelHead}>
        <h3 className={styles.panelTitle}>{inst.model}</h3>
        <Ident inst={inst} className={styles.ident} />
        <span className={styles.pill} data-state={pill}>
          <span className={styles.mark} aria-hidden="true" />
          {t(pillText)}
        </span>
        <span className={styles.headEnd}>
          <button type="button" className={styles.trouble} data-act="trouble" title={warnLabel(unseen, t)} onClick={() => { turn(true); if (flip.current !== null) flip.current.focus(); }}>
            <span className={styles.troubleMark} aria-hidden="true" />
            <span data-live="trouble" />
            <span className={styles.srOnly}> {t(unseen === 1 ? 'bench.view.troubleOne' : 'bench.view.trouble')}</span>
          </button>
          <button type="button" ref={flip} className={styles.flip} data-act="flip" aria-expanded={back} aria-controls={backId} onClick={() => turn(!back)}>
            {t(back ? 'bench.view.back' : 'bench.view.details')}
          </button>
        </span>
      </header>

      <p className={styles.status} role="status">
        <span className={styles.dot} aria-hidden="true" />
        <StatusWords inst={inst} held={held} t={t} className={styles.statusMessage} />
      </p>
      {mine.map((b) => <Busy key={b.id} busy={b} />)}

      <div className={styles.faces}>
        <div className={styles.face} data-face="front" inert={back}>
          {look === 'standard' ? (
            <StandardFront inst={inst} units={units} reading={reading} pins={pins} ctx={c} onUnpin={pinToggle} />
          ) : (
            <ScreenFront inst={inst} units={units} reading={reading} pins={pins} ctx={c} onUnpin={pinToggle} />
          )}
          <FrontFoot inst={inst} units={units} reading={reading} pins={pins} ctx={c} onUnpin={pinToggle} />
        </div>
        <div className={styles.face} data-face="back" id={backId} inert={!back}>
          {back && <Warnings inst={inst} client={client} t={t} onAcked={() => { if (flip.current !== null) flip.current.focus(); }} />}
          <dl className={styles.items}>
            {items.map((item) => {
              const name = item.label(c);
              const pinned = pinIds.value.includes(item.id);
              const word = t(pinned ? 'bench.view.unpin' : 'bench.view.pin', { name });
              return (
                <div key={item.id} data-item={item.id} data-wide={item.id === 'file' || item.id === 'port' ? '' : undefined} data-rate={item.id === 'rate' ? (inst.logging ? 'rows' : 'readings') : undefined} title={item.help !== undefined ? t(item.help) : undefined}>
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
          <p className={styles.backNote}>{t('bench.view.pinHint')}</p>
          <div className={styles.own} data-own="pins">
            <span>
              {t('bench.view.pinsHere')}: <b>{pins.length > 0 ? pins.map((p) => p.label(c)).join(', ') : t('bench.view.pinsNone')}</b>{' '}
              <span className={styles.dim}>({pinsOwn ? t('bench.view.pinsOwn') : t('bench.view.inherit', { level: levelName(pinIds.from) })})</span>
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
          <div className={styles.own} data-own="units">
            <label>
              <span>{t('bench.view.unitsHere')}</span>{' '}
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
              <span>{t('bench.look.here')}</span>{' '}
              <LookSelect settings={settings} update={update} scope={scope} chain={chain} className={styles.select} levelName={levelName} t={t} />
            </label>
            {isSet(settings, 'look', scope) && (
              <button type="button" className={styles.btnSmall} data-act="look-inherit" onClick={() => update((s) => setView(s, scope, 'look', undefined))}>
                {t('bench.view.inherit', { level: levelName(inherited(settings, 'look', chain, scope).from) })}
              </button>
            )}
          </div>
          {back && <PlanField inst={inst} settings={settings} update={update} client={client} />}
          {back && <NicknameField inst={inst} client={client} />}
          {back && <ClockLine inst={inst} client={client} />}
          {back && <Console inst={inst} client={client} />}
          {back && <MeterFiles inst={inst} client={client} busy={busy} />}
        </div>
      </div>

      {meter !== null && meter.logging === true && <p className={styles.hint}>{t('bench.panel.ownLog')}</p>}
      {supply !== null && !supply.anyLive && <p className={styles.hint}>{t('bench.supply.noLive')}</p>}

      <div className={styles.actions}>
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
          />
        ) : (
          <StartButton inst={inst} settings={settings} client={client} run={run} className={styles.btnPrimary} disabled={!canLog} label={t('bench.log.start')} />
        )}
        {inst.status === 'connected' && (
          <button type="button" className={styles.btn} disabled={files} title={t(files ? 'bench.stick.heldShort' : 'bench.panel.giveHelp')} onClick={() => run(() => client.panel(key, true))}>{t('bench.panel.give')}</button>
        )}
        {inst.status === 'paused' && (
          <button type="button" className={styles.btnPrimary} onClick={() => run(() => client.panel(key, false))}>{t('bench.panel.take')}</button>
        )}
        <span className={styles.actionsEnd}>
          {live && (
            <Confirm
              label={t('bench.panel.disconnect')}
              className={styles.btn}
              act="disconnect"
              disabled={files}
              title={files ? t('bench.stick.heldShort') : undefined}
              guard={guardMine}
              question={(time) => t('bench.guard.ends', { time })}
              yes={t('bench.guard.yes')}
              no={t('bench.guard.no')}
              onYes={() => run(() => client.disconnect(key))}
            />
          )}
          {inst.status === 'disconnected' && (
            <button type="button" className={styles.btnPrimary} data-act="connect" onClick={() => run(() => client.connect(key))}>{t('bench.panel.connect')}</button>
          )}
          {(inst.status === 'absent' || inst.status === 'disconnected') && !inst.simulated && (
            <button type="button" className={styles.btnQuiet} onClick={() => run(() => client.forget(key))}>{t('bench.panel.forget')}</button>
          )}
        </span>
      </div>
      {inst.status === 'paused' && <p className={styles.hint}>{t('bench.panel.giveHelp')}</p>}

      {errors.length > 0 && (
        <div className={styles.errors}>
          <strong>{t('bench.panel.errors')}</strong>
          <ul>{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
        </div>
      )}
    </article>
  );
}

export default memo(InstrumentPanel);
