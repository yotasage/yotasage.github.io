/**
 * L6a: the Inspector (design.md "Inspector, right", the pattern of components/Plotter/Inspector.tsx with its fixed
 * section order): Data, Steps, Levels and codes, Linearity, Advanced, each collapsible. Data shows the selected log
 * (its files, readings, flags, times, the meter); the stage sections say that the automatic values are used, until L7
 * gives each setting its one home here.
 */
import type { ReactNode } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import { countText, stampText } from './format';
import { logName } from './LogsPanel';
import type { InlSession } from './useInlSession';
import s from '../../styles/InlPanels.module.css';

export const INSPECTOR_SECTIONS = ['data', 'steps', 'levels', 'linearity', 'advanced'] as const;

function Section({ id, title, open, children }: { id: string; title: string; open?: boolean; children: ReactNode }) {
  return (
    <details className={s.inspSection} open={open} data-section={id}>
      <summary className={s.inspSummary}>{title}</summary>
      <div className={s.inspBody}>{children}</div>
    </details>
  );
}

export default function InlInspector({ x, selected }: { x: InlSession; selected: string | null }) {
  const { t } = useI18n();
  const logs = x.logs?.logs ?? [];
  const log = logs.find((l) => l.id === selected) ?? logs[0] ?? null;
  const first = log ? x.logs?.parts.find((p) => p.id === log.parts[0]) : undefined;
  const auto = <p className={s.muted}>{t('inl.insp.auto')}</p>;
  return (
    <aside className={s.panel} data-testid="inl-inspector" aria-label={t('inl.insp.title')}>
      <div className={s.panelHead}>
        <h2 className={s.panelTitle}>{t('inl.insp.title')}</h2>
      </div>
      <div className={s.panelBody} style={{ padding: 0 }}>
        <Section id="data" title={t('inl.insp.data')} open>
          {log ? (
            <dl className={s.facts}>
              <dt>{t('inl.insp.log')}</dt>
              <dd>{logName(x.edit, log)}</dd>
              <dt>{t('inl.insp.files')}</dt>
              <dd className={s.mono}>{log.parts.map((id) => x.logs?.parts.find((p) => p.id === id)?.fileName ?? id).join(', ')}</dd>
              <dt>{t('inl.insp.readings')}</dt>
              <dd className={s.mono}>{countText(log.n)}</dd>
              <dt>{t('inl.insp.flagged')}</dt>
              <dd className={s.mono}>{countText(log.flagged)}</dd>
              <dt>{t('inl.insp.from')}</dt>
              <dd className={s.mono}>{stampText(log.startMs)}</dd>
              <dt>{t('inl.insp.to')}</dt>
              <dd className={s.mono}>{stampText(log.endMs)}</dd>
              {first && (
                <>
                  <dt>{t('inl.insp.channel')}</dt>
                  <dd className={s.mono}>{`${first.channel} [${first.unit}]`}</dd>
                  <dt>{t('inl.insp.interval')}</dt>
                  <dd className={s.mono}>{`${first.intervalS} s`}</dd>
                  {first.source.instrument && (
                    <>
                      <dt>{t('inl.insp.meter')}</dt>
                      <dd>{first.source.instrument}</dd>
                    </>
                  )}
                </>
              )}
            </dl>
          ) : (
            <p className={s.muted}>{t('inl.logs.empty')}</p>
          )}
        </Section>
        <Section id="steps" title={t('inl.insp.steps')}>{auto}</Section>
        <Section id="levels" title={t('inl.insp.levels')}>{auto}</Section>
        <Section id="linearity" title={t('inl.insp.linearity')}>{auto}</Section>
        <Section id="advanced" title={t('inl.insp.advanced')}>{auto}</Section>
      </div>
    </aside>
  );
}
