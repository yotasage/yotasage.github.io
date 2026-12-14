import test from 'node:test';
import assert from 'node:assert/strict';

import { FakeClock } from '../clock';
import { parts } from '../scpi/policy';
import { ScpiSession } from '../scpi/session';
import { SimHmc8012 } from '../sim/hmc8012';
import { measuredLatency, SimTransport } from '../transport/sim';
import type { MeterEvent, MeterReading } from './hmc8012';
import { adcPeriodMs, Hmc8012, HMC8012_POLICY, meterPollHz } from './hmc8012';

interface RigOptions {
  rate?: string;
  input?: (t: number) => number;
  latency?: number | ((rand: () => number) => number);
  seed?: number;
  split?: number;
  periodMs?: { SLOW?: number; MED?: number; FAST?: number };
  pollHz?: number;
  refreshMs?: number;
  phaseMs?: number;
}

function rig(o: RigOptions = {}) {
  const clock = new FakeClock(1_000_000.25);
  const sim = new SimHmc8012(clock, { rate: o.rate, input: o.input, periodMs: o.periodMs, phaseMs: o.phaseMs });
  const link = new SimTransport(clock, sim, { latency: o.latency ?? measuredLatency, seed: o.seed ?? 7, split: o.split ?? 0.03 });
  const session = new ScpiSession(link, { clock, policy: HMC8012_POLICY });
  const readings: MeterReading[] = [];
  const events: MeterEvent[] = [];
  let first = -1;
  const meter = new Hmc8012(session, {
    clock, pollHz: o.pollHz, refreshMs: o.refreshMs,
    onReading: (r) => {
      if (first < 0) first = sim.convT.length - 1;
      readings.push(r);
    },
    onEvent: (e) => events.push(e),
  });
  return { clock, sim, link, session, meter, readings, events, first: () => first };
}

/** Integer noise: a different value at every time step of 1/16 ms, the same on every engine. */
function hash(n: number): number {
  let z = (n | 0) + 0x9e3779b9;
  z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
  z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
  return ((z ^ (z >>> 16)) >>> 0) / 4294967296;
}
const noisy = (t: number): number => -5.77 + 1e-3 * hash(Math.round(t * 16));
/** A staircase of 2.5 s steps with no noise at all: every conversion on a step gives the same reading. */
const staircase = (t: number): number => 0.05 * Math.floor(t / 2500) - 3;
/** A staircase whose readings repeat now and then: noise of a few counts of the last digit. */
const dither = (t: number): number => 0.05 * Math.floor(t / 2500) - 3 + 1e-6 * Math.floor(3 * hash(Math.round(t * 16)));

/** Rows missed and rows doubled, by comparing runs of equal readings in order. */
function tally(kept: string[], truth: string[]): { missed: number; doubled: number; aligned: boolean } {
  const runs = (list: string[]): [string, number][] => {
    const out: [string, number][] = [];
    for (const s of list) {
      const last = out[out.length - 1];
      if (last !== undefined && last[0] === s) last[1]++;
      else out.push([s, 1]);
    }
    return out;
  };
  const a = runs(kept);
  const b = runs(truth);
  let missed = 0;
  let doubled = 0;
  let aligned = a.length === b.length;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i][0] !== b[i][0]) aligned = false;
    const d = a[i][1] - b[i][1];
    if (d > 0) doubled += d;
    else missed -= d;
  }
  return { missed, doubled, aligned };
}

async function run(o: RigOptions, ms: number) {
  const r = rig(o);
  await r.clock.run(r.meter.start());
  await r.clock.advance(ms);
  await r.clock.run(r.meter.stop());
  await r.clock.advance(1000);
  const truth = r.sim.convText.slice(r.first());
  const truthT = r.sim.convT.slice(r.first());
  const kept = r.readings.map((x) => x.text);
  return { ...r, truth, truthT, kept, ...tally(kept, truth) };
}

const TEN_MINUTES = 600_000;
/** The meters' clocks against the PC's: +76 and -25 ppm measured. */
const SLOW = { SLOW: 200 * (1 + 76e-6) };
const MED = { MED: 100 * (1 - 25e-6) };

test('poll rate: 4 to 10 times the ADC rate within 20 to 50 a second', () => {
  assert.equal(adcPeriodMs('SLOW'), 200);
  assert.equal(adcPeriodMs('MED'), 100);
  assert.equal(adcPeriodMs('FAST'), 97);
  assert.equal(meterPollHz('SLOW'), 40);
  assert.equal(meterPollHz('MED'), 50);
  assert.equal(meterPollHz('FAST'), 50);
  assert.equal(meterPollHz('SLOW', 10), 20);
  assert.equal(meterPollHz('SLOW', 25), 25);
  assert.equal(meterPollHz('SLOW', 500), 50);
  assert.equal(meterPollHz('MED', 20), 40);
});

for (const [rate, periodMs] of [['SLOW', SLOW], ['MED', MED]] as const) {
  test(`D34 at ${rate}, 10 minutes, every conversion a new value: the kept rows are the conversions, one for one`, async (t) => {
    const r = await run({ rate, input: noisy, periodMs }, TEN_MINUTES);
    t.diagnostic(`${rate} noisy: ${r.truth.length} conversions, ${r.kept.length} kept, missed ${r.missed}, doubled ${r.doubled}, polls ${r.meter.stats.polls}, relocks ${r.meter.stats.relocks}`);
    assert.deepEqual(r.kept, r.truth);
    assert.ok(r.truth.length >= TEN_MINUTES / adcPeriodMs(rate) - 2);
    assert.ok(r.readings.every((x) => x.kept === 'changed'));
    assert.equal(r.meter.stats.relocks, 0);
    // Stamped at arrival: after the conversion, within a poll period and the worst latency.
    for (let i = 1; i < r.readings.length; i++) {
      const late = r.readings[i].t - r.truthT[i];
      assert.ok(late > 0 && late < 1000 / r.meter.stats.pollHz + 45 + 5, `late ${late}`);
      assert.ok(Math.abs(r.readings[i].conv - r.truthT[i]) < 40, `conv ${r.readings[i].conv - r.truthT[i]}`);
    }
  });

  test(`D34 at ${rate}, 10 minutes, a staircase with flat steps: same row count, same values`, async (t) => {
    const r = await run({ rate, input: staircase, periodMs, seed: 11 }, TEN_MINUTES);
    const held = r.readings.filter((x) => x.kept === 'timeout').length;
    t.diagnostic(`${rate} staircase: ${r.truth.length} conversions, ${r.kept.length} kept (${held} held), missed ${r.missed} (${r.truth.length - r.kept.length} of them not yet due at the stop), doubled ${r.doubled}, relocks ${r.meter.stats.relocks}`);
    // The first step starts before any change was seen, so its count rests on time alone: at most one row off
    // there, and the rows not yet due when polling stopped (under two periods).
    const tail = r.truth.length - r.kept.length;
    assert.ok(r.aligned);
    assert.equal(r.doubled, 0);
    assert.ok(r.missed <= 2, `missed ${r.missed}`);
    assert.ok(tail >= 0 && tail <= 2, `tail ${tail}`);
    // From the second step on, exact.
    const from = r.truth.findIndex((x) => x !== r.truth[0]);
    const keptFrom = r.kept.findIndex((x) => x !== r.kept[0]);
    const n = r.kept.length - keptFrom;
    assert.deepEqual(r.kept.slice(keptFrom), r.truth.slice(from, from + n));
    assert.ok(held > 0.85 * r.kept.length);
    // A held row is stamped at its tick, not when the poll noticed: within a quarter period of the conversion
    // plus the usual delay, and the rows of a step are one period apart.
    const delay = 1000 / r.meter.stats.pollHz / 2 + 3;
    let worst = 0;
    for (let i = 0; i < n; i++) {
      const reading = r.readings[keptFrom + i];
      if (reading.kept !== 'timeout') continue;
      const off = Math.abs(reading.t - (r.truthT[from + i] + delay));
      if (off > worst) worst = off;
    }
    t.diagnostic(`${rate} staircase: held rows stamped within ${worst.toFixed(2)} ms of their conversion's expected arrival`);
    assert.ok(worst < adcPeriodMs(rate) / 4, `worst ${worst}`);
  });

  test(`D34 at ${rate}, 10 minutes, single repeats among changing values: exact`, async (t) => {
    const r = await run({ rate, input: dither, periodMs, seed: 23 }, TEN_MINUTES);
    const held = r.readings.filter((x) => x.kept === 'timeout').length;
    t.diagnostic(`${rate} repeats: ${r.truth.length} conversions, ${r.kept.length} kept (${held} held), missed ${r.missed}, doubled ${r.doubled}, relocks ${r.meter.stats.relocks}`);
    const tail = r.truth.length - r.kept.length;
    assert.ok(tail >= 0 && tail <= 2, `tail ${tail}`);
    assert.deepEqual(r.kept, r.truth.slice(0, r.kept.length));
    assert.ok(held > 0.2 * r.kept.length && held < 0.5 * r.kept.length, `held ${held}`);
  });

  test(`D34 at ${rate}: latency jitter up to 0.4 T, flat steps and single repeats: same row count, same values`, async (t) => {
    const T = adcPeriodMs(rate);
    const latency = (rand: () => number): number => 0.5 + (0.4 * T - 0.5) * rand();
    for (const [name, input] of [['repeats', dither], ['flat steps', (x: number) => (x < 4000 ? dither(x) : staircase(x))]] as const) {
      const r = await run({ rate, input, periodMs, seed: 31, latency, split: 0 }, 300_000);
      t.diagnostic(`${rate} ±0.4 T, ${name}: ${r.truth.length} conversions, ${r.kept.length} kept, missed ${r.missed} (${r.truth.length - r.kept.length} not yet due at the stop), doubled ${r.doubled}, relocks ${r.meter.stats.relocks}, polls ${r.meter.stats.polls}`);
      const tail = r.truth.length - r.kept.length;
      assert.ok(tail >= 0 && tail <= 2, `${name} tail ${tail}`);
      assert.deepEqual(r.kept, r.truth.slice(0, r.kept.length), name);
    }
  });
}

test('D34 at FAST (about 10 readings a second by polling, the period not known exactly): missed and doubled rows', async (t) => {
  // 10.2 to 10.5 changes a second were measured: the simulator shows a new reading every 96 or 98 ms, the driver
  // starts from 97 and learns.
  for (const shown of [96, 98]) {
    for (const [name, input] of [['noisy', noisy], ['repeats', dither], ['staircase', staircase]] as const) {
      const r = await run({ rate: 'FAST', input, seed: 5, periodMs: { FAST: shown } }, TEN_MINUTES);
      const tail = Math.max(0, r.truth.length - r.kept.length);
      t.diagnostic(`FAST ${shown} ms ${name}: ${r.truth.length} readings shown, ${r.kept.length} kept, missed ${r.missed}, doubled ${r.doubled}, relocks ${r.meter.stats.relocks}, period learnt ${r.meter.stats.periodMs.toFixed(3)} ms`);
      assert.ok(r.aligned, name);
      assert.ok(Math.abs(r.meter.stats.periodMs - shown) < 0.25, `${name}: period ${r.meter.stats.periodMs}`);
      if (name === 'noisy') assert.deepEqual(r.kept, r.truth);
      else assert.ok(r.doubled === 0 && r.missed === tail && tail <= 2, `${shown} ${name}: missed ${r.missed}, doubled ${r.doubled}`);
    }
  }
});

test('a flat input from the start gives one row per ADC period, stamped a period apart (not two rows per three)', async () => {
  const r = await run({ rate: 'SLOW', input: () => 1.25, latency: 2, split: 0 }, 60_000);
  assert.ok(Math.abs(r.kept.length - r.truth.length) <= 1, `${r.kept.length} kept, ${r.truth.length} conversions`);
  assert.ok(r.kept.length >= 299 && r.kept.length <= 301);
  for (let i = 2; i < r.readings.length; i++) assert.ok(Math.abs(r.readings[i].t - r.readings[i - 1].t - 200) < 0.5, `row ${i}`);
  assert.ok(r.readings.slice(1).every((x) => x.kept === 'timeout' && x.value === 1.25 && x.text === '1.25000000E+00'));
});

test('the state on connect: the queries of the notes, the error queue emptied first, nothing changed', async () => {
  const r = rig({ latency: 2, split: 0 });
  r.sim.set({ nullOn: true, nullValue: 4.41e-4, range: 40 });
  r.sim.errors.push('-113,"Undefined header"', '-410,"Query INTERRUPTED"');
  const p = r.meter.readState();
  await r.clock.advance(200);
  const state = await p;
  assert.deepEqual(
    { ...state, t: 0 },
    {
      func: 'VOLT', conf: 'VOLT,4.0000000E+01', range: 40, autoRange: false, rate: 'SLOW', nullOn: true, nullValue: 4.41e-4, trigMode: 'AUTO',
      logging: false, errors: ['-113,"Undefined header"', '-410,"Query INTERRUPTED"'], settingsKey: 'VOLT|40|SLOW', t: 0,
    },
  );
  assert.deepEqual(r.sim.log, [
    'SYST:ERR?', 'SYST:ERR?', 'SYST:ERR?', 'FUNC?', 'CONF?', 'ADCR?', 'TRIG:MODE?', 'VOLT:DC:RANG?', 'VOLT:DC:RANG:AUTO?', 'VOLT:DC:NULL?', 'VOLT:DC:NULL:VAL?', 'DATA:LOG:STAT?',
  ]);
  assert.equal(r.events.length, 1);
  assert.equal(r.events[0].kind, 'state');
  assert.equal(r.meter.polling, false);
});

test('a function other than DC V: no DC V queries are sent (they would hang), the range comes from CONF?', async () => {
  const r = rig({ latency: 2, split: 0 });
  r.sim.set({ func: 'RES', range: 400 });
  const p = r.meter.start();
  await r.clock.advance(1000);
  const state = await p;
  assert.equal(state.func, 'RES');
  assert.equal(state.range, 400);
  assert.equal(state.autoRange, null);
  assert.equal(state.nullOn, null);
  assert.equal(state.settingsKey, 'RES|400|SLOW');
  assert.ok(!r.sim.log.some((line) => line.startsWith('VOLT')));
  assert.deepEqual(r.sim.errors, []);
  r.sim.set({ func: 'CONT' });
  const q = r.meter.readState();
  await r.clock.advance(1000);
  assert.equal((await q).range, null);
  assert.equal((await q).settingsKey, 'CONT||SLOW');
  await r.clock.run(r.meter.stop());
});

test('over range and a reply that is no number are kept as text with value NaN', async () => {
  let v = 1;
  const r = rig({ latency: 2, split: 0, input: () => v });
  r.sim.set({ range: 4 });
  const p = r.meter.start();
  await r.clock.advance(1000);
  await p;
  v = 4.98035522;
  await r.clock.advance(1000);
  v = 9.9e37;
  await r.clock.advance(1000);
  v = 2;
  await r.clock.advance(1000);
  const real = r.sim.latest;
  r.sim.latest = () => 'OVERLOAD';
  await r.clock.advance(300);
  r.sim.latest = real;
  await r.clock.run(r.meter.stop());
  const of = (text: string) => r.readings.find((x) => x.text === text);
  assert.equal(of('1.00000000E+00')?.value, 1);
  assert.ok(Number.isNaN(of('4.98035522E+00')?.value));
  assert.ok(Number.isNaN(of('9.90000000E+37')?.value));
  assert.equal(of('2.00000000E+00')?.value, 2);
  assert.ok(Number.isNaN(of('OVERLOAD')?.value));
});

test('the state is read again while polling, a short query between polls; a changed setting changes settingsKey', async () => {
  const r = rig({ input: noisy, refreshMs: 5000 });
  await r.clock.run(r.meter.start());
  await r.clock.advance(4000);
  const before = r.sim.log.length;
  await r.clock.advance(2000);
  const lines = r.sim.log.slice(before).filter((x) => x !== 'FETC?');
  assert.deepEqual(lines, ['CONF?;ADCR?;TRIG:MODE?', 'VOLT:DC:RANG:AUTO?', 'VOLT:DC:NULL?', 'VOLT:DC:NULL:VAL?', 'SYST:ERR?']);
  assert.equal(r.events.filter((e) => e.kind === 'state').length, 1, 'nothing changed, nothing said');
  // The cadence barely moves: no gap between polls over 60 ms through the refresh.
  assert.equal(r.readings.length, r.sim.convT.length - r.first());
  // The visitor (in local) switches the null on and the rate to MED.
  r.sim.set({ nullOn: true, nullValue: -1.692395, rate: 'MED' });
  await r.clock.advance(6000);
  const states = r.events.filter((e) => e.kind === 'state');
  assert.equal(states.length, 2);
  const change = states[1];
  assert.ok(change.kind === 'state');
  assert.deepEqual(change.changed, ['rate', 'nullOn', 'nullValue']);
  assert.equal(change.previous?.settingsKey, 'VOLT|40|SLOW');
  assert.equal(change.state.settingsKey, 'VOLT|40|MED');
  assert.equal(r.meter.stats.pollHz, 50);
  // From the change on, the rows are again the conversions.
  const t0 = change.t + 300;
  await r.clock.advance(20_000);
  await r.clock.run(r.meter.stop());
  const kept = r.readings.filter((x) => x.t > t0).map((x) => x.text);
  const i = r.sim.convText.indexOf(kept[0]);
  assert.deepEqual(kept, r.sim.convText.slice(i, i + kept.length));
  assert.ok(kept.length > 190);
});

test('the front-panel button: polling pauses, SYST:LOC, a gap; resume reads the state again', async () => {
  const r = rig({ input: noisy, latency: 2, split: 0 });
  await r.clock.run(r.meter.start());
  await r.clock.advance(3000);
  assert.equal(r.sim.remote, true);
  const p = r.meter.pause();
  await r.clock.advance(100);
  await p;
  assert.equal(r.sim.remote, false, 'the keys are back');
  assert.equal(r.sim.log[r.sim.log.length - 1], 'SYST:LOC');
  const sent = r.sim.log.length;
  const kept = r.readings.length;
  await r.clock.advance(30_000);
  assert.equal(r.sim.log.length, sent, 'nothing is sent while paused');
  r.sim.set({ range: 4 });
  const q = r.meter.resume();
  await r.clock.advance(3000);
  const state = await q;
  assert.equal(state.settingsKey, 'VOLT|4|SLOW');
  assert.ok(r.readings.length > kept + 10);
  const gaps = r.events.filter((e) => e.kind === 'gap');
  assert.deepEqual(gaps.map((e) => (e.kind === 'gap' ? [e.open, e.reason] : [])), [[true, 'panel'], [false, 'panel']]);
  const s = r.meter.stop();
  await r.clock.advance(100);
  await s;
  assert.equal(r.sim.remote, false);
  assert.equal(r.sim.log[r.sim.log.length - 1], 'SYST:LOC');
  await r.clock.advance(5000);
  assert.equal(r.clock.live, 0, 'no timer left');
});

test('a meter that stops answering: three timeouts in a row end the polling with a fatal fault', async () => {
  const r = rig({ input: noisy, latency: 2, split: 0 });
  await r.clock.run(r.meter.start());
  await r.clock.advance(2000);
  const real = r.sim.command.bind(r.sim);
  // One lost reply: a fault, and polling goes on.
  let lose = 1;
  r.sim.command = (line, t) => (line === 'FETC?' && lose-- > 0 ? null : real(line, t));
  await r.clock.advance(3000);
  assert.deepEqual(r.events.filter((e) => e.kind === 'fault').map((e) => (e.kind === 'fault' ? [e.code, e.fatal] : [])), [['timeout', false]]);
  assert.equal(r.meter.polling, true);
  const kept = r.readings.length;
  await r.clock.advance(1000);
  assert.ok(r.readings.length > kept);
  // Silence.
  r.sim.command = () => null;
  await r.clock.advance(10_000);
  assert.equal(r.meter.polling, false);
  const last = r.events[r.events.length - 1];
  assert.ok(last.kind === 'gap' && last.open && last.reason === 'fault');
  const fatal = r.events.filter((e) => e.kind === 'fault' && e.fatal);
  assert.equal(fatal.length, 1);
  assert.equal(r.session.status, 'notAnswering');
  await r.clock.advance(5000);
  assert.equal(r.clock.live, 0);
});

test('ten minutes of polling, refreshes, a pause and a stop send nothing outside the allow-list', async () => {
  const r = rig({ input: dither, refreshMs: 7000 });
  await r.clock.run(r.meter.start());
  await r.clock.advance(200_000);
  await r.clock.run(r.meter.pause());
  await r.clock.advance(1000);
  await r.clock.run(r.meter.resume());
  await r.clock.advance(400_000);
  await r.clock.run(r.meter.stop());
  await r.clock.advance(1000);
  const seen = new Set<string>();
  for (const line of r.sim.log) for (const p of parts(line)) seen.add(p);
  for (const p of seen) assert.ok(HMC8012_POLICY.allow.has(p), p);
  assert.deepEqual(Array.from(seen).sort(), [
    'ADCR?', 'CONF?', 'DATA:LOG:STAT?', 'FETC?', 'FUNC?', 'SYST:ERR?', 'SYST:LOC', 'TRIG:MODE?', 'VOLT:DC:NULL:VAL?', 'VOLT:DC:NULL?', 'VOLT:DC:RANG:AUTO?', 'VOLT:DC:RANG?',
  ]);
  assert.ok(r.sim.log.length > 24_000);
  assert.deepEqual(r.sim.errors, [], 'the meter queued no error: one command at a time, all known');
  assert.equal(r.session.counters.timeouts, 0);
});

