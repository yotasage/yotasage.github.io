// Step K21 (BL402, BL445): a histogram with a typed input: its levels in volts, gain and offset errors within their
// uncertainty of a known ADC's for a sine and a ramp, the typed amplitude's own uncertainty, the DNL and INL untouched,
// and the reasons when there is none.
import assert from 'node:assert/strict';
import test from 'node:test';
import { analyseHistogram } from './histogram';
import { adcLevels, adcTruth, rampCodes, sineCodes } from './synth';
import { DEFAULT_ADC_SETTINGS, type AdcOffsetLine, type AdcSettings } from './types';

const S = (o: Partial<AdcSettings> = {}): AdcSettings => ({ ...DEFAULT_ADC_SETTINGS, mode: 'histogram', ...o });
const BITS = 6;
const M = 2 ** BITS;
const FS = 2.5;
const Q = FS / M;
/** Volts of a point on the code scale: gain +3 %, offset +20 mV on 0 … 2.5 V. */
const G = 1.03;
const volts = (x: number) => 0.5 * Q + 0.02 + (x - 0.5) * Q * G;

test('a typed sine or ramp: levels in volts, gain and offset within their uncertainty of the truth', () => {
  let z2 = 0;
  let n = 0;
  const see = (what: string, v: number, u: number, want: number) => {
    const z = (v - want) / u;
    assert.ok(Math.abs(z) < 4.8, `${what}: ${v} ± ${u} against ${want}`);
    z2 += z * z;
    n++;
  };
  for (let seed = 1; seed <= 16; seed++) for (const kind of ['sine', 'ramp'] as const) {
    const t = adcLevels({ bits: BITS, seed, dnlSigma: 0.08, bowLsb: 0.3, missing: seed % 2 ? [20] : [] });
    const tV = t.map(volts);
    const [c, a, lo, hi] = [31.8, 33.5, -1.2, 64.4];
    const codes = kind === 'sine' ? sineCodes(t, { n: 60_000, amplitudeLsb: a, centreLsb: c, seed: seed + 90 }) : rampCodes(t, { n: 60_000, fromLsb: lo, toLsb: hi, seed: seed + 90 });
    const plain = analyseHistogram(codes, null, S({ input: kind }));
    const r = analyseHistogram(codes, null, S({ input: kind, fullScale: FS, rangeLow: 0, sine: { amplitude: a * Q * G, centre: volts(c), u: null }, ramp: { from: volts(lo), to: volts(hi), u: null } }));
    assert.equal(plain.histogram!.known, null);
    // The levels in LSB, the DNL and the INL are the ones without a typed input, to the last bit.
    assert.deepEqual({ ...r.transitions, gain: 0, offset: 0 }, { ...plain.transitions, gain: 0, offset: 0 });
    const k = r.histogram!.known!;
    assert.equal(k.positioned, true);
    for (const i of [1, 9, 21, 40, M - 1]) see(`${kind} ${seed} T[${i}]`, k.t[i], k.tU[i], tV[i]);
    const truth = adcTruth(tV);
    const { gain, offset } = r.transitions;
    assert.ok(gain.kind === 'gain' && offset.kind === 'offset');
    if (gain.kind !== 'gain' || offset.kind !== 'offset') return;
    for (const line of ['terminal', 'bestFit'] as const) {
      const o: AdcOffsetLine = offset[line];
      see(`${kind} ${seed} ${line} gain`, gain[line].gainLsb, gain[line].gainU, ((M - 2) * (truth[line].lsb - Q)) / Q);
      see(`${kind} ${seed} ${line} offset`, o.offset, o.offsetU, truth[line].offset + truth[line].lsb - Q / 2);
      assert.ok(Math.abs(k[line].lsb - gain[line].lsb) < 1e-15);
    }
  }
  assert.ok(z2 / n > 0.6 && z2 / n < 1.5, `mean z² ${z2 / n} over ${n}`);
});

test('the typed amplitude\'s uncertainty is carried: 1 % of the amplitude is 1 % of the gain, the offset about the centre', () => {
  const codes = sineCodes(adcLevels({ bits: BITS, seed: 2, dnlSigma: 0.05 }), { n: 400_000, amplitudeLsb: 33, centreLsb: 31.5, seed: 3 });
  const amplitude = 33 * Q;
  const ask = (u: number | null, centre: number | null = 31.5 * Q + Q / 2) => analyseHistogram(codes, null, S({ input: 'sine', fullScale: FS, rangeLow: 0, sine: { amplitude, centre, u } })).transitions;
  const a = ask(null);
  const b = ask(0.01 * amplitude);
  assert.ok(a.gain.kind === 'gain' && b.gain.kind === 'gain' && a.offset.kind === 'offset' && b.offset.kind === 'offset');
  if (a.gain.kind !== 'gain' || b.gain.kind !== 'gain' || a.offset.kind !== 'offset' || b.offset.kind !== 'offset') return;
  assert.equal(a.gain.terminal.gainLsb, b.gain.terminal.gainLsb);
  assert.ok(Math.abs(Math.sqrt(b.gain.terminal.gainU ** 2 - a.gain.terminal.gainU ** 2) - 0.01 * (M - 2) * (b.gain.terminal.lsb / Q)) < 1e-9);
  // T[1] lies 31 code widths below the centre.
  assert.ok(Math.abs(Math.sqrt(b.offset.terminal.offsetU ** 2 - a.offset.terminal.offsetU ** 2) / (0.01 * 31 * Q) - 1) < 0.01);
  const free = ask(null, null);
  assert.ok(free.gain.kind === 'gain' && free.offset.kind === 'none' && free.offset.why.key === 'offset-centre');
});

test('no gain with a typed input that leaves an end code empty; a typed ramp is not used for a sine', () => {
  const t = adcLevels({ bits: BITS, seed: 2, dnlSigma: 0.05 });
  const codes = sineCodes(t, { n: 60_000, amplitudeLsb: 31.2, centreLsb: 32.6, seed: 3 });
  const r = analyseHistogram(codes, null, S({ input: 'sine', bits: BITS, fullScale: FS, rangeLow: 0, sine: { amplitude: 1.2, centre: 1.25, u: null } }));
  assert.deepEqual(r.transitions.gain, { kind: 'none', why: { key: 'gain-clip', params: { low: 1, high: 0 } } });
  assert.ok(r.transitions.offset.kind === 'none' && r.transitions.offset.why.key === 'gain-clip');
  assert.equal(r.histogram!.known, null);
  const other = analyseHistogram(codes, null, S({ input: 'sine', bits: BITS, fullScale: FS, ramp: { from: 0, to: 2.5, u: null } }));
  assert.ok(other.transitions.gain.kind === 'none' && other.transitions.gain.why.key === 'gain-hist');
});
