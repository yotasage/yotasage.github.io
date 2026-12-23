/**
 * E4a (D89): the layout of the TikZ/pgfplots figure (`tikz.ts`). pgfplots places labels beside the tick labels it
 * prints, but the figure's size is the preset's, so the panels' rectangles are worked out here from estimated text
 * widths: the ticks of every axis (written as explicit tick lists, so their labels are known), the room for tick
 * labels, axis labels, titles, the Runs map's colour bar and the legend, and the legend's place (`best`: the corner of
 * its panel that covers no data, else above the panels, as E3's charts and python.ts do).
 *
 * Every length is in points, y up from the figure's bottom. Text widths are estimates for a roman text font (Latin
 * Modern, Times, STIX are within a few per cent), with a margin.
 */
import { exp10 } from '../../plotter/ticks';
import type { SetupLayout } from '../../plotter/exportPresets';
import type { PyFigure, PyLegend, PyNote, PyPanel, PySeries, PyText } from './pyspec/types';
import { fitStack, type StackFit } from '../plot/fitText';

/** The Default's tick text is its width over this (as python.ts, P6b-1). */
const DEFAULT_TEXT_SHARE = 40;
/** Series that are data: the legend keeps clear of them. */
const DATA_KINDS = new Set<PySeries['kind']>(['line', 'points', 'step', 'bars', 'errorbar', 'band', 'fill']);
/** A clock axis' steps in seconds (python's `Clock`). */
const CLOCK_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400];

export interface TexScale {
  /** Points per chart unit for text, markers, dashes and gaps (python.ts' `k`), and for line widths (`lf`). */
  k: number;
  lf: number;
  /** Tick text, axis label and legend sizes in pt. */
  fs: number;
  ls: number;
  /** The default line width (rcParams' `lines.linewidth`), pt. */
  lw: number;
}

/** The scale python.ts prints a figure at, so the two code formats match. */
export function texScale(fig: PyFigure, lay: SetupLayout): TexScale {
  const textPt = lay.textSize !== undefined ? lay.textSize * lay.ptPerUnit : null;
  const k = textPt !== null ? textPt / fig.tickSize : Math.min(18, Math.max(9, lay.widthPt / DEFAULT_TEXT_SHARE)) / fig.tickSize;
  let widest = 0;
  for (const p of fig.panels) for (const s of p.series) if (s.trace !== null && s.look.width !== undefined && (s.kind === 'line' || s.kind === 'hline' || s.kind === 'vline' || s.kind === 'errorbar' || s.kind === 'fill')) widest = Math.max(widest, s.look.width);
  const lf = lay.lineWidth !== undefined && widest > 0 ? (lay.lineWidth * lay.ptPerUnit) / widest : k;
  return { k, lf, fs: fig.tickSize * k, ls: fig.labelSize * (fig.look?.labelScale ?? 1) * k, lw: (widest || 1.5) * lf };
}

/** Estimated width of plain text at `size` pt (em per character of a roman font, 8 % margin). */
export function textWidth(s: string, size: number): number {
  let em = 0;
  for (const ch of s) {
    if (/[0-9]/.test(ch)) em += 0.5;
    else if (/[.,:;!'|ilj]/.test(ch)) em += 0.28;
    else if (ch === ' ') em += 0.33;
    else if (ch === '−' || ch === '+' || ch === '=' || ch === '±') em += 0.78;
    else if (/[MWmw]/.test(ch)) em += 0.85;
    else if (/[A-Z]/.test(ch)) em += 0.72;
    else if (/[a-z]/.test(ch)) em += 0.5;
    else em += 0.7;
  }
  return em * size * 1.08;
}

// ── Ticks ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface AxisTicks {
  /** Tick positions in data units. */
  at: number[];
  /** The labels as printed (for widths). */
  text: string[];
  /** Labels written out (categories, clock times, short log ranges); null: pgfplots prints the numbers. */
  explicit: boolean;
  /** The printed numbers are the values over 10**scale (pgfplots' `scaled ticks=base 10:-scale`). */
  scale: number;
  /** Decimals of the printed numbers. */
  precision: number;
  /** Minor ticks between majors (linear axes). */
  minor: number;
  log: boolean;
}

/** A number as short as round-trips (no `+` in the exponent: pgf's reader wants `1e21`). */
export function texNum(v: number): string {
  if (Number.isNaN(v)) return 'nan';
  if (!Number.isFinite(v)) return v > 0 ? 'inf' : '-inf';
  return String(v).replace('e+', 'e');
}

/** A tick value cleaned of floating-point noise. */
const clean = (v: number): number => Number(v.toPrecision(12));
/** Printed as pgfplots' `fixed` with `precision` (trailing zeros dropped) and a minus sign. */
const fixed = (v: number, p: number): string => {
  const s = String(Number(v.toFixed(p)));
  return s === '-0' ? '0' : s.replace('-', '−');
};

/** Nice linear ticks of [lo, hi] (scaled by 10**scale), at most `max`. */
function linear(lo: number, hi: number, max: number, scale: number, integer: boolean): AxisTicks {
  const a = lo / exp10(scale);
  const b = hi / exp10(scale);
  const raw = (b - a) / Math.max(1, max);
  const e = Math.floor(Math.log10(raw));
  let step = 10 * exp10(e);
  let m = 10;
  for (const q of [1, 2, 5]) if (q * exp10(e) >= raw * (1 - 1e-9)) {
    step = q * exp10(e);
    m = q;
    break;
  }
  if (m === 10) m = 1;
  if (integer && scale === 0 && step < 1) {
    step = 1;
    m = 1;
  }
  const p = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  const at: number[] = [];
  const text: string[] = [];
  for (let n = Math.ceil(a / step - 1e-9); n <= Math.floor(b / step + 1e-9); n++) {
    const v = clean(n * step);
    at.push(clean(v * exp10(scale)));
    text.push(fixed(v, p));
  }
  const minor = integer && scale === 0 && step <= 5 ? step - 1 : m === 2 ? 3 : 4;
  return { at, text, explicit: false, scale, precision: p, minor, log: false };
}

function logTicks(lo: number, hi: number, max: number): AxisTicks {
  const d0 = Math.ceil(Math.log10(lo) - 1e-9);
  const d1 = Math.floor(Math.log10(hi) + 1e-9);
  if (d1 - d0 < 1) {
    // Less than two decades shown: 1, 2 and 5 of each decade, written out.
    const at: number[] = [];
    for (let d = d0 - 1; d <= d1; d++) for (const q of [1, 2, 5]) {
      const v = clean(q * exp10(d));
      if (v >= lo * (1 - 1e-9) && v <= hi * (1 + 1e-9)) at.push(v);
    }
    const text = at.map((v) => fixed(v, Math.max(0, -Math.floor(Math.log10(v) + 1e-9))));
    return { at, text, explicit: true, scale: 0, precision: 0, minor: 0, log: true };
  }
  const stride = Math.max(1, Math.ceil((d1 - d0 + 1) / Math.max(2, max)));
  const at: number[] = [];
  const text: string[] = [];
  for (let d = d0; d <= d1; d++) if (d % stride === 0 || stride === 1) {
    at.push(exp10(d));
    text.push(`10${String(d).replace('-', '−')}`);
  }
  return { at, text, explicit: false, scale: 0, precision: 0, minor: 0, log: true };
}

function clockTicks(lo: number, hi: number, utc: boolean): AxisTicks {
  const span = hi - lo;
  const s = (CLOCK_STEPS.find((q) => span / (q * 1000) <= 5) ?? 86400) * 1000;
  const at: number[] = [];
  const text: string[] = [];
  const two = (n: number) => String(n).padStart(2, '0');
  for (let v = Math.ceil(lo / s) * s; v <= hi + 1e-6; v += s) {
    const t = new Date(v);
    const [h, m, sec] = utc ? [t.getUTCHours(), t.getUTCMinutes(), t.getUTCSeconds()] : [t.getHours(), t.getMinutes(), t.getSeconds()];
    at.push(v);
    text.push(s < 60000 ? `${two(h)}:${two(m)}:${two(sec)}` : `${two(h)}:${two(m)}`);
  }
  return { at, text, explicit: true, scale: 0, precision: 0, minor: 0, log: false };
}

/** The ticks of one axis of a panel, `len` pt long. */
export function axisTicks(p: PyPanel, which: 'x' | 'y', len: number, S: TexScale): AxisTicks {
  const cat = which === 'x' ? p.xCategories : p.yCategories;
  const [lo, hi] = which === 'x' ? p.xLim : p.yLim;
  if (cat) {
    const keep = cat.at.map((v, i) => i).filter((i) => cat.at[i] >= Math.min(lo, hi) && cat.at[i] <= Math.max(lo, hi));
    return { at: keep.map((i) => cat.at[i]), text: keep.map((i) => cat.labels[i]), explicit: true, scale: 0, precision: 0, minor: 0, log: false };
  }
  const a = Math.min(lo, hi);
  const b = Math.max(lo, hi);
  if (!(b > a) || !Number.isFinite(a) || !Number.isFinite(b)) return { at: [], text: [], explicit: false, scale: 0, precision: 0, minor: 0, log: false };
  if (which === 'x' && p.xTime && p.xTime !== 'seconds') return clockTicks(a, b, p.xTime === 'clock-utc');
  const log = which === 'x' ? p.xLog : p.yLog;
  const vertical = which === 'y';
  const pitch = vertical ? 2.6 * S.fs : 2.4 * S.fs;
  let max = Math.max(2, Math.min(vertical ? 8 : 9, Math.floor(len / pitch)));
  if (log && a > 0) return logTicks(a, b, max);
  const scale = which === 'y' ? p.yExp : p.xTime === 'seconds' ? 3 : 0;
  const integer = which === 'x' && p.xInteger;
  for (;;) {
    const t = linear(a, b, max, scale, integer);
    if (vertical || max <= 2) return t;
    const wide = Math.max(...t.text.map((s) => textWidth(s, S.fs)));
    if (t.at.length * (wide + 1.2 * S.fs) <= len) return t;
    max--;
  }
}

// ── The plan ──────────────────────────────────────────────────────────────────────────────────────────────────────

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PanelPlan {
  p: PyPanel;
  box: Box;
  xt: AxisTicks;
  yt: AxisTicks;
  xTicks: boolean;
  xLabel: boolean;
  /** E4c: the y label's lines and size (fitText.ts' fitStack: never touching the next label of its column). */
  yLab: StackFit | null;
  /** E4c: the colour bar's label is written (it is no longer than the bar), and its end labels hang outside its ends. */
  barLabel: boolean;
  barOut: boolean;
}

export interface LegendPlan {
  entries: PySeries[];
  /** The panel (index into `panels`) whose axis draws it, and its anchor point in figure pt with the node anchor. */
  panel: number;
  x: number;
  y: number;
  anchor: string;
  cols: number;
  box: boolean;
  w: number;
  h: number;
  /** Where it went (for the comment). */
  where: string;
}

export interface TexPlan {
  S: TexScale;
  W: number;
  H: number;
  panels: PanelPlan[];
  legend: LegendPlan | null;
  /** Margin around the figure's text. */
  edge: number;
  /** The colour bar's width and its gap from the panel. */
  bar: { w: number; gap: number };
  /** K28 (BL720): the corner texts (`PyText.over`) with no free corner, by id: written over their panel. */
  over: ReadonlySet<string>;
}

const INSIDE: Record<string, [number, number, string]> = {
  'upper right': [1, 1, 'north east'], 'upper left': [0, 1, 'north west'], 'lower left': [0, 0, 'south west'], 'lower right': [1, 0, 'south east'],
  'upper center': [0.5, 1, 'north'], 'lower center': [0.5, 0, 'south'], 'center left': [0, 0.5, 'west'], 'center right': [1, 0.5, 'east'], center: [0.5, 0.5, 'center'],
};
const CORNERS = ['upper right', 'upper left', 'lower left', 'lower right'];

/** The legend's entries and size in `cols` columns. */
function legendSize(entries: PySeries[], cols: number, S: TexScale): { w: number; h: number; cell: number } {
  const cell = Math.max(...entries.map((s) => 17 + 9 + textWidth(s.label ?? '', S.fs)));
  const rows = Math.ceil(entries.length / cols);
  return { w: cols * cell + 6, h: rows * (1.3 * S.fs + 1.5) + 5, cell };
}

/** Panel fractions of a data point (NaN outside the scale). */
export function fracOf(p: PyPanel): (x: number, y: number) => [number, number] {
  const f = (v: number, [a, b]: readonly [number, number], log: boolean) => (log ? (v > 0 ? (Math.log10(v) - Math.log10(a)) / (Math.log10(b) - Math.log10(a)) : NaN) : (v - a) / (b - a));
  return (x, y) => [f(x, p.xLim, p.xLog), f(y, p.yLim, p.yLog)];
}

/** Does the segment (a → b, panel fractions) touch the rectangle r? (Liang–Barsky.) */
function hits(ax: number, ay: number, bx: number, by: number, r: [number, number, number, number]): boolean {
  if (![ax, ay, bx, by].every(Number.isFinite)) return false;
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dy = by - ay;
  for (const [pp, q] of [[-dx, ax - r[0]], [dx, r[2] - ax], [-dy, ay - r[1]], [dy, r[3] - ay]] as const) {
    if (pp === 0) {
      if (q < 0) return false;
    } else {
      const t = q / pp;
      if (pp < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
      if (t0 > t1) return false;
    }
  }
  return true;
}

type Frac = [number, number, number, number];

/** The corners a corner text may go to (panel fractions), its own first, and its box there in panel fractions. */
export const cornersOf = (s: PyText): [number, number][] => [[s.x, s.y], ...([[1, 1], [0, 1], [1, 0], [0, 0]] as [number, number][]).filter(([a, b]) => a !== s.x || b !== s.y)];
export function cornerRect(s: PyText, t: string, cx: number, cy: number, box: { w: number; h: number }, S: TexScale): Frac {
  const [tw, th] = textSize(s, t, box, S);
  const ox = Math.abs((s.dx ?? 0) * S.k) / box.w;
  const oy = Math.abs((s.dy ?? 0) * S.k) / box.h;
  const x0 = cx === 1 ? 1 - ox - tw : ox;
  const y0 = cy === 1 ? 1 - oy - th : oy;
  return [x0, y0, x0 + tw, y0 + th];
}
/** A chart text's size in panel fractions, with some room. */
export function textSize(s: PyText, t: string, box: { w: number; h: number }, S: TexScale): [number, number] {
  const ls = t.split('\n');
  return [(1.15 * Math.max(...ls.map((l) => textWidth(l, s.size * S.k))) * (s.bold ? 1.08 : 1)) / box.w, (1.4 * ls.length * s.size * S.k) / box.h];
}

/** K28 (BL720): whether a corner text is free at `r`: of the data and, with `over`, of the guide lines and the legend. */
export function cornerFree(s: PyText, p: PyPanel, r: Frac, legend: Frac | null): boolean {
  if (covered(p, r)) return false;
  if (!s.over) return true;
  if (legend && legend[0] < r[2] && legend[2] > r[0] && legend[1] < r[3] && legend[3] > r[1]) return false;
  const F = fracOf(p);
  return !p.series.some((g) => g.kind === 'hline' && g.y.some((v) => {
    const y = F(0, v)[1];
    // As far from a line as a fifth of the text's height.
    const gap = (r[3] - r[1]) / 5;
    return y > r[1] - gap && y < r[3] + gap;
  }));
}

/** The legend's box in the fractions of panel `q`, or null without one. */
export function legendFrac(L: LegendPlan | null, q: PanelPlan): Frac | null {
  if (!L) return null;
  const x0 = (L.x - (L.anchor.includes('east') ? L.w : L.anchor.includes('west') ? 0 : L.w / 2) - q.box.x) / q.box.w;
  const y0 = (L.y - (L.anchor.includes('north') ? L.h : L.anchor.includes('south') ? 0 : L.h / 2) - q.box.y) / q.box.h;
  return [x0, y0, x0 + L.w / q.box.w, y0 + L.h / q.box.h];
}

/** Does any data series of the panel cover the rectangle (panel fractions x0, y0, x1, y1)? */
export function covered(p: PyPanel, r: [number, number, number, number]): boolean {
  const F = fracOf(p);
  const seg = (x0: number, y0: number, x1: number, y1: number) => {
    const [ax, ay] = F(x0, y0);
    const [bx, by] = F(x1, y1);
    return hits(ax, ay, bx, by, r);
  };
  const box = (x0: number, y0: number, x1: number, y1: number) => seg(x0, y0, x1, y0) || seg(x1, y0, x1, y1) || seg(x1, y1, x0, y1) || seg(x0, y1, x0, y0) || seg(x0, y0, x1, y1);
  for (const s of p.series) {
    if (!DATA_KINDS.has(s.kind)) continue;
    switch (s.kind) {
      case 'line': {
        const br = new Set(s.breaks ?? []);
        for (let i = 0; i < s.x.length; i++) if (seg(s.x[i], s.y[i], s.x[i], s.y[i]) || (i > 0 && !br.has(i) && seg(s.x[i - 1], s.y[i - 1], s.x[i], s.y[i]))) return true;
        break;
      }
      case 'points':
        for (let i = 0; i < s.x.length; i++) {
          const [fx] = F(s.x[i], 0);
          const fy = s.yAxes ? s.y[i] : F(0, s.y[i])[1];
          if (hits(fx, fy, fx, fy, r)) return true;
        }
        break;
      case 'step':
        for (let i = 0; i < s.y.length; i++) if (s.fill ? box(s.edges[i], 0, s.edges[i + 1], s.y[i]) : seg(s.edges[i], s.y[i], s.edges[i + 1], s.y[i]) || (i > 0 && seg(s.edges[i], s.y[i - 1], s.edges[i], s.y[i]))) return true;
        break;
      case 'bars':
        for (let i = 0; i < s.x.length; i++) {
          const x0 = s.align === 'center' ? s.x[i] - s.width / 2 : s.x[i];
          if (box(x0, p.yLog ? p.yLim[0] : 0, x0 + s.width, s.height[i])) return true;
        }
        break;
      case 'errorbar':
        for (let i = 0; i < s.x.length; i++) if (seg(s.x[i], s.y[i] - s.err[i], s.x[i], s.y[i] + s.err[i])) return true;
        break;
      case 'band':
      case 'fill': {
        const lo = s.kind === 'band' ? s.y.map((v, i) => v - s.err[i]) : s.lo;
        const hi = s.kind === 'band' ? s.y.map((v, i) => v + s.err[i]) : s.hi;
        const br = new Set(s.kind === 'band' ? (s.breaks ?? []) : []);
        for (let i = 1; i < s.x.length; i++) if (!br.has(i) && box(s.x[i - 1], Math.min(lo[i - 1], lo[i]), s.x[i], Math.max(hi[i - 1], hi[i]))) return true;
        break;
      }
    }
  }
  return false;
}

/**
 * E4d: the boxes of a panel's texts in its fractions (x0, y0, x1, y1, y up): the builders' texts (the carry names, the
 * common mode's note) as the writer anchors them, and the notes' texts around their points, estimated as textWidth.
 */
function textFracs(q: PanelPlan, S: TexScale, notes: readonly PyNote[], over: ReadonlySet<string>): [number, number, number, number][] {
  const p = q.p;
  const F = fracOf(p);
  const out: [number, number, number, number][] = [];
  const put = (fx: number, fy: number, w: number, h: number, ha: string, va: string) => {
    if (!Number.isFinite(fx) || !Number.isFinite(fy)) return;
    const x0 = fx - (ha === 'right' ? w : ha === 'center' ? w / 2 : 0);
    const y0 = fy - (va === 'top' ? h : va === 'center' ? h / 2 : 0);
    out.push([x0, y0, x0 + w, y0 + h]);
  };
  for (const s of p.series) {
    if (s.kind !== 'text' || over.has(s.id)) continue;
    const z = s.size * S.k;
    const fx = s.frame === 'axes' ? s.x : F(s.x, 0)[0];
    const fy = s.frame === 'data' ? F(0, s.y)[1] : s.y;
    put(fx + ((s.dx ?? 0) * S.k) / q.box.w, fy + ((s.dy ?? 0) * S.k) / q.box.h, (textWidth(s.text, z) * (s.bold ? 1.08 : 1)) / q.box.w, (1.2 * z) / q.box.h, s.ha, s.va);
  }
  for (const n of notes) {
    if (!n.text) continue;
    const [fx, fy] = F(n.kind === 'arrow' && n.x2 !== undefined ? n.x2 : n.x, n.kind === 'arrow' && n.y2 !== undefined ? n.y2 : n.y);
    const z = S.fs;
    put(fx, fy, (textWidth(n.text, z) + 8) / q.box.w, (1.6 * z) / q.box.h, 'center', 'center');
  }
  return out;
}

/** The figure's plan: every panel's rectangle and ticks, and the legend's place. K28 (BL720): planned again with room over
 *  the panel of a corner text that finds no free corner (`PyText.over`). */
export function texPlan(fig: PyFigure, lay: SetupLayout): TexPlan {
  const plan = planOver(fig, lay, new Set());
  const none = plan.panels.flatMap((q) => q.p.series.filter((s): s is PyText => s.kind === 'text' && !!s.over && !cornersOf(s).some(([a, b]) => cornerFree(s, q.p, cornerRect(s, s.text, a, b, q.box, plan.S), legendFrac(plan.legend, q)))).map((s) => s.id));
  return none.length ? planOver(fig, lay, new Set(none)) : plan;
}

function planOver(fig: PyFigure, lay: SetupLayout, over: ReadonlySet<string>): TexPlan {
  const S = texScale(fig, lay);
  const W = lay.widthPt;
  const H = lay.heightPt;
  const edge = 2.5 * S.k;
  const tickOut = fig.look?.ticks === 'in' ? 0 : 4 * S.k;
  const bar = { w: 0.035 * W, gap: 0.015 * W + 2 };
  const look = fig.look;
  const n = fig.panels.length;
  // The room of the texts over a panel.
  const lift = (p: PyPanel): number => Math.max(0, ...p.series.map((s) => (s.kind === 'text' && over.has(s.id) ? 1.35 * s.size * S.k : 0)));
  const cells = fig.grid ? fig.grid.cells.filter((c) => fig.panels.some((p) => p.id === c.panel)) : fig.panels.map((p, i) => ({ panel: p.id, row: i, col: 0, colSpan: 1 }));
  const rows = fig.grid ? fig.grid.rows : n;
  const cols = fig.grid ? fig.grid.cols : 1;
  const shared = !fig.grid && n > 1 && fig.panels.slice(1).every((p) => p.xFrom === fig.panels[0].id);
  const panelOf = (id: string) => fig.panels.find((p) => p.id === id) as PyPanel;
  const rowShare = Array.from({ length: rows }, (_, r) => Math.max(1e-6, ...cells.filter((c) => c.row === r).map((c) => panelOf(c.panel).share)));
  const entries = fig.panels.flatMap((p) => p.series.filter((s) => s.label !== null));
  const lg: PyLegend | null = fig.legend && entries.length && fig.panels.some((p) => p.id === fig.legend!.panel) ? fig.legend : null;

  const layout = (above: number, guess: PanelPlan[] | null, extra: { right: number; below: number }): PanelPlan[] => {
    const plans = cells.map((c, i) => {
      const p = panelOf(c.panel);
      const g = guess?.[i];
      const xTicks = !(shared && c.row < rows - 1);
      return {
        p, c, xTicks, xLabel: p.xLabel !== null,
        xt: axisTicks(p, 'x', g ? g.box.w : (W * 0.75) / cols, S),
        yt: axisTicks(p, 'y', g ? g.box.h : (H * 0.6) / rows, S),
        yLab: (p.yLabel ? { lines: [p.yLabel], size: S.ls, room: Infinity } : null) as StackFit | null,
        barLabel: false,
        barOut: false,
      };
    });
    // E4c: with the first pass's boxes, each column's y labels fitted to their rooms (as Python's fit_labels).
    if (guess) {
      for (let col = 0; col < cols; col++) {
        const idx = plans.map((q, i) => i).filter((i) => plans[i].c.col === col).sort((a, b) => guess[b].box.y - guess[a].box.y);
        const fits = fitStack(idx.map((i) => ({ top: H - guess[i].box.y - guess[i].box.h, bottom: H - guess[i].box.y, text: plans[i].p.yLabel ?? '' })), textWidth, S.ls, S.fs);
        idx.forEach((i, j) => (plans[i].yLab = fits[j]));
      }
    }
    const left = new Array<number>(cols).fill(edge);
    const bottom = new Array<number>(rows).fill(0);
    const top = new Array<number>(rows).fill(0);
    let right = edge;
    for (const q of plans) {
      const { p, c } = q;
      const yw = Math.max(0, ...q.yt.text.map((t) => (q.yt.log && !q.yt.explicit ? textWidth('10', S.fs) + textWidth(t.slice(2), 0.7 * S.fs) : textWidth(t, S.fs))));
      left[c.col] = Math.max(left[c.col], edge + (q.yLab ? 1.25 * q.yLab.lines.length * q.yLab.size + 0.3 * S.ls : 0) + yw + 0.4 * S.fs + tickOut);
      const xh = q.xTicks ? tickOut + 0.4 * S.fs + (q.xt.log && !q.xt.explicit ? 1.35 : 1.0) * S.fs : 0;
      const last = c.row === rows - 1;
      bottom[c.row] = Math.max(bottom[c.row], xh + (q.xLabel ? 0.35 * S.ls + 1.2 * S.ls : 0) + (last ? edge : q.xTicks ? 0.5 * S.fs : 0.6 * S.fs));
      top[c.row] = Math.max(top[c.row], 0.6 * S.fs + Math.max(p.title ? 1.45 * 11 * S.k : 0, lift(p)) + (c.row === 0 ? edge : 0));
      const lastLabel = q.xTicks && q.xt.text.length ? textWidth(q.xt.text[q.xt.text.length - 1], S.fs) / 2 : 0;
      let r = edge + lastLabel;
      const mesh = p.series.find((s) => s.kind === 'mesh');
      if (mesh && mesh.kind === 'mesh') {
        // E4c: the bar's label only when it is no longer than the bar (as Python's mesh), its two end labels outside
        // its ends when they would come near each other centred on them.
        const h = guess ? guess[plans.indexOf(q)].box.h : Infinity;
        q.barLabel = !!mesh.bar.label && textWidth(mesh.bar.label, S.ls) <= h;
        q.barOut = mesh.bar.ticks.length === 2 && h < 3 * S.fs;
        r = Math.max(r, edge + bar.gap + bar.w + tickOut + 0.4 * S.fs + Math.max(...mesh.bar.ticks.map((t) => textWidth(barTick(t), S.fs))) + (q.barLabel ? 1.5 * S.ls : 0));
      }
      if (c.col + (c.colSpan ?? 1) === cols) right = Math.max(right, r);
    }
    if (look?.title) top[0] += 1.5 * 12 * (look.titleScale ?? 1) * S.k;
    top[0] += above;
    right += extra.right;
    bottom[rows - 1] += extra.below;
    const colGap = 0.8 * S.fs;
    const colW = Math.max(10, (W - left.reduce((a, b) => a + b, 0) - right - (cols - 1) * colGap) / cols);
    const colX: number[] = [];
    let x = 0;
    for (let c = 0; c < cols; c++) {
      x += left[c];
      colX.push(x);
      x += colW + colGap;
    }
    const plotH = Math.max(10, H - top.reduce((a, b) => a + b, 0) - bottom.reduce((a, b) => a + b, 0));
    const total = rowShare.reduce((a, b) => a + b, 0);
    const rowY: number[] = [];
    const rowH: number[] = [];
    let y = H;
    for (let r = 0; r < rows; r++) {
      y -= top[r];
      rowH.push((plotH * rowShare[r]) / total);
      y -= rowH[r];
      rowY.push(y);
      y -= bottom[r];
    }
    return plans.map((q) => {
      const span = q.c.colSpan ?? 1;
      const end = q.c.col + span - 1;
      const w = colX[end] + colW - colX[q.c.col];
      return { p: q.p, xt: q.xt, yt: q.yt, xTicks: q.xTicks, xLabel: q.xLabel, yLab: q.yLab, barLabel: q.barLabel, barOut: q.barOut, box: { x: colX[q.c.col], y: rowY[q.c.row], w, h: rowH[q.c.row] } };
    });
  };
  const twice = (above: number, extra: { right: number; below: number }) => layout(above, layout(above, null, extra), extra);

  if (!lg) return { S, W, H, over, panels: twice(0, { right: 0, below: 0 }), legend: null, edge, bar };
  const box = lg.frameon !== false;
  const li = (plans: PanelPlan[]) => Math.max(0, plans.findIndex((q) => q.p.id === lg.panel));
  const span = (plans: PanelPlan[]) => [Math.min(...plans.map((q) => q.box.x)), Math.max(...plans.map((q) => q.box.x + q.box.w))];
  const fit = (cell: number) => Math.max(1, Math.floor((W - 2 * edge) / cell));
  if (lg.loc === 'outside right') {
    const sz = legendSize(entries, lg.ncols ?? 1, S);
    const panels = twice(0, { right: sz.w + 4 * S.k, below: 0 });
    const topY = Math.max(...panels.map((q) => q.box.y + q.box.h));
    return { S, W, H, over, panels, edge, bar, legend: { entries, panel: li(panels), x: W - edge - sz.w, y: topY, anchor: 'north west', cols: lg.ncols ?? 1, box, ...sz, where: 'right of the panels' } };
  }
  if (lg.loc === 'below') {
    let colsN = Math.min(entries.length, lg.ncols ?? 1);
    let sz = legendSize(entries, colsN, S);
    while (colsN > 1 && sz.w > W - 2 * edge) sz = legendSize(entries, --colsN, S);
    const panels = twice(0, { right: 0, below: sz.h + 2 * S.k });
    const [a, b] = span(panels);
    return { S, W, H, over, panels, edge, bar, legend: { entries, panel: li(panels), x: (a + b) / 2, y: edge, anchor: 'south', cols: colsN, box, ...sz, where: 'below the panels' } };
  }
  const inside = (panels: PanelPlan[], loc: string, at = li(panels)): LegendPlan => {
    const q = panels[at];
    const sz = legendSize(entries, lg.ncols ?? 1, S);
    const [fx, fy, anchor] = INSIDE[loc] ?? INSIDE['upper right'];
    const inset = 4 * S.k;
    const x = q.box.x + fx * q.box.w + (fx === 0 ? inset : fx === 1 ? -inset : 0);
    const y = q.box.y + fy * q.box.h + (fy === 0 ? inset : fy === 1 ? -inset : 0);
    return { entries, panel: at, x, y, anchor, cols: lg.ncols ?? 1, box, ...sz, where: `in the panel, ${loc}` };
  };
  const panels = twice(0, { right: 0, below: 0 });
  if (lg.keep || lg.loc !== 'best') return { S, W, H, over, panels, edge, bar, legend: inside(panels, lg.loc) };
  // K27b (BL593): a stack's places in order (the drawn figure's first), else the corners of the legend's panel.
  const tries = lg.places ? lg.places.map((p) => ({ at: panels.findIndex((q) => q.p.id === p.panel), loc: p.loc as string })).filter((p) => p.at >= 0) : CORNERS.map((loc) => ({ at: li(panels), loc }));
  const wordsOf = new Map<number, ReturnType<typeof textFracs>>();
  for (const { at, loc } of tries) {
    const q = panels[at];
    if (!wordsOf.has(at)) wordsOf.set(at, textFracs(q, S, fig.notes.filter((nt) => nt.panel === q.p.id), over));
    const words = wordsOf.get(at)!;
    const meets = (r: [number, number, number, number]) => words.some((b) => b[0] < r[2] && b[2] > r[0] && b[1] < r[3] && b[3] > r[1]);
    const L = inside(panels, loc, at);
    const x0 = L.anchor.includes('east') ? L.x - L.w : L.x;
    const y0 = L.anchor.includes('north') ? L.y - L.h : L.y;
    const r: [number, number, number, number] = [(x0 - q.box.x - 1) / q.box.w, (y0 - q.box.y - 1) / q.box.h, (x0 + L.w - q.box.x + 1) / q.box.w, (y0 + L.h - q.box.y + 1) / q.box.h];
    if (L.w <= q.box.w * 0.9 && L.h <= q.box.h * 0.9 && !covered(q.p, r) && !meets(r)) return { S, W, H, over, panels, edge, bar, legend: L };
  }
  // No corner is free of data and texts: above the panels, in as many columns as fit.
  const cell = legendSize(entries, 1, S).cell;
  const colsN = Math.min(entries.length, fit(cell));
  const sz = legendSize(entries, colsN, S);
  const up = twice(sz.h + 2 * S.k, { right: 0, below: 0 });
  const [a, b] = span(up);
  const topY = Math.max(...up.map((p) => p.box.y + p.box.h + Math.max(p.p.title ? 1.45 * 11 * S.k : 0, lift(p.p))));
  return { S, W, H, over, panels: up, edge, bar, legend: { entries, panel: li(up), x: (a + b) / 2, y: topY + 0.6 * S.fs + 1, anchor: 'south', cols: colsN, box, ...sz, where: 'above the panels (no corner is free of data and texts)' } };
}

/** A colour bar's tick label (`%.2g`, as python.ts). */
export function barTick(v: number): string {
  return String(Number(v.toPrecision(2))).replace('-', '−');
}
