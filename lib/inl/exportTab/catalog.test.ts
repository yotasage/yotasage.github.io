// Step E1 of docs/inl-dnl/milestones-7.md (D83, D57): the catalogue on a synth pair, a synth ADC log, a DAC log
// without runs, the Sweep and the settling chart, with `SourceFacts` built here as the provider will fill them; every
// kind of a source's type is listed, a missing one disabled with its reason, never hidden.
import assert from 'node:assert/strict';
import test from 'node:test';
import { CATALOG, catalogKind, checkOptions, defaultOptions, isCatalogKind, kindsFor, NO_FACTS, optionSpecs, type SourceFacts } from './catalog';

const pairFacts: SourceFacts = { ...NO_FACTS, kind: 'dac', pair: true, codes: 64, runs: 3, sources: 3, driftModel: true, auxiliary: false, bits: true, allan: true };
const adcFacts: SourceFacts = { ...NO_FACTS, kind: 'adc', codes: 256, adcMode: 'histogram', sources: 1 };
const noRuns: SourceFacts = { ...NO_FACTS, kind: 'dac', codes: 64, runs: 0, sources: 1 };

const byKind = (f: SourceFacts) => Object.fromEntries(kindsFor(f).map((k) => [k.kind, k]));

test('catalog: every item is well formed and unique, with an extension for each data item', () => {
  const kinds = CATALOG.map((k) => k.kind);
  assert.equal(new Set(kinds).size, kinds.length);
  for (const k of CATALOG) {
    assert.match(k.kind, /^[a-z][a-z0-9-]{0,31}$/);
    // K27b (BL893): a combined figure is made from two of the list, never from a source of its own.
    assert.equal(k.sources.length > 0, k.kind !== 'combined', k.kind);
    assert.equal(k.formats === 'file', !!k.ext, k.kind);
    assert.equal(k.group === 'data', k.formats === 'file', k.kind);
    assert.equal(catalogKind(k.kind), k);
    assert.ok(isCatalogKind(k.kind));
  }
  assert.equal(isCatalogKind('nope'), false);
  assert.equal(isCatalogKind(3), false);
  // The page's chart kinds (chartLink.ts ChartTargetKind) are all there.
  for (const k of ['transfer', 'inl', 'dnl', 'hist', 'runs', 'drift', 'logs', 'pair', 'noise', 'updown', 'bits', 'allan', 'model', 'aux', 'adc-hist', 'adc-trans']) assert.ok(isCatalogKind(k), k);
  assert.deepEqual(CATALOG.filter((k) => k.oneCode).map((k) => k.kind), ['drift', 'allan', 'aux']);
});

test('catalog: the synth pair offers every DAC chart and Pair; Auxiliary disabled without its fit', () => {
  const s = byKind(pairFacts);
  for (const k of ['transfer', 'inl', 'dnl', 'hist', 'transfer-inl', 'runs', 'updown', 'runs-updown', 'drift', 'noise', 'pair', 'logs', 'bits', 'allan', 'model']) assert.equal(s[k]?.available, true, k);
  assert.equal(s.combined, undefined, 'never offered on its own');
  assert.deepEqual([s.aux.available, s.aux.reason], [false, 'inl.exp.why.aux']);
  assert.equal(s['adc-hist'], undefined, 'no ADC kinds on a DAC source');
  assert.equal(s.sweep, undefined);
  for (const k of ['codes-csv', 'visits-csv', 'runs-csv', 'levels-csv', 'report-pdf', 'report-html', 'numpy-script', 'session-python']) assert.equal(s[k]?.available, true, k);
  // K26b (BL892): INL has the weighted polynomial as an option, off by default.
  assert.deepEqual(defaultOptions('inl', true), { wpoly: 'off', layout: 'overlay' });
  assert.deepEqual(defaultOptions('codes-csv', true), {}, 'a data file has no layout');
  assert.deepEqual(optionSpecs('inl', false).map((o) => o.key), ['wpoly']);
  assert.deepEqual(checkOptions('inl', true, { layout: 'stacked', junk: 1 }), { wpoly: 'off', layout: 'stacked' });
  assert.deepEqual(checkOptions('inl', true, { layout: 'diagonal', wpoly: 'on' }), { wpoly: 'on', layout: 'overlay' });
  assert.deepEqual(defaultOptions('allan', false), { ci: 'off' });
  assert.deepEqual(defaultOptions('updown', false), { udBars: 'off', keepOffset: 'off', half: 'off', one: 'off', limit: 'off' });
  assert.deepEqual(defaultOptions('noise', false), { pairNoise: 'off', ratio: 'off' });
});

test('catalog: a DAC log without runs lists Runs, Up/down and the runs CSV disabled with their reason, and no Pair', () => {
  const s = byKind(noRuns);
  for (const k of ['runs', 'updown', 'runs-csv']) assert.deepEqual([s[k].available, s[k].reason], [false, 'inl.exp.why.runs'], k);
  for (const k of ['model', 'aux', 'bits', 'allan']) assert.equal(s[k].available, false, k);
  assert.equal(s.model.reason, 'inl.exp.why.drift');
  assert.equal(s.bits.reason, 'inl.exp.why.bits');
  assert.equal(s.allan.reason, 'inl.exp.why.allan');
  for (const k of ['transfer', 'inl', 'dnl', 'hist', 'drift', 'noise', 'logs']) assert.equal(s[k].available, true, k);
  assert.equal(s.pair, undefined, 'Pair only on the pair');
  // Fewer than two codes: the result charts say so.
  const one = byKind({ ...noRuns, codes: 1 });
  assert.deepEqual([one.inl.available, one.inl.reason], [false, 'inl.exp.why.codes2']);
  assert.equal(one.drift.available, true);
  const none = byKind({ ...noRuns, codes: 0 });
  assert.equal(none.drift.reason, 'inl.exp.why.codes');
});

test('catalog: a synth ADC log in histogram mode offers both charts; stepped mode the transitions only; no result none', () => {
  const s = byKind(adcFacts);
  assert.deepEqual(Object.keys(s), ['adc-hist', 'adc-trans', 'adc-hist-trans', 'adc-codes-csv', 'adc-results-csv', 'adc-hist-csv', 'adc-steps-csv', 'adc-script', 'report-pdf', 'report-html', 'session-python']);
  assert.deepEqual(Object.values(s).filter((k) => !k.available).map((k) => [k.kind, k.reason]), [['adc-steps-csv', 'inl.exp.why.adcSteps']]);
  const st = byKind({ ...adcFacts, adcMode: 'stepped' });
  assert.deepEqual([st['adc-hist'].available, st['adc-hist'].reason], [false, 'inl.exp.why.adcHist']);
  assert.equal(st['adc-trans'].available, true);
  assert.equal(st['adc-steps-csv'].available, true);
  const no = byKind({ ...adcFacts, adcMode: null });
  assert.deepEqual([no['adc-trans'].available, no['adc-trans'].reason], [false, 'inl.exp.why.adc']);
  assert.equal(no['report-pdf'].available, true);
});

test('catalog: the Sweep and the settling chart, each one kind with its options', () => {
  const sw = kindsFor({ ...NO_FACTS, kind: 'sweep', lanes: 5 });
  assert.deepEqual(sw.map((k) => [k.kind, k.available]), [['sweep', true]]);
  assert.equal(kindsFor({ ...NO_FACTS, kind: 'sweep' })[0].reason, 'inl.exp.why.lanes');
  assert.deepEqual(defaultOptions('sweep', false), { lanes: '', from: 0, to: 0 });
  const se = kindsFor({ ...NO_FACTS, kind: 'settling', steps: 0 });
  assert.deepEqual(se.map((k) => [k.kind, k.available, k.reason]), [['settling', false, 'inl.exp.why.steps']]);
  assert.equal(catalogKind('settling')!.formats, 'figure');
  assert.deepEqual(checkOptions('settling', false, { offsets: 'x' }), { offsets: 0, of: '', bandLen: 0, atMs: 0 });
  // K18b: the old `step` option (never drawn) is dropped.
  assert.deepEqual(checkOptions('settling', false, { step: 3, offsets: 12, of: 'step', atMs: 1.76e12 }), { offsets: 12, of: 'step', bandLen: 0, atMs: 1.76e12 });
  assert.deepEqual(defaultOptions('nope', false), {});
});
