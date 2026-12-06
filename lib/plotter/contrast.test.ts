// U6b (ux.md §11, D24, F40): the canvas palettes' contrast. Text 4.5:1 and lines 3:1 against the canvas in Light and
// Dark, 7:1 for both in High Contrast; the default palette's slots map between the three sets; more than eight
// visible traces never share colour and line style; the examples' traces pass on their own canvas.
import assert from 'node:assert/strict';
import test from 'node:test';
import { contrastRatio, parseColor, withContrast } from './contrast';
import { checkRequest } from './worker/checkRequest';
import { PLOTTER_PRESETS } from './presets';
import { STYLE_FROM, shownColor, styleTraceConfigs } from './traceStyle';
import { DEFAULT_PALETTES, HC_PLOT_THEME, PLOT_THEMES, resolvePlotTheme, type PlotThemeTokens, type TraceConfig } from './types';

const THEMES: PlotThemeTokens[] = [...Object.values(PLOT_THEMES), HC_PLOT_THEME];
const worst: Record<string, { text: number; line: number }> = {};

function check(th: PlotThemeTokens, what: string, fg: string, bg: string, min: number, kind: 'text' | 'line'): void {
  const r = contrastRatio(fg, bg, th.bg);
  const w = (worst[th.id] ??= { text: Infinity, line: Infinity });
  w[kind] = Math.min(w[kind], r);
  assert.ok(r >= min, `${th.id}: ${what} ${fg} on ${bg} is ${r.toFixed(2)}:1 (needs ${min}:1)`);
}

test('WCAG ratio: black on white is 21, a colour on itself 1, alpha laid over the canvas', () => {
  assert.equal(Math.round(contrastRatio('#000', '#fff') * 100) / 100, 21);
  assert.equal(contrastRatio('#777777', '#777777'), 1);
  assert.ok(Math.abs(contrastRatio('#767676', '#ffffff') - 4.54) < 0.01);
  assert.deepEqual(parseColor('rgba(0, 0, 0, 0.5)'), { rgb: [0, 0, 0], a: 0.5 });
  assert.ok(contrastRatio('#000000', 'rgba(255,255,255,0.5)', '#000000') < contrastRatio('#000000', '#ffffff'));
  const moved = withContrast('#0072b2', '#000000', 7);
  assert.ok(contrastRatio(moved, '#000000') >= 7 && contrastRatio(moved, '#000000') < 7.2, moved);
});

test('every plot theme: text 4.5:1 (7:1 in HC) on the canvas, the plot area and the legend', () => {
  for (const th of THEMES) {
    const min = th.minTrace ? 7 : 4.5;
    for (const bg of [th.bg, th.axesBg, th.legendBg]) {
      check(th, 'text', th.fg, bg, min, 'text');
      check(th, 'tick labels', th.muted, bg, min, 'text');
    }
  }
});

test('every plot theme: each palette colour, the cursors and the selection 3:1 on the plot area (7:1 in HC)', () => {
  for (const th of THEMES) {
    const min = th.minTrace ?? 3;
    th.palette.forEach((c, i) => check(th, `palette ${i + 1}`, c, th.axesBg, min, 'line'));
    check(th, 'cursor A', th.cursorA, th.axesBg, min, 'line');
    check(th, 'cursor B', th.cursorB, th.axesBg, min, 'line');
    check(th, 'selection', th.select, th.axesBg, min, 'line');
  }
});

test('the site themes: Light, Dark and HC canvases, spines 3:1 (7:1 in HC), HC is its own theme', () => {
  const light = resolvePlotTheme('auto', false);
  const dark = resolvePlotTheme('auto', true);
  const hc = resolvePlotTheme('auto', 'hc');
  assert.deepEqual(light.palette, [...DEFAULT_PALETTES.light]);
  assert.deepEqual(dark.palette, [...DEFAULT_PALETTES.dark]);
  assert.equal(hc, HC_PLOT_THEME);
  assert.equal(resolvePlotTheme('ieee-paper', 'hc'), HC_PLOT_THEME, 'HC wins over a figure theme on screen');
  assert.equal(resolvePlotTheme('ieee-paper', true), PLOT_THEMES['ieee-paper']);
  assert.equal(hc.bg, '#000000');
  check(light, 'spine', light.spine, light.axesBg, 3, 'line');
  check(dark, 'spine', dark.spine, dark.axesBg, 3, 'line');
  check(hc, 'spine', hc.spine, hc.axesBg, 7, 'line');
  // Dark slots at least as far from their canvas as the light slots from theirs (design.md §7, "equal contrast").
  DEFAULT_PALETTES.light.forEach((c, i) => {
    const l = contrastRatio(c, light.axesBg);
    const d = contrastRatio(DEFAULT_PALETTES.dark[i], dark.axesBg);
    assert.ok(d >= Math.min(l, 4.5) - 0.01, `slot ${i + 1}: dark ${d.toFixed(2)} < light ${l.toFixed(2)}`);
  });
  // HC's selection colour is not a trace colour.
  assert.ok(!hc.palette.includes(hc.select));
});

test('a default slot is drawn as the same slot of the current set; other colours as chosen, moved to 7:1 in HC', () => {
  const light = resolvePlotTheme('auto', false);
  const dark = resolvePlotTheme('auto', true);
  for (let i = 0; i < 8; i++) {
    assert.equal(shownColor(dark, DEFAULT_PALETTES.light[i]), DEFAULT_PALETTES.dark[i]);
    assert.equal(shownColor(light, DEFAULT_PALETTES.hc[i]), DEFAULT_PALETTES.light[i]);
    assert.equal(shownColor(HC_PLOT_THEME, DEFAULT_PALETTES.light[i]), DEFAULT_PALETTES.hc[i]);
  }
  assert.equal(shownColor(light, '#0f766e'), '#0f766e', 'a saved colour stays');
  assert.equal(shownColor(PLOT_THEMES['mpl-default'], DEFAULT_PALETTES.dark[0]), DEFAULT_PALETTES.dark[0], 'figure themes keep colours');
  for (const c of ['#0f766e', '#7c3aed', '#111827', '#64748b', 'rgba(37,99,235,0.8)']) {
    const r = contrastRatio(shownColor(HC_PLOT_THEME, c), HC_PLOT_THEME.axesBg);
    worst[HC_PLOT_THEME.id].line = Math.min(worst[HC_PLOT_THEME.id].line, r);
    assert.ok(r >= 7, `${c} in HC: ${r.toFixed(2)}`);
  }
});

const cfg = (i: number, color: string, visible = true): TraceConfig =>
  ({ id: `t${i}`, datasetId: 'd', channelId: `c${i}`, label: `T${i}`, visible, color, lineWidth: 2, lineStyle: 'solid', marker: 'none', markerSize: 4, opacity: 1, yAxis: 'left', subplot: 0 }) as TraceConfig;

test('more than eight visible traces: repeated colours take dashed, dotted, dash-dot; eight or fewer stay as set', () => {
  const light = resolvePlotTheme('auto', false);
  const pal = light.palette;
  const eight = Array.from({ length: STYLE_FROM }, (_, i) => cfg(i, pal[i]));
  assert.equal(styleTraceConfigs(eight, light), eight, 'nothing changes, the same array');
  const twelve = Array.from({ length: 12 }, (_, i) => cfg(i, pal[i % 8]));
  const out = styleTraceConfigs(twelve, light);
  assert.deepEqual(out.map((c) => c.lineStyle), ['solid', 'solid', 'solid', 'solid', 'solid', 'solid', 'solid', 'solid', 'dashed', 'dashed', 'dashed', 'dashed']);
  for (let i = 0; i < 8; i++) assert.equal(out[i], twelve[i], 'unchanged configs are the same objects');
  const pairs = new Set(out.map((c) => `${c.color}|${c.lineStyle}`));
  assert.equal(pairs.size, 12, 'no two traces share colour and style');
  // Stable objects: a second call with a new array of the same configs gives the same styled objects.
  const again = styleTraceConfigs([...twelve], light);
  for (let i = 0; i < 12; i++) assert.equal(again[i], out[i]);
  // 25 traces: the fourth repeat is dash-dot; hidden traces do not count.
  const many = Array.from({ length: 25 }, (_, i) => cfg(i, pal[i % 8]));
  assert.deepEqual([...new Set(styleTraceConfigs(many, light).map((c) => c.lineStyle))], ['solid', 'dashed', 'dotted', 'dashdot']);
  const hidden = [...eight, cfg(8, pal[0], false), cfg(9, pal[1], false)];
  assert.equal(styleTraceConfigs(hidden, light), hidden);
  // In Dark, the same light colours are drawn as the dark set, still with the dashes.
  const dark = styleTraceConfigs(twelve, resolvePlotTheme('auto', true));
  assert.equal(dark[9].color, DEFAULT_PALETTES.dark[1]);
  assert.equal(dark[9].lineStyle, 'dashed');
});

test("the examples' traces have 3:1 on their own canvas in Light and Dark and 7:1 in HC (faint underlays excepted)", () => {
  const fails: string[] = [];
  for (const p of PLOTTER_PRESETS) {
    const built = p.build();
    for (const shade of [false, true, 'hc'] as const) {
      const th = resolvePlotTheme(built.figure.theme, shade);
      for (const tr of built.traces) {
        if (!tr.visible || tr.opacity < 0.6) continue;
        const r = contrastRatio(shownColor(th, tr.color), th.axesBg);
        if (r < (th.minTrace ?? 3)) fails.push(`${p.id} ${tr.label} ${tr.color} on ${th.id}: ${r.toFixed(2)}`);
      }
    }
  }
  assert.deepEqual(fails, []);
});

test("the data core's request check keeps the site's shade: false, true or 'hc'", () => {
  for (const shade of [false, true, 'hc'] as const) {
    const r = checkRequest({ v: 1, type: 'doc', rev: 1, figure: PLOTTER_PRESETS[0].build().figure, traces: [], isSiteDark: shade });
    assert.ok(r.ok, JSON.stringify(r));
    assert.equal(r.msg?.type === 'doc' ? r.msg.isSiteDark : null, shade);
  }
  const odd = checkRequest({ v: 1, type: 'doc', rev: 1, figure: PLOTTER_PRESETS[0].build().figure, traces: [], isSiteDark: 'dark' });
  assert.equal(odd.msg?.type === 'doc' ? odd.msg.isSiteDark : null, false);
});

test('worst ratios per theme (for notes-U6.md)', () => {
  for (const [id, w] of Object.entries(worst)) console.log(`# ${id}: text ${w.text.toFixed(2)}:1, lines ${w.line.toFixed(2)}:1`);
});
