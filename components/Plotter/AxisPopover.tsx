import { IconX as X } from './PlotterIcons';
import { FigureConfig } from '../../lib/plotter/types';
import { yLeftLogShown, yLeftScalePatch } from '../../lib/plotter/specScale';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Plotter.module.css';
import studio from '../../styles/PlotterStudio.module.css';
import SiNumberInput from './SiNumberInput';

export interface AxisPopoverState {
  axis: 'x' | 'yLeft' | 'yRight';
  subplot: number;
  xPx: number;
  yPx: number;
}

interface AxisPopoverProps {
  popover: AxisPopoverState;
  figure: FigureConfig;
  xUnit: string;
  onUpdateFigure: (patch: Partial<FigureConfig>) => void;
  onClose: () => void;
}

export default function AxisPopover({
  popover,
  figure,
  xUnit,
  onUpdateFigure,
  onClose,
}: AxisPopoverProps) {
  const { t } = useI18n();
  const subCfg = figure.subplotConfigs?.[popover.subplot];

  const home = (h: [number | null, number | null] | null | undefined): [number, number] | null =>
    h && h[0] !== null && h[1] !== null ? [h[0], h[1]] : null;
  const curLim: [number, number] | null =
    popover.axis === 'x'
      ? (figure.xLim ?? home(figure.homeXLim))
      : popover.axis === 'yRight'
        ? (subCfg?.yRightLim ?? figure.yRightLim)
        : (subCfg?.yLeftLim ?? figure.yLeftLim ?? (popover.subplot === 0 ? home(figure.homeYLeftLim) : null));

  const curLog =
    popover.axis === 'x'
      ? figure.xScale === 'log'
      : popover.axis === 'yRight'
        ? figure.yRightScale === 'log'
        : figure.mode === 'spectrogram'
          ? yLeftLogShown(figure)
          : (subCfg?.yLeftScale ? subCfg.yLeftScale === 'log' : figure.yLeftScale === 'log');

  // Typed limits are document edits (architecture §3): X and the first lane's left Y set the home limits (one undo
  // entry, and the view goes to them: one zoom history entry); other axes have no home limit and set the view.
  const setLim = (next: [number, number] | null) => {
    if (popover.axis === 'x') {
      onUpdateFigure({ homeXLim: next, xLim: null });
      return;
    }
    if (popover.axis === 'yLeft' && popover.subplot === 0) {
      const { yLeftLim: _drop, ...sub0 } = figure.subplotConfigs?.[0] ?? {};
      void _drop;
      onUpdateFigure({ homeYLeftLim: next, yLeftLim: null, subplotConfigs: { ...(figure.subplotConfigs ?? {}), 0: sub0 } });
      return;
    }
    const nextSubs = {
      ...(figure.subplotConfigs ?? {}),
      [popover.subplot]: {
        ...(figure.subplotConfigs?.[popover.subplot] ?? {}),
        ...(popover.axis === 'yRight' ? { yRightLim: next } : { yLeftLim: next }),
      },
    };
    if (popover.subplot === 0) {
      onUpdateFigure({
        ...(popover.axis === 'yRight' ? { yRightLim: next } : { yLeftLim: next }),
        subplotConfigs: nextSubs,
      });
    } else {
      onUpdateFigure({ subplotConfigs: nextSubs });
    }
  };

  const setLog = (enabled: boolean) => {
    const scale: 'linear' | 'log' = enabled ? 'log' : 'linear';
    if (popover.axis === 'x') {
      onUpdateFigure({ xScale: scale });
      return;
    }
    if (popover.axis === 'yRight') {
      onUpdateFigure({ yRightScale: scale });
      return;
    }
    if (figure.mode === 'spectrogram') {
      onUpdateFigure(yLeftScalePatch(figure, scale));
      return;
    }
    const nextSubs = {
      ...(figure.subplotConfigs ?? {}),
      [popover.subplot]: {
        ...(figure.subplotConfigs?.[popover.subplot] ?? {}),
        yLeftScale: scale,
      },
    };
    onUpdateFigure({
      ...(popover.subplot === 0 ? { yLeftScale: scale } : {}),
      subplotConfigs: nextSubs,
    });
  };

  const title =
    popover.axis === 'x'
      ? `X ${t('plotter.studio.axisSettings')}`
      : popover.axis === 'yRight'
        ? `Y2 (Lane ${popover.subplot + 1}) ${t('plotter.studio.axisSettings')}`
        : `Y (Lane ${popover.subplot + 1}) ${t('plotter.studio.axisSettings')}`;

  return (
    <div
      className={studio.axisPopover}
      style={{
        left: `${Math.max(8, popover.xPx)}px`,
        top: `${Math.max(8, popover.yPx)}px`,
      }}
      data-testid="plotter-axis-popover"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className={studio.axisPopoverHeader}>
        <span>{title}</span>
        <button
          type="button"
          className={styles.iconBtn}
          aria-label={t('plotter.sheet.close')}
          onClick={onClose}
        >
          <X size={13} />
        </button>
      </div>
      <div className={studio.inspectorGrid2}>
        <label className={studio.inspectorField}>
          <span className={studio.inspectorFieldLabel}>Min</span>
          <SiNumberInput
            value={curLim ? curLim[0] : null}
            unit={popover.axis === 'x' ? xUnit : ''}
            allowEmpty
            onCommit={(v) => {
              if (v === null) setLim(null);
              else setLim([v, curLim ? Math.max(curLim[1], v + 1e-9) : v + 1]);
            }}
          />
        </label>
        <label className={studio.inspectorField}>
          <span className={studio.inspectorFieldLabel}>Max</span>
          <SiNumberInput
            value={curLim ? curLim[1] : null}
            unit={popover.axis === 'x' ? xUnit : ''}
            allowEmpty
            onCommit={(v) => {
              if (v === null) setLim(null);
              else setLim([curLim ? Math.min(curLim[0], v - 1e-9) : v - 1, v]);
            }}
          />
        </label>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
        <label className={styles.checkLabel}>
          <input
            type="checkbox"
            checked={curLog}
            onChange={(e) => setLog(e.target.checked)}
          />
          <span>{t('plotter.studio.logScale')}</span>
        </label>
        <button
          type="button"
          className={styles.toolBtn}
          onClick={() => {
            setLim(null);
            onClose();
          }}
        >
          {t('plotter.studio.autoRange')}
        </button>
      </div>
    </div>
  );
}
