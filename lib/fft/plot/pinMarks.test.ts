// U3c: the visitor's pinned markers and cursors A and B in the figure (lib/fft/plot/figure.ts) and on the scene
// (lib/fft/plot/pinMarks.ts): pinned markers at their bins' frequencies and levels in their own look, labels placed
// without overlap after the tones', only on the frequency views; A and B with the band between them as the exports
// draw them, one cursor alone as a line of its own; the pixels of the pinned markers and the click's hit test.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultSetup, runAnalysis } from '../metrics/analyze';
import { mapValueToPx } from '../../plotter/layoutMap';
import type { PlotTabId } from '../types';
import { buildFftFigure, englishWords, fixedMeasure, type FftView } from './figure';
import { PIN_HIT_PX, pinnedAt, pinnedPlaces, sceneFigure } from './scene';

const FS = 1e6;
const N = 4096;
const M = 101;
const x = new Float64Array(N);
for (let i = 0; i < N; i++) x[i] = 0.9 * Math.sin((2 * Math.PI * M * i) / N + 0.3) + 0.01 * Math.sin((2 * Math.PI * 2 * M * i) / N) + 1e-3 * Math.sin((2 * Math.PI * 350 * i) / N) + 1e-4 * Math.sin((2 * Math.PI * 700 * i) / N) + 1e-5 * Math.sin(i * 1.7);
const r = runAnalysis({ datasetName: 'tone', signalLabel: 'tone', unit: 'V', time: null, samples: x, cmMonitor: null, setup: createDefaultSetup({ fs: FS, n: N, fullScale: 2 }) });
const df = r.spectrum.df;
const base = (tab: PlotTabId): FftView => ({
  tab, yUnit: 'dBFS', scale: 'tone', xScale: 'linear', xLim: null, yLim: null, markers: true, idealFloor: true, noiseFloor: true,
  windowView: 'shape', windowCompare: null, windowed: false, windowAtF0: false,
});
const PINNED = [{ id: 'm1', bin: 350, label: 'M1' }, { id: 'm2', bin: 700, label: 'spur?' }];

describe('pinned markers in the figure (U3c)', () => {
  const plain = buildFftFigure(r, base('spectrum'), englishWords, { measure: fixedMeasure });
  const f = buildFftFigure(r, { ...base('spectrum'), pinned: PINNED }, englishWords, { measure: fixedMeasure });

  it('adds a square in the ink slot at each bin, on the level drawn, with its label shown', () => {
    const pins = f.figure.markers.filter((m) => m.id.startsWith('pin-'));
    assert.deepEqual(pins.map((m) => m.id), ['pin-m1', 'pin-m2']);
    for (const [i, m] of pins.entries()) {
      assert.equal(m.x, PINNED[i].bin * df);
      assert.ok(Math.abs(m.y - r.spectrum.dbfs[PINNED[i].bin]) < 1e-9, `${m.y} vs ${r.spectrum.dbfs[PINNED[i].bin]}`);
      assert.equal(m.shape, 'square');
      assert.equal(m.label, PINNED[i].label);
      assert.equal(m.traceId, 'primary');
    }
  });

  it('keeps the automatic markers as they were and places every label without overlap', () => {
    const auto = f.figure.markers.filter((m) => !m.id.startsWith('pin-'));
    assert.deepEqual(auto.map((m) => [m.id, m.x, m.y]), plain.figure.markers.map((m) => [m.id, m.x, m.y]));
    const shown = f.figure.markers.filter((m) => m.showLabel !== false);
    assert.ok(shown.some((m) => m.id === 'pin-m1') && shown.some((m) => m.id === 'pin-m2'), 'both pinned labels shown');
    assert.ok(shown.some((m) => m.id === 'f0'), "f0's label shown");
  });

  it('draws them on Integrated noise on the density, and not on the Time, Harmonics or Window views', () => {
    const inn = buildFftFigure(r, { ...base('intnoise'), pinned: PINNED }, englishWords, { measure: fixedMeasure });
    const pins = inn.figure.markers.filter((m) => m.id.startsWith('pin-'));
    assert.equal(pins.length, 2);
    assert.ok(pins.every((m) => m.traceId === 'density'));
    for (const tab of ['time', 'harmonics', 'window'] as const) {
      const g = buildFftFigure(r, { ...base(tab), pinned: PINNED }, englishWords, { measure: fixedMeasure });
      assert.equal(g.figure.markers.filter((m) => m.id.startsWith('pin-')).length, 0, tab);
    }
  });

  it('leaves out a bin beyond the spectrum', () => {
    const g = buildFftFigure(r, { ...base('spectrum'), pinned: [{ id: 'm9', bin: r.spectrum.power.length + 5, label: 'M9' }] }, englishWords, { measure: fixedMeasure });
    assert.equal(g.figure.markers.filter((m) => m.id.startsWith('pin-')).length, 0);
  });
});

describe('cursors A and B in the figure (U3c, exports)', () => {
  it('without cursors in the view the figure has none (the page draws its own)', () => {
    const f = buildFftFigure(r, base('spectrum'));
    assert.equal(f.cursors.enabled, false);
    assert.ok(!f.figure.exportShowCursors);
    assert.ok(!f.figure.spans.some((s) => s.followCursors));
  });

  it("both: the plotter's A and B at their frequencies, shown in exports, with the band that follows them", () => {
    const f = buildFftFigure(r, { ...base('spectrum'), cursors: { a: M, b: 2 * M } });
    assert.equal(f.cursors.enabled, true);
    assert.equal(f.cursors.a, M * df);
    assert.equal(f.cursors.b, 2 * M * df);
    assert.equal(f.figure.exportShowCursors, true);
    const band = f.figure.spans.find((s) => s.id === 'cursor-band');
    assert.ok(band && band.followCursors && band.orientation === 'v' && band.min === M * df && band.max === 2 * M * df);
  });

  it('one alone: a line of its own in the given colour', () => {
    const f = buildFftFigure(r, { ...base('intnoise'), cursors: { b: 300, colours: { a: '#111111', b: '#222222' } } });
    assert.equal(f.cursors.enabled, false);
    assert.deepEqual(f.cursors.extraCursors, [{ id: 'cursor-b', orientation: 'v', value: 300 * df, label: 'B', color: '#222222' }]);
    assert.equal(f.figure.exportShowCursors, true);
  });

  it('not on the Time view', () => {
    const f = buildFftFigure(r, { ...base('time'), cursors: { a: M, b: 2 * M } });
    assert.equal(f.cursors.enabled, false);
  });
});

describe('pinned markers on the scene (U3c)', () => {
  const s = sceneFigure(r, { ...base('spectrum'), pinned: PINNED }, englishWords, 900, 500, 'auto', null);
  const places = pinnedPlaces(s);

  it('gives each pinned marker its pixel on the layout', () => {
    assert.deepEqual(places.map((p) => p.id), ['m1', 'm2']);
    const m = s.figure.markers.find((x) => x.id === 'pin-m1')!;
    assert.ok(Math.abs(places[0].px - mapValueToPx(m.x, s.layout.xDomain, s.sub.x, s.sub.width)) < 1e-9);
    assert.ok(places[0].py >= s.sub.y && places[0].py <= s.sub.y + s.sub.height);
  });

  it('hits the nearest within PIN_HIT_PX, nothing farther', () => {
    const p = places[1];
    assert.equal(pinnedAt(places, p.px + 3, p.py - 2), 'm2');
    assert.equal(pinnedAt(places, p.px + PIN_HIT_PX + 1, p.py), null);
  });

  it('leaves out a marker outside the view', () => {
    const z = sceneFigure(r, { ...base('spectrum'), pinned: PINNED, xLim: [0, 200 * df] }, englishWords, 900, 500, 'auto', null);
    assert.deepEqual(pinnedPlaces(z).map((p) => p.id), []);
  });
});
