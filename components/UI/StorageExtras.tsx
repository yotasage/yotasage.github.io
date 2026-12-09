// The Data tab's stores outside localStorage (S5d3, D19, D254): each tool's store (lib/ui/storageExtras.ts) with its
// size, the meaning of its keys, and a clear action that asks first and says what was freed or why nothing was.
import { useCallback, useEffect, useState } from 'react';
import type { TFunc } from '../../lib/ui/i18n';
import { EXTRA_STORES, type ExtraStore, type ExtraStoreView } from '../../lib/ui/storageExtras';
import { formatByteSize } from '../../lib/ui/storageManager';
import styles from '../../styles/SettingsModal.module.css';

interface Loaded {
  store: ExtraStore;
  view: ExtraStoreView;
}

export default function StorageExtras({ t, version, onChanged }: { t: TFunc; version: number; onChanged: () => void }) {
  const [list, setList] = useState<Loaded[]>([]);
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ id: string; ok: boolean; text: string } | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let gone = false;
    void (async () => {
      const out: Loaded[] = [];
      for (const load of EXTRA_STORES) {
        try {
          const store = await load();
          out.push({ store, view: await store.view(t, safeStorage()) });
        } catch {
          // a store that cannot be read (no OPFS, private mode) is not shown
        }
      }
      if (!gone) setList(out);
    })();
    return () => {
      gone = true;
    };
  }, [t, version, tick]);

  const clear = useCallback(async (s: ExtraStore) => {
    setBusy(s.id);
    const r = await s.clear(t);
    setBusy(null);
    setAsking(null);
    setMsg({ id: s.id, ok: r.ok, text: r.message });
    setTick((n) => n + 1);
    onChanged();
  }, [onChanged, t]);

  if (!list.length) return null;
  return (
    <ul className={styles.storageList} data-testid="storage-extras">
      {list.map(({ store, view }) => (
        <li key={view.id} className={styles.storageRow} data-testid={`storage-extra-${view.id}`} data-bytes={view.bytes} style={{ flexWrap: 'wrap' }}>
          <div className={styles.storageMeta}>
            <span className={styles.storageName}>{view.title}</span>
            {view.detail && <span className={styles.storageDetails} data-testid="storage-extra-detail">{view.detail}</span>}
            {view.notes.map((n) => <span key={n} className={styles.storageDetails}>{n}</span>)}
          </div>
          {view.canClear && asking !== view.id && (
            <button type="button" className={styles.clearGroupBtn} onClick={() => { setMsg(null); setAsking(view.id); }} data-testid="storage-extra-clear">
              {view.clearLabel}
            </button>
          )}
          {asking === view.id && (
            <div style={{ flexBasis: '100%' }} role="group" aria-label={view.clearLabel}>
              <p className={styles.storageDetails} data-testid="storage-extra-ask">{view.ask}</p>
              <div className={styles.confirmRow}>
                <button type="button" className={styles.dangerBtn} disabled={busy === view.id} onClick={() => void clear(store)} data-testid="storage-extra-confirm">
                  {view.confirmLabel}
                </button>
                <button type="button" className={styles.actionBtn} onClick={() => setAsking(null)}>
                  {t('settings.data.cancel')}
                </button>
              </div>
            </div>
          )}
          {msg?.id === view.id && (
            <p style={{ flexBasis: '100%' }} role="status" aria-live="polite" className={msg.ok ? styles.statusInfo : styles.statusError} data-testid="storage-extra-msg">
              {msg.text}
            </p>
          )}
          {view.keys.length > 0 && (
            <details style={{ flexBasis: '100%' }} data-testid="storage-extra-keys">
              <summary className={styles.storageDetails}>{view.keysTitle} ({view.keys.length})</summary>
              <ul className={styles.storageDetails} style={{ margin: '0.25rem 0 0', paddingLeft: '1.1rem' }}>
                {view.keys.map((k) => (
                  <li key={k.key}>
                    <code>{k.key}</code>{k.meaning ? ` · ${k.meaning}` : ''} · {formatByteSize(k.bytes)}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
