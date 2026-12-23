/**
 * K24b (BL292): the third panel of the Drift model chart, shown when the model holds a change per run (driftRuns.ts):
 * per column of the change (the offset, each binary bit, each thermometer segment) one dot per run at its change (V)
 * with its interval, in the runs' colours. The dots belong to the runs' traces `run:<k>`, as their shading over o(t) and
 * g(t) does. x is the category's place from 0; the panel's id is `change`.
 */
import { textItem, type DisplayItem } from '../../plotter/scene/list';
import type { DriftResult } from '../drift';
import { studentT975 } from '../studentT';
import type { ChartPanel, TraceSink } from '../plot/frame';
import { linearPanel, viewDomain, type ChartView } from '../plot/frame';
import type { BitCat } from './arch';
import { axes, hline, padded, TICK_PX, xOfValue, type CodeAxis } from './results';
import { font, type ChartTheme } from './theme';

export type ChangeCat = BitCat | { kind: 'offset'; index: 0 };

export interface DriftChangeData {
  cats: ChangeCat[];
  /** Per run (`run` the engine's index): its change of each category in V and the interval drawn, flat run by run. */
  runs: number[];
  beta: Float64Array;
  bar: Float64Array;
  /** Powers of time left to the changes, of o(t) and g(t) together. */
  held: number;
}

/** The changes with their intervals: Student's t at the fit's own degrees of freedom for the 95 % interval, else u. */
export function driftChangeData(d: DriftResult, interval: '95' | 'u'): DriftChangeData | null {
  const r = d.runTerm;
  if (!r) return null;
  const held = r.heldOffset.length + r.heldGain.length;
  const df = d.records - d.levels.length - (d.coef.length - held);
  const k = interval === '95' ? studentT975(Math.max(1, df)) : 1;
  return {
    cats: [{ kind: 'offset', index: 0 }, ...Array.from({ length: r.beta[0].length - 1 }, (_, i): ChangeCat => (i < r.binary ? { kind: 'bit', index: i } : { kind: 'segment', index: i - r.binary }))],
    runs: r.runs.slice(),
    beta: Float64Array.from(r.beta.flat()),
    bar: Float64Array.from(r.u.flat(), (u) => k * u),
    held,
  };
}

/** The columns whose change spans more than three times its uncertainty over the runs, the widest first (V). */
export function largestChanges(d: DriftResult, most = 3): Array<{ cat: ChangeCat; spanV: number }> {
  const c = driftChangeData(d, 'u');
  if (!c) return [];
  const out: Array<{ cat: ChangeCat; spanV: number }> = [];
  c.cats.forEach((cat, i) => {
    let lo = 0;
    let hi = 0;
    c.runs.forEach((_, j) => {
      const at = j * c.cats.length + i;
      if (c.beta[at] < c.beta[lo * c.cats.length + i]) lo = j;
      if (c.beta[at] > c.beta[hi * c.cats.length + i]) hi = j;
    });
    const a = hi * c.cats.length + i;
    const b = lo * c.cats.length + i;
    const spanV = c.beta[a] - c.beta[b];
    if (spanV > 3 * Math.hypot(c.bar[a], c.bar[b])) out.push({ cat, spanV });
  });
  return out.sort((p, q) => q.spanV - p.spanV).slice(0, most);
}

export interface ChangeLayout extends CodeAxis {
  y: number;
  h: number;
  y0: number;
  y1: number;
}

export function changeLayout(c: DriftChangeData, plotX: number, plotW: number, y: number, h: number, view?: ChartView | null): ChangeLayout {
  let lo = 0;
  let hi = 0;
  for (let i = 0; i < c.beta.length; i++) {
    lo = Math.min(lo, c.beta[i] - c.bar[i]);
    hi = Math.max(hi, c.beta[i] + c.bar[i]);
  }
  const [x0, x1] = viewDomain(view, 'change', 'x') ?? [-0.5, c.cats.length - 0.5];
  const [y0, y1] = viewDomain(view, 'change', 'y') ?? padded(lo, hi, 1e-6);
  return { plotX, plotW, x0, x1, y, h, y0, y1 };
}

export const changePanel = (L: ChangeLayout): ChartPanel => linearPanel('change', L.plotX, L.y, L.plotW, L.h, L.x0, L.x1, L.y0, L.y1, { categorical: true, sparse: true });

/** A run's dot beside its category's middle, in categories. */
export function changeShift(L: ChangeLayout, runs: number, j: number): number {
  const slot = L.plotW / (L.x1 - L.x0);
  return ((j - (runs - 1) / 2) * Math.min(9, (slot * 0.7) / runs)) / slot;
}

/** The categories named under the panel: every one, or as many as fit beside each other. */
export function changeLabels(c: DriftChangeData, L: ChangeLayout, cat: (c: ChangeCat) => string): Array<{ at: number; text: string }> {
  const slot = L.plotW / (L.x1 - L.x0);
  const text = c.cats.map(cat);
  const wide = Math.max(...text.map((s) => s.length)) * TICK_PX * 0.62 + 6;
  const step = Math.max(1, Math.ceil(wide / slot));
  return text.map((s, i) => ({ at: i, text: s })).filter((q) => q.at % step === 0);
}

export interface ChangeWords {
  y: string;
  cat(c: ChangeCat): string;
}

export function drawChange(items: DisplayItem[], T: TraceSink, c: DriftChangeData, L: ChangeLayout, th: ChartTheme, w: ChangeWords, colourOf: (run: number) => string, hover: number): number {
  axes(items, th, L, L.y0, L.y1, L.y, L.h, w.y, null, true, false);
  const Y = (v: number) => L.y + L.h - ((v - L.y0) / (L.y1 - L.y0)) * L.h;
  const inner: DisplayItem[] = [];
  if (hover >= 0 && hover < c.cats.length) inner.push({ k: 'rect', x: xOfValue(L, hover - 0.5), y: L.y, w: xOfValue(L, hover + 0.5) - xOfValue(L, hover - 0.5), h: L.h, fill: th.ink2, alpha: 0.08 });
  hline(inner, L, Math.round(Y(0)) + 0.5, th.axis, 1.5);
  let dots = 0;
  c.runs.forEach((run, j) => {
    const colour = colourOf(run);
    const shift = changeShift(L, c.runs.length, j);
    const xy: number[] = [];
    const err: number[] = [];
    for (let i = 0; i < c.cats.length; i++) {
      const at = j * c.cats.length + i;
      const x = xOfValue(L, i + shift);
      xy.push(x, Y(c.beta[at]));
      err.push(x, Y(c.beta[at] - c.bar[at]), x, Y(c.beta[at] + c.bar[at]));
    }
    T.put(inner, `run:${run}`, { k: 'path', xy: Float64Array.from(err), segments: true, stroke: { color: colour, width: 1.25 } });
    T.put(inner, `run:${run}`, { k: 'markers', shape: 'circle', xy: Float64Array.from(xy), size: 3, color: colour });
    if (!T.hidden(`run:${run}`)) dots += c.cats.length;
  });
  items.push({ k: 'clip', x: L.plotX, y: L.y, w: L.plotW, h: L.h, items: inner });
  for (const q of changeLabels(c, L, w.cat)) {
    const x = xOfValue(L, q.at);
    if (x >= L.plotX && x <= L.plotX + L.plotW) items.push(textItem(q.text, x, L.y + L.h + 4, font(th.mono, TICK_PX), th.ink2, 'center', 'top'));
  }
  return dots;
}

/** The category under the pointer (−1 outside the panel). */
export function changeIndexAt(c: DriftChangeData, L: ChangeLayout, px: number, py: number): number {
  if (py < L.y || py > L.y + L.h || px < L.plotX || px > L.plotX + L.plotW) return -1;
  const i = Math.round(L.x0 + ((px - L.plotX) / L.plotW) * (L.x1 - L.x0));
  return i >= 0 && i < c.cats.length ? i : -1;
}
