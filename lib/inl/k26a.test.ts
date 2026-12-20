// K26a (BL589, BL585, BL595): the chart switches in the session file and the link; the Runs overlay of the pooled-
// separately differential; the comparison charts in V or % FS, per panel, with the limits drawn where they fall.
import assert from 'node:assert/strict';
import test from 'node:test';
import { linkHash, parseLinkHash, parseSession, sessionText, type SessionV1 } from './export/session';
import { EMPTY_STAGES } from '../../components/Inl/stageEdit';
import type { InlEditState } from '../../components/Inl/useInlSession';

const EDIT = { edits: [], names: {}, colours: {}, pairs: [], clocks: {}, dismissed: [], selections: {}, flagsIn: false, stages: EMPTY_STAGES, visitEdits: {} } as InlEditState;
const base = (view: SessionV1['view']): Omit<SessionV1, 'kind' | 'v'> => ({ saved: '2026-12-20T10:00:00.000Z', files: [{ name: 'A0.CSV', bytes: 100 }], logs: [{ id: 'log:A0', name: 'A0', parts: ['A0.CSV:100:5'] }], edit: EDIT, view });
const enc = (o: unknown) => '#inl=' + Buffer.from(JSON.stringify(o)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const dec = (h: string) => JSON.parse(Buffer.from(h.slice(5).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));

test('BL589: the session keeps the Runs map scale and the pair\'s P and N with K12\'s switches; only those on are written', () => {
  const view = { source: 'pair', pick: 31, chart: 'bits', half: false, one: true, diff: false, side: false, map: true, pn: true };
  const text = sessionText(base(view));
  assert.deepEqual(JSON.parse(text).view, { source: 'pair', pick: 31, chart: 'bits', one: true, map: true, pn: true });
  const r = parseSession(text);
  assert.ok(r.ok);
  assert.deepEqual(r.value.view, { source: 'pair', pick: 31, chart: 'bits', one: true, map: true, pn: true });
  assert.equal(sessionText(r.value), text, 'written again byte for byte');
  // A K12 file (no map, no pn) reads as before.
  const k12 = parseSession(JSON.stringify({ kind: 'inl-dnl-session', v: 1, edit: {}, view: { source: null, pick: null, chart: 'runs', diff: true } }));
  assert.ok(k12.ok);
  assert.deepEqual(k12.value.view, { source: null, pick: null, chart: 'runs', diff: true });
});

test('BL589: the link carries the switches that are on (`w`); an older link has none; unknown words are left out', () => {
  const h = linkHash({ stages: EMPTY_STAGES, flagsIn: false, view: ['half', 'map', 'pn'] })!;
  assert.deepEqual(dec(h).w, ['half', 'map', 'pn']);
  const r = parseLinkHash(h);
  assert.ok(r && r.ok);
  assert.deepEqual(r.value.view, ['half', 'map', 'pn']);
  // None on: no `w`, so the receiver keeps its own.
  const none = linkHash({ stages: EMPTY_STAGES, flagsIn: false, view: [] })!;
  assert.equal(dec(none).w, undefined);
  const old = parseLinkHash(enc({ v: 1, stages: {} }));
  assert.ok(old && old.ok);
  assert.equal(old.value.view, undefined);
  // A newer page's word is dropped, the known ones kept once.
  const newer = parseLinkHash(enc({ v: 1, stages: {}, w: ['map', 'zoom3d', 'map'] }));
  assert.ok(newer && newer.ok);
  assert.deepEqual(newer.value.view, ['map']);
  // Not a list of short words: refused with its path.
  const bad = parseLinkHash(enc({ v: 1, stages: {}, w: 'map' }));
  assert.ok(bad && bad.ok === false);
  assert.match(bad.why, /^link\.w/);
  const bad2 = parseLinkHash(enc({ v: 1, stages: {}, w: [3] }));
  assert.ok(bad2 && bad2.ok === false);
  assert.match(bad2.why, /^link\.w\[0\]/);
});
