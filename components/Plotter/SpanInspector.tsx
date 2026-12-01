import { IconTrash as Trash2 } from './PlotterIcons';
import ColorSwatchPicker from './ColorSwatchPicker';
import SiNumberInput from './SiNumberInput';
import { useI18n } from '../../lib/ui/i18n';
import { CursorState, ShadedSpanItem, formatEng } from '../../lib/plotter/types';
import styles from '../../styles/Plotter.module.css';

interface SpanInspectorProps {
  span: ShadedSpanItem;
  cursors: CursorState;
  xUnit: string;
  yUnit: string;
  onUpdate: (patch: Partial<ShadedSpanItem>) => void;
  onDelete: () => void;
}

export default function SpanInspector({
  span,
  cursors,
  xUnit,
  yUnit,
  onUpdate,
  onDelete,
}: SpanInspectorProps) {
  const { t } = useI18n();
  const isVertical = span.orientation === 'v';
  const isFollow = Boolean(span.followCursors && isVertical);
  const loAB = Math.min(cursors.a, cursors.b);
  const hiAB = Math.max(cursors.a, cursors.b);
  const alpha = typeof span.opacity === 'number' ? span.opacity : 0.16;
  const colorValue = span.color.startsWith('#') ? span.color : '#10b981';

  return (
    <div className={styles.inspectorGrid} style={{ marginTop: 0, paddingTop: 0, borderTop: 'none' }}>
      <div className={`${styles.field} ${styles.fieldFull}`}>
        <div className={styles.cardTitle}>{t('plotter.props.span')}</div>
      </div>

      {isVertical && (
        <div className={`${styles.field} ${styles.fieldFull}`}>
          <label className={styles.checkLabel}>
            <input
              type="checkbox"
              data-testid="span-follow-cursors-toggle"
              checked={isFollow}
              onChange={(e) => {
                if (e.target.checked) {
                  onUpdate({ followCursors: true });
                } else {
                  onUpdate({
                    followCursors: false,
                    min: loAB,
                    max: hiAB,
                    label: span.label || `Δ=${formatEng(hiAB - loAB, xUnit)}`,
                  });
                }
              }}
            />
            {t('plotter.props.followAB')}
          </label>
        </div>
      )}

      <div className={`${styles.field} ${styles.fieldFull}`}>
        <label className={styles.fieldLabel}>{t('plotter.data.label')}</label>
        <input
          type="text"
          data-testid="span-label-input"
          className={styles.input}
          placeholder={isFollow ? t('plotter.props.spanAutoLabel') : t('plotter.annot.textPlaceholder')}
          value={span.label}
          onChange={(e) => onUpdate({ label: e.target.value })}
        />
      </div>

      <div className={`${styles.field} ${styles.fieldFull}`}>
        <label className={styles.checkLabel}>
          <input
            type="checkbox"
            data-testid="span-show-label-toggle"
            checked={span.showLabel !== false}
            onChange={(e) => onUpdate({ showLabel: e.target.checked })}
          />
          {t('plotter.props.showSpanLabel')}
        </label>
      </div>

      {isFollow ? (
        <div className={`${styles.field} ${styles.fieldFull}`}>
          <div className={styles.infoNote}>
            {cursors.enabled
              ? `A–B: ${formatEng(loAB, xUnit)} → ${formatEng(hiAB, xUnit)} (Δ=${formatEng(hiAB - loAB, xUnit)})`
              : t('plotter.props.followABDisabled')}
          </div>
        </div>
      ) : (
        <>
          <div className={`${styles.field} ${styles.fieldFull}`}>
            <label className={styles.fieldLabel}>{t('plotter.props.orientation')}</label>
            <select
              className={styles.select}
              value={span.orientation}
              onChange={(e) =>
                onUpdate({
                  orientation: e.target.value as 'v' | 'h',
                  followCursors: false,
                })
              }
            >
              <option value="v">{t('plotter.props.orientVertical')}</option>
              <option value="h">{t('plotter.props.orientHorizontal')}</option>
            </select>
          </div>
          <div className={styles.field}>
            <label className={styles.fieldLabel}>Min</label>
            <SiNumberInput
              ariaLabel="Span min"
              value={span.min}
              unit={isVertical ? xUnit : yUnit}
              onCommit={(v) => {
                if (v !== null) onUpdate({ min: v });
              }}
            />
          </div>
          <div className={styles.field}>
            <label className={styles.fieldLabel}>Max</label>
            <SiNumberInput
              ariaLabel="Span max"
              value={span.max}
              unit={isVertical ? xUnit : yUnit}
              onCommit={(v) => {
                if (v !== null) onUpdate({ max: v });
              }}
            />
          </div>
        </>
      )}

      <div className={styles.field}>
        <label className={styles.fieldLabel}>{t('plotter.data.color')}</label>
        <ColorSwatchPicker
          ariaLabel={t('plotter.data.color')}
          value={colorValue}
          onChange={(hex) => onUpdate({ color: hex })}
        />
      </div>

      <div className={styles.field}>
        <label className={styles.fieldLabel}>
          {t('plotter.data.opacity')} ({Math.round(alpha * 100)}%)
        </label>
        <input
          type="range"
          min={0.04}
          max={0.6}
          step={0.02}
          data-testid="span-opacity-slider"
          value={alpha}
          onChange={(e) => onUpdate({ opacity: Number(e.target.value) })}
        />
      </div>

      <div className={`${styles.field} ${styles.fieldFull}`}>
        <label className={styles.fieldLabel}>{t('plotter.data.subplot')}</label>
        <select
          className={styles.select}
          value={span.subplot}
          onChange={(e) => onUpdate({ subplot: Number(e.target.value) })}
        >
          <option value={0}>Lane 1</option>
          <option value={1}>Lane 2</option>
          <option value={2}>Lane 3</option>
          <option value={3}>Lane 4</option>
        </select>
      </div>

      {!isFollow && (
        <div className={`${styles.field} ${styles.fieldFull}`}>
          <p className={styles.dropHint} style={{ margin: 0, textAlign: 'left' }}>
            {t('plotter.props.spanDragHint')}
          </p>
        </div>
      )}

      <div className={`${styles.field} ${styles.fieldFull}`}>
        <button
          type="button"
          data-testid="span-delete-btn"
          className={`${styles.toolBtn} ${styles.toolBtnDanger}`}
          onClick={onDelete}
        >
          <Trash2 size={13} />
          {t('plotter.annot.delete')}
        </button>
      </div>
    </div>
  );
}
