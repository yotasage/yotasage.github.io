// Step P2b of docs/plotter/milestones.md: the pyramid, draw-time transforms, digital window search and XY reduction
// (lib/plotter/data/), each against a brute-force computation on a materialised copy.
import assert from 'node:assert/strict';
import test from 'node:test';
import { visibleTransitions } from './digital';
import { columnEdge, columnEdgeLog, columnMinMax, drawSeries, IDENTITY_TRANSFORM, SeriesBuffer, shiftedBound, traceTransform, windowMinMax, type Transform } from './draw';
import { buildPyramid, buildPyramidChunked, minPositive, PyramidBuilder, pyramidBytes, rangeMinMax, type Pyramid } from './pyramid';
import { axisLength, timeAt, uniformAxis, type TimeAxis, type Values } from './timeAxis';
import { XYReducer } from './xy';

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A signal crossing 0 with noise, steps, spikes, and (with `holes`) NaN and ±Infinity. */
function signal(n: number, r: () => number, f32: boolean, holes: boolean): Values {
  const v = f32 ? new Float32Array(n) : new Float64Array(n);
  const kind = Math.floor(r() * 4);
  const scale = 10 ** Math.floor(r() * 8 - 4);
  for (let i = 0; i < n; i++) {
    let y: number;
    if (kind === 0) y = Math.sin(i / 37) + 0.3 * (r() - 0.5);
    else if (kind === 1) y = ((i >> 9) & 1 ? 1 : -0.2) + 0.05 * r();
    else if (kind === 2) y = r() < 0.001 ? 50 * (r() - 0.5) : 0.01 * (r() - 0.3);
    else y = r() * 2 + 0.001; // positive only
    v[i] = y * scale;
  }
  if (holes) for (let k = 0; k < n / 200; k++) v[Math.floor(r() * n)] = [NaN, Infinity, -Infinity][k % 3];
  return v;
}

function sampledAxis(n: number, r: () => number): TimeAxis {
  const t = new Float64Array(n);
  let x = -3e-3 * r();
  for (let i = 0; i < n; i++) {
    t[i] = x;
    x += 1e-7 * (0.2 + 1.6 * r());
  }
  return { kind: 'samples', values: t, ascending: true };
}

function randomTransform(r: () => number, span: number, scale: number): Transform {
  const g = r();
  const gain = g < 0.3 ? 1 : g < 0.5 ? -(0.1 + 5 * r()) : g < 0.55 ? 0 : 0.1 + 5 * r();
  const offset = r() < 0.4 ? 0 : (r() - 0.5) * 4 * scale;
  const xOffset = r() < 0.4 ? 0 : r() < 0.8 ? (r() - 0.5) * span : (r() - 0.5) * 1e3;
  return { xOffset, gain, offset };
}

function bruteRange(v: Values, a: number, b: number, t: { gain: number; offset: number }) {
  let min = Infinity;
  let max = -Infinity;
  let pos = Infinity;
  for (let i = Math.max(0, a); i <= b; i++) {
    const r = v[i];
    if (!Number.isFinite(r)) continue;
    const y = r * t.gain + t.offset;
    if (y < min) min = y;
    if (y > max) max = y;
    if (y > 0 && y < pos) pos = y;
  }
  return { min: min <= max ? min : NaN, max: min <= max ? max : NaN, pos: pos < Infinity ? pos : NaN };
}

const same = (a: number, b: number) => Object.is(a, b) || (a === b);

test('pyramid: a build in chunks equals one in one go, and queries on a partial build are exact', () => {
  const r = rng(11);
  for (let trial = 0; trial < 40; trial++) {
    const n = trial < 5 ? trial * 7 : Math.floor(r() * 70_000);
    const v = signal(n, r, trial % 2 === 1, trial % 3 === 0);
    const full = buildPyramid(v);
    const chunked = buildPyramidChunked(v, 1 + Math.floor(r() * 5000));
    assert.equal(chunked.levels.length, full.levels.length);
    full.levels.forEach((lv, k) => {
      const c = chunked.levels[k];
      assert.equal(lv.min.constructor, v.constructor);
      assert.deepEqual(c.min, lv.min);
      assert.deepEqual(c.max, lv.max);
      if (lv.minPos) assert.deepEqual(c.minPos, lv.minPos);
    });
    // Partial build: queries see [0, built) exactly.
    const b = new PyramidBuilder(v);
    const built = b.advance(Math.floor(r() * n));
    for (let q = 0; q < 30; q++) {
      const a = Math.floor(r() * n);
      const e = a + Math.floor(r() * (n - a));
      const got = rangeMinMax(b.pyramid, v, a, e);
      const want = bruteRange(v, a, Math.min(e, built - 1), { gain: 1, offset: 0 });
      assert.ok(same(got.min, want.min) && same(got.max, want.max), `partial ${a}..${e} of ${built}`);
    }
  }
});

test('pyramid: bytes are about 0.30 × values at 64-bit and 32-bit', () => {
  for (const T of [Float64Array, Float32Array]) {
    const n = 8 ** 6 * 3 + 5;
    const v = new T(n);
    const ratio = pyramidBytes(buildPyramid(v)) / v.byteLength;
    assert.ok(ratio > 2 / 7 && ratio < 0.31, `${T.name}: ${ratio}`);
  }
});

test('pyramid: index-range min/max and smallest positive equal brute force under random transforms', () => {
  const r = rng(5);
  for (let f = 0; f < 12; f++) {
    const n = 1000 + Math.floor(r() * 80_000);
    const v = signal(n, r, f % 2 === 0, f % 4 === 1);
    const p = buildPyramid(v);
    for (let q = 0; q < 150; q++) {
      const a = Math.floor(r() * n);
      const b = Math.min(n - 1, a + Math.floor(n * r() ** 3));
      const t = randomTransform(r, 1, 1);
      if (q % 5 === 0) t.offset = 0; // the stored smallest positive value answers (gain > 0)
      const want = bruteRange(v, a, b, t);
      const got = rangeMinMax(p, v, a, b);
      if (got.min === got.min) {
        const lo = got.min * t.gain + t.offset;
        const hi = got.max * t.gain + t.offset;
        assert.ok(same(Math.min(lo, hi), want.min) && same(Math.max(lo, hi), want.max));
      } else assert.ok(Number.isNaN(want.min));
      assert.ok(same(minPositive(p, v, a, b, t), want.pos), `minPositive ${a}..${b} gain ${t.gain} offset ${t.offset}`);
    }
  }
});

/** One random (transform, window, fixture) case against a materialised copy. */
function checkCase(p: Pyramid, v: Values, axis: TimeAxis, r: () => number, buf: SeriesBuffer): string {
  const n = axisLength(axis);
  const t0 = timeAt(axis, 0);
  const span = timeAt(axis, n - 1) - t0;
  const t = randomTransform(r, span, 1);
  // A window in transformed X: mostly inside the data, sometimes beyond an edge, from a few samples to all.
  const w = span * r() ** 3 * 1.2;
  const xMin = t0 + t.xOffset + (r() * 1.1 - 0.05) * span;
  const xMax = xMin + w;
  const columns = 1 + Math.floor(r() * 400);
  const positiveOnly = r() < 0.25;
  columnMinMax(p, v, axis, t, xMin, xMax, columns, buf, positiveOnly);
  const edges = Array.from({ length: columns }, (_, c) => columnEdge(xMin, xMax, columns, c));
  const cMin = new Float64Array(columns).fill(Infinity);
  const cMax = new Float64Array(columns).fill(-Infinity);
  const cPos = new Float64Array(columns).fill(Infinity);
  let c = 0;
  let wMin = Infinity;
  let wMax = -Infinity;
  let wPos = Infinity;
  let pts = 0;
  for (let i = 0; i < n; i++) {
    const x = timeAt(axis, i) + t.xOffset; // the materialised copy
    if (!(x >= xMin && x <= xMax)) continue;
    pts++;
    while (c + 1 < columns && x >= edges[c + 1]) c++;
    if (!Number.isFinite(v[i])) continue;
    const y = v[i] * t.gain + t.offset;
    if (y < cMin[c]) cMin[c] = y;
    if (y > cMax[c]) cMax[c] = y;
    if (y > 0 && y < cPos[c]) cPos[c] = y;
    if (y < wMin) wMin = y;
    if (y > wMax) wMax = y;
    if (y > 0 && y < wPos) wPos = y;
  }
  for (let k = 0; k < columns; k++) {
    let lo = cMin[k] <= cMax[k] ? cMin[k] : NaN;
    let hi = cMin[k] <= cMax[k] ? cMax[k] : NaN;
    if (positiveOnly) {
      if (hi > 0) lo = cPos[k];
      else lo = hi = NaN;
    }
    assert.ok(same(buf.colMin[k], lo) && same(buf.colMax[k], hi), `column ${k}/${columns}: ${buf.colMin[k]}..${buf.colMax[k]} vs ${lo}..${hi}`);
  }
  const wm = windowMinMax(p, v, axis, t, xMin, xMax, false);
  assert.ok(same(wm.min, wMin <= wMax ? wMin : NaN) && same(wm.max, wMin <= wMax ? wMax : NaN), 'window min/max');
  const wp = windowMinMax(p, v, axis, t, xMin, xMax, true);
  assert.ok(same(wp.min, wMax > 0 ? wPos : NaN), 'window smallest positive');
  // The drawing series (linear min/max also for log axes): columns mode draws each column's min and max.
  const mode = drawSeries(p, v, axis, t, { xMin, xMax, columns }, buf);
  assert.equal(mode, pts <= 2 * columns ? 'raw' : 'columns');
  if (mode === 'columns') {
    const ys: number[] = [];
    for (let k = 0; k < columns; k++) {
      const lo = buf.colMin[k];
      const hi = buf.colMax[k];
      if (lo === lo) ys.push(...(lo === hi ? [lo] : [lo, hi]));
    }
    const s = buf.starts[0];
    const e = buf.starts[columns];
    const got = Array.from(buf.ys.subarray(s > 0 && Number.isFinite(v[s - 1]) ? 1 : 0, buf.length - (e < n && Number.isFinite(v[e]) ? 1 : 0)));
    assert.deepEqual(got.slice().sort((a, b) => a - b), ys.sort((a, b) => a - b));
  }
  return `${mode}${positiveOnly ? ' log' : ''}${t.gain < 0 ? ' neg' : ''}`;
}

test('draw-time transforms: 10 000 random (transform, window, fixture) cases equal a materialised copy', () => {
  const r = rng(2024);
  const buf = new SeriesBuffer();
  let cases = 0;
  const tally = new Map<string, number>();
  const fixtures: Array<[number, number]> = [
    [24, 400], // [fixtures, cases each]: small data with every edge case
    [6, 67], // larger (up to 300k samples: five pyramid levels)
  ];
  for (const [count, each] of fixtures) {
    for (let f = 0; f < count; f++) {
      const n = each > 100 ? 50 + Math.floor(r() * 12_000) : 100_000 + Math.floor(r() * 200_000);
      const axis = f % 2 === 0 ? uniformAxis(r() * 1e-3, 1e-7 * (1 + r()), n) : sampledAxis(n, r);
      const v = signal(n, r, f % 3 === 1, f % 4 === 2);
      const p = buildPyramid(v);
      const k = Math.min(each, 10_000 - cases);
      for (let q = 0; q < k; q++) {
        const key = checkCase(p, v, axis, r, buf);
        tally.set(key, (tally.get(key) ?? 0) + 1);
      }
      cases += k;
    }
  }
  assert.equal(cases, 10_000);
  // Every path is taken often: raw and columns, log axes, negative gains.
  for (const key of ['raw', 'columns', 'columns log', 'columns neg', 'columns log neg']) assert.ok((tally.get(key) ?? 0) >= 100, `${key}: ${tally.get(key)}`);
});

test('shiftedBound finds the transformed edge exactly, also when a large offset rounds many times together', () => {
  const r = rng(9);
  const axes: TimeAxis[] = [uniformAxis(1e-9, 1e-9, 5000), sampledAxis(5000, r)];
  for (const axis of axes) {
    for (let q = 0; q < 2000; q++) {
      const xOffset = q % 3 === 0 ? 1e6 * (r() - 0.5) : (r() - 0.5) * 1e-3;
      const i = Math.floor(r() * 5000);
      const edge = q % 2 ? timeAt(axis, i) + xOffset : timeAt(axis, 0) + xOffset + r() * 6e-4;
      for (const strict of [false, true]) {
        let want = 0;
        while (want < 5000 && (strict ? timeAt(axis, want) + xOffset <= edge : timeAt(axis, want) + xOffset < edge)) want++;
        assert.equal(shiftedBound(axis, edge, xOffset, strict), want);
      }
    }
  }
});

test('traceTransform mirrors the resolver: waterfall rank on visible traces, unset fields', () => {
  assert.deepEqual(traceTransform({ visible: true }, 0, undefined), { xOffset: 0, gain: 1, offset: 0 });
  assert.deepEqual(traceTransform({ visible: true, yGain: -2, yOffset: 1, xOffset: 3 }, 2, 0.5), { xOffset: 3, gain: -2, offset: 2 });
  assert.deepEqual(traceTransform({ visible: false, yOffset: 1 }, 2, 0.5), { xOffset: 0, gain: 1, offset: 1 });
  assert.deepEqual(traceTransform({ visible: true, yGain: NaN }, 1, NaN), { xOffset: 0, gain: 1, offset: 0 });
});

test('digital lanes: the window search gives the transitions a full scan draws', () => {
  const r = rng(17);
  for (let f = 0; f < 30; f++) {
    const n = Math.floor(r() * 3000);
    const times = new Float64Array(n);
    let t = r();
    for (let i = 0; i < n; i++) {
      times[i] = t;
      if (r() > 0.1) t += r() * 1e-3; // some equal times
    }
    for (let q = 0; q < 300; q++) {
      const xMin = (times[0] ?? 0) + (r() * 1.2 - 0.1) * 3 * (n * 5e-4 + 1e-3);
      const xMax = q % 50 === 0 ? xMin - 1e-4 : xMin + r() ** 2 * n * 5e-4;
      const xOffset = q % 4 === 0 ? (r() - 0.5) * 1e-2 : 0;
      const want: number[] = [];
      for (let i = 0; i < n; i++) {
        const t0 = times[i] + xOffset;
        const t1 = i + 1 < n ? times[i + 1] + xOffset : xMax;
        if (t1 < xMin || t0 > xMax) continue;
        want.push(i);
      }
      const got = visibleTransitions(times, xMin, xMax, xOffset);
      const range = Array.from({ length: got.end - got.start }, (_, k) => got.start + k);
      assert.deepEqual(range, xMax < xMin ? [] : want, `n ${n} window ${xMin}..${xMax}`);
    }
  }
});

test('XY reduction keeps every occupied cell in draw order; dropped segments stay within a cell; small inputs whole', () => {
  const r = rng(23);
  const red = new XYReducer();
  let reduced = 0;
  for (let f = 0; f < 16; f++) {
    const n = 2000 + Math.floor(r() * 60_000);
    const x = new Float64Array(n);
    const y = f % 2 ? new Float32Array(n) : new Float64Array(n);
    const laps = 1 + Math.floor(r() * 40);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * laps * 2 * Math.PI;
      x[i] = Math.sin(3 * a) * (1 + 0.2 * Math.sin(a / 7)) + (r() - 0.5) * 0.01;
      y[i] = Math.cos(2 * a) + (r() < 0.002 ? 5 * (r() - 0.5) : 0);
    }
    if (f % 3 === 0) x[Math.floor(r() * n)] = NaN;
    const grid = { xMin: -1.3 + r() * 0.5, xMax: 1.3 - r() * 0.5, yMin: -1.1, yMax: 1.1, width: 20 + Math.floor(r() * 300), height: 20 + Math.floor(r() * 200) };
    const W = grid.width;
    const H = grid.height;
    const cell = (i: number) => {
      const cx = Math.floor((x[i] - grid.xMin) * (W / (grid.xMax - grid.xMin)));
      const cy = Math.floor((y[i] - grid.yMin) * (H / (grid.yMax - grid.yMin)));
      return [cx, cy];
    };
    const inView = ([cx, cy]: number[]) => cx >= 0 && cx < W && cy >= 0 && cy < H;
    for (const lines of [true, false]) {
      const count = red.reduce(x, y, grid, { lines });
      const out = Array.from(red.indices.subarray(0, count));
      if (n <= W * H) {
        assert.deepEqual(out, Array.from({ length: n }, (_, i) => i));
        continue;
      }
      const kept = out.filter((i) => i >= 0);
      for (let k = 1; k < kept.length; k++) assert.ok(kept[k] > kept[k - 1], 'draw order');
      const want = new Set<number>();
      const got = new Set<number>();
      for (let i = 0; i < n; i++) if (Number.isFinite(x[i]) && inView(cell(i))) want.add(cell(i)[1] * W + cell(i)[0]);
      for (const i of kept) if (inView(cell(i))) got.add(cell(i)[1] * W + cell(i)[0]);
      assert.equal(got.size, want.size, 'every occupied cell');
      assert.ok(kept.length < n, 'reduced');
      reduced++;
      if (!lines) continue;
      // Each drawn segment is an original one; each original one not drawn joins neighbouring cells.
      const drawn = new Set<number>();
      for (let k = 1; k < out.length; k++) {
        if (out[k] < 0 || out[k - 1] < 0) continue;
        assert.equal(out[k], out[k - 1] + 1, 'drawn segment is an original one');
        drawn.add(out[k]);
      }
      for (let i = 1; i < n; i++) {
        if (drawn.has(i) || !Number.isFinite(x[i]) || !Number.isFinite(x[i - 1])) continue;
        const [ax, ay] = cell(i - 1);
        const [bx, by] = cell(i);
        const clampOut = (c: number, m: number) => (c < -1 ? -2 : c > m ? m + 1 : c);
        assert.ok(Math.abs(clampOut(ax, W) - clampOut(bx, W)) <= 1 && Math.abs(clampOut(ay, H) - clampOut(by, H)) <= 1, `dropped segment ${i}`);
      }
    }
  }
  assert.ok(reduced >= 8, `only ${reduced} inputs were large enough to reduce`);
});

// U2a-1 of docs/fft/milestones.md: log X columns (DrawWindow.logX), equal in log10 X.

test('log X: columnMinMax over log columns equals a brute-force min/max per column (200 random cases)', () => {
  const r = rng(20261208);
  for (let it = 0; it < 200; it++) {
    const n = 200 + Math.floor(r() * 20000);
    const v = signal(n, r, r() < 0.5, r() < 0.3);
    const dt = 10 ** (r() * 6 - 3);
    const axis = uniformAxis(dt * (1 + Math.floor(r() * 5)), dt, n);
    const t: Transform = { xOffset: r() < 0.5 ? 0 : dt * (r() - 0.5) * 50, gain: r() < 0.2 ? -2 : 1 + r(), offset: r() < 0.5 ? 0 : r() - 0.5 };
    const span = timeAt(axis, n - 1) - timeAt(axis, 0);
    const xMin = Math.max(dt * 0.5, timeAt(axis, 0) + t.xOffset + span * r() * 0.01);
    const xMax = xMin + (timeAt(axis, n - 1) + t.xOffset - xMin) * (0.2 + 0.8 * r());
    if (!(xMax > xMin && xMin > 0)) continue;
    const columns = 1 + Math.floor(r() * 600);
    const p = buildPyramid(v);
    const buf = new SeriesBuffer();
    columnMinMax(p, v, axis, t, xMin, xMax, columns, buf, false, true);
    const cMin = new Float64Array(columns).fill(Infinity);
    const cMax = new Float64Array(columns).fill(-Infinity);
    const edges = Array.from({ length: columns + 1 }, (_, c) => columnEdgeLog(xMin, xMax, columns, c));
    let c = 0;
    for (let i = 0; i < n; i++) {
      const x = timeAt(axis, i) + t.xOffset;
      if (x < xMin || x > xMax) continue;
      while (c + 1 < columns && x >= edges[c + 1]) c++;
      const y = v[i] * t.gain + t.offset;
      if (!Number.isFinite(y)) continue;
      if (y < cMin[c]) cMin[c] = y;
      if (y > cMax[c]) cMax[c] = y;
    }
    for (let k = 0; k < columns; k++) {
      const lo = cMin[k] <= cMax[k] ? cMin[k] : NaN;
      const hi = cMin[k] <= cMax[k] ? cMax[k] : NaN;
      assert.ok(same(buf.colMin[k], lo) && same(buf.colMax[k], hi), `case ${it} column ${k}/${columns}: ${buf.colMin[k]}..${buf.colMax[k]} vs ${lo}..${hi}`);
    }
  }
});

test('log X: a 10 Hz–500 kHz spectrum gets every decade its share of the columns and keeps every peak', () => {
  const r = rng(77);
  const N = 2 ** 20;
  const fs = 1e6;
  const n = N / 2 + 1;
  const axis = uniformAxis(0, fs / N, n);
  const v = new Float64Array(n);
  for (let i = 0; i < n; i++) v[i] = -130 + 6 * r();
  // 40 peaks spread evenly in log frequency from 12 Hz to 490 kHz, each a distinct height.
  const peaks: { i: number; y: number }[] = [];
  for (let k = 0; k < 40; k++) {
    const f = 12 * (490e3 / 12) ** (k / 39);
    const i = Math.round(f / (fs / N));
    v[i] = -60 + k * 0.5;
    peaks.push({ i, y: v[i] });
  }
  const xMin = 10;
  const xMax = 5e5;
  const columns = 1200;
  const p = buildPyramid(v);
  const buf = new SeriesBuffer();
  assert.equal(drawSeries(p, v, axis, IDENTITY_TRANSFORM, { xMin, xMax, columns, logX: true }, buf), 'columns');
  const xs = Array.from(buf.xs.subarray(0, buf.length));
  const ys = Array.from(buf.ys.subarray(0, buf.length));
  for (let k = 1; k < xs.length; k++) assert.ok(xs[k] >= xs[k - 1], `X goes forward at ${k}`);
  const ratio = (xMax / xMin) ** (1 / columns);
  const colOf = (x: number) => Math.min(columns - 1, Math.floor(Math.log(x / xMin) / Math.log(ratio) + 1e-9));
  // Non-empty columns by brute force: a column holds a bin when a bin's frequency falls in it.
  const nonEmpty = new Set<number>();
  for (let i = 0; i < n; i++) {
    const f = timeAt(axis, i);
    if (f >= xMin && f <= xMax) nonEmpty.add(colOf(f));
  }
  const linBuf = new SeriesBuffer();
  drawSeries(p, v, axis, IDENTITY_TRANSFORM, { xMin, xMax, columns }, linBuf);
  for (let d = 1; d < 6; d++) {
    const lo = Math.max(xMin, 10 ** d);
    const hi = Math.min(xMax, 10 ** (d + 1));
    const inDecade = (x: number) => x >= lo && x < hi;
    const covered = new Set(xs.filter((x) => x >= xMin && x <= xMax && inDecade(x)).map(colOf));
    const want = [...nonEmpty].filter((c) => inDecade(columnEdgeLog(xMin, xMax, columns, c) * Math.sqrt(ratio)));
    assert.equal(covered.size, want.length, `decade ${lo}–${hi}: ${covered.size} columns drawn of ${want.length} holding bins`);
    const share = (columns * Math.log10(hi / lo)) / Math.log10(xMax / xMin);
    if (d >= 3) assert.ok(Math.abs(covered.size - share) <= 1.5, `decade ${lo}–${hi}: ${covered.size} columns, share ${share.toFixed(1)}`);
    if (d === 1) {
      // The linear columns (416 Hz wide) put the whole decade into one column; the log ones draw each of its bins.
      const linX = new Set(Array.from(linBuf.xs.subarray(0, linBuf.length)).filter(inDecade));
      assert.ok(linX.size <= 1, `linear columns draw ${linX.size} X positions in 10–100 Hz`);
      assert.ok(covered.size >= 90, `log columns draw ${covered.size} bins in 10–100 Hz`);
    }
  }
  for (const pk of peaks) {
    const f = timeAt(axis, pk.i);
    const hit = ys.some((y, k) => y === pk.y && Math.abs(Math.log(xs[k] / f)) <= Math.log(ratio));
    assert.ok(hit, `the peak ${pk.y} dB at ${f.toFixed(1)} Hz is drawn in its column`);
  }
});
