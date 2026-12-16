/**
 * L6a: the analyser's waits on its status line (CLAUDE.md "Every wait is shown"), the pattern of
 * components/Fft/FftWait.tsx and the plotter's StatusWait.tsx: the longest-running wait of `inlWaits` in words
 * ("Finding the steps in A… · 12 000 of 141 046 readings · 37 % · about 2 s left"), a bar, "+1 more", and × to
 * cancel. Laid out for the harness but hidden until the oldest wait has run `SHOW_AFTER_MS` (150 ms).
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import { inlWaits } from '../../lib/inl/waits';
import { shownWaits, SHOW_AFTER_MS, type Wait, type WaitCount, type WaitProgress, type WaitWhat } from '../../lib/waits/registry';
import { estimateTimeLeft } from '../../lib/waits/timeLeft';
import { bytesText, countText } from './format';
import s from '../../styles/InlShell.module.css';

const EMPTY: readonly Wait[] = [];
const subscribe = (fn: () => void) => inlWaits.subscribe(fn);
const snapshot = () => inlWaits.list();
const serverSnapshot = () => EMPTY;

export function useInlWaits(): readonly Wait[] {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}

/** What a wait does, without the ending "…". */
export function inlWaitText(t: TFunc, w: WaitWhat): string {
  const name = w.name ?? '';
  if (w.kind === 'read') return t('inl.wait.read', { name, size: bytesText(w.bytes ?? 0) });
  if (w.kind === 'linearity' && w.ref) return t('inl.wait.linearityPair', { name, ref: w.ref });
  if (w.kind === 'pairs' || w.kind === 'clock') return t(`inl.wait.${w.kind}`, { name, ref: w.ref ?? '' });
  if (w.kind === 'part') return t('inl.wait.part', { name: t(`inl.part.${name}`) });
  return t(`inl.wait.${w.kind}`, { name });
}

function countWords(t: TFunc, c: WaitCount | undefined, kind: string): string | null {
  if (!c || !(c.of > 0)) return null;
  if (kind === 'clock') return t('inl.wait.count.edges', { n: countText(c.n), of: countText(c.of) });
  if (c.unit === 'bytes') return t('inl.wait.count.bytes', { n: bytesText(c.n), of: bytesText(c.of) });
  if (c.unit === 'samples') return t('inl.wait.count.samples', { n: countText(c.n), of: countText(c.of) });
  return t('inl.wait.count.items', { n: countText(c.n), of: countText(c.of) });
}

function leftWords(t: TFunc, p: WaitProgress, now: number): string | null {
  const left = estimateTimeLeft(p, now);
  if (!left) return null;
  if (left.unit === 'underMinute') return t('inl.wait.underMinute');
  return t('inl.wait.left', { time: t(left.unit === 's' ? 'inl.wait.seconds' : 'inl.wait.minutes', { n: left.n }) });
}

function useNow(on: boolean): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!on) return undefined;
    setNow(performance.now());
    const id = window.setInterval(() => setNow(performance.now()), 250);
    return () => window.clearInterval(id);
  }, [on]);
  return on ? Math.max(now, typeof performance === 'undefined' ? 0 : performance.now()) : now;
}

export default function InlWait() {
  const { t } = useI18n();
  const list = useInlWaits();
  const now = useNow(list.length > 0);
  if (list.length === 0) return null;
  const shown = shownWaits(list, now, SHOW_AFTER_MS);
  const w = shown[0] ?? list[0];
  const what = inlWaitText(t, w.what);
  const done = w.progress.done;
  const pct = done === null ? null : Math.floor(done * 100);
  const counted = countWords(t, w.progress.count, w.what.kind);
  const left = leftWords(t, w.progress, now);
  const more = list.length - 1;
  const visible = shown.length > 0;
  return (
    <div
      className={s.wait}
      role="status"
      aria-live="polite"
      hidden={!visible}
      data-testid="inl-wait"
      data-kind={w.what.kind}
      data-shown={visible ? 'true' : 'false'}
      data-progress={pct ?? ''}
    >
      <span className={s.waitWhat}>{what}…</span>
      {counted && <span className={s.waitNum}>{counted}</span>}
      {pct !== null && <span className={s.waitNum}>{t('inl.wait.percent', { pct })}</span>}
      {left && <span className={s.waitNum}>{left}</span>}
      {more > 0 && <span className={s.waitNum}>{t('inl.wait.more', { n: more })}</span>}
      {done === null ? <progress className={s.waitBar} aria-label={what} /> : <progress className={s.waitBar} aria-label={what} max={1} value={done} />}
      {w.cancellable && (
        <button type="button" className={s.statusBtn} onClick={() => inlWaits.cancel(w.id)} title={t('inl.wait.cancelTip', { what })} aria-label={t('inl.wait.cancelTip', { what })} data-testid="inl-wait-cancel">
          {t('inl.wait.cancel')}
        </button>
      )}
    </div>
  );
}
