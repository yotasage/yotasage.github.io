/**
 * L9a, W1 (D57), E6 (D84, D93): the chart's export button at the end of the view tools (InlTool.tsx), its slot from
 * the tab shown (`overview` for the Sweep, `chart`, `adc`). A press opens the Export tab with the chart shown: it asks
 * (`askShown`) and opens the tab; the tab (export/ExportView.tsx, `takeShownAsk`) adds a figure of that kind and source
 * with the chart's zoom, trace looks, legend place, notes and code, or selects the like figure already in its list
 * and offers "Replace with the Analyser's view". While the slot holds no figure (the ADC box before a result) the
 * button stays in its place, disabled, with the reason as its tooltip (`inl.view.noFigure`). figureRegistry.ts tells
 * which slot holds a chart (and the ADC chart's kind).
 */
import { useSyncExternalStore } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import { IconDownload } from './InlIcons';
import { figureOf, onFigures, type FigureSlot } from './figureRegistry';
import tb from '../../styles/PlotterToolbar.module.css';
import rs from '../../styles/InlResults.module.css';

let asked = false;

/** The Analyser's chart was asked for: the Export tab adds or selects it once it is there. */
export const askShown = (): void => {
  asked = true;
};

/** Whether a chart button asked for the chart shown (and forgets the ask). */
export function takeShownAsk(): boolean {
  const a = asked;
  asked = false;
  return a;
}

/** K13c (BL454): the button shown (one, in the toolbar), so the chart menu's "Export the figure…" does what it does. */
let shownBtn: { slot: FigureSlot; onOpen(): void } | null = null;

/** Whether the chart shown has a figure to export (the toolbar's export button is enabled). */
export const canExportShown = (): boolean => !!shownBtn && !!figureOf(shownBtn.slot);

/** The toolbar export button's press: the Export tab opens with the chart shown. */
export function exportShown(): void {
  if (!shownBtn || !figureOf(shownBtn.slot)) return;
  askShown();
  shownBtn.onOpen();
}

/** `testId` names the button (`inl-chart-export`; the Sweep's `inl-sweep-export`, the ADC box's `inl-adc-export`). */
export default function FigureButton({ slot, testId = 'inl-chart-export', onOpen }: { slot: FigureSlot; testId?: string; onOpen(): void }) {
  const { t } = useI18n();
  const has = useSyncExternalStore(onFigures, () => !!figureOf(slot), () => false);
  const tip = has ? t('inl.exp.figureTitle') : t('inl.view.noFigure');
  shownBtn = { slot, onOpen };
  return (
    <span className={rs.chartField} data-testid={`${testId}-wrap`} title={tip}>
      <button
        type="button"
        className={tb.btn}
        disabled={!has}
        aria-label={t('inl.exp.figure')}
        onClick={() => {
          askShown();
          onOpen();
        }}
        data-testid={testId}
      >
        <IconDownload />
      </button>
    </span>
  );
}
