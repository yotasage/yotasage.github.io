import { useEffect, useState, useSyncExternalStore } from 'react';
import { waits } from './waits';
import { SHOW_AFTER_MS, shownWaits, type Wait } from '../../lib/waits/registry';
import { estimateTimeLeft } from '../../lib/waits/timeLeft';
import type { TFunc } from '../../lib/ui/i18n';
import shell from '../../styles/PlotterShell.module.css';

const EMPTY: readonly Wait[] = [];
const subscribe = (fn: () => void) => waits.subscribe(fn);
const snapshot = () => waits.list();
const serverSnapshot = () => EMPTY;

function whatText(t: TFunc, w: Wait): string {
  if (w.what.kind === 'open') return t('serial.wait.open', { name: w.what.name ?? '' });
  if (w.what.kind === 'lines') return t('serial.wait.lines');
  if (w.what.kind === 'find') return t('serialSend.wait.find');
  if (w.what.kind === 'filter') return t('serialSend.wait.filter');
  if (w.what.kind === 'trial') return t('serialLoggers.wait.trial');
  if (w.what.kind === 'history') return t('serialLoggers.wait.history');
  if (w.what.kind === 'copy') return t('serialSelect.wait.copy');
  if (w.what.kind.startsWith('logs.')) return t(`serialLogs.wait.${w.what.kind.slice(5)}`, { name: w.what.name ?? '' });
  if (w.what.kind === 'values') return t('serialValues.wait.suggest');
  if (w.what.kind === 'files.read') return t('serialFiles.wait', { name: w.what.name ?? '' });
  if (w.what.kind.startsWith('session.')) return t(`serialSession.wait.${w.what.kind.slice(8)}`, { name: w.what.name ?? '' });
  return t('serial.wait.engine');
}

/**
 * The status line's wait ("Every wait is shown", after the plotter's StatusWait): the longest-running wait's words
 * once it has run 150 ms, its share and time left when counted, a thin bar, and "+n" for the others.
 */
export default function SerialWait({ t }: { t: TFunc }) {
  const list = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const [now, setNow] = useState(0);
  const running = list.length > 0;
  useEffect(() => {
    if (!running) return undefined;
    setNow(performance.now());
    const id = setInterval(() => setNow(performance.now()), Math.min(250, SHOW_AFTER_MS));
    return () => clearInterval(id);
  }, [running]);
  const at = running ? Math.max(now, performance.now()) : now;
  const shown = shownWaits(list, at);
  const top = shown[0];
  if (!top) return null;
  const done = top.progress.done;
  const pct = done === null ? null : Math.floor(done * 100);
  const left = estimateTimeLeft(top.progress, at);
  const leftText = !left ? null : left.unit === 's' ? t('serial.wait.left.s', { n: left.n }) : left.unit === 'min' ? t('serial.wait.left.min', { n: left.n }) : t('serial.wait.left.under');
  return (
    <span className={shell.statusWait} role="status" aria-label={t('serial.wait.region')} data-testid="serial-status-wait" data-kind={top.what.kind}>
      <span className={shell.statusWaitWhat}>{whatText(t, top)}</span>
      {pct !== null && <span className={shell.statusWaitNum}>{`${pct} %`}</span>}
      {leftText && <span className={shell.statusWaitNum}>{leftText}</span>}
      <progress className={shell.statusWaitBar} max={1} value={done ?? undefined} aria-hidden="true" />
      {shown.length > 1 && <span className={shell.statusWaitNum}>{`+${shown.length - 1}`}</span>}
    </span>
  );
}
