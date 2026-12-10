// Step E1 of docs/plotter/plan.md: every feature has its entry in the semantic figure, the display list holds the
// primitives a few figures need (counts and key coordinates), and the canvas replays a list with the state it says.
import assert from 'node:assert/strict';
import test from 'node:test';
import { mapValueToPx } from '../layout';
import { canvasFigure } from '../render/base';
import { createRecordingContext, type RecordedOp } from '../render/recording';
import { type RenderFixture, renderFixtures } from '../render/renderFixtures';
import { traceSeries } from '../traceData';
import type { FigureConfig } from '../types';
import { drawDisplayList } from './canvas';
import { type DLClip, type DLPath, type DLRect, type DLText, type DisplayItem, toDisplayList, walkItems, yLabelLines } from './display';
import type { DLRoundRect as DLRoundRectT } from './list';
import { captionLayout, captionWidth, wrapCaption } from './caption';
import type { SceneFigure } from './figure';

(globalThis as Record<string, unknown>).ImageData ??= class {};

const FIXTURES = new Map(renderFixtures().map((f) => [f.name, f]));

function sceneOf(name: string, patch: (f: FigureConfig, fx: RenderFixture) => Partial<FigureConfig> = () => ({})): SceneFigure {
  const fx = FIXTURES.get(name)!;
  assert.ok(fx, name);
  const figure = { ...fx.figure, ...patch(fx.figure, fx) };
  const ctx = createRecordingContext([], undefined, fx.scale);
  return canvasFigure(ctx, fx.traces, figure, fx.width, fx.height, {
    isSiteDark: fx.isSiteDark,
    transparentBg: fx.transparentBg,
    cursors: fx.cursors,
    hoveredTraceId: fx.hoveredTraceId,
  });
}

const items = (fig: SceneFigure) => [...walkItems(toDisplayList(fig).items)];
const texts = (list: DisplayItem[]) => list.filter((i): i is DLText => i.k === 'text').map((t) => t.text);

test('axes: X and Y ticks, labels and the lane that carries the X axis', () => {
  const fig = sceneOf('line-stacked-dual');
  assert.equal(fig.x.side, 'bottom');
  assert.ok(fig.x.domain.ticks.length >= 3);
  assert.equal(fig.subplots.filter((s) => s.xAxis).length, 1, 'one lane carries the X axis');
  assert.ok(fig.subplots[fig.subplots.length - 1].xAxis);
  const dual = fig.subplots.find((s) => s.yRight);
  assert.ok(dual, 'a lane with a right axis');
  assert.equal(dual.yRight!.side, 'right');
  assert.equal(dual.yRight!.color, dual.series.find((s) => s.axis === 'right')!.style.color, 'the right axis takes its trace colour');
  const list = items(fig);
  for (const tk of fig.x.domain.ticks) assert.ok(texts(list).includes(tk.label), `X tick ${tk.label}`);
  for (const s of fig.subplots) for (const tk of s.yLeft!.domain.ticks) assert.ok(texts(list).includes(tk.label), `Y tick ${tk.label}`);
});

test('series: analog with its transform and style, digital lanes, X-Y', () => {
  const line = sceneOf('line-styles-transforms');
  const se = line.subplots[0].series;
  assert.ok(se.length >= 2);
  se.forEach((s) => {
    assert.equal(s.kind, 'analog');
    assert.equal(s.trace.config.id, s.id);
    assert.ok(Number.isFinite(s.transform.gain) && Number.isFinite(s.transform.offset));
  });
  assert.equal(se[1].style.lineStyle, 'dotted');
  assert.notEqual(se[1].transform.gain, 1, 'the draw-time gain is carried');

  const dig = sceneOf('digital');
  const lane = dig.subplots.find((s) => s.kind === 'digital')!;
  assert.equal(lane.content, 'digital');
  assert.ok(lane.series.every((s) => s.kind === 'digital' && s.trace.digital));

  const xy = sceneOf('xy');
  const sub = xy.subplots[0];
  assert.equal(sub.content, 'xy');
  assert.equal(sub.xyX!.id, xy.layout.subplots[0].traces[0].config.id);
});

test('histogram, eye (with and without persistence) and the mini FFT inset', () => {
  const h = sceneOf('histogram').subplots[0];
  assert.equal(h.content, 'histogram');
  assert.ok(h.histogram && h.histogram.data.heights.length === 40 && h.histogram.gaussian && h.histogram.density);
  const eye = sceneOf('eye').subplots[0];
  assert.equal(eye.content, 'eye');
  assert.ok(eye.eye!.folded.count > 0 && eye.eye!.persistence && eye.eye!.image);
  assert.equal(sceneOf('eye-uniform').subplots[0].eye!.persistence, false);
  const fft = sceneOf('mini-fft');
  const inset = fft.subplots.find((s) => s.kind === 'fft')!;
  assert.equal(inset.inset!.kind, 'mini-fft');
  assert.match(inset.inset!.badge, /^FFT Peak: .* dB\) · N=\d+$/);
  assert.equal(inset.xAxis, false);
});

test('legend entries, fits with results, fills and decoder frames', () => {
  const line = sceneOf('line');
  assert.ok(line.legend);
  assert.deepEqual(line.legend.entries.map((e) => e.id), line.subplots.flatMap((s) => s.series.filter((t) => t.trace.config.visible).map((t) => t.id)));
  assert.equal(sceneOf('line', () => ({ showLegend: false })).legend, null);

  const fit = sceneOf('fit-damped-sine-residuals').subplots[0].fit!;
  assert.ok(fit && fit.showResiduals && fit.result.residualsX.length > 0);
  assert.ok(Number.isFinite(fit.result.r2));
  assert.equal(sceneOf('fit-poly').subplots[0].fit!.degree, 3);

  const fills = sceneOf('fill-between').subplots.flatMap((s) => s.fills);
  assert.ok(fills.length > 0 && fills.every((f) => f.peer.config.id === f.series.trace.config.fillBetweenTraceId));

  const dec = sceneOf('decoders').subplots.flatMap((s) => s.decoders);
  assert.ok(dec.length > 0 && dec.some((d) => d.frames.length > 0));
  assert.ok(dec.flatMap((d) => d.frames).some((f) => /^0x[0-9A-F]{2}$/.test(f.label)));
});

test('spans, reference lines, annotations, markers and cursors', () => {
  const fig = sceneOf('line', (f) => ({
    spans: [
      { id: 's1', orientation: 'v', min: 0, max: 1, label: 'gate', color: '#10b981', subplot: 0 },
      { id: 's2', orientation: 'h', min: 0, max: 1, label: 'live', color: '#10b981', subplot: 0, followCursors: true },
    ],
    refLines: [{ id: 'r1', orientation: 'h', value: 0.5, label: 'Vref', color: '', subplot: 0, yAxis: 'left' }],
    annotations: [{ id: 'a1', kind: 'textbox', x: 1, y: 2, text: 'note "x"', color: '#000' } as FigureConfig['annotations'][number]],
    markers: [{ id: 'm1', x: 1, y: 2, traceId: null, label: 'peak', color: '#f00', subplot: 0, yAxis: 'left' }],
    xLim: f.xLim,
  }));
  const s = fig.subplots[0];
  assert.deepEqual(s.spans.map((x) => x.id), ['s1'], 'spans that follow the cursors are the overlay\'s');
  assert.deepEqual(s.refLines.map((x) => x.id), ['r1']);
  assert.equal(fig.annotations[0].text, 'note "x"', 'text stays raw');
  assert.deepEqual(fig.markers.map((m) => [m.id, m.shape, m.showLabel]), [['m1', 'diamond', true]]);
  const list = items(fig);
  assert.ok(texts(list).includes('gate') && texts(list).includes('Vref'));

  const cur = sceneOf('mini-fft-cursors');
  const ids = cur.cursors.map((c) => c.id);
  assert.ok(ids.includes('A') && ids.includes('B'), ids.join());
  assert.ok(cur.cursors.every((c) => Number.isFinite(c.value) && c.color));
});

test('the hovered trace is an entry of its lane', () => {
  const fig = sceneOf('line-hover');
  assert.equal(fig.hovered.length, 1);
  assert.equal(fig.hovered[0].series.id, FIXTURES.get('line-hover')!.hoveredTraceId);
  const last = toDisplayList(fig).items.at(-1) as DLClip;
  assert.equal(last.k, 'clip');
  assert.equal((last.items[0] as DLPath).alpha, 0.42);
});

test('display list of the line figure: background, lanes, grid, series, legend', () => {
  const fx = FIXTURES.get('line')!;
  const fig = sceneOf('line');
  const list = toDisplayList(fig);
  const bg = list.items[0] as DLRect;
  assert.deepEqual([bg.k, bg.x, bg.y, bg.w, bg.h, bg.fill], ['rect', 0, 0, fx.width, fx.height, fig.theme.bg]);
  const sub = fig.subplots[0];
  const at = list.items.findIndex((i) => i.k === 'rect' && i.fill === fig.theme.axesBg);
  const axesBg = list.items[at] as DLRect;
  assert.deepEqual([axesBg.x, axesBg.y, axesBg.w, axesBg.h, axesBg.fill], [sub.x, sub.y, sub.width, sub.height, fig.theme.axesBg]);
  const grid = list.items[at + 1] as DLPath;
  const majors = fig.x.domain.ticks.filter((t) => !t.minor).length + sub.yLeft!.domain.ticks.filter((t) => !t.minor).length;
  assert.equal(grid.segments, true);
  assert.equal(grid.xy.length, majors * 4, 'two points per grid line');
  const clip = list.items.find((i): i is DLClip => i.k === 'clip')!;
  assert.deepEqual([clip.x, clip.y, clip.w, clip.h], [sub.x, sub.y, sub.width, sub.height]);
  const paths = clip.items.filter((i): i is DLPath => i.k === 'path' && i.stroke !== undefined && !i.segments && i.xy.length > 4);
  assert.equal(paths.length, sub.series.length, 'one polyline per trace');
  const se = sub.series[0];
  const { xs, ys } = traceSeries(se.trace, fig.x.domain.min, fig.x.domain.max, Math.round(sub.width * fig.dpr));
  assert.equal(paths[0].xy.length, xs.length * 2);
  assert.equal(paths[0].xy[0], mapValueToPx(xs[0], fig.x.domain, sub.x, sub.width));
  assert.equal(paths[0].xy[1], mapValueToPx(ys[0], sub.yLeft!.domain, sub.y, sub.height, true));
  assert.equal(paths[0].stroke!.color, se.style.color);
  const legend = list.items.find((i) => i.k === 'rrect' && i.shadow);
  assert.ok(legend && legend.k === 'rrect');
  assert.deepEqual([legend.x, legend.y, legend.w, legend.h], [fig.legend!.box.x, fig.legend!.box.y, fig.legend!.box.width, fig.legend!.box.height]);
});

test('display list of step, bar, digital, eye and transparent figures', () => {
  const step = sceneOf('step');
  const sp = items(step).find((i): i is DLPath => i.k === 'path' && i.stroke?.color === step.subplots[0].series[0].style.color)!;
  const se = step.subplots[0].series[0];
  const n = traceSeries(se.trace, step.x.domain.min, step.x.domain.max, Math.round(step.subplots[0].width * step.dpr)).xs.length;
  assert.equal(sp.xy.length, (2 * n - 1) * 2, 'a corner before every sample');
  assert.equal(sp.xy[3], sp.xy[5], 'the corner keeps the previous level');

  const bar = sceneOf('bar');
  const bars = items(bar).filter((i) => i.k === 'rect' && i.fill === bar.subplots[0].series[0].style.color);
  assert.ok(bars.length > 3);

  const dig = items(sceneOf('digital'));
  assert.ok(dig.filter((i) => i.k === 'clip').length >= 2, 'one clip per lane');
  assert.ok(dig.some((i) => i.k === 'path' && i.close && i.fill), 'bus hexagons');

  const eye = items(sceneOf('eye'));
  const img = eye.find((i) => i.k === 'image');
  assert.ok(img && img.k === 'image' && img.pixels.length === img.width * img.height * 4);
  assert.ok(!items(sceneOf('eye-uniform')).some((i) => i.k === 'image'));

  const clear = toDisplayList(sceneOf('line-transparent-light-auto')).items[0] as DLRect;
  assert.equal(clear.clear, true);
});

test('the canvas replays a list with each item\'s state, assigning only what changed', () => {
  const ops: RecordedOp[] = [];
  const ctx = createRecordingContext(ops);
  const font = { weight: '600', size: 10, family: 'X' };
  drawDisplayList(ctx, {
    width: 100,
    height: 50,
    items: [
      { k: 'path', xy: Float64Array.of(0, 0, 10, 0, 10, 10, 20, 10), segments: true, stroke: { color: '#111', width: 1 } },
      { k: 'path', xy: Float64Array.of(0, 0, 5, 5, 9, 9, 7, 7), starts: [0, 2], stroke: { color: '#111', width: 1, dash: [2, 3] }, alpha: 0.5 },
      { k: 'text', text: 'a', x: 1, y: 2, font, color: '#222', align: 'left', baseline: 'top' },
      { k: 'text', text: 'b', x: 3, y: 4, font, color: '#222', align: 'left', baseline: 'top', rotate: Math.PI / 2 },
      { k: 'clip', x: 0, y: 0, w: 10, h: 10, items: [{ k: 'rect', x: 1, y: 1, w: 2, h: 2, fill: '#333' }] },
    ],
  });
  const names = ops.map((o) => (o[0] === '=' ? `=${o[1]}` : o[0]));
  assert.equal(names.filter((n) => n === 'moveTo').length, 4);
  assert.equal(names.filter((n) => n === '=strokeStyle').length, 1, 'the same stroke colour is assigned once');
  assert.equal(names.filter((n) => n === '=font').length, 1, 'the font once');
  assert.deepEqual(ops.filter((o) => o[0] === 'setLineDash').map((o) => o[1]), [[], [2, 3]]);
  assert.deepEqual(ops.filter((o) => o[0] === 'fillText').map((o) => o.slice(1)), [['a', 1, 2], ['b', 0, 0]]);
  assert.ok(names.includes('rotate') && names.includes('clip'));
  assert.equal(names.filter((n) => n === 'save').length, names.filter((n) => n === 'restore').length);
});

test('marker callouts: a moved label (labelDx/labelDy) has a dashed leader to its box, a placed one a solid leader', () => {
  // A marker in the middle of the line fixture's plot.
  const plain = sceneOf('line');
  const xd = plain.layout.xDomain;
  const yd = plain.layout.subplots[0].yLeft;
  const marker = { id: 'm1', x: (xd.min + xd.max) / 2, y: (yd.min + yd.max) / 2, traceId: null, label: 'peak', color: '#f00', subplot: 0, yAxis: 'left' as const };
  const callout = (m: FigureConfig['markers'][number]) => {
    const fig = sceneOf('line', (f) => ({ markers: [m], xLim: f.xLim }));
    const base = toDisplayList(fig).items.length;
    const over = toDisplayList(fig, { overlay: true }).items.slice(base);
    const i = over.findIndex((x) => x.k === 'rrect');
    assert.ok(i > 0, 'a callout box');
    return { leader: over[i - 1] as DLPath, box: over[i] as Extract<DisplayItem, { k: 'rrect' }> };
  };
  const placed = callout(marker);
  assert.equal(placed.leader.k, 'path');
  assert.ok(!placed.leader.stroke?.dash || placed.leader.stroke.dash.length === 0, 'placed: solid');
  const { leader, box } = callout({ ...marker, labelDx: 60, labelDy: -70 });
  assert.deepEqual(leader.stroke?.dash, [3, 2], 'moved: dashed');
  const [px, py, ex, ey] = leader.xy;
  // From the marker to the nearest point of the box (its lower edge), the box where the offset puts it.
  assert.ok(Math.abs(box.x - (px + 60)) < 1e-9 && Math.abs(box.y - (py - 70)) < 1e-9, `box at ${box.x}, ${box.y}`);
  assert.ok(ex >= box.x - 1e-9 && ex <= box.x + box.w + 1e-9 && Math.abs(ey - (box.y + box.h)) < 1e-9, 'ends on the box edge');
});

test('reference-line labels (BL317): two at one height are stacked apart, a lone one stays where it was', () => {
  const ref = (id: string, label: string, value: number, orientation: 'h' | 'v' = 'h') =>
    ({ id, orientation, value, label, color: '', subplot: 0, yAxis: 'left' }) as FigureConfig['refLines'][number];
  const boxes = (refLines: FigureConfig['refLines']) => {
    const list = items(sceneOf('line', (f) => ({ refLines, xLim: f.xLim })));
    const at = (t: string) => list.findIndex((i) => i.k === 'text' && i.text === t);
    return refLines.map((r) => list[at(r.label) - 1] as DLRoundRectT);
  };
  const [lone] = boxes([ref('a', 'gain', 0.5)]);
  const [a, b] = boxes([ref('a', 'gain', 0.5), ref('b', 'rms', 0.5)]);
  assert.equal(lone.k, 'rrect');
  assert.deepEqual([a.x, a.y, a.w, a.h], [lone.x, lone.y, lone.w, lone.h], 'the first keeps its place');
  assert.ok(b.y >= a.y + a.h || b.y + b.h <= a.y, `apart: ${a.y} and ${b.y}`);
  assert.equal(Math.abs(b.y - a.y), a.h + 2, 'one label height (and a 2 px gap) away');
  const [c, d] = boxes([ref('a', 'gain', 0.5), ref('b', 'rms', -0.5)]);
  assert.deepEqual([c.y, d.y], [lone.y, boxes([ref('b', 'rms', -0.5)])[0].y], 'labels that do not overlap stay put');
  const [v1, v2] = boxes([ref('a', 'T1', 1, 'v'), ref('b', 'T2', 1, 'v')]);
  assert.ok(v2.y >= v1.y + v1.h, 'vertical lines\' labels stack downwards from the top');
});

test('caption (FFT E1b): the layout makes room under the X label and wraps it; nothing changes without one', () => {
  const cap = 'Single DFT, N = 65 536, fs = 1 MHz; Hann window, ENBW 1.5 bins (22.9 Hz); band 10 Hz to 500 kHz; dBFS on the tone scale; compared with B, C and D, each as a single DFT of the same length with the same window and band.';
  const plain = sceneOf('line');
  const fig = sceneOf('line', () => ({ caption: cap }));
  assert.equal(plain.layout.caption, undefined);
  assert.equal('caption' in plain.layout, false, 'no key without a caption');
  const c = fig.layout.caption!;
  assert.ok(c && c.lines.length >= 2, `${c?.lines.length} lines`);
  assert.equal(c.lines.join(' '), cap, 'every word, in order');
  for (const l of c.lines) assert.ok(captionWidth(l, c.size) <= c.width + 1e-9, l);
  assert.equal(c.size, fig.fonts.tick.size, 'at the tick labels\' size');
  assert.equal(fig.layout.marginBottom, plain.layout.marginBottom + c.room);
  assert.equal(fig.subplots[0].y, plain.subplots[0].y);
  assert.ok(Math.abs(plain.subplots[0].height - fig.subplots[0].height - c.room) < 1e-9, 'the plot gives up the room');
  assert.ok(c.y >= fig.subplots[0].y + fig.subplots[0].height + 40 && c.y + c.lines.length * c.lineHeight <= fig.height, 'under the X label, inside the figure');
  // A blank caption is none: the list is the one without.
  assert.deepEqual(items(sceneOf('line', () => ({ caption: ' \n ' }))), items(plain));
  // A very long one takes at most 40 % of the height and ends with an ellipsis; a word wider than a line is broken.
  const long = captionLayout(`${cap} `.repeat(30), 11.5, 400, 300)!;
  assert.ok(long.room <= 0.4 * 300 + 1e-9 && long.lines[long.lines.length - 1].endsWith('…'), `${long.room}`);
  const word = wrapCaption('x'.repeat(200), 200, 11);
  assert.ok(word.length > 1 && word.every((l) => captionWidth(l, 11) <= 200) && word.join('') === 'x'.repeat(200));
});

test('caption (FFT E1b): the display list draws its lines under the X label, which moves up by the room', () => {
  const cap = 'Single DFT, N = 65 536, fs = 1 MHz; Hann window, ENBW 1.5 bins (22.9 Hz); band 10 Hz to 500 kHz; dBFS on the tone scale; compared with B, C and D, each as a single DFT of the same length with the same window and band.';
  const plain = sceneOf('line');
  const fig = sceneOf('line', () => ({ caption: cap }));
  const c = fig.layout.caption!;
  const list = items(fig);
  const drawnLines = list.filter((i): i is DLText => i.k === 'text' && c.lines.includes(i.text));
  assert.deepEqual(drawnLines.map((t) => t.text), c.lines);
  drawnLines.forEach((t, i) => {
    assert.equal(t.x, c.x);
    assert.equal(t.y, c.y + i * c.lineHeight);
    assert.equal(t.maxWidth, c.width);
    assert.equal(t.rich, undefined, 'plain text: no sub- or superscripts from `_` or `^`');
  });
  const labelOf = (f: SceneFigure) => items(f).find((i): i is DLText => i.k === 'text' && i.text === f.x.label)!;
  assert.ok(labelOf(plain) && labelOf(fig));
  assert.ok(Math.abs(labelOf(plain).y - c.room - labelOf(fig).y) < 1e-9, 'the X label moves up by the room');
  assert.ok(labelOf(fig).y < c.y, 'above the caption');
});

/** A fixture's scene at `width` × `height` with its traces' labels changed (`label(i, old)`). */
function sceneAt(name: string, width: number, height: number, patch: Partial<FigureConfig>, label?: (i: number, old: string) => string): SceneFigure {
  const fx = FIXTURES.get(name)!;
  const traces = label ? fx.traces.map((t, i) => ({ ...t, config: { ...t.config, label: label(i, t.config.label) } })) : fx.traces;
  const ctx = createRecordingContext([], undefined, fx.scale);
  return canvasFigure(ctx, traces, { ...fx.figure, ...patch }, width, height, { isSiteDark: fx.isSiteDark, transparentBg: fx.transparentBg, cursors: fx.cursors });
}

/** The recording context's measure: 0.6 em a character. */
const width06 = (t: DLText) => 0.6 * t.font.size * [...t.text].length;

test('Y label (FFT E1c-2, E50): a label longer than the figure at IEEE one column is two rotated lines inside the page', () => {
  const label = 'Tone level, dBFS (peak-calibrated, window: Kaiser β 14)';
  // IEEE one column: 252 × 180 pt at 0.727 pt per unit; the label at 9.5 units in the recording's 0.6 em a character
  // is about as long as STIX Two sets it at the preset's 11 (8 pt).
  const fig = sceneAt('line', 346.5, 247.5, { yLeftLabel: label, fontSize: 9 });
  const rotated = items(fig).filter((i): i is DLText => i.k === 'text' && i.rotate !== undefined);
  assert.equal(rotated.length, 2, rotated.map((t) => t.text).join(' | '));
  assert.equal(rotated.map((t) => t.text).join(' '), label, 'every word, in order, none cut');
  const s = fig.subplots[0];
  for (const t of rotated) {
    assert.equal(t.font, fig.fonts.label, 'the label\'s font');
    assert.equal(t.y, s.y + s.height / 2, 'centred on the lane');
    const half = width06(t) / 2;
    assert.ok(t.y - half >= 0 && t.y + half <= fig.height, `"${t.text}" inside the page: ${t.y - half} to ${t.y + half} of ${fig.height}`);
    assert.ok(t.x - t.font.size * 0.6 >= 0, `"${t.text}" right of the page's edge`);
    assert.ok(t.maxWidth === undefined || width06(t) <= t.maxWidth, 'not condensed');
  }
  assert.ok(rotated[1].x - rotated[0].x >= fig.fonts.label.size, 'side by side, the second inwards');
  const ticks = items(fig).filter((i): i is DLText => i.k === 'text' && i.align === 'right' && i.x === s.x - 8);
  const tickLeft = Math.min(...ticks.map((t) => t.x - width06(t)));
  assert.ok(rotated[1].x + fig.fonts.label.size * 0.6 <= tickLeft, 'clear of the tick labels');
  // At the same size a short label stays one item, as it was; so does the long one in a tall figure.
  const short = items(sceneAt('line', 346.5, 247.5, { yLeftLabel: 'Tone level, dBFS', fontSize: 9 })).filter((i): i is DLText => i.k === 'text' && i.rotate !== undefined);
  assert.deepEqual(short.map((t) => [t.text, t.maxWidth]), [['Tone level, dBFS', undefined]]);
  const tall = items(sceneAt('line', 900, 700, { yLeftLabel: label })).filter((i): i is DLText => i.k === 'text' && i.rotate !== undefined);
  assert.deepEqual(tall.map((t) => t.text), [label]);
});

test('Y label (E50): yLabelLines breaks where the longer line is shortest, past the lane only within the page, and cuts last', () => {
  const m = (t: string) => t.length * 6;
  assert.deepEqual(yLabelLines('Voltage [V]', 100, m), ['Voltage [V]']);
  assert.deepEqual(yLabelLines('aaaa bbbb cccc dddd', 70, m), ['aaaa bbbb', 'cccc dddd']);
  // Both lines over the lane but within `most`: the balanced break still.
  assert.deepEqual(yLabelLines('aaaaaaaa bbbbbbbbbbbb ccc', 60, m, 120), ['aaaaaaaa', 'bbbbbbbbbbbb ccc']);
  // No break fits: the longest first line, the rest cut with "…" to `most`.
  const cut = yLabelLines('aaaa bbbb cccc dddd eeee ffff gggg', 40, m, 60);
  assert.equal(cut[0], 'aaaa bbbb');
  assert.ok(cut[1].endsWith('…') && m(cut[1]) <= 60, cut[1]);
  // Braces (sub- and superscripts) are never split.
  assert.deepEqual(yLabelLines('x_{a b} yyyyyyyyy', 60, m), ['x_{a b}', 'yyyyyyyyy']);
});

test('legend (FFT E1c-2, E51): a long entry grows the box, then wraps onto more rows; short entries keep their box', () => {
  const W = 346.5;
  const H = 247.5;
  const plain = sceneAt('line', W, H, { fontSize: 11.5 });
  const long = 'Window at f0, 4-term Blackman–Harris (compare, sidelobe −92.0 dB, ENBW 2.004 bins)';
  const fig = sceneAt('line', W, H, { fontSize: 11.5 }, (i, old) => (i === 1 ? long : old));
  const box = fig.legend!.box;
  const sub = fig.subplots[0];
  assert.equal(plain.legend!.box.lines, undefined, 'no lines without a wrapped entry');
  assert.equal('lines' in plain.legend!.box, false);
  assert.ok(box.width <= sub.width - 20 + 1e-9 && box.width > sub.width * 0.54, `${box.width} of ${sub.width}`);
  const lines = box.lines![1]!;
  assert.ok(lines.length >= 2 && lines.join(' ') === long, lines.join(' | '));
  assert.equal(box.lines![0], undefined, 'a short entry stays one line');
  const drawn = items(fig).filter((i): i is DLText => i.k === 'text' && lines.includes(i.text));
  assert.deepEqual(drawn.map((t) => t.text), lines);
  for (const t of drawn) assert.ok(width06(t) * 0.9 <= t.maxWidth!, `"${t.text}" squeezed to ${(t.maxWidth! / width06(t)).toFixed(2)}`);
  assert.ok(Math.abs(drawn[1].y - drawn[0].y - box.lineH!) < 1e-9, 'a line pitch apart');
  const p = plain.legend!.box;
  assert.equal(box.itemY[0], p.itemY[0], 'the rows above stay');
  assert.equal(box.itemY[1] - box.itemY[0], p.itemY[1] - p.itemY[0] + ((lines.length - 1) * box.lineH!) / 2, 'the wrapped row is taller by its lines');
  assert.equal(box.height, plain.legend!.box.height + (lines.length - 1) * box.lineH!);
  // An entry the bigger box holds grows it without wrapping.
  const mid = sceneAt('line', W, H, { fontSize: 11.5 }, (i, old) => (i === 1 ? 'Window at f0 (Rectangular)' : old)).legend!.box;
  assert.equal(mid.lines, undefined);
  assert.ok(mid.width > sub.width * 0.54 && mid.width <= sub.width - 20);
  // The line figure's own legend is the one it always was: the box from the same rule as before.
  const fx = sceneOf('line').legend!.box;
  assert.equal(fx.lines, undefined);
  assert.ok(fx.width <= sceneOf('line').subplots[0].width * 0.54 + 1e-9);
});
