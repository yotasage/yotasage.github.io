import React, { useEffect, useState } from 'react';
import type { BusyView } from '../../lib/bench/worker/protocol';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';

/**
 * One wait of the worker, shown (every wait is shown): what it is doing, how far where it can be counted, the time
 * so far and, from the rate so far, about how long is left. It ticks by itself once a second while it is on screen.
 */
export default function Busy({ busy }: { busy: BusyView }) {
  const { t } = useI18n();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const elapsed = Math.max(0, (now - busy.since) / 1000);
  const counted = busy.total > 0;
  return (
    <p className={styles.busy} role="status" data-testid="bench-busy">
      <span className={styles.spinner} aria-hidden="true" />
      <span>
        {t(`bench.busy.${busy.what}`)}…
        {counted && <> {t('bench.busy.count', { done: busy.done, total: busy.total })}</>}
        {elapsed >= 1 && <> · {t('bench.busy.elapsed', { s: Math.floor(elapsed) })}</>}
        {counted && busy.done > 0 && busy.done < busy.total && elapsed >= 1 && (
          <> · {t('bench.busy.left', { s: Math.max(1, Math.round((elapsed * (busy.total - busy.done)) / busy.done)) })}</>
        )}
      </span>
      {counted && <progress className={styles.progress} value={busy.done} max={busy.total} />}
    </p>
  );
}
