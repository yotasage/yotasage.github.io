// Step E2a of docs/plotter/plan.md: the SVG written from the display list. Every item kind is serialised as the
// canvas paints it; for every render fixture the SVG is well-formed XML with as many drawn elements per kind as the
// export's display list has items; the overlay's items (cursors, markers, text boxes, arrows) are in the list;
// hostile text is escaped and no NaN or infinity reaches the file.
import assert from 'node:assert/strict';
import test from 'node:test';
import { exportPlotSvg } from '../exportSvg';
import { renderFixtures } from '../render/renderFixtures';
import type { CursorState, FigureConfig } from '../types';
import { type DLText, type DisplayItem, type DisplayList, walkItems } from './display';
import { exportDisplayList } from './export';
import { displayListSvg, svgNum } from './svg';

const FIXTURES = renderFixtures();
const measure = (text: string) => text.length * 6;
const font = { weight: '500', size: 10, family: '"Inter Variable", sans-serif' };

/** Problems of a tag-balance and attribute check (the strict reader of the harness's X3, in small). */
function xmlProblems(svg: string): string[] {
  const out: string[] = [];
  const stack: string[] = [];
  const text = (s: string, where: string) => {
    if (/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/.test(s)) out.push(`bare & in ${where}`);
    if (s.includes('<') || s.includes('>')) out.push(`< or > in ${where}`);
  };
  const re = /<(\/?)([A-Za-z_][-\w:.]*)((?:\s+[A-Za-z_:][-\w:.]*="[^"]*")*)\s*(\/?)>/g;
  let last = 0;
  for (let m = re.exec(svg); m; m = re.exec(svg)) {
    text(svg.slice(last, m.index), 'text');
    last = re.lastIndex;
    const [, close, name, attrs, self] = m;
    if (/^(script|foreignObject)$/i.test(name)) out.push(`<${name}>`);
    for (const a of attrs.matchAll(/([A-Za-z_:][-\w:.]*)="([^"]*)"/g)) {
      if (/^on/i.test(a[1])) out.push(`event attribute ${a[1]}`);
      if (/href$/i.test(a[1]) && !a[2].startsWith('data:image/png;base64,')) out.push(`external ${a[1]}`);
      text(a[2], `attribute ${a[1]}`);
    }
    if (close) {
      if (stack.pop() !== name) out.push(`</${name}> does not close the open element`);
    } else if (!self) stack.push(name);
  }
  text(svg.slice(last), 'text');
  if (stack.length) out.push(`unclosed ${stack.join(' ')}`);
  return out;
}

const count = (svg: string, tag: string) => svg.split(`<${tag} `).length - 1;
const opaque = (a: number | undefined) => a === undefined || a > 0;

/** The elements the writer makes of a list: rects, paths, texts, images, clip paths. */
function expected(list: DisplayList): Record<string, number> {
  const e = { rect: 0, path: 0, text: 0, image: 0, clipPath: 0 };
  for (const it of walkItems(list.items)) {
    if (it.k === 'rect' && !it.clear && opaque(it.alpha) && (it.fill || it.stroke)) e.rect++;
    else if (it.k === 'path' && opaque(it.alpha) && (it.fill || it.stroke) && it.xy.length >= 2) e.path++;
    else if (it.k === 'rrect' && opaque(it.alpha) && (it.fill || it.stroke)) e.path += it.shadow && it.fill && it.stroke ? 2 : 1;
    else if (it.k === 'markers' && opaque(it.alpha) && it.shape !== 'none' && it.xy.length >= 2) e.path++;
    else if (it.k === 'text' && it.text && opaque(it.alpha)) e.text++;
    else if (it.k === 'image') e.image++;
    else if (it.k === 'clip' && it.items.length > 0) e.clipPath++;
  }
  return e;
}

test('every item kind is written as the canvas paints it', () => {
  const xy = Float64Array.of(0, 0, 10, 10, 20, 0, 30, 10);
  const list: DisplayList = {
    width: 200,
    height: 100,
    items: [
      { k: 'rect', x: 0, y: 0, w: 200, h: 100, clear: true },
      { k: 'rect', x: 10, y: 10, w: -5, h: 5, fill: '#ff0000', stroke: { color: 'rgba(0,0,0,0.5)', width: 1.25, dash: [7, 4] }, alpha: 0.5 },
      { k: 'path', xy, starts: [0, 2], stroke: { color: '#00f', width: 2 } },
      { k: 'path', xy, segments: true, stroke: { color: '#0f0', width: 1 } },
      { k: 'path', xy, close: true, fill: '#123456' },
      { k: 'rrect', x: 5, y: 5, w: 40, h: 20, r: 4, fill: '#fff', stroke: { color: '#ccc', width: 1 }, shadow: { color: 'rgba(0,0,0,0.2)', blur: 8, offsetY: 2 } },
      { k: 'rrect', x: 5, y: 5, w: 40, h: 20, r: 4, fill: '#fff', shadow: { color: 'rgba(0,0,0,0.2)', blur: 8, offsetY: 2 } },
      { k: 'text', text: 'wide label', x: 50, y: 50, font, color: '#000', align: 'center', baseline: 'top', maxWidth: 30 },
      { k: 'text', text: 'fits', x: 50, y: 60, font, color: '#000', align: 'right', baseline: 'bottom', maxWidth: 300 },
      { k: 'text', text: 'V_{out} \\mu', x: 20, y: 50, font, color: '#000', align: 'left', baseline: 'middle', rotate: -Math.PI / 2, rich: true },
      { k: 'markers', shape: 'circle', xy, size: 3, color: '#f00' },
      { k: 'markers', shape: 'square', xy, size: 3, color: '#f00' },
      { k: 'markers', shape: 'triangle', xy, size: 3, color: '#f00' },
      { k: 'markers', shape: 'diamond', xy, size: 3, color: '#f00' },
      { k: 'markers', shape: 'cross', xy, size: 3, color: '#f00', dash: [2, 3] },
      { k: 'markers', shape: 'none', xy, size: 3, color: '#f00' },
      { k: 'image', x: 0, y: 0, w: 20, h: 20, width: 2, height: 2, pixels: new Uint8ClampedArray(16).fill(200), alpha: 0.5 },
      { k: 'clip', x: 1, y: 2, w: 3, h: 4, items: [{ k: 'rect', x: 0, y: 0, w: 1, h: 1, fill: '#000' }] },
      { k: 'clip', x: 1, y: 2, w: 3, h: 4, items: [] },
    ],
  };
  const svg = displayListSvg(list, { measure });
  assert.deepEqual(xmlProblems(svg), []);
  assert.ok(svg.startsWith('<svg ') && svg.endsWith('</svg>'));
  assert.ok(svg.includes('<rect x="5" y="10" width="5" height="5" fill="#ff0000" fill-opacity="0.5" stroke="rgba(0,0,0,0.5)" stroke-width="1.25" stroke-dasharray="7 4" stroke-opacity="0.5"/>'), 'negative width normalised, alpha per paint');
  assert.ok(svg.includes('d="M0 0L10 10M20 0L30 10" fill="none" stroke="#00f"'), 'subpaths from starts');
  assert.ok(svg.includes('d="M0 0L10 10M20 0L30 10" fill="none" stroke="#0f0"'), 'segment pairs');
  assert.ok(svg.includes('d="M0 0L10 10L20 0L30 10Z" fill="#123456"/>'), 'closed fill');
  assert.equal(count(svg, 'filter'), 1, 'one shadow filter for both rounded rectangles');
  assert.ok(/<path d="M9 5L41 5Q45 5 45 9[^"]*Z" fill="#fff" filter="url\(#ps0\)"\/>\n<path d="[^"]*" fill="none" stroke="#ccc"/.test(svg), 'shadowed fill, then its stroke');
  assert.ok(svg.includes('text-anchor="middle" dominant-baseline="text-before-edge" textLength="30" lengthAdjust="spacingAndGlyphs">wide label</text>'));
  assert.ok(svg.includes('text-anchor="end" dominant-baseline="text-after-edge">fits</text>'), 'no textLength when the text fits');
  assert.ok(svg.includes('transform="rotate(-90 20 50)">V<tspan dy="2.4" font-size="7.5">out</tspan><tspan dy="-2.4"> µ</tspan></text>'), 'rich runs as tspans');
  assert.equal(svg.split('<g font-family=').length - 1, 1, 'texts of one font and colour share a group');
  assert.ok(svg.includes('a3 3 0 1 0 6 0a3 3 0 1 0 -6 0Z'), 'circle markers');
  assert.ok(svg.includes('fill="none" stroke="#f00" stroke-width="1.4" stroke-dasharray="2 3"'), 'cross markers are strokes with their dash');
  assert.ok(/<image [^>]*opacity="0.5" href="data:image\/png;base64,iVBORw0KGgo/.test(svg), 'images as PNG data URIs');
  assert.equal(count(svg, 'clipPath'), 1, 'empty clip groups are left out');
  assert.ok(svg.includes('<g clip-path="url(#pc0)">\n<rect'));
  assert.deepEqual(
    { rect: count(svg, 'rect') - 1, path: count(svg, 'path'), text: count(svg, 'text'), image: count(svg, 'image'), clipPath: count(svg, 'clipPath') },
    expected(list)
  );
});

test('numbers are compact and finite; colours are checked', () => {
  assert.deepEqual([0.004, -0.004, 1.005, 12.3456, NaN, Infinity, -Infinity, 1e300].map(svgNum), ['0', '0', '1', '12.35', '0', '0', '0', '10000000']);
  const svg = displayListSvg(
    { width: 10, height: 10, items: [{ k: 'path', xy: Float64Array.of(NaN, 1, Infinity, 2), stroke: { color: '"/><script>x</script>', width: NaN } }] },
    { measure }
  );
  assert.deepEqual(xmlProblems(svg), []);
  assert.ok(!/NaN|Infinity|script/.test(svg), svg);
  assert.ok(svg.includes('stroke="#808080"'), 'an invalid colour becomes the fallback');
});

test('every render fixture: well-formed, one element per drawn item, no NaN', () => {
  for (const fx of FIXTURES) {
    const { list } = exportDisplayList(fx.traces, fx.figure, fx.cursors, fx.width, fx.transparentBg, fx.isSiteDark);
    const svg = exportPlotSvg(fx.traces, fx.figure, fx.cursors, fx.width, fx.transparentBg, fx.isSiteDark);
    assert.deepEqual(xmlProblems(svg), [], fx.name);
    assert.ok(!/NaN|Infinity/.test(svg.replace(/href="data:[^"]*"/g, '')), `${fx.name}: NaN or Infinity`);
    const e = expected(list);
    const got = { rect: count(svg, 'rect') - e.clipPath, path: count(svg, 'path'), text: count(svg, 'text'), image: count(svg, 'image'), clipPath: count(svg, 'clipPath') };
    assert.deepEqual(got, e, fx.name);
    if (fx.transparentBg) assert.ok(!svg.includes(`width="${fx.width}" height="${Math.round(fx.width / Math.max(0.6, fx.figure.aspectRatio))}" fill=`), `${fx.name}: no background`);
  }
});

test('what the SVG gained: fits with residuals, inset, fills, decoders, eye heatmap, outside legend', () => {
  const svgOf = (name: string) => {
    const fx = FIXTURES.find((f) => f.name === name)!;
    return exportPlotSvg(fx.traces, fx.figure, fx.cursors, fx.width, fx.transparentBg, fx.isSiteDark);
  };
  assert.ok(/<image [^>]*href="data:image\/png;base64,/.test(svgOf('eye')), 'eye persistence as an image');
  assert.ok(/0x[0-9A-F]{2}/.test(svgOf('decoders')), 'decoder frames');
  const fx = FIXTURES.find((f) => f.name === 'line-zoomed')!;
  const legend = exportDisplayList(fx.traces, fx.figure, fx.cursors, fx.width).list;
  const labels = fx.traces.filter((t) => t.config.visible).map((t) => t.config.label);
  const shown = [...walkItems(legend.items)].filter((i): i is DLText => i.k === 'text').map((t) => t.text);
  assert.ok(labels.every((l) => shown.includes(l)), 'outside-top legend entries');
  for (const name of ['fit-damped-sine-residuals', 'mini-fft', 'fill-between']) {
    const f = FIXTURES.find((x) => x.name === name)!;
    const a = exportDisplayList(f.traces, f.figure, f.cursors, f.width).list;
    const b = exportDisplayList(f.traces, { ...f.figure, regression: { ...f.figure.regression, enabled: false }, miniFft: { window: 'full', ...f.figure.miniFft, enabled: false } }, f.cursors, f.width).list;
    const fills = (l: DisplayList) => [...walkItems(l.items)].filter((i) => i.k === 'path' && i.fill).length;
    const all = (l: DisplayList) => [...walkItems(l.items)].length;
    if (name === 'fill-between') assert.ok(fills(a) > 0, 'fill-between areas');
    else assert.ok(all(a) > all(b), `${name}: more items than without it`);
  }
});

function overlayFigure(fx: (typeof FIXTURES)[number], exportShowCursors: boolean): { figure: FigureConfig; cursors: CursorState } {
  const tr = fx.traces.find((t) => t.config.visible)!;
  const xs = tr.x as Float64Array;
  const x0 = xs[0];
  const x1 = xs[xs.length - 1];
  const at = (f: number) => x0 + (x1 - x0) * f;
  return {
    figure: {
      ...fx.figure,
      exportShowCursors,
      markers: [{ id: 'm1', x: at(0.3), y: 0, traceId: tr.config.id, label: 'Peak', color: '#dc2626', subplot: 0, yAxis: 'left', shape: 'square' }],
      annotations: [
        { id: 't1', kind: 'textbox', x: at(0.5), y: 0, text: 'Box line 1\nline 2', color: '#2563eb', bgColor: '#fef3c7', textAlign: 'center', padding: 10, borderWidth: 2, subplot: 0, yAxis: 'left' },
        { id: 'a1', kind: 'arrow', x: at(0.6), y: 0, x2: at(0.7), y2: 0, text: 'Arrow note', color: '#059669', subplot: 0, yAxis: 'left' },
      ],
      spans: [{ id: 's1', orientation: 'v', min: 0, max: 0, label: '', color: '#059669', opacity: 0.22, followCursors: true, subplot: 0 }],
    },
    cursors: {
      ...fx.cursors,
      enabled: true,
      a: at(0.2),
      b: at(0.8),
      yEnabled: true,
      snapMode: 'selected',
      extraCursors: [{ id: 'c3', orientation: 'v', value: at(0.4), label: 'C3', color: '#0891b2' }],
    },
  };
}

test('overlay items: cursors with pills, snap dots, badges, markers, text boxes and arrows with heads', () => {
  const fx = FIXTURES.find((f) => f.name === 'line')!;
  const on = overlayFigure(fx, true);
  const items = (o: { figure: FigureConfig; cursors: CursorState }) => [...walkItems(exportDisplayList(fx.traces, o.figure, o.cursors, fx.width).list.items)];
  const all = items(on);
  const texts = all.filter((i): i is DLText => i.k === 'text').map((t) => t.text);
  for (const t of ['A', 'B', 'C3', 'Box line 1', 'line 2', 'Arrow note']) assert.ok(texts.includes(t), t);
  assert.ok(texts.some((t) => /^Y1 /.test(t)) && texts.some((t) => /^Y2 /.test(t)), 'Y1 and Y2 pills');
  assert.ok(texts.some((t) => /ΔY=/.test(t)), 'the ΔY readout');
  assert.ok(texts.some((t) => /^Peak \(/.test(t)), 'the marker caption with its coordinates');
  assert.ok(texts.some((t) => /^Δ=/.test(t)), 'the span that follows the cursors');
  const heads = all.filter((i: DisplayItem) => i.k === 'path' && i.close && i.fill === '#059669' && i.xy.length === 6);
  assert.equal(heads.length, 1, 'one arrowhead');
  assert.ok(all.some((i) => i.k === 'rrect' && i.fill === '#fef3c7' && i.alpha !== undefined), 'the text box fill with its opacity');
  assert.ok(all.some((i) => i.k === 'rrect' && !i.fill && i.stroke?.width === 2), 'the text box border');
  assert.ok(all.some((i) => i.k === 'path' && i.close && i.xy.length === 64 && i.stroke?.width === 2.4), 'a snap dot');

  const off = items(overlayFigure(fx, false));
  const offTexts = off.filter((i): i is DLText => i.k === 'text').map((t) => t.text);
  assert.ok(!offTexts.includes('A') && !offTexts.includes('B'), 'A and B only when the export asks for them');
  assert.ok(offTexts.includes('C3') && offTexts.some((t) => /^Y1 /.test(t)), 'extra and Y cursors always, as in the PNG');
  assert.ok(off.length < all.length);
  const base = [...walkItems(exportDisplayList(fx.traces, { ...fx.figure }, { ...fx.cursors, enabled: false }, fx.width).list.items)];
  assert.ok(base.length < off.length);

  const svg = exportPlotSvg(fx.traces, on.figure, on.cursors, fx.width);
  assert.deepEqual(xmlProblems(svg), []);
  assert.ok(svg.includes('Box line 1') && svg.includes('Arrow note'));
});

test('hostile text is escaped: no markup, no CDATA end, no control characters', () => {
  const fx = FIXTURES.find((f) => f.name === 'line')!;
  const evil = '</text><script>alert(1)</script> ]]> "q" \'a\' & \u0000\u0007\u001b';
  const traces = fx.traces.map((t, i) => (i === 0 ? { ...t, config: { ...t.config, label: evil, color: '" onload="x' } } : t));
  const figure: FigureConfig = {
    ...fx.figure,
    title: evil,
    xLabel: `${evil} V_{out}`,
    showLegend: true,
    annotations: [{ id: 't', kind: 'textbox', x: 0, y: 0, text: evil, color: 'url(https://example.invalid/x)', subplot: 0, yAxis: 'left' }],
    markers: [{ id: 'm', x: 0, y: 0, traceId: null, label: evil, color: '#f00', subplot: 0, yAxis: 'left' }],
  };
  const cursors: CursorState = { ...fx.cursors, enabled: true, extraCursors: [{ id: 'e', orientation: 'v', value: 0, label: evil, color: '"><script>' }] };
  const svg = exportPlotSvg(traces, { ...figure, exportShowCursors: true }, cursors, 900);
  assert.deepEqual(xmlProblems(svg), []);
  assert.ok(!/<script|\]\]>|onload|example\.invalid|[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(svg));
  assert.ok(svg.includes('&lt;/text&gt;&lt;script&gt;') && svg.includes(']]&gt;') && svg.includes('&quot;q&quot;') && svg.includes('&apos;a&apos;') && svg.includes('&amp;'));
});
