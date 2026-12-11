/**
 * E4b (D88): the data a figure plots as one CSV table, from the same `PyFigure` as the Python and TikZ files (so the
 * Export tab's look, view and hidden traces are already applied: a hidden trace has no series). Only data series are
 * written (lines, points, steps, bars, error bars, bands, envelopes and the Runs map); frame items (trace null: the zero
 * line, the pick), guides, spans and texts are not data.
 *
 * Wide (one row per x, a column per quantity) when every written series of every panel has the same x, else long
 * (tidy: one row per value with columns x, value, series, quantity, panel), which a spreadsheet's pivot or pandas'
 * `pivot` turns back. A step's x is its left edges with its right edges in a column `to`; a band and an error bar add
 * `err`, an envelope is `lo` and `hi`, the Runs map a column per row. Numbers at full precision (the shortest text
 * that reads back the same), NaN and infinities as empty cells, text through the plotter's `csvCell` (quoted when it
 * holds the delimiter, a quote or a line break; a leading `=`, `+`, `-`, `@` made inert unless it is a number).
 */
import { csvCell } from '../../plotter/escape';
import type { PyFigure, PySeries } from './pyspec/types';

export type CsvShape = 'wide' | 'long';

/** One series' arrays: the x and the quantities over it (each as long as x). */
export interface CsvBlock {
  panel: string;
  /** The panel's y label (its column prefix when the figure has more than one panel). */
  panelLabel: string;
  series: string;
  x: ArrayLike<number>;
  /** `[quantity, values]`; the first is the series' own (y, height, lo, a map row). */
  values: Array<[string, ArrayLike<number>]>;
}

export interface FigureCsv {
  text: string;
  /** The shape written: long when wide was asked but the x differ. */
  shape: CsvShape;
  columns: string[];
  rows: number;
  blocks: CsvBlock[];
}

const DATA = new Set<PySeries['kind']>(['line', 'points', 'step', 'bars', 'errorbar', 'band', 'fill', 'mesh']);

/** A number as the shortest text that reads back the same; not finite: an empty cell. */
export const csvNum = (v: number): string => (Number.isFinite(v) ? String(v) : '');

/** The series' x and quantities, or null when it holds no data. */
function blockOf(s: PySeries, rowNames: readonly string[] | null): Omit<CsvBlock, 'panel' | 'panelLabel' | 'series'> | null {
  switch (s.kind) {
    case 'line':
    case 'points':
      return { x: s.x, values: [['y', s.y]] };
    case 'step':
      return { x: s.edges.slice(0, -1), values: [['y', s.y], ['to', s.edges.slice(1)]] };
    case 'bars':
      return { x: s.x, values: [['height', s.height]] };
    case 'errorbar':
    case 'band':
      return { x: s.x, values: [['y', s.y], ['err', s.err]] };
    case 'fill':
      return { x: s.x, values: [['lo', s.lo], ['hi', s.hi]] };
    case 'mesh':
      return { x: s.x, values: s.rows.map((r, k): [string, ArrayLike<number>] => [rowNames?.[k] ?? `row ${k + 1}`, r]) };
    default:
      return null;
  }
}

/** Every data series of the figure as a block, in panel and series order. */
export function csvBlocks(fig: PyFigure): CsvBlock[] {
  const out: CsvBlock[] = [];
  for (const p of fig.panels) {
    const names = new Map<string, string>();
    for (const s of p.series) if (s.trace !== null && s.label !== null && !names.has(s.trace)) names.set(s.trace, s.label);
    // The Runs map's rows are its y categories, top (row 0) first.
    const cats = p.yCategories;
    for (const s of p.series) {
      if (s.trace === null || !DATA.has(s.kind)) continue;
      let rowNames: string[] | null = null;
      if (s.kind === 'mesh' && cats && cats.labels.length === s.rows.length) {
        const order = cats.at.map((at, i) => [at, i] as const).sort((a, b) => b[0] - a[0]);
        rowNames = order.map(([, i]) => cats.labels[i]);
      }
      const b = blockOf(s, rowNames);
      if (!b || b.x.length === 0) continue;
      out.push({ panel: p.id, panelLabel: p.yLabel, series: s.label ?? names.get(s.trace) ?? s.trace, ...b });
    }
  }
  return out;
}

function sameX(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (!(a[i] === b[i] || (Number.isNaN(a[i]) && Number.isNaN(b[i])))) return false;
  return true;
}

/** Names made unique by ` (2)`, ` (3)`, … */
function unique(names: string[]): string[] {
  const seen = new Set<string>();
  return names.map((n) => {
    let m = n;
    for (let k = 2; seen.has(m); k++) m = `${n} (${k})`;
    seen.add(m);
    return m;
  });
}

/** The figure's plotted data as CSV (`delimiter` `\t` gives the TSV a spreadsheet pastes). */
export function figureCsv(fig: PyFigure, shape: CsvShape = 'wide', delimiter = ','): FigureCsv {
  const blocks = csvBlocks(fig);
  const cell = (v: string): string => csvCell(v, delimiter);
  const panels = new Set(blocks.map((b) => b.panel)).size;
  const wide = shape === 'wide' && blocks.length > 0 && blocks.every((b) => sameX(b.x, blocks[0].x));
  const lines: string[] = [];
  if (wide) {
    const x = blocks[0].x;
    const xPanel = fig.panels.find((p) => p.id === blocks[0].panel);
    const xLabel = fig.panels.find((p) => p.xLabel)?.xLabel ?? xPanel?.xLabel ?? 'x';
    const cols: ArrayLike<number>[] = [];
    const names: string[] = [];
    for (const b of blocks) {
      const base = panels > 1 ? `${b.panelLabel}: ${b.series}` : b.series;
      b.values.forEach(([q, v], i) => {
        names.push(i === 0 && (q === 'y' || q === 'height') ? base : `${base} ${q}`);
        cols.push(v);
      });
    }
    const columns = [xLabel || 'x', ...unique(names)];
    lines.push(columns.map(cell).join(delimiter));
    const n = x.length;
    const row = new Array<string>(cols.length + 1);
    for (let i = 0; i < n; i++) {
      row[0] = csvNum(x[i]);
      for (let c = 0; c < cols.length; c++) row[c + 1] = csvNum(cols[c][i]);
      lines.push(row.join(delimiter));
    }
    return { text: `${lines.join('\r\n')}\r\n`, shape: 'wide', columns, rows: n, blocks };
  }
  const columns = ['x', 'value', 'series', 'quantity', 'panel'];
  lines.push(columns.join(delimiter));
  let rows = 0;
  for (const b of blocks) {
    const tail = `${delimiter}${cell(b.series)}${delimiter}`;
    const panel = `${delimiter}${cell(b.panelLabel || b.panel)}`;
    for (const [q, v] of b.values) {
      const t = tail + cell(q) + panel;
      for (let i = 0; i < b.x.length; i++) lines.push(csvNum(b.x[i]) + delimiter + csvNum(v[i]) + t);
      rows += b.x.length;
    }
  }
  return { text: `${lines.join('\r\n')}\r\n`, shape: 'long', columns, rows, blocks };
}

