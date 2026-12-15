import React, { memo, useEffect, useLayoutEffect, useRef } from 'react';
import type { BenchClient } from '../../lib/bench/worker/client';
import type { BusyView, InstrumentView } from '../../lib/bench/worker/protocol';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';
import Busy from './Busy';
import { fmtBytes, fmtCount, fmtShort, fmtValue, type LiveBus, LiveWriter, unitOf } from './live';

interface Props {
  inst: InstrumentView;
  busy: readonly BusyView[];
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

/**
 * One instrument (D7): identity, lifecycle in plain words, the live reading, its settings as read (never set: D8),
 * logging numbers and its own buttons. Rendered again only when a snapshot arrives (the structure changed); the
 * numbers that move are written through `LiveWriter` into the empty `data-live` elements.
 */
function InstrumentPanel({ inst, busy, bus, client, run }: Props) {
  const { t } = useI18n();
  const root = useRef<HTMLElement | null>(null);
  const writer = useRef<LiveWriter | null>(null);
  if (writer.current === null) writer.current = new LiveWriter();
  const paint = useRef<() => void>(() => {});

  const meter = inst.meter;
  const supply = inst.supply;
  const key = inst.key;
  const live = LIVE_STATES.has(inst.status);

  paint.current = () => {
    const w = writer.current as LiveWriter;
    const l = bus.live.get(key);
    if (l === undefined) {
      w.set('value', '–');
      w.set('age', t('bench.panel.noReading'));
      return;
    }
    if (meter !== null) {
      w.set('value', l.t === 0 ? '–' : l.value !== null && Number.isFinite(l.value) ? fmtValue(l.value as number) : t('bench.panel.overRange'));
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
    w.set('age', l.t === 0 ? t('bench.panel.noReading') : t('bench.panel.ago', { s: Math.max(0, (Date.now() - l.t) / 1000).toFixed(1) }));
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

  return (
    <article className={styles.panel} data-status={inst.status} data-logging={inst.logging ? '' : undefined} ref={root} data-testid="bench-panel">
      <header className={styles.panelHead}>
        <h3 className={styles.panelTitle}>{inst.model}</h3>
        {inst.simulated && <span className={styles.simBadge}>{t('bench.sim.badge')}</span>}
        <span className={styles.ident}>
          {t('bench.panel.serial')} <b>{inst.serial}</b>
          {inst.firmware !== '' && <> · {t('bench.panel.firmware')} {inst.firmware}</>}
        </span>
      </header>

      <p className={styles.status} role="status">
        <span className={styles.dot} aria-hidden="true" />
        {t(`bench.status.${inst.status}`)}
        {inst.message !== '' && <span className={styles.statusMessage}> ({inst.message})</span>}
      </p>
      {mine.map((b) => <Busy key={b.id} busy={b} />)}

      {meter !== null && (
        <>
          <p className={styles.reading}>
            <span data-live="value" className={styles.value} />
            <span className={styles.unit}>{unit}</span>
          </p>
          <dl className={styles.facts}>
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
          <dl className={styles.facts}>
            <div><dt>{t('bench.supply.master')}</dt><dd>{t(supply.master ? 'bench.panel.on' : 'bench.panel.off')}</dd></div>
          </dl>
          {!supply.anyLive && <p className={styles.hint}>{t('bench.supply.noLive')}</p>}
        </>
      )}

      <dl className={styles.facts} aria-label={t('bench.log.title')}>
        <div className={styles.wideFact}>
          <dt>{t('bench.log.title')}</dt>
          <dd>
            <b className={inst.logging ? styles.logOn : undefined}>{t(inst.logging ? 'bench.log.on' : 'bench.log.off')}</b>
            {inst.file !== null && <> · <span className={styles.fileName}>{inst.file}</span></>}
          </dd>
        </div>
        <div><dt>{t('bench.log.rows')}</dt><dd data-live="rows" /></div>
        <div data-rate={inst.logging ? 'rows' : 'readings'}><dt>{t(inst.logging ? 'bench.log.rate' : 'bench.log.readRate')}</dt><dd data-live="rate" /></div>
        <div><dt>{t('bench.log.size')}</dt><dd data-live="size" /></div>
        <div><dt>{t('bench.log.perHour')}</dt><dd data-live="perHour" /></div>
        <div><dt>{t('bench.log.held')}</dt><dd data-live="held" /></div>
        <div><dt>{t('bench.log.missed')}</dt><dd data-live="missed" /></div>
        <div><dt>{t('bench.log.faults')}</dt><dd data-live="faults" /></div>
        <div><dt>{t('bench.log.losses')}</dt><dd>{inst.losses}</dd></div>
        <div><dt>{t('bench.log.latency')}</dt><dd><span data-live="latency" /> <span className={styles.dim} data-live="latencyMax" /></dd></div>
        <div><dt>{t('bench.log.last')}</dt><dd data-live="age" /></div>
      </dl>

      <div className={styles.actions}>
        {inst.logging ? (
          <button type="button" className={styles.btn} onClick={() => run(() => client.stopLog([key]))}>{t('bench.log.stop')}</button>
        ) : (
          <button type="button" className={styles.btnPrimary} disabled={!canLog} onClick={() => run(() => client.startLog([key]))}>{t('bench.log.start')}</button>
        )}
        {inst.status === 'connected' && (
          <button type="button" className={styles.btn} onClick={() => run(() => client.panel(key, true))}>{t('bench.panel.give')}</button>
        )}
        {inst.status === 'paused' && (
          <button type="button" className={styles.btnPrimary} onClick={() => run(() => client.panel(key, false))}>{t('bench.panel.take')}</button>
        )}
        {live && (
          <button type="button" className={styles.btn} onClick={() => run(() => client.disconnect(key))}>{t('bench.panel.disconnect')}</button>
        )}
        {inst.status === 'disconnected' && (
          <button type="button" className={styles.btnPrimary} data-act="connect" onClick={() => run(() => client.connect(key))}>{t('bench.panel.connect')}</button>
        )}
        {(inst.status === 'absent' || inst.status === 'disconnected') && !inst.simulated && (
          <button type="button" className={styles.btn} onClick={() => run(() => client.forget(key))}>{t('bench.panel.forget')}</button>
        )}
      </div>
      {(inst.status === 'connected' || inst.status === 'paused') && <p className={styles.hint}>{t('bench.panel.giveHelp')}</p>}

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
