// K28 (BL719, BL720): the ADC's line name clear of the bars, the limits and the legend: in the drawn chart at any width,
// in the figures of k28Cases.ts, in the report's small charts, and in the Python and TikZ of them.
import assert from 'node:assert/strict';
import test from 'node:test';
import { presetSetup, setupLayout } from '../../plotter/exportPresets';
import type { DisplayItem, DLText } from '../../plotter/scene/list';
import { adcList, type AdcChart } from '../chart/adc';
import { textsClearOf } from '../chart/adcWords';
import { lookFigure, meets, textBox } from '../plot/frameLook';
import { chartLegend, panelItems, type Rect } from '../plot/legend';
import { ADC_LIMITS, adcCaseInput } from './k23Cases';
import { DNL_VIEWS, k28Cases } from './k28Cases';
import { figureSpec } from './pyspec/index';
import { pythonScript } from './python';
import { tikzFile } from './tikz';

const LINE = 'end-point line';
const word = (items: readonly DisplayItem[]): DLText => items.find((it): it is DLText => it.k === 'text' && it.text === LINE)!;
/** The bars' and guides' segments of the DNL panel that go through `b` (sampled every half px, apart from the chart's own test). */
function crossed(c: Pick<AdcChart, 'list' | 'panels'>, b: Rect): string | null {
  const p = c.panels.find((q) => q.id.endsWith('dnl'))!;
  for (const it of panelItems(c.list.items, p)) {
    if (it.k !== 'path') continue;
    const n = it.xy.length / 2;
    const cut = new Set<number>(it.segments ? Array.from({ length: n / 2 }, (_, i) => 2 * i) : Array.from(it.starts ?? [0]));
    for (let i = 1; i < n; i++) {
      if (cut.has(i)) continue;
      const [x0, y0, x1, y1] = [it.xy[2 * i - 2], it.xy[2 * i - 1], it.xy[2 * i], it.xy[2 * i + 1]];
      const m = Math.max(1, Math.ceil(2 * Math.hypot(x1 - x0, y1 - y0)));
      for (let j = 0; j <= m; j++) {
        const x = x0 + ((x1 - x0) * j) / m;
        const y = y0 + ((y1 - y0) * j) / m;
        if (y > p.y && y < p.y + p.h && x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h) return `${it.stroke ? 'line' : 'bar'} at ${x.toFixed(1)}, ${y.toFixed(1)}`;
      }
    }
  }
  return null;
}

test('the line name is clear of the bars, error bars and limits at every width and range', () => {
  const at = new Set<string>();
  for (const width of [240, 300, 420, 640, 1100]) for (const height of [130, 200, 320]) for (const y of [null, DNL_VIEWS.low, DNL_VIEWS.none, [-0.1, 0.6]] as const) for (const limits of [undefined, ADC_LIMITS.number, ADC_LIMITS.range]) {
    const c = adcList({ ...adcCaseInput('trans', limits, width, height), ...(y ? { view: { panels: { dnl: { y: [y[0], y[1]] as [number, number] } } } } : {}) });
    const t = word(c.list.items);
    const b = textBox(t);
    assert.equal(crossed(c, b), null, `${width} × ${height}, ${y}`);
    at.add(`${t.baseline} ${t.align} ${t.y < c.panels[0].y ? 'over' : 'in'}`);
    // The legend anywhere over the plots: the name leaves its box.
    const p = c.panels[0];
    for (const [w, h] of [[90, 60], [p.w, p.h]]) for (const x of [p.x, p.x + p.w - w]) {
      const L = { x, y: p.y, w, h };
      const m = word(textsClearOf(c.list.items, c.texts, L));
      assert.ok(!meets(textBox(m), L), `${width} × ${height}: under a legend`);
      assert.equal(crossed(c, textBox(m)), null);
    }
  }
  assert.ok(at.has('top right in') && at.has('bottom right over') && [...at].some((q) => q.startsWith('bottom') && q.endsWith('in')), [...at].join(', '));
});

test('a chart whose top right corner is free is as before: 6 px in, 4 px down', () => {
  const c = adcList(adcCaseInput('trans', ADC_LIMITS.number));
  const t = word(c.list.items);
  const p = c.panels[0];
  assert.deepEqual([t.x, t.y, t.align, t.baseline], [p.x + p.w - 6, p.y + 4, 'right', 'top']);
});

test('the report\'s size: the legend covers neither the name nor a bar', () => {
  for (const [w, h] of [[332, 116], [332, 210]]) {
    const make = (a: number, b: number) => adcList({ ...adcCaseInput('trans', ADC_LIMITS.number, a, b), ownLegend: false });
    const f = lookFigure(make, {}, adcCaseInput('trans').theme, w, h, undefined, undefined, true);
    const L = f.legend!;
    const b = textBox(word(f.list.items));
    assert.ok(!meets(b, L), `${w} × ${h}`);
    assert.equal(crossed(f, L), null);
    assert.ok(L.y >= 0 && L.y + L.h <= h && b.y >= -1);
    // What the page draws keeps its legend in the plots; the name moves.
    const c = make(w, h);
    const l2 = chartLegend(c, c.list.items)!;
    assert.ok(!meets(textBox(word(textsClearOf(c.list.items, c.texts, l2))), l2));
  }
});

test('the figures: drawn clear, over the panel in Python and TikZ when no corner is free', () => {
  for (const c of k28Cases().filter((q) => !/^k28-(hand|note)/.test(q.name))) {
    const { fig } = c.draw();
    const b = textBox(word(fig.list.items));
    assert.equal(crossed(fig, b), null, c.name);
    assert.ok(!fig.legend || !meets(b, fig.legend), `${c.name}: legend`);
    assert.ok(b.y >= -1, `${c.name}: ${b.y} over the figure`);
    const title = fig.list.items.find((it): it is DLText => it.k === 'text' && it.text === c.variant.title && !!it.text);
    if (title) assert.ok(!meets(b, textBox(title)), `${c.name}: title`);
    const spec = figureSpec(c.fi, c.extra);
    const tz = tikzFile(spec, setupLayout(presetSetup(c.preset), spec.width / spec.height));
    const p = tz.placed.find((q) => q.text === LINE)!;
    assert.equal(p.rect[1] >= 1, c.name.includes('over'), `${c.name}: ${p.rect}`);
    assert.equal(/\\coordinate \(above\)/.test(tz.tex), c.name.includes('over'));
    const py = pythonScript(spec, presetSetup(c.preset)).script;
    assert.match(py, /CORNER\.append\(\([\s\S]*?\), \[\], True\)\)/);
    assert.match(py, /\nGUIDES = \{"s/);
  }
});

test('BL710: in TikZ a note on data marks is an axis description, over the marks and under the legend; else as before', () => {
  const tex = (c: ReturnType<typeof k28Cases>[number], extra = c.extra) => {
    const spec = figureSpec(c.fi, extra);
    return tikzFile(spec, setupLayout(presetSetup(c.preset), spec.width / spec.height)).tex;
  };
  for (const c of k28Cases().filter((q) => q.name.startsWith('k28-note'))) {
    const t = tex(c);
    const [dnl, inl] = t.split('\n% Panel ').slice(1);
    assert.doesNotMatch(dnl, /extra description/);
    const at = inl.indexOf('extra description/.append code={');
    assert.ok(at > 0 && at < inl.indexOf('\n]') && inl.indexOf('a note on') > at && inl.indexOf('Code 80') < inl.indexOf('\n]'), c.name);
    assert.equal(inl.split('\\begin{scope}').length, 2);
    assert.doesNotMatch(tex(c, { ...c.extra, notes: [] }), /extra description/);
  }
});
