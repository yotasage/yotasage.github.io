/**
 * L8b (split from compare.ts in V3b): the Drift chart: one code's visits over the log's clock time with their bars,
 * the runs as bands and the pooled level.
 * V3b (D35): on the frame (panel `main`, x in ms of the log's clock). Traces: `run:<k>` (a run's band and name, its
 * visits' spans and the counted visits' points), `outside` (the spans of visits outside every run and the points not
 * counted), `pooled` (the pooled level and its band), `bars` (the visits' error bars). Not traces: the axes, the
 * title and the hover line.
 */
import { linearTicks, prefixedAxisLabel, timeTicks } from '../../plotter/ticks';
import { textItem, type DisplayItem } from '../../plotter/scene/list';
import type { TraceSink } from '../plot/frame';
import { hlineItem, TICK_PX, vline, xOfValue } from './results';
import { font, runColour } from './theme';
import type { DriftData } from './compareData';
import type { CompareInput, ComparePanel } from './compareLayout';

const finite = (v: number) => Number.isFinite(v);

export function drawDrift(input: CompareInput, T: TraceSink, items: DisplayItem[], P: ComparePanel, d: DriftData): number {
  const th = input.theme;
  for (const r of d.runs) T.add(`run:${r.run}`, r.name, 'points', runColour(r.run), 'main');
  for (const p of d.points) if (p.run >= 0) T.add(`run:${p.run}`, `Run ${p.run + 1}`, 'points', runColour(p.run), 'main');
  if (d.points.some((p) => p.run < 0 || !p.used)) T.add('outside', 'not counted', 'points', th.outside, 'main');
  if (d.pooled) T.add('pooled', input.words.pooled, 'line', th.ink2, 'main');
  if (d.points.some((p) => finite(p.bar) && p.bar > 0)) T.add('bars', 'bars', 'bars', th.ink, 'main');
  const tf = font(th.mono, TICK_PX);
  items.push({ k: 'rect', x: P.plotX, y: P.plotY, w: P.plotW, h: P.plotH, fill: th.plot, stroke: { color: th.grid, width: 1 } });
  const X = (ms: number) => xOfValue(P, ms);
  const Y = (v: number) => P.plotY + P.plotH - ((v - P.y0) / (P.y1 - P.y0)) * P.plotH;
  const bottom = P.plotY + P.plotH;
  const grid: number[] = [];
  const yt = linearTicks(P.y0, P.y1, { lengthPx: P.plotH, vertical: true, fontPx: TICK_PX, prefixInLabel: true, fmt: 'si' });
  for (const t of yt.ticks) {
    const py = Math.round(Y(t.value)) + 0.5;
    grid.push(P.plotX, py, P.plotX + P.plotW, py);
    items.push(textItem(t.label, P.plotX - 4, py, tf, th.ink2, 'right', 'middle'));
  }
  // Time: clock times when the log has them (seconds from an origin), else seconds from its start.
  const o = { lengthPx: P.plotW, fontPx: TICK_PX, utc: input.utc };
  const origin = Math.floor(P.x0 / 1000);
  const xt = d.timed ? timeTicks(P.x0 / 1000 - origin, P.x1 / 1000 - origin, origin, o) : linearTicks(P.x0 / 1000, P.x1 / 1000, { ...o, prefixInLabel: true, fmt: 'si' });
  for (const t of xt.ticks) {
    const ms = (d.timed ? t.value + origin : t.value) * 1000;
    const px = Math.round(X(ms)) + 0.5;
    grid.push(px, P.plotY, px, bottom);
    items.push(textItem(t.label, px, bottom + 3, tf, th.ink2, 'center', 'top'));
  }
  if (grid.length) items.push({ k: 'path', xy: Float64Array.from(grid), segments: true, stroke: { color: th.grid, width: 1 } });
  const xLabel = d.timed ? input.words.clock : prefixedAxisLabel(`${input.words.time} (s)`, xt.exp);
  items.push(textItem(xLabel, P.plotX + P.plotW / 2, bottom + 17, font(th.sans, 10.5), th.ink2, 'center', 'top'));
  items.push(textItem(prefixedAxisLabel(`${input.words.level} (V)`, yt.exp), 11, P.plotY + P.plotH / 2, font(th.sans, 10.5), th.ink2, 'center', 'middle', { rotate: -Math.PI / 2, maxWidth: P.plotH }));
  items.push(textItem(input.words.driftTitle, P.plotX, P.plotY - 4, font(th.sans, 11, '600'), th.ink, 'left', 'bottom', { maxWidth: P.plotW }));
  const inner: DisplayItem[] = [];
  // Run bands; a name that would touch the one before it moves a line down.
  let lastEnd = -Infinity;
  let row = 0;
  for (const r of d.runs) {
    const a = X(r.fromMs);
    const z = X(r.toMs);
    T.put(inner, `run:${r.run}`, { k: 'rect', x: a, y: P.plotY, w: Math.max(1, z - a), h: P.plotH, fill: runColour(r.run), alpha: 0.1 });
    const tx = Math.max(a, P.plotX) + 3;
    row = tx < lastEnd ? row + 1 : 0;
    lastEnd = tx + r.name.length * 6 + 6;
    T.put(inner, `run:${r.run}`, textItem(r.name, tx, P.plotY + 3 + row * 13, font(th.sans, 10, '600'), runColour(r.run), 'left', 'top'));
  }
  if (d.pooled) {
    const v = d.pooled.value;
    if (finite(d.pooledBar) && d.pooledBar > 0) T.put(inner, 'pooled', { k: 'rect', x: P.plotX, y: Y(v + d.pooledBar), w: P.plotW, h: Math.max(1, Y(v - d.pooledBar) - Y(v + d.pooledBar)), fill: th.ink2, alpha: 0.12 });
    T.put(inner, 'pooled', hlineItem(P, Y(v), th.ink2, 1.25, [6, 3]));
  }
  const err: number[] = [];
  let marks = 0;
  for (const p of d.points) {
    const x = X(p.ms);
    if (finite(p.bar) && p.bar > 0) err.push(x, Y(p.mean - p.bar), x, Y(p.mean + p.bar), x - 3, Y(p.mean - p.bar), x + 3, Y(p.mean - p.bar), x - 3, Y(p.mean + p.bar), x + 3, Y(p.mean + p.bar));
    // The visit's span as a short bar under the point.
    T.put(inner, p.run >= 0 ? `run:${p.run}` : 'outside', { k: 'path', xy: Float64Array.of(X(p.startMs), Y(p.mean), X(p.endMs), Y(p.mean)), stroke: { color: p.run >= 0 ? runColour(p.run) : th.outside, width: 1, ...(p.used ? {} : { dash: [3, 2] }) } });
    marks++;
  }
  if (err.length) T.put(inner, 'bars', { k: 'path', xy: Float64Array.from(err), segments: true, stroke: { color: th.ink, width: 1 } });
  for (const p of d.points) T.put(inner, p.used && p.run >= 0 ? `run:${p.run}` : 'outside', { k: 'markers', shape: 'circle', xy: Float64Array.of(X(p.ms), Y(p.mean)), size: 4, color: p.used && p.run >= 0 ? runColour(p.run) : th.outside });
  if (input.hover !== null && input.hover >= 0 && input.hover < d.points.length) vline(inner, Math.round(X(d.points[input.hover].ms)) + 0.5, P.plotY, P.plotH, th.ink2, 1, [2, 2]);
  items.push({ k: 'clip', x: P.plotX, y: P.plotY, w: P.plotW, h: P.plotH, items: inner });
  return marks;
}
