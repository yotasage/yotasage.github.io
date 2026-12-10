import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { SourceMirror } from '../../lib/serial/mirror';
import { TimeFormatter } from '../../lib/serial/view/time';
import type { TFunc } from '../../lib/ui/i18n';
import s from '../../styles/Serial.module.css';
import pp from '../../styles/SerialPorts.module.css';
import { lineCount } from './counts';
import SerialWait from './SerialWait';
import type { SourceEntry } from './types';

interface StatusProps {
  t: TFunc;
  entry: SourceEntry | null;
  mirror: SourceMirror | null;
  engine: 'worker' | 'local' | null;
  stalled: boolean;
  onRestart: () => void;
  message: { text: string; kind: 'info' | 'error' } | null;
  frozen: boolean;
  /** S5a2: the port chip opens the Inspector's port section (design.md "One home per control"). */
  onPort?: () => void;
  /** S5c3: the keep-awake chip while a logger runs (D11). */
  extra?: ReactNode;
  /** S6c2: how many loggers run (ux.md "Leaving", D11), always said while any does; the chip opens the Loggers panel. */
  loggers?: number;
  /**
   * S6d2 (D324): the source's state as the page heard it (`states[active]`, from the client's 'state' events): a change
   * reads the mirror at once, so the port chip never says "closed · 0 lines" for up to a tick (or longer, while the
   * page is busy starting) after the port opened.
   */
  state?: string;
  onLoggers?: () => void;
  /** U4a (D440): the source in view has its reading paused (the port chip says "paused"). */
  paused?: boolean;
}

interface Snap {
  lines: number;
  rate: number;
  eol: string | null;
  oldest: number;
  state: string;
  failed: string;
}

const CLOCK = new TimeFormatter({ form: 'absolute', decimals: 0 });
const EOL: Record<string, string> = { '\r\n': 'CRLF', '\n': 'LF', '\r': 'CR', crlf: 'CRLF', lf: 'LF', cr: 'CR' };

/**
 * The status line (design.md "The shell", S5a1's part): the port in view with its state and settings, lines kept and
 * lines per second, the line end found, the oldest line's time once lines were dropped (D31), Frozen, a message, the
 * running wait, and the engine's state (on the page when no worker could be made; Restart when it stalls, D65). It
 * reads the mirror twice a second, never per batch.
 */
export default function SerialStatusLine({ t, entry, mirror, engine, stalled, onRestart, message, frozen, onPort, extra, loggers = 0, onLoggers, state, paused = false }: StatusProps) {
  const [snap, setSnap] = useState<Snap | null>(null);
  const samples = useRef<{ end: number; at: number }[]>([]);
  // the rate's samples belong to one mirror; a state change keeps them
  useEffect(() => {
    samples.current = [];
  }, [mirror]);
  useEffect(() => {
    if (!mirror) {
      setSnap(null);
      return undefined;
    }
    const read = () => {
      const now = performance.now();
      // Lines per second over the last 3 s (a 1 line/s device reads 1, not 0 and 2 by turns).
      const q = samples.current;
      q.push({ end: mirror.end, at: now });
      while (q.length > 7) q.shift();
      const a = q[0];
      const rate = q.length > 1 && now > a.at ? ((mirror.end - a.end) * 1000) / (now - a.at) : 0;
      const st = mirror.state;
      setSnap({
        lines: mirror.size,
        rate: Math.max(0, rate),
        eol: mirror.counters?.lineEnd ?? null,
        oldest: mirror.first > 0 ? mirror.oldest : NaN,
        state: st.kind,
        failed: st.kind === 'failed' ? st.message : '',
      });
    };
    read();
    const id = setInterval(read, 500);
    return () => clearInterval(id);
  }, [mirror, state]);

  const eol = snap?.eol ? EOL[snap.eol] ?? snap.eol : null;
  const held = paused && snap?.state === 'open';
  return (
    <>
      <span className={s.statusLeft}>
        {entry && snap ? (
          <>
            <button type="button" className={`${s.chip} ${pp.chipBtn} ${s.portChip}`} data-testid="serial-status-port" onClick={onPort} title={t('serial.port.chipTitle')}>
              <span className={`${s.stateDot} ${pp.pausedDot}`} data-state={held ? 'paused' : snap.state} aria-hidden="true" />
              <b className={s.statusName}>{entry.name}</b>
              <span className={s.statusSettings}>{entry.settings}</span>
              <span data-testid="serial-status-state">{snap.state === 'failed' ? t('serial.state.failed', { message: snap.failed }) : held ? t('serial.port.pausedState') : t(`serial.state.${snap.state}`)}</span>
            </button>
            <span className={s.chip} data-testid="serial-status-lines">{lineCount(t, snap.lines)}</span>
            {entry.kind !== 'file' && (
              <span className={`${s.chip} ${s.rateChip}`} data-testid="serial-status-rate">
                {Math.round(snap.rate) === 1 ? t('serial.status.rate1') : t('serial.status.rate', { n: Math.round(snap.rate).toLocaleString() })}
              </span>
            )}
            {eol && <span className={s.chip}>{t('serial.status.lineEnd', { eol })}</span>}
            {snap.oldest === snap.oldest && (
              <span className={s.chip} title={t('serial.status.oldestTitle')} data-testid="serial-status-oldest">
                {t('serial.status.oldest', { t: CLOCK.absolute(snap.oldest) })}
              </span>
            )}
            {frozen && <span className={s.chip}><b>{t('serial.status.frozen')}</b></span>}
          </>
        ) : (
          <span className={s.message}>{t('serial.status.ready')}</span>
        )}
        {message && (
          <span className={s.message} data-kind={message.kind} role={message.kind === 'error' ? 'alert' : 'status'} data-testid="serial-status-message">
            {message.text}
          </span>
        )}
      </span>
      <SerialWait t={t} />
      <span className={s.statusRight}>
        {loggers > 0 && (
          <button type="button" className={`${s.chip} ${pp.chipBtn}`} onClick={onLoggers} title={t('serial.status.loggersTitle')} data-testid="serial-status-loggers" data-n={loggers}>
            <span className={s.runDot} aria-hidden="true" />
            {loggers === 1 ? t('serial.status.loggers1') : t('serial.status.loggers', { n: loggers })}
          </button>
        )}
        {extra}
        {stalled && (
          <>
            <span className={s.message} data-kind="error">{t('serial.status.stalled')}</span>
            <button type="button" className={s.statusAction} onClick={onRestart} data-testid="serial-restart">{t('serial.status.restart')}</button>
          </>
        )}
        {engine === 'local' && <span className={s.chip} title={t('serial.status.localTitle')}>{t('serial.status.local')}</span>}
      </span>
    </>
  );
}
