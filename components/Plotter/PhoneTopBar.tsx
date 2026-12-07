import { useRef, type ReactNode } from 'react';
import type { CursorSnapMode, PlotMode } from '../../lib/plotter/types';
import { yLeftLogShown, yLeftScalePatch } from '../../lib/plotter/specScale';
import s from '../../styles/PlotterToolbar.module.css';
import {
  IconActivity,
  IconArrowLeft,
  IconArrowRight,
  IconCommand,
  IconCopy,
  IconCursorsAB,
  IconCursorsY,
  IconDownload,
  IconFolderOpen,
  IconGrid,
  IconHelpCircle,
  IconLayers,
  IconLogScale,
  IconMagnet,
  IconMaximize,
  IconMinimize,
  IconMore,
  IconPaper,
  IconPaste,
  IconPlotType,
  IconRedo,
  IconResetView,
  IconSave,
  IconTable,
  IconTrash,
  IconUndo,
  IconUpload,
} from './PlotterIcons';
import { Bookmarks, Btn, OPEN_ACCEPT, PLOT_MODES, SNAPS, TOOLS, pasteData } from './PlotStageToolbar';
import ToolbarMenu, { MenuItem, useCloseMenu } from './ToolbarMenu';
import { useCommandPalette } from '../../lib/ui/commandPalette';
import type { PlotterController } from './usePlotterController';

type Key = Parameters<PlotterController['t']>[0];

interface ItemProps {
  label: string;
  icon: ReactNode;
  testId?: string;
  /** For toggles and choices: `aria-pressed`; a toggle keeps the panel open so its new state shows. */
  pressed?: boolean;
  disabled?: boolean;
  /** Keep the panel open after the click (toggles, Undo and Redo). */
  stay?: boolean;
  value?: string;
  onClick: () => void;
}

/** One action of the More panel: icon and name, at least 40 px high, the whole row a touch target. */
function Item({ label, icon, testId, pressed, disabled, stay, value, onClick }: ItemProps) {
  const close = useCloseMenu();
  return (
    <button
      type="button"
      className={`${s.moreBtn} ${pressed ? s.on : ''}`}
      aria-pressed={pressed}
      data-testid={testId}
      data-value={value}
      disabled={disabled}
      onClick={() => {
        if (!stay) close();
        onClick();
      }}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={s.moreSection} aria-label={title}>
      <h3 className={s.moreHead}>{title}</h3>
      <div className={s.moreGrid}>{children}</div>
    </section>
  );
}

/**
 * The phone's top bar (U5a, design.md §9): Open, the plot type, Fit, the A/B cursors and More. More is a panel with
 * every other toolbar action in the desktop toolbar's groups (File, View with the view bookmarks, Tools, Cursors and
 * grid, Scale, then Undo, Redo, Export and the rest), so each action has one home at this width too. The sheets'
 * buttons are in the bottom bar (PhoneSheet.tsx). Loaded only below 768 px (lazy.tsx).
 */
export default function PhoneTopBar({ c }: { c: PlotterController }) {
  const { t, sess, ui, data, edits } = c;
  const { openPalette } = useCommandPalette();
  const { figure, cursors, stage: history } = sess;
  const openRef = useRef<HTMLInputElement | null>(null);
  const wsRef = useRef<HTMLInputElement | null>(null);
  const snapMode = cursors.snapMode ?? 'free';
  const pins = figure.markers.length + figure.annotations.length + figure.spans.length;
  const modeName = (m: PlotMode) => t(`plotter.mode.${m}` as Key);
  const snapName = (m: CursorSnapMode) => t(`plotter.snap.${m}` as Key);
  const stacked = figure.subplotMode === 'stacked';

  return (
    <div className={s.phoneBar} data-testid="plotter-toolbar" data-phone="">
      <Btn label={t('plotter.tb.open')} testId="plotter-tb-open" onClick={() => openRef.current?.click()}>
        <IconUpload />
      </Btn>
      <input
        ref={openRef}
        type="file"
        multiple
        hidden
        data-testid="plotter-tb-open-input"
        accept={OPEN_ACCEPT}
        onChange={(e) => {
          if (e.target.files?.length) void data.handleUploadFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={wsRef}
        type="file"
        hidden
        accept=".json,.ysplot.json"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void data.handleLoadWorkspaceFile(f);
          e.target.value = '';
        }}
      />
      <ToolbarMenu
        label={t('plotter.tb.mode')}
        testId="plotter-mode-select"
        value={figure.mode}
        icon={<IconPlotType />}
        text={modeName(figure.mode)}
        textClass={s.phoneModeText}
        className={s.phoneMode}
      >
        {PLOT_MODES.map((m) => (
          <MenuItem key={m} role="menuitemradio" checked={figure.mode === m} value={m} onSelect={() => sess.updateFigure({ mode: m })}>
            {modeName(m)}
          </MenuItem>
        ))}
      </ToolbarMenu>
      <Btn label={t('plotter.tb.fit')} keyId="view.fit" testId="plotter-reset-view" onClick={sess.resetView}>
        <IconResetView />
      </Btn>
      <Btn
        label={t('plotter.action.toggleCursors')}
        keyId="cursors.toggle"
        testId="plotter-toggle-ab"
        on={cursors.enabled}
        pressed={cursors.enabled}
        onClick={() => sess.updateCursors({ enabled: !cursors.enabled })}
      >
        <IconCursorsAB />
      </Btn>
      <span className={s.phoneSpacer} />
      <ToolbarMenu label={t('plotter.tb.moreEnd')} testId="plotter-tb-more" kind="dialog" icon={<IconMore />}>
        <div className={s.morePanel}>
          <Section title={t('plotter.tb.file')}>
            <Item label={t('plotter.tb.save')} icon={<IconSave />} testId="plotter-tb-save" onClick={() => void data.handleSaveWorkspace()} />
            <Item label={t('plotter.tb.paste')} icon={<IconPaste />} testId="plotter-tb-paste" onClick={() => pasteData(c)} />
            <Item label={t('plotter.tb.openWorkspace')} icon={<IconFolderOpen />} testId="plotter-tb-open-workspace" onClick={() => wsRef.current?.click()} />
            <Item label={t('plotter.tb.dataTable')} icon={<IconTable />} testId="plotter-tb-data-table" onClick={() => ui.setDataTableOpen(true)} />
            <Item label={c.sendFft.quickLabel} icon={<IconActivity />} testId="plotter-send-fft" disabled={!c.sendFft.canSend} onClick={() => c.sendFft.quick()} />
            <Item label={t('plotter.send.advanced')} icon={<IconActivity />} testId="plotter-send-fft-advanced" disabled={!c.sendFft.canSend} onClick={() => c.sendFft.openAdvanced()} />
          </Section>
          <Section title={t('plotter.tb.view')}>
            <Item
              label={t('plotter.action.stacked')}
              icon={<IconLayers />}
              testId="plotter-toggle-stacked"
              pressed={stacked}
              stay
              onClick={() => sess.updateFigure({ subplotMode: stacked ? 'single' : 'stacked' })}
            />
            <Item label={t('plotter.tb.back')} icon={<IconArrowLeft />} testId="plotter-zoom-back" disabled={!history.canZoomBack} stay onClick={history.onZoomBack} />
            <Item label={t('plotter.tb.forward')} icon={<IconArrowRight />} testId="plotter-zoom-forward" disabled={!history.canZoomForward} stay onClick={history.onZoomForward} />
            <Item
              label={ui.isFullscreen ? t('plotter.tb.exitFullscreen') : t('plotter.tb.fullscreen')}
              icon={ui.isFullscreen ? <IconMinimize /> : <IconMaximize />}
              testId="plotter-toggle-fullscreen"
              pressed={ui.isFullscreen}
              onClick={() => ui.setIsFullscreen((v) => !v)}
            />
          </Section>
          <Section title={t('plotter.studio.bookmarks')}>
            <Bookmarks c={c} />
          </Section>
          <Section title={t('plotter.tb.tools')}>
            {TOOLS.map((tool) => (
              <Item key={tool.id} label={t(tool.label as Key)} icon={tool.icon} testId={`plotter-tool-${tool.id}`} pressed={ui.tool === tool.id} onClick={() => ui.setTool(tool.id)} />
            ))}
          </Section>
          <Section title={t('plotter.tb.cursorsGrid')}>
            <Item label={t('plotter.studio.yCursors')} icon={<IconCursorsY />} testId="plotter-toggle-y1y2" pressed={cursors.yEnabled} stay onClick={() => sess.updateCursors({ yEnabled: !cursors.yEnabled })} />
            <Item label={t('plotter.action.grid')} icon={<IconGrid />} testId="plotter-toggle-grid" pressed={figure.showGrid} stay onClick={() => sess.updateFigure({ showGrid: !figure.showGrid })} />
            {SNAPS.map((m) => (
              <Item
                key={m}
                label={`${t('plotter.tb.snap')}: ${snapName(m)}`}
                icon={<IconMagnet />}
                testId={`plotter-snap-${m}`}
                value={m}
                pressed={snapMode === m}
                stay
                onClick={() => sess.updateCursors({ snapMode: m })}
              />
            ))}
          </Section>
          <Section title={t('plotter.tb.scale')}>
            <Item label={t('plotter.action.logX')} icon={<IconLogScale />} testId="plotter-log-x" pressed={figure.xScale === 'log'} stay onClick={() => sess.updateFigure({ xScale: figure.xScale === 'log' ? 'linear' : 'log' })} />
            <Item label={t('plotter.action.logY')} icon={<IconLogScale />} testId="plotter-log-y" pressed={yLeftLogShown(figure)} stay onClick={() => sess.updateFigure(yLeftScalePatch(figure, yLeftLogShown(figure) ? 'linear' : 'log'))} />
          </Section>
          <Section title={t('plotter.tb.moreEnd')}>
            <Item label={history.undoTitle} icon={<IconUndo />} testId="plotter-undo" disabled={!history.canUndo} stay onClick={history.onUndo} />
            <Item label={history.redoTitle} icon={<IconRedo />} testId="plotter-redo" disabled={!history.canRedo} stay onClick={history.onRedo} />
            <Item label={`${t('plotter.export.title')}…`} icon={<IconDownload />} testId="plotter-open-export" onClick={() => ui.setExportOpen(true)} />
            <Item label={t('plotter.export.copyPng')} icon={<IconCopy />} testId="plotter-copy-png" onClick={edits.handleCopyPng} />
            <Item label={t('plotter.action.paperPreview')} icon={<IconPaper />} testId="plotter-paper-preview" pressed={edits.isPaperPreview} stay onClick={edits.togglePaperPreview} />
            <Item
              label={t('plotter.annot.clearAll')}
              icon={<IconTrash />}
              testId="plotter-clear-pins"
              disabled={pins === 0}
              onClick={() => {
                sess.updateFigure({ markers: [], annotations: [] });
                ui.handleSelectCanvasItem(null);
              }}
            />
            <Item label={t('plotter.shortcuts.title')} icon={<IconHelpCircle />} testId="plotter-open-shortcuts" onClick={() => ui.setShortcutsOpen(true)} />
            <Item label={t('plotter.tb.palette')} icon={<IconCommand />} testId="plotter-open-palette" onClick={() => openPalette()} />
          </Section>
        </div>
      </ToolbarMenu>
    </div>
  );
}
