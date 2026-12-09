import { useEffect, useRef, useState } from 'react';
import type { SourceMirror } from '../../lib/serial/mirror';
import type { TFunc } from '../../lib/ui/i18n';
import s from '../../styles/Serial.module.css';
import pp from '../../styles/SerialPorts.module.css';
import { IconClose, IconPanel, IconPlug } from './icons';
import type { SourceEntry } from './types';
import { formatBytes, type PortsApi } from './usePorts';

interface PanelProps {
  t: TFunc;
  open: boolean;
  sources: readonly SourceEntry[];
  states: Readonly<Record<string, string>>;
  active: string | null;
  mirrors: Readonly<Record<string, SourceMirror>>;
  ports: PortsApi;
  hasSerial: boolean;
  onOpen: () => void;
  onActivate: (id: string) => void;
  onClose: (id: string) => void;
  onConnect: () => void;
}

/** A light stays lit this long after the last byte, so a single line still blinks visibly (D29). */
const LIT_MS = 160;
const now = (): number => performance.timeOrigin + performance.now();

/**
 * The left panel's Ports section (S5a2, design.md "The shell"): each source with its state dot, name, "simulated" tag,
 * settings and state in one line, RX/TX activity lights with bytes per second in and out (D29), and the actions its
 * state needs (D16, D52–D55): Reconnect and Stop waiting while waiting, the choice between alike boards, Open again
 * (then Reconnect when the browser forgot it) once closed. Lights and rates are written straight into the DOM by one
 * 100 ms timer, so a busy port never re-renders the panel. Collapsed, the panel is a rail with one button.
 */
export default function PortsPanel({ t, open, sources, states, active, mirrors, ports, hasSerial, onOpen, onActivate, onClose, onConnect }: PanelProps) {
  const listRef = useRef<HTMLUListElement>(null);
  const [firefox, setFirefox] = useState(false);
  useEffect(() => setFirefox(/\bFirefox\//.test(navigator.userAgent)), []);

  // RX/TX lights and rates: one timer for all rows while the panel shows any.
  const mirrorsRef = useRef(mirrors);
  mirrorsRef.current = mirrors;
  const tRef = useRef(t);
  tRef.current = t;
  const live = open && sources.length > 0;
  useEffect(() => {
    if (!live) return;
    const prev = new Map<string, { rx: number; tx: number; at: number }>();
    // A light is lit while bytes are new: from their time, or from the tick that first saw them (a batch can come
    // later than the light would last when the counters ride on the next data, D119).
    const seen = new Map<string, { rx: number; tx: number; rxUntil: number; txUntil: number }>();
    const tick = () => {
      const ul = listRef.current;
      if (!ul) return;
      const at = now();
      for (const li of ul.querySelectorAll<HTMLElement>('li[data-id]')) {
        const id = li.dataset.id!;
        const c = mirrorsRef.current[id]?.counters;
        const rx = li.querySelector<HTMLElement>('[data-light=rx]');
        const tx = li.querySelector<HTMLElement>('[data-light=tx]');
        let sn = seen.get(id);
        if (!sn) seen.set(id, (sn = { rx: c?.rxBytes ?? 0, tx: c?.txBytes ?? 0, rxUntil: 0, txUntil: 0 }));
        if (c) {
          if (c.rxBytes !== sn.rx) sn.rxUntil = Math.max(at, c.lastRx) + LIT_MS;
          if (c.txBytes !== sn.tx) sn.txUntil = Math.max(at, c.lastTx) + LIT_MS;
          sn.rx = c.rxBytes;
          sn.tx = c.txBytes;
        }
        rx?.toggleAttribute('data-on', !!c && (at < sn.rxUntil || (c.lastRx > 0 && at - c.lastRx < LIT_MS)));
        tx?.toggleAttribute('data-on', !!c && (at < sn.txUntil || (c.lastTx > 0 && at - c.lastTx < LIT_MS)));
        if (!c) continue;
        const p = prev.get(id);
        if (!p) prev.set(id, { rx: c.rxBytes, tx: c.txBytes, at });
        else if (at - p.at >= 1000) {
          const dt = (at - p.at) / 1000;
          const rate = li.querySelector<HTMLElement>('[data-rate]');
          if (rate) rate.textContent = tRef.current('serial.port.rate', { rx: formatBytes(Math.max(0, c.rxBytes - p.rx) / dt), tx: formatBytes(Math.max(0, c.txBytes - p.tx) / dt) });
          prev.set(id, { rx: c.rxBytes, tx: c.txBytes, at });
        }
      }
    };
    tick();
    const id = window.setInterval(tick, 100);
    return () => window.clearInterval(id);
  }, [live]);

  if (!open) {
    return (
      <div className={s.rail}>
        <button type="button" className={s.railBtn} onClick={onOpen} aria-label={t('serial.shell.showLeft')} title={t('serial.shell.showLeft')} aria-controls="serial-left-pane" aria-expanded={false}>
          <IconPanel />
        </button>
      </div>
    );
  }
  return (
    <aside className={s.panel} data-testid="serial-ports">
      <div className={`${s.panelHead} ${pp.head}`}>
        <span>{t('serial.ports.title')}</span>
        {hasSerial && (
          <button type="button" className={pp.headBtn} onClick={onConnect} title={t('serial.port.connectTitle')} aria-label={t('serial.port.connect')} data-testid="serial-ports-connect">
            <IconPlug />
            <span aria-hidden="true">+</span>
          </button>
        )}
      </div>
      {sources.length === 0 ? (
        <div className={pp.empty}>
          <p className={s.empty}>{t('serial.ports.none')}</p>
          {hasSerial && (
            <button type="button" className={pp.connect} onClick={onConnect} data-testid="serial-ports-connect-empty">
              <IconPlug />
              {t('serial.port.connect')}
            </button>
          )}
          {hasSerial && firefox && <p className={pp.note}>{t('serial.port.firefox')}</p>}
          {!hasSerial && <p className={pp.note} data-testid="serial-ports-no-serial">{t('serialPhone.noSerialShort')}</p>}
        </div>
      ) : (
        <ul className={s.ports} ref={listRef}>
          {sources.map((src) => {
            const kind = states[src.id] ?? 'closed';
            const st = ports.full[src.id];
            const isPort = src.kind === 'port';
            const reconnect = kind === 'waiting' && st?.kind === 'waiting' && st.reconnect;
            const choices = kind === 'ask' && st?.kind === 'ask' ? st.choices : 0;
            const stateText = kind === 'failed' ? t('serial.port.closed') : kind === 'waiting' ? t('serial.port.waitingFor', { name: src.name }) : t(`serial.state.${kind}`);
            return (
              <li key={src.id} className={pp.row} data-id={src.id} data-active={src.id === active ? '' : undefined} data-state={kind}>
                <button type="button" className={pp.main} onClick={() => onActivate(src.id)} aria-current={src.id === active ? 'true' : undefined} data-testid="serial-port-row" data-id={src.id}>
                  <span className={s.stateDot} data-state={kind} aria-hidden="true" />
                  <span className={pp.name} title={src.name}>
                    <span className={pp.nameText}>{src.name}</span>
                    {src.kind === 'device' && <span className={pp.tag}>{t('serial.start.simulated')}</span>}
                  </span>
                  <span className={pp.line} data-testid="serial-port-state">
                    {src.settings} · {stateText}
                  </span>
                  <span className={pp.traffic}>
                    <span className={pp.light} data-light="rx" title={t('serial.port.rxTitle')} data-testid="serial-rx-light" />
                    <span className={pp.lightLabel}>{t('serial.port.rx')}</span>
                    <span className={pp.light} data-light="tx" data-kind="tx" title={t('serial.port.txTitle')} data-testid="serial-tx-light" />
                    <span className={pp.lightLabel}>{t('serial.port.tx')}</span>
                    <span className={pp.rate} data-rate="" data-testid="serial-port-rate">
                      {t('serial.port.rate', { rx: formatBytes(0), tx: formatBytes(0) })}
                    </span>
                  </span>
                </button>
                <button type="button" className={`${s.railBtn} ${pp.close}`} onClick={() => onClose(src.id)} aria-label={t('serial.term.close', { name: src.name })} title={t('serial.term.close', { name: src.name })} data-testid="serial-port-close">
                  <IconClose />
                </button>
                {isPort && kind === 'waiting' && (
                  <div className={pp.actions}>
                    {reconnect && (
                      <button type="button" className={pp.act} data-primary="" onClick={() => ports.reconnect(src.id)} title={t('serial.port.reconnectTitle')} data-testid="serial-port-reconnect">
                        {t('serial.port.reconnect')}
                      </button>
                    )}
                    <button type="button" className={pp.act} onClick={() => onClose(src.id)} data-testid="serial-port-stop">
                      {t('serial.port.stopWaiting')}
                    </button>
                  </div>
                )}
                {isPort && choices > 0 && (
                  <div className={pp.actions} role="group" aria-label={t('serial.port.ask', { n: choices })}>
                    <span className={pp.askText} title={t('serial.port.askHint')}>{t('serial.port.ask', { n: choices })}</span>
                    {Array.from({ length: choices }, (_, i) => (
                      <button key={i} type="button" className={pp.act} onClick={() => ports.choose(src.id, i)} title={t('serial.port.askHint')} data-testid="serial-port-choice" data-index={i}>
                        {t('serial.port.choice', { n: i + 1 })}
                      </button>
                    ))}
                  </div>
                )}
                {isPort && (kind === 'closed' || kind === 'failed') && (
                  <div className={pp.actions}>
                    {ports.needsGrant[src.id] ? (
                      <button type="button" className={pp.act} data-primary="" onClick={() => ports.reconnect(src.id)} title={t('serial.port.reconnectTitle')} data-testid="serial-port-reconnect">
                        {t('serial.port.reconnect')}
                      </button>
                    ) : (
                      <button type="button" className={pp.act} data-primary="" onClick={() => void ports.reopen(src.id)} title={t('serial.port.openAgainTitle')} data-testid="serial-port-open-again">
                        {t('serial.port.openAgain')}
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}
