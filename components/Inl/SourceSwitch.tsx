/**
 * V1b (D31): the one source switch, in the toolbar row: the pair's differential, each log, each ADC log. It names what
 * both the stage's chart and the Results rail show (`inl-chart-source`; ADC logs by their log id). K13b (BL469): the
 * plotter's PlSelect through LazyPick.tsx (the part `pick`); the ADC logs' ids in the wrapper's `data-adc`.
 * Shown when there is more than one to choose from.
 */
import { useI18n } from '../../lib/ui/i18n';
import type { AdcShown } from './adcView';
import type { ResultSource } from './resultSources';
import LazyPick from './LazyPick';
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
    <label className={`${rs.chartField} ${rs.sourceSwitch}`} data-testid="inl-source-switch" data-adc={adcAll.map((a) => a.id).join(' ') || undefined}>
      <span className={rs.sourceLabel}>{t('inl.res.source')}</span>
      <span className={rs.sourcePick}>
        <LazyPick
          id="inl-chart-source"
          label={t('inl.res.source')}
          value={value}
          options={[
            ...sources.map((q): readonly [string, string] => [q.id, q.pn ? t('inl.sum.pairHead', { p: q.pn[0], n: q.pn[1] }) : q.name]),
            ...adcAll.map((a): readonly [string, string] => [a.id, t('inl.res.sourceAdc', { name: a.name })]),
          ]}
          onChange={onSource}
        />
      </span>
    </label>
  );
}
