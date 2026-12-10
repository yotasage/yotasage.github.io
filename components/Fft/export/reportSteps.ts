// E2c-2 (docs/fft/notes-E2c-2.md; research notes-E2-research.md §4.2, §4.4): the report's files as steps for the
// Export dialog's waits, in the report's chunk (./ExportReport.tsx). The PDF is E2b's `reportPdfSteps` with its parts
// given a share each, as notes-E2b.md proposes: pdf-lib and the font to 5 %, the figure's PDF (its own share) to 60 %,
// the page's items to 80 %, the embed and the save the rest. The HTML is E2b's `reportHtmlSteps` after the PDF's
// layout (pdf-lib and the font only, to 10 %: BL339's print keeps the PDF's fit), the figure's SVG the rest.
import { reportPdfSteps, type ReportFigure, type ReportPdf } from '../../../lib/fft/export/reportPdf';
import { reportHtmlSteps } from '../../../lib/fft/export/reportHtml';
import { reportLayout, type ReportLayout } from '../../../lib/fft/export/reportLayout';
import { FIGURE_RATIO, PAPER, REPORT_MARGIN, type ReportPaper } from '../../../lib/fft/export/reportParts';
import type { ResultsModel } from '../../../lib/fft/export/reportModel';
import type { Words } from '../../../lib/fft/resultsWords';
import { loadPubFontSteps } from '../../../lib/plotter/fonts/load';
import { PdfFonts } from '../../../lib/plotter/scene/pdf';
import { awaitStep, type Steps } from '../../../lib/plotter/scene/steps';
import { reportProgress, scaledProgress, setProgressSink, type ProgressSink } from '../../../lib/plotter/worker/sliced';

/** The PDF's parts' shares (notes-E2b.md "For E2c-1 and E2c-2"). */
export const PDF_SHARE = { fonts: 0.05, figure: 0.6, page: 0.8 } as const;

/**
 * `reportPdfSteps` with one share over its parts. Its figure reports its own progress (0–1), nothing else does, so the
 * parts are told apart by what each step yields: before the figure's first report the import, the document and the
 * font (promises) and the layout (a step); the figure's file read back (a promise once the figure is done) starts the
 * page's items (steps, counted towards 80 % as they come: their number is not known); the next promise is the embed,
 * then the save.
 */
export function* reportPdfShared(model: ResultsModel, t: Words, fig: ReportFigure, paper: ReportPaper): Steps<ReportPdf> {
  const g = reportPdfSteps(model, t, fig, paper);
  let part: 'fonts' | 'figure' | 'page' | 'save' = 'fonts';
  // Read through a call: the sink changes `part` between the loop's reads, which TypeScript's narrowing does not see.
  const now = () => part;
  let figF = 0;
  let items = 0;
  let outer: ProgressSink | null = null;
  const share = (f: number) => outer?.(f);
  const sink = (f: number) => {
    if (part !== 'fonts' && part !== 'figure') return;
    part = 'figure';
    figF = Math.max(figF, f);
    share(PDF_SHARE.fonts + (PDF_SHARE.figure - PDF_SHARE.fonts) * figF);
  };
  for (;;) {
    outer = setProgressSink(sink);
    let s: IteratorResult<void | PromiseLike<unknown>, ReportPdf>;
    try {
      s = g.next();
    } finally {
      setProgressSink(outer);
    }
    if (s.done === true) {
      reportProgress(1);
      return s.value;
    }
    const p = now();
    if (p === 'fonts' && !s.value) share(PDF_SHARE.fonts);
    else if (s.value && p === 'figure' && figF >= 0.95) {
      part = 'page';
      share(PDF_SHARE.figure);
    } else if (s.value && p === 'page') {
      part = 'save';
      share(PDF_SHARE.page);
    } else if (!s.value && p === 'page') share(PDF_SHARE.figure + (PDF_SHARE.page - PDF_SHARE.figure) * (1 - Math.exp(-++items / 200)));
    yield s.value;
  }
}

/** The page's layout as the PDF lays it out: with the PDF's own fonts' measure (pdf-lib and the publication font). */
export function* reportLayoutSteps(model: ResultsModel, t: Words, paper: ReportPaper, pubFont: ReportFigure['setup']['pubFont']): Steps<ReportLayout> {
  const lib = yield* awaitStep(import('@cantoo/pdf-lib'));
  const doc = yield* awaitStep(lib.PDFDocument.create());
  const pub = yield* loadPubFontSteps(pubFont || 'stix');
  const fonts = new PdfFonts(doc, lib, pub);
  return reportLayout(model, t, paper, fonts.measure, pub.css);
}

/** The HTML's share of the layout (the rest is the figure's SVG). */
const HTML_LAYOUT_SHARE = 0.1;

/** The report as HTML with BL339's print keeping the PDF's fit (its cut rows and its figure's height). */
export function* reportHtmlShared(model: ResultsModel, t: Words, fig: ReportFigure, paper: ReportPaper): Steps<{ html: string; layout: ReportLayout }> {
  const layout = yield* scaledProgress(reportLayoutSteps(model, t, paper, fig.setup.pubFont), 0, HTML_LAYOUT_SHARE);
  const textW = (PAPER[paper] ?? PAPER.a4).w - 2 * REPORT_MARGIN;
  const print = { cut: layout.cut, figure: layout.figure.w > 0 ? layout.figure.h / textW : FIGURE_RATIO };
  const html = yield* scaledProgress(reportHtmlSteps(model, t, fig, paper, print), HTML_LAYOUT_SHARE, 1);
  return { html, layout };
}
