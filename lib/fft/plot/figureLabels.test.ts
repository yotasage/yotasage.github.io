// F4 (BL341): a callout with no room falls back to its short form (the marker's name alone, a text box next to its pin),
// placed by the same rule; only when that has no room either is the label left out. Checked on the export's own display
// list at IEEE one column (3.5 in), on a tone with H2–H8 and a spur as the harness's tone-harm, and at the Default size
// (where every callout fits: no short label at all).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultSetup, runAnalysis } from '../metrics/analyze';
import { exportDisplayList, exportFigure } from '../../plotter/scene/export';
import type { DisplayItem } from '../../plotter/scene/list';
import { defaultSetup, presetSetup } from '../../plotter/exportPresets';
import { englishWords, type FftView } from './figure';
import { isShortLabel, labelRoom, placeMarkerLabels, SHORT_PREFIX } from './figureLabels';
import { exportFigureOf, exportLayout, figureExportOpts, type ExportFigure } from './figureExport';
import type { AnalysisResult } from '../types';
import type { PlotMarker } from '../../plotter/types';

/** The harness's tone-harm (scripts/harness/fft/fixtures/families.mjs HARM): −1 dBFS at bin 2011 of 16384, H2–H9 at −60…−130 dBc, a spur at bin 5000 (−95 dBc). */
function toneHarm(): AnalysisResult {
  const n = 16384;
  const m = 2011;
  const a1 = 10 ** (-1 / 20);
  const x = new Float64Array(n);
  const sine = (bin: number, a: number, ph: number) => {
    for (let i = 0; i < n; i++) x[i] += a * Math.sin((2 * Math.PI * bin * i) / n + ph);
  };
  sine(m, a1, 0.4);
  [-60, -70, -80, -90, -100, -110, -120, -130].forEach((dbc, j) => sine(((j + 2) * m) % n, a1 * 10 ** (dbc / 20), 0.7 * j + 0.2));
  sine(5000, a1 * 10 ** (-95 / 20), 1.3);
  return runAnalysis({ datasetName: 'tone-harm', signalLabel: 'tone-harm', unit: 'V', time: null, samples: x, cmMonitor: null, setup: createDefaultSetup({ fs: 1e6, n, fullScale: 2 }) });
}

let cached: AnalysisResult | null = null;
const harm = () => (cached ??= toneHarm());

const VIEW: FftView = { tab: 'spectrum', yUnit: 'dBFS', xScale: 'linear', xLim: null, yLim: null, markers: true, idealFloor: true, noiseFloor: true, windowView: 'shape', windowCompare: null, windowed: false, windowAtF0: false };

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  name: string;
}
const flat = (items: readonly DisplayItem[]): DisplayItem[] => items.flatMap((it) => (it.k === 'clip' ? flat(it.items) : [it]));

/** The drawn labels of `fig` at `preset`: each callout's box and short label's text with the name it starts with, and the plot. */
function drawn(fig: ExportFigure, preset: 'ieee-single' | 'default'): { boxes: Box[]; plot: Omit<Box, 'name'>; legend: Omit<Box, 'name'> | null } {
  const setup = preset === 'default' ? defaultSetup() : presetSetup(preset);
  const o = figureExportOpts(fig, setup);
  const lo = { height: o.heightPx, textSize: o.textSize, lineWidth: o.lineWidth, xUnit: o.xUnit };
  const items = flat(exportDisplayList(fig.traces, fig.figure, fig.cursors, o.widthPx, false, false, lo).list.items);
  const { scene } = exportFigure(fig.traces, fig.figure, fig.cursors, o.widthPx, false, false, lo);
  const sub = scene.layout.subplots.find((s) => s.kind === 'analog') ?? scene.layout.subplots[0];
  const plot = { x: sub.x, y: sub.y, w: sub.width, h: sub.height };
  const boxes: Box[] = [];
  let legend: Omit<Box, 'name'> | null = null;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    // A short label: its text alone (no box), left-aligned at its anchor, generously wide (0.75 em per character).
    if (it.k === 'text' && /^(H\d|Spur)$/.test(it.text)) {
      const px = it.font.size;
      boxes.push({ x: it.x, y: it.y - 0.65 * px, w: it.text.length * 0.75 * px, h: 1.3 * px, name: it.text });
      continue;
    }
    if (it.k !== 'rrect') continue;
    // A callout: its box (20 tall, corner 4) and the text drawn in it (the next text item inside).
    const inside = items.slice(i + 1, i + 4).find((t) => t.k === 'text' && t.x >= it.x && t.x <= it.x + it.w && t.y >= it.y && t.y <= it.y + it.h);
    const str = inside && inside.k === 'text' ? inside.text : '';
    if (it.r === 4 && it.h === 20) boxes.push({ x: it.x, y: it.y, w: it.w, h: it.h, name: str.split(' ')[0] });
    else if (!legend && it.h > 20 && it.x > plot.x + plot.w / 2 && it.y < plot.y + 30) legend = { x: it.x, y: it.y, w: it.w, h: it.h };
  }
  return { boxes, plot, legend };
}

const hit = (a: Omit<Box, 'name'>, b: Omit<Box, 'name'>) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('short labels for callouts with no room (F4, BL341)', () => {
  it('IEEE one column, tone-harm: H2–H6 each named (full or short), inside the plot, none over another or the legend', () => {
    const fig = exportFigureOf(harm(), VIEW, englishWords, 'auto', exportLayout(presetSetup('ieee-single')));
    const { boxes, plot, legend } = drawn(fig, 'ieee-single');
    const names = boxes.map((b) => b.name);
    for (const h of ['H2', 'H3', 'H4', 'H5', 'H6']) assert.ok(names.includes(h), `${h} named: ${names.join(', ')}`);
    for (const b of boxes) assert.ok(b.x >= plot.x - 0.01 && b.y >= plot.y - 0.01 && b.x + b.w <= plot.x + plot.w + 0.01 && b.y + b.h <= plot.y + plot.h + 0.01, `${b.name} outside the plot`);
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) assert.ok(!hit(boxes[i], boxes[j]), `${boxes[i].name} over ${boxes[j].name}`);
      if (legend) assert.ok(!hit(boxes[i], legend), `${boxes[i].name} over the legend`);
    }
    // Some are short at 3.5 in (the reason for F4); the dialog's counts agree with the figure.
    const room = labelRoom(fig.figure);
    const shorts = fig.figure.annotations.filter((a) => isShortLabel(a.id));
    assert.ok(shorts.length > 0, 'short labels made');
    assert.equal(room.short, shorts.length);
    assert.equal(room.of, fig.figure.markers.filter((m) => m.label).length);
    assert.equal(room.out, fig.figure.markers.filter((m) => m.label && m.showLabel === false && !shorts.some((a) => a.id === SHORT_PREFIX + m.id)).length);
    // A short label's marker draws no callout of its own; its text is the marker's name.
    for (const a of shorts) {
      const m = fig.figure.markers.find((k) => SHORT_PREFIX + k.id === a.id) as PlotMarker;
      assert.equal(m.showLabel, false, a.id);
      assert.equal(a.text, m.label, a.id);
      assert.equal(a.kind, 'textbox');
    }
  });

  it('Default (960 × 720): every callout full, no short label, the notes\' array as before', () => {
    for (const view of [VIEW, { ...VIEW, tab: 'harmonics' } as FftView, { ...VIEW, pinned: [{ id: 'm1', bin: 4022, label: 'M1' }] }]) {
      const fig = exportFigureOf(harm(), view, englishWords, 'auto');
      assert.equal(fig.figure.annotations.length, 0, view.tab);
      assert.deepEqual(labelRoom(fig.figure).short, 0, view.tab);
    }
  });

  it('the short form is tried only for a callout with no room, and left out only when it has no room either', () => {
    const mk = (id: string, x: number, y: number): PlotMarker => ({ id, x, y, traceId: null, label: id, color: '#000', subplot: 0, yAxis: 'left', showLabel: true });
    const frame = (width: number, height: number) => ({
      xLim: [0, 100] as [number, number],
      yLim: [0, 100] as [number, number],
      xLog: false,
      width,
      height,
      xUnit: 'Hz',
      measure: (t: string, px: number) => t.length * px * 0.6,
      unitOf: () => 'dB',
      curves: [],
      refLines: [],
      legend: [],
    });
    // Room for all: no short label.
    const wide = [mk('H2', 20, 50), mk('H3', 60, 50)];
    assert.deepEqual(placeMarkerLabels(wide, frame(800, 300)), []);
    assert.ok(wide.every((m) => m.showLabel !== false));
    // Three pins side by side in a plot too narrow for a second callout: the others short, next to their pins.
    const tight = [mk('H2', 15, 50), mk('H3', 50, 50), mk('H4', 85, 50)];
    const shorts = placeMarkerLabels(tight, frame(140, 60));
    assert.ok(shorts.length >= 1, `${shorts.length} short`);
    for (const a of shorts) {
      const m = tight.find((k) => SHORT_PREFIX + k.id === a.id) as PlotMarker;
      assert.equal(m.showLabel, false);
      assert.ok(Math.abs(a.x - m.x) < 25, `${a.id} next to its pin: ${a.x} for ${m.x}`);
    }
    // No room at all (a plot as small as a box): left out, as before F4.
    const none = [mk('H2', 50, 50), mk('H3', 52, 50)];
    const gone = placeMarkerLabels(none, frame(46, 24));
    assert.equal(gone.length, 0);
  });
});
