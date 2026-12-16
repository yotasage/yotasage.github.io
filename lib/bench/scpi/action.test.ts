// K1 (D80): the action gate. Writes and file queries are sent only as named actions whose lines match exact
// patterns, on a link whose policy allows the action; the console and the drivers' path never reach them. Each
// test asserts the full list of lines the simulated instrument received.

import test from 'node:test';
import assert from 'node:assert/strict';

import { FakeClock, settle } from '../clock';
import { HMC8012_POLICY } from '../drivers/hmc8012';
import { HMC8042_POLICY } from '../drivers/hmc8042';
import { SimHmc8012 } from '../sim/hmc8012';
import { SimTransport } from '../transport/sim';
import { ACTIONS, actionRefusal, IDENTIFY_POLICY, STREAM_STOP_POLICY, type ActionName, type Policy } from './policy';
import { ScpiError, ScpiSession } from './session';

function rig(policy: Policy) {
  const clock = new FakeClock(1000);
  const meter = new SimHmc8012(clock);
  const link = new SimTransport(clock, meter, { latency: 2 });
  const session = new ScpiSession(link, { clock, policy, timeoutMs: 200 });
  return { clock, meter, link, session };
}

const why = (p: Promise<unknown>): Promise<string> => p.then(() => 'resolved', (e) => (e instanceof ScpiError ? `${e.code}: ${e.message}` : `other: ${e}`));
const ALL: Policy = { allow: new Set(), console: new Set(), actions: new Set<ActionName>(['stream-stop', 'clock-set', 'stick-list', 'stick-read']) };

test('each action takes exactly its own lines, judged as sent: no trimming, no lower case, no compounds', () => {
  const ok: [ActionName, string][] = [
    ['stream-stop', 'DATA:STREAM 0'],
    ['clock-set', 'SYST:DATE 2026,12,16'], ['clock-set', 'SYST:DATE 2026,1,9'], ['clock-set', 'SYST:TIME 23,59,59'], ['clock-set', 'SYST:TIME 0,0,0'],
    ['clock-set', '*OPC?'], ['clock-set', 'SYST:ERR?'], ['clock-set', 'SYST:LOC'],
    ['stick-list', 'DATA:LIST? EXT'], ['stick-list', 'DATA:LIST? INT'], ['stick-list', 'DATA:POIN? "B3.CSV",EXT'], ['stick-list', 'DATA:POIN? "LOG_0001.TXT",INT'],
    ['stick-list', 'DATA:LOG:STAT?'],
    ['stick-read', 'DATA:DATA? "A0.CSV",EXT'], ['stick-read', 'DATA:DATA? "ABCDEFGHIJ12.CSV",INT'], ['stick-read', 'DATA:LOG:STAT?'],
  ];
  const open = (): boolean => true; // M4: as while the command that sends them has opened them
  for (const [name, line] of ok) assert.equal(actionRefusal(name, line, ALL, open), null, `${name}: ${line}`);
  // M4: the on-request actions are refused while no command has opened them, whatever the line.
  for (const [name, line] of ok) if (name !== 'stream-stop') assert.match(actionRefusal(name, line, ALL) ?? '', /only on the visitor's own request/, `${name}: ${line}`);
  const refused: [ActionName, string][] = [
    ['stream-stop', 'DATA:STREAM 1'], ['stream-stop', 'DATA:STREAM 0 '], ['stream-stop', ' DATA:STREAM 0'], ['stream-stop', 'data:stream 0'],
    ['stream-stop', ':DATA:STREAM 0'], ['stream-stop', 'DATA:STREAM 0;*RST'], ['stream-stop', 'DATA:STREAM 0\n'], ['stream-stop', '*IDN?'],
    ['clock-set', 'SYST:TIME 24,0,0'], ['clock-set', 'SYST:TIME 12,60,0'], ['clock-set', 'SYST:TIME 1,2'], ['clock-set', 'SYST:DATE 2026,13,1'],
    ['clock-set', 'SYST:DATE 1999,1,1'], ['clock-set', 'SYST:DATE 2026,12,32'], ['clock-set', '*RST'], ['clock-set', 'SYST:TIME 1,2,3;*RST'],
    ['stick-list', 'DATA:LIST?'], ['stick-list', 'DATA:LIST? EXT;DATA:DEL "A0.CSV",EXT'], ['stick-list', 'DATA:DEL "A0.CSV",EXT'],
    ['stick-list', 'DATA:POIN? "a0.csv",EXT'], ['stick-list', 'DATA:POIN? "A0.CSV"'], ['stick-list', 'DATA:DATA? "A0.CSV",EXT'],
    ['stick-read', 'DATA:DATA? "ABCDEFGHIJ123.CSV",EXT'], ['stick-read', 'DATA:DATA? "A0.BIN",EXT'], ['stick-read', 'DATA:DATA? "../A0.CSV",EXT'],
    ['stick-read', 'DATA:DATA? "A0.CSV",USB'], ['stick-read', 'DATA:DATA? A0.CSV,EXT'], ['stick-read', 'DATA:DEL "A0.CSV",EXT'], ['stick-read', 'LOG?'],
  ];
  for (const [name, line] of refused) assert.match(actionRefusal(name, line, ALL, open) ?? 'accepted', /is not a line the action/, `${name}: ${JSON.stringify(line)}`);
  assert.match(actionRefusal('format-stick' as ActionName, 'DATA:STREAM 0', ALL) ?? '', /not an action this version knows/);
  // No action line is on a driver's allow-list or the console's list, and no action is allowed by a driver's policy
  // but (M4) `clock-set` and (M5) the meter's `stick-list`/`stick-read`, still refused while their command has not opened them.
  for (const policy of [HMC8012_POLICY, HMC8042_POLICY, IDENTIFY_POLICY]) {
    for (const [name, line] of ok) {
      if (line === 'SYST:ERR?' || line === '*OPC?' || line === 'SYST:LOC' || line === 'DATA:LOG:STAT?') continue;
      assert.ok(!policy.allow.has(line) && !policy.console.has(line), line);
      // M5: the meter's policy allows its file actions too (never a supply's, D77).
      const both = (name === 'clock-set' && policy !== IDENTIFY_POLICY) || (name.startsWith('stick') && policy === HMC8012_POLICY);
      assert.match(actionRefusal(name, line, policy) ?? '', both ? /only on the visitor's own request/ : /not allowed on this link/);
      if (both) assert.equal(actionRefusal(name, line, policy, open), null);
    }
  }
  assert.deepEqual(Object.keys(ACTIONS).sort(), ['clock-set', 'stick-list', 'stick-read', 'stream-stop']);
});

test('ScpiSession.action sends only an allowed action line; the console and the driver path never send one', async () => {
  const { clock, meter, session } = rig(STREAM_STOP_POLICY);
  // The console's gate refuses every action line before anything is sent.
  for (const line of ['DATA:STREAM 0', 'SYST:TIME 1,2,3', 'SYST:DATE 2026,12,16', 'DATA:LIST? EXT', 'DATA:DATA? "A0.CSV",EXT', 'DATA:POIN? "A0.CSV",EXT']) {
    assert.match(await why(session.queryOnly(line)), /^refused: /, line);
  }
  // The drivers' path: not on any allow-list.
  assert.match(await why(session.write('DATA:STREAM 0')), /^refused: /);
  // Another action than the policy allows, a line the action does not send.
  assert.match(await why(session.action('clock-set', 'SYST:TIME 1,2,3')), /^refused: The action "clock-set" is not allowed on this link/);
  assert.match(await why(session.action('stream-stop', 'DATA:STREAM 1')), /^refused: "DATA:STREAM 1" is not a line the action "stream-stop" sends/);
  assert.match(await why(session.action('stream-stop', 'DATA:STREAM 0;*RST')), /^refused: /);
  await settle();
  assert.deepEqual(meter.log, [], 'nothing refused reached the instrument');
  assert.equal(session.counters.refused, 10);
  // The one line it allows: a write, resolved when sent.
  meter.startStream();
  const sent = await clock.run(session.action('stream-stop', 'DATA:STREAM 0'));
  assert.equal(sent.text, '');
  assert.equal(meter.streaming, false);
  const drained = await clock.run(session.drain(300, 2000));
  assert.equal(drained.quiet, true);
  assert.ok(drained.bytes >= 1, 'the byte after the stop is drained');
  assert.deepEqual(meter.log, ['DATA:STREAM 0']);
  // The identify list allows no action at all.
  session.setPolicy(IDENTIFY_POLICY);
  assert.match(await why(session.action('stream-stop', 'DATA:STREAM 0')), /not allowed on this link/);
  assert.deepEqual(meter.log, ['DATA:STREAM 0']);
  await clock.run(session.close());
  assert.equal(clock.live, 0);
});

test('an action query waits for its reply, in the queue with the other commands', async () => {
  const { clock, meter, session } = rig({ ...HMC8012_POLICY, actions: new Set<ActionName>(['clock-set']) });
  const release = session.grant('clock-set'); // M4: an on-request action is opened by the command that sends it
  const order: string[] = [];
  const a = session.query('FETC?').then(() => order.push('FETC?'));
  const b = session.action('clock-set', '*OPC?', { expectReply: true }).then((r) => order.push(`*OPC?=${r.text}`));
  const c = session.action('clock-set', 'SYST:LOC').then((r) => order.push(`SYST:LOC=${r.text}`));
  await clock.run(Promise.all([a, b, c]));
  assert.deepEqual(order, ['FETC?', '*OPC?=1', 'SYST:LOC=']);
  assert.deepEqual(meter.log, ['FETC?', '*OPC?', 'SYST:LOC']);
  release();
  await clock.run(session.close());
});
