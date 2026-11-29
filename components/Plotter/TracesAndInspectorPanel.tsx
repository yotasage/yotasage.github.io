import {
  IconArrowUpRight as ArrowUpRight,
  IconChevronLeft as ChevronLeft,
  IconChevronRight as ChevronRight,
  IconEye as Eye,
  IconEyeOff as EyeOff,
  IconPin as Pin,
  IconTrash as Trash2,
  IconType as TypeIcon,
} from './PlotterIcons';
import { useI18n } from '../../lib/ui/i18n';
import { WaveformDataset } from '../../lib/waveforms/types';
import { SelectedCanvasItem } from '../../lib/plotter/overlayRenderer';
import {
  FigureConfig,
  LineStyle,
  MarkerShape,
  PLOT_THEMES,
  PlotAnnotation,
  PlotMarker,
  TraceConfig,
  formatEng,
} from '../../lib/plotter/types';
import styles from '../../styles/Plotter.module.css';

interface TracesAndInspectorPanelProps {
  datasets: WaveformDataset[];
  traces: TraceConfig[];
  figure: FigureConfig;
  xUnit: string;
  selectedTraceId: string | null;
  selectedItem: SelectedCanvasItem | null;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSelectTrace: (id: string) => void;
  onSelectItem: (item: SelectedCanvasItem | null) => void;
  onUpdateTrace: (id: string, patch: Partial<TraceConfig>) => void;
  onRemoveTrace: (id: string) => void;
  onUpdateFigure: (patch: Partial<FigureConfig>) => void;
}

export default function TracesAndInspectorPanel({
  datasets,
  traces,
  figure,
  xUnit,
  selectedTraceId,
  selectedItem,
  collapsed,
  onToggleCollapse,
  onSelectTrace,
  onSelectItem,
  onUpdateTrace,
  onRemoveTrace,
  onUpdateFigure,
}: TracesAndInspectorPanelProps) {
  const { t } = useI18n();

  const selectedTrace = traces.find((tr) => tr.id === selectedTraceId) ?? traces[0] ?? null;
  const selectedMarker: PlotMarker | null =
    selectedItem?.kind === 'marker'
      ? figure.markers.find((m) => m.id === selectedItem.id) ?? null
      : null;
  const selectedAnnotation: PlotAnnotation | null =
    selectedItem?.kind === 'annotation'
      ? figure.annotations.find((a) => a.id === selectedItem.id) ?? null
      : null;

  const selectedIsDigital = (() => {
    if (!selectedTrace) return false;
    const ds = datasets.find((d) => d.id === selectedTrace.datasetId);
    const ch = ds?.channels.find((c) => c.id === selectedTrace.channelId);
    return ch?.kind === 'digital' && (ch.digital?.width ?? 1) > 1;
  })();

  const theme = PLOT_THEMES[figure.theme] ?? PLOT_THEMES['mpl-grid'];
  const totalItems = figure.markers.length + figure.annotations.length;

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
      <div className={styles.cardHeader} style={{ marginBottom: '0.5rem' }}>
        <h2 className={styles.cardTitle}>
          {t('plotter.data.activeTraces')} ({traces.length})
        </h2>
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

      {/* Plotted Traces List */}
      <div className={styles.tracesListRegion}>
        {traces.length === 0 ? (
          <p className={styles.dropHint}>{t('plotter.data.noTraces')}</p>
        ) : (
          <div className={styles.traceList}>
            {traces.map((tr) => {
              const isSelected = !selectedMarker && !selectedAnnotation && selectedTrace?.id === tr.id;
              return (
                <div
                  key={tr.id}
                  className={`${styles.traceRow} ${isSelected ? styles.traceRowSelected : ''}`}
                  onClick={() => {
                    onSelectItem(null);
                    onSelectTrace(tr.id);
                  }}
                >
                  <button
                    type="button"
                    className={styles.iconBtn}
                    aria-label="Toggle visibility"
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdateTrace(tr.id, { visible: !tr.visible });
                    }}
                  >
                    {tr.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                  </button>
                  <span
                    className={styles.traceSwatch}
                    style={{ background: tr.color, opacity: tr.visible ? 1 : 0.35 }}
                  />
                  <span className={styles.traceLabel} title={tr.label}>
                    {tr.label}
                  </span>
                  <span className={styles.traceAxisTag}>
                    {tr.yAxis === 'right' ? 'Y2' : 'Y1'}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {/* Placed Markers, Textboxes & Arrows selectable for the unified Properties view */}
        {totalItems > 0 && (
          <div className={styles.annotListSection}>
            <div className={styles.fieldLabel} style={{ marginBottom: '0.3rem' }}>
              {t('plotter.data.annotationsList')} ({totalItems})
            </div>
            <div className={styles.traceList} style={{ maxHeight: '112px' }}>
              {figure.markers.map((m) => {
                const isSel = selectedMarker?.id === m.id;
                return (
                  <div
                    key={m.id}
                    className={`${styles.traceRow} ${isSel ? styles.traceRowSelected : ''}`}
                    onClick={() => onSelectItem({ kind: 'marker', id: m.id })}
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
                    className={`${styles.traceRow} ${isSel ? styles.traceRowSelected : ''}`}
                    onClick={() => onSelectItem({ kind: 'annotation', id: ann.id })}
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
            </div>
          </div>
        )}
      </div>

      {/* Unified Properties Inspector (Trace / Textbox / Arrow / Marker) */}
      <div className={styles.inspectorScroll} data-testid="plotter-properties-inspector">
        {selectedAnnotation && selectedAnnotation.kind === 'textbox' ? (
          <div className={styles.inspectorGrid}>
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
              <input
                type="color"
                className={styles.input}
                style={{ padding: '0.15rem', height: '30px' }}
                value={selectedAnnotation.color || theme.fg}
                onChange={(e) => updateAnnotation(selectedAnnotation.id, { color: e.target.value })}
              />
            </div>

            <div className={styles.field}>
              <label className={styles.fieldLabel}>{t('plotter.props.bgColor')}</label>
              <input
                type="color"
                className={styles.input}
                style={{ padding: '0.15rem', height: '30px' }}
                value={selectedAnnotation.bgColor || theme.axesBg}
                onChange={(e) => updateAnnotation(selectedAnnotation.id, { bgColor: e.target.value })}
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
          <div className={styles.inspectorGrid}>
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
              <input
                type="color"
                className={styles.input}
                style={{ padding: '0.15rem', height: '30px' }}
                value={selectedAnnotation.color || theme.cursorA}
                onChange={(e) => updateAnnotation(selectedAnnotation.id, { color: e.target.value })}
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
          <div className={styles.inspectorGrid}>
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
              <input
                type="color"
                className={styles.input}
                style={{ padding: '0.15rem', height: '30px' }}
                value={selectedMarker.color}
                onChange={(e) => updateMarker(selectedMarker.id, { color: e.target.value })}
              />
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel}>Coords</label>
              <div className={styles.runMeta} style={{ paddingTop: '0.25rem' }}>
                {formatEng(selectedMarker.x, xUnit)}, {formatEng(selectedMarker.y)}
              </div>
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
          <div className={styles.inspectorGrid}>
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

            <div className={styles.field}>
              <label className={styles.fieldLabel}>{t('plotter.data.color')}</label>
              <input
                type="color"
                className={styles.input}
                style={{ padding: '0.15rem', height: '30px' }}
                value={selectedTrace.color}
                onChange={(e) => onUpdateTrace(selectedTrace.id, { color: e.target.value })}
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
        ) : null}
      </div>
    </aside>
  );
}
