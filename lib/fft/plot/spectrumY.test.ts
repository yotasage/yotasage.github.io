// The spectrum plot's scales and words (D6, E6, E7), the zoom FFT in every unit with its limits (E8), and the scale
// setting's sanitising.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { CZT_POINTS } from '../../dsp/limits';
import { createDefaultSetup, runAnalysis } from '../metrics/analyze';
import { DEFAULT_SPECTRUM_SCALE, decodeSettingsHash, encodeSettingsHash, sanitizeSpectrumScale } from '../state/settings';
import type { AnalysisResult, Setup, WindowKind } from '../types';
import { buildFftFigure, type FftView } from './figure';
import { traceLength, traceValueAt } from '../../plotter/traceData';
import { spectrumY } from './spectrumY';

const N = 4096;
const FS = 1e6;
const FS_PP = 2;

/** A tone of peak `amp` at bin 401 + δ with a little noise (deterministic). */
function tone(amp: number, delta: number, setup: Partial<Setup>): AnalysisResult {
  const x = new Float64Array(N);
  let seed = 12345;
  for (let i = 0; i < N; i++) {
    seed = (seed * 1103515245 + 12345) >>> 0;
    x[i] = amp * Math.sin((2 * Math.PI * (401 + delta) * i) / N + 0.3) + 1e-7 * (seed / 2 ** 32 - 0.5);
  }
  return runAnalysis({
    datasetName: 't',
    signalLabel: 'x',
    unit: 'V',
    time: null,
    samples: x,
    cmMonitor: null,
    setup: createDefaultSetup({ fs: FS, n: N, fullScale: FS_PP, ...setup }),
  });
}

const valuesOf = (t: Parameters<typeof traceLength>[0]): number[] => Array.from({ length: traceLength(t) }, (_, i) => traceValueAt(t, i));

const max = (a: ArrayLike<number>): number => {
  let m = -Infinity;
  for (let i = 0; i < a.length; i++) if (a[i] > m) m = a[i];
  return m;
};

const BASE: FftView = {
  tab: 'spectrum',
  yUnit: 'dBFS',
  xScale: 'linear',
  xLim: null,
  yLim: null,
  markers: false,
  idealFloor: false,
  noiseFloor: false,
  windowView: 'shape',
  windowCompare: null,
  windowed: false,
  windowAtF0: false,
};

describe('spectrum scale (D6)', () => {
  it('reads a coherent tone at its level on the amplitude scale for every window', () => {
    for (const window of ['hann', 'blackman-harris', 'flattop', 'kaiser', 'rectangular'] as WindowKind[]) {
      const r = tone(0.5, 0, { window });
      const want = 20 * Math.log10(0.5 / (FS_PP / 2)); // −6.02 dBFS
      assert.ok(Math.abs(max(r.spectrum.dbfs) - want) < 0.01, `${window} dBFS ${max(r.spectrum.dbfs)}`);
      assert.ok(Math.abs(max(r.spectrum.dbv) - 20 * Math.log10(0.5 / Math.SQRT2)) < 0.01, `${window} dBV`);
      const noise = spectrumY(r, 'dBFS', 'noise');
      assert.ok(Math.abs(max(noise.y) - (want - 10 * Math.log10(r.windowMetrics.enbwBins))) < 0.01, `${window} noise scale`);
    }
  });

  it('labels the axes with the scale, the window and the reference', () => {
    const r = tone(0.5, 0, { window: 'blackman-harris' });
    assert.equal(spectrumY(r, 'dBFS').label, 'Tone level, dBFS (peak-calibrated, window: 4-term Blackman–Harris)');
    assert.match(spectrumY(r, 'dBFS', 'noise').label, /^Power per bin, dBFS \(noise-calibrated, ENBW 2\.004 bins\)$/);
    assert.equal(spectrumY(r, 'nsd').label, 'Noise density, dBFS/Hz (ENBW corrected)');
    assert.equal(spectrumY(r, 'dBm').label, 'Tone level, dBm, 50 Ω (peak-calibrated, window: 4-term Blackman–Harris)');
    const k = tone(0.5, 0.3, { window: 'kaiser', windowParams: { kaiserBeta: 19.1, chebyshevDb: 100, gaussianSigma: 0.4, tukeyAlpha: 0.5 } });
    assert.match(spectrumY(k, 'dBFS').label, /window: Kaiser β 19\.1\)$/);
    // E7: no full scale → dB re 1 V², and the numbers are 10·log10 of the tone's mean square.
    const nf = tone(0.5, 0, { window: 'hann', fullScale: null });
    const y = spectrumY(nf, 'dBFS');
    assert.equal(y.label, 'Tone level, dB re 1 V² (peak-calibrated, window: Hann)');
    assert.equal(y.unit, 'dB');
    assert.ok(Math.abs(max(y.y) - 10 * Math.log10(0.125)) < 0.01);
    // The figure uses the same words (today's page: the default, the amplitude scale).
    assert.equal(buildFftFigure(r, BASE).figure.yLeftLabel, spectrumY(r, 'dBFS').label);
  });

  it('draws every Compare overlay in the chosen Y unit and scale (E27)', () => {
    const a = tone(0.5, 0, {});
    const b = tone(0.05, 0.3, { window: 'hann' });
    for (const yUnit of ['dBFS', 'dBV', 'dBm', 'asd', 'nsd'] as const) {
      for (const scale of ['tone', 'noise'] as const) {
        const built = buildFftFigure(a, { ...BASE, yUnit, scale, compare: [b] });
        const overlay = built.traces.find((t) => t.config.id === 'cmp-0');
        assert.ok(overlay, `${yUnit}: an overlay`);
        assert.deepEqual(valuesOf(overlay), Array.from(spectrumY(b, yUnit, scale).y), `${yUnit} ${scale}`);
        assert.ok(built.figure.yLeftLabel?.includes(spectrumY(a, yUnit, scale).unit), `${yUnit}: the unit in the label`);
      }
    }
    // ASD is not dBFS: the overlay is not its dBFS series (the fall-through E27 found).
    const asd = valuesOf(buildFftFigure(a, { ...BASE, yUnit: 'asd', compare: [b] }).traces[1]);
    assert.ok(Math.abs(max(asd) - max(b.spectrum.dbfs)) > 1);
  });

  it('sanitises the scale setting and keeps it in a link', () => {
    assert.equal(DEFAULT_SPECTRUM_SCALE, 'tone');
    for (const bad of [undefined, null, '', 'Tone', 'amplitude', 1, {}, ['noise']]) assert.equal(sanitizeSpectrumScale(bad), 'tone');
    assert.equal(sanitizeSpectrumScale('noise'), 'noise');
    assert.equal(sanitizeSpectrumScale('tone'), 'tone');
    const back = decodeSettingsHash(encodeSettingsHash({ v: 1, setup: {}, scale: 'noise' }));
    assert.equal(back?.scale, 'noise');
    const raw = `#s=${Buffer.from(JSON.stringify({ v: 1, setup: {}, scale: '<script>' })).toString('base64url')}`;
    assert.equal(decodeSettingsHash(raw)?.scale, 'tone');
    assert.equal(decodeSettingsHash(encodeSettingsHash({ v: 1, setup: {} }))?.scale, undefined);
  });
});

describe('zoom FFT (E8)', () => {
  it('gives every Y unit with the DFT spectrum\'s normalisation', () => {
    const r = tone(0.5, 0, { window: 'blackman-harris', estimator: 'czt', cztPoints: 513 });
    const z = r.cztView!;
    assert.ok(z && !z.cut && z.points === 513);
    for (const u of ['dBFS', 'dBV', 'dBm', 'nsd'] as const) {
      const key = u === 'dBFS' ? 'dbfs' : u === 'dBV' ? 'dbv' : u === 'dBm' ? 'dbm' : 'nsdDbfsHz';
      assert.ok(Math.abs(max(z[key]) - max(r.spectrum[key])) < 0.01, `${u}: ${max(z[key])} vs ${max(r.spectrum[key])}`);
    }
    assert.ok(Math.abs(max(z.asd) / max(r.spectrum.asd) - 1) < 1e-3);
    const y = spectrumY(r, 'dBV');
    assert.equal(y.y, z.dbv);
    assert.equal(y.label, 'Zoom FFT · Tone level, dBV (peak-calibrated, window: 4-term Blackman–Harris)');
    assert.equal(r.checks.some((c) => c.id === 'C13'), false);
  });

  it('clamps its points to lib/dsp/limits.ts and cuts a range past fs/2 with check C13', () => {
    const big = tone(0.5, 0, { window: 'hann', estimator: 'czt', cztPoints: 1e6 });
    assert.equal(big.cztView!.points, CZT_POINTS.max);
    assert.equal(big.cztView!.freqs.length, CZT_POINTS.max);
    const small = tone(0.5, 0, { window: 'hann', estimator: 'czt', cztPoints: 3 });
    assert.equal(small.cztView!.freqs.length, CZT_POINTS.min);
    const cut = tone(0.5, 0, { window: 'hann', estimator: 'czt', cztF1: 400e3, cztF2: 700e3 });
    assert.ok(cut.cztView!.cut);
    assert.equal(cut.cztView!.f2, FS / 2);
    assert.equal(cut.cztView!.freqs[cut.cztView!.freqs.length - 1], FS / 2);
    const c13 = cut.checks.find((c) => c.id === 'C13');
    assert.ok(c13 && c13.level === 'warn' && c13.name === 'czt-range-cut');
    const past = tone(0.5, 0, { window: 'hann', estimator: 'czt', cztF1: 600e3, cztF2: 700e3 });
    assert.ok(past.cztView!.cut && past.cztView!.f1 < past.cztView!.f2 && past.cztView!.f2 === FS / 2);
    assert.ok(Number.isFinite(max(past.cztView!.dbfs)));
  });
});
