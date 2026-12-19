/**
 * L10: "Continue where you left off" and the recent logs on the start area (lib/inl/memory/recent.ts through
 * useInlMemory.ts): the newest workspace first with Continue, every entry with Open and Forget, Clear all, and how much
 * of the cap the stored files take. Nothing is shown without IndexedDB or before the first file is kept.
 * W5c (D60, BL470): also in the left panel's Data tab while nothing is open (`place="data"`); there every test id and the
 * heading's id start `inl-data-mem` in place of `inl-mem`, so the start area's ids stay one copy on the page.
 */
import { useI18n } from '../../lib/ui/i18n';
import type { RecentEntry } from '../../lib/inl/memory/recent';
import { bytesText } from './format';
import { entryLabel, type InlMemory } from './useInlMemory';
import s from '../../styles/InlPanels.module.css';

/** The ids per place, written out (area inventory finds the start area's in the source). */
const IDS = {
  start: { box: 'inl-mem', head: 'inl-mem-head', item: 'inl-mem-item', cont: 'inl-mem-continue', open: 'inl-mem-open', forget: 'inl-mem-forget', usage: 'inl-mem-usage', clear: 'inl-mem-clear', keep: 'inl-mem-keep', ask: 'inl-mem-keep-ask' },
  data: { box: 'inl-data-mem', head: 'inl-data-mem-head', item: 'inl-data-mem-item', cont: 'inl-data-mem-continue', open: 'inl-data-mem-open', forget: 'inl-data-mem-forget', usage: 'inl-data-mem-usage', clear: 'inl-data-mem-clear', keep: 'inl-data-mem-keep', ask: 'inl-data-mem-keep-ask' },
} as const;

export default function RecentLogs({ mem, disabled, place = 'start' }: { mem: InlMemory; disabled: boolean; place?: 'start' | 'data' }) {
  const { t, locale: lang } = useI18n();
  const id = IDS[place];
  const list = mem.entries;
  if (!mem.storage || !list || list.length === 0) return null;
  const used = list.reduce((n, e) => n + e.bytes, 0);
  const meta = (e: RecentEntry) =>
    t('inl.mem.meta', { size: bytesText(e.bytes), files: e.files.length, date: new Date(e.at).toLocaleString(lang === 'nb' ? 'nb-NO' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }) });
  const [first, ...rest] = list;
  const busy = disabled || mem.restoring !== null;
  const k = mem.keep;
  return (
    <section className={place === 'data' ? `${s.recent} ${s.recentTab}` : s.recent} aria-labelledby={id.head} data-testid={id.box}>
      <h2 className={s.recentHead} id={id.head}>{t('inl.mem.continueTitle')}</h2>
      <ul className={s.recentList}>
        {[first, ...rest].map((e, i) => (
          <li key={e.id} className={s.recentItem} data-testid={id.item} data-id={e.id}>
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
              data-testid={i === 0 ? id.cont : id.open}
            >
              {mem.restoring === e.id ? t('inl.mem.restoring') : i === 0 ? t('inl.mem.continue') : t('inl.mem.open')}
            </button>
            <button type="button" className={s.btn} onClick={() => mem.forget(e.id)} disabled={busy} aria-label={t('inl.mem.forgetName', { name: entryLabel(e) })} data-testid={id.forget}>
              {t('inl.mem.forget')}
            </button>
          </li>
        ))}
      </ul>
      <p className={s.muted} data-testid={id.usage} data-bytes={used}>
        {t('inl.mem.usage', { used: bytesText(used), cap: bytesText(mem.capBytes) })}
      </p>
      {k && (k.quota !== null || k.persisted !== null) && (
        <p className={s.muted} data-testid={id.keep} data-persisted={String(k.persisted)} data-asked={String(k.asked)} data-quota={k.quota ?? undefined}>
          {[k.quota !== null && t('inl.mem.est', { quota: bytesText(k.quota), usage: bytesText(k.usage ?? 0) }), k.persisted ? t('inl.mem.kept') : k.persisted === false && t('inl.mem.mayDrop')].filter(Boolean).join(' ')}
        </p>
      )}
      <div className={s.rowBtns}>
        <button type="button" className={s.btn} onClick={() => mem.forget(null)} disabled={busy} data-testid={id.clear}>{t('inl.mem.clearAll')}</button>
        {k?.persisted === false && <button type="button" className={s.btn} onClick={mem.askKeep} title={t('inl.mem.keepAskTitle')} data-testid={id.ask}>{t('inl.mem.keepAsk')}</button>}
      </div>
    </section>
  );
}
