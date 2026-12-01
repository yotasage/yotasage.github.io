import assert from 'node:assert/strict';
import test from 'node:test';
import * as pdfLib from '@cantoo/pdf-lib';
import { inspectDelimitedText, parseDelimitedWithMapping, parseTimestampSeconds } from './csvMapper';
import { exportPlotPdf } from './exportPdf';
import { exportPlotSvg } from './exportSvg';
import { exportPlotTikz, generateMatplotlibCode } from './exportCode';
import {
  canUndo,
  createHistory,
  createZoomHistory,
  pushHistory,
  pushZoomView,
  redoHistory,
  undoHistory,
  zoomBack,
  zoomForward,
} from './history';
import { decimateSeries } from './layout';
import { evaluateWaveformExpression } from './math';
import { PLOTTER_PRESETS } from './presets';
import { parseEngNumber, resolvePlotTheme } from './types';
import { deserializeWorkspace, serializeWorkspace } from './workspace';

test('parseEngNumber parses SI prefixes, SPICE meg, and engineering notation', () => {
  assert.ok(Math.abs((parseEngNumber('100u') ?? 0) - 100e-6) < 1e-12);
  assert.ok(Math.abs((parseEngNumber('4.7µ') ?? 0) - 4.7e-6) < 1e-12);
  assert.equal(parseEngNumber('2.5k'), 2500);
  assert.equal(parseEngNumber('1.5meg'), 1.5e6);
  assert.ok(Math.abs((parseEngNumber('10n') ?? 0) - 10e-9) < 1e-15);
  assert.equal(parseEngNumber('3.3V'), 3.3);
  assert.equal(parseEngNumber('not-a-number'), null);
});

test('resolvePlotTheme maps auto theme to Dark Scope in dark mode and Matplotlib Grid in light mode', () => {
  assert.equal(resolvePlotTheme('auto', false).id, 'mpl-grid');
  assert.equal(resolvePlotTheme('auto', true).id, 'dark-scope');
  assert.equal(resolvePlotTheme('ieee-paper', true).id, 'ieee-paper');
});

test('decimateSeries slices with O(log N) bounds and preserves peaks', () => {
  const n = 20000;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    x[i] = i * 1e-6;
    y[i] = Math.sin(i * 0.02);
  }
  y[10500] = 9.5;
  const out = decimateSeries(x, y, 0.01, 0.012, 200);
  assert.ok(out.xs.length > 0 && out.xs.length <= 500);
  let maxVal = -Infinity;
  for (let i = 0; i < out.ys.length; i++) if (out.ys[i] > maxVal) maxVal = out.ys[i];
  assert.equal(maxVal, 9.5);
});

test('DSP waveform calculator supports savgol, lowpass, highpass, bandpass, and delay', () => {
  const n = 256;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    x[i] = i * 1e-3;
    y[i] = Math.sin(2 * Math.PI * 5 * x[i]) + 0.4 * Math.sin(2 * Math.PI * 80 * x[i]);
  }
  const env = { x, channels: new Map([['sig', y]]) };

  const sg = evaluateWaveformExpression('savgol(sig, 9, 2)', env);
  assert.equal(sg.length, n);
  assert.ok(Number.isFinite(sg[50]));

  const lp = evaluateWaveformExpression('lowpass(sig, 20)', env);
  assert.equal(lp.length, n);
  assert.ok(Number.isFinite(lp[100]));

  const hp = evaluateWaveformExpression('highpass(sig, 40)', env);
  assert.equal(hp.length, n);
  assert.ok(Number.isFinite(hp[100]));

  const bp = evaluateWaveformExpression('bandpass(sig, 20, 120)', env);
  assert.equal(bp.length, n);
  assert.ok(Number.isFinite(bp[100]));

  const dl = evaluateWaveformExpression('delay(sig, 0.01)', env);
  assert.equal(dl.length, n);
  assert.ok(Math.abs(dl[20] - y[10]) < 1e-6);
});

test('HistoryStack and ZoomHistory push, undo, and redo deterministically', () => {
  let h = createHistory(1, 10);
  h = pushHistory(h, 2);
  h = pushHistory(h, 3);
  assert.equal(canUndo(h), true);
  h = undoHistory(h);
  assert.equal(h.present, 2);
  h = undoHistory(h);
  assert.equal(h.present, 1);
  assert.equal(canUndo(h), false);
  h = redoHistory(h);
  assert.equal(h.present, 2);
  h = redoHistory(h);
  assert.equal(h.present, 3);

  let z = createZoomHistory({ xLim: [0, 1], yLeftLim: null, yRightLim: null });
  z = pushZoomView(z, { xLim: [0.2, 0.8], yLeftLim: [-1, 1], yRightLim: null });
  z = pushZoomView(z, { xLim: [0.4, 0.6], yLeftLim: [-1, 1], yRightLim: null });
  const backRes = zoomBack(z);
  assert.deepEqual(backRes.entry?.xLim, [0.2, 0.8]);
  const fwdRes = zoomForward(backRes.history);
  assert.deepEqual(fwdRes.entry?.xLim, [0.4, 0.6]);
});

test('CSV column mapper parses ISO timestamps and custom delimiters', () => {
  assert.ok(Number.isFinite(parseTimestampSeconds('2026-01-01T00:00:01.500Z')));
  const raw = [
    'timestamp;temp_c;pressure_kpa',
    '2026-01-01T00:00:00.000Z;21,5;101,3',
    '2026-01-01T00:00:02.000Z;22,0;101,5',
    '2026-01-01T00:00:04.500Z;22,8;101,2',
  ].join('\n');
  const preview = inspectDelimitedText(raw);
  assert.ok(preview);
  assert.equal(preview.delimiter, ';');
  assert.equal(preview.decimalComma, true);
  assert.equal(preview.timestampColDetected, true);

  const ds = parseDelimitedWithMapping(raw, 'sensor.csv', {
    delimiter: preview.delimiter,
    decimalComma: preview.decimalComma,
    xColumn: 0,
    includeColumns: [1],
    runLabel: 'Lab',
  });
  assert.equal(ds.channels.length, 1);
  assert.equal(ds.x[0], 0);
  assert.equal(ds.x[2], 4.5);
  assert.equal(ds.channels[0].values[0], 21.5);
});

test('Workspace serialization (.ysplot.json) round-trips full figure, spans, traces, and datasets', () => {
  const preset = PLOTTER_PRESETS[0].build();
  preset.figure.spans = [
    { id: 'sp1', orientation: 'v', min: 2e-6, max: 5e-6, label: 'Rise', color: '#10b981', subplot: 0 },
  ];
  const json = serializeWorkspace({
    datasets: preset.datasets,
    traces: preset.traces,
    figure: preset.figure,
    cursors: preset.cursors,
    selectedTraceId: preset.traces[0]?.id ?? null,
  });
  const restored = deserializeWorkspace(json);
  assert.equal(restored.datasets.length, preset.datasets.length);
  assert.equal(restored.traces.length, preset.traces.length);
  assert.equal(restored.figure.spans.length, 1);
  assert.equal(restored.figure.spans[0].label, 'Rise');
});

test('SVG, PDF, Matplotlib Python, and TikZ exporters include shaded spans and typography controls', async () => {
  const preset = PLOTTER_PRESETS[0].build();
  preset.figure.despine = true;
  preset.figure.tickDirection = 'in';
  preset.figure.fontSize = 12;
  preset.figure.spans = [
    { id: 'sp1', orientation: 'v', min: 2e-6, max: 5e-6, label: 'Band', color: '#10b981', subplot: 0 },
  ];
  const resolved = preset.traces
    .map((cfg) => {
      const ds = preset.datasets.find((d) => d.id === cfg.datasetId);
      const ch = ds?.channels.find((c) => c.id === cfg.channelId);
      if (!ds || !ch) return null;
      return {
        config: cfg,
        x: ds.x,
        y: ch.values,
        kind: ch.kind,
        digital: ch.digital,
        runLabel: ds.runLabel,
      };
    })
    .filter((v): v is NonNullable<typeof v> => v !== null);

  const svg = exportPlotSvg(resolved, preset.figure, preset.cursors, 960, false, false);
  assert.ok(svg.includes('<svg'));
  assert.ok(svg.includes('fill-opacity="0.16"'));

  const py = generateMatplotlibCode(resolved, preset.figure);
  assert.ok(py.includes('axvspan'));
  assert.ok(py.includes('spines["top"].set_visible(False)'));

  const tikz = exportPlotTikz(resolved, preset.figure);
  assert.ok(tikz.includes('\\begin{axis}'));

  const pdfBytes = await exportPlotPdf(resolved, preset.figure, preset.cursors, {
    widthPt: 460,
    isSiteDark: false,
    pdfLib,
  });
  assert.ok(pdfBytes.length > 500);
});
