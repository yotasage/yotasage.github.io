// Step L1 of docs/inl-dnl/milestones.md: synthetic staircases with a known answer. The random source, the level table
// and its INL and DNL by hand, determinism, the truth's own consistency (codes, visits, runs, settling), the HMC8012
// text exactly as the owner's meter writes it and read back by the site's reader, the owner-like pair (mirrored levels,
// correlated noise, B's clock and late start).
import assert from 'node:assert/strict';
import test from 'node:test';
import { parseHmcLog } from '../waveforms/hmcLog';
import { clockTime } from './logs';
import { dacLevels, fixtureSpec, hmcText, linearityTruth, normal, ownerPairSpec, rng, synthLog, synthPair, type SynthLogSpec } from './synth';

test('the random source is deterministic, uniform and normal', () => {
  const a = rng(42);
  const b = rng(42);
  for (let k = 0; k < 100; k++) assert.equal(a(), b());
  const g = normal(rng(7));
  let s = 0;
  let s2 = 0;
  const N = 200_000;
  for (let k = 0; k < N; k++) {
    const x = g();
    s += x;
    s2 += x * x;
  }
  assert.ok(Math.abs(s / N) < 0.01, `mean ${s / N}`);
  assert.ok(Math.abs(s2 / N - 1) < 0.02, `variance ${s2 / N}`);
});

test('the INL and DNL of a level table by hand (end-point and least squares)', () => {
  const t = linearityTruth([0, 1, 2, 4]);
  assert.equal(t.lsb, 4 / 3);
  assert.deepEqual([...t.dnl].map((v) => +v.toFixed(12)), [0, -0.25, -0.25, 0.5]);
  assert.deepEqual([...t.inl].map((v) => +v.toFixed(12)), [0, -0.25, -0.5, 0]);
  assert.deepEqual(t.maxDnl, [3, 0.5]);
  assert.equal(t.rmsDnl, Math.sqrt((0.0625 + 0.0625 + 0.25) / 3));
  assert.ok(Math.abs(t.bestLsb - 1.3) < 1e-12 && Math.abs(t.bestOffset + 0.2) < 1e-12);
  assert.deepEqual(t.nonMonotonicAt, []);
  assert.deepEqual(linearityTruth([0, 2, 1, 3]).nonMonotonicAt, [2]);
});

test('binary bit-weight errors give the DNL at the major carries', () => {
  const lsbV = 0.1;
  const lv = dacLevels({ codes: 64, zeroV: 0, lsbV, bitErrorsV: [0, 0, 0, 0, -0.007, -0.02] });
  const t = linearityTruth(lv);
  assert.equal(t.maxDnl[0], 32);
  const ep = (63 * lsbV - 0.027) / 63;
  assert.ok(Math.abs(t.dnl[32] - ((lsbV - 0.02 + 0.007) / ep - 1)) < 1e-12);
  assert.ok(Math.abs(t.dnl[16] - ((lsbV - 0.007) / ep - 1)) < 1e-12);
});

const small: SynthLogSpec = {
  name: 'S', seed: 5, startMs: new Date(2026, 11, 5, 12, 0, 0, 997).getTime(), intervalMs: 1000,
  dac: { codes: 16, zeroV: 1, lsbV: 0.1, randomLsb: 0.02, seed: 9 },
  noise: { whiteV: 1e-6, ppm: 10, flickerV: 0 }, settleTauS: 0.1, transitional: 0.3, edgeFlag: { prob: 0.2, text: 'Clipped' },
  steps: [{ kind: 'hold', v: 0.5, readings: 12, flag: 'Overrange' }, { kind: 'run', dir: 1, dwell: 30, skip: [4] }, { kind: 'run', dir: -1, dwell: 30, stopAfter: 200 }],
};

test('a synthetic log is deterministic and its truth is consistent', () => {
  const s = synthLog(small);
  const again = synthLog(small);
  assert.deepEqual(s.truth.values, again.truth.values);
  assert.equal(s.files[0].text, again.files[0].text);
  assert.notDeepEqual(synthLog({ ...small, seed: 6 }).truth.values, s.truth.values);
  const t = s.truth;
  assert.equal(t.n, 12 + 15 * 30 + 200);
  assert.equal(t.runs.length, 2);
  assert.equal(t.runs[0].full, false, 'a skipped code is not a full run');
  assert.equal(t.runs[0].visits.length, 15);
  assert.equal(t.runs[1].visits.length, 7);
  assert.equal(t.runs[1].full, false);
  assert.equal(t.visits[t.runs[1].visits[6]].end - t.visits[t.runs[1].visits[6]].start <= 20, true);
  assert.deepEqual(t.flagNames[0], 'Overrange');
  for (let i = 0; i < 12; i++) assert.equal(t.flags[i] & 1, 1);
  let trans = 0;
  for (const v of t.visits) {
    for (let i = v.start; i < v.end; i++) {
      assert.equal(t.code[i], v.code);
      if (v.code >= 0 && i > v.start) assert.ok(Math.abs(t.clean[i] - v.levelV) < 1e-6, `settled at ${i}`);
    }
    if (v.start > 0 && t.transitional[v.start - 1]) {
      trans++;
      assert.equal(t.code[v.start - 1], -1);
    }
  }
  assert.ok(trans > 3, `transitional readings ${trans}`);
  for (let i = 0; i < t.n; i++) assert.equal(t.values[i], Number(t.values[i].toFixed(6)));
  assert.equal(t.linearity.lsb, (t.levels[15] - t.levels[0]) / 15);
});

test('hmcText writes the owner\'s HMC8012 form exactly, and the site\'s reader reads it back', () => {
  const t0 = new Date(2026, 11, 5, 23, 18, 38, 997).getTime();
  const text = hmcText({ values: [-2.997893, -2.998968, 0.000072, -3.066519], timesMs: [t0, t0 + 1000, t0 + 2000, t0 + 3600_000 + 54_000], flags: [1, 1, 0, 0], flagNames: ['Overrange'] });
  const want = [
    '"Rohde&Schwarz HMC8012 -Log-File"\n',
    '"Date:"; 2026-12-05\n',
    '"Start Time:"; 23:18:38\n',
    '"Stop Time:"; 00:19:32\n',
    '\n',
    '"Measurement Settings:"\n',
    '#ADC Rate;Slow\r\n',
    '#AC Filter;------\r\n',
    '#Input Imp.;10M\r\n',
    '\n',
    '\n',
    '"Logging Settings:"\n',
    '#Mode;Unlimited\r\n',
    '#Logging Interval[s];1.000\r\n',
    '#Specified Logging Count;------\r\n',
    '#Specified Logging Time[s];------\r\n',
    '\n',
    '"Actual Count:";4             ;\n',
    '\n',
    '\n',
    '"DCV[V];Flag;Timestamp";\n',
    '-2.997893;Overrange ;23:18:38:997\n',
    '-2.998968;Overrange ;23:18:39:997\n',
    '0.000072;;23:18:40:997\n',
    '-3.066519;;00:19:32:997',
  ].join('');
  assert.equal(text, want);
  const ds = parseHmcLog(text, 'B0.CSV');
  assert.equal(ds.warnings.some((w) => /header says/.test(w)), false);
  assert.equal(ds.timeOrigin, t0 / 1000);
  assert.deepEqual([...ds.channels[0].values], [-2.997893, -2.998968, 0.000072, -3.066519]);
  assert.equal(ds.x[3], 3654);
});

test('the owner-like pair: mirrored levels, correlated noise, B\'s clock and late start', () => {
  const { p, n } = synthPair(ownerPairSpec({ codes: 16, dwell: 60, runs: 2 }));
  assert.deepEqual(p.files.map((f) => f.name), ['A0.CSV', 'A1.CSV']);
  assert.deepEqual(n.files.map((f) => f.name), ['B0.CSV', 'B1.CSV']);
  assert.equal(n.truth.loggedFrom, 973);
  assert.equal(n.truth.files[0].from, 973);
  assert.equal(p.truth.n, n.truth.n);
  // Long-run visits: P + N ≈ 2·cm (the two DACs' mismatch and the run shifts are a few mV), noise correlated near 0.67
  // within a visit (both sides' noise scales with their own level, so the correlation is judged per visit, as L0 did).
  const rs: number[] = [];
  for (const v of p.truth.visits) {
    if (v.run < 1) continue;
    let sxy = 0;
    let sxx = 0;
    let syy = 0;
    for (let i = v.start + 1; i < v.end; i++) {
      assert.ok(Math.abs(p.truth.clean[i] + n.truth.clean[i] - 2 * -3.03) < 5e-3, `common mode at ${i}`);
      assert.equal(n.truth.code[i], p.truth.code[i]);
      const x = p.truth.values[i] - p.truth.clean[i];
      const y = n.truth.values[i] - n.truth.clean[i];
      sxy += x * y;
      sxx += x * x;
      syy += y * y;
    }
    rs.push(sxy / Math.sqrt(sxx * syy));
  }
  rs.sort((a, b) => a - b);
  const r = rs[rs.length >> 1];
  assert.ok(r > 0.55 && r < 0.75, `median noise correlation ${r}`);
  // B's stamps are 8 h 02 min 53 s (+2 ppm) ahead; the truth's clock correction puts them back on true time.
  const tb = n.truth;
  for (const i of [973, 1500, tb.n - 1]) {
    const back = clockTime(tb.tMeterMs[i], tb.clock, tb.tMeterMs[0]);
    assert.ok(Math.abs(back - tb.tTrueMs[i]) <= 1, `reading ${i}: ${back - tb.tTrueMs[i]} ms`);
  }
  assert.ok(Math.abs(tb.tMeterMs[1000] - p.truth.tMeterMs[1000] - 28_973_000) < 5);
  // A's long runs fall; the second one is partial and its lower half moved −0.85 mV.
  const runs = p.truth.runs;
  assert.deepEqual(runs.map((r) => [r.dir, r.full]), [[-1, false], [-1, true], [-1, false]]);
  assert.ok(Math.abs(runs[2].levels[3] - runs[1].levels[3] + 0.00085) < 1e-12);
  assert.ok(Math.abs(runs[2].levels[12] - runs[1].levels[12]) < 1e-12);
});

test('the fixtures of performance.md have their shapes', () => {
  const m = fixtureSpec('nonmono');
  const s = synthLog({ ...m, noText: true });
  assert.deepEqual(s.truth.linearity.nonMonotonicAt, [40]);
  assert.equal(s.truth.visits.some((v) => v.code === 20), false, 'code 20 is never visited');
  const sizes = (['1M', '10M'] as const).map((k) => {
    const f = fixtureSpec(k);
    return f.steps.reduce((a, st) => a + (st.kind === 'run' ? f.dac.codes * st.dwell : 0), 0);
  });
  assert.ok(sizes[0] > 900_000 && sizes[0] < 1_100_000, `1M: ${sizes[0]}`);
  assert.ok(sizes[1] > 9_500_000 && sizes[1] < 10_500_000, `10M: ${sizes[1]}`);
});
