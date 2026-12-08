// U2b-2 (P49): the figure's Export menu, split from ./PlotStage (U2a-3b: the plotter's exporters over the same figure,
// lib/fft/plot/figureExport.ts, loaded at the first save). The figure is the page's view (its limits and hidden series)
// with the figure's own legend.
import { useState } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import type { AnalysisResult, PlotTabId, PlotThemeId } from '../../lib/fft/types';
import type * as FigureExport from '../../lib/fft/plot/figureExport';
import type { FftView, FigureWords } from '../../lib/fft/plot/figureParts';
import ToolbarMenu from './ToolbarMenu';
import r from '../../styles/FftPanels.module.css';

/** The figure files (the plotter's exporters, pdf-lib and fflate) load at the first save (P2); TS2835 as in ./lazy.tsx. */
// @ts-expect-error TS2835: TypeScript wants an extension Turbopack does not resolve (CLAUDE.md).
const loadFigureExport = () => import('../../lib/fft/plot/figureExport') as Promise<typeof FigureExport>;

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

const FORMATS = [
  ['png', 'fft.plot.exportPng'],
  ['svg', 'fft.plot.exportSvg'],
  ['pdf', 'fft.plot.exportPdf'],
  ['tikz', 'fft.plot.exportTikz'],
  ['mpl', 'fft.plot.exportMpl'],
] as const;

export default function PlotExports({ result, view, words, plotTheme, plotTab }: { result: AnalysisResult; view: FftView; words: FigureWords; plotTheme: PlotThemeId; plotTab: PlotTabId }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState<string | null>(null);
  const save = async (fmt: (typeof FORMATS)[number][0]) => {
    setBusy(fmt);
    try {
      // U2a-3b: the figure the page shows, at the export size in the chosen look ('auto' as MPL Grid), every bin
      // reduced by the plotter's exporters; written in slices on the page.
      const { exportFigureFile } = await loadFigureExport();
      const slug = result.datasetName.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 32) || 'fft';
      const file = await exportFigureFile(result, { ...view, pageLegend: false }, words, plotTheme, fmt, `${slug}_${plotTab}`);
      triggerDownload(file.blob, file.filename);
    } finally {
      setBusy(null);
    }
  };
  return (
    <ToolbarMenu label={t('fft.toolbar.export')} title={t('fft.toolbar.exportTip')} testId="fft-export-menu" alignEnd closeOnPick>
      {FORMATS.map(([fmt, key]) => (
        <button key={fmt} type="button" className={r.menuItem} disabled={busy !== null} data-testid={`fft-export-${fmt}`} onClick={() => save(fmt)}>
          {t(key)}
        </button>
      ))}
    </ToolbarMenu>
  );
}
