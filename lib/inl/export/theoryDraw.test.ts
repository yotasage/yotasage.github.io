// K19c (BL478): the theory's 21 figures as Export tab figures (theoryDraw.ts): every figure's data drawn as a display
// list in the print theme, written as SVG and PDF by figures.ts; no `var(` and no colour left unresolved, the words the
// figure shows in its list (English and Norwegian), its panels laid out, the catalogue's kinds and words in step with
// the registry. Set INL_THEORY_OUT to a folder to write each figure's SVG and PDF there (to look at).
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { setFontFileLoader } from '../../plotter/fonts/load';
import type { DisplayItem, DisplayList } from '../../plotter/scene/list';
import { LIGHT_THEME, type ChartTheme } from '../chart/theme';
import { CATALOG, defaultOptions, kindsFor, NO_FACTS, THEORY_IDS } from '../exportTab/catalog';
import * as adcMod from '../theory/adcFig';
import * as bitsMod from '../theory/bitsFig';
import * as driftMod from '../theory/driftFig';
import { THEORY_FIGS, type FigModule } from '../theory/figures';
import { fillWords, type FigData, type Loc } from '../theory/frame';
import * as fullscaleMod from '../theory/fullscaleFig';
import * as linesMod from '../theory/linesFig';
import * as noiseMod from '../theory/noiseFig';
import * as poolMod from '../theory/poolFig';
import { en as fig1En, nb as fig1Nb } from '../../ui/i18n/inlTheoryFig';
import { en as fig2En, nb as fig2Nb } from '../../ui/i18n/inlTheoryFig2';
import { en as fig3En, nb as fig3Nb } from '../../ui/i18n/inlTheoryFig3';
import { en as xtEn } from '../../ui/i18n/inlExportTab';
import { nb as xtNb } from '../../ui/i18n/inlExportTabNb';
import { figureLayout, figureList, figurePdf, figureSvg, pubFont } from './figures';
import {
  pathPolys, RAMP_COUNTS, RAMP_POSITIONS, theoryArrange, theoryBox, theoryData, theoryIdOf, theoryKind, theoryList, theoryOwnSize, theoryPage, theoryShape, theoryTexts,
  THEORY_COLOURS, THEORY_XGRID, type TheoryWords,
} from './theoryDraw';
import { presetSetup as exportPreset } from '../../plotter/exportPresets';

const root = process.cwd();
setFontFileLoader(async (f) => new Uint8Array(readFileSync(join(root, 'node_modules', ...f.pkg.split('/'), 'files', f.file))));

const MODS: Readonly<Record<FigModule, Readonly<Record<string, unknown>>>> = {
  linesFig: linesMod, poolFig: poolMod, bitsFig: bitsMod, noiseFig: noiseMod, adcFig: adcMod, fullscaleFig: fullscaleMod, driftFig: driftMod,
};
const DICT: Readonly<Record<Loc, Readonly<Record<string, string>>>> = { en: { ...fig1En, ...fig2En, ...fig3En }, nb: { ...fig1Nb, ...fig2Nb, ...fig3Nb } };
const wordsOf = (id: string, loc: Loc): TheoryWords => ({ loc, raw: (k) => DICT[loc][`inl.th.fig.${id}.${k}`] ?? `inl.th.fig.${id}.${k}` });
const dataOf = (id: string, options: Record<string, unknown> = {}): FigData => theoryData(MODS[THEORY_FIGS.find((f) => f.id === id)!.mod], id, options);

/** Every word a figure's panels show, filled (what Kit.tsx draws: panel titles, axis words, labels). */
function shownWords(fig: FigData, w: TheoryWords): string[] {
  const out: string[] = [];
  for (const p of fig.panels) {
    if (p.key) out.push(fillWords(w.raw(p.key), fig, w.loc));
    for (const pl of p.plots) {
      if (pl.y.key) out.push(fillWords(w.raw(pl.y.key), fig, w.loc));
      if (pl.x?.key) out.push(fillWords(w.raw(pl.x.key), fig, w.loc));
    }
    for (const it of p.items) if (it.t === 'text') out.push(it.key ? fillWords(w.raw(it.key), fig, w.loc, it.vals) : (it.text ?? ''));
  }
  return out.filter((s) => s);
}

function walk(items: readonly DisplayItem[], f: (it: DisplayItem) => void): void {
  for (const it of items) {
    f(it);
    if (it.k === 'clip') walk(it.items, f);
  }
}

const COLOUR = /^(#[0-9a-f]{6}|#[0-9a-f]{3}|rgba?\([0-9., ]+\))$/i;

/** Every colour of a list is a plain colour; every number finite. */
function checkList(list: DisplayList, id: string): void {
  walk(list.items, (it) => {
    const cols: (string | undefined)[] = [];
    if ('fill' in it) cols.push(it.fill);
    if ('stroke' in it && it.stroke) cols.push(it.stroke.color);
    if (it.k === 'text') {
      cols.push(it.color);
      assert.ok(Number.isFinite(it.x) && Number.isFinite(it.y) && it.font.size > 0, `${id}: text placed`);
    }
    for (const c of cols) if (c !== undefined) assert.match(c, COLOUR, `${id}: colour ${c}`);
    if (it.k === 'path') for (const v of it.xy) assert.ok(Number.isFinite(v), `${id}: path point`);
  });
}

const out = process.env.INL_THEORY_OUT;
if (out) mkdirSync(out, { recursive: true });

test('theory figures: the catalogue lists the 21 in reading order with their words, drawn only, from the theory source', () => {
  assert.deepEqual(THEORY_IDS.map((k) => theoryKind(k)), THEORY_FIGS.map((f) => theoryKind(f.id)));
  for (const f of THEORY_FIGS) {
    const kind = theoryKind(f.id);
    assert.equal(theoryIdOf(kind), f.id);
    const c = CATALOG.find((k) => k.kind === kind);
    assert.ok(c, kind);
    assert.equal(c.group, 'theory');
    assert.equal(c.formats, 'shapes');
    assert.deepEqual(c.sources, ['theory']);
    assert.equal(xtEn[`inl.xt.kind.${kind}` as keyof typeof xtEn].startsWith(`Figure ${f.no} · `), true, kind);
    assert.equal(xtNb[`inl.xt.kind.${kind}` as keyof typeof xtNb].startsWith(`Figur ${f.no} · `), true, kind);
  }
  assert.equal(theoryIdOf('inl'), null);
  const ks = kindsFor({ ...NO_FACTS, kind: 'theory' });
  assert.equal(ks.length, 21);
  assert.ok(ks.every((k) => k.available && k.group === 'theory'));
  assert.ok(!kindsFor({ ...NO_FACTS, kind: 'dac', codes: 64 }).some((k) => k.group === 'theory'));
  assert.deepEqual(defaultOptions('theory-sum', false), { delta: 0 });
  assert.deepEqual(defaultOptions('theory-ramp', false), { pos: 2 });
  assert.equal(RAMP_POSITIONS, (adcMod.RAMP_SAMPLES as readonly number[]).length);
  assert.deepEqual([...RAMP_COUNTS], [...adcMod.RAMP_SAMPLES]);
});

test('theory figures: paths as polylines (M, L, H, V, Q, Z, relative), circles closed', () => {
  assert.deepEqual(pathPolys('M0 0L10 0H20V5Z'), [[0, 0, 10, 0, 20, 0, 20, 5, 0, 0]]);
  assert.deepEqual(pathPolys('M1 1v3h2M5 5l1 1'), [[1, 1, 1, 4, 3, 4], [5, 5, 6, 6]]);
  const q = pathPolys('M0 0Q10 0 10 10');
  assert.equal(q[0].length, 18);
  assert.deepEqual(q[0].slice(-2), [10, 10]);
  assert.deepEqual(pathPolys(''), []);
});

test('theory figures: panels side by side or over each other, whichever is larger; a preset page as high as needed', () => {
  const two = theoryShape('lines');
  assert.deepEqual(two, { panels: 2, titles: true });
  assert.deepEqual(theoryShape('anatomy'), { panels: 1, titles: false });
  const own = theoryOwnSize('lines');
  assert.equal(theoryArrange(two, own.width, own.height).dir, 'row');
  assert.ok(Math.abs(theoryArrange(two, own.width, own.height).s - 1) < 1e-9);
  assert.equal(theoryArrange(two, 315, 500).dir, 'column');
  // IEEE one column: 252 pt wide at 8 pt text, so 315 units; two panels over each other at 315 / 348 of the view box.
  const ieee = exportPreset('ieee-single');
  const p2 = theoryPage(ieee, 'lines');
  const col = theoryBox(two, 'column');
  assert.ok(Math.abs(p2.heightPt! - Math.round(col.height * (315 / col.width) * 0.8 * 100) / 100) < 0.01, String(p2.heightPt));
  assert.equal(p2.widthPt, 252);
  const p1 = theoryPage(ieee, 'anatomy');
  assert.ok(p1.heightPt! < 180 && p1.heightPt! > 150, String(p1.heightPt));
  // Two columns: side by side, never above the view box's scale.
  const d2 = theoryPage(exportPreset('ieee-double'), 'lines');
  const row = theoryBox(two, 'row');
  assert.ok(Math.abs(d2.heightPt! - Math.round(row.height * Math.min(1, 515.52 / 0.8 / row.width) * 0.8 * 100) / 100) < 0.01, String(d2.heightPt));
  assert.equal(theoryPage({ widthPt: 720, heightPt: null, textPt: null }, 'lines').heightPt, null);
});

test('theory figures: every one of the 21 draws, as SVG and PDF, with no var( and every colour resolved, its words in the list', async () => {
  const set = await pubFont('stix');
  const theme: ChartTheme = { ...LIGHT_THEME, sans: set.css, mono: set.css };
  let n = 0;
  for (const f of THEORY_FIGS) {
    const fig = dataOf(f.id);
    const size = theoryOwnSize(f.id);
    const lay = figureLayout(null, size);
    for (const loc of ['en', 'nb'] as const) {
      const w = wordsOf(f.id, loc);
      const list = figureList({ size, build: (th, s) => theoryList(fig, w, th, s.width, s.height, { xGrid: THEORY_XGRID.has(f.id) }) }, theme, lay);
      checkList(list, f.id);
      const texts = theoryTexts(list);
      for (const s of shownWords(fig, w)) assert.ok(texts.includes(s), `${f.id} ${loc}: "${s}" drawn`);
      assert.ok(!texts.some((s) => s.includes('inl.th.fig') || /\{\w+\}/.test(s)), `${f.id} ${loc}: every word found and filled`);
      let clips = 0;
      walk(list.items, (it) => {
        if (it.k === 'clip') clips++;
      });
      assert.equal(clips, fig.panels.length, `${f.id}: a clip per panel`);
      if (loc === 'nb') continue;
      const svg = figureSvg(list, set, lay.ptPerUnit);
      assert.ok(!svg.includes('var('), `${f.id}: no var( in the SVG`);
      assert.ok(!/NaN|undefined|currentColor/.test(svg), `${f.id}: nothing unresolved in the SVG`);
      for (const m of svg.matchAll(/(?:fill|stroke)="([^"]+)"/g)) assert.match(m[1], /^(none|#[0-9a-f]{3,8}|rgba?\([0-9., ]+\)|url\(#[^)]+\))$/i, `${f.id}: SVG colour ${m[1]}`);
      // Some data colour is there (the drift figure's and every other's marks are in the light palette or a tone).
      assert.ok(THEORY_COLOURS.some((c) => svg.toLowerCase().includes(c.toLowerCase())) || /#a21caf|#dc2626|#526075/i.test(svg), `${f.id}: its marks' colours`);
      const pdf = await figurePdf(list, set, f.id, lay.ptPerUnit);
      assert.equal(new TextDecoder().decode(pdf.slice(0, 5)), '%PDF-');
      if (out) {
        writeFileSync(join(out, `theory-${f.id}.svg`), svg);
        writeFileSync(join(out, `theory-${f.id}.pdf`), pdf);
      }
      n++;
    }
  }
  assert.equal(n, 21);
});

test('theory figures: the interactive two at a position of their own; a title and a clear background', () => {
  const at0 = dataOf('sum');
  const moved = dataOf('sum', { delta: -1.2 });
  assert.notDeepEqual(moved.values.maxDnl, at0.values.maxDnl);
  assert.deepEqual(dataOf('sum', { delta: 9 }).values, dataOf('sum', { delta: 1 }).values, 'clamped to the slider');
  assert.equal(dataOf('ramp').values.n.v, 10000);
  assert.equal(dataOf('ramp', { pos: 0 }).values.n.v, 1000);
  const fig = dataOf('drift');
  const w = wordsOf('drift', 'en');
  const size = theoryOwnSize('drift', true);
  const list = theoryList(fig, w, LIGHT_THEME, size.width, size.height, { title: 'My drift' });
  assert.ok(theoryTexts(list).includes('My drift'));
  assert.equal(list.items[0].k, 'rect');
  const clear = theoryList(fig, w, { ...LIGHT_THEME, bg: 'rgba(0,0,0,0)', plot: 'rgba(0,0,0,0)' }, size.width, size.height);
  assert.notEqual(clear.items[0].k, 'rect', 'no paper on a clear background');
});
