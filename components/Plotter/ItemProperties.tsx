/**
 * The right panel's properties of a selected cursor, marker, annotation or span, apart from RightInspectorPanel.tsx
 * so they load the first time such an item is selected (P5, lazy.tsx). It takes the panel's props.
 */

import { ArrowDownLeft, ArrowDownRight, ArrowUpLeft, ArrowUpRight, Trash2 } from './StudioIcons';
import { resolveCursorDescriptor, updateCursorById } from '../../lib/plotter/cursors';
import { PlotMarker, resolvePlotTheme } from '../../lib/plotter/types';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Plotter.module.css';
import studio from '../../styles/PlotterStudio.module.css';
import SiNumberInput from './SiNumberInput';
import type { RightInspectorPanelProps } from './RightInspectorPanel';

export default function ItemProperties(props: RightInspectorPanelProps) {
  const {
    selectedItem,
    figure,
    cursors,
    isSiteDark,
    xUnit,
    onUpdateCursors,
    onRemoveCursor,
    onUpdateMarker,
    onRemoveMarker,
    onJumpMarkerExtremum,
    onUpdateAnnotation,
    onRemoveAnnotation,
    onUpdateSpan,
    onRemoveSpan,
  } = props;
  const { t } = useI18n();
  const selCursor =
    selectedItem?.kind === 'cursor'
      ? resolveCursorDescriptor(cursors, selectedItem.id, null, resolvePlotTheme(figure.theme, isSiteDark))
      : null;
  const selMarker =
    selectedItem?.kind === 'marker'
      ? figure.markers.find((m) => m.id === selectedItem.id) ?? null
      : null;
  const selAnnotation =
    selectedItem?.kind === 'annotation'
      ? figure.annotations.find((a) => a.id === selectedItem.id) ?? null
      : null;
  const selSpan =
    selectedItem?.kind === 'span'
      ? figure.spans.find((s) => s.id === selectedItem.id) ?? null
      : null;

        return selCursor ? (
          <div className={studio.inspectorSection} data-testid="plotter-cursor-inspector">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h4 className={studio.inspectorTitle}>
                {selCursor.orientation === 'h'
                  ? t('plotter.studio.cursorHorizontal')
                  : t('plotter.studio.cursorVertical')}
              </h4>
              <button
                type="button"
                className={styles.iconBtn}
                data-testid="plotter-cursor-delete"
                aria-label={t('plotter.annot.delete')}
                onClick={() => onRemoveCursor(selCursor.id)}
              >
                <Trash2 size={13} />
              </button>
            </div>
            <label className={studio.inspectorField}>
              <span className={studio.inspectorFieldLabel}>{t('plotter.data.label')}</span>
              <input
                type="text"
                data-testid="plotter-cursor-label-input"
                className={styles.input}
                value={selCursor.label}
                onChange={(e) =>
                  onUpdateCursors(updateCursorById(cursors, selCursor.id, { label: e.target.value }))
                }
              />
            </label>
            <div className={studio.inspectorGrid2}>
              <label className={studio.inspectorField}>
                <span className={studio.inspectorFieldLabel}>Color</span>
                <input
                  type="color"
                  data-testid="plotter-cursor-color-input"
                  className={styles.colorInput}
                  value={selCursor.color}
                  onChange={(e) =>
                    onUpdateCursors(updateCursorById(cursors, selCursor.id, { color: e.target.value }))
                  }
                />
              </label>
              <label className={studio.inspectorField}>
                <span className={studio.inspectorFieldLabel}>{t('plotter.studio.cursorPosition')}</span>
                <SiNumberInput
                  value={selCursor.value}
                  unit={selCursor.orientation === 'v' ? xUnit : ''}
                  testId="plotter-cursor-value-input"
                  onCommit={(v) =>
                    v !== null &&
                    onUpdateCursors(updateCursorById(cursors, selCursor.id, { value: v }))
                  }
                />
              </label>
            </div>
            {selCursor.orientation === 'h' && (
              <div className={studio.inspectorGrid2}>
                <label className={studio.inspectorField}>
                  <span className={studio.inspectorFieldLabel}>{t('plotter.studio.cursorSubplot')}</span>
                  <select
                    className={styles.select}
                    data-testid="plotter-cursor-subplot-select"
                    value={selCursor.subplot}
                    onChange={(e) =>
                      onUpdateCursors(
                        updateCursorById(cursors, selCursor.id, { subplot: Number(e.target.value) })
                      )
                    }
                  >
                    {[0, 1, 2, 3].map((idx) => (
                      <option key={idx} value={idx}>
                        Lane {idx + 1}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={studio.inspectorField}>
                  <span className={studio.inspectorFieldLabel}>{t('plotter.studio.cursorYAxis')}</span>
                  <select
                    className={styles.select}
                    data-testid="plotter-cursor-yaxis-select"
                    value={selCursor.yAxis}
                    onChange={(e) =>
                      onUpdateCursors(
                        updateCursorById(cursors, selCursor.id, {
                          yAxis: e.target.value as 'left' | 'right',
                        })
                      )
                    }
                  >
                    <option value="left">Left Y</option>
                    <option value="right">Right Y2</option>
                  </select>
                </label>
              </div>
            )}
          </div>
        ) : selMarker ? (
          <>
            <div className={studio.inspectorSection}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <h4 className={studio.inspectorTitle}>Marker</h4>
                <button
                  type="button"
                  className={styles.iconBtn}
                  aria-label={t('plotter.annot.delete')}
                  onClick={() => onRemoveMarker(selMarker.id)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
              <label className={studio.inspectorField}>
                <span className={studio.inspectorFieldLabel}>{t('plotter.data.label')}</span>
                <input
                  type="text"
                  className={styles.input}
                  value={selMarker.label ?? ''}
                  onChange={(e) => onUpdateMarker(selMarker.id, { label: e.target.value })}
                />
              </label>
              <div className={studio.inspectorGrid2}>
                <label className={studio.inspectorField}>
                  <span className={studio.inspectorFieldLabel}>Color</span>
                  <input
                    type="color"
                    className={styles.colorInput}
                    value={selMarker.color || '#059669'}
                    onChange={(e) => onUpdateMarker(selMarker.id, { color: e.target.value })}
                  />
                </label>
                <label className={studio.inspectorField}>
                  <span className={studio.inspectorFieldLabel}>{t('plotter.studio.markerShape')}</span>
                  <select
                    className={styles.select}
                    value={selMarker.shape ?? 'diamond'}
                    onChange={(e) =>
                      onUpdateMarker(selMarker.id, {
                        shape: e.target.value as PlotMarker['shape'],
                      })
                    }
                  >
                    <option value="diamond">Diamond</option>
                    <option value="circle">Circle</option>
                    <option value="square">Square</option>
                    <option value="triangle">Triangle</option>
                    <option value="cross">Cross</option>
                  </select>
                </label>
              </div>
              <label className={styles.checkLabel}>
                <input
                  type="checkbox"
                  checked={selMarker.showLabel !== false}
                  onChange={(e) => onUpdateMarker(selMarker.id, { showLabel: e.target.checked })}
                />
                <span>Show coordinate badge</span>
              </label>
            </div>

            {/* 4-Way Directional Peak / Pit Jump Controls */}
            <div className={studio.inspectorSection}>
              <h4 className={studio.inspectorTitle}>{t('plotter.studio.jumpToExtrema')}</h4>
              <div className={studio.extremaGrid}>
                <button
                  type="button"
                  className={studio.extremaBtn}
                  data-testid="plotter-inspector-peak-left"
                  onClick={() => onJumpMarkerExtremum(selMarker.id, 'left', 'peak')}
                >
                  <ArrowUpLeft size={14} /> {t('plotter.studio.peakLeft')}
                </button>
                <button
                  type="button"
                  className={studio.extremaBtn}
                  data-testid="plotter-inspector-peak-right"
                  onClick={() => onJumpMarkerExtremum(selMarker.id, 'right', 'peak')}
                >
                  <ArrowUpRight size={14} /> {t('plotter.studio.peakRight')}
                </button>
                <button
                  type="button"
                  className={studio.extremaBtn}
                  data-testid="plotter-inspector-pit-left"
                  onClick={() => onJumpMarkerExtremum(selMarker.id, 'left', 'pit')}
                >
                  <ArrowDownLeft size={14} /> {t('plotter.studio.pitLeft')}
                </button>
                <button
                  type="button"
                  className={studio.extremaBtn}
                  data-testid="plotter-inspector-pit-right"
                  onClick={() => onJumpMarkerExtremum(selMarker.id, 'right', 'pit')}
                >
                  <ArrowDownRight size={14} /> {t('plotter.studio.pitRight')}
                </button>
              </div>
            </div>
          </>
        ) : selAnnotation ? (
          <div className={studio.inspectorSection}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h4 className={studio.inspectorTitle}>
                {selAnnotation.kind === 'arrow' ? 'Callout Arrow' : 'Textbox'}
              </h4>
              <button
                type="button"
                className={styles.iconBtn}
                aria-label={t('plotter.annot.delete')}
                onClick={() => onRemoveAnnotation(selAnnotation.id)}
              >
                <Trash2 size={13} />
              </button>
            </div>
            <label className={studio.inspectorField}>
              <span className={studio.inspectorFieldLabel}>Text</span>
              <textarea
                rows={3}
                className={styles.input}
                value={selAnnotation.text}
                onChange={(e) => onUpdateAnnotation(selAnnotation.id, { text: e.target.value })}
              />
            </label>
            <div className={studio.inspectorGrid2}>
              <label className={studio.inspectorField}>
                <span className={studio.inspectorFieldLabel}>Text Color</span>
                <input
                  type="color"
                  className={styles.colorInput}
                  value={selAnnotation.color || '#0f172a'}
                  onChange={(e) => onUpdateAnnotation(selAnnotation.id, { color: e.target.value })}
                />
              </label>
              <label className={studio.inspectorField}>
                <span className={studio.inspectorFieldLabel}>Font Size</span>
                <SiNumberInput
                  value={selAnnotation.fontSize ?? 11.5}
                  min={8}
                  max={28}
                  step={0.5}
                  onCommit={(v) =>
                    v !== null && onUpdateAnnotation(selAnnotation.id, { fontSize: v })
                  }
                />
              </label>
            </div>
          </div>
        ) : selSpan ? (
          <div className={studio.inspectorSection}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h4 className={studio.inspectorTitle}>{t('plotter.studio.toolSpan')}</h4>
              <button
                type="button"
                className={styles.iconBtn}
                aria-label={t('plotter.annot.delete')}
                onClick={() => onRemoveSpan(selSpan.id)}
              >
                <Trash2 size={13} />
              </button>
            </div>
            <label className={studio.inspectorField}>
              <span className={studio.inspectorFieldLabel}>{t('plotter.data.label')}</span>
              <input
                type="text"
                className={styles.input}
                value={selSpan.label ?? ''}
                onChange={(e) => onUpdateSpan(selSpan.id, { label: e.target.value })}
              />
            </label>
            <div className={studio.inspectorGrid2}>
              <label className={studio.inspectorField}>
                <span className={studio.inspectorFieldLabel}>Min</span>
                <SiNumberInput
                  value={selSpan.min}
                  unit={selSpan.orientation === 'v' ? xUnit : ''}
                  onCommit={(v) => v !== null && onUpdateSpan(selSpan.id, { min: v })}
                />
              </label>
              <label className={studio.inspectorField}>
                <span className={studio.inspectorFieldLabel}>Max</span>
                <SiNumberInput
                  value={selSpan.max}
                  unit={selSpan.orientation === 'v' ? xUnit : ''}
                  onCommit={(v) => v !== null && onUpdateSpan(selSpan.id, { max: v })}
                />
              </label>
            </div>
            <div className={studio.inspectorGrid2}>
              <label className={studio.inspectorField}>
                <span className={studio.inspectorFieldLabel}>Color</span>
                <input
                  type="color"
                  className={styles.colorInput}
                  value={selSpan.color?.startsWith('#') ? selSpan.color : '#10b981'}
                  onChange={(e) => onUpdateSpan(selSpan.id, { color: e.target.value })}
                />
              </label>
              <label className={studio.inspectorField}>
                <span className={studio.inspectorFieldLabel}>Opacity</span>
                <SiNumberInput
                  value={selSpan.opacity ?? 0.16}
                  min={0.04}
                  max={0.8}
                  step={0.04}
                  onCommit={(v) => v !== null && onUpdateSpan(selSpan.id, { opacity: v })}
                />
              </label>
            </div>
          </div>
        ) : null;
}
