// E2b (notes-E2-research.md §4.1): the measurement report as one self-contained HTML file. A Content-Security-Policy
// meta allows nothing to be fetched or run (inline style, and images and fonts from data URLs only, which the
// figure's own SVG may use for its publication font); there is no script and no external URL but the tool's address
// as plain text. Text in the system fonts (nothing to fetch), numbers tabular. The figure is the spectrum as the page
// shows it, without its caption, as the figure export's own SVG (lib/fft/plot/figureExport.ts, already escaped by the
// plotter's writer) inlined. Every other string goes through the plotter's `xmlText` / `xmlAttr`. Every shown cell
// carries `data-k`, its canonical key (scripts/harness/fft/read-exports.mjs), so a reader finds each one. The print CSS
// sets the chosen paper; the HTML is never cut on screen (every row is in it). BL339 (E2c-2): given the PDF's fit
// (`ReportPrint`: the rows its layout left out and its figure's height), the print CSS keeps one page the same way: the
// rows after the PDF's cut are hidden in print only, the PDF's "n more rows in the CSV and JSON files" line is shown in
// print only (no `data-k`: a reader of the cells sees every row), and the figure is as tall as the PDF's.

import type { Words } from '../resultsWords';
import { xmlAttr, xmlText } from '../../plotter/escape';
import { awaitStep, type Steps } from '../../plotter/scene/steps';
import { exportFigureOf, exportLayout, figureFileSteps } from '../plot/figureExport';
import type { ResultsModel } from './reportModel';
import { headingRows, moreChecks, moreRows, reportFooter, type ReportCut } from './reportLayout';
import { FIGURE_RATIO, PAPER, REPORT_MARGIN, reportFigureSetup, type ReportPaper } from './reportParts';
import type { ReportFigure } from './reportPdf';

/** The policy: nothing fetched, nothing run; inline style, data-URL images and fonts (the figure's). */
export const REPORT_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'";

/** BL339: the PDF's fit, for the print CSS: the rows it left out and its figure's height over the text width. */
export interface ReportPrint {
  cut: ReportCut;
  figure: number;
}

/** The printed text width in mm: the paper less the 14 mm margins. */
const printWidthMm = (paper: ReportPaper) => ((PAPER[paper] ?? PAPER.a4).w * 25.4) / 72 - 28;

/** BL339: the printed figure's height in mm: the PDF's, less the footer's 10 mm (the PDF sets its footer in the bottom
 *  margin, the HTML's follows the tables), never under a quarter of the text width. */
const PRINT_FOOTER_MM = 10;
const printFigureMm = (paper: ReportPaper, ratio: number) => {
  const w = printWidthMm(paper);
  return Math.max(0.25 * w, Math.min(1, ratio) * w - PRINT_FOOTER_MM);
};

const STYLE = (paper: ReportPaper, print?: ReportPrint) => `
@page { size: ${PAPER[paper].css} portrait; margin: 14mm; }
:root { color-scheme: light; }
* { box-sizing: border-box; }
body { margin: 0; background: #fff; color: #1a1a1a; font: 10pt/1.35 system-ui, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
main { max-width: 190mm; margin: 0 auto; padding: 14mm 0; }
h1 { font-size: 15pt; margin: 0 0 4pt; }
h2 { font-size: 10.5pt; margin: 9pt 0 3pt; }
dl.meta { display: grid; grid-template-columns: max-content 1fr; gap: 1pt 10pt; margin: 0 0 8pt; }
dl.meta dt { color: #555; }
dl.meta dd { margin: 0; overflow-wrap: anywhere; }
figure { margin: 0 0 6pt; }
figure svg { display: block; width: 100%; height: auto; }
ul { margin: 0; padding: 0; list-style: none; }
ul.cond { columns: 2; column-gap: 16pt; }
ul.cond li { padding-left: 8pt; text-indent: -8pt; break-inside: avoid; }
table { border-collapse: collapse; font-size: 8.5pt; }
th { color: #555; font-weight: normal; text-align: left; border-bottom: 0.5pt solid #9a9a9a; }
th, td { padding: 0.5pt 10pt 0.5pt 0; vertical-align: top; }
td { font-variant-numeric: tabular-nums; }
td.sub, .look { color: #555; }
.checks li { display: grid; grid-template-columns: max-content 1fr; column-gap: 10pt; }
.checks b { grid-row: span 2; }
.look { display: block; padding-left: 10pt; font-size: 8.5pt; }
.tables { display: flex; flex-wrap: wrap; gap: 0 16pt; align-items: flex-start; }
footer { margin-top: 10pt; padding-top: 3pt; border-top: 0.5pt solid #9a9a9a; color: #555; font-size: 8.5pt; }
.more { display: none; }
@media print {
  main { max-width: none; padding: 0; }
  body { font-size: 9pt; line-height: 11.5pt; }
  h1 { line-height: 21pt; margin: 0; }
  h2 { line-height: 15pt; margin: 6pt 0 0; }
  dl.meta { gap: 0 10pt; margin: 0 0 4pt; }
  figure { margin: 0 0 2pt; }
  table, .look, footer, .more { font-size: 8pt; line-height: 10.5pt; }
  th, td { padding: 0 10pt 0 0; }
  section > p { margin: 0; }
  footer { margin-top: 6pt; break-inside: avoid; }
  figure svg { max-height: ${print ? `${printFigureMm(paper, print.figure).toFixed(1)}mm` : '95mm'}; }
  .cut { display: none; }
  .more { display: block; margin: 1pt 0 0; color: #555; }
}
`;

/** An element with its canonical key: `<tag data-k="key">text</tag>`, text and key escaped. */
const cell = (tag: string, key: string, text: string, cls = ''): string =>
  `<${tag}${cls ? ` class="${cls}"` : ''} data-k="${xmlAttr(key)}">${xmlText(text)}</${tag}>`;

/**
 * The report as HTML from the model and the figure's SVG text (the figure export's own file; '' for none). `t` holds
 * the report's words and the tool's name.
 */
export function reportHtml(m: ResultsModel, t: Words, figureSvg: string, paper: ReportPaper = 'a4', print?: ReportPrint): string {
  // BL339: from row `keep` on, a row is the PDF's cut (hidden in print), and the pointer line follows its table.
  const keep = (n: number, left: number) => n - Math.max(0, Math.min(n, left));
  const cutCls = (i: number, k: number) => (i >= k ? ' class="cut"' : '');
  const more = (text: string, left: number) => (left > 0 ? `<p class="more">${xmlText(text)}</p>` : '');
  const cut = print?.cut ?? { harmonics: 0, spurs: 0, checks: 0 };
  const L: string[] = [];
  const title = t('fft.report.title');
  L.push(
    '<!DOCTYPE html>',
    `<html lang="${m.language === 'nb' ? 'nb' : 'en'}">`,
    '<head>',
    '<meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${xmlAttr(REPORT_CSP)}">`,
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="referrer" content="no-referrer">',
    `<title>${xmlText(`${title}: ${m.dataset}`)}</title>`,
    `<style>${STYLE(paper, print)}</style>`,
    '</head>',
    '<body>',
    '<main>',
    '<header>',
    cell('h1', 'report/title', title),
    '<dl class="meta">',
  );
  const keys = ['dataset', 'signal', 'unit', 'report/at'];
  headingRows(m, t).forEach(([label, value], i) => L.push(`<dt>${xmlText(label)}</dt>`, cell('dd', keys[i], value)));
  L.push('</dl>', '</header>');
  if (figureSvg) L.push(`<figure role="img" aria-label="${xmlAttr(t('fft.report.figure', { name: m.dataset }))}">`, figureSvg.replace(/^<\?xml[^>]*\?>\s*/, ''), '</figure>');

  L.push('<section>', cell('h2', 'condition/title', m.conditions.title), '<ul class="cond">');
  m.conditions.lines.forEach((l, i) => L.push(cell('li', `condition/${i + 1}`, l)));
  L.push('</ul>', '</section>');

  const H = m.metrics.heads;
  L.push('<section>', cell('h2', 'metric/title', m.title), '<table>', '<thead><tr>');
  for (const h of [H.metric, H.value, H.unit, t('fft.report.details')]) L.push(`<th>${xmlText(h)}</th>`);
  L.push('</tr></thead>', '<tbody>');
  m.metrics.rows.forEach((r, i) => {
    const k = `metric/${i + 1}`;
    L.push(`<tr>${cell('td', `${k}/label`, r.label)}${cell('td', `${k}/value`, r.shown)}${cell('td', `${k}/unit`, r.unit)}${r.sub ? cell('td', `${k}/sub`, r.sub, 'sub') : '<td></td>'}</tr>`);
  });
  L.push('</tbody>', '</table>', '</section>');

  L.push('<section class="checks">', cell('h2', 'checks/title', m.checks.title));
  if (m.checks.rows.length === 0) L.push(cell('p', 'checks/none', m.checks.none));
  else {
    L.push('<ul>');
    const kc = keep(m.checks.rows.length, cut.checks);
    m.checks.rows.forEach((c, i) => {
      const k = `check/${i + 1}`;
      L.push(`<li${cutCls(i, kc)}>${cell('b', `${k}/level`, c.levelText)}<span>${cell('span', `${k}/text`, c.text)}${c.look ? cell('span', `${k}/look`, c.look, 'look') : ''}</span></li>`);
    });
    L.push('</ul>', more(moreChecks(t, cut.checks), cut.checks));
  }
  L.push('</section>');

  const h = m.harmonics;
  const two = h.two;
  const hh = h.heads;
  L.push('<div class="tables">', '<section>', cell('h2', 'harm/title', h.title));
  if (h.rows.length) {
    type Field = 'name' | 'order' | 'ideal' | 'folded' | 'zone' | 'level' | 'overlap';
    const fields: Field[] = ['name', ...(two ? (['order'] as const) : []), 'ideal', 'folded', 'zone', 'level', 'overlap'];
    const heads: Record<Field, string> = { name: hh.name, order: hh.order, ideal: hh.ideal, folded: hh.folded, zone: hh.zone, level: hh.level, overlap: hh.overlap };
    L.push('<table>', `<thead><tr>${fields.map((f) => `<th>${xmlText(heads[f])}</th>`).join('')}</tr></thead>`, '<tbody>');
    const kh = keep(h.rows.length, cut.harmonics);
    h.rows.forEach((r, i) => {
      const text = { name: r.name.text, order: r.orderText.text, ideal: r.ideal.text, folded: r.folded.text, zone: r.zone.text, level: r.level.text, overlap: r.overlap.text };
      L.push(`<tr${cutCls(i, kh)}>${fields.map((f) => cell('td', `harm/${i + 1}/${f}`, text[f])).join('')}</tr>`);
    });
    L.push('</tbody>', '</table>', more(moreRows(t, cut.harmonics), cut.harmonics));
  }
  L.push('</section>');
  const s = m.spurs;
  L.push('<section>', cell('h2', 'spur/title', s.title));
  if (s.rows.length === 0) L.push(cell('p', 'spur/none', s.none));
  else {
    const sh = s.heads;
    L.push('<table>', `<thead><tr>${[sh.label, sh.freq, sh.bin, sh.level].map((x) => `<th>${xmlText(x)}</th>`).join('')}</tr></thead>`, '<tbody>');
    const ks = keep(s.rows.length, cut.spurs);
    s.rows.forEach((r, i) => {
      const k = `spur/${i + 1}`;
      L.push(`<tr${cutCls(i, ks)}>${cell('td', `${k}/label`, r.label)}${cell('td', `${k}/freq`, r.freq.text)}${cell('td', `${k}/bin`, r.bin.text)}${cell('td', `${k}/level`, r.level.text)}</tr>`);
    });
    L.push('</tbody>', '</table>', more(moreRows(t, cut.spurs), cut.spurs));
  }
  L.push('</section>', '</div>');
  L.push(cell('footer', 'report/footer', reportFooter(t)), '</main>', '</body>', '</html>', '');
  return L.join('\n');
}

/** The figure's size in the HTML: the A4 text width (as the PDF's, uncut: the full height). */
const htmlFigurePt = (paper: ReportPaper) => {
  const w = (PAPER[paper] ?? PAPER.a4).w - 2 * REPORT_MARGIN;
  return { w, h: w * FIGURE_RATIO };
};

/** The report as HTML, in steps: the figure's SVG made by the figure export at the text width, then the page (`print`:
 *  the PDF's fit, BL339). */
export function* reportHtmlSteps(model: ResultsModel, t: Words, fig: ReportFigure, paper: ReportPaper = 'a4', print?: ReportPrint): Steps<string> {
  const { w, h } = htmlFigurePt(paper);
  const setup = reportFigureSetup(fig.setup, w, h);
  const figure = exportFigureOf(fig.result, { ...fig.view, tab: 'spectrum' }, fig.words, fig.theme, exportLayout(setup));
  const file = yield* figureFileSteps(figure, 'svg', 'report', setup);
  const svg = yield* awaitStep(file.blob.text());
  yield;
  return reportHtml(model, t, svg, paper, print);
}
