import assert from 'node:assert/strict';
import test from 'node:test';
import { linkHash, missingFiles, parseLinkHash, parseSession, remapEdit, sessionText, SESSION_MAX_BYTES, type Parsed, type SessionV1 } from './session';
const why = (r: Parsed<unknown>): string => ('why' in r ? r.why : '');
import type { InlEditState } from '../../../components/Inl/useInlSession';

const EDIT: InlEditState = {
  edits: [{ kind: 'move', part: 'B1.CSV:200:5', to: 'log:A' }],
  names: { 'log:A': 'P side' },
  colours: { 'log:A': 2 },
  pairs: [{ p: 'log:A', n: 'log:B' }],
  clocks: { 'log:A|log:B': { offsetMs: -1234.5, ratePpm: 1.5, refMs: null, auto: false } },
  dismissed: [],
  selections: { 'log:A': { fromMs: 1_700_000_000_000, toMs: null, exclusions: [[1_700_000_100_000, 1_700_000_200_000]] } },
  flagsIn: true,
  stages: {
    steps: { k: 6, settling: { mode: 'fixed', leadS: 0.5, trailS: 0.1 } }, levels: { firstCode: 0, direction: 'down' }, linearity: { line: 'best', runs: [0, 2] },
    ideal: { bits: 6, fullScaleV: 6.155, zeroV: null, divisor: 'codes', diffFullScaleV: null, diffZeroV: null }, interval: 'u', limits: { inl: 0.5, dnl: 0.15 },
  },
  visitEdits: { 'log:A': [{ kind: 'exclude', atMs: 1_700_000_050_000 }] },
};

const session = (): Omit<SessionV1, 'kind' | 'v'> => ({
  saved: '2026-12-08T10:00:00.000Z', files: [{ name: 'A0.CSV', bytes: 100 }, { name: 'B1.CSV', bytes: 200 }],
  logs: [{ id: 'log:A', name: 'A', parts: ['A0.CSV:100:5'] }], edit: EDIT, view: { source: 'pair', pick: 32 },
});

test('session: a round trip keeps every setting, unknown fields are dropped', () => {
  const text = sessionText(session());
  const r = parseSession(text);
  assert.ok(r.ok, why(r));
  assert.deepEqual(r.value.edit, EDIT);
  assert.deepEqual(r.value.view, { source: 'pair', pick: 32 });
  const extra = JSON.parse(text);
  extra.data = [1, 2, 3];
  extra.edit.stages.steps.unknownKnob = 3;
  extra.edit.secret = 'x';
  const r2 = parseSession(JSON.stringify(extra));
  assert.ok(r2.ok);
  assert.equal('data' in r2.value, false);
  assert.equal('unknownKnob' in r2.value.edit.stages.steps, false);
  assert.equal('secret' in r2.value.edit, false);
});

test('session: malformed input is refused with the wrong field named', () => {
  const bad = (mut: (o: Record<string, any>) => void) => {
    const o = JSON.parse(sessionText(session()));
    mut(o);
    const r = parseSession(JSON.stringify(o));
    assert.equal(r.ok, false);
    return why(r);
  };
  assert.match(bad((o) => (o.kind = 'other')), /session\.kind/);
  assert.match(bad((o) => (o.v = 2)), /session\.v/);
  assert.match(bad((o) => (o.edit.stages.steps.k = 0.1)), /steps\.k/);
  assert.match(bad((o) => (o.edit.stages.limits.dnl = -1)), /limits\.dnl/);
  assert.match(bad((o) => (o.edit.stages.ideal.bits = 99)), /ideal\.bits/);
  assert.match(bad((o) => (o.edit.clocks['log:A|log:B'].ratePpm = 1e9)), /clocks/);
  assert.match(bad((o) => (o.edit.visitEdits['log:A'][0].kind = 'delete')), /visitEdits/);
  assert.match(bad((o) => (o.edit.edits[0].kind = 'rm')), /edits/);
  assert.match(bad((o) => (o.edit.names['log:A'] = 7)), /names/);
  assert.match(bad((o) => (o.files = 'A0.CSV')), /session\.files/);
  const notJson = parseSession('{"kind":');
  assert.equal(notJson.ok, false);
  const big = parseSession(' '.repeat(SESSION_MAX_BYTES + 1));
  assert.ok(!big.ok && /256 kB/.test(why(big)));
});

test('session: applied to opened files by name, parts renamed when only the date differs', () => {
  const r = parseSession(sessionText(session()));
  assert.ok(r.ok);
  const parts = [{ id: 'A0.CSV:100:9', fileName: 'A0.CSV', bytes: 100 }];
  assert.deepEqual(missingFiles(r.value, parts), ['B1.CSV']);
  const all = [...parts, { id: 'B1.CSV:200:9', fileName: 'B1.CSV', bytes: 200 }];
  assert.deepEqual(missingFiles(r.value, all), []);
  const e = remapEdit(r.value, all);
  assert.deepEqual(e.edits, [{ kind: 'move', part: 'B1.CSV:200:9', to: 'log:A' }]);
});

test('settings link: a round trip under 4 kB, refused when malformed', () => {
  const hash = linkHash({ stages: EDIT.stages, flagsIn: true })!;
  assert.ok(hash.startsWith('#inl=') && hash.length < 4096);
  assert.ok(!/log:|A0/.test(atob(hash.slice(5).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice(0, (4 - ((hash.length - 5) % 4)) % 4))), 'no names');
  const r = parseLinkHash(hash);
  assert.ok(r && r.ok);
  assert.deepEqual(r.value, { stages: EDIT.stages, flagsIn: true });
  assert.equal(parseLinkHash('#other=1'), null);
  const bad = parseLinkHash('#inl=%%%');
  assert.ok(bad && !bad.ok);
  const wrong = parseLinkHash(linkHash({ stages: { ...EDIT.stages, interval: 'x' as never }, flagsIn: false })!);
  assert.ok(wrong && !wrong.ok && /interval/.test(why(wrong)));
  assert.ok(!parseLinkHash('#inl=' + 'A'.repeat(5000))!.ok);
});
