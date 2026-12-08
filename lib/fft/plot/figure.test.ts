// U2a-2: the FFT figure builder against the old engine's buildPlotSpec per view (figureParity.ts), the shown unit's
// cache (D13), the marker label places (P12) and the words (D25).

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULT_WINDOW_PARAMS } from '../../dsp/windows';
import { createDefaultSetup, runAnalysis } from '../metrics/analyze';
import { nb as figNb } from '../../ui/i18n/fftFigureNb';
import { en as figEn } from '../../ui/i18n/fftFigure';
import { formatEng } from '../../plotter/types';
import type { AnalysisResult, Setup } from '../types';
import { buildFftFigure, englishWords, fixedMeasure, shownSpectrum, type FftView, type FigureWords } from './figure';
import { INTENDED, figureParity, oldSpec } from './figureParity';
import { spectrumY } from './spectrumY';

const FS = 1e6;

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    return s / 2 ** 32 - 0.5;
  };
}

/** A tone at `cycles` over N with harmonics `hd` (amplitudes relative to the tone) and noise. */
function record(name: string, n: number, cycles: number, setup: Partial<Setup>, hd: number[] = [], noise = 1e-5, seed = 7): AnalysisResult {
  const r = rng(seed);
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let v = 0.9 * Math.sin((2 * Math.PI * cycles * i) / n + 0.3);
    hd.forEach((a, k) => (v += 0.9 * a * Math.sin((2 * Math.PI * (k + 2) * cycles * i) / n + 0.1 * k)));
    x[i] = v + noise * r();
  }
  return runAnalysis({
    datasetName: name,
    signalLabel: name,
    unit: 'V',
    time: null,
    samples: x,
    cmMonitor: null,
    setup: createDefaultSetup({ fs: FS, n, fullScale: 2, ...setup }),
  });
}

const VIEW: FftView = {
  tab: 'spectrum',
  yUnit: 'dBFS',
  xScale: 'linear',
  xLim: null,
  yLim: null,
  markers: true,
  idealFloor: true,
  noiseFloor: true,
  windowView: 'shape',
  windowCompare: null,
  windowed: false,
  windowAtF0: false,
};

const coh = record('coh', 8192, 1009, { bits: 12, band: [1e3, 4e5] }, [3e-4, 1e-4, 5e-5], 2e-4);
const nc = record('nc', 4096, 401.37, { window: 'auto' }, [1e-3]);
const welch = record('welch', 1 << 20, 100003.3, { estimator: 'welch', welchSegments: 16, n: 1 << 20 }, [], 1e-3);
const czt = record('czt', 8192, 1009, { estimator: 'czt', cztF1: 1.2e5, cztF2 : 1.27e5, cztPoints: 512 });
const third = record('third', 4096, 333, {}, [1e-3], 1e-4, 9);

/** Every parity row of `result` in `view`, asserted ok; returns the intended differences found. */
function parity(result: AnalysisResult, view: FftView): string[] {
  const rows = figureParity(oldSpec(result, view), buildFftFigure(result, view));
  for (const r of rows) assert.ok(r.ok, `${view.tab} ${r.aspect}: ${r.detail}`);
  return rows.flatMap((r) => r.intended);
}

describe('figure parity with the old engine (per view)', () => {
  it('Spectrum, coherent tone: series, markers, floors, band, every unit and scale, log X', () => {
    const int = parity(coh, VIEW);
    assert.ok(int.includes(INTENDED.floorsLegend) && int.includes(INTENDED.dc));
    for (const yUnit of ['dBV', 'dBm', 'asd', 'nsd'] as const) parity(coh, { ...VIEW, yUnit });
    parity(coh, { ...VIEW, scale: 'noise' });
    parity(coh, { ...VIEW, xScale: 'log', windowAtF0: true });
    const f = buildFftFigure(coh, VIEW).figure;
    assert.deepEqual(f.markers.map((m) => m.id), ['f0', 'H2', 'H3', 'H4', 'H5', 'H6', 'H7', 'H8', 'spur'].slice(0, f.markers.length));
    assert.equal(f.refLines.length, 2);
    assert.equal(f.theme, 'auto');
  });
  it('Spectrum, non-coherent with Auto, and Window at f0', () => {
    parity(nc, { ...VIEW, windowAtF0: true });
    const t = buildFftFigure(nc, { ...VIEW, windowAtF0: true }).traces;
    assert.ok(t.some((x) => x.config.id === 'win-at-f0'));
  });
  it('Spectrum, Welch 1 M and its windowed time (segments as one trace)', () => {
    parity(welch, VIEW);
    assert.ok(parity(welch, { ...VIEW, tab: 'time', windowed: true }).includes(INTENDED.segments));
    parity(welch, { ...VIEW, tab: 'window' });
    parity(welch, { ...VIEW, tab: 'intnoise', xScale: 'log' });
  });
  it('Spectrum, zoom FFT (CZT)', () => {
    parity(czt, VIEW);
    parity(czt, { ...VIEW, yUnit: 'nsd' });
  });
  it('Compare of three', () => {
    parity(coh, { ...VIEW, compare: [nc, third] });
    parity(coh, { ...VIEW, compare: [nc, third], xScale: 'log', yUnit: 'dBV' });
  });
  it('Time, plain and windowed (DFT: the envelope as an outline)', () => {
    parity(coh, { ...VIEW, tab: 'time' });
    assert.ok(parity(coh, { ...VIEW, tab: 'time', windowed: true }).includes(INTENDED.envelope));
  });
  it('Harmonics as stems', () => {
    assert.ok(parity(coh, { ...VIEW, tab: 'harmonics' }).includes(INTENDED.stems));
  });
  it('Window Shape and Response, alone and with a compare window', () => {
    const cmp = { kind: 'blackman-harris' as const, params: DEFAULT_WINDOW_PARAMS };
    for (const r of [coh, nc]) {
      parity(r, { ...VIEW, tab: 'window', windowView: 'shape' });
      parity(r, { ...VIEW, tab: 'window', windowView: 'response' });
      parity(r, { ...VIEW, tab: 'window', windowView: 'shape', windowCompare: cmp });
      parity(r, { ...VIEW, tab: 'window', windowView: 'response', windowCompare: cmp });
    }
    // Short windows draw their dots as the trace's circles.
    const short = record('short', 64, 5, {});
    assert.ok(parity(short, { ...VIEW, tab: 'window' }).includes(INTENDED.dots));
  });
  it('Integrated noise: the cumulative curve on the right axis', () => {
    const int = parity(coh, { ...VIEW, tab: 'intnoise' });
    assert.ok(int.includes(INTENDED.density));
    const b = buildFftFigure(coh, { ...VIEW, tab: 'intnoise' });
    assert.equal(b.traces.find((t) => t.config.id === 'intnoise')?.config.yAxis, 'right');
    assert.ok(b.figure.yRightLim && b.figure.yRightLim[0] === 0);
  });
});

describe('the shown spectrum (D13)', () => {
  it('is made once per unit and scale and kept by the spectrum', () => {
    const a = buildFftFigure(coh, VIEW).traces[0].values;
    buildFftFigure(coh, { ...VIEW, yUnit: 'dBV' });
    const b = buildFftFigure(coh, VIEW).traces[0].values;
    assert.equal(a, b);
    assert.notEqual(shownSpectrum(coh, 'dBV', 'tone').y, a);
    assert.equal(buildFftFigure(coh, VIEW).traces[0].axis?.kind, 'uniform');
  });
  it("equals the old engine's arrays bit for bit in every unit and scale", () => {
    for (const r of [coh, welch])
      for (const unit of ['dBFS', 'dBV', 'dBm', 'asd', 'nsd'] as const)
        for (const scale of ['tone', 'noise'] as const) {
          const old = spectrumY(r, unit, scale).y;
          const mine = shownSpectrum(r, unit, scale).y;
          assert.equal(mine.length, old.length);
          for (let k = 0; k < old.length; k++) if (!Object.is(mine[k], old[k])) assert.fail(`${r.datasetName} ${unit} ${scale} bin ${k}: ${mine[k]} ≠ ${old[k]}`);
        }
  });
  it('honours the view limits and keeps the home', () => {
    const f = buildFftFigure(coh, { ...VIEW, xLim: [1e5, 2e5], yLim: [-150, 0] }).figure;
    assert.deepEqual(f.xLim, [1e5, 2e5]);
    assert.deepEqual(f.yLeftLim, [-150, 0]);
    assert.ok(f.homeXLim && f.homeXLim[0] === 0);
  });
});

describe('marker labels (P12)', () => {
  const boxes = (r: AnalysisResult, width: number, height: number) => {
    const b = buildFftFigure(r, VIEW, englishWords, { plot: { width, height }, measure: fixedMeasure });
    const f = b.figure;
    const [x0, x1] = f.xLim!;
    const [y0, y1] = f.yLeftLim!;
    return f.markers
      .filter((m) => m.showLabel !== false)
      .map((m) => {
        const px = ((m.x - x0) / (x1 - x0)) * width;
        const py = (1 - (m.y - y0) / (y1 - y0)) * height;
        const text = `${m.label} (${formatEng(m.x, 'Hz')}, ${formatEng(m.y, '')})`;
        return { id: m.id, x: px + m.labelDx!, y: py + m.labelDy!, w: fixedMeasure(text, 10.5) + 12, h: 20 };
      });
  };
  for (const [w, h] of [[720, 380], [340, 220]] as const) {
    it(`do not overlap or clip at ${w} × ${h}`, () => {
      const bs = boxes(coh, w, h);
      assert.ok(bs.length >= (w > 400 ? 4 : 1), `${bs.length} labels`);
      for (const b of bs) assert.ok(b.x >= 4 && b.y >= 4 && b.x + b.w <= w - 4 && b.y + b.h <= h - 4, `${b.id} clips`);
      for (let i = 0; i < bs.length; i++)
        for (let j = i + 1; j < bs.length; j++) {
          const [a, c] = [bs[i], bs[j]];
          assert.ok(a.x >= c.x + c.w || c.x >= a.x + a.w || a.y >= c.y + c.h || c.y >= a.y + a.h, `${a.id} overlaps ${c.id}`);
        }
    });
  }
  it('keeps the fundamental labelled first', () => {
    assert.equal(boxes(coh, 340, 220)[0].id, 'f0');
  });
});

describe('words (D25)', () => {
  it('come through the translator, in Norwegian too', () => {
    const NB: Record<string, string> = { ...figNb };
    const words: FigureWords = (key, params = {}) => (NB[key] ?? englishWords(key, params)).replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
    const f = buildFftFigure(coh, { ...VIEW, tab: 'harmonics' }, words).figure;
    assert.equal(f.xLabel, figNb['fft.fig.xHarmonic']);
    assert.match(f.title, /Harmonisk forvrengning/);
    assert.equal(Object.keys(figNb).length, Object.keys(figEn).length);
  });
});
