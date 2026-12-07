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
  IconType as TypeIcon,
} from './PlotterIcons';
import type { FileLoader } from './fileLoad';
import { DataSidebarPanel } from './lazy';
import { currentTraceConfig } from '../../lib/plotter/currentTrace';
import { useI18n } from '../../lib/ui/i18n';
import { SelectedCanvasItem } from '../../lib/plotter/overlayRenderer';
import {
  FigureConfig,
  PlotAnnotation,
  PlotMarker,
  ShadedSpanItem,
  TraceConfig,
  formatEng,
} from '../../lib/plotter/types';
import styles from '../../styles/Plotter.module.css';
import type { ChannelShell, DatasetShell } from '../../lib/plotter/data/shell';

/** Data & Layers (U2a: the Inspector tab moved to the one Inspector in the right region, Inspector.tsx). */
export type SidebarTabId = 'data' | 'traces';

export interface TracesPanelProps {
  datasets: DatasetShell[];
  traces: TraceConfig[];
  figure: FigureConfig;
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
  /** Selects the trace and opens the Inspector on it. */
  onInspectTrace: (id: string) => void;
  onSoloTrace: (id: string) => void;
  onReorderTraces: (fromIndex: number, toIndex: number) => void;
  onUploadFiles: (files: FileList | File[]) => void;
  onOpenCsvMapper: (rawText: string, filename: string) => void;
  onPasteData: (text: string) => void;
  onToggleSignal: (ds: DatasetShell, ch: ChannelShell) => void;
  onAddAllFromDataset: (ds: DatasetShell) => void;
  onRemoveDataset: (datasetId: string) => void;
  /** O1c: opens the dataset info dialog. */
  onShowDatasetInfo?: (datasetId: string) => void;
  onLoadPreset: (presetId: string) => void;
  onSaveWorkspace: () => void;
  onLoadWorkspaceFile: (file: File) => void;
  onOpenDataTable?: () => void;
  /** N2b: Join as family (the Data tab's button). */
  join?: { n: number; run: () => void };
}

export default function TracesPanel(props: TracesPanelProps) {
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
    onInspectTrace,
    onSoloTrace,
    onReorderTraces,
    onUploadFiles,
    onOpenCsvMapper,
    onPasteData,
    onToggleSignal,
    onAddAllFromDataset,
    onRemoveDataset,
    onShowDatasetInfo,
    onLoadPreset,
    onSaveWorkspace,
    onLoadWorkspaceFile,
    onOpenDataTable,
    join,
  } = props;
  const { t } = useI18n();
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  // The current trace (F2 fix): the row highlighted is the trace the Inspector, the status line and the dock name.
  const selectedTrace = currentTraceConfig(traces, selectedTraceId);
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
      {/* Tabs (Data, Traces) and collapse */}
      <div className={styles.sidebarHeader}>
        <div className={styles.sidebarTabs} role="tablist" aria-label={t('plotter.a11y.panels')}>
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
          onShowDatasetInfo={onShowDatasetInfo}
          onLoadPreset={onLoadPreset}
          onSaveWorkspace={onSaveWorkspace}
          onLoadWorkspaceFile={onLoadWorkspaceFile}
          onOpenDataTable={onOpenDataTable}
          join={join}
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
                    data-testid="plotter-trace-row"
                    data-trace-id={tr.id}
                    data-current={isSelected ? 'true' : undefined}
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
                      aria-label={`${t('plotter.studio.rightDrawer')}: ${tr.label}`}
                      title={t('plotter.studio.rightDrawer')}
                      data-testid="plotter-trace-inspect"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectItem(null);
                        onInspectTrace(tr.id);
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
                      data-testid={`sidebar-marker-item-${m.id}`}
                      className={`${styles.traceRowCompact} ${isSel ? styles.traceRowSelected : ''}`}
                      onClick={() => {
                        onSelectItem({ kind: 'marker', id: m.id });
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
                      data-testid={`sidebar-annotation-item-${ann.id}`}
                      className={`${styles.traceRowCompact} ${isSel ? styles.traceRowSelected : ''}`}
                      onClick={() => {
                        onSelectItem({ kind: 'annotation', id: ann.id });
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

    </aside>
  );
}
