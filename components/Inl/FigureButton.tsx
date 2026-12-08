/**
 * L9a: the export entry on each chart tab: the chart shown, as PNG, SVG or PDF in the publication look (the work is
 * exportRun.ts `saveFigure`, loaded on first use; the PDF's wait shows in the page's wait list).
 */
import { useState } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import ToolbarMenu, { MenuItem } from '../Plotter/ToolbarMenu';
import { IconDownload } from '../Plotter/PlotterIcons';
import { exportRun } from './ExportMenu';
import type { FigureSlot } from './figureRegistry';
import rs from '../../styles/InlResults.module.css';

export default function FigureButton({ slot }: { slot: FigureSlot }) {
  const { t } = useI18n();
  const [state, setState] = useState<{ kind: 'done' | 'error'; text: string } | null>(null);
  const save = (fmt: 'png' | 'svg' | 'pdf') => {
    setState(null);
    void exportRun()
      .then((m) => m.saveFigure(slot, fmt))
      .then((name) => setState({ kind: 'done', text: t('inl.exp.saved', { name }) }))
      .catch((e: unknown) => setState({ kind: 'error', text: t('inl.exp.failed', { why: e instanceof Error ? e.message : String(e) }) }));
  };
  return (
    <span className={rs.chartField} data-testid="inl-chart-export-wrap" data-state={state?.kind ?? ''} title={state?.text ?? t('inl.exp.figureTitle')}>
      <ToolbarMenu label={t('inl.exp.figure')} icon={<IconDownload />} testId="inl-chart-export">
        {(['png', 'svg', 'pdf'] as const).map((fmt) => (
          <MenuItem key={fmt} onSelect={() => save(fmt)} testId={`inl-chart-export-${fmt}`}>{fmt.toUpperCase()}</MenuItem>
        ))}
      </ToolbarMenu>
    </span>
  );
}
