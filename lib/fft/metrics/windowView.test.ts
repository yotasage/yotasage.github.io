// The window view on AnalysisResult and its plot specs: the "Window at f0" curve against the DFT bins it predicts,
// the time overlay against x[i] w[i - start] made here from generateWindow, Welch's segments against
// computeWelchSpectrum's loop, and the exporters drawing what the new views add.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createDefaultSetup, runAnalysis } from './analyze';
import { buildSpanView } from './windowView';
import { computeWelchSpectrum } from '../dsp/spectrum';
import { generateWindow } from '../../dsp/windows';
import { buildPlotSpec, type SpectrumPlotOptions } from '../plot/engine';
import { exportPlotMatplotlibZip, exportPlotSvg, exportPlotTikz } from '../plot/exporters';
import type { AnalysisResult, ResolvedWindowKind, Setup } from '../types';

function approx(actual: number, expected: number, tol: number, label: string): void {
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tol, `${label}: expected ${expected} ± ${tol}, got ${actual}`);
}

function gaussNoise(n: number, sigma: number, seed = 7): Float64Array {
  const out = new Float64Array(n);
  let s = seed >>> 0;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s + 0.5) / 4294967296;
  };
  for (let i = 0; i < n; i++) out[i] = sigma * Math.sqrt(-2 * Math.log(rand())) * Math.cos(2 * Math.PI * rand());
  return out;
}

function sine(n: number, cycles: number, recordN: number, amp = 0.9, noise = 1e-9, offset = 0): Float64Array {
  const x = gaussNoise(n, noise);
  for (let i = 0; i < n; i++) x[i] += offset + amp * Math.sin((2 * Math.PI * cycles * i) / recordN + 0.3);
  return x;
}

function analyse(samples: Float64Array, setup: Partial<Setup>, time: Float64Array | null = null): AnalysisResult {
  return runAnalysis({
    datasetName: 'test',
    signalLabel: 'x',
    unit: 'V',
    time,
    samples,
    cmMonitor: null,
    setup: createDefaultSetup({ fullScale: 2, bits: null, ...setup }),
  });
}

const BASE: SpectrumPlotOptions = {
  yUnit: 'dBFS',
  xScale: 'linear',
  themeId: 'mpl-default',
  showMarkers: false,
  showIdealFloor: false,
  showNoiseFloor: false,
};

describe('Spectrum "Window at f0" lies on the leakage skirt', () => {
  const cases: { est: 'dft' | 'welch'; kind: ResolvedWindowKind; n: number; cycles: number }[] = [
    { est: 'dft', kind: 'hann', n: 4096, cycles: 100.37 },
    { est: 'dft', kind: 'blackman-harris', n: 4096, cycles: 1000.37 },
    { est: 'dft', kind: 'hamming', n: 4096, cycles: 1000.81 },
    { est: 'welch', kind: 'hann', n: 32768, cycles: 4000.37 },
  ];
  for (const c of cases) {
    it(`${c.est} ${c.kind}, ${c.cycles} cycles in ${c.n}: bins within ±8 of the tone on the curve within 0.1 dB`, () => {
      const fs = c.n;
      const res = analyse(sine(c.n, c.cycles, c.n), {
        fs,
        n: c.n,
        window: c.kind,
        estimator: c.est,
        welchSegments: 8,
        welchOverlap: 0.5,
      });
      const wv = res.windowView!;
      assert.ok(wv.tone && wv.tone.fitted, 'tone fitted');
      for (const yUnit of ['dBFS', 'dBV', 'asd'] as const) {
        const spec = buildPlotSpec(res, 'spectrum', { ...BASE, yUnit, windowAtF0: true });
        const ov = spec.series.find((s) => s.id === 'win-at-f0');
        assert.ok(ov, 'overlay series');
        const plotted = spec.series[0].y;
        const k0 = res.tone.bin;
        // The injected noise per bin, 2 sigma^2 / length in P[k] (dBV), moved into the plotted unit.
        const noise = 10 * Math.log10((2 * 1e-18) / wv.length) - res.spectrum.dbv[k0] + plotted[k0];
        let checked = 0;
        for (let k = k0 - 8; k <= k0 + 8; k++) {
          if (plotted[k] < noise + 40) continue;
          const f = k * wv.binHz;
          const idx = Array.from(ov.x).findIndex((x) => Math.abs(x - f) < 1e-9 * wv.binHz);
          assert.ok(idx >= 0, `curve has a point at bin ${k}`);
          approx(ov.y[idx], plotted[k], 0.1, `${yUnit} bin ${k - k0}`);
          checked++;
        }
        assert.ok(checked >= 9, `checked ${checked} bins`);
      }
    });
  }

  it('is left out for CZT and absent without the option', () => {
    const res = analyse(sine(4096, 100.37, 4096), { fs: 4096, n: 4096, window: 'hann', estimator: 'czt' });
    assert.ok(!buildPlotSpec(res, 'spectrum', { ...BASE, windowAtF0: true }).series.some((s) => s.id === 'win-at-f0'));
    const dft = analyse(sine(4096, 100.37, 4096), { fs: 4096, n: 4096, window: 'hann' });
    assert.ok(!buildPlotSpec(dft, 'spectrum', BASE).series.some((s) => s.id === 'win-at-f0'));
  });
});

describe('Time overlay: x[n]·w[n] over the FFT span', () => {
  it('every sample of a short span equals x[i]·w[i − start] at the times timePlot uses', () => {
    const fs = 1e6;
    const x = sine(3000, 37.3, 1000, 1, 1e-3, 0.2);
    const start = 200;
    const n = 1000;
    const res = analyse(x, { fs, start, n, window: 'hann' });
    const span = res.windowView!.span!;
    const w = generateWindow('hann', n);
    assert.equal(span.decimated, false);
    assert.equal(span.t.length, n);
    for (const i of [0, 17, 500, 999]) {
      assert.equal(span.xw[i], x[start + i] * w[i], `xw[${i}]`);
      assert.equal(span.w[i], w[i], `w[${i}]`);
      assert.equal(span.rawY[i], x[start + i], `raw[${i}]`);
      assert.equal(span.t[i], (start + i) / fs, `t[${i}]`);
    }
    approx(span.peakAbs, Math.max(...Array.from(x.subarray(start, start + n), Math.abs)), 0, 'peak|x|');
    const spec = buildPlotSpec(res, 'time', { ...BASE, windowed: true });
    assert.deepEqual(spec.xLim, [span.startT, span.endT]);
    assert.ok(spec.series.some((s) => s.id === 'signal-windowed'));
    const plain = buildPlotSpec(res, 'time', BASE);
    assert.equal(plain.vSpans[0]?.label, 'FFT window', 'unchanged without the option');
  });

  it('a long span is min-max decimated with every point an exact sample, and keeps the extremes', () => {
    const fs = 2e6;
    const total = 100_000;
    const x = sine(total, 1234.56, 65536, 1, 1e-3);
    const start = 1000;
    const n = 65536;
    for (const est of ['dft', 'czt'] as const) {
      const res = analyse(x, { fs, start, n, window: 'blackman-harris', estimator: est });
      const span = res.windowView!.span!;
      const w = generateWindow('blackman-harris', n);
      assert.ok(span.decimated && span.t.length <= 1800);
      let trueMax = -Infinity;
      for (let i = 0; i < n; i++) trueMax = Math.max(trueMax, x[start + i] * w[i]);
      let gotMax = -Infinity;
      for (let j = 0; j < span.t.length; j++) {
        const i = Math.round(span.t[j] * fs) - start;
        assert.equal(span.xw[j], x[start + i] * w[i], `${est} point ${j}`);
        assert.equal(span.w[j], w[i]);
        gotMax = Math.max(gotMax, span.xw[j]);
      }
      assert.equal(gotMax, trueMax, `${est} keeps the maximum`);
      // The pass made without the windowing loop's indices picks the same samples
      const again = buildSpanView(x.subarray(start, start + n), w, start, fs, null, span.peakAbs);
      assert.deepEqual(Array.from(again.t), Array.from(span.t));
      assert.deepEqual(Array.from(again.rawT), Array.from(span.rawT));
    }
  });

  it('uses the time column when there is one', () => {
    const n = 512;
    const time = new Float64Array(n);
    for (let i = 0; i < n; i++) time[i] = 5 + i * 1e-3;
    const res = analyse(sine(n, 20.2, n), { fs: 1000, n, window: 'hann' }, time);
    assert.equal(res.windowView!.span!.t[100], time[100]);
  });
});

describe('Welch segments', () => {
  it('count, starts and hop match computeWelchSpectrum', () => {
    const fs = 1e5;
    const total = 50_000;
    const x = sine(total, 300.3, total, 1, 1e-4);
    const start = 333;
    const res = analyse(x, { fs, start, n: total, window: 'hann', estimator: 'welch', welchSegments: 6, welchOverlap: 0.6 });
    const ws = res.windowView!.welch!;
    const record = x.slice(start);
    const raw = computeWelchSpectrum(record, fs, 'hann', res.setup.windowParams, 6, 0.6, 'mean');
    assert.equal(ws.count, raw.segmentsUsed);
    assert.equal(ws.segLen, raw.welch!.segLen);
    assert.equal(ws.hop, Math.max(1, Math.round(ws.segLen * (1 - 0.6))));
    for (let i = 0; i < ws.count; i++) {
      assert.equal(ws.startIdx[i], start + i * ws.hop);
      approx(ws.startT[i], (start + i * ws.hop) / fs, 1e-15, `start ${i}`);
      approx(ws.endT[i], (start + i * ws.hop + ws.segLen - 1) / fs, 1e-15, `end ${i}`);
    }
    assert.equal(res.windowView!.length, ws.segLen);
    approx(res.windowView!.binHz, fs / ws.segLen, 1e-9, 'bin width');
    assert.ok(res.windowView!.overlapInUse! > 0 && res.windowView!.overlapInUse! < 1);
    assert.equal(res.windowView!.span, null);
    assert.ok(ws.shapeW.length <= 256);
    const spec = buildPlotSpec(res, 'time', { ...BASE, windowed: true });
    const segs = spec.series.filter((s) => s.id.startsWith('seg-'));
    assert.equal(segs.length, Math.min(64, ws.count));
    assert.equal(segs.filter((s) => s.legend !== false).length, 1);
  });
});

describe('Window tab specs', () => {
  it('Shape is the default: the real window at <= 1024 samples, coherent gain and rms lines', () => {
    const n = 5000;
    const res = analyse(sine(n, 51.3, n), { fs: 1e4, n, window: 'hamming' });
    const spec = buildPlotSpec(res, 'window', BASE);
    assert.ok(spec.title.startsWith('Window shape'));
    const shape = spec.series.find((s) => s.id === 'win-shape')!;
    assert.equal(shape.x.length, 1024);
    const w = generateWindow('hamming', n);
    for (let i = 0; i < shape.x.length; i += 97) assert.equal(shape.y[i], w[shape.x[i]]);
    assert.equal(shape.x[shape.x.length - 1], n - 1);
    approx(spec.hLines[0].y, res.windowView!.facts.coherentGain, 0, 'CG line');
    assert.equal(spec.markers.length, 0, 'no dots above 128 samples');
    const small = analyse(sine(64, 5.3, 64), { fs: 64, n: 64, window: 'hann' });
    assert.equal(buildPlotSpec(small, 'window', BASE).markers.length, 64);
  });

  it('Response: exact curve, 33 tone-bin dots clipped to the floor, widths and compare window dashed', () => {
    const res = analyse(sine(4096, 100, 4096, 0.9, 0), { fs: 4096, n: 4096, window: 'rectangular' });
    const spec = buildPlotSpec(res, 'window', {
      ...BASE,
      windowView: 'response',
      windowCompare: { kind: 'blackman-harris', params: res.setup.windowParams },
    });
    assert.deepEqual(spec.xLim, [-16, 16]);
    const dots = spec.markers.filter((m) => m.shape === 'circle');
    assert.equal(dots.length, 33);
    assert.ok(dots.every((m) => m.y >= spec.yLim[0]));
    const cmp = spec.series.find((s) => s.id === 'win-compare')!;
    assert.ok(cmp.dash && cmp.dash.length > 0);
    assert.equal(spec.vSpans.length, 1);
    approx(spec.vSpans[0].x1, 1, 1e-4, 'rectangular main lobe');
    // Exporters draw what the views add
    const tikz = exportPlotTikz(spec);
    assert.ok(tikz.includes('only marks') && tikz.includes('dash pattern') && tikz.includes('\\fill['));
    const zip = exportPlotMatplotlibZip(spec);
    assert.ok(zip.length > 0);
    if (typeof document !== 'undefined') assert.ok(exportPlotSvg(spec).includes('stroke-dasharray'));
  });

  it('copes with a tiny record and with no tone', () => {
    const res = analyse(new Float64Array(8), { fs: 8, n: 8, window: 'hann' });
    assert.ok(res.windowView);
    for (const view of ['shape', 'response'] as const) buildPlotSpec(res, 'window', { ...BASE, windowView: view });
    buildPlotSpec(res, 'spectrum', { ...BASE, windowAtF0: true });
    buildPlotSpec(res, 'time', { ...BASE, windowed: true });
  });
});
