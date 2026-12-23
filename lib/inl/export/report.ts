/**
 * L9b: the one-page report (milestones.md "L9b Report and script"): A4 portrait as PDF and as a self-contained HTML
 * file. The page (components/Inl/reportInput.ts) gives everything as text and chart builders; this module lays it out:
 * title, date, the tool and the page's commit, the source files with readings, clock times and SHA-256, the pair, its
 * clock and the settings that differ from automatic, the summary tiles per source, what the bars cover (D23), the INL
 * and DNL charts of every source (the pair's differential first), and one line on the method.
 *
 * The PDF is one display list of the whole page in figure units (0.8 pt each, so 10-unit text is 8 pt), the charts'
 * own lists built at their place's size with the print look and moved there, written by the plotter's PDF writer with
 * STIX Two Text embedded (as L9a's figures). The HTML escapes every text (security.md S5), carries the charts as
 * inline SVG with their font subsets as data URLs, and a Content-Security-Policy that loads nothing from anywhere.
 * Loaded with `await import` from the Export menu on first use.
 * K17 (BL278): the longer report's pages after the first (`ReportInput.more`, components/Inl/reportMore.ts) in the
 * PDF (`morePages`) and the HTML; every PDF page's text through figures.ts' `pdfGlyphs` (BL279).
 */
import type { DisplayItem, DisplayList } from '../../plotter/scene/list';
import { textItem } from '../../plotter/scene/list';
import { displayListSvg } from '../../plotter/scene/svg';
import { PdfFonts, writeDisplayListPdf } from '../../plotter/scene/pdf';
import { SvgPubFonts } from '../../plotter/fonts/svg';
import { xmlText } from '../../plotter/escape';
import { font, LIGHT_THEME, type ChartTheme } from '../chart/theme';
import { TITLE_LINE } from './reportLegend';
import { pdfGlyphs, PT_PER_UNIT, pubFont, roughMeasure } from './figures';

export interface ReportTile {
  /** The tile's key (rows of the summary table line up by it). */
  k: string;
  label: string;
  value: string;
  /** Where (the code or step of an extreme), shown after the value. */
  sub?: string;
}

/** The summary as a table: one row per tile key in the order first seen, one column per source. */
export function summaryRows(sources: readonly ReportSource[]): Array<{ k: string; label: string; cells: Array<ReportTile | null> }> {
  const rows: Array<{ k: string; label: string; cells: Array<ReportTile | null> }> = [];
  sources.forEach((s, i) => {
    for (const t of s.tiles) {
      let row = rows.find((r) => r.k === t.k);
      if (!row) rows.push((row = { k: t.k, label: t.label, cells: sources.map(() => null) }));
      row.cells[i] = t;
    }
  });
  return rows;
}

/** A tile's value with its place: `−0.207 ± 0.066 LSB at 31 → 32`. */
export const tileText = (t: ReportTile): string => (t.sub ? `${t.value} ${t.sub}` : t.value);

/** Characters the publication font lacks, as ones it has: narrow and thin spaces of digit groups as plain spaces, a step's
 *  arrow (`31 → 32`) as an en dash. */
export const plainSpaces = (s: string): string => s.replace(/\s*\u2192\s*/g, '\u2013').replace(/[\u2007\u2009\u200a\u202f]/g, ' ');

export interface ReportChart {
  title: string;
  /** `head`: the title's width on the line of `TITLE_LINE` above the chart, whose right end the chart may use (BL728). */
  build(theme: ChartTheme, width: number, height: number, head?: number): DisplayList;
}

export interface ReportSource {
  name: string;
  colour: string;
  tiles: ReportTile[];
  charts: ReportChart[];
  /** L11c: an ADC test's notes in words (the overdrive, few samples, codes not reached …), one line each. */
  notes?: string[];
}

export interface ReportFile {
  name: string;
  log: string;
  size: string;
  readings: string;
  times: string;
  sha256: string | null;
}

export interface ReportWords {
  files: string;
  setup: string;
  summary: string;
  charts: string;
  method: string;
  noHash: string;
  log: string;
  readings: string;
  times: string;
  /** L11c: the ADC tests' heading. */
  adc?: string;
}

/**
 * K17 (BL278, BL288, BL298): a block of the longer report's pages after the first, laid out in order and broken over
 * as many A4 pages as they need: a heading, a source's name with its colour, a paragraph, charts two to a row, a table
 * (its head repeated on each page it runs onto).
 */
export type ReportBlock =
  | { k: 'head'; text: string }
  | { k: 'source'; text: string; colour: string }
  | { k: 'para'; text: string; muted?: boolean }
  | { k: 'charts'; charts: ReportChart[]; /** Height of a row (MORE_CHART_H without). */ h?: number }
  | { k: 'table'; id: string; head: string[]; rows: string[][]; /** Column widths as shares of the text width. */ widths: number[] };

export interface ReportInput {
  title: string;
  /** The tool, the date and the page's commit, in one line. */
  subtitle: string;
  url: string;
  files: ReportFile[];
  /** The pair, its clock, the settings that differ from automatic (one line each). */
  setup: string[];
  sources: ReportSource[];
  /** L11c: the ADC tests (mode, input, extremes, missing codes, the sine or the range, the ends), their charts and notes. */
  adc?: ReportSource[];
  /** What the bars are and what they cover (D23). */
  interval: string;
  method: string;
  words: ReportWords;
  lang: string;
  /** K17 (BL278): the longer report's pages after the first (absent or empty: the one page). */
  more?: ReportBlock[];
  /** K17: "Page {n} of {of}" for the longer report's pages. */
  pageOf?: (n: number, of: number) => string;
}

/** A4 in figure units (595.28 × 841.89 pt at 0.8 pt per unit). */
export const PAGE_W = 595.28 / PT_PER_UNIT;
export const PAGE_H = 841.89 / PT_PER_UNIT;
const M = 46;
const CW = PAGE_W - 2 * M;
const LINE = 12.5;
const GAP = 12;
const MIN_CHART_H = 130;
const MAX_CHART_H = 230;
/** K28 (BL722): a first page whose tables and texts leave its charts less than this gives them a page of their own. */
const LOW_CHART_H = 100;

type Measure = (text: string, css: string) => number;
const css = (size: number, weight: string, family: string) => `${weight} ${size}px ${family}`;

/** Lines of `text` no wider than `width` (broken at spaces; a word longer than a line stays whole). */
export function wrap(text: string, width: number, cssFont: string, measure: Measure): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let cur = '';
    for (const w of para.split(/\s+/).filter(Boolean)) {
      const next = cur ? `${cur} ${w}` : w;
      if (cur && measure(next, cssFont) > width) {
        out.push(cur);
        cur = w;
      } else cur = next;
    }
    out.push(cur);
  }
  return out;
}

/** `text` cut with an ellipsis to fit `width`. */
export function fit(text: string, width: number, cssFont: string, measure: Measure): string {
  if (measure(text, cssFont) <= width) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (measure(`${text.slice(0, mid)}…`, cssFont) <= width) lo = mid;
    else hi = mid - 1;
  }
  return `${text.slice(0, lo)}…`;
}

/** A copy of `items` moved by (dx, dy). */
export function moved(items: readonly DisplayItem[], dx: number, dy: number): DisplayItem[] {
  const xy = (a: Float64Array) => {
    const b = new Float64Array(a.length);
    for (let i = 0; i < a.length; i += 2) {
      b[i] = a[i] + dx;
      b[i + 1] = a[i + 1] + dy;
    }
    return b;
  };
  return items.map((it): DisplayItem => {
    switch (it.k) {
      case 'path':
      case 'markers':
        return { ...it, xy: xy(it.xy) };
      case 'clip':
        return { ...it, x: it.x + dx, y: it.y + dy, items: moved(it.items, dx, dy) };
      default:
        return { ...it, x: it.x + dx, y: it.y + dy };
    }
  });
}

/** How many chart rows fit in `avail` units, and their height. */
export function chartRows(rows: number, avail: number): { rows: number; h: number } {
  const per = (n: number) => (avail - (n - 1) * GAP) / n;
  let n = rows;
  while (n > 1 && per(n) < MIN_CHART_H) n--;
  return { rows: n, h: Math.max(60, Math.min(MAX_CHART_H, per(n))) };
}

/** The report's first page as one display list (the PDF's page). */
export function reportList(r: ReportInput, th: ChartTheme, measure: Measure): DisplayList {
  return firstPage(r, th, measure).list;
}

/** The first page; `apart` with the charts there was no room for, which `reportPages` draws on the next. */
function firstPage(r: ReportInput, th: ChartTheme, measure: Measure): { list: DisplayList; apart: ReportChart[] } {
  const apart: ReportChart[] = [];
  const items: DisplayItem[] = [{ k: 'rect', x: 0, y: 0, w: PAGE_W, h: PAGE_H, fill: '#ffffff' }];
  const sans = th.sans;
  const mono = th.mono;
  const put = (text: string, x: number, y: number, size = 10, opts: { weight?: string; colour?: string; align?: 'left' | 'right'; family?: string } = {}) =>
    items.push(textItem(plainSpaces(text), x, y, font(opts.family ?? sans, size, opts.weight ?? '400'), opts.colour ?? th.ink, opts.align ?? 'left', 'top'));
  const para = (text: string, y: number, size = 10, colour = th.ink): number => {
    for (const l of wrap(text, CW, css(size, '400', sans), measure)) {
      put(l, M, y, size, { colour });
      y += LINE;
    }
    return y;
  };
  const heading = (text: string, y: number): number => {
    put(text, M, y, 12, { weight: '600' });
    items.push({ k: 'rect', x: M, y: y + 15, w: CW, h: 0.6, fill: th.grid });
    return y + 20;
  };

  let y = M;
  put(r.title, M, y, 18, { weight: '600' });
  y += 25;
  y = para(r.subtitle, y, 10, th.ink2);
  y = para(r.url, y, 10, th.ink2) + 6;

  // Files: name, log, size, readings and times on one line, the SHA-256 below.
  y = heading(r.words.files, y);
  const cols = [M, M + 150, M + 200, M + 300];
  for (const f of r.files) {
    put(fit(f.name, 144, css(10, '600', sans), measure), cols[0], y, 10, { weight: '600' });
    put(fit(`${r.words.log} ${f.log}`, 46, css(10, '400', sans), measure), cols[1], y);
    put(fit(`${plainSpaces(f.readings)} ${r.words.readings}`, 96, css(10, '400', sans), measure), cols[2], y);
    put(fit(f.times, PAGE_W - M - cols[3], css(10, '400', sans), measure), cols[3], y);
    y += LINE;
    put(f.sha256 ? `SHA-256 ${f.sha256}` : r.words.noHash, cols[0] + 8, y, 10, { family: mono, colour: th.ink2 });
    put(f.size, PAGE_W - M, y, 10, { colour: th.ink2, align: 'right' });
    y += LINE + 2;
  }
  y += 4;

  y = heading(r.words.setup, y);
  for (const s of r.setup) y = para(s, y);
  y += 6;

  // Summary: a row per tile, a column per source (bands of three sources when there are more); L11c: the ADC tests in a
  // table of their own with their notes below.
  const LABEL_W = 190;
  // K23: an ADC test's cells run over as many lines as they need (`wrapped`); a DAC's are cut to one, as before.
  const summary = (list: readonly ReportSource[], wrapped = false) => {
    for (let b = 0; b < list.length; b += 3) {
      const band = list.slice(b, b + 3);
      const colW = (CW - LABEL_W) / band.length;
      band.forEach((s, i) => {
        const right = M + LABEL_W + (i + 1) * colW;
        const name = fit(s.name, colW - 16, css(10.5, '600', sans), measure);
        put(name, right, y, 10.5, { weight: '600', align: 'right' });
        items.push({ k: 'rect', x: right - measure(plainSpaces(name), css(10.5, '600', sans)) - 12, y: y + 2, w: 8, h: 8, fill: s.colour });
      });
      y += LINE + 3;
      for (const row of summaryRows(band)) {
        put(fit(row.label, LABEL_W - 8, css(10, '400', sans), measure), M, y, 10, { colour: th.ink2 });
        let lines = 1;
        row.cells.forEach((c, i) => {
          if (!c) return;
          const text = wrapped ? wrap(plainSpaces(tileText(c)), colW - 8, css(10, '400', sans), measure) : [tileText(c)];
          text.forEach((l, j) => put(fit(l, colW - 8, css(10, '400', sans), measure), M + LABEL_W + (i + 1) * colW, y + j * LINE, 10, { align: 'right' }));
          lines = Math.max(lines, text.length);
        });
        y += lines * LINE;
      }
      y += 6;
    }
  };
  if (r.sources.length || !r.adc?.length) {
    y = heading(r.words.summary, y);
    summary(r.sources);
  }
  if (r.adc?.length) {
    y = heading(r.words.adc ?? 'ADC', y);
    summary(r.adc, true);
    for (const s of r.adc) for (const n of s.notes ?? []) y = para(`${s.name}: ${n}`, y, 10, th.ink2);
  }
  y = para(r.interval, y, 10, th.ink2) + 6;

  // Charts: INL and DNL of each source side by side, as many rows as fit above the method line.
  const methodLines = wrap(r.method, CW, css(10, '400', sans), measure);
  const foot = 20 + methodLines.length * LINE + 14;
  const withCharts = [...r.sources, ...(r.adc ?? [])].filter((s) => s.charts.length);
  const { rows, h } = chartRows(withCharts.length, PAGE_H - M - foot - y - 20);
  if (withCharts.length && h < LOW_CHART_H) apart.push(...withCharts.flatMap((s) => s.charts.slice(0, 2)));
  else y = heading(r.words.charts, y);
  if (withCharts.length && !apart.length) {
    const cw = (CW - GAP) / 2;
    for (const s of withCharts.slice(0, rows)) {
      s.charts.slice(0, 2).forEach((c, i) => {
        const x = M + i * (cw + GAP);
        const title = fit(c.title, cw, css(10, '600', sans), measure);
        put(title, x, y, 10, { weight: '600' });
        const list = c.build(th, cw, h - TITLE_LINE, measure(plainSpaces(title), css(10, '600', sans)));
        items.push(...moved(list.items, x, y + TITLE_LINE));
      });
      y += h + GAP;
    }
  }

  y = Math.max(y, PAGE_H - M - foot + 8);
  y = heading(r.words.method, y);
  for (const l of methodLines) {
    put(l, M, y, 10, { colour: th.ink2 });
    y += LINE;
  }
  return { list: { width: PAGE_W, height: PAGE_H, items }, apart };
}

/** The longer report's chart rows: height of one row (title and chart) in units. */
export const MORE_CHART_H = 236;
const TABLE_LINE = 11.5;

/**
 * K17 (BL278): the blocks after the first page as A4 pages: each page starts with the report's title (small) and ends
 * with its number; a heading keeps its next line with it, a chart row and a table row never split, a table's head is
 * repeated on each page it runs onto.
 */
export function morePages(r: ReportInput, th: ChartTheme, measure: Measure): DisplayList[] {
  const blocks = r.more ?? [];
  if (!blocks.length) return [];
  const pages: DisplayItem[][] = [];
  const sans = th.sans;
  let items: DisplayItem[] = [];
  let y = 0;
  const bottom = PAGE_H - M - 16;
  const put = (text: string, x: number, yy: number, size = 10, opts: { weight?: string; colour?: string; align?: 'left' | 'right' } = {}) =>
    items.push(textItem(plainSpaces(text), x, yy, font(sans, size, opts.weight ?? '400'), opts.colour ?? th.ink, opts.align ?? 'left', 'top'));
  const page = () => {
    items = [{ k: 'rect', x: 0, y: 0, w: PAGE_W, h: PAGE_H, fill: '#ffffff' }];
    pages.push(items);
    put(fit(r.title, CW, css(9, '400', sans), measure), M, M - 22, 9, { colour: th.ink2 });
    y = M;
  };
  const room = (h: number) => {
    if (y + h > bottom && y > M) page();
  };
  page();
  blocks.forEach((b, bi) => {
    const next = blocks[bi + 1];
    // A heading keeps the first line (or chart row) after it on its page.
    const keep = next ? (next.k === 'charts' ? MORE_CHART_H : next.k === 'table' ? 2 * TABLE_LINE + 4 : LINE) : 0;
    switch (b.k) {
      case 'head':
        room(24 + keep);
        if (y > M) y += 6;
        put(b.text, M, y, 12, { weight: '600' });
        items.push({ k: 'rect', x: M, y: y + 15, w: CW, h: 0.6, fill: th.grid });
        y += 22;
        return;
      case 'source': {
        room(20 + keep);
        if (y > M) y += 4;
        items.push({ k: 'rect', x: M, y: y + 2.5, w: 8, h: 8, fill: /^#[0-9a-fA-F]{3,8}$/.test(b.colour) ? b.colour : th.ink });
        put(fit(b.text, CW - 14, css(11, '600', sans), measure), M + 13, y, 11, { weight: '600' });
        y += 17;
        return;
      }
      case 'para':
        for (const l of wrap(plainSpaces(b.text), CW, css(10, '400', sans), measure)) {
          room(LINE);
          put(l, M, y, 10, { colour: b.muted ? th.ink2 : th.ink });
          y += LINE;
        }
        y += 3;
        return;
      case 'charts': {
        const cw = (CW - GAP) / 2;
        const rowH = b.h ?? MORE_CHART_H;
        for (let i = 0; i < b.charts.length; i += 2) {
          room(rowH);
          b.charts.slice(i, i + 2).forEach((c, j) => {
            const x = M + j * (cw + GAP);
            put(fit(c.title, cw, css(10, '600', sans), measure), x, y, 10, { weight: '600' });
            items.push(...moved(c.build(th, cw, rowH - 14 - GAP).items, x, y + 14));
          });
          y += rowH;
        }
        return;
      }
      case 'table': {
        const total = b.widths.reduce((s, w) => s + w, 0) || 1;
        const xs: number[] = [];
        let acc = 0;
        for (const w of b.widths) xs.push(M + (acc += (w / total) * CW));
        const row = (cells: readonly string[], head: boolean) => {
          cells.forEach((c, i) => {
            const w = (b.widths[i] / total) * CW;
            const left = i === 0;
            put(fit(c, w - 6, css(9, head ? '600' : '400', sans), measure), left ? M : xs[i], y, 9, { weight: head ? '600' : '400', align: left ? 'left' : 'right', colour: head ? th.ink2 : th.ink });
          });
          y += TABLE_LINE;
        };
        room(2 * TABLE_LINE + 4);
        row(b.head, true);
        for (const cells of b.rows) {
          if (y + TABLE_LINE > bottom) {
            page();
            row(b.head, true);
          }
          row(cells, false);
        }
        y += 6;
        return;
      }
    }
  });
  const of = pages.length + 1;
  return pages.map((p, i) => {
    const words = r.pageOf ? r.pageOf(i + 2, of) : `${i + 2} / ${of}`;
    p.push(textItem(plainSpaces(words), PAGE_W - M, PAGE_H - M + 8, font(sans, 9, '400'), th.ink2, 'right', 'top'));
    return { width: PAGE_W, height: PAGE_H, items: p };
  });
}

/** The report's pages: the first, its charts when it had no room for them (K28), then the longer report's (K17). */
export function reportPages(r: ReportInput, th: ChartTheme, measure: Measure): DisplayList[] {
  const { list, apart } = firstPage(r, th, measure);
  // All of them on one page while a row stays as high as the first page's lowest.
  const all = (PAGE_H - 2 * M - 16 - 22) / Math.ceil(apart.length / 2);
  const h = all >= MIN_CHART_H + GAP ? Math.min(MORE_CHART_H, all) : MORE_CHART_H;
  const more: ReportInput['more'] = apart.length ? [{ k: 'head', text: r.words.charts }, { k: 'charts', charts: apart, h }, ...(r.more ?? [])] : r.more;
  return [list, ...morePages({ ...r, more }, th, measure)];
}

/** The report as an A4 PDF (one page, or the longer report's pages) with STIX Two Text embedded. */
export async function reportPdf(r: ReportInput): Promise<Uint8Array> {
  const set = await pubFont();
  const th: ChartTheme = { ...LIGHT_THEME, sans: set.css, mono: set.css };
  const lists = reportPages(r, th, set.measureWith(roughMeasure));
  const lib = await import('@cantoo/pdf-lib');
  const doc = await lib.PDFDocument.create();
  doc.setTitle(r.title.slice(0, 200));
  doc.setSubject(r.subtitle.slice(0, 400));
  doc.setCreator('INL & DNL analyser, yotasage.github.io');
  doc.setProducer('pdf-lib');
  const fonts = new PdfFonts(doc, lib, set);
  // BL279: the charts' arrows (carry marks) as glyphs the embedded font has.
  for (const list of lists) writeDisplayListPdf(doc, { ...list, items: pdfGlyphs(list.items, set) }, fonts, PT_PER_UNIT);
  fonts.finish();
  return doc.save({ useObjectStreams: false });
}

const esc = (s: string): string => xmlText(s);

/** The report as one self-contained HTML file (no request of any kind when opened). */
export async function reportHtml(r: ReportInput): Promise<string> {
  const set = await pubFont();
  const th: ChartTheme = { ...LIGHT_THEME, sans: set.css, mono: set.css };
  const measure = set.measureWith(roughMeasure);
  let n = 0;
  const svg = (c: ReportChart) => {
    const list = c.build(th, 360, 230);
    return displayListSvg(list, { measure, fonts: new SvgPubFonts(set), idPrefix: `r${n++}`, sizePt: { w: list.width * PT_PER_UNIT, h: list.height * PT_PER_UNIT } });
  };
  const files = r.files.map((f) => `<tr><td>${esc(f.name)}</td><td>${esc(f.log)}</td><td class="n">${esc(f.readings)}</td><td>${esc(f.times)}</td><td class="n">${esc(f.size)}</td></tr>`
    + `<tr class="sha"><td colspan="5"><code>${f.sha256 ? `SHA-256 ${esc(f.sha256)}` : esc(r.words.noHash)}</code></td></tr>`).join('');
  const swatch = (c: string) => `<span class="sw" style="background:${/^#[0-9a-fA-F]{3,8}$/.test(c) ? c : '#000'}"></span>`;
  const table = (list: readonly ReportSource[], k: string) => `<table class="sum" data-k="${k}"><thead><tr><th></th>${list.map((s) => `<th>${swatch(s.colour)}${esc(s.name)}</th>`).join('')}</tr></thead><tbody>`
    + summaryRows(list).map((row) => `<tr data-k="${esc(row.k)}"><td>${esc(row.label)}</td>${row.cells.map((c) => `<td class="n">${c ? esc(tileText(c)) : ''}</td>`).join('')}</tr>`).join('')
    + '</tbody></table>';
  const adc = r.adc ?? [];
  const sources = (r.sources.length || !adc.length ? `<h2>${esc(r.words.summary)}</h2>
${table(r.sources, 'summary')}` : '')
    + (adc.length ? `
<h2>${esc(r.words.adc ?? 'ADC')}</h2>
${table(adc, 'adc')}${adc.flatMap((s) => (s.notes ?? []).map((n) => `
<p class="note" data-k="adc-note">${esc(`${s.name}: ${n}`)}</p>`)).join('')}` : '');
  const charts = [...r.sources, ...adc].filter((s) => s.charts.length).map((s) => s.charts.map((c) => `<figure><figcaption>${esc(c.title)}</figcaption>${svg(c)}</figure>`).join('')).join('');
  // K17 (BL278): the longer report's blocks after the method, in the same order as its PDF pages.
  const more = (r.more ?? []).map((b) => {
    switch (b.k) {
      case 'head':
        return `<h2 data-k="more">${esc(b.text)}</h2>`;
      case 'source':
        return `<h3>${swatch(b.colour)}${esc(b.text)}</h3>`;
      case 'para':
        return `<p${b.muted ? ' class="note"' : ''}>${esc(b.text)}</p>`;
      case 'charts':
        return `<div class="charts">${b.charts.map((c) => `<figure><figcaption>${esc(c.title)}</figcaption>${svg(c)}</figure>`).join('')}</div>`;
      case 'table':
        return `<table class="more" data-k="${esc(b.id)}"><thead><tr>${b.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${b.rows.map((row) => `<tr>${row.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    }
  }).join('\n');
  // K28 (BL722): a paragraph per kind of test.
  const lines = (s: string) => s.split('\n').map((l) => `<p class="note">${esc(l)}</p>`).join('\n');
  return `<!DOCTYPE html>
<html lang="${esc(r.lang)}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(r.title)}</title>
<style>
body{font:14px/1.45 "STIX Two Text",Georgia,"Times New Roman",serif;color:#1b2330;max-width:820px;margin:24px auto;padding:0 16px}
h1{font-size:22px;margin:0 0 4px}h2{font-size:16px;margin:20px 0 6px;border-bottom:1px solid #dfe3ea}h3{font-size:14px;margin:0 0 4px}
.sub{color:#526075;margin:0}table{border-collapse:collapse;width:100%}td{padding:1px 8px 1px 0;vertical-align:top}td.n{text-align:right}
tr.sha td{color:#526075;padding-bottom:6px}code{font:12px ui-monospace,Consolas,monospace;word-break:break-all}
.sw{display:inline-block;width:10px;height:10px;margin-right:6px}.sum th{text-align:right;padding-left:12px}.sum td:first-child{color:#526075}.sum td.n{padding-left:12px}
.charts{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:12px}figure{margin:0}figcaption{font-weight:600}svg{max-width:100%;height:auto}
.note{color:#526075}table.more{font-size:12px;margin-bottom:8px}table.more th{text-align:right;color:#526075;padding-right:8px}table.more td{text-align:right;padding-right:8px}table.more th:first-child,table.more td:first-child{text-align:left}@media print{@page{size:A4 portrait;margin:14mm}body{margin:0;max-width:none}}
</style></head><body>
<h1>${esc(r.title)}</h1>
<p class="sub">${esc(r.subtitle)}</p>
<p class="sub">${esc(r.url)}</p>
<h2>${esc(r.words.files)}</h2>
<table data-k="files">${files}</table>
<h2>${esc(r.words.setup)}</h2>
${r.setup.map((s) => `<p>${esc(s)}</p>`).join('\n')}
${sources}
${lines(r.interval)}
<h2>${esc(r.words.charts)}</h2>
<div class="charts">${charts}</div>
<h2>${esc(r.words.method)}</h2>
${lines(r.method)}
${more}
</body></html>
`;
}
