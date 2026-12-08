// U2a-2, U2a-3b: the FFT figure builder per view against fixed values (figureCheck.ts, figure.golden.json: taken where
// it matched the old engine's buildPlotSpec), the shown unit's cache (D13), the marker label places (P12) and the words (D25).

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { DEFAULT_WINDOW_PARAMS } from '../../dsp/windows';
import { createDefaultSetup, runAnalysis } from '../metrics/analyze';
import { nb as figNb } from '../../ui/i18n/fftFigureNb';
import { en as figEn } from '../../ui/i18n/fftFigure';
import { formatEng } from '../../plotter/types';
import type { AnalysisResult, Setup } from '../types';
import { buildFftFigure, englishWords, fixedMeasure, shownSpectrum, type FftFigure, type FftView, type FigureWords } from './figure';
import { compareSummary, figureSummary, type FigureSummary } from './figureCheck';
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

const GOLDEN = join(process.cwd(), 'lib', 'fft', 'plot', 'figure.golden.json');
const WRITE = process.env.FFT_FIG_GOLDEN === 'write';
const golden: Record<string, FigureSummary> = WRITE || !existsSync(GOLDEN) ? {} : JSON.parse(readFileSync(GOLDEN, 'utf8'));
const written: Record<string, FigureSummary> = {};

/**
 * `result` in `view` against its fixed values (figure.golden.json, taken at 36a450f where every view below matched the
 * old engine's buildPlotSpec within 1e-9 relative: notes-U2a-3b.md). `FFT_FIG_GOLDEN=write` writes them from the
 * builder instead (only on purpose). Returns the build.
 */
function fixed(name: string, result: AnalysisResult, view: FftView): FftFigure {
  const built = buildFftFigure(result, view);
  if (WRITE) {
    written[name] = figureSummary(built);
    writeFileSync(GOLDEN, `${JSON.stringify(written)}\n`);
    return built;
  }
  const want = golden[name];
  assert.ok(want, `no fixed values for ${name}`);
  for (const r of compareSummary(built, want)) assert.ok(r.ok, `${name} ${r.aspect}: ${r.detail}`);
  return built;
}

describe('the figure per view, against fixed values', () => {
  it('Spectrum, coherent tone: series, markers, floors, band, units and scale, log X', () => {
    const b = fixed('coh dBFS', coh, VIEW);
    fixed('coh dBV', coh, { ...VIEW, yUnit: 'dBV' });
    fixed('coh nsd', coh, { ...VIEW, yUnit: 'nsd' });
    fixed('coh noise', coh, { ...VIEW, scale: 'noise' });
    fixed('coh log f0w', coh, { ...VIEW, xScale: 'log', windowAtF0: true });
    const f = b.figure;
    assert.deepEqual(f.markers.map((m) => m.id), ['f0', 'H2', 'H3', 'H4', 'H5', 'H6', 'H7', 'H8', 'spur'].slice(0, f.markers.length));
    assert.equal(f.refLines.length, 2);
    assert.equal(f.theme, 'auto');
    // The floors are labelled on the plot, not in the legend; the DC bins left out of the noise are a span.
    assert.equal(f.showLegend, false);
    assert.ok(f.spans.some((s) => s.id === 'dc'));
  });
  it('Spectrum, non-coherent with Auto, and Window at f0', () => {
    const t = fixed('nc f0w', nc, { ...VIEW, windowAtF0: true }).traces;
    assert.ok(t.some((x) => x.config.id === 'win-at-f0'));
  });
  it('Spectrum, Welch 1 M and its windowed time (segments as one trace)', () => {
    fixed('welch spec', welch, VIEW);
    const tw = fixed('welch time w', welch, { ...VIEW, tab: 'time', windowed: true });
    assert.equal(tw.traces.filter((t) => t.config.id === 'segments').length, 1);
    fixed('welch window', welch, { ...VIEW, tab: 'window' });
    fixed('welch int log', welch, { ...VIEW, tab: 'intnoise', xScale: 'log' });
  });
  it('Spectrum, zoom FFT (CZT)', () => {
    fixed('czt', czt, VIEW);
    fixed('czt nsd', czt, { ...VIEW, yUnit: 'nsd' });
  });
  it('Compare of three', () => {
    fixed('cmp3', coh, { ...VIEW, compare: [nc, third] });
    fixed('cmp3 log dBV', coh, { ...VIEW, compare: [nc, third], xScale: 'log', yUnit: 'dBV' });
  });
  it('Time, plain and windowed (DFT: the envelope as an outline)', () => {
    fixed('coh time', coh, { ...VIEW, tab: 'time' });
    const tw = fixed('coh time w', coh, { ...VIEW, tab: 'time', windowed: true });
    assert.ok(tw.traces.some((t) => t.config.id === 'win-env'));
  });
  it('Harmonics as stems', () => {
    assert.equal(fixed('coh harmonics', coh, { ...VIEW, tab: 'harmonics' }).figure.mode, 'stem');
  });
  it('Window Shape and Response, alone and with a compare window', () => {
    const cmp = { kind: 'blackman-harris' as const, params: DEFAULT_WINDOW_PARAMS };
    fixed('coh shape', coh, { ...VIEW, tab: 'window', windowView: 'shape' });
    fixed('coh resp', coh, { ...VIEW, tab: 'window', windowView: 'response' });
    fixed('nc shape', nc, { ...VIEW, tab: 'window', windowView: 'shape' });
    fixed('nc resp', nc, { ...VIEW, tab: 'window', windowView: 'response' });
    fixed('nc shape +BH', nc, { ...VIEW, tab: 'window', windowView: 'shape', windowCompare: cmp });
    fixed('nc resp +BH', nc, { ...VIEW, tab: 'window', windowView: 'response', windowCompare: cmp });
    // Short windows draw their dots as the trace's circles.
    const short = record('short', 64, 5, {});
    const s = fixed('short shape', short, { ...VIEW, tab: 'window' });
    assert.equal(s.traces.find((t) => t.config.id === 'win-shape')?.config.marker, 'circle');
    assert.equal(s.figure.markers.length, 0);
  });
  it('Integrated noise: the cumulative curve on the right axis', () => {
    const b = fixed('coh intnoise', coh, { ...VIEW, tab: 'intnoise' });
    assert.ok(b.traces.some((t) => t.config.id === 'density'));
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
        // The plotter's caption, with the trace's unit (dBFS since U2a-3b, without an SI prefix).
        const unit = b.traces.find((t) => t.config.id === m.traceId)?.config.unit ?? '';
        const text = `${m.label} (${formatEng(m.x, 'Hz')}, ${formatEng(m.y, unit)})`;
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
  it('read the dB unit without a prefix (formatEng, U2a-3b)', () => {
    const b = buildFftFigure(coh, VIEW);
    assert.equal(b.traces[0].config.unit, 'dBFS');
    const f0 = b.figure.markers.find((m) => m.id === 'f0')!;
    assert.match(formatEng(f0.y, 'dBFS'), /^-?\d+(\.\d+)? dBFS$/);
  });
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
