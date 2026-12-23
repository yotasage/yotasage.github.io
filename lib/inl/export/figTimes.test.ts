// K28 (BL711): markers by time in the Export tab's figures follow a time correction typed later, through undo, a session
// and a combined figure; the others stay.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { InlEditState } from '../../../components/Inl/useInlSession';
import { newFigure, type ExportFigure } from '../exportTab/doc';
import { combineFigures } from '../exportTab/parts';
import { readNote, type MarkerNote } from '../plot/annotateForm';
import type { TimeCorrections } from '../timeCorrection';
import type { LogInfo } from '../worker/protocol';
import { figuresOnTimes } from './figTimes';

const mk = (code: number): MarkerNote => ({ id: 'n1', kind: 'marker', subplot: 'main', trace: 'x', code, color: '' });
const fig = (id: string, kind: string, src: string, code: number): ExportFigure => newFigure(id, kind, { kind: 'dac', id: src, name: src, sha256: null }, id, { notes: [mk(code), { id: 'n2', kind: 'textbox', subplot: 'main', x: 1, y: 1, text: 'a', color: '' }] as unknown as ExportFigure['notes'] });
const logs = [{ id: 'A', startMs: 1000 }, { id: 'B', startMs: 1000 }] as unknown as LogInfo[];
const at = (times?: TimeCorrections) => ({ times, pairs: [{ p: 'A', n: 'B' }, { p: 'B', n: 'A', as: 'pair:b:a' }] }) as unknown as InlEditState;
const codes = (f: readonly ExportFigure[]) => f.map((q) => (q.notes[0] as unknown as MarkerNote).code);
const T = { A: { factor: 2, offsetMs: 10 } };

test('they move with the correction, come back with it, and only on the charts kept by a time', () => {
  const made = figuresOnTimes([fig('f1', 'drift', 'A', 2000), fig('f2', 'model', 'pair', 3000), fig('f3', 'aux', 'B', 4000), fig('f4', 'noise', 'A', 5), fig('f5', 'aux', 'pair:b:a', 4000)], at(), logs);
  assert.deepEqual(codes(made), [2000, 3000, 4000, 5, 4000]);
  assert.equal(figuresOnTimes(made, at(), logs), made, 'nothing to move: the same array');
  const on = figuresOnTimes(made, at(T), logs);
  assert.deepEqual(codes(on), [3010, 5010, 4000, 5, 4000]);
  assert.equal(on[2], made[2]);
  assert.equal(on[0].notes[1], made[0].notes[1]);
  // The log's own info once the correction is on: its first reading before it.
  const later = [{ id: 'A', startMs: 1010, time: { ...T.A, t0Ms: 1000 } }, logs[1]] as unknown as LogInfo[];
  assert.deepEqual(codes(figuresOnTimes(on, at({ A: { factor: 0.5, offsetMs: 0 } }), later)), [1500, 2000, 4000, 5, 4000]);
  assert.deepEqual(codes(figuresOnTimes(on, at(), later)), codes(made));
});

test('one made while a correction is on is on it; one kept in a file says which', () => {
  const [f] = figuresOnTimes([fig('f1', 'drift', 'A', 3010)], at(T), logs);
  assert.deepEqual(codes([f]), [3010]);
  const read = { ...f, notes: f.notes.map((n) => readNote(JSON.parse(JSON.stringify(n)))) } as unknown as ExportFigure;
  assert.deepEqual(read.notes[0], f.notes[0]);
  assert.deepEqual(codes(figuresOnTimes([read], at(), logs)), [2000]);
  assert.equal((readNote({ ...mk(1), on: { factor: 0, offsetMs: 1 } }) as MarkerNote).on, undefined);
});

test('no log open yet: left as they are, not taken as uncorrected', () => {
  const f = [fig('f1', 'drift', 'A', 3010)];
  assert.equal(figuresOnTimes(f, at(T), []), f);
});

test('in a combined figure each chart\'s markers follow their own log', () => {
  const c = newFigure('f3', 'combined', fig('f1', 'drift', 'A', 1).source, 'x', combineFigures(fig('f1', 'drift', 'A', 2000), fig('f2', 'aux', 'B', 2000), 'x', false));
  const [made] = figuresOnTimes([c], at(), logs);
  const got = figuresOnTimes([made], at(T), logs)[0].notes.filter((n) => n.kind === 'marker').map((n) => (n as unknown as MarkerNote).code);
  assert.deepEqual(got, [3010, 2000]);
});
