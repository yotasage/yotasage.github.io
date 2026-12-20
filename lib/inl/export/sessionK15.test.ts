// Step K15 (BL264, BL273): the unit and the datasheet limits' forms in the settings link and the session's stages:
// read back as written, old stages without them read as before, bad values refused with their path.
import assert from 'node:assert/strict';
import test from 'node:test';
import { EMPTY_STAGES } from '../../../components/Inl/stageEdit';
import type { StageEdit } from '../../../components/Inl/stageEdit';
import { linkHash, parseLinkHash, readStages } from './session';

const RICH: StageEdit = {
  ...EMPTY_STAGES,
  unit: 'pctfs',
  limits: { inl: 0.05, dnl: null, inlForm: { unit: 'pctfs', rows: [{ from: 0, to: 31, v: 0.02 }, { from: 32, to: 63, v: 0.1 }] }, dnlForm: { curve: true, rows: [{ from: 1, to: 1, v: 0.3 }, { from: 63, to: 63, v: 0.5 }] }, check: 'value' },
};

test('K15: the unit and the limits\' forms travel in the link and read back as written', () => {
  const hash = linkHash({ stages: RICH, flagsIn: false })!;
  const r = parseLinkHash(hash)!;
  assert.ok(r.ok, JSON.stringify(r));
  if (r.ok) {
    assert.equal(r.value.stages.unit, 'pctfs');
    assert.deepEqual(r.value.stages.limits, RICH.limits);
  }
  const plain = readStages(JSON.parse(JSON.stringify(EMPTY_STAGES)), 'stages');
  assert.equal(plain.unit, undefined, 'a state made before K15 reads as LSB');
  assert.deepEqual(plain.limits, { inl: null, dnl: null }, 'and its limits as one number each');
});

test('K15: a bad unit, form or row is refused with its path', () => {
  const bad = (stages: unknown, re: RegExp) => assert.throws(() => readStages(stages, 'stages'), re);
  bad({ ...EMPTY_STAGES, unit: 'mV' }, /stages\.unit/);
  bad({ ...EMPTY_STAGES, limits: { inl: 1, dnl: null, inlForm: { unit: 'A' } } }, /stages\.limits\.inlForm\.unit/);
  bad({ ...EMPTY_STAGES, limits: { inl: 1, dnl: null, inlForm: { rows: [{ from: 5, to: 2, v: 1 }] } } }, /stages\.limits\.inlForm\.rows\[0\]\.to/);
  bad({ ...EMPTY_STAGES, limits: { inl: 1, dnl: null, dnlForm: { rows: [{ from: 0, to: 2, v: 0 }] } } }, /stages\.limits\.dnlForm\.rows\[0\]\.v/);
  bad({ ...EMPTY_STAGES, limits: { inl: 1, dnl: null, check: 'interval' } }, /stages\.limits\.check/);
  bad({ ...EMPTY_STAGES, limits: { inl: 1, dnl: null, inlForm: { rows: Array.from({ length: 65 }, (_, i) => ({ from: i, to: i, v: 1 })) } } }, /at most 64/);
});
