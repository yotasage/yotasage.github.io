/**
 * N2b: Inspector › Trace › Runs, for a family of runs (a stepped SPICE trace or joined files): where the parameter
 * values came from, the colouring (a stepped parameter, the run number or the trace's own colour; the first
 * parameter by default), the envelope band with its busy note, Show all / Hide all and a box per run. Every change is
 * one undo entry (useSweep.ts); the palette has the same choices.
 */

import PlSelect from '../PlSelect';
import { JobStatus } from '../JobBusy';
import { RUN_KEY, colorByOf, runColours, runName, shownRuns } from '../../../lib/plotter/sweepView';
import type { PageTrace } from '../../../lib/plotter/traceResolve';
import { resolvePlotTheme } from '../../../lib/plotter/types';
import styles from '../../../styles/Plotter.module.css';
import { Field, Hint, Row } from './Field';
import type { InspectorProps } from './types';

type T = (key: string, params?: Record<string, string | number>) => string;

/** Runs listed with a box each; past this the list says how many more there are (the palette and Show all reach them). */
const LISTED = 200;

export function SweepRuns({ p, tr, t }: { p: InspectorProps; tr: PageTrace; t: T }) {
  const s = p.sweep;
  const sw = tr.sweep;
  if (!s || !sw) return null;
  const id = tr.config.id;
  const v = tr.config.sweepView;
  const shown = new Set(shownRuns(sw, v));
  const by = colorByOf(sw, v);
  const colours = runColours(sw, v, resolvePlotTheme(p.figure.theme, p.isSiteDark).id === 'dark-scope') ?? sw.runs.map(() => tr.config.color);
  const job = s.envJobs.get(id);
  const options: (readonly [string, string])[] = [...sw.params.map((n) => [n, n] as const), [RUN_KEY, t('plotter.sweep.byRun')] as const, ['', t('plotter.sweep.byTrace')] as const];
  return (
    <div data-testid="plotter-sweep-runs" data-runs={sw.runs.length} data-shown={shown.size} data-colorby={by}>
      <Hint>
        {t('plotter.sweep.count', { shown: shown.size, n: sw.runs.length })} · {t(`plotter.sweep.from.${sw.from}`)}
      </Hint>
      <Field label={t('plotter.sweep.colorBy')}>
        <PlSelect testId="plotter-sweep-colorby" ariaLabel={t('plotter.sweep.colorBy')} value={by} onChange={(x) => s.setColorBy(id, x)} options={options} />
      </Field>
      <Field label={t('plotter.sweep.envelope')}>
        <input type="checkbox" data-testid="plotter-sweep-envelope" title={t('plotter.sweep.envelopeTip')} checked={v?.envelope === true} onChange={(e) => s.setEnvelope(id, e.target.checked)} />
      </Field>
      {job && <JobStatus job={job} testId="plotter-sweep-envelope-busy" />}
      <Row>
        <button type="button" className={styles.toolBtn} data-testid="plotter-sweep-showall" disabled={shown.size === sw.runs.length} onClick={() => s.showRuns(id, null)}>
          {t('plotter.sweep.showAll')}
        </button>
        <button type="button" className={styles.toolBtn} data-testid="plotter-sweep-hideall" disabled={shown.size === 0} onClick={() => s.showRuns(id, [])}>
          {t('plotter.sweep.hideAll')}
        </button>
      </Row>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: '14rem', overflowY: 'auto' }}>
        {sw.runs.slice(0, LISTED).map((_, k) => (
          <li key={k}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minHeight: '1.6rem' }}>
              <input type="checkbox" data-testid={`plotter-sweep-run-${k}`} aria-label={t('plotter.sweep.runAria', { name: runName(sw, k) })} checked={shown.has(k)} onChange={(e) => s.setRunShown(id, k, e.target.checked)} />
              <span aria-hidden="true" style={{ width: '0.9rem', height: '0.2rem', borderRadius: '1px', background: colours[k], flex: 'none' }} />
              <span>{runName(sw, k)}</span>
            </label>
          </li>
        ))}
      </ul>
      {sw.runs.length > LISTED && <Hint>+{sw.runs.length - LISTED}</Hint>}
    </div>
  );
}
