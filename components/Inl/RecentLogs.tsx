/**
 * L10: "Continue where you left off" and the recent logs on the start area (lib/inl/memory/recent.ts through
 * useInlMemory.ts): the newest workspace first with Continue, every entry with Open and Forget, Clear all, and how much
 * of the cap the stored files take. Nothing is shown without IndexedDB or before the first file is kept.
 */
import { useI18n } from '../../lib/ui/i18n';
import type { RecentEntry } from '../../lib/inl/memory/recent';
import { bytesText } from './format';
import { entryLabel, type InlMemory } from './useInlMemory';
import s from '../../styles/InlPanels.module.css';

export default function RecentLogs({ mem, disabled }: { mem: InlMemory; disabled: boolean }) {
  const { t, locale: lang } = useI18n();
  const list = mem.entries;
  if (!mem.storage || !list || list.length === 0) return null;
  const used = list.reduce((n, e) => n + e.bytes, 0);
  const meta = (e: RecentEntry) =>
    t('inl.mem.meta', { size: bytesText(e.bytes), files: e.files.length, date: new Date(e.at).toLocaleString(lang === 'nb' ? 'nb-NO' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }) });
  const [first, ...rest] = list;
  const busy = disabled || mem.restoring !== null;
  return (
    <section className={s.recent} aria-labelledby="inl-mem-head" data-testid="inl-mem">
      <h2 className={s.recentHead} id="inl-mem-head">{t('inl.mem.continueTitle')}</h2>
      <ul className={s.recentList}>
        {[first, ...rest].map((e, i) => (
          <li key={e.id} className={s.recentItem} data-testid="inl-mem-item" data-id={e.id}>
            <span className={s.recentText}>
              <span className={s.recentName} title={entryLabel(e)}>{entryLabel(e)}</span>
              <span className={s.muted}>{meta(e)}{e.session ? '' : ` · ${t('inl.mem.noSession')}`}</span>
            </span>
            <button
              type="button"
              className={`${s.btn} ${i === 0 ? s.primary : ''}`}
              onClick={() => mem.continueWith(e.id)}
              disabled={busy}
              aria-label={t('inl.mem.openName', { name: entryLabel(e) })}
              data-testid={i === 0 ? 'inl-mem-continue' : 'inl-mem-open'}
            >
              {mem.restoring === e.id ? t('inl.mem.restoring') : i === 0 ? t('inl.mem.continue') : t('inl.mem.open')}
            </button>
            <button type="button" className={s.btn} onClick={() => mem.forget(e.id)} disabled={busy} aria-label={t('inl.mem.forgetName', { name: entryLabel(e) })} data-testid="inl-mem-forget">
              {t('inl.mem.forget')}
            </button>
          </li>
        ))}
      </ul>
      <p className={s.muted} data-testid="inl-mem-usage" data-bytes={used}>
        {t('inl.mem.usage', { used: bytesText(used), cap: bytesText(mem.capBytes) })}
      </p>
      <div className={s.rowBtns}>
        <button type="button" className={s.btn} onClick={() => mem.forget(null)} disabled={busy} data-testid="inl-mem-clear">{t('inl.mem.clearAll')}</button>
      </div>
    </section>
  );
}
