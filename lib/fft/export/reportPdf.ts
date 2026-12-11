// E2b (notes-E2-research.md §4.2): the one-page measurement report as a PDF. pdf-lib (`@cantoo/pdf-lib`, a lazy chunk
// already, as the figure's PDF) makes one A4 or Letter page; the page's text is reportLayout.ts's display list written
// by the plotter's `writeDisplayListPdfSteps` at one point per unit, in the publication font (STIX Two unless the
// figure setup names another) embedded with its ToUnicode map through the plotter's `PdfFonts` (Symbol for the signs
// it lacks, as every figure); the figure is the spectrum as the page shows it, without its caption (the conditions
// follow it), made by the figure export itself (lib/fft/plot/figureExport.ts) at the layout's rectangle and placed with
// `embedPdf` and `drawPage`, so it stays vector and is the figure export's own file. Nothing is spliced by hand: every
// string goes through the plotter's writer (hex strings, X4). In steps (runSliced on the page: no long task).

import type { AnalysisResult, PlotThemeId } from '../types';
import type { Words } from '../resultsWords';
import type { ExportSetup } from '../../plotter/exportPresets';
import { loadPubFontSteps } from '../../plotter/fonts/load';
import { PdfFonts, writeDisplayListPdfSteps } from '../../plotter/scene/pdf';
import { awaitStep, type Steps } from '../../plotter/scene/steps';
import type { FftView, FigureWords } from '../plot/figureParts';
import { exportFigureOf, exportLayout, figureFileSteps } from '../plot/figureExport';
import type { ResultsModel } from './reportModel';
import { reportLayout, type ReportLayout } from './reportLayout';
import { PAPER, reportFigureSetup, type ReportPaper } from './reportParts';

/** What the report's figure is drawn from: the result, the page's view (drawn as the Spectrum tab), the figure's words,
 *  the dialog's look and its figure setup (line width and publication font; the size is the report's). */
export interface ReportFigure {
  result: AnalysisResult;
  view: FftView;
  words: FigureWords;
  theme: PlotThemeId;
  setup: ExportSetup;
}

export interface ReportPdf {
  bytes: Uint8Array;
  layout: ReportLayout;
}

/** The report as a PDF, in steps; `t` holds the report's words (lib/ui/i18n/fftReport.ts) and the tool's name. */
export function* reportPdfSteps(model: ResultsModel, t: Words, fig: ReportFigure, paper: ReportPaper = 'a4'): Steps<ReportPdf> {
  const lib = yield* awaitStep(import('@cantoo/pdf-lib'));
  const doc = yield* awaitStep(lib.PDFDocument.create());
  const pub = yield* loadPubFontSteps(fig.setup.pubFont || 'stix');
  const fonts = new PdfFonts(doc, lib, pub);
  const layout = reportLayout(model, t, paper, fonts.measure, pub.css);
  const R = layout.figure;
  yield;
  // The figure at the layout's rectangle, through the figure export (its own PDF, fonts embedded in it).
  const setup = reportFigureSetup(fig.setup, R.w, R.h);
  const figure = exportFigureOf(fig.result, { ...fig.view, tab: 'spectrum' }, fig.words, fig.theme, exportLayout(setup));
  const file = yield* figureFileSteps(figure, 'pdf', 'figure', setup);
  const figBytes = new Uint8Array(yield* awaitStep(file.blob.arrayBuffer()));
  const { page } = yield* writeDisplayListPdfSteps(doc, layout.list, fonts, 1);
  const [embedded] = yield* awaitStep(doc.embedPdf(figBytes, [0]));
  const H = (PAPER[paper] ?? PAPER.a4).h;
  page.drawPage(embedded, { x: R.x, y: H - R.y - R.h, width: R.w, height: R.h });
  fonts.finish();
  // Document information: the title and the export's time (given by the caller, so the file is the same for the same
  // result and time), no producer's clock.
  const at = new Date(model.at);
  doc.setTitle(`${t('fft.report.title')}: ${model.dataset}`, { showInWindowTitleBar: true });
  doc.setCreator(t('fft.title'));
  doc.setProducer(t('fft.title'));
  doc.setLanguage(model.language === 'nb' ? 'nb-NO' : 'en');
  if (Number.isFinite(at.getTime())) {
    doc.setCreationDate(at);
    doc.setModificationDate(at);
  }
  const bytes = yield* awaitStep(doc.save({ objectsPerTick: 20 }));
  return { bytes, layout };
}
