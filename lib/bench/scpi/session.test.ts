import test from 'node:test';
import assert from 'node:assert/strict';

import { FakeClock, settle } from '../clock';
import { HMC8012_POLICY } from '../drivers/hmc8012';
import { HMC8042_POLICY } from '../drivers/hmc8042';
import { SimHmc8012 } from '../sim/hmc8012';
import { SimHmc8042 } from '../sim/hmc8042';
import { SimTransport } from '../transport/sim';
import { consoleRefusal, parts, refusal } from './policy';
import type { SessionStatus } from './session';
import { ScpiError, ScpiSession } from './session';

function rig(options: { latency?: number; timeoutMs?: number } = {}) {
  const clock = new FakeClock(1000);
  const meter = new SimHmc8012(clock);
  const link = new SimTransport(clock, meter, { latency: options.latency ?? 2 });
  const statuses: SessionStatus[] = [];
  const stray: string[] = [];
  const session = new ScpiSession(link, {
    clock, policy: HMC8012_POLICY, timeoutMs: options.timeoutMs ?? 200,
    onStatus: (s) => statuses.push(s), onStray: (s) => stray.push(s),
  });
  return { clock, meter, link, session, statuses, stray };
}

const code = (p: Promise<unknown>): Promise<string> => p.then(() => 'resolved', (e) => (e instanceof ScpiError ? e.code : `other: ${e}`));

test('replies come back in the order asked, one command in flight at a time', async () => {
  const { clock, meter, session } = rig();
  const got: string[] = [];
  const all = Promise.all([
    session.query('*IDN?').then((r) => got.push(r)),
    session.query('ADCR?').then((r) => got.push(r)),
    session.query('CONF?').then((r) => got.push(r)),
    session.query('SYST:ERR?').then((r) => got.push(r)),
  ]);
  await settle();
  assert.deepEqual(meter.log, ['*IDN?'], 'only the first is sent until its reply is read');
  assert.equal(session.queued, 3);
  await clock.advance(50);
  await all;
  assert.deepEqual(got, ['HAMEG,HMC8012,029645241,01.207', 'SLOW', '"VOLT,4.0000000E+01"', '0,"No error"']);
  assert.deepEqual(meter.log, ['*IDN?', 'ADCR?', 'CONF?', 'SYST:ERR?']);
  assert.deepEqual(meter.errors, [], 'no -410: nothing was sent before a reply was read');
  assert.equal(clock.live, 1, 'one watchdog timer serves every query');
  await clock.advance(500);
  assert.equal(clock.live, 0, 'no timer left');
});

test('a reply split over chunks, also between its text and its LF, is one reply', async () => {
  const { clock, link, session } = rig();
  link.splitNext([3, 10, 30]);
  const a = session.ask('*IDN?');
  await clock.advance(20);
  const reply = await a;
  assert.equal(reply.text, 'HAMEG,HMC8012,029645241,01.207');
  assert.equal(reply.tSent, 1000);
  assert.equal(reply.t, 1005, 'stamped when the last chunk arrived');
  link.splitNext([4]);
  const b = session.query('ADCR?');
  await clock.advance(20);
  assert.equal(await b, 'SLOW');
  // CR LF and empty lines are skipped.
  link.emit('\r\n\n');
  const c = session.query('ADCR?');
  await clock.advance(20);
  assert.equal(await c, 'SLOW');
});

test('a compound line gives its replies joined by ";"', async () => {
  const { clock, session } = rig();
  const a = session.query('CONF?;ADCR?;TRIG:MODE?');
  await clock.advance(20);
  assert.equal(await a, '"VOLT,4.0000000E+01";SLOW;AUTO');
});

test('after a timeout the session drains, reads SYST:ERR? and goes on with the queue', async () => {
  const { clock, meter, session, statuses } = rig();
  meter.set({ func: 'RES', range: 400 });
  // Not allowed in the mode: no reply, -510 queued.
  const bad = session.query('VOLT:DC:NULL?');
  const next = session.query('ADCR?');
  let failed: ScpiError | null = null;
  bad.catch((e) => (failed = e));
  await clock.advance(199);
  assert.equal(failed, null);
  assert.deepEqual(meter.log, ['VOLT:DC:NULL?'], 'the queue waits');
  await clock.advance(400);
  assert.ok(failed !== null);
  const error = failed as ScpiError;
  assert.equal(error.code, 'timeout');
  assert.deepEqual(error.errors, ['-510,"Such a query not allowed"']);
  assert.equal(await next, 'SLOW');
  assert.deepEqual(meter.log, ['VOLT:DC:NULL?', 'SYST:ERR?', 'SYST:ERR?', 'ADCR?']);
  assert.deepEqual(statuses, ['recovering', 'ok']);
  assert.equal(session.counters.timeouts, 1);
  assert.equal(clock.live, 0);
});

test('a late reply to a timed-out query is drained, not taken for the next reply', async () => {
  const clock = new FakeClock(0);
  const meter = new SimHmc8012(clock);
  const link = new SimTransport(clock, meter, { latency: 120 });
  const session = new ScpiSession(link, { clock, policy: HMC8012_POLICY, timeoutMs: 100, drainQuietMs: 50, errorTimeoutMs: 400 });
  const slow = code(session.query('*IDN?'));
  const next = session.query('ADCR?', { timeoutMs: 400 });
  await clock.advance(2000);
  assert.equal(await slow, 'timeout');
  assert.equal(await next, 'SLOW');
});

test('when SYST:ERR? gets no answer either, the instrument is not answering and the queue is rejected', async () => {
  const { clock, meter, link, session, statuses } = rig();
  meter.command = () => null;
  const a = code(session.query('ADCR?'));
  const b = code(session.query('CONF?'));
  await clock.advance(2000);
  assert.equal(await a, 'notAnswering');
  assert.equal(await b, 'notAnswering');
  assert.equal(session.status, 'notAnswering');
  assert.deepEqual(statuses, ['recovering', 'notAnswering']);
  // A later query is tried, and fails fast; an answer brings the session back.
  const c = code(session.query('ADCR?'));
  await clock.advance(250);
  assert.equal(await c, 'notAnswering');
  delete (meter as { command?: unknown }).command;
  const d = session.query('ADCR?');
  await clock.advance(50);
  assert.equal(await d, 'SLOW');
  assert.equal(session.status, 'ok');
  assert.equal(link.open, true);
  await clock.advance(500);
  assert.equal(clock.live, 0);
});

test('a priority command goes ahead of queued polls, not ahead of the one in flight', async () => {
  const { clock, meter, session } = rig();
  const order: string[] = [];
  const note = (name: string) => () => order.push(name);
  const all = Promise.all([
    session.query('FETC?').then(note('poll 1')),
    session.query('FETC?').then(note('poll 2')),
    session.query('FETC?').then(note('poll 3')),
    session.queryOnly(' adcr? ').then(note('console')),
    session.write('SYST:LOC', { priority: true }).then(note('local')),
  ]);
  await clock.advance(100);
  await all;
  assert.deepEqual(order, ['poll 1', 'console', 'local', 'poll 2', 'poll 3']);
  assert.deepEqual(meter.log, ['FETC?', 'adcr?', 'SYST:LOC', 'FETC?', 'FETC?']);
});

test('close rejects the command in flight and everything queued; later commands are rejected at once', async () => {
  const { clock, link, session } = rig();
  const a = code(session.query('FETC?'));
  const b = code(session.query('ADCR?'));
  const c = code(session.write('SYST:LOC'));
  const d = code(session.drain());
  await settle();
  await session.close();
  assert.deepEqual(await Promise.all([a, b, c, d]), ['closed', 'closed', 'closed', 'closed']);
  assert.equal(await code(session.query('ADCR?')), 'closed');
  assert.equal(await code(session.queryOnly('ADCR?')), 'closed');
  assert.equal(link.open, false);
  assert.equal(session.status, 'closed');
  await clock.advance(1000);
  assert.equal(clock.live, 0);
});

test('cancelQueued rejects what waits and leaves the command in flight', async () => {
  const { clock, session } = rig();
  const a = session.query('FETC?');
  const b = code(session.query('ADCR?'));
  await settle();
  session.cancelQueued();
  await clock.advance(20);
  assert.equal(await a, '0.00000000E+00');
  assert.equal(await b, 'cancelled');
});

test('a dropped link rejects with "lost"', async () => {
  const { clock, link, session, statuses } = rig();
  const a = code(session.query('FETC?'));
  const b = code(session.query('ADCR?'));
  await settle();
  link.drop();
  assert.deepEqual(await Promise.all([a, b]), ['lost', 'lost']);
  assert.deepEqual(statuses, ['closed']);
  await clock.advance(1000);
  assert.equal(clock.live, 0);
});

test('a write that does not finish closes the transport (the frozen HMC8042)', async () => {
  const clock = new FakeClock(0);
  const supply = new SimHmc8042(clock);
  const link = new SimTransport(clock, supply);
  const session = new ScpiSession(link, { clock, policy: HMC8042_POLICY, timeoutMs: 300 });
  link.freezeWrites();
  const a = code(session.write('INST:NSEL 1'));
  const b = code(session.query('MEAS:VOLT?'));
  await clock.advance(299);
  assert.equal(link.open, true);
  await clock.advance(2);
  assert.equal(await a, 'writeTimeout');
  assert.equal(await b, 'lost');
  assert.equal(link.open, false);
  assert.equal(session.status, 'closed');
  assert.equal(clock.live, 0);
});

test('a frozen write under a query is a write timeout too, with no SYST:ERR? sent after it', async () => {
  const clock = new FakeClock(0);
  const supply = new SimHmc8042(clock);
  const link = new SimTransport(clock, supply);
  const session = new ScpiSession(link, { clock, policy: HMC8042_POLICY, timeoutMs: 300 });
  link.freezeWrites();
  const a = code(session.query('MEAS:VOLT?'));
  await clock.advance(1000);
  assert.equal(await a, 'writeTimeout');
  assert.deepEqual(supply.log, []);
  assert.equal(link.open, false);
});

test('bytes that arrive unasked are stray, also an endless line with no LF', async () => {
  const { clock, meter, link, session, stray } = rig();
  link.emit('-1.3530E+00,-1.3531E+00,');
  link.emit('junk\n');
  assert.deepEqual(stray, ['-1.3530E+00,-1.3531E+00,', 'junk']);
  assert.equal(session.counters.strayBytes, 28);
  // What sits there without an LF is dropped before the next query goes out.
  link.emit('-1.35');
  const a = session.query('ADCR?');
  await clock.advance(20);
  assert.equal(await a, 'SLOW');
  // An endless line under a query does not grow without limit.
  meter.command = () => null;
  const b = code(session.query('FETC?', { timeoutMs: 100 }));
  await settle();
  const big = 'x'.repeat(3000);
  link.emit(big);
  link.emit(big);
  assert.equal(stray[stray.length - 1].length, 6000);
  await clock.advance(2000);
  assert.equal(await b, 'notAnswering');
});

test('drain waits for a quiet line and reports what it dropped', async () => {
  const { clock, link, session } = rig();
  const d = session.drain(50, 500);
  await settle();
  link.emit('abc');
  await clock.advance(30);
  link.emit('def\n');
  await clock.advance(49);
  let done = false;
  void d.then(() => (done = true));
  await settle();
  assert.equal(done, false);
  await clock.advance(2);
  assert.deepEqual(await d, { bytes: 7, text: 'abcdef\n', quiet: true });
  // Bytes that never stop: the time limit ends it, not quiet.
  const e = session.drain(50, 200);
  for (let i = 0; i < 12; i++) {
    link.emit('1.0E+00,');
    await clock.advance(20);
  }
  const r = await e;
  assert.equal(r.quiet, false);
  assert.ok(r.bytes >= 80);
  assert.equal(clock.live, 0);
});

test('the driver path sends nothing that is not on its allow-list', async () => {
  const { clock, meter, session } = rig();
  const forbidden = [
    '*RST', '*CLS', 'DATA:DEL "X.CSV"', 'DATA:STREAM 1', 'DATA:STREAM 0', 'DATA:STREAM?', 'DATA:DATA? "X.CSV"', 'DATA:LIST?', 'DATA:POIN? "X.CSV"',
    'LOG?', 'LOG:STAT 1', 'READ?', 'MEAS:VOLT:DC?', 'MEAS?', 'HCOP:DATA?', 'CONF:VOLT:DC', 'SYST:REM', 'SYST:RWL', 'VOLT:DC:RANG 4', 'ADCR FAST',
    'VOLT:DC:NULL 1', 'FETC?;*RST', 'FETC?;:DATA:STREAM 1', 'FETC?\n*RST', '', 'INST:NSEL 1', 'OUTP ON', 'OUTP:MAST ON', 'VOLT 5', '*SAV 1', '*RCL 1',
  ];
  for (const command of forbidden) {
    assert.equal(await code(session.query(command)), 'refused', command);
    assert.equal(await code(session.write(command)), 'refused', command);
    assert.notEqual(refusal(command, HMC8012_POLICY), null, command);
    assert.notEqual(refusal(command, HMC8042_POLICY), command === 'INST:NSEL 1' ? 'x' : null, command);
  }
  assert.equal(refusal('INST:NSEL 1', HMC8042_POLICY), null);
  assert.equal(refusal('INST:NSEL 1;:MEAS:VOLT?;:MEAS:CURR?;:INST:NSEL 2', HMC8042_POLICY), null);
  assert.notEqual(refusal('INST:NSEL 3', HMC8042_POLICY), null);
  await clock.advance(1000);
  assert.deepEqual(meter.log, []);
  assert.equal(session.counters.refused, 2 * forbidden.length);
  assert.deepEqual(parts(' fetc? ;:adcr?'), ['FETC?', 'ADCR?']);
});

test('the console path sends one read-only query per line and nothing else', async () => {
  const { clock, meter, session } = rig();
  const refused = [
    // Not a query.
    '*RST', '*CLS', 'SYST:LOC', 'SYST:REM', 'DATA:STREAM 1', 'DATA:DEL "A.CSV"', 'CONF:VOLT:DC', 'VOLT:DC:RANG 4', 'ADCR FAST', 'OUTP ON', 'INST:NSEL 2', '', '?',
    // More than one command in a line, however it ends.
    '*RST;*IDN?', 'ADCR?;*RST', 'ADCR?;:DATA:STREAM 1', '*IDN?;SYST:ERR?', 'CONF?;ADCR?;TRIG:MODE?', 'ADCR?;', ';ADCR?',
    'ADCR?\n*RST', '*RST\nADCR?', 'ADCR?\r*RST', '*RST\r\n*IDN?', 'ADCR?\n', 'ADCR?\tX?',
    // A query with an argument.
    'VOLT:DC:RANG? MIN', 'DATA:DATA? "A.CSV"',
    // Queries that change or block the instrument, in any spelling.
    'MEAS?', 'MEAS:VOLT:DC?', 'MEASURE:VOLT:DC?', ':meas:curr:dc?', 'READ?', 'DATA:LIST?', 'DATA:STREAM?', 'DATA:LOG:STAT?', 'DATA:POIN?', 'HCOP:DATA?', 'HCOPY:DATA?',
    'LOG?', 'LOG:STAT?', 'SYST:LOG?',
    // Queries that are not on the list.
    '*TST?', '*CAL?', '*OPT?', 'SENS:NPLC?', 'FUNC2?', 'SYST:ERR:COUN?', 'INST:NSEL?', 'OUTP:MAST?',
  ];
  for (const command of refused) {
    assert.equal(await code(session.queryOnly(command)), 'refused', JSON.stringify(command));
    assert.notEqual(consoleRefusal(command, HMC8012_POLICY), null, JSON.stringify(command));
    assert.notEqual(consoleRefusal(command, HMC8042_POLICY), command === 'INST:NSEL?' || command === 'OUTP:MAST?' ? 'x' : null, JSON.stringify(command));
  }
  for (const command of ['MEAS:VOLT?', 'MEAS:CURR?', 'MEAS:POW?', 'LOG?', 'LOG:STAT?', 'DATA:LIST?', 'HCOP:DATA?', '*RST', 'OUTP ON', 'VOLT 5', '*SAV?', 'FUSE:LINK? 1', 'INST:NSEL 1;:VOLT?']) {
    assert.notEqual(consoleRefusal(command, HMC8042_POLICY), null, command);
  }
  for (const command of ['OUTP:MAST?', 'STAT:QUES:INST:ISUM1:COND?', '*IDN?', 'APPL?', ' :volt? ', 'inst:nsel?']) {
    assert.equal(consoleRefusal(command, HMC8042_POLICY), null, command);
  }
  for (const command of HMC8012_POLICY.console) assert.equal(consoleRefusal(command, HMC8012_POLICY), null, command);
  for (const policy of [HMC8012_POLICY, HMC8042_POLICY]) {
    for (const command of policy.console) assert.ok(/^[*A-Z0-9:]+\?$/.test(command) && !/MEAS|READ|DATA|HCOP|LOG/.test(command), command);
  }
  await clock.advance(100);
  assert.deepEqual(meter.log, []);
  // What it lets through is sent as typed (trimmed), with a timeout.
  const a = session.queryOnly(' fetc? ');
  meter.set({ func: 'RES', range: 400 });
  const c = session.queryOnly('VOLT:DC:NULL?', { timeoutMs: 100 });
  let failed: ScpiError | null = null;
  c.catch((e) => (failed = e));
  await clock.advance(2000);
  assert.equal((await a).text, '0.00000000E+00');
  assert.deepEqual((failed as ScpiError | null)?.errors, ['-510,"Such a query not allowed"']);
  assert.deepEqual(meter.log.slice(0, 2), ['fetc?', 'VOLT:DC:NULL?']);
});

test('a link whose close never returns is frozen after the close timeout, and says so once', async () => {
  const clock = new FakeClock(0);
  const supply = new SimHmc8042(clock);
  const link = new SimTransport(clock, supply);
  const statuses: SessionStatus[] = [];
  const ended: boolean[] = [];
  const session = new ScpiSession(link, {
    clock, policy: HMC8042_POLICY, timeoutMs: 300, closeTimeoutMs: 2000,
    onStatus: (s) => statuses.push(s), onEnded: (_info, frozen) => ended.push(frozen),
  });
  const first = session.query('OUTP:MAST?');
  await clock.advance(10);
  assert.equal(await first, '0');
  link.hang();
  const a = code(session.write('INST:NSEL 1'));
  await clock.advance(301);
  assert.equal(await a, 'writeTimeout');
  assert.deepEqual(statuses, ['closed']);
  assert.equal(session.frozen, false);
  assert.deepEqual(ended, []);
  await clock.advance(1998);
  assert.deepEqual(ended, []);
  await clock.advance(2);
  assert.deepEqual(statuses, ['closed', 'frozen']);
  assert.equal(session.frozen, true);
  assert.equal(session.open, false);
  assert.deepEqual(ended, [true]);
  assert.equal(await code(session.query('OUTP:MAST?')), 'lost');
  // close() by the owner does not hang either, and does not report twice.
  await session.close();
  assert.deepEqual(ended, [true]);
  assert.equal(clock.live, 0);

  // The owner's own close on a hung link: resolves after the close timeout, frozen.
  const link2 = new SimTransport(clock, new SimHmc8042(clock));
  const ended2: boolean[] = [];
  const session2 = new ScpiSession(link2, { clock, policy: HMC8042_POLICY, closeTimeoutMs: 1500, onEnded: (_i, f) => ended2.push(f) });
  link2.hang();
  let closed = false;
  void session2.close().then(() => (closed = true));
  await clock.advance(1499);
  assert.equal(closed, false);
  await clock.advance(2);
  assert.equal(closed, true);
  assert.equal(session2.status, 'frozen');
  assert.deepEqual(ended2, [true]);

  // A link that closes well: ended once, not frozen, the close timer cleared.
  const link3 = new SimTransport(clock, new SimHmc8042(clock));
  const ended3: boolean[] = [];
  const session3 = new ScpiSession(link3, { clock, policy: HMC8042_POLICY, onEnded: (_i, f) => ended3.push(f) });
  await session3.close();
  assert.deepEqual(ended3, [false]);
  assert.equal(session3.status, 'closed');
  assert.equal(clock.live, 0);
});

test('a second command before the reply is read costs the first reply and queues -410 (the simulator)', async () => {
  const clock = new FakeClock(0);
  const meter = new SimHmc8012(clock);
  const link = new SimTransport(clock, meter, { latency: 5 });
  const got: string[] = [];
  link.attach({ data: (b) => got.push(String.fromCharCode(...b)), closed: () => {} });
  const enc = (s: string) => Uint8Array.from(s + '\n', (ch) => ch.charCodeAt(0));
  await link.send(enc('*IDN?'));
  await link.send(enc('ADCR?'));
  await clock.advance(50);
  assert.deepEqual(got, ['SLOW\n']);
  assert.deepEqual(meter.errors, ['-410,"Query INTERRUPTED"']);
});
