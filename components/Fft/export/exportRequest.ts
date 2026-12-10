// E1e (docs/fft/notes-E1e.md, finding P4): what opens the one Export dialog and at which format, on the page's first
// load (a few lines; the dialog itself is a chunk of its own, ../lazy.tsx). The toolbar's Export button
// (./ExportButton.tsx) owns the dialog and registers its opener here; the Results card's and the Compare dock's
// "Export…" links ask for it at their Data format (`openExportAt`); Ctrl+E and the palette open it at the format chosen
// last (`lastExport`, kept while the page is open). The Compare dock publishes its analysed rows while it is shown, so
// the dialog's Compare formats are there exactly when Compare has datasets.
import type { AnalysisResult } from '../../../lib/fft/types';
import type { FigureFormat } from '../../../lib/fft/plot/figureExport';

/** The one-page measurement report (E2c-2: lib/fft/export/reportPdf.ts and reportHtml.ts, a chunk of its own). */
export type ReportFormat = 'report-pdf' | 'report-html';
/** The Data group's formats: the report, the results' writers and the Compare table's (lib/fft/export/resultsText.ts). */
export type DataFormat = ReportFormat | 'results-csv' | 'results-json' | 'results-tex' | 'results-md' | 'compare-csv' | 'compare-tex';
export type ExportFormat = FigureFormat | DataFormat;

export const isDataFormat = (f: ExportFormat): f is DataFormat => f.startsWith('results-') || f.startsWith('compare-') || f.startsWith('report-');
export const isReportFormat = (f: ExportFormat): f is ReportFormat => f.startsWith('report-');

/** The format the dialog showed last; Ctrl+E and the palette open it there. */
export const lastExport: { format: ExportFormat } = { format: 'png' };

let opener: ((at?: ExportFormat) => void) | null = null;

/** The Export button's opener (one at a time); returns the unregister. */
export function setExportOpener(fn: (at?: ExportFormat) => void): () => void {
  opener = fn;
  return () => {
    if (opener === fn) opener = null;
  };
}

/** Opens the Export dialog at `at` (a card's link), or at the last format. */
export function openExportAt(at?: ExportFormat): void {
  opener?.(at);
}

// The Compare dock's analysed rows (null while the dock's Compare tab is not shown).
let compare: readonly AnalysisResult[] | null = null;
const listeners = new Set<() => void>();

export function publishCompare(rows: readonly AnalysisResult[] | null): void {
  if (rows === compare) return;
  compare = rows;
  for (const l of listeners) l();
}

export const compareResults = (): readonly AnalysisResult[] | null => compare;

export function subscribeCompare(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
