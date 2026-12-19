// Step K7p (BL286, BL285, BL287, BL271, BL272): the page halves of K7's engine results. The choices kept with the stage
// settings (`ArchEdit`) and how they reach the engine, the session file and the link; the Averaging chart's bounds and
// the pair's differential; the weighted polynomial on the INL chart; Up/down's bars and offset; the pair's Noise.
import assert from 'node:assert/strict';
import test from 'node:test';
import '../ui/i18nRegister/inl';
import '../ui/i18nRegister/inlLater';
import { translate } from '../ui/i18nCore';
import type { TFunc } from '../ui/i18n';
import { allanList } from './chart/arch';
import { resultsList } from './chart/results';
import { LIGHT_THEME } from './chart/theme';
import { checkSettings, type InlSettingsV1 } from './worker/protocol';
import { readStages } from './export/session';
import { sessionFixture } from './export/sessionFixture';
import { applyStages, EMPTY_STAGES, type StageEdit } from '../../components/Inl/stageEdit';
import { archInput, archView } from '../../components/Inl/export/inputs/arch';
import { resultsInput, resultsParts } from '../../components/Inl/export/inputs/results';
import { compareData } from '../../components/Inl/export/inputs/compare';
import { PAIR_SOURCE, resultSources } from '../../components/Inl/resultSources';
import { EMPTY_EDIT, settingsFor, type InlEditState, type InlSession } from '../../components/Inl/useInlSession';
import { synthLog, synthPart } from './synth';
import { InlCore } from './worker/core';

const t: TFunc = (k, v) => translate('en', k, v);
const tNb: TFunc = (k, v) => translate('nb', k, v);
const W = 640;
const H = 360;

const settingsOf = (st: StageEdit): InlSettingsV1 => {
  const s: InlSettingsV1 = { v: 1 };
  applyStages(s, st);
  return s;
};

test('K7p: only the engine choices that are set go to InlSettingsV1.arch, and the protocol takes them', () => {
  assert.equal(settingsOf(EMPTY_STAGES).arch, undefined);
  assert.equal(settingsOf({ ...EMPTY_STAGES, arch: { allanCi: true, wpoly: true, udBars: true, keepOffset: true, pairNoise: true, ratio: true, polySelect: 'ftest' } }).arch, undefined);
  const s = settingsOf({ ...EMPTY_STAGES, arch: { allanClip: true, polySelect: 'aic', polyEnds: true } });
  assert.deepEqual(s.arch, { allanClip: true, polySelect: 'aic', polyEnds: true });
  assert.equal(checkSettings(s), null);
  assert.match(checkSettings({ v: 1, arch: { polySelect: 'bic' } }) ?? '', /polySelect/);
  assert.match(checkSettings({ v: 1, arch: { allanClip: 1 } }) ?? '', /allanClip/);
});

test('K7p: the session file and the link keep the choices; a state made before K7p has none', () => {
  const st: StageEdit = { ...EMPTY_STAGES, arch: { allanCi: true, allanClip: true, wpoly: true, polySelect: 'aic', polyEnds: true, udBars: true, keepOffset: true, pairNoise: true, ratio: true } };
  assert.deepEqual(readStages(JSON.parse(JSON.stringify(st)), 'stages').arch, st.arch);
  assert.equal(readStages(JSON.parse(JSON.stringify(EMPTY_STAGES)), 'stages').arch, undefined);
  assert.throws(() => readStages({ arch: { polySelect: 'bic' } }, 'stages'), /polySelect/);
  assert.throws(() => readStages({ arch: { allanCi: 'yes' } }, 'stages'), /allanCi/);
});

test('K7p (BL285, BL286): the pair\'s Averaging reads its differential, the bounds draw as a band only when asked for', async () => {
  const { sources } = await sessionFixture();
  const pair = sources.find((s) => s.id === PAIR_SOURCE)!;
  assert.ok(pair.arch?.diffAllan?.codes.length, 'the differential has Allan curves');
  assert.equal(pair.arch!.allan, pair.arch!.diffAllan);
  const plain = archView('allan', pair, '95', null, false, t)!;
  assert.ok(plain.allan, 'the pair has an Averaging chart');
  assert.match(plain.note, /P − N of \d+ paired readings/);
  const draw = (v: ReturnType<typeof archView>) => {
    const b = archInput(v!, '#0072B2', {}, t)!;
    assert.ok('allan' in b);
    return allanList(b.allan(LIGHT_THEME, W, H));
  };
  const c0 = draw(plain);
  assert.ok(!c0.traces.some((q) => q.id === 'ci'), 'no bounds by default');
  const withCi = archView('allan', pair, '95', null, false, t, { others: false, strip: false, ci: true })!;
  assert.equal(withCi.allan!.bounds, true);
  const c1 = draw(withCi);
  assert.ok(c1.traces.some((q) => q.id === 'ci' && q.kind === 'band'));
  assert.equal(c1.list.items.length > c0.list.items.length, true);
  // The bounds hold the curve and the y range covers them.
  const cur = withCi.allan!.curves[0];
  for (let i = 0; i < cur.adev.length; i++) if (cur.ci!.lo[i] > 0) assert.ok(cur.ci!.lo[i] <= cur.adev[i] && cur.adev[i] <= cur.ci!.hi[i]);
  // A log keeps its own curves and no differential note.
  const log = sources.find((s) => s.id !== PAIR_SOURCE && s.arch?.allan?.codes.length)!;
  assert.doesNotMatch(archView('allan', log, '95', null, false, t)!.note, /paired readings/);
  // Norwegian words for every new key.
  for (const k of ['inl.arch.ci', 'inl.arch.clip', 'inl.arch.alpha.-1', 'inl.ud.keepOffset', 'inl.noise.cm', 'inl.arch.wpoly', 'inl.undo.on']) assert.notEqual(tNb(k), k);
});

test('K7p (BL286, BL287): the clipping, the order rule and the zero ends reach the engine', async () => {
  const { sources } = await sessionFixture({ stages: { arch: { allanClip: true, polySelect: 'aic', polyEnds: true } } });
  for (const s of sources.filter((q) => q.arch?.allan)) {
    for (const q of s.arch!.allan!.codes) for (const c of q.curves) assert.equal(c.ci!.clipped, c.ci!.beyond > 0);
    const ch = s.arch!.poly.chosen!;
    assert.equal(ch.settings.select, 'aic');
    assert.equal(ch.settings.endpoints, true);
    let at1 = 0;
    for (let j = 0; j < ch.coef.length; j++) at1 += ch.coef[j];
    assert.ok(Math.abs(at1) < 1e-9, 'zero at the last code');
  }
  const { sources: d } = await sessionFixture();
  for (const s of d.filter((q) => q.arch?.poly.chosen)) assert.equal(s.arch!.poly.chosen!.settings.select, 'ftest');
});

test('K7p (BL287): the weighted polynomial is a trace of its own on the INL chart, named with its order and reduced χ²', async () => {
  const { sources } = await sessionFixture();
  const src = sources.find((s) => s.arch?.poly.chosen)!;
  const off = resultsParts(src, { interval: '95' }, t)!;
  assert.equal(off.poly.length, 0);
  const on = resultsParts(src, { interval: '95', wpoly: true }, t)!;
  assert.equal(on.poly.length, 1);
  assert.equal(on.poly[0].id, 'wpoly');
  assert.match(on.poly[0].label, new RegExp(`order ${src.arch!.poly.chosen!.degree} \\(F-test\\), reduced χ²`));
  const c = resultsList(resultsInput(src, 'inl', { guides: { half: false, one: false, inlLimit: null, dnlLimit: null } }, t, on)!(LIGHT_THEME, W, H));
  assert.ok(c.traces.some((q) => q.id === 'wpoly'));
  assert.equal(c.polys, 1);
});

/** A log of 16 codes, two runs up and two down, the second pair 0.4 LSB higher going up (an offset between directions). */
async function updownSession(): Promise<{ x: InlSession; sources: ReturnType<typeof resultSources> }> {
  const lsbV = 0.05;
  const lg = synthLog({
    name: 'U', seed: 5, startMs: new Date(2026, 11, 1, 9).getTime(), intervalMs: 1000, noise: { whiteV: 3e-5, ppm: 0, flickerV: 0 }, settleTauS: 0.05, transitional: 0,
    dac: { codes: 16, zeroV: 0, lsbV, randomLsb: 0.1, seed: 6 },
    steps: ([1, -1, 1, -1] as const).map((dir) => ({ kind: 'run' as const, dir, dwell: 40 })),
    runShifts: [{ offsetV: 0.2 * lsbV }, { offsetV: -0.2 * lsbV }, { offsetV: 0.2 * lsbV }, { offsetV: -0.2 * lsbV }],
  });
  const core = new InlCore({ budgetMs: Infinity });
  const logs = core.addParts([synthPart(lg.truth)]);
  const edit = { ...EMPTY_EDIT } as InlEditState;
  const { settings } = settingsFor(edit, logs.logs, new Set());
  const result = await core.analyse(settings);
  const x = { phase: 'ready', logs, result, busy: false, error: null, cancelled: false, adc: { ids: [], logs: {} }, noDac: false, host: 'page', edit, view: edit, pairKey: null, candidate: false, undoLabel: null, redoLabel: null } as unknown as InlSession;
  return { x, sources: resultSources(x) };
}

test('K7p (BL271): Up/down\'s bars on up − down and the offset between directions kept', async () => {
  const { x, sources } = await updownSession();
  const src = sources[0];
  const base = compareData('updown', sources, src, x, [], '95', null, t)!;
  const bars = compareData('updown', sources, src, x, [], '95', null, t, { udBars: true })!;
  const kept = compareData('updown', sources, src, x, [], '95', null, t, { keepOffset: true })!;
  const diff = (d: typeof base) => d.lines.find((l) => l.id === 'diff')!;
  assert.ok(diff(base), 'two runs each way');
  assert.equal(diff(base).bars, null);
  assert.ok(Array.from(diff(bars).bars!).filter((v) => v > 0).length >= 12, 'a bar at nearly every code');
  assert.deepEqual(Array.from(diff(bars).values), Array.from(diff(base).values), 'the bars leave the means alone');
  // Without the offset kept the runs' offsets are removed; kept, up − down is about the 0.4 LSB between the directions.
  const mid = (a: Float64Array) => Array.from(a).filter(Number.isFinite).sort((p, q) => p - q)[a.length >> 1];
  assert.ok(Math.abs(mid(diff(base).values)) < 0.1, `removed: ${mid(diff(base).values)}`);
  assert.ok(Math.abs(mid(diff(kept).values) - 0.4) < 0.1, `kept: ${mid(diff(kept).values)}`);
  assert.match(kept.note, /offset between directions 20\.\d+ mV ± /);
  assert.doesNotMatch(base.note, /offset between directions/);
  assert.doesNotMatch(bars.note, /offset between directions/);
});

test('K7p (BL272): the pair\'s differential and common mode noise, the batch-means ratio', async () => {
  const { x, sources } = await sessionFixture();
  const pair = sources.find((s) => s.id === PAIR_SOURCE)!;
  const plain = compareData('noise', sources, pair, x, [], '95', null, t)!;
  assert.deepEqual(plain.noise!.series.map((q) => q.id), ['p', 'n']);
  const pn = compareData('noise', sources, pair, x, [], '95', null, t, { pairNoise: true, ratio: true })!;
  assert.deepEqual(pn.noise!.series.map((q) => q.id), ['diff', 'cm']);
  assert.equal(pn.noise!.series[1].name, 'Common mode');
  assert.ok(pn.noise!.series.every((q) => q.pts.x.length > 0));
  assert.match(pn.note, /batch-means ratio \d/);
  assert.equal(pn.noiseRatio, true);
  assert.doesNotMatch(plain.note, /batch-means ratio/);
});
