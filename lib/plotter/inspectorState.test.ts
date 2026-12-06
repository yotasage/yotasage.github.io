// Step U2a of docs/plotter/milestones-2.md: the Inspector's section order, Quick mode, kept state and "Mixed".
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  INSPECTOR_SECTIONS,
  modeSettingGroups,
  parseInspectorState,
  serializeInspectorState,
  sharedValue,
  shownSections,
} from './inspectorState';

test('sections keep the fixed order of design.md §6', () => {
  assert.deepEqual(INSPECTOR_SECTIONS, ['appearance', 'data', 'axes', 'mode', 'advanced']);
  assert.deepEqual(shownSections(['advanced', 'axes', 'appearance'], false), ['appearance', 'axes', 'advanced']);
});

test('Quick mode shows only Appearance and Axes', () => {
  assert.deepEqual(shownSections(['appearance', 'data', 'axes', 'mode', 'advanced'], true), ['appearance', 'axes']);
  assert.deepEqual(shownSections(['data', 'advanced'], true), []);
});

test('the kept state round-trips and damaged values give no collapsed section', () => {
  assert.deepEqual(parseInspectorState(serializeInspectorState(['mode', 'appearance'])), ['appearance', 'mode']);
  for (const bad of [null, '', '{', '[]', '"x"', '{"collapsed":"mode"}', '{"collapsed":null}', 'null', 'x'.repeat(2000)]) {
    assert.deepEqual(parseInspectorState(bad), [], String(bad).slice(0, 20));
  }
  assert.deepEqual(parseInspectorState('{"collapsed":["axes","nope",3,"axes",{"a":1}]}'), ['axes']);
});

test('sharedValue: one value when all agree, undefined ("Mixed") otherwise', () => {
  assert.equal(sharedValue(['#fff', '#fff']), '#fff');
  assert.equal(sharedValue(['#fff', '#000']), undefined);
  assert.equal(sharedValue([]), undefined);
  assert.equal(sharedValue([3]), 3);
});

test('mode settings appear only in their mode (U2b)', () => {
  assert.deepEqual(modeSettingGroups('eye'), ['eye']);
  assert.deepEqual(modeSettingGroups('histogram'), ['histogram']);
  assert.deepEqual(modeSettingGroups('xy'), ['xy']);
  for (const m of ['line', 'scatter', 'step', 'stem', 'bar', 'area', 'digital']) {
    assert.deepEqual(modeSettingGroups(m), ['miniFft', 'waterfall', 'decoders'], m);
  }
});
