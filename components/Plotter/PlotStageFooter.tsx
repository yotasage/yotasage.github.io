import { IconActivity as Activity } from './PlotterIcons';
import { useI18n } from '../../lib/ui/i18n';
import { CursorSnapMode, CursorState, formatEng } from '../../lib/plotter/types';
import styles from '../../styles/Plotter.module.css';
import studio from '../../styles/PlotterStudio.module.css';
import { useEffect, useState } from 'react';
import type { PlotHostLink } from './usePlotHost';
import { traceCount, useHostMetas } from './useHostMetas';
import type { PageTrace } from '../../lib/plotter/traceResolve';

interface PlotStageFooterProps {
  plotHost: PlotHostLink;
  traces: PageTrace[];
  activeTrace: PageTrace | null;
  cursors: CursorState;
  snapMode: CursorSnapMode;
  xUnit: string;
  hoveredTraceLabel: string | null;
  hoverReadout: { hx: number; hy: number } | null;
  fftStatus: string | null;
  onResetZoom: () => void;
  onSendToFft: () => void;
}

export default function PlotStageFooter({
  plotHost,
  traces,
  activeTrace,
  cursors,
  snapMode,
  xUnit,
  hoveredTraceLabel,
  hoverReadout,
  fftStatus,
  onResetZoom,
  onSendToFft,
}: PlotStageFooterProps) {
  const { t } = useI18n();

  const dx = cursors.b - cursors.a;
  const invDx = Math.abs(dx) > 1e-18 ? Math.abs(1 / dx) : Number.NaN;
  // The cursors' samples from the core's `cursors` query (P3c3a), asked when the cursors or the traces change.
  const metas = useHostMetas(plotHost);
  const [cursorAns, setCursorAns] = useState<{ a: { traceId: string | null; y: number }; b: { traceId: string | null; y: number } } | null>(null);
  const activeId = activeTrace?.config.id ?? null;
  useEffect(() => {
    if (!cursors.enabled) return;
    let live = true;
    const msg = { a: cursors.a, b: cursors.b, aTraceId: cursors.aTraceId ?? null, bTraceId: cursors.bTraceId ?? null, snapMode, activeTraceId: activeId, rows: false };
    void plotHost.cursorQuery.ask('footer', msg).then((r) => {
      if (live && r) setCursorAns({ a: r.a, b: r.b });
    });
    return () => {
      live = false;
    };
  }, [plotHost, cursors.enabled, cursors.a, cursors.b, cursors.aTraceId, cursors.bTraceId, snapMode, activeId, traces, metas]);
  const traceOf = (id: string | null | undefined) => (id ? (traces.find((tr) => tr.config.id === id) ?? null) : null);
  const sampleA = { trace: traceOf(cursorAns?.a.traceId), y: cursorAns?.a.y ?? Number.NaN };
  const sampleB = { trace: traceOf(cursorAns?.b.traceId), y: cursorAns?.b.y ?? Number.NaN };
  const yA = sampleA.y;
  const yB = sampleB.y;
  const dy = yB - yA;
  const slope = Math.abs(dx) > 1e-18 && Number.isFinite(dy) ? dy / dx : Number.NaN;
  const unitA = sampleA.trace?.config.unit ?? activeTrace?.config.unit ?? '';
  const unitB = sampleB.trace?.config.unit ?? activeTrace?.config.unit ?? '';

  return (
    <>
      {/* Live Active-Trace & Cursor Readout Bar */}
      <div className={styles.readoutBar} data-testid="plotter-readout-bar">
        <div className={styles.readoutItems}>
          {traces.length > 0 && activeTrace && (
            <span className={styles.activeTraceBadge} data-testid="readout-active-trace" title={t('plotter.readout.activeTraceTip')}>
              <span className={styles.traceSwatch} style={{ background: activeTrace.config.color }} />
              <span className={styles.activeTraceLabel}>{t('plotter.readout.activeTrace')}:</span>
              <span>{activeTrace.config.label}</span>
            </span>
          )}
          {cursors.enabled ? (
            <>
              <span data-testid="readout-cursor-a">
                <span className={styles.cursorTagA}>A:</span> {formatEng(cursors.a, xUnit)}
                {Number.isFinite(yA) ? ` (${formatEng(yA, unitA)})` : ''}
                {snapMode === 'closest' && sampleA.trace ? ` [${sampleA.trace.config.label}]` : ''}
              </span>
              <span data-testid="readout-cursor-b">
                <span className={styles.cursorTagB}>B:</span> {formatEng(cursors.b, xUnit)}
                {Number.isFinite(yB) ? ` (${formatEng(yB, unitB)})` : ''}
                {snapMode === 'closest' && sampleB.trace ? ` [${sampleB.trace.config.label}]` : ''}
              </span>
              <span>
                <strong>&Delta;X:</strong> {formatEng(dx, xUnit)}
                {xUnit === 's' && Number.isFinite(invDx) ? ` (${formatEng(invDx, 'Hz')})` : ''}
              </span>
              {Number.isFinite(dy) && (
                <span>
                  <strong>&Delta;Y:</strong> {formatEng(dy, unitA)}
                </span>
              )}
              {Number.isFinite(slope) && (
                <span className={styles.readoutSlope}>
                  <strong>&Delta;Y/&Delta;X:</strong>{' '}
                  {formatEng(slope, unitA && xUnit ? `${unitA}/${xUnit}` : '')}
                </span>
              )}
            </>
          ) : (
            <span>
              {activeTrace ? `${(traceCount(metas, activeTrace) ?? 0).toLocaleString()} pts` : '—'}
            </span>
          )}
        </div>
        <div className={studio.compactLimitActions}>
          <button
            type="button"
            data-testid="quick-reset-limits"
            className={styles.toolBtn}
            onClick={onResetZoom}
          >
            {t('plotter.action.resetZoom')}
          </button>
          <button
            type="button"
            className={`${styles.toolBtn} ${styles.toolBtnPrimary}`}
            title={t('plotter.action.sendFftTip')}
            onClick={onSendToFft}
            disabled={!activeTrace}
          >
            <Activity size={13} />
            {fftStatus || t('plotter.action.sendFft')}
          </button>
        </div>
        {/* The mouse hint itself is on the shell's status line (U1b); this line shows only a hover description. */}
        {(hoveredTraceLabel || hoverReadout) && (
          <div className={styles.readoutHint}>
            {hoveredTraceLabel
              ? `${hoveredTraceLabel} — click to select or drag to subplot`
              : `x = ${formatEng(hoverReadout!.hx, xUnit)} · y = ${formatEng(hoverReadout!.hy, activeTrace?.config.unit ?? '')}`}
          </div>
        )}
      </div>
    </>
  );
}
