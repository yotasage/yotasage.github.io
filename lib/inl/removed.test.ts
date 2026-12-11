import assert from 'node:assert/strict';
import test from 'node:test';
import { withoutRemoved, PAIR_SOURCE_ID } from './removed';
import { pairLaneId } from './pairLane';
import { settingsFor, type InlEditState } from '../../components/Inl/useInlSession';
import { EMPTY_STAGES } from '../../components/Inl/stageEdit';
import type { LogInfo } from './worker/protocol';

const clock = { offsetMs: -1234.5, ratePpm: 1.5, refMs: null, auto: false };
const EDIT: InlEditState = {
  edits: [],
  names: { 'log:A': 'P side', 'log:B': 'N side' },
  colours: { 'log:B': 3 },
  pairs: [{ p: 'log:A', n: 'log:B' }],
  clocks: { 'log:A|log:B': clock, 'log:A|log:C': clock },
  dismissed: ['log:B|log:C'],
  selections: { 'log:A': { fromMs: 1, toMs: null, exclusions: [] }, 'log:B': { fromMs: 2, toMs: 3, exclusions: [[2.1, 2.2]] } },
  flagsIn: false,
  stages: EMPTY_STAGES,
  visitEdits: { 'log:B': [{ kind: 'exclude', atMs: 2.5 }] },
  links: {
    'log:A': { reference: { log: 'log:B', mode: 'difference', offsetMs: 0 }, codeLog: 'log:C', auxiliary: 'log:B' },
    'log:B': { reference: null, codeLog: 'log:C', auxiliary: null },
  },
  adc: { 'log:B': { mode: 'adc-histogram', input: null } },
  head: { v: 1, tiles: [{ fig: 'inl' }], reference: 'log:B' },
};

const info = (id: string): LogInfo => ({ id, name: id.slice(4), parts: [`${id}.CSV:1:`], reasons: [], clock: { offsetMs: 0, ratePpm: 0, refMs: null, auto: true }, n: 10, startMs: 0, endMs: 9, flagged: 0 });

test('W3 (D59): withoutRemoved leaves out what names a removed log, and gives it all back when the remove is undone', () => {
  const before = JSON.stringify(EDIT);
  const v = withoutRemoved(EDIT, ['log:B']);
  assert.equal(JSON.stringify(EDIT), before, 'the edit itself is never changed');
  assert.deepEqual(v.pairs, [], 'the accepted pair with a removed side');
  assert.deepEqual(v.clocks, { 'log:A|log:C': clock }, 'its typed clock');
  assert.deepEqual(Object.keys(v.selections), ['log:A'], 'the removed log\'s selection');
  assert.deepEqual(v.visitEdits, {});
  assert.deepEqual(v.adc, {});
  assert.deepEqual(v.links, { 'log:A': { reference: null, codeLog: 'log:C', auxiliary: null } }, 'links to and of the removed log');
  assert.equal(v.head?.reference, undefined, 'the headline reference to it');
  assert.deepEqual(v.head?.tiles, EDIT.head?.tiles);
  assert.equal(v.names, EDIT.names, 'names, colours and the rest stay as they are');
  assert.equal(v.colours, EDIT.colours);
  assert.equal(v.dismissed, EDIT.dismissed);
  assert.equal(v.links!['log:A'] === EDIT.links!['log:A'], false);
  // Undo: the edit list without the remove names no removed log, and the edit comes back whole (the same object).
  assert.equal(withoutRemoved(EDIT, []), EDIT);
  assert.equal(withoutRemoved(EDIT, ['log:Z']), EDIT, 'a removed log nothing names changes nothing');
});

test('W3 (D59): withoutRemoved drops a headline reference to a pair lane or the pair\'s A − B with a removed side', () => {
  const ref = (reference: string, pairs = EDIT.pairs): InlEditState => ({ ...EDIT, pairs, head: { v: 1, tiles: [{ fig: 'inl' }], reference } });
  assert.equal(withoutRemoved(ref(pairLaneId('diff', 'log:A', 'log:B')), ['log:B']).head?.reference, undefined);
  assert.equal(withoutRemoved(ref(PAIR_SOURCE_ID), ['log:A']).head?.reference, undefined, 'the accepted pair lost a side');
  assert.equal(withoutRemoved(ref(PAIR_SOURCE_ID, []), ['log:C']).head?.reference, undefined, 'the suggested pair may change');
  const kept = ref(PAIR_SOURCE_ID);
  assert.equal(withoutRemoved({ ...kept, clocks: {}, links: {}, adc: {}, selections: {}, visitEdits: {} }, ['log:C']).head?.reference, PAIR_SOURCE_ID, 'an accepted pair that keeps both sides');
  assert.equal(withoutRemoved(ref('log:A'), ['log:B']).head?.reference, 'log:A');
});

test('W3 (D59): settingsFor with the logs left after a remove neither pairs nor suggests the removed log', () => {
  const all = ['log:A', 'log:B', 'log:C'].map(info);
  const left = [all[0], all[2]];
  // Links make a log another's reference (not paired), so they are left out here; the first test drops them.
  const edit: InlEditState = { ...EDIT, links: {} };
  const full = settingsFor(edit, all);
  assert.equal(full.pairKey, 'log:A|log:B');
  const v = withoutRemoved(edit, ['log:B']);
  const s = settingsFor(v, left);
  assert.ok(!JSON.stringify(s.settings).includes('log:B'), 'nothing in the settings names the removed log');
  assert.notEqual(s.pairKey?.includes('log:B'), true);
  // With only one log left there is nothing to pair or suggest.
  const one = settingsFor(withoutRemoved(edit, ['log:B', 'log:C']), [all[0]]);
  assert.deepEqual([one.pairKey, one.candidate, one.settings.pairs], [null, false, undefined]);
  // Undone: the same settings as before the remove.
  assert.deepEqual(settingsFor(withoutRemoved(edit, []), all), full);
});
