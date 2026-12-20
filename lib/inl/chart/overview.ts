/**
 * The overview chart (step L6b, D12): every log as a lane, stacked on one time axis (the reference clock, D19), built
 * as a display list for the plotter's writers (`lib/plotter/scene/canvas.ts` `drawDisplayList` on the page, its SVG
 * and PDF writers for exports later). A lane holds the log's readings as a min/max envelope per pixel column (or the
 * readings themselves when zoomed in), its visits as a band coloured by code or run, its runs as a bar, flagged
 * readings as ticks, time gaps shaded, part boundaries dashed, and the selection: outside the chosen range dimmed,
 * excluded ranges hatched in red. Ticks are the plotter's (`lib/plotter/ticks.ts`: clock times by `timeTicks`).
 * Framework-free; the page keeps the data and the view and asks for a new list per frame.
 * V3b (D35): on the frame. Each lane is a panel and a trace of the same id (`LaneInput.id`: `log:<id>`, or `diff`,
 * `cm`, `p`, `n` on the pair's sweep; `lane:<k>` without one): its readings (envelope or line and markers) and its
 * title's swatch; `flags` is the flagged readings' marks of every lane. One time axis: every lane panel reads x from
 * `time` (`xFrom: 'time'`, a view key with no panel of its own), so `view.panels.time.x` is the shared time domain;
 * each lane's y is `view.panels[<lane id>].y`. A set time domain wins over `fromMs`/`toMs` (`overviewSpan`). Not
 * traces: the visits' band, the run bars and names, gaps, part starts, the range and exclusions, the drag, the hover.
 */

import { linearTicks, timeTicks, type TickSet } from '../../plotter/ticks';
import { textItem, type DisplayItem, type DisplayList } from '../../plotter/scene/list';
import { linearPanel, TraceSink, viewDomain, type ChartPanel, type FrameInput, type FrameOutput } from '../plot/frame';
import { font, type ChartTheme } from './theme';

/** An envelope or the readings over a span, as the worker sends them (lib/inl/overview.ts `OverviewLane`). */
export interface EnvelopeSource {
  fromMs: number;
  toMs: number;
  width: number;
  kind: 'envelope' | 'points';
  min: Float32Array;
  max: Float32Array;
  flagged: Uint32Array;
  t: Float64Array;
  v: Float64Array;
}

/** Visits in time order on the reference clock and the colour of each. */
export interface BandSet {
  startMs: Float64Array;
  endMs: Float64Array;
  colours: string[];
  /** L7b: the pick (BL252): 1 for a visit of the picked code, 2 for the picked visit; drawn in the accent over the band. */
  marks?: Uint8Array | null;
}

export interface RunMark {
  startMs: number;
  endMs: number;
  label: string;
  colour: string;
}

export interface LaneInput {
  /** V3b: the lane's trace and panel id (`log:<id>`, `diff`, `cm`, `p`, `n`); absent: `lane:<k>`. */
  id?: string;
  name: string;
  unit: string;
  colour: string;
  /** Finest first: the latest view's envelope, then the whole log's. */
  sources: EnvelopeSource[];
  /** The log's value range and time span (reference clock). */
  lo: number;
  hi: number;
  startMs: number;
  endMs: number;
  bands: BandSet | null;
  runs: RunMark[];
  gaps: Float64Array;
  parts: Float64Array;
  /** The chosen range and the excluded ranges on the reference clock (±Infinity: open). */
  range: { fromMs: number; toMs: number };
  exclusions: ReadonlyArray<readonly [number, number]>;
  /** A short line after the name (readings used). */
  note?: string;
}

export interface OverviewInput extends FrameInput {
  width: number;
  height: number;
  /**
   * The view on the reference clock (ms: epoch ms when `timed`, else ms after the first reading). V3b: a set x domain of
   * `view.panels.time` wins over it (`overviewSpan`).
   */
  fromMs: number;
  toMs: number;
  timed: boolean;
  lanes: LaneInput[];
  theme: ChartTheme;
  utc?: boolean;
  hoverX?: number | null;
  drag?: { fromMs: number; toMs: number; kind: 'range' | 'exclude' | 'zoom' } | null;
}

export interface LaneBox {
  y: number;
  h: number;
  plotY: number;
  plotH: number;
  stripY: number;
}

export interface OverviewLayout {
  plotX: number;
  plotW: number;
  lanes: LaneBox[];
  axisY: number;
}

const PAD_TOP = 4;
const PAD_RIGHT = 10;
const AXIS_H = 22;
const LANE_GAP = 6;
const TITLE_H = 16;
const STRIP_H = 7;
const RUNBAR_H = 3;
const TICK_PX = 10;

/** The plot's place: the Y labels' column on the left (narrower on a phone), lanes stacked, the time axis below. */
export function overviewLayout(width: number, height: number, lanes: number): OverviewLayout {
  const plotX = width < 520 ? 44 : 58;
  const plotW = Math.max(10, width - plotX - PAD_RIGHT);
  const axisY = height - AXIS_H;
  const n = Math.max(1, lanes);
  const laneH = Math.max(40, (axisY - PAD_TOP - LANE_GAP * (n - 1)) / n);
  const boxes: LaneBox[] = [];
  for (let k = 0; k < lanes; k++) {
    const y = PAD_TOP + k * (laneH + LANE_GAP);
    const plotY = y + TITLE_H;
    const stripY = y + laneH - STRIP_H;
    boxes.push({ y, h: laneH, plotY, plotH: Math.max(8, stripY - RUNBAR_H - 2 - plotY), stripY });
  }
  return { plotX, plotW, lanes: boxes, axisY };
}

export const xOfTime = (L: OverviewLayout, from: number, to: number, t: number) => L.plotX + ((t - from) / (to - from)) * L.plotW;
export const timeOfX = (L: OverviewLayout, from: number, to: number, x: number) => from + ((x - L.plotX) / L.plotW) * (to - from);

/** The lane under `y` (−1 when none). */
export function laneAt(L: OverviewLayout, y: number): number {
  for (let k = 0; k < L.lanes.length; k++) if (y >= L.lanes[k].y && y < L.lanes[k].y + L.lanes[k].h) return k;
  return -1;
}

/** The value range drawn: the log's own with 4 % room (a flat log gets ±1 % of its value, or ±1). */
export function laneRange(lo: number, hi: number): [number, number] {
  if (!(lo === lo && hi === hi)) return [-1, 1];
  if (hi - lo <= 0) {
    const d = Math.abs(lo) * 0.01 || 1;
    return [lo - d, hi + d];
  }
  const d = (hi - lo) * 0.04;
  return [lo - d, hi + d];
}

function firstAtLeast(a: ArrayLike<number>, n: number, x: number): number {
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const m = (lo + hi) >>> 1;
    if (a[m] < x) lo = m + 1;
    else hi = m;
  }
  return lo;
}

/**
 * Min, max and flagged count per pixel column of [from, to) in `w` columns, each from the first source that covers
 * the column (finest first), else from any that overlaps it; NaN where none has a reading.
 */
export function composeColumns(sources: readonly EnvelopeSource[], from: number, to: number, w: number): { min: Float32Array; max: Float32Array; flagged: Uint32Array } {
  const min = new Float32Array(w).fill(NaN);
  const max = new Float32Array(w).fill(NaN);
  const flagged = new Uint32Array(w);
  const dt = (to - from) / w;
  const eps = Math.abs(dt) * 1e-6;
  for (let c = 0; c < w; c++) {
    const ta = from + c * dt;
    const tb = ta + dt;
    let src: EnvelopeSource | null = null;
    for (const s of sources) if (s.fromMs <= ta + eps && s.toMs >= tb - eps) {
      src = s;
      break;
    }
    if (!src) for (const s of sources) if (s.fromMs < tb && s.toMs > ta) {
      src = s;
      break;
    }
    if (!src) continue;
    let lo = Infinity;
    let hi = -Infinity;
    let f = 0;
    if (src.kind === 'envelope') {
      const sdt = (src.toMs - src.fromMs) / src.width;
      const k0 = Math.max(0, Math.floor((ta - src.fromMs) / sdt + 1e-9));
      const k1 = Math.min(src.width - 1, Math.max(k0, Math.ceil((tb - src.fromMs) / sdt - 1e-9) - 1));
      for (let k = k0; k <= k1; k++) {
        const a = src.min[k];
        if (a === a) {
          if (a < lo) lo = a;
          if (src.max[k] > hi) hi = src.max[k];
        }
        f += src.flagged[k];
      }
    } else {
      const n = src.t.length;
      for (let i = firstAtLeast(src.t, n, ta); i < n && src.t[i] < tb; i++) {
        const v = src.v[i];
        if (v === v) {
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
        f += src.flagged[i];
      }
    }
    if (lo <= hi) {
      min[c] = lo;
      max[c] = hi;
    }
    flagged[c] = f;
  }
  return { min, max, flagged };
}

/** The lane's trace and panel id. */
export const laneId = (lane: LaneInput, k: number): string => lane.id ?? `lane:${k}`;

/** V3b: the time span drawn: the view's `time` x domain when set, else the input's `fromMs`/`toMs`. */
export function overviewSpan(input: Pick<OverviewInput, 'fromMs' | 'toMs' | 'view'>): [number, number] {
  const d = viewDomain(input.view, 'time', 'x');
  return d ? [d[0], d[1]] : [input.fromMs, input.toMs];
}

function timeAxisTicks(input: OverviewInput, L: OverviewLayout, fromMs: number, toMs: number): { ticks: TickSet; pos: (v: number) => number } {
  const o = { lengthPx: L.plotW, fontPx: TICK_PX, utc: input.utc };
  if (input.timed) {
    const origin = Math.floor(fromMs / 1000);
    const lo = fromMs / 1000 - origin;
    const hi = toMs / 1000 - origin;
    return { ticks: timeTicks(lo, hi, origin, o), pos: (v) => L.plotX + ((v - lo) / (hi - lo)) * L.plotW };
  }
  const lo = fromMs / 1000;
  const hi = toMs / 1000;
  return { ticks: linearTicks(lo, hi, o), pos: (v) => L.plotX + ((v - lo) / (hi - lo)) * L.plotW };
}

/** Pushes the coloured visits as rectangles, one per pixel at most (a visit narrower than a pixel is drawn when it starts a new pixel). */
function bandItems(out: DisplayItem[], b: BandSet, x: (t: number) => number, from: number, to: number, y: number, h: number, mark: string): void {
  const n = b.startMs.length;
  let i = Math.max(0, firstAtLeast(b.endMs, n, from));
  let lastPx = -Infinity;
  for (; i < n && b.startMs[i] < to; i++) {
    const x0 = Math.round(x(b.startMs[i]));
    const x1 = Math.round(x(b.endMs[i]));
    if (x0 < lastPx && x1 <= lastPx) continue;
    const a = Math.max(x0, lastPx);
    const w = Math.max(1, x1 - a);
    out.push({ k: 'rect', x: a, y, w, h, fill: b.colours[i] });
    lastPx = a + w;
  }
  const m = b.marks;
  if (!m) return;
  for (let k = Math.max(0, firstAtLeast(b.endMs, n, from)); k < n && b.startMs[k] < to; k++) {
    if (!m[k]) continue;
    const x0 = Math.round(x(b.startMs[k]));
    const x1 = Math.round(x(b.endMs[k]));
    // A visit of the picked code: its top 3 px in the accent; the picked visit: the whole band, at least 3 px wide.
    out.push({ k: 'rect', x: x0, y, w: Math.max(m[k] === 2 ? 3 : 1, x1 - x0), h: m[k] === 2 ? h : 3, fill: mark });
  }
}

export interface OverviewChart extends FrameOutput {
  list: DisplayList;
}

/** The overview's display list. */
export function overviewList(input: OverviewInput, L: OverviewLayout = overviewLayout(input.width, input.height, input.lanes.length)): DisplayList {
  return overviewChart(input, L).list;
}

/** V3b: the overview on the frame: the list, a trace per lane and `flags`, a panel per lane. */
export function overviewChart(input: OverviewInput, L: OverviewLayout = overviewLayout(input.width, input.height, input.lanes.length)): OverviewChart {
  const th = input.theme;
  const T = new TraceSink(input.style, input.names);
  const panels: ChartPanel[] = [];
  const items: DisplayItem[] = [{ k: 'rect', x: 0, y: 0, w: input.width, h: input.height, fill: th.bg }];
  const [from, to] = overviewSpan(input);
  const x = (t: number) => xOfTime(L, from, to, t);
  const w = Math.max(1, Math.round(L.plotW));
  const { ticks, pos } = timeAxisTicks(input, L, from, to);
  input.lanes.forEach((lane, k) => T.add(laneId(lane, k), lane.name, 'line', lane.colour, laneId(lane, k)));
  if (input.lanes.length) T.add('flags', 'flagged', 'points', th.flag, laneId(input.lanes[0], 0));
  const tickFont = font(th.mono, TICK_PX);
  const labelFont = font(th.sans, 11, '600');
  const noteFont = font(th.sans, 10.5);
  const right = L.plotX + L.plotW;

  input.lanes.forEach((lane, k) => {
    const box = L.lanes[k];
    const id = laneId(lane, k);
    const [lo, hi] = viewDomain(input.view, id, 'y') ?? laneRange(lane.lo, lane.hi);
    panels.push(linearPanel(id, L.plotX, box.plotY, L.plotW, box.plotH, from, to, lo, hi, { xFrom: 'time' }));
    const y = (v: number) => box.plotY + box.plotH - ((v - lo) / (hi - lo)) * box.plotH;
    const inner: DisplayItem[] = [];
    items.push({ k: 'rect', x: L.plotX, y: box.plotY, w: L.plotW, h: box.plotH, fill: th.plot, stroke: { color: th.grid, width: 1 } });
    // Grid: time ticks and the lane's value ticks.
    const yt = linearTicks(lo, hi, { lengthPx: box.plotH, vertical: true, fontPx: TICK_PX });
    const grid = (vals: number[], vertical: boolean, colour: string) => {
      const xy: number[] = [];
      for (const v of vals) {
        if (vertical) {
          const px = Math.round(pos(v)) + 0.5;
          if (px >= L.plotX && px <= right) xy.push(px, box.plotY, px, box.plotY + box.plotH);
        } else {
          const py = Math.round(y(v)) + 0.5;
          if (py >= box.plotY && py <= box.plotY + box.plotH) xy.push(L.plotX, py, right, py);
        }
      }
      if (xy.length) inner.push({ k: 'path', xy: Float64Array.from(xy), segments: true, stroke: { color: colour, width: 1 } });
    };
    grid(ticks.minorTicks, true, th.gridMinor);
    grid(yt.minorTicks, false, th.gridMinor);
    grid(ticks.ticks.map((t) => t.value), true, th.grid);
    grid(yt.ticks.map((t) => t.value), false, th.grid);
    // Time gaps.
    for (let g = 0; g + 1 < lane.gaps.length; g += 2) {
      if (lane.gaps[g + 1] < from || lane.gaps[g] > to) continue;
      const a = Math.max(L.plotX, x(lane.gaps[g]));
      const b = Math.min(right, x(lane.gaps[g + 1]));
      if (b - a >= 1) inner.push({ k: 'rect', x: a, y: box.plotY, w: b - a, h: box.plotH, fill: th.outside, alpha: 0.12 });
    }
    // The readings: points when the finest source covers the view and holds readings, else the envelope.
    const top = lane.sources[0];
    if (top && top.kind === 'points' && top.fromMs <= from && top.toMs >= to) {
      const xy = new Float64Array(top.t.length * 2);
      const starts: number[] = [0];
      let m = 0;
      const flagXY: number[] = [];
      for (let i = 0; i < top.t.length; i++) {
        const v = top.v[i];
        if (v !== v) {
          if (starts[starts.length - 1] !== m) starts.push(m);
          continue;
        }
        xy[m * 2] = x(top.t[i]);
        xy[m * 2 + 1] = y(v);
        if (top.flagged[i]) flagXY.push(xy[m * 2], xy[m * 2 + 1]);
        m++;
      }
      const pts = xy.subarray(0, m * 2);
      T.put(inner, id, { k: 'path', xy: pts, starts: starts.filter((s) => s < m), stroke: { color: lane.colour, width: 1.25 } });
      if (m > 1 && (pts[pts.length - 2] - pts[0]) / (m - 1) > 5) T.put(inner, id, { k: 'markers', shape: 'circle', xy: pts, size: 2, color: lane.colour });
      if (flagXY.length) T.put(inner, 'flags', { k: 'markers', shape: 'cross', xy: Float64Array.from(flagXY), size: 3.5, color: th.flag });
    } else {
      const cols = composeColumns(lane.sources, from, to, w);
      const xy = new Float64Array(w * 4);
      let m = 0;
      let pMin = NaN;
      let pMax = NaN;
      const flagXY: number[] = [];
      for (let c = 0; c < w; c++) {
        const a = cols.min[c];
        if (a !== a) {
          pMin = pMax = NaN;
          continue;
        }
        const b = cols.max[c];
        // Joined to the column before, so a step between two columns is drawn as a line.
        let y0 = y(pMin === pMin ? Math.min(a, pMax) : a);
        let y1 = y(pMax === pMax ? Math.max(b, pMin) : b);
        if (y0 - y1 < 1) {
          const mid = (y0 + y1) / 2;
          y0 = mid + 0.5;
          y1 = mid - 0.5;
        }
        const px = L.plotX + c + 0.5;
        xy[m++] = px;
        xy[m++] = y0;
        xy[m++] = px;
        xy[m++] = y1;
        if (cols.flagged[c]) flagXY.push(px, box.plotY, px, box.plotY + 5);
        pMin = a;
        pMax = b;
      }
      if (m) T.put(inner, id, { k: 'path', xy: xy.subarray(0, m), segments: true, stroke: { color: lane.colour, width: 1.25 } });
      if (flagXY.length) T.put(inner, 'flags', { k: 'path', xy: Float64Array.from(flagXY), segments: true, stroke: { color: th.flag, width: 1 } });
    }
    // Part boundaries.
    const partXY: number[] = [];
    for (const t of lane.parts) if (t >= from && t <= to) {
      const px = Math.round(x(t)) + 0.5;
      partXY.push(px, box.plotY, px, box.plotY + box.plotH);
    }
    if (partXY.length) inner.push({ k: 'path', xy: Float64Array.from(partXY), segments: true, stroke: { color: th.ink2, width: 1, dash: [4, 3] } });
    // Outside the chosen range, and the excluded ranges.
    const shade = (a: number, b: number, fill: string, alpha: number) => {
      const xa = Math.max(L.plotX, x(a));
      const xb = Math.min(right, x(b));
      if (xb > xa) inner.push({ k: 'rect', x: xa, y: box.plotY, w: xb - xa, h: box.plotH, fill, alpha });
    };
    if (lane.range.fromMs > from) shade(from, Math.min(to, lane.range.fromMs), th.outside, 0.28);
    if (lane.range.toMs < to) shade(Math.max(from, lane.range.toMs), to, th.outside, 0.28);
    for (const [a, b] of lane.exclusions) if (b >= from && a <= to) {
      shade(a, b, th.excluded, 0.18);
      const xa = x(a);
      const xb = x(b);
      const edge: number[] = [];
      for (const e of [xa, xb]) if (e >= L.plotX && e <= right) edge.push(Math.round(e) + 0.5, box.plotY, Math.round(e) + 0.5, box.plotY + box.plotH);
      if (edge.length) inner.push({ k: 'path', xy: Float64Array.from(edge), segments: true, stroke: { color: th.excluded, width: 1 } });
    }
    items.push({ k: 'clip', x: L.plotX, y: box.plotY, w: L.plotW, h: box.plotH, items: inner });
    // The band of visits and the bar of runs.
    const strip: DisplayItem[] = [];
    if (lane.bands) bandItems(strip, lane.bands, x, from, to, box.stripY, STRIP_H, th.accent);
    const runY = box.stripY - RUNBAR_H - 1;
    for (const r of lane.runs) {
      if (r.endMs < from || r.startMs > to) continue;
      const a = Math.max(L.plotX, x(r.startMs));
      const b = Math.min(right, x(r.endMs));
      strip.push({ k: 'rect', x: a, y: runY, w: Math.max(1, b - a), h: RUNBAR_H, fill: r.colour });
      if (b - a > 36) strip.push(textItem(r.label, a + 3, box.plotY + 2, noteFont, th.ink2, 'left', 'top'));
    }
    items.push({ k: 'clip', x: L.plotX, y: box.plotY, w: L.plotW, h: box.stripY + STRIP_H - box.plotY, items: strip });
    items.push({ k: 'rect', x: L.plotX, y: box.stripY, w: L.plotW, h: STRIP_H, stroke: { color: th.grid, width: 1 } });
    // The lane's title and value labels.
    const unit = lane.unit ? ` (${lane.unit})` : '';
    T.put(items, id, { k: 'rect', x: L.plotX, y: box.y + 4, w: 8, h: 8, fill: lane.colour });
    items.push(textItem(`${lane.name}${unit}`, L.plotX + 12, box.y + 8, labelFont, th.ink, 'left', 'middle'));
    if (lane.note) items.push(textItem(lane.note, right, box.y + 8, noteFont, th.ink2, 'right', 'middle', { maxWidth: Math.max(40, L.plotW - 120) }));
    for (const t of yt.ticks) {
      const py = y(t.value);
      if (py >= box.plotY - 1 && py <= box.plotY + box.plotH + 1) items.push(textItem(t.label, L.plotX - 4, py, tickFont, th.ink2, 'right', 'middle'));
    }
  });

  // The time axis.
  const axis: number[] = [L.plotX, L.axisY + 0.5, right, L.axisY + 0.5];
  for (const t of ticks.ticks) {
    const px = Math.round(pos(t.value)) + 0.5;
    if (px < L.plotX - 0.5 || px > right + 0.5) continue;
    axis.push(px, L.axisY, px, L.axisY + 4);
    items.push(textItem(t.label, px, L.axisY + 6, tickFont, th.ink2, 'center', 'top'));
  }
  items.push({ k: 'path', xy: Float64Array.from(axis), segments: true, stroke: { color: th.axis, width: 1 } });

  // The drag being made and the hover line.
  const top = L.lanes[0]?.plotY ?? 0;
  const bottom = L.lanes.length ? L.lanes[L.lanes.length - 1].stripY + STRIP_H : L.axisY;
  if (input.drag) {
    const a = Math.max(L.plotX, x(Math.min(input.drag.fromMs, input.drag.toMs)));
    const b = Math.min(right, x(Math.max(input.drag.fromMs, input.drag.toMs)));
    const colour = input.drag.kind === 'exclude' ? th.excluded : th.accent;
    // K13b (BL453): a zoom's stretch in the ink's colour, dashed, as the charts' zoom box.
    if (b > a) items.push(input.drag.kind === 'zoom' ? { k: 'rect', x: a, y: top, w: b - a, h: bottom - top, fill: th.ink2, alpha: 0.08, stroke: { color: th.ink2, width: 1, dash: [4, 3] } } : { k: 'rect', x: a, y: top, w: b - a, h: bottom - top, fill: colour, alpha: 0.16, stroke: { color: colour, width: 1 } });
  }
  if (input.hoverX != null && input.hoverX >= L.plotX && input.hoverX <= right) {
    const px = Math.round(input.hoverX) + 0.5;
    items.push({ k: 'path', xy: Float64Array.of(px, top, px, bottom), stroke: { color: th.accent, width: 1, dash: [3, 3] } });
  }
  return { list: { width: input.width, height: input.height, items }, traces: T.done(), panels };
}

