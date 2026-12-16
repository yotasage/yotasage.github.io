// X1b-1b (ux.md §6, notes-X1a.md §4; the plotter's recent list in components/Plotter/StartScreen.tsx as prior art):
// the start screen's recent files, newest first, each with its spectrum's thumbnail, name, size, rows or channels and
// when it was opened. One click opens one again through the page's read (its wait, Cancel and the stored fix) without
// the file being picked; Remove takes one off and Clear all every one, with their kept copies (lib/fft/state/recent.ts,
// in the start screen's chunk). A record that cannot be read back is said and taken off the list. Without IndexedDB
// the list says files are not kept.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { TFunc } from '../../../lib/ui/i18n';
import type { FftKv } from '../../../lib/fft/state/storage';
import type { ReadFix } from '../../../lib/fft/data/open';
import { clearRecent, forgetRecent, loadRecentFile, loadRecentFiles, type RecentFile } from '../../../lib/fft/state/recent';
import { thumbPath } from '../../../lib/fft/recentThumb';
import { fmtBytes, fmtCount } from '../../../lib/fft/format';
import styles from '../../../styles/FftStart.module.css';

/** What the page gives the list: its storage, the datasets its session still shows (never deleted) and its reader. */
export interface StartRecent {
  kv: () => Promise<FftKv | null>;
  keep: () => ReadonlySet<string>;
  onOpen: (r: { file: File; companion: File | null; fix: ReadFix; pasted: boolean; name: string }) => void | Promise<void>;
}

/**
 * F3 (BL345): a count that goes up each time the page is shown again (its tab made visible, its window focused), so the
 * recent list and the link card read the list again after a file was opened in another tab of the same browser.
 */
export function useShownAgain(): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    const on = () => {
      if (document.visibilityState === 'visible') setN((x) => x + 1);
    };
    document.addEventListener('visibilitychange', on);
    window.addEventListener('focus', on);
    return () => {
      document.removeEventListener('visibilitychange', on);
      window.removeEventListener('focus', on);
    };
  }, []);
  return n;
}

const W = 120;
const H = 48;

function RecentThumb({ thumb }: { thumb: Uint8Array | undefined }) {
  const line = thumb ? thumbPath(thumb, W, H) : '';
  return (
    <svg className={styles.recentThumb} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
      {line && <path className={styles.thumbFill} d={`${line}L${W} ${H}L0 ${H}Z`} />}
      {line && <path className={styles.thumbLine} d={line} vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}

export default function RecentFiles({ recent, t, locale }: { recent: StartRecent; t: TFunc; locale: string }) {
  /** null while the list is read; `storage` false when this browser keeps nothing for the page. */
  const [list, setList] = useState<{ entries: RecentFile[]; storage: boolean } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const kvRef = useRef<FftKv | null>(null);
  const busy = useRef(false);
  const again = useShownAgain();

  useEffect(() => {
    let off = false;
    void recent
      .kv()
      .then(async (k) => {
        kvRef.current = k;
        const entries = k ? (await loadRecentFiles(k)).entries : [];
        if (!off) setList({ entries, storage: !!k });
      })
      .catch(() => !off && setList({ entries: [], storage: false }));
    return () => {
      off = true;
    };
  }, [recent, again]);

  const open = useCallback(
    async (e: RecentFile) => {
      const k = kvRef.current;
      if (!k || busy.current) return;
      busy.current = true;
      setProblem(null);
      try {
        const r = await loadRecentFile(k, e.id);
        if (r.ok === true) {
          await recent.onOpen({ ...r.value, name: r.value.entry.name });
          return;
        }
        setProblem(t(r.reason === 'missing' ? 'fft.start.recentGone' : 'fft.start.recentBad', { name: e.name }));
        const entries = await forgetRecent(k, e.id, recent.keep()).catch(() => null);
        setList((l) => (l ? { ...l, entries: entries ?? l.entries.filter((x) => x.id !== e.id) } : l));
      } finally {
        busy.current = false;
      }
    },
    [recent, t],
  );
  const remove = useCallback(
    async (id: string | null) => {
      const k = kvRef.current;
      if (!k) return;
      setProblem(null);
      const keep = recent.keep();
      const entries = id === null ? await clearRecent(k, keep).then(() => []) : await forgetRecent(k, id, keep);
      setList((l) => (l ? { ...l, entries } : l));
    },
    [recent],
  );

  const entries = list?.entries ?? [];
  const dateOf = (at: number) => new Date(at).toLocaleString(locale === 'nb' ? 'nb-NO' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <div className={styles.section} data-testid="fft-start-recent" data-count={list ? entries.length : undefined}>
      <div className={styles.sectionHead}>
        <h3 className={styles.sectionTitle}>{t('fft.start.recent')}</h3>
        {entries.length > 0 && (
          <button type="button" className={styles.secondary} onClick={() => void remove(null)} title={t('fft.start.clearTitle')} data-testid="fft-start-recent-clear">
            {t('fft.start.clear')}
          </button>
        )}
      </div>
      {problem && (
        <p className={styles.problem} role="status" data-testid="fft-start-recent-problem">
          {problem}
        </p>
      )}
      {list && entries.length === 0 && (
        <p className={styles.quiet} data-testid="fft-start-recent-none" data-storage={list.storage ? '1' : '0'}>
          {list.storage ? t('fft.start.recentNone') : t('fft.start.recentNoStorage')}
        </p>
      )}
      {entries.length > 0 && (
        <ul className={styles.recentList}>
          {entries.map((e, n) => (
            <li key={e.id} className={styles.recentItem} data-id={e.id}>
              <button type="button" className={styles.recentOpen} onClick={() => void open(e)} title={t('fft.start.openRecent', { name: e.name })} data-testid={`fft-start-recent-${n}`}>
                <RecentThumb thumb={e.thumb} />
                <span className={styles.recentText}>
                  <span className={styles.recentName} title={e.name}>{e.name}</span>
                  <span className={styles.recentMeta}>
                    {fmtBytes(e.bytes)} · {e.channels && e.channels > 1 ? t('fft.start.rowsCh', { rows: fmtCount(e.rows), channels: e.channels }) : t('fft.start.rows', { rows: fmtCount(e.rows) })}
                  </span>
                  <span className={styles.recentMeta}>
                    <time dateTime={new Date(e.openedAt).toISOString()}>{dateOf(e.openedAt)}</time>
                  </span>
                </span>
              </button>
              <button type="button" className={styles.recentRemove} onClick={() => void remove(e.id)} aria-label={t('fft.start.remove', { name: e.name })} title={t('fft.start.remove', { name: e.name })} data-testid={`fft-start-recent-remove-${n}`}>
                <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
                  <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
