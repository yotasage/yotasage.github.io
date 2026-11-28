import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  parseDelimitedText,
  parseJsonWaveform,
  parseNpyBuffer,
  parseTouchstoneText,
  parseWavBuffer,
  parseWaveformText,
} from '../waveforms/loaders';
import { parseSpiceRawBuffer } from '../waveforms/spiceRaw';
import { formatDigitalValue, parseVcdText } from '../waveforms/vcd';
import {
  exportMatplotlibZipBundle,
  exportPlotSvg,
  exportPlotTikz,
  generateMatplotlibCode,
} from './exporters';
import { computePlotLayout, decimateSeries, niceLinearTicks, niceLogTicks } from './layout';
import { evaluateWaveformExpression } from './math';
import {
  computeEyeDiagram,
  computePropagationDelay,
  computeWaveformMeasurements,
  sampleAtX,
} from './measurements';
import { PLOTTER_PRESETS } from './presets';
import { computeHistogram, computePolynomialRegression, computeStats } from './stats';
import { ResolvedTrace } from './types';

function resolvePresetTraces(presetIndex: number): {
  traces: ResolvedTrace[];
  figure: ReturnType<typeof PLOTTER_PRESETS[number]['build']>['figure'];
  cursors: ReturnType<typeof PLOTTER_PRESETS[number]['build']>['cursors'];
} {
  const built = PLOTTER_PRESETS[presetIndex].build();
  const dsMap = new Map(built.datasets.map((d) => [d.id, d]));
  const traces: ResolvedTrace[] = [];
  for (const cfg of built.traces) {
    const ds = dsMap.get(cfg.datasetId);
    const ch = ds?.channels.find((c) => c.id === cfg.channelId);
    if (ds && ch) {
      traces.push({
        config: cfg,
        x: ds.x,
        y: ch.values,
        kind: ch.kind,
        digital: ch.digital,
        runLabel: ds.runLabel,
      });
    }
  }
  return { traces, figure: built.figure, cursors: built.cursors };
}

describe('Waveform & Data Loaders (lib/waveforms)', () => {
  it('parses CSV/TSV with units, comments, decimal comma, and SPICE suffixes', () => {
    const tsv = [
      '# Lab scope export',
      'time [s]\tV(out)\tI(vdd)',
      '0\t0,0\t1,2m',
      '10u\t1,65\t2,5m',
      '20u\t3,30\t4,0m',
    ].join('\n');
    const ds = parseDelimitedText(tsv, 'bench.tsv');
    assert.equal(ds.format, 'tsv');
    assert.equal(ds.xUnit, 's');
    assert.equal(ds.x.length, 3);
    assert.ok(Math.abs(ds.x[1] - 10e-6) < 1e-12);
    assert.equal(ds.channels.length, 2);
    assert.equal(ds.channels[0].unit, 'V');
    assert.equal(ds.channels[1].unit, 'A');
    assert.ok(Math.abs(ds.channels[0].values[2] - 3.3) < 1e-9);
    assert.ok(Math.abs(ds.channels[1].values[2] - 4e-3) < 1e-9);
  });

  it('parses ASCII and Binary SPICE .raw (both real transient and complex AC)', () => {
    const asciiRaw = [
      'Title: RC Transient',
      'Plotname: Transient Analysis',
      'Flags: real',
      'No. Variables: 2',
      'No. Points: 3',
      'Variables:',
      '\t0\ttime\ttime',
      '\t1\tv(out)\tvoltage',
      'Values:',
      '0\t0.0',
      '\t0.0',
      '1\t1.0e-6',
      '\t1.5',
      '2\t2.0e-6',
      '\t3.0',
    ].join('\n');
    const dsAscii = parseWaveformText(asciiRaw, 'rc.raw');
    assert.equal(dsAscii.format, 'spice-raw');
    assert.equal(dsAscii.x.length, 3);
    assert.equal(dsAscii.channels[0].unit, 'V');
    assert.ok(Math.abs(dsAscii.channels[0].values[2] - 3.0) < 1e-9);

    // Binary Complex AC sweep (2 freq points, 2 vars: frequency + v(out))
    const header = [
      'Title: AC Sweep',
      'Plotname: AC Analysis',
      'Flags: complex double',
      'No. Variables: 2',
      'No. Points: 2',
      'Variables:',
      '\t0\tfrequency\tfrequency',
      '\t1\tv(out)\tvoltage',
      'Binary:\n',
    ].join('\n');
    const hBytes = new TextEncoder().encode(header);
    const buf = new ArrayBuffer(hBytes.length + 2 * 2 * 16);
    new Uint8Array(buf).set(hBytes, 0);
    const dv = new DataView(buf, hBytes.length);
    // Point 0: f = 100 Hz, v(out) = 1 + 0j -> 0 dB, 0 deg
    dv.setFloat64(0, 100, true);
    dv.setFloat64(8, 0, true);
    dv.setFloat64(16, 1, true);
    dv.setFloat64(24, 0, true);
    // Point 1: f = 1000 Hz, v(out) = 0 - 0.1j -> -20 dB, -90 deg
    dv.setFloat64(32, 1000, true);
    dv.setFloat64(40, 0, true);
    dv.setFloat64(48, 0, true);
    dv.setFloat64(56, -0.1, true);

    const dsAc = parseSpiceRawBuffer(buf, 'bode.raw');
    assert.equal(dsAc.xLogDefault, true);
    assert.equal(dsAc.channels.length, 2); // dB and deg
    assert.ok(Math.abs(dsAc.channels[0].values[0] - 0) < 1e-6);
    assert.ok(Math.abs(dsAc.channels[0].values[1] - (-20)) < 1e-5);
    assert.ok(Math.abs(dsAc.channels[1].values[1] - (-90)) < 1e-5);
  });

  it('parses IEEE 1364 VCD with 1-bit and multi-bit bus signals', () => {
    const vcd = [
      '$timescale 1ns $end',
      '$scope module top $end',
      '$var wire 1 ! clk $end',
      '$var wire 8 " data[7:0] $end',
      '$upscope $end',
      '$enddefinitions $end',
      '$dumpvars',
      '0!',
      'b00001010 "',
      '$end',
      '#10',
      '1!',
      'b11110000 "',
      '#20',
      '0!',
    ].join('\n');
    const ds = parseVcdText(vcd, 'sim.vcd');
    assert.equal(ds.format, 'vcd');
    assert.equal(ds.channels.length, 2);
    assert.equal(ds.channels[0].kind, 'digital');
    assert.equal(ds.channels[1].digital?.width, 8);
    assert.equal(formatDigitalValue('11110000', 8, 'hex'), '0xF0');
    assert.equal(formatDigitalValue('00001010', 8, 'dec'), '10');
  });

  it('parses JSON, Touchstone .s1p, NumPy .npy, and WAV PCM16', () => {
    const dsJson = parseJsonWaveform('[{"t":0,"v":1},{"t":1,"v":2},{"t":2,"v":4}]', 'data.json');
    assert.equal(dsJson.x.length, 3);
    assert.equal(dsJson.channels[0].values[2], 4);

    const s1p = [
      '! 1-port S-parameter',
      '# GHZ S DB R 50',
      '1.0 -12.5 -45.0',
      '2.0 -18.0 -90.0',
    ].join('\n');
    const dsS1p = parseTouchstoneText(s1p, 'ant.s1p');
    assert.equal(dsS1p.xLogDefault, true);
    assert.ok(Math.abs(dsS1p.x[0] - 1e9) < 1);
    assert.ok(Math.abs(dsS1p.channels[0].values[1] - (-18.0)) < 1e-9);

    // Build minimal v1.0 .npy float64 shape (3,)
    const hdr = "{'descr': '<f8', 'fortran_order': False, 'shape': (3,), }   \n";
    const npyBuf = new ArrayBuffer(10 + hdr.length + 24);
    const u8 = new Uint8Array(npyBuf);
    u8.set([0x93, 0x4e, 0x55, 0x4d, 0x50, 0x59, 1, 0], 0);
    const dvNpy = new DataView(npyBuf);
    dvNpy.setUint16(8, hdr.length, true);
    u8.set(new TextEncoder().encode(hdr), 10);
    dvNpy.setFloat64(10 + hdr.length, 1.25, true);
    dvNpy.setFloat64(10 + hdr.length + 8, 2.5, true);
    dvNpy.setFloat64(10 + hdr.length + 16, 3.75, true);
    const dsNpy = parseNpyBuffer(npyBuf, 'vec.npy');
    assert.equal(dsNpy.channels[0].values[1], 2.5);

    // Build minimal 16-bit mono WAV with 4 samples at 8000 Hz
    const wavBuf = new ArrayBuffer(44 + 8);
    const wavU8 = new Uint8Array(wavBuf);
    const wavDv = new DataView(wavBuf);
    wavU8.set(new TextEncoder().encode('RIFF'), 0);
    wavDv.setUint32(4, 36 + 8, true);
    wavU8.set(new TextEncoder().encode('WAVEfmt '), 8);
    wavDv.setUint32(16, 16, true);
    wavDv.setUint16(20, 1, true);
    wavDv.setUint16(22, 1, true);
    wavDv.setUint32(24, 8000, true);
    wavDv.setUint32(28, 16000, true);
    wavDv.setUint16(32, 2, true);
    wavDv.setUint16(34, 16, true);
    wavU8.set(new TextEncoder().encode('data'), 36);
    wavDv.setUint32(40, 8, true);
    wavDv.setInt16(44, 0, true);
    wavDv.setInt16(46, 16384, true);
    wavDv.setInt16(48, 0, true);
    wavDv.setInt16(50, -16384, true);
    const dsWav = parseWavBuffer(wavBuf, 'tone.wav');
    assert.equal(dsWav.sampleRateHz, 8000);
    assert.ok(Math.abs(dsWav.channels[0].values[1] - 0.5) < 1e-4);
  });
});

describe('Waveform Calculator, Stats & Measurements (lib/plotter)', () => {
  it('evaluates SPICE node math, calculus, DSP functions, and rejects invalid syntax safely', () => {
    const n = 101;
    const x = new Float64Array(n);
    const vp = new Float64Array(n);
    const vn = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      x[i] = i * 0.1; // 0..10
      vp[i] = 2 * x[i] + 1;
      vn[i] = x[i] - 1;
    }
    const channels = new Map<string, Float64Array>([
      ['V(outp)', vp],
      ['v(outp)', vp],
      ['V(outn)', vn],
      ['v(outn)', vn],
    ]);

    const diffSig = evaluateWaveformExpression('V(outp) - V(outn)', { x, channels });
    assert.ok(Math.abs(diffSig[50] - (x[50] + 2)) < 1e-9);

    const deriv = evaluateWaveformExpression('diff(V(outp))', { x, channels });
    assert.ok(Math.abs(deriv[50] - 2.0) < 1e-6);

    const integ = evaluateWaveformExpression('integ(2)', { x, channels });
    assert.ok(Math.abs(integ[100] - 20.0) < 1e-6);

    const db = evaluateWaveformExpression('db20(10)', { x, channels });
    assert.ok(Math.abs(db[0] - 20.0) < 1e-6);

    assert.throws(() => evaluateWaveformExpression('unknown_signal + 1', { x, channels }));
    assert.throws(() => evaluateWaveformExpression('1 + * 2', { x, channels }));
  });

  it('computes accurate statistics, histogram, and polynomial regression', () => {
    const n = 100;
    const x = new Float64Array(n);
    const y = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      x[i] = i * 0.1;
      y[i] = 1.5 - 0.4 * x[i] + 0.25 * x[i] * x[i];
    }
    const st = computeStats(x, y);
    assert.ok(st);
    assert.equal(st.count, n);
    assert.ok(st.rms >= Math.abs(st.mean));
    assert.ok(st.peakToPeak > 0);

    const reg = computePolynomialRegression(x, y, 2);
    assert.ok(reg);
    assert.ok(reg.r2 > 0.999999);
    assert.ok(Math.abs(reg.coeffs[0] - 1.5) < 1e-5);
    assert.ok(Math.abs(reg.coeffs[1] - (-0.4)) < 1e-5);
    assert.ok(Math.abs(reg.coeffs[2] - 0.25) < 1e-5);

    const hist = computeHistogram(y, 12, false);
    assert.ok(hist);
    assert.equal(hist.heights.reduce((a, b) => a + b, 0), n);
  });

  it('measures rise time, period, frequency, propagation delay, and eye diagram opening', () => {
    // Square-like trapezoid wave: period = 1 ms (1 kHz), 10-90% rise = 80 us (0..100 us full ramp)
    const n = 2001;
    const tMax = 4e-3;
    const x = new Float64Array(n);
    const y = new Float64Array(n);
    const yDelayed = new Float64Array(n);
    const evalWave = (t: number): number => {
      const p = ((t % 1e-3) + 1e-3) % 1e-3;
      if (p < 100e-6) return 3.3 * (p / 100e-6);
      if (p < 500e-6) return 3.3;
      if (p < 600e-6) return 3.3 * (1 - (p - 500e-6) / 100e-6);
      return 0;
    };
    for (let i = 0; i < n; i++) {
      x[i] = (i / (n - 1)) * tMax;
      y[i] = evalWave(x[i]);
      yDelayed[i] = evalWave(x[i] - 40e-6);
    }

    const m = computeWaveformMeasurements(x, y);
    assert.ok(m);
    assert.ok(m.riseTime1090 && Math.abs(m.riseTime1090 - 80e-6) < 10e-6);
    assert.ok(m.frequency && Math.abs(m.frequency - 1000) < 25);
    assert.ok(m.dutyCyclePct && Math.abs(m.dutyCyclePct - 50) < 3);

    const delay = computePropagationDelay(x, y, x, yDelayed);
    assert.ok(delay.tpdRise !== null && Math.abs(delay.tpdRise - 40e-6) < 8e-6);

    assert.ok(Math.abs(sampleAtX(x, y, 50e-6) - 1.65) < 0.05);

    // Eye diagram preset check
    const eyePreset = resolvePresetTraces(1);
    const eyeRes = computeEyeDiagram(eyePreset.traces[0].x, eyePreset.traces[0].y, eyePreset.figure.eye);
    assert.ok(eyeRes.segments.length > 20);
    assert.ok(eyeRes.metrics && eyeRes.metrics.eyeOpeningPct > 40);
  });

  it('builds layouts, ticks, decimation, and valid SVG/TikZ/Matplotlib/ZIP exports for all presets', () => {
    const lin = niceLinearTicks(0, 3.3, 6);
    assert.ok(lin.ticks.length >= 4);
    const log = niceLogTicks(10, 1e6);
    assert.ok(log.ticks.length >= 5);

    const bigX = Float64Array.from({ length: 10000 }, (_, i) => i);
    const bigY = Float64Array.from({ length: 10000 }, (_, i) => Math.sin(i * 0.05));
    const dec = decimateSeries(bigX, bigY, 0, 9999, 200);
    assert.ok(dec.xs.length <= 402);

    for (let i = 0; i < PLOTTER_PRESETS.length; i++) {
      const { traces, figure, cursors } = resolvePresetTraces(i);
      const layout = computePlotLayout(traces, figure, 900, 500);
      assert.ok(layout.subplots.length >= 1);

      const svg = exportPlotSvg(traces, figure, cursors, 800);
      assert.ok(svg.startsWith('<svg ') && svg.endsWith('</svg>'));

      const tikz = exportPlotTikz(traces, figure);
      assert.ok(tikz.includes('\\begin{axis}') && tikz.includes('\\end{tikzpicture}'));

      const py = generateMatplotlibCode(traces, figure);
      assert.ok(py.includes('import matplotlib.pyplot as plt'));

      const zipBytes = exportMatplotlibZipBundle(traces, figure, cursors);
      assert.ok(zipBytes.byteLength > 200);
    }
  });
});
