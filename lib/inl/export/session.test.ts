import assert from 'node:assert/strict';
import test from 'node:test';
import { adcFromLink, linkHash, logKey, missingFiles, parseLinkHash, parseSession, parseStoredSettings, remapEdit, sessionText, SESSION_MAX_BYTES, typedAdc, type Parsed, type SessionV1 } from './session';
import { settingsText } from '../memory/prefs';
import { emptyDoc } from '../exportTab/doc';
import { exportJson, readExport } from '../exportTab/forms';
import { applyEdits } from '../logs';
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
  assert.equal('plots' in r.value, false, 'V4a: a file without plots reads as before');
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

test('W3 (D59): a remove edit round-trips, is renamed onto the opened parts, refused when malformed; an older file reads as before', () => {
  const edit: InlEditState = { ...EDIT, edits: [...EDIT.edits, { kind: 'remove', parts: ['A0.CSV:100:5', 'B1.CSV:200:5'] }] };
  const r = parseSession(sessionText({ ...session(), edit }));
  assert.ok(r.ok, why(r));
  assert.deepEqual(r.value.edit.edits, edit.edits);
  const parts = [{ id: 'A0.CSV:100:9', fileName: 'A0.CSV', bytes: 100 }, { id: 'B1.CSV:200:9', fileName: 'B1.CSV', bytes: 200 }];
  assert.deepEqual(remapEdit(r.value, parts).edits[1], { kind: 'remove', parts: ['A0.CSV:100:9', 'B1.CSV:200:9'] });
  // A part that did not open keeps its id, and the core refuses the edit as it does a move of it.
  const only = remapEdit(r.value, parts.slice(0, 1));
  assert.deepEqual(only.edits[1], { kind: 'remove', parts: ['A0.CSV:100:9', 'B1.CSV:200:5'] });
  assert.equal(applyEdits([], only.edits.slice(1), new Map()).bad?.code, 'unknown-part');
  const bad = (mut: (o: Record<string, any>) => void): string => {
    const o = JSON.parse(sessionText({ ...session(), edit }));
    mut(o);
    return why(parseSession(JSON.stringify(o)));
  };
  assert.match(bad((o) => (o.edit.edits[1].parts = [])), /session\.edit\.edits: at least one part/);
  assert.match(bad((o) => (o.edit.edits[1].parts = [3])), /session\.edit\.edits: a string/);
  assert.match(bad((o) => (o.edit.edits[1].kind = 'delete')), /move, split, join or remove/);
  // A file written before W3 (no remove kind anywhere) reads to the same edits.
  const old = sessionText(session());
  assert.ok(!old.includes('remove'));
  const o = parseSession(old);
  assert.ok(o.ok);
  assert.deepEqual(o.value.edit.edits, EDIT.edits);
});

test('W5d (D65): a remove with the parts open at it round-trips, is renamed onto the opened parts and refused when malformed', () => {
  const edit: InlEditState = { ...EDIT, edits: [...EDIT.edits, { kind: 'remove', parts: ['A0.CSV:100:5'], open: ['B1.CSV:200:5', 'A0.CSV:100:7'] }] };
  const r = parseSession(sessionText({ ...session(), edit }));
  assert.ok(r.ok, why(r));
  assert.deepEqual(r.value.edit.edits, edit.edits);
  const parts = [{ id: 'A0.CSV:100:9', fileName: 'A0.CSV', bytes: 100 }, { id: 'B1.CSV:200:9', fileName: 'B1.CSV', bytes: 200 }, { id: 'A0.CSV:100:7', fileName: 'A0.CSV', bytes: 100 }];
  assert.deepEqual(remapEdit(r.value, parts).edits[1], { kind: 'remove', parts: ['A0.CSV:100:9'], open: ['B1.CSV:200:9', 'A0.CSV:100:7'] });
  const o = JSON.parse(sessionText({ ...session(), edit }));
  o.edit.edits[1].open = [3];
  assert.match(why(parseSession(JSON.stringify(o))), /session\.edit\.edits: a string/);
});

test('settings link: a round trip under 4 kB, refused when malformed', () => {
  const hash = linkHash({ stages: EDIT.stages, flagsIn: true })!;
  assert.ok(hash.startsWith('#inl=') && hash.length < 4096);
  assert.ok(!/log:|A0/.test(atob(hash.slice(5).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice(0, (4 - ((hash.length - 5) % 4)) % 4))), 'no names');
  const r = parseLinkHash(hash);
  assert.ok(r && r.ok);
  assert.deepEqual(r.value, { stages: EDIT.stages, flagsIn: true });
  assert.equal(linkHash({ stages: EDIT.stages, flagsIn: true, looks: {} }), hash, 'V4a: no looks, the same link as before');
  assert.equal(parseLinkHash('#other=1'), null);
  const bad = parseLinkHash('#inl=%%%');
  assert.ok(bad && !bad.ok);
  const wrong = parseLinkHash(linkHash({ stages: { ...EDIT.stages, interval: 'x' as never }, flagsIn: false })!);
  assert.ok(wrong && !wrong.ok && /interval/.test(why(wrong)));
  assert.ok(!parseLinkHash('#inl=' + 'A'.repeat(5000))!.ok);
});

// L11c: the typed ADC tests in the session, the settings link (by logKey) and the kept settings.
test('ADC tests: a session keeps the typed mode and input by log id, automatic entries are left out, bad values refused', () => {
  const edit: InlEditState = { ...EDIT, adc: { 'log:A': { mode: 'adc-histogram', input: 'sine' }, 'log:B': { mode: 'adc-stepped', input: null }, 'log:C': { mode: null, input: null } } };
  const r = parseSession(sessionText({ ...session(), edit }));
  assert.ok(r.ok, why(r));
  assert.deepEqual(r.value.edit.adc, { 'log:A': { mode: 'adc-histogram', input: 'sine' }, 'log:B': { mode: 'adc-stepped', input: null } });
  assert.equal(parseSession(sessionText(session())).ok && 'adc' in (parseSession(sessionText(session())) as { value: SessionV1 }).value.edit, false);
  assert.equal(typedAdc({ x: { mode: null, input: null } }), undefined);
  const bad = JSON.parse(sessionText({ ...session(), edit }));
  bad.edit.adc['log:A'].mode = 'adc-magic';
  const rb = parseSession(JSON.stringify(bad));
  assert.ok(!rb.ok && /session\.edit\.adc\["log:A"\]\.mode/.test(why(rb)), why(rb));
  bad.edit.adc['log:A'] = { mode: null, input: 'square' };
  const ri = parseSession(JSON.stringify(bad));
  assert.ok(!ri.ok && /input: ramp, sine or null/.test(why(ri)), why(ri));
});

test('ADC tests: the settings link holds them by logKey (no log name) and puts them on the logs of the same id', () => {
  const adc = { 'log:A': { mode: 'adc-histogram' as const, input: 'ramp' as const }, 'log:B': { mode: null, input: null } };
  const hash = linkHash({ stages: EDIT.stages, flagsIn: false, adc })!;
  const json = Buffer.from(hash.slice('#inl='.length).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
  assert.equal(/log:A|log:B/.test(json), false, json);
  const r = parseLinkHash(hash);
  assert.ok(r && r.ok, r ? why(r) : 'no link');
  assert.deepEqual(r.value.adc, { [logKey('log:A')]: { mode: 'adc-histogram', input: 'ramp' } });
  assert.notEqual(logKey('log:A'), logKey('log:B'));
  assert.match(logKey('adc-sine'), /^k[0-9a-z]{1,7}$/);
  // Put on the logs opened: a log of the same id takes it; one the link does not name keeps its own.
  const own = { 'log:C': { mode: 'adc-stepped' as const, input: null } };
  assert.deepEqual(adcFromLink(r.value.adc, ['log:A', 'log:C', 'log:D'], own), { 'log:A': { mode: 'adc-histogram', input: 'ramp' }, 'log:C': { mode: 'adc-stepped', input: null } });
  assert.equal(adcFromLink(r.value.adc, ['log:X'], undefined), undefined);
  // A link without ADC tests carries no `adc`.
  assert.equal(parseLinkHash(linkHash({ stages: EDIT.stages, flagsIn: false })!)!.ok && 'adc' in (parseLinkHash(linkHash({ stages: EDIT.stages, flagsIn: false })!) as { value: object }).value, false);
});

test('ADC tests: the kept settings keep the typed tests by log id and read them back with the link\'s checks', () => {
  const text = settingsText(EDIT.stages, true, { 'adc-sine': { mode: null, input: 'ramp' }, other: { mode: null, input: null } });
  assert.deepEqual(JSON.parse(text).adc, { 'adc-sine': { mode: null, input: 'ramp' } });
  const r = parseStoredSettings(text);
  assert.ok(r && r.ok, r ? why(r) : 'none');
  assert.deepEqual(r.value.adc, { 'adc-sine': { mode: null, input: 'ramp' } });
  assert.equal('adc' in JSON.parse(settingsText(EDIT.stages, true)), false);
  const bad = parseStoredSettings(JSON.stringify({ v: 1, stages: {}, flagsIn: false, adc: { a: { mode: 3, input: null } } }));
  assert.ok(bad && !bad.ok && /stored\.adc/.test(why(bad)), bad ? why(bad) : '');
});

test('P3 (D49): the workspace is written only on the Theory tab, read leniently, and older files keep their bytes', () => {
  const older = sessionText(session());
  assert.equal(older.includes('workspace'), false, 'saved on the analyser: no workspace field');
  const r0 = parseSession(older);
  assert.ok(r0.ok, why(r0));
  assert.deepEqual(Object.keys(r0.value), ['kind', 'v', 'saved', 'files', 'logs', 'edit', 'view'], 'an older file reads as before, with no workspace');
  const again = sessionText(r0.value);
  assert.equal(again.includes('workspace'), false);
  assert.equal(sessionText((parseSession(again) as { value: SessionV1 }).value), again, 'saved again it is the same text, byte for byte');
  const onTab = sessionText({ ...session(), workspace: 'theory', theoryTopic: 'bits' });
  const r1 = parseSession(onTab);
  assert.ok(r1.ok, why(r1));
  assert.equal(r1.value.workspace, 'theory');
  assert.equal(r1.value.theoryTopic, 'bits');
  assert.ok(sessionText(r1.value).endsWith('"workspace": "theory",\n "theoryTopic": "bits"\n}\n'), 'written back last, as read');
  const top = parseSession(sessionText({ ...session(), workspace: 'theory' }));
  assert.ok(top.ok);
  assert.equal(top.value.workspace, 'theory');
  assert.equal('theoryTopic' in top.value, false);
  // E5a (D80): the Export tab, without a topic (one given is dropped).
  const ex = parseSession(sessionText({ ...session(), workspace: 'export', theoryTopic: 'bits' }));
  assert.ok(ex.ok, why(ex));
  assert.equal(ex.value.workspace, 'export');
  assert.equal('theoryTopic' in ex.value, false);
  for (const bad of [{ workspace: 'analyser' }, { workspace: 3 }, { workspace: 'theory', theoryTopic: '<b>' }, { theoryTopic: 'bits' }]) {
    const o = { ...JSON.parse(older), ...bad };
    const r = parseSession(JSON.stringify(o));
    assert.ok(r.ok, `a bad workspace never refuses the file: ${JSON.stringify(bad)}`);
    assert.equal(r.value.workspace === 'theory', bad.workspace === 'theory');
    assert.equal('theoryTopic' in r.value, false);
  }
});

test('E5b (D82): the Export tab doc is written as given, read back as a plain object and left out when absent', () => {
  const doc = emptyDoc();
  const ex = { ...exportJson(doc) } as unknown as Record<string, unknown>;
  const text = sessionText({ ...session(), export: ex });
  const r = parseSession(text);
  assert.ok(r.ok);
  assert.deepEqual(r.value.export, JSON.parse(JSON.stringify(ex)), 'the field reads back as written');
  assert.ok(readExport(r.value.export)?.doc, 'and forms.ts reads it');
  assert.equal(sessionText(session()).includes('"export"'), false, 'no field without a doc');
  const bad = JSON.parse(text);
  bad.export = [1, 2];
  const rb = parseSession(JSON.stringify(bad));
  assert.ok(rb.ok);
  assert.equal(rb.value.export, undefined, 'a field that is not an object is left out, the session still opens');
});

test('K5 (BL299, BL400): the ideal line\'s none and N fields round-trip and are checked; a file without them reads as before', () => {
  // An older file (no none, no n) reads to exactly the draft it held, without the new keys.
  const old = parseSession(sessionText(session()));
  assert.ok(old.ok, why(old));
  assert.deepEqual(old.value.edit.stages.ideal, EDIT.stages.ideal);
  assert.equal('none' in old.value.edit.stages.ideal || 'n' in old.value.edit.stages.ideal, false);
  // Both new fields kept as written.
  const o = JSON.parse(sessionText(session()));
  o.edit.stages.ideal.none = true;
  o.edit.stages.ideal.n = { bits: 6, fullScaleV: 6.4, zeroV: null, divisor: 'codes-1' };
  const r = parseSession(JSON.stringify(o));
  assert.ok(r.ok, why(r));
  assert.deepEqual(r.value.edit.stages.ideal, { ...EDIT.stages.ideal, none: true, n: { bits: 6, fullScaleV: 6.4, zeroV: null, divisor: 'codes-1' } });
  o.edit.stages.ideal.n = null;
  const rn = parseSession(JSON.stringify(o));
  assert.ok(rn.ok && (rn.value.edit.stages.ideal as { n?: unknown }).n === null);
  // Wrong values named.
  const bad = (mut: (x: Record<string, any>) => void): string => {
    const x = JSON.parse(sessionText(session()));
    mut(x);
    return why(parseSession(JSON.stringify(x)));
  };
  assert.match(bad((x) => (x.edit.stages.ideal.none = 'yes')), /ideal\.none: true or false/);
  assert.match(bad((x) => (x.edit.stages.ideal.n = { bits: 0 })), /ideal\.n\.bits/);
  assert.match(bad((x) => (x.edit.stages.ideal.n = { divisor: 'half' })), /ideal\.n\.divisor: codes or codes-1/);
});
