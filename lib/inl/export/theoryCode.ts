/**
 * K26b (BL896): a theory figure's Python (matplotlib) and TikZ files, written from the display list the Export tab draws
 * it as (theoryDraw.ts `theoryList` at the page's size, its lines scaled as figures.ts' `figureList` scales them): every
 * path, circle and text as a shape in figure units, the page's x to the right and y down, at the layout's points per
 * unit, each panel's items clipped to its view box. So the files are the figure as drawn, in the look's palette, grid,
 * frame and ticks, not a re-plot of its data: the theory's figures are drawings (marks, braces, arrows and words placed
 * in a view box), not charts of a data set, so there is no CSV.
 *
 * The Python saves `<stem>.pdf` and `.png` (at the layout's DPI) beside itself in STIX or, for the thesis preset,
 * matplotlib's `cmr10` (text through python.ts' `mplFontText`); with `INL_PY_CHECK=1` it prints one line
 * `INL_PY_CHECK {json}` (the page in inches, the shapes, the texts, the colours used) for check-py.mjs. The TikZ is a
 * `standalone` tikzpicture with the page as its bounding box, T1 and Latin Modern with amssymb, every colour
 * `\definecolor`'d (escape.ts `colourHex6`), the texts through `theoryTex` (pdflatex reads every character the theory's
 * words use: Greek, arrows, sub- and superscript digits as math). Framework-free; the part `exportTab` and the checks.
 */
import { colourHex6, mplText, pyColour, pyStr, texText } from '../../plotter/escape';
import type { DisplayItem, DisplayList, DLPath, DLText } from '../../plotter/scene/list';
import type { FigureLayout } from './figures';
import { cmuText } from './python';

export interface ShapesOptions {
  /** The file stem the script saves beside itself (`<stem>.pdf`, `.png`). */
  stem: string;
  /** The figure's name, for the files' first comment. */
  title: string;
  /** Background none: nothing painted behind the shapes (matplotlib's `transparent=True`). */
  clear?: boolean;
}

const r3 = (v: number): string => {
  const s = (Math.round(v * 1000) / 1000).toFixed(3).replace(/\.?0+$/, '');
  return s === '-0' ? '0' : s;
};
const cmt = (s: string): string => s.replace(/[\r\n]+/g, ' ').replace(/[^\x20-\x7e]/g, '?');

/** The list's items in paint order with the clip each one is drawn in (null: none). */
interface Placed {
  it: Exclude<DisplayItem, { k: 'clip' }>;
  clip: number | null;
}
function placed(list: DisplayList): { items: Placed[]; clips: { x: number; y: number; w: number; h: number }[] } {
  const items: Placed[] = [];
  const clips: { x: number; y: number; w: number; h: number }[] = [];
  const walk = (xs: readonly DisplayItem[], clip: number | null) => {
    for (const it of xs) {
      if (it.k === 'clip') {
        clips.push({ x: it.x, y: it.y, w: it.w, h: it.h });
        walk(it.items, clips.length - 1);
      } else items.push({ it, clip });
    }
  };
  walk(list.items, null);
  return { items, clips };
}

/** A path's subpaths as point lists (`segments`: every pair its own). */
export function subpaths(p: DLPath): number[][] {
  const n = p.xy.length >> 1;
  const out: number[][] = [];
  if (p.segments) {
    for (let i = 0; i + 1 < n; i += 2) out.push([p.xy[2 * i], p.xy[2 * i + 1], p.xy[2 * i + 2], p.xy[2 * i + 3]]);
    return out;
  }
  const starts = p.starts ? Array.from(p.starts) : [0];
  starts.forEach((s, j) => {
    const e = j + 1 < starts.length ? starts[j + 1] : n;
    const q: number[] = [];
    for (let i = s; i < e; i++) q.push(p.xy[2 * i], p.xy[2 * i + 1]);
    if (q.length >= 2) out.push(q);
  });
  return out;
}

/** What check-py and the unit tests count: the shapes and texts a list draws (rectangles of the paper and the plots,
 *  paths, markers), the texts in paint order. */
export function shapesOf(list: DisplayList): { shapes: number; texts: string[] } {
  let shapes = 0;
  const texts: string[] = [];
  for (const { it } of placed(list).items) {
    if (it.k === 'text') texts.push(it.text);
    else if (it.k === 'path' || it.k === 'rect') shapes++;
    else if (it.k === 'markers') shapes += it.xy.length >> 1;
  }
  return { shapes, texts };
}

const HA: Readonly<Record<DLText['align'], string>> = { left: 'left', center: 'center', right: 'right' };
const VA: Readonly<Record<DLText['baseline'], string>> = { top: 'top', middle: 'center', bottom: 'bottom' };
const bold = (w: string): boolean => Number(w) >= 600 || w === 'bold';

/** The figure as a matplotlib script. */
export function shapesPython(list: DisplayList, lay: FigureLayout, o: ShapesOptions): string {
  const cmu = lay.font === 'cmu';
  const { items, clips } = placed(list);
  const text = (s: string) => pyStr(cmu ? cmuText(s) : mplText(s));
  const body: string[] = [];
  clips.forEach((c, i) => body.push(`CLIPS.append(clip(${r3(c.x)}, ${r3(c.y)}, ${r3(c.w)}, ${r3(c.h)}))  # ${i}`));
  for (const { it, clip } of items) {
    const cl = clip === null ? 'None' : `CLIPS[${clip}]`;
    if (it.k === 'rect') {
      if (it.clear) continue;
      const fill = it.fill ? pyColour(it.fill, '#ffffff') : 'None';
      const st = it.stroke ? `, stroke=${pyColour(it.stroke.color, '#000000')}, width=${r3(it.stroke.width)}${it.stroke.dash?.length ? `, dash=[${it.stroke.dash.map(r3).join(', ')}]` : ''}` : '';
      body.push(`shape([[${r3(it.x)}, ${r3(it.y)}, ${r3(it.x + it.w)}, ${r3(it.y)}, ${r3(it.x + it.w)}, ${r3(it.y + it.h)}, ${r3(it.x)}, ${r3(it.y + it.h)}]], fill=${fill}${st}, closed=True${it.alpha !== undefined ? `, alpha=${r3(it.alpha)}` : ''}, clip_to=${cl})`);
    } else if (it.k === 'path') {
      const polys = subpaths(it).map((q) => `[${q.map(r3).join(', ')}]`).join(', ');
      const fill = it.fill ? pyColour(it.fill, '#000000') : 'None';
      const st = it.stroke ? `, stroke=${pyColour(it.stroke.color, '#000000')}, width=${r3(it.stroke.width)}${it.stroke.dash?.length ? `, dash=[${it.stroke.dash.map(r3).join(', ')}]` : ''}` : '';
      body.push(`shape([${polys}], fill=${fill}${st}${it.close ? ', closed=True' : ''}${it.alpha !== undefined ? `, alpha=${r3(it.alpha)}` : ''}, clip_to=${cl})`);
    } else if (it.k === 'markers') {
      for (let i = 0; i + 1 < it.xy.length; i += 2) body.push(`dot(${r3(it.xy[i])}, ${r3(it.xy[i + 1])}, ${r3(it.size)}, ${pyColour(it.color, '#000000')}, clip_to=${cl})`);
    } else if (it.k === 'text') {
      const rot = it.rotate ? r3((-it.rotate * 180) / Math.PI) : '0';
      body.push(`text(${text(it.text)}, ${r3(it.x)}, ${r3(it.y)}, ${r3(it.font.size)}, ${pyColour(it.color, '#000000')}, "${HA[it.align]}", "${VA[it.baseline]}", rot=${rot}${bold(it.font.weight) ? ', weight="bold"' : ''}${it.alpha !== undefined ? `, alpha=${r3(it.alpha)}` : ''}, clip_to=${cl})`);
    }
  }
  const font = cmu ? { serif: 'cmr10', math: 'cm' } : { serif: 'STIXGeneral', math: 'stix' };
  return [
    `# ${cmt(o.title)}: a figure of the INL & DNL analyser's theory, as matplotlib shapes.`,
    '# Made by the INL & DNL analyser (https://yotasage.github.io/inl-dnl/main). Needs Python 3 with matplotlib.',
    '# The figure is drawn as the Export tab draws it: every line, area and word placed in figure units (x to the right,',
    '# y down), U_PT points per unit, each panel clipped to its box. Run it to save the PDF and the PNG beside it.',
    'import json',
    'import os',
    'import matplotlib',
    'matplotlib.use("Agg")',
    'import matplotlib.pyplot as plt',
    'from matplotlib.patches import Circle, PathPatch, Rectangle',
    'from matplotlib.path import Path',
    '',
    'HERE = os.path.dirname(os.path.abspath(__file__))',
    `W_U, H_U = ${r3(list.width)}, ${r3(list.height)}`,
    `U_PT = ${lay.ptPerUnit}`,
    `DPI = ${Math.round(lay.dpi)}`,
    'plt.rcParams.update({',
    '    "font.family": "serif",',
    `    "font.serif": [${pyStr(font.serif)}, "DejaVu Serif"],`,
    `    "mathtext.fontset": ${pyStr(font.math)},`,
    '    "axes.unicode_minus": False,',
    '    "lines.scale_dashes": False,',
    '    "pdf.fonttype": 42,',
    '    "svg.fonttype": "none",',
    `    "savefig.transparent": ${o.clear ? 'True' : 'False'},`,
    '})',
    '',
    'fig = plt.figure(figsize=(W_U * U_PT / 72, H_U * U_PT / 72))',
    'ax = fig.add_axes((0, 0, 1, 1))',
    'ax.set_xlim(0, W_U)',
    'ax.set_ylim(H_U, 0)',
    'ax.set_axis_off()',
    'CLIPS = []',
    'SHAPES = []',
    'TEXTS = []',
    '',
    '',
    'def layer():',
    '    """Each shape and word over the ones before it, in the order drawn."""',
    '    return 2 + 0.001 * (len(SHAPES) + len(TEXTS))',
    '',
    '',
    'def clip(x, y, w, h):',
    '    return Rectangle((x, y), w, h, transform=ax.transData)',
    '',
    '',
    'def shape(polys, fill=None, stroke=None, width=0.0, dash=None, closed=False, alpha=None, clip_to=None):',
    '    """Subpaths of x, y pairs in figure units, filled first and then stroked (as the drawn figure)."""',
    '    verts, codes = [], []',
    '    for q in polys:',
    '        pts = list(zip(q[0::2], q[1::2]))',
    '        verts += pts',
    '        codes += [Path.MOVETO] + [Path.LINETO] * (len(pts) - 1)',
    '        if closed:',
    '            verts.append(pts[0])',
    '            codes.append(Path.CLOSEPOLY)',
    '    style = (0, [d * U_PT for d in dash]) if dash else "solid"',
    '    p = PathPatch(Path(verts, codes), facecolor=fill or "none", edgecolor=stroke or "none", linewidth=width * U_PT if stroke else 0,',
    '                  linestyle=style, alpha=alpha, capstyle="butt", joinstyle="miter", zorder=layer())',
    '    ax.add_patch(p)',
    '    if clip_to is not None:',
    '        p.set_clip_path(clip_to)',
    '    SHAPES.append(p)',
    '',
    '',
    'def dot(x, y, r, colour, clip_to=None):',
    '    p = Circle((x, y), r, facecolor=colour, edgecolor="none", zorder=layer())',
    '    ax.add_patch(p)',
    '    if clip_to is not None:',
    '        p.set_clip_path(clip_to)',
    '    SHAPES.append(p)',
    '',
    '',
    'def text(s, x, y, size, colour, ha, va, rot=0, weight="normal", alpha=None, clip_to=None):',
    '    t = ax.text(x, y, s, fontsize=size * U_PT, color=colour, ha=ha, va=va, rotation=rot, rotation_mode="anchor",',
    '                fontweight=weight, alpha=alpha, clip_on=clip_to is not None, zorder=layer())',
    '    if clip_to is not None:',
    '        t.set_clip_path(clip_to)',
    '    TEXTS.append(t)',
    '',
    '',
    ...body,
    '',
    `fig.savefig(os.path.join(HERE, ${pyStr(`${o.stem}.pdf`)}))`,
    `fig.savefig(os.path.join(HERE, ${pyStr(`${o.stem}.png`)}), dpi=DPI)`,
    'if os.environ.get("INL_PY_CHECK") == "1":',
    '    colours = sorted({matplotlib.colors.to_hex(c) for p in SHAPES for c in (p.get_facecolor(), p.get_edgecolor()) if c[3] > 0})',
    '    print("INL_PY_CHECK " + json.dumps({"size": list(fig.get_size_inches()), "shapes": len(SHAPES), "texts": [t.get_text() for t in TEXTS], "colours": colours}))',
    '',
  ].join('\n');
}

// ---- TikZ ----

/** pdflatex's math for what the theory's words use beyond `texText` (Greek, arrows, relations, sub- and superscript
 *  digits), every other character through `texText`. */
const TEX_MATH: Readonly<Record<string, string>> = {
  '\u2192': '\\rightarrow', '\u2190': '\\leftarrow', '\u2212': '-', '\u03c3': '\\sigma', '\u00b5': '\\mu', '\u03bc': '\\mu', '\u221a': '\\surd', '\u03c4': '\\tau',
  '\u03b2': '\\beta', '\u03b1': '\\alpha', '\u03b4': '\\delta', '\u0394': '\\Delta', '\u03b3': '\\gamma', '\u03bb': '\\lambda', '\u03c0': '\\pi', '\u03c6': '\\phi',
  '\u03c9': '\\omega', '\u03a9': '\\Omega', '\u03b8': '\\theta', '\u2265': '\\geq', '\u2264': '\\leq', '\u2248': '\\approx', '\u2260': '\\neq', '\u2308': '\\lceil',
  '\u2309': '\\rceil', '\u230a': '\\lfloor', '\u230b': '\\rfloor', '\u25b2': '\\blacktriangle', '\u25bc': '\\blacktriangledown', '\u221e': '\\infty', '\u00b1': '\\pm',
  '\u00d7': '\\times', '\u00b7': '\\cdot', '\u2026': '\\ldots', '\u00b0': '^{\\circ}', '\u207b': '^{-}', '\u207a': '^{+}',
};
const SUB = '\u2080\u2081\u2082\u2083\u2084\u2085\u2086\u2087\u2088\u2089';
const SUP = '\u2070\u00b9\u00b2\u00b3\u2074\u2075\u2076\u2077\u2078\u2079';
const SPACE = /^[\u00a0\u2000-\u200a\u202f\u205f]$/;

/** A theory word for pdflatex (no character it cannot read, none starting a command of its own). */
export function theoryTex(s: string): string {
  let out = '';
  for (const ch of s) {
    const m = TEX_MATH[ch];
    if (m !== undefined) out += `\\ensuremath{${m}}`;
    else if (SUB.includes(ch)) out += `\\ensuremath{_{${SUB.indexOf(ch)}}}`;
    else if (SUP.includes(ch)) out += `\\ensuremath{^{${SUP.indexOf(ch)}}}`;
    else if (SPACE.test(ch)) out += '~';
    else if (ch === '#') out += '\\#';
    else if (ch === '%') out += '\\%';
    else if (ch === '_') out += '\\_';
    else if (ch === '^') out += '\\^{}';
    else if (ch === '~') out += '\\textasciitilde{}';
    else if (ch === '<') out += '\\textless{}';
    else if (ch === '>') out += '\\textgreater{}';
    else if (ch === '|') out += '\\textbar{}';
    else out += texText(ch);
  }
  return out;
}

const ANCHOR = (t: DLText): string => {
  const v = t.baseline === 'top' ? 'north' : t.baseline === 'bottom' ? 'south' : '';
  const h = t.align === 'left' ? 'west' : t.align === 'right' ? 'east' : '';
  return v && h ? `${v} ${h}` : v || h || 'center';
};

/** The figure as a standalone TikZ picture (pdflatex). */
export function shapesTikz(list: DisplayList, lay: FigureLayout, o: ShapesOptions): string {
  const U = lay.ptPerUnit;
  const { items, clips } = placed(list);
  const colours = new Map<string, string>();
  const col = (c: string, fallback: string): string => {
    const hex = colourHex6(c, fallback).replace('#', '').toUpperCase();
    let name = colours.get(hex);
    if (!name) colours.set(hex, (name = `c${colours.size}`));
    return name;
  };
  // In big points (the PDF's points, 1/72 in): TeX's pt is 1/72.27 in.
  const pt = (v: number) => `${r3(v * U)}bp`;
  const uPt = String(+U.toFixed(8));
  const xy = (x: number, y: number) => `(${r3(x)},${r3(y)})`;
  const strokeOpts = (s: { color: string; width: number; dash?: readonly number[] }) => [`draw=${col(s.color, '#000000')}`, `line width=${pt(s.width)}`, ...(s.dash?.length ? [`dash pattern=${s.dash.map((d, i) => `${i % 2 ? 'off' : 'on'} ${pt(d)}`).join(' ')}`] : [])];
  const body: string[] = [];
  let open: number | null = null;
  const scope = (c: number | null) => {
    if (c === open) return;
    if (open !== null) body.push('\\end{scope}');
    open = c;
    if (c !== null) {
      const r = clips[c];
      body.push('\\begin{scope}', `\\clip ${xy(r.x, r.y)} rectangle ${xy(r.x + r.w, r.y + r.h)};`);
    }
  };
  for (const { it, clip } of items) {
    scope(clip);
    if (it.k === 'rect') {
      if (it.clear || (o.clear && !it.stroke)) continue;
      const opts = [...(it.fill ? [`fill=${col(it.fill, '#ffffff')}`] : []), ...(it.stroke ? strokeOpts(it.stroke) : []), ...(it.alpha !== undefined ? [`opacity=${r3(it.alpha)}`] : [])];
      if (opts.length) body.push(`\\path[${opts.join(', ')}] ${xy(it.x, it.y)} rectangle ${xy(it.x + it.w, it.y + it.h)};`);
    } else if (it.k === 'path') {
      const opts = [...(it.fill ? [`fill=${col(it.fill, '#000000')}`] : []), ...(it.stroke ? strokeOpts(it.stroke) : []), ...(it.alpha !== undefined ? [`opacity=${r3(it.alpha)}`] : [])];
      const subs = subpaths(it);
      const d = subs.map((q, j) => {
        const pts: string[] = [];
        for (let i = 0; i + 1 < q.length; i += 2) pts.push(xy(q[i], q[i + 1]));
        return pts.join(' -- ') + (it.close && j === subs.length - 1 ? ' -- cycle' : '');
      });
      if (opts.length && d.length) body.push(`\\path[${opts.join(', ')}] ${d.join(' ')};`);
    } else if (it.k === 'markers') {
      for (let i = 0; i + 1 < it.xy.length; i += 2) body.push(`\\fill[${col(it.color, '#000000')}] ${xy(it.xy[i], it.xy[i + 1])} circle[radius=${pt(it.size)}];`);
    } else if (it.k === 'text') {
      // The font size in TeX points (the list's are big points).
      const size = (it.font.size * U * 72.27) / 72;
      const opts = [`anchor=${ANCHOR(it)}`, 'inner sep=0pt', `text=${col(it.color, '#000000')}`, `font=\\fontsize{${r3(size)}}{${r3(size * 1.2)}}\\selectfont${bold(it.font.weight) ? '\\bfseries' : ''}`];
      if (it.rotate) opts.push(`rotate=${r3((-it.rotate * 180) / Math.PI)}`);
      if (it.alpha !== undefined) opts.push(`opacity=${r3(it.alpha)}`);
      body.push(`\\node[${opts.join(', ')}] at ${xy(it.x, it.y)} {${theoryTex(it.text)}};`);
    }
  }
  scope(null);
  const W = list.width;
  const H = list.height;
  return [
    `% ${cmt(o.title)}: a figure of the INL & DNL analyser's theory, as TikZ.`,
    '% Made by the INL & DNL analyser (https://yotasage.github.io/inl-dnl/main). Compile with pdflatex.',
    `% The page is ${r3(W * U)} x ${r3(H * U)} bp: every line, area and word placed as the Export tab draws the figure, in`,
    `% figure units of ${uPt} bp (x to the right, y down). In a paper: load amssymb, then copy the tikzpicture.`,
    '\\documentclass[tikz,border=0pt]{standalone}',
    '\\usepackage[T1]{fontenc}',
    '\\usepackage{lmodern}',
    '\\usepackage{amssymb}',
    '\\begin{document}',
    `\\begin{tikzpicture}[x=${uPt}bp, y=-${uPt}bp]`,
    `\\useasboundingbox (0,0) rectangle ${xy(W, H)};`,
    ...[...colours].map(([hex, name]) => `\\definecolor{${name}}{HTML}{${hex}}`),
    ...body,
    '\\end{tikzpicture}',
    '\\end{document}',
    '',
  ].join('\n');
}
