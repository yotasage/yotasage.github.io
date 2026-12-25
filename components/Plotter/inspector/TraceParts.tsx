/**
 * Inspector › Trace (U2a, design.md §5–6): Appearance (label, colour, width, line style, opacity, markers), Data /
 * Transform (formula, deskew, gain, offset, fill-between, slice to digital, bus radix), Axes (Y1/Y2, lane) and Advanced
 * (remove). Merges the left Inspector tab and the right Inspector panel of before (F22).
 */

import { useState } from 'react';
import { IconBinary as Binary, IconTrash as Trash2 } from '../PlotterIcons';
import ColorSwatchPicker from '../../UI/ColorSwatchPicker';
import PlSelect from '../PlSelect';
import SiNumberInput from '../SiNumberInput';
import type { LineStyle, MarkerShape } from '../../../lib/plotter/types';
import type { PageTrace } from '../../../lib/plotter/traceResolve';
import styles from '../../../styles/Plotter.module.css';
import { Field, Hint, Row } from './Field';
import type { InspectorProps } from './types';
import type { Parts } from './InspectorBody';
import '../../../lib/ui/i18nRegister/plotterAlign';
import { isFamily, runsMatch } from '../../../lib/plotter/sweepView';
import { SweepRuns } from './SweepParts';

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

/** BL759: the fill is left out: both traces are families, of different runs (scene/displaySweep.ts `fillPairs`). */
function fillLeftOut(p: InspectorProps, tr: PageTrace): boolean {
  const target = tr.config.fillBetweenTraceId;
  if (!target || !isFamily(tr.sweep)) return false;
  const peer = p.traces.find((o) => o.config.id === target && o.kind === 'analog');
  return !!peer && isFamily(peer.sweep) && !runsMatch(tr.sweep, peer.sweep);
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
      {analog && isFamily(tr.sweep) && <SweepRuns p={p} tr={tr} t={t as (key: string, params?: Record<string, string | number>) => string} />}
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
        <PlSelect testId="plotter-inspector-linestyle" ariaLabel={t('plotter.inspector.lineStyle')} value={c.lineStyle} onChange={(v) => up({ lineStyle: v })} options={LINE_STYLES.map((v) => [v, t(`plotter.inspector.ls.${v}`)] as const)} />
      </Field>
      <Field label={t('plotter.inspector.opacity')} unit="%">
        <SiNumberInput value={Math.round(c.opacity * 100)} min={10} max={100} step={5} testId="trace-opacity-input" onCommit={(v) => v !== null && up({ opacity: Math.min(1, Math.max(0.1, v / 100)) })} />
      </Field>
      <Field label={t('plotter.inspector.markers')}>
        <PlSelect testId="plotter-inspector-marker" ariaLabel={t('plotter.inspector.markers')} value={c.marker} onChange={(v) => up({ marker: v })} options={MARKER_SHAPES.map((v) => [v, t(`plotter.inspector.shape.${v}`)] as const)} />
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
          {p.align && !c.formulaOn && (
            <Row>
              <button type="button" className={styles.toolBtn} data-testid="plotter-inspector-align" disabled={!p.align.canAlign} onClick={() => p.align?.openFor(id)}>
                {t('plotter.align.alignTo')}
              </button>
              {p.align.isAligned(id) && (
                <button type="button" className={styles.toolBtn} data-testid="plotter-inspector-align-reset" onClick={() => p.align?.reset(id)}>
                  {t('plotter.align.reset')}
                </button>
              )}
            </Row>
          )}
          <Field label={t('plotter.inspector.gain')}>
            <SiNumberInput value={c.yGain ?? 1} step={0.1} testId="plotter-inspector-ygain" onCommit={(v) => up({ yGain: v ?? 1 })} />
          </Field>
          <Field label={t('plotter.inspector.offset')}>
            <SiNumberInput value={c.yOffset ?? 0} unit={c.unit} testId="plotter-inspector-yoffset" onCommit={(v) => up({ yOffset: v ?? 0 })} />
          </Field>
          <Field label={t('plotter.inspector.fillTo')}>
            <PlSelect
              testId="plotter-inspector-fill"
              ariaLabel={t('plotter.inspector.fillTo')}
              value={c.fillBetweenTraceId ?? ''}
              onChange={(v) => up({ fillBetweenTraceId: v || null })}
              options={[['', t('plotter.inspector.none')] as const, ...p.traces.filter((o) => o.config.id !== id && o.kind === 'analog').map((o) => [o.config.id, o.config.label] as const)]}
            />
          </Field>
          {fillLeftOut(p, tr) && (
            <div role="status" data-testid="plotter-inspector-fill-apart">
              <Hint>{t('plotter.inspector.fillApart')}</Hint>
            </div>
          )}
          <Row>
            <button type="button" className={styles.toolBtn} data-testid="plotter-inspector-slice" onClick={() => p.onSliceAnalogToDigital(id)}>
              <Binary size={13} /> {t('plotter.inspector.slice')}
            </button>
          </Row>
        </>
      )}
      {isBus && (
        <Field label={t('plotter.inspector.radix')}>
          <PlSelect testId="plotter-inspector-radix" ariaLabel={t('plotter.inspector.radix')} value={c.radix ?? 'hex'} onChange={(v) => up({ radix: v })} options={(['hex', 'dec', 'bin'] as const).map((v) => [v, t(`plotter.inspector.radix.${v}`)] as const)} />
        </Field>
      )}
    </>
  );

  const axes = (
    <>
      <Field label={t('plotter.inspector.yAxis')}>
        <PlSelect testId="plotter-inspector-yaxis" ariaLabel={t('plotter.inspector.yAxis')} value={c.yAxis} onChange={(v) => up({ yAxis: v })} options={[['left', t('plotter.inspector.yLeft')], ['right', t('plotter.inspector.yRight')]] as const} />
      </Field>
      <Field label={t('plotter.inspector.lane')}>
        <PlSelect testId="plotter-inspector-lane" ariaLabel={t('plotter.inspector.lane')} value={c.subplot} onChange={(v) => up({ subplot: v })} options={LANES.map((i) => [i, t('plotter.inspector.laneN').replace('{n}', String(i + 1))] as const)} />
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
