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
export default function Busy({ busy, bytes = false, about, after = 0, label }: { busy: BusyView } & Extra) {
  const { t } = useI18n();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    const wait = busy.since + after - Date.now();
    const once = wait > 0 ? setTimeout(() => setNow(Date.now()), wait + 5) : null;
    return () => { clearInterval(id); if (once !== null) clearTimeout(once); };
  }, [busy.since, after]);
  if (after > 0 && now - busy.since < after) return null;
  const elapsed = Math.max(0, (now - busy.since) / 1000);
  const counted = busy.total > 0;
  const n = bytes ? fmtBytes : (v: number) => v;
  return (
    <p className={styles.busy} role="status" data-testid="bench-busy" data-what={busy.what}>
      <span className={styles.spinner} aria-hidden="true" />
      <span>
        {t(label ?? `bench.busy.${busy.what}`)}{about !== undefined && <> {about}</>}…
        {counted && <> {t('bench.busy.count', { done: n(busy.done), total: n(busy.total) })}</>}
        {elapsed >= 1 && <> · {t('bench.busy.elapsed', { s: Math.floor(elapsed) })}</>}
        {counted && busy.done > 0 && busy.done < busy.total && elapsed >= 1 && (
          <> · {t('bench.busy.left', { s: Math.max(1, Math.round((elapsed * (busy.total - busy.done)) / busy.done)) })}</>
        )}
      </span>
      {counted && <progress className={styles.progress} value={busy.done} max={busy.total} />}
    </p>
  );
}
