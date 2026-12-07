/**
 * Six deterministic built-in engineering presets showcasing all Plotter modes:
 *   1. RLC Multi-Corner Step Response (multi-run PVT overlay: TT / FF / SS)
 *   2. 10 Gbps SerDes NRZ Eye Diagram (ISI + jitter + noise)
 *   3. Mixed-Signal SPI + DAC VCD Capture (digital buses + analog output)
 *   4. 2nd-Order Bode Frequency Sweep (log X, dual Y: Gain dB + Phase deg)
 *   5. Sensor Calibration Sweep (scatter + outliers + polynomial regression)
 *   6. Differential Amplifier Transient (auto dual-Y V vs A, calculator & FFT ready)
 */

import { WaveformDataset } from '../waveforms/types';
import { PlotDataset, fromWaveformDataset } from './data/dataset';
import { parseVcdText } from '../waveforms/vcd';
import { CursorState, FigureConfig, TraceConfig } from './types';

/**
 * The examples keep the colours they were made with (before the Okabe–Ito default palette, D24, U6b); lime is a
 * shade darker so every one has 3:1 on the light canvas. On the High Contrast canvas they are moved to 7:1 when drawn.
 */
const PRESET_LIGHT = ['#0f766e', '#d97706', '#2563eb', '#dc2626', '#7c3aed', '#0891b2', '#629e0d', '#be185d'];
const PRESET_DARK = ['#facc15', '#38bdf8', '#4ade80', '#fb7185', '#c084fc', '#fb923c', '#2dd4bf', '#f472b6'];

export interface BuiltPreset {
  datasets: PlotDataset[];
  traces: TraceConfig[];
  figure: FigureConfig;
  cursors: CursorState;
}

export interface PlotterPreset {
  id: string;
  titleKey: string;
  descKey: string;
  badge: string;
  build: () => BuiltPreset;
}

/** What the builders below make: the reader's form, converted by `PLOTTER_PRESETS` (float64, uniform axes detected). */
type RawPreset = Omit<BuiltPreset, 'datasets'> & { datasets: WaveformDataset[] };

/** Deterministic PRNG (mulberry32) so presets are reproducible across renders and tests. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rng: () => number): number {
  const u1 = Math.max(1e-9, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

export function createBaseFigure(overrides: Partial<FigureConfig> = {}): FigureConfig {
  return {
    title: '',
    xLabel: 'Time [s]',
    yLeftLabel: 'Voltage [V]',
    yRightLabel: '',
    mode: 'line',
    theme: 'auto',
    xScale: 'linear',
    yLeftScale: 'linear',
    yRightScale: 'linear',
    showGrid: true,
    showMinorGrid: false,
    showLegend: true,
    legendPos: 'upper-right',
    subplotMode: 'single',
    autoDualY: true,
    aspectRatio: 16 / 9,
    xLim: null,
    yLeftLim: null,
    yRightLim: null,
    homeXLim: null,
    homeYLeftLim: null,
    showXLabel: true,
    showYLabel: true,
    showXTicks: true,
    showYTicks: true,
    xTickFormat: 'si',
    yTickFormat: 'si',
    xDisplayRange: null,
    yDisplayRange: null,
    refLines: [],
    spans: [],
    markers: [],
    annotations: [],
    xyXTraceId: null,
    eye: { uiPeriod: 1e-10, triggerOffset: 0, uiSpan: 2, threshold: null },
    histogram: { bins: 28, density: true, showGaussianFit: true },
    regression: { enabled: false, traceId: null, degree: 1 },
    exportShowCursors: false,
    ...overrides,
  };
}

function buildRlcCorners() {
  const n = 500;
  const tMax = 20e-6;
  const x = new Float64Array(n);
  const vIn = new Float64Array(n);
  const vTt = new Float64Array(n);
  const vFf = new Float64Array(n);
  const vSs = new Float64Array(n);

  const stepResponse = (t: number, t0: number, wn: number, zeta: number): number => {
    if (t <= t0) return 0;
    const dt = t - t0;
    const wd = wn * Math.sqrt(Math.max(1e-6, 1 - zeta * zeta));
    const phi = Math.atan2(Math.sqrt(1 - zeta * zeta), zeta);
    return 3.3 * (1 - (Math.exp(-zeta * wn * dt) / Math.sqrt(1 - zeta * zeta)) * Math.sin(wd * dt + phi));
  };

  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1)) * tMax;
    x[i] = t;
    // Smooth 150 ns input edge at t = 2 us
    vIn[i] = t < 2e-6 ? 0 : t < 2.15e-6 ? 3.3 * ((t - 2e-6) / 0.15e-6) : 3.3;
    vTt[i] = stepResponse(t, 2.08e-6, 2 * Math.PI * 185e3, 0.28);
    vFf[i] = stepResponse(t, 2.03e-6, 2 * Math.PI * 225e3, 0.21);
    vSs[i] = stepResponse(t, 2.16e-6, 2 * Math.PI * 145e3, 0.39);
  }

  const dsTT: WaveformDataset = {
    id: 'preset_rlc_tt',
    name: 'rlc_step_TT.raw',
    runLabel: 'TT (27°C)',
    format: 'preset',
    x,
    xName: 'Time',
    xUnit: 's',
    sampleRateHz: (n - 1) / tMax,
    channels: [
      { id: 'ch_vin', name: 'V(in)', unit: 'V', kind: 'analog', values: vIn, group: 'TT (27°C)' },
      { id: 'ch_vout_tt', name: 'V(out)', unit: 'V', kind: 'analog', values: vTt, group: 'TT (27°C)' },
    ],
    warnings: [],
  };
  const dsFF: WaveformDataset = {
    id: 'preset_rlc_ff',
    name: 'rlc_step_FF.raw',
    runLabel: 'FF (-40°C)',
    format: 'preset',
    x: new Float64Array(x),
    xName: 'Time',
    xUnit: 's',
    sampleRateHz: (n - 1) / tMax,
    channels: [
      { id: 'ch_vout_ff', name: 'V(out)', unit: 'V', kind: 'analog', values: vFf, group: 'FF (-40°C)' },
    ],
    warnings: [],
  };
  const dsSS: WaveformDataset = {
    id: 'preset_rlc_ss',
    name: 'rlc_step_SS.raw',
    runLabel: 'SS (125°C)',
    format: 'preset',
    x: new Float64Array(x),
    xName: 'Time',
    xUnit: 's',
    sampleRateHz: (n - 1) / tMax,
    channels: [
      { id: 'ch_vout_ss', name: 'V(out)', unit: 'V', kind: 'analog', values: vSs, group: 'SS (125°C)' },
    ],
    warnings: [],
  };

  const pal = PRESET_LIGHT;
  const traces: TraceConfig[] = [
    {
      id: 'tr_vin', datasetId: dsTT.id, channelId: 'ch_vin', label: 'V(in)', unit: 'V',
      visible: true, color: '#64748b', lineWidth: 1.5, lineStyle: 'dashed', marker: 'none', markerSize: 4, opacity: 0.9, yAxis: 'left', subplot: 0,
    },
    {
      id: 'tr_tt', datasetId: dsTT.id, channelId: 'ch_vout_tt', label: 'V(out) — TT', unit: 'V',
      visible: true, color: pal[0], lineWidth: 2.2, lineStyle: 'solid', marker: 'none', markerSize: 4, opacity: 1, yAxis: 'left', subplot: 0,
    },
    {
      id: 'tr_ff', datasetId: dsFF.id, channelId: 'ch_vout_ff', label: 'V(out) — FF', unit: 'V',
      visible: true, color: pal[1], lineWidth: 1.9, lineStyle: 'solid', marker: 'none', markerSize: 4, opacity: 0.95, yAxis: 'left', subplot: 0,
    },
    {
      id: 'tr_ss', datasetId: dsSS.id, channelId: 'ch_vout_ss', label: 'V(out) — SS', unit: 'V',
      visible: true, color: pal[2], lineWidth: 1.9, lineStyle: 'solid', marker: 'none', markerSize: 4, opacity: 0.95, yAxis: 'left', subplot: 0,
    },
  ];

  return {
    datasets: [dsTT, dsFF, dsSS],
    traces,
    figure: createBaseFigure({
      title: 'RLC Driver Step Response — PVT Corner Overlay',
      xLabel: 'Time [s]',
      yLeftLabel: 'Voltage [V]',
      mode: 'line',
      theme: 'auto',
      refLines: [
        { id: 'ref_vdd', orientation: 'h', value: 3.3, label: 'VDD = 3.3 V', color: '#94a3b8', subplot: 0, yAxis: 'left' },
      ],
    }),
    cursors: { enabled: true, a: 2.0e-6, b: 4.9e-6 },
  };
}

function buildSerdesEye(): RawPreset {
  const rng = mulberry32(42071);
  const ui = 100e-12; // 10 Gbps -> 100 ps UI
  const spb = 24; // samples per bit
  const numBits = 128;
  const n = numBits * spb;
  const dt = ui / spb;
  const x = new Float64Array(n);
  const y = new Float64Array(n);

  // PRBS-7 sequence
  let lfsr = 0x7f;
  const bits: number[] = [];
  for (let b = 0; b < numBits; b++) {
    const outBit = lfsr & 1;
    bits.push(outBit ? 0.45 : -0.45);
    const fb = ((lfsr >> 6) ^ (lfsr >> 5)) & 1;
    lfsr = ((lfsr << 1) | fb) & 0x7f;
  }

  // Single-pole channel filter (ISI) + deterministic & random timing jitter + Gaussian noise
  let state = -0.45;
  const tau = 0.24 * ui;
  const alpha = dt / (tau + dt);

  for (let b = 0; b < numBits; b++) {
    const jitterSamples = Math.round((gaussian(rng) * 0.028 + 0.015 * Math.sin(b * 0.7)) * spb);
    for (let s = 0; s < spb; s++) {
      const idx = b * spb + s;
      x[idx] = idx * dt;
      const bIdx = Math.min(numBits - 1, Math.max(0, b + (s + jitterSamples < 0 ? -1 : s + jitterSamples >= spb ? 1 : 0)));
      const target = bits[bIdx];
      state = state + alpha * (target - state);
      y[idx] = state + gaussian(rng) * 0.018;
    }
  }

  const ds: WaveformDataset = {
    id: 'preset_serdes',
    name: 'serdes_10g_rx.csv',
    runLabel: 'RX Equalized',
    format: 'preset',
    x,
    xName: 'Time',
    xUnit: 's',
    sampleRateHz: 1 / dt,
    channels: [
      { id: 'ch_rx_diff', name: 'V(rx_diff)', unit: 'V', kind: 'analog', values: y, group: 'RX Equalized' },
    ],
    warnings: [],
  };

  return {
    datasets: [ds],
    traces: [
      {
        id: 'tr_eye', datasetId: ds.id, channelId: 'ch_rx_diff', label: 'V(rx_diff) 10 Gbps NRZ', unit: 'V',
        visible: true, color: '#38bdf8', lineWidth: 1.3, lineStyle: 'solid', marker: 'none', markerSize: 3, opacity: 0.45, yAxis: 'left', subplot: 0,
      },
    ],
    figure: createBaseFigure({
      title: '10 Gbps SerDes NRZ Eye Diagram (PRBS-7, ISI + Jitter)',
      xLabel: 'Unit Interval Time [s]',
      yLeftLabel: 'Differential Voltage [V]',
      mode: 'eye',
      theme: 'dark-scope',
      eye: { uiPeriod: ui, triggerOffset: 0.17 * ui, uiSpan: 2, threshold: 0, uiFrom: 'visitor' },
    }),
    cursors: { enabled: false, a: 0.5 * ui, b: 1.5 * ui },
  };
}

function buildMixedVcd() {
  // Build a crisp IEEE 1364 VCD capture of an SPI transaction driving an 8-bit DAC
  const vcdLines = [
    '$timescale 10ns $end',
    '$scope module tb $end',
    '$scope module spi $end',
    '$var wire 1 ! sclk $end',
    '$var wire 1 " cs_n $end',
    '$var wire 1 # mosi $end',
    '$var wire 4 $ state[3:0] $end',
    '$var wire 8 % dac_code[7:0] $end',
    '$upscope $end',
    '$upscope $end',
    '$enddefinitions $end',
    '$dumpvars',
    '0!',
    '1"',
    '0#',
    'b0000 $',
    'b00100000 %',
    '$end',
  ];

  const txBytes = [0x3a, 0x9c, 0xe4, 0x62];
  let tick = 4;
  for (let frame = 0; frame < txBytes.length; frame++) {
    const val = txBytes[frame];
    vcdLines.push(`#${tick}`, '0"', 'b0001 $');
    tick += 4;
    for (let bit = 7; bit >= 0; bit--) {
      const b = (val >> bit) & 1;
      vcdLines.push(`#${tick}`, `${b}#`, '1!', `b${(2 + ((7 - bit) % 2)).toString(2).padStart(4, '0')} $`);
      tick += 3;
      vcdLines.push(`#${tick}`, '0!');
      tick += 3;
    }
    vcdLines.push(`#${tick}`, '1"', 'b0100 $', `b${val.toString(2).padStart(8, '0')} %`);
    tick += 10;
    vcdLines.push(`#${tick}`, 'b0000 $');
    tick += 6;
  }

  const vcdDs = parseVcdText(vcdLines.join('\n'), 'spi_dac_capture.vcd', 'SPI VCD');

  // Synthesize matching analog DAC output waveform on the same time span
  const tEnd = vcdDs.x[vcdDs.x.length - 1];
  const nAnalog = 400;
  const ax = new Float64Array(nAnalog);
  const aVout = new Float64Array(nAnalog);
  const dacTrack = vcdDs.channels[4].digital!;

  let vState = (0x20 / 255) * 3.3;
  const dt = tEnd / (nAnalog - 1);
  const tau = 80e-9;
  for (let i = 0; i < nAnalog; i++) {
    const t = i * dt;
    ax[i] = t;
    // Find latest digital code at t
    let code = 0x20;
    for (let k = 0; k < dacTrack.times.length; k++) {
      if (dacTrack.times[k] <= t) code = Number.parseInt(dacTrack.values[k], 2) || 0;
      else break;
    }
    const target = (code / 255) * 3.3;
    vState += (dt / (tau + dt)) * (target - vState);
    aVout[i] = vState;
  }

  const analogDs: WaveformDataset = {
    id: 'preset_dac_analog',
    name: 'dac_vout.csv',
    runLabel: 'DAC Analog',
    format: 'preset',
    x: ax,
    xName: 'Time',
    xUnit: 's',
    sampleRateHz: 1 / dt,
    channels: [
      { id: 'ch_dac_vout', name: 'V(dac_out)', unit: 'V', kind: 'analog', values: aVout, group: 'DAC Analog' },
    ],
    warnings: [],
  };

  const pal = PRESET_DARK;
  const traces: TraceConfig[] = [
    ...vcdDs.channels.map((ch, idx): TraceConfig => ({
      id: `tr_vcd_${idx}`,
      datasetId: vcdDs.id,
      channelId: ch.id,
      label: ch.name,
      unit: ch.unit,
      visible: true,
      color: pal[idx % pal.length],
      lineWidth: 1.8,
      lineStyle: 'solid',
      marker: 'none',
      markerSize: 3,
      opacity: 1,
      yAxis: 'left',
      subplot: 0,
      radix: ch.digital?.radix ?? 'hex',
    })),
    {
      id: 'tr_dac_analog',
      datasetId: analogDs.id,
      channelId: 'ch_dac_vout',
      label: 'V(dac_out) [Analog]',
      unit: 'V',
      visible: true,
      color: '#facc15',
      lineWidth: 2.2,
      lineStyle: 'solid',
      marker: 'none',
      markerSize: 3,
      opacity: 1,
      yAxis: 'left',
      subplot: 1,
    },
  ];

  return {
    datasets: [vcdDs, analogDs],
    traces,
    figure: createBaseFigure({
      title: 'Mixed-Signal SPI Bus (VCD) + 8-Bit DAC Analog Output',
      xLabel: 'Time [s]',
      yLeftLabel: 'DAC Output [V]',
      mode: 'digital',
      theme: 'dark-scope',
      subplotMode: 'stacked',
      showLegend: false,
    }),
    cursors: { enabled: true, a: 0.4e-6, b: 1.5e-6 },
  };
}

function buildBodeFilter(): RawPreset {
  const n = 360;
  const fMin = 10;
  const fMax = 1e6;
  const f0 = 10e3;
  const q = 2.6;

  const freq = new Float64Array(n);
  const gainDb = new Float64Array(n);
  const phaseDeg = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    const f = fMin * Math.pow(fMax / fMin, i / (n - 1));
    freq[i] = f;
    const u = f / f0;
    const re = 1 - u * u;
    const im = u / q;
    const mag = 1 / Math.hypot(re, im);
    gainDb[i] = 20 * Math.log10(Math.max(mag, 1e-12));
    phaseDeg[i] = -(Math.atan2(im, re) * 180) / Math.PI;
  }

  const ds: WaveformDataset = {
    id: 'preset_bode',
    name: 'rlc_lpf_ac.raw',
    runLabel: 'AC Sweep',
    format: 'preset',
    x: freq,
    xName: 'Frequency',
    xUnit: 'Hz',
    xLogDefault: true,
    channels: [
      { id: 'ch_bode_db', name: '|H(jω)|', unit: 'dB', kind: 'analog', values: gainDb, group: 'AC Sweep' },
      { id: 'ch_bode_deg', name: '∠H(jω)', unit: 'deg', kind: 'analog', values: phaseDeg, group: 'AC Sweep' },
    ],
    warnings: [],
  };

  return {
    datasets: [ds],
    traces: [
      {
        id: 'tr_bode_db', datasetId: ds.id, channelId: 'ch_bode_db', label: 'Magnitude [dB]', unit: 'dB',
        visible: true, color: '#1f77b4', lineWidth: 2.3, lineStyle: 'solid', marker: 'none', markerSize: 4, opacity: 1, yAxis: 'left', subplot: 0,
      },
      {
        id: 'tr_bode_deg', datasetId: ds.id, channelId: 'ch_bode_deg', label: 'Phase [deg]', unit: 'deg',
        visible: true, color: '#d62728', lineWidth: 1.9, lineStyle: 'dashed', marker: 'none', markerSize: 4, opacity: 0.92, yAxis: 'right', subplot: 0,
      },
    ],
    figure: createBaseFigure({
      title: '2nd-Order Low-Pass Filter Bode Plot (f₀ = 10 kHz, Q = 2.6)',
      xLabel: 'Frequency [Hz]',
      yLeftLabel: 'Magnitude [dB]',
      yRightLabel: 'Phase [deg]',
      mode: 'line',
      theme: 'ieee-paper',
      xScale: 'log',
      showMinorGrid: true,
      autoDualY: true,
      refLines: [
        { id: 'ref_m3db', orientation: 'h', value: -3, label: '-3 dB', color: '#64748b', subplot: 0, yAxis: 'left' },
        { id: 'ref_f0', orientation: 'v', value: 10e3, label: 'f₀ = 10 kHz', color: '#059669', subplot: 0, yAxis: 'left' },
      ],
    }),
    cursors: { enabled: true, a: 1e3, b: 100e3 },
  };
}

function buildSensorFit(): RawPreset {
  const rng = mulberry32(99103);
  const n = 72;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const tempC = -20 + (i / (n - 1)) * 120;
    x[i] = tempC;
    // Slightly nonlinear thermistor voltage + measurement noise
    y[i] = 0.52 + 0.0195 * tempC + 3.8e-5 * tempC * tempC + gaussian(rng) * 0.095;
  }

  const ds: WaveformDataset = {
    id: 'preset_sensor',
    name: 'temp_sensor_cal.csv',
    runLabel: 'Lab Bench',
    format: 'preset',
    x,
    xName: 'Temperature',
    xUnit: '°C',
    channels: [
      { id: 'ch_vtemp', name: 'V(sensor)', unit: 'V', kind: 'analog', values: y, group: 'Lab Bench' },
    ],
    warnings: [],
  };

  return {
    datasets: [ds],
    traces: [
      {
        id: 'tr_sensor', datasetId: ds.id, channelId: 'ch_vtemp', label: 'Measured V(sensor)', unit: 'V',
        visible: true, color: '#4c72b0', lineWidth: 1.5, lineStyle: 'solid', marker: 'circle', markerSize: 5, opacity: 0.9, yAxis: 'left', subplot: 0,
      },
    ],
    figure: createBaseFigure({
      title: 'Temperature Sensor Calibration Sweep & Quadratic Fit',
      xLabel: 'Temperature [°C]',
      yLeftLabel: 'Sensor Output [V]',
      mode: 'scatter',
      theme: 'seaborn-clean',
      regression: { enabled: true, traceId: 'tr_sensor', degree: 2 },
    }),
    cursors: { enabled: false, a: 0, b: 85 },
  };
}

function buildDiffAmp(): RawPreset {
  const n = 1024;
  const fs = 1e6; // 1 MSa/s -> 1.024 ms window
  const x = new Float64Array(n);
  const vOutp = new Float64Array(n);
  const vOutn = new Float64Array(n);
  const iVdd = new Float64Array(n);

  const fFund = 15625; // coherent 16 cycles in 1024 pts
  for (let i = 0; i < n; i++) {
    const t = i / fs;
    x[i] = t;
    const cm = 1.65 + 0.06 * Math.sin(2 * Math.PI * 3 * fFund * t);
    const diff = 0.82 * Math.sin(2 * Math.PI * fFund * t) + 0.028 * Math.sin(2 * Math.PI * 3 * fFund * t + 0.3);
    vOutp[i] = cm + 0.5 * diff;
    vOutn[i] = cm - 0.5 * diff;
    iVdd[i] = 12.5e-3 + 2.8e-3 * Math.abs(Math.sin(2 * Math.PI * fFund * t));
  }

  const ds: WaveformDataset = {
    id: 'preset_diffamp',
    name: 'diffamp_tran.raw',
    runLabel: 'Transient',
    format: 'preset',
    x,
    xName: 'Time',
    xUnit: 's',
    sampleRateHz: fs,
    channels: [
      { id: 'ch_outp', name: 'V(outp)', unit: 'V', kind: 'analog', values: vOutp, group: 'Transient' },
      { id: 'ch_outn', name: 'V(outn)', unit: 'V', kind: 'analog', values: vOutn, group: 'Transient' },
      { id: 'ch_ivdd', name: 'I(vdd)', unit: 'A', kind: 'analog', values: iVdd, group: 'Transient' },
    ],
    warnings: [],
  };

  return {
    datasets: [ds],
    traces: [
      {
        id: 'tr_outp', datasetId: ds.id, channelId: 'ch_outp', label: 'V(outp)', unit: 'V',
        visible: true, color: '#1f77b4', lineWidth: 2, lineStyle: 'solid', marker: 'none', markerSize: 4, opacity: 1, yAxis: 'left', subplot: 0,
      },
      {
        id: 'tr_outn', datasetId: ds.id, channelId: 'ch_outn', label: 'V(outn)', unit: 'V',
        visible: true, color: '#e4720d', lineWidth: 2, lineStyle: 'solid', marker: 'none', markerSize: 4, opacity: 1, yAxis: 'left', subplot: 0,
      },
      {
        id: 'tr_ivdd', datasetId: ds.id, channelId: 'ch_ivdd', label: 'I(vdd)', unit: 'A',
        visible: true, color: '#2ca02c', lineWidth: 1.7, lineStyle: 'dashed', marker: 'none', markerSize: 4, opacity: 0.9, yAxis: 'right', subplot: 0,
      },
    ],
    figure: createBaseFigure({
      title: 'Differential Amplifier Transient — Auto Dual-Y (Voltage & Supply Current)',
      xLabel: 'Time [s]',
      yLeftLabel: 'Output Voltage [V]',
      yRightLabel: 'Supply Current [A]',
      mode: 'line',
      theme: 'mpl-default',
      autoDualY: true,
    }),
    cursors: { enabled: true, a: 0.0001, b: 0.000164 },
  };
}

const RAW_PRESETS: Array<Omit<PlotterPreset, 'build'> & { build: () => RawPreset }> = [
  {
    id: 'rlc-corners',
    titleKey: 'plotter.preset.rlc.title',
    descKey: 'plotter.preset.rlc.desc',
    badge: 'Multi-Run',
    build: buildRlcCorners,
  },
  {
    id: 'serdes-eye',
    titleKey: 'plotter.preset.eye.title',
    descKey: 'plotter.preset.eye.desc',
    badge: 'Eye Diagram',
    build: buildSerdesEye,
  },
  {
    id: 'mixed-vcd',
    titleKey: 'plotter.preset.vcd.title',
    descKey: 'plotter.preset.vcd.desc',
    badge: 'VCD + Analog',
    build: buildMixedVcd,
  },
  {
    id: 'bode-filter',
    titleKey: 'plotter.preset.bode.title',
    descKey: 'plotter.preset.bode.desc',
    badge: 'Dual-Y Log',
    build: buildBodeFilter,
  },
  {
    id: 'sensor-fit',
    titleKey: 'plotter.preset.sensor.title',
    descKey: 'plotter.preset.sensor.desc',
    badge: 'Scatter + Fit',
    build: buildSensorFit,
  },
  {
    id: 'spice-diffamp',
    titleKey: 'plotter.preset.diffamp.title',
    descKey: 'plotter.preset.diffamp.desc',
    badge: 'Dual-Y + FFT',
    build: buildDiffAmp,
  },
];

export const PLOTTER_PRESETS: PlotterPreset[] = RAW_PRESETS.map((p) => ({
  ...p,
  build: (): BuiltPreset => {
    const raw = p.build();
    return { ...raw, datasets: raw.datasets.map((d) => fromWaveformDataset(d, { precision: 'f64' })) };
  },
}));
