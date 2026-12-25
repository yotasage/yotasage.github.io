import React, { useEffect, useState } from 'react';
import type { BusyView } from '../../lib/bench/worker/protocol';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';
import { fmtBytes } from './live';

/** K4: what a wait of bytes is about (the file's name) and the delay before it shows (short waits show nothing). */
interface Extra {
  /** Done and total are bytes (the folder's copy, D78). */
  bytes?: boolean;
  /** Said after the wait's words, such as the file's name. */
  about?: string;
  /** Shown only once the wait has lasted this long, ms (0: at once). */
  after?: number;
  /** M6a: a word key said instead of the wait's own (a `clocks` wait that sets rather than measures). */
  label?: string;
}

/**
 * One wait of the worker, shown (every wait is shown): what it is doing, how far where it can be counted, the time
 * so far and, from the rate so far, about how long is left. It ticks by itself once a second while it is on screen.
 */
export default function Busy({ busy, bytes = false, about, after: afterOwn = 0, label }: { busy: BusyView } & Extra) {
  const { t } = useI18n();
  // M6b: a read from a meter is counted in bytes of an estimate, with its rate; both of its waits show after 150 ms
  // wherever they are drawn (the card, the bench view's front, the files section), and a cancelled read says that
  // it waits for the meter to finish sending.
  const stick = busy.what === 'stick';
  const after = stick || busy.what === 'stick-list' ? Math.max(afterOwn, 150) : afterOwn;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    const wait = busy.since + after - Date.now();
    const once = wait > 0 ? setTimeout(() => setNow(Date.now()), wait + 5) : null;
    return () => { clearInterval(id); if (once !== null) clearTimeout(once); };
  }, [busy.since, after]);
  if (after > 0 && now - busy.since < after) return null;
  // The interval moves `now` once a second; a state between its ticks counts from the time it is drawn.
  const elapsed = Math.max(0, (Math.max(now, Date.now()) - busy.since) / 1000);
  const counted = busy.total > 0;
  const n = bytes || stick ? fmtBytes : (v: number) => v;
  return (
    <p className={styles.busy} role="status" data-testid="bench-busy" data-what={busy.what} data-cancelling={busy.cancelling === true ? "" : undefined}>
      <span className={styles.spinner} aria-hidden="true" />
      <span>
        {t(busy.cancelling === true ? 'bench.busy.stickCancelling' : label ?? `bench.busy.${busy.what}`)}{about !== undefined && <> {about}</>}…
        {counted && <> {t(stick ? 'bench.busy.countAbout' : 'bench.busy.count', { done: n(busy.done), total: n(busy.total) })}</>}
        {elapsed >= 1 && <> · {t('bench.busy.elapsed', { s: Math.floor(elapsed) })}</>}
        {stick && elapsed >= 1 && busy.done > 0 && <> · <span data-rate="">{t('bench.busy.rate', { rate: fmtBytes(busy.done / elapsed) })}</span></>}
        {counted && busy.done > 0 && busy.done < busy.total && elapsed >= 1 && (
          <> · {t('bench.busy.left', { s: Math.max(1, Math.round((elapsed * (busy.total - busy.done)) / busy.done)) })}</>
        )}
      </span>
      {counted && <progress className={styles.progress} value={busy.done} max={busy.total} />}
    </p>
  );
}
