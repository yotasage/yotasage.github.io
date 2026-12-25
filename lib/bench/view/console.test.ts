import test from 'node:test';
import assert from 'node:assert/strict';

import { HMC8012_POLICY } from '../drivers/hmc8012';
import { consoleRefusal } from '../scpi/policy';
import { cleanNickname, nicknameRefusal } from '../worker/names';
import { ConsoleMemory, HISTORY_MAX, pageRefusal, recall, SHOWN_MAX, whyOf } from './console';

test('K3 the page refuses what the gate refuses whatever the instrument, and leaves the list to the worker', () => {
  for (const line of ['*IDN?', 'SYST:ERR?', ':syst:err?', 'FOO:BAR?']) assert.equal(pageRefusal(line), null, line);
  for (const line of ['MEAS:VOLT?', 'READ?', 'DATA:LIST?', 'HCOP:DATA?', 'LOG:STAT?', '*RST;*IDN?', '*IDN?;', '*RST', 'SYST:TIME 1,2,3', '', '  ', 'A\nB?', '*IDN?é']) {
    const why = pageRefusal(line);
    assert.notEqual(why, null, line);
    assert.equal(why, consoleRefusal(line, HMC8012_POLICY), `the page says what the worker would: ${line}`);
  }
});

test('K3 every reason the gate, the names and the worker give has words of its own', () => {
  const reasons = [
    ...['MEAS:VOLT?', '*RST;*IDN?', '*RST', '', 'A\u0001?', 'FOO:BAR?'].map((l) => consoleRefusal(l, HMC8012_POLICY)),
    nicknameRefusal(cleanNickname('a;b')),
    nicknameRefusal(cleanNickname('x'.repeat(30))),
    'HMC8012:SIM0001 is not connected: connect it first.',
    'HMC8012:SIM0001 is paused for its front panel: let the tool read it again first.',
    'No instrument HMC8012:X.',
    'simulated HMC8012 (2) is not streaming: nothing was sent.',
    'simulated HMC8012 (2) is busy: try again in a moment.',
    'simulated HMC8012 (2) still streams after "DATA:STREAM 0": switch the meter off and on, then connect again.',
    'simulated HMC8012 (2) stopped streaming but was not identified (silent).',
  ];
  const keys = reasons.map((r) => whyOf(r as string).key);
  assert.ok(!keys.includes('bench.con.why.other'), keys.join(', '));
  assert.deepEqual(whyOf(consoleRefusal('MEAS:VOLT?', HMC8012_POLICY) as string), { key: 'bench.con.why.never', vars: { what: 'MEAS' } });
  assert.deepEqual(whyOf(consoleRefusal('FOO:BAR?', HMC8012_POLICY) as string), { key: 'bench.con.why.notListed', vars: { line: 'FOO:BAR?' } });
  assert.deepEqual(whyOf(consoleRefusal('*RST', HMC8012_POLICY) as string), { key: 'bench.con.why.notQuery', vars: { line: '*RST' } });
  assert.deepEqual(whyOf(nicknameRefusal('x'.repeat(30)) as string), { key: 'bench.nick.why.long', vars: { max: '24', n: '30' } });
  assert.deepEqual(whyOf('Something new.'), { key: 'bench.con.why.other', vars: { why: 'Something new.' } });
});

test('K3 the console keeps 50 lines and 20 answers per instrument, and Up/Down stays in the history', () => {
  const m = new ConsoleMemory();
  for (let i = 0; i < 60; i++) m.remember('a', `Q${i}?`);
  m.remember('a', 'Q59?');
  assert.equal(m.history('a').length, HISTORY_MAX);
  assert.equal(m.history('a')[0], 'Q10?');
  assert.equal(m.history('b').length, 0);
  for (let i = 0; i < 25; i++) m.add('a', { sent: '*IDN?', text: String(i), t: i, ms: 1, timeout: false, errors: [] });
  assert.equal(m.shown('a').length, SHOWN_MAX);
  assert.equal(m.shown('a')[0].text, '5');
  m.clear('a');
  assert.equal(m.shown('a').length, 0);
  const h = ['A?', 'B?'];
  assert.equal(recall(h, 2, -1), 1);
  assert.equal(recall(h, 0, -1), 0);
  assert.equal(recall(h, 1, 1), 2);
  assert.equal(recall(h, 2, 1), 2);
});
