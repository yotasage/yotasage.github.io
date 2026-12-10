/**
 * W5b (D60): the toolbar's **Traces** button (`inl-chart-traces` in `inl-chart-traces-wrap`, `data-kind`, `data-count`),
 * in the chart's group after the view tools (W1: the toolbar row, a phone's second line): it opens the left panel's
 * Traces tab, the traces' one home as in the plotter (LeftPanel.tsx' `openTracesTab`: the panel shown, a phone's Data
 * sheet at Traces, the tab focused). Disabled with the reason as its tooltip while no chart with traces shows. Until W5b
 * it was Traces ▾, a menu of the rows that are now the tab's (TracesRows.tsx, the part `traces`).
 */
import { useI18n } from '../../lib/ui/i18n';
import { IconLayers } from './InlIcons';
import { openTracesTab } from './LeftPanel';
import { useShownTraces } from './plotLooks';
import { useViewStrip } from './plotViews';
import rs from '../../styles/InlResults.module.css';
import tb from '../../styles/PlotterToolbar.module.css';

export default function TracesButton() {
  const { t } = useI18n();
  const { key } = useViewStrip();
  const shown = useShownTraces(key);
  const off = !key || !shown;
  const label = t('inl.looks.tracesTitle');
  return (
    <span className={rs.stripItem} data-testid="inl-chart-traces-wrap" data-kind={shown?.kind ?? ''} data-count={shown?.traces.length ?? 0} title={off ? t('inl.view.noTraces') : undefined}>
      <button type="button" className={tb.btn} disabled={off} aria-label={label} title={off ? t('inl.view.noTraces') : label} onClick={openTracesTab} data-testid="inl-chart-traces">
        <IconLayers />
      </button>
    </span>
  );
}
