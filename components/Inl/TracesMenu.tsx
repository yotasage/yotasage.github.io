/**
 * V4b-2 (D36): **Traces ▾** in the stage's strip (W1: in the toolbar row, disabled with its reason while no chart shows) (`inl-chart-traces`, an icon with its name as the label, so the
 * one-row strip keeps its room at 1280 px), the keyboard's way to the legend: a check box
 * (`inl-trace-<id>`) and a colour button (`inl-trace-colour-<id>`, `ColorSwatchPicker`) per trace of the chart shown
 * (as it last drew them, plotLooks.ts), its own colour again (`inl-trace-own-<id>`) where one was picked, the kind's
 * looks back to their defaults (`inl-traces-reset`) and the legend back in its corner (`inl-traces-legend-auto`); P5b
 * (D52): "Properties…" (`inl-trace-props-<id>`) closes the menu and opens the trace in the Inspector's section Trace; the
 * rows are in the part `look` (TracesRows.tsx). One
 * state with the legend and Show ▾: every change goes through plotLooks.ts and is one undo entry.
 */
import { useI18n } from '../../lib/ui/i18n';
import { kindOfKey } from '../../lib/inl/plot/view';
import type { ChartTrace } from '../../lib/inl/plot/frame';
import ToolbarMenu from '../Plotter/ToolbarMenu';
import { IconLayers } from './InlIcons';
import OffMenu from './OffMenu';
import { PartLoading, usePart } from './lazyPart';
import { LOOK } from './lookPart';
import { getLooks, useKindLook, useShownTraces } from './plotLooks';
import { useViewStrip } from './plotViews';
import rs from '../../styles/InlResults.module.css';

export default function TracesMenu() {
  const { t } = useI18n();
  const { key } = useViewStrip();
  const shown = useShownTraces(key);
  const kind = shown?.kind ?? (key ? kindOfKey(key) : '');
  useKindLook(kind);
  // W1 (D57): always in its place in the toolbar row, disabled with the reason while no chart with traces shows.
  if (!key || !shown) {
    const why = t('inl.view.noTraces');
    return (
      <span className={rs.stripItem} data-testid="inl-chart-traces-wrap" data-kind="" data-count={0} title={why}>
        <OffMenu label={t('inl.looks.tracesTitle')} why={why} icon={<IconLayers />} testId="inl-chart-traces" kind="dialog" />
      </span>
    );
  }
  const look = getLooks()[kind];
  return (
    <span className={rs.stripItem} data-testid="inl-chart-traces-wrap" data-kind={kind} data-count={shown.traces.length}>
      <ToolbarMenu label={t('inl.looks.tracesTitle')} icon={<IconLayers />} testId="inl-chart-traces" kind="dialog" active={!!look}>
        <Rows chartKey={key} kind={kind} traces={shown.traces} />
      </ToolbarMenu>
    </span>
  );
}

/** P5b (B-JS): the rows in the part `look` (TracesRows.tsx), its wait in their place. */
function Rows(props: { chartKey: string; kind: string; traces: readonly ChartTrace[] }) {
  const p = usePart(LOOK);
  return p.mod ? <p.mod.TracesRows {...props} /> : <PartLoading name="look" failed={p.failed} />;
}
