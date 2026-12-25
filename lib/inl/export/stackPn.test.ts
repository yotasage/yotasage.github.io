// K26b (BL897): the pair's Drift model with P's and N's beside it as one Export tab figure (`model-pn`): three
// drift-model charts over each other, each named after its source and on its own clock (stack.ts, no shared x), drawn
// (stackDraw.ts) and as the Python/TikZ spec (stack.ts `stackSpec`); figureInput.ts' `driftPn` from the session is
// checked in the browser (scripts/harness/inl/ui-k26b.mjs, area drift).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { setFontFileLoader } from '../../plotter/fonts/load';
import type { DisplayItem, DLText } from '../../plotter/scene/list';
import { catalogKind, defaultOptions, kindsFor, NO_FACTS } from '../exportTab/catalog';
import { figurePdf, figureSvg, pubFont } from './figures';
import { figureCsv } from './figCsv';
import { figureSpec, type FigureInput } from './pyspec/index';
import { isStackKind, partTitle, stackPage, stackSharesX, STACKS, type StackInput } from './stack';
import { stackBuilt } from './stackDraw';
import { driftPnStack, stackCases } from './stackCases';
import { chartOf } from '../../../components/Inl/export/look';

const root = process.cwd();
setFontFileLoader(async (f) => new Uint8Array(readFileSync(join(root, 'node_modules', ...f.pkg.split('/'), 'files', f.file))));
const stackOf = (fi: FigureInput): StackInput => fi.input as StackInput;

function flat(items: readonly DisplayItem[], out: DisplayItem[] = []): DisplayItem[] {
  for (const it of items) {
    if (it.k === 'clip') flat(it.items, out);
    else out.push(it);
  }
  return out;
}

test('model-pn: in the catalogue for the pair only, composed, letters but no shared x, three parts on a taller page', () => {
  assert.ok(isStackKind('model-pn'));
  assert.deepEqual(STACKS['model-pn'], ['model', 'p', 'n']);
  assert.equal(stackSharesX('model-pn'), false);
  assert.equal(stackSharesX('inl-dnl'), true);
  const k = catalogKind('model-pn');
  assert.ok(k && k.composed && k.pairOnly && k.group === 'drift');
  assert.deepEqual(defaultOptions('model-pn', true), { letters: 'on', layout: 'overlay' });
  const pair = kindsFor({ ...NO_FACTS, kind: 'dac', pair: true, codes: 10, driftModel: true });
  assert.equal(pair.find((q) => q.kind === 'model-pn')?.available, true);
  assert.equal(kindsFor({ ...NO_FACTS, kind: 'dac', codes: 10, driftModel: true }).some((q) => q.kind === 'model-pn'), false);
  assert.equal(kindsFor({ ...NO_FACTS, kind: 'dac', pair: true, codes: 10 }).find((q) => q.kind === 'model-pn')?.reason, 'inl.exp.why.drift');
  assert.equal(stackPage({ heightPt: 180 }, 3).heightPt, 180 * 2.6);
  assert.equal(partTitle({ letters: true }, { letter: 'b', name: 'A' }), '(b) A');
  assert.equal(partTitle({ letters: false }, { letter: 'b', name: 'A' }), 'A');
  assert.equal(partTitle({ letters: false }, { letter: 'b' }), null);
});

test('model-pn drawn: six panels in order, each part titled above its plot, its own clock and colour, nothing overlapping', async () => {
  for (const letters of [true, false]) {
    const s = stackOf(driftPnStack(letters));
    const b = stackBuilt(s, chartOf);
    assert.deepEqual(b.panels.map((p) => p.id), ['model-o', 'model-g', 'p-o', 'p-g', 'n-o', 'n-g']);
    assert.equal(b.panels[1].xFrom, 'model-o');
    assert.equal(b.panels[3].xFrom, 'p-o');
    assert.equal(b.panels[2].xFrom, undefined, 'P keeps its own clock');
    for (let i = 1; i < b.panels.length; i++) assert.ok(b.panels[i].y >= b.panels[i - 1].y + b.panels[i - 1].h - 1e-9, `${b.panels[i].id} under ${b.panels[i - 1].id}`);
    assert.ok(Math.abs(b.panels[2].x1 / b.panels[0].x1 - 1.2) < 0.05, `P's clock ${b.panels[2].x1} h against ${b.panels[0].x1} h`);
    const items = flat(b.list.items);
    const ts = items.filter((it): it is DLText => it.k === 'text');
    const want = letters ? ['(a) A − B', '(b) A', '(c) B'] : ['A − B', 'A', 'B'];
    const titles = want.map((w) => ts.find((q) => q.text === w));
    titles.forEach((q, i) => {
      assert.ok(q, `title ${want[i]}`);
      const p = b.panels[2 * i];
      assert.ok(q!.x === p.x && q!.y <= p.y && q!.y > p.y - 8, `${want[i]} at ${q!.x},${q!.y} over ${p.x},${p.y}`);
      // No other text in the title's line (the x label and tick labels of the part above end before it).
      const top = q!.y - 11;
      const clash = ts.filter((o) => o !== q && !o.rotate && o.x < q!.x + 90 && o.y > top - 2 && o.y < q!.y && (o.baseline === 'top' ? o.y + o.font.size > top : true) && o.y + (o.baseline === 'top' ? o.font.size : 0) > top);
      assert.equal(clash.length, 0, `${want[i]} meets ${clash.map((o) => `"${o.text}"@${o.y.toFixed(1)}`).join(' ')}`);
    });
    for (const c of ['#009E73', '#0072B2', '#E69F00']) assert.ok(items.some((it) => it.k === 'path' && (it.stroke?.color === c || it.fill === c)), `a mark in ${c}`);
    const set = await pubFont('stix');
    const svg = figureSvg(b.list, set, 0.5);
    assert.ok(svg.includes('A − B') || svg.includes('A &#8722; B') || svg.includes('A \u2212 B'));
    const pdf = await figurePdf(b.list, set, 'pn', 0.5);
    assert.equal(new TextDecoder().decode(pdf.subarray(0, 5)), '%PDF-');
  }
});

test('model-pn as the Python/TikZ spec: six panels, each part lettered and named over its first, x shared within a part only; its CSV', () => {
  const spec = figureSpec(driftPnStack());
  assert.deepEqual(spec.panels.map((p) => p.id), ['model-o', 'model-g', 'p-o', 'p-g', 'n-o', 'n-g']);
  assert.deepEqual(spec.panels.map((p) => p.title ?? ''), ['(a) A − B', '', '(b) A', '', '(c) B', '']);
  assert.equal(spec.panels[1].xFrom, 'model-o');
  assert.equal(spec.panels[3].xFrom, 'p-o');
  assert.equal(spec.panels[2].xFrom, undefined);
  assert.ok(spec.panels[2].xLim && spec.panels[0].xLim && spec.panels[2].xLim[1] > spec.panels[0].xLim[1] * 1.1, 'P on its own, longer clock');
  const share = spec.panels.reduce((a, p) => a + p.share, 0);
  assert.ok(Math.abs(share - 1) < 0.05, `shares ${share}`);
  const csv = figureCsv(spec, 'long').text;
  assert.ok(csv.length > 100);
  // The three cases check-py and check-tex run.
  const cs = stackCases().filter((c) => c.golden === 'model-pn');
  assert.deepEqual(cs.map((c) => c.name), ['stack-driftpn@ieee-single', 'stack-driftpn-pub@thesis-a4', 'stack-driftpn-bare@ieee-double']);
  for (const c of cs) {
    const { list } = c.draw();
    assert.ok(list.width > 0 && list.height > list.width, `${c.name} ${list.width} × ${list.height}`);
  }
});
