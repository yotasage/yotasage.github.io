import test from 'node:test';
import assert from 'node:assert/strict';

import { HMC8012_POLICY } from '../drivers/hmc8012';
import { HMC8042_POLICY } from '../drivers/hmc8042';
import { PENDING_MAX } from '../log/events';
import { bench, eventLines } from '../log/testrig';
import { parts, refusal } from '../scpi/policy';
import { debugReport } from './debug';
import { Diagnostics, meterNotes, supplyNotes } from './diagnostics';
import { PROTOCOL, type DiagKind, type FileView } from './protocol';
import { linkEnd } from './state';
import { BENCHES, connected, M1, M2, makeRig, S1, S2, type Rig } from './testrig';

// Step G1: the gaps closed before the real run, each driven through the protocol as the page drives it. Step X2
// (after R1): a pulled hub is lost and not frozen (F4), the diagnostic history and "Copy debug" (W1, W2, W4); its
// tests are here as one more test file takes the unit-test runner's command line past Windows' limit (notes-U4.md).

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

test('G1.1 as the browser harness\'s n1-n5: the file opened by Connect all, a supply paused between runs, compressed files; the second run\'s file has the kept lines and the head', async () => {
  // n5 failed once (2026-12-17) after BL524 and BL552; the worker was right and the harness read the wrong file (the
  // Files view lists the newest first since BL548). This pins the worker's side of that sequence.
  const r = await connected();
  await r.run(r.client.compress(true));
  assert.deepEqual(eventFiles(r).map((f) => f.state), ['writing'], 'Connect all opened the events file, its head empty');
  await r.run(r.client.disconnect(M2));
  await r.run(r.client.startLog());
  await r.clock.advance(1200);
  await r.run(r.client.connect(M2));
  await r.clock.advance(3000);
  await r.run(r.client.stopLog());
  await r.clock.advance(1500);
  const first = eventFiles(r);
  assert.deepEqual(first.map((f) => f.state), ['ready']);
  await r.run(r.client.panel(S1, true));
  await r.clock.advance(1200);
  await r.run(r.client.panel(S1, false));
  await r.clock.advance(1000);
  assert.equal(eventFiles(r).length, 1, 'no events file is opened by a pause between runs');
  await r.run(r.client.startLog());
  await r.clock.advance(1500);
  await r.run(r.client.stopLog());
  // Long enough for the compressor's snapshots to pack both closed events files.
  await r.clock.advance(70_000);
  const both = eventFiles(r);
  assert.deepEqual(both.map((f) => `${f.state} ${f.gz}`), ['ready true', 'ready true']);
  assert.notEqual(both[0].name, both[1].name);
  const text = await (await r.run(r.client.download(both[1].session, both[1].id))).blob.text();
  const lines = text.split('\n');
  assert.match(lines[2], /^# clock pair: /);
  assert.match(lines[3], /^# \d+ events? from before this file was opened/);
  const rows = eventLines(text);
  const at = rows.findIndex((f) => f[2] === 'start');
  const kept = rows.slice(0, at);
  assert.ok(kept.some((f) => f[1] === S1 && f[2] === 'panel-pause') && kept.some((f) => f[1] === S1 && f[2] === 'panel-resume'), kept.map((f) => f[2]).join(' '));
  assert.deepEqual(rows.slice(at + 1, at + 9).map((f) => `${f[1]} ${f[2]}`), [M1, M2, S1, S2].flatMap((k) => [`${k} present`, `${k} state`]));
  // The first file, opened by Connect all before anything answered, has no kept lines and no head (as n5 read it).
  const one = eventLines(await (await r.run(r.client.download(both[0].session, both[0].id))).blob.text());
  const k1 = one.findIndex((f) => f[2] === 'start');
  assert.deepEqual([k1, one.filter((f) => f[2] === 'present').length], [0, 0]);
  await r.end();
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

test('X2 the diagnostic ring, the drivers\' events in its words, and how a link ended (F4)', () => {
  const d = new Diagnostics(5);
  const kinds: DiagKind[] = ['connect', 'state', 'missed', 'settings', 'missed', 'fault', 'hold', 'holdEnd'];
  kinds.forEach((kind, n) => d.add('A', 1000 + n, { t: n, kind, message: kind }));
  d.add('B', 2000, { t: 0, kind: 'connect', message: 'B' });
  const a = d.instrument('A');
  assert.deepEqual(a.entries.map((e) => e.kind), ['settings', 'missed', 'fault', 'hold', 'holdEnd'], 'the newest five, oldest first');
  assert.deepEqual([a.total, a.dropped, a.warnings, a.unseen, a.since, a.last, a.counts.missed, a.counts.connect], [8, 3, 3, 3, 1000, 8, 2, 1]);
  assert.deepEqual(a.entries.map((e) => e.seq), [4, 5, 6, 7, 8]);
  assert.deepEqual(d.reply({ since: 6 }, 0).instruments.map((i) => [i.key, i.entries.map((e) => e.seq)]), [['A', [7, 8]], ['B', [9]]]);
  assert.deepEqual(d.reply({ key: 'A', limit: 2 }, 0).instruments[0].entries.map((e) => e.seq), [7, 8]);
  assert.throws(() => d.reply({ key: 'C' }, 0), /has not connected/);
  d.ack('A', 5);
  assert.deepEqual([d.summary('A').acked, d.summary('A').unseen], [5, 1], 'the fault after 5 is still new');
  d.ack('A', 3);
  assert.equal(d.summary('A').acked, 5, 'a mark never moves back');
  d.ack(undefined, 99);
  assert.deepEqual([d.summary('A').acked, d.summary('A').unseen, d.summary('B').acked], [8, 0, 9]);
  d.add('A', 3000, { t: 9, kind: 'errorQueue', message: 'e', raw: '-410,"Query INTERRUPTED"' });
  assert.deepEqual([d.summary('A').unseen, d.summary('A').total, d.summary('A').warnings], [1, 9, 4]);

  // The drivers' events, as entries.
  assert.deepEqual(meterNotes({ kind: 'fault', t: 1, code: 'timeout', message: 'The instrument did not answer "FETC?" within 300 ms.', fatal: false, command: 'FETC?' }).map((n) => [n.kind, n.command, n.raw]), [['missed', 'FETC?', 'The instrument did not answer "FETC?" within 300 ms.']]);
  assert.equal(meterNotes({ kind: 'fault', t: 1, code: 'timeout', message: 'x', fatal: true })[0].kind, 'fault');
  assert.deepEqual(meterNotes({ kind: 'gap', t: 1, open: true, reason: 'hold' }).map((n) => n.kind), ['hold']);
  assert.deepEqual(meterNotes({ kind: 'gap', t: 1, open: false, reason: 'panel' }).map((n) => n.kind), ['panelEnd']);
  assert.deepEqual(meterNotes({ kind: 'gap', t: 1, open: true, reason: 'fault' }), [], 'a fault\'s gap: the fault says it');
  assert.deepEqual(meterNotes({ kind: 'errors', t: 1, errors: ['-410,"Query INTERRUPTED"', '-113,"Undefined header"'] }).map((n) => [n.kind, n.raw]), [['errorQueue', '-410,"Query INTERRUPTED"'], ['errorQueue', '-113,"Undefined header"']]);
  // D61: a timeout soon after the meter's own logging started is a missed answer like any other, the fact noted.
  assert.deepEqual(meterNotes({ kind: 'fault', t: 1, code: 'timeout', message: 'm', fatal: false, command: 'FETC?', note: 'came 1.2 s after the meter\'s own logging started' }).map((n) => [n.kind, n.message]), [['missed', 'No answer in time. It came 1.2 s after the meter\'s own logging started.']]);
  assert.deepEqual(supplyNotes({ kind: 'trip', t: 1, channel: 2, what: 'OVP', on: true }).map((n) => [n.kind, n.message]), [['trip', 'CH2 OVP tripped.']]);
  assert.deepEqual(supplyNotes({ kind: 'trip', t: 2, channel: 2, what: 'OVP', on: false }).map((n) => [n.kind, n.message]), [['settings', 'CH2 OVP cleared.']], 'a trip that clears is no new warning (review 3, 11a)');
  assert.deepEqual(supplyNotes({ kind: 'live', t: 1, anyLive: true }), []);

  // How a link ended (F4): only a port that is still there is frozen.
  const end = (leaving: boolean, faulted: boolean, lost: boolean, frozen: boolean, gone: boolean): string => {
    const e = linkEnd(leaving, faulted, lost, frozen, gone);
    return `${e.status}/${e.reason}/${e.kind}`;
  };
  assert.equal(end(false, false, true, true, true), 'lost/unplugged/lost', 'a pulled hub: lost, its close hung');
  assert.equal(end(false, false, true, true, false), 'frozen/stuck/frozen', 'a stuck port that is still there');
  assert.equal(end(true, false, false, true, false), 'frozen/stuck/frozen', 'stuck while the visitor closed it');
  assert.equal(end(true, false, false, false, false), 'disconnected/null/disconnect');
  assert.equal(end(false, true, false, false, false), 'notAnswering/noAnswer/notAnswering');
  assert.equal(end(false, true, false, false, true), 'lost/unplugged/lost', 'not answering because it was pulled');
  assert.equal(end(false, false, true, false, false), 'lost/linkLost/lost');
});

test('X2 F4: a pulled hub (all four ports gone at once, their closes hanging) is lost and waiting, never frozen, and comes back by itself', async () => {
  const r = await connected();
  await r.run(r.client.startLog());
  await r.clock.advance(3000);
  // First supply 2 stops answering (R1's "Not answering" on a supply), then the hub goes: the meters' writes and
  // closes hang (R1's meters, which the tool took for frozen), supply 1's read fails with the browser's text.
  r.sim.ports[3].transport!.mute();
  const t0 = r.clock.now();
  while (r.inst(S2).status !== 'notAnswering' && r.clock.now() - t0 < 5000) await r.clock.advance(50);
  assert.deepEqual([r.inst(S2).status, r.inst(S2).reason, r.inst(S2).message], ['notAnswering', 'noAnswer', '']);
  assert.match(r.inst(S2).raw, /did not answer/);
  for (const p of r.sim.ports.slice(0, 2)) p.transport!.hang();
  r.sim.ports[2].transport!.pull();
  for (const p of r.sim.ports) p.present = false;
  r.sim.changed();
  await r.clock.advance(4000);
  for (const k of [M1, M2, S1, S2]) {
    const v = r.inst(k);
    assert.deepEqual([k, v.status, v.reason, v.message], [k, 'lost', 'unplugged', ''], 'lost and waiting, in the status word alone');
  }
  assert.match(r.inst(M1).raw, /did not take "FETC\?"/, 'the raw text is kept, not shown as the status');
  assert.equal(r.inst(S1).raw, 'An unknown system error has occurred.', 'the browser\'s text too');
  assert.ok(r.state().ports.every((p) => p.status !== 'frozen'), r.state().ports.map((p) => p.status).join());
  const gone = r.events().filter((f) => f[2] === 'disconnect' && /port=gone/.test(f[3]));
  assert.deepEqual(gone.map((f) => f[1]).sort(), [M1, M2].sort(), 'known gone when their hung closes were given up');
  assert.ok(gone.every((f) => /frozen=no/.test(f[3])));
  assert.ok(!r.events().some((f) => /status=frozen/.test(f[3])));
  // Plugged in again: all four come back without a click, in the same files.
  for (const p of r.sim.ports) p.present = true;
  r.sim.changed();
  await r.clock.advance(3000);
  for (const k of [M1, M2, S1, S2]) assert.deepEqual([k, r.inst(k).status, r.inst(k).reason, r.inst(k).raw], [k, 'connected', null, '']);
  assert.equal(r.files('data').length, 4, 'the same four files go on');
  const d = await r.run(r.client.diagnostics());
  const by = new Map(d.instruments.map((i) => [i.key, i]));
  const c = (k: string): number[] => ['connect', 'lost', 'notAnswering', 'portGone', 'back', 'frozen'].map((x) => by.get(k)!.counts[x as DiagKind]);
  assert.deepEqual([c(M1), c(M2), c(S1), c(S2)], [[1, 1, 0, 0, 1, 0], [1, 1, 0, 0, 1, 0], [1, 1, 0, 1, 1, 0], [1, 0, 1, 1, 1, 0]], 'lost (then its port gone when that was known later), never frozen');
  const lost = by.get(M1)!.entries.find((e) => e.kind === 'lost')!;
  assert.equal(lost.warning, true);
  assert.match(lost.message, /USB port went away/);
  assert.equal(by.get(S1)!.entries.find((e) => e.kind === 'lost')!.raw, 'An unknown system error has occurred.');
  const fault = by.get(S2)!.entries.find((e) => e.kind === 'fault')!;
  assert.match(fault.command ?? '', /MEAS|INST/, 'the question that was asked');
  await r.end();
});

test('X2 W1 W4: the history is kept from connect whether or not anything is logged, its counts never reset, and warnings can be acknowledged', async () => {
  const r = await connected();
  const missOne = async (): Promise<void> => {
    // One FETC? goes unanswered; the meter answers again before the session asks for its error queue.
    const tr = r.sim.ports[0].transport!;
    tr.mute();
    await r.clock.advance(340);
    tr.mute(false);
    await r.clock.advance(1500);
  };
  await missOne();
  await r.run(r.client.panel(M2, true));
  await r.clock.advance(500);
  await r.run(r.client.panel(M2, false));
  await r.clock.advance(1500);
  let d = await r.run(r.client.diagnostics());
  assert.deepEqual(d.instruments.map((i) => i.key), [M1, M2, S1, S2].sort());
  const m1 = d.instruments.find((i) => i.key === M1)!;
  const missed = m1.entries.filter((e) => e.kind === 'missed');
  assert.equal(missed.length, 1, m1.entries.map((e) => e.kind).join());
  assert.deepEqual([missed[0].command, missed[0].warning], ['FETC?', true]);
  assert.match(missed[0].raw, /FETC\?/);
  assert.ok(m1.entries[0].kind === 'connect' && m1.entries[1].kind === 'state', m1.entries.map((e) => e.kind).join());
  assert.ok(m1.entries.every((e, n) => n === 0 || e.seq > m1.entries[n - 1].seq));
  assert.ok(Math.abs(m1.entries[0].t - r.state().t) < 10_000, 'Unix ms');
  const m2 = d.instruments.find((i) => i.key === M2)!;
  assert.deepEqual(m2.entries.filter((e) => e.kind.startsWith('panel')).map((e) => e.kind), ['panel', 'panelEnd']);
  assert.equal(m2.warnings, 0);
  assert.deepEqual([r.inst(M1).diag.unseen, r.inst(M2).diag.unseen], [1, 0]);
  // Start all, stop, Start all: the counts go on.
  await r.run(r.client.startLog());
  await r.clock.advance(1000);
  await r.run(r.client.stopLog());
  await r.run(r.client.startLog());
  await r.clock.advance(1000);
  d = await r.run(r.client.diagnostics({ key: M1 }));
  assert.deepEqual([d.instruments.length, d.instruments[0].counts.missed, d.instruments[0].counts.connect], [1, 1, 1]);
  // Acknowledged: the mark goes; a new warning brings it back, and `since` gives only the new entries.
  const upTo = d.instruments[0].last;
  await r.run(r.client.ackDiagnostics(upTo, M1));
  await r.clock.advance(150);
  assert.deepEqual([r.inst(M1).diag.unseen, r.inst(M1).diag.acked], [0, upTo]);
  await missOne();
  assert.equal(r.inst(M1).diag.unseen, 1);
  const fresh = (await r.run(r.client.diagnostics({ key: M1, since: upTo }))).instruments[0].entries;
  assert.ok(fresh.length >= 1 && fresh.every((e) => e.seq > upTo) && fresh.some((e) => e.kind === 'missed'), fresh.map((e) => e.kind).join());
  assert.equal((await r.run(r.client.diagnostics({ key: M1 }))).instruments[0].counts.missed, 2);
  await assert.rejects(r.run(r.client.diagnostics({ key: 'HMC8012:NOPE' })), /has not connected/);
  await r.end();
});

test('X2 W2: the debug report holds every instrument\'s identity, link, state, last values, counters and history, and is plain JSON', async () => {
  const r = await connected();
  await r.run(r.client.startLog());
  await r.clock.advance(3000);
  const rep = await r.run(r.client.debug(1));
  assert.deepEqual([rep.kind, rep.format, rep.protocol], ['bench-debug', 1, PROTOCOL]);
  assert.deepEqual(JSON.parse(JSON.stringify(rep)), rep, 'plain data');
  assert.equal(rep.iso, new Date(rep.t).toISOString());
  assert.ok(Math.abs(rep.clock.wall - rep.clock.stamp - rep.clock.offsetMs) <= 1, 'the clock pair');
  assert.deepEqual([rep.session.logging, rep.session.boot, rep.session.files.filter((f) => f.kind === 'data').length], [true, 'ready', 4]);
  assert.equal(rep.instruments.length, 4);
  const m = rep.instruments.find((i) => i.key === M1)!;
  assert.deepEqual([m.serial, m.status, m.reason, m.port], [M1.split(':')[1], 'connected', null, r.sim.ports[0].label]);
  assert.ok(m.reading !== null && m.reading.t > 0 && typeof m.reading.value === 'number' && m.reading.text !== '');
  assert.ok(m.counters.readings > 5 && m.counters.polls > 20 && m.latency.maxMs > 0);
  assert.ok(m.driverStats !== null && m.driverStats.pollHz > 0, 'polling rate');
  assert.ok(m.link !== null && m.link.status === 'ok' && m.link.sent > 20);
  assert.ok(m.logging.on && m.logging.file !== null && m.logging.rows > 5);
  assert.ok(m.state !== null && 'func' in m.state);
  assert.deepEqual(m.diagnostics.entries.map((e) => e.kind), ['state'], 'the newest one asked for');
  assert.ok(m.diagnostics.total >= 2 && m.diagnostics.counts.connect === 1);
  const s = rep.instruments.find((i) => i.key === S1)!;
  assert.ok(s.reading !== null && Array.isArray(s.reading.channels) && s.state !== null && 'master' in s.state);
  // Nothing of the files' contents: no header, no data row.
  const json = JSON.stringify(rep);
  assert.ok(!json.includes('Timestamp') && !json.includes('\n'), 'no file text');
  // A pure function of the state: the same input gives the same report.
  const input = { snapshot: r.core.snapshot(), pair: { wall: 5, stamp: 2 }, offsetMs: 3, protocol: PROTOCOL, extras: new Map(), diag: new Diagnostics(), entries: 1 };
  assert.deepEqual(debugReport(input), debugReport(input));
  assert.deepEqual(debugReport(input).instruments.map((i) => [i.driverStats, i.link, i.diagnostics.total]), [[null, null, 0], [null, null, 0], [null, null, 0], [null, null, 0]]);
  // It answers before the storage is open too.
  const fresh = makeRig();
  const early = await fresh.run(fresh.client.debug());
  assert.deepEqual([early.session.boot, early.instruments.length], ['starting', 0]);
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
