// K10 of the backlog sweep (docs/inl-dnl/notes-K10.md): the Inspector's new settings in the settings sent to the core,
// the kept settings and the settings link (old ones still read), and the removes freed once no undo step reaches them.
import assert from 'node:assert/strict';
import test from 'node:test';
import { linkHash, parseLinkHash, parseStoredSettings } from './export/session';
import { settingsText } from './memory/prefs';
import { dropClosed, freeableParts, type HeldPart } from './freeable';
import { applyStages, EMPTY_IDEAL, EMPTY_STAGES, nTypedOf, type StageEdit } from '../../components/Inl/stageEdit';
import type { InlEditState } from '../../components/Inl/useInlSession';
import type { InlSettingsV1 } from './worker/protocol';

const NEW: StageEdit = {
  ...EMPTY_STAGES,
  levels: { expectedCodes: 64, useNoisy: true },
  ideal: { ...EMPTY_IDEAL, bits: 6, fullScaleV: 6.25, none: true, n: { bits: null, fullScaleV: -6.4, zeroV: null, divisor: 'codes-1' } },
};

test('K10: the new settings go to the core (count, noisy visits, no ideal line, N’s own values)', () => {
  const pair = (st: StageEdit): InlSettingsV1 => {
    const s: InlSettingsV1 = { v: 1, pairs: [{ p: 'A', n: 'B' }], logs: { B: { selection: { fromMs: 5 } } } };
    applyStages(s, st);
    return s;
  };
  const none = pair(NEW);
  assert.deepEqual(none.defaults?.levels, { expectedCodes: 64, useNoisy: true });
  assert.equal(none.linearity?.assume, false, 'no ideal line: assume off');
  assert.equal(none.linearity?.typed, undefined, 'the typed values are kept in the draft, not sent');
  assert.equal(none.logs!.B.typed, undefined);
  const own = pair({ ...NEW, ideal: { ...NEW.ideal, none: undefined } });
  assert.equal(own.linearity?.assume, undefined);
  assert.deepEqual(own.linearity?.typed, { bits: 6, fullScaleV: 6.25 });
  assert.deepEqual(own.logs!.B, { selection: { fromMs: 5 }, typed: { bits: 6, fullScaleV: -6.4, divisor: 'codes-1' } }, 'N’s own over the shared values');
  assert.equal(own.logs!.A, undefined, 'P keeps the shared values');
  const unpaired: InlSettingsV1 = { v: 1 };
  applyStages(unpaired, { ...NEW, ideal: { ...NEW.ideal, none: undefined } });
  assert.equal(unpaired.logs, undefined, 'no pair: no N');
  assert.equal(nTypedOf({ ...EMPTY_IDEAL, n: { bits: null, fullScaleV: null, zeroV: null, divisor: null } }), null, 'the tick alone sends nothing');
  const before: InlSettingsV1 = { v: 1, pairs: [{ p: 'A', n: 'B' }] };
  applyStages(before, EMPTY_STAGES);
  assert.deepEqual(before, { v: 1, pairs: [{ p: 'A', n: 'B' }] }, 'defaults send what they sent before');
});

test('K10: kept settings and links carry the new settings; old ones read as before', () => {
  const kept = parseStoredSettings(settingsText(NEW, false));
  assert.ok(kept?.ok);
  assert.deepEqual(kept.value.stages.levels, NEW.levels);
  assert.deepEqual(kept.value.stages.ideal, NEW.ideal);
  const link = parseLinkHash(linkHash({ stages: NEW, flagsIn: false })!);
  assert.ok(link?.ok);
  assert.deepEqual([link.value.stages.levels, link.value.stages.ideal], [NEW.levels, NEW.ideal]);
  // Written before K10: no count, no noisy toggle, no `none` or `n`.
  const old = { steps: { k: 6 }, levels: { fillGaps: true }, linearity: { line: 'ideal' }, ideal: { bits: 6, fullScaleV: 6.25, zeroV: null, divisor: 'codes', diffFullScaleV: null, diffZeroV: null }, interval: 'u', limits: { inl: 0.5, dnl: null } };
  for (const r of [parseStoredSettings(JSON.stringify({ v: 1, stages: old, flagsIn: true })), parseLinkHash(linkHash({ stages: old as unknown as StageEdit, flagsIn: true })!)]) {
    assert.ok(r?.ok);
    assert.deepEqual(r.value.stages.levels, { fillGaps: true });
    assert.deepEqual(r.value.stages.ideal, old.ideal);
    assert.equal('none' in r.value.stages.ideal || 'n' in r.value.stages.ideal, false);
    const s: InlSettingsV1 = { v: 1, pairs: [{ p: 'A', n: 'B' }] };
    applyStages(s, r.value.stages);
    assert.deepEqual([s.linearity, s.logs], [{ line: 'ideal', typed: { bits: 6, fullScaleV: 6.25 } }, undefined]);
  }
  const bad = parseStoredSettings(settingsText({ ...NEW, levels: { expectedCodes: 0.5 } }, false));
  assert.ok(bad && !bad.ok && /expectedCodes/.test('why' in bad ? bad.why : ''), 'a count that is not a whole number is refused');
});

// useInlSession.ts's EMPTY_EDIT (not imported: the hook's module loads the page's parts).
const EMPTY_EDIT: InlEditState = { edits: [], names: {}, colours: {}, pairs: [], clocks: {}, dismissed: [], selections: {}, flagsIn: false, stages: EMPTY_STAGES, visitEdits: {} };
const st = (edits: InlEditState['edits'], more: Partial<InlEditState> = {}): InlEditState => ({ ...EMPTY_EDIT, edits, ...more });

/** Held files as the grouping sees them: `a1` of log A, and so on, each file an hour after the one before. */
const held = (...ids: string[]): HeldPart[] => ids.map((id, k) => ({ id, fileName: `${id}.csv`, stem: id[0].toUpperCase(), index: +id.slice(1), channel: 'DCV', unit: 'V', startMs: k * 3.6e6, endMs: k * 3.6e6 + 3e6 }));

test('K10 (BL463): removes no undo step reaches are freed (joins, splits and moves in reach: k27aFree.test.ts)', () => {
  const ps = held('a1', 'a2', 'b1', 'c1');
  const rA = { kind: 'remove' as const, parts: ['a1', 'a2'], open: ['b1'] };
  const rB = { kind: 'remove' as const, parts: ['b1'], open: [] };
  assert.deepEqual(freeableParts([st([rA]), st([rA, rB]), st([rA])], ps), ['a1', 'a2'], 'in every state the history reaches');
  assert.deepEqual(freeableParts([st([]), st([rA])], ps), [], 'an undo step before it brings it back');
  assert.deepEqual(freeableParts([st([{ ...rA, parts: ['a2', 'a1'] }]), st([rA])], ps), ['a2', 'a1'], 'the same parts in another order');
  assert.deepEqual(freeableParts([], ps), []);
  const edit = st([rA, { kind: 'remove', parts: ['c1'], open: ['a1', 'a2', 'b1'] }], { pairs: [{ p: 'log:A', n: 'log:B' }], names: { 'log:A': 'P' }, selections: { 'log:A': { fromMs: 1, toMs: null, exclusions: [] } } });
  const out = dropClosed(edit, new Set(['a1', 'a2']), ps);
  assert.deepEqual(out.edits, [{ kind: 'remove', parts: ['c1'], open: ['b1'] }]);
  assert.deepEqual([out.pairs, out.selections], [[], {}], 'what named the freed log is left out');
  assert.deepEqual(out.names, { 'log:A': 'P' }, 'names stay, as withoutRemoved has them');
  const same = st([rB]);
  assert.equal(dropClosed(same, new Set(['a1']), ps), same, 'nothing to drop: the same object');
});
