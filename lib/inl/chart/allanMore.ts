/**
 * K11 (BL289): what the Averaging chart can add to its one code (lib/inl/chart/arch.ts `allanList`): other codes'
 * Allan deviation drawn over it (the lowest, mid-scale and highest codes with series, `others`), and every code's
 * minimum averaging time against its level as a strip under the plot (`strip`; a code whose deviation still falls at
 * its longest time drawn hollow, at that time). Both are traces (`code:<c>`, `strip`) the legend and Show ▾ hide.
 */
import { linearTicks, logTicks } from '../../plotter/ticks';
import { textItem, type DisplayItem } from '../../plotter/scene/list';
import type { AllanCurve, ArchResult } from '../arch';
import { linearPanel, viewDomain, type ChartPanel, type ChartView, type TraceSink } from '../plot/frame';
import { padded, TICK_PX } from './results';
import { font, OKABE_ITO, type ChartTheme } from './theme';

const finite = (v: number) => Number.isFinite(v);

export interface AllanOther {
  code: number;
  curve: AllanCurve;
  colour: string;
}

/** Every code with a series: its level (V), its smallest Allan deviation and where (s, or readings without times). */
export interface AllanStrip {
  codes: Float64Array;
  level: Float64Array;
  at: Float64Array;
  adev: Float64Array;
  /** 1 where the deviation still falls at the longest time (the true minimum is later). */
  edge: Uint8Array;
}

/** The strip's room under the plot: a gap, the strip and its axis. */
export const STRIP_GAP = 8;
export const STRIP_H = 44;
export const STRIP_AXIS = 30;
export const STRIP_ROOM = STRIP_GAP + STRIP_H + STRIP_AXIS;

export interface StripBox {
  y: number;
  h: number;
  x0: number;
  x1: number;
  /** log10 of the strip's y ends. */
  ly0: number;
  ly1: number;
}

const firstCurve = (q: { curves: AllanCurve[] }) => q.curves.find((v) => v.m.length) ?? null;

/** The lowest, mid-scale and highest codes with series, but `shown` (at most three, each once). */
export function allanOthers(arch: ArchResult | null, shown: number): AllanOther[] {
  const al = arch?.allan;
  if (!al) return [];
  const has = al.codes.filter((q) => firstCurve(q));
  if (!has.length) return [];
  const want = [has[0].code, al.midCode, has[has.length - 1].code];
  const out: AllanOther[] = [];
  for (const c of want) {
    if (c === null || c === shown || out.some((o) => o.code === c)) continue;
    const q = has.find((h) => h.code === c);
    const curve = q && firstCurve(q);
    if (curve) out.push({ code: c, curve, colour: OKABE_ITO[[1, 2, 3][out.length]] });
  }
  return out;
}

/** Every code's minimum against its level (`levelOf` from the source's table); null with fewer than two codes. */
export function allanStrip(arch: ArchResult | null, levelOf: (code: number) => number, timed: boolean): AllanStrip | null {
  const al = arch?.allan;
  if (!al) return null;
  const rows: Array<[number, number, number, number, number]> = [];
  for (const q of al.codes) {
    const c = firstCurve(q);
    const v = levelOf(q.code);
    const at = c ? (timed ? c.min.tauS : c.min.m) : NaN;
    if (c && finite(v) && at > 0 && c.min.adev > 0) rows.push([q.code, v, at, c.min.adev, c.min.atEdge ? 1 : 0]);
  }
  if (rows.length < 2) return null;
  rows.sort((a, b) => a[1] - b[1]);
  const col = (k: number) => Float64Array.from(rows, (r) => r[k]);
  return { codes: col(0), level: col(1), at: col(2), adev: col(3), edge: Uint8Array.from(rows, (r) => r[4]) };
}

/** The strip's box under a plot whose x axis ends at `bottom` (its labels in the 36 px below). */
export function stripBox(s: AllanStrip, bottom: number, view?: ChartView | null): StripBox {
  const y = bottom + 36 + STRIP_GAP - 10;
  let [x0, x1] = padded(s.level[0], s.level[s.level.length - 1], 1e-9);
  let lo = Infinity;
  let hi = 0;
  for (const v of s.at) (lo = Math.min(lo, v)), (hi = Math.max(hi, v));
  let ly0 = Math.log10(lo) - 0.15;
  let ly1 = Math.log10(hi) + 0.15;
  const vx = viewDomain(view, 'strip', 'x');
  if (vx) [x0, x1] = vx;
  const vy = viewDomain(view, 'strip', 'y', true);
  if (vy) [ly0, ly1] = [Math.log10(vy[0]), Math.log10(vy[1])];
  return { y, h: STRIP_H, x0, x1, ly0, ly1 };
}

export function stripPanel(B: StripBox, plotX: number, plotW: number): ChartPanel {
  return { ...linearPanel('strip', plotX, B.y, plotW, B.h, B.x0, B.x1, 10 ** B.ly0, 10 ** B.ly1), yLog: true };
}

/** The other codes' Allan deviation, thin lines under the shown code's. */
export function drawOthers(T: TraceSink, inner: DisplayItem[], others: readonly AllanOther[], xs: (c: AllanCurve) => ArrayLike<number>, X: (v: number) => number, Y: (v: number) => number): void {
  for (const o of others) {
    const x = xs(o.curve);
    const xy: number[] = [];
    for (let i = 0; i < x.length; i++) if (x[i] > 0 && o.curve.adev[i] > 0 && finite(o.curve.adev[i])) xy.push(X(x[i]), Y(o.curve.adev[i]));
    if (xy.length < 4) continue;
    const pts = Float64Array.from(xy);
    T.put(inner, `code:${o.code}`, { k: 'path', xy: pts, stroke: { color: o.colour, width: 1.25 } });
    T.put(inner, `code:${o.code}`, { k: 'markers', shape: 'diamond', xy: pts, size: 2.5, color: o.colour });
  }
}

export interface StripWords {
  x: string;
  y: string;
}

/** The strip: each code's minimum time against its level (hollow where still falling), the shown code ringed. */
export function drawStrip(T: TraceSink, items: DisplayItem[], s: AllanStrip, B: StripBox, plotX: number, plotW: number, th: ChartTheme, colour: string, shown: number, w: StripWords, hover: number | null): void {
  const tf = font(th.mono, TICK_PX);
  items.push({ k: 'rect', x: plotX, y: B.y, w: plotW, h: B.h, fill: th.plot, stroke: { color: th.grid, width: 1 } });
  const X = (v: number) => plotX + ((v - B.x0) / (B.x1 - B.x0)) * plotW;
  const Y = (v: number) => B.y + B.h - ((Math.log10(v) - B.ly0) / (B.ly1 - B.ly0)) * B.h;
  const grid: number[] = [];
  const xt = linearTicks(B.x0, B.x1, { lengthPx: plotW, fontPx: TICK_PX, prefixInLabel: true, fmt: 'si' });
  for (const t of xt.ticks) {
    const px = Math.round(X(t.value)) + 0.5;
    grid.push(px, B.y, px, B.y + B.h);
    items.push(textItem(t.label, px, B.y + B.h + 3, tf, th.ink2, 'center', 'top'));
  }
  const yt = logTicks(10 ** B.ly0, 10 ** B.ly1, { lengthPx: B.h, vertical: true, fontPx: TICK_PX, fmt: 'si' });
  for (const t of yt.ticks) {
    if (t.minor) continue;
    const py = Math.round(Y(t.value)) + 0.5;
    grid.push(plotX, py, plotX + plotW, py);
    items.push(textItem(t.label, plotX - 4, py, tf, th.ink2, 'right', 'middle'));
  }
  if (grid.length) items.push({ k: 'path', xy: Float64Array.from(grid), segments: true, stroke: { color: th.grid, width: 1 } });
  items.push(textItem(w.x, plotX + plotW / 2, B.y + B.h + 16, font(th.sans, 10.5), th.ink2, 'center', 'top'));
  items.push(textItem(w.y, plotX + 4, B.y + 2, font(th.sans, 10), th.ink2, 'left', 'top', { maxWidth: plotW / 2 }));
  const inner: DisplayItem[] = [];
  const full: number[] = [];
  const open: number[] = [];
  let ring: [number, number] | null = null;
  for (let i = 0; i < s.codes.length; i++) {
    const px = X(s.level[i]);
    const py = Y(s.at[i]);
    (s.edge[i] ? open : full).push(px, py);
    if (s.codes[i] === shown) ring = [px, py];
  }
  if (full.length) T.put(inner, 'strip', { k: 'markers', shape: 'circle', xy: Float64Array.from(full), size: 3, color: colour, alpha: 0.85 });
  if (open.length) T.put(inner, 'strip', { k: 'markers', shape: 'triangle', xy: Float64Array.from(open), size: 3.5, color: colour, alpha: 0.4 });
  if (ring) T.put(inner, 'strip', { k: 'markers', shape: 'circle', xy: Float64Array.of(ring[0], ring[1]), size: 6, color: th.accent, alpha: 0.9 });
  if (hover !== null && hover >= 0 && hover < s.codes.length) {
    const px = Math.round(X(s.level[hover])) + 0.5;
    inner.push({ k: 'path', xy: Float64Array.of(px, B.y, px, B.y + B.h), stroke: { color: th.ink2, width: 1, dash: [2, 2] } });
  }
  items.push({ k: 'clip', x: plotX, y: B.y, w: plotW, h: B.h, items: inner });
}

/** The strip's code nearest a pixel inside the strip (−1 outside it). */
export function stripIndexAt(s: AllanStrip, B: StripBox, plotX: number, plotW: number, px: number, py: number): number {
  if (px < plotX || px > plotX + plotW || py < B.y - 4 || py > B.y + B.h + 4) return -1;
  const v = B.x0 + ((px - plotX) / plotW) * (B.x1 - B.x0);
  let best = -1;
  for (let i = 0; i < s.level.length; i++) if (best < 0 || Math.abs(s.level[i] - v) < Math.abs(s.level[best] - v)) best = i;
  return best;
}

/** K7p (BL286): the shown curve's 95 % bounds (`AllanCurve.ci`, by its noise type and equivalent degrees of freedom) as
 *  a faint band under it, trace `ci`; nothing without bounds. */
export function drawBounds(T: TraceSink, inner: DisplayItem[], c: AllanCurve, xs: ArrayLike<number>, X: (v: number) => number, Y: (v: number) => number, colour: string): void {
  const ci = c.ci;
  if (!ci) return;
  const up: number[] = [];
  const dn: number[] = [];
  for (let i = 0; i < xs.length; i++) {
    if (!(xs[i] > 0 && ci.lo[i] > 0 && finite(ci.hi[i]))) continue;
    up.push(X(xs[i]), Y(ci.hi[i]));
    dn.push(X(xs[i]), Y(ci.lo[i]));
  }
  if (up.length < 4) return;
  const xy: number[] = up.slice();
  for (let i = dn.length - 2; i >= 0; i -= 2) xy.push(dn[i], dn[i + 1]);
  T.put(inner, 'ci', { k: 'path', xy: Float64Array.from(xy), close: true, fill: colour, alpha: 0.16 });
}

/** K7p (BL286): the y range the bounds add (positive values only). */
export function boundsRange(c: AllanCurve, at: (lo: number, hi: number) => void): void {
  if (!c.ci) return;
  for (let i = 0; i < c.ci.lo.length; i++) if (c.ci.lo[i] > 0 && finite(c.ci.hi[i])) at(c.ci.lo[i], c.ci.hi[i]);
}
