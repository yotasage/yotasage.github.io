// Step T1a: Figures anatomy, lines, sum and offsetGain against the linearity stage (linearity.ts `linearityTable`) on
// the same levels: lines, INL, DNL, max and RMS figures, monotonicity, and the ideal line's offset and gain.
import assert from 'node:assert/strict';
import test from 'node:test';
import { linearityTable } from '../linearity';
import type { LinearityTable, PooledLevel } from '../linearityTypes';
import { figProblems } from './figCheck';
import { anatomyFig, anatomyLevels, linesFig, OFFSET_GAIN_IDEAL, offsetGainFig, offsetGainLevels, SUM_SLIDER, sumFig, sumIndex } from './linesFig';

const lvl = (code: number, value: number): PooledLevel => ({
  code, value, u: 1e-3, uFrom: 'within', df: 10, k95: 2.228, uShape: 1e-3, shapeFrom: 'within', dfShape: 10, k95Shape: 2.228, seWithin: 1e-3, dfWithin: 10,
  seBetween: NaN, dfBetween: 0, runToRun: NaN, visits: 1, readings: 100, runs: 1,
});
const table = (v: ArrayLike<number>, ideal: Parameters<typeof linearityTable>[1]['ideal'] = null): LinearityTable =>
  linearityTable(Array.from(v, (x, k) => lvl(k, x)), { line: 'terminal', ideal });
const near = (a: number, b: number, what: string, tol = 1e-12) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);

test('anatomy: the step 3 → 4, DNL[4] and INL[4] are the engine\'s; Q_T = 1', () => {
  const f = anatomyFig();
  const t = table(anatomyLevels());
  const T = t.terminal!;
  near(T.lsb, 1, 'terminal LSB');
  near(f.values.step.v, t.steps[3].deltaV, 'step');
  near(f.values.dnl.v, T.dnl[3], 'DNL[4]');
  near(f.values.inl.v, T.inl[4], 'INL[4]');
  near(f.values.step.v, 1.35, 'step as planned', 1e-9);
  near(f.values.inl.v, 0.55, 'INL[4] as planned', 1e-9);
  f.series.dnl.slice(1).forEach((d, i) => near(d, T.dnl[i], `DNL[${i + 1}]`));
  f.series.inl.forEach((x, k) => near(x, T.inl[k], `INL[${k}]`));
  assert.deepEqual(figProblems(f), []);
});

test('lines: both lines and their INL, each max |INL| and its code', () => {
  const f = linesFig();
  const t = table(anatomyLevels());
  const T = t.terminal!;
  const B = t.best!;
  f.series.inlEnd.forEach((x, k) => near(x, T.inl[k], `end-point INL[${k}]`));
  f.series.inlBest.forEach((x, k) => near(x, B.inl[k], `best-fit INL[${k}]`));
  near(f.values.endMax.v, Math.abs(T.maxInl!.value), 'end-point max');
  assert.equal(f.values.endMaxAt.v, T.maxInl!.code);
  near(f.values.bestMax.v, Math.abs(B.maxInl!.value), 'best-fit max');
  assert.equal(f.values.bestMaxAt.v, B.maxInl!.code);
  near(f.values.bestLsb.v, B.lsb, 'best-fit LSB');
  near(f.values.bestOffset.v, B.offsetV, 'best-fit offset');
  assert.ok(f.values.bestMax.v < f.values.endMax.v, 'a best-fit INL is smaller than the end-point one');
  assert.deepEqual(figProblems(f), []);
});

test('sum: on every slider position (−1.6 … +1.0 LSB) DNL, INL, max, RMS and monotonicity are the engine\'s', () => {
  let positions = 0;
  for (let d = SUM_SLIDER.min; d <= SUM_SLIDER.max + 1e-9; d += SUM_SLIDER.step) {
    const i = sumIndex(d);
    const f = sumFig(d);
    assert.equal(sumFig(i / 20), f, 'cached per position');
    const v = anatomyLevels(i);
    const t = table(v);
    const T = t.terminal!;
    near(T.lsb, 1, 'Q_T stays 1');
    f.series.dnl.slice(1).forEach((x, j) => near(x, T.dnl[j], `δ ${i / 20}: DNL[${j + 1}]`));
    f.series.inl.forEach((x, k) => near(x, T.inl[k], `δ ${i / 20}: INL[${k}]`));
    near(f.values.dnl4.v - 0.35, i / 20, 'DNL[4] moves by δ', 1e-9);
    near(f.values.dnl5.v + 0.15, -i / 20, 'DNL[5] moves by −δ', 1e-9);
    near(f.values.inl4.v - 0.55, i / 20, 'INL[4] moves by δ', 1e-9);
    near(f.values.maxDnl.v, Math.abs(T.maxDnl!.value), 'max |DNL|');
    near(f.values.maxInl.v, Math.abs(T.maxInl!.value), 'max |INL|');
    near(f.values.rmsDnl.v, T.rmsDnl, 'RMS DNL');
    if (Math.abs(Math.abs(f.series.dnl[4]) - Math.abs(f.series.dnl[5])) > 1e-9) assert.equal(f.values.maxDnlAt.v, T.maxDnl!.code);
    assert.equal(f.values.monotonic.v === 1, t.monotonic === 'monotonic', `δ ${i / 20}: monotonic`);
    assert.equal(f.values.nonMonoAt.v, t.nonMonotonicAt[0] ?? -1, `δ ${i / 20}: the non-monotonic code`);
    assert.ok(f.keys.includes(t.monotonic === 'monotonic' ? 'mono' : 'nonMono'));
    assert.deepEqual(figProblems(f), [], `δ ${i / 20}`);
    positions++;
  }
  assert.equal(positions, 53);
  assert.equal(sumFig(-1.3).values.monotonic.v, 1, 'just above −1.35 the step still rises');
  assert.equal(sumFig(-1.35).values.nonMonoAt.v, 4, 'at −1.35 the step is flat: DNL = −1, not monotonic');
  assert.equal(sumFig(-1.6).values.nonMonoAt.v, 4, 'below it the step goes the wrong way');
  assert.equal(sumFig(5).values.delta.v, 1, 'clamped to the slider');
});

test('offsetGain: the offset and gain errors against the typed ideal line are the engine\'s', () => {
  const f = offsetGainFig();
  const t = table(offsetGainLevels(), OFFSET_GAIN_IDEAL);
  const e = t.idealErrors!;
  near(f.values.offsetLsb.v, e.offsetLsb, 'offset LSB');
  near(f.values.offsetPct.v, e.offsetPctFs, 'offset % FS');
  near(f.values.gainLsb.v, e.gainLsb, 'gain LSB');
  near(f.values.gainPct.v, e.gainPctFs, 'gain % FS');
  near(f.values.offsetLsb.v, 0.6, 'offset as planned', 1e-9);
  near(f.values.span.v, 8, 'span +8 %', 1e-9);
  f.series.ideal.forEach((x, k) => near(x, t.ideal!.offsetV + k * t.ideal!.lsb, `ideal at ${k}`));
  near(t.terminal!.inl.reduce((a, x) => Math.max(a, Math.abs(x)), 0), 0, 'a straight measured line: no INL', 1e-12);
  assert.deepEqual(figProblems(f), []);
});
