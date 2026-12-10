// E1d-1 (docs/fft/notes-E1d-1.md): the toolbar's Export button (the plotter's primary Export…, PlotStageToolbar), in
// place of U2b-2's Export ▾ menu. It, Ctrl+E (the key table's `file.export`, ./useFftKeys.ts) and the palette's Export
// (which runs that key's action) open the Export dialog (./ExportDialog.tsx through ../lazy.tsx: the dialog, the
// plotter's writers, pdf-lib, fflate, the fonts and the words load at the first opening, B-JS). The figure is the
// page's view (its limits and hidden series) with the figure's own legend, the pinned markers and cursors A and B
// (U3c) as they are when the dialog opens. The dialog goes into the shell (the studio tokens' root), not the button's
// host: on a phone that is More's panel, which hides when the button is pressed.
// E1e (P4): the Results card's and the Compare dock's "Export…" links open the same dialog at their Data format through
// ./exportRequest.ts; the button, Ctrl+E and the palette open it at the format chosen last.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../../../lib/ui/i18n';
import type { AnalysisResult, PlotTabId, PlotThemeId } from '../../../lib/fft/types';
import type { FftView, FigureWords } from '../../../lib/fft/plot/figureParts';
import { marksOn } from '../../../lib/fft/state/marks';
import { useStore } from '../fftStore';
import { gridOf } from '../usePlotCursors';
import { keyAttrs, useKeyActions, useMac } from '../useFftKeys';
import { ExportDialog } from '../lazy';
import { lastExport, setExportOpener, type ExportFormat } from './exportRequest';
import { IconDownload } from '../../Plotter/PlotterIcons';
import r from '../../../styles/FftPanels.module.css';
import x from '../../../styles/FftExport.module.css';

export interface ExportButtonProps {
  result: AnalysisResult;
  view: FftView;
  words: FigureWords;
  plotTheme: PlotThemeId;
  plotTab: PlotTabId;
}

export default function ExportButton({ result, view, words, plotTheme, plotTab }: ExportButtonProps) {
  const { t } = useI18n();
  const store = useStore();
  const mac = useMac();
  const keys = keyAttrs('file.export', mac);
  // The view the dialog draws, taken when it opens (the dialog is modal: the page does not change under it).
  const [shown, setShown] = useState<FftView | null>(null);
  const [at, setAt] = useState<ExportFormat>('png');
  const open = (format?: ExportFormat) => {
    if (shown) return;
    const c = marksOn(store.getState().history.present, gridOf(result)).cursors;
    const cursors = c.a !== undefined || c.b !== undefined ? { a: c.a, b: c.b } : undefined;
    setAt(format ?? lastExport.format);
    setShown({ ...view, pageLegend: false, cursors });
  };
  // The cards' links (the opener reads this render's view and result).
  useEffect(() => setExportOpener(open));
  // A turn later: the palette, which runs this key's action, gives the focus back to where it was as it closes; the
  // dialog takes it after that.
  useKeyActions({ 'file.export': () => void window.setTimeout(() => open(), 0) });
  const title = t('fft.toolbar.exportTip');
  const slug = result.datasetName.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 32) || 'fft';
  const host = typeof document === 'undefined' ? null : document.querySelector<HTMLElement>('[data-testid=fft-shell]') ?? document.body;
  return (
    <>
      <button
        type="button"
        className={`${r.menuBtn} ${x.primary}`}
        title={`${title} (${keys.hint})`}
        aria-keyshortcuts={keys.aria}
        aria-label={t('fft.toolbar.export')}
        aria-haspopup="dialog"
        data-testid="fft-export-open"
        onClick={() => open()}
      >
        <IconDownload size={13} />
        <span className={x.wideText}>{t('fft.toolbar.export')}…</span>
      </button>
      {shown && host && createPortal(<ExportDialog result={result} view={shown} words={words} plotTheme={plotTheme} base={`${slug}_${plotTab}`} initial={at} onClose={() => setShown(null)} />, host)}
    </>
  );
}
