// Step P4 of docs/inl-dnl/milestones-4.md (D51): `dragZoomAxes`, which axes a drag zoom changes, against the plotter's
// own `resolveBoxZoomRect` (lib/plotter/interaction.ts, imported here only, never by lib/inl) on random stacked layouts
// and random drags: from the plot both axes clamped to the panel, from the x-axis strip (the plotter's start outside
// the axes) x only, across stacked panels x only; then what the plotter leaves to its caller: a side under BOX_MIN_PX
// leaves its axis, the y-axis strip gives y only, side-by-side panels never count as crossed, and the Sweep's x only.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { PlotLayout } from '../../plotter/layout';
import { resolveBoxZoomRect } from '../../plotter/interaction';
import type { TraceInfo } from '../../plotter/types';
import { linearPanel, type ChartPanel } from './frame';
import { BOX_MIN_PX, boxZoom, type PxBox } from './view';
import { AXIS_STRIP_PX, dragFrom, dragZoomAxes } from './drag';

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const U = (r: () => number, a: number, b: number) => a + (b - a) * r();

/** The same rects as the plotter's subplots (only what resolveBoxZoomRect reads). */
const layoutOf = (ps: readonly ChartPanel[]) =>
  ({ subplots: ps.map((p, index) => ({ index, x: p.x, y: p.y, width: p.w, height: p.h, kind: 'analog' })) }) as unknown as PlotLayout<TraceInfo>;

test('dragZoomAxes equals the plotter\'s resolveBoxZoomRect on 6000 random drags over 1–3 stacked panels', () => {
  const r = rng(51);
  const n = { xy: 0, crossed: 0, strip: 0, thin: 0 };
  for (let i = 0; i < 6000; i++) {
    const count = 1 + Math.floor(r() * 3);
    const x = U(r, 30, 90);
    const w = U(r, 120, 900);
    const ps: ChartPanel[] = [];
    let y = U(r, 4, 40);
    for (let k = 0; k < count; k++) {
      const h = U(r, 40, 300);
      ps.push(linearPanel(k ? `p${k}` : 'main', x, y, w, h, 0, 10, -1, 1, k ? { xFrom: 'main' } : {}));
      y += h + U(r, 2, AXIS_STRIP_PX - 4);
    }
    // A start inside a panel, or on the strip under one (the plotter: started outside the axes, x only).
    const k = Math.floor(r() * count);
    const p = ps[k];
    const strip = r() < 0.25;
    const sx = U(r, p.x + 0.5, p.x + p.w - 0.5);
    const sy = strip ? p.y + p.h + U(r, 0.5, Math.min(AXIS_STRIP_PX, k + 1 < count ? ps[k + 1].y - p.y - p.h : AXIS_STRIP_PX) - 0.5) : U(r, p.y + 0.5, p.y + p.h - 0.5);
    // An end anywhere, often a few px away (a thin side), sometimes far beyond the chart.
    const near = r() < 0.2;
    const ex = near ? sx + U(r, -12, 12) : U(r, x - 80, x + w + 80);
    const ey = near ? sy + U(r, -12, 12) : U(r, ps[0].y - 80, y + 80);
    const want = resolveBoxZoomRect(sx, sy, ex, ey, k, strip, true, layoutOf(ps));
    assert.ok(want);
    const got = dragZoomAxes(ps, { x: sx, y: sy }, { x: ex, y: ey });
    const wx = Math.abs(want.x1 - want.x0);
    const wy = Math.abs(want.y1 - want.y0);
    const axes = want.xOnly ? (wx >= BOX_MIN_PX ? ['x'] : []) : [...(wx >= BOX_MIN_PX ? ['x'] : []), ...(wy >= BOX_MIN_PX ? ['y'] : [])];
    const ctx = `case ${i}: ${count} panels, start (${sx.toFixed(2)}, ${sy.toFixed(2)}) in ${k}${strip ? ' strip' : ''}, end (${ex.toFixed(2)}, ${ey.toFixed(2)})`;
    if (!axes.length) {
      assert.equal(got, null, ctx);
      n.thin++;
      continue;
    }
    assert.ok(got, ctx);
    assert.deepEqual(got.axes, axes, ctx);
    assert.equal(got.panel, p.id, ctx);
    assert.equal(got.crossed, want.crossedSubplots, ctx);
    const box: PxBox = {
      x0: axes.includes('x') ? Math.min(want.x0, want.x1) : p.x,
      x1: axes.includes('x') ? Math.max(want.x0, want.x1) : p.x + p.w,
      y0: want.xOnly ? want.y0 : axes.includes('y') ? Math.min(want.y0, want.y1) : p.y,
      y1: want.xOnly ? want.y1 : axes.includes('y') ? Math.max(want.y0, want.y1) : p.y + p.h,
    };
    assert.deepEqual(got.box, box, ctx);
    if (strip) n.strip++;
    else if (want.crossedSubplots) n.crossed++;
    else n.xy++;
  }
  // Every kind of drag was met often enough to count.
  assert.ok(n.xy > 1000 && n.crossed > 500 && n.strip > 500 && n.thin > 100, JSON.stringify(n));
});

test('the y-axis strip zooms y only; side-by-side panels never cross; xOnly; no panel, no zoom', () => {
  const left = linearPanel('a', 50, 20, 200, 100, 0, 10, 0, 1);
  const right = linearPanel('b', 320, 20, 200, 100, 0, 10, 0, 1);
  const ps = [left, right];
  // From the y strip left of `a`: y only, the band spanning the panel's width.
  const y = dragZoomAxes(ps, { x: 30, y: 40 }, { x: 400, y: 90 });
  assert.deepEqual(y, { panel: 'a', axes: ['y'], box: { x0: 50, x1: 250, y0: 40, y1: 90 }, crossed: false });
  // Right of `a` and left of `b` is the nearer panel's strip.
  assert.equal(dragFrom(ps, 300, 60)?.panel.id, 'b');
  assert.equal(dragFrom(ps, 260, 60)?.panel.id, 'a');
  // A drag from `a` into `b` (side by side) zooms `a` on both axes, clamped to it.
  const xy = dragZoomAxes(ps, { x: 100, y: 40 }, { x: 400, y: 100 });
  assert.deepEqual(xy, { panel: 'a', axes: ['x', 'y'], box: { x0: 100, x1: 250, y0: 40, y1: 100 }, crossed: false });
  // xOnly (the Sweep's right-drag): time only, also from the plot.
  const x = dragZoomAxes(ps, { x: 100, y: 40 }, { x: 200, y: 100 }, { xOnly: true });
  assert.deepEqual(x, { panel: 'a', axes: ['x'], box: { x0: 100, x1: 200, y0: 20, y1: 120 }, crossed: false });
  // Above the panels, or below the x strip: nothing.
  assert.equal(dragZoomAxes(ps, { x: 100, y: 5 }, { x: 200, y: 80 }), null);
  assert.equal(dragZoomAxes(ps, { x: 100, y: 120 + AXIS_STRIP_PX + 2 }, { x: 200, y: 80 }), null);
  // A y-strip drag under BOX_MIN_PX: nothing.
  assert.equal(dragZoomAxes(ps, { x: 30, y: 40 }, { x: 200, y: 40 + BOX_MIN_PX - 1 }), null);
});

test('a drag across the transfer\'s two panels zooms x only, written to the panel x is read from', () => {
  const main = linearPanel('main', 60, 10, 400, 200, 0, 100, -1, 1);
  const res = linearPanel('res', 60, 230, 400, 60, 0, 100, -0.2, 0.2, { xFrom: 'main' });
  const ps = [main, res];
  const z = dragZoomAxes(ps, { x: 160, y: 250 }, { x: 260, y: 60 });
  assert.ok(z && z.crossed);
  assert.deepEqual(z.axes, ['x']);
  assert.deepEqual(z.box, { x0: 160, x1: 260, y0: 10, y1: 290 });
  const v = boxZoom(null, ps, z.panel, z.box, { axes: z.axes });
  assert.deepEqual(v.panels, { main: { x: [25, 50] } });
  // From the residual's own plot, a box in it: its y and the shared x.
  const r2 = dragZoomAxes(ps, { x: 160, y: 240 }, { x: 260, y: 280 });
  assert.ok(r2 && !r2.crossed);
  const v2 = boxZoom(null, ps, r2!.panel, r2!.box, { axes: r2!.axes });
  assert.deepEqual(v2.panels.main?.x, [25, 50]);
  const ry = v2.panels.res?.y;
  assert.ok(ry && Math.abs(ry[0] + 0.4 / 3) < 1e-12 && Math.abs(ry[1] - 0.4 / 3) < 1e-12, JSON.stringify(ry));
});
