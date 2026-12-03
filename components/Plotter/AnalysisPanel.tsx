import { ArrowDownRight, ArrowUpRight, CheckCircle2, Lock, TableProperties, XCircle } from './StudioIcons';
import { useDeferredValue, useMemo, useState } from 'react';
import {
  IconChart as BarChart3,
  IconCalculator as Calculator,
  IconPin as PinIcon,
  IconRuler as Ruler,
  IconSliders as SlidersHorizontal,
  IconSparkles as SparklesIcon,
} from './PlotterIcons';
import MultiTraceMatrix from './MultiTraceMatrix';
import SiNumberInput from './SiNumberInput';
import StyleAndAxesPanel from './StyleAndAxesPanel';
import { useI18n } from '../../lib/ui/i18n';
import { computeScientificFit } from '../../lib/plotter/curveFit';
import { findNextThresholdCrossing } from '../../lib/plotter/extrema';
import { evaluateEyeMask } from '../../lib/plotter/eyePersistence';
import { resolveCursorSample } from '../../lib/plotter/interaction';
import {
  computeEyeDiagram,
  computePropagationDelay,
  computeWaveformMeasurements,
  sampleAtX,
} from '../../lib/plotter/measurements';
import { computeStats } from '../../lib/plotter/stats';
import {
  CurveFitModel,
  CursorSnapMode,
  CursorState,
  FigureConfig,
  ResolvedTrace,
  formatEng,
} from '../../lib/plotter/types';
import styles from '../../styles/Plotter.module.css';
import studio from '../../styles/PlotterStudio.module.css';

type AnalysisTab = 'measurements' | 'matrix' | 'stats' | 'calc' | 'style';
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
  onReevaluateDerivedTrace: (traceId: string, expression: string) => void;
  onPinPeaks: () => void;
  onShadeAB: () => void;
  hasFollowShade: boolean;
  onToggleFollowShade: () => void;
  onSelectSpan: (id: string) => void;
  onAnnotateRiseTime: () => void;
}

const CALC_FUNCTIONS = [
  'diff()',
  'integ()',
  'movavg(, 11)',
  'savgol(, 11)',
  'lowpass(, 1e3)',
  'highpass(, 100)',
  'bandpass(, 100, 1e4)',
  'delay(, 1e-6)',
  'db20()',
  'unwrap()',
  'detrend()',
  'norm()',
  'rms()',
  'envelope()',
  'clamp(, -1, 1)',
  'atan2(, )',
  'if( > 0, 1, 0)',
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
  onReevaluateDerivedTrace,
  onPinPeaks,
  onShadeAB,
  hasFollowShade,
  onToggleFollowShade,
  onSelectSpan,
  onAnnotateRiseTime,
}: AnalysisPanelProps) {
  const { t } = useI18n();
  const [tab, setTab] = useState<AnalysisTab>('measurements');
  const [rangeScope, setRangeScope] = useState<RangeScope>('full');
  const [delayRefId, setDelayRefId] = useState<string>('');

  const [expr, setExpr] = useState('');
  const [calcLabel, setCalcLabel] = useState('');
  const [calcUnit, setCalcUnit] = useState('');
  const [editingDerivedId, setEditingDerivedId] = useState<string | null>(null);

  const deferredCursors = useDeferredValue(cursors);
  const deferredXLim = useDeferredValue(figure.xLim);

  const analogTraces = useMemo(
    () => traces.filter((tr) => tr.kind === 'analog' && tr.config.visible),
    [traces]
  );

  const derivedTraces = useMemo(
    () => traces.filter((tr) => Boolean(tr.config.expression)),
    [traces]
  );

  const rangeBounds = useMemo<[number | undefined, number | undefined]>(() => {
    if (rangeScope === 'cursors' && deferredCursors.enabled) {
      return [
        Math.min(deferredCursors.a, deferredCursors.b),
        Math.max(deferredCursors.a, deferredCursors.b),
      ];
    }
    if (rangeScope === 'visible' && deferredXLim) {
      return [
        Math.min(deferredXLim[0], deferredXLim[1]),
        Math.max(deferredXLim[0], deferredXLim[1]),
      ];
    }
    return [undefined, undefined];
  }, [rangeScope, deferredCursors, deferredXLim]);

  const snapMode: CursorSnapMode = cursors.snapMode ?? 'free';

  const cursorReadout = useMemo(() => {
    if (!activeTrace || activeTrace.kind !== 'analog') return null;
    const sA = resolveCursorSample(cursors.a, cursors.aTraceId, snapMode, activeTrace, traces);
    const sB = resolveCursorSample(cursors.b, cursors.bTraceId, snapMode, activeTrace, traces);
    const ya = sA.y;
    const yb = sB.y;
    const dx = cursors.b - cursors.a;
    const dy = yb - ya;
    const freq = Math.abs(dx) > 1e-18 ? 1 / Math.abs(dx) : Number.NaN;
    const slope = Math.abs(dx) > 1e-18 ? dy / dx : Number.NaN;
    return {
      ya,
      yb,
      dx,
      dy,
      freq,
      slope,
      labelA: sA.trace?.config.label ?? activeTrace.config.label,
      labelB: sB.trace?.config.label ?? activeTrace.config.label,
    };
  }, [activeTrace, cursors, snapMode, traces]);

  // All-traces cursor comparison table rows
  const cursorTableRows = useMemo(() => {
    if (!cursors.enabled || analogTraces.length < 2) return [];
    const dx = cursors.b - cursors.a;
    return analogTraces.map((tr) => {
      const ya = sampleAtX(tr.x, tr.y, cursors.a);
      const yb = sampleAtX(tr.x, tr.y, cursors.b);
      const dy = Number.isFinite(ya) && Number.isFinite(yb) ? yb - ya : Number.NaN;
      const slope = Number.isFinite(dy) && Math.abs(dx) > 1e-18 ? dy / dx : Number.NaN;
      return { tr, ya, yb, dy, slope };
    });
  }, [analogTraces, cursors]);

  const measurements = useMemo(() => {
    if (!activeTrace || activeTrace.kind !== 'analog') return null;
    return computeWaveformMeasurements(activeTrace.x, activeTrace.y, rangeBounds[0], rangeBounds[1]);
  }, [activeTrace, rangeBounds]);

  const delayMeas = useMemo(() => {
    if (!activeTrace || activeTrace.kind !== 'analog') return null;
    const refTrace =
      analogTraces.find((tr) => tr.config.id === delayRefId) ??
      analogTraces.find((tr) => tr.config.id !== activeTrace.config.id);
    if (!refTrace) return null;
    return computePropagationDelay(
      refTrace.x,
      refTrace.y,
      activeTrace.x,
      activeTrace.y
    );
  }, [activeTrace, analogTraces, delayRefId]);

  const eyeResult = useMemo(() => {
    if (figure.mode !== 'eye' || !activeTrace || activeTrace.kind !== 'analog') return null;
    const data = computeEyeDiagram(activeTrace.x, activeTrace.y, figure.eye);
    if (!data) return null;
    const mask = evaluateEyeMask(data.segments, figure.eye, data.metrics);
    return { metrics: data.metrics, mask };
  }, [figure.mode, figure.eye, activeTrace]);

  const eyeMetrics = eyeResult?.metrics ?? null;
  const eyeMaskRes = eyeResult?.mask ?? null;

  const stats = useMemo(() => {
    if (!activeTrace || activeTrace.kind !== 'analog') return null;
    return computeStats(activeTrace.x, activeTrace.y, rangeBounds[0], rangeBounds[1]);
  }, [activeTrace, rangeBounds]);

  const fitModel: CurveFitModel = figure.regression.model ?? 'poly';
  const regression = useMemo(() => {
    if (!activeTrace || activeTrace.kind !== 'analog') return null;
    return computeScientificFit(
      activeTrace.x,
      activeTrace.y,
      fitModel,
      figure.regression.degree,
      rangeBounds[0],
      rangeBounds[1]
    );
  }, [activeTrace, fitModel, figure.regression.degree, rangeBounds]);

  const handleJumpCursorEdge = (edge: 'rising' | 'falling') => {
    if (!activeTrace || activeTrace.kind !== 'analog' || !stats) return;
    const mid = 0.5 * (stats.min + stats.max);
    const hit = findNextThresholdCrossing(activeTrace.x, activeTrace.y, cursors.a, mid, 'right', edge);
    if (hit !== null) {
      const dx = cursors.b - cursors.a;
      onUpdateCursors({
        enabled: true,
        a: hit.x,
        ...(cursors.lockDeltaX ? { b: hit.x + dx } : {}),
      });
    }
  };

  const yUnit = activeTrace?.config.unit ?? '';
  const freqUnit = xUnit === 's' ? 'Hz' : xUnit ? `1/${xUnit}` : '';
  const slopeUnit = yUnit && xUnit ? `${yUnit}/${xUnit}` : '';
  const fmtOrNa = (v: number | null | undefined, u = '') =>
    v === null || v === undefined || !Number.isFinite(v) ? '—' : formatEng(v, u);

  const renderTile = (label: string, val: string) => {
    const dim = val === '—';
    return (
      <div className={`${styles.metricTile} ${dim ? styles.metricTileDim : ''}`} key={label}>
        <div className={styles.metricLabel}>{label}</div>
        <div className={styles.metricValue}>{val}</div>
      </div>
    );
  };

  const handleSubmitCalc = () => {
    const cleaned = expr.trim();
    if (!cleaned) return;
    if (editingDerivedId) {
      onReevaluateDerivedTrace(editingDerivedId, cleaned);
      setEditingDerivedId(null);
      setExpr('');
      setCalcLabel('');
      setCalcUnit('');
      return;
    }
    const label = calcLabel.trim() || cleaned.slice(0, 26);
    onAddDerivedTrace(cleaned, label, calcUnit.trim());
    setExpr('');
    setCalcLabel('');
    setCalcUnit('');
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
          aria-selected={tab === 'matrix'}
          data-testid="plotter-tab-matrix"
          className={`${styles.toolBtn} ${tab === 'matrix' ? styles.toolBtnActive : ''}`}
          onClick={() => setTab('matrix')}
        >
          <TableProperties size={13} />
          {t('plotter.studio.compareAll')}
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

      {/* TAB 1: Cursors & Scope Measurements */}
      {tab === 'measurements' && (
        <div>
          <div className={styles.controlRow}>
            <div className={styles.field}>
              <label className={styles.fieldLabel}>{t('plotter.scope.targetTrace')}</label>
              <select
                className={styles.select}
                value={activeTrace?.config.id ?? ''}
                onChange={(e) => onSelectActiveTrace(e.target.value)}
              >
                {analogTraces.map((tr) => (
                  <option key={tr.config.id} value={tr.config.id}>
                    {tr.config.label}
                  </option>
                ))}
              </select>
            </div>

            {analogTraces.length > 1 && (
              <div className={styles.field}>
                <label className={styles.fieldLabel}>{t('plotter.scope.delayRef')}</label>
                <select
                  className={styles.select}
                  value={delayRefId}
                  onChange={(e) => setDelayRefId(e.target.value)}
                >
                  <option value="">Auto</option>
                  {analogTraces.map((tr) => (
                    <option key={tr.config.id} value={tr.config.id}>
                      {tr.config.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className={styles.field}>
              <label className={styles.fieldLabel}>Window</label>
              <div className={styles.toolbarGroup}>
                {(['full', 'visible', 'cursors'] as RangeScope[]).map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    className={`${styles.toolBtn} ${rangeScope === sc ? styles.toolBtnActive : ''}`}
                    onClick={() => setRangeScope(sc)}
                  >
                    {sc === 'full'
                      ? t('plotter.scope.rangeFull')
                      : sc === 'visible'
                        ? t('plotter.scope.rangeVisible')
                        : t('plotter.scope.rangeCursors')}
                  </button>
                ))}
              </div>
            </div>

            {cursors.enabled && (
              <>
                <div className={styles.field} style={{ width: '115px' }}>
                  <label className={styles.fieldLabel}>{t('plotter.scope.cursorA')}</label>
                  <SiNumberInput
                    ariaLabel={t('plotter.scope.cursorA')}
                    value={cursors.a}
                    unit={xUnit}
                    onCommit={(v) => {
                      if (v !== null) {
                        const dx = cursors.b - cursors.a;
                        onUpdateCursors({ a: v, ...(cursors.lockDeltaX ? { b: v + dx } : {}) });
                      }
                    }}
                  />
                </div>
                <div className={styles.field} style={{ width: '115px' }}>
                  <label className={styles.fieldLabel}>{t('plotter.scope.cursorB')}</label>
                  <SiNumberInput
                    ariaLabel={t('plotter.scope.cursorB')}
                    value={cursors.b}
                    unit={xUnit}
                    onCommit={(v) => {
                      if (v !== null) {
                        const dx = cursors.b - cursors.a;
                        onUpdateCursors({ b: v, ...(cursors.lockDeltaX ? { a: v - dx } : {}) });
                      }
                    }}
                  />
                </div>
                <label className={styles.checkLabel} style={{ alignSelf: 'flex-end', paddingBottom: '0.28rem' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(cursors.lockDeltaX)}
                    onChange={(e) => onUpdateCursors({ lockDeltaX: e.target.checked })}
                  />
                  <Lock size={11} /> {t('plotter.studio.lockDeltaX')}
                </label>
                <div className={styles.toolbarGroup} style={{ alignSelf: 'flex-end' }}>
                  <button
                    type="button"
                    className={styles.toolBtn}
                    title={t('plotter.studio.jumpRising')}
                    onClick={() => handleJumpCursorEdge('rising')}
                  >
                    <ArrowUpRight size={12} /> {t('plotter.studio.jumpRising')}
                  </button>
                  <button
                    type="button"
                    className={styles.toolBtn}
                    title={t('plotter.studio.jumpFalling')}
                    onClick={() => handleJumpCursorEdge('falling')}
                  >
                    <ArrowDownRight size={12} /> {t('plotter.studio.jumpFalling')}
                  </button>
                </div>
              </>
            )}

            <label className={styles.checkLabel} style={{ alignSelf: 'flex-end', paddingBottom: '0.28rem' }}>
              <input
                type="checkbox"
                checked={Boolean(cursors.yEnabled)}
                onChange={(e) => {
                  const enabled = e.target.checked;
                  const yMin = stats?.min ?? 0;
                  const yMax = stats?.max ?? 1;
                  onUpdateCursors({
                    yEnabled: enabled,
                    y1: cursors.y1 ?? yMin + 0.25 * (yMax - yMin),
                    y2: cursors.y2 ?? yMin + 0.75 * (yMax - yMin),
                  });
                }}
              />
              {t('plotter.studio.yCursors')}
            </label>
            {cursors.yEnabled && (
              <>
                <div className={styles.field} style={{ width: '98px' }}>
                  <label className={styles.fieldLabel}>Y1</label>
                  <SiNumberInput
                    value={cursors.y1 ?? 0}
                    unit={yUnit}
                    onCommit={(v) => v !== null && onUpdateCursors({ y1: v })}
                  />
                </div>
                <div className={styles.field} style={{ width: '98px' }}>
                  <label className={styles.fieldLabel}>Y2</label>
                  <SiNumberInput
                    value={cursors.y2 ?? 1}
                    unit={yUnit}
                    onCommit={(v) => v !== null && onUpdateCursors({ y2: v })}
                  />
                </div>
              </>
            )}

            <div className={styles.toolbarGroup} style={{ marginLeft: 'auto' }}>
              <button type="button" className={styles.toolBtn} onClick={onPinPeaks}>
                <PinIcon size={12} />
                {t('plotter.quick.pinPeaks')}
              </button>
              {cursors.enabled && (
                <>
                  <button
                    type="button"
                    data-testid="quick-follow-shade-ab"
                    className={`${styles.toolBtn} ${hasFollowShade ? styles.toolBtnActive : ''}`}
                    onClick={onToggleFollowShade}
                  >
                    {t('plotter.quick.followShadeAB')}
                  </button>
                  <button
                    type="button"
                    data-testid="quick-shade-ab"
                    className={styles.toolBtn}
                    onClick={onShadeAB}
                  >
                    {t('plotter.quick.shadeAB')}
                  </button>
                </>
              )}
              <button
                type="button"
                className={styles.toolBtn}
                title={t('plotter.quick.annotateRiseTip')}
                onClick={onAnnotateRiseTime}
              >
                <SparklesIcon size={12} />
                {t('plotter.quick.annotateRise')}
              </button>
            </div>
          </div>

          <div className={styles.metricsGrid}>
            {cursors.enabled && cursorReadout && (
              <>
                {renderTile(`${t('plotter.scope.cursorA')} (${cursorReadout.labelA})`, formatEng(cursorReadout.ya, yUnit))}
                {renderTile(`${t('plotter.scope.cursorB')} (${cursorReadout.labelB})`, formatEng(cursorReadout.yb, yUnit))}
                {renderTile(t('plotter.scope.deltaX'), formatEng(cursorReadout.dx, xUnit))}
                {renderTile(t('plotter.scope.invDeltaX'), fmtOrNa(cursorReadout.freq, freqUnit))}
                {renderTile(t('plotter.scope.deltaY'), formatEng(cursorReadout.dy, yUnit))}
                {renderTile(t('plotter.scope.slope'), fmtOrNa(cursorReadout.slope, slopeUnit))}
              </>
            )}

            {cursors.yEnabled && cursors.y1 !== undefined && cursors.y2 !== undefined && (
              renderTile('ΔY (Y2−Y1)', formatEng(cursors.y2 - cursors.y1, yUnit))
            )}

            {eyeMetrics ? (
              <>
                {eyeMaskRes && (
                  <div className={styles.metricTile} data-testid="plotter-eye-mask-badge">
                    <div className={styles.metricLabel}>{t('plotter.studio.eyeMask')}</div>
                    <div className={styles.metricValue}>
                      <span className={eyeMaskRes.passed ? studio.maskBadgePass : studio.maskBadgeFail}>
                        {eyeMaskRes.passed ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                        {eyeMaskRes.passed
                          ? t('plotter.studio.eyeMaskPass')
                          : `${t('plotter.studio.eyeMaskFail')} (${eyeMaskRes.violationCount})`}
                      </span>
                    </div>
                  </div>
                )}
                {renderTile(t('plotter.scope.eyeHeight'), formatEng(eyeMetrics.eyeHeight, yUnit))}
                {renderTile(t('plotter.scope.eyeWidth'), formatEng(eyeMetrics.eyeWidth, xUnit))}
                {renderTile(t('plotter.scope.eyeOpening'), `${eyeMetrics.eyeOpeningPct.toFixed(1)}%`)}
                {renderTile(t('plotter.scope.jitterPP'), formatEng(eyeMetrics.jitterPP, xUnit))}
                {renderTile(t('plotter.scope.eyeSnr'), `${eyeMetrics.snrDb.toFixed(1)} dB`)}
                {renderTile(t('plotter.scope.crossing'), `${eyeMetrics.crossingPct.toFixed(1)}%`)}
              </>
            ) : (
              measurements && (
                <>
                  {renderTile(t('plotter.scope.rise1090'), fmtOrNa(measurements.riseTime1090, xUnit))}
                  {renderTile(t('plotter.scope.rise2080'), fmtOrNa(measurements.riseTime2080, xUnit))}
                  {renderTile(t('plotter.scope.fall9010'), fmtOrNa(measurements.fallTime9010, xUnit))}
                  {renderTile(t('plotter.scope.period'), fmtOrNa(measurements.period, xUnit))}
                  {renderTile(t('plotter.scope.freq'), fmtOrNa(measurements.frequency, freqUnit))}
                  {renderTile(
                    t('plotter.scope.duty'),
                    measurements.dutyCyclePct !== null ? `${measurements.dutyCyclePct.toFixed(1)}%` : '—'
                  )}
                  {renderTile(t('plotter.scope.slewRise'), fmtOrNa(measurements.risingSlewRate, slopeUnit))}
                  {renderTile(
                    t('plotter.scope.overshoot'),
                    measurements.overshootPct !== null ? `${measurements.overshootPct.toFixed(2)}%` : '—'
                  )}
                  {renderTile(
                    t('plotter.scope.undershoot'),
                    measurements.undershootPct !== null ? `${measurements.undershootPct.toFixed(2)}%` : '—'
                  )}
                  {renderTile(t('plotter.scope.settling'), fmtOrNa(measurements.settlingTime, xUnit))}
                  {delayMeas && (
                    <>
                      {renderTile(t('plotter.scope.tpdRise'), fmtOrNa(delayMeas.tpdRise, xUnit))}
                      {renderTile(t('plotter.scope.tpdFall'), fmtOrNa(delayMeas.tpdFall, xUnit))}
                    </>
                  )}
                </>
              )
            )}
          </div>

          {/* All-Traces Cursor Comparison Table */}
          {cursorTableRows.length > 1 && (
            <div className={styles.previewTableWrap} style={{ marginTop: '0.7rem' }}>
              <table className={styles.dataTable}>
                <thead>
                  <tr>
                    <th>{t('plotter.table.trace')}</th>
                    <th>Y(A)</th>
                    <th>Y(B)</th>
                    <th>ΔY</th>
                    <th>ΔY/ΔX</th>
                  </tr>
                </thead>
                <tbody>
                  {cursorTableRows.map(({ tr, ya, yb, dy, slope }) => {
                    const u = tr.config.unit ?? '';
                    const su = u && xUnit ? `${u}/${xUnit}` : '';
                    const isActive = tr.config.id === activeTrace?.config.id;
                    return (
                      <tr
                        key={tr.config.id}
                        className={isActive ? styles.dataTableRowActive : undefined}
                        onClick={() => onSelectActiveTrace(tr.config.id)}
                        style={{ cursor: 'pointer' }}
                      >
                        <td>
                          <span className={styles.tableTraceCell}>
                            <span className={styles.traceSwatch} style={{ background: tr.config.color }} />
                            {tr.config.label}
                          </span>
                        </td>
                        <td>{fmtOrNa(ya, u)}</td>
                        <td>{fmtOrNa(yb, u)}</td>
                        <td>{fmtOrNa(dy, u)}</td>
                        <td>{fmtOrNa(slope, su)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 1B: Multi-Trace Comparison Matrix */}
      {tab === 'matrix' && (
        <MultiTraceMatrix traces={traces} figure={figure} cursors={cursors} xUnit={xUnit} />
      )}

      {/* TAB 2: Statistics & Scientific Curve Fit */}
      {tab === 'stats' && (
        <div>
          <div className={styles.controlRow}>
            <div className={styles.field}>
              <label className={styles.fieldLabel}>{t('plotter.scope.targetTrace')}</label>
              <select
                className={styles.select}
                value={activeTrace?.config.id ?? ''}
                onChange={(e) => onSelectActiveTrace(e.target.value)}
              >
                {analogTraces.map((tr) => (
                  <option key={tr.config.id} value={tr.config.id}>
                    {tr.config.label}
                  </option>
                ))}
              </select>
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel}>Window</label>
              <div className={styles.toolbarGroup}>
                {(['full', 'visible', 'cursors'] as RangeScope[]).map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    className={`${styles.toolBtn} ${rangeScope === sc ? styles.toolBtnActive : ''}`}
                    onClick={() => setRangeScope(sc)}
                  >
                    {sc === 'full'
                      ? t('plotter.scope.rangeFull')
                      : sc === 'visible'
                        ? t('plotter.scope.rangeVisible')
                        : t('plotter.scope.rangeCursors')}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {stats && (
            <div className={styles.metricsGrid} style={{ marginBottom: '0.75rem' }}>
              {renderTile(t('plotter.stats.samples'), String(stats.count))}
              {renderTile(t('plotter.stats.min'), formatEng(stats.min, yUnit))}
              {renderTile(t('plotter.stats.max'), formatEng(stats.max, yUnit))}
              {renderTile(t('plotter.stats.vpp'), formatEng(stats.peakToPeak, yUnit))}
              {renderTile(t('plotter.stats.mean'), formatEng(stats.mean, yUnit))}
              {renderTile(t('plotter.stats.median'), formatEng(stats.median, yUnit))}
              {renderTile(t('plotter.stats.std'), formatEng(stats.std, yUnit))}
              {renderTile(t('plotter.stats.rms'), formatEng(stats.rms, yUnit))}
              {renderTile(t('plotter.stats.acRms'), formatEng(stats.acRms, yUnit))}
              {renderTile(t('plotter.stats.crest'), `${stats.crestFactorDb.toFixed(2)} dB`)}
              {renderTile(t('plotter.stats.iqr'), formatEng(stats.iqr, yUnit))}
              {renderTile(t('plotter.stats.p5p95'), `${formatEng(stats.p5)} / ${formatEng(stats.p95)}`)}
              {renderTile(t('plotter.stats.skew'), stats.skewness.toFixed(3))}
              {renderTile(t('plotter.stats.kurtosis'), stats.kurtosis.toFixed(3))}
              {renderTile(
                t('plotter.stats.integral'),
                formatEng(stats.integral, yUnit && xUnit ? `${yUnit}·${xUnit}` : '')
              )}
              {renderTile(t('plotter.stats.power'), formatEng(stats.avgPower, yUnit ? `${yUnit}²` : ''))}
            </div>
          )}

          <div className={styles.fitBox}>
            <div className={styles.controlRow} style={{ marginBottom: '0.45rem' }}>
              <label className={styles.checkLabel}>
                <input
                  type="checkbox"
                  checked={figure.regression.enabled}
                  onChange={(e) =>
                    onUpdateFigure({
                      regression: {
                        ...figure.regression,
                        enabled: e.target.checked,
                        traceId: activeTrace?.config.id ?? null,
                      },
                    })
                  }
                />
                <strong>{t('plotter.fit.title')}</strong> — {t('plotter.fit.enable')}
              </label>

              <select
                className={styles.select}
                style={{ width: 'auto' }}
                data-testid="plotter-fit-model"
                value={fitModel}
                onChange={(e) =>
                  onUpdateFigure({
                    regression: {
                      ...figure.regression,
                      model: e.target.value as CurveFitModel,
                      traceId: activeTrace?.config.id ?? null,
                    },
                  })
                }
              >
                <option value="poly">{t('plotter.studio.fitPoly')}</option>
                <option value="exp">{t('plotter.studio.fitExp')}</option>
                <option value="gaussian">{t('plotter.studio.fitGaussian')}</option>
                <option value="damped-sine">{t('plotter.studio.fitDampedSine')}</option>
                <option value="power">{t('plotter.studio.fitPower')}</option>
              </select>

              {fitModel === 'poly' && (
                <select
                  className={styles.select}
                  style={{ width: 'auto' }}
                  value={figure.regression.degree}
                  onChange={(e) =>
                    onUpdateFigure({
                      regression: {
                        ...figure.regression,
                        degree: Number(e.target.value) as 1 | 2 | 3,
                        traceId: activeTrace?.config.id ?? null,
                      },
                    })
                  }
                >
                  <option value={1}>{t('plotter.fit.deg1')}</option>
                  <option value={2}>{t('plotter.fit.deg2')}</option>
                  <option value={3}>{t('plotter.fit.deg3')}</option>
                </select>
              )}

              <label className={styles.checkLabel}>
                <input
                  type="checkbox"
                  checked={Boolean(figure.regression.showResiduals)}
                  onChange={(e) =>
                    onUpdateFigure({
                      regression: {
                        ...figure.regression,
                        showResiduals: e.target.checked,
                      },
                    })
                  }
                />
                {t('plotter.studio.showResiduals')}
              </label>
            </div>

            {regression && (
              <div className={styles.fitStats}>
                <span>{regression.equation}</span>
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

      {/* TAB 3: Safe Waveform Calculator with DSP operators & live editing */}
      {tab === 'calc' && (
        <div>
          <div className={styles.calcForm}>
            <div className={styles.field}>
              <label className={styles.fieldLabel}>
                {editingDerivedId ? t('plotter.calc.editing') : t('plotter.calc.title')}
              </label>
              <input
                type="text"
                className={`${styles.input} ${styles.inputMono}`}
                placeholder={t('plotter.calc.exprPlaceholder')}
                value={expr}
                onChange={(e) => setExpr(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSubmitCalc();
                }}
              />
            </div>
            {!editingDerivedId && (
              <>
                <div className={styles.field}>
                  <label className={styles.fieldLabel}>{t('plotter.calc.namePlaceholder')}</label>
                  <input
                    type="text"
                    className={styles.input}
                    placeholder="e.g. V(diff)"
                    value={calcLabel}
                    onChange={(e) => setCalcLabel(e.target.value)}
                  />
                </div>
                <div className={styles.field}>
                  <label className={styles.fieldLabel}>Unit</label>
                  <input
                    type="text"
                    className={`${styles.input} ${styles.inputMono}`}
                    placeholder="V, W, dB"
                    value={calcUnit}
                    onChange={(e) => setCalcUnit(e.target.value)}
                  />
                </div>
              </>
            )}
            <div className={styles.toolbarGroup}>
              <button
                type="button"
                className={`${styles.toolBtn} ${styles.toolBtnPrimary}`}
                onClick={handleSubmitCalc}
              >
                {editingDerivedId ? t('plotter.calc.update') : t('plotter.calc.addTrace')}
              </button>
              {editingDerivedId && (
                <button
                  type="button"
                  className={styles.toolBtn}
                  onClick={() => {
                    setEditingDerivedId(null);
                    setExpr('');
                  }}
                >
                  {t('plotter.data.pasteCancel')}
                </button>
              )}
            </div>
          </div>

          {calcError && <div className={styles.errorBanner}>{calcError}</div>}

          {derivedTraces.length > 0 && (
            <div style={{ marginTop: '0.55rem' }}>
              <div className={styles.fieldLabel} style={{ marginBottom: '0.25rem' }}>
                {t('plotter.calc.existingDerived')}
              </div>
              <div className={styles.signalChips}>
                {derivedTraces.map((tr) => (
                  <button
                    key={tr.config.id}
                    type="button"
                    className={`${styles.signalChip} ${
                      editingDerivedId === tr.config.id ? styles.signalChipActive : ''
                    }`}
                    onClick={() => {
                      setEditingDerivedId(tr.config.id);
                      setExpr(tr.config.expression ?? '');
                    }}
                  >
                    <span className={styles.traceSwatch} style={{ background: tr.config.color }} />
                    {tr.config.label} = {tr.config.expression}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div style={{ marginTop: '0.6rem' }}>
            <div className={styles.fieldLabel} style={{ marginBottom: '0.25rem' }}>
              {t('plotter.calc.signalsHint')}
            </div>
            <div className={styles.signalChips}>
              {signalNames.slice(0, 16).map((name) => (
                <button
                  key={name}
                  type="button"
                  className={styles.signalChip}
                  onClick={() => setExpr((prev) => (prev ? `${prev} ${name}` : name))}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>

          <div style={{ marginTop: '0.5rem' }}>
            <div className={styles.fieldLabel} style={{ marginBottom: '0.25rem' }}>
              {t('plotter.calc.funcsHint')}
            </div>
            <div className={styles.signalChips}>
              {CALC_FUNCTIONS.map((fn) => (
                <button
                  key={fn}
                  type="button"
                  className={styles.signalChip}
                  onClick={() => setExpr((prev) => (prev ? `${prev} + ${fn}` : fn))}
                >
                  {fn}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Figure Style, Axes, Per-Subplot Controls, Spans & Matplotlib Code */}
      {tab === 'style' && (
        <StyleAndAxesPanel
          traces={traces}
          figure={figure}
          cursors={cursors}
          xUnit={xUnit}
          onUpdateFigure={onUpdateFigure}
          onSelectSpan={onSelectSpan}
          onResetZoom={onResetZoom}
          onClearHomeLimits={onClearHomeLimits}
        />
      )}
    </section>
  );
}
