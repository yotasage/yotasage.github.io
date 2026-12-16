// U3b: cursors A and B on a scene (lib/fft/plot/cursorMarks.ts): the lines at their bins' frequencies, the point on
// the trace, the band between them, the badges in the theme's cursor colours, the grip, the bin under a pixel and the
// bins in view.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultSetup, runAnalysis } from '../metrics/analyze';
import { mapValueToPx } from '../../plotter/layoutMap';
import { resolvePlotTheme } from '../../plotter/types';
import type { PlotTabId } from '../types';
import { englishWords, type FftView } from './figure';
import { binAtPx, binsInView, cursorAt, cursorMarks, CURSOR_GRIP_PX, levelText, sceneFigure, sceneWithView } from './scene';

const FS = 1e6;
const N = 4096;
const M = 101;
const x = new Float64Array(N);
for (let i = 0; i < N; i++) x[i] = 0.9 * Math.sin((2 * Math.PI * M * i) / N + 0.3) + 1e-5 * Math.sin(i * 1.7);
const r = runAnalysis({ datasetName: 'tone', signalLabel: 'tone', unit: 'V', time: null, samples: x, cmMonitor: null, setup: createDefaultSetup({ fs: FS, n: N, fullScale: 2 }) });
const df = r.spectrum.df;
const bins = r.spectrum.power.length;
const view = (tab: PlotTabId): FftView => ({
  tab, yUnit: 'dBFS', scale: 'tone', xScale: 'linear', xLim: null, yLim: null, markers: true, idealFloor: true, noiseFloor: true,
  windowView: 'shape', windowCompare: null, windowed: false, windowAtF0: false,
});
const measure = (t: string) => t.length * 6;

describe('cursors on the scene (U3b)', () => {
  const v = view('spectrum');
  const s = sceneFigure(r, v, englishWords, 900, 500, 'auto', null);
  const k0 = r.tone.bin;
  const m = cursorMarks(s, r, v, englishWords, false, { a: k0, b: 2 * M, active: 'b' }, df, measure);

  it("draws A at the tone's bin on the tone's level and B at H2, in the theme's cursor colours", () => {
    const [a, b] = m.lines;
    assert.equal(a.which, 'a');
    assert.ok(Math.abs(a.px - mapValueToPx(k0 * df, s.layout.xDomain, s.sub.x, s.sub.width)) < 1e-9);
    assert.ok(a.inView && b.inView && b.active && !a.active);
    assert.ok(Math.abs(a.y - r.spectrum.dbfs[k0]) < 1e-9, `${a.y} vs ${r.spectrum.dbfs[k0]}`);
    assert.ok(a.py !== null && a.py >= s.sub.y && a.py <= s.sub.y + s.sub.height);
    const theme = resolvePlotTheme(s.figure.theme, false);
    assert.equal(a.colour, theme.cursorA);
    assert.equal(b.colour, theme.cursorB);
  });

  it('shades the band between them and lays out the X and Y badges beside the plot', () => {
    assert.ok(m.band && Math.abs(m.band.x0 - m.lines[0].px) < 1e-9 && Math.abs(m.band.x1 - m.lines[1].px) < 1e-9);
    const xs = m.badges.filter((b) => b.axis === 'x');
    const ys = m.badges.filter((b) => b.axis === 'yl');
    assert.equal(xs.length, 2);
    // B (H2 of a nearly pure tone) lies under the Y axis's range: no point, so no Y badge.
    assert.equal(ys.length, m.lines.filter((l) => l.py !== null).length);
    assert.ok(ys.length >= 1);
    assert.match(xs[0].text, /^A \d.*kHz$/);
    assert.ok(xs[0].y >= s.sub.y + s.sub.height);
    assert.ok(xs[0].x + xs[0].w <= xs[1].x + 1e-9, 'the X badges do not overlap');
    assert.match(ys[0].text, /^-?\d+\.\d\d dBFS$/);
    assert.ok(ys[0].x + ys[0].w <= s.sub.x);
  });

  it('grabs the nearest line within the grip, nothing outside it or the plot area', () => {
    const a = m.lines[0];
    const mid = s.sub.y + s.sub.height / 2;
    assert.equal(cursorAt(m, a.px + CURSOR_GRIP_PX - 0.5, mid), 'a');
    assert.equal(cursorAt(m, a.px + CURSOR_GRIP_PX + 1, mid), null);
    assert.equal(cursorAt(m, a.px, s.sub.y - 2), null);
    assert.equal(cursorAt(null, a.px, mid), null);
  });

  it('reads the bin under a pixel (clamped to the grid) and the bins in view', () => {
    assert.equal(binAtPx(s, m.lines[0].px, df, bins), k0);
    assert.equal(binAtPx(s, -100, df, bins), 0);
    assert.equal(binAtPx(s, 1e6, df, bins), bins - 1);
    const z = sceneWithView(r, v, { x: [(k0 - 10.5) * df, (k0 + 20.2) * df], y: null }, englishWords, 900, 500, 'auto', null);
    assert.deepEqual(binsInView(z, df, bins), [k0 - 10, k0 + 20]);
  });

  it('leaves a cursor out of view undrawn, with the band clipped to the area', () => {
    const z = sceneWithView(r, v, { x: [(k0 - 10) * df, (k0 + 20) * df], y: null }, englishWords, 900, 500, 'auto', null);
    const mz = cursorMarks(z, r, v, englishWords, false, { a: k0, b: 2 * M, active: 'a' }, df, measure);
    assert.ok(mz.lines[0].inView && !mz.lines[1].inView);
    assert.ok(mz.band && Math.abs(mz.band.x1 - (z.sub.x + z.sub.width)) < 1e-9);
    assert.equal(mz.badges.filter((b) => b.axis === 'x').length, 1);
  });

  it('words a level as the hover does', () => {
    assert.equal(levelText(-3.14159, 'dBFS'), '-3.14 dBFS');
    assert.equal(levelText(NaN, 'dBFS'), '—');
  });
});
