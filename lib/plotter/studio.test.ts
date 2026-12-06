import assert from 'node:assert/strict';
import { axisTimes } from './data/timeAxis';
import test from 'node:test';
import { duplicateCanvasItem } from '../../components/Plotter/usePlotterStudioHelpers';
import { ingestWithDefaults } from './defaults';
import { computeJumpedMarker } from './worker/studioJobs';
import { parseWaveformText } from '../waveforms/loaders';
import { WaveformDataset } from '../waveforms/types';
import { computeScientificFit } from './curveFit';
import { decodeI2c, decodeSpi, decodeUart, sliceAnalogToDigital } from './decoders';
import { findDirectionalExtremum, findNextThresholdCrossing } from './extrema';
import { buildEyePersistenceImage, evaluateEyeMask } from './eyePersistence';
import { evaluateWaveformExpression } from './math';
import { computeEyeDiagram, computePropagationDelay } from './measurements';
import { computeMiniFft } from './miniFft';
import { buildPyramid } from './data/pyramid';
import { fromWaveformDataset } from './data/dataset';
import { decimateSeries } from './layout';
import { parseScientificRichText } from './richText';
import { displayListSvg } from './scene/svg';
import { createBaseFigure, PLOTTER_PRESETS } from './presets';
import {
  createCursorAtPointer,
  duplicateCursorById,
  findNearestAnalogSubplotAtY,
  hitTestAnyCursor,
  listVisibleCursors,
  removeCursorById,
  removeCursorsByIds,
  resolveCursorDescriptor,
  updateCursorById,
} from './cursors';
import { computePlotLayout } from './layout';
import { CursorState, PlotMarker, ResolvedTrace } from './types';
import { shellOf } from './data/shell';

const BASE_FIGURE = PLOTTER_PRESETS[0].build().figure;

test('findDirectionalExtremum jumps cleanly to nearest peak and pit left/right', () => {
  const n = 2001;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    x[i] = i * 0.01; // 0 .. 20
    y[i] = Math.sin(x[i]);
  }
  // Peaks near pi/2 (~1.57), 5*pi/2 (~7.85), 9*pi/2 (~14.14)
  // Pits near 3*pi/2 (~4.71), 7*pi/2 (~11.00), 11*pi/2 (~17.28)
  const pRight = findDirectionalExtremum(x, y, 3.0, 'peak', 'right');
  assert.ok(pRight && Math.abs(pRight.x - (5 * Math.PI) / 2) < 0.05);
  assert.ok(pRight.y > 0.99);

  const pLeft = findDirectionalExtremum(x, y, 10.0, 'peak', 'left');
  assert.ok(pLeft && Math.abs(pLeft.x - (5 * Math.PI) / 2) < 0.05);

  const pitRight = findDirectionalExtremum(x, y, 2.0, 'pit', 'right');
  assert.ok(pitRight && Math.abs(pitRight.x - (3 * Math.PI) / 2) < 0.05);
  assert.ok(pitRight.y < -0.99);

  const pitLeft = findDirectionalExtremum(x, y, 10.0, 'pit', 'left');
  assert.ok(pitLeft && Math.abs(pitLeft.x - (3 * Math.PI) / 2) < 0.05);

  // Starting right at a peak and jumping right skips the current peak
  const nextPeak = findDirectionalExtremum(x, y, pRight.x, 'peak', 'right');
  assert.ok(nextPeak && Math.abs(nextPeak.x - (9 * Math.PI) / 2) < 0.06);

  // Returns null when no extremum exists beyond the boundary
  const noneLeft = findDirectionalExtremum(x, y, 0.2, 'peak', 'left');
  assert.equal(noneLeft, null);
});

test('findNextThresholdCrossing locates rising and falling crossings accurately', () => {
  const n = 400;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    x[i] = i * 0.05;
    y[i] = Math.sin(x[i]);
  }
  const rise = findNextThresholdCrossing(x, y, 0.5, 0, 'right', 'rising');
  assert.ok(rise !== null && Math.abs(rise.x - 2 * Math.PI) < 0.06);
  const fall = findNextThresholdCrossing(x, y, 0.5, 0, 'right', 'falling');
  assert.ok(fall !== null && Math.abs(fall.x - Math.PI) < 0.06);
});

test('Min-Max Mipmap Pyramid preserves exact peaks on 100k-point series', () => {
  const n = 100_000;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    x[i] = i;
    y[i] = Math.sin(i * 0.001);
  }
  // Inject sharp single-sample spike & dip
  y[42_123] = 9.5;
  y[71_337] = -8.25;

  const pyr = buildPyramid(y);
  assert.ok(pyr.levels.length >= 2);
  const dec = decimateSeries(x, y, 0, n - 1, 400);
  assert.ok(dec.xs.length <= 1800);
  let maxY = -Infinity;
  let minY = Infinity;
  for (let i = 0; i < dec.ys.length; i++) {
    if (dec.ys[i] > maxY) maxY = dec.ys[i];
    if (dec.ys[i] < minY) minY = dec.ys[i];
  }
  assert.ok(maxY >= 9.49);
  assert.ok(minY <= -8.24);
});

test('Eye persistence heatmap, hexagonal eye mask, and 200k-sample computeEyeDiagram', () => {
  const n = 200_000;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const ui = 1e-9;
  const dt = ui / 40;
  for (let i = 0; i < n; i++) {
    const t = i * dt;
    x[i] = t;
    const bitIdx = Math.floor(t / ui);
    const bit = ((bitIdx * 1103515245 + 12345) >>> 16) & 1;
    const phase = (t % ui) / ui;
    // Smooth NRZ eye with clear center opening
    const edge = Math.tanh((phase - 0.5) * 10) * 0.05;
    y[i] = bit ? 1.0 - Math.abs(edge) : -1.0 + Math.abs(edge);
  }
  const eyeCfg = {
    ...BASE_FIGURE.eye,
    uiPeriod: ui,
    uiSpan: 2 as const,
    renderStyle: 'persistence' as const,
    palette: 'phosphor' as const,
    mask: { enabled: true, marginX: 0.2, marginY: 0.25 },
  };
  const eye = computeEyeDiagram(x, y, eyeCfg);
  assert.ok(eye && eye.segments.length > 0 && eye.metrics);

  const img = buildEyePersistenceImage(eye.segments, 0, 2 * ui, -1.5, 1.5, 160, 100, 'phosphor');
  assert.equal(img.width, 160);
  assert.equal(img.height, 100);
  assert.equal(img.pixels.length, 160 * 100 * 4);
  assert.ok(img.maxHits > 0);

  const maskPass = evaluateEyeMask(eye.segments, eyeCfg, eye.metrics);
  assert.ok(maskPass);
  assert.equal(maskPass.passed, true);
  assert.equal(maskPass.violationCount, 0);
});

test('computePropagationDelay handles non-uniform and shifted signals cleanly', () => {
  const n = 1000;
  const x1 = new Float64Array(n);
  const y1 = new Float64Array(n);
  const x2 = new Float64Array(n);
  const y2 = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = i * 1e-9;
    x1[i] = t;
    x2[i] = t;
    y1[i] = t >= 200e-9 && t <= 600e-9 ? 3.3 : 0;
    y2[i] = t >= 215e-9 && t <= 620e-9 ? 3.3 : 0;
  }
  const pd = computePropagationDelay(x1, y1, x2, y2);
  assert.ok(pd.tpdRise !== null && Math.abs(pd.tpdRise - 15e-9) < 2e-9);
  assert.ok(pd.tpdFall !== null && Math.abs(pd.tpdFall - 20e-9) < 2e-9);
});

test('Protocol decoders: Schmitt slicer, UART, SPI, and I2C', () => {
  // Schmitt slicer
  const x = Float64Array.from([0, 1, 2, 3, 4, 5]);
  const y = Float64Array.from([0, 0.2, 3.1, 3.3, 0.1, 0]);
  const sliced = sliceAnalogToDigital(x, y, 1.65);
  assert.ok(sliced.times.length >= 2);
  assert.equal(sliced.values[0], '0');
  assert.ok(sliced.values.includes('1'));

  // UART 0x55 ('U' = 01010101 LSB first) at 1000 baud (1ms per bit)
  const bitT = 1e-3;
  const uTimes = Float64Array.from([
    0,
    1 * bitT, // start = 0
    2 * bitT, // b0 = 1
    3 * bitT, // b1 = 0
    4 * bitT, // b2 = 1
    5 * bitT, // b3 = 0
    6 * bitT, // b4 = 1
    7 * bitT, // b5 = 0
    8 * bitT, // b6 = 1
    9 * bitT, // b7 = 0
    10 * bitT, // stop = 1
    12 * bitT,
  ]);
  const uVals = ['1', '0', '1', '0', '1', '0', '1', '0', '1', '0', '1', '1'];
  const uartFrames = decodeUart(uTimes, uVals, 1000);
  assert.equal(uartFrames.length, 1);
  assert.ok(uartFrames[0].label.includes('0x55'));

  // SPI byte 0xA5 (10100101 MSB first) on 8 rising clock edges
  const clkT: number[] = [0];
  const clkV: string[] = ['0'];
  const mosiT: number[] = [0];
  const mosiV: string[] = ['0'];
  const bits = [1, 0, 1, 0, 0, 1, 0, 1];
  for (let i = 0; i < 8; i++) {
    const tBase = (i + 1) * 10e-6;
    mosiT.push(tBase - 2e-6);
    mosiV.push(String(bits[i]));
    clkT.push(tBase, tBase + 5e-6);
    clkV.push('1', '0');
  }
  const spiFrames = decodeSpi(Float64Array.from(clkT), clkV, Float64Array.from(mosiT), mosiV);
  assert.equal(spiFrames.length, 1);
  assert.equal(spiFrames[0].label, '0xA5');

  // I2C START + 0x50 Write (0b1010000_0) + ACK + STOP
  const sclT: number[] = [0, 5e-6];
  const sclV: string[] = ['1', '1'];
  const sdaT: number[] = [0, 5e-6];
  const sdaV: string[] = ['1', '0']; // START while SCL=1
  const i2cBits = [1, 0, 1, 0, 0, 0, 0, 0, 0]; // 0x50 W + ACK(0)
  for (let i = 0; i < i2cBits.length; i++) {
    const tb = 10e-6 + i * 10e-6;
    sclT.push(tb, tb + 4e-6, tb + 8e-6);
    sclV.push('0', '1', '0');
    sdaT.push(tb + 1e-6);
    sdaV.push(String(i2cBits[i]));
  }
  const tStop = 105e-6;
  sclT.push(tStop, tStop + 4e-6);
  sclV.push('1', '1');
  sdaT.push(tStop - 1e-6, tStop + 2e-6);
  sdaV.push('0', '1'); // STOP while SCL=1
  const i2cFrames = decodeI2c(Float64Array.from(sclT), sclV, Float64Array.from(sdaT), sdaV);
  assert.ok(i2cFrames.some((f) => f.label.includes('0x50')));
});

test('Waveform math evaluator supports SI literals, comparisons, if(), clamp(), Butterworth filters, rms(), envelope(), atan2()', () => {
  const n = 512;
  const fs = 10_000;
  const x = new Float64Array(n);
  const sig = new Float64Array(n);
  const cosSig = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    x[i] = i / fs;
    sig[i] = Math.sin(2 * Math.PI * 100 * x[i]) + 0.4 * Math.sin(2 * Math.PI * 3000 * x[i]);
    cosSig[i] = Math.cos(2 * Math.PI * 100 * x[i]);
  }
  const vars = new Map<string, Float64Array>([
    ['v', sig],
    ['c', cosSig],
  ]);

  const ctx = { x, channels: vars };

  const siOut = evaluateWaveformExpression('2k * 5m + 10u * 1M', ctx);
  assert.ok(Math.abs(siOut[0] - 20) < 1e-6);

  const condOut = evaluateWaveformExpression('if(v > 0, 1, -1)', ctx);
  assert.equal(condOut[1], 1);

  const clamped = evaluateWaveformExpression('clamp(v, -0.5, 0.5)', ctx);
  for (let i = 0; i < n; i++) {
    assert.ok(clamped[i] >= -0.50001 && clamped[i] <= 0.50001);
  }

  const lp = evaluateWaveformExpression('lowpass(v, 500)', ctx);
  assert.equal(lp.length, n);
  const hp = evaluateWaveformExpression('highpass(v, 1k)', ctx);
  assert.equal(hp.length, n);
  const bp = evaluateWaveformExpression('bandpass(v, 50, 400)', ctx);
  assert.equal(bp.length, n);

  const rmsOut = evaluateWaveformExpression('rms(v)', ctx);
  assert.ok(rmsOut[100] > 0.4 && rmsOut[100] < 1.2);

  const envOut = evaluateWaveformExpression('envelope(v)', ctx);
  assert.ok(envOut[125] > 0.5);

  const angOut = evaluateWaveformExpression('atan2(v, c)', ctx);
  assert.ok(Number.isFinite(angOut[10]));
});

test('Scientific Curve Fitting fits all 5 models (poly, exp, gaussian, damped-sine, power)', () => {
  const n = 120;
  const x = new Float64Array(n);
  const yPoly = new Float64Array(n);
  const yExp = new Float64Array(n);
  const yGauss = new Float64Array(n);
  const yDamp = new Float64Array(n);
  const yPow = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    const xv = 0.5 + i * 0.1;
    x[i] = xv;
    yPoly[i] = 2 * xv * xv - 3 * xv + 1;
    yExp[i] = 4 * Math.exp(-0.35 * xv) + 0.5;
    yGauss[i] = 5 * Math.exp(-0.5 * Math.pow((xv - 6) / 1.2, 2)) + 0.2;
    yDamp[i] = 3 * Math.exp(-0.2 * (xv - 0.5)) * Math.sin(2.5 * (xv - 0.5)) + 0.1;
    yPow[i] = 1.5 * Math.pow(xv, 1.8);
  }

  const fPoly = computeScientificFit(x, yPoly, 'poly', 2);
  assert.ok(fPoly && fPoly.r2 > 0.999);

  const fExp = computeScientificFit(x, yExp, 'exp', 1);
  assert.ok(fExp && fExp.r2 > 0.95);

  const fGauss = computeScientificFit(x, yGauss, 'gaussian', 1);
  assert.ok(fGauss && fGauss.r2 > 0.95);

  const fDamp = computeScientificFit(x, yDamp, 'damped-sine', 1);
  assert.ok(fDamp && fDamp.r2 > 0.85);

  const fPow = computeScientificFit(x, yPow, 'power', 1);
  assert.ok(fPow && fPow.r2 > 0.99);
});

test('computeMiniFft identifies dominant sine tone frequency', () => {
  const n = 2048;
  const fs = 10_000;
  const fTone = 1250;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    x[i] = i / fs;
    y[i] = Math.sin(2 * Math.PI * fTone * x[i]);
  }
  const fft = computeMiniFft(x, y);
  assert.ok(fft);
  assert.ok(Math.abs(fft.peakFreqHz - fTone) < 35);
});

test('Scientific rich text parses subscripts, superscripts, Greek symbols, and SVG tspans', () => {
  const runs = parseScientificRichText('V_{out} = 10^{-3} \\mu V / \\Omega');
  assert.ok(runs.some((r) => r.script === 'sub' && r.text === 'out'));
  assert.ok(runs.some((r) => r.script === 'sup' && r.text === '-3'));
  assert.ok(runs.some((r) => r.text.includes('µ') && r.text.includes('Ω')));

  const font = { weight: '500', size: 12, family: 'sans-serif' };
  const text = { k: 'text' as const, text: 'f_0 = 10^6 \\Omega', x: 0, y: 0, font, color: '#000', align: 'left' as const, baseline: 'middle' as const, rich: true };
  const svg = displayListSvg({ width: 10, height: 10, items: [text] }, { measure: () => 0 });
  assert.ok(svg.includes('<tspan'));
  assert.ok(svg.includes('Ω'));
});

test('Multi-port Touchstone .s3p parser produces 3x3 S-parameter magnitude & phase channels', () => {
  const s3p = [
    '! 3-port directional coupler sample',
    '# GHZ S DB R 50',
    '1.0  -20 0  -3 -90  -15 -180',
    '     -3 -90  -20 0  -25 45',
    '     -15 -180 -25 45 -20 0',
    '2.0  -18 10 -3.2 -120 -14 -170',
    '     -3.2 -120 -18 10 -22 30',
    '     -14 -170 -22 30 -18 10',
  ].join('\n');
  const ds = parseWaveformText(s3p, 'coupler.s3p');
  assert.equal(ds.x.length, 2);
  assert.ok(ds.channels.some((c) => c.name.includes('S11')));
  assert.ok(ds.channels.some((c) => c.name.includes('S33')));
  assert.ok(ds.channels.length >= 18); // 9 mag + 9 phase
});

test('Studio helpers: atomic batch merge, marker extremum jump, and item duplication', () => {
  const ds1: WaveformDataset = {
    id: 'ds1',
    name: 'Run 1',
    runLabel: 'Run 1',
    format: 'csv',
    x: Float64Array.from([0, 1, 2, 3, 4, 5, 6]),
    xName: 'Time',
    xUnit: 's',
    channels: [
      { id: 'c1', name: 'Vout', unit: 'V', kind: 'analog', values: Float64Array.from([0, 1, 3, 1, -2, 1, 4]) },
    ],
    warnings: [],
  };
  const ds2: WaveformDataset = { ...ds1, id: 'ds2', name: 'Run 2', runLabel: 'Run 2' };
  const merged = ingestWithDefaults({ existingDatasets: [], existingTraces: [], incoming: [shellOf(fromWaveformDataset(ds1)), shellOf(fromWaveformDataset(ds2))], figure: createBaseFigure(), replace: true, palette: ['#000'] });
  assert.equal(merged.datasets.length, 2);
  assert.equal(merged.traces.length, 2);
  assert.ok(merged.firstNewTraceId);

  const resolved: ResolvedTrace = {
    config: merged.traces[0],
    x: ds1.x,
    y: ds1.channels[0].values,
    kind: 'analog',
    runLabel: ds1.runLabel,
  };
  const mk: PlotMarker = {
    id: 'm1',
    x: 1,
    y: 1,
    traceId: resolved.config.id,
    label: 'M1',
    color: '#059669',
    subplot: 0,
    yAxis: 'left',
  };
  const jumpedPeak = computeJumpedMarker(mk, resolved, 'right', 'peak');
  assert.ok(jumpedPeak && jumpedPeak.x === 2 && jumpedPeak.y === 3);

  const jumpedPit = computeJumpedMarker(jumpedPeak, resolved, 'right', 'pit');
  assert.ok(jumpedPit && jumpedPit.x === 4 && jumpedPit.y === -2);

  const fig = { ...BASE_FIGURE, markers: [mk] };
  const dup = duplicateCanvasItem(fig, { kind: 'marker', id: 'm1' });
  assert.ok(dup && dup.patch.markers && dup.patch.markers.length === 2);
});

test('Multi-cursor engine: H/V spawn at pointer, cross-subplot drag, selection hit-test, rename/recolor, duplicate, remove', () => {
  const built = PLOTTER_PRESETS[0].build();
  const stackedTraces: ResolvedTrace[] = built.traces.slice(0, 2).map((cfg, idx) => {
    const ds = built.datasets[0];
    const ch = ds.channels.find((c) => c.id === cfg.channelId) ?? ds.channels[0];
    return {
      config: { ...cfg, visible: true, subplot: idx },
      x: axisTimes(ds.time),
      y: ch.values as Float64Array,
      kind: 'analog',
      runLabel: ds.runLabel,
    };
  });
  const stackedFigure = { ...built.figure, subplotMode: 'stacked' as const };
  let cur: CursorState = { ...built.cursors, enabled: true, yEnabled: true };
  const layout = computePlotLayout(stackedTraces, stackedFigure, 900, 560, cur);
  const analogSubs = layout.subplots.filter((s) => s.kind === 'analog');
  assert.equal(analogSubs.length, 2);

  const sub0 = analogSubs[0];
  const sub1 = analogSubs[1];

  // Nearest subplot lookup across stacked lanes and inter-subplot gap
  assert.equal(findNearestAnalogSubplotAtY(sub0.y + sub0.height * 0.5, layout)?.index, sub0.index);
  assert.equal(findNearestAnalogSubplotAtY(sub1.y + sub1.height * 0.5, layout)?.index, sub1.index);
  assert.equal(findNearestAnalogSubplotAtY(sub1.y - 2, layout)?.index, sub1.index);

  // Spawn H1 on subplot 1 and V1 over subplot 0
  const hSpawn = createCursorAtPointer(cur, 'h', sub1.x + sub1.width * 0.5, sub1.y + sub1.height * 0.5, layout);
  assert.ok(hSpawn);
  assert.equal(hSpawn.newCursor.label, 'H1');
  assert.equal(hSpawn.newCursor.subplot, sub1.index);
  cur = { ...cur, ...hSpawn.patch };

  const vSpawn = createCursorAtPointer(cur, 'v', sub0.x + sub0.width * 0.4, sub0.y + sub0.height * 0.5, layout);
  assert.ok(vSpawn);
  assert.equal(vSpawn.newCursor.label, 'V1');
  cur = { ...cur, ...vSpawn.patch };

  // Hit-test extra H1 on subplot 1 and extra V1 across subplots
  const hHit = hitTestAnyCursor(sub1.x + sub1.width * 0.5, sub1.y + sub1.height * 0.5, cur, layout, 9);
  assert.ok(hHit && hHit.cursorId === hSpawn.newCursor.id && hHit.subplot === sub1.index);
  const vHit = hitTestAnyCursor(sub0.x + sub0.width * 0.4, sub1.y + sub1.height * 0.3, cur, layout, 9);
  assert.ok(vHit && vHit.cursorId === vSpawn.newCursor.id && vHit.orientation === 'v');

  // Rename, recolor, and move built-in Y1 to subplot 1 + rename/recolor extra H1
  cur = { ...cur, ...updateCursorById(cur, 'y1', { label: 'Vref', color: '#10b981', subplot: sub1.index, value: 0.5 }) };
  const y1Desc = resolveCursorDescriptor(cur, 'y1', layout);
  assert.ok(y1Desc && y1Desc.label === 'Vref' && y1Desc.color === '#10b981' && y1Desc.subplot === sub1.index);

  cur = { ...cur, ...updateCursorById(cur, hSpawn.newCursor.id, { label: 'Limit', color: '#f97316', subplot: sub0.index }) };
  const h1Desc = resolveCursorDescriptor(cur, hSpawn.newCursor.id, layout);
  assert.ok(h1Desc && h1Desc.label === 'Limit' && h1Desc.color === '#f97316' && h1Desc.subplot === sub0.index);

  // Duplicate and remove cursors
  const dup = duplicateCursorById(cur, vSpawn.newCursor.id, layout);
  assert.ok(dup && dup.newCursor.orientation === 'v');
  cur = { ...cur, ...dup.patch };
  assert.equal(listVisibleCursors(cur, layout).length, 7); // A, B, Y1, Y2, H1, V1, V1 copy

  cur = { ...cur, ...removeCursorById(cur, dup.newCursor.id) };
  assert.equal((cur.extraCursors ?? []).length, 2);

  cur = removeCursorsByIds(cur, [hSpawn.newCursor.id, 'a']);
  assert.equal(cur.enabled, false);
  assert.equal((cur.extraCursors ?? []).length, 1);
});

