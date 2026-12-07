import assert from 'node:assert/strict';
import test from 'node:test';
import { axisTimes } from './data/timeAxis';
import * as pdfLib from '@cantoo/pdf-lib';
import { inspectDelimitedText, parseDelimitedWithMapping, parseTimestampSeconds } from './csvMapper';
import { exportPlotPdf } from './exportPdf';
import { exportPlotSvg } from './exportSvg';
import { exportPlotTikz, generateMatplotlibCode } from './exportCode';
import {
  applySubplotYLimits,
  canUndo,
  clearSubplotYLimits,
  createHistory,
  createZoomHistory,
  extractSubplotYLimits,
  hasSubplotYLimits,
  pushHistory,
  pushZoomView,
  redoHistory,
  undoHistory,
  zoomBack,
  zoomEntryFromFigure,
  zoomForward,
} from './history';
import {
  doesDragCrossSubplots,
  hitTestCursor,
  hitTestMarker,
  hitTestSpan,
  resolveBoxZoomRect,
  resolveSpanBounds,
} from './interaction';
import { computePlotLayout, decimateSeries, mapValueToPx } from './layout';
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
        x: axisTimes(ds.time),
        y: ch.values as Float64Array,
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

test('resolveSpanBounds tracks live A/B cursors when followCursors is true and preserves fixed bounds otherwise', () => {
  const cursors = { enabled: true, a: 8e-6, b: 2e-6 };
  const followSpan = {
    id: 'sp_follow',
    orientation: 'v' as const,
    min: 0,
    max: 1e-6,
    label: '',
    color: '#059669',
    opacity: 0.25,
    followCursors: true,
    subplot: 0,
  };
  const r1 = resolveSpanBounds(followSpan, cursors, 's');
  assert.equal(r1.active, true);
  assert.equal(r1.min, 2e-6);
  assert.equal(r1.max, 8e-6);
  assert.ok(r1.label.includes('Δ='));

  const rDisabled = resolveSpanBounds(followSpan, { ...cursors, enabled: false }, 's');
  assert.equal(rDisabled.active, false);

  const fixedSpan = { ...followSpan, id: 'sp_fixed', followCursors: false, min: 4e-6, max: 1e-6, label: 'Ring' };
  const rFixed = resolveSpanBounds(fixedSpan, { ...cursors, enabled: false }, 's');
  assert.equal(rFixed.active, true);
  assert.equal(rFixed.min, 1e-6);
  assert.equal(rFixed.max, 4e-6);
  assert.equal(rFixed.label, 'Ring');
});

test('hitTestCursor enforces proximity tolerance and avoids empty-space misclick jumps', () => {
  const preset = PLOTTER_PRESETS[0].build();
  const resolved = preset.traces
    .map((cfg) => {
      const ds = preset.datasets.find((d) => d.id === cfg.datasetId);
      const ch = ds?.channels.find((c) => c.id === cfg.channelId);
      return ds && ch
        ? { config: cfg, x: axisTimes(ds.time), y: ch.values as Float64Array, kind: ch.kind, digital: ch.digital, runLabel: ds.runLabel }
        : null;
    })
    .filter((v): v is NonNullable<typeof v> => v !== null);
  const layout = computePlotLayout(resolved, preset.figure, 900, 460);
  const sub = layout.subplots[0];
  const midY = sub.y + sub.height * 0.5;
  const axPx = mapValueToPx(preset.cursors.a, layout.xDomain, sub.x, sub.width);
  const bxPx = mapValueToPx(preset.cursors.b, layout.xDomain, sub.x, sub.width);

  assert.equal(hitTestCursor(axPx + 4, midY, preset.cursors, layout, 9), 'cursorA');
  assert.equal(hitTestCursor(bxPx - 5, midY, preset.cursors, layout, 9), 'cursorB');

  // Midpoint far from both cursors must NOT hit either cursor
  const midX = 0.5 * (axPx + bxPx);
  if (Math.abs(midX - axPx) > 15 && Math.abs(midX - bxPx) > 15) {
    assert.equal(hitTestCursor(midX, midY, preset.cursors, layout, 9), null);
  }
  // Outside vertical subplot bounds must return null
  assert.equal(hitTestCursor(axPx, 2, preset.cursors, layout, 9), null);
});

test('hitTestSpan supports body selection and edge resize on fixed spans, and body-only selection on follow spans', () => {
  const preset = PLOTTER_PRESETS[0].build();
  const resolved = preset.traces
    .map((cfg) => {
      const ds = preset.datasets.find((d) => d.id === cfg.datasetId);
      const ch = ds?.channels.find((c) => c.id === cfg.channelId);
      return ds && ch
        ? { config: cfg, x: axisTimes(ds.time), y: ch.values as Float64Array, kind: ch.kind, digital: ch.digital, runLabel: ds.runLabel }
        : null;
    })
    .filter((v): v is NonNullable<typeof v> => v !== null);
  const layout = computePlotLayout(resolved, preset.figure, 900, 460);
  const sub = layout.subplots[0];
  const midY = sub.y + sub.height * 0.5;
  const xSpanMin = layout.xDomain.min + 0.2 * (layout.xDomain.max - layout.xDomain.min);
  const xSpanMax = layout.xDomain.min + 0.5 * (layout.xDomain.max - layout.xDomain.min);

  const fixedSpan = {
    id: 'sp_fix',
    orientation: 'v' as const,
    min: xSpanMin,
    max: xSpanMax,
    label: 'Fixed',
    color: '#2563eb',
    opacity: 0.2,
    followCursors: false,
    subplot: 0,
  };
  const pMin = mapValueToPx(xSpanMin, layout.xDomain, sub.x, sub.width);
  const pMax = mapValueToPx(xSpanMax, layout.xDomain, sub.x, sub.width);
  assert.equal(hitTestSpan(pMin + 1, midY, [fixedSpan], layout, preset.cursors)?.handle, 'min');
  assert.equal(hitTestSpan(pMax - 1, midY, [fixedSpan], layout, preset.cursors)?.handle, 'max');
  assert.equal(hitTestSpan(0.5 * (pMin + pMax), midY, [fixedSpan], layout, preset.cursors)?.handle, 'body');

  const followSpan = { ...fixedSpan, id: 'sp_fol', followCursors: true };
  const aPx = mapValueToPx(Math.min(preset.cursors.a, preset.cursors.b), layout.xDomain, sub.x, sub.width);
  const bPx = mapValueToPx(Math.max(preset.cursors.a, preset.cursors.b), layout.xDomain, sub.x, sub.width);
  // Edges on followCursors spans do NOT expose resize handles; body selection still works
  assert.equal(hitTestSpan(aPx + 1, midY, [followSpan], layout, preset.cursors)?.handle, 'body');
  assert.equal(hitTestSpan(0.5 * (aPx + bPx), midY, [followSpan], layout, preset.cursors)?.span.id, 'sp_fol');
});

test('Marker showLabel: false hides callout label in hit-testing and SVG/Matplotlib/TikZ exports while keeping pin', () => {
  const preset = PLOTTER_PRESETS[0].build();
  const resolved = preset.traces
    .map((cfg) => {
      const ds = preset.datasets.find((d) => d.id === cfg.datasetId);
      const ch = ds?.channels.find((c) => c.id === cfg.channelId);
      return ds && ch
        ? { config: cfg, x: axisTimes(ds.time), y: ch.values as Float64Array, kind: ch.kind, digital: ch.digital, runLabel: ds.runLabel }
        : null;
    })
    .filter((v): v is NonNullable<typeof v> => v !== null);
  const layout = computePlotLayout(resolved, preset.figure, 900, 460);
  const sub = layout.subplots[0];
  const midX = 0.5 * (layout.xDomain.min + layout.xDomain.max);
  const midY = 0.5 * (sub.yLeft.min + sub.yLeft.max);
  const marker = {
    id: 'mk_hidden_lbl',
    x: midX,
    y: midY,
    traceId: resolved[0].config.id,
    label: 'SecretCalloutText',
    color: '#dc2626',
    subplot: 0,
    yAxis: 'left' as const,
    showLabel: false,
    labelDx: 30,
    labelDy: -30,
  };
  const mx = mapValueToPx(midX, layout.xDomain, sub.x, sub.width);
  const my = mapValueToPx(midY, sub.yLeft, sub.y, sub.height, true);
  assert.equal(hitTestMarker(mx, my, [marker], layout)?.handle, 'pin');
  assert.equal(hitTestMarker(mx + 45, my - 22, [marker], layout), null);

  preset.figure.markers = [marker];
  preset.figure.spans = [
    {
      id: 'sp_live',
      orientation: 'v',
      min: 0,
      max: 0,
      label: 'LiveAB',
      color: '#059669',
      opacity: 0.22,
      followCursors: true,
      subplot: 0,
    },
  ];
  const svg = exportPlotSvg(resolved, preset.figure, preset.cursors, 960, false, false);
  assert.ok(!svg.includes('SecretCalloutText'));
  assert.ok(svg.includes('LiveAB'));
  assert.ok(svg.includes('fill-opacity="0.22"'));

  const py = generateMatplotlibCode(resolved, preset.figure, preset.cursors);
  assert.ok(py.includes('ls="none", marker="D"'), 'the marker is drawn with its shape');
  assert.ok(!py.includes('SecretCalloutText'));
  assert.ok(py.includes('axvspan') && py.includes('alpha=0.22'));

  const tikz = exportPlotTikz(resolved, preset.figure, preset.cursors);
  assert.ok(!tikz.includes('SecretCalloutText'));
  assert.ok(tikz.includes('opacity=0.22'));
});

test('Right-drag box zoom crossing between subplots switches to X-only zoom spanning all subplots', () => {
  const preset = PLOTTER_PRESETS[0].build();
  preset.figure.subplotMode = 'stacked';
  const resolved = preset.traces
    .map((cfg) => {
      const ds = preset.datasets.find((d) => d.id === cfg.datasetId);
      const ch = ds?.channels.find((c) => c.id === cfg.channelId);
      return ds && ch
        ? { config: cfg, x: axisTimes(ds.time), y: ch.values as Float64Array, kind: ch.kind, digital: ch.digital, runLabel: ds.runLabel }
        : null;
    })
    .filter((v): v is NonNullable<typeof v> => v !== null);

  const layout = computePlotLayout(resolved, preset.figure, 900, 480);
  assert.ok(layout.subplots.length >= 2);
  const sub0 = layout.subplots[0];
  const sub1 = layout.subplots[1];
  const lastSub = layout.subplots[layout.subplots.length - 1];

  const x0 = sub0.x + sub0.width * 0.25;
  const x1 = sub0.x + sub0.width * 0.65;
  const yIn0 = sub0.y + sub0.height * 0.5;
  const yIn0Lower = sub0.y + sub0.height * 0.85;
  const yIn1 = sub1.y + sub1.height * 0.4;

  // Same subplot: stays 2D box zoom
  assert.equal(doesDragCrossSubplots(yIn0, yIn0Lower, sub0.index, layout), false);
  const sameBox = resolveBoxZoomRect(x0, yIn0, x1, yIn0Lower, sub0.index, false, true, layout);
  assert.ok(sameBox);
  assert.equal(sameBox.xOnly, false);
  assert.equal(sameBox.crossedSubplots, false);
  assert.equal(sameBox.y0, yIn0);
  assert.equal(sameBox.y1, yIn0Lower);

  // Overshooting slightly above top subplot into title margin (no subplot above): stays 2D box zoom clamped to sub0
  const aboveBox = resolveBoxZoomRect(x0, yIn0, x1, 4, sub0.index, false, true, layout);
  assert.ok(aboveBox);
  assert.equal(aboveBox.xOnly, false);
  assert.equal(aboveBox.y1, sub0.y);

  // Crossing downward from subplot 0 into subplot 1 with right button: switches to X-only spanning all subplots
  assert.equal(doesDragCrossSubplots(yIn0, yIn1, sub0.index, layout), true);
  const crossDown = resolveBoxZoomRect(x0, yIn0, x1, yIn1, sub0.index, false, true, layout);
  assert.ok(crossDown);
  assert.equal(crossDown.xOnly, true);
  assert.equal(crossDown.crossedSubplots, true);
  assert.equal(crossDown.y0, sub0.y);
  assert.equal(crossDown.y1, lastSub.y + lastSub.height);

  // Crossing upward from subplot 1 into subplot 0 with right button: switches to X-only spanning all subplots
  assert.equal(doesDragCrossSubplots(yIn1, yIn0, sub1.index, layout), true);
  const crossUp = resolveBoxZoomRect(x0, yIn1, x1, yIn0, sub1.index, false, true, layout);
  assert.ok(crossUp);
  assert.equal(crossUp.xOnly, true);
  assert.equal(crossUp.crossedSubplots, true);
  assert.equal(crossUp.y0, sub0.y);
  assert.equal(crossUp.y1, lastSub.y + lastSub.height);

  // Left-button box zoom tool (allowCrossSubplotXOnly = false) stays 2D clamped to starting subplot
  const leftCross = resolveBoxZoomRect(x0, yIn0, x1, yIn1, sub0.index, false, false, layout);
  assert.ok(leftCross);
  assert.equal(leftCross.xOnly, false);
  assert.equal(leftCross.y1, sub0.y + sub0.height);

  // Mixed-signal VCD + Analog preset: right-drag from analog bottom subplot up into digital top subplot -> X-only
  const vcdPreset = PLOTTER_PRESETS.find((p) => p.id === 'mixed-vcd')!.build();
  const vcdResolved = vcdPreset.traces
    .map((cfg) => {
      const ds = vcdPreset.datasets.find((d) => d.id === cfg.datasetId);
      const ch = ds?.channels.find((c) => c.id === cfg.channelId);
      return ds && ch
        ? { config: cfg, x: axisTimes(ds.time), y: ch.values as Float64Array, kind: ch.kind, digital: ch.digital, runLabel: ds.runLabel }
        : null;
    })
    .filter((v): v is NonNullable<typeof v> => v !== null);
  const vcdLayout = computePlotLayout(vcdResolved, vcdPreset.figure, 900, 480);
  assert.equal(vcdLayout.subplots.length, 2);
  const digSub = vcdLayout.subplots[0];
  const anaSub = vcdLayout.subplots[1];
  const vcdCross = resolveBoxZoomRect(
    anaSub.x + 100,
    anaSub.y + anaSub.height * 0.5,
    anaSub.x + 300,
    digSub.y + digSub.height * 0.5,
    anaSub.index,
    false,
    true,
    vcdLayout
  );
  assert.ok(vcdCross);
  assert.equal(vcdCross.xOnly, true);
  assert.equal(vcdCross.crossedSubplots, true);
  assert.equal(vcdCross.y0, digSub.y);
  assert.equal(vcdCross.y1, anaSub.y + anaSub.height);
});

test('Resetting view clears per-subplot Y limits while preserving labels/weights and restoring full Y auto-range', () => {
  const preset = PLOTTER_PRESETS[0].build();
  preset.figure.subplotMode = 'stacked';
  preset.figure.subplotConfigs = {
    0: { yLeftLabel: 'Input [V]', heightWeight: 1.4 },
    1: { yLeftLabel: 'Output TT [V]', heightWeight: 1.0 },
  };
  const resolved = preset.traces
    .map((cfg) => {
      const ds = preset.datasets.find((d) => d.id === cfg.datasetId);
      const ch = ds?.channels.find((c) => c.id === cfg.channelId);
      return ds && ch
        ? { config: cfg, x: axisTimes(ds.time), y: ch.values as Float64Array, kind: ch.kind, digital: ch.digital, runLabel: ds.runLabel }
        : null;
    })
    .filter((v): v is NonNullable<typeof v> => v !== null);

  const initialLayout = computePlotLayout(resolved, preset.figure, 900, 480);
  const fullSub0YMin = initialLayout.subplots[0].yLeft.min;
  const fullSub0YMax = initialLayout.subplots[0].yLeft.max;
  const fullSub1YMin = initialLayout.subplots[1].yLeft.min;
  const fullSub1YMax = initialLayout.subplots[1].yLeft.max;

  // Simulate 2D box zoom inside subplot 0 and Alt+wheel Y zoom inside subplot 1
  const zoomedFig = {
    ...preset.figure,
    xLim: [2e-6, 8e-6] as [number, number],
    subplotConfigs: {
      ...preset.figure.subplotConfigs,
      0: { ...preset.figure.subplotConfigs[0], yLeftLim: [1.0, 2.2] as [number, number] },
      1: { ...preset.figure.subplotConfigs[1], yLeftLim: [1.5, 3.0] as [number, number] },
    },
  };
  assert.equal(hasSubplotYLimits(zoomedFig.subplotConfigs), true);
  assert.deepEqual(extractSubplotYLimits(zoomedFig.subplotConfigs), {
    0: [1.0, 2.2],
    1: [1.5, 3.0],
  });

  const zoomedLayout = computePlotLayout(resolved, zoomedFig, 900, 480);
  assert.equal(zoomedLayout.subplots[0].yLeft.min, 1.0);
  assert.equal(zoomedLayout.subplots[0].yLeft.max, 2.2);
  assert.equal(zoomedLayout.subplots[1].yLeft.min, 1.5);
  assert.equal(zoomedLayout.subplots[1].yLeft.max, 3.0);

  // Reset view clears xLim, yLeftLim, yRightLim, and all per-subplot yLeftLim while keeping labels & height weights
  const resetSubCfgs = clearSubplotYLimits(zoomedFig.subplotConfigs);
  assert.equal(hasSubplotYLimits(resetSubCfgs), false);
  assert.equal(resetSubCfgs?.[0]?.yLeftLabel, 'Input [V]');
  assert.equal(resetSubCfgs?.[0]?.heightWeight, 1.4);
  assert.equal(resetSubCfgs?.[0]?.yLeftLim, undefined);
  assert.equal(resetSubCfgs?.[1]?.yLeftLim, undefined);

  const resetFig = {
    ...zoomedFig,
    xLim: null,
    yLeftLim: null,
    yRightLim: null,
    subplotConfigs: resetSubCfgs,
  };
  const resetLayout = computePlotLayout(resolved, resetFig, 900, 480);
  assert.ok(Math.abs(resetLayout.subplots[0].yLeft.min - fullSub0YMin) < 1e-12);
  assert.ok(Math.abs(resetLayout.subplots[0].yLeft.max - fullSub0YMax) < 1e-12);
  assert.ok(Math.abs(resetLayout.subplots[1].yLeft.min - fullSub1YMin) < 1e-12);
  assert.ok(Math.abs(resetLayout.subplots[1].yLeft.max - fullSub1YMax) < 1e-12);

  // Zoom history records and restores per-subplot Y limits on back/forward
  let zh = createZoomHistory(zoomEntryFromFigure(preset.figure));
  zh = pushZoomView(zh, zoomEntryFromFigure(zoomedFig));
  zh = pushZoomView(zh, zoomEntryFromFigure(resetFig));
  const back1 = zoomBack(zh);
  assert.ok(back1.entry);
  const restoredZoomed = applySubplotYLimits(resetFig.subplotConfigs, back1.entry.subplotYLimits);
  assert.deepEqual(restoredZoomed?.[0]?.yLeftLim, [1.0, 2.2]);
  assert.equal(restoredZoomed?.[0]?.yLeftLabel, 'Input [V]');
  const back2 = zoomBack(back1.history);
  assert.ok(back2.entry);
  const restoredFull = applySubplotYLimits(restoredZoomed, back2.entry.subplotYLimits);
  assert.equal(hasSubplotYLimits(restoredFull), false);
  assert.equal(restoredFull?.[0]?.yLeftLabel, 'Input [V]');
  const fwd = zoomForward(back2.history);
  assert.deepEqual(fwd.entry?.subplotYLimits, { 0: [1.0, 2.2], 1: [1.5, 3.0] });
});

