// M4 (D74, D75, D78): the clocks through the worker, on the simulated bench whose four clocks have the owner's
// measured offsets and drifts. Each clock is measured once after its connect and on request (a `clock` line, the
// view, a `clocks` wait counted in instruments), a logging meter loses no row while it is measured, a set brings the
// ticked clocks within ±10 ms with exactly D75's lines, a meter whose own log runs (asked again right before) and an
// unticked supply get nothing written, and no set line leaves the worker by any other path.

import test from 'node:test';
import assert from 'node:assert/strict';

import { HMC8012_POLICY } from '../drivers/hmc8012';
import { HMC8042_POLICY } from '../drivers/hmc8042';
import { ZONE } from '../log/testrig';
import { parts } from '../scpi/policy';
import { SIM_CLOCKS, type SimBench } from '../sim/bench';
import type { ClockResult, FileView } from './protocol';
import { BENCHES, M1, M2, makeRig, S1, S2, SERIALS, values, type Rig } from './testrig';

const START = 1_000_000.25;
const ISO = '2026-12-15T09:30:00.000+01:00';
/** The rig's own clock pair (testrig.ts): the PC's Unix ms of a stamp. */
const WALL = (t: number): number => t - START + Date.parse(ISO) + 0.37;
const KEYS = [M1, M2, S1, S2];
/** What the sets reported, for the last test: their date lines, their last time lines and their tries. */
const SENT: { date: string; time: string; tries: number }[] = [];

function rig(): Rig {
  return makeRig({ start: START, iso: ISO, sim: { wall: WALL, zone: ZONE } });
}

async function connected(): Promise<Rig> {
  const r = rig();
  await r.run(r.client.start());
  await r.run(r.client.connect());
  await r.clock.advance(4000);
  return r;
}

const devices = (sim: SimBench) => [sim.meters[0], sim.meters[1], sim.supplies[0], sim.supplies[1]];
const SET_LINE = /^SYST:(DATE|TIME) /;
const WRITES = /^(SYST:(DATE|TIME) .*|SYST:LOC|\*OPC\?)$/;

function record(results: ClockResult[]): void {
  for (const x of results) if (x.date !== '') SENT.push({ date: x.date, time: x.time, tries: x.tries });
}

test('M4 each clock is measured once after its connect: the view, a clock line, one clocks wait counted in instruments', async () => {
  const r = rig();
  await r.run(r.client.start());
  let most = 0;
  const seen: string[] = [];
  const stop = r.client.subscribe((v) => {
    for (const b of v.state?.busy ?? []) {
      if (b.what !== 'clocks') continue;
      most = Math.max(most, b.total);
      seen.push(`${b.key}:${b.done}/${b.total}`);
    }
  });
  await r.run(r.client.connect());
  await r.clock.advance(4000);
  stop();
  assert.ok(most >= 1 && seen.every((s) => s.startsWith('null:')), seen.join(' '));
  assert.deepEqual(r.state().busy.filter((b) => b.what === 'clocks'), [], 'the wait ended');
  const now = r.clock.now();
  for (const [k, key] of KEYS.entries()) {
    const v = r.inst(key).clock;
    assert.ok(v !== null, key);
    assert.equal(v.why, 'connect');
    const truth = devices(r.sim)[k].rtc.offsetAt(now);
    assert.ok(Math.abs(truth - SIM_CLOCKS[k].offsetMs) < 2, `${key}: the simulated clock is the owner's`);
    assert.ok(Math.abs(v.offsetS * 1000 - truth) <= v.uncMs + 1, `${key}: ${v.offsetS} s against ${truth / 1000} s, ± ${v.uncMs} ms`);
    assert.ok(v.uncMs <= 25, `${key}: ± ${v.uncMs} ms`);
    assert.ok(Math.abs(v.t - WALL(now)) < 5000);
    const lines = r.events().filter((f) => f[1] === key && f[2] === 'clock');
    assert.equal(lines.length, 1, key);
    assert.match(lines[0][3], /^offset_s=-?\d+\.\d{3}; unc_ms=\d+\.\d; why=connect; queries=\d+$/);
    const log = devices(r.sim)[k].log;
    assert.equal(log.filter((l) => l === 'SYST:DATE?').length, 1, key);
    assert.ok(log.filter((l) => l === 'SYST:TIME?').length <= 60, key);
    assert.ok(!log.some((l) => WRITES.test(l)), `${key}: nothing but queries`);
  }
  assert.equal(r.state().instruments.find((i) => i.key === M1)?.clock?.offsetS, r.inst(M1).clock?.offsetS);
  await r.end();
});

test('M4 a logging meter loses no row while its clock is measured again and again; each measurement is right', async () => {
  const r = await connected();
  const meter = r.sim.meters[0];
  await r.run(r.client.startLog([M1, S2]));
  await r.clock.advance(2000);
  for (let k = 0; k < 20; k++) {
    const at = r.clock.now();
    const got = await r.run(r.client.measureClocks(k % 2 === 0 ? [M1] : undefined));
    assert.equal(got.results.length, k % 2 === 0 ? 1 : 4);
    for (const x of got.results) {
      assert.equal(x.result, 'measured', `${x.key}: ${x.reason}`);
      const truth = devices(r.sim)[KEYS.indexOf(x.key)].rtc.offsetAt(r.clock.now());
      assert.ok(x.after !== null && Math.abs(x.after.offsetS * 1000 - truth) <= x.after.uncMs + 1, `${x.key}: ${x.after?.offsetS} against ${truth / 1000}`);
      assert.equal(x.after.why, 'request');
    }
    await r.clock.advanceTo(at + 3000);
  }
  await r.run(r.client.stopLog([M1, S2]));
  await r.clock.advance(1500);
  const file = r.files('data').find((f) => f.serial === SERIALS[0]) as FileView;
  const rows = values(r.text(file));
  const at = meter.convText.indexOf(rows[0]);
  assert.ok(at >= 0);
  assert.deepEqual(rows, meter.convText.slice(at, at + rows.length), 'one row per conversion, none lost or doubled');
  assert.ok(rows.length >= 300, `${rows.length} rows in about 62 s at 200 ms`);
  assert.equal(r.events().filter((f) => f[1] === M1 && f[2] === 'clock' && /why=request/.test(f[3])).length, 20);
  assert.equal(r.inst(M1).diag.warnings, 0);
  await r.end();
});

test('M4 a set: ticked clocks within ±10 ms with D75\'s lines; a meter whose own log runs and an unticked supply get nothing', async () => {
  const r = await connected();
  const [m1, m2, s1, s2] = devices(r.sim);
  // The meters' own logs change at their panels 50 ms before the click: the tool's last look (every 2 s) has not
  // seen it, so only the question asked right before can tell.
  r.sim.meters[1].set({ logging: true });
  await r.clock.advance(3000);
  assert.equal(r.inst(M2).meter?.logging, true);
  r.sim.meters[0].set({ logging: true });
  r.sim.meters[1].set({ logging: false });
  await r.clock.advance(50);
  assert.deepEqual([r.inst(M1).meter?.logging, r.inst(M2).meter?.logging], [false, true]);
  const marks = devices(r.sim).map((d) => d.log.length);
  const before = devices(r.sim).map((d) => d.rtc.offsetAt(r.clock.now()));
  const waits: string[] = [];
  const stop = r.client.subscribe((v) => v.state?.busy.forEach((b) => b.what === 'clocks' && waits.push(`${b.done}/${b.total}`)));
  const got = await r.run(r.client.setClocks(KEYS, [S2]));
  stop();
  record(got.results);
  const now = r.clock.now();
  const [x1, x2, y1, y2] = got.results;
  assert.deepEqual(got.results.map((x) => `${x.key} ${x.result}`), [`${M1} refused`, `${M2} set`, `${S1} refused`, `${S2} set`]);
  assert.match(x1.reason, /own log runs/);
  assert.match(y1.reason, /only when it is ticked/);
  // One wait counted in instruments, counting up (the unticked supply is done at once).
  const counts = waits.map((w) => Number(w.split('/')[0]));
  assert.ok(waits.length > 0 && waits.every((w) => w.endsWith('/4')) && counts.every((n, k) => k === 0 || n >= counts[k - 1]), waits.join(' '));
  // Where they are now.
  for (const [k, x] of [[1, x2], [3, y2]] as const) {
    const truth = devices(r.sim)[k].rtc.offsetAt(now);
    assert.ok(Math.abs(truth) <= 10, `${x.key}: ${truth.toFixed(2)} ms after the set`);
    assert.ok(x.before !== null && Math.abs(x.before.offsetS * 1000 - before[k]) <= x.before.uncMs + 1);
    assert.ok(x.after !== null && Math.abs(x.after.offsetS * 1000 - truth) <= x.after.uncMs + 1, `${x.key} after: ${x.after?.offsetS}`);
    assert.equal(x.after.why, 'set');
    assert.equal(r.inst(x.key).clock?.why, 'set');
    assert.deepEqual(x.errors, []);
  }
  assert.ok(Math.abs(m1.rtc.offsetAt(now) - before[0]) < 2 && Math.abs(s1.rtc.offsetAt(now) - before[2]) < 2, 'the refused ones kept their time');
  // The lines, exactly: every write each instrument received during the command.
  const sent = devices(r.sim).map((d, k) => d.log.slice(marks[k]));
  assert.deepEqual(sent[0].filter((l) => WRITES.test(l)), [], 'the logging meter got no write');
  assert.deepEqual(sent[2], sent[2].filter((l) => !/^SYST:|^\*OPC\?|^DATA:/.test(l) || l === 'SYST:ERR?'), 'the unticked supply got only its polls');
  assert.ok(!sent[2].includes('SYST:TIME?'), 'not even measured');
  for (const [k, x] of [[1, x2], [3, y2]] as const) assert.deepEqual(sent[k].filter((l) => WRITES.test(l)), [x.date, '*OPC?', x.time, '*OPC?', 'SYST:LOC'], x.key);
  assert.deepEqual([m1.rtc.sets, s1.rtc.sets], [[], []]);
  assert.deepEqual(m2.rtc.sets.map((s) => s.line), [x2.date, x2.time]);
  assert.deepEqual(s2.rtc.sets.map((s) => s.line), [y2.date, y2.time]);
  // The meter's own log was asked about after its clock was measured for the set, right before the date line.
  const m2sent = sent[1];
  const lastDate = m2sent.lastIndexOf('SYST:DATE?', m2sent.indexOf(x2.date));
  assert.ok(m2sent.slice(lastDate, m2sent.indexOf(x2.date)).includes('DATA:LOG:STAT?'));
  const m1sent = sent[0];
  assert.ok(m1sent.slice(m1sent.indexOf('SYST:DATE?')).includes('DATA:LOG:STAT?'));
  // The events file: a clock-set line for each but the unticked supply.
  const lines = r.events().filter((f) => f[2] === 'clock-set');
  assert.deepEqual(lines.map((f) => f[1]).sort(), [M1, M2, S2].sort());
  assert.ok(!lines.some((f) => f[1] === S1));
  assert.match(lines.find((f) => f[1] === M1)![3], /^result=refused; before_s=-?\d+\.\d{3}; after_s=unknown; reason=Its own log runs/);
  for (const x of [x2, y2]) {
    const l = lines.find((f) => f[1] === x.key)![3];
    assert.match(l, /^result=set; before_s=-?\d+\.\d{3}; after_s=-?0\.0\d\d; unc_ms=\d+\.\d; date=SYST:DATE 2026,12,15; time=SYST:TIME 9,30,\d+; late_ms=-?\d+\.\d; tries=[123]$/);
  }
  await r.end();
});

test('M4 the clocks command refuses what it may not touch, and two sets never overlap', async () => {
  const r = await connected();
  await r.run(r.client.panel(M2, true));
  await r.run(r.client.disconnect(S1));
  const marks = devices(r.sim).map((d) => d.log.length);
  const got = await r.run(r.client.setClocks([M2, S1, 'HMC8012:nothing'], [S1]));
  assert.deepEqual(got.results.map((x) => x.result), ['refused', 'refused', 'refused']);
  assert.match(got.results[0].reason, /paused for its front panel/);
  assert.match(got.results[1].reason, /not connected/);
  assert.match(got.results[2].reason, /No such instrument/);
  const measured = await r.run(r.client.measureClocks([M2, S1]));
  assert.deepEqual(measured.results.map((x) => x.result), ['refused', 'refused']);
  assert.ok(devices(r.sim).every((d, k) => !d.log.slice(marks[k]).some((l) => WRITES.test(l) || l === 'SYST:TIME?')), 'nothing sent to any of them');
  await assert.rejects(r.run(r.client.setClocks([])), /Name the instruments/);
  // The console cannot send a set line.
  await assert.rejects(r.run(r.client.console(M1, 'SYST:TIME 9,30,5')), /not a query/);
  await assert.rejects(r.run(r.client.console(M1, 'SYST:DATE 2026,12,15')), /not a query/);
  // Two sets, or a measurement during a set: the second is refused.
  const first = r.client.setClocks([M1, S2], [S2]);
  await assert.rejects(r.run(r.client.setClocks([M1])), /being set already/);
  await assert.rejects(r.run(r.client.measureClocks()), /being set/);
  const done = await r.run(first);
  record(done.results);
  assert.deepEqual(done.results.map((x) => x.result), ['set', 'set']);
  // The measurement of every connected one afterwards: M1 and S2 near 0, the paused M2 left out of the default list.
  const all = await r.run(r.client.measureClocks());
  assert.deepEqual(all.results.map((x) => x.key).sort(), [M1, S2]);
  for (const x of all.results) assert.ok(x.after !== null && Math.abs(x.after.offsetS) <= 0.011, `${x.key}: ${x.after?.offsetS}`);
  await r.end();
});

test('M4 no SYST:DATE or SYST:TIME line reached a simulated instrument in this file but those the sets reported', () => {
  const sendable = (line: string, policy: typeof HMC8012_POLICY): boolean => parts(line).every((p) => policy.allow.has(p)) || policy.console.has(line);
  const setLines: string[] = [];
  let lines = 0;
  for (const b of BENCHES) {
    for (const [d, policy] of [[b.meters[0], HMC8012_POLICY], [b.meters[1], HMC8012_POLICY], [b.supplies[0], HMC8042_POLICY], [b.supplies[1], HMC8042_POLICY]] as const) {
      for (const l of d.log) {
        lines++;
        if (SET_LINE.test(l)) setLines.push(l);
        else assert.ok(sendable(l, policy), l);
      }
    }
  }
  // One date line per set instrument, a time line per try, and each reported line among them.
  assert.equal(setLines.filter((l) => l.startsWith('SYST:DATE ')).length, SENT.length);
  assert.equal(setLines.filter((l) => l.startsWith('SYST:TIME ')).length, SENT.reduce((n, x) => n + x.tries, 0));
  for (const x of SENT) assert.ok(setLines.includes(x.date) && setLines.includes(x.time), x.time);
  assert.ok(SENT.length >= 4, `${SENT.length} instruments set`);
  assert.ok(lines > 5000, `${lines} lines`);
});
