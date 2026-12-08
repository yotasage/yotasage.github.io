/**
 * V1b (D31): the one source switch, in the toolbar row: the pair's differential, each log, each ADC log. It names what
 * both the stage's chart and the Results rail show (`inl-chart-source`, still a `<select>`; ADC logs by their log id).
 * Shown when there is more than one to choose from.
 */
import { useI18n } from '../../lib/ui/i18n';
import type { AdcShown } from './adcView';
import type { ResultSource } from './resultSources';
import rs from '../../styles/InlResults.module.css';

export default function SourceSwitch({ sources, adcAll, value, onSource }: {
  sources: readonly ResultSource[];
  adcAll: readonly AdcShown[];
  value: string | null;
  onSource(id: string): void;
}) {
  const { t } = useI18n();
  if (sources.length + adcAll.length < 2 || value === null) return null;
  return (
    <label className={`${rs.chartField} ${rs.sourceSwitch}`} data-testid="inl-source-switch">
      <span className={rs.sourceLabel}>{t('inl.res.source')}</span>
      <select value={value} onChange={(e) => onSource(e.target.value)} data-testid="inl-chart-source">
        {sources.map((q) => <option key={q.id} value={q.id}>{q.pn ? t('inl.sum.pairHead', { p: q.pn[0], n: q.pn[1] }) : q.name}</option>)}
        {adcAll.map((a) => <option key={a.id} value={a.id} data-adc="">{t('inl.res.sourceAdc', { name: a.name })}</option>)}
      </select>
    </label>
  );
}
