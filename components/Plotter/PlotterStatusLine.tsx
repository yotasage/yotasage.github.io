import { useEffect, useMemo, useState } from 'react';
import { formatEng } from '../../lib/plotter/types';
import { toolHint } from '../../lib/plotter/keys';
import shell from '../../styles/PlotterShell.module.css';
import { DOCK_TABS } from './dockTabs';
import { IconDockUp } from './PlotterIcons';
import StatusWait from './StatusWait';
import { traceCount, useHostMetas } from './useHostMetas';
import type { AnalysisTab } from './useAnalysisResults';
import type { PlotterController } from './usePlotterController';

interface StatusLineProps {
  c: PlotterController;
  dockOpen: boolean;
  /** Opens the dock, on a tab when one is given. */
  onOpenDock: (tab?: AnalysisTab) => void;
  /** Below 768 px (U5a): one short line: the undo status, else ΔX and ΔY with A and B on, else the tool's hint; the dock's tabs are the bottom bar's Analysis sheet. */
  phone?: boolean;
}

/**
 * The status line (U3b, design.md §3, F24): the one line under the studio. Left the undo status of the last edit (D37),
 * else the active tool's hint with its keys from the key table; then, with A and B on, ΔX, ΔY, ΔY/ΔX and 1/ΔX (the
 * cursors' own values are badges on the axes since U4b, D18); the active trace's points; the autosave's saved state; and, while the dock
 * is closed, the dock's tabs as small buttons that open it (the dock no longer keeps a row of its own). O3: what runs
 * (StatusWait.tsx), once for the whole page, with its share, time left and cancel.
 */
export default function PlotterStatusLine({ c, dockOpen, onOpenDock, phone = false }: StatusLineProps) {
  const { t, sess, ui, plotHost, activeTrace, resolvedTraces: traces, primaryXUnit: xUnit } = c;
  const { status, flashed } = sess.stage;
  const cursors = sess.cursors;
  const snapMode = cursors.snapMode ?? 'free';
  const hint = useMemo(() => toolHint(ui.tool, t), [ui.tool, t]);

  // The cursors' samples from the core's `cursors` query (P3c3a), asked when the cursors or the traces change.
  const metas = useHostMetas(plotHost);
  const [ans, setAns] = useState<{ a: { traceId: string | null; y: number }; b: { traceId: string | null; y: number } } | null>(null);
  const activeId = activeTrace?.config.id ?? null;
  useEffect(() => {
    if (!cursors.enabled) return undefined;
    let live = true;
    const msg = { a: cursors.a, b: cursors.b, aTraceId: cursors.aTraceId ?? null, bTraceId: cursors.bTraceId ?? null, snapMode, activeTraceId: activeId, rows: false };
    void plotHost.cursorQuery.ask('status', msg).then((r) => {
      if (live && r) setAns({ a: r.a, b: r.b });
    });
    return () => {
      live = false;
    };
  }, [plotHost, cursors.enabled, cursors.a, cursors.b, cursors.aTraceId, cursors.bTraceId, snapMode, activeId, traces, metas]);

  const traceOf = (id: string | null | undefined) => (id ? (traces.find((tr) => tr.config.id === id) ?? null) : null);
  const trA = traceOf(ans?.a.traceId);
  const yA = ans?.a.y ?? Number.NaN;
  const yB = ans?.b.y ?? Number.NaN;
  const unitA = trA?.config.unit ?? activeTrace?.config.unit ?? '';
  const dx = cursors.b - cursors.a;
  const dy = yB - yA;
  const slope = Math.abs(dx) > 1e-18 && Number.isFinite(dy) ? dy / dx : Number.NaN;
  const inv = Math.abs(dx) > 1e-18 ? 1 / Math.abs(dx) : Number.NaN;
  const invUnit = xUnit === 's' ? 'Hz' : xUnit ? `1/${xUnit}` : '';

  const count = activeTrace ? traceCount(metas, activeTrace) : null;
  const saveText = sess.saveState === 'saving' ? t('plotter.status.saving') : sess.saveState === 'saved' ? t('plotter.status.saved') : t('plotter.status.unsaved');

  return (
    <>
      {phone && cursors.enabled && !status && !ui.notice ? null : status ? (
        <span className={shell.statusHint} role="status" data-testid="plotter-undo-status" data-flashed={flashed}>{status}</span>
      ) : ui.notice ? (
        <span className={shell.statusHint} role="status" data-testid="plotter-status-notice">{ui.notice}</span>
      ) : (
        <span className={shell.statusHint} data-testid="plotter-status-hint" data-tool={ui.tool} title={hint}>{hint}</span>
      )}
      <StatusWait t={t} phone={phone} />
      {cursors.enabled && (
        <span className={shell.statusCursors} data-testid="plotter-status-cursors" title={t('plotter.status.cursorsTip')}>
          <span data-testid="plotter-status-dx"><b>ΔX</b> {formatEng(dx, xUnit)}</span>
          {Number.isFinite(dy) && <span data-testid="plotter-status-dy"><b>ΔY</b> {formatEng(dy, unitA)}</span>}
          {!phone && Number.isFinite(slope) && <span data-testid="plotter-status-slope"><b>ΔY/ΔX</b> {formatEng(slope, unitA && xUnit ? `${unitA}/${xUnit}` : '')}</span>}
          {!phone && Number.isFinite(inv) && <span data-testid="plotter-status-invdx"><b>1/ΔX</b> {formatEng(inv, invUnit)}</span>}
        </span>
      )}
      {!phone && activeTrace && count !== null && (
        <span className={shell.statusItem} data-testid="plotter-status-points" title={t('plotter.status.pointsTip', { trace: activeTrace.config.label })}>
          {t('plotter.status.points', { count: count.toLocaleString() })}
        </span>
      )}
      {!phone && <span
        className={shell.statusItem}
        data-testid="plotter-save-state"
        data-state={sess.saveState}
        title={sess.saveState === 'unsaved' ? t('plotter.status.unsavedTip') : t('plotter.status.savedTip')}
      >
        {saveText}
      </span>}
      {!dockOpen && !phone && (
        <span className={shell.statusDock}>
          <span role="tablist" aria-label={t('plotter.status.dockTabs')} className={shell.statusTabs}>
            {DOCK_TABS.map((d) => (
              <button
                key={d.id}
                type="button"
                role="tab"
                aria-selected={false}
                aria-controls="plotter-dock"
                aria-label={t(d.label)}
                title={t(d.label)}
                data-testid={`plotter-status-tab-${d.id}`}
                className={shell.statusBtn}
                onClick={() => onOpenDock(d.id)}
              >
                {d.icon}
              </button>
            ))}
          </span>
          <button
            type="button"
            className={shell.statusBtn}
            data-testid="plotter-dock-toggle"
            aria-expanded={false}
            aria-controls="plotter-dock"
            aria-label={t('plotter.shell.dockOpen')}
            title={t('plotter.shell.dockOpen')}
            onClick={() => onOpenDock()}
          >
            <IconDockUp />
          </button>
        </span>
      )}
    </>
  );
}
