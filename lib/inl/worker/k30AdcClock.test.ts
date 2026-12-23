/** K30 (BL724): a stepped ADC test pairs its code log on the fitted clock, with the typed offset as fallback. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AdcRequestSettings } from '../adc/analyse';
import { adcLevels, steppedAdc } from '../adc/synthCore';
import { plainPart } from '../synth';
import { rng } from '../synthBase';
import { InlCore } from './core';
import { checkReply, checkRequest } from './protocol';

const HOUR = 5 * 3_600_000;
const START = Date.UTC(2026, 11, 8, 9);

/** A 4-bit ADC on inputs held `dwell()` readings each; the code log's clock `behindMs` behind, 0.3 s between their readings. */
function logs(o: { step: number; dwell: () => number; noise: number; behindMs: number; seed: number }) {
  const t = adcLevels({ bits: 4, seed: 5, dnlSigma: 0.1 });
  const full = steppedAdc(t, { fromLsb: -1, toLsb: 16, stepLsb: o.step, perStep: 80, noiseLsb: o.noise, seed: o.seed, lsbV: 0.01, zeroV: 0, meterNoiseV: 5e-6 });
  const steps = full.input.length / 80;
  const [x, c] = [[] as number[], [] as number[]];
  for (const order of [1, -1]) for (let s = 0; s < steps; s++) {
    const at = 80 * (order > 0 ? s : steps - 1 - s);
    for (let i = 0, n = o.dwell(); i < n; i++) x.push(full.input[at + i]), c.push(full.codes[at + i]);
  }
  const tm = Float64Array.from(x, (_, i) => START + 1000 * i);
  const core = new InlCore({ budgetMs: Infinity });
  core.addParts([plainPart('X', tm, Float64Array.from(x), 'DCV', 'V'), plainPart('C', tm.map((v) => v - o.behindMs - 300), Float64Array.from(c), 'Code', '')]);
  const run = (more: { offsetMs?: number; fit?: boolean }) => {
    const settings: AdcRequestSettings = { mode: 'stepped', codes: { log: 'log:C', clock: more.offsetMs ? { offsetMs: more.offsetMs, ratePpm: 0, refMs: null, auto: false } : null, ...(more.fit ? { fit: true } : {}) } };
    assert.equal(checkRequest({ v: 1, type: 'adc', id: 1, log: 'log:X', settings }).ok, true, 'the request passes the check');
    const p = core.adc({ log: 'log:X', settings });
    assert.equal(checkReply({ v: 1, type: 'result', id: 1, stage: 'adc', payload: p }).ok, true, 'and so does the reply');
    return p;
  };
  return { run };
}
const uneven = (seed: number) => { const r = rng(seed); return () => 20 + Math.floor(40 * r()); };

test('a code log hours off is placed by the steps both logs show, and the levels are those of the right offset', () => {
  const { run } = logs({ step: 1, dwell: uneven(3), noise: 0.02, behindMs: HOUR, seed: 6 });
  const right = run({ offsetMs: HOUR + 300 });
  assert.equal(right.codeClock, undefined, 'no report without a fit');
  const p = run({ fit: true });
  const k = p.codeClock!;
  assert.equal(k.method, 'steps', JSON.stringify(k));
  assert.ok(Math.abs(k.clock!.offsetMs - HOUR - 300) < 600, String(k.clock!.offsetMs));
  assert.deepEqual(p.result!.transitions.t, right.result!.transitions.t);
  assert.deepEqual(p.result!.transitions.tU, right.result!.transitions.tU);
  assert.notEqual(p.key, right.key);
});

test('without a fit the typed offset is used and the report says why', () => {
  // Steps of 0.05 LSB under 0.4 LSB of noise: the codes change with the noise, not with the steps.
  const { run } = logs({ step: 0.05, dwell: () => 10, noise: 0.4, behindMs: HOUR, seed: 7 });
  const typed = run({ offsetMs: HOUR + 300 });
  const p = run({ offsetMs: HOUR + 300, fit: true });
  assert.equal(p.codeClock!.method, 'typed', JSON.stringify(p.codeClock));
  assert.equal(p.codeClock!.why, 'nothing');
  assert.equal(p.codeClock!.clock!.offsetMs, HOUR + 300);
  assert.deepEqual(p.result!.transitions.t, typed.result!.transitions.t);
  // With no typed offset either, no reading has a code: the error says that the clock was not fitted.
  assert.throws(() => run({ fit: true }), /could not be fitted, so the typed offset was used/);
});

test('even steps line up a step apart: refused, unless a typed offset is near the right one', () => {
  // The codes stop at the ends of the range, so their turns come a step or two after the input's.
  const { run } = logs({ step: 1, dwell: () => 30, noise: 0.02, behindMs: HOUR, seed: 8 });
  const off = run({ offsetMs: HOUR + 14_000, fit: true }).codeClock!;
  assert.equal(off.why, 'repeats', JSON.stringify(off));
  assert.ok(off.rivals!.some((v) => Math.abs(v - HOUR - 300) < 1), String(off.rivals));
  for (const by of [-5000, 5000]) {
    const near = run({ offsetMs: HOUR + 300 + by, fit: true }).codeClock!;
    assert.equal(near.method, 'steps', JSON.stringify(near));
    assert.ok(Math.abs(near.clock!.offsetMs - HOUR - 300) < 1, String(near.clock!.offsetMs));
  }
});
