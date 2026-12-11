// Step H1b (D47, D48): the ADC gain error recovers a known gain on stepped tests within its uncertainty, the slope
// uncertainties equal the dense covariance, and a histogram, missing ends or an uncommon full scale say why there is none.
import assert from 'node:assert/strict';
import test from 'node:test';
import { snapFullScale } from '../fullscale';
import { gainLine } from './gain';
import { analyseHistogram, sineLevels } from './histogram';
import { analyseStepped } from './stepped';
import { adcLevels, adcTruth, rampCodes, sineCodes, steppedAdc } from './synth';
import { bestFitLine, covEntry, terminalLine, type LevelCov } from './transitions';
import { DEFAULT_ADC_SETTINGS, type AdcSettings } from './types';

const S = (o: Partial<AdcSettings> = {}): AdcSettings => ({ ...DEFAULT_ADC_SETTINGS, ...o });

/** A stepped test of an ADC whose code width is `nominal`·(1 + g): the truth's gain on both lines against `nominal`. */
function steppedGain(bits: number, seed: number, nominal: number, g: number) {
  const m = 2 ** bits;
  const t = adcLevels({ bits, seed, dnlSigma: 0.08, bowLsb: 0.3 });
  const lsbV = nominal * (1 + g);
  const st = steppedAdc(t, { fromLsb: -1, toLsb: m, stepLsb: 0.1, perStep: 30, noiseLsb: 0.3, seed: seed + 1, lsbV, zeroV: 0.05 });
  const r = analyseStepped(st.input, (i) => st.codes[i], null, S({ mode: 'stepped', bits }));
  const truth = adcTruth(st.tV);
  return { r, m, truth: { terminal: gainLine({ lsb: truth.terminal.lsb, lsbU: 0 }, m, nominal).gainLsb, bestFit: gainLine({ lsb: truth.bestFit.lsb, lsbU: 0 }, m, nominal).gainLsb } };
}

test('stepped: a known gain is recovered on both lines within its uncertainty, against the snapped full scale', () => {
  let z2 = 0;
  let n = 0;
  for (const [bits, fs] of [[6, 0.64], [8, 2.5]] as const) {
    for (const g of [0, 0.003, -0.002]) {
      for (let seed = 30; seed < 36; seed++) {
        const { r, m, truth } = steppedGain(bits, seed, fs / 2 ** bits, g);
        const gain = r.transitions.gain;
        assert.equal(gain.kind, 'gain', `${bits} bits, g ${g}, seed ${seed}: ${JSON.stringify(gain)}`);
        if (gain.kind !== 'gain') continue;
        assert.equal(gain.fullScale, fs);
        assert.ok(Math.abs(gain.q - fs / m) < 1e-15);
        for (const line of ['terminal', 'bestFit'] as const) {
          const z: number = (gain[line].gainLsb - truth[line]) / gain[line].gainU;
          assert.ok(Math.abs(z) < 4.5, `${bits} bits, g ${g}, seed ${seed}, ${line}: ${gain[line].gainLsb} ± ${gain[line].gainU} against ${truth[line]}`);
          assert.ok(Math.abs(gain[line].pctFs - (100 * gain[line].gainLsb) / m) < 1e-12);
          z2 += z * z;
          n++;
        }
        // The terminal truth is (M − 2)·g exactly (the synth's end transitions sit at 0.5 and M − 1.5 LSB).
        assert.ok(Math.abs(truth.terminal - (m - 2) * g) < 1e-9);
      }
    }
  }
  assert.ok(z2 / n > 0.3 && z2 / n < 2.5, `mean z² ${z2 / n} over ${n}`);
});

test('the slopes\' uncertainties equal the dense covariance on both covariance shapes', () => {
  const t = adcLevels({ bits: 4, seed: 16, dnlSigma: 0.2 });
  const codes = sineCodes(t, { n: 5_000, amplitudeLsb: 8.4, centreLsb: 7.6, seed: 17 });
  const h = new Float64Array(16);
  for (const c of codes) h[c]++;
  const sine = sineLevels(h);
  const u = Float64Array.from({ length: 16 }, (_, k) => (k ? 0.01 + 0.003 * k : NaN));
  const tIndep = Float64Array.from(sine.t, (v, k) => (k === 6 ? NaN : v));
  for (const [tt, cov] of [[sine.t, sine.cov], [tIndep, { kind: 'independent', u } as LevelCov]] as const) {
    const idx = [...Array(16).keys()].filter((k) => k >= 1 && tt[k] === tt[k]);
    const xm = idx.reduce((a, b) => a + b, 0) / idx.length;
    const sxx = idx.reduce((a, x) => a + (x - xm) ** 2, 0);
    const r = idx.map((k) => (k - xm) / sxx);
    let vb = 0;
    idx.forEach((i, p) => idx.forEach((j, q) => (vb += r[p] * r[q] * covEntry(cov, i, j))));
    const a = idx[0];
    const b = idx[idx.length - 1];
    const vt = (covEntry(cov, a, a) + covEntry(cov, b, b) - 2 * covEntry(cov, a, b)) / (b - a) ** 2;
    assert.ok(Math.abs(bestFitLine(tt, cov, 0).lsbU - Math.sqrt(vb)) < 1e-12 * Math.sqrt(vb) + 1e-15);
    assert.ok(Math.abs(terminalLine(tt, cov, 0).lsbU - Math.sqrt(vt)) < 1e-12 * Math.sqrt(vt) + 1e-15);
  }
});

test('no gain error: a histogram, a stepped input short of the end transitions, an uncommon full scale', () => {
  const t = adcLevels({ bits: 6, seed: 1, dnlSigma: 0.1 });
  const ramp = analyseHistogram(rampCodes(t, { n: 100_000, fromLsb: -1.5, toLsb: 64.5, seed: 2 }), null, S());
  const sine = analyseHistogram(sineCodes(t, { n: 100_000, amplitudeLsb: 33, centreLsb: 31.5, seed: 3 }), null, S());
  for (const r of [ramp, sine]) assert.deepEqual(r.transitions.gain, { kind: 'none', why: { key: 'gain-hist', params: {} } });
  const short = steppedAdc(t, { fromLsb: 3, toLsb: 64, stepLsb: 0.1, perStep: 20, noiseLsb: 0.3, seed: 4, lsbV: 0.01, zeroV: 0 });
  const rs = analyseStepped(short.input, (i) => short.codes[i], null, S({ mode: 'stepped', bits: 6 }));
  assert.deepEqual(rs.transitions.gain, { kind: 'none', why: { key: 'gain-ends', params: { lo: 1, hi: 63 } } });
  // 64 × 10.3 mV = 0.659 V: 3 % from 0.64, no common full scale within 0.5 %.
  assert.equal(snapFullScale(0.6592).snapped, false);
  const odd = steppedAdc(t, { fromLsb: -1, toLsb: 64, stepLsb: 0.1, perStep: 20, noiseLsb: 0.3, seed: 5, lsbV: 0.0103, zeroV: 0 });
  const ro = analyseStepped(odd.input, (i) => odd.codes[i], null, S({ mode: 'stepped', bits: 6 }));
  assert.equal(ro.transitions.gain.kind, 'none');
  if (ro.transitions.gain.kind === 'none') assert.equal(ro.transitions.gain.why.key, 'gain-fs');
});
