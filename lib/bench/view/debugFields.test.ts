import test from 'node:test';
import assert from 'node:assert/strict';
import { debugSettings, readDebugSettings, TRIGGERS, writeDebugSettings } from '../../debuglog';
import { advancedChanged, CAP_FIELDS, capText, EPISODE_FIELDS, setTriggerOn, spanOf, thresholdField, triggerOn, WINDOW_FIELDS, type DebugField } from './debugFields';
import { DEFAULT_SETTINGS, parseSettings, serializeSettings, setDebug } from './settings';

const through = (s: ReturnType<typeof debugSettings>) => readDebugSettings(JSON.parse(JSON.stringify(writeDebugSettings(s))));
const fields = (): DebugField[] => [...CAP_FIELDS, ...WINDOW_FIELDS, ...EPISODE_FIELDS, ...TRIGGERS.map((d) => thresholdField(d.id)).filter((f): f is DebugField => f !== null)];

test('G9b each field: both ends of its range survive readDebugSettings, just past them is refused by the field', () => {
  const d = debugSettings();
  for (const f of fields()) {
    for (const v of [f.min, f.max]) {
      const s = f.set(d, v);
      assert.ok(s !== null, `${f.id} takes ${v}`);
      assert.equal(f.get(through(s!)), v, `${f.id} = ${v} kept through the reader`);
    }
    const below = f.unit === 'x' ? f.min - 0.05 : f.min - (f.unit === 'MB' ? 0.5 : f.unit === 'ms' ? 1 : 0.001);
    assert.equal(f.set(d, below), null, `${f.id} refuses ${below}`);
    assert.equal(f.set(d, f.max * 1.01 + 1), null, `${f.id} refuses past ${f.max}`);
    assert.equal(f.set(d, Number.NaN), null, `${f.id} refuses NaN`);
    // The default reads back as the default.
    assert.equal(f.get(d), f.get(through(d)), `${f.id} default`);
  }
});

test('G9b defaults in the fields\' units, trigger ticks and thresholds back at their defaults leave no row', () => {
  const d = debugSettings();
  assert.deepEqual(CAP_FIELDS.map((f) => f.get(d)), [1024, 200, 500]);
  assert.deepEqual(WINDOW_FIELDS.map((f) => f.get(d)), [30, 30, 300, 600]);
  assert.equal(EPISODE_FIELDS.find((f) => f.id === 'episodes.openingMs')!.get(d), 10);
  let s = setTriggerOn(d, 'link-timeout', false);
  assert.equal(triggerOn(s, 'link-timeout'), false);
  assert.deepEqual(s.triggers, { 'link-timeout': { on: false } });
  s = thresholdField('worker-late')!.set(s, 400)!;
  assert.deepEqual(through(s).triggers, { 'link-timeout': { on: false }, 'worker-late': { threshold: 400 } });
  assert.ok(advancedChanged(s, d));
  s = setTriggerOn(thresholdField('worker-late')!.set(s, 250)!, 'link-timeout', true);
  assert.deepEqual(s.triggers, {});
  assert.ok(!advancedChanged(s, d));
  assert.equal(thresholdField('error'), null, 'a trigger without a threshold has no field');
});

test('G9b the bench settings keep the debug settings; stored before G9 or odd: the defaults, value by value', () => {
  assert.deepEqual(DEFAULT_SETTINGS.debug, debugSettings());
  assert.deepEqual(parseSettings('{"v":1}').debug, debugSettings());
  let s = setDebug(DEFAULT_SETTINGS, { ...debugSettings(), trace: 'every', caps: { events: 900 * 1048576, trace: 300 * 1048576, captures: 500 * 1048576 } });
  s = setDebug(s, setTriggerOn(s.debug, 'port', false));
  const back = parseSettings(serializeSettings(s));
  assert.equal(back.debug.trace, 'every');
  assert.equal(back.debug.caps.trace, 300 * 1048576);
  assert.deepEqual(back.debug.triggers, { port: { on: false } });
  assert.equal(setDebug(back, back.debug), back, 'the same settings: the same object');
  const odd = parseSettings('{"v":1,"debug":{"trace":"loud","caps":{"events":-1,"trace":104857600},"windows":{"beforeMs":5}}}').debug;
  assert.equal(odd.trace, debugSettings().trace);
  assert.equal(odd.caps.events, debugSettings().caps.events);
  assert.equal(odd.caps.trace, 104857600);
  assert.equal(odd.windows.beforeMs, 30000);
});

test('G9b spans and caps in words', () => {
  assert.deepEqual(spanOf(45_000), { n: '45', unit: 's' });
  assert.deepEqual(spanOf(41 * 60_000), { n: '41', unit: 'min' });
  assert.deepEqual(spanOf(5.5 * 3_600_000), { n: '5.5', unit: 'h' });
  assert.deepEqual(spanOf(30 * 3_600_000), { n: '30', unit: 'h' });
  assert.deepEqual(spanOf(9 * 86_400_000), { n: '9', unit: 'd' });
  assert.deepEqual(spanOf(40 * 86_400_000), { n: '40', unit: 'd' });
  assert.equal(capText(200 * 1048576), '200 MB');
  assert.equal(capText(1024 * 1048576), '1 GB');
  assert.equal(capText(1.5 * 1048576), '1.5 MB');
  assert.equal(capText(10 * 1024), '10 kB');
});
