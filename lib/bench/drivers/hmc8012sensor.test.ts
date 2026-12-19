// BL566a: the HMC8012's SENSOR set-up and SENSOR? (docs/bench/notes-BL566-R0.md D-S1 to D-S5), against the replies
// measured on 2026-12-18 (docs/bench/hmc8012.md "SENSOR, temperature with a PT100").
import test from 'node:test';
import assert from 'node:assert/strict';

import { FakeClock } from '../clock';
import { ScpiSession } from '../scpi/session';
import { SimHmc8012, simSensor } from '../sim/hmc8012';
import { SimTransport } from '../transport/sim';
import type { MeterEvent, MeterReading, MeterState } from './hmc8012';
import { Hmc8012, HMC8012_POLICY } from './hmc8012';
import { isTempConf, sameSensor, SENSOR_TEXT, sensorHoldMs, sensorKey, sensorOf, SensorWatch, stateLine, tempAscii, tempUnit, zeroIn } from './hmc8012sensor';
import { meterNotes } from '../worker/diagnostics';
import { meterStateText } from '../log/events';
import { meterUnit, unitOf } from '../view/format';

interface Rig {
  clock: FakeClock;
  sim: SimHmc8012;
  meter: Hmc8012;
  readings: MeterReading[];
  events: MeterEvent[];
}

function rig(o: { refreshMs?: number; input?: (t: number) => number } = {}): Rig {
  const clock = new FakeClock(1_000_000.25);
  const sim = new SimHmc8012(clock, { input: o.input ?? (() => 22.8) });
  const link = new SimTransport(clock, sim, { latency: 2, seed: 7, split: 0 });
  const session = new ScpiSession(link, { clock, policy: HMC8012_POLICY });
  const readings: MeterReading[] = [];
  const events: MeterEvent[] = [];
  const meter = new Hmc8012(session, { clock, refreshMs: o.refreshMs, onReading: (r) => readings.push(r), onEvent: (e) => events.push(e) });
  return { clock, sim, meter, readings, events };
}

/** The meter set at the panel, then on for a second before it is connected (its first conversion made). */
async function settled(r: Rig, change: Parameters<SimHmc8012['set']>[0]): Promise<void> {
  r.sim.set(change);
  await r.clock.advance(1000);
}

const sensorEvents = (r: Rig) => r.events.filter((e): e is Extract<MeterEvent, { kind: 'sensor' }> => e.kind === 'sensor');
const states = (r: Rig) => r.events.filter((e): e is Extract<MeterEvent, { kind: 'state' }> => e.kind === 'state');

// --- the replies read ----------------------------------------------------------------------------------------------

test('BL566a: CONF? and UNIT:TEMP? as measured give PT type, wires and unit; the log files\' ASCII units', () => {
  assert.deepEqual(sensorOf('TEMP, PT100, RTD', 'C'), { pt: 'PT100', wires: 2, unit: 'C' });
  assert.deepEqual(sensorOf('TEMP, PT100, FRTD', 'F'), { pt: 'PT100', wires: 4, unit: 'F' });
  assert.deepEqual(sensorOf('TEMP, PT1000, RTD', 'K'), { pt: 'PT1000', wires: 2, unit: 'K' });
  assert.deepEqual(sensorOf('TEMP, NI120, XYZ', 'C'), { pt: 'NI120', wires: 2, unit: 'C' }, 'an unknown word is kept');
  assert.deepEqual([tempUnit('C'), tempUnit('F'), tempUnit('K\n'), tempUnit('"F"'), tempUnit('CEL'), tempUnit('')], ['C', 'F', 'K', 'F', 'C', 'C']);
  assert.deepEqual([isTempConf('TEMP, PT100, RTD'), isTempConf('VOLT,4.0000000E+01'), isTempConf('TEMP')], [true, false, true]);
  assert.deepEqual([zeroIn('C'), zeroIn('F'), zeroIn('K')], [0, 32, 273.15]);
  assert.deepEqual([tempAscii('C'), tempAscii('F'), tempAscii('K')], ['degC', 'degF', 'K']);
  assert.equal(sensorKey({ pt: 'PT100', wires: 4, unit: 'F' }), '|PT100|4|F');
  assert.ok(sameSensor(null, undefined));
  assert.ok(!sameSensor(null, { pt: 'PT100', wires: 2, unit: 'C' }));
  assert.ok(!sameSensor({ pt: 'PT100', wires: 2, unit: 'C' }, { pt: 'PT100', wires: 2, unit: 'F' }));
  assert.equal(stateLine('TEMP, PT100, RTD'), 'CONF?;ADCR?;TRIG:MODE?;:UNIT:TEMP?');
  assert.equal(stateLine('VOLT,4.0000000E+01'), 'CONF?;ADCR?;TRIG:MODE?');
  assert.deepEqual([sensorHoldMs(200), sensorHoldMs(97), sensorHoldMs(500)], [1000, 1000, 1500]);
});

test('BL566a (D-S3): the unit shown is the unit the meter is set to, °C while unknown; other functions as before', () => {
  assert.equal(meterUnit({ func: 'SENS', sensor: { unit: 'F' } }), '°F');
  assert.equal(meterUnit({ func: 'SENS', sensor: { unit: 'K' } }), 'K');
  assert.equal(meterUnit({ func: 'SENS', sensor: { unit: 'C' } }), '°C');
  assert.equal(meterUnit({ func: 'SENS', sensor: null }), '°C');
  assert.equal(meterUnit({ func: 'VOLT', sensor: null }), 'V');
  assert.equal(meterUnit({ func: 'RES' }), unitOf('RES'));
  assert.equal(meterUnit(null), '');
});

// --- the SENSOR? watch ---------------------------------------------------------------------------------------------

test('BL566a (D-S4): the watch asks the count only for 0 °C in the unit, at most one out and one per gap, and decides by the count', () => {
  const w = new SensorWatch('K', 1000, 200);
  // Not 0 °C: nothing asked.
  assert.equal(w.reading(Number('2.95950012E+02'), 0), false);
  // 0 °C in kelvin as the meter prints it.
  assert.equal(w.reading(Number('2.73149994E+02'), 10), true);
  assert.equal(w.reading(Number('2.73149994E+02'), 50), false, 'one out at most');
  assert.equal(w.counted(71, 60), null);
  assert.equal(w.reading(273.15, 100), false, 'one per gap');
  assert.equal(w.reading(273.15, 210), true);
  assert.equal(w.counted(71, 220), null);
  assert.equal(w.reading(273.15, 1050), true);
  assert.equal(w.counted(71, 1061), 'start', 'stood still for 1 s');
  assert.ok(w.invalid);
  assert.equal(w.reading(273.15, 1300), true);
  assert.equal(w.counted(71, 1310), null, 'one event, not one a reading');
  // A count that fell (a setting changed) starts the watch again; the state stays until the count says otherwise.
  assert.equal(w.reading(273.15, 1600), true);
  assert.equal(w.counted(3, 1610), null);
  assert.ok(w.invalid);
  // A count that rises: the 0 °C is real.
  assert.equal(w.reading(273.15, 1900), true);
  assert.equal(w.counted(5, 1910), 'end');
  assert.ok(!w.invalid);
  // Another value ends it at once without a question.
  const v = new SensorWatch('F', 1000, 200);
  v.reading(32, 0);
  v.counted(10, 0);
  v.reading(32, 1100);
  assert.equal(v.counted(10, 1100), 'start');
  assert.equal(v.reading(Number('7.30400009E+01'), 1200), 'end');
  assert.equal(v.reading(Number('7.30400009E+01'), 1500), false);
  // A count that rose before the hold went by never starts it; neither does a reply that is no number.
  const c = new SensorWatch('C', 1000, 200);
  c.reading(0, 0);
  c.counted(5041, 0);
  c.reading(0, 300);
  assert.equal(c.counted(Number.NaN, 300), null);
  c.reading(0, 600);
  assert.equal(c.counted(5044, 600), null);
  c.reading(0, 1700);
  assert.equal(c.counted(5050, 1700), null);
  assert.ok(!c.invalid);
  assert.ok(c.isZero(0.009) && c.isZero(-0.01) && !c.isZero(0.1));
});

// --- the simulator ---------------------------------------------------------------------------------------------------

test('BL566a: the simulator answers SENSOR as measured: CONF?, UNIT:TEMP, the transducer, the null, FETC? in the unit, the compound rule', async () => {
  const clock = new FakeClock(1000);
  const sim = new SimHmc8012(clock, { input: () => 23.2 });
  const q = (line: string): string | null => sim.command(line, clock.now());
  sim.set({ func: 'SENS' });
  assert.equal(q('CONF?'), '"TEMP, PT100, RTD"');
  assert.equal(q('CONF?;ADCR?;TRIG:MODE?;:UNIT:TEMP?'), '"TEMP, PT100, RTD";SLOW;AUTO;C');
  // Without the colon UNIT:TEMP? is TRIG:UNIT:TEMP?.
  assert.equal(q('CONF?;ADCR?;TRIG:MODE?;UNIT:TEMP?'), '"TEMP, PT100, RTD";SLOW;AUTO');
  assert.equal(q('SYST:ERR?'), '-113,"Undefined header"');
  assert.equal(q('CONF?;:TEMP:TRAN:TYPE?;:UNIT:TEMP?;:TEMP:NULL?;:TEMP:NULL:VAL?'), '"TEMP, PT100, RTD";RTD;C;0;0.0E+00');
  assert.equal(q('TEMP:TRAN:RTD:TYPE?'), 'PT100');
  assert.equal(q('TEMP:TRAN:FRTD:TYPE?'), 'PT100');
  await clock.advance(1000);
  assert.equal(q('FETC?'), '2.32000008E+01');
  // FETC? and the count work with or without the colon (FETC is at the root).
  assert.match(q('FETC?;CALC:AVER:COUN?') ?? '', /^2\.32000008E\+01;\d+$/);
  assert.match(q('FETC?;:CALC:AVER:COUN?') ?? '', /^2\.32000008E\+01;\d+$/);
  for (const bad of ['UNIT:TEMP FAR', 'UNIT:TEMP KELV', 'UNIT:TEMP CEL', 'TEMP:TRAN:RTD:TYPE PT200']) {
    assert.equal(q(bad), null);
    assert.equal(q('SYST:ERR?'), '-101,"Invalid character"', bad);
  }
  // °F and K as the meter prints them (22.8 °C: 73.04 °F, 295.95 K).
  sim.input = () => 22.8;
  q('UNIT:TEMP F');
  assert.equal(q('UNIT:TEMP?'), 'F');
  await clock.advance(1000);
  assert.equal(q('FETC?'), '7.30400009E+01');
  q('UNIT:TEMP K');
  await clock.advance(1000);
  assert.equal(q('FETC?'), '2.95950012E+02');
  q('TEMP:TRAN:TYPE FRTD');
  assert.equal(q('CONF?'), '"TEMP, PT100, FRTD"');
  assert.equal(q('TEMP:TRAN:TYPE?'), 'FRTD');
  assert.equal(q('SYST:ERR?'), '0,"No error"');
});

test('BL566a: SENSOR? in the simulator: 4W on a 2-wire sensor, or PT1000 on a PT100, reads 0 °C in the unit and the count stops', async () => {
  const clock = new FakeClock(1000);
  const sim = new SimHmc8012(clock, { input: () => 22.8 });
  const q = (line: string): string => sim.command(line, clock.now()) ?? '';
  const after = (ms: number): Promise<void> => clock.advance(ms);
  sim.set({ func: 'SENS' });
  await after(1000);
  const a = Number(q('CALC:AVER:COUN?'));
  await after(1000);
  assert.equal(Number(q('CALC:AVER:COUN?')) - a, 5, 'one a conversion at SLOW');
  for (const [unit, zero] of [['C', '0.00000000E+00'], ['F', '3.20000000E+01'], ['K', '2.73149994E+02']] as const) {
    sim.set({ unit, wires: 4 });
    await after(500);
    assert.equal(q('FETC?'), zero, unit);
    const n = q('CALC:AVER:COUN?');
    await after(3000);
    assert.equal(q('CALC:AVER:COUN?'), n, 'the count stops');
    sim.set({ wires: 2 });
  }
  sim.set({ unit: 'C', pt: 'PT1000' });
  await after(500);
  assert.equal(q('FETC?'), '0.00000000E+00');
  sim.set({ pt: 'PT100' });
  await after(500);
  assert.equal(q('FETC?'), '2.27999992E+01');
  // The helper the browser checks of BL566b use.
  const f = new SimHmc8012(clock);
  simSensor(f, 'F');
  const bad = new SimHmc8012(clock);
  simSensor(bad, 'invalid');
  assert.deepEqual([f.func, f.unit, f.wires, f.sensorBad, bad.func, bad.wires, bad.sensorBad], ['SENS', 'F', 2, false, 'SENS', 4, true]);
});

// --- the driver ------------------------------------------------------------------------------------------------------

test('BL566a (D-S1): on DC V nothing of SENSOR is ever sent, polling and refreshing for a minute', async () => {
  const r = rig({ refreshMs: 2000, input: () => 1.5 });
  await r.clock.run(r.meter.start());
  await r.clock.advance(60_000);
  await r.clock.run(r.meter.stop());
  assert.ok(r.readings.length > 290);
  assert.ok(!r.sim.log.some((l) => /UNIT|TEMP|AVER/.test(l)), r.sim.log.filter((l) => /UNIT|TEMP|AVER/.test(l)).join(' '));
  assert.equal(r.meter.state?.sensor, null);
  assert.equal(r.meter.state?.settingsKey, 'VOLT|40|SLOW');
});

test('BL566a (D-S1, D-S2): a meter on SENS: the set-up and null on connect, the unit with every state poll, a change at the panel a new settingsKey', async () => {
  const r = rig({ refreshMs: 2000 });
  await settled(r, { func: 'SENS', unit: 'F' });
  const p = r.meter.readState();
  await r.clock.advance(200);
  const s = await p;
  assert.deepEqual(
    { ...s, t: 0 },
    {
      func: 'SENS', conf: 'TEMP, PT100, RTD', range: null, autoRange: null, rate: 'SLOW', nullOn: false, nullValue: 0, sensor: { pt: 'PT100', wires: 2, unit: 'F' },
      trigMode: 'AUTO', logging: false, held: false, errors: [], settingsKey: 'SENS||SLOW|PT100|2|F', t: 0,
    } satisfies MeterState,
  );
  assert.deepEqual(r.sim.log, ['SYST:ERR?', 'FUNC?', 'CONF?', 'ADCR?', 'TRIG:MODE?', 'UNIT:TEMP?;:TEMP:NULL?;:TEMP:NULL:VAL?', 'DATA:LOG:STAT?']);
  await r.clock.run(r.meter.start());
  const from = r.sim.log.length;
  await r.clock.advance(5000);
  const lines = r.sim.log.slice(from).filter((l) => l !== 'FETC?' && l !== 'DATA:LOG:STAT?' && l !== 'CALC:AVER:COUN?');
  assert.deepEqual(lines.slice(0, 3), ['CONF?;ADCR?;TRIG:MODE?;:UNIT:TEMP?', 'TEMP:NULL?;:TEMP:NULL:VAL?', 'SYST:ERR?']);
  assert.ok(!r.sim.log.includes('CALC:AVER:COUN?'), 'a valid reading costs nothing more');
  assert.ok(r.readings.every((x) => x.text === '7.30400009E+01' && x.value === 73.0400009));
  // The visitor sets K, then 4W on the 2-wire sensor, then the null on, at the panel.
  r.sim.set({ unit: 'K' });
  await r.clock.advance(2500);
  let last = states(r)[states(r).length - 1];
  assert.deepEqual(last.changed, ['sensor']);
  assert.equal(last.state.settingsKey, 'SENS||SLOW|PT100|2|K');
  assert.equal(r.readings[r.readings.length - 1].text, '2.95950012E+02');
  r.sim.set({ tempNullOn: true, tempNullValue: 295.9 });
  await r.clock.advance(2500);
  last = states(r)[states(r).length - 1];
  assert.deepEqual(last.changed, ['nullOn', 'nullValue']);
  assert.equal(last.state.settingsKey, 'SENS||SLOW|PT100|2|K', 'the null starts no new file, as on DC V');
  r.sim.set({ pt: 'PT500' });
  await r.clock.advance(2500);
  last = states(r)[states(r).length - 1];
  assert.equal(last.state.settingsKey, 'SENS||SLOW|PT500|2|K');
  assert.deepEqual(r.sim.errors, []);
  await r.clock.run(r.meter.stop());
});

test('BL566a (D-S1): DC V to SENS while polling asks the unit at once in the same state poll; back to DC V asks it no more', async () => {
  const r = rig({ refreshMs: 2000 });
  await r.clock.run(r.meter.start());
  await r.clock.advance(3000);
  r.sim.set({ func: 'SENS', unit: 'F', wires: 4, sensorWires: 4 });
  const from = r.sim.log.length;
  await r.clock.advance(2100);
  const asked = r.sim.log.slice(from).filter((l) => l !== 'FETC?' && l !== 'DATA:LOG:STAT?');
  assert.deepEqual(asked.slice(0, 3), ['CONF?;ADCR?;TRIG:MODE?', 'UNIT:TEMP?;:TEMP:NULL?;:TEMP:NULL:VAL?', 'SYST:ERR?']);
  const st = states(r);
  assert.deepEqual(st[st.length - 1].state.sensor, { pt: 'PT100', wires: 4, unit: 'F' });
  assert.deepEqual(st[st.length - 1].changed, ['func', 'range', 'autoRange', 'sensor']);
  r.sim.set({ func: 'VOLT' });
  const back = r.sim.log.length;
  await r.clock.advance(6000);
  const later = r.sim.log.slice(back).filter((l) => l.startsWith('CONF?'));
  // The poll after the switch still asks the unit (the last CONF? was SENSOR's); none after.
  assert.equal(later[0], 'CONF?;ADCR?;TRIG:MODE?;:UNIT:TEMP?');
  assert.ok(later.slice(1).every((l) => l === 'CONF?;ADCR?;TRIG:MODE?'), later.join(' | '));
  assert.ok(later.length >= 2);
  assert.equal(r.meter.state?.sensor, null);
  assert.ok(!r.sim.log.slice(back).some((l) => /TEMP:NULL|AVER/.test(l)));
  await r.clock.run(r.meter.stop());
});

/** Rows equal conversions from the first reading on (the tracker's own measure, as hmc8012.test.ts). */
function rowsMatch(r: Rig): void {
  const n = r.readings.length;
  const made = r.sim.convT.filter((t) => t <= r.readings[n - 1].t).length - r.sim.convT.findIndex((t) => t >= r.readings[0].t - 400);
  assert.ok(Math.abs(n - made) <= 2, `${n} rows, ${made} conversions`);
}

test('BL566a (D-S4): SENSOR? (4W on a 2-wire PT100, in °F): after the count stood still for 1 s the readings are SENSOR? and NaN, one event each way, the rows still one per conversion', async () => {
  const r = rig({ refreshMs: 10_000 });
  await settled(r, { func: 'SENS', unit: 'F', wires: 4 });
  await r.clock.run(r.meter.start());
  await r.clock.advance(6000);
  let se = sensorEvents(r);
  assert.equal(se.length, 1);
  assert.equal(se[0].invalid, true);
  assert.equal(se[0].text, '3.20000000E+01');
  const t0 = se[0].t;
  assert.ok(t0 - r.readings[0].t >= 1000 && t0 - r.readings[0].t < 1700, `${t0 - r.readings[0].t} ms`);
  const before = r.readings.filter((x) => x.t < t0 - 250);
  const after = r.readings.filter((x) => x.t > t0 + 250);
  assert.ok(before.every((x) => x.text === '3.20000000E+01' && x.value === 32), 'before the count said so: a plain 32 °F');
  assert.ok(after.length > 20 && after.every((x) => x.text === SENSOR_TEXT && Number.isNaN(x.value)));
  // At most one count question a conversion, and only while the reading is 0 °C.
  const counts = r.sim.log.filter((l) => l === 'CALC:AVER:COUN?').length;
  assert.ok(counts >= 20 && counts <= 31, `${counts} count questions in 6 s`);
  rowsMatch(r);
  // The visitor sets 2W: valid readings again, one event.
  r.sim.set({ wires: 2 });
  await r.clock.advance(1000);
  const askedAt = r.sim.log.length;
  await r.clock.advance(11_000);
  se = sensorEvents(r);
  assert.deepEqual(se.map((e) => e.invalid), [true, false]);
  assert.equal(se[1].text, '7.30400009E+01');
  assert.ok(!r.sim.log.slice(askedAt).includes('CALC:AVER:COUN?'));
  assert.equal(r.readings[r.readings.length - 1].text, '7.30400009E+01');
  // The refresh saw 2W: a new set-up, and no second end.
  assert.equal(r.meter.state?.settingsKey, 'SENS||SLOW|PT100|2|F');
  await r.clock.run(r.meter.stop());
});

test('BL566a (D-S4): a real 0 °C (the count rises) is never SENSOR?, and the count questions leave the rows one per conversion', async () => {
  const r = rig({ input: () => 0.02 });
  await settled(r, { func: 'SENS' });
  await r.clock.run(r.meter.start());
  await r.clock.advance(20_000);
  await r.clock.run(r.meter.stop());
  assert.deepEqual(sensorEvents(r), []);
  assert.ok(r.readings.every((x) => x.text === '0.00000000E+00' && x.value === 0));
  assert.ok(r.sim.log.filter((l) => l === 'CALC:AVER:COUN?').length > 50);
  rowsMatch(r);
});

test('BL566a (D-S4): with L1\'s interval polling, SENSOR? is found from the second reading at 0 °C on; a settings change ends it', async () => {
  const r = rig({ refreshMs: 60_000 });
  await settled(r, { func: 'SENS', unit: 'K', pt: 'PT1000' });
  await r.clock.run(r.meter.start());
  r.meter.setEvery(2000);
  await r.clock.advance(12_000);
  const se = sensorEvents(r);
  assert.equal(se.length, 1);
  assert.equal(se[0].text, '2.73149994E+02');
  const tail = r.readings.filter((x) => x.t > se[0].t);
  assert.ok(tail.length >= 3 && tail.every((x) => x.text === SENSOR_TEXT));
  // One count question per interval reading.
  const counts = r.sim.log.filter((l) => l === 'CALC:AVER:COUN?').length;
  assert.ok(counts >= 5 && counts <= 8, `${counts}`);
  // PT100 set: the next state poll (due within half an interval) is a new set-up and ends it.
  r.sim.set({ pt: 'PT100' });
  await r.clock.run(r.meter.readState());
  const end = sensorEvents(r)[1];
  assert.deepEqual([end.invalid, end.text, end.count], [false, '', null]);
  await r.clock.run(r.meter.stop());
});

// --- what the files and notes say ---------------------------------------------------------------------------------

test('BL566a (D-S5): the events file\'s state line names the set-up on SENS only; the diagnostics warn once and note the end', () => {
  const base: MeterState = {
    func: 'SENS', conf: 'TEMP, PT100, RTD', range: null, autoRange: null, rate: 'SLOW', nullOn: false, nullValue: 0, sensor: { pt: 'PT100', wires: 2, unit: 'F' },
    trigMode: 'AUTO', logging: false, held: false, errors: [], settingsKey: 'SENS||SLOW|PT100|2|F', t: 0,
  };
  assert.equal(meterStateText(base), 'func=SENS; conf=TEMP, PT100, RTD; sensor=PT100; wires=2; unit=F; range=?; autoRange=?; rate=SLOW; null=off; nullValue=0; trigMode=AUTO; logging=?; errors=0'.replace('logging=?', 'logging=off'));
  assert.ok(!meterStateText({ ...base, func: 'VOLT', sensor: null }).includes('sensor='));
  const start = meterNotes({ kind: 'sensor', t: 5, invalid: true, text: '3.20000000E+01', count: 71 });
  assert.equal(start.length, 1);
  assert.equal(start[0].kind, 'fault');
  assert.match(start[0].message, /^SENSOR\? on the meter/);
  assert.equal(start[0].raw, 'FETC? 3.20000000E+01; CALC:AVER:COUN? 71');
  const end = meterNotes({ kind: 'sensor', t: 6, invalid: false, text: '', count: null });
  assert.deepEqual(end.map((n) => n.kind), ['settings']);
});

test('BL566: HOLD at a real 0 °C (the count rose, then stopped) is not SENSOR?', () => {
  // HOLD at the panel freezes FETC? and stops the count, measured 2026-12-18 (hmc8012.md "SENSOR").
  const w = new SensorWatch('C', 1000, 200);
  w.reading(0, 0);
  assert.equal(w.counted(484, 0), null);
  w.reading(0, 300);
  assert.equal(w.counted(487, 300), null, 'the count rose: a real 0');
  for (let t = 600; t <= 30_000; t += 300) {
    if (w.reading(0, t) === true) assert.equal(w.counted(487, t + 5), null, `held at ${t} ms`);
  }
  assert.ok(!w.invalid);
  // A reset (Reset at the panel) watches again: a count that then stands still is SENSOR? again.
  w.reading(0, 30_300);
  assert.equal(w.counted(0, 30_305), null);
  w.reading(0, 31_400);
  assert.equal(w.counted(0, 31_405), 'start');
  // A value that is not 0 °C forgets the rise.
  const v = new SensorWatch('C', 1000, 200);
  v.reading(0, 0);
  v.counted(10, 0);
  v.reading(0, 300);
  v.counted(12, 300);
  v.reading(38.1, 600);
  v.reading(0, 900);
  v.counted(12, 900);
  v.reading(0, 2000);
  assert.equal(v.counted(12, 2000), 'start', 'the sensor lost after a real reading');
});

test('BL566: the meter held at a real 0 °C, or on a single or manual trigger, is never SENSOR?; on a single trigger no count is asked', async () => {
  const r = rig({ input: () => 0.02 });
  await settled(r, { func: 'SENS' });
  await r.clock.run(r.meter.start());
  await r.clock.advance(3000);
  r.sim.set({ hold: true });
  await r.clock.advance(20_000);
  r.sim.set({ hold: false });
  await r.clock.advance(2000);
  assert.deepEqual(sensorEvents(r), [], 'HOLD');
  await r.clock.run(r.meter.stop());

  for (const trig of ['SING', 'MAN']) {
    const s = rig({ input: () => 0.02 });
    await settled(s, { func: 'SENS', trig });
    await s.clock.run(s.meter.start());
    await s.clock.advance(20_000);
    await s.clock.run(s.meter.stop());
    assert.deepEqual(sensorEvents(s), [], trig);
    assert.equal(s.sim.log.filter((l) => l === 'CALC:AVER:COUN?').length, 0, `${trig}: no count asked`);
  }
});

test('BL566: on SENSOR a setting changed at the panel shows within SENSOR_REFRESH_MS (1.5 s) by default', async () => {
  const r = rig();
  await settled(r, { func: 'SENS', unit: 'C' });
  await r.clock.run(r.meter.start());
  await r.clock.advance(3000);
  r.sim.set({ unit: 'F' });
  const t0 = r.clock.now();
  await r.clock.advance(2000);
  const seen = states(r).find((e) => e.changed.includes('sensor') && e.state.sensor?.unit === 'F');
  assert.ok(seen !== undefined, 'the unit followed');
  assert.ok(seen.t - t0 <= 1600, `${seen.t - t0} ms`);
  await r.clock.run(r.meter.stop());
});
