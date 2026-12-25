/**
 * E4a (D89): a chart of the INL & DNL analyser as a TikZ/pgfplots document, written from the same figure spec as the
 * Python script (`PyFigure`, lib/inl/export/pyspec/), so the two code formats cannot disagree on data.
 *
 * A `standalone` document whose page is the preset's size (`\useasboundingbox`), each panel an `axis` at its own
 * rectangle (`scale only axis`; the rectangles, ticks and the legend's place from tikzLayout.ts), every series kind of
 * the spec: lines with breaks (NaN rows, `unbounded coords=jump`), steps (`const plot`), bars (`ybar` in axis units),
 * error bars, bands and envelopes (closed polygons), h/v lines and spans (`\draw` in `axis cs`), points, text and the
 * notes (`\node`), the Runs map as `matrix plot*` with its colour bar; the trace looks (colours, widths, dashes,
 * markers, opacity), the legend, log axes, the look's title, grid, frame and tick direction. Text goes through the
 * plotter's `texText` and colours through `colourHex6` (security.md X2), so no name can run TeX code. Numbers are the
 * shortest that read back to the same double. Fonts are left to the document: pasted into a paper, the figure takes
 * the paper's font at the preset's sizes. Data are inline up to `INLINE_LIMIT` rows, else in `.dat` files beside it.
 */
import { colourHex6, parseColour, texRuns, texText } from '../../plotter/escape';
import { hasRichFormatting, parseScientificRichText } from '../../plotter/richText';
import type { SetupLayout } from '../../plotter/exportPresets';
import type { MarkerShape } from '../../plotter/types';
import { NOTE_LOOK } from '../plot/annotate';
import { cornerText } from '../plot/fitText';
import { fitSide } from '../plot/fitSide';
import type { PyFigure, PyLook, PyNote, PyPanel, PySeries, PyText } from './pyspec/types';
import { barTick, cornerFree, cornerRect, cornersOf, covered, fracOf, legendFrac, textSize, textWidth, texNum, texPlan, type AxisTicks, type LegendPlan, type PanelPlan, type TexPlan, type TexScale } from './tikzLayout';

/** K14 (BL432, BL434): a note's text as the chart draws it: each line the plotter's rich text (`V_{out}`, `\mu`) as
 *  `\textsubscript`/`\textsuperscript` (escape.ts `texRuns`) or plain `texText`, lines joined by `\\` (the node
 *  then gets `align`). */
const texNote = (s: string): string => s.split('\n').map((l) => (hasRichFormatting(l) ? texRuns(parseScientificRichText(l)) : texText(l))).join('\\\\');
const noteAlign = (s: string, a: string): string => (s.includes('\n') ? `, align=${a}` : '');

/** Rows of data a document holds inline; past it every table goes to a `.dat` file (pdflatex's memory). */
export const INLINE_LIMIT = 20_000;

export interface TikzOptions {
  /** File stem: the `.dat` files are `<stem>_<series>.dat` (default `inl_figure`). */
  stem?: string;
  /** Rows of data under which the tables are inline (default `INLINE_LIMIT`; 0 always writes `.dat` files). */
  inlineLimit?: number;
  /** A line naming the figure in the first comment. */
  title?: string;
}

export interface TikzFile {
  tex: string;
  dat: { name: string; text: string }[];
  stem: string;
  widthPt: number;
  heightPt: number;
  /** Rows of data written. */
  rows: number;
  /** K18c (BL496): where each corner text and point's label was put (its estimated box in panel fractions, y up) and
   *  whether it is on a backing (no free place); the checks test the box against the panel's data. */
  placed: TextPlace[];
}

export interface TextPlace {
  panel: string;
  id: string;
  text: string;
  rect: [number, number, number, number];
  backed: boolean;
  /** Left out: no place was free and the legend names its point in the same words (`PyText.drop`). */
  dropped?: boolean;
}

const MARK: Record<Exclude<MarkerShape, 'none'>, string> = { circle: '*', square: 'square*', triangle: 'triangle*', diamond: 'diamond*', cross: 'x' };
const AREA = new Set<PySeries['kind']>(['bars', 'band', 'fill', 'vspan', 'hspan']);

/** A length in PostScript points (bp, the presets' and the PDF's unit), to 0.01. */
const pt = (v: number): string => `${Math.round(v * 100) / 100}bp`;
const r3 = (v: number): string => String(Math.round(v * 1000) / 1000);
const font = (size: number, bold = false): string => `${bold ? '\\bfseries' : ''}\\fontsize{${r3(size)}}{${r3(size * 1.2)}}\\selectfont`;
/** Text for a `%` comment: one line without control characters, `\` or `^`. */
const cmt = (s: string): string => [...s.replace(/[\u0000-\u001f\u007f-\u009f\\^]/g, '?')].slice(0, 80).join('');

/** A table: its columns and rows, written inline or as a `.dat` file. */
interface Table {
  id: string;
  cols: string[];
  rows: number[][];
}

/** The colours of the figure, each defined once by name. */
class Colours {
  private byHex = new Map<string, string>();
  readonly defs: string[] = [];
  /** The name of a colour (`hint` names it: a trace id, a frame part) and its own opacity. */
  of(value: string, fallback: string, hint: string): { name: string; alpha: number } {
    const hex = colourHex6(value, fallback).toUpperCase();
    const alpha = parseColour(value)?.a ?? 1;
    let name = this.byHex.get(hex);
    if (!name) {
      const base = hint.replace(/[^A-Za-z0-9]/g, '').slice(0, 16) || 'trace';
      name = base;
      for (let i = 2; [...this.byHex.values()].includes(name); i++) name = `${base}${i}`;
      this.byHex.set(hex, name);
      this.defs.push(`\\definecolor{${name}}{HTML}{${hex}}`);
    }
    return { name, alpha };
  }
}

interface Ctx {
  fig: PyFigure;
  plan: TexPlan;
  S: TexScale;
  C: Colours;
  tables: Map<string, Table>;
  dat: boolean;
  stem: string;
  out: string[];
  /** Texts and notes of the panel, drawn in a scope clipped to it. */
  texts: string[];
  /** K28 (BL820): texts over the panel, drawn after its axis (which clips what is in it), at the coordinate `above`. */
  above: string[];
  /** K18c: where the corner texts and points' labels went (`TikzFile.placed`). */
  placed: TextPlace[];
}

const opacity = (look: PyLook, a: number): string[] => {
  const v = (look.alpha ?? 1) * a;
  return v < 1 ? [`opacity=${r3(v)}`] : [];
};
const colourOf = (D: Ctx, s: PySeries) => D.C.of(s.look.colour, '#000000', s.trace ? `c${s.trace}` : 'guide');

/** A line's options: colour, width, dash, markers, opacity. */
function lineOpts(D: Ctx, s: PySeries, markers = true): string[] {
  const c = colourOf(D, s);
  const L = s.look;
  const o = [c.name, `line width=${pt(L.width !== undefined ? L.width * D.S.lf : D.S.lw)}`];
  if (L.dash && L.dash.length) o.push(`dash pattern=${dashOf(L.dash, D.S.k)}`);
  o.push(...(markers ? markOpts(L, D.S, c.name) : ['mark=none']), ...opacity(L, c.alpha));
  return o;
}
const dashOf = (d: readonly number[], k: number): string => d.map((v, i) => `${i % 2 ? 'off' : 'on'} ${pt(v * k)}`).join(' ');
function markOpts(L: PyLook, S: TexScale, c: string, fallback?: MarkerShape): string[] {
  const m = L.marker && L.marker !== 'none' ? L.marker : fallback;
  if (!m || m === 'none') return ['mark=none'];
  return [`mark=${MARK[m]}`, `mark size=${pt((L.markerSize ?? 3) * S.k)}`, `mark options={solid, fill=${c}${m === 'cross' ? `, line width=${pt(Math.max(0.5, (L.width ?? 1) * S.lf))}` : ''}}`];
}

/** The rows of a series' table (null: the series is drawn without one). */
function tableOf(s: PySeries): Table | null {
  const id = s.id;
  const pieces = (n: number, breaks: readonly number[] | undefined, ok: (i: number) => boolean): [number, number][] => {
    const out: [number, number][] = [];
    const br = new Set(breaks ?? []);
    let a = -1;
    for (let i = 0; i < n; i++) {
      if (!ok(i)) {
        if (a >= 0) out.push([a, i]);
        a = -1;
      } else if (br.has(i) && a >= 0) {
        out.push([a, i]);
        a = i;
      } else if (a < 0) a = i;
    }
    if (a >= 0) out.push([a, n]);
    return out;
  };
  switch (s.kind) {
    case 'line': {
      const rows: number[][] = [];
      const br = new Set(s.breaks ?? []);
      for (let i = 0; i < s.x.length; i++) {
        if (br.has(i) && i > 0) rows.push([NaN, NaN]);
        rows.push([s.x[i], s.y[i]]);
      }
      return { id, cols: ['x', 'y'], rows };
    }
    case 'points':
      return { id, cols: ['x', 'y'], rows: s.x.map((x, i) => [x, s.y[i]]) };
    case 'step':
      return { id, cols: ['edge', 'y'], rows: s.edges.map((e, i) => [e, s.y[Math.min(i, s.y.length - 1)]]) };
    case 'bars':
      return { id, cols: ['x', 'height'], rows: s.x.map((x, i) => [x, s.height[i]]) };
    case 'errorbar':
      return { id, cols: ['x', 'y', 'err'], rows: s.x.map((x, i) => [x, s.y[i], s.err[i]]) };
    case 'band':
    case 'fill': {
      const lo = s.kind === 'band' ? s.y.map((v, i) => v - s.err[i]) : s.lo;
      const hi = s.kind === 'band' ? s.y.map((v, i) => v + s.err[i]) : s.hi;
      const rows: number[][] = [];
      for (const [a, b] of pieces(s.x.length, s.kind === 'band' ? s.breaks : undefined, (i) => Number.isFinite(s.x[i]) && Number.isFinite(lo[i]) && Number.isFinite(hi[i]))) {
        if (rows.length) rows.push([NaN, NaN]);
        for (let i = a; i < b; i++) rows.push([s.x[i], hi[i]]);
        for (let i = b - 1; i >= a; i--) rows.push([s.x[i], lo[i]]);
      }
      return { id, cols: ['x', 'y'], rows };
    }
    case 'mesh': {
      const xs = meshCodes(s.x);
      const at = new Map(s.x.map((x, i) => [x, i]));
      const n = s.rows.length;
      const rows: number[][] = [];
      // Bottom row first (row 0 of the spec is at the top): cell centres at n − k − 0.5, as the y categories.
      for (let k = n - 1; k >= 0; k--) for (const x of xs) {
        const i = at.get(x);
        rows.push([x, n - k - 0.5, i === undefined ? NaN : s.rows[k][i]]);
      }
      return { id, cols: ['x', 'y', 'value'], rows };
    }
    default:
      return null;
  }
}

/** The map's columns: every code between the first and the last when they are whole numbers not too far apart
 *  (missing codes stay empty cells), else the codes as they are. */
export function meshCodes(x: readonly number[]): number[] {
  if (!x.length || !x.every(Number.isInteger)) return [...x];
  const a = x[0];
  const b = x[x.length - 1];
  return b - a + 1 <= 4 * x.length ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : [...x];
}

/** `table[...] {...}` of a series: inline, or its `.dat` file. */
function tableText(D: Ctx, t: Table, keys: string[]): string {
  if (D.dat) return `table[${keys.join(', ')}] {${D.stem}_${t.id}.dat}`;
  const body = t.rows.map((r) => `  ${r.map(texNum).join(' ')}\\\\`).join('\n');
  return `table[${[...keys, 'row sep=\\\\'].join(', ')}] {\n  ${t.cols.join(' ')}\\\\\n${body}\n}`;
}

/**
 * A clock axis' origin (ms since 1970) while its panel is written: such an axis is drawn in seconds from it, as
 * pgfplots' numbers cannot hold times in ms to the millisecond; the tables keep the times in column x and add t.
 */
let clockOrigin: number | null = null;
const xOf = (v: number): number => (clockOrigin === null ? v : (v - clockOrigin) / 1000);
const xk = (col: string): string => (clockOrigin === null ? col : 't');
const cs = (x: number, y: number): string => `(axis cs:${texNum(xOf(x))},${texNum(y)})`;
const anchorOf = (ha: string, va: string): string => {
  const v = va === 'top' ? 'north' : va === 'bottom' ? 'south' : '';
  const h = ha === 'left' ? 'west' : ha === 'right' ? 'east' : '';
  return [v, h].filter(Boolean).join(' ') || 'center';
};

function seriesText(D: Ctx, s: PySeries, p: PyPanel): void {
  const S = D.S;
  const t = D.tables.get(s.id);
  const head = `% ${cmt(s.label ?? (s.trace ? `${s.trace} (${s.kind})` : s.kind))} [${s.id}]`;
  const add = (opts: string[], keys: string[], after = '') => D.out.push(head, `\\addplot[${['forget plot', ...opts].join(', ')}] ${tableText(D, t as Table, keys)}${after};`);
  const c = colourOf(D, s);
  const [x0, x1] = p.xLim;
  const [y0, y1] = p.yLim;
  switch (s.kind) {
    case 'line':
      add(lineOpts(D, s), [`x=${xk('x')}`, 'y=y']);
      break;
    case 'points': {
      const lin = (a: number, b: number) => `${texNum(a)}+\\thisrow{y}*(${texNum(b - a)})`;
      const yk = !s.yAxes ? 'y=y' : p.yLog ? `y expr={10^(${lin(Math.log10(y0), Math.log10(y1))})}` : `y expr={${lin(y0, y1)}}`;
      add(['only marks', c.name, ...markOpts(s.look, S, c.name, 'circle'), ...opacity(s.look, c.alpha)], [`x=${xk('x')}`, yk]);
      break;
    }
    case 'step':
      if (s.fill) add(['const plot', `fill=${c.name}`, 'draw=none', ...opacity(s.look, c.alpha)], [`x=${xk('edge')}`, 'y=y'], ' \\closedcycle');
      else add(['const plot', ...lineOpts(D, s, false)], [`x=${xk('edge')}`, 'y=y']);
      break;
    case 'bars': {
      const w = xOf(s.width) - xOf(0);
      const xs = s.align === 'edge' ? `x expr={\\thisrow{${xk('x')}}+${texNum(w / 2)}}` : `x=${xk('x')}`;
      add(['ybar', `bar width=${texNum(w)}`, 'bar shift=0pt', `fill=${c.name}`, 'draw=none', ...opacity(s.look, c.alpha)], [xs, 'y=height']);
      break;
    }
    case 'errorbar': {
      const w = pt((s.look.width ?? 1) * S.lf);
      const dash = s.look.dash && s.look.dash.length ? `, dash pattern=${dashOf(s.look.dash, S.k)}` : '';
      const mark = s.cap > 0 ? `error mark options={rotate=90, mark size=${pt(s.cap * S.k)}, draw=${c.name}, line width=${w}, solid}` : 'error mark=none';
      add(['draw=none', 'mark=none', ...opacity(s.look, c.alpha), `error bars/.cd, y dir=both, y explicit, error bar style={draw=${c.name}, line width=${w}${dash}}, ${mark}`], [`x=${xk('x')}`, 'y=y', 'y error=err']);
      break;
    }
    case 'band':
      add([`fill=${c.name}`, 'draw=none', ...opacity(s.look, c.alpha)], [`x=${xk('x')}`, 'y=y']);
      break;
    case 'fill':
      add([`fill=${c.name}`, ...lineOpts(D, s, false)], [`x=${xk('x')}`, 'y=y']);
      break;
    case 'mesh':
      meshText(D, s, head);
      break;
    case 'hline':
    case 'vline': {
      const o = lineOpts(D, s, false).filter((v) => v !== 'mark=none').join(', ');
      D.out.push(head);
      if (s.kind === 'hline') for (const v of s.y) D.out.push(`\\draw[${o}] ${cs(x0, v)} -- ${cs(x1, v)};`);
      else for (const v of s.x) D.out.push(`\\draw[${o}] ${cs(v, y0)} -- ${cs(v, y1)};`);
      break;
    }
    case 'vspan':
    case 'hspan': {
      const o = [c.name, ...opacity(s.look, c.alpha)].join(', ');
      D.out.push(head);
      if (s.kind === 'vspan') {
        // K18b: a span over part of the panel's height (the Sweep's band and run bars) at its fractions.
        const [f0, f1] = s.yAxes ?? [0, 1];
        const at = (f: number) => (s.yAxes ? (p.yLog ? 10 ** (Math.log10(y0) + f * (Math.log10(y1) - Math.log10(y0))) : y0 + f * (y1 - y0)) : f ? y1 : y0);
        s.x0.forEach((a, i) => D.out.push(`\\fill[${o}] ${cs(a, at(f0))} rectangle ${cs(s.x1[i], at(f1))};`));
      }
      else s.y0.forEach((a, i) => D.out.push(`\\fill[${o}] ${cs(x0, a)} rectangle ${cs(x1, s.y1[i])};`));
      break;
    }
    case 'text': {
      let at = s.frame === 'data' ? cs(s.x, s.y) : s.frame === 'axes' ? `(rel axis cs:${texNum(s.x)},${texNum(s.y)})` : `({axis cs:${texNum(xOf(s.x))},${texNum(y0)}} |- {rel axis cs:0,${texNum(s.y)}})`;
      // A text that would run out of the panel on its side goes to the other side of its point, else (E4c) a shorter
      // form of it does (fitText.ts' fitSide, as the drawn chart and the Python script).
      let ha = s.ha;
      let dx = s.dx ?? 0;
      let text = s.text;
      const box = D.plan.panels.find((q) => q.p.id === p.id)?.box;
      const corner = cornerText(s);
      if (box && ha !== 'center' && !corner && !s.around) {
        const [a, b] = p.xLim;
        const fx = s.frame === 'axes' ? s.x : p.xLog ? Math.log10(s.x / a) / Math.log10(b / a) : (s.x - a) / (b - a);
        const px = fx * box.w;
        const off = Math.abs(dx * S.k);
        // A text with ha 'right' is left of its point.
        const fit = fitSide([s.text, ...(s.alt ?? [])], ha === 'right' ? 'left' : 'right', { left: px - off, right: box.w - px - off }, (t) => textWidth(t, s.size * S.k) * (s.bold ? 1.08 : 1));
        text = fit.text;
        if ((fit.side === 'left') !== (ha === 'right')) {
          ha = ha === 'left' ? 'right' : 'left';
          dx = -dx;
        }
      }
      // E4d: a text in a corner of its panel goes to the first corner where it covers no data (as Python's
      // fit_corner), K18c (BL496) then each shorter form in every corner, else stays on a backing of white. K18c: a
      // point's label (`around`) goes to the first side of its point where it covers no data and stays in the panel
      // (as Python's fit_point), else stays on a backing.
      let va = s.va;
      let dy = s.dy ?? 0;
      let backed = false;
      let dropped = false;
      if (box && (corner || s.around)) {
        const sized = (t: string) => textSize(s, t, box, S);
        let placed: [number, number, number, number] | null = null;
        if (corner) {
          const rect = (t: string, cx: number, cy: number) => cornerRect(s, t, cx, cy, box, S);
          const q = D.plan.panels.find((o) => o.p === p);
          const lg = q ? legendFrac(D.plan.legend, q) : null;
          let free: [number, number] | undefined;
          for (const form of D.plan.over.has(s.id) ? [] : [text, ...(s.alt ?? [])]) {
            free = cornersOf(s).find(([a, b]) => cornerFree(s, p, rect(form, a, b), lg));
            if (free) {
              text = form;
              break;
            }
          }
          if (free) {
            at = `(rel axis cs:${free[0]},${free[1]})`;
            ha = free[0] === 1 ? 'right' : 'left';
            va = free[1] === 1 ? 'top' : 'bottom';
            dx = (free[0] === 1 ? -1 : 1) * Math.abs(dx);
            dy = (free[1] === 1 ? -1 : 1) * Math.abs(dy);
            placed = rect(text, free[0], free[1]);
          } else if (s.over) {
            // K28 (BL820): over the panel's top edge at its right, where the plan left room; outside the panel's clip.
            const [tw, th] = sized(text);
            D.above.push(head, `\\node[anchor=south east, inner sep=0pt, text=${c.name}, font=${font(s.size * S.k, s.bold)}, yshift=${pt(2 * S.k)}${opacity(s.look, c.alpha).map((o) => `, ${o}`).join('')}] at (above) {${texText(text)}};`);
            D.placed.push({ panel: p.id, id: s.id, text, rect: [1 - tw, 1 + (2 * S.k) / box.h, 1, 1 + (2 * S.k) / box.h + th], backed: false });
            break;
          } else {
            backed = true;
            placed = rect(text, s.x, s.y);
          }
        } else {
          // An `xdata` text stands at a height of the panel (y in panel fractions); mirrored up to down it goes to
          // the panel's other edge.
          const edge = s.frame === 'xdata';
          const [fx, fy0] = fracOf(p)(s.x, s.y);
          let [tw, th] = sized(text);
          const rect = (h: string, v: string, ddx: number, ddy: number, fy: number): [number, number, number, number] => {
            const ax = fx + (ddx * S.k) / box.w;
            const ay = fy + (ddy * S.k) / box.h;
            const x0 = h === 'right' ? ax - tw : h === 'left' ? ax : ax - tw / 2;
            const y0 = v === 'top' ? ay - th : v === 'bottom' ? ay : ay - th / 2;
            return [x0, y0, x0 + tw, y0 + th];
          };
          const y = edge ? s.y : fy0;
          const flipH: Record<string, PyText['ha']> = { left: 'right', right: 'left', center: 'center' };
          const flipV: Record<string, PyText['va']> = { top: 'bottom', bottom: 'top', center: 'center' };
          const tries: [PyText['ha'], PyText['va'], number, number, number][] = [[ha, va, dx, dy, y], [flipH[ha], va, -dx, dy, y], [ha, flipV[va], dx, -dy, edge ? 1 - y : y], [flipH[ha], flipV[va], -dx, -dy, edge ? 1 - y : y]];
          const inside = (r: [number, number, number, number]) => r[0] >= -1e-9 && r[1] >= -1e-9 && r[2] <= 1 + 1e-9 && r[3] <= 1 + 1e-9;
          // Each form (K18c: the label, then its shorter forms) on every side, as Python's fit_point.
          let free: (typeof tries)[number] | undefined;
          for (const form of [text, ...(s.alt ?? [])]) {
            [tw, th] = sized(form);
            free = tries.slice(0, s.around === 'stay' ? 1 : 4).find(([h, v, ddx, ddy, fy]) => inside(rect(h, v, ddx, ddy, fy)) && !covered(p, rect(h, v, ddx, ddy, fy)));
            if (free) {
              text = form;
              break;
            }
          }
          if (!free) [tw, th] = sized(text);
          let fy = y;
          if (free) [ha, va, dx, dy, fy] = free;
          else if (s.drop) dropped = true;
          else backed = true;
          if (edge && fy !== s.y) at = `({axis cs:${texNum(xOf(s.x))},${texNum(y0)}} |- {rel axis cs:0,${texNum(fy)}})`;
          placed = rect(ha, va, dx, dy, fy);
        }
        D.placed.push({ panel: p.id, id: s.id, text, rect: placed, backed, ...(dropped ? { dropped } : {}) });
      }
      // K18c: left out where no place is free and the legend names its point in the same words.
      if (dropped) {
        D.texts.push(head, '% Left out: no place is free of the data, and the legend names its point in the same words.');
        break;
      }
      const shift = [...(dx ? [`xshift=${pt(dx * S.k)}`] : []), ...(dy ? [`yshift=${pt(dy * S.k)}`] : [])];
      const o = [`anchor=${anchorOf(ha, va)}`, backed ? 'inner sep=1pt, fill=white, fill opacity=0.85, text opacity=1' : 'inner sep=0pt', `text=${c.name}`, `font=${font(s.size * S.k, s.bold)}`, ...shift, ...opacity(s.look, c.alpha)];
      D.texts.push(head, `\\node[${o.join(', ')}${noteAlign(text, ha === 'center' ? 'center' : ha)}] at ${at} {${text.split('\n').map(texText).join('\\\\')}};`);
      break;
    }
  }
}

/** The Runs map: cells coloured by the bins of `bounds` (a piecewise constant colour map), its colour bar. */
function meshText(D: Ctx, s: Extract<PySeries, { kind: 'mesh' }>, head: string): void {
  const t = D.tables.get(s.id) as Table;
  D.out.push(head, `\\addplot[matrix plot*, point meta=explicit, mesh/cols=${meshCodes(s.x).length}, mesh/rows=${s.rows.length}, forget plot] ${tableText(D, t, ['x=x', 'y=y', 'meta=value'])};`);
}

/** The axis options of a map's colour map and bar. */
function meshAxisOpts(D: Ctx, s: Extract<PySeries, { kind: 'mesh' }>): string[] {
  const S = D.S;
  const b = s.bounds;
  const lo = b[0];
  const hi = b[b.length - 1];
  const keys: string[] = [];
  s.colours.forEach((col, i) => {
    const c = parseColour(col) ?? { r: 136, g: 136, b: 136 };
    const at = r3(((b[i] - lo) / (hi - lo)) * 1000);
    keys.push(`rgb255(${at}pt)=(${c.r},${c.g},${c.b})`);
    if (i === s.colours.length - 1) keys.push(`rgb255(1000pt)=(${c.r},${c.g},${c.b})`);
  });
  const ink = D.C.of(D.fig.frame.ink2, '#526075', 'frameinktwo').name;
  const axis = D.C.of(D.fig.look?.frame ? D.fig.frame.ink : D.fig.frame.axis, '#8a93a3', 'frameaxis').name;
  const q = D.plan.panels.find((pp) => pp.p.series.includes(s));
  return [
    `colormap={map${s.id.replace(/[^A-Za-z0-9]/g, '')}}{${keys.join(' ')}}`,
    'colormap access=piecewise constant',
    `point meta min=${texNum(lo)}`,
    `point meta max=${texNum(hi)}`,
    'colorbar',
    `colorbar shift/.style={xshift=${pt(D.plan.bar.gap)}}`,
    `colorbar style={width=${pt(D.plan.bar.w)}, scaled ticks=false, ${barTicks(s.bar.ticks, q?.barOut ?? false)}, ${s.bar.label && (q?.barLabel ?? true) ? `ylabel={${texText(s.bar.label)}}, ` : ''}tick label style={font=${font(S.fs)}, text=${ink}}, label style={font=${font(S.ls)}, text=${ink}}, axis line style={draw=${axis}, line width=${pt(S.lf)}}, tick style={draw=${axis}}}`,
  ];
}

/** E4c: the colour bar's ticks and labels; `out`: the two end labels outside the bar's ends (it is too short for them). */
function barTicks(ticks: readonly number[], out: boolean): string {
  const label = (v: number) => `{${texText(barTick(v))}}`;
  if (!out) return `ytick={${ticks.map(texNum).join(',')}}, yticklabels={${ticks.map(label).join(',')}}`;
  const [lo, hi] = [Math.min(...ticks), Math.max(...ticks)];
  return `ytick={${texNum(lo)}}, yticklabels={${label(lo)}}, yticklabel style={anchor=north west}, extra y ticks={${texNum(hi)}}, extra y tick labels={${label(hi)}}, extra y tick style={yticklabel style={anchor=south west}}`;
}

/** Options of one axis direction: limits, scale, ticks and their labels. */
function tickOpts(a: 'x' | 'y', t: AxisTicks, lim: readonly [number, number], log: boolean, show: boolean): string[] {
  const o = [`${a}min=${texNum(Math.min(...lim))}`, `${a}max=${texNum(Math.max(...lim))}`];
  if (log) o.push(`${a}mode=log`);
  o.push(`${a}tick={${t.at.map(texNum).join(',')}}`);
  if (!show) o.push(`${a}ticklabels={}`);
  else if (t.explicit) o.push(`${a}ticklabels={${t.text.map((s) => `{${texText(s)}}`).join(',')}}`);
  else if (!t.log) {
    if (t.scale !== 0) o.push(`scaled ${a} ticks=base 10:${-t.scale}`, `${a}tick scale label code/.code={}`);
    if (t.precision > 0) o.push(`${a}ticklabel style={/pgf/number format/precision=${t.precision}}`);
  }
  if (t.minor > 0) o.push(`minor ${a} tick num=${t.minor}`);
  return o;
}

function axisOpts(D: Ctx, q: PanelPlan, legend: LegendPlan | null): string[] {
  const p = q.p;
  const b = q.box;
  const o = [`at={(${pt(b.x)},${pt(b.y)})}`, `width=${pt(b.w)}`, `height=${pt(b.h)}`];
  const xt = clockOrigin === null ? q.xt : { ...q.xt, at: q.xt.at.map(xOf) };
  o.push(...tickOpts('x', xt, [xOf(p.xLim[0]), xOf(p.xLim[1])], p.xLog, q.xTicks), ...tickOpts('y', q.yt, p.yLim, p.yLog, true));
  if (p.xLim[0] > p.xLim[1]) o.push('x dir=reverse');
  if (p.yLim[0] > p.yLim[1]) o.push('y dir=reverse');
  if (q.xLabel && p.xLabel) o.push(`xlabel={${texText(p.xLabel)}}`);
  // E4c: a y label in two lines or smaller, where the panels of its column are short (tikzLayout's fitStack).
  const yl = q.yLab;
  if (p.yLabel && yl && yl.lines.length === 1 && Math.abs(yl.size - D.S.ls) < 1e-9) o.push(`ylabel={${texText(p.yLabel)}}`);
  else if (p.yLabel && yl) o.push(`ylabel={${yl.lines.map(texText).join('\\\\')}}`, `ylabel style={align=center, font=${font(yl.size)}}`);
  if (p.title) o.push(`title={${texText(p.title)}}`);
  if (p.yCategories) o.push('xmajorgrids=false', 'ymajorgrids=false', 'xminorgrids=false', 'yminorgrids=false');
  const mesh = p.series.find((s) => s.kind === 'mesh');
  if (mesh && mesh.kind === 'mesh') o.push(...meshAxisOpts(D, mesh));
  if (legend) {
    const fx = (legend.x - b.x) / b.w;
    const fy = (legend.y - b.y) / b.h;
    const th = D.fig.frame;
    const draw = legend.box ? D.C.of(th.grid, '#dfe3ea', 'framegrid').name : 'none';
    const fill = legend.box ? D.C.of(th.plot, '#ffffff', 'frameplot').name : 'none';
    o.push(`legend style={at={(${r3(fx)},${r3(fy)})}, anchor=${legend.anchor}, legend columns=${legend.cols}, draw=${draw}, fill=${fill}, text=${D.C.of(th.ink, '#1b2330', 'frameink').name}, font=${font(D.S.fs)}, /tikz/every even column/.append style={column sep=${pt(6 * D.S.k)}}}`);
  }
  return o;
}

/** A legend entry's picture as the series draws. */
function legendImage(D: Ctx, s: PySeries): string {
  const c = colourOf(D, s);
  if (s.kind === 'points') return ['only marks', c.name, ...markOpts(s.look, D.S, c.name, 'circle'), ...opacity(s.look, c.alpha)].join(', ');
  if (AREA.has(s.kind) || (s.kind === 'step' && s.fill)) return ['area legend', `fill=${c.name}`, 'draw=none', ...opacity(s.look, c.alpha)].join(', ');
  if (s.kind === 'errorbar') return [c.name, `line width=${pt((s.look.width ?? 1) * D.S.lf)}`, 'mark=none'].join(', ');
  return lineOpts(D, s, s.kind === 'line').join(', ');
}

/** K27c (BL898): how far (pt) a marker's label in its automatic place moves to stay whole in its panel, as the drawn figure
 *  keeps it: `left` of its point when it would run out on the right, `down` when it would at the top. */
function markPlace(n: PyNote, p: PyPanel, box: { w: number; h: number }, S: TexScale): { left: number; down: number } {
  const M = NOTE_LOOK.marker;
  const at = (v: number, [a, b]: readonly [number, number], log: boolean) => (log ? Math.log10(v / a) / Math.log10(b / a) : (v - a) / (b - a));
  const x = at(n.x, p.xLim, p.xLog) * box.w;
  const w = textWidth(n.text, n.size * S.k) + 6 * S.k;
  const room = (1 - at(n.y, p.yLim, p.yLog)) * box.h;
  const top = (M.gapY + M.boxH / 2) * S.k + 0.7 * n.size * S.k + 3 * S.k;
  const gap = M.gapX * S.k;
  return { left: x + gap + w > box.w ? Math.min(2 * gap + w, x + gap - 1) : 0, down: Math.max(0, top - room) };
}

function noteText(D: Ctx, n: PyNote, i: number, p: PyPanel, room: { w: number; h: number }): void {
  const S = D.S;
  const inside = (x: number, y: number) => x >= Math.min(...p.xLim) && x <= Math.max(...p.xLim) && y >= Math.min(...p.yLim) && y <= Math.max(...p.yLim);
  if (!inside(n.x, n.y)) {
    D.texts.push(`% Note ${i + 1} (${n.kind}) is outside the view: left out.`);
    return;
  }
  const c = D.C.of(n.colour, '#1b2330', 'note').name;
  const bg = D.C.of(D.fig.frame.plot, '#ffffff', 'frameplot').name;
  const box = `draw=${c}, fill=${bg}, rounded corners=${pt(2 * S.k)}, inner sep=${pt(3 * S.k)}, line width=${pt(S.lf)}`;
  const f = `text=${c}, font=${font(n.size * S.k)}`;
  D.texts.push(`% Note ${i + 1}: ${cmt(n.kind)}`);
  if (n.kind === 'text') D.texts.push(`\\node[anchor=west, ${box}, ${f}${noteAlign(n.text, 'left')}] at ${cs(n.x, n.y)} {${texNote(n.text)}};`);
  else if (n.kind === 'arrow') {
    const tail = n.x2 !== undefined && n.y2 !== undefined ? cs(n.x2, n.y2) : `([shift={(${pt(20 * S.k)},${pt(20 * S.k)})}]${cs(n.x, n.y)})`;
    D.texts.push(`\\draw[${c}, line width=${pt(S.lf)}, ->] ${tail} -- ${cs(n.x, n.y)};`);
    if (n.text) D.texts.push(`\\node[anchor=south west, inner sep=${pt(2 * S.k)}, ${f}${noteAlign(n.text, 'center')}] at ${tail} {${texNote(n.text)}};`);
  } else {
    const M = NOTE_LOOK.marker;
    D.texts.push(`\\node[circle, draw=${c}, line width=${pt(S.lf)}, minimum size=${pt(10 * S.k)}, inner sep=0pt] at ${cs(n.x, n.y)} {};`);
    if (n.text) {
      const dragged = n.dx !== undefined && n.dy !== undefined;
      const bx = dragged ? (n.dx as number) : M.gapX;
      const by = dragged ? (n.dy as number) : -M.boxH - M.gapY;
      const name = `note${i + 1}`;
      const go = dragged ? { left: 0, down: 0 } : markPlace(n, p, room, S);
      // The leader ends at the side of the label its point is on (the west one beside the point).
      const end = go.left || (dragged && bx < 0) ? name : `${name}.west`;
      D.texts.push(
        `\\node[anchor=west, ${box.replace(/line width=[^,]+/, `line width=${pt(M.leader * S.lf)}`)}, ${f}, xshift=${pt(bx * S.k - go.left)}, yshift=${pt(-(by + M.boxH / 2) * S.k - go.down)}] (${name}) at ${cs(n.x, n.y)} {${texNote(n.text)}};`,
        `\\draw[${c}, line width=${pt(M.leader * S.lf)}${dragged ? '' : `, dash pattern=${dashOf(M.dash, S.k)}`}] ${cs(n.x, n.y)} -- (${end});`
      );
    }
  }
}

/** K28 (BL810): whether pgfplots draws marks of `s`, which it does after everything else in the axis. */
const hasMarks = (s: PySeries): boolean => s.kind === 'points' || (!!s.look.marker && s.look.marker !== 'none');

/** The figure as a TikZ/pgfplots document at `layout` (`setupLayout(setup, fig.width / fig.height)`). */
export function tikzFile(fig: PyFigure, layout: SetupLayout, o: TikzOptions = {}): TikzFile {
  const stem = (o.stem ?? 'inl_figure').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^[._-]+/, '') || 'inl_figure';
  const plan = texPlan(fig, layout);
  const S = plan.S;
  const C = new Colours();
  const tables = new Map<string, Table>();
  // A clock axis is drawn in seconds from its first tick (see clockOrigin).
  const origins = new Map(plan.panels.filter((q) => q.p.xTime === 'clock' || q.p.xTime === 'clock-utc').map((q) => [q.p.id, q.xt.at[0] ?? q.p.xLim[0]]));
  for (const p of fig.panels) for (const s of p.series) {
    const t = tableOf(s);
    if (!t) continue;
    const t0 = origins.get(p.id);
    if (t0 !== undefined && s.kind !== 'mesh') {
      t.cols.push('t');
      for (const r of t.rows) r.push((r[0] - t0) / 1000);
    }
    tables.set(s.id, { ...t, id: s.id.replace(/[^A-Za-z0-9_-]/g, '') || 's' });
  }
  const rows = [...tables.values()].reduce((a, t) => a + t.rows.length, 0);
  const limit = o.inlineLimit ?? INLINE_LIMIT;
  const D: Ctx = { fig, plan, S, C, tables, dat: rows > limit, stem, out: [], texts: [], above: [], placed: [] };
  const th = fig.frame;
  const look = fig.look;

  // Colours named after the traces that draw lines and points first (the band of the INL takes the INL's name).
  const order = (s: PySeries) => (s.kind === 'line' || s.kind === 'points' ? 0 : 1);
  for (const s of fig.panels.flatMap((p) => p.series).sort((a, b) => order(a) - order(b))) if (s.trace) colourOf(D, s);

  // The shared look of every panel.
  const axisC = C.of(look?.frame ? th.ink : th.axis, '#8a93a3', 'frameaxis').name;
  const ink2 = C.of(th.ink2, '#526075', 'frameinktwo').name;
  const ink = C.of(th.ink, '#1b2330', 'frameink').name;
  const gridC = C.of(th.grid, '#dfe3ea', 'framegrid').name;
  const plotBg = colourHex6(th.plot, '#ffffff').toUpperCase() === 'FFFFFF' ? null : C.of(th.plot, '#ffffff', 'frameplot').name;
  const grid = look?.grid ?? 'major';
  const ticksIn = look?.ticks === 'in';
  const mirrored = ticksIn && look?.frame === 'box';
  const style = [
    'scale only axis',
    'anchor=south west',
    'unbounded coords=jump',
    'scaled ticks=false',
    `tick align=${ticksIn ? 'inside' : 'outside'}`,
    `xtick pos=${mirrored ? 'both' : 'lower'}`,
    `ytick pos=${mirrored ? 'both' : 'left'}`,
    `major tick length=${pt(4 * S.k)}`,
    `minor tick length=${pt(2.5 * S.k)}`,
    `axis line style={draw=${look?.frame === 'none' ? 'none' : axisC}, line width=${pt(S.lf)}}`,
    `major tick style={draw=${axisC}, line width=${pt(S.lf)}}`,
    `minor tick style={draw=${axisC}, line width=${pt(0.75 * S.lf)}}`,
    ...(look?.frame === 'axes' ? ['axis x line*=bottom', 'axis y line*=left'] : []),
    `tick label style={font=${font(S.fs)}, text=${ink2}}`,
    `label style={font=${font(S.ls)}, text=${ink2}}`,
    `title style={at={(0,1)}, anchor=south west, font=${font(11 * S.k, true)}, text=${ink}}`,
    ...(grid !== 'none' ? ['xmajorgrids', 'ymajorgrids', `major grid style={draw=${gridC}, line width=${pt(0.75 * S.lf)}}`] : []),
    ...(grid === 'minor' ? ['xminorgrids', 'yminorgrids', `minor grid style={draw=${C.of(look?.gridMinor ?? '#eef0f4', '#eef0f4', 'framegridminor').name}, line width=${pt(0.6 * S.lf)}}`] : []),
    ...(plotBg ? [`axis background/.style={fill=${plotBg}}`] : []),
    'legend cell align=left',
    '/pgf/number format/fixed',
    '/pgf/number format/1000 sep={}',
  ];

  const body: string[] = [];
  plan.panels.forEach((q, qi) => {
    const lg = plan.legend && plan.legend.panel === qi ? plan.legend : null;
    D.out = [];
    D.texts = [];
    D.above = [];
    clockOrigin = origins.get(q.p.id) ?? null;
    if (clockOrigin !== null) D.out.push(`% Time axis: seconds from ${new Date(clockOrigin).toISOString()} [origin=${clockOrigin}]; the tables keep the times in ms since 1970 in column x.`);
    for (const s of q.p.series) seriesText(D, s, q.p);
    fig.notes.forEach((n, i) => {
      if (n.panel === q.p.id) noteText(D, n, i, q.p, q.box);
    });
    // K28 (BL810): a note, or a text with the plot's colour under it, covers marks only as an axis description: those come
    // after the marks and before the legend.
    const late = q.p.series.some(hasMarks) && (fig.notes.some((n) => n.panel === q.p.id) || D.texts.some((s) => /, fill=/.test(s)));
    const texts = D.texts.length ? ['\\begin{scope}', '\\clip (rel axis cs:0,0) rectangle (rel axis cs:1,1);', ...D.texts, '\\end{scope}'] : [];
    if (texts.length && !late) D.out.push('% Texts and notes, clipped to the panel', ...texts);
    if (D.above.length) D.out.push('\\coordinate (above) at (rel axis cs:1,1);');
    if (lg) {
      D.out.push(`% The legend, ${lg.where}`);
      for (const s of lg.entries) D.out.push(`\\addlegendimage{${legendImage(D, s)}}`, `\\addlegendentry{${texText(s.label ?? '')}}`);
    }
    body.push('', `% Panel ${cmt(q.p.id)}: ${cmt(q.p.yLabel)}`, `\\begin{axis}[\n  panel,\n  ${axisOpts(D, q, lg).join(',\n  ')},\n${texts.length && late ? `  % Texts and notes over the marks, clipped to the panel\n  extra description/.append code={\n${texts.join('\n')}\n  },\n` : ''}]`, ...D.out, '\\end{axis}', ...(D.above.length ? ['% Over the panel, whose corners the data and guides fill', ...D.above] : []));
    clockOrigin = null;
  });
  if (look?.title) body.push('', '% The title', `\\node[anchor=north, font=${font(12 * (look.titleScale ?? 1) * S.k)}, text=${ink}] at (${pt(plan.W / 2)},${pt(plan.H - plan.edge)}) {${texText(look.title)}};`);

  const bg = colourHex6(th.bg, '#ffffff').toUpperCase() === 'FFFFFF' ? null : C.of(th.bg, '#ffffff', 'framebg').name;
  const W = plan.W;
  const H = plan.H;
  const size = `${r3(W)} x ${r3(H)} pt (${r3(W / 72)} x ${r3(H / 72)} in)`;
  const tex = [
    `% ${o.title ? cmt(o.title) : `The ${cmt(fig.kind)} chart`}, as TikZ/pgfplots.`,
    '% Made by the INL & DNL analyser (https://yotasage.github.io/inl-dnl/main).',
    `% The page is ${size}, the tick text ${r3(S.fs)} pt. Compile with pdflatex${D.dat ? ', with the .dat files beside this file' : ''}.`,
    '% In a paper: load pgfplots in the preamble (\\usepackage{pgfplots} and \\pgfplotsset{compat=1.18}), then copy',
    '% everything from \\begin{tikzpicture} to \\end{tikzpicture}; the text takes the paper\'s own font.',
    ...(D.dat ? ['% For very large data use lualatex, which has no fixed memory limit.'] : []),
    '\\documentclass[tikz,border=0pt]{standalone}',
    '\\usepackage[T1]{fontenc}',
    '\\usepackage{lmodern}',
    '\\usepackage{pgfplots}',
    '\\pgfplotsset{compat=1.18}',
    '\\begin{document}',
    '\\begin{tikzpicture}',
    "% The figure's size (the page of this document; text outside it is not counted).",
    `\\useasboundingbox (0pt,0pt) rectangle (${pt(W)},${pt(H)});`,
    ...(bg ? [`\\fill[${bg}] (0pt,0pt) rectangle (${pt(W)},${pt(H)});`] : []),
    '',
    '% Colours',
    ...C.defs,
    '',
    '% The look every panel shares',
    `\\pgfplotsset{panel/.style={\n  ${style.join(',\n  ')},\n}}`,
    ...body,
    '\\end{tikzpicture}',
    '\\end{document}',
    '',
  ];
  const dat = D.dat ? [...tables.values()].map((t) => ({ name: `${stem}_${t.id}.dat`, text: `${t.cols.join(' ')}\n${t.rows.map((r) => r.map(texNum).join(' ')).join('\n')}\n` })) : [];
  return { tex: tex.join('\n'), dat, stem, widthPt: W, heightPt: H, rows, placed: D.placed };
}
