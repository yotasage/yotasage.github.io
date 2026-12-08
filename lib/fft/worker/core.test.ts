import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MessageChannel } from 'node:worker_threads';
import { FftCore, JobQueue, resultWire, seriesOf, seriesView } from './core';
import { buildPlotSpec, layoutPlot, snapHoverPoint } from '../plot/engine';
import { spectrumY } from '../plot/spectrumY';
import { checkRequest } from './protocol';
import { createDefaultSetup, analyzeDataset } from '../metrics/analyze';
import { spectrumCounter } from '../metrics/spectrumStage';
import { drain } from '../dsp/progress';
import { spectrumFromWire } from '../dsp/spectrum';
import type { ParsedDataset, Setup, SignalDef } from '../types';

function record(n: number, fs = 1e8): Float64Array {
  const d = new Float64Array(n);
  let seed = 7;
  for (let i = 0; i < n; i++) {
    seed = (seed * 1103515245 + 12345) >>> 0;
    d[i] = 0.4 * Math.sin((2 * Math.PI * 1.234e6 * i) / fs) + 0.01 * Math.sin((2 * Math.PI * 2.468e6 * i) / fs) + 1e-4 * (seed / 2 ** 32 - 0.5);
  }
  return d;
}

function dataset(n: number, withTime = false): ParsedDataset {
  const cols = [{ index: 0, name: 'a', unit: 'V', kind: 'float' as const, min: -1, max: 1, nonFiniteCount: 0, isMonotonic: false }];
  const data = [record(n)];
  if (withTime) {
    const t = new Float64Array(n);
    for (let i = 0; i < n; i++) t[i] = 2.5e-3 + i * 1e-8;
    cols.unshift({ index: 0, name: 'Time', unit: 's', kind: 'float', min: 0, max: 1, nonFiniteCount: 0, isMonotonic: true });
    cols[1] = { ...cols[1], index: 1 };
    data.unshift(t);
  }
  return {
    id: 'd', name: 'd', format: 'csv', rows: n, columns: cols, data,
    defaultTimeCol: withTime ? 0 : null, defaultSigACol: withTime ? 1 : 0, defaultSigBCol: null, defaultKind: 'single',
    defaultFs: 1e8, defaultFullScale: 1, defaultBits: null, defaultBand: null,
  };
}
const SIG: SignalDef = { kind: 'single', timeCol: null, colA: 0, colB: null, gain: 1, offset: 0, unit: 'V' };

function welch(n: number, over: Partial<Setup> = {}): Setup {
  return createDefaultSetup({ fs: 1e8, n, estimator: 'welch', welchSegments: 16, welchOverlap: 0.5, fullScale: 1, bits: null, ...over });
}

describe('FFT worker protocol (P1a): checkRequest', () => {
  const ds = dataset(64);
  const good = { t: 'analyse', job: 3, panel: 'main', key: 1, signal: SIG, setup: createDefaultSetup() };

  it('accepts the requests the page sends', () => {
    assert.equal(checkRequest(good)?.t, 'analyse');
    assert.equal(checkRequest({ t: 'open', key: 4, ds })?.t, 'open');
    assert.equal(checkRequest({ t: 'cancel', job: 9 })?.t, 'cancel');
    assert.equal(checkRequest({ t: 'series', req: 1, panel: 'main', unit: 'dBFS', scale: 'tone', view: { f1: 10, f2: 1e6, log: true }, columns: 800 })?.t, 'series');
    assert.equal(checkRequest({ t: 'query', req: 1, panel: 'main', f: 5e3, unit: 'asd', scale: 'noise', view: null, columns: 1 })?.t, 'query');
    assert.equal(checkRequest({ t: 'bandPower', req: 2, panel: 'compare:x', f1: 0, f2: 1e3 })?.t, 'bandPower');
    assert.equal(checkRequest({ t: 'receive', hello: true, take: 'abc_9-Z' })?.t, 'receive');
  });

  it('refuses hostile messages', () => {
    const bad: unknown[] = [
      null, 42, 'analyse', [], { t: 'nope' }, { t: 'analyse' },
      { ...good, job: -1 }, { ...good, job: 1.5 }, { ...good, job: Number.NaN }, { ...good, key: '1' },
      { ...good, panel: '../x' }, { ...good, panel: 'p'.repeat(65) }, { ...good, setup: null }, { ...good, setup: [] },
      { ...good, signal: { ...SIG, gain: Infinity } }, { ...good, signal: { ...SIG, kind: 'evil' } }, { ...good, signal: { ...SIG, colA: 1e9 } },
      { t: 'open', key: 1, ds: { ...ds, rows: 65 } },
      { t: 'open', key: 1, ds: { ...ds, data: [new Int32Array(64)] } },
      { t: 'open', key: 1, ds: { ...ds, data: [] } },
      { t: 'open', key: 1, ds: { ...ds, rows: 2 ** 40 } },
      { t: 'open', key: 1, ds: { ...ds, columns: [{ ...ds.columns[0], index: 5 }] } },
      { t: 'open', key: 1, ds: { ...ds, defaultSigACol: 3 } },
      { t: 'open', key: 1, ds: { ...ds, name: 'x'.repeat(5000) } },
      { t: 'open', key: 1, ds: Object.assign(Object.create({ polluted: true }), ds) },
      { t: 'series', req: 1, panel: 'main', unit: 'dBFS', scale: 'tone', view: { f1: 5, f2: 1, log: false }, columns: 10 },
      { t: 'series', req: 1, panel: 'main', unit: 'dBFS', scale: 'tone', view: { f1: 0, f2: 1, log: true }, columns: 10 },
      { t: 'series', req: 1, panel: 'main', unit: 'dBW', scale: 'tone', view: { f1: 0, f2: 1, log: false }, columns: 10 },
      { t: 'series', req: 1, panel: 'main', unit: 'dBFS', scale: 'tone', view: { f1: 0, f2: 1, log: false }, columns: 1e7 },
      { t: 'query', req: 1, panel: 'main', f: Number.NaN, unit: 'dBFS', scale: 'tone', view: null, columns: 1 },
      { t: 'bandPower', req: 1, panel: 'main', f1: 10, f2: 1 },
      { t: 'receive', hello: 1, take: null }, { t: 'receive', hello: true, take: 'a b' },
    ];
    for (const m of bad) assert.equal(checkRequest(m), null, JSON.stringify(m, (_k, v) => (ArrayBuffer.isView(v) ? `[${v.constructor.name}]` : v))?.slice(0, 120));
  });

  it('sanitises a setup and copies only known dataset fields', () => {
    const m = checkRequest({ ...good, setup: { ...createDefaultSetup(), welchOverlap: 5, extra: 'x' } });
    assert.ok(m && m.t === 'analyse');
    if (m.t === 'analyse') {
      assert.ok(m.setup.welchOverlap <= 0.9);
      assert.equal((m.setup as unknown as Record<string, unknown>).extra, undefined);
    }
    const o = checkRequest({ t: 'open', key: 1, ds: { ...ds, sneaky: 1 } });
    assert.ok(o && o.t === 'open' && !('sneaky' in o.ds));
  });
});

describe('FFT analysis core (P1a)', () => {
  it('a band change reuses the cached Welch spectrum and gives the uncached result (E48)', () => {
    const n = 1 << 20;
    const ds = dataset(n);
    const core = new FftCore();
    core.hold(1, ds);
    const a = welch(n);
    drain(core.analyse(1, 'main', SIG, a));
    const before = spectrumCounter.transforms;
    const b = { ...a, band: [1e5, 5e6] as [number, number] };
    const t0 = performance.now();
    const cached = drain(core.analyse(1, 'main', SIG, b));
    const ms = performance.now() - t0;
    assert.equal(spectrumCounter.transforms, before, 'no new FFT or Welch for a band change');
    const fresh = analyzeDataset(ds, SIG, b);
    const sinad = (r: typeof fresh) => r.metrics.find((x) => x.id === 'sinad')?.value;
    assert.equal(sinad(cached), sinad(fresh));
    assert.deepEqual(cached.conditions.bandHz, fresh.conditions.bandHz);
    assert.ok(ms < 1000, `band change took ${ms.toFixed(0)} ms`);
    // The harmonics count and a convention: no new transform either; a window, N or segments: a new one.
    const after = spectrumCounter.transforms;
    drain(core.analyse(1, 'main', SIG, { ...b, conventions: { ...b.conventions, harmonicsCount: 4, snrExcludesHarmonics: false } }));
    assert.equal(spectrumCounter.transforms, after);
    drain(core.analyse(1, 'other', SIG, { ...b, welchSegments: 8 }));
    assert.ok(spectrumCounter.transforms > after);
    const k = spectrumCounter.transforms;
    drain(core.analyse(1, 'other', SIG, { ...b, window: 'hann' }));
    assert.equal(spectrumCounter.transforms, k + 1);
  });

  it('holds an evenly spaced time column as two numbers and gives the same result', () => {
    const ds = dataset(1 << 16, true);
    const sig = { ...SIG, timeCol: 0, colA: 1 };
    const core = new FftCore();
    core.hold(2, ds);
    const setup = createDefaultSetup({ fs: 1e8, n: 1 << 16, fullScale: 1 });
    const r = drain(core.analyse(2, 'main', sig, setup));
    const plain = analyzeDataset(ds, sig, setup);
    assert.equal(r.timeGrid.kind, plain.timeGrid.kind);
    assert.equal(r.timePlot.t.length, plain.timePlot.t.length);
    for (let i = 0; i < r.timePlot.t.length; i += 97) assert.ok(Math.abs(r.timePlot.t[i] - plain.timePlot.t[i]) < 1e-14, `t[${i}]`);
    assert.ok(Math.abs(r.timePlot.activeStartT - plain.timePlot.activeStartT) < 1e-14);
    assert.equal(r.metrics.find((x) => x.id === 'sinad')?.value, plain.metrics.find((x) => x.id === 'sinad')?.value);
  });

  it('series, query and band power read the panel\'s spectrum', () => {
    const n = 1 << 14;
    const core = new FftCore();
    core.hold(3, dataset(n));
    const r = drain(core.analyse(3, 'main', SIG, createDefaultSetup({ fs: 1e8, n, fullScale: 1, window: 'hann' })));
    const sp = r.spectrum;
    const bp = core.bandPower('main', 0, 1e9);
    assert.ok(bp);
    let sum = 0;
    for (const p of sp.power) sum += p;
    assert.ok(Math.abs((bp?.power ?? 0) - sum) <= 1e-12 * sum);
    const s = core.series('main', 'dBFS', 'tone', { f1: 0, f2: 5e7, log: false }, 300);
    assert.ok(s && !s.exact && s.hi.length === 300);
    let max = -Infinity;
    for (let k = 0; k < sp.dbfs.length; k++) max = Math.max(max, sp.dbfs[k]);
    assert.ok(Math.abs(Math.max(...(s?.hi ?? [])) - max) < 1e-9, 'peak-preserving');
    assert.strictEqual(core.series('main', 'dBFS', 'tone', { f1: 0, f2: 5e7, log: false }, 300), s, 'cached per view');
    const q = core.query('main', 1.234e6, 'dBFS', 'tone', { f1: 0, f2: 5e7, log: false }, 300);
    assert.ok(q && Math.abs(q.f - 1.234e6) <= sp.df / 2);
    assert.equal(q?.value, sp.dbfs[q?.bin ?? 0]);
    assert.ok(q?.peak && Math.abs((q.peak.value) - max) < 1e-9, 'the peak of the column that holds the tone');
  });

  it('posts one power array, transferred: the posted buffer is detached and the cache keeps its own (E33)', async () => {
    const n = 1 << 14;
    const core = new FftCore();
    core.hold(4, dataset(n));
    const r = drain(core.analyse(4, 'main', SIG, createDefaultSetup({ fs: 1e8, n, fullScale: 1 })));
    const { wire, transfer } = resultWire(r);
    assert.equal(transfer.length, 2);
    const ch = new MessageChannel();
    const got = new Promise<typeof wire>((resolve) => ch.port2.once('message', resolve));
    ch.port1.postMessage(wire, transfer);
    const back = await got;
    ch.port1.close();
    assert.equal(wire.spectrum.power.byteLength, 0, 'the posted power is detached');
    assert.equal(r.spectrum.power.length, n / 2 + 1, 'the core keeps its own');
    const view = spectrumFromWire(back.spectrum);
    assert.equal(Object.keys(back.spectrum).filter((k) => ArrayBuffer.isView((back.spectrum as unknown as Record<string, unknown>)[k])).length, 2, 'power and the mask only');
    for (const k of [0, 17, 2000]) {
      assert.equal(view.dbfs[k], r.spectrum.dbfs[k]);
      assert.equal(view.asd[k], r.spectrum.asd[k]);
      assert.equal(view.cumulativeNoiseRms[k], r.spectrum.cumulativeNoiseRms[k]);
      assert.equal(view.freqs[k], k * r.spectrum.df);
    }
  });
});

describe('FFT job queue (P1a, E34)', () => {
  function* counting(state: { steps: number }, total: number): Generator<void, number> {
    for (let i = 0; i < total; i++) {
      const t = performance.now();
      while (performance.now() - t < 1) {
        /* 1 ms of work */
      }
      state.steps++;
      yield;
    }
    return state.steps;
  }
  const turn = () => new Promise<void>((r) => setTimeout(r, 0));

  it('a newer job of the same panel cancels the running one at its next slice', async () => {
    const q = new JobQueue(turn, 8);
    const a = { steps: 0 };
    const b = { steps: 0 };
    const ends: string[] = [];
    let cancelledAt = -1;
    q.submit({ id: 1, panel: 'main', steps: counting(a, 400), done: () => ends.push('a done'), failed: () => ends.push('a failed'), cancelled: () => { cancelledAt = a.steps; ends.push('a cancelled'); } });
    await new Promise((r) => setTimeout(r, 30));
    const at = a.steps;
    await new Promise<void>((resolve) => {
      q.submit({ id: 2, panel: 'main', steps: counting(b, 5), done: () => { ends.push('b done'); resolve(); }, failed: () => ends.push('b failed'), cancelled: () => ends.push('b cancelled') });
    });
    assert.deepEqual(ends, ['a cancelled', 'b done']);
    assert.ok(cancelledAt - at <= 10, `a ran ${cancelledAt - at} more 1 ms steps after the newer job came`);
    assert.equal(b.steps, 5);
  });

  it('cancel(id) stops a job; other panels wait their turn', async () => {
    const q = new JobQueue(turn, 8);
    const a = { steps: 0 };
    const c = { steps: 0 };
    const ends: string[] = [];
    let done!: () => void;
    const finished = new Promise<void>((r) => (done = r));
    q.submit({ id: 1, panel: 'p1', steps: counting(a, 400), done: () => ends.push('a done'), failed: () => undefined, cancelled: () => ends.push('a cancelled') });
    q.submit({ id: 2, panel: 'p2', steps: counting(c, 3), done: () => { ends.push('c done'); done(); }, failed: () => undefined, cancelled: () => ends.push('c cancelled') });
    await new Promise((r) => setTimeout(r, 20));
    q.cancel(1);
    await finished;
    assert.deepEqual(ends, ['a cancelled', 'c done']);
    assert.ok(a.steps < 400);
  });
});

describe('FFT plot from the reduced series (P1b)', () => {
  const n = 1 << 14;
  const core = new FftCore();
  core.hold(4, dataset(n));
  const r = drain(core.analyse(4, 'main', SIG, createDefaultSetup({ fs: 1e8, n, fullScale: 1, window: 'hann' })));
  const page = { ...r, spectrum: spectrumFromWire(resultWire(r).wire.spectrum) };
  const opts = { yUnit: 'dBFS' as const, scale: 'tone' as const, xScale: 'linear' as const, themeId: 'mpl-grid' as const, showMarkers: true, showIdealFloor: true, showNoiseFloor: true };

  it('every bin when there are fewer bins than columns: the levels of spectrumY, its Y range without DC', () => {
    const view = seriesView(page, false);
    assert.ok(view);
    const s = seriesOf(page, 'dBFS', 'noise', view!, 1 << 14);
    const y = spectrumY(page, 'dBFS', 'noise').y;
    assert.ok(s.exact && s.x.length === y.length);
    let lo = Infinity;
    let hi = -Infinity;
    for (let k = 0; k < y.length; k++) {
      assert.ok(Math.abs(s.hi[k] - y[k]) <= 1e-9 * Math.max(1, Math.abs(y[k])), `bin ${k}`);
      if (k >= 1 && Number.isFinite(y[k])) {
        lo = Math.min(lo, y[k]);
        hi = Math.max(hi, y[k]);
      }
    }
    assert.ok(Math.abs(s.vmin - lo) < 1e-9 && Math.abs(s.vmax - hi) < 1e-9);
  });

  it('the spec drawn from the series has the limits, markers and floors of the one from every bin', () => {
    const view = seriesView(page, false)!;
    const red = seriesOf(page, 'dBFS', 'tone', view, 700);
    const full = buildPlotSpec(page, 'spectrum', opts);
    const fast = buildPlotSpec(page, 'spectrum', { ...opts, reduced: { main: red } });
    assert.deepEqual(fast.xLim, full.xLim);
    assert.deepEqual(fast.yLim, full.yLim);
    assert.deepEqual(fast.hLines, full.hLines);
    assert.equal(fast.markers.length, full.markers.length);
    fast.markers.forEach((m, i) => assert.ok(Math.abs(m.y - full.markers[i].y) < 1e-9 && m.x === full.markers[i].x, m.label));
    assert.equal(fast.yLabel, full.yLabel);
    assert.ok(fast.series[0].x.length <= 1400 && full.series[0].x.length === n / 2 + 1);
  });

  it("the hover reads the peak bin of the pointer's pixel column", () => {
    const view = seriesView(page, false)!;
    const layout = layoutPlot(buildPlotSpec(page, 'spectrum', { ...opts, reduced: { main: seriesOf(page, 'dBFS', 'tone', view, 700) } }), 760, 470);
    const px = layout.xToPx(1.234e6);
    const h = snapHoverPoint(layout, px, layout.axes.y + 20);
    const tone = page.tone.bin;
    assert.ok(h && Math.abs(h.snappedX - tone * page.spectrum.df) < 1e-6, `${h?.snappedX}`);
    const y = spectrumY(page, 'dBFS', 'tone').y;
    assert.ok(Math.abs((h?.snappedY ?? 0) - y[tone]) < 1e-9);
  });

  it('checkRequest takes a plot hint with an analysis and a file to read, and refuses bad ones', () => {
    const base = { t: 'analyse', job: 1, panel: 'main', key: 2, signal: SIG, setup: createDefaultSetup({}) };
    assert.deepEqual(checkRequest({ ...base, plot: { unit: 'dBV', scale: 'noise', log: true, columns: 900 } })?.t === 'analyse' && (checkRequest({ ...base, plot: { unit: 'dBV', scale: 'noise', log: true, columns: 900 } }) as { plot?: unknown }).plot, { unit: 'dBV', scale: 'noise', log: true, columns: 900 });
    for (const plot of [{ unit: 'dBW', scale: 'tone', log: false, columns: 9 }, { unit: 'dBFS', scale: 'tone', log: 'no', columns: 9 }, { unit: 'dBFS', scale: 'tone', log: false, columns: 0 }, [1]]) {
      assert.equal(checkRequest({ ...base, plot }), null, JSON.stringify(plot));
    }
    const file = new File([`t,v\n0,1\n`], 'a.csv');
    const read = { t: 'read', req: 3, key: 4, id: 'u', name: 'a.csv', file, companion: null, fix: { delimiter: ';', decimalComma: true, badLines: 'skip' } };
    assert.equal(checkRequest(read)?.t, 'read');
    for (const bad of [{ ...read, file: 'a.csv' }, { ...read, companion: {} }, { ...read, fix: { delimiter: '|' } }, { ...read, fix: { badLines: 'ignore' } }, { ...read, fix: null }, { ...read, req: -1 }]) {
      assert.equal(checkRequest(bad), null);
    }
    assert.deepEqual(checkRequest({ t: 'cancelRead', req: 3 }), { t: 'cancelRead', req: 3 });
  });
});
