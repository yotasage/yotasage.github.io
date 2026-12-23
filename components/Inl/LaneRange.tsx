/**
 * K24c (BL255): a log's own range, on its line under the Sweep's controls: "Own range…" gives the log a copy of the shared
 * range to type over (or to drag on its lane), "Use the shared range" takes it away. With one log there is no choice.
 */
import { useI18n } from '../../lib/ui/i18n';
import type { LaneMeta } from './overviewLanes';
import { RangeField } from './OverviewBar';
import { commitOwnRange, ownRange, rangeOf, shareRange, sharedRange, rangeWords } from './rangeOps';
import type { InlSession } from './useInlSession';
import s from '../../styles/InlOverview.module.css';

export default function LaneRange({ x, m, metas }: { x: InlSession; m: LaneMeta; metas: readonly LaneMeta[] }) {
  const { t } = useI18n();
  if (!ownRange(x.edit, m.id)) {
    if (metas.length < 2) return null;
    const r = sharedRange(x, metas);
    return <button type="button" className={s.link} title={t('inl.range.ownTitle')} data-testid="inl-ov-own" data-name={m.name} onClick={() => commitOwnRange(x, t, [m], r.from, r.to)}>{t('inl.range.own')}</button>;
  }
  const r = rangeOf(x, m);
  const w = rangeWords(r, m.timed);
  const start = (m.startMs ?? 0) + (m.clock?.offsetMs ?? 0);
  const hint = m.timed ? t('inl.ov.timeHint') : t('inl.ov.secondsHint');
  return (
    <span className={s.ownRange} data-testid="inl-ov-ownrange" data-name={m.name} role="group" aria-label={t('inl.range.of', { log: m.name })}>
      <span>{t('inl.range.of', { log: m.name })}</span>
      <RangeField label={t('inl.ov.from')} hint={hint} value={r.from === null ? '' : w.from} start={start} timed={m.timed} testId="inl-ov-own-from" onSet={(ms) => commitOwnRange(x, t, [m], ms, r.to)} />
      <RangeField label={t('inl.ov.to')} hint={hint} value={r.to === null ? '' : w.to} start={start} timed={m.timed} testId="inl-ov-own-to" onSet={(ms) => commitOwnRange(x, t, [m], r.from, ms)} />
      <button type="button" className={s.link} data-testid="inl-ov-own-back" onClick={() => shareRange(x, t, m, metas)}>{t('inl.range.shared')}</button>
    </span>
  );
}
