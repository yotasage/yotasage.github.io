import test from 'node:test';
import assert from 'node:assert/strict';

import { FakeClock } from '../clock';
import { parts } from '../scpi/policy';
import { ScpiSession } from '../scpi/session';
import { SimHmc8042 } from '../sim/hmc8042';
import { measuredLatency, SimTransport } from '../transport/sim';
import type { SupplyChannel, SupplyEvent, SupplyOptions, SupplyReading } from './hmc8042';
import { CHANNEL_READ_PROBES, Hmc8042, HMC8042_POLICY, HMC8042_PROBE_POLICY, modeOf } from './hmc8042';

function rig(o: Partial<SupplyOptions> & { probePolicy?: boolean } = {}) {
  const clock = new FakeClock(5_000_000.5);
  const sim = new SimHmc8042(clock);
  const link = new SimTransport(clock, sim, { latency: measuredLatency, seed: 3, split: 0.05 });
  const session = new ScpiSession(link, { clock, policy: o.probePolicy ? HMC8042_PROBE_POLICY : HMC8042_POLICY });
  const readings: SupplyReading[] = [];
  const events: SupplyEvent[] = [];
  const supply = new Hmc8042(session, { clock, onReading: (r) => readings.push(r), onEvent: (e) => events.push(e), ...o });
  const start = async () => {
    const p = supply.start();
    await clock.advance(900);
    return p;
  };
  const kinds = (from = 0) => events.slice(from).map((e) => e.kind);
  return { clock, sim, link, session, supply, readings, events, start, kinds };
}

const allowed = (log: string[]): string[] => {
  const seen = new Set<string>();
  for (const line of log) for (const p of parts(line)) seen.add(p);
  for (const p of seen) assert.ok(HMC8042_POLICY.allow.has(p), `sent: ${p}`);
  return Array.from(seen).sort();
};

test('the state is read first and nothing is changed: set values, arming, master, the selection put back', async () => {
  const r = rig();
  r.sim.selected = 2;
  r.sim.errors.push('-113,"Undefined header"');
  const p = r.supply.readState();
  await r.clock.advance(500);
  const state = await p;
  assert.equal(state.selected, 2);
  assert.equal(state.master, false);
  assert.equal(state.anyLive, false);
  assert.deepEqual(state.errors, ['-113,"Undefined header"']);
  assert.deepEqual(state.channels[0], { setV: 6, setI: 0.5, armed: true, cond: 0, mode: 'off', modeInferred: false, ovp: false, opp: false, fuse: false });
  assert.deepEqual(state.channels[1], { setV: 0.7, setI: 0.0005, armed: false, cond: 0, mode: 'off', modeInferred: false, ovp: false, opp: false, fuse: false });
  assert.equal(r.sim.selected, 2, 'the selection is back');
  assert.equal(r.sim.master, false);
  assert.deepEqual(r.sim.channels.map((c) => [c.setV, c.setI, c.armed]), [[6, 0.5, true], [0.7, 0.0005, false]]);
  assert.equal(r.sim.log[0], 'SYST:ERR?');
  assert.equal(r.sim.log[2], 'INST:NSEL?', 'the selection is read before any channel is selected');
  assert.equal(r.sim.log[r.sim.log.length - 1], 'INST:NSEL 2');
  allowed(r.sim.log);
});

test('every poll line ends by putting the selection back, and the poll is the line measured on the real supply', async () => {
  const r = rig();
  r.sim.selected = 2;
  await r.start();
  const from = r.sim.log.length;
  await r.clock.advance(3000);
  const lines = r.sim.log.slice(from);
  assert.ok(lines.includes('INST:NSEL?;:INST:NSEL 1;:MEAS:VOLT?;:MEAS:CURR?;:INST:NSEL 2;:MEAS:VOLT?;:MEAS:CURR?;:INST:NSEL 2'));
  for (const line of lines) assert.ok(line.endsWith(';:INST:NSEL 2'), line);
  assert.equal(r.sim.selected, 2);
  assert.equal(r.readings.length, 4, '1 poll a second: at 0, 1, 2 and 3 s');
  // Selected channel 1 instead: the lines end with 1.
  const p = r.supply.stop();
  await r.clock.advance(100);
  await p;
});

test('an output that is off is blank, never 0 V; anyLive tells "all off" from "some channel on"', async () => {
  const r = rig({ pollHz: 2 });
  await r.start();
  await r.clock.advance(3000);
  // Master off: CH1 armed, CH2 not. All off.
  assert.ok(r.readings.length >= 6);
  for (const x of r.readings) {
    assert.deepEqual(x.v, [null, null]);
    assert.deepEqual(x.i, [null, null]);
    assert.deepEqual(x.text, [null, null, null, null]);
    assert.equal(x.anyLive, false);
  }
  // Master on: CH1 is live. Its readback is stale for 0.5 s in the simulator; the driver waits 0.7 s from when
  // it first sees the channel live, so no stale 0 V is ever given.
  const n = r.readings.length;
  const e = r.events.length;
  r.sim.setMaster(true);
  await r.clock.advance(5000);
  const after = r.readings.slice(n);
  assert.ok(after.length >= 9);
  const firstValue = after.findIndex((x) => x.v[0] !== null);
  assert.ok(firstValue >= 1 && firstValue <= 3, `first value at poll ${firstValue}`);
  for (let i = 0; i < after.length; i++) {
    const x = after[i];
    assert.equal(x.v[1], null, 'CH2 stays blank');
    assert.equal(x.i[1], null);
    if (i >= firstValue) {
      assert.equal(x.v[0], 6);
      assert.equal(x.i[0], 0.0107);
      assert.deepEqual(x.text, ['6.000E+00', '1.0700E-02', null, null]);
      assert.equal(x.anyLive, true);
    } else assert.equal(x.v[0], null);
  }
  assert.ok(after.slice(1).every((x) => x.anyLive), 'live before its values are trusted');
  assert.ok(!r.readings.some((x) => x.v[0] === 0 || x.v[1] === 0), 'no 0 V row');
  assert.deepEqual(r.kinds(e), ['master', 'live', 'mode']);
  const live = r.events[e + 1];
  assert.ok(live.kind === 'live' && live.anyLive);
  // Master off again: blank at once, and the "all off" event.
  const e2 = r.events.length;
  const n2 = r.readings.length;
  r.sim.setMaster(false);
  await r.clock.advance(2000);
  for (const x of r.readings.slice(n2 + 1)) {
    assert.deepEqual(x.v, [null, null]);
    assert.equal(x.anyLive, false);
  }
  assert.deepEqual(r.kinds(e2), ['master', 'live', 'mode']);
  const p = r.supply.stop();
  await r.clock.advance(100);
  await p;
});

test('changes of state come as events: set values, arming, CV and CC, a trip, the selection', async () => {
  const r = rig({ slowEvery: 2 });
  await r.start();
  r.sim.setMaster(true);
  await r.clock.advance(3000);
  let e = r.events.length;
  // A set value changed at the panel.
  r.sim.channels[0].setV = 8;
  await r.clock.advance(3000);
  assert.deepEqual(r.events.slice(e), [{ kind: 'set', t: r.events[e].t, channel: 1, what: 'V', from: 6, to: 8 }]);
  assert.equal(r.readings[r.readings.length - 1].v[0], 8);
  // The current limit below the load's current: CC.
  e = r.events.length;
  r.sim.channels[0].setI = 0.005;
  await r.clock.advance(3000);
  assert.deepEqual(r.kinds(e).sort(), ['mode', 'set']);
  const mode = r.events.slice(e).find((x) => x.kind === 'mode');
  assert.ok(mode?.kind === 'mode' && mode.from === 'CV' && mode.to === 'CC' && mode.channel === 1);
  assert.equal(r.readings[r.readings.length - 1].v[0], 2.8);
  assert.equal(r.readings[r.readings.length - 1].i[0], 0.005);
  // Channel 2 armed.
  e = r.events.length;
  r.sim.channels[1].armed = true;
  await r.clock.advance(3000);
  assert.deepEqual(r.kinds(e), ['armed', 'mode']);
  assert.equal(r.readings[r.readings.length - 1].v[1], 0.7);
  // The fuse of channel 1 trips: disarmed, the master stays on, channel 2 goes on.
  e = r.events.length;
  r.sim.trip(1, 'fuse');
  await r.clock.advance(3000);
  assert.deepEqual(r.kinds(e).sort(), ['armed', 'mode', 'trip']);
  const trip = r.events.slice(e).find((x) => x.kind === 'trip');
  assert.ok(trip?.kind === 'trip' && trip.what === 'fuse' && trip.on && trip.channel === 1);
  const last = r.readings[r.readings.length - 1];
  assert.deepEqual(last.v, [null, 0.7]);
  assert.equal(last.anyLive, true);
  assert.equal(r.supply.state?.master, true);
  // The visitor selects channel 2 at the panel: noticed at the next poll, and kept from then on.
  e = r.events.length;
  r.sim.selected = 2;
  await r.clock.advance(1500);
  assert.deepEqual(r.events.slice(e).map((x) => (x.kind === 'selection' ? [x.from, x.to] : x.kind)), [[1, 2]]);
  assert.equal(r.sim.selected, 2);
  await r.clock.advance(3000);
  assert.equal(r.sim.selected, 2);
  assert.equal(r.events.length, e + 1);
  const p = r.supply.stop();
  await r.clock.advance(100);
  await p;
  assert.equal(r.sim.selected, 2);
  allowed(r.sim.log);
});

test('F5: CV or CC from the register; where it says neither on a live output, from the readback and marked inferred', () => {
  const ch = (cond: number, setI: number | null = 0.06): SupplyChannel => ({ setV: 15, setI, armed: true, cond, mode: '?', modeInferred: true, ovp: false, opp: false, fuse: false });
  const mode = (c: SupplyChannel, live: boolean, v: number, i: number): [string, boolean] => {
    modeOf(c, live, v, i);
    return [c.mode, c.modeInferred];
  };
  assert.deepEqual(mode(ch(1), true, 15, 0.0538), ['CV', false]);
  assert.deepEqual(mode(ch(2), true, 9, 0.06), ['CC', false]);
  assert.deepEqual(mode(ch(9), true, 0, 0), ['CV', false], 'bit 0 with OPP tripped');
  assert.deepEqual(mode(ch(1), false, 15, 0.0538), ['off', false]);
  // R1: 029979945 answered 0 at 15 V, 53.8 mA against 60 mA and 16.8 mA against 50 mA.
  assert.deepEqual(mode(ch(0), true, 15, 0.0538), ['CV', true]);
  assert.deepEqual(mode(ch(0, 0.05), true, 15, 0.0168), ['CV', true]);
  // At the limit, to two counts of the readback or 1 % of the limit: current limiting.
  assert.deepEqual(mode(ch(0), true, 12.3, 0.0595), ['CC', true]);
  assert.deepEqual(mode(ch(0), true, 15, 0.0593), ['CV', true]);
  assert.deepEqual(mode(ch(0, 0.0005), true, 0.4, 0.0004), ['CC', true], '0.5 mA limit: two counts');
  assert.deepEqual(mode(ch(0, null), true, 15, 0.0538), ['CV', true], 'limit not read yet');
  // Nothing to tell it by: the only `?`.
  assert.deepEqual(mode(ch(0), true, Number.NaN, Number.NaN), ['?', false]);
});

test('F5: a supply whose register gives neither CV nor CC (029979945 in R1) shows CV and CC told from the readback', async () => {
  const r = rig({ slowEvery: 2 });
  r.sim.reportsMode = false;
  r.sim.setMaster(true);
  // Live at connect: the state read asks the readback of that channel only.
  const state = await r.start();
  assert.deepEqual([state.channels[0].mode, state.channels[0].modeInferred, state.channels[0].cond], ['CV', true, 0]);
  assert.deepEqual([state.channels[1].mode, state.channels[1].modeInferred], ['off', false]);
  assert.ok(r.sim.log.includes('MEAS:CURR?'));
  await r.clock.advance(3000);
  assert.deepEqual([r.supply.state?.channels[0].mode, r.supply.state?.channels[0].modeInferred], ['CV', true]);
  // The limit below the load's current: CC, from the current at the limit.
  const e = r.events.length;
  r.sim.channels[0].setI = 0.005;
  await r.clock.advance(3000);
  const mode = r.events.slice(e).find((x) => x.kind === 'mode');
  assert.ok(mode?.kind === 'mode' && mode.from === 'CV' && mode.to === 'CC' && mode.inferred, JSON.stringify(mode));
  // The register reports again (as the other supply's does): the same mode, no longer inferred.
  r.sim.reportsMode = true;
  await r.clock.advance(3000);
  const back = r.events.filter((x) => x.kind === 'mode').pop();
  assert.ok(back?.kind === 'mode' && back.from === 'CC' && back.to === 'CC' && !back.inferred, JSON.stringify(back));
  assert.ok(r.events.every((x) => x.kind !== 'mode' || x.to !== '?'), 'never a bare ? on a live channel');
  const p = r.supply.stop();
  await r.clock.advance(100);
  await p;
  allowed(r.sim.log);
});

test('stop: the selection is put back, then SYST:LOC, and nothing after it', async () => {
  const r = rig();
  r.sim.selected = 2;
  await r.start();
  await r.clock.advance(2500);
  assert.equal(r.sim.remote, true);
  const p = r.supply.stop();
  await r.clock.advance(200);
  await p;
  assert.deepEqual(r.sim.log.slice(-2), ['INST:NSEL 2', 'SYST:LOC']);
  assert.equal(r.sim.selected, 2);
  assert.equal(r.sim.remote, false);
  const n = r.sim.log.length;
  await r.clock.advance(10_000);
  assert.equal(r.sim.log.length, n);
  assert.equal(r.clock.live, 0, 'no timer left');
  assert.deepEqual(r.sim.errors, []);
});

test('the front-panel button: selection back before SYST:LOC, a gap; resume takes the selection the visitor left', async () => {
  const r = rig();
  await r.start();
  await r.clock.advance(2500);
  const p = r.supply.pause();
  await r.clock.advance(200);
  await p;
  assert.deepEqual(r.sim.log.slice(-2), ['INST:NSEL 1', 'SYST:LOC']);
  assert.equal(r.sim.remote, false);
  const n = r.sim.log.length;
  await r.clock.advance(20_000);
  assert.equal(r.sim.log.length, n, 'nothing is sent while paused');
  r.sim.selected = 2;
  r.sim.channels[1].setV = 3.3;
  const e = r.events.length;
  const q = r.supply.resume();
  await r.clock.advance(3000);
  assert.equal((await q).selected, 2);
  assert.deepEqual(r.kinds(e).sort(), ['gap', 'selection', 'set', 'state']);
  assert.equal(r.sim.selected, 2);
  const s = r.supply.stop();
  await r.clock.advance(200);
  await s;
  assert.deepEqual(r.sim.log.slice(-2), ['INST:NSEL 2', 'SYST:LOC']);
});

test('a poll that fails half-way puts the selection back; a combined line that gets no answer is not sent again', async () => {
  const r = rig();
  r.sim.selected = 2;
  await r.start();
  await r.clock.advance(1500);
  assert.equal(r.supply.usesCompound, true);
  // The supply takes the line up to channel 1 and then says nothing (as if a part were unknown).
  const real = r.sim.command.bind(r.sim);
  let broken = true;
  r.sim.command = (line, t) => {
    if (broken && line.includes(';:MEAS:VOLT?')) {
      broken = false;
      real('INST:NSEL 1', t);
      r.sim.errors.push('-113,"Undefined header"');
      return null;
    }
    return real(line, t);
  };
  const n = r.readings.length;
  const e = r.events.length;
  await r.clock.advance(2000);
  assert.equal(r.sim.selected, 2, 'back on the channel found');
  assert.deepEqual(r.kinds(e), ['compound', 'fault']);
  const fault = r.events[e + 1];
  assert.ok(fault.kind === 'fault' && !fault.fatal && fault.code === 'timeout' && fault.message.includes('-113'));
  assert.equal(r.supply.usesCompound, false);
  assert.equal(r.supply.polling, true);
  // One by one from now on, with the same result, and the selection back after each poll.
  r.sim.setMaster(true);
  await r.clock.advance(4000);
  assert.ok(r.readings.length >= n + 3);
  assert.equal(r.readings[r.readings.length - 1].v[0], 6);
  assert.ok(!r.sim.log.slice(-20).some((line) => line.includes(';')));
  assert.equal(r.sim.selected, 2);
  const p = r.supply.stop();
  await r.clock.advance(300);
  await p;
  assert.deepEqual(r.sim.log.slice(-2), ['INST:NSEL 2', 'SYST:LOC']);
  allowed(r.sim.log);
});

test('single queries from the start (compound off) give the same readings and events', async () => {
  const r = rig({ compound: false });
  await r.start();
  r.sim.setMaster(true);
  await r.clock.advance(5000);
  assert.ok(!r.sim.log.some((line) => line.includes(';')));
  assert.deepEqual(r.readings[r.readings.length - 1].text, ['6.000E+00', '1.0700E-02', null, null]);
  assert.equal(r.sim.selected, 1);
  assert.deepEqual(r.sim.errors, []);
  const p = r.supply.stop();
  await r.clock.advance(300);
  await p;
});

test('a supply that stops answering: the polling ends with a fatal fault; a dropped link too', async () => {
  const r = rig();
  await r.start();
  await r.clock.advance(1500);
  r.sim.command = () => null;
  await r.clock.advance(10_000);
  assert.equal(r.supply.polling, false);
  const fatal = r.events.filter((x) => x.kind === 'fault' && x.fatal);
  assert.equal(fatal.length, 1);
  const last = r.events[r.events.length - 1];
  assert.ok(last.kind === 'gap' && last.open && last.reason === 'fault');
  await r.clock.advance(5000);
  assert.equal(r.clock.live, 0);

  const d = rig();
  await d.start();
  await d.clock.advance(1500);
  d.link.drop();
  await d.clock.advance(3000);
  assert.equal(d.supply.polling, false);
  const f = d.events.filter((x) => x.kind === 'fault');
  assert.ok(f.length === 1 && f[0].kind === 'fault' && f[0].fatal && f[0].code === 'lost');
  await d.clock.run(d.supply.stop());
  assert.equal(d.clock.live, 0);
});

test('a frozen supply (writes hang, close never returns): the session ends frozen, the driver stops', async () => {
  const r = rig();
  await r.start();
  await r.clock.advance(1500);
  r.link.hang();
  await r.clock.advance(1700);
  assert.equal(r.session.status, 'closed', 'the write timed out');
  assert.equal(r.supply.polling, false);
  await r.clock.advance(2000);
  assert.equal(r.session.status, 'frozen');
  assert.equal(r.supply.polling, false);
  const f = r.events.filter((x) => x.kind === 'fault' && x.fatal);
  assert.equal(f.length, 1);
  assert.ok(f[0].kind === 'fault' && f[0].code === 'writeTimeout');
  await r.clock.run(r.supply.stop());
  await r.clock.advance(5000);
  assert.equal(r.clock.live, 0);
});

test('the probe for a read that names the channel is off by default; on, it tries each form once and reports', async () => {
  const off = rig();
  await off.start();
  await off.clock.advance(3000);
  assert.ok(!off.sim.log.some((line) => CHANNEL_READ_PROBES.includes(line)));
  assert.ok(!off.events.some((x) => x.kind === 'probe'));
  for (const probe of CHANNEL_READ_PROBES) assert.ok(!HMC8042_POLICY.allow.has(probe));
  await off.clock.run(off.supply.stop());

  const on = rig({ probeChannelRead: true, probePolicy: true });
  on.sim.selected = 2;
  const p = on.supply.start();
  await on.clock.advance(10_000);
  await p;
  const probes = on.events.filter((x) => x.kind === 'probe');
  assert.deepEqual(probes.map((x) => (x.kind === 'probe' ? [x.command, x.reply] : [])), CHANNEL_READ_PROBES.map((c) => [c, null]));
  assert.ok(probes.every((x) => x.kind === 'probe' && x.errors.length > 0));
  assert.deepEqual(on.sim.errors, [], 'the error queue is left empty');
  assert.equal(on.sim.selected, 2);
  assert.equal(on.supply.polling, true);
  for (const probe of CHANNEL_READ_PROBES) assert.equal(on.sim.log.filter((line) => line === probe).length, 1);
  await on.clock.run(on.supply.stop());

  // A supply that does answer one form.
  const yes = rig({ probeChannelRead: true, probePolicy: true });
  yes.sim.channelReads = true;
  const q = yes.supply.start();
  await yes.clock.advance(10_000);
  await q;
  const first = yes.events.find((x) => x.kind === 'probe');
  assert.ok(first?.kind === 'probe' && first.command === 'MEAS:VOLT? OUT1' && first.reply === '0.000E+00');
  await yes.clock.run(yes.supply.stop());
});

test('an hour of polling with state changes sends nothing outside the allow-list, and never LOG or DATA', async () => {
  const r = rig({ pollHz: 2 });
  await r.start();
  for (let i = 0; i < 12; i++) {
    r.sim.setMaster(i % 2 === 0);
    r.sim.channels[1].armed = i % 3 === 0;
    r.sim.selected = 1 + (i % 2);
    await r.clock.advance(300_000);
  }
  const p = r.supply.stop();
  await r.clock.advance(300);
  await p;
  assert.deepEqual(allowed(r.sim.log), [
    'CURR?', 'FUSE:TRIP?', 'INST:NSEL 1', 'INST:NSEL 2', 'INST:NSEL?', 'MEAS:CURR?', 'MEAS:VOLT?', 'OUTP:CHAN?', 'OUTP:MAST?', 'POW:PROT:TRIP?',
    'STAT:QUES:INST:ISUM1:COND?', 'STAT:QUES:INST:ISUM2:COND?', 'SYST:ERR?', 'SYST:LOC', 'VOLT:PROT:TRIP?', 'VOLT?',
  ]);
  assert.ok(!r.sim.log.some((line) => /LOG|DATA|RST|SAV|RCL|OUTP (ON|OFF|1|0)|APPL/.test(line)));
  assert.ok(r.readings.length >= 7198 && r.readings.length <= 7203, `${r.readings.length} readings`);
  assert.deepEqual(r.sim.errors, []);
  assert.equal(r.session.counters.timeouts, 0);
  assert.equal(r.sim.master, false, 'as the test left it: the driver never touched it');
});

test('poll rate is 1 to 2 a second', async () => {
  const r = rig({ pollHz: 50 });
  await r.start();
  const n = r.readings.length;
  await r.clock.advance(10_000);
  assert.equal(r.readings.length - n, 20);
  r.supply.setPollHz(0.1);
  await r.clock.advance(1000);
  const m = r.readings.length;
  await r.clock.advance(10_000);
  assert.equal(r.readings.length - m, 10);
  await r.clock.run(r.supply.stop());
});
