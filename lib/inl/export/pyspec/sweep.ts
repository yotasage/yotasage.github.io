/**
 * P6b-1 (D55): the Sweep (lib/inl/chart/overview.ts: one lane per log or pair trace over one time axis) as a
 * `PyFigure`, from the same `OverviewInput` as its display list. A lane whose finest source holds the readings over the
 * whole view is drawn from those readings (the ones in view and one either side, at most `SWEEP_READINGS`; the writer
 * puts them in the CSV beside the script past its embed limit); any other lane as the envelope the chart draws: the
 * min and max of each pixel column of the view (`composeColumns`), filled with its edges drawn. Kept: the flagged
 * readings, gaps, part starts, the range left out and the exclusions. K18b (BL455): the visits' colour band and the run
 * bars as spans at the foot of each panel, whose y range is widened
 * below by `FOOT` so they cover no data, the runs' names at its top left as the chart writes them; left out as a figure leaves them: the pick's marks, the drag and the hover.
 */
import { composeColumns, laneId, overviewChart, overviewLayout, overviewSpan, type LaneInput, type OverviewInput } from '../../chart/overview';
import { frameOf, legendOf, notesOf, panelOf, SeriesSink, type PyExtras } from './common';
import type { BandSet, RunMark } from '../../chart/overview';
import type { PyFigure, PyFill, PyLine, PyPanel, PyPoints, PyText, PyVline, PyVspan } from './types';

/** The most readings a lane is drawn from; past it the lane is drawn as its envelope. */
export const SWEEP_READINGS = 200_000;
const TICK = 10;
const LABEL = 10.5;

/** K18b (BL455): the band's and the run bars' share of a panel's height at its foot: band 0–4.5 %, bars 5–7.5 %. */
export const FOOT = { band: [0, 0.045] as const, runs: [0.05, 0.075] as const, top: 0.09 };

/** A colour as `#rrggbb` when it is `hsl(h, s%, l%)` (chart/theme.ts `codeColour`), which the writers' colour reader
 *  (the plotter's `colourHex`) does not read; any other colour as it is. */
export function hslHex(c: string): string {
  const m = /^hsl\(\s*([-\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%\s*\)$/.exec(c);
  if (!m) return c;
  const h = ((Number(m[1]) % 360) + 360) % 360;
  const sat = Number(m[2]) / 100;
  const l = Number(m[3]) / 100;
  const a = sat * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return `#${[f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * The visits of `b` in [from, to] grouped by colour, as the chart draws them: a visit narrower than a pixel column of
 * the view (`w` px wide) only when it starts a new column. Each group's spans in time order.
 */
export function bandSpans(b: BandSet, from: number, to: number, w: number): Map<string, { x0: number[]; x1: number[] }> {
  const out = new Map<string, { x0: number[]; x1: number[] }>();
  const px = (t: number) => Math.round(((t - from) / (to - from)) * w);
  let last = -Infinity;
  for (let i = 0; i < b.startMs.length; i++) {
    if (b.endMs[i] < from || b.startMs[i] >= to) continue;
    const p0 = px(b.startMs[i]);
    const p1 = px(b.endMs[i]);
    if (p0 < last && p1 <= last) continue;
    last = Math.max(p0, last) + Math.max(1, p1 - Math.max(p0, last));
    const colour = hslHex(b.colours[i]);
    let g = out.get(colour);
    if (!g) out.set(colour, (g = { x0: [], x1: [] }));
    g.x0.push(Math.max(from, b.startMs[i]));
    g.x1.push(Math.min(to, b.endMs[i]));
  }
  return out;
}

/** The run bars in [from, to] grouped by colour, with the names the chart writes (bars over 36 px of `w`). */
export function runSpans(runs: readonly RunMark[], from: number, to: number, w: number): { spans: Map<string, { x0: number[]; x1: number[] }>; names: Array<{ x: number; text: string }> } {
  const spans = new Map<string, { x0: number[]; x1: number[] }>();
  const names: Array<{ x: number; text: string }> = [];
  for (const r of runs) {
    if (r.endMs < from || r.startMs > to) continue;
    const a = Math.max(from, r.startMs);
    const b = Math.min(to, r.endMs);
    const colour = hslHex(r.colour);
    let g = spans.get(colour);
    if (!g) spans.set(colour, (g = { x0: [], x1: [] }));
    g.x0.push(a);
    g.x1.push(b);
    if (((b - a) / (to - from)) * w > 36) names.push({ x: a, text: r.label });
  }
  return { spans, names };
}

/** The readings of a lane drawn as readings (indices into its first source), or null when the envelope is drawn. */
export function sweepReadings(lane: LaneInput, from: number, to: number): number[] | null {
  const top = lane.sources[0];
  if (!top || top.kind !== 'points' || top.fromMs > from || top.toMs < to) return null;
  let a = 0;
  while (a < top.t.length && top.t[a] < from) a++;
  let b = top.t.length - 1;
  while (b >= 0 && top.t[b] > to) b--;
  a = Math.max(0, a - 1);
  b = Math.min(top.t.length - 1, b + 1);
  if (b < a || b - a + 1 > SWEEP_READINGS) return null;
  return Array.from({ length: b - a + 1 }, (_, i) => a + i);
}

/** An array of the Sweep's input: `lane:<trace id>.t|v` (the lane's first source's readings). */
export function sweepField(input: OverviewInput, name: string): ArrayLike<number> {
  const m = /^lane:(.*)\.(t|v)$/.exec(name);
  const lane = m ? input.lanes.find((l, k) => laneId(l, k) === m[1]) : undefined;
  const s = lane?.sources[0];
  if (!s) throw new Error(`sweep field ${name} unknown`);
  return m![2] === 't' ? s.t : s.v;
}

/** The Sweep as a figure: a panel per lane, sharing the time axis. */
export function sweepSpec(input: OverviewInput, extra: PyExtras = {}): PyFigure {
  const chart = overviewChart(input);
  const th = input.theme;
  const L = overviewLayout(input.width, input.height, input.lanes.length);
  const [from, to] = overviewSpan(input);
  const w = Math.max(1, Math.round(L.plotW));
  const sink = new SeriesSink(chart.traces, input.style);
  const panels: PyPanel[] = [];
  const xTime = input.timed ? (input.utc ? 'clock-utc' : 'clock') : 'seconds';
  input.lanes.forEach((lane, k) => {
    const id = laneId(lane, k);
    const c = chart.panels[k];
    const last = k === input.lanes.length - 1;
    const p = panelOf(c, last ? (input.timed ? (input.utc ? 'Time (UTC)' : 'Time') : 'Time (s)') : null, lane.unit ? `${lane.name} (${lane.unit})` : lane.name);
    if (k > 0) p.xFrom = chart.panels[0].id;
    else delete p.xFrom;
    p.xTime = xTime;
    panels.push(p);
    for (let g = 0; g + 1 < lane.gaps.length; g += 2) {
      if (lane.gaps[g + 1] < from || lane.gaps[g] > to) continue;
      sink.add<PyVspan>(p, null, { colour: th.outside, alpha: 0.12 }, { kind: 'vspan', x0: [lane.gaps[g]], x1: [lane.gaps[g + 1]] });
    }
    const idx = sweepReadings(lane, from, to);
    if (idx) {
      const top = lane.sources[0];
      const src = { fields: { x: `lane:${id}.t`, y: `lane:${id}.v` }, idx };
      const fin = idx.filter((i) => top.v[i] === top.v[i]);
      const m = fin.length;
      // Markers where the readings are more than 5 px apart (as the chart), over the view's width in px.
      const dense = m > 1 ? (((top.t[fin[m - 1]] - top.t[fin[0]]) / (to - from)) * L.plotW) / (m - 1) <= 5 : true;
      sink.add<PyLine>(p, id, { colour: lane.colour, width: 1.25, ...(dense ? {} : { marker: 'circle' as const, markerSize: 2 }) }, { kind: 'line', x: idx.map((i) => top.t[i]), y: idx.map((i) => top.v[i]), src });
      const fl = fin.filter((i) => top.flagged[i]);
      if (fl.length) sink.add<PyPoints>(p, 'flags', { colour: th.flag, marker: 'cross', markerSize: 3.5 }, { kind: 'points', x: fl.map((i) => top.t[i]), y: fl.map((i) => top.v[i]), src: { ...src, idx: fl } });
    } else {
      const cols = composeColumns(lane.sources, from, to, w);
      const x = Array.from({ length: w }, (_, cI) => from + ((cI + 0.5) / L.plotW) * (to - from));
      sink.add<PyFill>(p, id, { colour: lane.colour, width: 1.25 }, { kind: 'fill', x, lo: Array.from(cols.min), hi: Array.from(cols.max) });
      const fl: number[] = [];
      for (let cI = 0; cI < w; cI++) if (cols.flagged[cI] && cols.min[cI] === cols.min[cI]) fl.push(x[cI]);
      if (fl.length) sink.add<PyPoints>(p, 'flags', { colour: th.flag, marker: 'cross', markerSize: 2.5 }, { kind: 'points', x: fl, y: fl.map(() => 1 - 3 / c.h), yAxes: true });
    }
    const parts = Array.from(lane.parts).filter((t) => t >= from && t <= to);
    if (parts.length) sink.add<PyVline>(p, null, { colour: th.ink2, width: 1, dash: [4, 3] }, { kind: 'vline', x: parts });
    const out: Array<[number, number]> = [];
    if (lane.range.fromMs > from) out.push([from, Math.min(to, lane.range.fromMs)]);
    if (lane.range.toMs < to) out.push([Math.max(from, lane.range.toMs), to]);
    if (out.length) sink.add<PyVspan>(p, null, { colour: th.outside, alpha: 0.28 }, { kind: 'vspan', x0: out.map((r) => r[0]), x1: out.map((r) => r[1]) });
    // K18b (BL455): the band of visits and the run bars at the panel's foot, below the data.
    const band = lane.bands ? bandSpans(lane.bands, from, to, w) : new Map();
    const runs = runSpans(lane.runs, from, to, w);
    if (band.size || runs.spans.size) {
      const [lo, hi] = p.yLim;
      p.yLim = p.yLog ? [10 ** (Math.log10(lo) - ((Math.log10(hi) - Math.log10(lo)) * FOOT.top) / (1 - FOOT.top)), hi] : [lo - ((hi - lo) * FOOT.top) / (1 - FOOT.top), hi];
      for (const [colour, g] of band) sink.add<PyVspan>(p, null, { colour }, { kind: 'vspan', x0: g.x0, x1: g.x1, yAxes: FOOT.band });
      for (const [colour, g] of runs.spans) sink.add<PyVspan>(p, null, { colour }, { kind: 'vspan', x0: g.x0, x1: g.x1, yAxes: FOOT.runs });
      // K18c (BL496): a run's name keeps its place at the run's start; on a backing where it covers readings.
      for (const n of runs.names) sink.add<PyText>(p, null, { colour: th.ink2 }, { kind: 'text', text: n.text, x: n.x, y: 0.98, frame: 'xdata', dx: 3, ha: 'left', va: 'top', size: 9, around: 'stay' });
    }
    const ex = lane.exclusions.filter(([a, b]) => b >= from && a <= to);
    if (ex.length) {
      sink.add<PyVspan>(p, null, { colour: th.excluded, alpha: 0.18 }, { kind: 'vspan', x0: ex.map((r) => Math.max(from, r[0])), x1: ex.map((r) => Math.min(to, r[1])) });
      const edges = ex.flatMap((r) => [r[0], r[1]]).filter((t) => t >= from && t <= to);
      if (edges.length) sink.add<PyVline>(p, null, { colour: th.excluded, width: 1 }, { kind: 'vline', x: edges });
    }
  });
  return { kind: 'overview', width: input.width, height: input.height, tickSize: TICK, labelSize: LABEL, frame: frameOf(th), panels, notes: notesOf(extra.notes, panels, extra.unit ?? '', extra), legend: legendOf(panels, extra.legend, extra.noLegend) };
}
