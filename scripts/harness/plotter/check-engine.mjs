// Engine checks: the undo stack and the drag gesture as the page drives it (F2, F3), trace transforms against a
// materialised copy, pyramid queries against brute force, and the FFT handoff (F39) as FftTool reads it.

import * as importedHandoff from '../../../lib/waveforms/handoff.ts';
import * as importedHistory from '../../../lib/plotter/history.ts';
import * as importedLayout from '../../../lib/plotter/layout.ts';
import * as importedPresets from '../../../lib/plotter/presets.ts';
import * as importedPyramid from '../../../lib/plotter/pyramid.ts';
import * as importedSession from '../../../lib/plotter/session.ts';
import { expect, expectFail, guard, rel, rng, section } from './lib.mjs';

const H = importedHistory.default ?? importedHistory;
const layout = importedLayout.default ?? importedLayout;
const pyr = importedPyramid.default ?? importedPyramid;
const handoff = importedHandoff.default ?? importedHandoff;
const presets = importedPresets.default ?? importedPresets;
const S = importedSession.default ?? importedSession;

export async function runEngineChecks() {
  section('history');

  await guard('history properties', () => {
    const r = rng(101);
    const p = [];
    for (const limit of [1, 5, 40]) {
      let h = H.createHistory(0, limit);
      let past = [];
      let present = 0;
      let future = [];
      let next = 1;
      for (let step = 0; step < 3000; step++) {
        const op = r();
        if (op < 0.5) {
          const v = r() < 0.05 ? present : next++;
          h = H.pushHistory(h, v);
          if (!Object.is(v, present)) { past.push(present); if (past.length > limit) past.shift(); present = v; future = []; }
        } else if (op < 0.75) {
          h = H.undoHistory(h);
          if (past.length) { future.unshift(present); present = past.pop(); }
        } else {
          h = H.redoHistory(h);
          if (future.length) { past.push(present); present = future.shift(); }
        }
        if (h.present !== present || h.past.join() !== past.join() || h.future.join() !== future.join()) {
          p.push(`limit ${limit}, step ${step}: stack differs from the model`);
          break;
        }
        if (H.canUndo(h) !== past.length > 0 || H.canRedo(h) !== future.length > 0) { p.push(`limit ${limit}: canUndo/canRedo wrong`); break; }
        if (h.past.length > limit) { p.push(`limit ${limit} exceeded`); break; }
      }
    }
    expect('push/undo/redo against a model stack (3 limits × 3000 random steps)', p);
  });

  // PlotterTool.tsx commitSnapshot/handleUpdateFigure (lines 184-191): record=true pushes the patched snapshot,
  // record=false overwrites `present`. usePlotCanvasPointer.ts moves with (patch, false) and ends with ({}, true).
  function pageModel(figure) {
    let h = H.createHistory({ traces: [], figure }, 40);
    return {
      update(patch, record = true) {
        const next = { ...h.present, figure: { ...h.present.figure, ...patch } };
        h = record ? H.pushHistory(h, next) : { ...h, present: next };
      },
      undo() { h = H.undoHistory(h); },
      get h() { return h; },
    };
  }
  const base = presets.createBaseFigure();

  await guard('F2 drag', () => {
    const m = pageModel({ ...base, legendOffset: { x: 0, y: 0 } });
    for (let k = 1; k <= 3; k++) m.update({ legendOffset: { x: 10 * k, y: 5 * k } }, false);
    m.update({}, true);
    const afterDrag = m.h.present.figure.legendOffset;
    m.undo();
    const back = m.h.present.figure.legendOffset;
    expectFail('F2', 'drag the legend, then one Undo returns it to where it was',
      [back.x === 0 && back.y === 0 ? '' : `after Undo the legend is at (${back.x}, ${back.y}); after the drag (${afterDrag.x}, ${afterDrag.y})`]);
    const c = pageModel(base);
    c.update({}, true);
    expectFail('F2', 'a click without movement adds no undo entry', [H.canUndo(c.h) ? 'an empty entry was pushed' : '']);
  });

  await guard('F3 view', () => {
    const m = pageModel(base);
    m.update({ xLim: [1, 2] }, true);
    expectFail('F3', 'a box zoom does not enter the document undo history', [H.canUndo(m.h) ? 'zoom pushed a document undo entry' : '']);
  });

  // B2a: the same three cases on the engine's gesture API (lib/plotter/session.ts). The page still calls the old
  // stack until B2b, so the page-model checks above stay XFAIL until B2b wires the page.
  await guard('B2 engine', () => {
    const start = () => S.createSession(S.createFigureState({ traces: [], figure: { ...base, legendOffset: { x: 0, y: 0 } }, cursors: { enabled: true, a: 0, b: 1 } }, 'f1'));
    let s = S.reduceSession(start(), { type: 'gestureBegin', label: S.dragLabel('legend') });
    for (let k = 1; k <= 3; k++) s = S.reduceSession(s, { type: 'gestureUpdate', change: { legendOffset: { x: 10 * k, y: 5 * k } } });
    s = S.reduceSession(S.reduceSession(s, { type: 'gestureCommit' }), { type: 'undo' });
    const back = S.activeFigure(s).history.present.figure.legendOffset;
    expect('engine: drag the legend, then one Undo returns it to where it was (F2)',
      [back.x === 0 && back.y === 0 ? '' : `after Undo the legend is at (${back.x}, ${back.y})`,
        s.feedback?.label?.key === 'plotter.edit.moveLegend' ? '' : 'Undo did not report the label']);
    const c = S.reduceSession(S.reduceSession(start(), { type: 'gestureBegin', label: S.dragLabel('legend') }), { type: 'gestureCommit' });
    expect('engine: a click without movement adds no undo entry (F2)', [S.activeFigure(c).history.past.length ? 'an empty entry was pushed' : '']);
    const z = S.reduceSession(start(), { type: 'edit', label: { key: 'zoom' }, change: { xLim: [1, 2] } });
    const zf = S.activeFigure(z);
    expect('engine: a box zoom does not enter the document undo history (F3)',
      [zf.history.past.length ? 'zoom pushed a document undo entry' : '', zf.zoom.entries.length === 2 ? '' : 'no zoom history entry']);
  });

  section('transforms');
  await guard('transforms', () => {
    const r = rng(202);
    const n = 5000;
    const x = Float64Array.from({ length: n }, (_, i) => i * 1e-6);
    const ys = [0, 1, 2, 3].map(() => Float64Array.from({ length: n }, () => r() * 2 - 1));
    const copies = ys.map((y) => Float64Array.from(y));
    const cfg = (id, extra) => ({ id, datasetId: 'd', channelId: id, label: id, unit: 'V', visible: true, color: '#000000', lineWidth: 1, lineStyle: 'solid', marker: 'none', markerSize: 3, opacity: 1, yAxis: 'left', subplot: 0, ...extra });
    const traces = [
      { config: cfg('a', {}), x, y: ys[0], kind: 'analog', runLabel: 'r' },
      { config: cfg('b', { yGain: 2.5, yOffset: -0.25 }), x, y: ys[1], kind: 'analog', runLabel: 'r' },
      { config: cfg('c', { visible: false, yGain: 3 }), x, y: ys[2], kind: 'analog', runLabel: 'r' },
      { config: cfg('d', { xOffset: 3e-6, yOffset: 1 }), x, y: ys[3], kind: 'analog', runLabel: 'r' },
      { config: cfg('e', {}), x, y: ys[0], kind: 'digital', runLabel: 'r' },
    ];
    const p = [];
    for (const wf of [0, 0.5]) {
      const out = layout.applyTraceTransforms(traces, { waterfallOffset: wf });
      let rank = 0;
      traces.forEach((tr, k) => {
        const c = tr.config;
        if (tr.kind !== 'analog') { if (out[k] !== tr) p.push(`wf ${wf}: digital trace changed`); return; }
        const rk = c.visible ? rank++ : 0;
        const gain = c.yGain ?? 1;
        const off = (c.yOffset ?? 0) + (c.visible ? rk * wf : 0);
        const xo = c.xOffset ?? 0;
        for (let i = 0; i < n; i++) {
          const wantY = tr.y[i] * gain + off;
          const wantX = x[i] + xo;
          if (rel(out[k].y[i], wantY) > 1e-15 || rel(out[k].x[i], wantX) > 1e-15) { p.push(`wf ${wf}, trace ${c.id}, sample ${i}: (${out[k].x[i]}, ${out[k].y[i]}) not (${wantX}, ${wantY})`); break; }
        }
        if (gain === 1 && off === 0 && xo === 0 && out[k] !== tr) p.push(`wf ${wf}: untransformed trace ${c.id} copied`);
      });
    }
    ys.forEach((y, k) => { if (y.some((v, i) => v !== copies[k][i])) p.push(`source array ${k} was changed`); });
    expect('gain, offset, X offset and waterfall against a materialised copy; sources untouched', p);
  });

  section('pyramid');
  await guard('pyramid', () => {
    const r = rng(303);
    const p = [];
    let queries = 0;
    for (const [n, uniform] of [[200_000, true], [131_071, false], [1_000_003, true]]) {
      const y = new Float64Array(n);
      for (let i = 0; i < n; i++) y[i] = Math.sin(i / 300) + 0.1 * (r() - 0.5) + (r() < 1e-4 ? (r() - 0.5) * 20 : 0);
      const x = new Float64Array(n);
      for (let i = 1; i < n; i++) x[i] = x[i - 1] + (uniform ? 1e-6 : 1e-6 * (0.2 + r()));
      const pyramid = pyr.getOrBuildPyramid(y);
      // Every level's buckets hold the exact min/max (and their indices) of their samples.
      for (const lvl of pyramid.levels) {
        for (let t = 0; t < 50; t++) {
          const k = Math.floor(r() * lvl.minY.length);
          let lo = Infinity, hi = -Infinity;
          for (let i = k * lvl.stride; i < Math.min(n, (k + 1) * lvl.stride); i++) { lo = Math.min(lo, y[i]); hi = Math.max(hi, y[i]); }
          if (lvl.minY[k] !== lo || lvl.maxY[k] !== hi || y[lvl.minIdx[k]] !== lo || y[lvl.maxIdx[k]] !== hi) { p.push(`n ${n}: level stride ${lvl.stride} bucket ${k} wrong`); break; }
        }
      }
      for (let q = 0; q < 60; q++) {
        const a = x[Math.floor(r() * n * 0.9)];
        const b = a + (x[n - 1] - a) * (0.05 + 0.95 * r());
        const target = 64 + Math.floor(r() * 2000);
        const res = pyr.decimateWithPyramid(x, y, a, b, target);
        // The query's own arithmetic, from pyramid.ts decimateWithPyramid.
        let lo0 = 0, hi0 = n;
        while (lo0 < hi0) { const mid = (lo0 + hi0) >>> 1; if (x[mid] < a) lo0 = mid + 1; else hi0 = mid; }
        let lo1 = 0, hi1 = n;
        while (lo1 < hi1) { const mid = (lo1 + hi1) >>> 1; if (x[mid] <= b) lo1 = mid + 1; else hi1 = mid; }
        const start = Math.max(0, lo0 - 1);
        const end = Math.min(n - 1, lo1);
        const span = end - start + 1;
        const buckets = Math.max(64, Math.floor(target));
        if (span <= buckets * 2) { if (res) p.push(`n ${n}: decimated a window of ${span} samples for ${buckets} buckets`); continue; }
        let chosen = null;
        for (let l = pyramid.levels.length - 1; l >= 0; l--) if (pyramid.levels[l].stride <= (span / buckets) * 0.5) { chosen = pyramid.levels[l]; break; }
        if (!chosen) { if (res) p.push('result without a level'); continue; }
        if (!res) { p.push(`n ${n}: no result for span ${span}`); continue; }
        queries++;
        let j = 0;
        for (let bk = 0; bk < buckets; bk++) {
          const sIdx = start + Math.floor((bk * span) / buckets);
          const eIdx = Math.min(end, start + Math.floor(((bk + 1) * span) / buckets) - 1);
          if (eIdx < sIdx) continue;
          // The bucket covers whole pyramid cells: exact over that range, never inside [sIdx, eIdx] only.
          const s0 = Math.floor(sIdx / chosen.stride) * chosen.stride;
          const e0 = Math.min(n - 1, Math.min(chosen.minY.length - 1, Math.floor(eIdx / chosen.stride)) * chosen.stride + chosen.stride - 1);
          let lo = Infinity, hi = -Infinity, loI = -1, hiI = -1, inLo = Infinity, inHi = -Infinity;
          for (let i = s0; i <= e0; i++) {
            if (y[i] < lo) { lo = y[i]; loI = i; }
            if (y[i] > hi) { hi = y[i]; hiI = i; }
            if (i >= sIdx && i <= eIdx) { inLo = Math.min(inLo, y[i]); inHi = Math.max(inHi, y[i]); }
          }
          const want = loI <= hiI ? [x[loI], lo, x[hiI], hi] : [x[hiI], hi, x[loI], lo];
          const got = [res.xs[j], res.ys[j], res.xs[j + 1], res.ys[j + 1]];
          if (want.some((v, k) => v !== got[k])) { p.push(`n ${n}, query ${q}, bucket ${bk}: got ${got.join(',')}, brute force ${want.join(',')}`); break; }
          if (lo > inLo || hi < inHi) { p.push(`n ${n}, query ${q}, bucket ${bk}: envelope misses a sample`); break; }
          j += 2;
        }
        if (j !== res.xs.length) p.push(`n ${n}, query ${q}: ${res.xs.length} points, expected ${j}`);
        if (p.length > 3) break;
      }
    }
    expect('level buckets and decimated windows against brute-force min/max', p, `${queries} windows on 3 series`);
  });

  section('FFT handoff (F39)');
  await guard('handoff', () => {
    const store = new Map();
    globalThis.window = { sessionStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) } };
    // FftTool.tsx (lines 117-150) rebuilds time as i / sampleRateHz from the payload's samples.
    const consumeAsFft = () => {
      const pl = handoff.consumeFftHandoff(true);
      return pl && { fs: pl.sampleRateHz, values: Float64Array.from(pl.samples), label: pl.sourceLabel, unit: pl.unit };
    };
    const p = [];
    const sig = (t) => Math.sin(2 * Math.PI * 1e3 * t) + 0.3 * Math.sin(2 * Math.PI * 7e3 * t);
    {
      const n = 4096, dt = 1e-5;
      const x = Float64Array.from({ length: n }, (_, i) => i * dt);
      const y = x.map(sig);
      const res = handoff.saveFftHandoff({ x, y, xUnit: 's', sourceLabel: 'V(out)', unit: 'V' });
      const got = consumeAsFft();
      if (!res.ok || !got) p.push('uniform: not stored');
      else {
        if (rel(got.fs, 1 / dt) > 1e-9) p.push(`uniform: fs ${got.fs}, wanted ${1 / dt}`);
        if (got.values.length !== n || got.values.some((v, i) => v !== y[i])) p.push('uniform: samples changed');
        if (got.label !== 'V(out)' || got.unit !== 'V') p.push('uniform: label or unit lost');
        if (consumeAsFft() !== null) p.push('payload not cleared after reading');
      }
    }
    {
      const n = 2000, dtUs = 0.5;
      const x = Float64Array.from({ length: n }, (_, i) => i * dtUs);
      const y = x.map((t) => sig(t * 1e-6));
      handoff.saveFftHandoff({ x, y, xUnit: 'us', sourceLabel: 'a', unit: 'A', rangeMin: 100, rangeMax: 600 });
      const got = consumeAsFft();
      const want = Math.round((600 - 100) / dtUs) + 1;
      if (!got || rel(got.fs, 1e6 / dtUs) > 1e-9 || got.values.length !== want) p.push(`µs range: fs ${got?.fs}, ${got?.values.length} samples, wanted ${1e6 / dtUs} and ${want}`);
    }
    {
      const r = rng(404);
      const n = 20_000;
      const x = new Float64Array(n);
      for (let i = 1; i < n; i++) x[i] = x[i - 1] + 1e-6 * (0.5 + r());
      const y = x.map(sig);
      handoff.saveFftHandoff({ x, y, xUnit: 's', sourceLabel: 'nu', unit: 'V' });
      const got = consumeAsFft();
      let worst = 0;
      if (got) for (let i = 0; i < got.values.length; i++) worst = Math.max(worst, Math.abs(got.values[i] - sig(i / got.fs)));
      if (!got || worst > 2e-3) p.push(`non-uniform: resampled values off by ${worst} from the signal`);
    }
    {
      const n = 1_000_000, dt = 1e-7;
      const x = Float64Array.from({ length: n }, (_, i) => i * dt);
      const y = x.map(sig);
      handoff.saveFftHandoff({ x, y, xUnit: 's', sourceLabel: 'big', unit: 'V' });
      const got = consumeAsFft();
      let worst = 0;
      if (got) for (let i = 0; i < got.values.length; i += 97) worst = Math.max(worst, Math.abs(got.values[i] - sig(i / got.fs)));
      if (!got || got.values.length !== 65536 || worst > 1e-6) p.push(`1M samples: ${got?.values.length} samples (wanted 65536), off by ${worst}`);
    }
    {
      const res = handoff.saveFftHandoff({ x: new Float64Array(5), y: new Float64Array(5), xUnit: 's', sourceLabel: 's', unit: 'V' });
      if (res.ok) p.push('5 samples accepted');
    }
    delete globalThis.window;
    expect('plotter → FFT handoff round trip as FftTool reads it (uniform, µs range, non-uniform, 1M capped, too short)', p);
  });
}
