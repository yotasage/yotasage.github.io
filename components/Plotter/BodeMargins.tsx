/**
 * The Bode margins in the Analysis dock's Measurements tab (N6, BL222): shown when the plot has a dB trace and a phase
 * trace (the Bode lanes of X4). The Margins button turns them on: the gain margin at the phase crossover and the phase
 * margin at the gain crossover as tiles (`data-meas` gm and pm, which the chips open), the other crossings below, and
 * the `GM` and `PM` cursors that MeasureChips keeps at the crossovers (`bodeCursorPatch`). Turned off, the cursors go.
 */
import { bodeCursorPatch, type BodeMarginsResult, type MarginCrossing } from '../../lib/plotter/bodeMargins';
import type { CursorState, FigureConfig } from '../../lib/plotter/types';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import styles from '../../styles/Plotter.module.css';
import { marginText, useBodeMargins, type BodeMarginsState } from './useBodeMargins';
import { JobStatus } from './JobBusy';
import type { PlotHostLink } from './usePlotHost';
import '../../lib/ui/i18nRegister/plotterBode';

interface BodeMarginsBlockProps {
  plotHost: PlotHostLink;
  traces: PageTrace[];
  activeTrace: PageTrace | null;
  figure: FigureConfig;
  cursors: CursorState;
  xUnit: string;
  onUpdateCursors: (patch: Partial<CursorState>) => void;
}

type T = TFunc;

/** "Gain margin" tile text: "12.3 dB at 1.25 kHz", with a run of a family "… (r=1k)", or "no crossing (infinite)". */
export function marginLine(t: T, c: MarginCrossing | null, kind: 'gm' | 'pm', xUnit: string, run: string | null = null): string {
  if (!c) return t('plotter.bode.none');
  const m = marginText(c, kind, xUnit);
  if (run !== null) return t('plotter.bode.atRun', { value: m.value, f: m.f, run });
  return t('plotter.bode.at', { value: m.value, f: m.f });
}

function othersLine(t: T, list: MarginCrossing[], count: number, kind: 'gm' | 'pm', xUnit: string, runOf: BodeMarginsState['runOf']): string | null {
  if (list.length === 0) return null;
  const parts = list.map((c) => marginLine(t, c, kind, xUnit, runOf(c)));
  const more = count - 1 - list.length;
  if (more > 0) parts.push(t('plotter.bode.more', { n: more }));
  return t('plotter.bode.others', { list: parts.join(' · ') });
}

export default function BodeMarginsBlock({ plotHost, traces, activeTrace, figure, cursors, xUnit, onUpdateCursors }: BodeMarginsBlockProps) {
  const { t } = useI18n();
  const { pair, result, runOf, job } = useBodeMargins(plotHost, traces, activeTrace?.config.id ?? null, figure, cursors);
  if (!pair) return null;
  const on = cursors.bodeMargins === true;
  const names = { gain: pair.gain.config.label, phase: pair.phase.config.label };
  const toggle = () => {
    if (on) onUpdateCursors({ bodeMargins: false, ...(bodeCursorPatch(cursors.extraCursors, null, { gm: '', pm: '' }) ?? {}) });
    else onUpdateCursors({ bodeMargins: true });
  };
  const r: BodeMarginsResult | null | undefined = result;
  const gmOthers = r ? othersLine(t, r.gmOthers, r.gmCount, 'gm', xUnit, runOf) : null;
  const pmOthers = r ? othersLine(t, r.pmOthers, r.pmCount, 'pm', xUnit, runOf) : null;
  return (
    <div data-testid="plotter-bode-margins" data-on={on ? 'true' : 'false'} aria-busy={job.state === 'busy'} style={{ marginBottom: '0.75rem' }}>
      <JobStatus job={job} testId="plotter-bode-busy" />
      <div className={styles.controlRow}>
        <div className={styles.field}>
          <label className={styles.fieldLabel}>{t('plotter.bode.title')}</label>
          <div className={styles.toolbarGroup}>
            <button
              type="button"
              className={`${styles.toolBtn} ${on ? styles.toolBtnActive : ''}`}
              aria-pressed={on}
              data-testid="plotter-bode-toggle"
              title={t('plotter.bode.toggleTip', names)}
              onClick={toggle}
            >
              {t('plotter.bode.toggle')}
            </button>
            <span className={styles.fieldLabel} data-testid="plotter-bode-pair">{t('plotter.bode.pair', names)}</span>
          </div>
        </div>
      </div>
      {on && r?.why && (
        <div className={styles.fieldLabel} role="status" data-testid="plotter-bode-why">
          {t(r.why === 'apart' ? 'plotter.bode.apart' : 'plotter.bode.hidden')}
        </div>
      )}
      {on && !r?.why && (
        <div className={styles.metricsGrid}>
          {(['gm', 'pm'] as const).map((k) => (
            <div className={styles.metricTile} key={k} data-meas={k} data-testid={`plotter-bode-${k}`} data-f={r?.[k]?.f ?? ''} data-margin={r?.[k]?.margin ?? ''} data-run={r?.[k]?.run ?? ''}>
              <div className={styles.metricLabel}>{t(k === 'gm' ? 'plotter.bode.gm' : 'plotter.bode.pm')}</div>
              <div className={styles.metricValue}>{r === undefined ? t('plotter.bode.busy') : marginLine(t, r?.[k] ?? null, k, xUnit, r?.[k] ? runOf(r[k]) : null)}</div>
            </div>
          ))}
        </div>
      )}
      {on && (gmOthers || pmOthers) && (
        <div className={styles.fieldLabel} data-testid="plotter-bode-others" style={{ marginTop: '0.35rem' }}>
          {[gmOthers && `${t('plotter.bode.gm')}: ${gmOthers}`, pmOthers && `${t('plotter.bode.pm')}: ${pmOthers}`].filter(Boolean).join(' — ')}
        </div>
      )}
    </div>
  );
}
