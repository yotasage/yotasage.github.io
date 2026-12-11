// U8b (D41 = the INL & DNL analyser's D51): `dragZoomAxes` against the plotter's own `resolveBoxZoomRect`
// (lib/plotter/interaction.ts, imported here only, never by lib/fft) on random drags over one analog subplot: started in
// the area both axes clamped to it, started on the X strip under it (the plotter's start outside the axes) X only. Then
// what the plotter leaves to its caller: a side under BOX_MIN leaves its axis, the Y strip (left, or right on
// Integrated noise) zooms Y only, a press elsewhere is no zoom; `dragZoomView` gives the box's ranges and `boxOutView`
// (Alt) maps the view into the box, the inverse of the zoom.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { PlotLayout } from '../../plotter/layout';
import { resolveBoxZoomRect } from '../../plotter/interaction';
import type { TraceInfo } from '../../plotter/types';
import { BOX_MIN, pxToValue, type Area, type ViewFrame } from './view';
import { X_STRIP_PX, Y_STRIP_PX, axisStripAt, boxOutView, dragZoomAxes, dragZoomView } from './drag';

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

/** The plotter's layout of one analog subplot (only what resolveBoxZoomRect reads). */
const layoutOf = (a: Area) =>
  ({ subplots: [{ index: 0, x: a.x, y: a.y, width: a.width, height: a.height, kind: 'analog' }] }) as unknown as PlotLayout<TraceInfo>;

describe('dragZoomAxes (D41)', () => {
  it('equals the plotter\'s resolveBoxZoomRect on 6000 random drags from the area and the X strip', () => {
    const r = rng(41);
    const n = { xy: 0, x: 0, strip: 0, thin: 0 };
    for (let i = 0; i < 6000; i++) {
      const area: Area = { x: U(r, 30, 90), y: U(r, 4, 40), width: U(r, 120, 1200), height: U(r, 60, 600) };
      const strip = r() < 0.3;
      const sx = U(r, area.x + 0.5, area.x + area.width - 0.5);
      const sy = strip ? area.y + area.height + U(r, 0.5, X_STRIP_PX - 0.5) : U(r, area.y + 0.5, area.y + area.height - 0.5);
      const near = r() < 0.25;
      const ex = near ? sx + U(r, -12, 12) : U(r, area.x - 80, area.x + area.width + 80);
      const ey = near ? sy + U(r, -12, 12) : U(r, area.y - 80, area.y + area.height + 80);
      const want = resolveBoxZoomRect(sx, sy, ex, ey, 0, strip, true, layoutOf(area));
      assert.ok(want);
      const got = dragZoomAxes(area, { x: sx, y: sy }, { x: ex, y: ey });
      const wx = Math.abs(want.x1 - want.x0) >= BOX_MIN;
      const wy = !want.xOnly && Math.abs(want.y1 - want.y0) >= BOX_MIN;
      const ctx = `case ${i}: start (${sx.toFixed(2)}, ${sy.toFixed(2)})${strip ? ' strip' : ''}, end (${ex.toFixed(2)}, ${ey.toFixed(2)})`;
      if (!wx && !wy) {
        assert.equal(got, null, ctx);
        n.thin++;
        continue;
      }
      assert.ok(got, ctx);
      assert.equal(got.x, wx, ctx);
      assert.equal(got.y, wy, ctx);
      assert.deepEqual(got.rect, {
        x0: wx ? Math.min(want.x0, want.x1) : area.x,
        x1: wx ? Math.max(want.x0, want.x1) : area.x + area.width,
        y0: want.xOnly ? want.y0 : wy ? Math.min(want.y0, want.y1) : area.y,
        y1: want.xOnly ? want.y1 : wy ? Math.max(want.y0, want.y1) : area.y + area.height,
      }, ctx);
      if (strip) n.strip++;
      else if (wx && wy) n.xy++;
      else n.x++;
    }
    assert.ok(n.xy > 1500 && n.strip > 1000 && n.thin > 200 && n.x > 50, JSON.stringify(n));
  });

  it('the Y strip zooms Y only (left, or right on Integrated noise); elsewhere nothing', () => {
    const area: Area = { x: 60, y: 20, width: 600, height: 300 };
    assert.equal(axisStripAt(area, 300, 100), 'plot');
    assert.equal(axisStripAt(area, 300, 330), 'x');
    assert.equal(axisStripAt(area, 300, 20 + 300 + X_STRIP_PX + 1), null);
    assert.equal(axisStripAt(area, 30, 100), 'y');
    assert.equal(axisStripAt(area, 60 - Y_STRIP_PX - 1, 100), null);
    assert.equal(axisStripAt(area, 690, 100), null);
    assert.equal(axisStripAt(area, 690, 100, true), 'y');
    assert.equal(axisStripAt(area, 30, 100, true), null);
    // A strip's corner (left of the area and under it) is neither.
    assert.equal(axisStripAt(area, 30, 330), null);
    const left = dragZoomAxes(area, { x: 30, y: 100 }, { x: 400, y: 200 });
    assert.deepEqual(left, { x: false, y: true, rect: { x0: 60, x1: 660, y0: 100, y1: 200 } });
    const right = dragZoomAxes(area, { x: 690, y: 250 }, { x: 10, y: 50 }, { right: true });
    assert.deepEqual(right, { x: false, y: true, rect: { x0: 60, x1: 660, y0: 50, y1: 250 } });
    // From the Y strip a drag under BOX_MIN tall is no zoom, however wide.
    assert.equal(dragZoomAxes(area, { x: 30, y: 100 }, { x: 600, y: 103 }), null);
    // Right of the area with the Y axis on the left: no zoom.
    assert.equal(dragZoomAxes(area, { x: 690, y: 100 }, { x: 300, y: 200 }), null);
    // A thin side leaves its axis: a flat box from the area zooms X only.
    assert.deepEqual(dragZoomAxes(area, { x: 100, y: 100 }, { x: 300, y: 103 }), { x: true, y: false, rect: { x0: 100, x1: 300, y0: 20, y1: 320 } });
  });
});

describe('dragZoomView and boxOutView', () => {
  const area: Area = { x: 50, y: 10, width: 800, height: 400 };
  const f: ViewFrame = {
    x: { lim: [0, 400e3], home: [0, 400e3], log: false, step: 10 },
    y: { lim: [-160, 0], home: [-160, 0], log: false, step: 0 },
  };
  const close = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);

  it('a box gives the values at its edges; an axis left out keeps its range exactly', () => {
    const z = dragZoomAxes(area, { x: 250, y: 110 }, { x: 450, y: 310 })!;
    const [x, y] = dragZoomView(f, area, z);
    close(x[0], 100e3, 1e-6, 'x0');
    close(x[1], 200e3, 1e-6, 'x1');
    close(y[0], -120, 1e-9, 'y0');
    close(y[1], -40, 1e-9, 'y1');
    const zx = dragZoomAxes(area, { x: 250, y: 420 }, { x: 450, y: 100 })!;
    const [x2, y2] = dragZoomView(f, area, zx);
    assert.equal(zx.y, false);
    close(x2[0], 100e3, 1e-6, 'strip x0');
    assert.equal(y2, f.y.lim);
  });

  it('Alt zooms out: the view lands in the box, the inverse of zooming into it (linear and log)', () => {
    const rect = { x0: 250, x1: 450, y0: 110, y1: 310 };
    const zoomed: ViewFrame = { x: { ...f.x, lim: [100e3, 200e3] }, y: { ...f.y, lim: [-120, -40] } };
    const [x, y] = boxOutView(zoomed, area, rect);
    close(x[0], 0, 1e-6, 'out x0');
    close(x[1], 400e3, 1e-6, 'out x1');
    close(y[0], -160, 1e-9, 'out y0');
    close(y[1], 0, 1e-9, 'out y1');
    // A side spanning the area keeps its axis.
    const [, yKeep] = boxOutView(zoomed, area, { x0: 250, x1: 450, y0: area.y, y1: area.y + area.height });
    assert.equal(yKeep, zoomed.y.lim);
    // Log X: the old range sits under the box's pixels in decades.
    const lf: ViewFrame = { x: { lim: [100, 1e4], home: [10, 1e6], log: true, step: 1 }, y: f.y };
    const [lx] = boxOutView(lf, area, { x0: 250, x1: 450, y0: area.y, y1: area.y + area.height });
    close(pxToValue(lx, true, 250, area.x, area.width) / 100, 1, 1e-9, 'log at x0');
    close(pxToValue(lx, true, 450, area.x, area.width) / 1e4, 1, 1e-9, 'log at x1');
  });
});
