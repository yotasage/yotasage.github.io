/**
 * Inspector › a shaded span (U2a; the left panel's `SpanInspector` and the right panel's span fields merged) and
 * several selected items (shared colour, "Mixed" until edited; delete them all).
 */

import ColorSwatchPicker from '../../UI/ColorSwatchPicker';
import PlSelect from '../PlSelect';
import SiNumberInput from '../SiNumberInput';
import { updateCursorById } from '../../../lib/plotter/cursors';
import { sharedValue } from '../../../lib/plotter/inspectorState';
import { formatEng, type CursorState, type ShadedSpanItem } from '../../../lib/plotter/types';
import type { SelectedCanvasItem } from '../../../lib/plotter/overlayRenderer';
import styles from '../../../styles/Plotter.module.css';
import ins from '../../../styles/PlotterInspector.module.css';
import { Field, Hint } from './Field';
import { DeleteButton } from './ItemParts';
import { LANES } from './TraceParts';
import { itemColours, spanHex, type InspectorProps } from './types';
import type { Parts } from './InspectorBody';
import { currentTrace } from '../../../lib/plotter/currentTrace';

type T = (key: string) => string;

export function spanParts(p: InspectorProps, sp: ShadedSpanItem, t: T): Parts {
  const { figure, cursors } = p;
  const up = (patch: Partial<ShadedSpanItem>) => p.onUpdateFigure({ spans: figure.spans.map((x) => (x.id === sp.id ? { ...x, ...patch } : x)) });
  const vertical = sp.orientation === 'v';
  const follow = Boolean(sp.followCursors && vertical);
  const yUnit = currentTrace(p.traces, p.selectedTraceId)?.config.unit ?? '';
  const unit = vertical ? p.xUnit : yUnit;
  const lo = Math.min(cursors.a, cursors.b);
  const hi = Math.max(cursors.a, cursors.b);
  return {
    appearance: (
      <>
        <Field label={t('plotter.inspector.label')}>
          <input type="text" className={styles.input} data-testid="span-label-input" placeholder={follow ? t('plotter.inspector.autoLabel') : ''} value={sp.label ?? ''} onChange={(e) => up({ label: e.target.value })} />
        </Field>
        <Field label={t('plotter.inspector.showLabel')}>
          <input type="checkbox" data-testid="span-show-label-toggle" checked={sp.showLabel !== false} onChange={(e) => up({ showLabel: e.target.checked })} />
        </Field>
        <Field label={t('plotter.inspector.color')} group>
          <ColorSwatchPicker ariaLabel={t('plotter.inspector.color')} testId="plotter-inspector-color" value={spanHex(sp)} onChange={(hex) => up({ color: hex })} />
        </Field>
        <Field label={t('plotter.inspector.opacity')} unit="%">
          <SiNumberInput value={Math.round((sp.opacity ?? 0.16) * 100)} min={4} max={80} step={2} testId="span-opacity-input" onCommit={(v) => v !== null && up({ opacity: Math.min(0.8, Math.max(0.04, v / 100)) })} />
        </Field>
      </>
    ),
    data: (
      <>
        {vertical && (
          <Field label={t('plotter.inspector.follow')}>
            <input type="checkbox" data-testid="span-follow-cursors-toggle" checked={follow} onChange={(e) => up({ followCursors: e.target.checked })} />
          </Field>
        )}
        {follow ? (
          <Hint>
            {cursors.enabled ? `A–B: ${formatEng(lo, p.xUnit)} → ${formatEng(hi, p.xUnit)} (Δ=${formatEng(hi - lo, p.xUnit)})` : t('plotter.inspector.followOff')}
          </Hint>
        ) : (
          <>
            <Field label={t('plotter.inspector.orientation')}>
              <PlSelect testId="span-orientation" ariaLabel={t('plotter.inspector.orientation')} value={sp.orientation} onChange={(v) => up({ orientation: v, followCursors: false })} options={[['v', t('plotter.inspector.orientV')], ['h', t('plotter.inspector.orientH')]] as const} />
            </Field>
            <Field label={t('plotter.inspector.from')}>
              <SiNumberInput value={sp.min} unit={unit} testId="span-min-input" onCommit={(v) => v !== null && up({ min: v })} />
            </Field>
            <Field label={t('plotter.inspector.to')}>
              <SiNumberInput value={sp.max} unit={unit} testId="span-max-input" onCommit={(v) => v !== null && up({ max: v })} />
            </Field>
          </>
        )}
        <Hint>{t('plotter.inspector.spanHint')}</Hint>
      </>
    ),
    axes: (
      <Field label={t('plotter.inspector.lane')}>
        <PlSelect testId="span-lane" ariaLabel={t('plotter.inspector.lane')} value={sp.subplot ?? 0} onChange={(v) => up({ subplot: v })} options={LANES.map((i) => [i, t('plotter.inspector.laneN').replace('{n}', String(i + 1))] as const)} />
      </Field>
    ),
    advanced: (
      <DeleteButton
        t={t}
        onClick={() => {
          p.onUpdateFigure({ spans: figure.spans.filter((x) => x.id !== sp.id) });
          p.onClearSelection();
        }}
      />
    ),
  };
}

export function multiParts(p: InspectorProps, items: SelectedCanvasItem[], t: T): Parts {
  const { figure } = p;
  const colour = sharedValue(itemColours(p, items).map((c) => c.toLowerCase()));
  const has = (kind: SelectedCanvasItem['kind'], id: string) => items.some((it) => it.kind === kind && it.id === id);
  const setColour = (hex: string) => {
    const curIds = items.filter((it) => it.kind === 'cursor').map((it) => it.id);
    if (curIds.length > 0) {
      let next: Partial<CursorState> = {};
      let state = p.cursors;
      for (const id of curIds) {
        const patch = updateCursorById(state, id, { color: hex });
        next = { ...next, ...patch };
        state = { ...state, ...patch };
      }
      p.onUpdateCursors(next);
    }
    if (items.some((it) => it.kind !== 'cursor')) {
      p.onUpdateFigure({
        markers: figure.markers.map((m) => (has('marker', m.id) ? { ...m, color: hex } : m)),
        annotations: figure.annotations.map((a) => (has('annotation', a.id) ? { ...a, color: hex } : a)),
        spans: figure.spans.map((s) => (has('span', s.id) ? { ...s, color: hex } : s)),
      });
    }
  };
  return {
    appearance: (
      <>
        <Field label={t('plotter.inspector.color')} group>
          <ColorSwatchPicker
            ariaLabel={t('plotter.inspector.color')}
            testId="plotter-inspector-color"
            value={colour ?? ''}
            mixed={colour === undefined ? t('plotter.inspector.mixed') : undefined}
            onChange={setColour}
          />
        </Field>
        <p className={ins.hint}>{t('plotter.inspector.multiHint')}</p>
      </>
    ),
    advanced: <DeleteButton t={t} label={t('plotter.inspector.deleteN').replace('{n}', String(items.length))} onClick={p.onDeleteSelected} />,
  };
}
