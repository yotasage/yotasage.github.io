// U4a: the axis tick rules (ticks.ts), pixel-aligned lines (render/ctx.ts snapLine), the moved last frame in X and Y
// (render/present.ts movedFrames) and the pyramid's lazy levels (F52).
import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPyramid, PYRAMID_PIECE, PyramidBuilder, rangeMinMax } from './data/pyramid';
import { computePlotLayout, mapValueToPx, type AxisDomain } from './layout';
import { deviceWidth, snapLine } from './render/ctx';
import { movedFrames, type FrameAxes, type ViewLimits } from './render/present';
import {
  canCarryPrefix,
  decimalsFor,
  labelsFit,
  linearTicks,
  logTicks,
  monoWidth,
  prefixedAxisLabel,
  timeTicks,
  type TickOptions,
  type TickSet,
} from './ticks';
import { axisTimes } from './data/timeAxis';
import { PLOTTER_PRESETS } from './presets';
import type { ResolvedTrace } from './types';

function presetTraces(i: number) {
  const built = PLOTTER_PRESETS[i].build();
  const traces: ResolvedTrace[] = [];
  for (const cfg of built.traces) {
    const ds = built.datasets.find((d) => d.id === cfg.datasetId);
    const ch = ds?.channels.find((c) => c.id === cfg.channelId);
    if (ds && ch) traces.push({ config: cfg, x: axisTimes(ds.time), y: ch.values as Float64Array, kind: ch.kind, digital: ch.digital, runLabel: ds.runLabel });
  }
  return { traces, figure: built.figure };
}

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const labels = (t: TickSet) => t.ticks.map((k) => k.label);
const linPos = (lo: number, hi: number, len: number) => (v: number) => ((v - lo) / (hi - lo)) * len;

/** Labels of `t` keep apart on an axis `len` long (fixed-width metric) and none is drawn twice. */
function assertNoOverlap(t: TickSet, pos: (v: number) => number, o: TickOptions, what: string): void {
  const px = t.ticks.map((k) => pos(k.value));
  assert.ok(labelsFit(px, labels(t), o), `${what}: labels overlap ${labels(t).join(' ')}`);
  for (let i = 1; i < px.length; i++) assert.ok(px[i] > px[i - 1], `${what}: ticks in order`);
}

test('linear ticks: SI prefix for the axis label, the fewest exact decimals', () => {
  const o: TickOptions = { lengthPx: 800, fontPx: 11, prefixInLabel: true };
  const us = linearTicks(0, 10e-6, o);
  assert.equal(us.exp, -6);
  assert.deepEqual(labels(us), ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
  assert.equal(prefixedAxisLabel('Time [s]', us.exp), 'Time [µs]');
  assert.equal(prefixedAxisLabel('V(out) (V)', -3), 'V(out) (mV)');
  assert.equal(prefixedAxisLabel('Time [s]', -6, 'si-ascii'), 'Time [us]');
  // Steps of 0.5 need one decimal on every label; 0.25 two; 2.5 one.
  assert.deepEqual(labels(linearTicks(0, 2, { ...o, lengthPx: 400 })), ['0.0', '0.5', '1.0', '1.5', '2.0']);
  assert.deepEqual(labels(linearTicks(0, 1, { ...o, lengthPx: 330 })), ['0.00', '0.25', '0.50', '0.75', '1.00']);
  assert.deepEqual(labels(linearTicks(0, 10, { ...o, lengthPx: 330 })), ['0.0', '2.5', '5.0', '7.5', '10.0']);
  assert.deepEqual(labels(linearTicks(-3.3, 3.3, { ...o, lengthPx: 300, vertical: true })), ['-3', '-2', '-1', '0', '1', '2', '3']);
  // mV range: prefix m; a kV range: k.
  const mv = linearTicks(-0.05, 0.05, { ...o, lengthPx: 400 });
  assert.equal(mv.exp, -3);
  assert.deepEqual(labels(mv), ['-40', '-20', '0', '20', '40']);
  assert.equal(linearTicks(0, 1500, o).exp, 3);
  // Shortest: one decimal fewer would merge or misstate a tick.
  for (const [lo, hi] of [[0, 1], [0, 2], [0, 10], [0.1, 0.13], [1e-9, 3e-9], [-7, 7]]) {
    const t = linearTicks(lo, hi, { ...o, lengthPx: 500 });
    const d = (t.ticks[1].label.split('.')[1] ?? '').length;
    const step = (t.ticks[1].value - t.ticks[0].value) * 10 ** -t.exp;
    assert.equal(d, decimalsFor(step), `${lo}..${hi}`);
    if (d > 0) {
      const fewer = t.ticks.map((k) => (k.value * 10 ** -t.exp).toFixed(d - 1));
      const exact = fewer.every((s, i) => Math.abs(Number(s) - t.ticks[i].value * 10 ** -t.exp) < step * 1e-6);
      assert.ok(!exact, `${lo}..${hi}: ${d - 1} decimals would do`);
    }
    assert.equal(new Set(labels(t)).size, t.ticks.length, `${lo}..${hi}: distinct`);
  }
});

test('linear ticks: the prefix stays on the labels when the axis label cannot carry it', () => {
  assert.ok(canCarryPrefix('Time [s]'));
  assert.ok(canCarryPrefix('Current (A)'));
  assert.ok(!canCarryPrefix('Magnitude [dB]'));
  assert.ok(!canCarryPrefix('Voltage [mV]'));
  assert.ok(!canCarryPrefix('Amplitude'));
  assert.equal(prefixedAxisLabel('Magnitude [dB]', 3), 'Magnitude [dB]');
  const t = linearTicks(0, 4e-6, { lengthPx: 600, fontPx: 11, prefixInLabel: false });
  assert.equal(t.exp, 0);
  assert.ok(labels(t).every((l) => l.endsWith('µ')), labels(t).join(' '));
  assert.equal(labels(linearTicks(0, 4e-6, { lengthPx: 600, fmt: 'si-ascii' }))[1].slice(-1), 'u');
  assert.deepEqual(labels(linearTicks(0, 2, { lengthPx: 400, fmt: 'plain' })), ['0.0', '0.5', '1.0', '1.5', '2.0']);
});

test('linear ticks never overlap at axis lengths 200–2000 px, X and Y', () => {
  const r = rng(11);
  for (let k = 0; k < 3000; k++) {
    const scale = 10 ** Math.floor(r() * 30 - 16);
    const lo = (r() - 0.5) * 20 * scale * (r() < 0.2 ? 1000 : 1);
    const hi = lo + (0.001 + r() * 10) * scale;
    const o: TickOptions = {
      lengthPx: 200 + r() * 1800,
      vertical: k % 2 === 1,
      fontPx: 9 + r() * 7,
      prefixInLabel: r() < 0.7,
      fmt: (['si', 'si', 'plain', 'sci', 'si-ascii'] as const)[k % 5],
    };
    const t = linearTicks(lo, hi, o);
    assert.ok(t.ticks.length >= 1, `case ${k}: some tick`);
    assertNoOverlap(t, linPos(lo, hi, o.lengthPx), o, `case ${k} ${lo}..${hi} ${o.lengthPx | 0}px`);
    if (!o.vertical && o.lengthPx >= 400 && Math.abs(lo) < 1e3 * (hi - lo)) assert.ok(t.ticks.length >= 2, `case ${k}: two ticks or more`);
    for (const v of t.minorTicks) assert.ok(v >= lo - (hi - lo) * 1e-9 && v <= hi + (hi - lo) * 1e-9, `case ${k}: minor inside`);
    const majors = new Set(t.ticks.map((x) => x.value));
    assert.ok(t.minorTicks.every((v) => !majors.has(v)), `case ${k}: minors between majors`);
  }
});

test('log ticks: decades, labelled minors when they fit, no overlap, short ranges', () => {
  const wide = logTicks(10, 1e6, { lengthPx: 800, fontPx: 11 });
  assert.deepEqual(wide.ticks.filter((t) => !t.minor).map((t) => t.label), ['10', '100', '1k', '10k', '100k', '1M']);
  assert.ok(wide.minorTicks.includes(20) && wide.minorTicks.includes(900000));
  const one = logTicks(1, 10, { lengthPx: 900, fontPx: 11 });
  assert.ok(one.ticks.some((t) => t.minor && t.label === '2') && one.ticks.some((t) => t.minor && t.label === '5'), labels(one).join(' '));
  const many = logTicks(1e-12, 1e12, { lengthPx: 300, fontPx: 11 });
  assert.ok(many.ticks.length >= 2 && many.ticks.length <= 7, labels(many).join(' '));
  const narrow = logTicks(2, 8, { lengthPx: 500, fontPx: 11 });
  assert.ok(narrow.ticks.length >= 2, labels(narrow).join(' '));
  const r = rng(5);
  for (let k = 0; k < 1500; k++) {
    const lo = 10 ** (r() * 24 - 15);
    const hi = lo * 10 ** (0.05 + r() * 10);
    const o: TickOptions = { lengthPx: 200 + r() * 1800, vertical: k % 2 === 1, fontPx: 9 + r() * 7 };
    const t = logTicks(lo, hi, o);
    const pos = (v: number) => ((Math.log10(v) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo))) * o.lengthPx;
    assertNoOverlap(t, pos, o, `log case ${k} ${lo}..${hi}`);
    assert.ok(t.ticks.length >= 1, `log case ${k}: some tick`);
  }
});

test('timestamps: date on the first tick and at a day change', () => {
  // 2026-12-06 23:58:00 UTC as the origin, 4 minutes long.
  const origin = Date.UTC(2026, 11, 6, 23, 58, 0) / 1000;
  const t = timeTicks(0, 240, origin, { lengthPx: 900, fontPx: 11, utc: true });
  const ls = labels(t);
  assert.equal(ls[0], '2026-12-06 23:58:00', ls.join(' | '));
  const mid = ls.findIndex((l) => l.startsWith('2026-12-07'));
  assert.ok(mid > 0 && ls[mid] === '2026-12-07 00:00:00', ls.join(' | '));
  assert.ok(ls.slice(1).filter((l, i) => i + 1 !== mid).every((l) => /^\d\d:\d\d(:\d\d)?$/.test(l)), ls.join(' | '));
  for (const k of t.ticks) assert.equal(Math.round((origin + k.value) * 1000) % 1000, 0, 'on whole seconds');
  assertNoOverlap(t, linPos(0, 240, 900), { lengthPx: 900, fontPx: 11 }, 'day change');
  // Seconds with fractions, then days.
  const sub = timeTicks(0.25, 0.75, Date.UTC(2026, 0, 1, 12, 0, 0) / 1000 + 0.1, { lengthPx: 1200, fontPx: 11, utc: true });
  assert.ok(labels(sub).every((l) => /\d\d:\d\d:\d\d\.\d+$/.test(l)), labels(sub).join(' | '));
  const days = timeTicks(0, 20 * 86400, Date.UTC(2026, 0, 1) / 1000, { lengthPx: 900, fontPx: 11, utc: true });
  assert.ok(labels(days).every((l) => /^\d{4}-\d\d-\d\d$/.test(l)), labels(days).join(' | '));
  // Through the layout entry point (`timeOrigin` routes to timeTicks), never overlapping.
  const r = rng(3);
  for (let k = 0; k < 600; k++) {
    const span = 10 ** (r() * 9 - 3);
    const o: TickOptions = { lengthPx: 200 + r() * 1800, fontPx: 11, timeOrigin: 1.7e9 + r() * 1e8, utc: true, vertical: k % 3 === 0 };
    const tt = linearTicks(0, span, o);
    assertNoOverlap(tt, linPos(0, span, o.lengthPx), o, `time case ${k} span ${span}`);
  }
});

test('the layout puts the SI prefix in the axis labels and keeps the plain one for code exports', () => {
  const { traces, figure } = presetTraces(0);
  const lay = computePlotLayout(traces, { ...figure, xLim: [0, 10e-6], xLabel: 'Time [s]' }, 900, 500);
  assert.equal(lay.xDomain.exp, -6);
  assert.equal(lay.xLabel, 'Time [µs]');
  assert.equal(lay.xLabelRaw, 'Time [s]');
  const w = lay.subplots[0].width;
  assertNoOverlap({ ticks: lay.xDomain.ticks, minorTicks: [], exp: 0 }, linPos(lay.xDomain.min, lay.xDomain.max, w), { lengthPx: w, fontPx: 11 }, 'layout X');
});

test('snapLine puts 1 px lines on whole device pixels at DPR 1 and 2', () => {
  for (const dpr of [1, 1.5, 2, 3]) {
    for (const css of [0.6, 0.85, 1, 1.1, 2]) {
      const w = deviceWidth(css, dpr) * dpr;
      assert.ok(Math.abs(w - Math.round(w)) < 1e-9 && w >= 1, `width ${css} at ${dpr}`);
      for (let v = 0; v < 50; v += 0.37) {
        const p = snapLine(v, dpr, deviceWidth(css, dpr)) * dpr;
        const left = p - w / 2;
        assert.ok(Math.abs(left - Math.round(left)) < 1e-9, `edge on a device pixel: v ${v}, css ${css}, dpr ${dpr}`);
        assert.ok(Math.abs(p / dpr - v) <= 0.5 / dpr + 0.5 + 1e-9, 'near the value');
      }
    }
  }
  assert.equal(snapLine(10.2, 1, 1), 10.5);
  assert.equal(snapLine(10.2, 2, 1), 10);
  assert.equal(snapLine(10.2, 2, 0.5), 10.25);
});

test('movedFrames moves X and Y, linear and log, as the axes map (reference mapping)', () => {
  const dom = (min: number, max: number, log = false): AxisDomain => ({ min, max, log, ticks: [], minorTicks: [] });
  const view = (v: Partial<ViewLimits>): ViewLimits => ({ xLim: null, yLeftLim: null, yRightLim: null, ...v });
  const r = rng(9);
  for (let k = 0; k < 2000; k++) {
    const logX = k % 3 === 0;
    const logY = k % 4 === 0;
    const range = (log: boolean): [number, number] => {
      if (log) {
        const lo = 10 ** (r() * 10 - 6);
        return [lo, lo * 10 ** (0.1 + r() * 5)];
      }
      const lo = (r() - 0.5) * 100;
      return [lo, lo + 0.01 + r() * 50];
    };
    const fx = range(logX);
    const fy = range(logY);
    const tx = range(logX);
    const ty = range(logY);
    const sub = { index: 0, kind: 'analog', x: 60, y: 20, width: 300 + r() * 1200, height: 100 + r() * 600, yLeft: dom(fy[0], fy[1], logY), yRight: null };
    const frame: FrameAxes = { xDomain: dom(fx[0], fx[1], logX), subplots: [sub] };
    const onlyY = k % 5 === 0;
    const from = view({ xLim: fx, yLeftLim: fy });
    const to = view({ xLim: onlyY ? fx : tx, yLeftLim: ty });
    const res = movedFrames(frame, from, to);
    const m = res.moves[0];
    assert.ok(m && res.moved, `case ${k}: moved`);
    for (let j = 0; j < 6; j++) {
      const u = r();
      const at = (a: [number, number], log: boolean) => (log ? 10 ** (Math.log10(a[0]) + u * Math.log10(a[1] / a[0])) : a[0] + u * (a[1] - a[0]));
      const vx = at(fx, logX);
      const vy = at(fy, logY);
      const p1 = mapValueToPx(vx, dom(...(onlyY ? fx : tx), logX), sub.x, sub.width);
      const q1 = mapValueToPx(vy, dom(ty[0], ty[1], logY), sub.y, sub.height, true);
      const p0 = mapValueToPx(vx, dom(fx[0], fx[1], logX), sub.x, sub.width);
      const q0 = mapValueToPx(vy, sub.yLeft, sub.y, sub.height, true);
      assert.ok(Math.abs(m.sx * p0 + m.tx - p1) < 1e-6 * (1 + Math.abs(p1)), `case ${k} X`);
      assert.ok(Math.abs(m.sy * q0 + m.ty - q1) < 1e-6 * (1 + Math.abs(q1)), `case ${k} Y`);
    }
  }
  // An axis whose limit did not change stays as drawn (automatic Y keeps the frame's own domain).
  const frame: FrameAxes = { xDomain: dom(0, 10), subplots: [{ index: 0, kind: 'analog', x: 0, y: 0, width: 100, height: 100, yLeft: dom(-1, 1), yRight: null }] };
  const xOnly = movedFrames(frame, view({ xLim: [0, 10] }), view({ xLim: [5, 15] })).moves[0];
  assert.deepEqual(xOnly && { sy: xOnly.sy, ty: xOnly.ty, sx: xOnly.sx, tx: xOnly.tx }, { sy: 1, ty: 0, sx: 1, tx: -50 });
  assert.equal(movedFrames(frame, view({ xLim: [0, 10] }), view({ xLim: [0, 10] })).moved, false);
  // Left and right Y that need different moves wait for the frame; the mini-FFT lane never moves.
  const dual: FrameAxes = {
    xDomain: dom(0, 10),
    subplots: [
      { index: 0, kind: 'analog', x: 0, y: 0, width: 100, height: 100, yLeft: dom(0, 1), yRight: dom(0, 100) },
      { index: 1, kind: 'fft', x: 0, y: 120, width: 100, height: 50, yLeft: dom(-100, 0), yRight: null },
    ],
  };
  const d = movedFrames(dual, view({ yLeftLim: [0, 1], yRightLim: [0, 100] }), view({ yLeftLim: [0, 2], yRightLim: [0, 100] }));
  assert.deepEqual(d.moves, [null, null]);
  const both = movedFrames(dual, view({ yLeftLim: [0, 1], yRightLim: [0, 100] }), view({ yLeftLim: [0, 2], yRightLim: [0, 200] }));
  assert.ok(both.moves[0] && both.moves[0].sy === 0.5 && both.moves[1] === null);
});

test('F52: a new pyramid builder does not fill its levels; values and built buckets unchanged', async () => {
  const r = rng(1);
  const n = 1 << 21;
  const v = new Float32Array(n);
  for (let i = 0; i < n; i++) v[i] = i % 977 === 0 ? NaN : Math.sin(i * 1e-3) + r() * 0.1;
  const whole = buildPyramid(v);
  const b = new PyramidBuilder(v);
  for (let e = 0; e < n; e += 99991) b.advance(e);
  b.advance(n);
  for (let k = 0; k < whole.levels.length; k++) {
    assert.deepEqual(b.pyramid.levels[k].min, whole.levels[k].min, `level ${k} min`);
    assert.deepEqual(b.pyramid.levels[k].max, whole.levels[k].max, `level ${k} max`);
    assert.deepEqual(b.pyramid.levels[k].minPos, whole.levels[k].minPos, `level ${k} minPos`);
  }
  // Queries on a part-built pyramid read only what is built: exact against a scan.
  const part = new PyramidBuilder(v);
  part.advance(700001);
  for (let j = 0; j < 200; j++) {
    const a = Math.floor(r() * 800000);
    const e = a + Math.floor(r() * 300000);
    const got = rangeMinMax(part.pyramid, v, a, e);
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = a; i <= Math.min(e, 700000); i++) if (Number.isFinite(v[i])) (lo = Math.min(lo, v[i])), (hi = Math.max(hi, v[i]));
    if (lo <= hi) assert.deepEqual([got.min, got.max], [lo, hi], `window ${a}..${e}`);
  }
  // A step of the worker's build (`advanceUntil`: 2^19 samples or 2 ms) is bounded in work whatever the clock says (T2;
  // the limits in ms on 20M samples are in ticks.timing.test.ts): a new builder has built nothing; out of time a step
  // still builds one piece and no more; with time it stops at the samples asked; the pieces give the same pyramid.
  for (const T of [Float64Array, Float32Array]) {
    const big = new T(40 * PYRAMID_PIECE + 12345);
    for (let i = 0; i < big.length; i += 4096) big[i] = i;
    const bb = new PyramidBuilder(big);
    assert.equal(bb.pyramid.built, 0, `${T.name}: nothing built by the constructor`);
    assert.ok(bb.pyramid.done.every((d) => d === 0), `${T.name}: no bucket filled by the constructor`);
    assert.equal(bb.advanceUntil(big.length, 0), PYRAMID_PIECE, `${T.name}: out of time, one piece`);
    assert.equal(bb.advanceUntil(big.length, -Infinity), 2 * PYRAMID_PIECE, `${T.name}: out of time again, one more piece`);
    assert.equal(bb.advanceUntil(bb.pyramid.built + (1 << 19), Infinity), 2 * PYRAMID_PIECE + (1 << 19), `${T.name}: with time, the samples asked and no more`);
    let steps = 3;
    while (!bb.complete) {
      const before: number = bb.pyramid.built;
      bb.advanceUntil(before + (1 << 19), 0);
      assert.ok(bb.pyramid.built - before <= PYRAMID_PIECE, `${T.name}: a step built ${bb.pyramid.built - before} samples`);
      steps++;
    }
    assert.equal(steps, 3 + Math.ceil((big.length - 2 * PYRAMID_PIECE - (1 << 19)) / PYRAMID_PIECE), `${T.name}: steps`);
    assert.deepStrictEqual(bb.pyramid.levels, buildPyramid(big).levels, `${T.name}: built in pieces, the same pyramid`);
  }
  assert.equal(monoWidth('12.5µ', 10), 30);
});
