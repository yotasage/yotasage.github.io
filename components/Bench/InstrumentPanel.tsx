import React, { memo, useEffect, useLayoutEffect, useRef } from 'react';
import type { BenchClient } from '../../lib/bench/worker/client';
import type { BusyView, InstrumentView } from '../../lib/bench/worker/protocol';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';
import Busy from './Busy';
import Confirm from './Confirm';
import { fmtBytes, fmtCount, fmtDuration, fmtReading, fmtShort, type LiveBus, LiveWriter, readingWidth, unitOf } from './live';

interface Props {
  inst: InstrumentView;
  busy: readonly BusyView[];
  /** The time a long run has logged for, else null: what would end this instrument's log then asks first. */
  guard: () => string | null;
  bus: LiveBus;
  client: BenchClient;
  run: (action: () => Promise<unknown>) => void;
}

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
/** A supply's value as sent (`6.000E+00`), said plainly; the text itself where it is no number. */
const asSent = (text: string, digits: number): string => {
  const v = Number(text);
  return Number.isFinite(v) ? v.toFixed(digits) : text;
};
const LIVE_STATES = new Set(['starting', 'connected', 'paused', 'lost', 'notAnswering']);
/** A reading older than this is shown as not updating (a supply is asked once or twice a second). */
const STALE_MS = 5000;

/**
 * One instrument (D7): identity, whether it logs (a pill with a mark and words), lifecycle in plain words, the live
 * reading in large with a steady decimal point and its age (dimmed and "not updating" once it is old or the
 * instrument is not read), its settings as read (never set: D8), logging numbers and its own buttons. Rendered again only when a snapshot arrives (the structure changed); the
 * numbers that move are written through `LiveWriter` into the empty `data-live` elements.
 */
function InstrumentPanel({ inst, busy, guard, bus, client, run }: Props) {
  const { t } = useI18n();
  const root = useRef<HTMLElement | null>(null);
  const writer = useRef<LiveWriter | null>(null);
  if (writer.current === null) writer.current = new LiveWriter();
  const paint = useRef<() => void>(() => {});

  const meter = inst.meter;
  const supply = inst.supply;
  const key = inst.key;
  const live = LIVE_STATES.has(inst.status);
  const read = inst.status === 'connected' || inst.status === 'starting';

  paint.current = () => {
    const w = writer.current as LiveWriter;
    const l = bus.live.get(key);
    if (l === undefined) {
      w.set('value', '–');
      w.set('age', t('bench.panel.noReading'));
      w.flag('data-stale', false);
      return;
    }
    if (meter !== null) {
      w.set('value', l.t === 0 ? '–' : l.value !== null && Number.isFinite(l.value) ? fmtReading(l.value as number, meter.range) : t('bench.panel.overRange'));
    } else if (supply !== null) {
      const c = l.channels;
      for (let n = 0; n < 2; n++) {
        const ch = supply.channels[n];
        const on = ch.armed && supply.master;
        const u = c === null ? null : c[n * 2];
        const i = c === null ? null : c[n * 2 + 1];
        w.set(n === 0 ? 'u1' : 'u2', u === null ? (on ? t('bench.supply.settling') : t('bench.panel.off')) : `${asSent(u, 3)} V`);
        w.set(n === 0 ? 'i1' : 'i2', i === null ? '' : `${asSent(i, 4)} A`);
      }
    }
    if (l.t === 0) {
      w.set('age', t('bench.panel.noReading'));
      w.flag('data-stale', false);
    } else {
      // Whole seconds only: the line changes when there is something to see, not ten times a second.
      const ms = Math.max(0, Date.now() - l.t);
      const ago = ms < 2000 ? t('bench.panel.fresh') : ms < 100000 ? t('bench.panel.ago', { s: Math.floor(ms / 1000) }) : t('bench.panel.agoTime', { time: fmtDuration(ms) });
      const stale = !read || ms > STALE_MS;
      w.set('age', stale ? `${ago} · ${t('bench.panel.notLive')}` : ago);
      w.flag('data-stale', stale);
    }
    w.set('rows', fmtCount(l.rows));
    w.set('rate', (inst.logging ? l.rowsPerSecond : l.perSecond).toFixed(1));
    w.set('size', fmtBytes(l.bytes));
    w.set('perHour', fmtBytes(inst.logging && l.bytesPerHour > 0 ? l.bytesPerHour : inst.estimateBytesPerHour));
    w.set('held', fmtCount(l.held));
    w.set('missed', fmtCount(l.timeouts));
    w.set('faults', fmtCount(l.faults));
    w.set('latency', `${l.latencyMs.toFixed(1)} ms`);
    w.set('latencyMax', t('bench.log.latencyMax', { ms: l.latencyMaxMs.toFixed(1) }));
  };

  useIsoLayoutEffect(() => {
    (writer.current as LiveWriter).collect(root.current);
    paint.current();
  });
  useEffect(() => bus.listen(() => paint.current()), [bus]);

  const mine = busy.filter((b) => b.key === key);
  const errors = meter !== null ? meter.errors : supply !== null ? supply.errors : [];
  const funcKey = meter !== null ? `bench.func.${meter.func.toUpperCase()}` : '';
  const funcName = meter !== null ? t(funcKey) : '';
  const unit = meter !== null ? unitOf(meter.func) : '';
  const canLog = !inst.logging && inst.loggable;
  const pill = !inst.logging ? 'off' : !read || (supply !== null && !supply.anyLive) ? 'hold' : 'on';
  const pillText = !inst.logging ? 'bench.log.off' : !read ? 'bench.log.onPaused' : supply !== null && !supply.anyLive ? 'bench.log.onIdle' : 'bench.log.on';
  const guardMine = (): string | null => (inst.logging ? guard() : null);
  const ageLine = (
    <p className={styles.age}>
      <span>{t('bench.log.last')}</span> <b data-live="age" />
    </p>
  );

  return (
    <article className={styles.panel} data-status={inst.status} data-logging={inst.logging ? '' : undefined} ref={root} aria-label={`${inst.model} ${inst.serial}`} data-testid="bench-panel">
      <header className={styles.panelHead}>
        <h3 className={styles.panelTitle}>{inst.model}</h3>
        <span className={styles.ident}>
          {t('bench.panel.serial')} <b>{inst.serial}</b>
          {inst.firmware !== '' && <> · {t('bench.panel.firmware')} {inst.firmware}</>}
        </span>
        {inst.simulated && <span className={styles.simBadge}>{t('bench.sim.badge')}</span>}
        <span className={styles.pill} data-state={pill}>
          <span className={styles.mark} aria-hidden="true" />
          {t(pillText)}
        </span>
      </header>

      <p className={styles.status} role="status">
        <span className={styles.dot} aria-hidden="true" />
        <span>
          {t(`bench.status.${inst.status}`)}
          {inst.message !== '' && <span className={styles.statusMessage}> ({inst.message})</span>}
        </span>
      </p>
      {mine.map((b) => <Busy key={b.id} busy={b} />)}

      {meter !== null && (
        <>
          <div className={styles.reading}>
            <p className={styles.readingMain}>
              <span data-live="value" className={styles.value} style={{ minWidth: `${readingWidth(meter.range)}ch` }} />
              <span className={styles.unit}>{unit}</span>
            </p>
            {ageLine}
          </div>
          <dl className={styles.strip}>
            <div><dt>{t('bench.panel.function')}</dt><dd>{funcName === funcKey ? meter.func : funcName}</dd></div>
            <div>
              <dt>{t('bench.panel.range')}</dt>
              <dd>
                {meter.range !== null ? `${fmtShort(meter.range)} ${unit}` : '–'}
                {meter.autoRange !== null && `, ${t(meter.autoRange ? 'bench.panel.auto' : 'bench.panel.fixed')}`}
              </dd>
            </div>
            <div><dt>{t('bench.panel.rate')}</dt><dd>{meter.rate}</dd></div>
            <div>
              <dt>{t('bench.panel.null')}</dt>
              <dd>
                {meter.nullOn === null ? '–' : t(meter.nullOn ? 'bench.panel.on' : 'bench.panel.off')}
                {meter.nullOn === true && meter.nullValue !== null && `, ${fmtShort(meter.nullValue)} ${unit}`}
              </dd>
            </div>
          </dl>
          {meter.logging === true && <p className={styles.hint}>{t('bench.panel.ownLog')}</p>}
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
                  <span className={styles.channelSet}>
                    {t('bench.supply.set')} {ch.setV !== null ? `${fmtShort(ch.setV)} V` : '–'} · {ch.setI !== null ? `${fmtShort(ch.setI)} A` : '–'}
                    {' · '}{t(ch.armed ? 'bench.supply.armed' : 'bench.supply.notArmed')}
                  </span>
                  {(ch.ovp || ch.opp || ch.fuse) && (
                    <span className={styles.trip}>
                      {[ch.ovp && t('bench.supply.ovp'), ch.opp && t('bench.supply.opp'), ch.fuse && t('bench.supply.fuse')].filter(Boolean).join(', ')}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          <div className={styles.underChannels}>
            <dl className={styles.strip}>
              <div><dt>{t('bench.supply.master')}</dt><dd>{t(supply.master ? 'bench.panel.on' : 'bench.panel.off')}</dd></div>
            </dl>
            {ageLine}
          </div>
          {!supply.anyLive && <p className={styles.hint}>{t('bench.supply.noLive')}</p>}
        </>
      )}

      <dl className={styles.facts} aria-label={t('bench.log.title')}>
        <div className={styles.wideFact}>
          <dt>{t('bench.log.file')}</dt>
          <dd className={styles.fileName}>{inst.file !== null ? inst.file : '–'}</dd>
        </div>
        <div><dt>{t('bench.log.rows')}</dt><dd data-live="rows" /></div>
        <div data-rate={inst.logging ? 'rows' : 'readings'}><dt>{t(inst.logging ? 'bench.log.rate' : 'bench.log.readRate')}</dt><dd data-live="rate" /></div>
        <div><dt>{t('bench.log.size')}</dt><dd data-live="size" /></div>
        <div><dt>{t('bench.log.perHour')}</dt><dd data-live="perHour" /></div>
      </dl>
      <dl className={styles.strip} data-kind="health">
        <div title={t('bench.log.heldHelp')}><dt>{t('bench.log.held')}</dt><dd data-live="held" /></div>
        <div title={t('bench.log.missedHelp')}><dt>{t('bench.log.missed')}</dt><dd data-live="missed" /></div>
        <div title={t('bench.log.faultsHelp')}><dt>{t('bench.log.faults')}</dt><dd data-live="faults" /></div>
        <div title={t('bench.log.lossesHelp')}><dt>{t('bench.log.losses')}</dt><dd>{inst.losses}</dd></div>
        <div title={t('bench.log.latencyHelp')}><dt>{t('bench.log.latency')}</dt><dd><span data-live="latency" /> <span className={styles.dim} data-live="latencyMax" /></dd></div>
      </dl>

      <div className={styles.actions}>
        {inst.logging ? (
          <Confirm
            label={t('bench.log.stop')}
            className={styles.btn}
            act="stop"
            guard={guardMine}
            question={(time) => t('bench.guard.stop', { time })}
            yes={t('bench.guard.yesStop')}
            no={t('bench.guard.no')}
            onYes={() => run(() => client.stopLog([key]))}
          />
        ) : (
          <button type="button" className={styles.btnPrimary} disabled={!canLog} onClick={() => run(() => client.startLog([key]))}>{t('bench.log.start')}</button>
        )}
        {inst.status === 'connected' && (
          <button type="button" className={styles.btn} title={t('bench.panel.giveHelp')} onClick={() => run(() => client.panel(key, true))}>{t('bench.panel.give')}</button>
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
