// Step E2a of docs/inl-dnl/milestones-7.md (D83): the chart inputs of components/Inl/export/inputs/ built from a session
// filled by the worker core in Node (sessionFixture.ts: the owner-like synthetic pair and the core's ADC fixture logs,
// with and without the drift model), every results kind of every DAC source (the screen's figure with and without its
// options, and the report's plain chart) and every ADC kind of every ADC log, give the Default SVG that figures.ts wrote
// from the code before the move, byte for byte: inputs-svg.json holds the SHA-256 of each, recorded from the base commit
// (ResultCharts.tsx's figure input, reportInput.ts' chartsOf and adcFigure.ts' adcFigureInput as they were). And the
// catalogue's facts of every source.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import '../../ui/i18nRegister/inl';
import '../../ui/i18nRegister/inlNotes';
import '../../ui/i18nRegister/inlLooks2';
import { translate } from '../../ui/i18nCore';
import type { TFunc } from '../../ui/i18n';
import { setFontFileLoader } from '../../plotter/fonts/load';
import type { DisplayList } from '../../plotter/scene/list';
import { adcList } from '../chart/adc';
import { resultsList, RESULTS_KINDS } from '../chart/results';
import type { ChartTheme } from '../chart/theme';
import { kindsFor } from '../exportTab/catalog';
import type { ChartStyle } from '../plot/frame';
import { figureBlob, type FigureSize } from './figures';
import { sessionFixture } from './sessionFixture';
import { adcChartWords, adcInput } from '../../../components/Inl/export/inputs/adc';
import { sourceFacts } from '../../../components/Inl/export/inputs/facts';
import { resultsInput, resultsParts, type ResultsOptions, type ResultsPartsOptions } from '../../../components/Inl/export/inputs/results';

const root = process.cwd();
setFontFileLoader(async (f) => new Uint8Array(readFileSync(join(root, 'node_modules', ...f.pkg.split('/'), 'files', f.file))));
const t: TFunc = (k, v) => translate('en', k, v);
const SIZE = { width: 760, height: 440 };
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const svgOf = async (name: string, build: (th: ChartTheme, s: FigureSize) => DisplayList) => sha(await (await figureBlob({ size: SIZE, build }, 'svg', name)).text());
const BEFORE: Record<string, string> = JSON.parse(readFileSync(join(root, 'lib', 'inl', 'export', 'inputs-svg.json'), 'utf8'));

// The cases of the recording: no options, and every option with trace looks and names.
const NAMES = { inl: 'INL here', dnl: 'DNL here', level: 'Level here', compare: 'Compared here' };
const STYLE: ChartStyle = { traces: { inl: { colour: '#D55E00', width: 2 }, dnl: { colour: '#009E73' }, level: { dash: 'dashed' }, half: { hidden: true }, 'poly:3': { dash: 'dotted' }, bins: { colour: '#CC79A7' } } };
const ADC_STYLE: ChartStyle = { traces: { counts: { colour: '#CC79A7' }, ideal: { dash: 'dashed' }, dnl: { width: 2 }, inl: { colour: '#E69F00' } } };
const ADC_NAMES = { ideal: 'Ideal here', counts: 'Counts here' };
type Options = ResultsOptions & ResultsPartsOptions;
interface Case { o: Options; looks: boolean }
const OPTS: Record<string, Case> = {
  plain: { o: { interval: '95', guides: { half: false, one: false, inlLimit: null, dnlLimit: null }, poly: false, beforeAfter: false }, looks: false },
  all: { o: { interval: 'u', guides: { half: true, one: true, inlLimit: 0.5, dnlLimit: 0.3 }, poly: true, beforeAfter: true }, looks: true },
};

test('E2a: every results and ADC kind of every source, built from the session, draws the Default SVG of the code before the move', async () => {
  const got: Record<string, string> = {};
  for (const drift of [false, true]) {
    const fx = await sessionFixture({ drift });
    const tag = drift ? 'drift' : 'pooled';
    // The fixture gives what the options draw: carries and fits on the pair, the drift model's faint comparison.
    assert.deepEqual(fx.sources.map((s) => s.name), ['A − B', 'A', 'B']);
    assert.ok(fx.sources.every((s) => s.arch?.carries && s.arch.poly.fits.length >= 2), 'carries and polynomial fits on every source');
    assert.equal(fx.sources.every((s) => s.driftShown), drift, 'the drift model shown');
    assert.ok(fx.sources.every((s) => s.other), 'the other table of the comparison');
    for (const src of fx.sources) {
      for (const kind of RESULTS_KINDS) {
        for (const [on, c] of Object.entries(OPTS)) {
          const o: Options = { ...c.o, view: undefined, style: c.looks ? STYLE : undefined, names: c.looks ? NAMES : undefined };
          const ri = resultsInput(src, kind, o, t, resultsParts(src, o, t)!);
          got[`results/${tag}/${src.name}/${kind}/${on}`] = await svgOf(`${src.name} ${kind}`, (th, s) => resultsList(ri(th, s.width, s.height)).list);
        }
      }
    }
    // reportInput.ts: the plain chart, the looks of its kind.
    for (const src of fx.sources) {
      for (const kind of ['inl', 'dnl'] as const) {
        for (const [on, c] of Object.entries(OPTS)) {
          const o: Options = { interval: c.o.interval, guides: { half: false, one: false, inlLimit: c.o.guides.inlLimit, dnlLimit: c.o.guides.dnlLimit }, poly: false, beforeAfter: false, plain: true, style: c.looks ? STYLE : { traces: {} }, names: c.looks ? NAMES : {} };
          const ri = resultsInput(src, kind, o, t, resultsParts(src, o, t)!);
          got[`report/${tag}/${src.name}/${kind}/${on}`] = await svgOf(`${src.name} ${kind}`, (th, s) => resultsList(ri(th, s.width, s.height)).list);
        }
      }
    }
    if (drift) continue;
    assert.deepEqual(fx.adc.map((a) => [a.name, a.result?.mode]), [['adc-sine', 'histogram'], ['adc-in', 'stepped']]);
    for (const a of fx.adc) {
      for (const kind of ['hist', 'trans'] as const) {
        for (const look of [false, true]) {
          const b = adcInput(a, kind, adcChartWords(t, a), undefined, look ? { style: ADC_STYLE, names: ADC_NAMES } : undefined);
          got[`adc/${tag}/${a.name}/${kind}/${look ? 'looks' : 'plain'}`] = b ? await svgOf(`${a.name} ${kind}`, (th, s) => adcList(b(th, s.width, s.height)).list) : 'none';
        }
      }
    }
  }
  assert.equal(Object.keys(got).length, 80);
  assert.deepEqual(Object.keys(got).sort(), Object.keys(BEFORE).sort(), 'the same cases as recorded');
  const differ = Object.keys(got).filter((k) => got[k] !== BEFORE[k]);
  // E4d moved the common mode's note and the bit names on purpose: INL_INPUTS_WRITE=1 records the hashes again.
  if (process.env.INL_INPUTS_WRITE === '1') writeFileSync(join(root, 'lib', 'inl', 'export', 'inputs-svg.json'), `${JSON.stringify(got, null, 1)}\n`);
  if (process.env.INL_INPUTS_WRITE === '1') console.log(`inputs-svg.json: ${differ.join(', ')}`);
  assert.deepEqual(process.env.INL_INPUTS_WRITE === '1' ? [] : differ, [], 'every Default SVG as before the move');
});

test('E2a: the catalogue\'s facts of every source of the session', async () => {
  const fx = await sessionFixture();
  const entries = sourceFacts(fx.x, fx.sources, fx.adc);
  const of = (kind: string, name: string) => entries.find((e) => e.ref.kind === kind && e.ref.name === name)!;
  const avail = (kind: string, name: string) => Object.fromEntries(kindsFor(of(kind, name).facts).map((k) => [k.kind, k.available ? true : k.reason]));
  assert.deepEqual(entries.map((e) => `${e.ref.kind}:${e.ref.name}`), ['dac:A − B', 'dac:A', 'dac:B', 'adc:adc-sine', 'adc:adc-in', 'sweep:Sweep', 'settling:A', 'settling:B', 'theory:Theory']);
  assert.equal(of('dac', 'A − B').ref.id, 'pair');
  assert.equal(of('dac', 'A − B').ref.sha256, null);
  assert.match(of('dac', 'A').ref.sha256 ?? '', /^[0-9a-f]{64}$/, 'a log of one file keeps its SHA-256');
  const pair = avail('dac', 'A − B');
  const a = avail('dac', 'A');
  for (const k of ['transfer', 'inl', 'dnl', 'hist', 'runs', 'updown', 'drift', 'noise', 'logs', 'bits']) assert.equal(pair[k], true, `pair ${k}`);
  assert.equal(pair.allan, true, 'K7p (BL285): the pair\'s differential has its own Allan curves');
  assert.equal(pair.pair, true);
  assert.equal(a.pair, undefined, 'the Pair chart is the pair\'s alone');
  assert.equal(pair.model, true, 'the drift model is fitted beside the pooled table');
  assert.equal(pair.aux, 'inl.exp.why.aux');
  assert.equal(avail('adc', 'adc-sine')['adc-hist'], true);
  assert.equal(avail('adc', 'adc-in')['adc-hist'], 'inl.exp.why.adcHist', 'a stepped test has no code histogram');
  assert.equal(avail('adc', 'adc-in')['adc-trans'], true);
  // K25a (BL497): the lanes a new Sweep figure draws: the pair's A − B (in place of A and B), then the three other logs.
  assert.equal(of('sweep', 'Sweep').facts.lanes, 4, 'A − B and the three other logs');
  assert.ok(of('settling', 'A').facts.steps > 10);
  assert.deepEqual(entries.filter((e) => e.ref.kind === 'dac').map((e) => [e.facts.driftModel, e.facts.runs, e.facts.codes, e.facts.sources]), [[true, 4, 16, 3], [true, 4, 16, 3], [true, 4, 16, 3]], 'drift model, runs, codes, sources');
});
