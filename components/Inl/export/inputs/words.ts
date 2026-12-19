/**
 * E2a (D83): the results charts' words from the page's `t`, shared by the screen (ResultCharts.tsx through results.ts),
 * the report (reportInput.ts) and the Export tab's figures. Plain TypeScript, no React. The builders take `t` itself as
 * their words (a pure function of the key), so nothing is kept per language. The ADC charts' words are in adc.ts,
 * loaded with the ADC charts, so the page's first load carries none of them (B-JS).
 */
import type { ResultsWords } from '../../../../lib/inl/chart/results';
import { pctText, weightName } from '../../../../lib/inl/hintWords';
import type { TFunc } from '../../../../lib/ui/i18n';

/** The chart's own words, the line named as the table's line (`ResultsSeries.line`). */
export const resultsWords = (t: TFunc, line: string): ResultsWords => ({
  code: t('inl.res.code'), level: t('inl.res.level'), residual: t('inl.res.residual'), inl: 'INL', dnl: 'DNL', dnlValue: 'DNL', count: t('inl.res.count'),
  line: t('inl.res.against', { line: t(`inl.line.${line}`) }), majorCarry: t('inl.res.majorCarry'), predicted: t('inl.res.predicted'),
  carry: (m) => weightName(t, m.kind === 'segment' ? 'segment' : 'bit', m.index),
});

/** The faint comparison's name: the pooled table beside the drift model's, or the corrected one beside the pooled. */
export const compareLabel = (t: TFunc, driftShown: boolean): string => t(driftShown ? 'inl.drift.pooledLabel' : 'inl.drift.correctedLabel');

/** A polynomial fit's name: its degree and the share of the INL it explains (0…1). */
export const polyLabel = (t: TFunc, degree: number, explained: number): string => t('inl.arch.polyLabel', { n: t(`inl.arch.order${degree}`), pct: pctText(explained) });
