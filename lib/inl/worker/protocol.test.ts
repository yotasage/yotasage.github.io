import assert from 'node:assert/strict';
import test from 'node:test';
import { checkReply, checkRequest, checkSettings, PROTOCOL_LIMITS } from './protocol';

const bad = (raw: unknown, why: RegExp) => {
  const c = checkRequest(raw);
  assert.equal(c.ok, false, JSON.stringify(raw));
  if (c.ok === false) assert.match(c.why, why);
};

test('requests: well-formed ones pass', () => {
  const ok = [
    { v: 1, id: 1, type: 'open', files: [{ name: 'A0.CSV', data: new Uint8Array(4), lastModified: 5 }, { name: 'B0.CSV', data: new Blob(['x']), lastModified: null }] },
    { v: 1, id: 2, type: 'group', edits: [{ kind: 'move', part: 'A0.CSV:4:5', to: null }, { kind: 'split', log: 'log:A', at: 'x' }, { kind: 'join', logs: ['log:A', 'log:B'] }, { kind: 'remove', parts: ['A0.CSV:4:5', 'B0.CSV:1:'] }] },
    { v: 1, id: 3, type: 'close', parts: null },
    { v: 1, id: 4, type: 'cancel', target: 3 },
    { v: 1, id: 5, type: 'analyse', settings: { v: 1 } },
    {
      v: 1, id: 6, type: 'analyse', settings: {
        v: 1, only: ['log:A'], defaults: { selection: { fromMs: -Infinity, toMs: Infinity, exclusions: [[1, 2]], flagMask: 0 }, steps: { w: 'auto', k: 8, settling: { mode: 'fixed', leadS: 1, trailS: 0 } } },
        logs: { 'log:A': { levels: { codes: [0, 1, 2], direction: 'down', threshold: 0.01 } } },
        pairs: [{ p: 'log:A', n: 'log:B', settings: { clock: { rate: 'never' }, useClock: { offsetMs: -28973000, ratePpm: 2, refMs: null, auto: false }, relation: { kind: 'mirror', constant: 63 } } }],
        linearity: { line: 'ideal', ideal: { bits: 6, fullScaleV: 6, divisor: 'codes-1', zeroV: 0, sign: -1 }, runs: [1, 2], differential: 'pooled' },
        bitWeights: { bits: 6, thermometerMsbs: 0 },
      },
    },
  ];
  for (const m of ok) {
    const c = checkRequest(m);
    assert.ok(c.ok, c.ok === false ? c.why : '');
  }
});

test('requests: malformed ones are refused with the reason', () => {
  bad(null, /object/);
  bad([1], /object/);
  bad({ v: 2, id: 1, type: 'close', parts: null }, /version/);
  bad({ v: 1, id: 1, type: 'eval', code: 'x' }, /not a request/);
  bad({ v: 1, id: 1, type: 'toString' }, /not a request/);
  bad({ v: 1, id: -1, type: 'close', parts: null }, /id/);
  bad({ v: 1, id: 1.5, type: 'close', parts: null }, /id/);
  bad({ v: 1, id: 1, type: 'close', parts: null, extra: 1 }, /extra: not a field/);
  bad({ v: 1, id: 1, type: 'open', files: [{ name: 'a', data: 'text', lastModified: null }] }, /File, Blob or bytes/);
  bad({ v: 1, id: 1, type: 'open', files: [{ name: 'a'.repeat(600), data: new Uint8Array(1), lastModified: null }] }, /at most 512/);
  bad({ v: 1, id: 1, type: 'group', edits: [{ kind: 'move', part: 'x' }] }, /to: missing/);
  // W3 (D59): a remove names one part or more (at most PROTOCOL_LIMITS.files), as strings, and nothing else.
  bad({ v: 1, id: 1, type: 'group', edits: [{ kind: 'remove' }] }, /parts: missing/);
  bad({ v: 1, id: 1, type: 'group', edits: [{ kind: 'remove', parts: [] }] }, /at least one part/);
  bad({ v: 1, id: 1, type: 'group', edits: [{ kind: 'remove', parts: 'A0.CSV:4:5' }] }, /a list/);
  bad({ v: 1, id: 1, type: 'group', edits: [{ kind: 'remove', parts: [7] }] }, /parts\[0\]/);
  bad({ v: 1, id: 1, type: 'group', edits: [{ kind: 'remove', parts: Array.from({ length: PROTOCOL_LIMITS.files + 1 }, (_, k) => `p${k}`) }] }, /at most 256/);
  bad({ v: 1, id: 1, type: 'group', edits: [{ kind: 'remove', parts: ['x'], log: 'log:A' }] }, /log: not a field/);
  bad({ v: 1, id: 1, type: 'analyse', settings: {} }, /settings\.v/);
  bad({ v: 1, id: 1, type: 'analyse', settings: { v: 1, defaults: { steps: { w: 1 } } } }, /w/);
  bad({ v: 1, id: 1, type: 'analyse', settings: { v: 1, defaults: { steps: { k: NaN } } } }, /k: a number/);
  bad({ v: 1, id: 1, type: 'analyse', settings: { v: 1, defaults: { selection: { flagMask: 256 } } } }, /flagMask/);
  bad({ v: 1, id: 1, type: 'analyse', settings: { v: 1, logs: { a: { levels: { codes: [0.5] } } } } }, /codes\[0\]/);
  bad({ v: 1, id: 1, type: 'analyse', settings: { v: 1, linearity: { line: 'wiggly' } } }, /line/);
  bad({ v: 1, id: 1, type: 'analyse', settings: { v: 1, pairs: [{ p: 'a', n: 'b', settings: { useClock: { offsetMs: Infinity, ratePpm: 0, refMs: null, auto: true } } }] } }, /offsetMs/);
  bad({ v: 1, id: 1, type: 'analyse', settings: { v: 1, bitWeights: { bits: 40 } } }, /bits/);
  bad({ v: 1, id: 1, type: 'analyse', settings: { v: 1, __proto__: { x: 1 }, linearity: { constructor: 1 } } }, /constructor: not a field/);
  assert.equal(checkSettings({ v: 1, only: null }), null);
  // L12a: drift degrees, the reference, code and auxiliary logs.
  const clock = { offsetMs: -500, ratePpm: 0, refMs: null, auto: false };
  assert.equal(checkSettings({ v: 1, drift: { offsetDegree: 'auto', gainDegree: 2 }, logs: { A: { reference: { log: 'R', mode: 'ratio', match: 'nearest', clock, maxGapS: 'auto' }, codeLog: null, auxiliary: { log: 'T', clock: null } } } }), null);
  bad({ v: 1, id: 1, type: 'analyse', settings: { v: 1, drift: { offsetDegree: 9 } } }, /offsetDegree/);
  // K24a: the change per run.
  for (const runChange of ['none', 'auto', 'bits']) assert.equal(checkSettings({ v: 1, drift: { runChange } }), null);
  bad({ v: 1, id: 1, type: 'analyse', settings: { v: 1, drift: { runChange: 'offset' } } }, /runChange/);
  bad({ v: 1, id: 1, type: 'analyse', settings: { v: 1, logs: { A: { reference: { log: 'R', mode: 'product', match: 'nearest', clock: null, maxGapS: 1 } } } } }, /mode/);
});

test('replies: checked before the client acts on them', () => {
  assert.ok(checkReply({ v: 1, type: 'ready' }).ok);
  assert.ok(checkReply({ v: 1, type: 'progress', id: 1, stage: 'steps', log: 'log:A', done: 10, of: 100, unit: 'readings', share: 0.1 }).ok);
  assert.ok(checkReply({ v: 1, type: 'cancelled', id: 3 }).ok);
  assert.ok(checkReply({ v: 1, type: 'error', id: -1, code: 'malformed', detail: 'x' }).ok);
  assert.equal(checkReply({ v: 1, type: 'progress', id: 1, stage: 'steps', log: null, done: 1, of: 1, unit: 'readings', share: 2 }).ok, false);
  assert.equal(checkReply({ v: 1, type: 'progress', id: 1, stage: 'magic', log: null, done: 1, of: 1, unit: 'readings', share: 0 }).ok, false);
  assert.equal(checkReply({ v: 1, type: 'error', id: 1, code: 'boom', detail: 'x' }).ok, false);
  assert.equal(checkReply({ v: 1, type: 'result', id: 1, stage: 'analyse', payload: { logs: [], pairs: [] } }).ok, false);
  assert.equal(checkReply({ v: 1, type: 'result', id: 1, stage: 'steps', payload: {} }).ok, false);
  const stages = Object.fromEntries(['read', 'group', 'select', 'reference', 'steps', 'visits', 'levels', 'pairs', 'linearity'].map((s) => [s, { runs: 0, hits: 0, ms: 0, steps: 0, longestStepMs: 0 }]));
  const stats = { stages, slices: 0, longestSliceMs: 0, ms: 0 };
  assert.ok(checkReply({ v: 1, type: 'result', id: 1, stage: 'analyse', payload: { logs: [], pairs: [], stats } }).ok);
  const log = { log: 'log:A', name: 'A', n: 1, mask: { key: 'k', value: { starts: [0], ends: [1], kept: 1 } }, steps: { key: 's', value: null }, levels: { key: 'l', value: null }, linearity: { key: 'n', value: null }, reference: null };
  assert.equal(checkReply({ v: 1, type: 'result', id: 1, stage: 'analyse', payload: { logs: [log], pairs: [], stats } }).ok, false, 'a mask without Int32Arrays');
  log.mask.value = null as never;
  assert.ok(checkReply({ v: 1, type: 'result', id: 1, stage: 'analyse', payload: { logs: [log], pairs: [], stats } }).ok, 'values held by the client');
  // L13a: the linearity value carries the architecture view, its hints keyed facts.
  const arch = { carries: { groups: [] }, resolution: {}, allan: null, poly: { fits: [] }, hints: [{ key: 'inlBow', severity: 'fact', params: { explained: 0.7 } }] };
  const linRes: Record<string, unknown> = { idealUsed: null, table: { fullScaleFrom: 'measured', idealFrom: null } };
  const lin = (a: unknown, drift: unknown = null, l: unknown = linRes) => ({ ...log, linearity: { key: 'n', value: { linearity: l, bitWeights: null, arch: a, drift, aux: null } } });
  assert.ok(checkReply({ v: 1, type: 'result', id: 1, stage: 'analyse', payload: { logs: [lin(arch)], pairs: [], stats } }).ok, 'an architecture view');
  assert.equal(checkReply({ v: 1, type: 'result', id: 1, stage: 'analyse', payload: { logs: [lin({ ...arch, hints: [{ key: 'x', severity: 'verdict', params: {} }] })], pairs: [], stats } }).ok, false, 'a hint is a fact');
  assert.equal(checkReply({ v: 1, type: 'result', id: 1, stage: 'analyse', payload: { logs: [lin({ ...arch, carries: null })], pairs: [], stats } }).ok, false, 'carries expected');
  // L12a: the drift model, when there, has its corrected linearity, curve and levels.
  const drift = { linearity: {}, curve: { o: new Float64Array(2) }, levels: [] };
  assert.ok(checkReply({ v: 1, type: 'result', id: 1, stage: 'analyse', payload: { logs: [lin(arch, drift)], pairs: [], stats } }).ok, 'a drift model');
  assert.equal(checkReply({ v: 1, type: 'result', id: 1, stage: 'analyse', payload: { logs: [lin(arch, { ...drift, curve: { o: [0] } })], pairs: [], stats } }).ok, false, 'the curve as Float64Array');
  // L13c: the ideal line in use, typed or assumed per value, and the full scale's origin.
  const from = { bits: 'assumed', fullScaleV: 'assumed', zeroV: 'assumed', divisor: 'assumed' };
  const assumed = { idealUsed: { spec: {}, from, guess: { reason: { key: 'levels' } } }, table: { fullScaleFrom: 'assumed', idealFrom: from } };
  assert.ok(checkReply({ v: 1, type: 'result', id: 1, stage: 'analyse', payload: { logs: [lin(arch, null, assumed)], pairs: [], stats } }).ok, 'an assumed ideal line');
  assert.equal(checkReply({ v: 1, type: 'result', id: 1, stage: 'analyse', payload: { logs: [lin(arch, null, { ...assumed, table: { fullScaleFrom: 'guessed', idealFrom: from } })], pairs: [], stats } }).ok, false, 'the origin of the full scale');
  assert.equal(checkReply({ v: 1, type: 'result', id: 1, stage: 'analyse', payload: { logs: [lin(arch, null, { ...assumed, idealUsed: { spec: {}, from: { bits: 'maybe' }, guess: null } })], pairs: [], stats } }).ok, false, 'typed or assumed');
  assert.equal(checkReply({ v: 1, type: 'result', id: 1, stage: 'analyse', payload: { logs: [lin(arch, null, {})], pairs: [], stats } }).ok, false, 'the ideal line in use');
});
