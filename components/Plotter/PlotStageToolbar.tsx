import { Activity, Command, Minimize2, PanelLeft, PanelRight } from './StudioIcons';
import {
  CursorSnapMode,
  CursorState,
  FigureConfig,
  InteractionTool,
  PLOT_THEMES,
  PlotMode,
  PlotThemeChoice,
} from '../../lib/plotter/types';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Plotter.module.css';
import studio from '../../styles/PlotterStudio.module.css';
import {
  IconArrowLeft as ArrowLeft,
  IconArrowRight as ArrowRight,
  IconCheck as CheckIcon,
  IconCopy as CopyIcon,
  IconDownload as DownloadIcon,
  IconGrid as Grid,
  IconHelpCircle as HelpIcon,
  IconLayers as Layers,
  IconMaximize as Maximize2,
  IconRedo as RedoIcon,
  IconResetView as ResetViewIcon,
  IconSunPaper as PaperIcon,
  IconTrash as Trash2,
  IconUndo as UndoIcon,
} from './PlotterIcons';

const PLOT_MODES: PlotMode[] = [
  'line',
  'scatter',
  'step',
  'stem',
  'bar',
  'area',
  'histogram',
  'xy',
  'eye',
  'digital',
];

interface PlotStageToolbarProps {
  figure: FigureConfig;
  cursors: CursorState;
  tool: InteractionTool;
  snapMode: CursorSnapMode;
  isPaperPreview: boolean;
  isFullscreen?: boolean;
  leftCollapsed?: boolean;
  rightCollapsed?: boolean;
  totalPinsAndNotes: number;
  canUndo: boolean;
  canRedo: boolean;
  /** "Undo: Move marker M1 · Ctrl+Z" (B2b). */
  undoTitle: string;
  redoTitle: string;
  canZoomBack: boolean;
  canZoomForward: boolean;
  copiedPng: boolean;
  onToolChange: (tool: InteractionTool) => void;
  onTogglePaperPreview: () => void;
  onToggleFullscreen?: () => void;
  onToggleLeftDrawer?: () => void;
  onToggleRightDrawer?: () => void;
  onOpenCommandPalette?: () => void;
  onUpdateFigure: (patch: Partial<FigureConfig>) => void;
  onUpdateCursors: (patch: Partial<CursorState>) => void;
  onClearSelection: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onZoomBack: () => void;
  onZoomForward: () => void;
  onResetZoom: () => void;
  onCopyPng: () => void;
  onOpenExport: () => void;
  onOpenShortcuts: () => void;
}

export default function PlotStageToolbar({
  figure,
  cursors,
  snapMode,
  isPaperPreview,
  isFullscreen = false,
  leftCollapsed = false,
  rightCollapsed = false,
  totalPinsAndNotes,
  canUndo,
  canRedo,
  undoTitle,
  redoTitle,
  canZoomBack,
  canZoomForward,
  copiedPng,
  onTogglePaperPreview,
  onToggleFullscreen,
  onToggleLeftDrawer,
  onToggleRightDrawer,
  onOpenCommandPalette,
  onUpdateFigure,
  onUpdateCursors,
  onClearSelection,
  onUndo,
  onRedo,
  onZoomBack,
  onZoomForward,
  onResetZoom,
  onCopyPng,
  onOpenExport,
  onOpenShortcuts,
}: PlotStageToolbarProps) {
  const { t } = useI18n();
  const miniFftOn = Boolean(figure.miniFft?.enabled);

  return (
    <div className={studio.stageToolbarStack}>
      <div className={studio.toolbarTopRow}>
        <div className={styles.toolbarGroup}>
          {onToggleLeftDrawer && (
            <button
              type="button"
              className={`${styles.toolBtn} ${styles.iconToolBtn} ${!leftCollapsed ? styles.toolBtnActive : ''}`}
              title={t('plotter.studio.leftDrawer')}
              aria-label={t('plotter.studio.leftDrawer')}
              data-testid="plotter-toggle-left-drawer"
              onClick={onToggleLeftDrawer}
            >
              <PanelLeft size={14} />
            </button>
          )}

          <select
            aria-label="Plot type"
            data-testid="plotter-mode-select"
            className={styles.toolbarSelect}
            value={figure.mode}
            onChange={(e) => onUpdateFigure({ mode: e.target.value as PlotMode })}
          >
            {PLOT_MODES.map((m) => (
              <option key={m} value={m}>
                {t(`plotter.mode.${m}` as Parameters<typeof t>[0])}
              </option>
            ))}
          </select>

          <select
            aria-label="Plot theme"
            data-testid="plotter-theme-select"
            className={styles.toolbarSelect}
            value={figure.theme}
            onChange={(e) => onUpdateFigure({ theme: e.target.value as PlotThemeChoice })}
          >
            <option value="auto">{t('plotter.theme.auto')}</option>
            {Object.values(PLOT_THEMES).map((th) => (
              <option key={th.id} value={th.id}>
                {th.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            className={`${styles.toolBtn} ${styles.iconToolBtn} ${isPaperPreview ? styles.toolBtnActive : ''}`}
            title={t('plotter.action.paperPreview')}
            aria-label={t('plotter.action.paperPreview')}
            onClick={onTogglePaperPreview}
          >
            <PaperIcon size={14} />
          </button>

          <div className={styles.toolbarInlineField}>
            <label htmlFor="plotter-snap-select" className={styles.toolbarLabel}>
              {t('plotter.snap.label')}:
            </label>
            <select
              id="plotter-snap-select"
              data-testid="plotter-snap-select"
              className={styles.toolbarSelect}
              value={snapMode}
              onChange={(e) => onUpdateCursors({ snapMode: e.target.value as CursorSnapMode })}
            >
              <option value="free">{t('plotter.snap.free')}</option>
              <option value="selected">{t('plotter.snap.selected')}</option>
              <option value="closest">{t('plotter.snap.closest')}</option>
            </select>
          </div>
        </div>

        <div className={studio.toolbarTopRight} data-testid="plotter-toolbar-top-right">
          <button
            type="button"
            className={`${styles.toolBtn} ${styles.iconToolBtn}`}
            title={`${t('plotter.shortcuts.title')} (?)`}
            aria-label={t('plotter.shortcuts.title')}
            data-testid="plotter-open-shortcuts"
            onClick={onOpenShortcuts}
          >
            <HelpIcon size={13} />
          </button>

          {onToggleRightDrawer && (
            <button
              type="button"
              className={`${styles.toolBtn} ${styles.iconToolBtn} ${!rightCollapsed ? styles.toolBtnActive : ''}`}
              title={t('plotter.studio.rightDrawer')}
              aria-label={t('plotter.studio.rightDrawer')}
              data-testid="plotter-toggle-right-drawer"
              onClick={onToggleRightDrawer}
            >
              <PanelRight size={14} />
            </button>
          )}
        </div>
      </div>

      <div className={studio.toolbarSecondRow}>
        <div className={styles.toolbarGroup}>
          <button
            type="button"
            className={`${styles.toolBtn} ${cursors.enabled ? styles.toolBtnActive : ''}`}
            title={`${t('plotter.action.toggleCursors')} (C)`}
            data-testid="plotter-toggle-ab"
            onClick={() => onUpdateCursors({ enabled: !cursors.enabled })}
          >
            A/B
          </button>
          <button
            type="button"
            className={`${styles.toolBtn} ${cursors.yEnabled ? styles.toolBtnActive : ''}`}
            title={t('plotter.studio.yCursors')}
            data-testid="plotter-toggle-y1y2"
            onClick={() => onUpdateCursors({ yEnabled: !cursors.yEnabled })}
          >
            Y1/Y2
          </button>
          <button
            type="button"
            className={`${styles.toolBtn} ${miniFftOn ? styles.toolBtnActive : ''}`}
            title={t('plotter.studio.miniFft')}
            data-testid="plotter-toggle-minifft"
            onClick={() =>
              onUpdateFigure({
                miniFft: {
                  enabled: !miniFftOn,
                  window: figure.miniFft?.window ?? 'full',
                  traceId: figure.miniFft?.traceId ?? null,
                },
              })
            }
          >
            <Activity size={12} /> FFT
          </button>
          <button
            type="button"
            className={`${styles.toolBtn} ${figure.xScale === 'log' ? styles.toolBtnActive : ''}`}
            onClick={() => onUpdateFigure({ xScale: figure.xScale === 'log' ? 'linear' : 'log' })}
          >
            {t('plotter.action.logX')}
          </button>
          <button
            type="button"
            className={`${styles.toolBtn} ${figure.yLeftScale === 'log' ? styles.toolBtnActive : ''}`}
            onClick={() => onUpdateFigure({ yLeftScale: figure.yLeftScale === 'log' ? 'linear' : 'log' })}
          >
            {t('plotter.action.logY')}
          </button>
          <button
            type="button"
            className={`${styles.toolBtn} ${styles.iconToolBtn} ${figure.showGrid ? styles.toolBtnActive : ''}`}
            title={`${t('plotter.action.grid')} (G)`}
            aria-label={t('plotter.action.grid')}
            onClick={() => onUpdateFigure({ showGrid: !figure.showGrid })}
          >
            <Grid size={13} />
          </button>
          <button
            type="button"
            className={`${styles.toolBtn} ${styles.iconToolBtn} ${figure.subplotMode === 'stacked' ? styles.toolBtnActive : ''}`}
            title={figure.subplotMode === 'stacked' ? t('plotter.action.single') : t('plotter.action.stacked')}
            aria-label={t('plotter.action.stacked')}
            data-testid="plotter-toggle-stacked"
            onClick={() =>
              onUpdateFigure({ subplotMode: figure.subplotMode === 'stacked' ? 'single' : 'stacked' })
            }
          >
            <Layers size={13} />
          </button>

          <span className={styles.toolbarSep} aria-hidden="true" />

          <button
            type="button"
            className={`${styles.toolBtn} ${styles.iconToolBtn}`}
            disabled={!canUndo}
            title={undoTitle}
            aria-label={undoTitle}
            data-testid="plotter-undo"
            onClick={onUndo}
          >
            <UndoIcon size={13} />
          </button>
          <button
            type="button"
            className={`${styles.toolBtn} ${styles.iconToolBtn}`}
            disabled={!canRedo}
            title={redoTitle}
            aria-label={redoTitle}
            data-testid="plotter-redo"
            onClick={onRedo}
          >
            <RedoIcon size={13} />
          </button>
          <button
            type="button"
            className={`${styles.toolBtn} ${styles.iconToolBtn}`}
            disabled={!canZoomBack}
            title={t('plotter.studio.zoomPrev')}
            aria-label={t('plotter.studio.zoomPrev')}
            onClick={onZoomBack}
          >
            <ArrowLeft size={13} />
          </button>
          <button
            type="button"
            className={`${styles.toolBtn} ${styles.iconToolBtn}`}
            disabled={!canZoomForward}
            title={t('plotter.studio.zoomNext')}
            aria-label={t('plotter.studio.zoomNext')}
            onClick={onZoomForward}
          >
            <ArrowRight size={13} />
          </button>
          <button
            type="button"
            className={`${styles.toolBtn} ${styles.iconToolBtn}`}
            title={`${t('plotter.action.resetZoom')} (R)`}
            aria-label={t('plotter.action.resetZoom')}
            data-testid="plotter-reset-view"
            onClick={onResetZoom}
          >
            <ResetViewIcon size={13} />
          </button>

          {totalPinsAndNotes > 0 && (
            <button
              type="button"
              className={`${styles.toolBtn} ${styles.iconToolBtn}`}
              title={t('plotter.annot.clearAll')}
              aria-label={t('plotter.annot.clearAll')}
              onClick={() => {
                onUpdateFigure({ markers: [], annotations: [] });
                onClearSelection();
              }}
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>

        <div className={styles.toolbarGroup}>
          {onOpenCommandPalette && (
            <button
              type="button"
              className={styles.toolBtn}
              title={`${t('plotter.studio.commandPalette')} (Ctrl+K)`}
              data-testid="plotter-open-palette"
              onClick={onOpenCommandPalette}
            >
              <Command size={12} /> K
            </button>
          )}

          {onToggleFullscreen && (
            <button
              type="button"
              className={`${styles.toolBtn} ${styles.iconToolBtn} ${isFullscreen ? styles.toolBtnActive : ''}`}
              title={isFullscreen ? t('plotter.studio.exitFullscreen') : t('plotter.studio.fullscreen')}
              aria-label={t('plotter.studio.fullscreen')}
              data-testid="plotter-toggle-fullscreen"
              onClick={onToggleFullscreen}
            >
              {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            </button>
          )}

          <button
            type="button"
            className={`${styles.toolBtn} ${styles.iconToolBtn}`}
            title={`${t('plotter.export.copyPng')} (Ctrl+Shift+C)`}
            aria-label={t('plotter.export.copyPng')}
            onClick={onCopyPng}
          >
            {copiedPng ? <CheckIcon size={13} /> : <CopyIcon size={13} />}
          </button>

          <button
            type="button"
            className={`${styles.toolBtn} ${styles.toolBtnPrimary}`}
            data-testid="plotter-open-export"
            onClick={onOpenExport}
          >
            <DownloadIcon size={13} />
            {t('plotter.export.title')}…
          </button>
        </div>
      </div>
    </div>
  );
}
