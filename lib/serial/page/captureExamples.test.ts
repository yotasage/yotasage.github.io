import test from 'node:test';
import assert from 'node:assert/strict';

import { createCapture } from '../../logging/capture';
import { modValue } from '../../logging/mods';
import { compilePattern, compileSteps } from '../../logging/stepsCompile';
import { runSteps } from '../../logging/stepsRun';
import { en } from '../../ui/i18n/serialCapture';
import { nb } from '../../ui/i18n/serialCaptureNb';
import { checkCaptureList, checkListCapture } from '../../logging/page/captureCheck';
import { captureValues, type ListCapture } from '../../logging/page/captureList';
import { pickCaptures } from '../../logging/page/capturePlan';
import { CAPTURE_EXAMPLES, exampleIdeaKey, exampleTitleKey, type CaptureExample } from './captureExamples';

const withId = (ex: CaptureExample, id = 'c1'): ListCapture => ({ id, ...ex.capture }) as ListCapture;
const same = (a: number, b: number): boolean => (Number.isNaN(a) && Number.isNaN(b)) || a === b;

test('examples: the eleven of feedback-2.md, each with its words in English and Norwegian (R26, D620)', () => {
  assert.equal(CAPTURE_EXAMPLES.length, 11);
  assert.equal(new Set(CAPTURE_EXAMPLES.map((e) => e.id)).size, 11, 'ids are unique');
  const words = { en: en as Record<string, string>, nb: nb as Record<string, string> };
  for (const ex of CAPTURE_EXAMPLES) {
    for (const key of [exampleTitleKey(ex.id), exampleIdeaKey(ex.id)]) {
      assert.ok(words.en[key], `${key} in English`);
      assert.ok(words.nb[key], `${key} in Norwegian`);
    }
    assert.deepEqual(captureValues(withId(ex)).map((v) => v.name), ex.values.map((v) => v.name), `${ex.id}: its values are the capture's`);
  }
  const kinds = CAPTURE_EXAMPLES.map((e) => e.capture.kind);
  assert.deepEqual(kinds.filter((k) => k === 'pairs').length, 1, 'one pairs example, the rest steps');
});

test('examples: every capture passes the list check unchanged, and all of them together (D621)', () => {
  const all = CAPTURE_EXAMPLES.map((ex, i) => withId(ex, `c${i + 1}`));
  for (const c of all) {
    const r = checkListCapture(JSON.parse(JSON.stringify(c)), compilePattern);
    assert.equal(r.problem, undefined, `${c.id}: ${r.problem?.detail}`);
    assert.deepEqual(r.value, c, `${c.id}: the check keeps it as it is`);
  }
  const list = checkCaptureList(all, compilePattern);
  assert.deepEqual(list.problems, [], 'value names are unique across the examples');
  assert.equal(list.list.length, 11);
});

test('examples: each sample gives its stated values through the steps and through the compiled capture (D621)', () => {
  for (const ex of CAPTURE_EXAMPLES) {
    const c = withId(ex);
    if (c.kind === 'steps') {
      // the steps one by one, then the column's read and modifiers as the worker runs them
      const r = runSteps(c, ex.sample);
      assert.notEqual(r.value, null, `${ex.id}: the steps find a value`);
      const col = compileSteps(c).columns?.[0];
      assert.ok(col);
      const v = modValue(r.value as string, col.read, col.mods ?? []);
      const num = col.type === 'text' ? NaN : v.num;
      assert.equal(v.text, ex.values[0].text, `${ex.id}: text through the steps`);
      assert.ok(same(num, ex.values[0].num), `${ex.id}: number through the steps ${num}`);
      // the compiled regex's group is the steps' value
      const m = new RegExp(compilePattern(c)).exec(ex.sample);
      assert.equal(m?.groups?.[c.name], r.value, `${ex.id}: the regex finds what the steps find`);
    }
    // the engine's capture the plan makes for a logger picking every value (modifiers by mods.ts)
    const picks = ex.values.map((v) => ({ value: v.name, header: v.name }));
    const { captures, missing } = pickCaptures([c], picks, compileSteps);
    assert.deepEqual(missing, []);
    assert.equal(captures.length, 1);
    const cap = createCapture(captures[0]);
    assert.ok(cap.exec(ex.sample), `${ex.id}: the capture matches its sample`);
    assert.deepEqual(cap.columns.map((col) => col.name), ex.values.map((v) => v.name), `${ex.id}: columns`);
    ex.values.forEach((v, i) => {
      assert.equal(cap.texts[i], v.text, `${ex.id}: ${v.name}'s text through the capture`);
      assert.ok(same(cap.nums[i], v.num), `${ex.id}: ${v.name}'s number through the capture: ${cap.nums[i]}`);
    });
  }
});

test('examples: lines that are not the example give nothing, and the ones that differ only in case still give a value', () => {
  const byId = new Map(CAPTURE_EXAMPLES.map((e) => [e.id, e]));
  const run = (id: string, line: string): string | null => {
    const ex = byId.get(id as CaptureExample['id']) as CaptureExample;
    const c = withId(ex);
    const cap = createCapture(pickCaptures([c], ex.values.map((v) => ({ value: v.name, header: v.name })), compileSteps).captures[0]);
    return cap.exec(line) ? cap.texts.join('|') : null;
  };
  assert.equal(run('unit', 'T1 not ready'), null);
  assert.equal(run('labelValue', 'Vbat: low'), null);
  assert.equal(run('csv', '1024,OK'), null);
  assert.equal(run('nmea', '$GPRMC,123519,A,4807.038,N'), null);
  assert.equal(run('hex', 'REG 0xZZ'), null);
  assert.equal(run('digits', 'ID 4521'), null, 'six digits, not four');
  assert.equal(run('state', 'relay OFF'), '0');
  assert.equal(run('state', 'relay on'), '1', 'words ignore case');
  assert.equal(run('clock', 'uptime 12:00'), null);
  assert.equal(run('scaled', 'adc=4096'), '3.3');
  assert.equal(run('brackets', '[WARN] low battery'), 'WARN');
  assert.equal(run('brackets', 'low battery'), null);
});
