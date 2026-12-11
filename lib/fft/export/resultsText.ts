// E2a (notes-E2-research.md §2, §3, §7): the results as CSV, JSON, LaTeX and Markdown and the Compare table as CSV and
// LaTeX, each laid out from the results model (reportModel.ts) and nothing else: every string a person reads is the
// model's, as the page shows it, in the page's language; CSV and JSON also carry the raw value beside it (full
// precision, shortest round trip) and the language-free ids and codes. Names from the visitor's files reach each format
// only through the plotter's escapes: CSV cells through `csvCell` (the formula guard and quoting), LaTeX through
// `texRich` (the plotter's `texText` and `texRuns`), Markdown through `mdText` (entities and backslash escapes).
// Replaces results.ts once the Export dialog moves onto it (E2c-1).

import { csvCell } from '../../plotter/escape';
import { mdText, texRich } from './escape';
import type { CompareModel, ModelHarmonic, ResultsModel, Shown } from './reportModel';

/** One comma-separated CSV row, every cell through the plotter's `csvCell`. */
const csvRow = (cells: readonly string[]): string => cells.map((c) => csvCell(c, ',')).join(',');
/** A raw value as CSV text: the shortest decimal that reads back to the same double; '' for none. */
const rawText = (v: number | null): string => (v === null ? '' : String(v));

/** The CSV's columns (language-free, so a script finds them in either language). */
export const CSV_COLUMNS = ['Section', 'Id', 'Field', 'Label', 'Shown', 'Unit', 'Value', 'Code'] as const;

/**
 * The results as one long-format CSV table (§7.3): a row per shown string with its section, id, field, label, the
 * string as shown, the unit, the raw value and the code. A metric is a `value` row, then `sub` and `convention` rows
 * where it has them; a harmonic or product its `order`, `ideal`, `folded`, `zone`, `level` and `overlap`; a spur its
 * `freq`, `bin` and `level`; a check its `text` and `look`.
 */
export function resultsCsv(m: ResultsModel): string {
  const rows: string[] = [csvRow(CSV_COLUMNS)];
  const add = (section: string, id: string, field: string, label: string, shown: string, unit = '', value: number | null = null, code = '') =>
    rows.push(csvRow([section, id, field, label, shown, unit, rawText(value), code]));
  add('record', 'dataset', 'name', m.labels.dataset, m.dataset);
  add('record', 'signal', 'name', m.labels.signal, m.signal, m.unit === 'none' ? '' : m.unit);
  add('record', 'export', 'at', '', m.at);
  add('record', 'export', 'language', '', '', '', null, m.language);
  for (const [k, v] of Object.entries(m.conventions)) {
    if (typeof v === 'string') add('convention', k, 'value', '', '', '', null, v);
    else add('convention', k, 'value', '', '', '', typeof v === 'boolean' ? (v ? 1 : 0) : v, typeof v === 'boolean' ? String(v) : '');
  }
  m.conditions.lines.forEach((l, i) => add('condition', String(i + 1), 'line', m.conditions.title, l));
  add('caption', 'caption', 'text', '', m.caption);
  for (const x of m.metrics.rows) {
    add('metric', x.id, 'value', x.label, x.shown, x.unit, x.value, x.convention);
    if (x.sub) add('metric', x.id, 'sub', x.label, x.sub);
    if (x.conventionText) add('metric', x.id, 'convention', x.label, x.conventionText, '', null, x.convention);
  }
  const section = m.harmonics.two ? 'product' : 'harmonic';
  for (const h of m.harmonics.rows) {
    const cell = (field: string, s: Shown) => add(section, h.key, field, h.name.text, s.text, '', s.value, s.code ?? '');
    cell('order', h.orderText);
    cell('ideal', h.ideal);
    cell('folded', h.folded);
    cell('zone', h.zone);
    cell('level', h.level);
    cell('overlap', h.overlap);
  }
  m.spurs.rows.forEach((s, i) => {
    add('spur', String(i + 1), 'freq', s.label, s.freq.text, '', s.freq.value);
    add('spur', String(i + 1), 'bin', s.label, s.bin.text, '', s.bin.value);
    add('spur', String(i + 1), 'level', s.label, s.level.text, '', s.level.value);
  });
  for (const c of m.checks.rows) {
    add('check', c.id, 'text', c.levelText, c.text, '', null, c.level);
    if (c.look) add('check', c.id, 'look', c.levelText, c.look, '', null, c.level);
  }
  return rows.join('\n') + '\n';
}

/** The results as JSON, schema 2: the model as it is (shown strings beside raw values; non-finite values as null). */
export function resultsJson(m: ResultsModel): string {
  const { schema, ...rest } = m;
  return JSON.stringify({ schemaVersion: schema, ...rest }, null, 2) + '\n';
}

/** A LaTeX table row: each cell through `texRich`. */
const texRow = (cells: readonly string[]): string => `${cells.map(texRich).join(' & ')} \\\\`;

/** The harmonics' (or products') cells in the table's column order. */
const harmonicTexCells = (h: ModelHarmonic, two: boolean): string[] =>
  [h.name.text, ...(two ? [h.orderText.text] : []), h.ideal.text, h.folded.text, h.zone.text, h.level.text, h.overlap.text];

/**
 * The results as one LaTeX file to `\input` (needs booktabs only; compiles with pdflatex): the figures of merit as a
 * booktabs table with the conditions as its caption, the harmonics (or two-tone products) and the spurs as two more,
 * and the checks as a list. Every text through `texRich`.
 */
export function resultsLatex(m: ResultsModel): string {
  const L: string[] = [`% ${texRich(m.title)}: ${texRich(m.dataset)}, ${m.at}. Written by the FFT & Spectrum Analyzer; needs \\usepackage{booktabs}.`];
  const table = (caption: string, spec: string, head: readonly string[], body: readonly string[]) =>
    L.push('\\begin{table}[htbp]', '\\centering', `\\caption{${texRich(caption)}}`, `\\begin{tabular}{${spec}}`, '\\toprule', texRow(head), '\\midrule', ...body, '\\bottomrule', '\\end{tabular}', '\\end{table}');
  const mh = m.metrics.heads;
  table(m.caption, 'lrlll', [mh.metric, mh.value, mh.unit, mh.sub, mh.convention], m.metrics.rows.map((x) => texRow([x.label, x.shown, x.unit, x.sub ?? '', x.conventionText])));
  const h = m.harmonics;
  if (h.rows.length > 0) {
    const hh = h.heads;
    table(h.title, h.two ? 'lrlllrl' : 'llllrl', [hh.name, ...(h.two ? [hh.order] : []), hh.ideal, hh.folded, hh.zone, hh.level, hh.overlap], h.rows.map((x) => texRow(harmonicTexCells(x, h.two))));
  }
  const s = m.spurs;
  if (s.rows.length > 0) {
    const sh = s.heads;
    table(s.title, 'lllr', [sh.label, sh.freq, sh.bin, sh.level], s.rows.map((x) => texRow([x.label, x.freq.text, x.bin.text, x.level.text])));
  } else L.push(`\\paragraph{${texRich(s.title)}}`, texRich(s.none));
  L.push(`\\paragraph{${texRich(m.checks.title)}}`);
  if (m.checks.rows.length === 0) L.push(texRich(m.checks.none));
  else {
    L.push('\\begin{itemize}');
    for (const c of m.checks.rows) L.push(`\\item \\textbf{${texRich(c.levelText)}} ${texRich(c.text)}${c.look ? ` \\newline \\emph{${texRich(c.look)}}` : ''}`);
    L.push('\\end{itemize}');
  }
  return L.join('\n') + '\n';
}

/** A Markdown table: the head, the alignment row (`align` per column: 'l' or 'r') and the rows, every cell through `mdText`. */
function mdTable(head: readonly string[], align: string, rows: readonly (readonly string[])[]): string[] {
  const line = (cells: readonly string[]) => `| ${cells.map(mdText).join(' | ')} |`;
  return [line(head), `| ${[...align].map((a) => (a === 'r' ? '---:' : '---')).join(' | ')} |`, ...rows.map(line)];
}

/** The results as Markdown: the title with the dataset, the signal and the time, the figures of merit, the conditions,
 *  the harmonics (or products), the spurs and the checks. Every text through `mdText`. */
export function resultsMarkdown(m: ResultsModel): string {
  const L: string[] = [`# ${mdText(m.title)}: ${mdText(m.dataset)}`, ''];
  L.push(`- **${mdText(m.labels.signal)}**: ${mdText(m.signal)}${m.unit === 'none' ? '' : ` (${mdText(m.unit)})`}`, `- ${mdText(m.at)}`, '');
  const mh = m.metrics.heads;
  L.push(...mdTable([mh.metric, mh.value, mh.unit, mh.sub, mh.convention], 'lrlll', m.metrics.rows.map((x) => [x.label, x.shown, x.unit, x.sub ?? '', x.conventionText])), '');
  L.push(`## ${mdText(m.conditions.title)}`, '', ...m.conditions.lines.map((l) => `- ${mdText(l)}`), '');
  const h = m.harmonics;
  if (h.rows.length > 0) {
    const hh = h.heads;
    L.push(`## ${mdText(h.title)}`, '', ...mdTable([hh.name, ...(h.two ? [hh.order] : []), hh.ideal, hh.folded, hh.zone, hh.level, hh.overlap], h.two ? 'lrlllrl' : 'llllrl', h.rows.map((x) => harmonicTexCells(x, h.two))), '');
  }
  const s = m.spurs;
  L.push(`## ${mdText(s.title)}`, '');
  if (s.rows.length > 0) L.push(...mdTable([s.heads.label, s.heads.freq, s.heads.bin, s.heads.level], 'lllr', s.rows.map((x) => [x.label, x.freq.text, x.bin.text, x.level.text])), '');
  else L.push(mdText(s.none), '');
  L.push(`## ${mdText(m.checks.title)}`, '');
  if (m.checks.rows.length === 0) L.push(mdText(m.checks.none));
  else for (const c of m.checks.rows) L.push(`- **${mdText(c.levelText)}** ${mdText(c.text)}`, ...(c.look ? [`  *${mdText(c.look)}*`] : []));
  return L.join('\n') + '\n';
}

/**
 * The Compare table as CSV: the dataset, then per column the shown text and its raw value (`<id>:value`; the window's
 * id as `window:id`), then the checks one per line in the last cell ("Warning: …").
 */
export function compareCsv(c: CompareModel): string {
  const head = [c.datasetHead, ...c.columns.flatMap((col) => [col.head, col.id === 'window' ? 'window:id' : `${col.id}:value`]), 'checks:list'];
  const rows = c.rows.map((r) =>
    csvRow([
      r.dataset,
      ...r.cells.flatMap((x, i) => [x.text, c.columns[i].id === 'window' ? (x.code ?? '') : rawText(x.value)]),
      r.checks.map((k) => `${k.levelText}: ${k.text}`).join('\n'),
    ]),
  );
  return [csvRow(head), ...rows].join('\n') + '\n';
}

/** The Compare table as a LaTeX booktabs table (needs booktabs only): the dataset and every column as shown. */
export function compareLatex(c: CompareModel): string {
  return (
    [
      '% Written by the FFT & Spectrum Analyzer; needs \\usepackage{booktabs}.',
      '\\begin{table}[htbp]',
      '\\centering',
      `\\caption{${texRich(c.title)}}`,
      `\\begin{tabular}{l${'r'.repeat(2)}l${'r'.repeat(c.columns.length - 4)}l}`,
      '\\toprule',
      texRow([c.datasetHead, ...c.columns.map((x) => x.head)]),
      '\\midrule',
      ...c.rows.map((r) => texRow([r.dataset, ...r.cells.map((x) => x.text)])),
      '\\bottomrule',
      '\\end{tabular}',
      '\\end{table}',
    ].join('\n') + '\n'
  );
}
