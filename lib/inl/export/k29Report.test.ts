// K29 (BL828, BL829): the report's DAC charts keep their legend off the data and every word of the chart at the sizes
// the report draws them; an ADC test's input log is not in the summary, and the setup
// says why.
import assert from 'node:assert/strict';
import test from 'node:test';
import { resultsInput, resultsParts, type ResultsOptions } from '../../../components/Inl/export/inputs/results';
import { reportSources } from '../../../components/Inl/reportWords';
import type { ResultSource } from '../../../components/Inl/resultSources';
import { en } from '../../ui/i18n/inlReport';
import { nb } from '../../ui/i18n/inlReportNb';
import type { DisplayItem, DLText } from '../../plotter/scene/list';
import { resultsList } from '../chart/results';
import { LIGHT_THEME } from '../chart/theme';
import { meets, textBoxes } from '../plot/frameLook';
import { LEGEND, occupancy } from '../plot/legend';
import { reportFigure } from './reportLegend';
import { sessionFixture } from './sessionFixture';

const t = ((k: string) => (k === 'inl.res.majorCarry' ? 'major carry' : k)) as never;

interface Box { x: number; y: number; w: number; h: number }
/** Whether anything drawn as data in the first plot of `before` is under the box. */
function overData(before: readonly DisplayItem[], box: Box): boolean {
  const plot = before.find((i) => i.k === 'clip') as Box & { items: DisplayItem[] };
  const data = plot.items.filter((i) => i.k === 'markers' || i.k === 'rect' || (i.k === 'path' && (!!i.fill || i.xy.length > 4)));
  const o = occupancy(plot, data);
  const cell = (r: number, q: number) => ({ x: plot.x + q * LEGEND.cell + 1, y: plot.y + r * LEGEND.cell + 1, w: LEGEND.cell - 2, h: LEGEND.cell - 2 });
  for (let r = 0; r < o.rows; r++) for (let q = 0; q < o.cols; q++) if (o.grid[r * o.cols + q] && meets(box, cell(r, q))) return true;
  return false;
}

test('BL828: at every size of the report the legend covers no data and no word, "major carry" among them', async () => {
  const { sources } = await sessionFixture();
  let words = 0;
  const base: ResultsOptions = { interval: '95', guides: { half: false, one: false, inlLimit: 0.5, dnlLimit: 0.5 }, poly: false, beforeAfter: false, plain: true, unit: 'lsb' } as never;
  // As the report builds them (plotLooksMore.ts reportLegend; the page's own check is ui-k29.mjs).
  const charts = sources.flatMap((src) => (['inl', 'dnl'] as const).map((kind) => {
    const input = resultsInput(src, kind, base, t, resultsParts(src, base as never, t)!);
    const make = (w: number, h: number) => resultsList(input(LIGHT_THEME, w, h));
    return { title: `${src.name} ${kind}`, make, build: (w: number, h: number, head?: number) => reportFigure(make, { traces: {} }, LIGHT_THEME, w, h, head).items };
  }));
  let onTitle = 0;
  for (const c of charts) for (const [w, h] of [[320, 116], [320, 150], [320, 216], [360, 230]]) for (const head of [undefined, 60, 250]) {
    const items = c.build(w, h, head);
    const what = `${c.title} ${w}×${h}, title ${head}`;
    const at = items.reduce((a, it, i) => (it.k === 'rrect' ? i : a), -1);
    const plain = c.make(w, h).list.items;
    const plot = (l: readonly DisplayItem[]) => (l.find((i) => i.k === 'clip') as unknown as Box).h;
    if (at < 0) {
      // On the title's line: clear of the title, over nothing of the chart, which keeps its whole height.
      const box = items.slice(plain.length).filter((i) => i.k === 'text') as DLText[];
      assert.ok(head === 60 && box.length > 0, what);
      const xs = textBoxes(box);
      assert.ok(xs.every((q) => q.x > head + 12 && q.x + q.w <= w + 1 && q.y >= -14 && q.y + q.h <= 0), `${what}: ${JSON.stringify(xs)}`);
      assert.equal(plot(items), plot(plain));
      onTitle++;
      continue;
    }
    const b = items[at] as unknown as Box;
    const box = { x: b.x, y: b.y, w: b.w, h: b.h };
    assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.w <= w && box.y + box.h <= h, `${what}: inside, ${JSON.stringify(box)}`);
    for (const q of textBoxes(items.slice(0, at))) assert.ok(!meets(box, q), `${what}: a word under the legend`);
    assert.ok(!overData(items.slice(0, at), box), `${what}: data under the legend`);
    if (plain.some((i) => i.k === 'clip' && i.items.some((q) => q.k === 'text' && /major carry/.test(q.text)))) words++;
  }
  assert.ok(words > 0 && onTitle > 0, `a chart with the words (${words}), one with its legend on the title's line (${onTitle})`);
});

test('BL829: beside an ADC test a log with no line is left out of the summary (the setup names it); without one it stays', async () => {
  const { sources, adc } = await sessionFixture();
  const bare = { ...sources[sources.length - 1], id: 'log:in', name: 'adc-in', table: { ...sources[0].table, chosen: null } } as ResultSource;
  const all = [...sources, bare];
  assert.deepEqual(reportSources(all, adc).out.map((q) => q.name), ['adc-in']);
  assert.deepEqual(reportSources(all, adc).kept, sources);
  assert.deepEqual(reportSources(all, []), { kept: all, out: [] });
  for (const w of [en, nb] as Record<string, string>[]) assert.match(w['inl.rep2.notDac'], /^\{name\}: .*ADC/);
});
