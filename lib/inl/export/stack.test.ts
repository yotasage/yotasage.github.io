// K19a (BL488): the stacked figure (stack.ts, stackDraw.ts): INL over DNL as (a) and (b) on one code axis, drawn and
// as the Python/TikZ/CSV spec. Set INL_STACK_OUT to a folder to write each case's SVG and PDF there (to look at).
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { setFontFileLoader } from '../../plotter/fonts/load';
import { LIGHT_THEME } from '../chart/theme';
import type { DLText } from '../../plotter/scene/list';
import { figurePdf, figureSvg, pubFont } from './figures';
import { figureCsv } from './figCsv';
import { figureField, figureSpec, type FigureInput } from './pyspec/index';
import { isStackKind, partStyle, partView, stackPage, stackPanelId, traceIdIn, unionX, type StackInput } from './stack';
import { catalogKind, checkOptions, defaultOptions, kindsFor, NO_FACTS } from '../exportTab/catalog';
import { stackBuilt } from './stackDraw';
import { ownerParts, ownerStack, stackCases, STACK_SIZE } from './stackCases';
import { chartOf, withFrame } from '../../../components/Inl/export/look';

const root = process.cwd();
setFontFileLoader(async (f) => new Uint8Array(readFileSync(join(root, 'node_modules', ...f.pkg.split('/'), 'files', f.file))));

const stackOf = (fi: FigureInput): StackInput => fi.input as StackInput;
const texts = (items: readonly unknown[]): DLText[] => (items as DLText[]).filter((it) => it.k === 'text');

test('stack helpers: panel ids, views, looks and trace ids per part', () => {
  assert.equal(stackPanelId({ id: 'inl' }, 'main'), 'inl');
  assert.equal(stackPanelId({ id: 'dnl' }, 'res'), 'dnl-res');
  const s = { parts: ownerParts(), shareX: true, view: { panels: { inl: { x: [5, 30] as const, y: [-1, 1] as const }, dnl: { y: [-0.5, 0.5] as const }, 'dnl-res': { y: [0, 1] as const } } } };
  assert.deepEqual(partView(s, 0, [5, 30]).panels, { main: { x: [5, 30], y: [-1, 1] } });
  assert.deepEqual(partView(s, 1, [5, 30]).panels, { main: { y: [-0.5, 0.5], x: [5, 30] }, res: { y: [0, 1] } });
  assert.deepEqual(partView({ ...s, shareX: false }, 1, null).panels, { main: { y: [-0.5, 0.5] }, res: { y: [0, 1] } });
  const st = partStyle({ traces: { inl: { colour: '#111111' }, limit: { width: 2 }, 'dnl:limit': { colour: '#222222' }, 'poly:2': { hidden: true } }, order: ['dnl:limit', 'poly:2'] }, { id: 'dnl' });
  assert.deepEqual(st, { traces: { inl: { colour: '#111111' }, limit: { width: 2, colour: '#222222' }, 'poly:2': { hidden: true } }, order: ['limit', 'poly:2'] });
  const taken = new Map<string, string>();
  assert.equal(traceIdIn(taken, { id: 'inl' }, 'limit', '±0.3 LSB'), 'limit');
  assert.equal(traceIdIn(taken, { id: 'dnl' }, 'limit', '±0.3 LSB'), 'limit');
  assert.equal(traceIdIn(taken, { id: 'dnl' }, 'limit', '±0.25 LSB'), 'dnl:limit');
  assert.deepEqual(unionX([[0, 10], null, [-2, 5]]), [-2, 10]);
  assert.equal(unionX([null]), null);
});

test('the drawn stack: INL over DNL on one code axis, lettered, the upper x labels left out, the height filled', () => {
  const s = stackOf(ownerStack());
  const b = stackBuilt(s, chartOf);
  assert.equal(b.list.width, STACK_SIZE.width);
  assert.equal(b.list.height, STACK_SIZE.height);
  const [a, d] = b.panels;
  assert.deepEqual(b.panels.map((p) => p.id), ['inl', 'dnl']);
  assert.equal(d.xFrom, 'inl');
  assert.ok(a.x === d.x && a.w === d.w && a.x0 === d.x0 && a.x1 === d.x1, `x axes ${a.x0}…${a.x1} at ${a.x}+${a.w}, ${d.x0}…${d.x1} at ${d.x}+${d.w}`);
  assert.ok(Math.abs(d.y - (a.y + a.h) - 20) < 1e-9, `gap ${d.y - (a.y + a.h)}`);
  assert.ok(Math.abs(a.h - d.h) < 1, `plots ${a.h} and ${d.h} high`);
  assert.ok(a.y >= 16 && d.y + d.h < STACK_SIZE.height - 20 && d.y + d.h > STACK_SIZE.height - 60, `plots ${a.y}…${d.y + d.h}`);
  const ts = texts(b.list.items);
  const letters = ts.filter((t) => t.text === '(a)' || t.text === '(b)');
  assert.equal(letters.length, 2);
  assert.ok(letters.every((t, i) => t.x === b.panels[i].x && t.y < b.panels[i].y && t.y > b.panels[i].y - 8 && t.font.weight === '700'));
  // No x tick label between the plots; the DNL's under its plot.
  const between = ts.filter((t) => !t.rotate && t.align === 'center' && t.baseline === 'top' && t.y > a.y + a.h && t.y < d.y);
  assert.equal(between.length, 0, between.map((t) => t.text).join(' '));
  assert.ok(ts.filter((t) => t.align === 'center' && t.baseline === 'top' && t.y > d.y + d.h).length >= 3);
  // One background; trace ids once each; the INL's limit and the DNL's (other words) apart.
  assert.equal(b.list.items.filter((it) => it.k === 'rect' && it.x === 0 && it.y === 0 && it.w === STACK_SIZE.width).length, 1);
  const ids = b.traces.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.includes('inl') && ids.includes('dnl'));
  assert.ok(ids.includes('limit') && ids.includes('dnl:limit'), ids.join(' '));
  assert.equal(b.traces.find((t) => t.id === 'dnl')?.panel, 'dnl');
});

test('the drawn stack: the view on the top panel moves both; a look reaches its part; apart without the shared axis', () => {
  const s = stackOf(ownerStack());
  const v = stackBuilt({ ...s, view: { panels: { inl: { x: [10, 30] } } } }, chartOf);
  assert.ok(v.panels.every((p) => p.x0 === 10 && p.x1 === 30));
  const own = stackBuilt(s, chartOf);
  const looked = stackBuilt({ ...s, style: { traces: { dnl: { colour: '#12ab34' } } } }, chartOf);
  const colours = (b: typeof own) => JSON.stringify(b.list.items).split('#12ab34').length - 1;
  assert.equal(colours(own), 0);
  assert.ok(colours(looked) >= 1, `${colours(looked)} items in the look's colour`);
  const apart = stackBuilt({ ...s, shareX: false, letters: false }, chartOf);
  assert.equal(apart.panels[1].xFrom, undefined);
  assert.ok(apart.panels[1].y - (apart.panels[0].y + apart.panels[0].h) > 30, 'the upper x labels keep their room');
  const ts = texts(apart.list.items);
  assert.ok(!ts.some((t) => t.text === '(a)'));
  assert.ok(ts.filter((t) => t.align === 'center' && t.baseline === 'top' && t.y > apart.panels[0].y + apart.panels[0].h && t.y < apart.panels[1].y).length >= 3);
});

test('the stack spec: two panels sharing x, lettered, series numbered once, labels once, fields read back', () => {
  const fi = ownerStack();
  const spec = figureSpec(fi, { legend: null });
  assert.equal(spec.kind, 'inl-dnl');
  assert.deepEqual(spec.panels.map((p) => p.id), ['inl', 'dnl']);
  const [a, d] = spec.panels;
  assert.equal(d.xFrom, 'inl');
  assert.equal(a.xLabel, null);
  assert.ok(d.xLabel);
  assert.deepEqual(a.xLim, d.xLim);
  assert.equal(a.title, '(a)');
  assert.equal(d.title, '(b)');
  assert.ok(Math.abs(a.share - d.share) < 1e-9 && Math.abs(a.share + d.share - 1) < 0.05, `shares ${a.share} ${d.share}`);
  const all = spec.panels.flatMap((p) => p.series);
  assert.equal(new Set(all.map((q) => q.id)).size, all.length);
  const labels = all.map((q) => q.label).filter((l) => l !== null);
  assert.equal(new Set(labels).size, labels.length);
  assert.ok(spec.legend && spec.legend.panel === 'inl');
  let read = 0;
  const parts = ownerParts();
  for (const q of all) {
    for (const [arr, field] of Object.entries(q.src?.fields ?? {})) {
      const [part, name] = field.split(':');
      const own = figureField(parts.find((p) => p.id === part)!.make(100, 100), name);
      assert.deepEqual(Array.from(figureField(fi, field)), Array.from(own), `${q.id}.${arr} ← ${field}`);
      read++;
    }
  }
  assert.ok(read >= 4, `${read} fields`);
  const apart = figureSpec(ownerStack(false, false));
  assert.equal(apart.panels[1].xFrom, undefined);
  assert.ok(apart.panels[0].xLabel);
  assert.ok(!apart.panels.some((p) => p.title));
  const csv = figureCsv(spec, 'wide');
  assert.equal(csv.shape, 'long');
  assert.ok(csv.blocks.some((b) => b.panel === 'inl') && csv.blocks.some((b) => b.panel === 'dnl'));
});

test('the stacked cases draw at their presets (SVG and PDF), the look on every part', async () => {
  const set = await pubFont();
  const out = process.env.INL_STACK_OUT;
  if (out) mkdirSync(out, { recursive: true });
  const th = { ...LIGHT_THEME, sans: set.css, mono: set.css };
  for (const c of stackCases()) {
    const { list, fig } = c.draw(th);
    // K26b (BL597): the drift-model stacks have three parts of two panels each.
    assert.deepEqual(fig.panels.map((p) => p.id), c.golden === 'model-pn' ? ['model-o', 'model-g', 'p-o', 'p-g', 'n-o', 'n-g'] : ['inl', 'dnl'], c.name);
    assert.ok(list.items.length > 10, `${c.name}: ${list.items.length} items`);
    const svg = figureSvg(list, set, c.lay.ptPerUnit);
    assert.ok(svg.includes('(a)') === !/^stack-(apart|driftpn-bare)@/.test(c.name), `${c.name}: letters`);
    if (out) {
      writeFileSync(join(out, `${c.name}.svg`), svg);
      writeFileSync(join(out, `${c.name}.pdf`), await figurePdf(list, set, c.name, c.lay.ptPerUnit));
    }
  }
  const pub = stackCases().find((c) => c.name.startsWith('stack-pub'))!;
  const spec = figureSpec(pub.fi);
  assert.equal(spec.look?.title, pub.variant.title);
  assert.equal(spec.panels[0].yLabel, 'INL / LSB');
  assert.equal(spec.panels[1].xLabel, 'Input code');
  assert.ok(withFrame(pub.fi, {}).family === 'stack');
});

test('the catalogue offers INL over DNL for a DAC source with two codes, composed, its letters and axis on by default', () => {
  const facts = { ...NO_FACTS, kind: 'dac' as const, codes: 2 };
  const k = kindsFor(facts).find((q) => q.kind === 'inl-dnl');
  assert.ok(k && k.available && k.group === 'results');
  assert.equal(kindsFor({ ...facts, codes: 1 }).find((q) => q.kind === 'inl-dnl')?.reason, 'inl.exp.why.codes2');
  assert.ok(!kindsFor({ ...NO_FACTS, kind: 'adc', adcMode: 'histogram' }).some((q) => q.kind === 'inl-dnl'));
  assert.equal(catalogKind('inl-dnl')?.composed, true);
  assert.deepEqual(defaultOptions('inl-dnl', false), { letters: 'on', sharex: 'on' });
  assert.deepEqual(checkOptions('inl-dnl', false, { letters: 'off', sharex: 'maybe', x: 1 }), { letters: 'off', sharex: 'on' });
  assert.ok(isStackKind('inl-dnl') && !isStackKind('inl') && !isStackKind('constructor'));
  assert.deepEqual(stackPage({ heightPt: 180 }, 2), { heightPt: 324 });
  assert.deepEqual(stackPage({ heightPt: null }, 2), { heightPt: null });
});
