/**
 * Inspector › a cursor, marker or annotation (U2a): merges the left Inspector tab's (swatch picker, text box style,
 * coordinates, badge reset) and the right panel's (cursor settings, marker shape, peak/pit jumps) properties (F22).
 */

import { ArrowDownLeft, ArrowDownRight, ArrowUpLeft, ArrowUpRight, Trash2 } from '../StudioIcons';
import ColorSwatchPicker from '../ColorSwatchPicker';
import SiNumberInput from '../SiNumberInput';
import { updateCursorById, type ResolvedCursorDescriptor } from '../../../lib/plotter/cursors';
import { formatEng, resolvePlotTheme, type PlotAnnotation, type PlotMarker } from '../../../lib/plotter/types';
import styles from '../../../styles/Plotter.module.css';
import ins from '../../../styles/PlotterInspector.module.css';
import { Field, Hint, Row } from './Field';
import { LANES } from './TraceParts';
import type { InspectorProps } from './types';
import type { Parts } from './InspectorBody';

type T = (key: string) => string;

export function DeleteButton({ onClick, t, label }: { onClick: () => void; t: T; label?: string }) {
  return (
    <Row>
      <button type="button" className={`${styles.toolBtn} ${styles.toolBtnDanger}`} data-testid="plotter-inspector-delete" onClick={onClick}>
        <Trash2 size={13} /> {label ?? t('plotter.inspector.delete')}
      </button>
    </Row>
  );
}

export function cursorParts(p: InspectorProps, cur: ResolvedCursorDescriptor, t: T): Parts {
  const up = (patch: Parameters<typeof updateCursorById>[2]) => p.onUpdateCursors(updateCursorById(p.cursors, cur.id, patch));
  return {
    appearance: (
      <>
        <Field label={t('plotter.inspector.label')}>
          <input type="text" className={styles.input} data-testid="plotter-cursor-label-input" value={cur.label} onChange={(e) => up({ label: e.target.value })} />
        </Field>
        <Field label={t('plotter.inspector.color')} group>
          <ColorSwatchPicker ariaLabel={t('plotter.inspector.color')} testId="plotter-cursor-color-input" value={cur.color} onChange={(hex) => up({ color: hex })} />
        </Field>
      </>
    ),
    axes: (
      <>
        <Field label={t('plotter.inspector.position')}>
          <SiNumberInput value={cur.value} unit={cur.orientation === 'v' ? p.xUnit : ''} testId="plotter-cursor-value-input" onCommit={(v) => v !== null && up({ value: v })} />
        </Field>
        {cur.orientation === 'h' && (
          <>
            <Field label={t('plotter.inspector.lane')}>
              <select className={styles.select} data-testid="plotter-cursor-subplot-select" value={cur.subplot} onChange={(e) => up({ subplot: Number(e.target.value) })}>
                {LANES.map((i) => <option key={i} value={i}>{t('plotter.inspector.laneN').replace('{n}', String(i + 1))}</option>)}
              </select>
            </Field>
            <Field label={t('plotter.inspector.yAxis')}>
              <select className={styles.select} data-testid="plotter-cursor-yaxis-select" value={cur.yAxis} onChange={(e) => up({ yAxis: e.target.value as 'left' | 'right' })}>
                <option value="left">{t('plotter.inspector.yLeft')}</option>
                <option value="right">{t('plotter.inspector.yRight')}</option>
              </select>
            </Field>
          </>
        )}
      </>
    ),
    advanced: <DeleteButton t={t} onClick={() => p.onRemoveCursor(cur.id)} />,
  };
}

const MARKER_PIN_SHAPES: NonNullable<PlotMarker['shape']>[] = ['diamond', 'circle', 'square', 'triangle', 'cross'];

export function markerParts(p: InspectorProps, m: PlotMarker, t: T): Parts {
  const { figure } = p;
  const up = (patch: Partial<PlotMarker>) => p.onUpdateFigure({ markers: figure.markers.map((x) => (x.id === m.id ? { ...x, ...patch } : x)) });
  const jump = (dir: 'left' | 'right', kind: 'peak' | 'pit') => () => p.onJumpMarkerExtremum(m.id, dir, kind);
  return {
    appearance: (
      <>
        <Field label={t('plotter.inspector.label')}>
          <input type="text" className={styles.input} data-testid="plotter-inspector-label" value={m.label ?? ''} onChange={(e) => up({ label: e.target.value })} />
        </Field>
        <Field label={t('plotter.inspector.color')} group>
          <ColorSwatchPicker ariaLabel={t('plotter.inspector.color')} testId="plotter-inspector-color" value={m.color || '#059669'} onChange={(hex) => up({ color: hex })} />
        </Field>
        <Field label={t('plotter.inspector.shape')}>
          <select className={styles.select} data-testid="plotter-inspector-marker-shape" value={m.shape ?? 'diamond'} onChange={(e) => up({ shape: e.target.value as PlotMarker['shape'] })}>
            {MARKER_PIN_SHAPES.map((v) => <option key={v} value={v}>{t(`plotter.inspector.shape.${v}`)}</option>)}
          </select>
        </Field>
        <Field label={t('plotter.inspector.badge')}>
          <input type="checkbox" data-testid="marker-show-label-toggle" checked={m.showLabel !== false} onChange={(e) => up({ showLabel: e.target.checked })} />
        </Field>
        {(m.labelDx != null || m.labelDy != null) && (
          <Row>
            <button type="button" className={styles.toolBtn} onClick={() => up({ labelDx: undefined, labelDy: undefined })}>
              {t('plotter.inspector.resetBadge')}
            </button>
          </Row>
        )}
        <Hint>{t('plotter.inspector.badgeHint')}</Hint>
      </>
    ),
    data: (
      <>
        <Field label={t('plotter.inspector.coords')} group>
          <span className={ins.readout}>{formatEng(m.x, p.xUnit)}, {formatEng(m.y)}</span>
        </Field>
        <Field label={t('plotter.inspector.jump')} group tall>
          <span className={ins.row}>
            <button type="button" className={styles.toolBtn} data-testid="plotter-inspector-peak-left" onClick={jump('left', 'peak')}><ArrowUpLeft size={14} /> {t('plotter.studio.peakLeft')}</button>
            <button type="button" className={styles.toolBtn} data-testid="plotter-inspector-peak-right" onClick={jump('right', 'peak')}><ArrowUpRight size={14} /> {t('plotter.studio.peakRight')}</button>
            <button type="button" className={styles.toolBtn} data-testid="plotter-inspector-pit-left" onClick={jump('left', 'pit')}><ArrowDownLeft size={14} /> {t('plotter.studio.pitLeft')}</button>
            <button type="button" className={styles.toolBtn} data-testid="plotter-inspector-pit-right" onClick={jump('right', 'pit')}><ArrowDownRight size={14} /> {t('plotter.studio.pitRight')}</button>
          </span>
        </Field>
      </>
    ),
    advanced: (
      <DeleteButton
        t={t}
        onClick={() => {
          p.onUpdateFigure({ markers: figure.markers.filter((x) => x.id !== m.id) });
          p.onClearSelection();
        }}
      />
    ),
  };
}

export function annotationParts(p: InspectorProps, a: PlotAnnotation, t: T): Parts {
  const { figure } = p;
  const theme = resolvePlotTheme(figure.theme, p.isSiteDark);
  const up = (patch: Partial<PlotAnnotation>) => p.onUpdateFigure({ annotations: figure.annotations.map((x) => (x.id === a.id ? { ...x, ...patch } : x)) });
  const box = a.kind === 'textbox';
  const num = (label: string, unit: string, value: number, min: number, max: number, step: number, key: keyof PlotAnnotation, scale = 1) => (
    <Field label={label} unit={unit}>
      <SiNumberInput value={Math.round(value * scale * 100) / 100} min={min} max={max} step={step} onCommit={(v) => v !== null && up({ [key]: v / scale } as Partial<PlotAnnotation>)} />
    </Field>
  );
  return {
    appearance: (
      <>
        <Field label={t('plotter.inspector.text')} tall>
          <textarea rows={box ? 3 : 2} className={styles.textarea} data-testid="textbox-props-textarea" placeholder={t('plotter.inspector.textPlaceholder')} value={a.text} onChange={(e) => up({ text: e.target.value })} />
        </Field>
        <Field label={t('plotter.inspector.color')} group>
          <ColorSwatchPicker ariaLabel={t('plotter.inspector.color')} testId="plotter-inspector-color" value={a.color || (box ? theme.fg : theme.cursorA)} onChange={(hex) => up({ color: hex })} />
        </Field>
        {num(t('plotter.inspector.fontSize'), 'px', a.fontSize ?? (box ? 11.5 : 11), 8, 28, 0.5, 'fontSize')}
        {box && (
          <>
            <Field label={t('plotter.inspector.weight')}>
              <select className={styles.select} value={a.fontWeight ?? 'bold'} onChange={(e) => up({ fontWeight: e.target.value as 'normal' | 'bold' })}>
                <option value="normal">{t('plotter.inspector.weight.normal')}</option>
                <option value="bold">{t('plotter.inspector.weight.bold')}</option>
              </select>
            </Field>
            <Field label={t('plotter.inspector.align')}>
              <select className={styles.select} value={a.textAlign ?? 'left'} onChange={(e) => up({ textAlign: e.target.value as 'left' | 'center' | 'right' })}>
                {(['left', 'center', 'right'] as const).map((v) => <option key={v} value={v}>{t(`plotter.inspector.align.${v}`)}</option>)}
              </select>
            </Field>
            <Field label={t('plotter.inspector.fill')} group>
              <ColorSwatchPicker ariaLabel={t('plotter.inspector.fill')} value={a.bgColor || theme.axesBg} onChange={(hex) => up({ bgColor: hex })} />
            </Field>
            {num(t('plotter.inspector.fillOpacity'), '%', a.bgOpacity ?? 0.92, 0, 100, 5, 'bgOpacity', 100)}
            {num(t('plotter.inspector.border'), 'px', a.borderWidth ?? 1.2, 0, 3, 0.2, 'borderWidth')}
            {num(t('plotter.inspector.padding'), 'px', a.padding ?? 8, 2, 16, 1, 'padding')}
          </>
        )}
      </>
    ),
    advanced: (
      <DeleteButton
        t={t}
        onClick={() => {
          p.onUpdateFigure({ annotations: figure.annotations.filter((x) => x.id !== a.id) });
          p.onClearSelection();
        }}
      />
    ),
  };
}
