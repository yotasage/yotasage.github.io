/** K24b (BL296): the links and the rest of a session follow logs whose files were renamed. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pairLaneId } from '../pairLane';
import { followRenamed, missingFiles, parseSession, remapEdit, SESSION_KIND, sessionText, type SessionV1 } from './session';
import { EMPTY_STAGES } from '../../../components/Inl/stageEdit';
import type { InlEditState } from '../../../components/Inl/useInlSession';

const sha = (c: string) => c.repeat(64);
const edit = {
  edits: [], names: { 'log:D': 'log:R' }, colours: { 'log:D': 3 }, pairs: [{ p: 'log:D', n: 'log:B' }], dismissed: ['log:D|log:B'],
  clocks: { 'log:D|log:B': { offsetMs: 5, ratePpm: 0, refMs: null, auto: false } }, selections: { 'log:D': { fromMs: 1, toMs: null, exclusions: [] } }, flagsIn: false, visitEdits: {}, stages: EMPTY_STAGES,
  links: { 'log:D': { reference: { log: 'log:R', mode: 'ratio', offsetMs: 0, fit: true }, codeLog: 'log:C', auxiliary: null, codeClock: { offsetMs: 7 } } },
} as unknown as InlEditState;
const file = (n: string, c: string) => ({ name: `${n}.CSV`, bytes: 10, sha256: sha(c) });
const session: SessionV1 = {
  kind: SESSION_KIND, v: 1, saved: '', files: [file('D', 'a'), file('R', 'b'), file('C', 'c'), file('B', 'd')],
  logs: ['D', 'R', 'C', 'B'].map((n) => ({ id: `log:${n}`, name: n, parts: [`${n}.CSV:10:1`] })), edit, view: { source: 'log:D', pick: null },
} as SessionV1;
const open = (names: Record<string, string>) => {
  const parts = Object.entries(names).map(([n, c]) => ({ id: `${n}.CSV:10:2`, fileName: `${n}.CSV`, bytes: 10, sha256: sha(c) }));
  return { parts, logs: Object.keys(names).map((n) => ({ id: `log:${n}`, parts: [`${n}.CSV:10:2`] })) };
};

test('renamed files are found by their hash, and what the session holds of their logs goes with them', () => {
  const r = parseSession(sessionText(session));
  assert.ok(r.ok, 'why' in r ? r.why : '');
  const now = open({ 'D-new': 'a', 'R-new': 'b', C: 'c', B: 'd' });
  assert.deepEqual(missingFiles(r.value, now.parts), []);
  const e = remapEdit(followRenamed(r.value, now.parts, now.logs), now.parts);
  assert.deepEqual(e.links, { 'log:D-new': { reference: { log: 'log:R-new', mode: 'ratio', offsetMs: 0, fit: true }, codeLog: 'log:C', auxiliary: null, codeClock: { offsetMs: 7 } } });
  assert.deepEqual(e.names, { 'log:D-new': 'log:R' });
  assert.deepEqual(e.pairs, [{ p: 'log:D-new', n: 'log:B' }]);
  assert.deepEqual(Object.keys(e.clocks), ['log:D-new|log:B']);
  assert.deepEqual(Object.keys(e.selections), ['log:D-new']);
  assert.equal(followRenamed(r.value, now.parts, now.logs).view.source, 'log:D-new');
  assert.equal(followRenamed({ ...r.value, view: { source: pairLaneId('diff', 'log:D', 'log:B'), pick: null } }, now.parts, now.logs).view.source, pairLaneId('diff', 'log:D-new', 'log:B'));
});

test('nothing renamed, another content, and an older session without hashes', () => {
  const same = open({ D: 'a', R: 'b', C: 'c', B: 'd' });
  assert.equal(followRenamed(session, same.parts, same.logs), session);
  const other = open({ X: 'e', R: 'b', C: 'c', B: 'd' });
  assert.deepEqual(missingFiles(session, other.parts), ['D.CSV']);
  const old = { ...session, files: session.files.map(({ name, bytes }) => ({ name, bytes })) };
  assert.deepEqual(missingFiles(old, open({ 'D-new': 'a', R: 'b', C: 'c', B: 'd' }).parts), ['D.CSV']);
});
