import assert from 'node:assert/strict';
import test from 'node:test';
import { checkEntry, evictionPlan, newRecentId, RECENT_LIMITS, type RecentEntry } from './recent';
import { boolPref, listPref, parseViewText, pickPref, settingsText } from './prefs';
import { parseStoredSettings } from '../export/session';
import { EMPTY_STAGES } from '../../../components/Inl/stageEdit';

const entry = (id: string, at: number, bytes: number): RecentEntry => ({ id, created: at, at, files: [{ name: `${id}.CSV`, size: bytes, lastModified: 0, sha256: null }], bytes, session: null });

test('memory: eviction drops the oldest entries first, keeps the one being written, refuses one over the cap alone', () => {
  const list = [entry('a', 1, 100), entry('b', 2, 100), entry('c', 3, 100)];
  assert.deepEqual(evictionPlan(list, 'c', 150, { bytes: 300, entries: 8 }), ['a']);
  assert.deepEqual(evictionPlan(list, 'd', 100, { bytes: 1000, entries: 3 }), ['a']);
  assert.deepEqual(evictionPlan(list, 'd', 250, { bytes: 300, entries: 8 }), ['a', 'b', 'c']);
  assert.deepEqual(evictionPlan(list, 'd', 10, { bytes: 1000, entries: 8 }), []);
  assert.equal(evictionPlan(list, 'd', 301, { bytes: 300, entries: 8 }), null);
  assert.equal(RECENT_LIMITS.bytes, 256 * 2 ** 20);
  assert.match(newRecentId(1_765_000_000_000), /^r[a-z0-9]+$/);
});

test('memory: stored entries are checked, damaged and hostile ones left out', () => {
  const good = { ...entry('r1', 5, 42), files: [{ name: 'A0.CSV', size: 42, lastModified: 7, sha256: 'f'.repeat(64), extra: 1 }], session: '{}', more: 'x' };
  const c = checkEntry(good);
  assert.ok(c);
  assert.deepEqual(Object.keys(c.files[0]).sort(), ['lastModified', 'name', 'sha256', 'size']);
  assert.equal(c.bytes, 42);
  assert.equal(checkEntry({ ...good, id: '../x' }), null);
  assert.equal(checkEntry({ ...good, files: [] }), null);
  assert.equal(checkEntry({ ...good, files: [{ name: 'A', size: -1, lastModified: 0 }] }), null);
  assert.equal(checkEntry({ ...good, files: [{ name: 'A', size: 1, lastModified: 0, sha256: 'xyz' }] }), null);
  assert.equal(checkEntry({ ...good, session: 'x'.repeat(RECENT_LIMITS.session + 1) }), null);
  assert.equal(checkEntry(null), null);
  assert.equal(checkEntry([good]), null);
});

test('memory: kept settings round trip through the core checks; a bad value drops the record', () => {
  const stages = { ...EMPTY_STAGES, linearity: { line: 'best' as const }, limits: { inl: null, dnl: 0.15 } };
  const r = parseStoredSettings(settingsText(stages, true));
  assert.ok(r && r.ok);
  assert.equal(r.ok && r.value.stages.linearity.line, 'best');
  assert.equal(r.ok && r.value.stages.limits.dnl, 0.15);
  assert.equal(r.ok && r.value.flagsIn, true);
  assert.equal(parseStoredSettings(null), null);
  for (const bad of ['{not json', '{"v":2}', '{"v":1,"stages":{"limits":{"dnl":-1}}}', '{"v":1,"flagsIn":"yes"}', '[1]']) {
    const q = parseStoredSettings(bad);
    assert.ok(q && q.ok === false, bad);
  }
});

test('memory: view preferences keep only allowed values', () => {
  const v = parseViewText('{"chart":"dnl","half":true,"one":"x","dock":"codes","sections":["linearity","nope"],"__proto__":{"a":1},"other":3}');
  assert.deepEqual(Object.keys(v).sort(), ['chart', 'dock', 'half', 'one', 'sections']);
  assert.equal(pickPref(v.chart, ['inl', 'dnl'] as const), 'dnl');
  assert.equal(pickPref(v.chart, ['inl'] as const), null);
  assert.equal(boolPref(v.half), true);
  assert.equal(boolPref(v.one), null);
  assert.equal(listPref(v.sections, ['data', 'linearity'] as const), null);
  assert.deepEqual(listPref(['linearity', 'linearity'], ['data', 'linearity'] as const), ['linearity']);
  assert.deepEqual(parseViewText('not json'), {});
  assert.deepEqual(parseViewText('[1,2]'), {});
  assert.deepEqual(parseViewText(null), {});
});
