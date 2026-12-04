// npm run check, sections "draw: …" (milestones.md P2, step P2b): the pyramid, draw-time transforms, digital window
// search and XY reduction of lib/plotter/data/ on real and generated fixtures, each against a materialised copy or a
// full scan; the pyramid's bytes at 64-bit and 32-bit (B-MEM), and Node timings against today's lib/plotter/pyramid.ts
// (NOTE: what P2c can expect). The 10 000 synthetic random cases are the unit test lib/plotter/data/draw.test.ts.

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import * as importedDataset from '../../../lib/plotter/data/dataset.ts';
import * as importedDigital from '../../../lib/plotter/data/digital.ts';
import * as importedDraw from '../../../lib/plotter/data/draw.ts';
import * as importedPyr from '../../../lib/plotter/data/pyramid.ts';
import * as importedTime from '../../../lib/plotter/data/timeAxis.ts';
import * as importedXY from '../../../lib/plotter/data/xy.ts';
import * as importedOld from '../../../lib/plotter/pyramid.ts';
import { expect, guard, manifest, note, OUT, parseLikeWorker, readAb, REAL, rng, section, skip } from './lib.mjs';

const D = importedDataset.default ?? importedDataset;
const DG = importedDigital.default ?? importedDigital;
const DR = importedDraw.default ?? importedDraw;
const P = importedPyr.default ?? importedPyr;
const T = importedTime.default ?? importedTime;
const XY = importedXY.default ?? importedXY;
const OLD = importedOld.default ?? importedOld;

const same = (a, b) => Object.is(a, b) || a === b;
const ms = (f) => { const t = performance.now(); f(); return performance.now() - t; };
const median = (xs) => xs.slice().sort((a, b) => a - b)[xs.length >> 1];

async function load(label, path) {
  if (!existsSync(path)) { skip(`fixture ${label}`, 'fixture missing: run npm run fixtures / npm run real'); return null; }
  return parseLikeWorker(path.split(/[\\/]/).pop(), readAb(path));
}

/** Random (transform, window) cases on one channel against a materialised copy; returns problems. */
function fixtureCases(label, axis, values, count, seed) {
  const r = rng(seed);
  const p = P.buildPyramid(values);
  const buf = new DR.SeriesBuffer();
  const n = T.axisLength(axis);
  const t0 = T.timeAt(axis, 0);
  const span = T.timeAt(axis, n - 1) - t0;
  const problems = [];
  for (let q = 0; q < count && problems.length < 5; q++) {
    const g = r();
    const t = {
      gain: g < 0.3 ? 1 : g < 0.5 ? -(0.1 + 3 * r()) : 0.1 + 3 * r(),
      offset: r() < 0.4 ? 0 : (r() - 0.5) * 2,
      xOffset: r() < 0.4 ? 0 : (r() - 0.5) * span,
    };
    const xMin = t0 + t.xOffset + (r() * 1.1 - 0.05) * span;
    const xMax = xMin + span * r() ** 3;
    const columns = 1 + Math.floor(r() * 2000);
    const positiveOnly = r() < 0.25;
    DR.columnMinMax(p, values, axis, t, xMin, xMax, columns, buf, positiveOnly);
    // The materialised copy, over the raw window widened by 64 samples (rounding moves an edge by a sample at most).
    const a = Math.max(0, T.lowerBound(axis, xMin - t.xOffset) - 64);
    const b = Math.min(n, T.upperBound(axis, xMax - t.xOffset) + 64);
    const edges = Array.from({ length: columns }, (_, c) => DR.columnEdge(xMin, xMax, columns, c));
    const cMin = new Float64Array(columns).fill(Infinity);
    const cMax = new Float64Array(columns).fill(-Infinity);
    const cPos = new Float64Array(columns).fill(Infinity);
    let c = 0;
    for (let i = a; i < b; i++) {
      const x = T.timeAt(axis, i) + t.xOffset;
      if (!(x >= xMin && x <= xMax)) continue;
      while (c + 1 < columns && x >= edges[c + 1]) c++;
      if (!Number.isFinite(values[i])) continue;
      const y = values[i] * t.gain + t.offset;
      if (y < cMin[c]) cMin[c] = y;
      if (y > cMax[c]) cMax[c] = y;
      if (y > 0 && y < cPos[c]) cPos[c] = y;
    }
    for (let k = 0; k < columns; k++) {
      let lo = cMin[k] <= cMax[k] ? cMin[k] : NaN;
      let hi = cMin[k] <= cMax[k] ? cMax[k] : NaN;
      if (positiveOnly) { if (hi > 0) lo = cPos[k]; else lo = hi = NaN; }
      if (!same(buf.colMin[k], lo) || !same(buf.colMax[k], hi)) { problems.push(`${label} case ${q} column ${k}: ${buf.colMin[k]}..${buf.colMax[k]} vs ${lo}..${hi}`); break; }
    }
  }
  return problems;
}

export async function runDrawChecks() {
  const m = manifest().files;
  const gen = (name) => (m[name] ? join(OUT, m[name].file) : join(OUT, `${name}.missing`));

  section('draw: transforms on fixtures');
  const cases = [
    ['gen-1M-2ch', gen('gen-1M-2ch'), 120],
    ['ltspice_long.raw', join(REAL, 'ltspice_long.raw'), 120],
    ['ltspice_tran.raw', join(REAL, 'ltspice_tran.raw'), 200],
    ['ngspice_tran_binary.raw', join(REAL, 'ngspice_tran_binary.raw'), 200],
    ['py_int16_stereo.wav', join(REAL, 'py_int16_stereo.wav'), 200],
  ];
  let seed = 1;
  for (const [label, path, count] of cases) {
    await guard(`transforms: ${label}`, async () => {
      const ds = await load(label, path);
      if (!ds) return;
      const p = [];
      let total = 0;
      const kinds = new Set();
      for (const precision of ['f64', 'f32']) {
        const pd = D.fromWaveformDataset(ds, { precision });
        kinds.add(pd.time.kind);
        for (const ch of pd.channels.filter((x) => x.kind === 'analog').slice(0, 2)) {
          p.push(...fixtureCases(`${label} ${precision} ${ch.name}`, pd.time, ch.values, count, seed++));
          total += count;
        }
      }
      expect(`drawn column min/max equal a materialised copy: ${label}`, p, `${total} random (transform, window) cases, 64-bit and 32-bit, ${[...kinds].join('/')} axis, up to 2000 columns, a quarter on a log axis`);
    });
  }

  section('draw: pyramid');
  await guard('progressive build', async () => {
    const ds = await load('gen-1M-2ch', gen('gen-1M-2ch'));
    if (!ds) return;
    const p = [];
    for (const precision of ['f64', 'f32']) {
      const v = D.fromWaveformDataset(ds, { precision }).channels[0].values;
      const full = P.buildPyramid(v);
      let calls = 0;
      const chunked = P.buildPyramidChunked(v, 65_537, (pyr, built) => {
        calls++;
        if (calls === 3) {
          // Halfway through, queries answer for what is built.
          const r = P.rangeMinMax(pyr, v, 1000, built + 5000);
          const w = P.rangeMinMax(full, v, 1000, built - 1);
          if (!same(r.min, w.min) || !same(r.max, w.max)) p.push(`${precision}: a query on the partial build differs`);
        }
      });
      full.levels.forEach((lv, k) => {
        const c = chunked.levels[k];
        for (const key of ['min', 'max', 'minPos']) {
          if (!lv[key]) continue;
          if (lv[key].length !== c[key].length || lv[key].some((x, i) => !same(x, c[key][i]))) p.push(`${precision}: level ${k} ${key} differs`);
        }
      });
      if (calls !== Math.ceil(v.length / 65_537)) p.push(`${calls} callbacks`);
    }
    expect('a build in chunks of 65 537 samples equals one build, and answers queries while it runs (gen-1M-2ch)', p, '64-bit and 32-bit, every level');
  });

  await guard('pyramid bytes and timings', async () => {
    const ds = await load('gen-10M-4ch', gen('gen-10M-4ch'));
    if (!ds) return;
    const n = ds.x.length;
    const p = [];
    const rows = [];
    const per = (bytes) => bytes / (n / 1e6) / 1e6;
    const times = {};
    for (const precision of ['f64', 'f32']) {
      const pd = D.fromWaveformDataset(ds, { precision });
      let vBytes = 0;
      let pBytes = 0;
      const builds = [];
      for (const ch of pd.channels) {
        let pyr;
        builds.push(ms(() => { pyr = P.buildPyramid(ch.values); }));
        vBytes += ch.values.byteLength;
        pBytes += P.pyramidBytes(pyr);
      }
      const ratio = pBytes / vBytes;
      const mem = per(vBytes + pBytes) / pd.channels.length;
      const budget = precision === 'f64' ? 10.5 : 5.5;
      if (!(ratio > 0.28 && ratio < 0.31)) p.push(`${precision}: pyramid ${ratio.toFixed(3)} × values`);
      if (!(mem <= budget)) p.push(`${precision}: ${mem.toFixed(2)} MB per M samples per channel, over ${budget}`);
      if (pd.channels[0].precision === 'f32' && !(P.getPyramid(pd.channels[0].values).levels[0].min instanceof Float32Array)) p.push('32-bit levels are not Float32Array');
      rows.push(`${precision}: pyramid ${ratio.toFixed(3)} × values, values + pyramid ${mem.toFixed(2)} MB per M per channel (budget ${budget})`);
      times[precision] = { pd, build: median(builds) };
    }
    expect('B-MEM: pyramid bytes ≈ 0.29 × values (0.30 with the smallest positive values), within budget, on gen-10M-4ch', p, rows.join('; '));

    // Today's pyramid: float64 min/max + int32 indices per 4 samples, on a Float64Array.
    const pd = times.f64.pd;
    const old = [];
    let oldBytes = 0;
    for (const ch of ds.channels) {
      let o;
      old.push(ms(() => { o = OLD.buildMinMaxPyramid(ch.values); }));
      for (const lv of o.levels) oldBytes += lv.minY.byteLength * 2 + lv.minIdx.byteLength * 2;
    }
    // A pan frame: 4 channels, 1920 columns, the window moved by 1 % per frame; three zoom levels.
    const axis = pd.time;
    const span = T.timeAt(axis, n - 1) - T.timeAt(axis, 0);
    const buf = new DR.SeriesBuffer();
    const tf = { xOffset: 1e-4, gain: -2, offset: 0.25 };
    const frame = (precision, width, transform) => {
      const chans = times[precision].pd.channels;
      const pyrs = chans.map((c) => P.getPyramid(c.values));
      const t = [];
      for (let f = 0; f < 21; f++) {
        const xMin = T.timeAt(axis, 0) + (f / 100) * (span - width) + (transform ? transform.xOffset : 0);
        t.push(ms(() => { for (let k = 0; k < chans.length; k++) DR.drawSeries(pyrs[k], chans[k].values, axis, transform ?? DR.IDENTITY_TRANSFORM, { xMin, xMax: xMin + width, columns: 1920 }, buf); }));
      }
      return median(t);
    };
    const oldFrame = (width) => {
      const t = [];
      for (let f = 0; f < 21; f++) {
        const xMin = ds.x[0] + (f / 100) * (span - width);
        t.push(ms(() => { for (const ch of ds.channels) { const r = OLD.decimateWithPyramid(ds.x, ch.values, xMin, xMin + width, 1920 * 1.4); if (r) { Array.from(r.xs); Array.from(r.ys); } } }));
      }
      return median(t);
    };
    const copy = ms(() => { const v = ds.channels[0].values; const c = new Float64Array(v.length); for (let i = 0; i < v.length; i++) c[i] = v[i] * 2 + 0.25; });
    const f = (x) => x.toFixed(x < 10 ? 2 : 0);
    note('timings on gen-10M-4ch (Node, median)', [
      `build per channel: new ${f(times.f64.build)} ms (64-bit), ${f(times.f32.build)} ms (32-bit); today's ${f(median(old))} ms`,
      `pyramid bytes per sample: new ${(P.pyramidBytes(P.getPyramid(pd.channels[0].values)) / n).toFixed(2)} (64-bit), today's ${(oldBytes / n / ds.channels.length).toFixed(2)}`,
      `pan frame, 4 channels, 1920 columns: whole record new ${f(frame('f64', span))} ms (32-bit ${f(frame('f32', span))}), today's ${f(oldFrame(span))} ms`,
      `10 % window new ${f(frame('f64', span / 10))} ms, today's ${f(oldFrame(span / 10))} ms; 0.1 % window new ${f(frame('f64', span / 1000))} ms`,
      `with gain −2, offset 0.25, X offset 0.1 ms: new ${f(frame('f64', span / 10, tf))} ms and no copy; today one transformed copy costs ${f(copy)} ms and 80 MB per channel and change`,
    ].join('; '));
  });

  section('draw: digital and XY');
  await guard('digital window search', async () => {
    const ds = await load('gen-vcd-large', gen('gen-vcd-large'));
    if (!ds) return;
    const r = rng(77);
    const p = [];
    let queries = 0;
    const tracks = ds.channels.filter((c) => c.digital && c.digital.times.length > 1);
    for (const ch of tracks.slice(0, 8)) {
      const times = ch.digital.times;
      const n = times.length;
      const lo = times[0];
      const hi = times[n - 1];
      for (let q = 0; q < 40; q++) {
        const xMin = lo + (r() * 1.2 - 0.1) * (hi - lo);
        const xMax = xMin + (hi - lo) * r() ** 3;
        const got = DG.visibleTransitions(times, xMin, xMax);
        let first = -1;
        let last = -1;
        let count = 0;
        for (let i = 0; i < n; i++) {
          const t1 = i + 1 < n ? times[i + 1] : xMax;
          if (t1 < xMin || times[i] > xMax) continue;
          if (first < 0) first = i;
          last = i;
          count++;
        }
        queries++;
        const want = first < 0 ? 0 : last - first + 1;
        if (count !== want || got.end - got.start !== count || (count > 0 && (got.start !== first || got.end !== last + 1))) p.push(`${ch.name} window ${xMin}..${xMax}: [${got.start}, ${got.end}) vs ${first}..${last}`);
      }
    }
    expect(`digital lanes: the window search gives the transitions a full scan draws (gen-vcd-large, ${tracks.length} tracks)`, p, `${queries} windows on ${Math.min(8, tracks.length)} tracks`);
  });

  await guard('XY reduction', async () => {
    const ds = await load('gen-xy-500k', gen('gen-xy-500k'));
    if (!ds) return;
    const x = ds.channels[0].values;
    const y = ds.channels[1].values;
    const n = x.length;
    let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity;
    for (let i = 0; i < n; i++) { if (x[i] < xMin) xMin = x[i]; if (x[i] > xMax) xMax = x[i]; if (y[i] < yMin) yMin = y[i]; if (y[i] > yMax) yMax = y[i]; }
    const grid = { xMin, xMax, yMin, yMax, width: 600, height: 400 };
    const red = new XY.XYReducer();
    let count = 0;
    const t = ms(() => { count = red.reduce(x, y, grid, { lines: true }); });
    const out = red.indices.subarray(0, count);
    const p = [];
    const cellOf = (i) => {
      const cx = Math.floor((x[i] - xMin) * (600 / (xMax - xMin)));
      const cy = Math.floor((y[i] - yMin) * (400 / (yMax - yMin)));
      return cx >= 0 && cx < 600 && cy >= 0 && cy < 400 ? cy * 600 + cx : -1;
    };
    const want = new Set();
    for (let i = 0; i < n; i++) { const c = cellOf(i); if (c >= 0) want.add(c); }
    const got = new Set();
    let prev = -1;
    let kept = 0;
    for (let k = 0; k < count; k++) {
      const i = out[k];
      if (i < 0) continue;
      if (i <= prev) p.push(`index ${i} after ${prev}`);
      prev = i;
      kept++;
      const c = cellOf(i);
      if (c >= 0) got.add(c);
    }
    if (got.size !== want.size) p.push(`${got.size} of ${want.size} occupied cells kept`);
    expect('XY reduction keeps every occupied pixel cell in draw order (gen-xy-500k, 600 × 400 cells: fewer than its points)', p, `${n} points → ${kept} kept (${count - kept} pen-ups), ${want.size} cells, ${t.toFixed(1)} ms`);
  });
}
