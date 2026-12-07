// Engine checks: the undo stack and the drag gesture as the page drives it (F2, F3), draw-time trace transforms
// (P2c) against a materialised copy, zoomed auto-Y against brute force, and the FFT handoff (F39, O1d-1) as FftTool reads it.
// The pyramid itself is checked by check-draw.mjs.

import * as importedHandoff from '../../../lib/waveforms/handoff.ts';
import * as importedChannel from '../../../lib/waveforms/fftChannel.ts';
import * as importedHistory from '../../../lib/plotter/history.ts';
import * as importedLayout from '../../../lib/plotter/layout.ts';
import * as importedPresets from '../../../lib/plotter/presets.ts';
import * as importedTraceData from '../../../lib/plotter/traceData.ts';
import * as importedTimeAxis from '../../../lib/plotter/data/timeAxis.ts';
import * as importedSession from '../../../lib/plotter/session.ts';
import * as importedResolve from '../../../lib/plotter/traceResolve.ts';
import * as importedSelect from '../../../lib/plotter/select.ts';
import * as importedUndoLabels from '../../../lib/plotter/undoLabels.ts';
import { expect, guard, rel, rng, section } from './lib.mjs';

const H = importedHistory.default ?? importedHistory;
const layout = importedLayout.default ?? importedLayout;
const TD = importedTraceData.default ?? importedTraceData;
const TA = importedTimeAxis.default ?? importedTimeAxis;
const handoff = importedHandoff.default ?? importedHandoff;
const channel = importedChannel.default ?? importedChannel;
const presets = importedPresets.default ?? importedPresets;
const S = importedSession.default ?? importedSession;
const UL = importedUndoLabels.default ?? importedUndoLabels;
const TR = importedResolve.default ?? importedResolve;
const SEL = importedSelect.default ?? importedSelect;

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

  // The page's calls since B2b (components/Plotter/usePlotterSession.ts, usePlotCanvasPointer.ts): pointer-down on
  // an item opens a gesture labelled by `gestureLabel`, each move is `gestureUpdate`, pointer-up `gestureCommit`; a box
  // zoom is an `edit` labelled by `figurePatchLabel` whose patch holds only view fields; Ctrl+Z is `undo`.
  function pageModel(figure) {
    let s = S.createSession(S.createFigureState({ traces: [], figure, cursors: { enabled: true, a: 0, b: 1 } }, 'f1'));
    const fig = () => S.activeFigure(s);
    return {
      down(kind, id = null) { s = S.reduceSession(s, { type: 'gestureBegin', label: UL.gestureLabel(kind, id, S.figureForRender(fig())) }); },
      move(patch) { s = S.reduceSession(s, { type: 'gestureUpdate', change: patch }); },
      up() { s = S.reduceSession(s, { type: 'gestureCommit' }); },
      edit(patch) { s = S.reduceSession(s, { type: 'edit', label: UL.figurePatchLabel(S.figureForRender(fig()), patch), change: patch }); },
      undo() { s = S.reduceSession(s, { type: 'undo' }); },
      get fig() { return fig(); },
      get session() { return s; },
    };
  }
  const base = presets.createBaseFigure();

  await guard('F2 drag', () => {
    const m = pageModel({ ...base, legendOffset: { x: 0, y: 0 } });
    m.down('legend');
    for (let k = 1; k <= 3; k++) m.move({ legendOffset: { x: 10 * k, y: 5 * k } });
    m.up();
    const afterDrag = m.fig.history.present.figure.legendOffset;
    m.undo();
    const back = m.fig.history.present.figure.legendOffset;
    expect('drag the legend, then one Undo returns it to where it was (F2, page calls)',
      [back.x === 0 && back.y === 0 ? '' : `after Undo the legend is at (${back.x}, ${back.y}); after the drag (${afterDrag.x}, ${afterDrag.y})`,
        m.session.feedback?.label?.key === 'plotter.edit.moveLegend' ? '' : `Undo reported ${JSON.stringify(m.session.feedback?.label)}`]);
    const c = pageModel(base);
    c.down('legend');
    c.up();
    expect('a click without movement adds no undo entry (F2, page calls)', [c.fig.history.past.length ? 'an empty entry was pushed' : '']);
  });

  await guard('F3 view', () => {
    const m = pageModel(base);
    m.edit({ xLim: [1, 2] });
    expect('a box zoom does not enter the document undo history (F3, page calls)',
      [m.fig.history.past.length ? 'zoom pushed a document undo entry' : '', m.fig.zoom.entries.length === 2 ? '' : 'no zoom history entry']);
  });

  await guard('B2 labels', () => {
    const f = { ...base, markers: [{ id: 'm1', x: 1, y: 1, traceId: null, label: 'M1', color: '#000', subplot: 0, yAxis: 'left' }], annotations: [], spans: [] };
    const cases = [
      [{ markers: [] }, 'plotter.edit.deleteItem', 'M1'],
      [{ markers: [...f.markers, { ...f.markers[0], id: 'm2', label: 'M2' }] }, 'plotter.edit.addMarker', 'M2'],
      [{ markers: [{ ...f.markers[0], x: 2 }] }, 'plotter.edit.editMarker', 'M1'],
      [{ legendOffset: { x: 3, y: 4 } }, 'plotter.edit.moveLegend', undefined],
      [{ homeXLim: [0, 1], xLim: null }, 'plotter.edit.setLimits', undefined],
      [{ showGrid: false }, 'plotter.edit.figure', undefined],
    ];
    const p = [];
    for (const [patch, key, name] of cases) {
      const l = UL.figurePatchLabel(f, patch);
      if (l.key !== key || (name !== undefined && l.params?.name !== name)) p.push(`${JSON.stringify(patch).slice(0, 40)} → ${JSON.stringify(l)}`);
    }
    const flash = UL.changedCanvasItems(f, { ...f, markers: [{ ...f.markers[0], x: 2 }] });
    if (flash.length !== 1 || flash[0].id !== 'm1') p.push(`changed items ${JSON.stringify(flash)}`);
    expect('undo labels of the page’s figure patches and the items an Undo flashes', p);
  });

  section('zoomed auto-Y from the pyramid (F7)');
  await guard('window min/max', () => {
    // gen-1M-2ch-like: 1M samples per channel, a sine with noise and rare spikes, the second channel with NaN,
    // +-Infinity and a non-uniform time axis; windows from 1 sample to the whole record, on linear and log axes.
    const r = rng(404);
    const p = [];
    const n = 1_000_000;
    let queries = 0, fromPyramid = 0;
    for (const ch of [0, 1]) {
      const y = new Float64Array(n);
      const x = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        y[i] = (ch ? 0.4 : 0) + Math.sin(i / 2000 + ch) + 0.05 * (r() - 0.5) + (r() < 1e-4 ? (r() - 0.5) * 20 : 0);
        if (ch && r() < 2e-5) y[i] = r() < 0.5 ? Number.NaN : (r() < 0.5 ? Infinity : -Infinity);
        if (i) x[i] = x[i - 1] + (ch ? 1e-6 * (0.2 + r()) : 1e-6);
      }
      const tr = { config: { id: `w${ch}` }, x, y, kind: 'analog', runLabel: 'r' };
      for (let q = 0; q < 200; q++) {
        const span = x[n - 1] * (q < 20 ? r() * 1e-5 : q < 40 ? 1 : r());
        const a = q % 37 === 0 ? -1 : x[0] + (x[n - 1] - span) * r();
        const b = q % 41 === 0 ? x[n - 1] + 1 : a + span;
        for (const pos of [false, true]) {
          let lo = Infinity, hi = -Infinity;
          for (let i = 0; i < n; i++) {
            const yv = y[i];
            if (!Number.isFinite(yv) || x[i] < a || x[i] > b || (pos && yv <= 0)) continue;
            if (yv < lo) lo = yv;
            if (yv > hi) hi = yv;
          }
          // The page's query (traceData.traceWindowY → data/draw.windowMinMax); NaN where brute force found nothing.
          const got = TD.traceWindowY(tr, a, b, pos);
          queries++;
          if (lo === Infinity) { lo = Number.NaN; hi = Number.NaN; }
          else fromPyramid++;
          if (!Object.is(got.min, lo) || !Object.is(got.max, hi)) p.push(`ch ${ch}, query ${q}, ${pos ? 'log' : 'linear'}: got ${got.min}..${got.max}, brute force ${lo}..${hi}`);
          if (p.length > 3) break;
        }
      }
    }
    expect('window min/max from the pyramid equals brute force (linear and log axes)', p, `${queries} windows, ${fromPyramid} with samples inside`);
  });

  section('draw-time transforms and stable traces (F5, F6)');
  await guard('trace resolver', () => {
    const r = rng(505);
    const p = [];
    const n = 4000;
    const x = Float64Array.from({ length: n }, (_, i) => i * 1e-6);
    const chans = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id, unit: 'V', kind: 'analog', precision: 'f64', values: Float64Array.from({ length: n }, () => r() * 2 - 1) }));
    chans.push({ id: 'e', name: 'e', unit: '', kind: 'digital', precision: 'f64', values: new Float64Array(n), digital: { times: new Float64Array([0]), values: ['0'], width: 1, radix: 'bin' } });
    const copies = chans.map((c) => Float64Array.from(c.values));
    // The page's dataset: a uniform time axis (no X array) and the channels' values as stored.
    const time = TA.detectTimeAxis(x);
    if (time.kind !== 'uniform') p.push(`time axis ${time.kind}, want uniform`);
    const datasets = [{ id: 'd', time, channels: chans, runLabel: 'r', xUnit: 's' }];
    const cfg = (id, extra) => ({ id, datasetId: 'd', channelId: id, label: id, unit: 'V', visible: true, color: '#000000', lineWidth: 1, yAxis: 'left', subplot: 0, ...extra });
    let traces = [cfg('a', {}), cfg('b', { yGain: 2.5, yOffset: -0.25 }), cfg('c', { visible: false, yGain: 3 }), cfg('d', { xOffset: 3e-6, yOffset: 1 }), cfg('e', {})];
    const res = new TR.TraceResolver();
    const same = (got, wf) => {
      if (got.length !== traces.length) return p.push(`wf ${wf}: ${got.length} traces, want ${traces.length}`);
      let rank = 0;
      traces.forEach((c, k) => {
        const g = got[k];
        const ch = chans.find((q) => q.id === c.channelId);
        if (g.config !== c || g.kind !== ch.kind || g.digital !== ch.digital || g.axis !== time || g.values !== ch.values) p.push(`wf ${wf}: trace ${k} fields differ`);
        const analog = ch.kind === 'analog';
        const rk = analog && c.visible ? rank++ : 0;
        const gain = analog ? (c.yGain ?? 1) : 1;
        const off = analog ? (c.yOffset ?? 0) + (c.visible ? rk * wf : 0) : 0;
        const xo = analog ? (c.xOffset ?? 0) : 0;
        const t = g.transform;
        if (t.gain !== gain || t.offset !== off || t.xOffset !== xo) p.push(`wf ${wf}: trace ${k} transform ${JSON.stringify(t)}`);
        // The materialised copy (what analyses read) and the per-sample helpers (hover, readouts) against the formula.
        for (let i = 0; i < n; i++) {
          const wantY = ch.values[i] * gain + off;
          const wantX = TA.timeAt(time, i) + xo;
          if (g.y[i] !== wantY || g.x[i] !== wantX || TD.traceValueAt(g, i) !== wantY || TD.traceTimeAt(g, i) !== wantX) { p.push(`wf ${wf}: trace ${k} sample ${i} differs`); break; }
        }
        if (gain === 1 && off === 0 && g.y !== ch.values) p.push(`wf ${wf}: trace ${k} Y copied without a transform`);
      });
    };
    for (const wf of [0, 0.5]) {
      const first = res.resolve(datasets, traces, wf);
      same(first, wf);
      const again = res.resolve(datasets, [...traces], wf);
      if (again !== first) p.push(`wf ${wf}: unchanged inputs gave a new array`);
    }
    // One trace's colour changes: only its object is new; its materialised copy is the cached one.
    const before = res.resolve(datasets, traces, 0.5);
    const yBefore = before[1].y;
    traces = traces.map((c) => (c.id === 'b' ? { ...c, color: '#ff0000' } : c));
    const after = res.resolve(datasets, traces, 0.5);
    same(after, 0.5);
    after.forEach((tr, k) => {
      if (k === 1) { if (tr === before[k] || tr.y !== yBefore) p.push('recoloured trace: object kept or copy recomputed'); }
      else if (tr !== before[k]) p.push(`trace ${k}: new object though its inputs did not change`);
    });
    // A gain change makes a new trace object for that trace only; its X copy is shared.
    traces = traces.map((c) => (c.id === 'd' ? { ...c, yGain: 2 } : c));
    const gained = res.resolve(datasets, traces, 0.5);
    same(gained, 0.5);
    if (gained[3] === after[3]) p.push('gain change kept the trace object');
    if (gained[3].x !== after[3].x) p.push('X offset copy rebuilt for a Y change');
    if (gained[1] !== after[1]) p.push('another trace changed with the gain');
    chans.forEach((c, k) => { if (c.values.some((v, i) => v !== copies[k][i])) p.push(`source array ${k} was changed`); });
    expect('transforms at draw time equal a materialised copy; sources untouched; objects kept until their own inputs change', p);
  });

  section('order statistics (P1b)');
  await guard('quantiles by selection', () => {
    // Statistics and measurements take percentiles and medians by quickselect instead of a sort: every value must be
    // the one the typed sort puts at that index (sorted, reversed, two-valued, constant, organ-pipe, random, short).
    const r = rng(611);
    const p = [];
    const ps = [0, 0.05, 0.25, 0.5, 0.75, 0.95, 1, 0.333];
    const shapes = {
      random: (i, n) => r(), sorted: (i) => i, reversed: (i, n) => n - i, twoValued: () => (r() < 0.5 ? 0 : 1),
      constant: () => 3, organ: (i, n) => Math.min(i, n - i), fewValues: () => Math.floor(r() * 4), signedZero: () => (r() < 0.5 ? -0 : 0),
    };
    let cases = 0;
    for (const [name, f] of Object.entries(shapes)) {
      for (const n of [1, 2, 3, 7, 24, 25, 100, 1001, 65537]) {
        const a = Float64Array.from({ length: n }, (_, i) => f(i, n));
        const sorted = a.slice().sort();
        const want = ps.map((q) => { const at = q * (n - 1), lo = Math.floor(at), hi = Math.ceil(at); return lo === hi ? sorted[lo] : sorted[lo] * (1 - (at - lo)) + sorted[hi] * (at - lo); });
        const got = SEL.quantiles(a.slice(), ps);
        cases++;
        // -0 and 0 may trade places (they print the same), so compare with ===.
        got.forEach((g, k) => { if (!(g === want[k])) p.push(`${name} n=${n} p=${ps[k]}: ${g} instead of ${want[k]}`); });
        const k = Math.floor(n / 2);
        const b = a.slice();
        const v = SEL.selectKth(b, k);
        if (v !== sorted[k]) p.push(`${name} n=${n}: selectKth ${v} instead of ${sorted[k]}`);
        for (let i = 0; i < n; i++) if (i < k ? b[i] > v : i > k ? b[i] < v : false) { p.push(`${name} n=${n}: not partitioned at ${i}`); break; }
      }
    }
    expect('quickselect gives the order statistics of the typed sort', p.slice(0, 5), `${cases} arrays, ${ps.length} quantiles each, and the partition around the median`);
  });

  section('FFT handoff (F39, O1d-1)');
  await guard('handoff', () => {
    // The payload as the data core builds it (fftHandoffSteps), through the FFT tool's checks (checkHandoffPayload and
    // the sliced scan) as a structured clone, the way it travels between tabs.
    const send = (x, y, xUnit, opts = {}) => {
      let i0 = 0;
      let i1 = x.length;
      if (opts.lo !== undefined) while (i0 < i1 && x[i0] < opts.lo) i0++;
      if (opts.hi !== undefined) while (i1 > i0 && x[i1 - 1] > opts.hi) i1--;
      return handoff.buildFftHandoff({ values: y, i0, i1, xAt: (i) => x[i], uniform: opts.uniform ?? true, gain: 1, offset: 0, xUnit, sourceLabel: opts.label ?? 'V(out)', unit: opts.unit ?? 'V', reduceTo: opts.reduceTo ?? null });
    };
    const consumeAsFft = (res) => {
      const pl = res.ok ? channel.checkHandoffFull(structuredClone(res.payload)) : null;
      return pl && { fs: pl.sampleRateHz, values: pl.values, label: pl.sourceLabel, unit: pl.unit, reduction: pl.reduction };
    };
    const p = [];
    const sig = (t) => Math.sin(2 * Math.PI * 1e3 * t) + 0.3 * Math.sin(2 * Math.PI * 7e3 * t);
    {
      const n = 4096, dt = 1e-5;
      const x = Float64Array.from({ length: n }, (_, i) => i * dt);
      const y = x.map(sig);
      const got = consumeAsFft(send(x, y, 's'));
      if (!got) p.push('uniform: not received');
      else {
        if (rel(got.fs, 1 / dt) > 1e-9) p.push(`uniform: fs ${got.fs}, wanted ${1 / dt}`);
        if (got.values.length !== n || got.values.some((v, i) => v !== y[i])) p.push('uniform: samples changed');
        if (got.label !== 'V(out)' || got.unit !== 'V' || got.reduction.kind !== 'none') p.push('uniform: label, unit or reduction lost');
      }
    }
    {
      const n = 2000, dtUs = 0.5;
      const x = Float64Array.from({ length: n }, (_, i) => i * dtUs);
      const y = x.map((t) => sig(t * 1e-6));
      const got = consumeAsFft(send(x, y, 'us', { lo: 100, hi: 600, label: 'a', unit: 'A' }));
      const want = Math.round((600 - 100) / dtUs) + 1;
      if (!got || rel(got.fs, 1e6 / dtUs) > 1e-9 || got.values.length !== want) p.push(`µs range: fs ${got?.fs}, ${got?.values.length} samples, wanted ${1e6 / dtUs} and ${want}`);
    }
    {
      const r = rng(404);
      const n = 20_000;
      const x = new Float64Array(n);
      for (let i = 1; i < n; i++) x[i] = x[i - 1] + 1e-6 * (0.5 + r());
      const y = x.map(sig);
      const got = consumeAsFft(send(x, y, 's', { uniform: false, label: 'nu' }));
      let worst = 0;
      if (got) for (let i = 0; i < got.values.length; i++) worst = Math.max(worst, Math.abs(got.values[i] - sig(i / got.fs)));
      if (!got || got.values.length !== n || got.reduction.kind !== 'resampled' || worst > 2e-3) p.push(`non-uniform: ${got?.values.length} samples (${got?.reduction.kind}), resampled values off by ${worst} from the signal`);
    }
    {
      // 1 M samples (over the old 65 536 cap) arrive every one; reduced to 65 536, the 1 kHz and 7 kHz tones keep their
      // values (the anti-alias filter passes them) and a 4.9 MHz tone (above the new Nyquist, 312.5 kHz) leaves nothing.
      const n = 1_000_000, dt = 1e-7;
      const x = Float64Array.from({ length: n }, (_, i) => i * dt);
      const y = x.map(sig);
      const whole = consumeAsFft(send(x, y, 's', { label: 'big' }));
      if (!whole || whole.values.length !== n || whole.values.some((v, i) => v !== y[i])) p.push(`1M samples: ${whole?.values.length} arrived (wanted every one unchanged)`);
      const yh = x.map((t) => sig(t) + 0.5 * Math.sin(2 * Math.PI * 4.9e6 * t));
      const red = consumeAsFft(send(x, yh, 's', { label: 'big', reduceTo: 65_536 }));
      let worst = 0;
      if (red) for (let i = Math.floor(red.values.length * 0.05); i < red.values.length * 0.95; i += 7) worst = Math.max(worst, Math.abs(red.values[i] - sig(i / red.fs)));
      if (!red || red.values.length > 65_536 || red.reduction.kind !== 'decimated' || worst > 2e-3) p.push(`1M reduced: ${red?.values.length} samples (${red?.reduction.kind} ×${red?.reduction.factor}), off by ${worst} from the in-band signal`);
    }
    {
      const res = send(new Float64Array(5).map((_, i) => i), new Float64Array(5), 's');
      if (res.ok) p.push('5 samples accepted');
    }
    expect('plotter → FFT handoff round trip as FftTool reads it (uniform, µs range, non-uniform, 1M whole and reduced without alias, too short)', p);
  });
}
