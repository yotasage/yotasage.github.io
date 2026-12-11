// X2c-2 (notes-X2-research.md §3.3 "Opened without the file", ux.md §6): the start screen's card for a settings link
// that waits for its file (useFftSession's `pendingLink`), above Open. It names the file with its rows and size, offers
// Open… (the screen's own file picker) and, when a kept recent file has the link's name (and its size, when the link
// has one), "Open from recent files": one click through the page's recent read, where useFftOpen's `linkOpen` applies the
// link with the open as one entry. A link made with pasted or sent data says it was not a file. × forgets the link.
// In the start screen's chunk, with its words and styles.
// F3 (BL345): the match is read again only when the link itself changes (its name, size or source) or the page is shown
// again (a file opened in another tab since), never cleared for a read that only repeats one: the page rebuilds its
// `recent` callbacks while its first state settles, and clearing on each made the button go and come back.
import { useEffect, useRef, useState } from 'react';
import type { TFunc } from '../../../lib/ui/i18n';
import type { LinkSource } from '../../../lib/fft/state/link';
import { loadRecentFile, loadRecentFiles, type RecentFile } from '../../../lib/fft/state/recent';
import { fmtBytes, fmtCount } from '../../../lib/fft/format';
import styles from '../../../styles/FftStart.module.css';
import { useShownAgain, type StartRecent } from './RecentFiles';

/** What the card needs of the waiting link (only these are passed from the first load). */
export interface StartLink {
  name: string;
  rows?: number;
  bytes?: number;
  src?: LinkSource;
}

/** A kept recent file the link names: its name equal, and its size equal to the link's bytes when given. */
export function recentMatch(link: StartLink, entries: readonly RecentFile[]): RecentFile | null {
  if (link.src) return null;
  return entries.find((e) => e.name === link.name && (link.bytes === undefined || e.size === link.bytes)) ?? null;
}

/** `text` with its `{name}` part in bold (the words keep their own order in every language). */
function withName(text: string, mark: string, name: string) {
  const i = text.indexOf(mark);
  if (i < 0) return text;
  return (
    <>
      {text.slice(0, i)}
      <strong className={styles.linkName}>{name}</strong>
      {text.slice(i + mark.length)}
    </>
  );
}

export default function LinkCard(p: { link: StartLink; recent?: StartRecent; onPick: () => void; onForget: () => void; t: TFunc }) {
  const { link, recent, t } = p;
  const [hit, setHit] = useState<RecentFile | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const kvRef = useRef<Awaited<ReturnType<StartRecent['kv']>>>(null);
  const recentRef = useRef(recent);
  recentRef.current = recent;
  const again = useShownAgain();
  const { name, bytes, src } = link;
  const hasRecent = !!recent;

  // A new link: no match of the old one meanwhile.
  useEffect(() => setHit(null), [name, bytes, src]);
  useEffect(() => {
    let off = false;
    const r = recentRef.current;
    if (!r || src) return;
    void r
      .kv()
      .then(async (k) => {
        kvRef.current = k;
        const entries = k ? (await loadRecentFiles(k)).entries : [];
        if (!off) setHit(recentMatch({ name, bytes, src }, entries));
      })
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [name, bytes, src, hasRecent, again]);

  const openRecent = async () => {
    const k = kvRef.current;
    if (!k || !hit || !recent || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const r = await loadRecentFile(k, hit.id);
      if (r.ok === true) await recent.onOpen({ ...r.value, name: r.value.entry.name });
      else {
        setProblem(t(r.reason === 'missing' ? 'fft.start.recentGone' : 'fft.start.recentBad', { name: hit.name }));
        setHit(null);
      }
    } finally {
      setBusy(false);
    }
  };

  const MARK = '\u0000';
  const meta = [link.rows !== undefined ? t('fft.start.rows', { rows: fmtCount(link.rows) }) : '', link.bytes !== undefined ? fmtBytes(link.bytes) : '']
    .filter(Boolean)
    .join(', ');
  const text = link.src
    ? t('fft.start.link.src', { name: MARK, what: t(`fft.link.src.${link.src}`), anyway: t('fft.link.anyway') })
    : t('fft.start.link.file', { name: MARK, meta: meta ? ` (${meta})` : '' });
  return (
    <div className={styles.link} role="region" aria-labelledby="fft-start-link-head" data-testid="fft-start-link" data-src={link.src} data-hit={hit ? '1' : '0'}>
      <div className={styles.linkTop}>
        <h3 id="fft-start-link-head" className={styles.sectionTitle}>{t('fft.start.link.head')}</h3>
        <button type="button" className={styles.linkClose} onClick={p.onForget} aria-label={t('fft.start.link.forget')} title={t('fft.start.link.forget')} data-testid="fft-start-link-forget">
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
            <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <p className={styles.linkText} data-testid="fft-start-link-text">{withName(text, MARK, link.name)}</p>
      {problem && (
        <p className={styles.problem} role="status" data-testid="fft-start-link-problem">
          {problem}
        </p>
      )}
      <div className={styles.linkActions}>
        {hit && (
          <button type="button" className={styles.primary} onClick={() => void openRecent()} disabled={busy} title={t('fft.start.openRecent', { name: hit.name })} data-testid="fft-start-link-recent">
            {t('fft.start.link.recent')}
          </button>
        )}
        <button type="button" className={hit ? styles.secondary : styles.primary} onClick={p.onPick} data-testid="fft-start-link-open">
          {t('fft.start.link.open')}
        </button>
      </div>
    </div>
  );
}
