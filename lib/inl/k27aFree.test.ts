// Step K27a, BL463: removed files freed with a join, split or move still within undo reach, when every state the undo
// history reaches keeps the same logs without them; held where freeing would rename or regroup one.
import assert from 'node:assert/strict';
import test from 'node:test';
import { EMPTY_EDIT, type InlEditState } from '../../components/Inl/useInlSession';
import { dropClosed, freeableParts } from './freeable';
import { rng } from './synthBase';
import { plainPart } from './synth';
import type { Part } from './types';
import { InlCore } from './worker/core';
import type { GroupEdit, LogsPayload } from './worker/protocol';

const H = 3_600_000;
/** A file `name` (a stem and number) starting at `h` hours. */
function file(name: string, h: number): Part {
  const t = Float64Array.from({ length: 4 }, (_, i) => h * H + i * 1000);
  const p = plainPart(name, t, Float64Array.of(1, 1, 2, 2), 'DCV', 'V');
  const m = /^(.*?)(\d+)$/.exec(name)!;
  return { ...p, stem: m[1], index: +m[2] };
}
const st = (edits: GroupEdit[], more: Partial<InlEditState> = {}): InlEditState => ({ ...EMPTY_EDIT, edits, ...more });
const shape = (p: LogsPayload) => p.logs.map((l) => [l.id, l.name, l.parts]);
const coreOf = (parts: Part[]) => {
  const core = new InlCore({ budgetMs: Infinity });
  return { core, held: core.addParts(parts).parts };
};

/** Frees what can be freed and checks each state still gives the logs it gave, in the core itself. */
function free(parts: Part[], states: InlEditState[]): { parts: string[]; states: InlEditState[] } {
  const { core, held } = coreOf(parts);
  const before = states.map((s) => shape(core.group(s.edits)));
  const ids = freeableParts(states, held);
  if (!ids.length) return { parts: ids, states };
  core.close(ids);
  const next = states.map((s) => dropClosed(s, new Set(ids), held));
  next.forEach((s, i) => {
    assert.deepEqual(shape(core.group(s.edits)), before[i]);
    assert.ok(core.group(s.edits).parts.every((p) => !ids.includes(p.id)));
  });
  return { parts: ids, states: next };
}

const FILES = [file('A1', 0), file('B1', 1), file('C1', 2), file('C2', 3), file('Z1', 4), file('Z2', 5)];
const id = Object.fromEntries(FILES.map((p) => [`${p.stem}${p.index}`, p.id]));
const rZ: GroupEdit = { kind: 'remove', parts: [id.Z1, id.Z2], open: [id.A1, id.B1, id.C1, id.C2] };

test('BL463: a removed log is freed with a join, a split or a move of other logs within undo reach', () => {
  const join: GroupEdit = { kind: 'join', logs: ['log:A', 'log:B'] };
  const split: GroupEdit = { kind: 'split', log: 'log:C', at: id.C2 };
  const move: GroupEdit = { kind: 'move', part: id.C2, to: 'log:A' };
  for (const e of [join, split, move]) {
    const sel = { 'log:Z': { fromMs: 1, toMs: null, exclusions: [] }, 'log:A': { fromMs: 2, toMs: null, exclusions: [] } };
    const r = free(FILES, [st([rZ]), st([rZ, e], { selections: sel }), st([e, rZ])]);
    assert.deepEqual([...r.parts].sort(), [id.Z1, id.Z2].sort(), e.kind);
    assert.deepEqual(r.states.map((s) => s.edits), [[], [e], [e]]);
    assert.deepEqual(Object.keys(r.states[1].selections), ['log:A'], 'the freed log’s range goes, the other’s stays');
  }
});

test('BL463: an edit of the removed log itself goes with it', () => {
  const split: GroupEdit = { kind: 'split', log: 'log:Z', at: id.Z2 };
  const r = free(FILES, [st([split, rZ]), st([split, rZ, { kind: 'join', logs: ['log:A', 'log:B'] }])]);
  assert.equal(r.parts.length, 2);
  assert.deepEqual(r.states.map((s) => s.edits), [[], [{ kind: 'join', logs: ['log:A', 'log:B'] }]]);
});

test('BL463: files stay held where the logs left would be renamed or a join would lose its first log', () => {
  // A1 and an overlapping A2 are "A" and "A (2)": without A1 the other would be called "A".
  const over = [file('A1', 0), file('A2', 0.0001), file('B1', 1)];
  const rA: GroupEdit = { kind: 'remove', parts: [over[0].id], open: [over[1].id, over[2].id] };
  assert.deepEqual(free(over, [st([rA])]).parts, []);
  // The joined log keeps the first log's name after that log's only file is removed from it.
  const join: GroupEdit = { kind: 'join', logs: ['log:A', 'log:B'] };
  const r1: GroupEdit = { kind: 'remove', parts: [id.A1], open: [id.B1, id.C1, id.C2, id.Z1, id.Z2] };
  assert.deepEqual(free(FILES, [st([join, r1])]).parts, []);
  // What can go goes beside what cannot.
  assert.deepEqual([...free(FILES, [st([join, r1, rZ])]).parts].sort(), [id.Z1, id.Z2].sort());
  // A remove an undo step can still take back is never freed.
  assert.deepEqual(free(FILES, [st([join]), st([join, rZ])]).parts, []);
});

test('BL463: 300 random histories: every state gives the same logs from the core after the free', () => {
  const next = rng(5);
  const pickOf = <T,>(l: readonly T[]): T => l[Math.min(l.length - 1, Math.floor(next() * l.length))];
  let freed = 0;
  let kept = 0;
  for (let n = 0; n < 300; n++) {
    const files = Array.from({ length: 3 + Math.floor(next() * 5) }, (_, i) => file(`${pickOf(['A', 'B', 'C'])}${i + 1}`, next() < 0.25 ? 0 : i * (next() < 0.2 ? 30 : 1)));
    const { core } = coreOf(files);
    const states: InlEditState[] = [];
    let edits: GroupEdit[] = [];
    for (let k = 0; k < 7; k++) {
      const now = core.group(edits);
      const log = now.logs.length ? pickOf(now.logs) : null;
      if (!log) break;
      const u = next();
      const e: GroupEdit = k < 2 || u < 0.25 ? { kind: 'remove', parts: next() < 0.7 ? log.parts : [pickOf(log.parts)], open: files.map((f) => f.id).filter((f) => !log.parts.includes(f)) }
        : u < 0.5 && now.logs.length > 1 ? { kind: 'join', logs: [log.id, now.logs.find((l) => l !== log)!.id] }
          : u < 0.75 && log.parts.length > 1 ? { kind: 'split', log: log.id, at: log.parts[1] } : { kind: 'move', part: pickOf(log.parts), to: next() < 0.5 ? null : pickOf(now.logs).id };
      try {
        core.group([...edits, e]);
      } catch {
        continue; // Not an edit the page could make here.
      }
      edits = [...edits, e];
      if (k >= 1) states.push(st(edits));
    }
    if (!states.length) continue;
    if (free(files, states).parts.length) freed++;
    else kept++;
  }
  assert.ok(freed > 50 && kept > 20, `freed ${freed}, kept ${kept}`);
});
