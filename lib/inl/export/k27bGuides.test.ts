// K27b (BL899): the Export tab's comparison figures with the ±0.5 and ±1 LSB guides and the typed limit: off by default,
// the Analyser's copied by Add the chart shown, drawn and written with a per-range limit named by its form.
import assert from 'node:assert/strict';
import test from 'node:test';
import { checkOptions, defaultOptions } from '../exportTab/catalog';
import { goldenFixturesB } from '../plot/goldenCasesB';
import { figureGuides, shownGuides, takesGuides } from '../../../components/Inl/export/inputs/guides';
import { chartOf } from '../../../components/Inl/export/look';
import { CASE_LIMITS, caseWords, guideCases } from './k27bCases';
import { figureSpec } from './pyspec/index';

const t = caseWords as never;

test('the options: on the four comparison charts only, off by default', () => {
  for (const k of ['runs', 'updown', 'logs', 'pair']) {
    assert.ok(takesGuides(k), k);
    const d = defaultOptions(k, false);
    assert.deepEqual([d.half, d.one, d.limit], ['off', 'off', 'off']);
    assert.equal(checkOptions(k, false, { limit: 'on', half: 'maybe' }).limit, 'on');
    assert.equal(checkOptions(k, false, { half: 'maybe' }).half, 'off');
  }
  for (const k of ['drift', 'noise', 'inl', 'model']) assert.ok(!takesGuides(k), k);
});

test('Add the chart shown: the switches as shown, the limit when one is typed', () => {
  assert.deepEqual(shownGuides('runs', { half: true, one: false }, CASE_LIMITS.range), { half: 'on', one: 'off', limit: 'on' });
  assert.deepEqual(shownGuides('logs', null, { inl: null, dnl: 0.5 }), { half: 'off', one: 'off', limit: 'off' });
  assert.deepEqual(shownGuides('drift', { half: true, one: true }, CASE_LIMITS.number), {});
});

test('the guides of a figure: none without the options, a number, a path with its name', () => {
  const table = goldenFixturesB().O.p.res.table;
  assert.deepEqual(figureGuides({}, CASE_LIMITS.range, table, t), { guides: { half: false, one: false }, names: {} });
  const n = figureGuides({ limit: 'on' }, CASE_LIMITS.number, table, t);
  assert.equal(n.guides.inlLimit, 0.3);
  assert.deepEqual(n.names, {});
  const r = figureGuides({ limit: 'on', one: 'on' }, CASE_LIMITS.range, table, t);
  assert.ok(r.guides.one && r.guides.inlPath && r.guides.inlPath.x.length > 0);
  assert.equal(r.names.limit, 'Limit per code range (LSB)');
});

test('drawn, and in the Python and TikZ spec: the guides and the limit on every line panel, the limit named once', () => {
  for (const c of guideCases()) {
    const traces = chartOf(c.fi).traces;
    const lim = traces.find((q) => q.id === 'limit');
    assert.ok(lim, `${c.name}: no limit drawn`);
    if (/range|curve/.test(c.name)) assert.match(lim.label, /^Limit (per code range|as a curve) \(LSB\)$/, c.name);
    const spec = figureSpec(c.fi);
    const all = spec.panels.flatMap((p) => p.series);
    assert.equal(all.filter((q) => q.trace === 'limit' && q.label !== null).length, 1, c.name);
    assert.equal(all.find((q) => q.trace === 'limit' && q.label !== null)?.label, lim.label, c.name);
    const { fig } = c.draw();
    assert.ok(fig.list.items.length > 0);
  }
  const side = guideCases().find((c) => c.name.startsWith('k27b-pairside'))!;
  assert.equal(figureSpec(side.fi).panels.flatMap((p) => p.series).filter((q) => q.trace === 'limit').length, 3);
});
