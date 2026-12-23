// Step K21 (BL402, BL444): an ADC's gain and offset errors against a typed full scale and range on stepped tests with a
// known transfer: any gain (also far from a common full scale), any offset, an inverting ADC, IEEE 1241's G and V_os,
// their uncertainties against the scatter over many runs, and the reasons when there is none.
import assert from 'node:assert/strict';
import test from 'node:test';
import { analyseHistogram } from './histogram';
import { analyseStepped } from './stepped';
import { adcLevels, adcTruth, rampCodes, steppedAdc } from './synth';
import { DEFAULT_ADC_SETTINGS, type AdcOffsetLine, type AdcResult, type AdcSettings } from './types';

const S = (o: Partial<AdcSettings> = {}): AdcSettings => ({ ...DEFAULT_ADC_SETTINGS, mode: 'stepped', ...o });

/** A stepped test of an ADC of `bits` whose range is lowV … lowV + fs, with gain (1 + g) and offset e (V). */
function run(bits: number, seed: number, fs: number, lowV: number, g: number, e: number, o: Partial<AdcSettings>, sign = 1): { r: AdcResult; tV: Float64Array } {
  const m = 2 ** bits;
  const t = adcLevels({ bits, seed, dnlSigma: 0.08, bowLsb: 0.3 });
  // Level T[1] sits at 0.5 LSB of the code scale: keep it there and stretch the widths, then move all by e.
  const q = fs / m;
  const lsbV = sign * q * (1 + g);
  const zeroV = lowV + sign * 0.5 * q + e - 0.5 * lsbV;
  const st = steppedAdc(t, { fromLsb: -1, toLsb: m, stepLsb: 0.1, perStep: 20, noiseLsb: 0.3, seed: seed + 500, lsbV, zeroV });
  return { r: analyseStepped(st.input, (i) => st.codes[i], null, S({ bits, ...o })), tV: st.tV };
}

test('gain and offset errors against a typed range: within their uncertainty of the truth on both lines', () => {
  let z2 = 0;
  let n = 0;
  for (const [fs, low, g, e, sign] of [[2.5, 0, 0.021, 0.013, 1], [3.7, -1.85, -0.08, -0.05, 1], [1, 1, 0.004, 0.002, -1]] as const) for (let seed = 1; seed <= 12; seed++) {
    const { r, tV } = run(6, seed, fs, low, g, e, { fullScale: fs, rangeLow: low }, sign);
    const tr = r.transitions;
    assert.ok(tr.gain.kind === 'gain' && tr.offset.kind === 'offset', JSON.stringify([tr.gain, tr.offset]));
    if (tr.gain.kind !== 'gain' || tr.offset.kind !== 'offset') return;
    assert.equal(tr.gain.from, 'typed');
    assert.equal(tr.gain.fullScale, fs);
    const q = fs / 64;
    const truth = adcTruth(tV);
    assert.ok(Math.abs(tr.offset.t1Ideal - (low + (sign * q) / 2)) < 1e-15);
    for (const line of ['terminal', 'bestFit'] as const) {
      const tl = truth[line];
      const first = tl.offset + tl.lsb;
      const G = q / Math.abs(tl.lsb);
      const o: AdcOffsetLine = tr.offset[line];
      const rows: Array<[string, number, number, number]> = [
        ['gain', tr.gain[line].gainLsb, tr.gain[line].gainU, (62 * (Math.abs(tl.lsb) - q)) / q], ['offset', o.offset, o.offsetU, first - tr.offset.t1Ideal],
        ['G', o.g, o.gU, G], ['Vos', o.vos, o.vosU, tr.offset.t1Ideal - G * first],
      ];
      for (const [what, v, u, want] of rows) {
        const z: number = (v - want) / u;
        assert.ok(Math.abs(z) < 4.5, `fs ${fs}, seed ${seed}, ${line} ${what}: ${v} ± ${u} against ${want}`);
        z2 += z * z;
        n++;
      }
      assert.ok(Math.abs(o.offsetLsb - o.offset / q) < 1e-12 && Math.abs(o.pctFs - (100 * o.offset) / fs) < 1e-12);
    }
    // On the terminal line the truth is what was put in.
    assert.ok(Math.abs(adcTruth(tV).terminal.offset + adcTruth(tV).terminal.lsb - tr.offset.t1Ideal - e) < 1e-12);
    // IEEE 1241 eq. 37, 38: G·T + V_os puts the first and last levels where the ideal ADC has them.
    const L = tr.terminal;
    const { g: gg, vos } = tr.offset.terminal;
    if (sign > 0) assert.ok(Math.abs(gg * (L.first + 62 * L.lsb) + vos - (low + 62.5 * q)) < 1e-12);
  }
  assert.ok(z2 / n > 0.6 && z2 / n < 1.5, `mean z² ${z2 / n} over ${n}`);
});

test('without a typed range nothing changes: the full scale is assumed, no offset, each with its reason', () => {
  const near = run(6, 3, 2.5, 0, 0.002, 0, {}).r.transitions;
  assert.ok(near.gain.kind === 'gain' && near.gain.from === 'assumed' && near.gain.fullScale === 2.5);
  assert.deepEqual(near.offset, { kind: 'none', why: { key: 'offset-range', params: {} } });
  // The range alone uses the assumed full scale.
  const low = run(6, 3, 2.5, 0, 0.002, 0.01, { rangeLow: 0 }).r.transitions;
  assert.ok(low.offset.kind === 'offset' && low.offset.q === 2.5 / 64);
  const far = run(6, 3, 2.5, 0, 0.09, 0, { rangeLow: 0 }).r.transitions;
  assert.ok(far.gain.kind === 'none' && far.gain.why.key === 'gain-fs' && far.offset.kind === 'none' && far.offset.why.key === 'gain-fs');
  const t = adcLevels({ bits: 6, seed: 1, dnlSigma: 0.1 });
  const short = steppedAdc(t, { fromLsb: 3, toLsb: 64, stepLsb: 0.1, perStep: 20, noiseLsb: 0.3, seed: 4, lsbV: 0.01, zeroV: 0 });
  const rs = analyseStepped(short.input, (i) => short.codes[i], null, S({ bits: 6, fullScale: 0.64, rangeLow: 0 })).transitions;
  assert.ok(rs.gain.kind === 'none' && rs.gain.why.key === 'gain-ends' && rs.offset.kind === 'none' && rs.offset.why.key === 'gain-ends');
  const h = analyseHistogram(rampCodes(t, { n: 50_000, fromLsb: -1, toLsb: 64, seed: 2 }), null, S({ mode: 'histogram', fullScale: 0.64, rangeLow: 0 })).transitions;
  assert.ok(h.gain.kind === 'none' && h.gain.why.key === 'gain-hist' && h.offset.kind === 'none' && h.offset.why.key === 'offset-hist');
});
