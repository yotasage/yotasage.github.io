// Step V4a of docs/inl-dnl/milestones-2.md: the views of plot/view.ts. Zoom and pan equal the plotter's own
// `zoomDomainAroundPx` and `panDomainByPixels` (imported here only, never by lib/inl) over random linear and log
// domains and pixels; box zoom gives the boxed domain and an Alt-box is its inverse; fit and Y over the X in view; the
// history's back/forward, cap and merge rule; a shared x axis written to its owner, on every golden chart.
import assert from 'node:assert/strict';
import test from 'node:test';
import { panDomainByPixels, zoomDomainAroundPx } from '../../../components/Plotter/canvasPointerHelpers';
import type { AxisDomain } from '../../plotter/layout';
import { DEFAULT_VIEW, linearPanel, panelXValue, panelYValue, type ChartPanel, type ChartView, type Domain } from './frame';
import { resultsList } from '../chart/results';
import { goldenCases } from './goldenCases';
import { goldenCasesB } from './goldenCasesB';
import { panelItems } from './legend';
import {
  backView, boxZoom, canBack, canForward, chartKey, fitAll, forwardView, HISTORY_MAX, MERGE_GAP_MS, ownerOf,
  panBy, panDomain, pushView, setDomain, shownViews, usable, viewOf, viewsFrom, zoomAt, zoomCentre, zoomDomain, type Views,
} from './view';
import { fitY, itemsYExtent, padExtent } from './fitView';
import { fitPanel, kindOfKey, pointsYExtent } from './viewMore';

/** mulberry32: the same random cases every run. */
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
const dom = (min: number, max: number, log: boolean): AxisDomain => ({ min, max, log, ticks: [], minorTicks: [] });
const close = (a: number, b: number, rel = 1e-12) => a === b || Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b));
const closeD = (a: readonly number[], b: readonly number[], rel = 1e-12) => close(a[0], b[0], rel) && close(a[1], b[1], rel);

function randomDomain(r: () => number, log: boolean): [number, number] {
  if (log) {
    const lo = 10 ** U(r, -12, 12);
    return [lo, lo * 10 ** U(r, 0.01, 8)];
  }
  const scale = 10 ** U(r, -6, 6);
  const lo = U(r, -1, 1) * scale;
  return [lo, lo + U(r, 1e-3, 3) * scale];
}

test('zoom and pan equal the plotter\'s zoomDomainAroundPx and panDomainByPixels over 4000 random linear and log cases', () => {
  const r = rng(20261208);
  let n = 0;
  for (let i = 0; i < 4000; i++) {
    const log = i % 2 === 1;
    const [lo, hi] = randomDomain(r, log);
    const start = U(r, 0, 300);
    const span = i % 97 === 0 ? U(r, 0, 1.5) : U(r, 2, 2000);
    const anchor = U(r, start - 60, start + span + 60);
    const factor = 10 ** U(r, -1, 1);
    const delta = U(r, -600, 600);
    const invert = r() < 0.5;
    const z = zoomDomain(lo, hi, log, factor, anchor, start, span, invert);
    const zp = zoomDomainAroundPx(dom(lo, hi, log), factor, anchor, start, span, invert);
    assert.ok(closeD(z, zp), `zoom ${i}: ${z} vs ${zp}`);
    const p = panDomain(lo, hi, log, delta, span, invert);
    const pp = panDomainByPixels(dom(lo, hi, log), delta, span, invert);
    assert.ok(closeD(p, pp), `pan ${i}: ${p} vs ${pp}`);
    n += 2;
  }
  assert.equal(n, 8000);
});

test('zoomAt and panBy on a panel use the plotter\'s maths on x (start, width) and y (top, height, inverted)', () => {
  const r = rng(7);
  for (let i = 0; i < 1000; i++) {
    const xLog = r() < 0.5;
    const yLog = r() < 0.5;
    const [x0, x1] = randomDomain(r, xLog);
    const [y0, y1] = randomDomain(r, yLog);
    const p: ChartPanel = { id: 'main', x: U(r, 0, 100), y: U(r, 0, 100), w: U(r, 50, 1500), h: U(r, 50, 900), x0, x1, y0, y1, xLog, yLog };
    const px = U(r, p.x, p.x + p.w);
    const py = U(r, p.y, p.y + p.h);
    const fx = 10 ** U(r, -0.5, 0.5);
    const fy = 10 ** U(r, -0.5, 0.5);
    const v = zoomAt(null, [p], 'main', { x: fx, y: fy }, px, py);
    assert.ok(closeD(v.panels.main.x!, zoomDomainAroundPx(dom(x0, x1, xLog), fx, px, p.x, p.w, false)));
    assert.ok(closeD(v.panels.main.y!, zoomDomainAroundPx(dom(y0, y1, yLog), fy, py, p.y, p.h, true)));
    // The value under the pointer stays under it.
    const q = { ...p, x0: v.panels.main.x![0], x1: v.panels.main.x![1], y0: v.panels.main.y![0], y1: v.panels.main.y![1] };
    assert.ok(close(panelXValue(q, px), panelXValue(p, px), 1e-9) && close(panelYValue(q, py), panelYValue(p, py), 1e-9));
    const dx = U(r, -300, 300);
    const dy = U(r, -300, 300);
    const w = panBy(null, [p], 'main', { x: dx, y: dy });
    assert.ok(closeD(w.panels.main.x!, panDomainByPixels(dom(x0, x1, xLog), dx, p.w, false)));
    assert.ok(closeD(w.panels.main.y!, panDomainByPixels(dom(y0, y1, yLog), dy, p.h, true)));
  }
  // Only the axes asked for change; an unusable result changes nothing.
  const p = linearPanel('main', 0, 0, 100, 100, 0, 10, -1, 1);
  assert.deepEqual(zoomAt(null, [p], 'main', { x: 0.5 }, 50, 50), { panels: { main: { x: [2.5, 7.5] } } });
  assert.deepEqual(zoomAt(null, [p], 'main', { y: 1 }, 50, 50), DEFAULT_VIEW);
  assert.deepEqual(zoomAt(null, [p], 'main', { x: 1e-300 }, 50, 50), DEFAULT_VIEW);
  assert.deepEqual(zoomCentre(null, [p], 'main', true, ['x']).panels.main.x, [5 - 5 / 1.25, 5 + 5 / 1.25]);
  assert.equal(usable([1, 1], false), false);
  assert.equal(usable([0, 1], true), false);
});

test('box zoom gives the boxed domain, an Alt-box zooms out by the inverse, a thin side leaves its axis', () => {
  const r = rng(99);
  for (let i = 0; i < 1000; i++) {
    const xLog = r() < 0.5;
    const yLog = r() < 0.5;
    const [x0, x1] = randomDomain(r, xLog);
    const [y0, y1] = randomDomain(r, yLog);
    const p: ChartPanel = { id: 'main', x: 40, y: 10, w: 600, h: 300, x0, x1, y0, y1, xLog, yLog };
    const bx = [U(r, 40, 640), U(r, 40, 640)];
    const by = [U(r, 10, 310), U(r, 10, 310)];
    if (Math.abs(bx[0] - bx[1]) < 8 || Math.abs(by[0] - by[1]) < 8) continue;
    const box = { x0: bx[0], x1: bx[1], y0: by[0], y1: by[1] };
    const v = boxZoom(null, [p], 'main', box);
    const ex: Domain = [panelXValue(p, Math.min(...bx)), panelXValue(p, Math.max(...bx))];
    const ey: Domain = [panelYValue(p, Math.max(...by)), panelYValue(p, Math.min(...by))];
    assert.ok(closeD(v.panels.main.x!, ex, 1e-9) && closeD(v.panels.main.y!, ey, 1e-9), `box ${i}`);
    // Alt-box: today's domain is squeezed into the box; zooming in on the same box gives it back.
    const out = boxZoom(null, [p], 'main', box, { out: true });
    const q: ChartPanel = { ...p, x0: out.panels.main.x![0], x1: out.panels.main.x![1], y0: out.panels.main.y![0], y1: out.panels.main.y![1] };
    const back = boxZoom(null, [q], 'main', box);
    assert.ok(closeD(back.panels.main.x!, [x0, x1], 1e-9) && closeD(back.panels.main.y!, [y0, y1], 1e-9), `alt box ${i}`);
  }
  const p = linearPanel('main', 0, 0, 100, 100, 0, 100, 0, 100);
  assert.deepEqual(boxZoom(null, [p], 'main', { x0: 10, x1: 50, y0: 40, y1: 44 }), { panels: { main: { x: [10, 50] } } }, 'a thin y side leaves y');
  assert.deepEqual(boxZoom(null, [p], 'main', { x0: -50, x1: 20, y0: 0, y1: 100 }, { axes: ['x'] }), { panels: { main: { x: [0, 20] } } }, 'clamped to the plot');
  assert.deepEqual(boxZoom(null, [p], 'main', { x0: 10, x1: 12, y0: 10, y1: 12 }), DEFAULT_VIEW);
});

test('a shared x axis is written to its owner; fit clears through it', () => {
  const main = linearPanel('main', 0, 0, 100, 100, 0, 10, 0, 1);
  const res = linearPanel('res', 0, 120, 100, 40, 0, 10, -1, 1, { xFrom: 'main' });
  const lane = linearPanel('log:A', 0, 0, 100, 30, 0, 10, 0, 1, { xFrom: 'time' });
  assert.equal(ownerOf([main, res], 'res', 'x'), 'main');
  assert.equal(ownerOf([main, res], 'res', 'y'), 'res');
  assert.equal(ownerOf([lane], 'log:A', 'x'), 'time', 'the overview\'s time panel exists only in the view');
  const v = zoomAt(null, [main, res], 'res', { x: 0.5, y: 0.5 }, 50, 140);
  assert.deepEqual(Object.keys(v.panels).sort(), ['main', 'res']);
  assert.deepEqual(v.panels.main, { x: [2.5, 7.5] });
  assert.deepEqual(v.panels.res.x, undefined);
  assert.deepEqual(fitPanel(v, [main, res], 'res'), DEFAULT_VIEW);
  assert.deepEqual(fitPanel(v, [main, res], 'res', ['y']), { panels: { main: { x: [2.5, 7.5] } } });
  assert.deepEqual(fitAll(), DEFAULT_VIEW);
  assert.equal(setDomain(v, [main, res], 'main', 'x', [2.5, 7.5]), v, 'the same domain returns the same object');
});

test('on every golden chart a zoom of each panel is drawn on that panel and every panel sharing its x', () => {
  let checked = 0;
  for (const c of [...goldenCases(), ...goldenCasesB()]) {
    const base = c.build();
    const panels = (base.panels ?? []) as ChartPanel[];
    for (const p of panels) {
      if (p.w < 20 || p.h < 20) continue;
      const v = zoomAt(null, panels, p.id, { x: 0.5 }, p.x + p.w * 0.3, p.y + p.h / 2);
      const owner = ownerOf(panels, p.id, 'x');
      const want = v.panels[owner]?.x;
      assert.ok(want, `${c.name} ${p.id}: x set on ${owner}`);
      const drawn = (c.build({ view: v }).panels ?? []) as ChartPanel[];
      for (const q of drawn.filter((d) => ownerOf(drawn, d.id, 'x') === owner)) {
        assert.ok(closeD([q.x0, q.x1], want, 1e-9), `${c.name} ${p.id}→${q.id}: drawn ${q.x0}, ${q.x1}, asked ${want}`);
        checked++;
      }
    }
  }
  assert.ok(checked >= 40, `${checked} panels checked`);
});

test('Y fit over the X in view: from the data points, and from a chart\'s own items', () => {
  const xs = [0, 1, 2, 3, 4, 5];
  const ys = [10, -3, 2, NaN, 7, 100];
  assert.deepEqual(pointsYExtent(xs, ys, 1, 4), [-3, 7]);
  assert.equal(pointsYExtent(xs, ys, 10, 20), null);
  assert.deepEqual(pointsYExtent(xs, ys, 0, 5, true), [2, 100]);
  assert.deepEqual(padExtent(0, 10, false), [-0.5, 10.5]);
  const lg = padExtent(1, 100, true)!;
  assert.ok(close(lg[0], 10 ** -0.1) && close(lg[1], 10 ** 2.1));
  assert.deepEqual(padExtent(3, 3, false), [2.85, 3.15]);
  const p = linearPanel('main', 0, 0, 100, 100, 1, 4, -100, 100);
  const v = fitY({ panels: { main: { x: [1, 4] } } }, [p], 'main', (a, b) => pointsYExtent(xs, ys, a, b));
  assert.deepEqual(v, { panels: { main: { x: [1, 4], y: [-3.5, 7.5] } } });
  assert.deepEqual(fitY(v, [p], 'main', () => null), { panels: { main: { x: [1, 4] } } });
  // On a chart: zoom x into the INL chart, fit y from its clip's items, and every data point in x is inside the plot.
  const inl = goldenCases().find((c) => c.kind === 'inl')!;
  const first = inl.build();
  const p0 = (first.panels as ChartPanel[])[0];
  const zx = zoomAt(null, first.panels as ChartPanel[], p0.id, { x: 0.3 }, p0.x + p0.w * 0.6, p0.y);
  const zoomed = inl.build({ view: zx });
  const pz = (zoomed.panels as ChartPanel[]).find((q) => q.id === p0.id)!;
  const fitted = fitY(zx, zoomed.panels as ChartPanel[], pz.id, () => itemsYExtent(panelItems(zoomed.list.items, pz), pz));
  assert.ok(fitted.panels[pz.id].y, 'y set');
  const last = inl.build({ view: fitted });
  const pf = (last.panels as ChartPanel[]).find((q) => q.id === p0.id)!;
  const e = itemsYExtent(panelItems(last.list.items, pf), pf)!;
  assert.ok(e[0] >= pf.y0 - 1e-9 && e[1] <= pf.y1 + 1e-9 && e[1] - e[0] > 0.8 * (pf.y1 - pf.y0), `extent ${e} in ${pf.y0}…${pf.y1}`);
});

const chart = (c: ReturnType<typeof goldenCases>[number], more: object = {}) => {
  const f = c.input!();
  return resultsList({ ...f.input, pick: null, hover: null, ...more } as unknown as Parameters<typeof resultsList>[0]);
};
test('BL827: Y fits to the values, not to a picked or hovered code\'s line, on every chart with codes', () => {
  let n = 0;
  for (const c of goldenCases().filter((q) => q.input && ['inl', 'dnl', 'transfer'].includes(q.kind))) {
    const first = chart(c);
    const p0 = (first.panels as ChartPanel[])[0];
    const zx = zoomAt(null, first.panels as ChartPanel[], p0.id, { x: 0.3 }, p0.x + p0.w * 0.6, p0.y);
    const at = Math.round((p0.x0 + 0.6 * (p0.x1 - p0.x0)));
    const y = (more: object) => {
      const f = chart(c, { view: zx, ...more });
      const p = (f.panels as ChartPanel[]).find((q) => q.id === p0.id)!;
      return fitY(zx, f.panels as ChartPanel[], p.id, () => itemsYExtent(panelItems(f.list.items, p), p)).panels[p.id].y;
    };
    assert.deepEqual(y({ pick: at }), y({}), `${c.name}: picked`);
    assert.deepEqual(y({ hover: at }), y({}), `${c.name}: hovered`);
    n++;
  }
  assert.ok(n >= 3);
  // Data that goes past both edges of the plot still counts.
  const p = linearPanel('main', 0, 0, 100, 100, 0, 10, 0, 10);
  const bar = { k: 'path', xy: Float64Array.of(50, -40, 50, 160), stroke: { color: '#000', width: 1 } } as const;
  assert.deepEqual(itemsYExtent([bar as never], p), [-6, 14]);
  assert.deepEqual(itemsYExtent([{ ...bar, xy: Float64Array.of(50, 0, 50, 100) } as never], p), null);
});

test('history: back and forward round trip, a new view after Back drops the forward ones, at most 50 per key', () => {
  const key = chartKey('inl', 'log:A');
  assert.equal(key, 'inl:log:A');
  assert.equal(kindOfKey(key), 'inl');
  const view = (i: number): ChartView => ({ panels: { main: { x: [i, i + 1] } } });
  let s: Views = {};
  for (let i = 1; i <= 5; i++) s = pushView(s, key, view(i));
  assert.deepEqual(viewOf(s, key), view(5));
  s = backView(backView(s, key), key);
  assert.deepEqual(viewOf(s, key), view(3));
  assert.ok(canForward(s, key));
  s = forwardView(s, key);
  assert.deepEqual(viewOf(s, key), view(4));
  s = backView(s, key);
  s = pushView(s, key, view(9));
  assert.equal(canForward(s, key), false, 'a new view drops the forward ones');
  assert.deepEqual(viewOf(backView(s, key), key), view(3));
  // Back to the start and forward to the end again.
  let t = s;
  while (canBack(t, key)) t = backView(t, key);
  assert.deepEqual(viewOf(t, key), DEFAULT_VIEW);
  while (canForward(t, key)) t = forwardView(t, key);
  assert.deepEqual(viewOf(t, key), view(9));
  // The cap.
  let c: Views = {};
  for (let i = 0; i < 200; i++) c = pushView(c, key, view(i));
  const h = c[key];
  assert.equal(h.back.length + 1 + h.fwd.length, HISTORY_MAX);
  let steps = 0;
  while (canBack(c, key)) (c = backView(c, key)), steps++;
  assert.equal(steps, HISTORY_MAX - 1);
  assert.deepEqual(viewOf(c, key), view(200 - HISTORY_MAX));
  assert.equal(c[key].back.length + 1 + c[key].fwd.length, HISTORY_MAX);
  // Another key has its own history; an equal view changes nothing.
  assert.deepEqual(viewOf(c, 'dnl:log:A'), DEFAULT_VIEW);
  assert.equal(pushView(c, key, viewOf(c, key)), c);
});

test('history: wheel steps of one gesture within the gap are one entry', () => {
  const key = 'inl:pair';
  const view = (i: number): ChartView => ({ panels: { main: { x: [0, 10 - i * 0.1] } } });
  let s: Views = pushView({}, key, view(0));
  for (let i = 1; i <= 10; i++) s = pushView(s, key, view(i), { tag: 'wheel:x', at: 1000 + i * 100 });
  assert.equal(s[key].back.length, 2, 'the default, view 0; the ten steps are one entry');
  s = pushView(s, key, view(20), { tag: 'wheel:x', at: 2000 + MERGE_GAP_MS + 1 });
  assert.equal(s[key].back.length, 3, 'after a pause a new entry');
  s = pushView(s, key, view(21), { tag: 'wheel:y', at: 2000 + MERGE_GAP_MS + 2 });
  assert.equal(s[key].back.length, 4, 'another tag is a new entry');
  s = pushView(s, key, view(22));
  s = pushView(s, key, view(23));
  assert.equal(s[key].back.length, 6, 'untagged changes are each an entry');
  assert.deepEqual(viewOf(backView(s, key), key), view(22));
  // Saved views and histories from them.
  const shown = shownViews(s);
  assert.deepEqual(shown, { [key]: view(23) });
  const again = viewsFrom(shown);
  assert.deepEqual(viewOf(again, key), view(23));
  assert.equal(canBack(again, key), false);
});
