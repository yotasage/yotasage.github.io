import { useRef, type ReactNode } from 'react';
import { keyHint, withKeys, type KeyActionId } from '../../lib/plotter/keys';
import type { CursorSnapMode, InteractionTool, PlotMode } from '../../lib/plotter/types';
import { yLeftLogShown, yLeftScalePatch } from '../../lib/plotter/specScale';
import s from '../../styles/PlotterToolbar.module.css';
import {
  IconActivity,
  IconArrowLeft,
  IconArrowRight,
  IconArrowUpRight,
  IconBookmark,
  IconCommand,
  IconCopy,
  IconCursorsAB,
  IconCursorsY,
  IconDownload,
  IconFolderOpen,
  IconGrid,
  IconHand,
  IconHelpCircle,
  IconLayers,
  IconLogScale,
  IconMagnet,
  IconMaximize,
  IconMinimize,
  IconMore,
  IconMousePointer,
  IconPanelLeft,
  IconPanelRight,
  IconPaper,
  IconPaste,
  IconPin,
  IconPlotType,
  IconRedo,
  IconResetView,
  IconSave,
  IconSearch,
  IconSliders,
  IconSpan,
  IconTable,
  IconTrash,
  IconType,
  IconUndo,
  IconUpload,
  IconX,
} from './PlotterIcons';
import ToolbarMenu, { MenuItem, MenuSeparator, useCloseMenu } from './ToolbarMenu';
import FitYMenu from './FitYMenu';
import { useCommandPalette } from '../../lib/ui/commandPalette';
import { useRegisterActions } from './usePlotKeys';
import type { PlotterController } from './usePlotterController';

/** Every plot type, in the order the mode menu lists them; the first four are also the segmented control's. */
export const PLOT_MODES: PlotMode[] = ['line', 'scatter', 'xy', 'eye', 'histogram', 'spectrogram', 'step', 'stem', 'bar', 'area', 'digital'];
const SEGMENTED = 4;

export const TOOLS: { id: InteractionTool; label: string; icon: ReactNode }[] = [
  { id: 'cursors', label: 'plotter.keys.toolCursors', icon: <IconMousePointer /> },
  { id: 'pan', label: 'plotter.keys.toolPan', icon: <IconHand /> },
  { id: 'zoom', label: 'plotter.keys.toolZoom', icon: <IconSearch /> },
  { id: 'marker', label: 'plotter.keys.toolMarker', icon: <IconPin /> },
  { id: 'textbox', label: 'plotter.keys.toolText', icon: <IconType /> },
  { id: 'arrow', label: 'plotter.keys.toolArrow', icon: <IconArrowUpRight /> },
  { id: 'span', label: 'plotter.keys.toolSpan', icon: <IconSpan /> },
];

export const SNAPS: CursorSnapMode[] = ['free', 'selected', 'closest'];

type T = PlotterController['t'];
type Key = Parameters<T>[0];

interface BtnProps {
  label: string;
  keyId?: KeyActionId;
  testId?: string;
  on?: boolean;
  /** For toggles: `aria-pressed`. */
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
  className?: string;
  /** A tooltip of its own (else the name and key). */
  title?: string;
}

/** A toolbar button: its name and key (from the key table) as tooltip, the name as accessible name. */
export function Btn({ label, keyId, testId, on, pressed, disabled, onClick, children, className, title }: BtnProps) {
  return (
    <button
      type="button"
      className={`${s.btn} ${on ? s.on : ''} ${className ?? ''}`}
      title={title ?? (keyId ? withKeys(label, keyId) : label)}
      aria-label={label}
      aria-pressed={pressed}
      aria-keyshortcuts={keyId ? keyHint(keyId).split(' / ').join(' ') : undefined}
      data-testid={testId}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function Group({ label, children, testId }: { label: string; children: ReactNode; testId?: string }) {
  return (
    <div className={s.group} role="group" aria-label={label} data-testid={testId}>
      {children}
    </div>
  );
}

/** The view bookmarks' popover (design.md §5: next to zoom back and forward). */
export function Bookmarks({ c }: { c: PlotterController }) {
  const { t, sess } = c;
  const close = useCloseMenu();
  const { figure } = sess;
  const bookmarks = figure.bookmarks ?? [];
  const save = () =>
    sess.updateFigure({
      bookmarks: [
        ...bookmarks,
        {
          id: `bm_${Date.now().toString(36)}`,
          name: `View ${bookmarks.length + 1}`,
          xLim: figure.xLim ? [figure.xLim[0], figure.xLim[1]] : null,
          yLeftLim: figure.yLeftLim ? [figure.yLeftLim[0], figure.yLeftLim[1]] : null,
          yRightLim: figure.yRightLim ? [figure.yRightLim[0], figure.yRightLim[1]] : null,
        },
      ],
    });
  return (
    <div className={s.bookmarks}>
      <button type="button" className={s.popBtn} data-testid="plotter-save-bookmark" onClick={save}>
        <IconBookmark /> {t('plotter.studio.saveBookmark')}
      </button>
      {bookmarks.length === 0 ? (
        <p className={s.popNote}>{t('plotter.tb.noBookmarks')}</p>
      ) : (
        <ul className={s.bookmarkList}>
          {bookmarks.map((bm) => (
            <li key={bm.id} className={s.bookmarkRow}>
              <button
                type="button"
                className={s.popLink}
                data-testid="plotter-bookmark-apply"
                onClick={() => {
                  close();
                  sess.setView({ xLim: bm.xLim, yLeftLim: bm.yLeftLim, yRightLim: bm.yRightLim });
                }}
              >
                {bm.name}
              </button>
              <button
                type="button"
                className={s.popIcon}
                aria-label={t('plotter.tb.deleteBookmark', { name: bm.name })}
                title={t('plotter.tb.deleteBookmark', { name: bm.name })}
                onClick={() => sess.updateFigure({ bookmarks: bookmarks.filter((x) => x.id !== bm.id) })}
              >
                <IconX size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** File › Paste: the clipboard's text read as data (a refused clipboard says so). */
export function pasteData(c: PlotterController) {
  const { t, ui, data } = c;
  const clip = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
  if (!clip?.readText) { ui.setParseError(t('plotter.tb.pasteFailed')); return; }
  clip.readText().then(
    (text) => { if (text.trim()) void data.handlePasteData(text); },
    () => ui.setParseError(t('plotter.tb.pasteFailed')),
  );
}

/** The file types the Open button takes. */
export const OPEN_ACCEPT = '.csv,.tsv,.txt,.raw,.log,.vcd,.npy,.npz,.wav,.bxm,.bin,.fxm,.flt,.tiq,.siq,.siqh,.siqd,.r3f,.r3h,.r3a,.wfm,.isf,.trc,.mat,.h5,.hdf5,.tdms,.parquet,.json,.s1p,.s2p,.s3p,.s4p,.s5p,.s6p,.s7p,.s8p,.s9p,.s10p,.s12p,.s16p,.s24p,.s32p,.ts';

/**
 * The plotter's one toolbar row (U3a, design.md §4): File | View | Tools | Cursors and grid | Scale … Undo, Redo,
 * Export, Fullscreen, Shortcuts and More, each group's rare items in its menu; the side panels' toggles at the ends.
 * Tooltips show each action's keys from the key table (lib/plotter/keys.ts). Below the toolbar's widest layout the
 * segmented plot types and the Undo/Redo/Export texts give way (container queries in PlotterToolbar.module.css); below
 * 768 px the row scrolls sideways, so nothing becomes unreachable.
 */
export default function PlotStageToolbar({ c }: { c: PlotterController }) {
  const { t, sess, ui, data, edits } = c;
  const { figure, cursors, stage: history } = sess;
  const openRef = useRef<HTMLInputElement | null>(null);
  const { openPalette } = useCommandPalette();
  const wsRef = useRef<HTMLInputElement | null>(null);
  const snapMode = cursors.snapMode ?? 'free';
  const pins = figure.markers.length + figure.annotations.length + figure.spans.length;
  const modeName = (m: PlotMode) => t(`plotter.mode.${m}` as Key);
  const snapName = (m: CursorSnapMode) => t(`plotter.snap.${m}` as Key);
  const setMode = (mode: PlotMode) => sess.updateFigure({ mode });

  const paste = () => pasteData(c);
  // Ctrl+O and the palette's Open and Paste (X3a): the file input lives here.
  useRegisterActions(c.actions, { 'file.open': () => openRef.current?.click(), 'file.paste': paste });

  return (
    <div className={s.wrap}>
    <div className={s.bar} data-testid="plotter-toolbar">
      <Btn label={t('plotter.studio.leftDrawer')} testId="plotter-toggle-left-drawer" on={!ui.leftCollapsed} pressed={!ui.leftCollapsed} onClick={() => ui.setLeftCollapsed((v) => !v)}>
        <IconPanelLeft />
      </Btn>

      <Group label={t('plotter.tb.file')} testId="plotter-tb-file">
        <Btn label={t('plotter.tb.open')} testId="plotter-tb-open" onClick={() => openRef.current?.click()}>
          <IconUpload />
        </Btn>
        <Btn label={t('plotter.tb.save')} testId="plotter-tb-save" onClick={() => void data.handleSaveWorkspace()}>
          <IconSave />
        </Btn>
        {/* O1d-2: Send to FFT, Quick (at once) and Advanced (the dialog); shown where the row has room (PlotterToolbar.module.css). */}
        <Btn label={c.sendFft.quickLabel} keyId="send.quick" title={`${withKeys(c.sendFft.quickLabel, 'send.quick')}. ${c.sendFft.quickTitle}`} testId="plotter-tb-send-quick" className={s.sendBtn} disabled={!c.sendFft.canSend} onClick={() => c.sendFft.quick()}>
          <IconActivity />
        </Btn>
        <Btn label={t('plotter.send.advanced')} keyId="send.advanced" title={`${withKeys(t('plotter.send.advanced'), 'send.advanced')}. ${c.sendFft.advancedTitle}`} testId="plotter-tb-send-advanced" className={s.sendBtn} disabled={!c.sendFft.canSend} onClick={() => c.sendFft.openAdvanced()}>
          <IconSliders />
        </Btn>
        <ToolbarMenu label={t('plotter.tb.moreFile')} testId="plotter-tb-file-more" icon={<IconMore />}>
          <MenuItem icon={<IconPaste />} keys={keyHint('file.paste')} testId="plotter-tb-paste" onSelect={paste}>{t('plotter.tb.paste')}</MenuItem>
          <MenuItem icon={<IconFolderOpen />} testId="plotter-tb-open-workspace" onSelect={() => wsRef.current?.click()}>{t('plotter.tb.openWorkspace')}</MenuItem>
          <MenuItem icon={<IconTable />} testId="plotter-tb-data-table" onSelect={() => ui.setDataTableOpen(true)}>{t('plotter.tb.dataTable')}</MenuItem>
          <MenuSeparator />
          <MenuItem icon={<IconActivity />} keys={keyHint('send.quick')} testId="plotter-send-fft" disabled={!c.sendFft.canSend} title={c.sendFft.quickTitle} onSelect={() => c.sendFft.quick()}>{c.sendFft.quickLabel}</MenuItem>
          <MenuItem icon={<IconSliders />} keys={keyHint('send.advanced')} testId="plotter-send-fft-advanced" disabled={!c.sendFft.canSend} title={c.sendFft.advancedTitle} onSelect={() => c.sendFft.openAdvanced()}>{t('plotter.send.advanced')}</MenuItem>
        </ToolbarMenu>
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
      </Group>

      <Group label={t('plotter.tb.view')} testId="plotter-tb-view">
        <div className={s.seg} role="group" aria-label={t('plotter.tb.mode')}>
          {PLOT_MODES.slice(0, SEGMENTED).map((m) => (
            <button
              key={m}
              type="button"
              className={`${s.segBtn} ${figure.mode === m ? s.segOn : ''}`}
              aria-pressed={figure.mode === m}
              data-testid={`plotter-mode-${m}`}
              onClick={() => setMode(m)}
            >
              {modeName(m)}
            </button>
          ))}
        </div>
        <ToolbarMenu
          label={t('plotter.tb.moreModes')}
          testId="plotter-mode-select"
          value={figure.mode}
          icon={<IconPlotType />}
          text={modeName(figure.mode)}
          textClass={s.modeText}
          className={s.modeBtn}
        >
          {PLOT_MODES.map((m) => (
            <MenuItem key={m} role="menuitemradio" checked={figure.mode === m} value={m} onSelect={() => setMode(m)}>
              {modeName(m)}
            </MenuItem>
          ))}
        </ToolbarMenu>
        <Btn
          label={figure.subplotMode === 'stacked' ? t('plotter.action.single') : t('plotter.action.stacked')}
          testId="plotter-toggle-stacked"
          on={figure.subplotMode === 'stacked'}
          pressed={figure.subplotMode === 'stacked'}
          onClick={() => sess.updateFigure({ subplotMode: figure.subplotMode === 'stacked' ? 'single' : 'stacked' })}
        >
          <IconLayers />
        </Btn>
        <Btn label={t('plotter.tb.fit')} keyId="view.fit" testId="plotter-reset-view" onClick={sess.resetView}>
          <IconResetView />
        </Btn>
        <FitYMenu c={c} />
        <Btn label={t('plotter.tb.back')} keyId="view.back" testId="plotter-zoom-back" disabled={!history.canZoomBack} onClick={history.onZoomBack}>
          <IconArrowLeft />
        </Btn>
        <Btn label={t('plotter.tb.forward')} keyId="view.forward" testId="plotter-zoom-forward" disabled={!history.canZoomForward} onClick={history.onZoomForward}>
          <IconArrowRight />
        </Btn>
        <ToolbarMenu label={t('plotter.studio.bookmarks')} testId="plotter-bookmarks" kind="dialog" icon={<IconBookmark />}>
          <Bookmarks c={c} />
        </ToolbarMenu>
      </Group>

      <Group label={t('plotter.tb.tools')} testId="plotter-tools">
        {TOOLS.map((tool) => (
          <Btn
            key={tool.id}
            label={t(tool.label as Key)}
            keyId={`tool.${tool.id}` as KeyActionId}
            testId={`plotter-tool-${tool.id}`}
            on={ui.tool === tool.id}
            pressed={ui.tool === tool.id}
            onClick={() => ui.setTool(tool.id)}
          >
            {tool.icon}
          </Btn>
        ))}
      </Group>

      <Group label={t('plotter.tb.cursorsGrid')} testId="plotter-tb-cursors">
        <Btn label={t('plotter.action.toggleCursors')} keyId="cursors.toggle" testId="plotter-toggle-ab" on={cursors.enabled} pressed={cursors.enabled} onClick={() => sess.updateCursors({ enabled: !cursors.enabled })}>
          <IconCursorsAB />
        </Btn>
        <Btn label={t('plotter.studio.yCursors')} testId="plotter-toggle-y1y2" on={cursors.yEnabled} pressed={cursors.yEnabled} onClick={() => sess.updateCursors({ yEnabled: !cursors.yEnabled })}>
          <IconCursorsY />
        </Btn>
        <ToolbarMenu
          label={`${withKeys(t('plotter.tb.snap'), 'snap.cycle')}: ${snapName(snapMode)}`}
          testId="plotter-snap-select"
          value={snapMode}
          icon={<IconMagnet />}
          active={snapMode !== 'free'}
        >
          {SNAPS.map((m) => (
            <MenuItem key={m} role="menuitemradio" checked={snapMode === m} value={m} onSelect={() => sess.updateCursors({ snapMode: m })}>
              {snapName(m)}
            </MenuItem>
          ))}
        </ToolbarMenu>
        <Btn label={t('plotter.action.grid')} keyId="grid.toggle" testId="plotter-toggle-grid" on={figure.showGrid} pressed={figure.showGrid} onClick={() => sess.updateFigure({ showGrid: !figure.showGrid })}>
          <IconGrid />
        </Btn>
      </Group>

      <Group label={t('plotter.tb.scale')} testId="plotter-tb-scale">
        <ToolbarMenu label={t('plotter.tb.scale')} testId="plotter-tb-scale-menu" icon={<IconLogScale />} active={figure.xScale === 'log' || yLeftLogShown(figure)}>
          <MenuItem role="menuitemcheckbox" checked={figure.xScale === 'log'} testId="plotter-log-x" onSelect={() => sess.updateFigure({ xScale: figure.xScale === 'log' ? 'linear' : 'log' })}>
            {t('plotter.action.logX')}
          </MenuItem>
          <MenuItem role="menuitemcheckbox" checked={yLeftLogShown(figure)} testId="plotter-log-y" onSelect={() => sess.updateFigure(yLeftScalePatch(figure, yLeftLogShown(figure) ? 'linear' : 'log'))}>
            {t('plotter.action.logY')}
          </MenuItem>
        </ToolbarMenu>
      </Group>

      <div className={s.end} role="group" aria-label={t('plotter.tb.moreEnd')}>
        <button type="button" className={s.btn} disabled={!history.canUndo} title={history.undoTitle} aria-keyshortcuts="Control+Z" data-testid="plotter-undo" onClick={history.onUndo}>
          <IconUndo />
          <span className={s.wideText}>{t('plotter.tb.undo')}</span>
        </button>
        <button type="button" className={s.btn} disabled={!history.canRedo} title={history.redoTitle} aria-keyshortcuts="Control+Shift+Z Control+Y" data-testid="plotter-redo" onClick={history.onRedo}>
          <IconRedo />
          <span className={s.wideText}>{t('plotter.tb.redo')}</span>
        </button>
        <button type="button" className={`${s.btn} ${s.primary}`} title={t('plotter.export.title')} aria-label={t('plotter.export.title')} data-testid="plotter-open-export" onClick={() => ui.setExportOpen(true)}>
          <IconDownload />
          <span className={s.wideText}>{t('plotter.export.title')}…</span>
        </button>
        <Btn
          label={ui.isFullscreen ? t('plotter.tb.exitFullscreen') : t('plotter.tb.fullscreen')}
          keyId="view.fullscreen"
          testId="plotter-toggle-fullscreen"
          on={ui.isFullscreen}
          pressed={ui.isFullscreen}
          onClick={() => ui.setIsFullscreen((v) => !v)}
        >
          {ui.isFullscreen ? <IconMinimize /> : <IconMaximize />}
        </Btn>
        <Btn label={t('plotter.shortcuts.title')} keyId="help.shortcuts" testId="plotter-open-shortcuts" onClick={() => ui.setShortcutsOpen(true)}>
          <IconHelpCircle />
        </Btn>
        <ToolbarMenu label={t('plotter.tb.moreEnd')} testId="plotter-tb-more" icon={<IconMore />}>
          <MenuItem icon={<IconCopy />} keys={keyHint('file.copyPng')} testId="plotter-copy-png" onSelect={edits.handleCopyPng}>
            {t('plotter.export.copyPng')}
          </MenuItem>
          <MenuItem role="menuitemcheckbox" checked={edits.isPaperPreview} icon={<IconPaper />} testId="plotter-paper-preview" onSelect={edits.togglePaperPreview}>
            {t('plotter.action.paperPreview')}
          </MenuItem>
          <MenuItem
            icon={<IconTrash />}
            testId="plotter-clear-pins"
            disabled={pins === 0}
            onSelect={() => {
              sess.updateFigure({ markers: [], annotations: [] });
              ui.handleSelectCanvasItem(null);
            }}
          >
            {t('plotter.annot.clearAll')}
          </MenuItem>
          <MenuSeparator />
          <MenuItem icon={<IconCommand />} keys={keyHint('help.palette')} testId="plotter-open-palette" onSelect={() => openPalette(document.querySelector<HTMLButtonElement>('[data-testid=plotter-tb-more]'))}>
            {t('plotter.tb.palette')}
          </MenuItem>
        </ToolbarMenu>
        <Btn label={t('plotter.studio.rightDrawer')} testId="plotter-toggle-right-drawer" on={!ui.rightCollapsed} pressed={!ui.rightCollapsed} onClick={() => ui.setRightCollapsed((v) => !v)}>
          <IconPanelRight />
        </Btn>
      </div>
    </div>
    </div>
  );
}
