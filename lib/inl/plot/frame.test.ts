// Step V3a of docs/inl-dnl/milestones-2.md: the frame's view (a domain draws only that range inside the clip, the
// ticks inside it, the pick maths inverting it, log axes in log10), its helpers and the legend.
import assert from 'node:assert/strict';
import test from 'node:test';
import { walkItems, type DisplayItem, type DisplayList, type DLClip, type DLText } from '../../plotter/scene/list';
import { analyseHistogram } from '../adc/histogram';
import { adcLevels, sineCodes } from '../adc/synth';
import { DEFAULT_ADC_SETTINGS } from '../adc/types';
import { adcChartData, adcCodeAt, adcLayout, adcList } from '../chart/adc';
import { allanIndexAt, allanLayout, allanList, bitsCatAt, bitsLayout, bitsList, type AllanData, type BitsData } from '../chart/arch';
import { binAt, codeAt, resultsLayout, resultsList, resultsSeries, type ResultsSeries } from '../chart/results';
import { LIGHT_THEME } from '../chart/theme';
import type { LinearityTable } from '../linearityTypes';
import { panelX, panelXValue, panelY, panelYValue, plotClip, recolour, TraceSink, viewDomain, type ChartPanel, type ChartView } from './frame';
import { cornerBox, emptiestCorner, legendEntries, legendHit, legendItems, legendLayout, occupancy } from './legend';

/** A 64-code DAC with a bow and a ripple, every code measured. */
function series64(): ResultsSeries {
  const n = 64;
  const codes = Array.from({ length: n }, (_, i) => i);
  const inl = Float64Array.from(codes, (c) => 0.4 * Math.sin(c / 9) + 0.05 * Math.cos(c * 1.7));
  const lsb = 1e-3;
  const levels = codes.map((code) => ({ code, value: (code + inl[code]) * lsb, u: 1e-6, readings: 100, visits: 2, runs: 2 }));
  const steps = codes.slice(1).map((code, i) => ({ code, prevCode: codes[i], span: 1, gap: false, deltaV: levels[code].value - levels[i].value }));
  const dnl = Float64Array.from(steps, (st) => st.deltaV / lsb - 1);
  const line = {
    kind: 'terminal', lsb, offsetV: 0, dnl, dnlU: dnl.map(() => 0.02), inl, inlU: inl.map(() => 0.02), inlPctFs: inl,
    dnlK: dnl.map(() => 2), inlK: inl.map(() => 2), dnlDrift: null, inlDrift: null, maxDnl: null, maxInl: null, rmsDnl: 0,
  };
  return resultsSeries({ levels, steps, chosen: line, terminal: line, best: null, ideal: null } as unknown as LinearityTable, '95')!;
}

const RW = { code: 'Code', level: 'Level', residual: 'Residual', inl: 'INL', dnl: 'DNL', dnlValue: 'DNL', count: 'Steps', line: 'line', majorCarry: 'major carry' };
const C = '#0072B2';

const clips = (l: DisplayList) => l.items.filter((it): it is DLClip => it.k === 'clip');
const inRect = (p: { x: number; y: number; w: number; h: number }, x: number, y: number) => x >= p.x - 1e-9 && x <= p.x + p.w + 1e-9 && y >= p.y - 1e-9 && y <= p.y + p.h + 1e-9;
const num = (s: string) => Number(s.replace('−', '-'));

/** Every data item of `list` is inside a clip that is exactly one of the panels' plot rects; no data item outside. */
function clippedToPanels(list: DisplayList, panels: readonly ChartPanel[], colour: string): void {
  const cs = clips(list);
  assert.equal(cs.length, panels.length);
  const key = (r: { x: number; y: number; w: number; h: number }) => [r.x, r.y, r.w, r.h].join();
  assert.deepEqual(cs.map(key).sort(), panels.map(key).sort());
  for (const it of list.items) if (it.k === 'path' || it.k === 'markers') assert.ok(it.k === 'path' && it.stroke?.color !== colour, 'no data path or marker outside a clip');
}

test('a domain on the INL chart: only the codes in it inside the plot rect, ticks inside it, codeAt inverting it', () => {
  const s = series64();
  const view: ChartView = { panels: { main: { x: [10.5, 20.5], y: [-0.3, 0.6] } } };
  const guides = { half: true, one: false, inlLimit: 0.45 };
  const c = resultsList({ width: 640, height: 320, kind: 'inl', series: s, theme: LIGHT_THEME, colour: C, guides, pick: 15, hover: null, words: RW, view });
  const p = c.panels[0];
  assert.deepEqual([p.x0, p.x1, p.y0, p.y1], [10.5, 20.5, -0.3, 0.6]);
  clippedToPanels(c.list, c.panels, C);
  // The INL markers inside the rect are exactly the codes 11…20, at their values.
  const mk = [...walkItems(clips(c.list)[0].items)].find((it) => it.k === 'markers' && it.color === C)!;
  assert.ok(mk.k === 'markers');
  const shown: number[] = [];
  for (let i = 0; i < mk.xy.length; i += 2) {
    if (!inRect(p, mk.xy[i], mk.xy[i + 1])) continue;
    const code = Math.round(panelXValue(p, mk.xy[i]));
    shown.push(code);
    assert.ok(Math.abs(panelYValue(p, mk.xy[i + 1]) - s.inl[code]) < 1e-9);
  }
  assert.deepEqual(shown, [11, 12, 13, 14, 15, 16, 17, 18, 19, 20].filter((k) => s.inl[k] >= -0.3 && s.inl[k] <= 0.6));
  // Ticks: the Y labels and the X labels under the plot inside the domain.
  assert.ok(c.lsbTicks.length >= 3 && c.lsbTicks.every((t) => num(t) >= -0.3 - 1e-9 && num(t) <= 0.6 + 1e-9), c.lsbTicks.join());
  const xt = c.list.items.filter((it): it is DLText => it.k === 'text' && it.y === p.y + p.h + 3).map((it) => num(it.text));
  assert.ok(xt.length >= 3 && xt.every((v) => v >= 10.5 && v <= 20.5), xt.join());
  // The pick maths: a code's pixel gives the code back.
  const L = resultsLayout('inl', 640, 320, s, guides, view);
  for (const code of [11, 15, 20]) assert.equal(codeAt(L, s, panelX(p, code)), code);
  // The ±0.5 guide inside the y domain is drawn, the limit (0.45 inside, −0.45 outside) once.
  const lim = [...walkItems(clips(c.list)[0].items)].filter((it) => it.k === 'path' && it.stroke?.color === LIGHT_THEME.excluded);
  assert.equal(lim.length, 1);
});

test('a domain on the transfer, DNL and histogram: panels, the shared x of the residual strip, binAt inverting it', () => {
  const s = series64();
  const none = { half: false, one: false };
  const t = resultsList({ width: 640, height: 360, kind: 'transfer', series: s, theme: LIGHT_THEME, colour: C, guides: none, pick: null, hover: null, words: RW, view: { panels: { main: { x: [30, 40] }, res: { y: [-1, 1] } } } });
  assert.deepEqual(t.panels.map((q) => q.id), ['main', 'res']);
  assert.equal(t.panels[1].xFrom, 'main');
  assert.deepEqual([t.panels[1].x0, t.panels[1].x1, t.panels[1].y0, t.panels[1].y1], [30, 40, -1, 1]);
  clippedToPanels(t.list, t.panels, C);
  const d = resultsList({ width: 640, height: 320, kind: 'dnl', series: s, theme: LIGHT_THEME, colour: C, guides: none, pick: null, hover: null, words: RW, view: { panels: { main: { x: [5, 9] } } } });
  // Bars widen with the zoom (0.35 of a code, at most 14 px).
  const bars = [...walkItems(clips(d.list)[0].items)].find((it) => it.k === 'path' && it.fill === C)!;
  assert.ok(bars.k === 'path' && Math.abs(bars.xy[2] - bars.xy[0] - 28) < 1e-9);
  const L = resultsLayout('hist', 640, 320, s, none, { panels: { main: { x: [-0.2, 0.2], y: [0, 5] } } });
  const h = resultsList({ width: 640, height: 320, kind: 'hist', series: s, theme: LIGHT_THEME, colour: C, guides: none, pick: null, hover: null, words: RW }, L);
  const hp = h.panels[0];
  assert.deepEqual([hp.x0, hp.x1, hp.y0, hp.y1], [-0.2, 0.2, 0, 5]);
  const v = 0.01;
  assert.equal(binAt(L, panelX(hp, v)), Math.floor((v - L.binLo) / L.binW));
});

test('a domain on the ADC charts: codes outside it not drawn, the INL panel sharing x, adcCodeAt inverting it', () => {
  const t8 = adcLevels({ bits: 8, seed: 11, dnlSigma: 0.08, bowLsb: 0.6, missing: [77] });
  const r = analyseHistogram(sineCodes(t8, { n: 100_000, amplitudeLsb: 130, centreLsb: 127.8, seed: 12 }), null, { ...DEFAULT_ADC_SETTINGS });
  const data = adcChartData(r, 'terminal', 1.96);
  const words = { code: 'Code', count: 'Samples', ideal: 'ideal', dnl: 'DNL', inl: 'INL', missing: 'missing', line: 'line' };
  const view: ChartView = { panels: { dnl: { x: [70, 85] }, inl: { y: [-2, 2] } } };
  const c = adcList({ width: 900, height: 360, kind: 'trans', data, theme: LIGHT_THEME, colour: C, words, pick: null, hover: null, view });
  assert.deepEqual(c.panels.map((q) => [q.id, q.x0, q.x1, q.xFrom ?? '']), [['dnl', 70, 85, ''], ['inl', 70, 85, 'dnl']]);
  assert.deepEqual([c.panels[1].y0, c.panels[1].y1], [-2, 2]);
  assert.ok(c.bars <= 18 && c.bars >= 14, `${c.bars} bars for 16 codes (77 missing)`);
  clippedToPanels(c.list, c.panels, C);
  const L = adcLayout('trans', 900, 360, data, view);
  for (const code of [70, 77, 85]) assert.equal(adcCodeAt(L, data, panelX(c.panels[0], code)), code);
  // Error bars appear once a code is 3 px or wider (here 52 px).
  assert.ok(c.traces.some((t) => t.id === 'bars'));
  assert.ok([...walkItems(clips(c.list)[0].items)].some((it) => it.k === 'path' && it.segments));
});

test('a domain on the Bits and Averaging charts: categories and log axes, bitsCatAt and allanIndexAt inverting it', () => {
  const cats = [0, 1, 2, 3, 4, 5].map((index) => ({ kind: 'bit' as const, index }));
  const vals = Float64Array.from([0.1, -0.2, 0.05, 0.3, -0.1, 0.6]);
  const d: BitsData = { view: 'error', unit: 'LSB', cats, series: [{ id: 'combined', name: 'All', colour: '', style: 'bar', values: vals, bars: vals.map(() => 0.05) }], residual: null, largest: null };
  const words = { y: 'Error (LSB)', cat: (c: { index: number }) => `b${c.index}`, residual: 'Left', code: 'Code' };
  const view: ChartView = { panels: { main: { x: [1.5, 3.5] } } };
  const b = bitsList({ width: 640, height: 360, data: d, theme: LIGHT_THEME, colour: C, words, hover: 2, view });
  const L = bitsLayout(d, 640, 360, view);
  assert.ok(b.panels[0].categorical);
  assert.equal(bitsCatAt(L, panelX(b.panels[0], 2)), 2);
  assert.equal(bitsCatAt(L, panelX(b.panels[0], 3.4)), 3);
  const labels = b.list.items.filter((it): it is DLText => it.k === 'text' && /^b\d$/.test(it.text)).map((it) => it.text);
  assert.deepEqual(labels, ['b2', 'b3']);
  // The hovered category's shade spans its slot in the zoomed axis.
  const shade = clips(b.list)[0].items[0];
  assert.ok(shade.k === 'rect' && Math.abs(shade.x - panelX(b.panels[0], 1.5)) < 1e-9 && Math.abs(shade.w - b.panels[0].w / 2) < 1e-9);
  // Averaging: log–log; a domain in seconds and volts, the grid point under its own pixel.
  const m = Float64Array.from([1, 2, 4, 8, 16, 32, 64]);
  const tau = m.map((x) => x * 0.5);
  const adev = m.map((x) => 1e-5 / Math.sqrt(x));
  const curve = { m, tauS: tau, tau0S: 0.5, adev, bmSe: adev.map((v) => v * 1.1), sigmaV: 1e-5, min: { adev: adev[6], tauS: 32, m: 64, atEdge: true } };
  const ad = { code: 7, curves: [curve], timed: true } as unknown as AllanData;
  const aw = { x: 'τ (s)', y: 'σ (V)', adev: 'Allan', bm: 'batch', white: 'white', min: 'falling' };
  const av: ChartView = { panels: { main: { x: [1, 10], y: [1e-6, 1e-5] } } };
  const a = allanList({ width: 640, height: 360, data: ad, theme: LIGHT_THEME, colour: C, words: aw, hover: null, view: av });
  const ap = a.panels[0];
  assert.ok(ap.xLog && ap.yLog && Math.abs(ap.x0 - 1) < 1e-12 && Math.abs(ap.x1 - 10) < 1e-12);
  const AL = allanLayout(ad, 640, 360, av);
  for (const i of [1, 2, 3, 4]) assert.equal(allanIndexAt(AL, ad, panelX(ap, tau[i])), i);
  // Log zoom is linear in log10: 1 s at the left edge, √10 s in the middle, 10 s at the right.
  assert.ok(Math.abs(panelX(ap, Math.sqrt(10)) - (ap.x + ap.w / 2)) < 1e-9);
  assert.ok(Math.abs(panelY(ap, 10 ** -5.5) - (ap.y + ap.h / 2)) < 1e-9);
  clippedToPanels(a.list, a.panels, C);
});

test('frame helpers: domains that count, recolour of every colour, a sink without style is a plain push', () => {
  const v: ChartView = { panels: { main: { x: [2, 1], y: [Number.NaN, 1] }, log: { x: [-1, 10], y: [1, 10] } } };
  assert.equal(viewDomain(v, 'main', 'x'), null);
  assert.equal(viewDomain(v, 'main', 'y'), null);
  assert.equal(viewDomain(v, 'log', 'x', true), null);
  assert.deepEqual(viewDomain(v, 'log', 'x'), [-1, 10]);
  assert.deepEqual(viewDomain(v, 'log', 'y', true), [1, 10]);
  assert.equal(viewDomain(null, 'main', 'x'), null);
  const path: DisplayItem = { k: 'path', xy: Float64Array.of(0, 0, 1, 1), fill: '#aaa', stroke: { color: '#bbb', width: 1, dash: [2, 2] } };
  assert.deepEqual(recolour(path, '#f00'), { ...path, fill: '#f00', stroke: { color: '#f00', width: 1, dash: [2, 2] } });
  const clip = plotClip({ x: 0, y: 0, w: 5, h: 5 }, [path, { k: 'markers', shape: 'circle', xy: Float64Array.of(1, 1), size: 2, color: '#ccc' }]);
  const rc = recolour(clip, '#0f0');
  assert.ok(rc.k === 'clip' && rc.items[0].k === 'path' && rc.items[0].fill === '#0f0' && rc.items[1].k === 'markers' && rc.items[1].color === '#0f0');
  assert.equal((path as { fill: string }).fill, '#aaa', 'the original is not changed');
  const out: DisplayItem[] = [];
  const t = new TraceSink(null, { a: 'Named' });
  t.add('a', 'label', 'line', '#000', 'main');
  t.add('a', 'again', 'line', '#000', 'main');
  t.put(out, 'a', path);
  assert.equal(out[0], path);
  // K13b (BL451): with its place in the drawing (the first trace put).
  assert.deepEqual(t.traces, [{ id: 'a', label: 'Named', kind: 'line', colour: '#000', panel: 'main', drawn: { width: 1, marker: 'none' }, z: 0 }]);
});

test('legend: entries with hidden ones marked, the emptiest corner, a place override, hits on swatch and name', () => {
  const p: ChartPanel = { id: 'main', x: 50, y: 10, w: 400, h: 200, x0: 0, x1: 1, y0: 0, y1: 1, xLog: false, yLog: false };
  const traces = [
    { id: 'inl', label: 'INL', kind: 'line' as const, colour: '#0072B2', panel: 'main' },
    { id: 'band', label: 'INL ±', kind: 'band' as const, colour: '#0072B2', panel: 'main' },
    { id: 'limit', label: '±0.5 LSB', kind: 'guide' as const, colour: '#c00', panel: 'main' },
    { id: 'res', label: 'Residual', kind: 'line' as const, colour: '#0072B2', panel: 'res' },
  ];
  const e = legendEntries(traces, { traces: { band: { hidden: true }, inl: { colour: '#111' } } }, 'main');
  assert.deepEqual(e.map((x) => [x.id, x.hidden, x.colour]), [['inl', false, '#111'], ['band', true, '#0072B2'], ['limit', false, '#c00']]);
  // Data along the top and in the bottom-right corner: the bottom left is emptiest.
  const items: DisplayItem[] = [
    { k: 'path', xy: Float64Array.of(50, 20, 450, 20) },
    { k: 'path', xy: Float64Array.of(50, 40, 450, 40) },
    { k: 'markers', shape: 'circle', xy: Float64Array.of(440, 200, 430, 190, 420, 195), size: 2, color: '#000' },
  ];
  assert.equal(emptiestCorner(p, 80, 50, items), 'bl');
  assert.equal(emptiestCorner(p, 80, 50, []), 'tr', 'ties go to the top right');
  const o = occupancy(p, [{ k: 'rect', x: 50, y: 10, w: 400, h: 200, fill: '#fff' }]);
  assert.equal(o.grid.reduce((a, b) => a + b, 0), 0, 'a rect over the whole panel is a background');
  const L = legendLayout(e, p, items);
  assert.equal(L.corner, 'bl');
  assert.deepEqual([L.x, L.y + L.h], [p.x + 6, p.y + p.h - 6]);
  const box = cornerBox(p, 'bl', L.w, L.h);
  assert.deepEqual([box.x, box.y], [L.x, L.y]);
  const r1 = L.rows[1];
  assert.deepEqual(legendHit(L, r1.swatch.x + 2, r1.swatch.y + 2), { id: 'band', part: 'swatch' });
  assert.deepEqual(legendHit(L, r1.name.x + 5, r1.name.y + 7), { id: 'band', part: 'name' });
  assert.equal(legendHit(L, L.x - 3, L.y), null);
  assert.equal(legendLayout(e, p, items, { corner: 'tl' }).corner, 'tl');
  const placed = legendLayout(e, p, items, { fx: 1, fy: 0 });
  assert.equal(placed.corner, null);
  assert.deepEqual([placed.x + placed.w, placed.y], [p.x + p.w, p.y]);
  const drawn = legendItems(L, LIGHT_THEME);
  assert.equal(drawn.length, 1 + 2 * e.length);
  const faded = drawn.filter((it) => it.k === 'text' && it.alpha === 0.35);
  assert.equal(faded.length, 1);
});

test('V6a (BL430): a legend longer than half its room folds into "+ n more", which a hit names', () => {
  const room = { x: 0, y: 0, w: 400, h: 200 };
  const many = Array.from({ length: 20 }, (_, i) => ({ id: `run:${i + 1}`, label: `Run ${i + 1}`, colour: '#123', kind: 'line' as const, hidden: false }));
  const L = legendLayout(many, room, []);
  // (200 × 0.5 − 12) / 14 → 6 rows: five entries and the "+ 15 more" row.
  assert.equal(L.rows.length, 5);
  assert.equal(L.more?.n, 15);
  assert.equal(L.more?.label, '+ 15 more');
  assert.ok(L.h <= room.h * 0.5 && L.h === 12 + 14 * 6);
  assert.deepEqual(legendHit(L, L.more!.rect.x + 4, L.more!.rect.y + 7), { id: '', part: 'more' });
  assert.equal(legendLayout(many, room, [], null, undefined, (n) => `+ ${n} til`).more?.label, '+ 15 til');
  assert.equal(legendItems(L, LIGHT_THEME).filter((it) => it.k === 'text').length, 6);
  assert.equal(legendLayout(many.slice(0, 6), room, []).more, undefined, 'six entries fit: no fold');
  assert.equal(legendLayout(many, { ...room, h: 20 }, []).rows.length, 1, 'never fewer than one entry and the fold');
});
