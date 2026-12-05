import { useState } from 'react';
import {
  IconArrowUpRight as ArrowUpRight,
  IconChevronLeft as ChevronLeft,
  IconChevronRight as ChevronRight,
  IconDatabase as DatabaseIcon,
  IconEdit as EditIcon,
  IconEye as Eye,
  IconEyeOff as EyeOff,
  IconGripVertical as GripIcon,
  IconLayers as LayersIcon,
  IconPin as Pin,
  IconSliders as SlidersIcon,
  IconTrash as Trash2,
  IconType as TypeIcon,
} from './PlotterIcons';
import ColorSwatchPicker from './ColorSwatchPicker';
import type { FileLoader } from './fileLoad';
import DataSidebarPanel from './DataSidebarPanel';
import SpanInspector from './SpanInspector';
import { useI18n } from '../../lib/ui/i18n';
import { SelectedCanvasItem } from '../../lib/plotter/overlayRenderer';
import {
  CursorState,
  FigureConfig,
  LineStyle,
  MarkerShape,
  PlotAnnotation,
  PlotMarker,
  ShadedSpanItem,
  TraceConfig,
  formatEng,
  resolvePlotTheme,
} from '../../lib/plotter/types';
import styles from '../../styles/Plotter.module.css';
import type { ChannelShell, DatasetShell } from '../../lib/plotter/data/shell';

export type SidebarTabId = 'data' | 'traces' | 'inspector';

interface TracesAndInspectorPanelProps {
  datasets: DatasetShell[];
  traces: TraceConfig[];
  figure: FigureConfig;
  cursors: CursorState;
  xUnit: string;
  isSiteDark: boolean;
  isBusy: boolean;
  parseError: string | null;
  loader: FileLoader;
  activeTab: SidebarTabId;
  selectedTraceId: string | null;
  selectedItem: SelectedCanvasItem | null;
  collapsed: boolean;
  onTabChange: (tab: SidebarTabId) => void;
  onToggleCollapse: () => void;
  onSelectTrace: (id: string) => void;
  onSelectItem: (item: SelectedCanvasItem | null) => void;
  onUpdateTrace: (id: string, patch: Partial<TraceConfig>) => void;
  onSoloTrace: (id: string) => void;
  onReorderTraces: (fromIndex: number, toIndex: number) => void;
  onReevaluateDerivedTrace: (traceId: string, newExpr: string) => void;
  onRemoveTrace: (id: string) => void;
  onUpdateFigure: (patch: Partial<FigureConfig>) => void;
  onUploadFiles: (files: FileList | File[]) => void;
  onOpenCsvMapper: (rawText: string, filename: string) => void;
  onPasteData: (text: string) => void;
  onToggleSignal: (ds: DatasetShell, ch: ChannelShell) => void;
  onAddAllFromDataset: (ds: DatasetShell) => void;
  onRemoveDataset: (datasetId: string) => void;
  onLoadPreset: (presetId: string) => void;
  onSaveWorkspace: () => void;
  onLoadWorkspaceFile: (file: File) => void;
  onOpenDataTable?: () => void;
}

export default function TracesAndInspectorPanel({
  datasets,
  traces,
  figure,
  cursors,
  xUnit,
  isSiteDark,
  isBusy,
  parseError,
  loader,
  activeTab,
  selectedTraceId,
  selectedItem,
  collapsed,
  onTabChange,
  onToggleCollapse,
  onSelectTrace,
  onSelectItem,
  onUpdateTrace,
  onSoloTrace,
  onReorderTraces,
  onReevaluateDerivedTrace,
  onRemoveTrace,
  onUpdateFigure,
  onUploadFiles,
  onOpenCsvMapper,
  onPasteData,
  onToggleSignal,
  onAddAllFromDataset,
  onRemoveDataset,
  onLoadPreset,
  onSaveWorkspace,
  onLoadWorkspaceFile,
  onOpenDataTable,
}: TracesAndInspectorPanelProps) {
  const { t } = useI18n();
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [exprDraft, setExprDraft] = useState<Record<string, string>>({});

  const selectedTrace = traces.find((tr) => tr.id === selectedTraceId) ?? traces[0] ?? null;
  const selectedMarker: PlotMarker | null =
    selectedItem?.kind === 'marker'
      ? figure.markers.find((m) => m.id === selectedItem.id) ?? null
      : null;
  const selectedAnnotation: PlotAnnotation | null =
    selectedItem?.kind === 'annotation'
      ? figure.annotations.find((a) => a.id === selectedItem.id) ?? null
      : null;
  const selectedSpan: ShadedSpanItem | null =
    selectedItem?.kind === 'span'
      ? figure.spans.find((s) => s.id === selectedItem.id) ?? null
      : null;

  const selectedIsDigital = (() => {
    if (!selectedTrace) return false;
    const ds = datasets.find((d) => d.id === selectedTrace.datasetId);
    const ch = ds?.channels.find((c) => c.id === selectedTrace.channelId);
    return ch?.kind === 'digital' && (ch.digital?.width ?? 1) > 1;
  })();

  const theme = resolvePlotTheme(figure.theme, isSiteDark);
  const totalItems = figure.markers.length + figure.annotations.length + figure.spans.length;

  const updateAnnotation = (id: string, patch: Partial<PlotAnnotation>) => {
    onUpdateFigure({
      annotations: figure.annotations.map((a) => (a.id === id ? { ...a, ...patch } : a)),
    });
  };

  const updateMarker = (id: string, patch: Partial<PlotMarker>) => {
    onUpdateFigure({
      markers: figure.markers.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    });
  };

  const updateSpan = (id: string, patch: Partial<ShadedSpanItem>) => {
    onUpdateFigure({
      spans: figure.spans.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  };

  if (collapsed) {
    return (
      <aside className={`${styles.card} ${styles.tracesSidebarCollapsed}`} data-testid="plotter-traces-sidebar">
        <button
          type="button"
          className={styles.iconBtn}
          aria-label={t('plotter.data.expandPanel')}
          title={t('plotter.data.expandPanel')}
          data-testid="toggle-traces-sidebar"
          onClick={onToggleCollapse}
        >
          <ChevronRight size={15} />
        </button>
        {selectedTrace && (
          <span
            className={styles.traceSwatch}
            style={{ background: selectedTrace.color }}
            title={`${t('plotter.readout.activeTrace')}: ${selectedTrace.label}`}
          />
        )}
        <button
          type="button"
          className={styles.verticalRailLabel}
          onClick={onToggleCollapse}
          title={t('plotter.data.expandPanel')}
        >
          {t('plotter.data.activeTraces')} ({traces.length})
        </button>
      </aside>
    );
  }

  return (
    <aside className={`${styles.card} ${styles.tracesSidebar}`} data-testid="plotter-traces-sidebar">
      {/* Segmented 3-Tab Header + Collapse */}
      <div className={styles.sidebarHeader}>
        <div className={styles.sidebarTabs} role="tablist" aria-label="Plotter panels">
          <button
            type="button"
            role="tab"
            data-testid="sidebar-tab-data"
            aria-selected={activeTab === 'data'}
            className={`${styles.sidebarTabBtn} ${activeTab === 'data' ? styles.sidebarTabBtnActive : ''}`}
            onClick={() => onTabChange('data')}
          >
            <DatabaseIcon size={12} />
            {t('plotter.sidebar.data')}
          </button>
          <button
            type="button"
            role="tab"
            data-testid="sidebar-tab-traces"
            aria-selected={activeTab === 'traces'}
            className={`${styles.sidebarTabBtn} ${activeTab === 'traces' ? styles.sidebarTabBtnActive : ''}`}
            onClick={() => onTabChange('traces')}
          >
            <LayersIcon size={12} />
            {t('plotter.sidebar.traces')} ({traces.length})
          </button>
          <button
            type="button"
            role="tab"
            data-testid="sidebar-tab-inspector"
            aria-selected={activeTab === 'inspector'}
            className={`${styles.sidebarTabBtn} ${activeTab === 'inspector' ? styles.sidebarTabBtnActive : ''}`}
            onClick={() => onTabChange('inspector')}
          >
            <SlidersIcon size={12} />
            {t('plotter.sidebar.inspector')}
          </button>
        </div>

        <button
          type="button"
          className={styles.iconBtn}
          aria-label={t('plotter.data.collapsePanel')}
          title={t('plotter.data.collapsePanel')}
          data-testid="toggle-traces-sidebar"
          onClick={onToggleCollapse}
        >
          <ChevronLeft size={15} />
        </button>
      </div>

      {/* TAB 1: Data & Signals */}
      {activeTab === 'data' && (
        <DataSidebarPanel
          datasets={datasets}
          traces={traces}
          parseError={parseError}
          loader={loader}
          isBusy={isBusy}
          onUploadFiles={onUploadFiles}
          onOpenCsvMapper={onOpenCsvMapper}
          onPasteData={onPasteData}
          onToggleSignal={onToggleSignal}
          onAddAllFromDataset={onAddAllFromDataset}
          onRemoveDataset={onRemoveDataset}
          onLoadPreset={onLoadPreset}
          onSaveWorkspace={onSaveWorkspace}
          onLoadWorkspaceFile={onLoadWorkspaceFile}
          onOpenDataTable={onOpenDataTable}
        />
      )}

      {/* TAB 2: Plotted Traces (with Drag-to-Reorder & Alt-Click Solo) + Pins & Notes */}
      {activeTab === 'traces' && (
        <div className={styles.sidebarTabBody}>
          <div className={styles.runMeta} style={{ marginBottom: '-0.15rem' }}>
            {t('plotter.traces.soloHint')}
          </div>

          {traces.length === 0 ? (
            <p className={styles.dropHint}>{t('plotter.data.noTraces')}</p>
          ) : (
            <div className={styles.traceList} style={{ maxHeight: 'none', flex: '1 1 auto' }}>
              {traces.map((tr, idx) => {
                const isSelected = !selectedMarker && !selectedAnnotation && !selectedSpan && selectedTrace?.id === tr.id;
                const isDragOver = dragOverIdx === idx && dragIdx !== null && dragIdx !== idx;
                return (
                  <div
                    key={tr.id}
                    draggable
                    onDragStart={() => setDragIdx(idx)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragOverIdx !== idx) setDragOverIdx(idx);
                    }}
                    onDragEnd={() => {
                      setDragIdx(null);
                      setDragOverIdx(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragIdx !== null && dragIdx !== idx) {
                        onReorderTraces(dragIdx, idx);
                      }
                      setDragIdx(null);
                      setDragOverIdx(null);
                    }}
                    className={`${styles.traceRow} ${isSelected ? styles.traceRowSelected : ''} ${isDragOver ? styles.traceRowDrop : ''}`}
                    onClick={() => {
                      onSelectItem(null);
                      onSelectTrace(tr.id);
                    }}
                  >
                    <span className={styles.dragGrip} aria-hidden="true" title="Drag to reorder">
                      <GripIcon size={12} />
                    </span>
                    <button
                      type="button"
                      className={styles.iconBtn}
                      aria-label={`Toggle ${tr.label} visibility (Alt-click to solo)`}
                      title="Click to toggle · Alt+Click to solo"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (e.altKey) {
                          onSoloTrace(tr.id);
                        } else {
                          onUpdateTrace(tr.id, { visible: !tr.visible });
                        }
                      }}
                    >
                      {tr.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                    </button>
                    <span
                      className={styles.traceSwatch}
                      style={{ background: tr.color, opacity: tr.visible ? 1 : 0.35 }}
                    />
                    <span className={styles.traceLabel} title={tr.expression ? `${tr.label} = ${tr.expression}` : tr.label}>
                      {tr.label}
                      {tr.expression && <span className={styles.fxTag}>fx</span>}
                    </span>
                    <span className={styles.traceAxisTag}>
                      {tr.yAxis === 'right' ? 'Y2' : 'Y1'}
                    </span>
                    <button
                      type="button"
                      className={styles.iconBtn}
                      aria-label={`Inspect ${tr.label}`}
                      title={t('plotter.sidebar.inspector')}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectItem(null);
                        onSelectTrace(tr.id);
                        onTabChange('inspector');
                      }}
                    >
                      <EditIcon size={12} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {totalItems > 0 && (
            <div className={styles.annotListSection}>
              <div className={styles.fieldLabel} style={{ marginBottom: '0.3rem' }}>
                {t('plotter.data.annotationsList')} ({totalItems})
              </div>
              <div className={styles.traceList} style={{ maxHeight: '132px' }}>
                {figure.markers.map((m) => {
                  const isSel = selectedMarker?.id === m.id;
                  return (
                    <div
                      key={m.id}
                      className={`${styles.traceRowCompact} ${isSel ? styles.traceRowSelected : ''}`}
                      onClick={() => {
                        onSelectItem({ kind: 'marker', id: m.id });
                        onTabChange('inspector');
                      }}
                    >
                      <Pin size={12} style={{ color: m.color }} />
                      <span className={styles.traceSwatch} style={{ background: m.color }} />
                      <span className={styles.traceLabel}>{m.label || 'Marker'}</span>
                      <span className={styles.traceAxisTag}>M</span>
                    </div>
                  );
                })}
                {figure.annotations.map((ann) => {
                  const isSel = selectedAnnotation?.id === ann.id;
                  const preview = (ann.text || (ann.kind === 'arrow' ? 'Arrow' : 'Note')).split('\n')[0];
                  return (
                    <div
                      key={ann.id}
                      className={`${styles.traceRowCompact} ${isSel ? styles.traceRowSelected : ''}`}
                      onClick={() => {
                        onSelectItem({ kind: 'annotation', id: ann.id });
                        onTabChange('inspector');
                      }}
                    >
                      {ann.kind === 'arrow' ? (
                        <ArrowUpRight size={12} style={{ color: ann.color }} />
                      ) : (
                        <TypeIcon size={12} style={{ color: ann.color }} />
                      )}
                      <span className={styles.traceSwatch} style={{ background: ann.color }} />
                      <span className={styles.traceLabel} title={ann.text}>
                        {preview}
                      </span>
                      <span className={styles.traceAxisTag}>
                        {ann.kind === 'arrow' ? 'ARR' : 'TXT'}
                      </span>
                    </div>
                  );
                })}
                {figure.spans.map((sp) => {
                  const isSel = selectedSpan?.id === sp.id;
                  const swatchCol = sp.color.startsWith('#') ? sp.color : '#10b981';
                  const title =
                    sp.label ||
                    (sp.followCursors
                      ? t('plotter.props.followABShort')
                      : `${formatEng(sp.min)}–${formatEng(sp.max)}`);
                  return (
                    <div
                      key={sp.id}
                      data-testid={`sidebar-span-item-${sp.id}`}
                      className={`${styles.traceRowCompact} ${isSel ? styles.traceRowSelected : ''}`}
                      onClick={() => {
                        onSelectItem({ kind: 'span', id: sp.id });
                        onTabChange('inspector');
                      }}
                    >
                      <LayersIcon size={12} style={{ color: swatchCol }} />
                      <span className={styles.traceSwatch} style={{ background: swatchCol }} />
                      <span className={styles.traceLabel} title={title}>
                        {title}
                      </span>
                      <span className={styles.traceAxisTag}>
                        {sp.followCursors ? 'A↔B' : sp.orientation.toUpperCase()}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Unified Properties Inspector */}
      {activeTab === 'inspector' && (
        <div className={styles.inspectorScroll} data-testid="plotter-properties-inspector">
          {selectedSpan ? (
            <SpanInspector
              span={selectedSpan}
              cursors={cursors}
              xUnit={xUnit}
              yUnit={selectedTrace?.unit ?? ''}
              onUpdate={(patch) => updateSpan(selectedSpan.id, patch)}
              onDelete={() => {
                onUpdateFigure({ spans: figure.spans.filter((s) => s.id !== selectedSpan.id) });
                onSelectItem(null);
              }}
            />
          ) : selectedAnnotation && selectedAnnotation.kind === 'textbox' ? (
            <div className={styles.inspectorGrid} style={{ marginTop: 0, paddingTop: 0, borderTop: 'none' }}>
              <div className={`${styles.field} ${styles.fieldFull}`}>
                <div className={styles.cardTitle}>{t('plotter.props.textbox')}</div>
              </div>
              <div className={`${styles.field} ${styles.fieldFull}`}>
                <label className={styles.fieldLabel}>{t('plotter.props.text')}</label>
                <textarea
                  rows={3}
                  data-testid="textbox-props-textarea"
                  className={styles.textarea}
                  value={selectedAnnotation.text}
                  onChange={(e) => updateAnnotation(selectedAnnotation.id, { text: e.target.value })}
                  placeholder={t('plotter.annot.textPlaceholder')}
                />
              </div>
              <div className={styles.field}>
                <label className={styles.fieldLabel}>
                  {t('plotter.props.fontSize')} ({selectedAnnotation.fontSize ?? 11.5}px)
                </label>
                <input
                  type="range"
                  min={9}
                  max={24}
                  step={0.5}
                  value={selectedAnnotation.fontSize ?? 11.5}
                  onChange={(e) =>
                    updateAnnotation(selectedAnnotation.id, { fontSize: Number(e.target.value) })
                  }
                />
              </div>
              <div className={styles.field}>
                <label className={styles.fieldLabel}>{t('plotter.props.fontWeight')}</label>
                <select
                  className={styles.select}
                  value={selectedAnnotation.fontWeight ?? 'bold'}
                  onChange={(e) =>
                    updateAnnotation(selectedAnnotation.id, {
                      fontWeight: e.target.value as 'normal' | 'bold',
                    })
                  }
                >
                  <option value="normal">{t('plotter.props.weightNormal')}</option>
                  <option value="bold">{t('plotter.props.weightBold')}</option>
                </select>
              </div>
              <div className={styles.field}>
                <label className={styles.fieldLabel}>{t('plotter.props.textAlign')}</label>
                <select
                  className={styles.select}
                  value={selectedAnnotation.textAlign ?? 'left'}
                  onChange={(e) =>
                    updateAnnotation(selectedAnnotation.id, {
                      textAlign: e.target.value as 'left' | 'center' | 'right',
                    })
                  }
                >
                  <option value="left">{t('plotter.props.alignLeft')}</option>
                  <option value="center">{t('plotter.props.alignCenter')}</option>
                  <option value="right">{t('plotter.props.alignRight')}</option>
                </select>
              </div>
              <div className={styles.field}>
                <label className={styles.fieldLabel}>{t('plotter.data.color')}</label>
                <ColorSwatchPicker
                  ariaLabel={t('plotter.data.color')}
                  value={selectedAnnotation.color || theme.fg}
                  onChange={(hex) => updateAnnotation(selectedAnnotation.id, { color: hex })}
                />
              </div>
              <div className={styles.field}>
                <label className={styles.fieldLabel}>{t('plotter.props.bgColor')}</label>
                <ColorSwatchPicker
                  ariaLabel={t('plotter.props.bgColor')}
                  value={selectedAnnotation.bgColor || theme.axesBg}
                  onChange={(hex) => updateAnnotation(selectedAnnotation.id, { bgColor: hex })}
                />
              </div>
              <div className={styles.field}>
                <label className={styles.fieldLabel}>
                  {t('plotter.props.bgOpacity')} ({Math.round((selectedAnnotation.bgOpacity ?? 0.92) * 100)}%)
                </label>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={selectedAnnotation.bgOpacity ?? 0.92}
                  onChange={(e) =>
                    updateAnnotation(selectedAnnotation.id, { bgOpacity: Number(e.target.value) })
                  }
                />
              </div>
              <div className={styles.field}>
                <label className={styles.fieldLabel}>
                  {t('plotter.props.borderWidth')} ({(selectedAnnotation.borderWidth ?? 1.2).toFixed(1)}px)
                </label>
                <input
                  type="range"
                  min={0}
                  max={3}
                  step={0.2}
                  value={selectedAnnotation.borderWidth ?? 1.2}
                  onChange={(e) =>
                    updateAnnotation(selectedAnnotation.id, { borderWidth: Number(e.target.value) })
                  }
                />
              </div>
              <div className={styles.field}>
                <label className={styles.fieldLabel}>
                  {t('plotter.props.padding')} ({selectedAnnotation.padding ?? 8}px)
                </label>
                <input
                  type="range"
                  min={2}
                  max={16}
                  step={1}
                  value={selectedAnnotation.padding ?? 8}
                  onChange={(e) =>
                    updateAnnotation(selectedAnnotation.id, { padding: Number(e.target.value) })
                  }
                />
              </div>
              <div className={`${styles.field} ${styles.fieldFull}`}>
                <button
                  type="button"
                  className={`${styles.toolBtn} ${styles.toolBtnDanger}`}
                  onClick={() => {
                    onUpdateFigure({
                      annotations: figure.annotations.filter((a) => a.id !== selectedAnnotation.id),
                    });
                    onSelectItem(null);
                  }}
                >
                  <Trash2 size={13} />
                  {t('plotter.annot.delete')}
                </button>
              </div>
            </div>
          ) : selectedAnnotation && selectedAnnotation.kind === 'arrow' ? (
            <div className={styles.inspectorGrid} style={{ marginTop: 0, paddingTop: 0, borderTop: 'none' }}>
              <div className={`${styles.field} ${styles.fieldFull}`}>
                <div className={styles.cardTitle}>{t('plotter.props.arrow')}</div>
              </div>
              <div className={`${styles.field} ${styles.fieldFull}`}>
                <label className={styles.fieldLabel}>{t('plotter.props.text')}</label>
                <textarea
                  rows={2}
                  className={styles.textarea}
                  value={selectedAnnotation.text}
                  onChange={(e) => updateAnnotation(selectedAnnotation.id, { text: e.target.value })}
                  placeholder={t('plotter.annot.textPlaceholder')}
                />
              </div>
              <div className={styles.field}>
                <label className={styles.fieldLabel}>{t('plotter.data.color')}</label>
                <ColorSwatchPicker
                  ariaLabel={t('plotter.data.color')}
                  value={selectedAnnotation.color || theme.cursorA}
                  onChange={(hex) => updateAnnotation(selectedAnnotation.id, { color: hex })}
                />
              </div>
              <div className={styles.field}>
                <label className={styles.fieldLabel}>
                  {t('plotter.props.fontSize')} ({selectedAnnotation.fontSize ?? 11}px)
                </label>
                <input
                  type="range"
                  min={9}
                  max={20}
                  step={0.5}
                  value={selectedAnnotation.fontSize ?? 11}
                  onChange={(e) =>
                    updateAnnotation(selectedAnnotation.id, { fontSize: Number(e.target.value) })
                  }
                />
              </div>
              <div className={`${styles.field} ${styles.fieldFull}`}>
                <button
                  type="button"
                  className={`${styles.toolBtn} ${styles.toolBtnDanger}`}
                  onClick={() => {
                    onUpdateFigure({
                      annotations: figure.annotations.filter((a) => a.id !== selectedAnnotation.id),
                    });
                    onSelectItem(null);
                  }}
                >
                  <Trash2 size={13} />
                  {t('plotter.annot.delete')}
                </button>
              </div>
            </div>
          ) : selectedMarker ? (
            <div className={styles.inspectorGrid} style={{ marginTop: 0, paddingTop: 0, borderTop: 'none' }}>
              <div className={`${styles.field} ${styles.fieldFull}`}>
                <div className={styles.cardTitle}>{t('plotter.props.marker')}</div>
              </div>
              <div className={`${styles.field} ${styles.fieldFull}`}>
                <label className={styles.fieldLabel}>{t('plotter.data.label')}</label>
                <input
                  type="text"
                  className={styles.input}
                  value={selectedMarker.label}
                  onChange={(e) => updateMarker(selectedMarker.id, { label: e.target.value })}
                />
              </div>
              <div className={styles.field}>
                <label className={styles.fieldLabel}>{t('plotter.data.color')}</label>
                <ColorSwatchPicker
                  ariaLabel={t('plotter.data.color')}
                  value={selectedMarker.color}
                  onChange={(hex) => updateMarker(selectedMarker.id, { color: hex })}
                />
              </div>
              <div className={styles.field}>
                <label className={styles.fieldLabel}>Coords</label>
                <div className={styles.runMeta} style={{ paddingTop: '0.25rem' }}>
                  {formatEng(selectedMarker.x, xUnit)}, {formatEng(selectedMarker.y)}
                </div>
              </div>
              <div className={`${styles.field} ${styles.fieldFull}`}>
                <label className={styles.checkLabel}>
                  <input
                    type="checkbox"
                    data-testid="marker-show-label-toggle"
                    checked={selectedMarker.showLabel !== false}
                    onChange={(e) =>
                      updateMarker(selectedMarker.id, { showLabel: e.target.checked })
                    }
                  />
                  {t('plotter.props.showTextbox')}
                </label>
              </div>
              <div className={`${styles.field} ${styles.fieldFull}`}>
                <p className={styles.dropHint} style={{ margin: 0, textAlign: 'left' }}>
                  {t('plotter.props.markerHint')}
                </p>
              </div>
              {(selectedMarker.labelDx != null || selectedMarker.labelDy != null) && (
                <div className={`${styles.field} ${styles.fieldFull}`}>
                  <button
                    type="button"
                    className={styles.toolBtn}
                    onClick={() =>
                      updateMarker(selectedMarker.id, { labelDx: undefined, labelDy: undefined })
                    }
                  >
                    {t('plotter.props.resetLabelPos')}
                  </button>
                </div>
              )}
              <div className={`${styles.field} ${styles.fieldFull}`}>
                <button
                  type="button"
                  className={`${styles.toolBtn} ${styles.toolBtnDanger}`}
                  onClick={() => {
                    onUpdateFigure({
                      markers: figure.markers.filter((m) => m.id !== selectedMarker.id),
                    });
                    onSelectItem(null);
                  }}
                >
                  <Trash2 size={13} />
                  {t('plotter.annot.delete')}
                </button>
              </div>
            </div>
          ) : selectedTrace ? (
            <div className={styles.inspectorGrid} style={{ marginTop: 0, paddingTop: 0, borderTop: 'none' }}>
              <div className={`${styles.field} ${styles.fieldFull}`}>
                <div className={styles.cardTitle}>{t('plotter.data.traceInspector')}</div>
              </div>
              <div className={`${styles.field} ${styles.fieldFull}`}>
                <label className={styles.fieldLabel}>{t('plotter.data.label')}</label>
                <input
                  type="text"
                  className={styles.input}
                  value={selectedTrace.label}
                  onChange={(e) => onUpdateTrace(selectedTrace.id, { label: e.target.value })}
                />
              </div>

              {selectedTrace.expression !== undefined && (
                <div className={`${styles.field} ${styles.fieldFull}`}>
                  <label className={styles.fieldLabel}>{t('plotter.calc.formula')}</label>
                  <div style={{ display: 'flex', gap: '0.3rem' }}>
                    <input
                      type="text"
                      className={`${styles.input} ${styles.inputMono}`}
                      value={exprDraft[selectedTrace.id] ?? selectedTrace.expression}
                      onChange={(e) =>
                        setExprDraft((prev) => ({ ...prev, [selectedTrace.id]: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          const v = (exprDraft[selectedTrace.id] ?? selectedTrace.expression ?? '').trim();
                          if (v) onReevaluateDerivedTrace(selectedTrace.id, v);
                        }
                      }}
                    />
                    <button
                      type="button"
                      className={styles.toolBtn}
                      onClick={() => {
                        const v = (exprDraft[selectedTrace.id] ?? selectedTrace.expression ?? '').trim();
                        if (v) onReevaluateDerivedTrace(selectedTrace.id, v);
                      }}
                    >
                      {t('plotter.calc.update')}
                    </button>
                  </div>
                </div>
              )}

              <div className={styles.field}>
                <label className={styles.fieldLabel}>{t('plotter.data.color')}</label>
                <ColorSwatchPicker
                  ariaLabel={t('plotter.data.color')}
                  value={selectedTrace.color}
                  onChange={(hex) => onUpdateTrace(selectedTrace.id, { color: hex })}
                />
              </div>

              <div className={styles.field}>
                <label className={styles.fieldLabel}>
                  {t('plotter.data.width')} ({selectedTrace.lineWidth.toFixed(1)}px)
                </label>
                <input
                  type="range"
                  min={0.8}
                  max={4.5}
                  step={0.1}
                  value={selectedTrace.lineWidth}
                  onChange={(e) =>
                    onUpdateTrace(selectedTrace.id, { lineWidth: Number(e.target.value) })
                  }
                />
              </div>

              <div className={styles.field}>
                <label className={styles.fieldLabel}>
                  {t('plotter.data.opacity')} ({Math.round(selectedTrace.opacity * 100)}%)
                </label>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  data-testid="trace-opacity-slider"
                  value={selectedTrace.opacity}
                  onChange={(e) =>
                    onUpdateTrace(selectedTrace.id, { opacity: Number(e.target.value) })
                  }
                />
              </div>

              <div className={styles.field}>
                <label className={styles.fieldLabel}>
                  {t('plotter.data.markerSize')} ({selectedTrace.markerSize.toFixed(1)}px)
                </label>
                <input
                  type="range"
                  min={2}
                  max={10}
                  step={0.5}
                  data-testid="trace-marker-size-slider"
                  value={selectedTrace.markerSize}
                  onChange={(e) =>
                    onUpdateTrace(selectedTrace.id, { markerSize: Number(e.target.value) })
                  }
                />
              </div>

              <div className={styles.field}>
                <label className={styles.fieldLabel}>{t('plotter.data.style')}</label>
                <select
                  className={styles.select}
                  value={selectedTrace.lineStyle}
                  onChange={(e) =>
                    onUpdateTrace(selectedTrace.id, { lineStyle: e.target.value as LineStyle })
                  }
                >
                  <option value="solid">Solid —</option>
                  <option value="dashed">Dashed --</option>
                  <option value="dotted">Dotted &middot;&middot;&middot;</option>
                  <option value="dashdot">Dash-dot -&middot;-</option>
                </select>
              </div>

              <div className={styles.field}>
                <label className={styles.fieldLabel}>{t('plotter.data.marker')}</label>
                <select
                  className={styles.select}
                  value={selectedTrace.marker}
                  onChange={(e) =>
                    onUpdateTrace(selectedTrace.id, { marker: e.target.value as MarkerShape })
                  }
                >
                  <option value="none">None</option>
                  <option value="circle">Circle ●</option>
                  <option value="square">Square ■</option>
                  <option value="triangle">Triangle ▲</option>
                  <option value="diamond">Diamond ◆</option>
                  <option value="cross">Cross ×</option>
                </select>
              </div>

              <div className={styles.field}>
                <label className={styles.fieldLabel}>{t('plotter.data.yAxis')}</label>
                <select
                  className={styles.select}
                  value={selectedTrace.yAxis}
                  onChange={(e) =>
                    onUpdateTrace(selectedTrace.id, { yAxis: e.target.value as 'left' | 'right' })
                  }
                >
                  <option value="left">{t('plotter.data.yLeft')}</option>
                  <option value="right">{t('plotter.data.yRight')}</option>
                </select>
              </div>

              <div className={styles.field}>
                <label className={styles.fieldLabel}>{t('plotter.data.subplot')}</label>
                <select
                  className={styles.select}
                  value={selectedTrace.subplot}
                  onChange={(e) => onUpdateTrace(selectedTrace.id, { subplot: Number(e.target.value) })}
                >
                  <option value={0}>Lane 1</option>
                  <option value={1}>Lane 2</option>
                  <option value={2}>Lane 3</option>
                  <option value={3}>Lane 4</option>
                </select>
              </div>

              {selectedIsDigital && (
                <div className={`${styles.field} ${styles.fieldFull}`}>
                  <label className={styles.fieldLabel}>{t('plotter.data.radix')}</label>
                  <select
                    className={styles.select}
                    value={selectedTrace.radix ?? 'hex'}
                    onChange={(e) =>
                      onUpdateTrace(selectedTrace.id, {
                        radix: e.target.value as 'hex' | 'dec' | 'bin',
                      })
                    }
                  >
                    <option value="hex">Hex (0xFF)</option>
                    <option value="dec">Decimal (255)</option>
                    <option value="bin">Binary (0b11111111)</option>
                  </select>
                </div>
              )}

              <div className={`${styles.field} ${styles.fieldFull}`}>
                <button
                  type="button"
                  className={styles.toolBtn}
                  onClick={() => onRemoveTrace(selectedTrace.id)}
                >
                  <Trash2 size={13} />
                  {t('plotter.data.removeTrace')}
                </button>
              </div>
            </div>
          ) : (
            <p className={styles.dropHint}>{t('plotter.data.noTraces')}</p>
          )}
        </div>
      )}
    </aside>
  );
}
