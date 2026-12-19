// Step E2b of docs/inl-dnl/milestones-7.md (D83): every other chart kind of the Export tab's catalogue (comparisons,
// architecture, drift, the Sweep from a core request, the settling chart) built by components/Inl/export/inputs/ from a
// session filled by the worker core in Node (sessionFixture.ts) gives the Default SVG of the code before the move, byte
// for byte (the cases in inputsCases.ts; the hashes in inputs-svg-e2b.json were recorded through copies of the
// components' hooks and effects as they were). Apart from inputs.test.ts because the comparison charts' words
// (i18nRegister/inlLater) are registered here and E2a's hashes were recorded without them.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import '../../ui/i18nRegister/inl';
import '../../ui/i18nRegister/inlNotes';
import '../../ui/i18nRegister/inlLooks2';
import '../../ui/i18nRegister/inlLater';
import { translate } from '../../ui/i18nCore';
import type { TFunc } from '../../ui/i18n';
import { setFontFileLoader } from '../../plotter/fonts/load';
import { figureBlob } from './figures';
import { sessionFixture } from './sessionFixture';
import { e2bHashes, type E2bImpl } from './inputsCases';
import { archInput, archView } from '../../../components/Inl/export/inputs/arch';
import { compareData, compareInput } from '../../../components/Inl/export/inputs/compare';
import { driftInput, driftView } from '../../../components/Inl/export/inputs/drift';
import { settlingInput, stepsOf } from '../../../components/Inl/export/inputs/settling';
import { SweepRequests, sweepInput, type SweepProgress } from '../../../components/Inl/export/inputs/sweep';

const root = process.cwd();
setFontFileLoader(async (f) => new Uint8Array(readFileSync(join(root, 'node_modules', ...f.pkg.split('/'), 'files', f.file))));
const t: TFunc = (k, v) => translate('en', k, v);
const sha = (s: string) => createHash('sha256').update(s).digest('hex');

const BEFORE_E2B: Record<string, string> = JSON.parse(readFileSync(join(root, 'lib', 'inl', 'export', 'inputs-svg-e2b.json'), 'utf8'));
const progress: SweepProgress[] = [];
const moved: E2bImpl = {
  compare(kind, sources, source, x, metas, code, o, tt) {
    const data = compareData(kind, sources, source, x, metas, o.interval, code, tt);
    return data && compareInput(kind, data, source, { guides: o.guides, diffView: o.diffView, side: o.side, style: o.style, names: o.names }, tt);
  },
  arch(kind, source, code, change, o, tt) {
    const v = archView(kind, source, o.interval, code, change, tt);
    return v && archInput(v, source.colour, { style: o.style, names: o.names }, tt);
  },
  drift(kind, source, code, auxName, o, tt) {
    const v = driftView(kind, source, o.interval, code, auxName, tt);
    return v && driftInput(v, source.colour, { style: o.style, names: o.names }, tt);
  },
  async sweep(x, traces, width, height, tt) {
    const s = await new SweepRequests().lanes(x, { traces, width, height, t: tt, onProgress: (p) => progress.push(p) });
    return s && ((th, w, h) => sweepInput(s, th, w, h, undefined, { traces: {} }, {}));
  },
  settling: (x, log, tt) => settlingInput(stepsOf(x, log), tt),
};

test('E2b: every comparison, architecture, drift, Sweep and settling kind, built from the session, draws the Default SVG of the code before the move', async () => {
  const got = await e2bHashes(moved, t, async (name, size, build) => sha(await (await figureBlob({ size, build }, 'svg', name)).text()));
  assert.equal(Object.keys(got).length, 88);
  assert.deepEqual(Object.keys(got).sort(), Object.keys(BEFORE_E2B).sort(), 'the same cases as recorded');
  const differ = Object.keys(got).filter((k) => got[k] !== BEFORE_E2B[k]);
  // E4d moved the common mode's note and the bit names on purpose: INL_INPUTS_WRITE=1 records the hashes again.
  if (process.env.INL_INPUTS_WRITE === '1') writeFileSync(join(root, 'lib', 'inl', 'export', 'inputs-svg-e2b.json'), `${JSON.stringify(got, null, 1)}\n`);
  if (process.env.INL_INPUTS_WRITE === '1') console.log(`inputs-svg-e2b.json: ${differ.join(', ')}`);
  assert.deepEqual(process.env.INL_INPUTS_WRITE === '1' ? [] : differ, [], 'every Default SVG as before the move');
  const none = Object.keys(got).filter((k) => got[k] === 'none');
  // K7p (BL285): the pair's Averaging is its differential's (`diffAllan`), so every case draws (its four hashes recorded then).
  assert.deepEqual(none, [], 'every source has its Averaging chart');
  assert.deepEqual(progress.slice(0, 4).map((p) => `${p.done}/${p.of}`), ['0/3', '1/3', '2/3', '3/3'], 'the Sweep passes its progress on');
});

test('E2b: a Sweep ask replaced by a later one, or cancelled, gives null and never the other\'s lanes', async () => {
  const fx = await sessionFixture();
  const r = new SweepRequests();
  const ask = { traces: { diff: true, p: false, n: false, cm: false }, width: 760, height: 440, t };
  const first = r.lanes(fx.x, ask);
  const second = r.lanes(fx.x, { ...ask, traces: { diff: true, p: true, n: true, cm: true } });
  assert.equal(await first, null, 'the older ask is dropped');
  const lane = await new SweepRequests().lanes(fx.x, ask);
  assert.deepEqual((await second)?.lanes.map((l) => l.id).filter((id) => !lane!.lanes.some((q) => q.id === id)), ['p', 'n', 'cm'], 'P, N and the common mode added to A − B and the other logs');
  assert.equal(r.generation, 2, "the generation of its own");
  const third = r.lanes(fx.x, ask);
  r.cancel();
  assert.equal(await third, null, 'a cancelled ask is dropped');
});
