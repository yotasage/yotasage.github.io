// E2a (notes-E2-research.md §2, §7): the results model holds every string as the page's own functions give it, in the
// page's language, beside language-free ids, codes and raw values; the Compare model as the dock's row.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { HEAD_IDS } from '../plotSummary';
import { compareCells, conventionWords, harmonicCells, metricText, spurCells } from '../resultsWords';
import { captionLines, captionText, type CaptionView } from './caption';
import { compareModel, resultsModel, type ResultsModel } from './reportModel';
import { analyseTones, pageWords } from './reportTestWords';

const VIEW: CaptionView = { tab: 'spectrum', yUnit: 'dBFS', scale: 'tone' };
const AT = new Date('2026-12-10T12:00:00.000Z');

/** Everything of the model a script reads: the same in every language. */
function machine(m: ResultsModel) {
  return {
    at: m.at,
    dataset: m.dataset,
    conventions: m.conventions,
    metrics: m.metrics.rows.map((x) => [x.id, x.group, x.headline, x.value, x.engineUnit, x.convention]),
    harmonics: m.harmonics.rows.map((h) => [h.key, h.order, h.m, h.n, h.name.code, h.ideal.value, h.folded.value, h.zone.value, h.level.value, h.overlap.code]),
    spurs: m.spurs.rows.map((s) => [s.label, s.freq.value, s.bin.value, s.level.value]),
    checks: m.checks.rows.map((c) => [c.id, c.level, c.params]),
    raw: m.raw,
  };
}

describe('resultsModel (E2a)', () => {
  const one = analyseTones('tone.csv');
  const two = analyseTones('two.csv', { twoToneMode: true }, [1, 1]);

  for (const lang of ['en', 'nb'] as const) {
    it(`one tone in ${lang}: every string as the page's functions give it`, () => {
      const missing = new Set<string>();
      const t = pageWords(lang, missing);
      const m = resultsModel(one, VIEW, t, AT, lang);
      assert.equal(m.schema, 2);
      assert.equal(m.language, lang);
      assert.equal(m.at, AT.toISOString());
      // The rail's order: the headline figures first; M-HD2, which the rail leaves out, kept.
      const head = HEAD_IDS.filter((id) => one.metrics.some((x) => x.id === id));
      assert.deepEqual(m.metrics.rows.slice(0, head.length).map((x) => x.id), head);
      assert.equal(m.metrics.rows.length, one.metrics.length);
      assert.ok(m.metrics.rows.some((x) => x.id === 'M-HD2' && !x.headline));
      for (const x of m.metrics.rows) {
        const src = one.metrics.find((y) => y.id === x.id)!;
        const w = metricText(src, t);
        assert.equal(x.label, w.label);
        assert.equal(x.shown, w.formatted);
        assert.equal(x.unit, w.unit);
        assert.equal(x.sub, w.sub || undefined);
        assert.equal(x.conventionText, conventionWords(src, t));
        assert.equal(x.convention, src.convention);
        assert.ok(Object.is(x.value, Number.isFinite(src.value) ? src.value : null), x.id);
      }
      assert.deepEqual(m.conditions.lines, captionLines(one, VIEW, t));
      assert.equal(m.caption, captionText(one, VIEW, t));
      assert.equal(m.harmonics.two, false);
      one.harmonics.forEach((h, i) => {
        const c = harmonicCells(h, t);
        const x = m.harmonics.rows[i];
        assert.equal(x.key, `H${h.order}`);
        assert.deepEqual([x.name.text, x.ideal.text, x.folded.text, x.zone.text, x.level.text, x.overlap.text], [c.name, c.ideal, c.folded, c.zone, c.level, c.overlap]);
        assert.equal(x.level.value, h.dbc);
      });
      one.topSpurs.forEach((s, i) => assert.equal(m.spurs.rows[i].freq.text, spurCells(s).freq));
      for (const c of m.checks.rows) assert.ok(!/\{\w+\}/.test(c.text) && !c.text.startsWith('fft.'), c.text);
      assert.deepEqual([...missing], []);
    });
  }

  it('the machine fields are the same in English and Norwegian; the words are not', () => {
    const miss = new Set<string>();
    const en = resultsModel(one, VIEW, pageWords('en', miss), AT, 'en');
    const nb = resultsModel(one, VIEW, pageWords('nb', miss), AT, 'nb');
    assert.deepEqual(machine(nb), machine(en));
    assert.notEqual(nb.title, en.title);
    assert.notDeepEqual(nb.conditions.lines, en.conditions.lines);
    assert.notDeepEqual(nb.metrics.rows.map((x) => x.label), en.metrics.rows.map((x) => x.label));
  });

  it('two tones: the products by name with subscripts, their key and m, n', () => {
    const miss = new Set<string>();
    const t = pageWords('nb', miss);
    const m = resultsModel(two, VIEW, t, AT, 'nb');
    assert.equal(m.harmonics.two, true);
    const p = m.harmonics.rows.find((h) => h.m === 2 && h.n === -1);
    assert.ok(p, 'the product 2f₁ − f₂');
    assert.equal(p.key, 'm2n-1');
    assert.equal(p.name.text, '2f₁ − f₂');
    assert.equal(p.name.code, '2f1 − f2');
    assert.equal(p.orderText.text, '3');
    assert.ok(m.harmonics.title.startsWith(t('fft.results.productsTitle', { n: two.conditions.harmonics })));
    assert.deepEqual([...miss], []);
  });

  it('a value that is not finite is null, never NaN', () => {
    const r = { ...one, metrics: one.metrics.map((x, i) => (i === 0 ? { ...x, value: NaN } : x)) };
    const m = resultsModel(r, VIEW, pageWords('en', new Set()), AT);
    assert.ok(m.metrics.rows.every((x) => x.value === null || Number.isFinite(x.value)));
  });
});

describe('compareModel (E2a)', () => {
  it("the dock's row: fs, N, the window, the figures as Results shows them, the checks' count, with raw values", () => {
    const a = analyseTones('a.csv');
    const b = analyseTones('b.csv', { window: 'hann' });
    for (const lang of ['en', 'nb'] as const) {
      const miss = new Set<string>();
      const t = pageWords(lang, miss);
      const c = compareModel([a, b], t);
      assert.deepEqual(c.columns.map((x) => x.id), ['fs', 'n', 'window', 'M-SNDR', 'M-ENOB', 'M-SNR', 'M-THD', 'M-SFDR', 'checks']);
      [a, b].forEach((r, i) => {
        const row = c.rows[i];
        const w = compareCells(r, t);
        assert.equal(row.dataset, r.datasetName);
        assert.deepEqual(row.cells.map((x) => x.text), [w.fs, w.n, w.window, ...w.metrics, w.checks]);
        assert.equal(row.cells[0].value, 1e6);
        assert.equal(row.cells[1].value, 4096);
        assert.equal(row.cells[2].code, r.resolvedWindow);
        assert.equal(row.cells[3].value, r.metrics.find((x) => x.id === 'M-SNDR')!.value);
        assert.equal(row.cells[8].value, r.checks.length);
      });
      assert.deepEqual([...miss], []);
    }
  });
});
