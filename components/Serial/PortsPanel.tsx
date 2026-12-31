import { useEffect, useRef, useState } from 'react';
import type { SourceMirror } from '../../lib/serial/mirror';
import type { TFunc } from '../../lib/ui/i18n';
import { deviceShort } from '../../lib/serial/simPorts';
import s from '../../styles/Serial.module.css';
import pp from '../../styles/SerialPorts.module.css';
import { IconClose, IconPanelSide, IconPlug } from './icons';
import { LIT_MS, onLightTick } from './lightTimer';
import { FoldHead, PortsLights } from './SectionFold';
import type { SourceEntry } from './types';
import { formatBytes } from '../../lib/logging/page/bytes';
import type { PortsApi } from './usePorts';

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
  /** U1a (R21, D350): the section folded to its header, which then shows all ports' lights and the open count. */
  folded: boolean;
  onFold: (fold: boolean) => void;
}

const now = (): number => performance.timeOrigin + performance.now();

/**
 * The left panel's Ports section (S5a2, design.md "The shell"): each source with its state dot, name, "simulated" tag,
 * settings and state in one line, RX/TX activity lights with bytes per second in and out (D29), and the actions its
 * state needs (D16, D52–D55): Reconnect and Stop waiting while waiting, the choice between alike boards, Open again
 * (then Reconnect when the browser forgot it) once closed. Lights and rates are written straight into the DOM by one
 * 100 ms timer (lightTimer.ts, shared with the Loggers header), so a busy port never re-renders the panel. Collapsed,
 * the panel is a rail with one button. Folded (U1a, R21), it is its header with RX and TX of all ports together and the
 * open count, lit by the same tick. U4a (R20, D441–D444): an open port or example has DTR and RTS toggles (a shortcut
 * to the Inspector's Signals, showing the state the worker reports, read by the same tick) and Pause or Resume; a
 * paused source says so on its row (a ring for its dot, "paused" in its line).
 */
export default function PortsPanel({ t, open, sources, states, active, mirrors, ports, hasSerial, onOpen, onActivate, onClose, onConnect, folded, onFold }: PanelProps) {
  const listRef = useRef<HTMLUListElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const sourcesRef = useRef(sources);
  sourcesRef.current = sources;
  const [firefox, setFirefox] = useState(false);
  /** U4a: DTR (1) and RTS (2) of each source as the worker last reported them; the tick sets it only on a change. */
  const [sig, setSig] = useState<Readonly<Record<string, number>>>({});
  const sigRef = useRef(sig);
  sigRef.current = sig;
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
      const at = now();
      const rows = new Map<string, HTMLElement>();
      for (const li of listRef.current?.querySelectorAll<HTMLElement>('li[data-id]') ?? []) rows.set(li.dataset.id!, li);
      let anyRx = false;
      let anyTx = false;
      let bits: Record<string, number> | null = null;
      for (const src of sourcesRef.current) {
        const id = src.id;
        const c = mirrorsRef.current[id]?.counters;
        if (c) {
          const v = (c.dtr ? 1 : 0) | (c.rts ? 2 : 0);
          if (sigRef.current[id] !== v) (bits ??= { ...sigRef.current })[id] = v;
        }
        let sn = seen.get(id);
        if (!sn) seen.set(id, (sn = { rx: c?.rxBytes ?? 0, tx: c?.txBytes ?? 0, rxUntil: 0, txUntil: 0 }));
        if (c) {
          if (c.rxBytes !== sn.rx) sn.rxUntil = Math.max(at, c.lastRx) + LIT_MS;
          if (c.txBytes !== sn.tx) sn.txUntil = Math.max(at, c.lastTx) + LIT_MS;
          sn.rx = c.rxBytes;
          sn.tx = c.txBytes;
        }
        const rxOn = !!c && (at < sn.rxUntil || (c.lastRx > 0 && at - c.lastRx < LIT_MS));
        const txOn = !!c && (at < sn.txUntil || (c.lastTx > 0 && at - c.lastTx < LIT_MS));
        anyRx ||= rxOn;
        anyTx ||= txOn;
        const li = rows.get(id);
        if (!li) {
          // folded: the rate starts again from the next tick that shows the row
          prev.delete(id);
          continue;
        }
        li.querySelector<HTMLElement>('[data-light=rx]')?.toggleAttribute('data-on', rxOn);
        li.querySelector<HTMLElement>('[data-light=tx]')?.toggleAttribute('data-on', txOn);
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
      if (bits) setSig(bits);
      const head = headRef.current;
      head?.querySelector<HTMLElement>('[data-light=rx]')?.toggleAttribute('data-on', anyRx);
      head?.querySelector<HTMLElement>('[data-light=tx]')?.toggleAttribute('data-on', anyTx);
    };
    return onLightTick(tick);
  }, [live]);

  if (!open) {
    return (
      <div className={s.rail}>
        <button type="button" className={s.railBtn} onClick={onOpen} aria-label={t('serial.shell.showLeft')} title={t('serial.shell.showLeft')} aria-controls="serial-left-pane" aria-expanded={false}>
          <IconPanelSide x={6} />
        </button>
      </div>
    );
  }
  return (
    <aside className={`${s.panel} ${s.foldable}`} data-testid="serial-ports" data-folded={folded ? '' : undefined}>
      <div ref={headRef} className={`${s.panelHead} ${pp.head}`}>
        <FoldHead
          title={t('serial.ports.title')}
          folded={folded}
          onFold={onFold}
          testId="serial-ports-fold"
          controls="serial-ports-body"
          summary={<PortsLights t={t} open={sources.reduce((n, x) => n + (states[x.id] === 'open' ? 1 : 0), 0)} />}
        />
        {hasSerial && (
          <button type="button" className={pp.headBtn} onClick={onConnect} title={t('serial.port.connectTitle')} aria-label={t('serial.port.connect')} data-testid="serial-ports-connect">
            <IconPlug />
            <span aria-hidden="true">+</span>
          </button>
        )}
      </div>
      {folded ? null : sources.length === 0 ? (
        <div className={pp.empty} id="serial-ports-body">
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
        <ul className={s.ports} ref={listRef} id="serial-ports-body">
          {sources.map((src) => {
            const kind = states[src.id] ?? 'closed';
            const st = ports.full[src.id];
            const isPort = src.kind === 'port';
            const reconnect = kind === 'waiting' && st?.kind === 'waiting' && st.reconnect;
            const choices = kind === 'ask' && st?.kind === 'ask' ? st.choices : 0;
            const held = !!ports.paused[src.id];
            const stateText = kind === 'failed' ? t('serial.port.closed') : kind === 'waiting' ? t('serial.port.waitingFor', { name: src.name }) : held && kind === 'open' ? t('serial.port.pausedState') : t(`serial.state.${kind}`);
            const ctl = src.kind !== 'file' && (kind === 'open' || held);
            const c = mirrors[src.id]?.counters;
            const bits = sig[src.id] ?? (c ? (c.dtr ? 1 : 0) | (c.rts ? 2 : 0) : 3);
            // W2 (R37, D662): a simulated port's name (SCOM1) with the device's own name beside it
            const dev = src.kind === 'device' && src.device ? t(`serial.dev.${src.device}`) : '';
            return (
              <li key={src.id} className={pp.row} data-id={src.id} data-active={src.id === active ? '' : undefined} data-state={kind} data-paused={held ? '' : undefined}>
                <button type="button" className={pp.main} onClick={() => onActivate(src.id)} aria-current={src.id === active ? 'true' : undefined} data-testid="serial-port-row" data-id={src.id}>
                  <span className={`${s.stateDot} ${pp.pausedDot}`} data-state={held && kind === 'open' ? 'paused' : kind} aria-hidden="true" />
                  <span className={pp.name} title={dev ? t('serial.port.simTitle', { name: src.name, device: dev }) : src.name}>
                    <span className={pp.nameText} data-testid="serial-port-name">{src.name}{dev && <span className={pp.devName}> · {deviceShort(t, src.device!)}</span>}</span>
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
                {ctl && (
                  <div className={pp.ctls} role="group" aria-label={t('serial.port.ctlGroup', { name: src.name })}>
                    {kind === 'open' &&
                      (['dtr', 'rts'] as const).map((k, i) => {
                        const on = (bits & (i + 1)) !== 0;
                        return (
                          <button key={k} type="button" className={pp.sig} aria-pressed={on} onClick={() => ports.setOut(src.id, { [k]: !on })} title={t(`serial.port.${k}Title`, { state: t(on ? 'serial.port.on' : 'serial.port.off').toLowerCase() })} data-testid={`serial-row-${k}`}>
                            {k.toUpperCase()}
                          </button>
                        );
                      })}
                    <button type="button" className={pp.sig} data-primary={held ? '' : undefined} onClick={() => ports.pause(src.id, !held)} title={t(held ? 'serial.port.resumeTitle' : 'serial.port.pauseTitle', { name: src.name })} data-testid="serial-row-pause">
                      {t(held ? 'serial.port.resume' : 'serial.port.pause')}
                    </button>
                  </div>
                )}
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
