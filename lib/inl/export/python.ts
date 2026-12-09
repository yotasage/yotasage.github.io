/**
 * P6a (D55): one `PyFigure` (lib/inl/export/pyspec/) as a matplotlib script at an `ExportSetup` of the plotter's
 * presets (lib/plotter/exportPresets.ts, imported unchanged): the figure's size in inches, the text at the preset's
 * points (`ptPerUnit = textPt / 10`, the charts' tick text being 10 units; without one (the Default) the chart at the
 * preset's width, 0.75–1 pt a unit), the widest trace's line at the preset's width and the others in proportion, STIX
 * (`STIXGeneral`, mathtext `stix`) or, for the thesis preset's CMU, matplotlib's own `cmr10` (mathtext `cm`), both
 * shipped with matplotlib; `savefig` to PDF and to PNG at the preset's DPI (lowered as the drawn PNG is, past 8192 px).
 *
 * The data are numpy arrays written at full precision through lib/plotter/escape.ts' `pyNum` while the script stays
 * under `EMBED_LIMIT` bytes, else read from `<stem>_data.csv` beside it (one column per array; an empty cell ends a
 * shorter column). Every string reaches the script through `pyStr` (text through `mplText` first, so a `$` stays a
 * dollar) and every colour through `pyColour`; array names are made from field and trace ids and checked.
 *
 * With `INL_PY_CHECK=1` in its environment the script also prints one line `INL_PY_CHECK {json}`: the figure's size,
 * each axes' limits, scales and labels, the legend's texts, and every artist it drew with its data and look, found by
 * the series' ids (`gid`); scripts/harness/inl/check-py.mjs compares them with the spec.
 */
import { csvCell, mplText, pyColour, pyNum, pyStr } from '../../plotter/escape';
import { setupLayout, type ExportSetup } from '../../plotter/exportPresets';
import type { MarkerShape } from '../../plotter/types';
import type { PyFigure, PyLook, PyNote, PyPanel, PySeries } from './pyspec/types';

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
}

const MARKERS: Record<Exclude<MarkerShape, 'none'>, string> = { circle: 'o', square: 's', triangle: '^', diamond: 'D', cross: 'x' };
const KEYWORDS = new Set(
  'False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield'.split(' ')
);
/** Names the script itself uses. */
const RESERVED = new Set(['np', 'plt', 'ticker', 'os', 'fig', 'axs', 'HERE', 'DPI', 'W_IN', 'H_IN', 'D', 'split', 'si', 'tag', 'read_data', 'handles', 'labels', 'eb', 'a', 'b', 'v', 'h', 'l']);

/** A Python identifier from an id (`stepCode` → `step_code`, `poly:2` → `poly_2`). */
export function pyName(id: string): string {
  let s = id.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
  if (!s) s = 'data';
  if (/^[0-9]/.test(s)) s = `v_${s}`;
  if (KEYWORDS.has(s) || RESERVED.has(s) || s.startsWith('ax_')) s = `${s}_data`;
  return s;
}

/** A label for matplotlib: `$` kept a dollar; a leading `_` (which hides a legend entry) after a space. */
const mplLabel = (t: string): string => mplText(t.startsWith('_') ? ` ${t}` : t);
const pyText = (t: string): string => pyStr(mplLabel(t));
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
      L.push(`    ${call(`${ax}.axvspan`, ['a', 'b', 'linewidth=0', ...kw(s.look, S), ...labelKw(s), gidKw(s)])}`);
      break;
    }
    case 'text': {
      const coords = s.frame === 'axes' ? ['xycoords="axes fraction"'] : s.frame === 'xdata' ? [`xycoords=${ax}.get_xaxis_transform()`] : [];
      const off = s.dx || s.dy ? [`xytext=(${r4((s.dx ?? 0) * S.k)}, ${r4((s.dy ?? 0) * S.k)})`, 'textcoords="offset points"'] : [];
      L.push(call(`${ax}.annotate`, [pyText(s.text), `(${pyNum(s.x)}, ${pyNum(s.y)})`, ...coords, ...off, `ha=${pyStr(s.ha)}`, `va=${pyStr(s.va)}`, `fontsize=${r4(s.size * S.k)}`, ...(s.bold ? ['fontweight="bold"'] : []), ...kw(s.look, S), gidKw(s)]));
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
    return [call(`${ax}.text`, [pyNum(n.x), pyNum(n.y), pyText(n.text), `color=${c}`, fs, 'va="center"', `bbox=dict(boxstyle="round,pad=0.3", facecolor=${pyColour(bg, '#ffffff')}, edgecolor=${c}, linewidth=${r4(S.lf)})`, gid])];
  if (n.kind === 'arrow') {
    const tail = n.x2 !== undefined && n.y2 !== undefined ? [`xytext=(${pyNum(n.x2)}, ${pyNum(n.y2)})`] : ['xytext=(20, 20)', 'textcoords="offset points"'];
    return [call(`${ax}.annotate`, [pyText(n.text), `xy=(${pyNum(n.x)}, ${pyNum(n.y)})`, ...tail, `color=${c}`, fs, `arrowprops=dict(arrowstyle="->", color=${c}, linewidth=${r4(S.lf)})`, gid])];
  }
  return [
    call(`${ax}.plot`, [`[${pyNum(n.x)}]`, `[${pyNum(n.y)}]`, 'linestyle="none"', 'marker="o"', 'markerfacecolor="none"', `markeredgecolor=${c}`, `markersize=${r4(10 * S.k)}`, gid]),
    ...(n.text ? [call(`${ax}.annotate`, [pyText(n.text), `(${pyNum(n.x)}, ${pyNum(n.y)})`, 'xytext=(6, 6)', 'textcoords="offset points"', `color=${c}`, fs, gid])] : []),
  ];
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
  else if (p.xInteger && !p.xLog) L.push(`${ax}.xaxis.set_major_locator(ticker.MaxNLocator(integer=True))`);
  if (p.yExp) L.push(`${ax}.yaxis.set_major_formatter(si(${p.yExp}))`);
  if (!p.xCategories) L.push(`${ax}.minorticks_on()`);
  return L;
}

const CHECK = `
if os.environ.get("INL_PY_CHECK") == "1":
    # The check run (scripts/harness/inl/check-py.mjs): every artist drawn, with its data and look, as one JSON line.
    import json
    import math
    from matplotlib.colors import to_hex

    def nums(v):
        return [float(a) if math.isfinite(a) else repr(float(a)) for a in np.ravel(np.asarray(v, dtype=float))]

    def n1(v):
        return None if v is None else float(v) if math.isfinite(float(v)) else repr(float(v))

    def colour(c):
        return to_hex(c, keep_alpha=True)

    def artist(a):
        out = {"gid": a.get_gid(), "type": type(a).__name__, "axes": fig.axes.index(a.axes) if a.axes in fig.axes else -1, "alpha": n1(a.get_alpha())}
        if isinstance(a, matplotlib.lines.Line2D):
            dash = a._dash_pattern
            out.update(x=nums(a.get_xdata()), y=nums(a.get_ydata()), color=colour(a.get_color()), lw=n1(a.get_linewidth()),
                       dash=None if dash[1] is None else [float(d) for d in dash[1]], marker=str(a.get_marker()), ms=n1(a.get_markersize()),
                       label=a.get_label(), data=a.get_transform() == a.axes.transData)
        elif isinstance(a, matplotlib.patches.StepPatch):
            values, edges, _ = a.get_data()
            out.update(y=nums(values), edges=nums(edges), color=colour(a.get_facecolor()), label=a.get_label())
        elif isinstance(a, matplotlib.patches.Rectangle):
            out.update(x=n1(a.get_x()), y=n1(a.get_y()), w=n1(a.get_width()), h=n1(a.get_height()), color=colour(a.get_facecolor()), label=a.get_label())
        elif isinstance(a, matplotlib.patches.Polygon):
            out.update(xy=[nums(p) for p in a.get_xy()], color=colour(a.get_facecolor()), label=a.get_label())
        elif isinstance(a, matplotlib.collections.LineCollection):
            out.update(segments=[[nums(p) for p in s] for s in a.get_segments()], color=colour(a.get_color()[0]), lw=n1(a.get_linewidth()[0]),
                       dash=[None if d[1] is None else [float(v) for v in d[1]] for d in a.get_linestyle()][0], label=a.get_label())
        elif isinstance(a, matplotlib.collections.PolyCollection):
            out.update(paths=[[nums(p) for p in path.vertices] for path in a.get_paths()], color=colour(a.get_facecolor()[0]), label=a.get_label())
        elif isinstance(a, matplotlib.text.Text):
            xy = a.xy if isinstance(a, matplotlib.text.Annotation) else a.get_position()
            out.update(text=a.get_text(), xy=nums(xy), color=colour(a.get_color()), size=n1(a.get_fontsize()), weight=str(a.get_fontweight()))
        return out

    print("INL_PY_CHECK " + json.dumps({
        "size": [float(v) for v in fig.get_size_inches()],
        "dpi": DPI,
        "axes": [{"xlim": nums(ax.get_xlim()), "ylim": nums(ax.get_ylim()), "xscale": ax.get_xscale(), "yscale": ax.get_yscale(),
                  "xlabel": ax.get_xlabel(), "ylabel": ax.get_ylabel(),
                  "legend": [t.get_text() for t in ax.get_legend().get_texts()] if ax.get_legend() else None} for ax in fig.axes],
        "artists": [artist(a) for a in fig.findobj(lambda a: a.get_gid() is not None and a is not fig)],
        "font": plt.rcParams["font.serif"][0],
    }))
`;

/** The setup's font: STIX, or matplotlib's Computer Modern for the CMU preset. */
const fontOf = (setup: ExportSetup) => (setup.pubFont === 'cmu' ? { serif: 'cmr10', math: 'cm', name: 'Computer Modern (cmr10)' } : { serif: 'STIXGeneral', math: 'stix', name: 'STIX' });

/** The matplotlib script of `fig` at `setup`, with its data file when the data do not fit in it. */
export function pythonScript(fig: PyFigure, setup: ExportSetup, o: PythonOptions = {}): PythonFile {
  const stem = (o.stem ?? 'inl_figure').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^[._-]+/, '') || 'inl_figure';
  const lay = setupLayout(setup, fig.width / fig.height);
  // A text size: the tick text at it. The Default (none): the chart at the preset's width, its text 7.5–10 pt.
  const k = setup.textPt !== null ? setup.textPt / fig.tickSize : Math.min(1, Math.max(0.75, lay.widthPt / fig.width));
  let widest = 0;
  for (const p of fig.panels) for (const s of p.series) if (s.trace !== null && s.look.width !== undefined && (s.kind === 'line' || s.kind === 'hline' || s.kind === 'vline' || s.kind === 'errorbar')) widest = Math.max(widest, s.look.width);
  const lf = setup.lineWidthPt !== null && widest > 0 ? setup.lineWidthPt / widest : k;
  const S: Scale = { k, lf };
  const font = fontOf(setup);
  const th = fig.frame;
  const widthIn = lay.widthPt / 72;
  const heightIn = lay.heightPt / 72;

  const D = new DataSet();
  const axName = new Map(fig.panels.map((p) => [p.id, `ax_${pyName(p.id).replace(/_data$/, '')}`]));
  const body: string[] = [];
  const n = fig.panels.length;
  const shared = n > 1 && fig.panels.slice(1).every((p) => p.xFrom === fig.panels[0].id);
  const axes = fig.panels.map((p) => axName.get(p.id) as string);
  const shares = fig.panels.map((p) => r4(p.share / fig.panels.reduce((a, q) => a + q.share, 0)));
  if (n === 1) body.push(`fig, ${axes[0]} = plt.subplots(figsize=(W_IN, H_IN), layout="constrained")`);
  else body.push(`fig, (${axes.join(', ')}) = plt.subplots(${n}, 1, sharex=${shared ? 'True' : 'False'}, height_ratios=[${shares.join(', ')}], figsize=(W_IN, H_IN), layout="constrained")`);
  for (const p of fig.panels) {
    const ax = axName.get(p.id) as string;
    body.push('', `# Panel ${p.id.replace(/[^A-Za-z0-9_:-]/g, '')}`);
    for (const s of p.series) body.push(...seriesLines(D, s, ax, S));
    body.push(...axesLines(p, ax));
  }
  fig.notes.forEach((nt, i) => {
    const ax = axName.get(nt.panel);
    if (ax) body.push(...noteLines(nt, i, ax, S, th.plot));
  });
  if (fig.legend) {
    const ax = axName.get(fig.legend.panel) as string;
    body.push('');
    if (n === 1) body.push(`${ax}.legend(loc=${pyStr(fig.legend.loc)})`);
    else
      body.push(
        'handles, labels = [], []',
        'for a in fig.axes:',
        '    h, l = a.get_legend_handles_labels()',
        '    handles += h',
        '    labels += l',
        `${ax}.legend(handles, labels, loc=${pyStr(fig.legend.loc)})`
      );
  }

  const head = [
    `# ${o.title ? mplLabelComment(o.title) : `INL & DNL analyser: the ${fig.kind} chart`}, as matplotlib code.`,
    `# Preset: ${r4(widthIn)} x ${r4(heightIn)} in, text ${r4(fig.tickSize * k)} pt, ${font.name}, PNG at ${lay.dpi} DPI.`,
    `# Made by the INL & DNL analyser (https://yotasage.github.io/inl-dnl/main). Needs Python 3 with numpy and matplotlib;`,
    `# saves ${stem}.pdf and ${stem}.png beside this file.`,
    'import os',
    '',
    'import matplotlib',
    'import matplotlib.pyplot as plt',
    'import numpy as np',
    'from matplotlib import ticker',
    '',
    'HERE = os.path.dirname(os.path.abspath(__file__))',
    `W_IN, H_IN = ${pyNum(widthIn)}, ${pyNum(heightIn)}`,
    `DPI = ${lay.dpi}`,
    '',
    'plt.rcParams.update({',
    '    "font.family": "serif",',
    `    "font.serif": [${pyStr(font.serif)}, "DejaVu Serif"],`,
    `    "mathtext.fontset": ${pyStr(font.math)},`,
    `    "font.size": ${r4(fig.tickSize * k)},`,
    `    "axes.labelsize": ${r4(fig.labelSize * k)},`,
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
    `    "axes.edgecolor": ${pyColour(th.axis, '#8a93a3')},`,
    `    "axes.labelcolor": ${pyColour(th.ink2, '#526075')},`,
    `    "text.color": ${pyColour(th.ink, '#1b2330')},`,
    `    "xtick.color": ${pyColour(th.axis, '#8a93a3')},`,
    `    "ytick.color": ${pyColour(th.axis, '#8a93a3')},`,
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
    '',
    '',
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
  ];

  const tail = ['', 'fig.savefig(os.path.join(HERE, ' + pyStr(`${stem}.pdf`) + '))', 'fig.savefig(os.path.join(HERE, ' + pyStr(`${stem}.png`) + '), dpi=DPI)', CHECK.trimEnd(), ''];

  const embedded = D.cols.map((c) => `${c.name} = np.array(${numList(c.values, '')})`);
  const csvName = `${stem}_data.csv`;
  const limit = o.embedLimit ?? EMBED_LIMIT;
  const text = (data: string[]) => [...head, '', '# The data', ...data, '', ...body, ...tail].join('\n');
  const inline = text(embedded);
  if (limit > 0 && new TextEncoder().encode(inline).length < limit) return { script: inline, csv: null, csvName: null, stem, widthIn, heightIn, dpi: lay.dpi, pngW: lay.pngW, pngH: lay.pngH, ptPerUnit: k, linePt: lf };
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
  return { script: text(fromCsv), csv: csvOf(D), csvName, stem, widthIn, heightIn, dpi: lay.dpi, pngW: lay.pngW, pngH: lay.pngH, ptPerUnit: k, linePt: lf };
}

/** A title in a `#` comment: one line, no control characters. */
function mplLabelComment(t: string): string {
  const plain = Array.from(t, (ch) => {
    const c = ch.codePointAt(0) as number;
    return c < 0x20 || (c >= 0x7f && c <= 0x9f) || c === 0x2028 || c === 0x2029 ? ' ' : ch;
  }).join('');
  return plain.slice(0, 200);
}
