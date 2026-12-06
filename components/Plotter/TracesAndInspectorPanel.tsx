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
  IconType as TypeIcon,
} from './PlotterIcons';
import type { FileLoader } from './fileLoad';
import { DataSidebarPanel, InspectorTab } from './lazy';
import { useI18n } from '../../lib/ui/i18n';
import { SelectedCanvasItem } from '../../lib/plotter/overlayRenderer';
import {
  CursorState,
  FigureConfig,
  PlotAnnotation,
  PlotMarker,
  ShadedSpanItem,
  TraceConfig,
  formatEng,
} from '../../lib/plotter/types';
import styles from '../../styles/Plotter.module.css';
import type { ChannelShell, DatasetShell } from '../../lib/plotter/data/shell';

export type SidebarTabId = 'data' | 'traces' | 'inspector';

export interface TracesAndInspectorPanelProps {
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

export default function TracesAndInspectorPanel(props: TracesAndInspectorPanelProps) {
  const {
    datasets,
    traces,
    figure,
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
  } = props;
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
  const totalItems = figure.markers.length + figure.annotations.length + figure.spans.length;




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
      {activeTab === 'inspector' && <InspectorTab {...props} exprDraft={exprDraft} setExprDraft={setExprDraft} />}
    </aside>
  );
}
