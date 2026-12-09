// U2b-1: the view model (view.ts) and the scene's view (scene.ts `sceneWithView`, `sceneFrame`): the wheel rule (R8),
// zoom about the pointer on linear and log X, pan, drag, box, pinch, clamping, Fit, the zoom history and the rule that
// keeps a stored view for a new analysis.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createDefaultSetup, runAnalysis } from '../metrics/analyze';
import { wheelRule } from '../../plotter/wheel';
import type { AnalysisResult } from '../types';
import { englishWords, type FftView } from './figure';
import { sceneFrame, sceneWithView } from './scene';
import {
  FIT,
  TONE_BINS,
  bandLimits,
  boxView,
  canStepBack,
  canStepForward,
  clampAxis,
  createViewHistory,
  dragView,
  fftWheelRule,
  keepAxis,
  keepLimits,
  limitsOf,
  pushView,
  pxToValue,
  stepView,
  toneLimits,
  touchLockAt,
  touchLockNow,
  touchView,
  valueToPx,
  wheelView,
  type Touch2,
  type ViewFrame,
} from './view';

const AREA = { x: 60, y: 20, width: 800, height: 400 };
const lin = (lim: [number, number], home: [number, number] = [0, 500e3], step = 1): ViewFrame['x'] => ({ lim, home, log: false, step });
const frame = (x: ViewFrame['x'], y: ViewFrame['y'] = { lim: [-160, 0], home: [-160, 0], log: false, step: 0 }): ViewFrame => ({ x, y });
const mods = { ctrlKey: false, shiftKey: false, altKey: false };
const close = (a: number, b: number, tol: number, what = '') => assert.ok(Math.abs(a - b) <= tol, `${what} ${a} vs ${b} (±${tol})`);

describe('the wheel rule (R8)', () => {
  it('a plain wheel only hints; Ctrl zooms X, Ctrl+Shift zooms Y, Shift pans X, Alt pans Y (as the plotter, D41)', () => {
    assert.equal(fftWheelRule(mods), 'hint');
    assert.equal(fftWheelRule({ ...mods, ctrlKey: true }), 'zoomX');
    assert.equal(fftWheelRule({ ...mods, metaKey: true }), 'zoomX');
    assert.equal(fftWheelRule({ ...mods, shiftKey: true }), 'panX');
    assert.equal(fftWheelRule({ ...mods, altKey: true }), 'panY');
    assert.equal(fftWheelRule({ ...mods, ctrlKey: true, shiftKey: true }), 'zoomY');
    assert.equal(fftWheelRule({ ...mods, altKey: true, shiftKey: true }), 'panX');
  });
  it('equals the plotter wheelRule over its plot for every modifier', () => {
    const want = { hint: 'hint', 'zoom:x': 'zoomX', 'zoom:yLeft': 'zoomY', 'pan:x': 'panX', 'pan:yLeft': 'panY' } as Record<string, string>;
    for (let k = 0; k < 16; k++) {
      const m = { ctrlKey: !!(k & 1), metaKey: !!(k & 2), shiftKey: !!(k & 4), altKey: !!(k & 8) };
      const p = wheelRule(m, 'plot');
      assert.equal(fftWheelRule(m), want[p.kind === 'hint' ? 'hint' : `${p.kind}:${p.axis}`], JSON.stringify(m));
    }
  });
  it('a plain wheel changes nothing', () => {
    assert.equal(wheelView(frame(lin([0, 500e3])), AREA, { deltaX: 0, deltaY: 100, ...mods }, 400, 200), null);
  });
});

describe('zoom, pan and box', () => {
  it('Ctrl+wheel zooms X in about the pointer (linear): the value under it stays', () => {
    const f = frame(lin([0, 500e3]));
    const px = AREA.x + 0.3 * AREA.width;
    const before = pxToValue(f.x.lim, false, px, AREA.x, AREA.width);
    const r = wheelView(f, AREA, { deltaX: 0, deltaY: -100, ...mods, ctrlKey: true }, px, 200)!;
    assert.ok(r[0][1] - r[0][0] < 500e3 * 0.9);
    close(pxToValue(r[0], false, px, AREA.x, AREA.width), before, 1e-6, 'anchor');
    assert.deepEqual(r[1], f.y.lim);
  });
  it('Ctrl+wheel zooms log X in decades about the pointer', () => {
    const f = frame({ lim: [10, 1e6], home: [10, 1e6], log: true, step: 1 });
    const px = AREA.x + 0.5 * AREA.width;
    const before = pxToValue(f.x.lim, true, px, AREA.x, AREA.width);
    close(before, 1e3 * Math.sqrt(10), 1e-6, 'mid decade');
    const r = wheelView(f, AREA, { deltaX: 0, deltaY: -200, ...mods, ctrlKey: true }, px, 200)!;
    close(pxToValue(r[0], true, px, AREA.x, AREA.width) / before, 1, 1e-9, 'anchor ratio');
    close(Math.log10(r[0][1] / r[0][0]), 5 * Math.exp(-200 * 0.0016), 1e-9, 'decades');
  });
  it('Shift+wheel pans X by 12 % per 100 px; Ctrl+Shift+wheel zooms Y about the pointer; Alt+wheel pans Y', () => {
    const f = frame(lin([100e3, 200e3]));
    const r = wheelView(f, AREA, { deltaX: 0, deltaY: 100, ...mods, shiftKey: true }, 400, 200)!;
    close(r[0][0], 112e3, 1e-6);
    close(r[0][1], 212e3, 1e-6);
    const py = AREA.y + 0.25 * AREA.height;
    const y0 = pxToValue(f.y.lim, false, py, AREA.y, AREA.height, true);
    const z = wheelView(f, AREA, { deltaX: 0, deltaY: -100, ...mods, ctrlKey: true, shiftKey: true }, 400, py)!;
    assert.deepEqual(z[0], f.x.lim);
    assert.ok(z[1][1] - z[1][0] < 160);
    close(pxToValue(z[1], false, py, AREA.y, AREA.height, true), y0, 1e-9, 'Y anchor');
    const v = wheelView(f, AREA, { deltaX: 0, deltaY: 100, ...mods, altKey: true }, 400, py)!;
    assert.deepEqual(v[0], f.x.lim);
    close(v[1][1] - v[1][0], 160, 1e-9, 'Y span kept');
    close(v[1][0], -160 - 0.12 * 160, 1e-9, 'Y panned down 12 %');
  });
  it('a drag moves the data with the pointer', () => {
    const f = frame(lin([100e3, 200e3]));
    const [x, y] = dragView(f, AREA, 80, -40);
    close(x[0], 90e3, 1e-6);
    close(y[0], -160 - 16, 1e-9);
  });
  it('a box gives its own limits; a flat box zooms X only; a click nothing', () => {
    const f = frame(lin([0, 400e3]));
    const r = boxView(f, AREA, AREA.x + 200, AREA.y + 100, AREA.x + 400, AREA.y + 300)!;
    close(r[0][0], 100e3, 1e-6);
    close(r[0][1], 200e3, 1e-6);
    close(r[1][0], -120, 1e-9);
    close(r[1][1], -40, 1e-9);
    const flat = boxView(f, AREA, AREA.x + 200, AREA.y + 100, AREA.x + 400, AREA.y + 102)!;
    assert.deepEqual(flat[1], f.y.lim);
    assert.equal(boxView(f, AREA, 300, 200, 302, 201), null);
  });
  it('two fingers: a pinch within 20° of an axis zooms that axis only, outside the cones both (U5b-1)', () => {
    const f = frame(lin([0, 400e3]));
    const run = (s: Touch2, n: Touch2) => {
      let lock = touchLockAt(s);
      lock = touchLockNow(lock, s, n);
      return { lock, v: touchView(f, AREA, s, n, lock) };
    };
    // Fingers 15° off horizontal, moving apart about their centre: X zooms 2× about it, Y keeps its limits exactly.
    const t = Math.tan((15 * Math.PI) / 180);
    const sx: Touch2 = [{ x: AREA.x + 300, y: 200 - 100 * t }, { x: AREA.x + 500, y: 200 + 100 * t }];
    const nx: Touch2 = [{ x: AREA.x + 200, y: 200 - 200 * t }, { x: AREA.x + 600, y: 200 + 200 * t }];
    const a = run(sx, nx);
    assert.equal(a.lock.pinch, 'x');
    assert.equal(a.lock.pan, undefined);
    close(a.v[0][1] - a.v[0][0], 200e3, 1e-6, 'span');
    close(pxToValue(a.v[0], false, AREA.x + 400, AREA.x, AREA.width), 200e3, 1e-6, 'centre');
    assert.equal(a.v[1], f.y.lim);
    // 15° off vertical: Y only.
    const sy: Touch2 = [{ x: 400 - 50 * t, y: 120 }, { x: 400 + 50 * t, y: 220 }];
    const ny: Touch2 = [{ x: 400 - 100 * t, y: 70 }, { x: 400 + 100 * t, y: 270 }];
    const b = run(sy, ny);
    assert.equal(b.lock.pinch, 'y');
    assert.equal(b.v[0], f.x.lim);
    close(b.v[1][1] - b.v[1][0], 80, 1e-9, 'Y span');
    // 45°: both axes zoom by the distance's ratio.
    const sd: Touch2 = [{ x: AREA.x + 350, y: 170 }, { x: AREA.x + 450, y: 270 }];
    const nd: Touch2 = [{ x: AREA.x + 300, y: 120 }, { x: AREA.x + 500, y: 320 }];
    const c = run(sd, nd);
    assert.equal(c.lock.pinch, null);
    close(c.v[0][1] - c.v[0][0], 200e3, 1e-6, 'X span');
    close(c.v[1][1] - c.v[1][0], 80, 1e-9, 'Y span');
  });
  it('two fingers: a pan within 20° of an axis pans that axis only, outside the cones both, none inside the slop', () => {
    const f = frame(lin([0, 400e3]));
    const s: Touch2 = [{ x: AREA.x + 300, y: 200 }, { x: AREA.x + 340, y: 260 }];
    const move = (dx: number, dy: number): Touch2 => [{ x: s[0].x + dx, y: s[0].y + dy }, { x: s[1].x + dx, y: s[1].y + dy }];
    const at = (dx: number, dy: number) => {
      const n = move(dx, dy);
      const lock = touchLockNow(touchLockAt(s), s, n);
      return { lock, v: touchView(f, AREA, s, n, lock) };
    };
    const t = Math.tan((15 * Math.PI) / 180);
    const h = at(-100, 100 * t);
    assert.equal(h.lock.pan, 'x');
    close(h.v[0][0], 50e3, 1e-6, 'X pans by 100 px');
    assert.equal(h.v[1], f.y.lim);
    const v = at(100 * t, -100);
    assert.equal(v.lock.pan, 'y');
    assert.equal(v.v[0], f.x.lim);
    close(v.v[1][0], -160 - 40, 1e-9, 'Y pans by 100 px');
    const d = at(-100, -100);
    assert.equal(d.lock.pan, null);
    close(d.v[0][0], 50e3, 1e-6);
    close(d.v[1][0], -200, 1e-9);
    // Inside the slop nothing moves; the decided lock is kept for the rest of the gesture.
    const still = at(6, 6);
    assert.equal(still.lock.pan, undefined);
    assert.equal(still.v[0], f.x.lim);
    assert.equal(still.v[1], f.y.lim);
    const kept = touchLockNow({ pinch: null, pan: 'x' }, s, move(0, -200));
    assert.equal(kept.pan, 'x');
    // Fingers closer than the plotter's 24 px: a pan only.
    const near: Touch2 = [{ x: 400, y: 200 }, { x: 410, y: 200 }];
    const far: Touch2 = [{ x: 300, y: 200 }, { x: 500, y: 200 }];
    const z = touchView(f, AREA, near, far, touchLockNow(touchLockAt(near), near, far));
    close(z[0][1] - z[0][0], 400e3, 1e-6);
  });
  it('two fingers on a log X axis zoom in decades about the centre', () => {
    const f = frame({ lim: [10, 1e5], home: [1, 1e6], log: true, step: 1 });
    const s: Touch2 = [{ x: AREA.x + 300, y: 200 }, { x: AREA.x + 500, y: 200 }];
    const n: Touch2 = [{ x: AREA.x + 200, y: 200 }, { x: AREA.x + 600, y: 200 }];
    const [x, y] = touchView(f, AREA, s, n, touchLockAt(s));
    close(Math.log10(x[1] / x[0]), 2, 1e-9, 'decades');
    close(Math.log10(x[0]), 2, 1e-9);
    assert.equal(y, f.y.lim);
  });
  it('valueToPx inverts pxToValue', () => {
    for (const log of [false, true]) {
      const lim: [number, number] = log ? [10, 1e5] : [-3, 7];
      const v = pxToValue(lim, log, 333, 20, 700, true);
      close(valueToPx(lim, log, v, 20, 700, true), 333, 1e-9);
    }
  });
});

describe('clamping and Fit', () => {
  it('never narrower than two steps, never wider than 100 × home, a tenth over the data', () => {
    const a = { home: [0, 500e3] as [number, number], log: false, step: 10 };
    const n = clampAxis([1000, 1001], a);
    close(n[1] - n[0], 20, 1e-9);
    close((n[0] + n[1]) / 2, 1000.5, 1e-9);
    const w = clampAxis([-1e9, 1e9], a);
    close(w[1] - w[0], 100 * 500e3, 1e-3);
    const off = clampAxis([600e3, 700e3], a);
    close(off[0], 490e3, 1e-6, 'moved back so 10 % is over the data');
    const lg = clampAxis([-5, 100], { home: [1, 1e5], log: true, step: 1 });
    assert.ok(lg[0] > 0);
  });
  it('limitsOf stores an axis at its home as null; Fit is null', () => {
    const f = frame(lin([0, 500e3]));
    assert.equal(limitsOf([0, 500e3], [-160, 0], f), null);
    assert.deepEqual(limitsOf([1, 2e3], [-160, 0], f), { x: [1, 2e3], y: null });
    assert.equal(FIT, null);
  });
});

describe('the zoom history', () => {
  it('push, back, forward; the same view adds nothing; forward entries drop on a new push; the limit', () => {
    let h = createViewHistory(null);
    assert.ok(!canStepBack(h) && !canStepForward(h));
    const a = { x: [1, 2] as [number, number], y: null };
    const b = { x: [1, 1.5] as [number, number], y: [-50, 0] as [number, number] };
    h = pushView(h, a);
    assert.equal(pushView(h, { x: [1, 2], y: null }), h);
    h = pushView(h, b);
    const back = stepView(h, -1)!;
    assert.deepEqual(back.view, a);
    const back2 = stepView(back.history, -1)!;
    assert.equal(back2.view, null);
    assert.equal(stepView(back2.history, -1), null);
    assert.ok(canStepForward(back2.history));
    assert.deepEqual(stepView(back2.history, 1)!.view, a);
    const fresh = pushView(back2.history, b);
    assert.equal(fresh.entries.length, 2);
    assert.ok(!canStepForward(fresh));
    let big = createViewHistory(null);
    for (let i = 1; i <= 40; i++) big = pushView(big, { x: [0, i], y: null }, 30);
    assert.equal(big.entries.length, 30);
    assert.equal(big.index, 29);
  });
});

describe('keeping a stored view for a new analysis', () => {
  const ax = { home: [0, 500e3] as [number, number], log: false, step: 15.26 };
  it('kept when it overlaps the data and is at least two bins wide', () => {
    assert.ok(keepAxis([10e3, 20e3], ax));
    assert.ok(keepAxis(null, ax));
    assert.ok(!keepAxis([10e3, 10e3 + 20], ax), 'under two bins');
    assert.ok(!keepAxis([600e3, 700e3], ax), 'off the data');
    assert.ok(!keepAxis([-5, 100], { ...ax, log: true, home: [1, 500e3] }), 'not positive on log X');
    assert.ok(!keepAxis([0, 1e9], ax), 'over 100 × home');
  });
  it('each axis decides alone; the stored object comes back when both keep', () => {
    const lim = { x: [10e3, 20e3] as [number, number], y: [10, 20] as [number, number] };
    const f = { x: ax, y: { home: [-160, 0] as [number, number], log: false, step: 0 } };
    assert.deepEqual(keepLimits(lim, f), { x: [10e3, 20e3], y: null });
    const ok = { x: [10e3, 20e3] as [number, number], y: [-100, -10] as [number, number] };
    assert.equal(keepLimits(ok, f), ok);
    assert.equal(keepLimits({ x: [600e3, 700e3], y: null }, f), null);
  });

  const FS = 1e6;
  const tone = (n: number): AnalysisResult => {
    const x = new Float64Array(n);
    for (let i = 0; i < n; i++) x[i] = 0.9 * Math.sin((2 * Math.PI * 101 * i) / n + 0.3);
    return runAnalysis({ datasetName: 'tone', signalLabel: 'tone', unit: 'V', time: null, samples: x, cmMonitor: null, setup: createDefaultSetup({ fs: FS, n, fullScale: 2 }) });
  };
  const view: FftView = { tab: 'spectrum', yUnit: 'dBFS', scale: 'tone', xScale: 'linear', xLim: null, yLim: null, markers: true, idealFloor: true, noiseFloor: true, windowView: 'shape', windowCompare: null, windowed: false, windowAtF0: false };
  it('the scene shows the stored limits, its frame reads them, and a new N that makes them too narrow fits X', () => {
    const lim = { x: [20e3, 30e3] as [number, number], y: null };
    const s = sceneWithView(tone(4096), view, lim, englishWords, 900, 500, 'mpl-grid', null);
    assert.equal(s.limits, lim);
    assert.deepEqual(s.figure.xLim, [20e3, 30e3]);
    const f = sceneFrame(s);
    assert.deepEqual(f.x.lim, [20e3, 30e3]);
    close(f.x.step, FS / 4096, 1e-9, 'bin');
    assert.deepEqual(f.x.home, [0, FS / 2]);
    const narrow = { x: [25e3, 25e3 + 500] as [number, number], y: null };
    const kept = sceneWithView(tone(4096), view, narrow, englishWords, 900, 500, 'mpl-grid', null);
    assert.equal(kept.limits, narrow, '500 Hz is two bins of 244 Hz');
    const fitted = sceneWithView(tone(1024), view, narrow, englishWords, 900, 500, 'mpl-grid', null);
    assert.equal(fitted.limits, null, 'N = 1024: a bin is 977 Hz, the view is under two');
    assert.deepEqual(fitted.figure.xLim, [0, FS / 2]);
  });
});

describe('zoom to tone and to band (U2b-2, R5)', () => {
  it('T shows f0 ± 32 bins with Y at home, clamped to two bins and positive on log X', () => {
    const f = frame(lin([0, 500e3], [0, 500e3], 0.5));
    const v = toneLimits(f, 12_345, 0.5);
    assert.deepEqual(v, { x: [12_345 - TONE_BINS * 0.5, 12_345 + TONE_BINS * 0.5], y: null });
    // A tone at DC on a log axis: the low end stays positive.
    const lg = frame({ lim: [1, 500e3], home: [1, 500e3], log: true, step: 1 });
    const v2 = toneLimits(lg, 4, 1);
    assert.ok(v2?.x && v2.x[0] > 0 && v2.x[1] === 4 + TONE_BINS, `log ${v2?.x}`);
    assert.equal(toneLimits(f, 100, 0), null);
    assert.equal(toneLimits(f, Number.NaN, 1), null);
  });

  it('band shows the analysis band with Y at home; no band is Fit', () => {
    const f = frame(lin([10e3, 20e3]), { lim: [-50, 0], home: [-160, 0], log: false, step: 0 });
    assert.deepEqual(bandLimits(f, [1e3, 200e3]), { x: [1e3, 200e3], y: null });
    assert.equal(bandLimits(f, null), FIT);
    assert.equal(bandLimits(f, [0, 500e3]), FIT, 'a band over the whole span is the home');
  });
});
