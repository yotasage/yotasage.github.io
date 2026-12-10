// Step T1a (D66, D70, D72): the registry of the theory's figures and their numbering, and one hash per figure of its
// data rounded to 1e-9 (frame.ts `figCanon`), the same on Node 22 (the GitHub Pages build) and Node 26. A changed hash
// means a figure's data changed: on purpose only, said in the step's notes.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { rampFig, RAMP_DEFAULT } from './adcFig';
import { carryFig, weightsFig } from './bitsFig';
import { figProblems } from './figCheck';
import { FIG_BY_ID, figDomId, figNumbers, figRefIds, THEORY_FIGS } from './figures';
import { figCanon, type FigData } from './frame';
import { anatomyFig, linesFig, offsetGainFig, SUM_SLIDER, sumFig } from './linesFig';
import { allanFig } from './noiseFig';
import { runTermFig, visitsFig } from './poolFig';

test('registry: twenty figures, ranks 1–20, numbers 1–20 in reading order, at least one per topic', () => {
  assert.equal(THEORY_FIGS.length, 20);
  assert.equal(new Set(THEORY_FIGS.map((f) => f.id)).size, 20);
  assert.deepEqual([...THEORY_FIGS.map((f) => f.rank)].sort((a, b) => a - b), Array.from({ length: 20 }, (_, i) => i + 1));
  assert.deepEqual(THEORY_FIGS.map((f) => f.no), Array.from({ length: 20 }, (_, i) => i + 1));
  assert.equal(new Set(THEORY_FIGS.map((f) => f.topic)).size, 7);
  assert.deepEqual(THEORY_FIGS.filter((f) => f.interactive).map((f) => f.id), ['sum', 'ramp']);
  const byRank = [...THEORY_FIGS].sort((a, b) => a.rank - b.rank).map((f) => f.id);
  assert.deepEqual(byRank.slice(0, 10), ['anatomy', 'lines', 'sum', 'visits', 'ramp', 'carry', 'allan', 'offsetGain', 'weights', 'runTerm']);
  assert.ok(THEORY_FIGS.every((f) => (f.rank <= 10) === (f.data === 'T1a')));
  for (const f of THEORY_FIGS) {
    if (f.after.startsWith('fig:')) assert.ok(FIG_BY_ID.has(f.after.slice(4)), `${f.id} follows a figure`);
    else assert.match(f.after, new RegExp(`^${f.topic}\\.p\\d(\\+eq)?$`), `${f.id} follows a paragraph of its topic`);
    assert.ok(!figDomId(f.id).startsWith('inl-theory-'));
  }
});

test('figNumbers: reading order over nested block lists, unknown and repeated figures left out', () => {
  const blocks = [[{ p: 'lines.p1' }, { fig: 'anatomy' }, { eq: 'x' }, { fig: 'nope' }], [{ fig: 'visits' }, { fig: 'anatomy' }], { fig: 'ramp' }];
  assert.deepEqual([...figNumbers(blocks)], [['anatomy', 1], ['visits', 2], ['ramp', 3]]);
  // Every figure placed after the block the registry names gives the planned numbers.
  const all = figNumbers(THEORY_FIGS.map((f) => ({ fig: f.id })));
  for (const f of THEORY_FIGS) assert.equal(all.get(f.id), f.no);
  assert.deepEqual(figRefIds('As {fig:anatomy} shows, and {fig:sum}; not {fig:}.'), ['anatomy', 'sum']);
});

/** sha256 of each figure's canonical data (`figCanon`, numbers to 1e-9). */
const HASHES: Record<string, string> = {
  anatomy: '371c48f044a9e6379670ac33aa3819106762d0e4a3b8afded9cd96062dd93d2b',
  lines: 'b7c7c6e369545be0460d4cd2fc0f5b3815a86f793f581a22e8ddf02ae314abbb',
  sum: '690cd5ac87bf2a02ba5379e44b7e14de931129f47ade8ea7e1c2f0ce6253afc9',
  'sum-1.35': '3affde4b9debe509c2547690f6f0d482ace6693a3d3f8c550c6d052e73775e0d',
  offsetGain: '76a2b8d95aa8d219543b66dc3e5e54f66b8a080784f216e78e735259fe9123f8',
  visits: '6f2974db4b87e3142901dd4adbc822d43339732771073799b7898eb8f0db4f6d',
  runTerm: '257cfc205cf0d2ce9d6a340ac2e1a2bfa786eef34094890609dac4d08b7016b5',
  weights: '1fed933ccdd72675d939f116af22e6f6981f6aab62c935415446d64dec31de20',
  carry: '356903ff76dd4663b6537cfc1dcb63c23f52d23641ba5d33fb018735fa4b5c55',
  allan: 'b4a69db74885f86073041a7ab7f84162b589c0376929fc0a590fceab43a643f7',
  ramp: '71b97f38bcf5088c3510b7b8638d11ba3dc66666e62568d7502cf785890e2dce',
  'ramp-1e6': '2993cd52e5baafff2f5fa3066633fec862e3b707f7122abc2bee42c7b61b2a3c',
};

test('one hash per figure of its data rounded to 1e-9, every item inside the view box', () => {
  const t0 = performance.now();
  const figs: Record<string, FigData> = {
    anatomy: anatomyFig(), lines: linesFig(), sum: sumFig(SUM_SLIDER.value), offsetGain: offsetGainFig(), visits: visitsFig(), runTerm: runTermFig(),
    weights: weightsFig(), carry: carryFig(), allan: allanFig(), ramp: rampFig(RAMP_DEFAULT),
  };
  const ms = performance.now() - t0;
  figs['sum-1.35'] = sumFig(-1.35);
  figs['ramp-1e6'] = rampFig(6);
  const got: Record<string, string> = {};
  for (const [k, f] of Object.entries(figs)) {
    assert.deepEqual(figProblems(f), [], k);
    assert.ok(f.keys.length > 0, `${k} has words`);
    assert.ok(FIG_BY_ID.has(f.id));
    got[k] = createHash('sha256').update(figCanon(f)).digest('hex');
  }
  const bad = Object.keys(HASHES).filter((k) => got[k] !== HASHES[k]);
  if (bad.length) console.log(`figure hashes on Node ${process.versions.node} (V8 ${process.versions.v8}):\n${JSON.stringify(got, null, 2)}`);
  assert.deepEqual(bad, [], 'a figure\'s data differs from its hash');
  // Timed for the notes (D72: under 30 ms on the workstation's first render), not asserted: CI runners vary.
  console.log(`the ten figures' data on first use: ${ms.toFixed(1)} ms`);
});
