// E1e (docs/fft/notes-E1e.md, finding P4): the Export dialog's Data group, in the dialog's chunk. Today's writers of
// lib/fft/export/results.ts, unchanged (E2 rewrites their content): the results as CSV, JSON, LaTeX and Markdown, and
// the Compare table's CSV and LaTeX, with today's file names (`<data>_results.<ext>`, `fft_compare.<ext>`). The
// Compare formats need the Compare dock's analysed rows (./exportRequest.ts `publishCompare`): two or more, else they
// are shown disabled with the reason. In place of the figure's preview the dialog shows the file's name, its size and
// its first lines (`DataPreview`).
import type { TFunc } from '../../../lib/ui/i18n';
import type { AnalysisResult } from '../../../lib/fft/types';
import {
  exportBatchCompareCsv,
  exportBatchCompareLatex,
  exportResultsCsv,
  exportResultsJson,
  exportResultsLatex,
  exportResultsMarkdown,
} from '../../../lib/fft/export/results';
import type { DataFormat } from './exportRequest';
import styles from '../../../styles/Plotter.module.css';
import x from '../../../styles/FftExport.module.css';

/** The Data group's formats in the grid's order. */
export const DATA_FORMATS: readonly DataFormat[] = ['results-csv', 'results-json', 'results-tex', 'results-md', 'compare-csv', 'compare-tex'];

export interface DataFile {
  text: string;
  filename: string;
  mime: string;
}

/** Why the Compare formats are off, or null when Compare has two or more analysed datasets. */
export function compareOff(t: TFunc, rows: readonly AnalysisResult[] | null): string | null {
  if (!rows) return t('fft.export.compareClosed');
  return rows.length < 2 ? t('fft.export.compareFew') : null;
}

/** The file of a Data format, as the Results card's and the Compare dock's buttons saved it before E1e. */
export function dataFile(f: DataFormat, result: AnalysisResult, compare: readonly AnalysisResult[] | null): DataFile | null {
  const slug = result.datasetName.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 32) || 'fft';
  switch (f) {
    case 'results-csv':
      return { text: exportResultsCsv(result), filename: `${slug}_results.csv`, mime: 'text/csv;charset=utf-8' };
    case 'results-json':
      return { text: exportResultsJson(result), filename: `${slug}_results.json`, mime: 'application/json;charset=utf-8' };
    case 'results-tex':
      return { text: exportResultsLatex(result), filename: `${slug}_results.tex`, mime: 'text/x-tex;charset=utf-8' };
    case 'results-md':
      return { text: exportResultsMarkdown(result), filename: `${slug}_results.md`, mime: 'text/markdown;charset=utf-8' };
    case 'compare-csv':
      return compare && compare.length >= 2 ? { text: exportBatchCompareCsv([...compare]), filename: 'fft_compare.csv', mime: 'text/csv;charset=utf-8' } : null;
    case 'compare-tex':
      return compare && compare.length >= 2 ? { text: exportBatchCompareLatex([...compare]), filename: 'fft_compare.tex', mime: 'text/x-tex;charset=utf-8' } : null;
  }
}

/** The lines the preview shows. */
const PREVIEW_LINES = 24;

/** In the preview column for a Data format: the file's name and size and its first lines. */
export function DataPreview({ file, t }: { file: DataFile | null; t: TFunc }) {
  if (!file) return null;
  const lines = file.text.split(/\r?\n/);
  if (lines[lines.length - 1] === '') lines.pop();
  const bytes = new TextEncoder().encode(file.text).length;
  const head = lines.slice(0, PREVIEW_LINES).join('\n');
  return (
    <div className={x.data} data-testid="fft-export-data" data-file={file.filename} data-lines={lines.length} data-bytes={bytes}>
      <p className={x.dataFile} data-testid="fft-export-data-file">
        <span className={x.dataName}>{file.filename}</span>
        <span>{t('fft.export.dataSize', { lines: lines.length, kb: (bytes / 1024).toFixed(1) })}</span>
      </p>
      <pre className={x.dataText} tabIndex={0} aria-label={t('fft.export.dataPreview')} data-testid="fft-export-data-text">
        {head}
      </pre>
      {lines.length > PREVIEW_LINES && (
        <p className={styles.infoNote}>{t('fft.export.dataMore', { n: lines.length - PREVIEW_LINES })}</p>
      )}
    </div>
  );
}
