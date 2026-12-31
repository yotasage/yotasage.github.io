// The capture builder in the serial monitor (V3a, D580): Apply with a rename that carries tiles and loggers along, and the
// strip's offer beside a capture that reads only some lines (BL666). The builder's logic without tiles is tested in
// lib/logging/page/captureBuild.test.ts, where these two were until step L9b.
import test from 'node:test';
import assert from 'node:assert/strict';

import { emptyCapture, toRegex } from '../../logging/page/captureBuild';
import type { ListCapture, StepsListCapture } from '../../logging/page/captureList';
import { markLines } from '../../logging/page/loggerPreview';
import { applyCapture } from './captureApply';
import { offerParts } from './model';
import type { ModelParts } from './modelParts';

const lab = (): StepsListCapture => ({ id: 'c1', kind: 'steps', steps: [{ kind: 'between', text: 'T1 ', until: ' C' }, { kind: 'read', as: 'number' }], name: 'temp', unit: '°C' });
const parts = (captures: ListCapture[]): ModelParts => ({
  captures,
  loggers: [{ id: 'l1', port: 'device:lab-board', portName: 'Lab board', spec: { name: 'temperature', format: 'csv', columns: ['time', 'temp'] }, on: true, colour: '#4c8bf5', dest: 'browser', values: ['temp'] }],
  tiles: [{ kind: 'value', id: 't1', label: 'temp', unit: '°C', decimals: null, si: null, port: 'device:lab-board', portName: 'Lab board', value: 'temp' } as ModelParts['tiles'][number]],
});

test('captureBuild: Apply adds, changes in place and carries a rename to tiles and loggers', () => {
  const add = applyCapture(parts([]), lab());
  assert.equal(add.value?.captures.length, 1);
  assert.equal('added' in add && add.added, true);
  const empty = applyCapture(parts([]), emptyCapture([]));
  assert.equal(empty.problem?.key, 'serialCapture.err.name');
  const renamed = applyCapture(parts([lab()]), { ...lab(), name: 'board_temp' });
  assert.ok(renamed.value);
  assert.deepEqual(renamed.value!.loggers[0].values, ['board_temp']);
  assert.deepEqual(renamed.value!.loggers[0].spec.columns, ['time', 'board_temp']);
  assert.equal((renamed.value!.tiles[0] as { value: string }).value, 'board_temp');
  assert.equal((renamed.value!.captures[0] as StepsListCapture).name, 'board_temp');
  const clash = applyCapture(parts([lab(), { id: 'c2', kind: 'regex', pattern: '(?<hum>\\d+)' }]), { ...lab(), name: 'hum' });
  assert.deepEqual(clash.problem, { key: 'serialCapture.b.err.taken', params: { name: 'hum' } });
  // Edit applied: the steps become a regex in place, the value keeps its name
  const ed = applyCapture(parts([lab()]), toRegex(lab()));
  assert.deepEqual([ed.value?.captures[0].kind, ed.value?.captures[0].id, ed.value?.loggers[0].values], ['regex', 'c1', ['temp']]);
});

test('captureBuild (BL666): the strip’s offer makes its own pairs capture beside one that reads only some lines, and the preview marks only those', () => {
  const lines = [{ kind: 'include' as const, text: 'locked' }];
  const some: ListCapture = { id: 'c1', kind: 'pairs', values: [{ name: 'temp' }], lines };
  const s = { captures: { list: [some] }, loggers: { list: [] }, tiles: { list: [] } } as unknown as Parameters<typeof offerParts>[0];
  const made = offerParts(s, { key: 'p1', name: 'P1' }, ['temp']);
  assert.equal(made.captures.list.length, 2);
  assert.equal((made.captures.list[1] as { lines?: unknown }).lines, undefined);
  assert.equal(offerParts(made, { key: 'p2', name: 'P2' }, ['temp']).captures.list.length, 2, 'the one that reads every line is taken again');
  const marked = markLines({ name: 'x', format: 'csv', captures: [{ kind: 'regex', pattern: 'T(?<t>\\d)', lines }] }, [{ text: 'T1 locked', time: 0 }, { text: 'T2', time: 1 }] as never);
  assert.deepEqual(marked.map((m) => m.groups.length), [1, 0]);
});
