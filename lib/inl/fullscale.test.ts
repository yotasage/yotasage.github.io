// Step L13c of docs/inl-dnl/milestones.md (D25): the ideal line assumed from the data (lib/inl/fullscale.ts) on
// synthetic DACs with a known full scale and zero, through the linearity stage and on level tables.
import assert from 'node:assert/strict';
import test from 'node:test';
import { guessFullScale, isAssumed, resolveDiffIdeal, resolveIdeal, snapFullScale } from './fullscale';
import { findLevels } from './levels';
import { analyseLinearity } from './linearity';
import { defaultSelection, selectionMask } from './selection';
import { detectSteps } from './steps';
import { dacLevels, synthLog, synthView, type DacSpec } from './synth';

const table = (v: ArrayLike<number>, codes?: number[]) => Array.from(v, (value, i) => ({ code: codes ? codes[i] : i, value }));
const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);

// The owner's kind of DAC: 6 bits, 6.25 V, code 63 at 0 V, bit 0 0.15 % long and the higher bits short (bit 5 by 0.2 LSB).
const Q = 6.25 / 64;
const BIT_ERRORS = [0.0015, -0.006, -0.02, -0.03, -0.07, -0.2];
const OWNER: DacSpec = { codes: 64, zeroV: -63 * Q - BIT_ERRORS.reduce((s, e) => s + e, 0) * Q, lsbV: Q, bitErrorsV: BIT_ERRORS.map((e) => e * Q) };

test('snapping: common values within 0.5 %, else 3 significant digits', () => {
  assert.equal(snapFullScale(6.2592).value, 6.25);
  assert.equal(snapFullScale(12.52).value, 12.5);
  assert.equal(snapFullScale(9.98).value, 10);
  assert.equal(snapFullScale(0.0329).value, 0.033);
  assert.equal(snapFullScale(4.1).value, 4.096);
  const r = snapFullScale(7.123);
  assert.equal(r.snapped, false);
  assert.equal(r.value, 7.12);
});

test("the owner's kind of DAC: 6 bits, 6.25 V, code 63 anchored at 0 V", () => {
  const lv = dacLevels(OWNER);
  near(lv[63], 0, 1e-12, 'level 63');
  const g = guessFullScale(table(lv))!;
  assert.equal(g.bits, 6);
  assert.equal(g.fullScaleV, 6.25);
  assert.equal(g.divisor, 'codes');
  assert.equal(g.sign, 1);
  near(g.zeroV, -6.15234375, 1e-12, 'zero');
  assert.equal(g.reason.key, 'levels');
  if (g.reason.key !== 'levels') return;
  assert.equal(g.reason.bitsFrom, 'power');
  assert.equal(g.reason.lsbFrom, 'bit0');
  assert.equal(g.reason.bit0Steps, 32);
  near(g.reason.lsbV, Q * 1.0015, 1e-12, 'bit-0 LSB');
  assert.equal(g.reason.fsFrom, 'snapped');
  assert.equal(g.reason.anchor, 'zero');
  assert.equal(g.reason.anchorCode, 63);
});

test('a synthetic log through the linearity stage recovers the full scale and zero, marked assumed', () => {
  const dac: DacSpec = { codes: 32, zeroV: 0.0, lsbV: 2.5 / 32, bitErrorsV: [0.0001, -0.002, 0.0015, 0.001, -0.003] };
  const log = synthLog({
    name: 'F', seed: 3, startMs: Date.UTC(2026, 11, 1, 8), intervalMs: 1000, dac,
    steps: [1, -1].map((dir) => ({ kind: 'run' as const, dir: dir as 1 | -1, dwell: 30 })),
    noise: { whiteV: 5e-6, ppm: 0, flickerV: 0 }, settleTauS: 0.05,
  });
  const view = synthView(log.truth);
  const steps = detectSteps(view, selectionMask(view, defaultSelection()));
  const levels = findLevels(steps);
  const res = analyseLinearity(steps, levels, { assume: true });
  const used = res.idealUsed!;
  assert.ok(used && isAssumed(used));
  assert.equal(used.spec.bits, 5);
  assert.equal(used.spec.fullScaleV, 2.5);
  near(used.spec.zeroV, 0, 1e-12, 'zero (code 0 at 0 V)');
  assert.equal(res.table.fullScaleFrom, 'assumed');
  assert.deepEqual(res.table.idealFrom, { bits: 'assumed', fullScaleV: 'assumed', zeroV: 'assumed', divisor: 'assumed' });
  assert.ok(res.table.ideal && res.table.idealErrors);
  // The gain error is the sum of the bit errors at the last code (all bits set).
  near(res.table.idealErrors!.gainV, -0.0024, 3e-5, 'gain error');
  // The headline line stays terminal (D10).
  assert.equal(res.table.chosen?.kind, 'terminal');
  // Off by default outside the core: no ideal line, the measured span as full scale.
  const plain = analyseLinearity(steps, levels);
  assert.equal(plain.idealUsed, null);
  assert.equal(plain.table.fullScaleFrom, 'measured');
  // A typed full scale replaces the guess; the zero stays anchored where the guess put it.
  const typed = analyseLinearity(steps, levels, { assume: true, typed: { fullScaleV: 2.56 } });
  assert.equal(typed.idealUsed!.spec.fullScaleV, 2.56);
  assert.equal(typed.idealUsed!.from.fullScaleV, 'typed');
  assert.equal(typed.table.fullScaleFrom, 'typed');
  assert.ok(isAssumed(typed.idealUsed));
  assert.notEqual(typed.table.idealErrors!.gainV, res.table.idealErrors!.gainV);
  // A whole typed line is used as it is, nothing assumed.
  const whole = analyseLinearity(steps, levels, { assume: true, ideal: { bits: 5, fullScaleV: 2.5, divisor: 'codes', zeroV: 0, sign: null } });
  assert.equal(isAssumed(whole.idealUsed), false);
  assert.equal(whole.table.fullScaleFrom, 'typed');
});

test('a code count that is not a power of two takes the next whole bit', () => {
  const g = guessFullScale(table(dacLevels({ codes: 100, zeroV: 0, lsbV: 5 / 128 })))!;
  assert.equal(g.bits, 7);
  assert.equal(g.fullScaleV, 5);
  if (g.reason.key === 'levels') {
    assert.equal(g.reason.codes, 100);
    assert.equal(g.reason.bitsFrom, 'next');
  }
});

test('no end near 0 V: the lowest code is anchored at its measured level (offset error 0)', () => {
  const lv = dacLevels({ codes: 16, zeroV: 1.0, lsbV: 3.3 / 16 });
  const g = guessFullScale(table(lv))!;
  assert.equal(g.bits, 4);
  assert.equal(g.fullScaleV, 3.3);
  assert.equal(g.reason.key === 'levels' && g.reason.anchor, 'first');
  near(g.zeroV, 1.0, 1e-12, 'zero');
  // An inverting output: the sign from the data, the top end at 0 V.
  const inv = guessFullScale(table(Array.from(lv, (v) => -(v - lv[0]) + 3.3 * 15 / 16)))!;
  assert.equal(inv.sign, -1);
  assert.equal(inv.reason.key === 'levels' && inv.reason.anchor, 'zero');
  near(inv.zeroV, 3.3 * 15 / 16, 1e-12, 'inverting zero');
});

test('fewer than two bit-0 steps: the best-fit LSB', () => {
  const codes = [0, 2, 4, 6, 8, 10, 12, 14];
  const lv = codes.map((c) => -2 + c * (4 / 16));
  const g = guessFullScale(table(lv, codes))!;
  assert.equal(g.reason.key === 'levels' && g.reason.lsbFrom, 'best');
  assert.equal(g.reason.key === 'levels' && g.reason.bit0Steps, 0);
  assert.equal(g.bits, 4);
  assert.equal(g.fullScaleV, 4);
  assert.equal(guessFullScale(table([1])), null);
  assert.equal(guessFullScale(table([1, 1])), null);
});

test("a pair's differential: twice a side's full scale, its zero from P's line and the mirror relation", () => {
  const a = resolveIdeal(table(dacLevels(OWNER)), 1)!;
  const b = resolveIdeal(table(dacLevels({ ...OWNER, zeroV: OWNER.zeroV + 0.00008 })), 1)!;
  const d = resolveDiffIdeal(a, b, { kind: 'mirror', constant: 63 }, [], 1)!;
  assert.equal(d.spec.bits, 6);
  near(d.spec.fullScaleV, 12.5, 1e-12, 'differential full scale');
  near(d.spec.zeroV, -6.15234375, 1e-12, 'differential zero');
  assert.equal(d.spec.sign, 1);
  assert.equal(d.guess?.reason.key, 'pair');
  const typed = resolveDiffIdeal(a, b, { kind: 'mirror', constant: 63 }, [], 1, { fullScaleV: 12.8 });
  assert.equal(typed!.spec.fullScaleV, 12.8);
  assert.equal(typed!.from.fullScaleV, 'typed');
  // Following sides that run the same way cancel: the differential's own levels are guessed.
  const diff = table(Array.from({ length: 64 }, (_, i) => -1 + i * (2 / 64)));
  const f = resolveDiffIdeal(a, a, { kind: 'follow', constant: 0 }, diff, 1)!;
  assert.equal(f.guess?.reason.key, 'levels');
  assert.equal(f.spec.fullScaleV, 2);
});
