// U2a-3a: the page's scene module without a canvas: the figure is built for the plotter's layout (the labels in the
// plot area it gives), the plot style maps to the plotter's themes, and the hover reads the tone's bin on the spectrum
// (peak snap) and the nearest sample elsewhere.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createDefaultSetup, runAnalysis } from '../metrics/analyze';
import { mapValueToPx } from '../../plotter/layoutMap';
import { resolvePlotTheme, PLOT_THEMES } from '../../plotter/types';
import type { AnalysisResult, PlotTabId } from '../types';
import { englishWords, type FftView } from './figure';
import { plotStyle } from './figureParts';
import { sceneFigure, sceneHover } from './scene';

const FS = 1e6;
const N = 4096;
const CYCLES = 101;

function tone(): AnalysisResult {
  const x = new Float64Array(N);
  for (let i = 0; i < N; i++) x[i] = 0.9 * Math.sin((2 * Math.PI * CYCLES * i) / N + 0.3) + 1e-5 * Math.sin(i * 1.7);
  return runAnalysis({ datasetName: 'tone', signalLabel: 'tone', unit: 'V', time: null, samples: x, cmMonitor: null, setup: createDefaultSetup({ fs: FS, n: N, fullScale: 2 }) });
}

const view = (tab: PlotTabId, extra: Partial<FftView> = {}): FftView => ({
  tab,
  yUnit: 'dBFS',
  scale: 'tone',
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
  ...extra,
});

describe('scene (U2a-3a)', () => {
  const r = tone();

  it('places the labels in the layout plot area and keeps it', () => {
    const s = sceneFigure(r, view('spectrum'), englishWords, 900, 500, 'auto', null);
    assert.ok(s.sub.width > 500 && s.sub.height > 250, `plot ${s.sub.width} × ${s.sub.height}`);
    assert.equal(s.plot.width, s.sub.width);
    assert.equal(s.plot.height, s.sub.height);
    const again = sceneFigure(r, view('spectrum'), englishWords, 900, 500, 'auto', s.plot);
    assert.deepEqual(again.plot, s.plot);
    assert.deepEqual(again.figure.xLim, s.figure.xLim);
  });

  it('maps the plot styles to the plotter themes (auto follows the site; High Contrast wins)', () => {
    assert.equal(plotStyle('auto'), 'auto');
    assert.equal(plotStyle('mpl-dark'), 'dark-scope');
    assert.equal(plotStyle('mpl-grid'), 'mpl-grid');
    assert.equal(plotStyle('mpl-default'), 'mpl-default');
    assert.equal(resolvePlotTheme(plotStyle('auto'), true), PLOT_THEMES['dark-scope']);
    assert.equal(resolvePlotTheme(plotStyle('auto'), false), PLOT_THEMES['mpl-grid']);
    assert.notEqual(resolvePlotTheme(plotStyle('mpl-grid'), 'hc'), PLOT_THEMES['mpl-grid']);
    const s = sceneFigure(r, view('spectrum'), englishWords, 900, 500, plotStyle('mpl-dark'), null);
    assert.equal(s.figure.theme, 'dark-scope');
  });

  it("snaps the spectrum hover to the tone's bin from anywhere within half a pixel of it", () => {
    const v = view('spectrum');
    const s = sceneFigure(r, v, englishWords, 900, 500, 'auto', null);
    const f0 = CYCLES * (FS / N);
    const px = mapValueToPx(f0, s.layout.xDomain, s.sub.x, s.sub.width);
    for (const dx of [-0.45, 0, 0.45]) {
      const h = sceneHover(s, r, v, englishWords, false, px + dx, s.sub.y + s.sub.height * 0.7);
      assert.ok(h, 'a reading');
      assert.ok(Math.abs(h!.x - f0) < 1e-6, `x ${h!.x} vs ${f0} (dx ${dx})`);
      assert.equal(h!.xUnit, 'Hz');
      assert.equal(h!.yUnit, 'dBFS');
    }
    assert.equal(sceneHover(s, r, v, englishWords, false, s.sub.x - 5, s.sub.y + 5), null, 'outside the plot area');
  });

  it('reads the nearest sample on the time view and every view builds', () => {
    for (const tab of ['time', 'harmonics', 'window', 'intnoise'] as PlotTabId[]) {
      const v = view(tab);
      const s = sceneFigure(r, v, englishWords, 700, 420, 'auto', null);
      assert.ok(s.traces.length > 0, tab);
      const h = sceneHover(s, r, v, englishWords, 'hc', s.sub.x + s.sub.width / 2, s.sub.y + s.sub.height / 2);
      assert.ok(h && Number.isFinite(h.x), `${tab} hover`);
    }
    const v = view('time');
    const s = sceneFigure(r, v, englishWords, 700, 420, 'auto', null);
    const h = sceneHover(s, r, v, englishWords, false, s.sub.x + s.sub.width / 2, s.sub.y + 10)!;
    assert.equal(h.xUnit, 's');
    const dt = 1 / FS;
    assert.ok(Math.abs(h.x / dt - Math.round(h.x / dt)) < 1e-6, `a sample time: ${h.x}`);
  });
});
