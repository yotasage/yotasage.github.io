import { useMemo, useState } from 'react';
import {
  IconChart as BarChart3,
  IconCalculator as Calculator,
  IconRuler as Ruler,
  IconSliders as SlidersHorizontal,
} from './PlotterIcons';
import { useI18n } from '../../lib/ui/i18n';
import { resolveCursorSample } from '../../lib/plotter/interaction';
import {
  computeEyeDiagram,
  computePropagationDelay,
  computeWaveformMeasurements,
} from '../../lib/plotter/measurements';
import { computePolynomialRegression, computeStats } from '../../lib/plotter/stats';
import {
  CursorSnapMode,
  CursorState,
  FigureConfig,
  ResolvedTrace,
  formatEng,
} from '../../lib/plotter/types';
import StyleAndAxesPanel from './StyleAndAxesPanel';
import styles from '../../styles/Plotter.module.css';

type AnalysisTab = 'measurements' | 'stats' | 'calc' | 'style';
type RangeScope = 'full' | 'cursors' | 'visible';

interface AnalysisPanelProps {
  traces: ResolvedTrace[];
  activeTrace: ResolvedTrace | null;
  figure: FigureConfig;
  cursors: CursorState;
  xUnit: string;
  signalNames: string[];
  calcError: string | null;
  onSelectActiveTrace: (id: string) => void;
  onUpdateCursors: (patch: Partial<CursorState>) => void;
  onUpdateFigure: (patch: Partial<FigureConfig>) => void;
  onResetZoom: () => void;
  onClearHomeLimits: () => void;
  onAddDerivedTrace: (expression: string, label: string, unit: string) => void;
}

const CALC_FUNCTIONS = [
  'diff()',
  'integ()',
  'movavg(, 11)',
  'db20()',
  'detrend()',
  'norm()',
  'abs()',
  'sqrt()',
];

export default function AnalysisPanel({
  traces,
  activeTrace,
  figure,
  cursors,
  xUnit,
  signalNames,
  calcError,
  onSelectActiveTrace,
  onUpdateCursors,
  onUpdateFigure,
  onResetZoom,
  onClearHomeLimits,
  onAddDerivedTrace,
}: AnalysisPanelProps) {
  const { t } = useI18n();
  const [tab, setTab] = useState<AnalysisTab>('measurements');
  const [rangeScope, setRangeScope] = useState<RangeScope>('full');
  const [delayRefId, setDelayRefId] = useState<string>('');

  // Calculator inputs
  const [expr, setExpr] = useState('');
  const [calcLabel, setCalcLabel] = useState('');
  const [calcUnit, setCalcUnit] = useState('');

  const [winMin, winMax] = useMemo((): [number | undefined, number | undefined] => {
    if (rangeScope === 'cursors' && cursors.enabled) {
      return [Math.min(cursors.a, cursors.b), Math.max(cursors.a, cursors.b)];
    }
    if (rangeScope === 'visible' && figure.xLim) {
      return [Math.min(figure.xLim[0], figure.xLim[1]), Math.max(figure.xLim[0], figure.xLim[1])];
    }
    return [undefined, undefined];
  }, [rangeScope, cursors, figure.xLim]);

  const stats = useMemo(
    () => (activeTrace ? computeStats(activeTrace.x, activeTrace.y, winMin, winMax) : null),
    [activeTrace, winMin, winMax]
  );

  const measurements = useMemo(
    () =>
      activeTrace ? computeWaveformMeasurements(activeTrace.x, activeTrace.y, winMin, winMax) : null,
    [activeTrace, winMin, winMax]
  );

  const eyeMetrics = useMemo(() => {
    if (figure.mode !== 'eye' || !activeTrace) return null;
    return computeEyeDiagram(activeTrace.x, activeTrace.y, figure.eye).metrics;
  }, [figure.mode, figure.eye, activeTrace]);

  const delayRefTrace = useMemo(() => {
    if (!activeTrace || traces.length < 2) return null;
    const picked = traces.find((tr) => tr.config.id === delayRefId);
    if (picked && picked.config.id !== activeTrace.config.id) return picked;
    return traces.find((tr) => tr.config.id !== activeTrace.config.id) ?? null;
  }, [traces, activeTrace, delayRefId]);

  const propDelay = useMemo(() => {
    if (!activeTrace || !delayRefTrace) return null;
    return computePropagationDelay(delayRefTrace.x, delayRefTrace.y, activeTrace.x, activeTrace.y);
  }, [activeTrace, delayRefTrace]);

  const regression = useMemo(() => {
    if (!activeTrace) return null;
    return computePolynomialRegression(
      activeTrace.x,
      activeTrace.y,
      figure.regression.degree,
      winMin,
      winMax
    );
  }, [activeTrace, figure.regression.degree, winMin, winMax]);

  const yUnit = activeTrace?.config.unit ?? '';
  const sampleA = resolveCursorSample(cursors.a, cursors.aTraceId, cursors.snapMode, activeTrace, traces);
  const sampleB = resolveCursorSample(cursors.b, cursors.bTraceId, cursors.snapMode, activeTrace, traces);
  const yA = sampleA.y;
  const yB = sampleB.y;
  const dx = cursors.b - cursors.a;
  const dy = yB - yA;
  const invDx = Math.abs(dx) > 1e-18 ? Math.abs(1 / dx) : Number.NaN;
  const slope = Math.abs(dx) > 1e-18 && Number.isFinite(dy) ? dy / dx : Number.NaN;

  const insertToken = (tok: string) => {
    setExpr((prev) => (prev ? `${prev} ${tok}` : tok));
  };

  return (
    <section className={styles.card}>
      <div className={styles.analysisTabs} role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'measurements'}
          className={`${styles.toolBtn} ${tab === 'measurements' ? styles.toolBtnActive : ''}`}
          onClick={() => setTab('measurements')}
        >
          <Ruler size={13} />
          {t('plotter.tab.measurements')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'stats'}
          className={`${styles.toolBtn} ${tab === 'stats' ? styles.toolBtnActive : ''}`}
          onClick={() => setTab('stats')}
        >
          <BarChart3 size={13} />
          {t('plotter.tab.stats')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'calc'}
          className={`${styles.toolBtn} ${tab === 'calc' ? styles.toolBtnActive : ''}`}
          onClick={() => setTab('calc')}
        >
          <Calculator size={13} />
          {t('plotter.tab.calc')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'style'}
          className={`${styles.toolBtn} ${tab === 'style' ? styles.toolBtnActive : ''}`}
          onClick={() => setTab('style')}
        >
          <SlidersHorizontal size={13} />
          {t('plotter.tab.style')}
        </button>
      </div>

      {/* Shared trace + range selector for measurements & stats */}
      {(tab === 'measurements' || tab === 'stats') && traces.length > 0 && (
        <div className={styles.controlRow}>
          <div className={styles.field} style={{ minWidth: '180px' }}>
            <label className={styles.fieldLabel}>{t('plotter.scope.targetTrace')}</label>
            <select
              className={styles.select}
              value={activeTrace?.config.id ?? ''}
              onChange={(e) => onSelectActiveTrace(e.target.value)}
            >
              {traces.map((tr) => (
                <option key={tr.config.id} value={tr.config.id}>
                  {tr.config.label}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.field} style={{ minWidth: '150px' }}>
            <label className={styles.fieldLabel}>Window</label>
            <select
              className={styles.select}
              value={rangeScope}
              onChange={(e) => setRangeScope(e.target.value as RangeScope)}
            >
              <option value="full">{t('plotter.scope.rangeFull')}</option>
              <option value="cursors">{t('plotter.scope.rangeCursors')}</option>
              <option value="visible">{t('plotter.scope.rangeVisible')}</option>
            </select>
          </div>

          {tab === 'measurements' && traces.length >= 2 && (
            <div className={styles.field} style={{ minWidth: '170px' }}>
              <label className={styles.fieldLabel}>{t('plotter.scope.delayRef')}</label>
              <select
                className={styles.select}
                value={delayRefTrace?.config.id ?? ''}
                onChange={(e) => setDelayRefId(e.target.value)}
              >
                {traces
                  .filter((tr) => tr.config.id !== activeTrace?.config.id)
                  .map((tr) => (
                    <option key={tr.config.id} value={tr.config.id}>
                      {tr.config.label}
                    </option>
                  ))}
              </select>
            </div>
          )}

          {tab === 'measurements' && (
            <>
              <div className={styles.field} style={{ minWidth: '150px' }}>
                <label className={styles.fieldLabel}>{t('plotter.snap.label')}</label>
                <select
                  className={styles.select}
                  value={cursors.snapMode ?? 'free'}
                  onChange={(e) =>
                    onUpdateCursors({ snapMode: e.target.value as CursorSnapMode })
                  }
                >
                  <option value="free">{t('plotter.snap.free')}</option>
                  <option value="selected">{t('plotter.snap.selected')}</option>
                  <option value="closest">{t('plotter.snap.closest')}</option>
                </select>
              </div>
              <div className={styles.field} style={{ width: '120px' }}>
                <label className={styles.fieldLabel}>{t('plotter.scope.cursorA')}</label>
                <input
                  type="number"
                  step="any"
                  className={`${styles.input} ${styles.inputMono}`}
                  value={Number(cursors.a.toPrecision(6))}
                  onChange={(e) => onUpdateCursors({ enabled: true, a: Number(e.target.value) || 0 })}
                />
              </div>
              <div className={styles.field} style={{ width: '120px' }}>
                <label className={styles.fieldLabel}>{t('plotter.scope.cursorB')}</label>
                <input
                  type="number"
                  step="any"
                  className={`${styles.input} ${styles.inputMono}`}
                  value={Number(cursors.b.toPrecision(6))}
                  onChange={(e) => onUpdateCursors({ enabled: true, b: Number(e.target.value) || 0 })}
                />
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 1: Cursors & Scope Measurements */}
      {tab === 'measurements' && (
        <div className={styles.metricsGrid}>
          {eyeMetrics ? (
            <>
              <MetricTile label={t('plotter.scope.eyeHeight')} value={formatEng(eyeMetrics.eyeHeight, yUnit)} />
              <MetricTile label={t('plotter.scope.eyeWidth')} value={formatEng(eyeMetrics.eyeWidth, xUnit)} />
              <MetricTile label={t('plotter.scope.eyeOpening')} value={`${eyeMetrics.eyeOpeningPct.toFixed(1)} %`} />
              <MetricTile label={t('plotter.scope.jitterPP')} value={formatEng(eyeMetrics.jitterPP, xUnit)} />
              <MetricTile label={t('plotter.scope.eyeSnr')} value={`${eyeMetrics.snrDb.toFixed(1)} dB`} />
              <MetricTile label={t('plotter.scope.crossing')} value={`${eyeMetrics.crossingPct.toFixed(1)} %`} />
            </>
          ) : (
            <>
              <MetricTile label={t('plotter.scope.deltaX')} value={formatEng(dx, xUnit)} />
              <MetricTile
                label={t('plotter.scope.invDeltaX')}
                value={xUnit === 's' ? formatEng(invDx, 'Hz') : formatEng(invDx)}
              />
              <MetricTile label={t('plotter.scope.deltaY')} value={formatEng(dy, yUnit)} />
              <MetricTile
                label={t('plotter.scope.slope')}
                value={formatEng(slope, yUnit && xUnit ? `${yUnit}/${xUnit}` : '')}
              />
              <MetricTile
                label={t('plotter.scope.rise1090')}
                value={measurements?.riseTime1090 != null ? formatEng(measurements.riseTime1090, xUnit) : '—'}
              />
              <MetricTile
                label={t('plotter.scope.fall9010')}
                value={measurements?.fallTime9010 != null ? formatEng(measurements.fallTime9010, xUnit) : '—'}
              />
              <MetricTile
                label={t('plotter.scope.period')}
                value={measurements?.period != null ? formatEng(measurements.period, xUnit) : '—'}
              />
              <MetricTile
                label={t('plotter.scope.freq')}
                value={measurements?.frequency != null ? formatEng(measurements.frequency, 'Hz') : '—'}
              />
              <MetricTile
                label={t('plotter.scope.duty')}
                value={measurements?.dutyCyclePct != null ? `${measurements.dutyCyclePct.toFixed(1)} %` : '—'}
              />
              <MetricTile
                label={t('plotter.scope.overshoot')}
                value={measurements?.overshootPct != null ? `${measurements.overshootPct.toFixed(1)} %` : '—'}
              />
              <MetricTile
                label={t('plotter.scope.settling')}
                value={measurements?.settlingTime != null ? formatEng(measurements.settlingTime, xUnit) : '—'}
              />
              <MetricTile
                label={t('plotter.scope.tpdRise')}
                value={propDelay?.tpdRise != null ? formatEng(propDelay.tpdRise, xUnit) : '—'}
              />
            </>
          )}
        </div>
      )}

      {/* TAB 2: Statistics & Polynomial Regression */}
      {tab === 'stats' && stats && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
          <div className={styles.metricsGrid}>
            <MetricTile label={t('plotter.stats.samples')} value={stats.count.toLocaleString()} />
            <MetricTile label={t('plotter.stats.min')} value={formatEng(stats.min, yUnit)} />
            <MetricTile label={t('plotter.stats.max')} value={formatEng(stats.max, yUnit)} />
            <MetricTile label={t('plotter.stats.vpp')} value={formatEng(stats.peakToPeak, yUnit)} />
            <MetricTile label={t('plotter.stats.mean')} value={formatEng(stats.mean, yUnit)} />
            <MetricTile label={t('plotter.stats.median')} value={formatEng(stats.median, yUnit)} />
            <MetricTile label={t('plotter.stats.std')} value={formatEng(stats.std, yUnit)} />
            <MetricTile label={t('plotter.stats.rms')} value={formatEng(stats.rms, yUnit)} />
            <MetricTile label={t('plotter.stats.acRms')} value={formatEng(stats.acRms, yUnit)} />
            <MetricTile label={t('plotter.stats.crest')} value={`${stats.crestFactorDb.toFixed(2)} dB`} />
            <MetricTile label={t('plotter.stats.iqr')} value={formatEng(stats.iqr, yUnit)} />
            <MetricTile
              label={t('plotter.stats.p5p95')}
              value={`${formatEng(stats.p5)} / ${formatEng(stats.p95)}`}
            />
            <MetricTile label={t('plotter.stats.skew')} value={stats.skewness.toFixed(3)} />
            <MetricTile label={t('plotter.stats.kurtosis')} value={stats.kurtosis.toFixed(3)} />
            <MetricTile
              label={t('plotter.stats.integral')}
              value={formatEng(stats.integral, yUnit && xUnit ? `${yUnit}·${xUnit}` : '')}
            />
            <MetricTile label={t('plotter.stats.power')} value={formatEng(stats.avgPower)} />
          </div>

          <div className={styles.fitBox}>
            <div className={styles.controlRow} style={{ marginBottom: '0.45rem' }}>
              <span className={styles.cardTitle}>{t('plotter.fit.title')}</span>
              <select
                className={styles.select}
                style={{ width: 'auto' }}
                value={figure.regression.degree}
                onChange={(e) =>
                  onUpdateFigure({
                    regression: {
                      ...figure.regression,
                      traceId: activeTrace?.config.id ?? null,
                      degree: Number(e.target.value) as 1 | 2 | 3,
                    },
                  })
                }
              >
                <option value={1}>{t('plotter.fit.deg1')}</option>
                <option value={2}>{t('plotter.fit.deg2')}</option>
                <option value={3}>{t('plotter.fit.deg3')}</option>
              </select>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.78rem' }}>
                <input
                  type="checkbox"
                  checked={figure.regression.enabled}
                  onChange={(e) =>
                    onUpdateFigure({
                      regression: {
                        ...figure.regression,
                        traceId: activeTrace?.config.id ?? null,
                        enabled: e.target.checked,
                      },
                    })
                  }
                />
                {t('plotter.fit.enable')}
              </label>
            </div>
            {regression && (
              <div className={styles.fitStats}>
                <strong>{regression.equation}</strong>
                <span>
                  {t('plotter.fit.r2')} = {regression.r2.toFixed(5)}
                </span>
                <span>
                  {t('plotter.fit.rmse')} = {formatEng(regression.rmse, yUnit)}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Waveform Calculator */}
      {tab === 'calc' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
          <form
            className={styles.calcForm}
            onSubmit={(e) => {
              e.preventDefault();
              if (!expr.trim()) return;
              onAddDerivedTrace(expr.trim(), calcLabel.trim() || expr.trim(), calcUnit.trim());
            }}
          >
            <div className={styles.field}>
              <label className={styles.fieldLabel}>{t('plotter.calc.title')}</label>
              <input
                type="text"
                className={`${styles.input} ${styles.inputMono}`}
                value={expr}
                onChange={(e) => setExpr(e.target.value)}
                placeholder={t('plotter.calc.exprPlaceholder')}
              />
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel}>{t('plotter.data.label')}</label>
              <input
                type="text"
                className={styles.input}
                value={calcLabel}
                onChange={(e) => setCalcLabel(e.target.value)}
                placeholder={t('plotter.calc.namePlaceholder')}
              />
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel}>Unit</label>
              <input
                type="text"
                className={styles.input}
                value={calcUnit}
                onChange={(e) => setCalcUnit(e.target.value)}
                placeholder="V"
              />
            </div>
            <button type="submit" className={`${styles.toolBtn} ${styles.toolBtnPrimary}`}>
              {t('plotter.calc.addTrace')}
            </button>
          </form>

          {calcError && <div className={styles.errorBanner}>{calcError}</div>}

          <div>
            <div className={styles.fieldLabel} style={{ marginBottom: '0.3rem' }}>
              {t('plotter.calc.signalsHint')}
            </div>
            <div className={styles.signalChips}>
              {signalNames.map((name) => (
                <button
                  key={name}
                  type="button"
                  className={styles.signalChip}
                  onClick={() => insertToken(name.includes(' ') ? `[${name}]` : name)}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className={styles.fieldLabel} style={{ marginBottom: '0.3rem' }}>
              {t('plotter.calc.funcsHint')}
            </div>
            <div className={styles.signalChips}>
              {CALC_FUNCTIONS.map((fn) => (
                <button
                  key={fn}
                  type="button"
                  className={styles.signalChip}
                  onClick={() => insertToken(fn)}
                >
                  {fn}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Figure Styling & Matplotlib Python Code */}
      {tab === 'style' && (
        <StyleAndAxesPanel
          traces={traces}
          figure={figure}
          onUpdateFigure={onUpdateFigure}
          onResetZoom={onResetZoom}
          onClearHomeLimits={onClearHomeLimits}
        />
      )}
    </section>
  );
}

function MetricTile({ label, value }: { label: string; value: string }) {
  return (
    <div className={styles.metricTile}>
      <div className={styles.metricLabel}>{label}</div>
      <div className={styles.metricValue} title={value}>
        {value}
      </div>
    </div>
  );
}
