import assert from 'node:assert/strict';
import test from 'node:test';

import { parseNpyDataset, parseTextDataset, parseWavDataset } from '../fft/data/parsers';
import {
  buildBitPwlCorners,
  computeRequiredBitWidth,
  extractBitStreams,
  reconstructCodesFromBits,
} from './bitstream';
import {
  exportBitSplitCsv,
  exportBitSplitNpy,
  exportBitSplitSpicePwl,
  exportCsv,
  exportNpy,
  exportSingleBitCsv,
  exportSingleBitNpy,
  exportSingleBitSpicePwl,
  exportSpicePwl,
  exportWav,
} from './export';
import {
  buildMultitoneComb,
  computeSchroederPhases,
  computeSpectrumPreview,
  generateStimulus,
  snapTonesToPrimeBins,
} from './generate';
import { generatePrbsBits, PRBS_SPECS } from './prbs';
import {
  createDefaultConfig,
  createStimulusPresets,
  DEFAULT_BIT_OPTIONS,
  DEFAULT_CSV_OPTIONS,
  DEFAULT_NPY_OPTIONS,
  DEFAULT_SPICE_OPTIONS,
  DEFAULT_WAV_OPTIONS,
} from './presets';
import { createPrng, generateNoiseArray } from './prng';

test('PRBS-7 and PRBS-9 LFSR sequences have exact maximal periods and balanced 1s/0s', () => {
  for (const order of [7, 9, 11] as const) {
    const period = PRBS_SPECS[order].periodBits;
    const bits = generatePrbsBits(order, period * 2, (1 << order) - 1, false);
    let ones = 0;
    for (let i = 0; i < period; i++) {
      ones += bits[i];
      // Sequence must repeat identically after exact maximal period 2^n - 1
      assert.equal(bits[i], bits[i + period], `PRBS-${order} should repeat at period ${period}`);
    }
    assert.equal(ones, (period + 1) / 2, `PRBS-${order} must contain exactly 2^(n-1) ones per period`);
  }
});

test('Coherent single-tone stimulus has zero spectral leakage in rectangular FFT', () => {
  const cfg = createDefaultConfig();
  cfg.fs = 48000;
  cfg.nSamples = 4096;
  cfg.multitone = {
    coherentSnap: true,
    tones: [{ id: 't1', enabled: true, cycles: 83, freqHz: (83 * 48000) / 4096, amplitude: 1.0, phaseDeg: 0 }],
  };
  const gen = generateStimulus(cfg);
  assert.equal(gen.stats.coherentStatus, 'coherent');
  assert.ok(Math.abs(gen.stats.rms - Math.SQRT1_2) < 1e-6);

  const spec = computeSpectrumPreview(gen.values, cfg.fs, 'rect');
  assert.ok(Math.abs(spec.magDb[83] - 0) < 1e-6, `Expected 0 dBV at bin 83, got ${spec.magDb[83]}`);
  // Adjacent bin must be at numerical noise floor (< -220 dB)
  assert.ok(spec.magDb[82] < -200, `Unexpected spectral leakage at bin 82: ${spec.magDb[82]} dB`);
  assert.ok(spec.magDb[84] < -200, `Unexpected spectral leakage at bin 84: ${spec.magDb[84]} dB`);
});

test('Schroeder phase optimization significantly reduces crest factor of multi-tone comb', () => {
  // 1. Evenly spaced 8-tone harmonic comb (cosine-aligned 90° worst-case vs Schroeder)
  const evenWorst = Array.from({ length: 8 }, (_, i) => ({
    id: `e-${i}`,
    enabled: true,
    cycles: (i + 1) * 16,
    freqHz: ((i + 1) * 16 * 1e6) / 4096,
    amplitude: 0.25,
    phaseDeg: 90,
  }));
  const evenSchroeder = computeSchroederPhases(evenWorst, 1e6, 4096, true);
  const cfgBase = createDefaultConfig();
  cfgBase.fs = 1e6;
  cfgBase.nSamples = 4096;
  const genEvenWorst = generateStimulus({ ...cfgBase, multitone: { coherentSnap: true, tones: evenWorst } });
  const genEvenSchroeder = generateStimulus({ ...cfgBase, multitone: { coherentSnap: true, tones: evenSchroeder } });
  assert.ok(
    genEvenSchroeder.stats.crestFactorDb < genEvenWorst.stats.crestFactorDb - 4.5,
    `Expected evenly spaced Schroeder crest factor (${genEvenSchroeder.stats.crestFactorDb.toFixed(2)} dB) to be >4.5 dB lower than aligned (${genEvenWorst.stats.crestFactorDb.toFixed(2)} dB)`,
  );

  // 2. Prime-bin 8-tone comb (aligned vs optimized)
  const primeAligned = buildMultitoneComb(8, 1e6, 4096, 1.0).map((t) => ({ ...t, phaseDeg: 90 }));
  const primeOpt = computeSchroederPhases(primeAligned, 1e6, 4096, true);
  const genPrimeAligned = generateStimulus({ ...cfgBase, multitone: { coherentSnap: true, tones: primeAligned } });
  const genPrimeOpt = generateStimulus({ ...cfgBase, multitone: { coherentSnap: true, tones: primeOpt } });
  assert.ok(
    genPrimeOpt.stats.crestFactorDb < genPrimeAligned.stats.crestFactorDb - 2.0,
    `Expected prime-bin optimized crest factor (${genPrimeOpt.stats.crestFactorDb.toFixed(2)} dB) to be >2.0 dB lower than aligned (${genPrimeAligned.stats.crestFactorDb.toFixed(2)} dB)`,
  );
});

test('snapTonesToPrimeBins produces distinct prime cycle counts below Nyquist', () => {
  const cfg = createDefaultConfig();
  cfg.nSamples = 1024;
  cfg.fs = 102400;
  const snapped = snapTonesToPrimeBins(
    [
      { id: 'a', enabled: true, cycles: 50, freqHz: 5000, amplitude: 0.5, phaseDeg: 0 },
      { id: 'b', enabled: true, cycles: 50, freqHz: 5000, amplitude: 0.5, phaseDeg: 0 },
      { id: 'c', enabled: true, cycles: 100, freqHz: 10000, amplitude: 0.5, phaseDeg: 0 },
    ],
    cfg.fs,
    cfg.nSamples,
  );
  const bins = snapped.map((t) => t.cycles);
  assert.equal(new Set(bins).size, 3, 'Snapped prime bins must be distinct');
  for (const b of bins) {
    assert.ok(b >= 3 && b < 512 && b % 2 === 1);
  }
});

test('Ramp modes produce accurate endpoints, dwell holds, triangle symmetry, and staircase steps', () => {
  const cfg = createDefaultConfig();
  cfg.kind = 'ramp';
  cfg.fs = 1000;
  cfg.nSamples = 1001;
  cfg.ramp = {
    mode: 'linear-up',
    vStart: -2,
    vEnd: 3,
    cycles: 1,
    symmetry: 0.5,
    steps: 8,
    holdStartPct: 10,
    holdEndPct: 10,
  };
  const up = generateStimulus(cfg);
  assert.ok(Math.abs(up.values[0] - -2) < 1e-12);
  assert.ok(Math.abs(up.values[100] - -2) < 1e-12); // end of 10% start hold
  assert.ok(Math.abs(up.values[500] - 0.5) < 1e-9); // midpoint
  assert.ok(Math.abs(up.values[900] - 3) < 1e-12); // start of 10% end hold
  assert.ok(Math.abs(up.values[1000] - 3) < 1e-12);

  cfg.ramp.mode = 'staircase';
  cfg.ramp.holdStartPct = 0;
  cfg.ramp.holdEndPct = 0;
  cfg.ramp.steps = 5;
  const stair = generateStimulus(cfg);
  const uniqueLevels = new Set(Array.from(stair.values).map((v) => Number(v.toFixed(6))));
  assert.equal(uniqueLevels.size, 5);
});

test('Noise generators are deterministic and match target RMS', () => {
  for (const type of ['white', 'pink', 'uniform'] as const) {
    const a = generateNoiseArray(16384, type, 0.25, createPrng(42));
    const b = generateNoiseArray(16384, type, 0.25, createPrng(42));
    assert.deepEqual(a, b, `${type} noise must be deterministic for same seed`);
    let sq = 0;
    for (let i = 0; i < a.length; i++) sq += a[i] * a[i];
    const rms = Math.sqrt(sq / a.length);
    assert.ok(Math.abs(rms - 0.25) < 0.015, `${type} noise RMS ${rms} drifted from target 0.25`);
  }
});

test('Random aperture jitter degrades multi-tone SNR according to -20*log10(2*pi*f*sigma_t)', () => {
  const cfg = createDefaultConfig();
  cfg.kind = 'multitone';
  cfg.fs = 100e6;
  cfg.nSamples = 16384;
  cfg.multitone = {
    coherentSnap: true,
    tones: [{ id: 't1', enabled: true, cycles: 1637, freqHz: (1637 * 100e6) / 16384, amplitude: 1.0, phaseDeg: 0 }],
  };
  cfg.impairments.jitterEnabled = true;
  cfg.impairments.rjRmsSec = 10e-12; // 10 ps RMS
  cfg.impairments.pjAmpSec = 0;
  cfg.impairments.noiseEnabled = false;

  const gen = generateStimulus(cfg);
  assert.ok(gen.stats.measuredSnrDb !== null && gen.stats.jitterSnrTheoryDb !== null);
  const diff = Math.abs(gen.stats.measuredSnrDb - gen.stats.jitterSnrTheoryDb);
  assert.ok(
    diff < 0.6,
    `Measured jitter SNR (${gen.stats.measuredSnrDb.toFixed(2)} dB) should match theory (${gen.stats.jitterSnrTheoryDb.toFixed(2)} dB)`,
  );
});

test('Export round-trip: CSV, NumPy .npy (1D/2D, f8/f4), WAV (16/24/32-bit), and SPICE PWL', () => {
  const cfg = createDefaultConfig();
  cfg.fs = 48000;
  cfg.nSamples = 512;
  const gen = generateStimulus(cfg);

  // 1. CSV round-trip via /fft/main parser
  const csvText = exportCsv(gen, cfg, DEFAULT_CSV_OPTIONS);
  const csvDs = parseTextDataset(csvText, 'stim.csv', 't-csv');
  assert.equal(csvDs.rows, 512);
  assert.equal(csvDs.columns.length, 2);
  assert.ok(csvDs.defaultFs !== null && Math.abs(csvDs.defaultFs - 48000) < 1e-3);
  assert.ok(Math.abs(csvDs.data[1][17] - gen.values[17]) < 1e-7);

  // 2. NumPy .npy round-trip (1D f8, 2D f8, 1D f4)
  for (const opts of [
    { dtype: 'f8', layout: '1d' },
    { dtype: 'f8', layout: '2d' },
    { dtype: 'f4', layout: '1d' },
  ] as const) {
    const npyBytes = exportNpy(gen, opts);
    assert.equal(npyBytes.byteLength % 4, 0);
    const npyDs = parseNpyDataset(npyBytes.buffer as ArrayBuffer, 'stim.npy', `t-npy-${opts.dtype}-${opts.layout}`);
    assert.equal(npyDs.rows, 512);
    assert.equal(npyDs.columns.length, opts.layout === '2d' ? 2 : 1);
    const valCol = opts.layout === '2d' ? 1 : 0;
    const tol = opts.dtype === 'f4' ? 1e-6 : 1e-12;
    assert.ok(Math.abs(npyDs.data[valCol][42] - gen.values[42]) < tol);
  }

  // 3. WAV round-trip (16-bit PCM, 24-bit PCM, 32-bit float)
  for (const bitDepth of [16, 24, 32] as const) {
    const wav = exportWav(gen, { ...DEFAULT_WAV_OPTIONS, bitDepth, scaling: 'fullscale', fullScalePeakV: 1.0 });
    const wavDs = parseWavDataset(wav.bytes.buffer as ArrayBuffer, `stim-${bitDepth}.wav`, `t-wav-${bitDepth}`);
    assert.equal(wavDs.rows, 512);
    assert.equal(wavDs.defaultFs, 48000);
    const tol = bitDepth === 16 ? 1e-4 : bitDepth === 24 ? 1e-6 : 1e-6;
    assert.ok(Math.abs(wavDs.data[0][25] - gen.values[25]) < tol);
  }

  // 4. SPICE PWL strict monotonicity and inline/repeat formatting
  const pwlRaw = exportSpicePwl(gen, { ...DEFAULT_SPICE_OPTIONS, style: 'file', compactCorners: false });
  const rawLines = pwlRaw.text.trim().split('\n');
  assert.equal(rawLines.length, 512);
  let prevT = -Infinity;
  for (const ln of rawLines) {
    const [tStr, vStr] = ln.trim().split(/\s+/);
    const t = Number(tStr);
    const v = Number(vStr);
    assert.ok(Number.isFinite(t) && Number.isFinite(v));
    assert.ok(t > prevT, `SPICE PWL timestamps must be strictly increasing (${t} <= ${prevT})`);
    prevT = t;
  }

  const pwlInline = exportSpicePwl(gen, { ...DEFAULT_SPICE_OPTIONS, style: 'inline', compactCorners: false });
  assert.ok(pwlInline.text.startsWith('Vstim in 0 PWL(\n+ '));
  assert.ok(pwlInline.text.trim().endsWith(')'));

  const pwlRepeat = exportSpicePwl(gen, { ...DEFAULT_SPICE_OPTIONS, style: 'repeat', compactCorners: false });
  assert.ok(pwlRepeat.text.includes('PWL repeat forever'));
  assert.ok(pwlRepeat.text.includes('endrepeat'));
});

test('Compact PRBS SPICE PWL corners reduce point count while preserving strict monotonicity', () => {
  const presets = createStimulusPresets();
  const cmos = presets.find((p) => p.id === 'prbs7-cmos-pwl');
  assert.ok(cmos);
  const gen = generateStimulus(cmos.config);
  assert.ok(gen.pwlCorners !== null);
  assert.ok(gen.pwlCorners.time.length < gen.values.length);
  for (let i = 1; i < gen.pwlCorners.time.length; i++) {
    assert.ok(gen.pwlCorners.time[i] > gen.pwlCorners.time[i - 1]);
  }
  const pwl = exportSpicePwl(gen, { ...DEFAULT_SPICE_OPTIONS, compactCorners: true });
  assert.equal(pwl.usedCompactCorners, true);
  assert.equal(pwl.pointCount, gen.pwlCorners.time.length);
});

test('All curated starter presets synthesize without NaN or Infinity', () => {
  const presets = createStimulusPresets();
  assert.ok(presets.length >= 6);
  for (const preset of presets) {
    const gen = generateStimulus(preset.config);
    assert.equal(gen.values.length, preset.config.nSamples);
    for (let i = 0; i < gen.values.length; i++) {
      assert.ok(Number.isFinite(gen.values[i]), `Preset ${preset.id} produced non-finite value at ${i}`);
      assert.ok(Number.isFinite(gen.time[i]), `Preset ${preset.id} produced non-finite time at ${i}`);
    }
    const npy = exportNpy(gen, DEFAULT_NPY_OPTIONS);
    assert.ok(npy.byteLength > 128);
  }
});

test('Normalization maps any waveform linearly between two target levels and handles flat signals', () => {
  const cfg = createDefaultConfig();
  cfg.fs = 1e6;
  cfg.nSamples = 1024;
  cfg.multitone = {
    coherentSnap: true,
    tones: [{ id: 't1', enabled: true, cycles: 37, freqHz: (37 * 1e6) / 1024, amplitude: 0.75, phaseDeg: 0 }],
  };
  cfg.impairments.normalizeEnabled = true;
  cfg.impairments.normalizeMin = 0;
  cfg.impairments.normalizeMax = 63;

  const gen = generateStimulus(cfg);
  assert.ok(Math.abs(gen.stats.min - 0) < 1e-12, `Expected min=0, got ${gen.stats.min}`);
  assert.ok(Math.abs(gen.stats.max - 63) < 1e-12, `Expected max=63, got ${gen.stats.max}`);
  assert.ok(Math.abs(gen.stats.vpp - 63) < 1e-12);
  assert.equal(gen.stats.isInteger, false);

  // Flat constant signal normalizes to midpoint without NaN
  const flatCfg = createDefaultConfig();
  flatCfg.nSamples = 64;
  flatCfg.dcOffset = 1.5;
  flatCfg.multitone.tones = [];
  flatCfg.impairments.normalizeEnabled = true;
  flatCfg.impairments.normalizeMin = 0;
  flatCfg.impairments.normalizeMax = 63;
  const flat = generateStimulus(flatCfg);
  for (let i = 0; i < flat.values.length; i++) {
    assert.equal(flat.values[i], 31.5);
  }
});

test('Integer-step DAC mode produces exact integer codes, required bit width, and realistic quantization SNR', () => {
  const cfg = createDefaultConfig();
  cfg.fs = 1e6;
  cfg.nSamples = 2048;
  cfg.multitone = {
    coherentSnap: true,
    tones: [{ id: 't1', enabled: true, cycles: 61, freqHz: (61 * 1e6) / 2048, amplitude: 1.0, phaseDeg: 0 }],
  };
  cfg.impairments.normalizeEnabled = true;
  cfg.impairments.normalizeMin = 0;
  cfg.impairments.normalizeMax = 63;
  cfg.impairments.integerStepsEnabled = true;

  const gen = generateStimulus(cfg);
  assert.equal(gen.stats.isInteger, true);
  assert.equal(gen.stats.min, 0);
  assert.equal(gen.stats.max, 63);
  assert.equal(gen.stats.requiredBits, 6);
  assert.equal(gen.stats.suggestedEncoding, 'unsigned');

  for (let i = 0; i < gen.values.length; i++) {
    assert.ok(Number.isInteger(gen.values[i]), `Sample ${i} (${gen.values[i]}) must be an exact integer`);
    assert.ok(gen.values[i] >= 0 && gen.values[i] <= 63);
  }

  // Ideal 6-bit sine quantization SNR is 6.02*6 + 1.76 ≈ 37.88 dB
  assert.ok(
    gen.stats.measuredSnrDb !== null &&
      gen.stats.measuredSnrDb > 36.0 &&
      gen.stats.measuredSnrDb < 39.5,
    `Expected ~37.9 dB 6-bit quantization SNR, got ${gen.stats.measuredSnrDb}`,
  );
});

test('Bit-stream extraction reconstructs exact integer codes across unsigned, two’s complement, and offset binary', () => {
  assert.equal(computeRequiredBitWidth(0, 63, 'unsigned'), 6);
  assert.equal(computeRequiredBitWidth(0, 64, 'unsigned'), 7);
  assert.equal(computeRequiredBitWidth(0, 255, 'unsigned'), 8);
  assert.equal(computeRequiredBitWidth(-32, 31, 'twos-complement'), 6);
  assert.equal(computeRequiredBitWidth(-33, 31, 'twos-complement'), 7);

  // Unsigned 0..63
  const unsignedVals = Float64Array.from([0, 1, 2, 17, 42, 63]);
  const extU = extractBitStreams(unsignedVals, {
    bitWidth: 'auto',
    encoding: 'unsigned',
    bitOrder: 'lsb-first',
    bitPrefix: 'D',
  });
  assert.equal(extU.bitWidth, 6);
  assert.equal(extU.overflowCount, 0);
  assert.deepEqual(extU.channels.map((c) => c.name), ['D0', 'D1', 'D2', 'D3', 'D4', 'D5']);
  // Verify code 42 (0b101010) at index 4
  assert.deepEqual(
    extU.channels.map((c) => c.bits[4]),
    [0, 1, 0, 1, 0, 1],
  );
  assert.deepEqual(Array.from(reconstructCodesFromBits(extU)), [0, 1, 2, 17, 42, 63]);

  // Two's complement -32..31 with MSB-first order
  const signedVals = Float64Array.from([-32, -17, -1, 0, 15, 31]);
  const extTc = extractBitStreams(signedVals, {
    bitWidth: 'auto',
    encoding: 'twos-complement',
    bitOrder: 'msb-first',
    bitPrefix: 'b',
  });
  assert.equal(extTc.bitWidth, 6);
  assert.deepEqual(extTc.channels.map((c) => c.name), ['b5', 'b4', 'b3', 'b2', 'b1', 'b0']);
  // -1 in 6-bit two's complement is 111111
  assert.deepEqual(
    extTc.channels.map((c) => c.bits[2]),
    [1, 1, 1, 1, 1, 1],
  );
  assert.deepEqual(Array.from(reconstructCodesFromBits(extTc)), [-32, -17, -1, 0, 15, 31]);

  // Offset binary -32..31
  const extOb = extractBitStreams(signedVals, {
    bitWidth: 6,
    encoding: 'offset-binary',
    bitOrder: 'lsb-first',
    bitPrefix: 'b',
  });
  // -32 -> 000000, 0 -> 100000 (MSB=1)
  assert.deepEqual(
    extOb.channels.map((c) => c.bits[0]),
    [0, 0, 0, 0, 0, 0],
  );
  assert.deepEqual(
    extOb.channels.map((c) => c.bits[3]),
    [0, 0, 0, 0, 0, 1],
  );
  assert.deepEqual(Array.from(reconstructCodesFromBits(extOb)), [-32, -17, -1, 0, 15, 31]);

  // Narrow bit width saturates and tracks overflowCount
  const extClamp = extractBitStreams(Float64Array.from([0, 7, 8, -2]), {
    bitWidth: 3,
    encoding: 'unsigned',
    bitOrder: 'lsb-first',
    bitPrefix: 'b',
  });
  assert.equal(extClamp.overflowCount, 2);
  assert.deepEqual(Array.from(reconstructCodesFromBits(extClamp)), [0, 7, 7, 0]);
});

test('Bit-split exports (SPICE PWL, CSV, NumPy .npy) and integer single-stream exports produce exact streams', () => {
  const cfg = createDefaultConfig();
  cfg.kind = 'ramp';
  cfg.fs = 1e6;
  cfg.nSamples = 64;
  cfg.ramp = {
    mode: 'linear-up',
    vStart: 0,
    vEnd: 63,
    cycles: 1,
    symmetry: 0.5,
    steps: 64,
    holdStartPct: 0,
    holdEndPct: 0,
  };
  cfg.impairments.normalizeEnabled = true;
  cfg.impairments.normalizeMin = 0;
  cfg.impairments.normalizeMax = 63;
  cfg.impairments.integerStepsEnabled = true;
  const gen = generateStimulus(cfg);

  // 1. Single-stream CSV writes exact integers & `code` header
  const singleCsv = exportCsv(gen, cfg, { ...DEFAULT_CSV_OPTIONS, includeMetadata: false });
  const singleLines = singleCsv.trim().split('\n');
  assert.equal(singleLines[0], 'time_s,code');
  assert.ok(singleLines[1].endsWith(',0'));
  assert.ok(singleLines[64].endsWith(',63'));

  // 2. Single-stream integer NumPy .npy (i4 and u1) round-trip
  for (const dtype of ['i4', 'u1'] as const) {
    const npyInt = exportNpy(gen, { dtype, layout: '1d' });
    const parsed = parseNpyDataset(npyInt.buffer as ArrayBuffer, `dac-${dtype}.npy`, `id-${dtype}`);
    assert.equal(parsed.rows, 64);
    assert.equal(parsed.columns.length, 1);
    assert.equal(parsed.data[0][0], 0);
    assert.equal(parsed.data[0][63], 63);
  }

  // 3. Bit-split CSV (multi-column + single-bit file)
  const bitOpts = {
    ...DEFAULT_BIT_OPTIONS,
    mode: 'bit-split' as const,
    bitWidth: 'auto' as const,
    encoding: 'unsigned' as const,
    bitOrder: 'lsb-first' as const,
    bitPrefix: 'b',
    vLow: 0,
    vHigh: 1.8,
    edgeTimeSec: 10e-9,
  };
  const splitCsv = exportBitSplitCsv(gen, cfg, { ...DEFAULT_CSV_OPTIONS, includeMetadata: false }, bitOpts);
  const splitLines = splitCsv.text.trim().split('\n');
  assert.equal(splitLines[0], 'time_s,code,b0,b1,b2,b3,b4,b5');
  assert.equal(splitLines.length, 65);
  // Row 43 is sample index 42 (code=42 = 0b101010 -> b0..b5 = 0,1,0,1,0,1)
  const row42 = splitLines[43].split(',');
  assert.equal(row42[1], '42');
  assert.deepEqual(row42.slice(2), ['0', '1', '0', '1', '0', '1']);

  const singleBitCsv = exportSingleBitCsv(gen, cfg, 0, { ...DEFAULT_CSV_OPTIONS, includeMetadata: false }, bitOpts);
  assert.equal(singleBitCsv.name, 'b0');
  assert.ok(singleBitCsv.text.startsWith('time_s,b0\n'));

  // 4. Bit-split SPICE PWL multi-source netlist + individual bit PWL strict monotonicity
  const splitSpice = exportBitSplitSpicePwl(gen, DEFAULT_SPICE_OPTIONS, bitOpts);
  assert.equal(splitSpice.extracted.bitWidth, 6);
  for (let b = 0; b < 6; b++) {
    assert.ok(splitSpice.text.includes(`Vb${b} b${b} 0 PWL(`), `Missing SPICE source for b${b}`);
    const singleBitPwl = exportSingleBitSpicePwl(gen, b, { ...DEFAULT_SPICE_OPTIONS, style: 'file' }, bitOpts);
    const pwlLines = singleBitPwl.text.trim().split('\n');
    let prevT = -Infinity;
    for (const ln of pwlLines) {
      const [tStr, vStr] = ln.trim().split(/\s+/);
      const t = Number(tStr);
      const v = Number(vStr);
      assert.ok(t > prevT, `Bit ${b} PWL timestamps must strictly increase (${t} <= ${prevT})`);
      assert.ok(Math.abs(v - 0) < 1e-9 || Math.abs(v - 1.8) < 1e-9);
      prevT = t;
    }
  }

  // Verify buildBitPwlCorners handles alternating 0/1 every single sample without timestamp inversion
  const altBits = Uint8Array.from([0, 1, 0, 1, 0, 1]);
  const altTime = Float64Array.from([0, 1e-6, 2e-6, 3e-6, 4e-6, 5e-6]);
  const altCorners = buildBitPwlCorners(altTime, altBits, 0, 3.3, 10e-6); // edge > dt should clamp safely
  for (let i = 1; i < altCorners.time.length; i++) {
    assert.ok(altCorners.time[i] > altCorners.time[i - 1]);
  }

  // 5. Bit-split NumPy .npy (2D uint8 (64, 6) + single-bit 1D uint8 (64,))
  const splitNpy = exportBitSplitNpy(gen, DEFAULT_NPY_OPTIONS, bitOpts);
  assert.deepEqual(splitNpy.shape, [64, 6]);
  assert.equal(splitNpy.dtypeDescr, '|u1');
  const parsedSplitNpy = parseNpyDataset(splitNpy.bytes.buffer as ArrayBuffer, 'bits.npy', 'id-bits');
  assert.equal(parsedSplitNpy.rows, 64);
  assert.equal(parsedSplitNpy.columns.length, 6);
  // Check sample 42 bits in parsed 2D array
  assert.deepEqual(
    parsedSplitNpy.data.map((col) => col[42]),
    [0, 1, 0, 1, 0, 1],
  );

  const singleBitNpy = exportSingleBitNpy(gen, 5, DEFAULT_NPY_OPTIONS, bitOpts);
  assert.equal(singleBitNpy.name, 'b5');
  const parsedBit5 = parseNpyDataset(singleBitNpy.bytes.buffer as ArrayBuffer, 'b5.npy', 'id-b5');
  assert.equal(parsedBit5.rows, 64);
  assert.equal(parsedBit5.data[0][0], 0);
  assert.equal(parsedBit5.data[0][63], 1);
});
