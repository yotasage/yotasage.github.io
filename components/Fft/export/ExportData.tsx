// E1e (docs/fft/notes-E1e.md, finding P4): the Export dialog's Data group, in the dialog's chunk: the results as CSV,
// JSON, LaTeX and Markdown, and the Compare table's CSV and LaTeX, with the file names of E1e (`<data>_results.<ext>`,
// `fft_compare.<ext>`). E2c-1 (notes-E2-research.md §2): written by lib/fft/export/resultsText.ts over the results model
// (reportModel.ts), so every string is the page's shown one in the page's language, beside its raw value in CSV and
// JSON. The Compare formats need the Compare dock's analysed rows (./exportRequest.ts `publishCompare`): two or more,
// else they are shown disabled with the reason. In place of the figure's preview the dialog shows the file's name, its
// size and its first lines (`DataPreview`). E2c-2: the one-page report (PDF and HTML) comes first; its files and
// preview are ./ExportReport.tsx's, a chunk of its own, so `dataFile` has none for it.
import type { TFunc } from '../../../lib/ui/i18n';
import type { Locale } from '../../../lib/ui/translations';
import type { AnalysisResult } from '../../../lib/fft/types';
import type { Words } from '../../../lib/fft/resultsWords';
import type { CaptionView } from '../../../lib/fft/export/caption';
import { compareModel, resultsModel } from '../../../lib/fft/export/reportModel';
import { compareCsv, compareLatex, resultsCsv, resultsJson, resultsLatex, resultsMarkdown } from '../../../lib/fft/export/resultsText';
import type { DataFormat } from './exportRequest';
// The model's words the page loads only with a part of its own: the Compare dock's (`fft.compare.*`, also the files'
// dataset label) and the checks' sentences and looks (loaded after the first paint), so a file written before either
// part was shown carries words, never keys (area `report` found the 12-bit example's CSV with `fft.compare.dataset`).
import '../../../lib/ui/i18nRegister/fftCompare';
import '../../../lib/ui/i18nRegister/fftCheckText';
import styles from '../../../styles/Plotter.module.css';
import x from '../../../styles/FftExport.module.css';

/** The Data group's formats in the grid's order. */
export const DATA_FORMATS: readonly DataFormat[] = ['report-pdf', 'report-html', 'results-csv', 'results-json', 'results-tex', 'results-md', 'compare-csv', 'compare-tex'];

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

const RESULTS = {
  'results-csv': [resultsCsv, 'csv', 'text/csv;charset=utf-8'],
  'results-json': [resultsJson, 'json', 'application/json;charset=utf-8'],
  'results-tex': [resultsLatex, 'tex', 'text/x-tex;charset=utf-8'],
  'results-md': [resultsMarkdown, 'md', 'text/markdown;charset=utf-8'],
} as const;

/**
 * The file of a Data format: the results of `result` as `view` shows them (the caption's conditions), in the words of
 * `t` (the page's language `language`), written at `at`; the Compare formats of the dock's analysed rows `compare`
 * (two or more, else null), `result` being the analysed one. The two words the model leaves to its caller are the
 * files' own: the metric table's sub-line head and the Compare table's caption.
 */
export function dataFile(f: DataFormat, result: AnalysisResult, view: CaptionView, t: TFunc, compare: readonly AnalysisResult[] | null, at: Date = new Date(), language: Locale = 'en'): DataFile | null {
  const w = t as Words;
  if (f === 'report-pdf' || f === 'report-html') return null;
  if (f === 'compare-csv' || f === 'compare-tex') {
    if (!compare || compare.length < 2) return null;
    const c = compareModel(compare, w);
    c.title = t('fft.export.compareTitle', { n: compare.length, name: result.datasetName });
    return f === 'compare-csv'
      ? { text: compareCsv(c), filename: 'fft_compare.csv', mime: 'text/csv;charset=utf-8' }
      : { text: compareLatex(c), filename: 'fft_compare.tex', mime: 'text/x-tex;charset=utf-8' };
  }
  const slug = result.datasetName.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 32) || 'fft';
  const m = resultsModel(result, view, w, at, language);
  m.metrics.heads.sub = t('fft.export.subHead');
  const [write, ext, mime] = RESULTS[f];
  return { text: write(m), filename: `${slug}_results.${ext}`, mime };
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
