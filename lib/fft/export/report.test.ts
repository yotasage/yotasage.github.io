// E2b (notes-E2-research.md §4): the one-page measurement report. The layout keeps everything on one page with no text
// under 8 pt, shrinks the figure first and then cuts the tables with the pointer line; the PDF is one A4 (or Letter)
// page with the figure embedded and STIX Two in it; the HTML has the CSP meta, no script, and a hostile name escaped
// wherever it is written. The harness (scripts/harness/fft/check-report.mjs) reads every string back from both.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PDFDict, PDFDocument, PDFName } from '@cantoo/pdf-lib';

import { setFontFileLoader } from '../../plotter/fonts/load';
import { defaultSetup } from '../../plotter/exportPresets';
import { xmlText } from '../../plotter/escape';
import type { DisplayItem, DLText } from '../../plotter/scene/list';
import { runSliced } from '../plot/figureExport';
import type { FftView } from '../plot/figureParts';
import type { AnalysisResult } from '../types';
import { resultsModel } from './reportModel';
import { moreRows, reportLayout, type Measure } from './reportLayout';
import { REPORT_CSP, reportHtml, reportHtmlSteps } from './reportHtml';
import { reportPdfSteps, type ReportFigure } from './reportPdf';
import { FIGURE_RATIO, FIGURE_RATIO_MIN, PAPER, REPORT_MARGIN, reportTime, scriptRuns } from './reportParts';
import { analyseTones, pageWords } from './reportTestWords';

const root = process.cwd();
setFontFileLoader(async (f) => new Uint8Array(readFileSync(join(root, 'node_modules', ...f.pkg.split('/'), 'files', f.file))));

const AT = new Date('2026-12-10T12:00:00.000Z');
const VIEW: FftView = { tab: 'spectrum', yUnit: 'dBFS', scale: 'tone', xScale: 'linear', xLim: null, yLim: null, markers: true, idealFloor: true, noiseFloor: true, windowView: 'shape', windowCompare: null, windowed: false, windowAtF0: false };
/** A plain measure: 0.5 em a character (the layout's rules do not depend on the font). */
const MEASURE: Measure = (text, css) => [...text].length * 0.5 * Number(/(\d+(?:\.\d+)?)px/.exec(css)?.[1] ?? 10);
const HOSTILE = '</script><script>alert(1)</script> "><img src=x onerror=alert(1)> & f₁ 10⁻³';

const texts = (items: DisplayItem[]): DLText[] => items.filter((it): it is DLText => it.k === 'text');
const model = (r: AnalysisResult, lang: 'en' | 'nb' = 'en') => resultsModel(r, VIEW, pageWords(lang, new Set()), AT, lang);

describe('report layout (E2b)', () => {
  const one = analyseTones('tone.csv');
  const two = analyseTones('two.csv', { twoToneMode: true }, [1, 1]);

  it('keeps every text on one page, inside the margins and at 8 pt or more', () => {
    for (const r of [one, two])
      for (const paper of ['a4', 'letter'] as const) {
        const t = pageWords('en', new Set());
        const L = reportLayout(model(r), t, paper, MEASURE, 'serif');
        const P = PAPER[paper];
        assert.equal(L.list.width, P.w);
        assert.equal(L.list.height, P.h);
        for (const it of texts(L.list.items)) {
          assert.ok(it.font.size >= 8, `${it.text} at ${it.font.size} pt`);
          assert.ok(it.x >= REPORT_MARGIN - 0.01 && it.x < P.w - REPORT_MARGIN, `${it.text} at x ${it.x}`);
          assert.ok(it.y >= REPORT_MARGIN - 3 && it.y + it.font.size <= P.h - 10, `${it.text} at y ${it.y}`);
          // Nothing is laid out over the figure's rectangle.
          const F = L.figure;
          assert.ok(it.y + it.font.size <= F.y || it.y >= F.y + F.h, `${it.text} over the figure`);
        }
        // Every block above the footer's rule.
        const body = texts(L.list.items).filter((it) => it.y < P.h - REPORT_MARGIN);
        assert.ok(Math.max(...body.map((it) => it.y + it.font.size)) <= P.h - REPORT_MARGIN + 0.5);
      }
  });

  it('fits a tone whole and cuts the two-tone products with the pointer line after shrinking the figure', () => {
    const t = pageWords('en', new Set());
    const a = reportLayout(model(one), t, 'a4', MEASURE, 'serif');
    assert.deepEqual(a.cut, { harmonics: 0, spurs: 0, checks: 0 });
    const tw = PAPER.a4.w - 2 * REPORT_MARGIN;
    assert.ok(a.figure.h >= tw * FIGURE_RATIO_MIN - 1e-9 && a.figure.h <= tw * FIGURE_RATIO + 1e-9);
    const m = model(two);
    assert.ok(m.harmonics.two && m.harmonics.rows.length > 50, `${m.harmonics.rows.length} products`);
    const b = reportLayout(m, t, 'a4', MEASURE, 'serif');
    assert.ok(b.cut.harmonics > 0, 'the products are cut');
    assert.ok(Math.abs(b.figure.h - tw * FIGURE_RATIO_MIN) < 1e-9, 'the figure shrank to its least first');
    const pointer = moreRows(t, b.cut.harmonics);
    assert.ok(texts(b.list.items).some((it) => it.text === pointer), pointer);
    // The rows shown are the first ones, in order.
    const shown = m.harmonics.rows.length - b.cut.harmonics;
    const names = texts(b.list.items).map((it) => it.text);
    assert.ok(names.includes(m.harmonics.rows[shown - 1].level.text));
    assert.equal(moreRows(t, 1), t('fft.report.moreRowsOne'));
  });

  it('splits sub- and superscripts into runs of their plain characters, and prints the time with its offset', () => {
    assert.deepEqual(scriptRuns('f₁ 10⁻³'), [{ text: 'f', script: 'normal' }, { text: '1', script: 'sub' }, { text: ' 10', script: 'normal' }, { text: '-3', script: 'sup' }]);
    assert.match(reportTime(AT.toISOString()), /^2026-12-1[01] \d\d:\d\d UTC[+−]\d\d:\d\d$/);
  });
});

describe('report HTML (E2b)', () => {
  const r = { ...analyseTones('tone.csv'), datasetName: HOSTILE, signalLabel: HOSTILE };

  it('has the CSP meta and no script, and escapes a hostile name everywhere', () => {
    for (const lang of ['en', 'nb'] as const) {
      const t = pageWords(lang, new Set());
      const html = reportHtml(model(r, lang), t, '<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'a4');
      assert.ok(html.startsWith('<!DOCTYPE html>'));
      assert.ok(html.includes(`<meta http-equiv="Content-Security-Policy" content="${REPORT_CSP.replace(/'/g, '&apos;')}">`));
      assert.doesNotMatch(html, /<script/i);
      assert.doesNotMatch(html, /<img/i);
      assert.ok(html.includes(`data-k="dataset">${xmlText(HOSTILE)}</dd>`));
      assert.ok(html.includes(`<title>${xmlText(`${t('fft.report.title')}: ${HOSTILE}`)}</title>`));
      assert.match(html, /@page \{ size: A4 portrait/);
      assert.equal((html.match(/<svg\b/g) ?? []).length, 1);
    }
    assert.match(reportHtml(model(r), pageWords('en', new Set()), '', 'letter'), /@page \{ size: letter portrait/);
  });

  it('BL339: given the PDF\'s fit, hides the rows it cut in print only, with its pointer line, and prints the figure as tall as the PDF\'s less the footer', () => {
    const t = pageWords('en', new Set());
    const two = analyseTones('two.csv', { twoToneMode: true }, [1, 1]);
    const m = model(two);
    const L = reportLayout(m, t, 'a4', MEASURE, 'serif');
    assert.ok(L.cut.harmonics > 0);
    const tw = PAPER.a4.w - 2 * REPORT_MARGIN;
    const html = reportHtml(m, t, '', 'a4', { cut: L.cut, figure: L.figure.h / tw });
    const plain = reportHtml(m, t, '', 'a4');
    // Every row keeps its cell (a reader of the cells sees all of them); the cut ones carry the print-only class.
    const cells = (h: string) => (h.match(/data-k="harm\/\d+\/level"/g) ?? []).length;
    assert.equal(cells(html), m.harmonics.rows.length);
    assert.equal(cells(plain), m.harmonics.rows.length);
    assert.equal((html.match(/<tr class="cut">/g) ?? []).length, L.cut.harmonics + L.cut.spurs);
    assert.doesNotMatch(plain, /class="cut"|class="more"/);
    // The pointer line: the PDF's words, shown in print only, with no key.
    assert.ok(html.includes(`<p class="more">${xmlText(moreRows(t, L.cut.harmonics))}</p>`));
    assert.match(html, /\.more \{ display: none; \}/);
    assert.match(html, /@media print \{[^]*\.cut \{ display: none; \}[^]*\.more \{ display: block;/);
    // The figure: the PDF's height over the text width, on the 182 mm of A4's print, less 10 mm.
    const mm = Number(/figure svg \{ max-height: ([\d.]+)mm; \}\n {2}\.cut/.exec(html)?.[1]);
    assert.ok(Math.abs(mm - Math.max(0.25 * 182, (L.figure.h / tw) * ((PAPER.a4.w * 25.4) / 72 - 28) - 10)) < 0.06, `${mm} mm`);
    assert.match(plain, /figure svg \{ max-height: 95mm; \}/);
  });

  it('inlines the figure export\'s SVG, with no script and no request', async () => {
    const t = pageWords('en', new Set());
    const fig: ReportFigure = { result: r, view: VIEW, words: t as ReportFigure['words'], theme: 'auto', setup: defaultSetup() };
    const html = await runSliced(reportHtmlSteps(model(r), t, fig, 'a4'));
    assert.equal((html.match(/<svg\b/g) ?? []).length, 1);
    assert.doesNotMatch(html, /<script|<img|<\?xml/i);
    assert.doesNotMatch(html, /\s(src|href)="(?!data:|#)/);
  });
});

describe('report PDF (E2b)', () => {
  it('is one A4 or Letter page with the figure embedded and STIX Two in it', async () => {
    const two = analyseTones('two.csv', { twoToneMode: true }, [1, 1]);
    const t = pageWords('nb', new Set());
    const fig: ReportFigure = { result: two, view: VIEW, words: t as ReportFigure['words'], theme: 'auto', setup: defaultSetup() };
    for (const paper of ['a4', 'letter'] as const) {
      const { bytes, layout } = await runSliced(reportPdfSteps(model(two, 'nb'), t, fig, paper));
      const doc = await PDFDocument.load(bytes);
      assert.equal(doc.getPageCount(), 1);
      const { width, height } = doc.getPage(0).getSize();
      assert.ok(Math.abs(width - PAPER[paper].w) < 0.01 && Math.abs(height - PAPER[paper].h) < 0.01, `${width} × ${height}`);
      assert.equal(doc.getTitle(), `${t('fft.report.title')}: two.csv`);
      assert.equal(doc.getCreationDate()?.toISOString(), AT.toISOString());
      // The fonts' descriptors and maps (the page's own faces and the figure's, copied with its page).
      const names: string[] = [];
      let files = 0;
      let maps = 0;
      for (const [, obj] of doc.context.enumerateIndirectObjects()) {
        if (!(obj instanceof PDFDict)) continue;
        const name = obj.get(PDFName.of('FontName'));
        if (name) names.push(name.toString());
        if (obj.get(PDFName.of('FontFile2')) || obj.get(PDFName.of('FontFile3'))) files++;
        if (obj.get(PDFName.of('ToUnicode'))) maps++;
      }
      assert.ok(names.some((n) => /^\/[A-Z]{6}\+STIXTwoText/.test(n)), names.join(', '));
      assert.ok(files >= names.length && maps >= 2, `${files} programs, ${maps} ToUnicode maps for ${names.length} faces`);
      assert.ok(layout.cut.harmonics > 0);
    }
  });
});
