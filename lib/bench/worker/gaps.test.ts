import test from 'node:test';
import assert from 'node:assert/strict';

import { HMC8012_POLICY } from '../drivers/hmc8012';
import { HMC8042_POLICY } from '../drivers/hmc8042';
import { PENDING_MAX } from '../log/events';
import { bench, eventLines } from '../log/testrig';
import { parts, refusal } from '../scpi/policy';
import type { FileView } from './protocol';
import { BENCHES, connected, M1, M2, makeRig, S1, S2, type Rig } from './testrig';

// Step G1: the gaps closed before the real run, each driven through the protocol as the page drives it.

const eventFiles = (r: Rig): FileView[] => r.files('events');
const near = (a: number | undefined, b: number, tol: number): boolean => a !== undefined && Math.abs(a - b) <= tol;

test('G1.1 no event is lost between two runs, and every events file starts with who is connected and their state', async () => {
  const r = await connected();
  await r.run(r.client.startLog());
  await r.clock.advance(3000);
  await r.run(r.client.stopLog());
  await r.clock.advance(1500);
  assert.deepEqual(eventFiles(r).map((f) => f.state), ['ready'], 'the first events file is closed with the last log');
  const first = eventLines(r.text(eventFiles(r)[0]));
  const firstEnd = Date.parse((first.at(-1) as string[])[0]);
  assert.equal((first.at(-1) as string[])[2], 'stop');

  // Between the runs: a front-panel pause, a lost meter that comes back, a supply's master switched at its panel.
  await r.run(r.client.panel(M1, true));
  r.sim.ports[1].transport?.drop();
  await r.clock.advance(3000);
  assert.equal(r.inst(M2).status, 'connected');
  r.sim.supplies[0].setMaster(false);
  await r.clock.advance(60_000);
  assert.deepEqual(eventFiles(r).map((f) => f.state), ['ready'], 'no events file is opened by what the instruments do');

  await r.run(r.client.startLog());
  await r.clock.advance(2000);
  assert.deepEqual(eventFiles(r).map((f) => f.state), ['ready', 'writing']);
  assert.notEqual(eventFiles(r)[0].name, eventFiles(r)[1].name);
  const text = r.text(eventFiles(r)[1]);
  const lines = text.split('\n');
  assert.equal(lines[0], '# Instrument control events, format 1');
  assert.match(lines[2], /^# clock pair: unix_ms=\d+ stamp_ms=[\d.]+ local=/);
  const rows = eventLines(text);
  const at = rows.findIndex((f) => f[2] === 'start');
  assert.match(lines[3], new RegExp(`^# ${at} events from before this file was opened`));
  assert.ok(at >= 5, `${at} kept events`);
  const kept = rows.slice(0, at);
  const startT = Date.parse(rows[at][0]);
  for (const f of kept) assert.ok(Date.parse(f[0]) >= firstEnd && Date.parse(f[0]) < startT - 30_000, `a kept event has its own time: ${f.join(' ')}`);
  const has = (list: string[][], source: string, kind: string): boolean => list.some((f) => f[1] === source && f[2] === kind);
  assert.ok(has(kept, M1, 'panel-pause'), 'the front-panel pause');
  assert.ok(has(kept, M2, 'disconnect') && has(kept, M2, 'connect') && has(kept, M2, 'state'), 'the lost meter and its return');
  assert.ok(has(kept, S1, 'master'), 'a state changed at the instrument');
  // Then the head: every instrument, and the full state of each.
  const head = rows.slice(at + 1, at + 9);
  assert.deepEqual(head.map((f) => `${f[1]} ${f[2]}`), [M1, M2, S1, S2].flatMap((k) => [`${k} present`, `${k} state`]));
  assert.match(head[0][3], /^status=paused; logging=yes; serial=029645241; model=HMC8012; firmware=\S+; port=.+; idn=.+HMC8012/);
  assert.match(head[1][3], /^func=VOLT; .*rate=SLOW/);
  assert.match(head[2][3], /^status=connected; logging=yes; /);
  assert.match(head[5][3], /^selected=\d; master=off; /);
  for (const f of head) assert.equal(Date.parse(f[0]), startT);
  let last = 0;
  for (const f of rows) {
    assert.ok(Date.parse(f[0]) >= last, 'in time order');
    last = Date.parse(f[0]);
  }

  // After the last stop, what happens until the page is left is written on leaving, into a file of its own.
  await r.run(r.client.stopLog());
  await r.clock.advance(1500);
  r.sim.ports[2].transport?.drop();
  await r.clock.advance(3000);
  assert.equal(eventFiles(r).length, 2);
  await r.end();
  const again = makeRig({ root: r.root, start: 90_000_000 });
  await again.run(again.client.start());
  const found = again.files('events');
  assert.equal(found.length, 3);
  assert.equal(new Set(found.map((f) => f.name)).size, 3);
  const third = eventLines(again.text(found[2]));
  const k = third.findIndex((f) => f[2] === 'start');
  assert.ok(has(third.slice(0, k), S1, 'disconnect') && has(third.slice(0, k), S1, 'connect') && has(third.slice(0, k), M1, 'disconnect'), 'the events after the last stop');
  assert.equal((third.at(-1) as string[])[2], 'stop');
  await again.end();
});

test('G1.1 events files started in the same second have different names; kept events are bounded and the loss is said', async () => {
  const b = await bench('2026-12-15T09:30:00.000+01:00');
  const ev = b.events;
  const name1 = ev.file?.name;
  ev.stop();
  ev.start();
  const name2 = ev.file?.name;
  ev.stop();
  ev.start();
  const name3 = ev.file?.name;
  assert.deepEqual([name2, name3], [name1?.replace('.txt', '-2.txt'), name1?.replace('.txt', '-3.txt')]);
  ev.stop();
  for (let n = 0; n < PENDING_MAX + 5; n++) ev.line(b.clock.now(), 'session', 'note', `n=${n}`);
  assert.equal(ev.pending, PENDING_MAX);
  await b.clock.advance(1000);
  ev.start();
  const file = ev.file;
  assert.ok(file !== null);
  await b.clock.advance(2000);
  await b.idle();
  const rows = eventLines(b.text(file));
  assert.equal(rows.length, PENDING_MAX + 2);
  assert.equal(rows.length, file.records);
  assert.match(rows[0][3], /^5 earlier events were not kept/);
  assert.deepEqual([rows[1][3], rows[PENDING_MAX][3], rows[PENDING_MAX + 1][2]], ['n=5', `n=${PENDING_MAX + 4}`, 'start']);
  assert.equal(ev.pending, 0);
  await b.end();
});

test('G1.2 G1.3 rows a second and readings a second are two numbers; the run has a start time; "can be logged"; one instrument connected again', async () => {
  const r = await connected();
  const live = (key: string) => r.client.view.live.get(key);
  await r.clock.advance(3000);
  assert.ok(near(live(M1)?.perSecond, 5, 0.6) && live(M1)?.rowsPerSecond === 0, `idle: readings ${live(M1)?.perSecond}, rows ${live(M1)?.rowsPerSecond}`);
  assert.deepEqual([r.state().logSince, r.state().runAll], [null, false]);
  assert.deepEqual([M1, M2, S1, S2].map((k) => r.inst(k).loggable), [true, true, true, true]);

  await r.run(r.client.startLog([M1]));
  const since = r.state().logSince;
  assert.ok(since !== null && Math.abs(since - r.state().t) < 150, 'the run starts now');
  assert.equal(r.state().runAll, false, 'one instrument started by hand is no "Start all"');
  await r.clock.advance(5000);
  assert.ok(near(live(M1)?.rowsPerSecond, 5, 0.6) && near(live(M1)?.perSecond, 5, 0.6), `logging: rows ${live(M1)?.rowsPerSecond}`);
  assert.ok(live(M2)?.rowsPerSecond === 0 && near(live(M2)?.perSecond, 5, 0.6), 'the meter that is not logged writes no rows');
  await r.run(r.client.startLog([M2]));
  await r.clock.advance(1000);
  await r.run(r.client.stopLog([M1]));
  assert.equal(r.state().logSince, since, 'the start time is that of the run, not of the oldest open file');
  await r.run(r.client.stopLog([M2]));
  assert.equal(r.state().logSince, null);
  await r.clock.advance(3000);
  assert.ok(live(M1)?.rowsPerSecond === 0 && near(live(M1)?.perSecond, 5, 0.6));

  // Two instruments disconnected by hand; one is connected again from its panel, the other stays closed.
  await r.run(r.client.disconnect(M1));
  await r.run(r.client.disconnect(M2));
  await r.clock.advance(500);
  assert.deepEqual([M1, M2, S1].map((k) => `${r.inst(k).status} ${r.inst(k).loggable}`), ['disconnected false', 'disconnected false', 'connected true']);
  await assert.rejects(r.run(r.client.startLog([M1])), /not connected/);
  const opens = r.sim.ports[1].opens;
  await r.run(r.client.connect(M1));
  await r.clock.advance(1500);
  assert.deepEqual([r.inst(M1).status, r.inst(M1).loggable, r.inst(M2).status], ['connected', true, 'disconnected']);
  await r.clock.advance(20_000);
  assert.deepEqual([r.inst(M2).status, r.sim.ports[1].opens], ['disconnected', opens], 'the other one is not opened');
  // One that is not there says so.
  r.sim.ports[1].present = false;
  r.sim.changed();
  await assert.rejects(r.run(r.client.connect(M2)), /did not answer on a free port/);
  r.sim.ports[1].present = true;
  r.sim.changed();
  await r.run(r.client.connect(M2));
  await r.clock.advance(1500);
  assert.equal(r.inst(M2).status, 'connected');
  await r.run(r.client.connect(M2));
  await r.end();
});

test('G1.4 an instrument that connects during a "Start all" run logs by itself; one stopped by hand stays stopped', async () => {
  const r = await connected();
  await r.run(r.client.disconnect(M2));
  await r.clock.advance(500);
  await r.run(r.client.startLog());
  assert.deepEqual([r.state().runAll, r.inst(M1).logging, r.inst(M2).logging], [true, true, false]);
  await r.clock.advance(2000);
  await r.run(r.client.connect(M2));
  await r.clock.advance(2000);
  assert.deepEqual([r.inst(M2).status, r.inst(M2).logging, r.inst(M2).file !== null], ['connected', true, true], 'it joined the run');
  const auto = (): string[] => r.events().filter((f) => f[2] === 'auto-start').map((f) => f[1]);
  assert.deepEqual(auto(), [M2]);

  // Stopped by hand: it stays stopped when it is lost and comes back. One that was logging goes on, without the event.
  await r.run(r.client.stopLog([M1]));
  r.sim.ports[0].transport?.drop();
  r.sim.ports[2].transport?.drop();
  await r.clock.advance(3000);
  assert.equal(r.inst(S1).losses, 1, 'the late fault of the lost link does not close the new one');
  assert.deepEqual([M1, S1].map((k) => `${r.inst(k).status} ${r.inst(k).logging}`), ['connected false', 'connected true']);
  assert.deepEqual(auto(), [M2]);
  // Disconnected and connected again by hand, it is still the visitor's stop that holds.
  await r.run(r.client.disconnect(M1));
  await r.run(r.client.connect(M1));
  await r.clock.advance(1500);
  assert.deepEqual([r.inst(M1).status, r.inst(M1).logging], ['connected', false]);
  // No forced mode: its own Start still works, and its own Stop after it.
  await r.run(r.client.startLog([M1]));
  assert.equal(r.inst(M1).logging, true);

  // "Stop all" ends the run: what connects after it does not log.
  await r.run(r.client.stopLog());
  assert.deepEqual([r.state().runAll, r.state().logging, r.state().logSince], [false, false, null]);
  await r.run(r.client.disconnect(M2));
  await r.run(r.client.connect(M2));
  await r.clock.advance(1500);
  assert.deepEqual([r.inst(M2).status, r.inst(M2).logging], ['connected', false]);

  // Instruments added while a run goes join it too.
  await r.run(r.client.startLog());
  await r.run(r.client.simulate(true));
  await r.clock.advance(2500);
  assert.deepEqual([r.inst('HMC8012:SIM0001').logging, r.inst('HMC8042:SIM0003').logging], [true, true]);
  const second = eventLines(r.text(r.files('events')[1]));
  assert.deepEqual(second.filter((f) => f[2] === 'auto-start').map((f) => f[1]).sort(), ['HMC8012:SIM0001', 'HMC8012:SIM0002', 'HMC8042:SIM0003', 'HMC8042:SIM0004']);
  await r.end();
});

test('G1 nothing outside the allow-lists reached any simulated instrument in this file', () => {
  let lines = 0;
  assert.ok(BENCHES.length >= 4);
  for (const b of BENCHES) {
    for (const m of b.meters) for (const l of m.log) assert.equal(refusal(l, HMC8012_POLICY), null, l), lines++;
    for (const s of b.supplies) for (const l of s.log) assert.equal(refusal(l, HMC8042_POLICY), null, l), lines++;
    for (const l of b.commands()) for (const part of parts(l)) assert.ok(!/^(\*RST|\*CLS|DATA:STREAM|DATA:DEL|HCOP|OUTP\S* |VOLT |CURR |APPL)/i.test(part), l);
  }
  assert.ok(lines > 1000, `${lines} command lines checked`);
});
