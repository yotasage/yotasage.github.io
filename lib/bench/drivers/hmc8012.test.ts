import test from 'node:test';
import assert from 'node:assert/strict';

import { FakeClock } from '../clock';
import { parts } from '../scpi/policy';
import { ScpiSession } from '../scpi/session';
import { SimHmc8012 } from '../sim/hmc8012';
import { measuredLatency, SimTransport } from '../transport/sim';
import type { MeterEvent, MeterReading } from './hmc8012';
import { adcPeriodMs, BUSY_WINDOW_MS, DISPLAY_MS, Hmc8012, HMC8012_POLICY, LOG_STATE_MS, meterPollHz } from './hmc8012';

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
  displayMs?: number;
  displayJitterMs?: number;
  logBusyMs?: number;
}

function rig(o: RigOptions = {}) {
  const clock = new FakeClock(1_000_000.25);
  const sim = new SimHmc8012(clock, { rate: o.rate, input: o.input, periodMs: o.periodMs, phaseMs: o.phaseMs, displayMs: o.displayMs, displayJitterMs: o.displayJitterMs, logBusyMs: o.logBusyMs });
  const link = new SimTransport(clock, sim, { latency: o.latency ?? measuredLatency, seed: o.seed ?? 7, split: o.split ?? 0.03 });
  const session = new ScpiSession(link, { clock, policy: HMC8012_POLICY });
  const readings: MeterReading[] = [];
  const events: MeterEvent[] = [];
  let first = -1;
  const meter = new Hmc8012(session, {
    clock, pollHz: o.pollHz, refreshMs: o.refreshMs,
    onReading: (r) => {
      // The conversion the first row shows (the display shows one up to a tick after it was made).
      if (first < 0) first = sim.convText.lastIndexOf(r.text);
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

/** Rows against the readings made, walked in step: a reading with no row is missed, a row with no reading of its own
 * (a reading written again) is extra, and a row in a reading's place with another's text is swapped. Runs of one
 * value count as long as they are, so a run one row short is one reading missed. */
function diff(kept: string[], truth: string[]): { missed: number; extra: number; swapped: number } {
  let i = 0;
  let j = 0;
  let missed = 0;
  let extra = 0;
  let swapped = 0;
  while (i < kept.length && j < truth.length) {
    if (kept[i] === truth[j]) {
      i++;
      j++;
    } else if (kept[i] === truth[j + 1] && kept[i + 1] === truth[j + 2]) {
      missed++;
      j++;
    } else if (kept[i + 1] === truth[j] && kept[i + 2] === truth[j + 1]) {
      extra++;
      i++;
    } else {
      swapped++;
      i++;
      j++;
    }
  }
  return { missed, extra, swapped };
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
    const tail = r.truth.length - r.kept.length;
    assert.ok(tail >= 0 && tail <= 2, `tail ${tail}`);
    assert.deepEqual(r.kept, r.truth.slice(0, r.kept.length));
    assert.ok(r.truth.length >= TEN_MINUTES / adcPeriodMs(rate) - 2);
    assert.ok(r.readings.every((x) => x.kept === 'changed'));
    assert.equal(r.meter.stats.relocks, 0);
    // Stamped at arrival: after the conversion, within a display tick, a poll period and the worst latency.
    let worst = 0;
    for (let i = 1; i < r.readings.length; i++) {
      const late = r.readings[i].t - r.truthT[i];
      assert.ok(late > 0 && late < DISPLAY_MS + 1000 / r.meter.stats.pollHz + 45 + 5, `late ${late}`);
      worst = Math.max(worst, Math.abs(r.readings[i].conv - r.truthT[i]));
    }
    t.diagnostic(`${rate} noisy: the estimated conversion times within ${worst.toFixed(1)} ms`);
    assert.ok(worst < 0.5 * adcPeriodMs(rate), `conv ${worst}`);
  });
}

test('D34 at SLOW, 10 minutes, a staircase with flat steps: same row count, same values', async (t) => {
  const r = await run({ rate: 'SLOW', input: staircase, periodMs: SLOW, seed: 11 }, TEN_MINUTES);
  const held = r.readings.filter((x) => x.kept === 'timeout').length;
  t.diagnostic(`SLOW staircase: ${r.truth.length} conversions, ${r.kept.length} kept (${held} held), missed ${r.missed} (${r.truth.length - r.kept.length} of them not yet due at the stop), doubled ${r.doubled}, relocks ${r.meter.stats.relocks}`);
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
  // A held row is stamped at its tick, not when the poll noticed: within half a period of the conversion plus the
  // mean delay (a conversion is seen 0 to 95 ms after it is made), so each row stays in its own period.
  const delay = r.readings.filter((x) => x.kept === 'changed').reduce((s, x, i, all) => s + (x.t - x.conv) / all.length, 0);
  let worst = 0;
  for (let i = 0; i < n; i++) {
    const reading = r.readings[keptFrom + i];
    if (reading.kept !== 'timeout') continue;
    const off = Math.abs(reading.t - (r.truthT[from + i] + delay));
    if (off > worst) worst = off;
  }
  t.diagnostic(`SLOW staircase: held rows stamped within ${worst.toFixed(2)} ms of their conversion and the mean delay (${delay.toFixed(1)} ms)`);
  assert.ok(worst < adcPeriodMs('SLOW') / 2, `worst ${worst}`);
});

test('D34 at SLOW, 10 minutes, single repeats among changing values (a third of the readings): exact', async (t) => {
  const r = await run({ rate: 'SLOW', input: dither, periodMs: SLOW, seed: 23 }, TEN_MINUTES);
  const held = r.readings.filter((x) => x.kept === 'timeout').length;
  t.diagnostic(`SLOW repeats: ${r.truth.length} conversions, ${r.kept.length} kept (${held} held), missed ${r.missed}, doubled ${r.doubled}, relocks ${r.meter.stats.relocks}`);
  const tail = r.truth.length - r.kept.length;
  assert.ok(tail >= 0 && tail <= 2, `tail ${tail}`);
  assert.deepEqual(r.kept, r.truth.slice(0, r.kept.length));
  assert.ok(held > 0.2 * r.kept.length && held < 0.5 * r.kept.length, `held ${held}`);
});

/** The owner's meters on the PC's clock (R1): a conversion every 200.47 ms at SLOW, 0.235 % slow; MED taken as the
 * same share. */
const R1 = { SLOW: 200.47, MED: 100.235 };
/** Replies as in R1 (about 2 ms with spikes of 10 to 20 ms, the longest 146 and 352 ms in 25 minutes at 40 a second):
 * 3 % at 10 to 20 ms and one in 2000 at 40 to 200 ms. */
const r1Latency = (rand: () => number): number => {
  const u = rand();
  return u < 0.97 ? measuredLatency(rand) : u < 0.9995 ? 10 + 10 * rand() : 40 + 160 * rand();
};
/** One in 200 replies 40 to 200 ms late: ten times R1's worst. */
const spikyLatency = (rand: () => number): number => {
  const u = rand();
  return u < 0.97 ? measuredLatency(rand) : u < 0.995 ? 10 + 10 * rand() : 40 + 160 * rand();
};
/** A DAC's staircase as R1's meters read it: 10 s steps with noise of the last digits that repeats a reading about
 * one time in 20 (R1's own logs: 4.0 and 5.7 %), and a noise-free plateau of 1.6 s every 30 s. */
const r1Input = (t: number): number => {
  const level = 0.0971 * (Math.floor(t / 10000) % 64) - 3.1;
  return t % 30000 < 1600 ? level : level + 1e-7 * Math.floor(20 * hash(Math.round(t * 16)));
};

test('D45 (X1): R1\'s timing (a display tick of 95.24 ms, 200.47 ms conversions, 5 % equal readings, plateaus, late replies): one row per reading at SLOW, none twice', async (t) => {
  for (const [jitter, seed] of [[0, 41], [4, 43]] as const) {
    const r = await run({ rate: 'SLOW', input: r1Input, periodMs: { SLOW: R1.SLOW }, latency: r1Latency, split: 0, seed, displayJitterMs: jitter }, TEN_MINUTES);
    const equal = r.truth.reduce((n, x, i) => n + (i > 0 && x === r.truth[i - 1] ? 1 : 0), 0);
    const held = r.readings.filter((x) => x.kept === 'timeout').length;
    const tail = r.truth.length - r.kept.length;
    const d = diff(r.kept, r.truth);
    t.diagnostic(`SLOW, ticks ±${jitter} ms: ${r.truth.length} conversions (${(100 * equal / r.truth.length).toFixed(1)} % equal to the one before), ${r.kept.length} rows (${(100 * held / r.kept.length).toFixed(1)} % held), ${(r.kept.length / (r.readings[r.readings.length - 1].t - r.readings[0].t) * 1000).toFixed(3)} rows/s, missed ${d.missed}, extra ${d.extra}, swapped ${d.swapped}, relocks ${r.meter.stats.relocks}, period learnt ${r.meter.stats.periodMs.toFixed(3)} ms`);
    assert.equal(d.extra, 0, 'no reading written twice');
    assert.ok(tail >= 0 && tail <= 2 + d.missed, `tail ${tail}`);
    assert.ok(d.missed + d.swapped <= 0.005 * r.truth.length, `missed ${d.missed}, swapped ${d.swapped}`);
    assert.ok(Math.abs(r.meter.stats.periodMs - R1.SLOW) < 0.05, `period ${r.meter.stats.periodMs}`);
    assert.ok(Math.abs(held - equal) <= 0.005 * r.truth.length, `held ${held}, equal ${equal}`);
    assert.equal(r.meter.state?.held, false, 'HOLD is never guessed (D60)');
  }
});

test('D45 (X1): R1\'s timing at MED: one row per reading within 0.5 %; where a reading equals the one before, about one in six is written a row late (notes-X1.md)', async (t) => {
  const r = await run({ rate: 'MED', input: r1Input, periodMs: { MED: R1.MED }, latency: r1Latency, split: 0, seed: 47 }, TEN_MINUTES);
  const equal = r.truth.reduce((n, x, i) => n + (i > 0 && x === r.truth[i - 1] ? 1 : 0), 0);
  const d = diff(r.kept, r.truth);
  t.diagnostic(`MED: ${r.truth.length} conversions (${(100 * equal / r.truth.length).toFixed(1)} % equal to the one before), ${r.kept.length} rows, missed ${d.missed}, extra ${d.extra}, swapped ${d.swapped} (${(100 * d.swapped / r.truth.length).toFixed(2)} %), relocks ${r.meter.stats.relocks}, period ${r.meter.stats.periodMs.toFixed(3)} ms`);
  // At MED the window a change is seen in (the display's tick and a poll gap, over 115 ms) is longer than a period,
  // so a change seen just after its conversion also fits the one before it: when that one gave the same value, the
  // two cannot be told apart (notes-X1.md). The count stays right; such a reading is written in its neighbour's place.
  assert.ok(Math.abs(r.kept.length - r.truth.length) <= 0.005 * r.truth.length, `rows ${r.kept.length}`);
  assert.ok(d.extra <= 0.025 * r.truth.length && d.missed <= 0.025 * r.truth.length && d.swapped <= 0.01 * r.truth.length, `missed ${d.missed}, extra ${d.extra}, swapped ${d.swapped}`);
});

test('D45 (X1): ten times R1\'s late replies (one in 200 up to 200 ms) at SLOW, flat steps and single repeats: the row count, no reading twice', async (t) => {
  for (const [name, input] of [['repeats', dither], ['flat steps', (x: number) => (x < 4000 ? dither(x) : staircase(x))]] as const) {
    const r = await run({ rate: 'SLOW', input, periodMs: SLOW, seed: 31, latency: spikyLatency, split: 0 }, 300_000);
    const d = diff(r.kept, r.truth);
    t.diagnostic(`SLOW R1 latency, ${name}: ${r.truth.length} conversions, ${r.kept.length} kept, missed ${d.missed}, extra ${d.extra}, swapped ${d.swapped}, relocks ${r.meter.stats.relocks}, polls ${r.meter.stats.polls}`);
    const tail = r.truth.length - r.kept.length;
    assert.ok(tail >= 0 && tail <= 2, `${name} tail ${tail}`);
    // A reading that came and went while a reply was 200 ms late is kept with the value before it (D45): the count
    // stays, its value is lost.
    assert.equal(d.missed + d.extra, 0, name);
    assert.ok(d.swapped <= 0.002 * r.truth.length, `${name}: swapped ${d.swapped}`);
  }
});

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
      func: 'VOLT', conf: 'VOLT,4.0000000E+01', range: 40, autoRange: false, rate: 'SLOW', nullOn: true, nullValue: 4.41e-4, sensor: null, trigMode: 'AUTO',
      logging: false, held: false, errors: ['-113,"Undefined header"', '-410,"Query INTERRUPTED"'], settingsKey: 'VOLT|40|SLOW', t: 0,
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
  const real = r.sim.shown;
  r.sim.shown = () => 'OVERLOAD';
  await r.clock.advance(300);
  r.sim.shown = real;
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
  // The meter's own logging is read on its own every LOG_STATE_MS (D58).
  assert.equal(lines.filter((x) => x === 'DATA:LOG:STAT?').length, 1);
  assert.deepEqual(lines.filter((x) => x !== 'DATA:LOG:STAT?'), ['CONF?;ADCR?;TRIG:MODE?', 'VOLT:DC:RANG:AUTO?', 'VOLT:DC:NULL?', 'VOLT:DC:NULL:VAL?', 'SYST:ERR?']);
  assert.equal(r.events.filter((e) => e.kind === 'state').length, 1, 'nothing changed, nothing said');
  // The cadence barely moves: every conversion is a row through the refresh (the latest may not be on show yet).
  const made = r.sim.convT.length - r.first();
  assert.ok(r.readings.length === made || r.readings.length === made - 1, `${r.readings.length} rows, ${made} conversions`);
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


/** Review 3's probe: the rows against the conversions made from the first one shown, over a run of `ms`. */
async function probe(o: RigOptions, ms: number, during?: (r: ReturnType<typeof rig>) => Promise<void>) {
  const r = rig(o);
  await r.clock.run(r.meter.start());
  if (during !== undefined) await during(r);
  const left = 1_000_000.25 + ms - r.clock.now();
  if (left > 0) await r.clock.advance(left);
  await r.clock.run(r.meter.stop());
  const made = r.sim.convT.filter((x) => x <= r.clock.now()).length - r.first();
  return { ...r, made, rows: r.readings.length };
}

/** The longest time between two rows stamped at or after `from`. */
const longestGap = (readings: MeterReading[], from: number): number => {
  let worst = 0;
  for (let i = 1; i < readings.length; i++) if (readings[i - 1].t >= from) worst = Math.max(worst, readings[i].t - readings[i - 1].t);
  return worst;
};

test('D60 (X6): HOLD at the panel is never guessed: the frozen reading is written once per conversion, as it is shown, with no gap and held false', async (t) => {
  const p = await probe({ input: noisy, periodMs: { SLOW: R1.SLOW }, latency: r1Latency, split: 0 }, 50_000, async (r) => {
    await r.clock.advance(20_000);
    r.sim.set({ hold: true });
    const pressed = r.clock.now();
    await r.clock.advance(2500);
    // Finding 6 of review 3: nothing is held back, so a Stop or a Start of the logging in the middle of a run of
    // equal readings finds its rows on the right side of it.
    const since = r.readings.filter((x) => x.t > pressed).length;
    assert.ok(Math.abs(since - 2500 / R1.SLOW) <= 2, `${since} rows in the 2.5 s after the press`);
    await r.clock.advance(15_000);
    r.sim.set({ hold: false });
  });
  t.diagnostic(`HOLD for 17.5 s: ${p.rows} rows for ${p.made} conversions, longest time between rows ${longestGap(p.readings, 0).toFixed(1)} ms`);
  assert.ok(Math.abs(p.rows - p.made) <= 2, `${p.rows} rows, ${p.made} conversions`);
  assert.ok(longestGap(p.readings, 0) < 2 * R1.SLOW);
  assert.equal(p.meter.state?.held, false);
  assert.deepEqual(p.events.filter((e) => e.kind === 'gap').map((e) => (e.kind === 'gap' ? e.reason : '')), ['stop'], 'no gap but the stop');
  assert.ok(!p.events.some((e) => e.kind === 'state' && e.changed.includes('held')));
});

test('D60 (X6), review 3 findings 1 and 2: a reading unchanged for minutes after moving is written every conversion; so is one that changes every 4, 10 or 20 s, before or after a new range (the probe: rows equal conversions within 0.5 %)', async (t) => {
  const T0 = 1_020_000;
  // Noise for 20 s, then still for five minutes.
  const still = await probe({ input: (x) => (x < T0 ? noisy(x) : -5.5), latency: 2, split: 0, periodMs: { SLOW: R1.SLOW } }, 320_000);
  t.diagnostic(`still for 300 s after moving: ${still.rows} rows for ${still.made} conversions, longest time between rows ${longestGap(still.readings, T0).toFixed(1)} ms`);
  assert.ok(Math.abs(still.rows - still.made) <= 2, `${still.rows} rows, ${still.made} conversions`);
  assert.ok(longestGap(still.readings, T0) < 2 * R1.SLOW, 'a row every conversion');
  // (1) Noise for 20 s, then a reading that changes every 4 s (10 s, 2 s) for 300 s.
  for (const every of [4000, 10_000, 2000]) {
    const p = await probe({ input: (x) => (x < T0 ? noisy(x) : 1.25 + 1e-6 * Math.floor((x - T0) / every)), latency: 2, split: 0, periodMs: { SLOW: R1.SLOW } }, 320_000);
    t.diagnostic(`(1) every ${every / 1000} s: ${p.rows} rows for ${p.made} conversions`);
    assert.ok(Math.abs(p.rows - p.made) <= 0.005 * p.made, `${p.rows} rows, ${p.made} conversions`);
    assert.ok(longestGap(p.readings, T0) < 2 * R1.SLOW);
  }
  // (2) Noise on 40 V for 20 s, then the range changed and a reading that changes every 20 s.
  const p = await probe({ input: (x) => (x < T0 ? noisy(x) : 1.25 + 1e-6 * Math.floor((x - T0) / 20_000)), latency: 2, split: 0, periodMs: { SLOW: R1.SLOW } }, 320_000, async (r) => {
    await r.clock.advance(T0 - r.clock.now());
    r.sim.set({ range: 400 });
  });
  const settings = p.events.filter((e) => e.kind === 'state' && e.changed.includes('range'));
  t.diagnostic(`(2) range changed, every 20 s: ${p.rows} rows for ${p.made} conversions, the new range read after ${settings.map((e) => Math.round(e.t - T0)).join(', ')} ms`);
  assert.equal(settings.length, 1);
  assert.ok(Math.abs(p.rows - p.made) <= 0.005 * p.made, `${p.rows} rows, ${p.made} conversions`);
});

test('runs of equal readings as long as R1\'s natural ones on a moving input: every run kept as it was made', async (t) => {
  const runs = (x: number): number => -2 + 1e-7 * Math.floor(20 * hash(Math.floor(x / 200.47 / (1 + Math.floor(14 * hash(Math.floor(x / 2806)))))));
  const r = await run({ rate: 'SLOW', input: runs, periodMs: { SLOW: R1.SLOW }, latency: r1Latency, split: 0, seed: 5 }, 120_000);
  const longest = r.truth.reduce((m, x, i, a) => { let n = 1; while (i - n >= 0 && a[i - n] === x) n++; return Math.max(m, n); }, 0);
  const d = diff(r.kept, r.truth);
  t.diagnostic(`runs up to ${longest} readings: ${r.truth.length} conversions, ${r.kept.length} rows, missed ${d.missed}, extra ${d.extra}, swapped ${d.swapped}`);
  assert.ok(longest >= 10, `longest ${longest}`);
  assert.equal(d.missed + d.extra + d.swapped, 0);
});

test('X6, review 3 finding 4: missed answers keep the count (the conversions they hid are written with the value before), also while the meter is busy with its own log', async (t) => {
  // Two FETC? lost in a minute, every reading new.
  const lost = await probe({ input: noisy, latency: 2, split: 0, periodMs: { SLOW: R1.SLOW } }, 60_000, async (r) => {
    // Each a FETC? and then the DATA:LOG:STAT? that asks why: about 2 s, ten conversions, not seen.
    const real = r.sim.command.bind(r.sim);
    let lose: string[] = [];
    r.sim.command = (line, time) => (lose.length > 0 && line === lose[0] ? (lose.shift(), null) : real(line, time));
    for (const at of [20_000, 40_000]) {
      await r.clock.advance(1_000_000.25 + at - r.clock.now());
      lose = ['FETC?', 'DATA:LOG:STAT?'];
    }
  });
  const faults = lost.events.filter((e) => e.kind === 'fault');
  t.diagnostic(`two missed answers: ${lost.rows} rows for ${lost.made} conversions, ${lost.meter.stats.carried} carried, faults ${faults.length}`);
  assert.equal(faults.length, 2);
  assert.ok(Math.abs(lost.rows - lost.made) <= 1, `${lost.rows} rows, ${lost.made} conversions`);
  assert.ok(lost.meter.stats.carried >= 12, `carried ${lost.meter.stats.carried}`);
  // The meter busy for 350 ms while its own log starts and stops (as in the F3 test below).
  const busy = await probe({ input: noisy, latency: 2, split: 0, periodMs: { SLOW: R1.SLOW }, logBusyMs: 350 }, 60_000, async (r) => {
    await r.clock.advance(20_500);
    r.sim.set({ logging: true });
    await r.clock.advance(20_000);
    r.sim.set({ logging: false });
  });
  t.diagnostic(`busy twice for 350 ms: ${busy.rows} rows for ${busy.made} conversions, ${busy.meter.stats.carried} carried, faults ${busy.meter.stats.faults}`);
  assert.ok(busy.meter.stats.faults >= 1 && busy.events.filter((e) => e.kind === 'fault' && e.fatal).length === 0);
  assert.ok(Math.abs(busy.rows - busy.made) <= 1, `${busy.rows} rows, ${busy.made} conversions`);
});

test('R3: a held-up page (4.3 s, as the overnight run\'s at 02:24) keeps the count, and the rows of the hold-up are stamped a conversion apart, also when a reply waited through it', async (t) => {
  for (const inFlight of [true, false]) {
    let armed = false;
    const r = await probe({ input: noisy, latency: 2, split: 0, periodMs: { SLOW: R1.SLOW } }, 60_000, async (x) => {
      await x.clock.advance(20_000);
      if (inFlight) {
        // Held up just after a FETC? whose answer is a new value went out: that reply waits through the hold-up and
        // comes first after it (meter A at 02:24:46).
        const real = x.sim.command.bind(x.sim);
        let before: string | null = null;
        x.sim.command = (line, time) => {
          const reply = real(line, time);
          if (line === 'FETC?' && !armed) {
            if (time >= 1_000_000.25 + 20_000 && before !== null && reply !== before) armed = true;
            before = reply;
          }
          return reply;
        };
        while (!armed) await x.clock.advance(1);
      }
      await x.clock.stall(4300);
    });
    const rows = r.readings;
    let same = 1;
    let most = 1;
    let back = 0;
    for (let i = 1; i < rows.length; i++) {
      same = rows[i].t === rows[i - 1].t ? same + 1 : 1;
      most = Math.max(most, same);
      if (rows[i].t < rows[i - 1].t) back++;
    }
    const gap = longestGap(rows, 0);
    t.diagnostic(`${inFlight ? 'a reply waiting' : 'no reply waiting'}: ${r.rows} rows for ${r.made} conversions, longest gap ${gap.toFixed(0)} ms, at most ${most} rows on one stamp, faults ${r.meter.stats.faults}`);
    assert.ok(Math.abs(r.rows - r.made) <= 1, `${r.rows} rows, ${r.made} conversions`);
    // The trace: one `late` fault, not fatal, not counted towards the three that end polling.
    const late = r.events.filter((e) => e.kind === 'fault' && e.code === 'late');
    assert.equal(late.length, 1, `late faults ${late.length}`);
    assert.ok(late[0].kind === 'fault' && !late[0].fatal && /held up for 4\.\d s/.test(late[0].message), late[0].kind === 'fault' ? late[0].message : '');
    assert.equal(r.meter.stats.faults, 0);
    assert.equal(r.meter.stats.heldUp, 1);
    assert.ok(r.meter.stats.carried >= 19, `carried ${r.meter.stats.carried}`);
    assert.equal(back, 0, 'stamps never go back');
    assert.ok(most <= 2, `${most} rows on one stamp`);
    assert.ok(gap < 2.5 * R1.SLOW, `longest gap ${gap} ms`);
    // The late reply teaches nothing about the lag a held reading's stamp gets (it would move them by 4 s / 16).
    const delay = (r.meter as unknown as { delay: number }).delay;
    assert.ok(delay < 150, `lag learnt ${delay} ms`);
  }
});

test('F3 (D58): the meter\'s own logging is read every LOG_STATE_MS while polling; a change is a state event', async () => {
  const r = rig({ input: noisy, latency: 2, split: 0 });
  await r.clock.run(r.meter.start());
  await r.clock.advance(5000);
  assert.equal(r.meter.state?.logging, false);
  r.sim.set({ logging: true });
  const at = r.clock.now();
  await r.clock.advance(LOG_STATE_MS + 100);
  const change = r.events.find((e) => e.kind === 'state' && e.changed.includes('logging'));
  assert.ok(change?.kind === 'state' && change.state.logging === true && change.changed.length === 1);
  assert.ok(change.t - at <= LOG_STATE_MS + 50, `seen after ${change.t - at} ms`);
  assert.equal(change.state.settingsKey, change.previous?.settingsKey, 'the same file goes on');
  const checks = r.sim.log.filter((x) => x === 'DATA:LOG:STAT?').length;
  await r.clock.advance(10 * LOG_STATE_MS);
  assert.equal(r.sim.log.filter((x) => x === 'DATA:LOG:STAT?').length - checks, 10);
  // Paused, nothing is sent: no check either.
  await r.clock.run(r.meter.pause());
  const sent = r.sim.log.length;
  await r.clock.advance(5 * LOG_STATE_MS);
  assert.equal(r.sim.log.length, sent);
  await r.clock.run(r.meter.stop());
});

test('F3, D61 (X6): a FETC? not answered while the meter starts or stops its own log is a missed answer like any other, the fact noted; other timeouts have no note', async (t) => {
  const r = rig({ input: noisy, latency: 2, split: 0, logBusyMs: 350 });
  await r.clock.run(r.meter.start());
  // Away from the periodic check, so that a poll is what the busy meter loses.
  await r.clock.advance(4 * LOG_STATE_MS + 500 - (r.clock.now() - 1_000_000.25));
  r.sim.set({ logging: true });
  await r.clock.advance(3000);
  const missed = r.events.filter((e) => e.kind === 'fault');
  t.diagnostic(JSON.stringify(missed));
  assert.equal(missed.length, 1);
  assert.ok(missed[0].kind === 'fault' && missed[0].code === 'timeout' && !missed[0].fatal && missed[0].command === 'FETC?' && /^came (as|\d+\.\d s after) the meter's own logging started/.test(missed[0].note ?? ''), JSON.stringify(missed[0]));
  assert.deepEqual([r.meter.stats.faults, r.meter.state?.logging], [1, true]);
  assert.ok(r.session.counters.timeouts >= 1);
  const kept = r.readings.length;
  await r.clock.advance(2000);
  assert.ok(r.readings.length > kept + 8, 'polling goes on');
  // Stopping it, again.
  r.sim.set({ logging: false });
  await r.clock.advance(3000);
  assert.deepEqual(r.events.filter((e) => e.kind === 'fault').map((e) => (e.kind === 'fault' ? /own logging (\w+)/.exec(e.note ?? '')?.[1] : '')), ['started', 'stopped']);
  // Long after the change, a lost reply is a fault as before.
  await r.clock.advance(BUSY_WINDOW_MS + 1000);
  const real = r.sim.command.bind(r.sim);
  let lose = 1;
  r.sim.command = (line, time) => (line === 'FETC?' && lose-- > 0 ? null : real(line, time));
  await r.clock.advance(3000);
  assert.deepEqual(r.events.filter((e) => e.kind === 'fault').slice(2).map((e) => (e.kind === 'fault' ? [e.code, e.fatal, e.note] : [])), [['timeout', false, undefined]]);
  assert.equal(r.meter.polling, true);
  await r.clock.run(r.meter.stop());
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

