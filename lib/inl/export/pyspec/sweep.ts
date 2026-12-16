/**
 * P6b-1 (D55): the Sweep (lib/inl/chart/overview.ts: one lane per log or pair trace over one time axis) as a
 * `PyFigure`, from the same `OverviewInput` as its display list. A lane whose finest source holds the readings over the
 * whole view is drawn from those readings (the ones in view and one either side, at most `SWEEP_READINGS`; the writer
 * puts them in the CSV beside the script past its embed limit); any other lane as the envelope the chart draws: the
 * min and max of each pixel column of the view (`composeColumns`), filled with its edges drawn. Kept: the flagged
 * readings, gaps, part starts, the range left out and the exclusions. Left out as a figure leaves them: the visits'
 * colour band and the run bars under each lane (the legend names the lanes), the drag and the hover.
 */
import { composeColumns, laneId, overviewChart, overviewLayout, overviewSpan, type LaneInput, type OverviewInput } from '../../chart/overview';
import { frameOf, legendOf, notesOf, panelOf, SeriesSink, type PyExtras } from './common';
import type { PyFigure, PyFill, PyLine, PyPanel, PyPoints, PyVline, PyVspan } from './types';

/** The most readings a lane is drawn from; past it the lane is drawn as its envelope. */
export const SWEEP_READINGS = 200_000;
const TICK = 10;
const LABEL = 10.5;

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
    const ex = lane.exclusions.filter(([a, b]) => b >= from && a <= to);
    if (ex.length) {
      sink.add<PyVspan>(p, null, { colour: th.excluded, alpha: 0.18 }, { kind: 'vspan', x0: ex.map((r) => Math.max(from, r[0])), x1: ex.map((r) => Math.min(to, r[1])) });
      const edges = ex.flatMap((r) => [r[0], r[1]]).filter((t) => t >= from && t <= to);
      if (edges.length) sink.add<PyVline>(p, null, { colour: th.excluded, width: 1 }, { kind: 'vline', x: edges });
    }
  });
  return { kind: 'overview', width: input.width, height: input.height, tickSize: TICK, labelSize: LABEL, frame: frameOf(th), panels, notes: notesOf(extra.notes, panels, extra.unit ?? '', extra), legend: legendOf(panels, extra.legend, extra.noLegend) };
}
