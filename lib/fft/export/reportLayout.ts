// E2b (notes-E2-research.md §4.2, §4.3): the one-page measurement report laid out as the plotter's display list
// (lib/plotter/scene/list.ts: text items and thin rules) in points, for reportPdf.ts to write with the plotter's
// `writeDisplayListPdf` at one point per unit; the figure's rectangle is left empty (reportPdf.ts places the figure's
// own PDF there). Measured with the PDF's own fonts (`PdfFonts.measure`), so what is laid out is what is written.
//
// The page, top to bottom inside 40 pt margins: the heading (the report's title, then the dataset, the signal, its unit
// and the export's time), the spectrum, the conditions in two columns, the figures of merit (label, value, unit,
// details), the checks (level, sentence, what to look at), the harmonics (or two-tone products) and the spurs side by
// side when both fit, else one under the other; the tool's name and address in the bottom margin. Body text 9 pt, the
// tables 8 pt, nothing under 8 pt (sub- and superscripts too: they are 8 pt, raised or lowered).
//
// The fit rule (§4.3): the figure is the text width × 0.5 high; if the page does not hold everything it shrinks, to
// × 0.35 at the least; then the harmonics and spurs tables are cut with a line "n more rows in the CSV and JSON
// files", and only if they cannot be cut far enough, the checks after the first (with the same kind of line). `cut`
// says how many rows of each are left out. Wrapping is at spaces only (a word wider than its column is squeezed
// instead), wrapped conditions hang by 8 pt, and columns are at least 10 pt apart, more than the 0.6 em at which pdf.js
// joins two runs with a space, so a reader of the file finds every cell on its own (scripts/harness/fft/read-exports.mjs
// `readReportPdf`).

import type { DisplayItem, DisplayList, DLRect, DLText } from '../../plotter/scene/list';
import type { SceneFont } from '../../plotter/scene/figure';
import type { Words } from '../resultsWords';
import type { ResultsModel } from './reportModel';
import { FIGURE_RATIO, FIGURE_RATIO_MIN, PAPER, REPORT_MARGIN, REPORT_URL, reportTime, scriptRuns, type ReportPaper } from './reportParts';

/** A text measure: the width in units of `text` in a CSS font (`weight size px family`). */
export type Measure = (text: string, css: string) => number;

/** Text sizes in points. */
export const REPORT_PT = { title: 15, head: 10.5, body: 9, table: 8, min: 8 } as const;
const LINE = { title: 21, head: 15, body: 11.5, table: 10.5 };
/** Space between blocks, between columns, the hanging indent of a wrapped condition and of a check's look line. */
const GAP = 9;
const COL_GAP = 10;
const GUTTER = 16;
const INDENT = 8;
const LOOK_INDENT = 10;
/** The details column of the figures of merit keeps at least this much (the others are squeezed for it). */
const DETAILS_MIN = 140;
const INK = '#1a1a1a';
const GREY = '#555555';
const RULE = '#9a9a9a';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ReportCut {
  harmonics: number;
  spurs: number;
  checks: number;
}

export interface ReportLayout {
  /** The page in points (y down), the figure's rectangle empty. */
  list: DisplayList;
  figure: Rect;
  cut: ReportCut;
  /** Whether the harmonics and spurs tables stand side by side. */
  sideBySide: boolean;
}

/** A laid-out block: its height and its items, at y = 0. */
interface Block {
  h: number;
  items: DisplayItem[];
}

/** Text in the report's font: widths by the measure, runs for sub- and superscripts, wrapping at spaces. */
class Pen {
  constructor(private measure: Measure, private family: string) {}

  font(size: number, bold: boolean): SceneFont {
    return { weight: bold ? '700' : '400', size, family: this.family };
  }

  private runSize(size: number, script: string): number {
    return script === 'normal' ? size : Math.max(REPORT_PT.min, size * 0.8);
  }

  width(text: string, size: number, bold = false): number {
    let w = 0;
    for (const r of scriptRuns(text)) {
      const f = this.font(this.runSize(size, r.script), bold);
      w += this.measure(r.text, `${f.weight} ${f.size}px ${f.family}`);
    }
    return w;
  }

  /** `text` from (x, y: the line's top), squeezed to `maxWidth` when wider; one text item per run. */
  put(out: DisplayItem[], text: string, x: number, y: number, size: number, bold: boolean, color: string, maxWidth?: number): void {
    if (!text) return;
    const runs = scriptRuns(text).map((r) => {
      const sz = this.runSize(size, r.script);
      const f = this.font(sz, bold);
      return { ...r, f, w: this.measure(r.text, `${f.weight} ${f.size}px ${f.family}`) };
    });
    const total = runs.reduce((s, r) => s + r.w, 0);
    const k = maxWidth !== undefined && maxWidth > 0 && total > maxWidth ? maxWidth / total : 1;
    let cx = x;
    for (const r of runs) {
      const dy = (size - r.f.size) * 0.78 + (r.script === 'sub' ? 0.22 * size : r.script === 'sup' ? -0.3 * size : 0);
      const item: DLText = { k: 'text', text: r.text, x: cx, y: y + dy, font: r.f, color, align: 'left', baseline: 'top' };
      if (k < 1) item.maxWidth = r.w * k;
      out.push(item);
      cx += r.w * k;
    }
  }

  /** `text` in lines no wider than `width`, broken at single spaces (a word wider than `width` stays whole). */
  wrap(text: string, width: number, size: number, bold = false): string[] {
    if (!text) return [''];
    if (this.width(text, size, bold) <= width) return [text];
    const words = text.split(' ');
    const lines: string[] = [];
    let cur = '';
    for (const w of words) {
      const next = cur === '' ? w : `${cur} ${w}`;
      if (cur !== '' && this.width(next, size, bold) > width) {
        lines.push(cur);
        cur = w;
      } else cur = next;
    }
    lines.push(cur);
    return lines;
  }
}

const shift = (items: DisplayItem[], dy: number): DisplayItem[] => {
  for (const it of items) if (it.k === 'text' || it.k === 'rect') it.y += dy;
  return items;
};
const rule = (x: number, y: number, w: number): DLRect => ({ k: 'rect', x, y, w, h: 0.5, fill: RULE });

/** The `n more rows` line's words. */
export const moreRows = (t: Words, n: number): string => (n === 1 ? t('fft.report.moreRowsOne') : t('fft.report.moreRows', { n }));
export const moreChecks = (t: Words, n: number): string => (n === 1 ? t('fft.report.moreChecksOne') : t('fft.report.moreChecks', { n }));

/** The tool's name and address, as the footer prints them. */
export const reportFooter = (t: Words): string => `${t('fft.title')} · ${REPORT_URL}`;

/** The heading block's rows: label and value. */
export function headingRows(m: ResultsModel, t: Words): [string, string][] {
  return [
    [m.labels.dataset, m.dataset],
    [m.labels.signal, m.signal],
    [m.labels.unit, m.unit],
    [t('fft.report.exported'), reportTime(m.at)],
  ];
}

/** A table's columns: x offsets and widths from the widest cell (squeezed to `width` in proportion when wider). */
function columns(pen: Pen, heads: string[], rows: string[][], size: number, width: number): { x: number[]; w: number[]; total: number } {
  const w = heads.map((h, c) => Math.max(pen.width(h, size), ...rows.map((r) => pen.width(r[c] ?? '', size))));
  let total = w.reduce((s, v) => s + v, 0) + COL_GAP * (w.length - 1);
  if (total > width) {
    const k = (width - COL_GAP * (w.length - 1)) / (total - COL_GAP * (w.length - 1));
    for (let i = 0; i < w.length; i++) w[i] *= k;
    total = width;
  }
  const x: number[] = [];
  let cx = 0;
  for (const v of w) {
    x.push(cx);
    cx += v + COL_GAP;
  }
  return { x, w, total };
}

export function reportLayout(m: ResultsModel, t: Words, paper: ReportPaper, measure: Measure, family: string): ReportLayout {
  const P = PAPER[paper] ?? PAPER.a4;
  const x0 = REPORT_MARGIN;
  const textW = P.w - 2 * REPORT_MARGIN;
  const avail = P.h - 2 * REPORT_MARGIN;
  const pen = new Pen(measure, family);
  const S = REPORT_PT;

  // ------------------------------------------------------------------------------------------------ heading
  const heading = (): Block => {
    const items: DisplayItem[] = [];
    pen.put(items, t('fft.report.title'), x0, 0, S.title, true, INK, textW);
    let y = LINE.title;
    const rows = headingRows(m, t);
    const lw = Math.max(...rows.map((r) => pen.width(r[0], S.body))) + COL_GAP;
    for (const [label, value] of rows) {
      pen.put(items, label, x0, y, S.body, false, GREY, lw - COL_GAP);
      for (const line of pen.wrap(value, textW - lw, S.body)) {
        pen.put(items, line, x0 + lw, y, S.body, false, INK, textW - lw);
        y += LINE.body;
      }
    }
    return { h: y, items };
  };

  const title = (items: DisplayItem[], text: string, x: number, y: number, w: number) => pen.put(items, text, x, y, S.head, true, INK, w);

  // --------------------------------------------------------------------------------------------- conditions
  const conditions = (): Block => {
    const items: DisplayItem[] = [];
    title(items, m.conditions.title, x0, 0, textW);
    const colW = (textW - GUTTER) / 2;
    const entries = m.conditions.lines.map((l) => {
      const first = pen.wrap(l, colW, S.body);
      // Lines after the first hang by INDENT, so they are wrapped again in the narrower width.
      if (first.length === 1) return first;
      const head = first[0];
      return [head, ...pen.wrap(l.slice(head.length + 1), colW - INDENT, S.body)];
    });
    const n = entries.length;
    let split = Math.ceil(n / 2);
    let best = Infinity;
    for (let s = 0; s <= n; s++) {
      const left = entries.slice(0, s).reduce((a, e) => a + e.length, 0);
      const right = entries.slice(s).reduce((a, e) => a + e.length, 0);
      const hi = Math.max(left, right);
      if (hi < best || (hi === best && Math.abs(s - n / 2) < Math.abs(split - n / 2))) {
        best = hi;
        split = s;
      }
    }
    const col = (es: string[][], x: number): number => {
      let y = LINE.head;
      for (const e of es)
        e.forEach((line, i) => {
          pen.put(items, line, i === 0 ? x : x + INDENT, y, S.body, false, INK, i === 0 ? colW : colW - INDENT);
          y += LINE.body;
        });
      return y;
    };
    const h = Math.max(col(entries.slice(0, split), x0), col(entries.slice(split), x0 + colW + GUTTER));
    return { h, items };
  };

  // ---------------------------------------------------------------------------------------- figures of merit
  const metrics = (): Block => {
    const items: DisplayItem[] = [];
    title(items, m.title, x0, 0, textW);
    const H = m.metrics.heads;
    const heads = [H.metric, H.value, H.unit];
    const rows = m.metrics.rows.map((r) => [r.label, r.shown, r.unit]);
    const c = columns(pen, heads, rows, S.table, textW - COL_GAP - DETAILS_MIN);
    const dx = c.total + COL_GAP;
    const dw = textW - dx;
    let y = LINE.head;
    [...heads, t('fft.report.details')].forEach((h, i) => pen.put(items, h, x0 + (i < 3 ? c.x[i] : dx), y, S.table, false, GREY, i < 3 ? c.w[i] : dw));
    y += LINE.table;
    items.push(rule(x0, y - 2, textW));
    for (const r of m.metrics.rows) {
      [r.label, r.shown, r.unit].forEach((s, i) => pen.put(items, s, x0 + c.x[i], y, S.table, false, INK, c.w[i]));
      const sub = r.sub ? pen.wrap(r.sub, dw, S.table) : [''];
      for (const line of sub) {
        pen.put(items, line, x0 + dx, y, S.table, false, GREY, dw);
        y += LINE.table;
      }
    }
    return { h: y, items };
  };

  // ----------------------------------------------------------------------------------------------- checks
  const levelW = Math.max(0, ...m.checks.rows.map((c) => pen.width(c.levelText, S.body, true))) + COL_GAP;
  const checkLines = m.checks.rows.map((c) => ({
    text: pen.wrap(c.text, textW - levelW, S.body),
    look: c.look ? pen.wrap(c.look, textW - levelW - LOOK_INDENT, S.table) : [],
  }));
  /** The checks, the first `shown` of them (all when undefined) and the pointer line for the rest. */
  const checks = (shown?: number): Block & { shown: number } => {
    const items: DisplayItem[] = [];
    title(items, m.checks.title, x0, 0, textW);
    let y = LINE.head;
    if (m.checks.rows.length === 0) {
      for (const line of pen.wrap(m.checks.none, textW, S.body)) {
        pen.put(items, line, x0, y, S.body, false, INK, textW);
        y += LINE.body;
      }
      return { h: y, items, shown: 0 };
    }
    const n = Math.min(m.checks.rows.length, shown ?? Infinity);
    for (let i = 0; i < n; i++) {
      const c = m.checks.rows[i];
      pen.put(items, c.levelText, x0, y, S.body, true, INK, levelW - COL_GAP);
      for (const line of checkLines[i].text) {
        pen.put(items, line, x0 + levelW, y, S.body, false, INK, textW - levelW);
        y += LINE.body;
      }
      for (const line of checkLines[i].look) {
        pen.put(items, line, x0 + levelW + LOOK_INDENT, y, S.table, false, GREY, textW - levelW - LOOK_INDENT);
        y += LINE.table;
      }
    }
    if (n < m.checks.rows.length) {
      pen.put(items, moreChecks(t, m.checks.rows.length - n), x0, y, S.table, false, GREY, textW);
      y += LINE.table;
    }
    return { h: y, items, shown: n };
  };

  // ------------------------------------------------------------------------------------ harmonics and spurs
  const Hh = m.harmonics.heads;
  const two = m.harmonics.two;
  const hHeads = [Hh.name, ...(two ? [Hh.order] : []), Hh.ideal, Hh.folded, Hh.zone, Hh.level, Hh.overlap];
  const hRows = m.harmonics.rows.map((h) => [h.name.text, ...(two ? [h.orderText.text] : []), h.ideal.text, h.folded.text, h.zone.text, h.level.text, h.overlap.text]);
  const Sh = m.spurs.heads;
  const sHeads = [Sh.label, Sh.freq, Sh.bin, Sh.level];
  const sRows = m.spurs.rows.map((s) => [s.label, s.freq.text, s.bin.text, s.level.text]);
  const hNat = columns(pen, hHeads, hRows, S.table, Infinity);
  const sNat = columns(pen, sHeads, sRows, S.table, Infinity);
  const sideBySide = hNat.total + GUTTER + Math.max(sNat.total, 120) <= textW;
  const hCols = sideBySide ? hNat : columns(pen, hHeads, hRows, S.table, textW);
  const sx = sideBySide ? hNat.total + GUTTER : 0;
  const sW = sideBySide ? textW - sx : textW;
  const sCols = columns(pen, sHeads, sRows, S.table, sW);
  const noneLines = sRows.length ? [] : pen.wrap(m.spurs.none, sW, S.table);

  /** One table from `y`: its head and rule, then the rows (at most `lines` lines, the last the pointer when cut). */
  const table = (items: DisplayItem[], x: number, y: number, w: number, cols: { x: number[]; w: number[] }, heads: string[], rows: string[][], lines: number): { y: number; cut: number } => {
    if (rows.length === 0) return { y, cut: 0 };
    heads.forEach((h, i) => pen.put(items, h, x + cols.x[i], y, S.table, false, GREY, cols.w[i]));
    y += LINE.table;
    items.push(rule(x, y - 2, w));
    const cut = rows.length > lines ? rows.length - Math.max(0, lines - 1) : 0;
    const shown = rows.length - cut;
    for (let r = 0; r < shown; r++) {
      rows[r].forEach((s, i) => pen.put(items, s, x + cols.x[i], y, S.table, false, INK, cols.w[i]));
      y += LINE.table;
    }
    if (cut) {
      pen.put(items, moreRows(t, cut), x, y, S.table, false, GREY, w);
      y += LINE.table;
    }
    return { y, cut };
  };

  /** The harmonics and spurs, each with at most `lines` row lines (all when Infinity). */
  const tables = (lines: number): Block & { cut: { harmonics: number; spurs: number } } => {
    const items: DisplayItem[] = [];
    const harmW = sideBySide ? hNat.total : textW;
    title(items, m.harmonics.title, x0, 0, harmW);
    const h = table(items, x0, LINE.head, harmW, hCols, hHeads, hRows, lines);
    let sy = LINE.head;
    if (!sideBySide) {
      sy = h.y + (hRows.length ? GAP : 0);
      title(items, m.spurs.title, x0, sy, textW);
      sy += LINE.head;
    } else title(items, m.spurs.title, x0 + sx, 0, sW);
    let s = { y: sy, cut: 0 };
    if (sRows.length) s = table(items, x0 + sx, sy, sW, sCols, sHeads, sRows, lines);
    else
      for (const line of noneLines) {
        pen.put(items, line, x0 + sx, s.y, S.table, false, INK, sW);
        s.y += LINE.table;
      }
    return { h: Math.max(h.y, s.y), items, cut: { harmonics: h.cut, spurs: s.cut } };
  };

  // ---------------------------------------------------------------------------------------------- the fit
  const head = heading();
  const cond = conditions();
  const fom = metrics();
  const fixed = head.h + GAP + cond.h + GAP + fom.h + GAP + GAP + GAP;
  const allChecks = checks();
  const allTables = tables(Infinity);
  const figFull = textW * FIGURE_RATIO;
  const figMin = textW * FIGURE_RATIO_MIN;
  let figH = figFull;
  let chk = allChecks;
  let tab = allTables;
  const rest = allChecks.h + allTables.h;
  if (fixed + figFull + rest > avail) {
    figH = Math.max(figMin, avail - fixed - rest);
    if (fixed + figMin + rest > avail) {
      const room = avail - fixed - figMin;
      const maxLines = Math.max(hRows.length, sRows.length, 1);
      let found = false;
      for (let k = maxLines; k >= 2 && !found; k--) {
        const tb = tables(k);
        if (allChecks.h + tb.h <= room) {
          tab = tb;
          found = true;
        }
      }
      if (!found) {
        tab = tables(2);
        for (let j = m.checks.rows.length - 1; j >= 1; j--) {
          chk = checks(j);
          if (chk.h + tab.h <= room) break;
        }
      }
    }
  }

  // ------------------------------------------------------------------------------------------------ placing
  const items: DisplayItem[] = [];
  let y = REPORT_MARGIN;
  items.push(...shift(head.items, y));
  y += head.h + GAP;
  const figure: Rect = { x: x0, y, w: textW, h: figH };
  y += figH + GAP;
  for (const b of [cond, fom, chk, tab]) {
    items.push(...shift(b.items, y));
    y += b.h + GAP;
  }
  const foot: DisplayItem[] = [];
  pen.put(foot, reportFooter(t), x0, P.h - REPORT_MARGIN + 14, S.table, false, GREY, textW);
  items.push(rule(x0, P.h - REPORT_MARGIN + 8, textW), ...foot);
  return {
    list: { width: P.w, height: P.h, items },
    figure,
    cut: { harmonics: tab.cut.harmonics, spurs: tab.cut.spurs, checks: m.checks.rows.length - chk.shown },
    sideBySide,
  };
}
