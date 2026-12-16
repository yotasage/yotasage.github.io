// K1 (D34, D67): "Stop the stream". A meter left streaming gets nothing until the visitor asks; then exactly
// `DATA:STREAM 0`, the line drained, the meter identified as any other and logged. A meter that goes on streaming
// is left as it was after that one line.

import test from 'node:test';
import assert from 'node:assert/strict';

import { HMC8012_POLICY } from '../drivers/hmc8012';
import { HMC8042_POLICY } from '../drivers/hmc8042';
import { refusal } from '../scpi/policy';
import type { FileView } from './protocol';
import { BENCHES, connected, makeRig, M1, M2, SERIALS, values } from './testrig';

/** The lines a meter receives from `*IDN?` up to its first poll: what any connect sends it. */
const connectLines = (log: string[]): string[] => log.slice(log.indexOf('*IDN?'), log.indexOf('FETC?'));

test('K1 a streaming meter gets nothing until "Stop the stream"; then exactly DATA:STREAM 0, drained, identified and logged', async () => {
  const r = makeRig();
  const meter = r.sim.meters[1];
  meter.startStream();
  await r.run(r.client.start());
  await r.run(r.client.connect());
  await r.clock.advance(1500);
  const port = r.state().ports[1];
  assert.equal(port.status, 'streaming');
  await r.clock.advance(30_000);
  assert.equal(meter.log.length, 0, 'nothing is sent unasked');
  // Refused: a port that does not stream, and one that does not exist; nothing is sent to either.
  const bound = r.state().ports[0];
  const before = r.sim.meters[0].log.length;
  await assert.rejects(r.run(r.client.streamStop(bound.id)), /is not streaming: nothing was sent/);
  await assert.rejects(r.run(r.client.streamStop('nope')), /No port nope/);
  assert.ok(!r.sim.meters[0].log.slice(before).some((l) => l.startsWith('DATA')));
  assert.equal(meter.log.length, 0);

  await r.run(r.client.streamStop(port.id));
  assert.equal(meter.streaming, false);
  assert.equal(meter.log[0], 'DATA:STREAM 0', 'the first and only line before *IDN?');
  assert.equal(meter.log[1], '*IDN?');
  await r.clock.advance(1500);
  assert.deepEqual(connectLines(meter.log), connectLines(r.sim.meters[0].log), 'then what any connect sends');
  assert.equal(meter.log.filter((l) => l.startsWith('DATA:STREAM')).length, 1);
  assert.equal(r.state().ports[1].status, 'bound');
  assert.equal(r.inst(M2).status, 'connected');
  const ev = r.events();
  const stop = ev.filter((f) => f[2] === 'stream-stop');
  assert.equal(stop.length, 1);
  assert.equal(stop[0][1], 'session');
  assert.match(stop[0][3], new RegExp(`^port=${port.label.replace(/[()]/g, '\\$&')}; sent=DATA:STREAM 0; drained=[1-9]\\d*; quiet=yes$`));
  const at = ev.indexOf(stop[0]);
  assert.ok(ev.slice(at).some((f) => f[1] === M2 && f[2] === 'connect'), 'its connect line follows');
  // And it is logged as any other meter: one row per conversion.
  await r.run(r.client.startLog([M2]));
  await r.clock.advance(10_000);
  await r.run(r.client.stopLog([M2]));
  await r.clock.advance(1500);
  const rows = values(r.text(r.files('data').find((f) => f.serial === SERIALS[1]) as FileView));
  assert.ok(rows.length >= 45, `${rows.length} rows`);
  const k = meter.convText.indexOf(rows[0]);
  assert.deepEqual(rows, meter.convText.slice(k, k + rows.length));
  await r.end();
});

test('K1 a meter that goes on streaming after DATA:STREAM 0 gets that one line and is left streaming', async () => {
  const r = makeRig();
  const meter = r.sim.meters[1];
  const own = meter.command.bind(meter);
  // As a meter that ignored the line would: it takes it and streams on.
  meter.command = (line: string, t: number) => {
    if (line !== 'DATA:STREAM 0') return own(line, t);
    meter.log.push(line);
    return null;
  };
  meter.startStream();
  await r.run(r.client.start());
  await r.run(r.client.connect());
  await r.clock.advance(1500);
  const port = r.state().ports[1];
  await assert.rejects(r.run(r.client.streamStop(port.id)), /still streams after "DATA:STREAM 0": switch the meter off and on/);
  assert.deepEqual(meter.log, ['DATA:STREAM 0'], 'nothing else: not even *IDN?');
  assert.equal(r.state().ports[1].status, 'streaming');
  const stop = r.events().filter((f) => f[2] === 'stream-stop');
  assert.match(stop[0][3], /sent=DATA:STREAM 0; drained=\d+; quiet=no$/);
  // It is not tried again by itself.
  await r.clock.advance(20_000);
  assert.deepEqual(meter.log, ['DATA:STREAM 0']);
  meter.stopStream();
  await r.end();
});

test('K1 a stream stopped at the meter itself before the click: the line is still the only one before *IDN?', async () => {
  const r = await connected();
  assert.equal(r.inst(M1).status, 'connected');
  const m = r.sim.meters[1];
  m.startStream();
  // Its link is lost and found again streaming (a dead tab elsewhere started it).
  r.sim.ports[1].transport?.drop('The device has been lost.');
  await r.clock.advance(3000);
  await r.run(r.client.connect());
  await r.clock.advance(1500);
  const port = r.state().ports.find((p) => p.status === 'streaming');
  assert.ok(port, JSON.stringify(r.state().ports.map((p) => p.status)));
  const mark = m.log.length;
  m.stopStream();
  await r.run(r.client.streamStop(port.id));
  assert.deepEqual(m.log.slice(mark, mark + 2), ['DATA:STREAM 0', '*IDN?']);
  await r.clock.advance(1500);
  assert.equal(r.inst(M2).status, 'connected');
  await r.end();
});

test('X9 (review 4 finding 3) a port that only looks streaming but is not an HMC8012 by its USB id gets nothing', async () => {
  const r = makeRig();
  const s = r.sim.supplies[0];
  const own = s.command.bind(s);
  // A late numeric reply (a dead tab's MEAS:VOLT?) where the *IDN? reply should be: the port looks "streaming".
  s.command = (line: string, t: number) => {
    if (line !== '*IDN?') return own(line, t);
    s.log.push(line);
    return '5.000';
  };
  await r.run(r.client.start());
  await r.run(r.client.connect());
  await r.clock.advance(1500);
  const port = r.state().ports.find((p) => p.status === 'streaming');
  assert.ok(port !== undefined, JSON.stringify(r.state().ports.map((p) => [p.label, p.status])));
  assert.equal(port.usb, '0aad:0135');
  const mark = s.log.length;
  await assert.rejects(r.run(r.client.streamStop(port.id)), /is not known to be an HMC8012 meter, so nothing was sent: switch the instrument off and on/);
  await r.clock.advance(3000);
  assert.deepEqual(s.log.slice(mark), [], 'not a line');
  assert.ok(!s.log.some((l) => l.startsWith('DATA')));
  assert.ok(!r.events().some((f) => f[2] === 'stream-stop'), 'no stream-stop line: nothing was sent');
  await r.end();
});

test('K1 nothing but the allow-lists and the one action line reached a simulated instrument in this file', () => {
  let stops = 0;
  for (const b of BENCHES) {
    for (const m of b.meters) for (const l of m.log) if (l === 'DATA:STREAM 0') stops++;
    else assert.equal(refusal(l, HMC8012_POLICY), null, l);
    for (const s of b.supplies) for (const l of s.log) assert.equal(refusal(l, HMC8042_POLICY), null, l);
  }
  assert.equal(stops, 3, 'one DATA:STREAM 0 per click');
});
