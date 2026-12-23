/**
 * What every part of the TikZ writer shares (BL235, split from tikz.ts): the document being written with its colours,
 * the short forms for numbers, sizes, fonts and text, coordinate lists, and a lane's axis (its rectangle, look and ticks).
 */
import { colourHex6, parseColour, texRuns, texText } from '../escape';
import type { AxisDomain } from '../layout';
import { parseScientificRichText } from '../richText';
import type { LineStyle, MarkerShape } from '../types';
import { sig7 } from './code';
import type { SceneAxis, SceneFigure, SceneFont, SceneSubplot } from './figure';

/** Points per figure unit: the TikZ figure is laid out 600 units wide, so it is 450 pt (15.9 cm) wide. */
export const TIKZ_UNITS = 600;
const U = 0.75;
export const MARK: Record<MarkerShape, string> = { none: '*', circle: '*', square: 'square*', triangle: 'triangle*', diamond: 'diamond*', cross: 'x' };
export const DASH: Record<LineStyle, string> = { solid: '', dashed: 'dashed', dotted: 'dotted', dashdot: 'dashdotted' };

export const tn = (v: number): string => (Number.isFinite(v) ? String(sig7(v)) : 'nan');
export const L = (units: number): string => `${(Math.round(units * U * 100) / 100).toString()}pt`;
export const font = (size: number, bold = false) => `font=${bold ? '\\bfseries' : ''}\\fontsize{${tn(size * U)}}{${tn(size * U * 1.2)}}\\selectfont`;
export const fontOf = (f: SceneFont) => font(f.size, Number(f.weight) >= 600);
export const rich = (s: string) => texRuns(parseScientificRichText(s));
export const lines = (s: string) => s.split('\n').map(texText).join(' \\\\ ');

export class Doc {
  readonly body: string[] = [];
  private readonly colours = new Map<string, string>();
  constructor(readonly fig: SceneFigure) {}
  push(...l: string[]): void {
    this.body.push(...l);
  }
  /** A colour's name (defined once) and its opacity (`rgba` and `#rrggbbaa` colours carry one). */
  c(value: string | null | undefined, fallback: string): string {
    const hex = colourHex6(value, fallback);
    let name = this.colours.get(hex);
    if (!name) this.colours.set(hex, (name = `c${hex}`));
    return name;
  }
  alpha(value: string | null | undefined): number {
    return parseColour(value)?.a ?? 1;
  }
  definitions(): string[] {
    return [...this.colours].map(([hex, name]) => `\\definecolor{${name}}{HTML}{${hex}}`);
  }
}

export const inDom = (d: AxisDomain, v: number) => Number.isFinite(v) && v >= Math.min(d.min, d.max) && v <= Math.max(d.min, d.max) && (!d.log || v > 0);
export const clampTo = (d: AxisDomain, v: number) => Math.max(Math.min(d.min, d.max), Math.min(Math.max(d.min, d.max), v));
/** A lane's Y domain; a digital lane's rows run from 0 (top) to n (bottom), drawn with `y dir=reverse`. */
export const yDom = (s: SceneSubplot, right: boolean): AxisDomain =>
  (right && s.yRight ? s.yRight : s.yLeft)?.domain ?? { min: 0, max: Math.max(1, s.series.length), log: false, ticks: [], minorTicks: [] };

/** A coordinate list, five points a line; points outside a log axis become `nan` (a gap, `unbounded coords=jump`). */
export function coords(xs: ArrayLike<number>, ys: ArrayLike<number>, xd?: AxisDomain, yd?: AxisDomain): string {
  const out: string[] = [];
  let row = '';
  for (let i = 0; i < Math.min(xs.length, ys.length); i++) {
    const x = xd?.log && !(xs[i] > 0) ? NaN : xs[i];
    const y = yd?.log && !(ys[i] > 0) ? NaN : ys[i];
    row += `(${tn(x)},${tn(y)}) `;
    if (i % 5 === 4) {
      out.push(row.trimEnd());
      row = '';
    }
  }
  if (row) out.push(row.trimEnd());
  return out.join('\n  ');
}

/** The options of one axis direction: limits, log mode, the canvas's ticks and labels, the label. */
export function axisOpts(D: Doc, which: 'x' | 'y', a: SceneAxis, showLabels: boolean): string[] {
  const d = a.domain;
  const o: string[] = [`${which}min=${tn(d.min)}`, `${which}max=${tn(d.max)}`];
  if (d.log) o.push(`${which}mode=log`);
  const ticks = d.ticks.filter((t) => inDom(d, t.value));
  o.push(`${which}tick={${ticks.map((t) => tn(t.value)).join(',')}}`);
  o.push(showLabels && a.showTicks ? `${which}ticklabels={${ticks.map((t) => `{${texText(t.label)}}`).join(',')}}` : `${which}ticklabels={}`);
  if ((D.fig.showMinorGrid || d.minorTicks.length > 0) && D.fig.showMinorGrid) o.push(`minor ${which}tick={${d.minorTicks.filter((v) => inDom(d, v)).map(tn).join(',')}}`);
  if (showLabels && a.showLabel && a.label) o.push(`${which}label={${rich(a.label)}}`);
  if (a.color) o.push(`${which}label style={text=${D.c(a.color, D.fig.theme.fg)}}`, `${which}ticklabel style={text=${D.c(a.color, D.fig.theme.muted)}}`);
  return o;
}

/** Opens an axis at a lane's rectangle with the theme's look; `extra` are the lane's own options. */
export function openAxis(D: Doc, s: SceneSubplot, extra: string[], background = true): void {
  const f = D.fig;
  const th = f.theme;
  const o = [
    `at={(${L(s.x)},${L(-s.y)})}`,
    'anchor=north west',
    'scale only axis',
    `width=${L(s.width)}`,
    `height=${L(s.height)}`,
    'clip mode=individual',
    'unbounded coords=jump',
    'scaled x ticks=false',
    'scaled y ticks=false',
    `axis line style={draw=${D.c(th.spine, '#334155')}}`,
    `tick style={draw=${D.c(th.spine, '#334155')}}`,
    `tick align=${f.tickDirection === 'in' ? 'inside' : 'outside'}`,
    `tick label style={${fontOf(f.fonts.tick)}, text=${D.c(th.muted, '#64748b')}}`,
    `label style={${fontOf(f.fonts.label)}, text=${D.c(th.fg, '#0f172a')}}`,
    ...(background ? [`axis background/.style={fill=${D.c(th.axesBg, '#ffffff')}}`] : []),
    ...(f.showGrid ? ['xmajorgrids', 'ymajorgrids', `major grid style={draw=${D.c(th.grid, '#e5e7eb')}, line width=${L(0.8)}}`] : []),
    ...(f.showMinorGrid ? ['xminorgrids', 'yminorgrids', `minor grid style={draw=${D.c(th.minorGrid, '#f1f5f9')}, line width=${L(0.6)}}`] : []),
    ...(f.despine ? ['axis x line*=bottom', 'axis y line*=left'] : []),
    ...extra,
  ];
  D.push(`\\begin{axis}[\n  ${o.join(',\n  ')},\n]`);
}

export const plot = (opts: string[], body: string, close = '') => `\\addplot[${[...opts.filter(Boolean), 'forget plot'].join(', ')}] coordinates {\n  ${body}\n}${close};`;

/** An axis with the lane's limits and nothing of its own shown: the layer the overlay or the legend is drawn in
 *  after everything under it. */
export function hiddenAxis(D: Doc, s: SceneSubplot, extra: string[]): void {
  const y = s.yLeft ?? { ...D.fig.x, domain: yDom(s, false), label: '', showLabel: false };
  openAxis(D, s, [...axisOpts(D, 'x', D.fig.x, false), ...axisOpts(D, 'y', y, false), ...(s.kind === 'digital' ? ['y dir=reverse'] : []), 'hide axis', 'xmajorgrids=false', 'ymajorgrids=false', 'xminorgrids=false', 'yminorgrids=false', ...extra], false);
}
