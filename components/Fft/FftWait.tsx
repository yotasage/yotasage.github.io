/**
 * O3c: the FFT tool's waits on the page (the owner's rule, CLAUDE.md "Every wait is shown": what runs in plain words,
 * how far it is and about how long is left; waits under `SHOW_AFTER_MS` show nothing). `FftWaitBar` is a floating
 * status pill at the bottom of the viewport (so a wait never moves the page): the longest-running wait of
 * lib/fft/waits.ts ("Computing the Welch spectrum of C3 · segment 12 of 73 · 16 % · about 2 s left"), a bar, "+1 more"
 * when several run and × where it can be cancelled. The time left is lib/waits/timeLeft.ts's, the plotter's estimate.
 * `fftWaitText` and `useFftWaits` also serve the "Coherent setup…" panel's status.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import { fftWaits } from '../../lib/fft/waits';
import { shownWaits, SHOW_AFTER_MS, type Wait, type WaitCount, type WaitProgress, type WaitWhat } from '../../lib/waits/registry';
import { estimateTimeLeft } from '../../lib/waits/timeLeft';
import styles from '../../styles/Fft.module.css';

const EMPTY: readonly Wait[] = [];
const subscribe = (fn: () => void) => fftWaits.subscribe(fn);
const snapshot = () => fftWaits.list();
const serverSnapshot = () => EMPTY;

/** The FFT tool's waits as React state. */
export function useFftWaits(): readonly Wait[] {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}

/** Bytes as kB, MB or GB with three figures ("40.0 MB"). */
export function bytesText(n: number): string {
  if (n < 1e3) return `${Math.round(n)} B`;
  const [v, u] = n < 1e6 ? [n / 1e3, 'kB'] : n < 1e9 ? [n / 1e6, 'MB'] : [n / 1e9, 'GB'];
  return `${v.toFixed(v < 10 ? 1 : 0)} ${u}`;
}

/** A count in words: "4 800" (a narrow space between thousands), "2.10 M" from 1 M on. */
export function countText(n: number): string {
  if (n >= 1e6) return `${(n / 1e6).toFixed(n < 1e7 ? 2 : 1)} M`;
  return String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ' ');
}

/** What a wait is doing, without the ending "…". */
export function fftWaitText(t: TFunc, w: WaitWhat): string {
  const name = w.name ?? '';
  const size = bytesText(w.bytes ?? 0);
  switch (w.kind) {
    case 'receive':
      return w.name ? t('fft.wait.receiveOf', { name, size }) : t('fft.wait.receive');
    case 'read':
      return (w.count ?? 1) > 1 ? t('fft.wait.readOf', { name, size, index: w.index ?? 1, count: w.count ?? 1 }) : t('fft.wait.read', { name, size });
    case 'analysis':
      if (w.model === 'dft') return t('fft.wait.dft', { name, n: countText(w.samples ?? 0) });
      return t(w.model === 'czt' ? 'fft.wait.czt' : 'fft.wait.welch', { name });
    default:
      return t('fft.coh.computing').replace(/…$/, '');
  }
}

/** What a wait counted, in words ("segment 12 of 73", "12.0 MB of 40.0 MB"), or null. */
export function fftCountText(t: TFunc, c: WaitCount | undefined): string | null {
  if (!c || !(c.of > 0)) return null;
  if (c.unit === 'bytes') return t('fft.wait.count.bytes', { n: bytesText(c.n), of: bytesText(c.of) });
  if (c.unit === 'segments' || c.unit === 'stages' || c.unit === 'samples') return t(`fft.wait.count.${c.unit}`, { n: countText(c.n), of: countText(c.of) });
  return null;
}

/** The time left of `p` at `now` in words ("about 5 s left"), or null (not countable or not steady yet). */
export function fftLeftText(t: TFunc, p: WaitProgress, now: number): string | null {
  const left = estimateTimeLeft(p, now);
  if (!left) return null;
  if (left.unit === 'underMinute') return t('fft.wait.underMinute');
  return t('fft.wait.left', { time: t(left.unit === 's' ? 'fft.wait.seconds' : 'fft.wait.minutes', { n: left.n }) });
}

/** A clock that ticks every 250 ms while `on` (the time left counts down; a wait turns shown at `SHOW_AFTER_MS`). */
export function useWaitNow(on: boolean): number {
  const [now, setNow] = useState(() => (typeof performance === 'undefined' ? 0 : performance.now()));
  useEffect(() => {
    if (!on) return undefined;
    setNow(performance.now());
    const id = window.setInterval(() => setNow(performance.now()), 250);
    return () => window.clearInterval(id);
  }, [on]);
  return on ? Math.max(now, typeof performance === 'undefined' ? 0 : performance.now()) : now;
}

/**
 * The floating status of the FFT tool's waits. Laid out (for the harness's `data-*`) but hidden until the oldest wait
 * has run `SHOW_AFTER_MS`; `role=status`, so a screen reader hears it once.
 */
export function FftWaitBar() {
  const { t } = useI18n();
  const list = useFftWaits();
  const now = useWaitNow(list.length > 0);
  if (list.length === 0) return null;
  const shown = shownWaits(list, now, SHOW_AFTER_MS);
  const w = shown[0] ?? list[0];
  const what = fftWaitText(t, w.what);
  const done = w.progress.done;
  const pct = done === null ? null : Math.floor(done * 100);
  const counted = fftCountText(t, w.progress.count);
  const left = fftLeftText(t, w.progress, now);
  const more = list.length - 1;
  const visible = shown.length > 0;
  return (
    <div
      className={styles.waitBar}
      role="status"
      aria-live="polite"
      aria-busy="true"
      hidden={!visible}
      data-testid="fft-wait"
      data-kind={w.what.kind}
      data-shown={visible ? 'true' : 'false'}
      data-progress={pct ?? ''}
      data-left={left ?? ''}
      data-count-text={counted ?? ''}
      data-waits={list.length}
    >
      <div className={styles.waitText}>
        <span className={styles.waitWhat} data-testid="fft-wait-what">{what}…</span>
        {counted && <span className={styles.waitMeta}>{counted}</span>}
        {pct !== null && <span className={styles.waitMeta}>{t('fft.wait.percent', { pct })}</span>}
        {left && <span className={styles.waitMeta} data-testid="fft-wait-left">{left}</span>}
        {more > 0 && (
          <span className={styles.waitMeta} title={t('fft.wait.moreTip', { list: list.filter((x) => x !== w).map((x) => fftWaitText(t, x.what)).join('; ') })}>
            {t('fft.wait.more', { n: more })}
          </span>
        )}
        {w.cancellable && (
          <button type="button" className={styles.waitCancel} onClick={() => fftWaits.cancel(w.id)} title={t('fft.wait.cancelTip', { what })} aria-label={t('fft.wait.cancelTip', { what })} data-testid="fft-wait-cancel">
            ×
          </button>
        )}
      </div>
      {done === null ? <progress className={styles.waitProgress} aria-label={what} /> : <progress className={styles.waitProgress} aria-label={what} max={1} value={done} />}
    </div>
  );
}
