// Step K21 (BL401): the ADC's input and codes as two columns of one file, read from CSV text through the core: the pair
// gives the same result as two linked logs, whichever column the reader measures, over several files; a DAC log keeps
// no other column and its mode does not change.
import assert from 'node:assert/strict';
import test from 'node:test';
import { InlCore } from '../worker/core';
import { checkReply, checkRequest } from '../worker/protocol';
import { keepColumns, KEPT_COLUMNS, xIsValues } from './columns';
import { adcLevels, steppedAdc } from './synth';

const enc = new TextEncoder();
const st = steppedAdc(adcLevels({ bits: 4, seed: 5, dnlSigma: 0.1, missing: [6] }), { fromLsb: -1, toLsb: 16, stepLsb: 0.1, perStep: 20, noiseLsb: 0.3, seed: 6, lsbV: 0.0625, zeroV: 0 });
const n = st.input.length;
const rows = (head: string, f: (i: number) => string, from = 0, to = n) => `${head}\n${Array.from({ length: to - from }, (_, i) => f(from + i)).join('\n')}\n`;
const v = (i: number) => st.input[i].toFixed(6);

async function open(files: Record<string, string>) {
  const core = new InlCore();
  const logs = await core.open(Object.entries(files).map(([name, text]) => ({ name, data: enc.encode(text), lastModified: 1 })));
  assert.deepEqual(logs.failed, []);
  assert.ok(checkReply({ v: 1, type: 'result', id: 1, stage: 'open', payload: logs }).ok);
  const ask = (settings: object, log = logs.logs[0].id) => {
    const req = { v: 1, id: 1, type: 'adc', log, settings };
    const c = checkRequest(req);
    assert.ok(c.ok, JSON.stringify(c));
    const payload = core.adc(req as never);
    const reply = checkReply({ v: 1, type: 'result', id: 1, stage: 'adc', payload });
    assert.ok(reply.ok, JSON.stringify(reply));
    return payload;
  };
  return { core, logs, ask };
}

test('two columns of one file give the result of two linked logs', async () => {
  const two = await open({ 'in.csv': rows('Time (s),Vin (V)', (i) => `${i},${v(i)}`), 'out.csv': rows('Time (s),Code', (i) => `${i},${st.codes[i]}`) });
  const id = (name: string) => two.logs.logs.find((l) => l.name === name)!.id;
  const want = two.ask({ mode: 'stepped', codes: { log: id('out'), clock: null } }, id('in')).result!;
  assert.deepEqual(want.transitions.missing, [6]);
  const files: Record<string, string> = {
    'time, input, code': rows('Time (s),Vin (V),Code', (i) => `${i},${v(i)},${st.codes[i]}`),
    'time, code, input': rows('Time (s),Code,Vin (V)', (i) => `${i},${st.codes[i]},${v(i)}`),
    'input, code (no time: the input is the reader\'s X)': rows('Vin (V),Code', (i) => `${v(i)},${st.codes[i]}`),
    'input, code without a unit': rows('Vin,Code', (i) => `${v(i)},${st.codes[i]}`),
  };
  for (const [what, text] of Object.entries(files)) {
    const one = await open({ 'adc.csv': text });
    const p = one.ask({ mode: 'stepped' });
    assert.deepEqual(p.columns, { input: 'Vin', codes: 'Code', inputUnit: what.includes('without') ? '' : 'V', typed: false }, what);
    assert.deepEqual(Array.from(p.result!.transitions.t), Array.from(want.transitions.t), what);
    assert.deepEqual(Array.from(p.result!.transitions.tU), Array.from(want.transitions.tU), what);
    const named = one.ask({ mode: 'stepped', columns: { input: 'vin', codes: 'CODE' } });
    assert.equal(named.columns!.typed, true);
    assert.deepEqual(named.result!.transitions.missing, [6]);
    assert.throws(() => one.ask({ mode: 'stepped', columns: { input: 'Vin', codes: 'Temp' } }), /no column "Temp"/);
    assert.throws(() => one.ask({ mode: 'stepped', columns: { input: 'Vin', codes: 'vin' } }), /two columns/);
    // The automatic mode is what it was: the measured column alone decides (D26).
    const auto = one.ask({});
    assert.equal(auto.detected.mode, what === 'time, input, code' ? 'dac-staircase' : 'adc-histogram', what);
    assert.equal(auto.columns, undefined);
  }
});

test('a log of several files joins the column as it joins the measured one', async () => {
  const cut = 1234;
  const head = 'Time (s),Vin (V),Code';
  const f = (i: number) => `${i},${v(i)},${st.codes[i]}`;
  const one = await open({ 'x.csv': rows(head, f) });
  const parts = await open({ 'x1.csv': rows(head, f, 0, cut), 'x2.csv': rows(head, f, cut) });
  assert.equal(parts.logs.logs.length, 1);
  assert.deepEqual(Array.from(parts.ask({ mode: 'stepped' }).result!.transitions.t), Array.from(one.ask({ mode: 'stepped' }).result!.transitions.t));
  const mixed = await open({ 'x1.csv': rows(head, f, 0, cut), 'x2.csv': rows('Time (s),Vin (V)', (i) => `${i},${v(i)}`, cut) });
  assert.throws(() => mixed.ask({ mode: 'stepped' }), /code log/);
  assert.throws(() => mixed.ask({ mode: 'stepped', columns: { input: 'Vin', codes: 'Code' } }), /x2\.csv has no column "Code"/);
});

test('kept columns: none without a code column, no time or row number, at most KEPT_COLUMNS with the codes among them', async () => {
  const dac = await open({ 'dac.csv': rows('Time (s),DCV (V),Temp (degC)', (i) => `${i},${v(i)},${(20 + 0.001 * (i % 97)).toFixed(3)}`) });
  assert.equal(dac.logs.parts[0].columns, undefined);
  assert.throws(() => dac.ask({ mode: 'stepped' }), /code log/);
  const col = (name: string, unit: string, f: (i: number) => number) => ({ name, unit, values: Float64Array.from({ length: 500 }, (_, i) => f(i)) });
  const vin = col('Vin', 'V', (i) => (i % 50) * 0.013);
  const code = col('Code', '', (i) => i % 13);
  assert.deepEqual(keepColumns(vin, [col('Row', '', (i) => i + 7)], null), [], 'a row number is not a code');
  assert.deepEqual(keepColumns(vin, [code], col('Time', 's', (i) => i)).map((c) => c.name), ['Code']);
  assert.equal(xIsValues(col('X', '', (i) => i * 0.1)), false);
  assert.equal(xIsValues(col('T', 'ms', (i) => i % 7)), false);
  assert.equal(xIsValues(vin), true);
  const many = Array.from({ length: 7 }, (_, k) => col(`T${k + 1}a`, 'degC', (i) => k + 0.01 * (i % 9)));
  const kept = keepColumns(vin, [...many, code], null);
  assert.equal(kept.length, KEPT_COLUMNS);
  assert.ok(kept.some((c) => c.kind === 'code'));
});
