// G3: what a tab keeps across a reload of itself (lib/bench/view/session.ts): the debug log's on-state and the
// connected instruments, read only after a reload of the tool's own page.

import test from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULT_CATEGORIES } from '../../debuglog';
import { carriesOver, connectedKeys, parseDebugSession, parseKeys, serializeDebugSession, serializeKeys } from './session';

test('G3 the debug log\'s on-state: categories in their order, unknown ones dropped, anything else read as off', () => {
  const text = serializeDebugSession(['scpi', 'lag', 'idle'], 1_765_000_000_000);
  assert.deepEqual(parseDebugSession(text), { categories: ['lag', 'idle', 'scpi'], since: 1_765_000_000_000 });
  assert.deepEqual(parseDebugSession(serializeDebugSession(DEFAULT_CATEGORIES, 5))?.categories, [...DEFAULT_CATEGORIES]);
  assert.deepEqual(parseDebugSession('{"v":1,"on":true,"categories":["lag","nope",3,"lag"],"since":"x"}'), { categories: ['lag'], since: 0 });
  for (const bad of [null, undefined, '', '{', 'null', '[]', '{"v":2,"on":true,"categories":["lag"]}', '{"v":1,"on":false,"categories":["lag"]}',
    '{"v":1,"on":true,"categories":[]}', '{"v":1,"on":true,"categories":["nope"]}', '{"v":1,"on":true}']) {
    assert.equal(parseDebugSession(bad), null, String(bad));
  }
});

test('G3 the connected instruments: only linked ones, sorted, each once; the stored list read back and checked', () => {
  const keys = connectedKeys([
    { key: 'HMC8042:B', status: 'connected' },
    { key: 'HMC8012:A', status: 'lost' },
    { key: 'HMC8012:C', status: 'absent' },
    { key: 'HMC8012:D', status: 'disconnected' },
    { key: 'HMC8012:E', status: 'stopping' },
    { key: 'HMC8012:F', status: 'paused' },
    { key: 'HMC8042:B', status: 'connected' },
  ]);
  assert.deepEqual(keys, ['HMC8012:A', 'HMC8012:F', 'HMC8042:B']);
  assert.deepEqual(parseKeys(serializeKeys(keys)), keys);
  assert.deepEqual(parseKeys(serializeKeys([])), []);
  assert.deepEqual(parseKeys('{"v":1,"keys":["HMC8012:A","HMC8012:A","no colon","a b:c",7,"HMC8042:SIM0002"]}'), ['HMC8012:A', 'HMC8042:SIM0002']);
  for (const bad of [null, '', '{', '{"v":2,"keys":["HMC8012:A"]}', '{"v":1}', '["HMC8012:A"]']) assert.deepEqual(parseKeys(bad), [], String(bad));
  const many = Array.from({ length: 100 }, (_, i) => `HMC8012:S${String(i).padStart(3, '0')}`);
  assert.equal(connectedKeys(many.map((key) => ({ key, status: 'connected' as const }))).length, 64);
  assert.equal(parseKeys(JSON.stringify({ v: 1, keys: many })).length, 64);
});

test('G3 kept state is used only after a reload of the tool\'s own page, or when the browser brings a discarded tab back', () => {
  const at = 'https://yotasage.github.io/instruments/main#sim';
  assert.equal(carriesOver({ type: 'reload', name: at }, false, '/instruments/main'), true);
  assert.equal(carriesOver({ type: 'navigate', name: at }, true, '/instruments/main'), true, 'discarded, then shown again');
  for (const type of ['navigate', 'back_forward', 'prerender']) assert.equal(carriesOver({ type, name: at }, false, '/instruments/main'), false, type);
  assert.equal(carriesOver({ type: 'reload', name: 'https://yotasage.github.io/' }, false, '/instruments/main'), false, 'the home page was reloaded, then the tool opened inside the site');
  assert.equal(carriesOver({ type: 'reload', name: 'not a url' }, false, '/instruments/main'), false);
  assert.equal(carriesOver(null, true, '/instruments/main'), false);
  assert.equal(carriesOver(undefined, false, '/instruments/main'), false);
});
