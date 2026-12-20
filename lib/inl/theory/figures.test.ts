// Step T1a (D66, D70, D72): the registry of the theory's figures and their numbering, and one hash per figure of its
// data rounded to 1e-9 (frame.ts `figCanon`), the same on Node 22 (the GitHub Pages build) and Node 26. A changed hash
// means a figure's data changed: on purpose only, said in the step's notes.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import * as adcMod from './adcFig';
import { rampFig, RAMP_DEFAULT, sineFig, steppedFig } from './adcFig';
import * as bitsMod from './bitsFig';
import * as driftMod from './driftFig';
import { driftFig } from './driftFig';
import { carryFig, weightsFig } from './bitsFig';
import { figProblems } from './figCheck';
import { FIG_BY_ID, figDomId, figNumbers, figRefIds, THEORY_FIGS } from './figures';
import { figCanon, type FigData } from './frame';
import * as fullscaleMod from './fullscaleFig';
import { bit0Fig, lsbDefFig } from './fullscaleFig';
import * as linesMod from './linesFig';
import * as noiseMod from './noiseFig';
import * as poolMod from './poolFig';
import { anatomyFig, dacAdcFig, linesFig, nonMonoFig, offsetGainFig, SUM_SLIDER, sumFig } from './linesFig';
import { allanFig, resolutionFig } from './noiseFig';
import { blocksFig, normaliseFig, runTermFig, topBitFig, visitsFig } from './poolFig';

// K20b (BL475): twenty-one, `drift` (rank 21) number 11 after runs.p3's equation, in a module of its own.
test('registry: twenty-one figures, ranks 1–21, numbers 1–21 in reading order, at least one per topic', () => {
  assert.equal(THEORY_FIGS.length, 21);
  assert.equal(new Set(THEORY_FIGS.map((f) => f.id)).size, 21);
  assert.deepEqual([...THEORY_FIGS.map((f) => f.rank)].sort((a, b) => a - b), Array.from({ length: 21 }, (_, i) => i + 1));
  assert.deepEqual(THEORY_FIGS.map((f) => f.no), Array.from({ length: 21 }, (_, i) => i + 1));
  assert.deepEqual(FIG_BY_ID.get('drift'), { id: 'drift', topic: 'runs', rank: 21, no: 11, after: 'runs.p3+eq', interactive: false, panels: 2, page: 'K20b', data: 'K20b', mod: 'driftFig' });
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

test("every figure's module exports its data function <id>Fig", () => {
  const mods: Record<string, Record<string, unknown>> = { linesFig: linesMod, poolFig: poolMod, bitsFig: bitsMod, noiseFig: noiseMod, adcFig: adcMod, fullscaleFig: fullscaleMod, driftFig: driftMod };
  for (const f of THEORY_FIGS) assert.equal(typeof mods[f.mod][`${f.id}Fig`], 'function', `${f.mod}.${f.id}Fig`);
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
// K20 (BL480): runTerm (Y ticks every 0.2), allan (its legend 2.5 units up) and ramp (the counts' plot 10 units right,
// its baseline the zero line) changed on purpose.
const HASHES: Record<string, string> = {
  anatomy: '371c48f044a9e6379670ac33aa3819106762d0e4a3b8afded9cd96062dd93d2b',
  lines: 'b7c7c6e369545be0460d4cd2fc0f5b3815a86f793f581a22e8ddf02ae314abbb',
  sum: '690cd5ac87bf2a02ba5379e44b7e14de931129f47ade8ea7e1c2f0ce6253afc9',
  'sum-1.35': '3affde4b9debe509c2547690f6f0d482ace6693a3d3f8c550c6d052e73775e0d',
  offsetGain: '76a2b8d95aa8d219543b66dc3e5e54f66b8a080784f216e78e735259fe9123f8',
  visits: 'aedaad5a3302b0725597f2a7f21ac8fa2f6c994aeda1a218e3a10ac96c375611',
  runTerm: 'da039a85e74e76324565b5af57b6860d034a2182cd18956a41ed7eb0bd12b9e9',
  weights: '7fe20b1466fe34f487d9169663b83e8a754db4bc51e8d65e9983867f060a15db',
  carry: '356903ff76dd4663b6537cfc1dcb63c23f52d23641ba5d33fb018735fa4b5c55',
  allan: '7514871dc71a180f01fba72905443fed320bf3a6825dcf06186ff085a9e76def',
  ramp: '648739643547f825e5c5691ce56e171c0332a50c0c5e251737d6811765697556',
  'ramp-1e6': '3f382149615adcd81236b6a25c642da4972bfbef5d690c960e000a48a983e729',
  // T1b: ranks 11–20.
  dacAdc: '396478bf0bb29c7b5a26c6778d510d0c13f9dfdbc81f5257718f262d8dad4f78',
  nonMono: '8db8280abe711609dbc02955ca6f5537f2792537adf9142668e55d74722cd774',
  blocks: '9ddb39f895b2dfa51e3f1f3f63d7b93a43abbc1167a2d4130646e7effe4a062d',
  normalise: 'e88a2dd959efb24ea1cecf03d5d8b664f83e24df174b2696025d9535671bcfa0',
  topBit: 'da40604ba31516cc44d148c2a4744a5d5bbc14e73b439bd0709766eabce419a6',
  resolution: '5a0dc6145544992c8c2c66abfbb4c546d631d302c85928fb106644045f027fd8',
  sine: 'a8f0c810c0f0be87dbde127e8f70cf84e479dae02738a4b2cff97c5daa19d45d',
  stepped: 'c7ce6f174343070148cabe0529ad1a34d2095a113a6edbbe5d7e413fc4b918fb',
  bit0: '85333ba3ae9c1d05e4324b2d9bce993f4f59c0e41beb26441870a70766e0adb5',
  lsbDef: '389e4db2b1468c16f5e0f3c95f4128c32ec3661bde27a318fb9b477d318afb4e',
  // K20b (BL475).
  drift: '1f9b6e2107ccade886814be8e322aea8ea28a5f493ad460f2b135a532c070edb',
};

test('one hash per figure (all twenty-one) of its data rounded to 1e-9, every item inside the view box', () => {
  const t0 = performance.now();
  const figs: Record<string, FigData> = {
    anatomy: anatomyFig(), lines: linesFig(), sum: sumFig(SUM_SLIDER.value), offsetGain: offsetGainFig(), visits: visitsFig(), runTerm: runTermFig(),
    weights: weightsFig(), carry: carryFig(), allan: allanFig(), ramp: rampFig(RAMP_DEFAULT),
  };
  const ms = performance.now() - t0;
  const t1 = performance.now();
  Object.assign(figs, {
    dacAdc: dacAdcFig(), nonMono: nonMonoFig(), blocks: blocksFig(), normalise: normaliseFig(), topBit: topBitFig(), resolution: resolutionFig(), sine: sineFig(), stepped: steppedFig(),
    bit0: bit0Fig(), lsbDef: lsbDefFig(),
  });
  const ms2 = performance.now() - t1;
  const t2 = performance.now();
  figs.drift = driftFig();
  const ms3 = performance.now() - t2;
  figs['sum-1.35'] = sumFig(-1.35);
  figs['ramp-1e6'] = rampFig(6);
  const got: Record<string, string> = {};
  for (const [k, f] of Object.entries(figs)) {
    assert.deepEqual(figProblems(f), [], k);
    assert.ok(f.keys.length > 0, `${k} has words`);
    assert.ok(FIG_BY_ID.has(f.id));
    // T1b: a label's word key is never also an axis's or a panel title's (one word cannot serve both).
    const frameKeys = new Set(f.panels.flatMap((p) => [p.key, ...p.plots.flatMap((pl) => [pl.x?.key, pl.y.key])]).filter(Boolean));
    for (const p of f.panels) for (const it of p.items) if (it.t === 'text' && it.key) assert.ok(!frameKeys.has(it.key), `${k}: label key ${it.key} is also an axis or title key`);
    got[k] = createHash('sha256').update(figCanon(f)).digest('hex');
  }
  const bad = Object.keys(HASHES).filter((k) => got[k] !== HASHES[k]);
  if (bad.length) console.log(`figure hashes on Node ${process.versions.node} (V8 ${process.versions.v8}):\n${JSON.stringify(got, null, 2)}`);
  assert.deepEqual(bad, [], 'a figure\'s data differs from its hash');
  // Timed for the notes (D72: under 30 ms on the workstation's first render), not asserted: CI runners vary.
  console.log(`the data on first use: ranks 1–10 ${ms.toFixed(1)} ms, ranks 11–20 ${ms2.toFixed(1)} ms, drift ${ms3.toFixed(1)} ms`);
  assert.equal(Object.keys(figs).length, 23, 'all twenty-one figures and two slider positions hashed');
});
