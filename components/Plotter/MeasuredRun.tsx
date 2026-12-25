import '../../lib/ui/i18nRegister/plotterRun';
import { isFamily, measuredRun, runName, shownRuns } from '../../lib/plotter/sweepView';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Plotter.module.css';
import PlSelect from './PlSelect';

/** Runs listed (a family of more can hide some of its runs to reach the rest), as the send dialog's list. */
const MAX_RUNS = 1000;

/**
 * BL765: which run of a family of runs the readings take (`sweepView.run`, lib/plotter/measuredRun.ts), beside the dock's
 * target trace; nothing for any other trace. The first shown run until another is chosen (one undo entry).
 */
export default function MeasuredRun({ trace, onChange }: { trace: PageTrace | null; onChange: (id: string, run: number) => void }) {
  const { t } = useI18n();
  if (!trace || trace.kind !== 'analog' || !isFamily(trace.sweep)) return null;
  const sw = trace.sweep;
  const run = measuredRun(sw, trace.config.sweepView);
  const shown = shownRuns(sw, trace.config.sweepView).slice(0, MAX_RUNS);
  return (
    <div className={styles.field} title={t('plotter.run.tip', { name: trace.config.label })}>
      <label className={styles.fieldLabel}>{t('plotter.run.label')}</label>
      <PlSelect
        testId="plotter-measured-run"
        ariaLabel={t('plotter.run.label')}
        value={run}
        onChange={(k) => onChange(trace.config.id, k)}
        options={(shown.includes(run) ? shown : [run, ...shown]).map((k) => [k, runName(sw, k)] as const)}
      />
    </div>
  );
}
