/**
 * The left panel's Inspector tab (the selected trace's, marker's, annotation's or span's properties), apart from
 * TracesAndInspectorPanel.tsx so it loads on first use (P5, lazy.tsx). It takes the panel's props; the formula drafts
 * stay in the panel so they outlive a tab switch.
 */

import type { Dispatch, SetStateAction } from 'react';
import { IconTrash as Trash2 } from './PlotterIcons';
import ColorSwatchPicker from './ColorSwatchPicker';
import SpanInspector from './SpanInspector';
import type { TracesAndInspectorPanelProps } from './TracesAndInspectorPanel';
import { useI18n } from '../../lib/ui/i18n';
import {
  LineStyle,
  MarkerShape,
  PlotAnnotation,
  PlotMarker,
  ShadedSpanItem,
  formatEng,
  resolvePlotTheme,
} from '../../lib/plotter/types';
import styles from '../../styles/Plotter.module.css';

interface InspectorTabProps extends TracesAndInspectorPanelProps {
  exprDraft: Record<string, string>;
  setExprDraft: Dispatch<SetStateAction<Record<string, string>>>;
}

export default function InspectorTab({ datasets, traces, figure, cursors, xUnit, isSiteDark, selectedTraceId, selectedItem, onSelectItem, onUpdateTrace, onReevaluateDerivedTrace, onRemoveTrace, onUpdateFigure, exprDraft, setExprDraft }: InspectorTabProps) {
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

  return (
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
  );
}
