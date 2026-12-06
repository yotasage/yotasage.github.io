/**
 * Inspector › Trace (U2a, design.md §5–6): Appearance (label, colour, width, line style, opacity, markers), Data /
 * Transform (formula, deskew, gain, offset, fill-between, slice to digital, bus radix), Axes (Y1/Y2, lane) and Advanced
 * (remove). Merges the left Inspector tab and the right Inspector panel of before (F22).
 */

import { useState } from 'react';
import { Binary, Trash2 } from '../StudioIcons';
import ColorSwatchPicker from '../ColorSwatchPicker';
import SiNumberInput from '../SiNumberInput';
import type { LineStyle, MarkerShape } from '../../../lib/plotter/types';
import type { PageTrace } from '../../../lib/plotter/traceResolve';
import styles from '../../../styles/Plotter.module.css';
import { Field, Row } from './Field';
import type { InspectorProps } from './types';
import type { Parts } from './InspectorBody';

type T = (key: string) => string;

export const LINE_STYLES: LineStyle[] = ['solid', 'dashed', 'dotted', 'dashdot'];
export const MARKER_SHAPES: MarkerShape[] = ['none', 'circle', 'square', 'triangle', 'diamond', 'cross'];
export const LANES = [0, 1, 2, 3];

function FormulaField({ trace, onApply, t }: { trace: PageTrace; onApply: (expr: string) => void; t: T }) {
  const [draft, setDraft] = useState<string | null>(null);
  const value = draft ?? trace.config.expression ?? '';
  const apply = () => {
    const v = value.trim();
    if (v) onApply(v);
    setDraft(null);
  };
  return (
    <Field label={t('plotter.inspector.formula')} group>
      <input
        type="text"
        className={`${styles.input} ${styles.inputMono}`}
        aria-label={t('plotter.inspector.formula')}
        data-testid="plotter-inspector-formula"
        value={value}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') apply();
        }}
      />
      <button type="button" className={styles.toolBtn} onClick={apply}>
        {t('plotter.inspector.apply')}
      </button>
    </Field>
  );
}

export function traceParts(p: InspectorProps, tr: PageTrace, t: T): Parts {
  const c = tr.config;
  const id = c.id;
  const up = (patch: Parameters<InspectorProps['onUpdateTrace']>[1]) => p.onUpdateTrace(id, patch);
  const ds = p.datasets.find((d) => d.id === c.datasetId);
  const ch = ds?.channels.find((x) => x.id === c.channelId);
  const isBus = ch?.kind === 'digital' && (ch.digital?.width ?? 1) > 1;
  const analog = tr.kind === 'analog';

  const appearance = (
    <>
      <Field label={t('plotter.inspector.label')}>
        <input type="text" className={styles.input} data-testid="plotter-inspector-label" value={c.label} onChange={(e) => up({ label: e.target.value })} />
      </Field>
      <Field label={t('plotter.inspector.color')} group>
        <ColorSwatchPicker ariaLabel={t('plotter.inspector.color')} testId="plotter-inspector-color" value={c.color} onChange={(hex) => up({ color: hex })} />
      </Field>
      <Field label={t('plotter.inspector.width')} unit="px">
        <SiNumberInput value={c.lineWidth} min={0.5} max={8} step={0.25} testId="plotter-inspector-linewidth" onCommit={(v) => v !== null && up({ lineWidth: v })} />
      </Field>
      <Field label={t('plotter.inspector.lineStyle')}>
        <select className={styles.select} data-testid="plotter-inspector-linestyle" value={c.lineStyle} onChange={(e) => up({ lineStyle: e.target.value as LineStyle })}>
          {LINE_STYLES.map((v) => <option key={v} value={v}>{t(`plotter.inspector.ls.${v}`)}</option>)}
        </select>
      </Field>
      <Field label={t('plotter.inspector.opacity')} unit="%">
        <SiNumberInput value={Math.round(c.opacity * 100)} min={10} max={100} step={5} testId="trace-opacity-input" onCommit={(v) => v !== null && up({ opacity: Math.min(1, Math.max(0.1, v / 100)) })} />
      </Field>
      <Field label={t('plotter.inspector.markers')}>
        <select className={styles.select} data-testid="plotter-inspector-marker" value={c.marker} onChange={(e) => up({ marker: e.target.value as MarkerShape })}>
          {MARKER_SHAPES.map((v) => <option key={v} value={v}>{t(`plotter.inspector.shape.${v}`)}</option>)}
        </select>
      </Field>
      <Field label={t('plotter.inspector.markerSize')} unit="px">
        <SiNumberInput value={c.markerSize} min={2} max={10} step={0.5} testId="trace-marker-size-input" onCommit={(v) => v !== null && up({ markerSize: v })} />
      </Field>
    </>
  );

  const data = (
    <>
      {c.expression !== undefined && <FormulaField trace={tr} t={t} onApply={(v) => p.onReevaluateDerivedTrace(id, v)} />}
      {analog && (
        <>
          <Field label={t('plotter.inspector.deskew')}>
            <SiNumberInput value={c.xOffset ?? 0} unit={p.xUnit} testId="plotter-inspector-xoffset" onCommit={(v) => up({ xOffset: v ?? 0 })} />
          </Field>
          <Field label={t('plotter.inspector.gain')}>
            <SiNumberInput value={c.yGain ?? 1} step={0.1} testId="plotter-inspector-ygain" onCommit={(v) => up({ yGain: v ?? 1 })} />
          </Field>
          <Field label={t('plotter.inspector.offset')}>
            <SiNumberInput value={c.yOffset ?? 0} unit={c.unit} testId="plotter-inspector-yoffset" onCommit={(v) => up({ yOffset: v ?? 0 })} />
          </Field>
          <Field label={t('plotter.inspector.fillTo')}>
            <select className={styles.select} data-testid="plotter-inspector-fill" value={c.fillBetweenTraceId ?? ''} onChange={(e) => up({ fillBetweenTraceId: e.target.value || null })}>
              <option value="">{t('plotter.inspector.none')}</option>
              {p.traces
                .filter((o) => o.config.id !== id && o.kind === 'analog')
                .map((o) => <option key={o.config.id} value={o.config.id}>{o.config.label}</option>)}
            </select>
          </Field>
          <Row>
            <button type="button" className={styles.toolBtn} data-testid="plotter-inspector-slice" onClick={() => p.onSliceAnalogToDigital(id)}>
              <Binary size={13} /> {t('plotter.inspector.slice')}
            </button>
          </Row>
        </>
      )}
      {isBus && (
        <Field label={t('plotter.inspector.radix')}>
          <select className={styles.select} value={c.radix ?? 'hex'} onChange={(e) => up({ radix: e.target.value as 'hex' | 'dec' | 'bin' })}>
            {(['hex', 'dec', 'bin'] as const).map((v) => <option key={v} value={v}>{t(`plotter.inspector.radix.${v}`)}</option>)}
          </select>
        </Field>
      )}
    </>
  );

  const axes = (
    <>
      <Field label={t('plotter.inspector.yAxis')}>
        <select className={styles.select} data-testid="plotter-inspector-yaxis" value={c.yAxis} onChange={(e) => up({ yAxis: e.target.value as 'left' | 'right' })}>
          <option value="left">{t('plotter.inspector.yLeft')}</option>
          <option value="right">{t('plotter.inspector.yRight')}</option>
        </select>
      </Field>
      <Field label={t('plotter.inspector.lane')}>
        <select className={styles.select} data-testid="plotter-inspector-lane" value={c.subplot} onChange={(e) => up({ subplot: Number(e.target.value) })}>
          {LANES.map((i) => <option key={i} value={i}>{t('plotter.inspector.laneN').replace('{n}', String(i + 1))}</option>)}
        </select>
      </Field>
    </>
  );

  const advanced = (
    <Row>
      <button type="button" className={`${styles.toolBtn} ${styles.toolBtnDanger}`} data-testid="plotter-inspector-remove-trace" onClick={() => p.onRemoveTrace(id)}>
        <Trash2 size={13} /> {t('plotter.inspector.removeTrace')}
      </button>
    </Row>
  );

  const hasData = c.expression !== undefined || analog || isBus;
  return { appearance, data: hasData ? data : undefined, axes, advanced };
}
