// U4b: the axis value badges (render/badges.ts: spread apart, inside the plot, the right values and colours) and the
// view animation's domains (render/viewAnim.ts: ends, log axes, the frame moved to the domains between).
import assert from 'node:assert/strict';
import test from 'node:test';
import { type AxisDomain, type PlotLayout, mapPxToValue, mapValueToPx } from '../layout';
import { PLOT_THEMES, type TraceInfo, formatEng } from '../types';
import { BADGE_H, inkOn, layoutBadges, spreadAlong } from './badges';
import { movedFrames } from './present';
import { animSource, domainsOf, easeOut, framesMatch, lerpDomains, limitsOf } from './viewAnim';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

test('spreadAlong: no two boxes overlap, all inside the range when they fit, and lone boxes stay put', () => {
  const r = rng(7);
  for (let k = 0; k < 500; k++) {
    const n = 1 + Math.floor(r() * 7);
    const sizes = Array.from({ length: n }, () => 10 + r() * 60);
    const total = sizes.reduce((a, b) => a + b, 0) + 2 * n;
    const lo = 0;
    const hi = total + r() * 400;
    const centres = Array.from({ length: n }, () => lo + r() * (hi - lo));
    const pos = spreadAlong(centres, sizes, lo, hi, 2);
    const boxes = pos.map((p, i) => [p - sizes[i] / 2, p + sizes[i] / 2]).sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < boxes.length; i++) {
      assert.ok(boxes[i][0] >= lo - 1e-9 && boxes[i][1] <= hi + 1e-9, `inside: ${boxes[i]} in [${lo}, ${hi}]`);
      if (i > 0) assert.ok(boxes[i][0] >= boxes[i - 1][1] + 2 - 1e-9, `apart: ${boxes[i - 1]} and ${boxes[i]}`);
    }
  }
  assert.deepEqual(spreadAlong([50, 200], [20, 20], 0, 300, 2), [50, 200]);
});

test('inkOn: white on dark colours, dark on light ones', () => {
  assert.equal(inkOn('#1f77b4'), '#ffffff');
  assert.equal(inkOn('#111827'), '#ffffff');
  assert.equal(inkOn('#ffd700'), '#111827');
  assert.equal(inkOn('#f8fafc'), '#111827');
});

function fixture(): { layout: PlotLayout<TraceInfo>; traces: TraceInfo[] } {
  const tr = (id: string, color: string, yAxis: 'left' | 'right') => ({ config: { id, label: id, unit: 'V', color, yAxis, visible: true, subplot: 0 } }) as unknown as TraceInfo;
  const traces = [tr('t1', '#1f77b4', 'left'), tr('t2', '#ff7f0e', 'left'), tr('t3', '#2ca02c', 'left'), tr('t4', '#d62728', 'right')];
  const sub = { index: 0, x: 60, y: 20, width: 600, height: 300, kind: 'analog', traces, yLeft: { min: -1, max: 1, log: false }, yRight: { min: 0, max: 10, log: false }, yLeftLabel: '', yRightLabel: '' };
  const layout = { width: 760, height: 380, xDomain: { min: 0, max: 1e-3, log: false }, subplots: [sub], isHistogram: false, isEye: false, isXY: false } as unknown as PlotLayout<TraceInfo>;
  return { layout, traces };
}

const measure = (s: string) => s.length * 6.3;

test('layoutBadges: the X value at the pointer, one badge per trace on its axis in its colour, none overlapping', () => {
  const { layout, traces } = fixture();
  const theme = PLOT_THEMES['mpl-default'];
  const samples = [
    { traceId: 't1', y: 0.5 },
    { traceId: 't2', y: 0.501 },
    { traceId: 't3', y: 0.499 },
    { traceId: 't4', y: 7.5 },
  ];
  const badges = layoutBadges(layout, traces, theme, { hover: { px: 360, py: 100, samples }, cursors: { a: 0.5e-3, b: 0.52e-3, aColor: '#d62728', bColor: '#1f77b4', aSample: { traceId: 't1', y: 0.2 }, bSample: null }, xUnit: 's' }, measure);
  const sub = layout.subplots[0];
  const hoverX = badges.find((b) => b.axis === 'x' && b.of === 'hover');
  assert.equal(hoverX?.text, formatEng(mapPxToValue(360, layout.xDomain, sub.x, sub.width), 's'));
  assert.ok(hoverX && hoverX.y >= sub.y + sub.height, 'X badge on the X axis');
  for (const s of samples) {
    const b = badges.find((x) => x.of === s.traceId);
    const tr = traces.find((t) => t.config.id === s.traceId)!;
    assert.ok(b, `badge for ${s.traceId}`);
    assert.equal(b!.text, formatEng(s.y, 'V'));
    assert.equal(b!.bg, tr.config.color);
    assert.equal(b!.axis, tr.config.yAxis === 'right' ? 'yr' : 'yl');
    if (b!.axis === 'yl') assert.ok(b!.x + b!.w <= sub.x, 'left badge left of the plot');
    else assert.ok(b!.x >= sub.x + sub.width, 'right badge right of the plot');
  }
  // t4 alone on the right axis sits at its value.
  const b4 = badges.find((b) => b.of === 't4')!;
  assert.ok(Math.abs(b4.y + BADGE_H / 2 - mapValueToPx(7.5, sub.yRight!, sub.y, sub.height, true)) < 1e-9);
  // A and B: X badges in their colours, A's sample on t1's axis.
  assert.equal(badges.filter((b) => b.axis === 'x').length, 3);
  assert.equal(badges.find((b) => b.of === 'a' && b.axis === 'x')?.bg, '#d62728');
  assert.equal(badges.find((b) => b.of === 'a' && b.axis === 'yl')?.text, formatEng(0.2, 'V'));
  // No two badges overlap.
  for (let i = 0; i < badges.length; i++) {
    for (let j = i + 1; j < badges.length; j++) {
      const p = badges[i];
      const q = badges[j];
      const apart = p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y;
      assert.ok(apart, `${p.of}/${p.axis} and ${q.of}/${q.axis} overlap`);
    }
  }
  // Outside the plot: no hover badges.
  assert.equal(layoutBadges(layout, traces, theme, { hover: { px: 10, py: 100, samples }, cursors: null, xUnit: 's' }, measure).length, 0);
});

test('view animation: the ends are the two frames, log axes move geometrically, the moved frame lands on the domains between', () => {
  const frame = (x: [number, number], y: [number, number], logX = false) => ({
    xDomain: { min: x[0], max: x[1], log: logX },
    subplots: [{ index: 0, kind: 'analog', x: 60, y: 20, width: 600, height: 300, yLeft: { min: y[0], max: y[1], log: false }, yRight: null }],
  });
  const a = frame([2, 4], [0, 1]);
  const b = frame([0, 10], [-1, 2]);
  assert.ok(framesMatch(a, b));
  assert.ok(!framesMatch(a, frame([0, 10], [-1, 2], true)));
  const da = domainsOf(a);
  const db = domainsOf(b);
  assert.deepEqual(lerpDomains(da, db, 0).x, da.x);
  assert.deepEqual(lerpDomains(da, db, 1).ys[0].left, db.ys[0].left);
  const mid = lerpDomains(da, db, 0.5);
  assert.deepEqual([mid.x.min, mid.x.max], [1, 7]);
  const la = domainsOf(frame([1, 100], [0, 1], true));
  const lb = domainsOf(frame([10, 10000], [0, 1], true));
  const lm = lerpDomains(la, lb, 0.5);
  assert.ok(Math.abs(lm.x.min - Math.sqrt(10)) < 1e-9 && Math.abs(lm.x.max - 1000) < 1e-9);
  assert.equal(animSource(da, db), 'b', 'zooming out moves the new frame');
  assert.equal(animSource(db, da), 'a', 'zooming in moves the old frame');
  assert.equal(easeOut(0), 0);
  assert.equal(easeOut(1), 1);
  assert.ok(easeOut(0.5) > 0.5);
  // b moved to `mid`: a data point of b lands where `mid` puts it.
  const r = movedFrames(b, limitsOf(db), limitsOf(mid));
  const m = r.moves[0]!;
  const sub = b.subplots[0];
  const dom = (v: { min: number; max: number; log: boolean }) => ({ ...v, ticks: [], minorTicks: [] }) as unknown as AxisDomain;
  for (const [vx, vy] of [[3, 0.5], [0.5, -0.2], [6.5, 1.5]]) {
    const px0 = mapValueToPx(vx, dom(b.xDomain), sub.x, sub.width);
    const py0 = mapValueToPx(vy, dom(sub.yLeft), sub.y, sub.height, true);
    assert.ok(Math.abs(m.sx * px0 + m.tx - mapValueToPx(vx, dom(mid.x), sub.x, sub.width)) < 1e-6);
    assert.ok(Math.abs(m.sy * py0 + m.ty - mapValueToPx(vy, dom(mid.ys[0].left), sub.y, sub.height, true)) < 1e-6);
  }
});
