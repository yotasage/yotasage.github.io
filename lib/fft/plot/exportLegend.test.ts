// U7g (BL327): the exported legend keeps clear of the reference lines' labels as the page's does (U7b, BL313): in the
// Window tab's Shape view with Rectangular ("Coherent gain 1 (0.00 dB)" and "RMS 1" stacked at the plot's right) the
// legend's box in the export's display list (the list every format is written from) overlaps neither label's box at the
// export's size; a figure without such labels keeps its legend where it was.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createDefaultSetup, runAnalysis } from '../metrics/analyze';
import { exportDisplayList } from '../../plotter/scene/export';
import type { DisplayItem } from '../../plotter/scene/list';
import { englishWords, type FftView } from './figure';
import { EXPORT_W, exportFigureOf } from './figureExport';
import type { AnalysisResult, Setup } from '../types';

function record(n: number, cycles: number, setup: Partial<Setup>): AnalysisResult {
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = 0.9 * Math.sin((2 * Math.PI * cycles * i) / n + 0.3) + 1e-5 * Math.sin(i * 1.7);
  return runAnalysis({ datasetName: 'r', signalLabel: 'r', unit: 'V', time: null, samples: x, cmMonitor: null, setup: createDefaultSetup({ fs: 1e6, n, fullScale: 2, ...setup }) });
}

const VIEW: FftView = {
  tab: 'window',
  yUnit: 'dBFS',
  xScale: 'linear',
  xLim: null,
  yLim: null,
  markers: true,
  idealFloor: false,
  noiseFloor: false,
  windowView: 'shape',
  windowCompare: null,
  windowed: false,
  windowAtF0: false,
};

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** The legend's box and the reference-line labels' boxes of the export's display list. */
function boxes(r: AnalysisResult, view: FftView) {
  const fig = exportFigureOf(r, view, englishWords, 'auto');
  const { list } = exportDisplayList(fig.traces, fig.figure, fig.cursors, EXPORT_W, false, false);
  // The plot's items are in clip groups (the reference lines' labels among them).
  const flat = (items: readonly DisplayItem[]): DisplayItem[] => items.flatMap((it) => (it.k === 'clip' ? flat(it.items) : [it]));
  const rr = flat(list.items).filter((it) => it.k === 'rrect') as unknown as (Box & { r: number; stroke?: unknown })[];
  return {
    fig,
    legend: rr.find((it) => it.r === 6 && it.stroke) ?? null,
    labels: rr.filter((it) => it.r === 3 && it.h === 15),
  };
}

describe('the exported legend and the reference lines\' labels (U7g, BL327)', () => {
  it('Shape view, Rectangular: the legend overlaps neither label, under them at the plot\'s right', () => {
    const r = record(4096, 401, { window: 'rectangular' });
    const { fig, legend, labels } = boxes(r, VIEW);
    assert.ok(legend, 'a legend');
    assert.equal(labels.length, 2, 'coherent gain and RMS labels');
    for (const l of labels) assert.ok(!overlap(legend, l), `legend ${JSON.stringify(legend)} over label ${JSON.stringify(l)}`);
    assert.ok(legend.y >= Math.max(...labels.map((l) => l.y + l.h)), 'under the labels');
    assert.ok(fig.figure.legendOffset && fig.figure.legendOffset.y > 0, 'moved down');
  });

  it('a figure whose legend misses the labels keeps its place (no offset)', () => {
    const r = record(4096, 401, { window: 'hann' });
    for (const view of [VIEW, { ...VIEW, tab: 'spectrum' as const }]) {
      const { fig, legend, labels } = boxes(r, view);
      if (legend) for (const l of labels) assert.ok(!overlap(legend, l), view.tab);
      if (view.tab === 'spectrum') assert.equal(fig.figure.legendOffset ?? null, null);
    }
  });
});
