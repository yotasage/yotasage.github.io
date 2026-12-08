// Step L11a: detect.ts guesses the mode of a log from its columns, and the core answers the `adc` request (protocol
// checked both ways, kept under its key) on the fixture logs. The owner's A0/B0 themselves are checked in npm run check
// (check-adc.mjs); here the owner-like HMC8012 pair read through readPart stands in for them.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readPart } from '../logs';
import { ownerPairSpec, synthPair } from '../synth';
import { InlCore } from '../worker/core';
import { checkReply, checkRequest } from '../worker/protocol';
import { classifyColumn, detectMode } from './detect';
import { adcFixtureParts, adcLevels, rampCodes } from './synth';

test('detect: codes alone, codes with an input, levels alone', () => {
  const t = adcLevels({ bits: 8, seed: 1, dnlSigma: 0.05 });
  const codes = rampCodes(t, { n: 50_000, fromLsb: -1, toLsb: 257, seed: 2 });
  const h = detectMode([{ name: 'Code', unit: '', values: codes }]);
  assert.equal(h.mode, 'adc-histogram');
  assert.equal(h.reason.key, 'codes-only');
  assert.equal(h.reason.params.codes, 256);
  assert.equal(h.codeColumn, 'Code');
  const input = Float64Array.from(codes, (c) => 0.01 * c + 0.0013);
  const s = detectMode([{ name: 'DCV', unit: 'V', values: input }, { name: 'Code', unit: '', values: codes }]);
  assert.equal(s.mode, 'adc-stepped');
  assert.deepEqual([s.inputColumn, s.codeColumn], ['DCV', 'Code']);
  const d = detectMode([{ name: 'DCV', unit: 'V', values: input }]);
  assert.equal(d.mode, 'dac-staircase');
  assert.equal(d.reason.key, 'levels-only');
  assert.equal(detectMode([{ name: 'DCV', unit: 'V', values: new Float64Array(4).fill(NaN) }]).reason.key, 'no-values');
});

test('detect: whole volts are levels, a code named as such is a code, two values are not codes', () => {
  const volts = Float64Array.from({ length: 1000 }, (_, i) => Math.floor(i / 100));
  assert.equal(classifyColumn({ name: 'DCV', unit: 'V', values: volts }).kind, 'input');
  assert.equal(classifyColumn({ name: 'ADC code', unit: 'V', values: volts }).kind, 'code');
  assert.equal(classifyColumn({ name: 'x', unit: '', values: volts }).kind, 'code');
  assert.equal(classifyColumn({ name: 'x', unit: '', values: Float64Array.from({ length: 100 }, (_, i) => i % 2) }).kind, 'input');
  // A few readings off whole numbers (0.1 %) are tolerated, more are not.
  const almost = Float64Array.from({ length: 10_000 }, (_, i) => (i % 1000 === 0 ? 0.5 : i % 64));
  assert.equal(classifyColumn({ name: 'x', unit: '', values: almost }).kind, 'code');
  const not = Float64Array.from({ length: 10_000 }, (_, i) => (i % 500 === 0 ? 0.5 : i % 64));
  assert.equal(classifyColumn({ name: 'x', unit: '', values: not }).kind, 'input');
});

test('detect: the owner-like HMC8012 pair (A and B as read from their files) is a DAC staircase', async () => {
  const { p, n } = synthPair(ownerPairSpec());
  const enc = new TextEncoder();
  for (const f of [p.files[0], n.files[0]]) {
    const part = await readPart({ name: f.name, data: enc.encode(f.text), lastModified: 1 });
    const d = detectMode([{ name: part.channel, unit: part.unit, values: part.values }]);
    assert.equal(d.mode, 'dac-staircase', `${f.name}: ${JSON.stringify(d.reason)}`);
    assert.equal(d.reason.key, 'levels-only');
    assert.ok((d.reason.params.holdPct as number) > 90, JSON.stringify(d.reason));
  }
});

test('core: the adc request on the fixture logs, checked both ways and kept under its key', async () => {
  const core = new InlCore();
  const logs = core.addParts(adcFixtureParts()).logs;
  const id = (name: string) => logs.find((l) => l.name === name)!.id;
  const ask = (log: string, settings: object) => {
    const req = { v: 1, id: 1, type: 'adc', log, settings };
    assert.ok(checkRequest(req).ok, JSON.stringify(checkRequest(req)));
    const payload = core.adc(req as never);
    const reply = checkReply({ v: 1, type: 'result', id: 1, stage: 'adc', payload });
    assert.ok(reply.ok, JSON.stringify(reply));
    return payload;
  };
  const sine = ask(id('adc-sine'), {});
  assert.equal(sine.detected.mode, 'adc-histogram');
  assert.equal(sine.result!.histogram!.input, 'sine');
  assert.deepEqual(sine.result!.transitions.missing, [77]);
  assert.equal(ask(id('adc-sine'), {}), sine, 'the same settings give the kept result');
  assert.notEqual(ask(id('adc-sine'), { input: 'ramp' }).key, sine.key);
  const stepped = ask(id('adc-in'), { codes: { log: id('adc-code'), clock: null } });
  assert.equal(stepped.detected.mode, 'adc-stepped');
  assert.equal(stepped.result!.mode, 'stepped');
  assert.equal(stepped.result!.stepped!.unmatched, 0);
  assert.deepEqual(stepped.result!.transitions.missing, [20]);
  const alone = ask(id('adc-in'), {});
  assert.equal(alone.detected.mode, 'dac-staircase');
  assert.equal(alone.result, null);
  assert.throws(() => core.adc({ log: id('adc-in'), settings: { mode: 'stepped' } }), /code log/);
  assert.throws(() => core.adc({ log: 'nope', settings: {} }), /No log/);
  assert.equal(checkRequest({ v: 1, id: 1, type: 'adc', log: 'x', settings: { mode: 'dac' } }).ok, false);
  assert.equal(checkRequest({ v: 1, id: 1, type: 'adc', log: 'x', settings: { bits: 40 } }).ok, false);
  assert.equal(checkReply({ v: 1, type: 'result', id: 1, stage: 'adc', payload: { ...sine, result: { ...sine.result, transitions: { ...sine.result!.transitions, t: new Float64Array(3) } } } }).ok, false);
});
