/**
 * P6a (D55): one `PyFigure` (lib/inl/export/pyspec/) as a matplotlib script at an `ExportSetup` of the plotter's
 * presets (lib/plotter/exportPresets.ts, imported unchanged): the figure's size in inches, the text at the preset's
 * points (`ptPerUnit = textPt / 10`, the charts' tick text being 10 units; without one (the Default, P6b-1) the tick
 * text at a fortieth of the width, 9–18 pt, near the IEEE presets' ratio of text to width), the widest trace's line
 * at the preset's width and the others in proportion, STIX (`STIXGeneral`, mathtext `stix`) or, for the thesis preset's CMU, matplotlib's own `cmr10` (mathtext `cm`), both
 * shipped with matplotlib; `savefig` to PDF and to PNG at the preset's DPI (lowered as the drawn PNG is, past 8192 px).
 *
 * The data are numpy arrays written at full precision through lib/plotter/escape.ts' `pyNum` while the script stays
 * under `EMBED_LIMIT` bytes, else read from `<stem>_data.csv` beside it (one column per array; an empty cell ends a
 * shorter column). Every string reaches the script through `pyStr` (text through `mplText` first, so a `$` stays a
 * dollar) and every colour through `pyColour`; array names are made from field and trace ids and checked.
 *
 * With `INL_PY_CHECK=1` in its environment the script also prints one line `INL_PY_CHECK {json}`: the figure's size,
 * each axes' limits, scales and labels, the legend's texts, and every artist it drew with its data and look, found by
 * the series' ids (`gid`); scripts/harness/inl/check-py.mjs compares them with the spec. P6b-1: also the legend's and
 * the notes' boxes and every data point drawn, in display px, and the legend is placed where it covers no data
 * (pyparts.ts' `place_legend`: the chart's place or matplotlib's best when free, else above the top panel).
 */
import { csvCell, mplRuns, mplText, pyColour, pyNum, pyStr } from '../../plotter/escape';
import { hasRichFormatting, parseScientificRichText } from '../../plotter/richText';
import { setupLayout, type ExportSetup } from '../../plotter/exportPresets';
import type { MarkerShape } from '../../plotter/types';
import { NOTE_LOOK } from '../plot/annotate';
import { cornerText } from '../plot/fitText';
import { CHECK, LEGEND_HELPER, MESH_HELPER, STACK_LEGEND_HELPER, TIME_HELPER } from './pyparts';
import type { PyFigure, PyFigureLook, PyLook, PyNote, PyPanel, PySeries } from './pyspec/types';

/** The Default's tick text is its width over this (P6b-1). */
const DEFAULT_TEXT_SHARE = 40;
/** The series kinds that are data: the legend keeps clear of them and the check looks for them under it. */
const DATA_KINDS = new Set<PySeries['kind']>(['line', 'points', 'step', 'bars', 'errorbar', 'band', 'fill']);

/** Scripts with the data embedded stay under this many bytes; past it the data go to a CSV beside the script. */
export const EMBED_LIMIT = 1_000_000;

export interface PythonOptions {
  /** File stem: the script saves `<stem>.pdf` and `<stem>.png` and reads `<stem>_data.csv` (default `inl_figure`). */
  stem?: string;
  /** Bytes under which the data are embedded (default `EMBED_LIMIT`; 0 always writes the CSV). */
  embedLimit?: number;
  /** A line naming the figure in the script's first comment. */
  title?: string;
}

export interface PythonFile {
  script: string;
  /** The data file (null when embedded) and its name. */
  csv: string | null;
  csvName: string | null;
  stem: string;
  widthIn: number;
  heightIn: number;
  dpi: number;
  pngW: number;
  pngH: number;
  /** Points per chart unit for text, markers, dashes and gaps, and for line widths. */
  ptPerUnit: number;
  linePt: number;
  /** K18c (BL452): the script's parts. */
  parts: PyParts;
}

/** K18c (BL452): a script's parts, for the session script (pySession.ts) that draws every figure in one file. */
export interface PyParts {
  /** The four comment lines naming the figure and its preset. */
  intro: string[];
  /** `W_IN, H_IN = …` and `DPI = …`. */
  consts: string[];
  /** `plt.rcParams.update({ … })`. */
  rc: string[];
  /** The helpers the figure uses beside the shared ones. */
  uses: { time: boolean; mesh: boolean; stack: boolean };
  /** `DATA = {…}`: the artists that are data. */
  dataLine: string;
  /** The data, embedded. */
  data: string[];
  /** The figure's statements, from the panels to the legend. */
  body: string[];
  /** The file stem the figure saves (`<stem>.pdf`, `.png`). */
  stem: string;
}

const MARKERS: Record<Exclude<MarkerShape, 'none'>, string> = { circle: 'o', square: 's', triangle: '^', diamond: 'D', cross: 'x' };
const KEYWORDS = new Set(
  'False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield'.split(' ')
);
/** Names the script itself uses. */
const RESERVED = new Set(['np', 'plt', 'ticker', 'os', 'fig', 'axs', 'gs', 'matplotlib', 'HERE', 'DPI', 'W_IN', 'H_IN', 'D', 'split', 'si', 'tag', 'read_data', 'handles', 'labels', 'eb', 'a', 'b', 'v', 'h', 'l', 'mesh', 'clock', 'seconds', 'points_of', 'drawn_points', 'text_boxes', 'covers', 'place_legend', 'FIT', 'CORNER', 'fit_corner', 'fit_note', 'fit_labels', 't', 'alts', 'how']);

/** A Python identifier from an id (`stepCode` → `step_code`, `poly:2` → `poly_2`). */
export function pyName(id: string): string {
  let s = id.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
  if (!s) s = 'data';
  if (/^[0-9]/.test(s)) s = `v_${s}`;
  if (KEYWORDS.has(s) || RESERVED.has(s) || s.startsWith('ax_')) s = `${s}_data`;
  return s;
}

/**
 * E4b: matplotlib's `cmr10` (the thesis preset's Computer Modern) is in TeX's encoding: `"`, `<`, `>`, `\`, `_`, `{`,
 * `|`, `}` and U+00A0–U+00C4 (`±`, `°`, `µ`, …) and U+2219 map to other glyphs (`±` prints "ffi"), and it has no
 * other character outside ASCII (`−`, `→`, `æ` print as boxes). With it, every character but the letters, digits and
 * the safe ASCII marks goes through mathtext (`cm` set): TeX's symbol where there is one (`\pm`, `\rightarrow`, `-` for
 * the minus), else upright from STIX (matplotlib's fallback for `cm`), through `\mathbb` for the code points cmr10 maps
 * wrongly. Spaces of every width stay plain spaces (fit_labels breaks a label at one).
 */
const CM_SAFE = /^[A-Za-z0-9 !#%&'()*+,\-./:;=?@[\]^`~\n\r\t]$/;
const CM_MATH: Readonly<Record<string, string>> = {
  '\u2212': '-', '\u00b1': '\\pm', '\u2213': '\\mp', '\u2192': '\\rightarrow', '\u2190': '\\leftarrow', '\u2194': '\\leftrightarrow', '\u21d2': '\\Rightarrow',
  '\u00d7': '\\times', '\u00b7': '\\cdot', '\u2219': '\\cdot', '\u00f7': '\\div', '\u2248': '\\approx', '\u2264': '\\leq', '\u2265': '\\geq', '\u2260': '\\neq',
  '\u221e': '\\infty', '\u00b5': '\\mu', '\u03bc': '\\mu', '\u00b0': '^{\\circ}', '<': '<', '>': '>', '|': '|', '\\': '\\backslash', _: '\\_',
  '{': '\\{', '}': '\\}', '"': '\\mathrm{\u201d}', '\u0394': '\\Delta', '\u03a9': '\\Omega', '\u03a3': '\\Sigma', '\u03a6': '\\Phi', '\u0393': '\\Gamma',
  '\u0398': '\\Theta', '\u039b': '\\Lambda', '\u03a0': '\\Pi', '\u03a8': '\\Psi', '\u039e': '\\Xi', '\u00a7': '\\S', '\u00b6': '\\P', '\u00ac': '\\neg',
  '\u00b2': '^{2}', '\u00b3': '^{3}', '\u00b9': '^{1}', '\u2026': '\\ldots',
};
const SPACES = /^[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]$/;
const cmMath = (ch: string): string => {
  const m = CM_MATH[ch];
  if (m !== undefined) return m;
  const c = ch.codePointAt(0) ?? 0;
  return (c >= 0xa0 && c <= 0xc4) || c === 0x2219 ? `\\mathbb{${ch}}` : `\\mathrm{${ch}}`;
};

/** Text for matplotlib in `cmr10`: the safe characters as they are, `$` a dollar, every other one as mathtext. */
export function cmuText(t: string): string {
  let out = '';
  let math = '';
  for (const ch of t) {
    const space = SPACES.test(ch);
    if (space || ch === '$' || CM_SAFE.test(ch)) {
      if (math) {
        out += `$${math}$`;
        math = '';
      }
      out += ch === '$' ? '\\$' : space ? ' ' : ch;
    } else math += cmMath(ch);
  }
  return math ? `${out}$${math}$` : out;
}

/** Text as the script writes it in the setup's font (`cmu`: `cmuText`, else `$` kept a dollar). */
export const mplFontText = (t: string, cmu: boolean): string => (cmu ? cmuText(t) : mplText(t));

/** The font of the script being written (pythonScript sets it; the writer is synchronous). */
let CMU = false;
/** A label for matplotlib: `$` kept a dollar; a leading `_` (which hides a legend entry) after a space. */
const mplLabel = (t: string): string => mplFontText(t.startsWith('_') ? ` ${t}` : t, CMU);
const pyText = (t: string): string => pyStr(mplLabel(t));
/** K14 (BL432): a note's text as the chart draws it: the plotter's rich text (`V_{out}`, `\mu`) as mathtext
 *  sub- and superscripts (escape.ts `mplRuns`), its plain runs in the setup's font; other text as `pyText`. */
const noteText = (t: string): string =>
  hasRichFormatting(t) ? pyStr(parseScientificRichText(t).map((r) => (r.script === 'normal' ? mplFontText(r.text, CMU) : mplRuns([r]))).join('')) : pyText(t);
const r4 = (v: number): string => pyNum(Math.round(v * 1e4) / 1e4);

/** The arrays of a script: names from the series' sources, shared when two series take the same field. */
class DataSet {
  readonly cols: { name: string; values: readonly number[] }[] = [];
  private readonly byKey = new Map<string, string>();
  private readonly taken = new Set<string>();

  add(key: string | null, hint: string, values: readonly number[]): string {
    if (key !== null) {
      const had = this.byKey.get(key);
      if (had) return had;
    }
    let name = pyName(hint);
    for (let n = 2; this.taken.has(name); n++) name = `${pyName(hint)}_${n}`;
    this.taken.add(name);
    if (key !== null) this.byKey.set(key, name);
    this.cols.push({ name, values });
    return name;
  }
}

/** The name of one of a series' arrays (`key` its field in the series). */
function arrayOf(D: DataSet, s: PySeries, key: string, values: readonly number[]): string {
  const field = s.src?.fields[key];
  const owner = s.trace ?? 'frame';
  if (field) {
    const idx = s.src?.idx;
    return D.add(`${field}|${idx ? idx.join(',') : '*'}`, idx ? `${field}_${owner}` : field, values);
  }
  return D.add(null, `${owner}_${key}`, values);
}

function numList(values: readonly number[], indent: string): string {
  const parts = values.map((v) => pyNum(v));
  const lines: string[] = [];
  let line = '';
  for (const p of parts) {
    if (line && line.length + p.length + 2 > 100) {
      lines.push(line);
      line = '';
    }
    line += line ? `, ${p}` : p;
  }
  if (line) lines.push(line);
  return lines.length <= 1 ? `[${lines[0] ?? ''}]` : `[\n${lines.map((l) => `${indent}    ${l},`).join('\n')}\n${indent}]`;
}

const csvNum = (v: number): string => (Number.isNaN(v) ? 'nan' : v === Infinity ? 'inf' : v === -Infinity ? '-inf' : String(v));

/** The data file: one column per array, a header of names, an empty cell past a shorter column's end. */
function csvOf(D: DataSet): string {
  const n = Math.max(0, ...D.cols.map((c) => c.values.length));
  const rows: string[] = [D.cols.map((c) => csvCell(c.name, ',')).join(',')];
  for (let i = 0; i < n; i++) rows.push(D.cols.map((c) => (i < c.values.length ? csvNum(c.values[i]) : '')).join(','));
  return `${rows.join('\r\n')}\r\n`;
}

interface Scale {
  k: number;
  lf: number;
}

/** matplotlib keywords of a look: colour, width, dash, marker, alpha (`lines`: a line's width and dash). */
function kw(look: PyLook, S: Scale, o: { lines?: boolean; markers?: boolean; colourKey?: string } = {}): string[] {
  const out = [`${o.colourKey ?? 'color'}=${pyColour(look.colour, '#000000')}`];
  if (o.lines) {
    if (look.width !== undefined) out.push(`linewidth=${r4(look.width * S.lf)}`);
    if (look.dash && look.dash.length) out.push(`linestyle=(0, (${look.dash.map((d) => r4(d * S.k)).join(', ')}))`);
  }
  if (o.markers && look.marker && look.marker !== 'none') {
    out.push(`marker=${pyStr(MARKERS[look.marker])}`);
    out.push(`markersize=${r4(2 * (look.markerSize ?? 3) * S.k)}`);
    if (look.marker === 'cross') out.push(`markeredgewidth=${r4(Math.max(0.5, (look.width ?? 1) * S.lf))}`);
  }
  if (look.alpha !== undefined && look.alpha !== 1) out.push(`alpha=${r4(look.alpha)}`);
  return out;
}

const labelKw = (s: PySeries): string[] => (s.label !== null ? [`label=${pyText(s.label)}`] : []);
const gidKw = (s: PySeries): string => `gid=${pyStr(s.id)}`;
const call = (head: string, args: string[]): string => {
  const one = `${head}(${args.join(', ')})`;
  return one.length <= 118 ? one : `${head}(\n    ${args.join(',\n    ')},\n)`;
};

function seriesLines(D: DataSet, s: PySeries, ax: string, S: Scale): string[] {
  const L: string[] = [];
  const both = (x: string, ys: string[], brk: readonly number[] | undefined) => {
    if (!brk || !brk.length) return [x, ...ys];
    const b = D.add(`breaks|${brk.join(',')}`, 'breaks', brk);
    return [`*split(${b}, ${x}, ${ys.join(', ')})`];
  };
  switch (s.kind) {
    case 'line': {
      const x = arrayOf(D, s, 'x', s.x);
      const y = arrayOf(D, s, 'y', s.y);
      L.push(call(`${ax}.plot`, [...both(x, [y], s.breaks), ...kw(s.look, S, { lines: true, markers: true }), ...labelKw(s), gidKw(s)]));
      break;
    }
    case 'points': {
      const x = arrayOf(D, s, 'x', s.x);
      const y = arrayOf(D, s, 'y', s.y);
      const tr = s.yAxes ? [`transform=${ax}.get_xaxis_transform()`] : [];
      L.push(call(`${ax}.plot`, [x, y, 'linestyle="none"', ...kw({ ...s.look, marker: s.look.marker ?? 'circle' }, S, { markers: true }), ...tr, ...labelKw(s), gidKw(s)]));
      break;
    }
    case 'step': {
      const y = arrayOf(D, s, 'y', s.y);
      const e = arrayOf(D, s, 'edges', s.edges);
      L.push(call(`${ax}.stairs`, [y, e, `fill=${s.fill ? 'True' : 'False'}`, 'linewidth=0', ...kw(s.look, S), ...labelKw(s), gidKw(s)]));
      break;
    }
    case 'bars': {
      if (s.hist) {
        const v = arrayOf(D, s, 'hist.values', s.hist.values);
        const e = arrayOf(D, s, 'hist.edges', s.hist.edges);
        L.push(call(`${ax}.hist`, [v, `bins=${e}`, 'linewidth=0', ...kw(s.look, S), ...labelKw(s), gidKw(s)]));
      } else {
        const x = arrayOf(D, s, 'x', s.x);
        const h = arrayOf(D, s, 'height', s.height);
        L.push(call(`${ax}.bar`, [x, h, `width=${pyNum(s.width)}`, `align=${pyStr(s.align)}`, 'linewidth=0', ...kw(s.look, S), ...labelKw(s), gidKw(s)]));
      }
      break;
    }
    case 'errorbar': {
      const x = arrayOf(D, s, 'x', s.x);
      const y = arrayOf(D, s, 'y', s.y);
      const e = arrayOf(D, s, 'err', s.err);
      const w = r4((s.look.width ?? 1) * S.lf);
      const args = [x, y, `yerr=${e}`, 'fmt="none"', `ecolor=${pyColour(s.look.colour, '#000000')}`, `elinewidth=${w}`, `capsize=${r4(2 * s.cap * S.k)}`, `capthick=${w}`];
      if (s.look.alpha !== undefined && s.look.alpha !== 1) args.push(`alpha=${r4(s.look.alpha)}`);
      L.push(call('eb = ' + `${ax}.errorbar`, [...args, ...labelKw(s)]));
      if (s.look.dash && s.look.dash.length) L.push(`eb.lines[2][0].set_linestyle((0, (${s.look.dash.map((d) => r4(d * S.k)).join(', ')})))`);
      L.push(`tag(eb, ${pyStr(s.id)})`);
      break;
    }
    case 'band': {
      const x = arrayOf(D, s, 'x', s.x);
      const y = arrayOf(D, s, 'y', s.y);
      const e = arrayOf(D, s, 'err', s.err);
      L.push(call(`${ax}.fill_between`, [...both(x, [`${y} - ${e}`, `${y} + ${e}`], s.breaks), 'linewidth=0', ...kw(s.look, S), ...labelKw(s), gidKw(s)]));
      break;
    }
    case 'hline':
    case 'vline': {
      const f = s.kind === 'hline' ? 'axhline' : 'axvline';
      const vs = s.kind === 'hline' ? s.y : s.x;
      vs.forEach((v, i) => L.push(call(`${ax}.${f}`, [pyNum(v), ...kw(s.look, S, { lines: true }), ...(i === 0 ? labelKw(s) : []), gidKw(s)])));
      break;
    }
    case 'vspan': {
      L.push(`for a, b in zip(${numList(s.x0, '')}, ${numList(s.x1, '')}):`);
      L.push(`    ${call(`${ax}.axvspan`, ['a', 'b', ...(s.yAxes ? [`ymin=${pyNum(s.yAxes[0])}`, `ymax=${pyNum(s.yAxes[1])}`] : []), 'linewidth=0', ...kw(s.look, S), ...labelKw(s), gidKw(s)])}`);
      break;
    }
    case 'hspan': {
      L.push(`for a, b in zip(${numList(s.y0, '')}, ${numList(s.y1, '')}):`);
      L.push(`    ${call(`${ax}.axhspan`, ['a', 'b', 'linewidth=0', ...kw(s.look, S), ...labelKw(s), gidKw(s)])}`);
      break;
    }
    case 'fill': {
      const x = arrayOf(D, s, 'x', s.x);
      const lo = arrayOf(D, s, 'lo', s.lo);
      const hi = arrayOf(D, s, 'hi', s.hi);
      L.push(call(`${ax}.fill_between`, [x, lo, hi, ...kw(s.look, S, { lines: true }), ...labelKw(s), gidKw(s)]));
      break;
    }
    case 'mesh': {
      const x = arrayOf(D, s, 'x', s.x);
      const rows = s.rows.map((r, k) => arrayOf(D, s, `rows.${k}`, r));
      const colours = `[${s.colours.map((c) => pyColour(c, '#888888')).join(', ')}]`;
      L.push(call('mesh', [ax, x, `[${rows.join(', ')}]`, colours, numList(s.bounds, ''), pyText(s.bar.label), numList(s.bar.ticks, ''), pyStr(s.id)]));
      break;
    }
    case 'text': {
      const coords = s.frame === 'axes' ? ['xycoords="axes fraction"'] : s.frame === 'xdata' ? [`xycoords=${ax}.get_xaxis_transform()`] : [];
      const off = s.dx || s.dy ? [`xytext=(${r4((s.dx ?? 0) * S.k)}, ${r4((s.dy ?? 0) * S.k)})`, 'textcoords="offset points"'] : [];
      const note = call(`${ax}.annotate`, [pyText(s.text), `(${pyNum(s.x)}, ${pyNum(s.y)})`, ...coords, ...off, `ha=${pyStr(s.ha)}`, `va=${pyStr(s.va)}`, `fontsize=${r4(s.size * S.k)}`, ...(s.bold ? ['fontweight="bold"'] : []), ...kw(s.look, S), gidKw(s)]);
      // E4c: fit_note puts it on the other side of its point, or a shorter form, when it runs out of its panel.
      // E4d: a text in a corner of its panel moves to a corner free of data (fit_corner); K18c (BL496): trying its
      // shorter forms too, and a point's label (`around`) moves to a side of its point free of data (fit_point).
      const alts = `[${(s.alt ?? []).map(pyText).join(', ')}]`;
      L.push(cornerText(s) ? `CORNER.append((${note}, ${alts}${s.over ? ', True' : ''}))` : s.around ? `POINT.append((${note}, ${s.around === 'stay' ? 1 : 4}, ${alts}${s.drop ? ', True' : ''}))` : s.alt?.length ? `FIT.append((${note}, ${alts}))` : note);
      break;
    }
  }
  return L;
}

function noteLines(n: PyNote, i: number, ax: string, S: Scale, bg: string): string[] {
  const c = pyColour(n.colour, '#1b2330');
  const fs = `fontsize=${r4(n.size * S.k)}`;
  const gid = `gid=${pyStr(`n${i}`)}`;
  if (n.kind === 'text')
    return [call(`${ax}.text`, [pyNum(n.x), pyNum(n.y), noteText(n.text), `color=${c}`, fs, 'va="center"', `bbox=dict(boxstyle="round,pad=0.3", facecolor=${pyColour(bg, '#ffffff')}, edgecolor=${c}, linewidth=${r4(S.lf)})`, 'clip_on=True', gid])];
  if (n.kind === 'arrow') {
    const tail = n.x2 !== undefined && n.y2 !== undefined ? [`xytext=(${pyNum(n.x2)}, ${pyNum(n.y2)})`] : ['xytext=(20, 20)', 'textcoords="offset points"'];
    return [call(`${ax}.annotate`, [noteText(n.text), `xy=(${pyNum(n.x)}, ${pyNum(n.y)})`, ...tail, `color=${c}`, fs, `arrowprops=dict(arrowstyle="->", color=${c}, linewidth=${r4(S.lf)})`, 'clip_on=True', gid])];
  }
  return [
    call(`${ax}.plot`, [`[${pyNum(n.x)}]`, `[${pyNum(n.y)}]`, 'linestyle="none"', 'marker="o"', 'markerfacecolor="none"', `markeredgecolor=${c}`, `markersize=${r4(10 * S.k)}`, 'clip_on=True', gid]),
    ...(n.text ? [markerLabel(n, ax, S, bg, c, fs, gid)] : []),
  ];
}

/**
 * A marker's label as the chart draws it (annotate.ts): a box with the text 6 units in from its left, at its dragged
 * offset or in the automatic place (10 right of and 26 above the point), joined to the point by a leader that is
 * dashed in the automatic place and solid once dragged (P7, the rule the FFT and the plotter share).
 */
function markerLabel(n: PyNote, ax: string, S: Scale, bg: string, c: string, fs: string, gid: string): string {
  const M = NOTE_LOOK.marker;
  const dragged = n.dx !== undefined && n.dy !== undefined;
  const bx = dragged ? (n.dx as number) : M.gapX;
  const by = dragged ? (n.dy as number) : -M.boxH - M.gapY;
  const lw = r4(M.leader * S.lf);
  const style = dragged ? '"-"' : `(0, (${M.dash.map((d) => r4(d * S.k)).join(', ')}))`;
  const label = call(`${ax}.annotate`, [
    noteText(n.text), `(${pyNum(n.x)}, ${pyNum(n.y)})`, `xytext=(${r4((bx + M.padX) * S.k)}, ${r4(-(by + M.boxH / 2) * S.k)})`, 'textcoords="offset points"',
    'ha="left"', 'va="center"', `color=${c}`, fs,
    `bbox=dict(boxstyle="round,pad=0.3", facecolor=${pyColour(bg, '#ffffff')}, edgecolor=${c}, linewidth=${lw})`,
    `arrowprops=dict(arrowstyle="-", color=${c}, linewidth=${lw}, linestyle=${style}, shrinkA=0, shrinkB=0)`, 'clip_on=True', gid,
  ]);
  return dragged ? label : `MARK.append(${label})`;
}

function axesLines(p: PyPanel, ax: string): string[] {
  const L: string[] = [];
  if (p.xLog) L.push(`${ax}.set_xscale("log")`);
  if (p.yLog) L.push(`${ax}.set_yscale("log")`);
  L.push(`${ax}.set_xlim(${pyNum(p.xLim[0])}, ${pyNum(p.xLim[1])})`);
  L.push(`${ax}.set_ylim(${pyNum(p.yLim[0])}, ${pyNum(p.yLim[1])})`);
  if (p.xLabel !== null) L.push(`${ax}.set_xlabel(${pyText(p.xLabel)})`);
  L.push(`${ax}.set_ylabel(${pyText(p.yLabel)})`);
  if (p.xCategories) L.push(`${ax}.set_xticks(${numList(p.xCategories.at, '')}, [${p.xCategories.labels.map(pyText).join(', ')}])`);
  else if (p.xTime === 'seconds') L.push(`${ax}.xaxis.set_major_formatter(seconds())`);
  else if (p.xTime) L.push(`${ax}.xaxis.set_major_locator(Clock())`, `${ax}.xaxis.set_major_formatter(clock(${p.xTime === 'clock-utc' ? 'True' : 'False'}))`);
  else if (p.xInteger && !p.xLog) L.push(`${ax}.xaxis.set_major_locator(ticker.MaxNLocator(nbins="auto", integer=True))`);
  if (p.yCategories) L.push(`${ax}.set_yticks(${numList(p.yCategories.at, '')}, [${p.yCategories.labels.map(pyText).join(', ')}])`, `${ax}.grid(False)`);
  if (p.yExp) L.push(`${ax}.yaxis.set_major_formatter(si(${p.yExp}))`);
  if (!p.xCategories) L.push(`${ax}.minorticks_on()`);
  if (p.yCategories) L.push(`${ax}.yaxis.set_minor_locator(ticker.NullLocator())`);
  return L;
}

/** E3 (D86): the look's grid, spines and tick direction on a panel (a categorical y keeps no grid, as the chart). */
function lookLines(p: PyPanel, ax: string, L: PyFigureLook, S: Scale): string[] {
  const out: string[] = [];
  if (L.grid && !p.yCategories) {
    if (L.grid === 'none') out.push(`${ax}.grid(False, which="both")`);
    else
      out.push(
        `${ax}.grid(True, which="major")`,
        L.grid === 'minor' ? `${ax}.grid(True, which="minor", color=${pyColour(L.gridMinor, '#eef0f4')}, linewidth=${r4(0.6 * S.lf)})` : `${ax}.grid(False, which="minor")`
      );
  }
  if (L.frame === 'axes') out.push(`${ax}.spines[["top", "right"]].set_visible(False)`);
  else if (L.frame === 'none') out.push(`${ax}.spines[:].set_visible(False)`);
  if (L.ticks) {
    const m = L.ticks === 'in' && L.frame === 'box' ? 'True' : 'False';
    out.push(`${ax}.tick_params(which="both", direction="${L.ticks}", top=${m}, right=${m})`);
  }
  return out;
}

/** The setup's font: STIX, or matplotlib's Computer Modern for the CMU preset. */
const fontOf = (setup: ExportSetup) => (setup.pubFont === 'cmu' ? { serif: 'cmr10', math: 'cm', name: 'Computer Modern (cmr10)' } : { serif: 'STIXGeneral', math: 'stix', name: 'STIX' });

/** The matplotlib script of `fig` at `setup`, with its data file when the data do not fit in it. */
export function pythonScript(fig: PyFigure, setup: ExportSetup, o: PythonOptions = {}): PythonFile {
  const was = CMU;
  CMU = setup.pubFont === 'cmu';
  try {
    return writeScript(fig, setup, o);
  } finally {
    CMU = was;
  }
}

function writeScript(fig: PyFigure, setup: ExportSetup, o: PythonOptions): PythonFile {
  const stem = (o.stem ?? 'inl_figure').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^[._-]+/, '') || 'inl_figure';
  const lay = setupLayout(setup, fig.width / fig.height);
  // A text size: the tick text at it. The Default (none): a fortieth of the width, 9–18 pt (18 pt on its 10 in), so
  // the figure reads beside the IEEE ones (P6a's 7.5–10 pt read as tiny on the contact sheet).
  const k = setup.textPt !== null ? setup.textPt / fig.tickSize : Math.min(18, Math.max(9, lay.widthPt / DEFAULT_TEXT_SHARE)) / fig.tickSize;
  let widest = 0;
  for (const p of fig.panels) for (const s of p.series) if (s.trace !== null && s.look.width !== undefined && (s.kind === 'line' || s.kind === 'hline' || s.kind === 'vline' || s.kind === 'errorbar' || s.kind === 'fill')) widest = Math.max(widest, s.look.width);
  const lf = setup.lineWidthPt !== null && widest > 0 ? setup.lineWidthPt / widest : k;
  const S: Scale = { k, lf };
  const font = fontOf(setup);
  const th = fig.frame;
  const widthIn = lay.widthPt / 72;
  const heightIn = lay.heightPt / 72;

  const D = new DataSet();
  const axName = new Map<string, string>();
  for (const p of fig.panels) {
    let name = `ax_${pyName(p.id).replace(/_data$/, '')}`;
    while ([...axName.values()].includes(name)) name += '_';
    axName.set(p.id, name);
  }
  const body: string[] = [];
  const n = fig.panels.length;
  const shared = n > 1 && fig.panels.slice(1).every((p) => p.xFrom === fig.panels[0].id);
  const axes = fig.panels.map((p) => axName.get(p.id) as string);
  const shares = fig.panels.map((p) => r4(p.share / fig.panels.reduce((a, q) => a + q.share, 0)));
  if (fig.grid) {
    // Panels in a grid (the pair side by side over its common mode): a row as high as its highest panel. Not shared:
    // each panel's limits are set, and a shared locator would space the narrow panels' ticks for the wide one.
    const g = fig.grid;
    const rowH = Array.from({ length: g.rows }, (_, r) => Math.max(...g.cells.filter((c) => c.row === r).map((c) => fig.panels.find((p) => p.id === c.panel)?.share ?? 1)));
    body.push('fig = plt.figure(figsize=(W_IN, H_IN), layout="constrained")', `gs = fig.add_gridspec(${g.rows}, ${g.cols}, height_ratios=[${rowH.map(r4).join(', ')}])`);
    for (const c of g.cells) {
      const p = fig.panels.find((q) => q.id === c.panel);
      if (!p) continue;
      const span = c.colSpan && c.colSpan > 1 ? `${c.col}:${c.col + c.colSpan}` : String(c.col);
      body.push(`${axName.get(p.id)} = fig.add_subplot(gs[${c.row}, ${span}])`);
    }
  } else if (n === 1) body.push(`fig, ${axes[0]} = plt.subplots(figsize=(W_IN, H_IN), layout="constrained")`);
  else body.push(`fig, (${axes.join(', ')}) = plt.subplots(${n}, 1, sharex=${shared ? 'True' : 'False'}, height_ratios=[${shares.join(', ')}], figsize=(W_IN, H_IN), layout="constrained")`);
  // K26b (BL897): panels that share x with another (a drift model's g with its o in a stack of parts each on its own
  // clock) share it here too, the upper one's tick labels left to the lower one.
  if (!fig.grid && n > 1 && !shared) fig.panels.forEach((p, i) => {
    const j = p.xFrom ? fig.panels.findIndex((q) => q.id === p.xFrom) : -1;
    if (j >= 0 && j !== i) body.push(`${axes[i]}.sharex(${axes[j]})`, `${axes[j]}.tick_params(labelbottom=False)`);
  });
  body.push(`PANELS = [${axes.join(', ')}]`);
  // K19a (BL488): every panel's title (a stack's letters (a), (b) over each of its charts), at its left.
  fig.panels.forEach((p, i) => {
    if (p.title) body.push(`${axes[i]}.set_title(${pyText(p.title)}, loc="left", fontsize=${r4(11 * k)}, fontweight="bold")`);
  });
  const look = fig.look;
  // E3: the figure's title over everything, a legend above the panels under it (constrained layout).
  if (look?.title) body.push(`fig.suptitle(${pyText(look.title)}, fontsize=${r4(12 * (look.titleScale ?? 1) * k)})`);
  const fits = fig.panels.some((p) => p.series.some((s) => s.kind === 'text' && !!s.alt?.length && !cornerText(s) && !s.around));
  const corners = fig.panels.some((p) => p.series.some((s) => s.kind === 'text' && cornerText(s)));
  const points = fig.panels.some((p) => p.series.some((s) => s.kind === 'text' && !!s.around && !cornerText(s)));
  if (fits) body.push('FIT = []');
  if (corners) body.push('CORNER = []');
  if (points) body.push('POINT = []');
  const marks = fig.notes.some((nt) => nt.kind === 'marker' && !!nt.text && (nt.dx === undefined || nt.dy === undefined) && axName.has(nt.panel));
  if (marks) body.push('MARK = []');
  const again = [...(corners ? ['for t, *how in CORNER:', '    fit_corner(t, *how)'] : []), ...(points ? ['for t, *how in POINT:', '    fit_point(t, *how)'] : []), ...(marks ? ['for t in MARK:', '    fit_mark(t)'] : [])];
  for (const p of fig.panels) {
    const ax = axName.get(p.id) as string;
    body.push('', `# Panel ${p.id.replace(/[^A-Za-z0-9_:-]/g, '')}`);
    for (const s of p.series) body.push(...seriesLines(D, s, ax, S));
    body.push(...axesLines(p, ax));
    if (look) body.push(...lookLines(p, ax, look, S));
  }
  fig.notes.forEach((nt, i) => {
    const ax = axName.get(nt.panel);
    if (ax) body.push(...noteLines(nt, i, ax, S, th.plot));
  });
  const legendAx = fig.legend ? fig.panels.findIndex((p) => p.id === fig.legend!.panel) : -1;
  body.push('', `fit_labels(${r4(fig.tickSize * k)})`, ...(fits ? ['for t, alts in FIT:', '    fit_note(t, alts)'] : []), ...again, 'LEGEND = None');
  if (fig.legend && legendAx >= 0) {
    const lg = fig.legend;
    const outside = lg.loc === 'outside right' || lg.loc === 'below';
    const more = lg.ncols !== undefined || lg.frameon !== undefined || lg.keep ? `, ${lg.ncols ?? 1}, ${lg.frameon === false ? 'False' : 'True'}${lg.keep ? ', True' : ''}` : '';
    body.push(
      outside ? `# The legend ${lg.loc === 'below' ? 'below' : 'right of'} the panels.` : '# The legend over every panel, where it covers no data (else above the top panel).',
      'handles, labels = [], []',
      'for a in PANELS:',
      '    h, l = a.get_legend_handles_labels()',
      '    handles += h',
      '    labels += l',
      ...(outside
        ? [`LEGEND = fig.legend(handles, labels, loc=${pyStr(lg.loc === 'below' ? 'outside lower center' : 'outside right upper')}, ncols=${lg.ncols ?? 1}, frameon=${lg.frameon === false ? 'False' : 'True'})`, 'LEGEND.outside = True']
        : lg.places
          ? [`LEGEND = place_stack_legend([${lg.places.map((q) => `(${axName.get(q.panel)}, ${pyStr(q.loc)})`).join(', ')}], handles, labels, ${lg.ncols ?? 1}, ${lg.frameon === false ? 'False' : 'True'})`]
          : [`LEGEND = place_legend(${axes[legendAx]}, handles, labels, ${pyStr(lg.loc)}${more})`])
    );
    // K18c (BL496): the y labels, the corner texts and the points' labels once more with the legend placed: a legend
    // above or beside the panels makes them smaller, and the texts keep clear of the legend too.
    body.push('# The y labels and the texts again, the legend placed (it may have made the panels smaller).', `fit_labels(${r4(fig.tickSize * k)})`, ...again);
  }

  // K26b (BL897): parts each on its own x axis (a stack apart) have the corner a y tick label at the bottom meets the x
  // tick labels in: such a y label is left out, as the drawn figure's frame does.
  if (!fig.grid && n > 1 && !shared) body.push('fig.canvas.draw()', 'for ax in PANELS:', '    xs = [t.get_window_extent() for t in ax.get_xticklabels() if t.get_visible() and t.get_text().strip()]', '    for t in ax.get_yticklabels():', '        if t.get_visible() and t.get_text().strip() and any(t.get_window_extent().overlaps(e) for e in xs):', '            t.set_visible(False)');
  const all = fig.panels.flatMap((p) => p.series);
  const uses = { time: fig.panels.some((p) => !!p.xTime), mesh: all.some((s) => s.kind === 'mesh'), stack: !!fig.legend?.places };
  const dataIds = all.filter((s) => DATA_KINDS.has(s.kind)).map((s) => s.id);
  // K18c (BL452): the script in parts, so the session script (pySession.ts) can put every figure in one file.
  const intro = [
    `# ${o.title ? mplLabelComment(o.title) : `INL & DNL analyser: the ${fig.kind} chart`}, as matplotlib code.`,
    `# Preset: ${r4(widthIn)} x ${r4(heightIn)} in, text ${r4(fig.tickSize * k)} pt, ${font.name}, PNG at ${lay.dpi} DPI.`,
    `# Made by the INL & DNL analyser (https://yotasage.github.io/inl-dnl/main). Needs Python 3 with numpy and matplotlib;`,
    `# saves ${stem}.pdf and ${stem}.png beside this file.`,
  ];
  const imports = [
    'import os',
    '',
    'import matplotlib',
    'import matplotlib.pyplot as plt',
    'import numpy as np',
    'from matplotlib import ticker',
    '',
  ];
  const consts = [
    `W_IN, H_IN = ${pyNum(widthIn)}, ${pyNum(heightIn)}`,
    `DPI = ${lay.dpi}`,
  ];
  const rc = [
    'plt.rcParams.update({',
    '    "font.family": "serif",',
    `    "font.serif": [${pyStr(font.serif)}, "DejaVu Serif"],`,
    `    "mathtext.fontset": ${pyStr(font.math)},`,
    `    "font.size": ${r4(fig.tickSize * k)},`,
    `    "axes.labelsize": ${r4(fig.labelSize * (fig.look?.labelScale ?? 1) * k)},`,
    `    "xtick.labelsize": ${r4(fig.tickSize * k)},`,
    `    "ytick.labelsize": ${r4(fig.tickSize * k)},`,
    `    "legend.fontsize": ${r4(fig.tickSize * k)},`,
    `    "lines.linewidth": ${r4((widest || 1.5) * lf)},`,
    '    "lines.scale_dashes": False,',
    `    "axes.linewidth": ${r4(lf)},`,
    `    "xtick.major.width": ${r4(lf)},`,
    `    "ytick.major.width": ${r4(lf)},`,
    `    "xtick.minor.width": ${r4(0.75 * lf)},`,
    `    "ytick.minor.width": ${r4(0.75 * lf)},`,
    `    "xtick.major.size": ${r4(4 * k)},`,
    `    "ytick.major.size": ${r4(4 * k)},`,
    `    "xtick.minor.size": ${r4(2.5 * k)},`,
    `    "ytick.minor.size": ${r4(2.5 * k)},`,
    `    "figure.facecolor": ${pyColour(th.bg, '#ffffff')},`,
    `    "savefig.facecolor": ${pyColour(th.bg, '#ffffff')},`,
    `    "axes.facecolor": ${pyColour(th.plot, '#ffffff')},`,
    `    "axes.edgecolor": ${pyColour(fig.look?.frame ? th.ink : th.axis, '#8a93a3')},`,
    `    "axes.labelcolor": ${pyColour(th.ink2, '#526075')},`,
    `    "text.color": ${pyColour(th.ink, '#1b2330')},`,
    `    "xtick.color": ${pyColour(fig.look?.frame ? th.ink : th.axis, '#8a93a3')},`,
    `    "ytick.color": ${pyColour(fig.look?.frame ? th.ink : th.axis, '#8a93a3')},`,
    `    "xtick.labelcolor": ${pyColour(th.ink2, '#526075')},`,
    `    "ytick.labelcolor": ${pyColour(th.ink2, '#526075')},`,
    '    "axes.grid": True,',
    '    "axes.axisbelow": True,',
    `    "grid.color": ${pyColour(th.grid, '#dfe3ea')},`,
    `    "grid.linewidth": ${r4(0.75 * lf)},`,
    '    "axes.formatter.useoffset": False,',
    '    "axes.formatter.use_mathtext": True,',
    '    "legend.frameon": True,',
    '    "legend.framealpha": 1,',
    '    "legend.fancybox": False,',
    `    "legend.edgecolor": ${pyColour(th.grid, '#dfe3ea')},`,
    '    "pdf.fonttype": 42,',
    '    "svg.fonttype": "none",',
    '})',
  ];
  const helpers = [
    'def split(breaks, *cols):',
    '    """The columns with NaN put before each break (a missing code), so lines and bands do not cross it."""',
    '    i = np.asarray(breaks, dtype=int)',
    '    return [np.insert(np.asarray(c, dtype=float), i, np.nan) for c in cols]',
    '',
    '',
    'def si(power):',
    '    """Tick labels in units of 10**power (the SI prefix is in the axis label)."""',
    '    scale = 10.0 ** -power',
    '    return ticker.FuncFormatter(lambda v, _: f"{v * scale:g}")',
    '',
    '',
    'def tag(container, gid):',
    '    """Names every part of an error bar (the check run finds the artists by name)."""',
    '    for part in container.get_children():',
    '        part.set_gid(gid)',
    '',
    ...(uses.time ? [TIME_HELPER.trimEnd(), ''] : []),
    ...(uses.mesh ? [MESH_HELPER.trimEnd(), ''] : []),
    LEGEND_HELPER.trimEnd(),
    ...(uses.stack ? ['', STACK_LEGEND_HELPER.trimEnd()] : []),
  ];
  const set = (ids: string[]) => (ids.length ? `{${ids.map((id) => pyStr(id)).join(', ')}}` : 'set()');
  // K28 (BL820): the guide lines, and the texts kept clear of them too.
  const dataLine = `DATA = {${dataIds.map((id) => pyStr(id)).join(', ')}}\nGUIDES = ${set(all.filter((s) => s.kind === 'hline').map((s) => s.id))}\nOVER = ${set(all.filter((s) => s.kind === 'text' && !!s.over).map((s) => s.id))}`;
  const head = [...intro, ...imports, 'HERE = os.path.dirname(os.path.abspath(__file__))', ...consts, '', ...rc, '', '', ...helpers, '', '', '# The artists that are data (the legend keeps clear of them).', dataLine, ''];

  const tail = ['', 'fig.savefig(os.path.join(HERE, ' + pyStr(`${stem}.pdf`) + '))', 'fig.savefig(os.path.join(HERE, ' + pyStr(`${stem}.png`) + '), dpi=DPI)', CHECK.trimEnd(), ''];

  const embedded = D.cols.map((c) => `${c.name} = np.array(${numList(c.values, '')})`);
  const parts: PyParts = { intro, consts, rc, uses, dataLine, data: embedded, body, stem };
  const csvName = `${stem}_data.csv`;
  const limit = o.embedLimit ?? EMBED_LIMIT;
  const text = (data: string[]) => [...head, '', '# The data', ...data, '', ...body, ...tail].join('\n');
  const inline = text(embedded);
  if (limit > 0 && new TextEncoder().encode(inline).length < limit) return { script: inline, csv: null, csvName: null, stem, widthIn, heightIn, dpi: lay.dpi, pngW: lay.pngW, pngH: lay.pngH, ptPerUnit: k, linePt: lf, parts };
  const fromCsv = [
    '',
    'def read_data(path):',
    '    """The columns of the data file (an empty cell ends a shorter column)."""',
    '    import csv',
    '    with open(path, newline="") as f:',
    '        rows = list(csv.reader(f))',
    '    return {name: np.array([float(r[j]) for r in rows[1:] if j < len(r) and r[j] != ""]) for j, name in enumerate(rows[0])}',
    '',
    '',
    `D = read_data(os.path.join(HERE, ${pyStr(csvName)}))`,
    ...D.cols.map((c) => `${c.name} = D[${pyStr(c.name)}]`),
  ];
  return { script: text(fromCsv), csv: csvOf(D), csvName, stem, widthIn, heightIn, dpi: lay.dpi, pngW: lay.pngW, pngH: lay.pngH, ptPerUnit: k, linePt: lf, parts };
}

/** A title in a `#` comment: one line, no control characters. */
function mplLabelComment(t: string): string {
  const plain = Array.from(t, (ch) => {
    const c = ch.codePointAt(0) as number;
    return c < 0x20 || (c >= 0x7f && c <= 0x9f) || c === 0x2028 || c === 0x2029 ? ' ' : ch;
  }).join('');
  return plain.slice(0, 200);
}
