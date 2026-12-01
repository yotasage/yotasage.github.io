import {
  IconArrowLeft as ArrowLeft,
  IconArrowRight as ArrowRight,
  IconArrowUpRight as ArrowUpRight,
  IconCheck as CheckIcon,
  IconCopy as CopyIcon,
  IconCrosshair as Crosshair,
  IconDownload as DownloadIcon,
  IconGrid as Grid,
  IconHand as Hand,
  IconHelpCircle as HelpIcon,
  IconLayers as Layers,
  IconMaximize as Maximize2,
  IconPin as Pin,
  IconRedo as RedoIcon,
  IconSearch as Search,
  IconSunPaper as PaperIcon,
  IconTrash as Trash2,
  IconType as TypeIcon,
  IconUndo as UndoIcon,
} from './PlotterIcons';
import { useI18n } from '../../lib/ui/i18n';
import {
  CursorSnapMode,
  CursorState,
  FigureConfig,
  InteractionTool,
  PLOT_THEMES,
  PlotMode,
  PlotThemeChoice,
} from '../../lib/plotter/types';
import styles from '../../styles/Plotter.module.css';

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
  totalPinsAndNotes: number;
  canUndo: boolean;
  canRedo: boolean;
  canZoomBack: boolean;
  canZoomForward: boolean;
  copiedPng: boolean;
  onToolChange: (tool: InteractionTool) => void;
  onTogglePaperPreview: () => void;
  onUpdateFigure: (patch: Partial<FigureConfig>, recordHistory?: boolean) => void;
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
  tool,
  snapMode,
  isPaperPreview,
  totalPinsAndNotes,
  canUndo,
  canRedo,
  canZoomBack,
  canZoomForward,
  copiedPng,
  onToolChange,
  onTogglePaperPreview,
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

  return (
    <div className={styles.stageToolbar}>
      <div className={styles.toolbarGroup}>
        <select
          aria-label="Plot type"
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

        <span className={styles.toolbarSep} aria-hidden="true" />

        <div className={styles.segmented} role="group" aria-label="Interaction tools">
          <button
            type="button"
            className={`${styles.segBtn} ${tool === 'cursors' ? styles.segBtnActive : ''}`}
            title={`${t('plotter.tool.cursors')} (V)`}
            aria-label={t('plotter.tool.cursors')}
            onClick={() => onToolChange('cursors')}
          >
            <Crosshair size={13} />
          </button>
          <button
            type="button"
            className={`${styles.segBtn} ${tool === 'pan' ? styles.segBtnActive : ''}`}
            title={`${t('plotter.tool.pan')} (H)`}
            aria-label={t('plotter.tool.pan')}
            onClick={() => onToolChange('pan')}
          >
            <Hand size={13} />
          </button>
          <button
            type="button"
            className={`${styles.segBtn} ${tool === 'zoom' ? styles.segBtnActive : ''}`}
            title={`${t('plotter.tool.zoom')} (Z)`}
            aria-label={t('plotter.tool.zoom')}
            onClick={() => onToolChange('zoom')}
          >
            <Search size={13} />
          </button>
          <button
            type="button"
            className={`${styles.segBtn} ${tool === 'marker' ? styles.segBtnActive : ''}`}
            title={`${t('plotter.tool.marker')} (M)`}
            aria-label={t('plotter.tool.marker')}
            onClick={() => onToolChange('marker')}
          >
            <Pin size={13} />
          </button>
          <button
            type="button"
            className={`${styles.segBtn} ${tool === 'textbox' ? styles.segBtnActive : ''}`}
            title={`${t('plotter.tool.textbox')} (T)`}
            aria-label={t('plotter.tool.textbox')}
            onClick={() => onToolChange('textbox')}
          >
            <TypeIcon size={13} />
          </button>
          <button
            type="button"
            className={`${styles.segBtn} ${tool === 'arrow' ? styles.segBtnActive : ''}`}
            title={`${t('plotter.tool.arrow')} (A)`}
            aria-label={t('plotter.tool.arrow')}
            onClick={() => onToolChange('arrow')}
          >
            <ArrowUpRight size={13} />
          </button>
        </div>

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

      <div className={styles.toolbarGroup}>
        <button
          type="button"
          className={`${styles.toolBtn} ${cursors.enabled ? styles.toolBtnActive : ''}`}
          title={`${t('plotter.action.toggleCursors')} (C)`}
          onClick={() => onUpdateCursors({ enabled: !cursors.enabled })}
        >
          A/B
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
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
          onClick={onUndo}
        >
          <UndoIcon size={13} />
        </button>
        <button
          type="button"
          className={`${styles.toolBtn} ${styles.iconToolBtn}`}
          disabled={!canRedo}
          title="Redo (Ctrl+Y)"
          aria-label="Redo"
          onClick={onRedo}
        >
          <RedoIcon size={13} />
        </button>
        <button
          type="button"
          className={`${styles.toolBtn} ${styles.iconToolBtn}`}
          disabled={!canZoomBack}
          title="Zoom back (Alt+Left)"
          aria-label="Zoom back"
          onClick={onZoomBack}
        >
          <ArrowLeft size={13} />
        </button>
        <button
          type="button"
          className={`${styles.toolBtn} ${styles.iconToolBtn}`}
          disabled={!canZoomForward}
          title="Zoom forward (Alt+Right)"
          aria-label="Zoom forward"
          onClick={onZoomForward}
        >
          <ArrowRight size={13} />
        </button>
        <button
          type="button"
          className={`${styles.toolBtn} ${styles.iconToolBtn}`}
          title={`${t('plotter.action.resetZoom')} (R)`}
          aria-label={t('plotter.action.resetZoom')}
          onClick={onResetZoom}
        >
          <Maximize2 size={13} />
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

        <span className={styles.toolbarSep} aria-hidden="true" />

        <button
          type="button"
          className={`${styles.toolBtn} ${styles.iconToolBtn}`}
          title={t('plotter.export.copyPng')}
          aria-label={t('plotter.export.copyPng')}
          onClick={onCopyPng}
        >
          {copiedPng ? <CheckIcon size={13} /> : <CopyIcon size={13} />}
        </button>

        <button
          type="button"
          className={`${styles.toolBtn} ${styles.toolBtnPrimary}`}
          onClick={onOpenExport}
        >
          <DownloadIcon size={13} />
          {t('plotter.export.title')}…
        </button>

        <button
          type="button"
          className={`${styles.toolBtn} ${styles.iconToolBtn}`}
          title={`${t('plotter.shortcuts.title')} (?)`}
          aria-label={t('plotter.shortcuts.title')}
          onClick={onOpenShortcuts}
        >
          <HelpIcon size={13} />
        </button>
      </div>
    </div>
  );
}
