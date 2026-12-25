// Step E2c of docs/plotter/plan.md: the matplotlib script and the TikZ document written from the semantic figure.
// Every feature of the render fixtures produces its code in both formats; fits are written as their closed form with
// the fitted numbers (checked against the fit's own evaluate); hostile text stays inside string literals and escaped
// TeX. Running the code for real is the harness's code-run.mjs.
import assert from 'node:assert/strict';
import test from 'node:test';
import { computeScientificFit, type FitForm } from '../curveFit';
import { mplText, pyStr, texText } from '../escape';
import { exportPlotTikz, generateMatplotlibCode } from '../exportCode';
import { type RenderFixture, renderFixtures } from '../render/renderFixtures';
import type { CursorState, CurveFitModel, FigureConfig } from '../types';
import { toDisplayList } from './display';
import { exportFigure } from './export';
import type { DLPath } from './list';

const FIXTURES = new Map<string, RenderFixture>(renderFixtures().map((f) => [f.name, f] as const));
const fx = (name: string): RenderFixture => {
  const f = FIXTURES.get(name);
  assert.ok(f, `fixture ${name}`);
  return f;
};
const code = (f: RenderFixture, figure: FigureConfig = f.figure, cursors: CursorState = f.cursors) => ({
  py: generateMatplotlibCode(f.traces, figure, cursors),
  tex: exportPlotTikz(f.traces, figure, cursors),
});
const has = (text: string, ...parts: string[]) => {
  for (const p of parts) assert.ok(text.includes(p), `expected ${JSON.stringify(p)}`);
};

/** The fixture with every overlay item (as the harness's code-run and vector-compare add them). */
function withOverlay(f: RenderFixture, text = 'Text box'): { figure: FigureConfig; cursors: CursorState } {
  const tr = f.traces.find((t) => t.config.visible && t.kind !== 'digital') ?? f.traces[0];
  const at = (k: number) => tr.x[0] + (tr.x[tr.x.length - 1] - tr.x[0]) * k;
  const yAt = (k: number) => tr.y[Math.round((tr.y.length - 1) * k)];
  const sub = tr.config.subplot ?? 0;
  return {
    figure: {
      ...f.figure,
      exportShowCursors: true,
      markers: [{ id: 'm1', x: at(0.3), y: yAt(0.3), traceId: tr.config.id, label: 'Peak', color: '#dc2626', subplot: sub, yAxis: 'left' }],
      annotations: [
        { id: 't1', kind: 'textbox', x: at(0.45), y: yAt(0.45), text, color: '#2563eb', bgColor: '#fef3c7', textAlign: 'center', padding: 10, borderWidth: 2, subplot: sub, yAxis: 'left' },
        { id: 'a1', kind: 'arrow', x: at(0.62), y: yAt(0.62), x2: at(0.72), y2: yAt(0.72), text: 'Arrow', color: '#059669', subplot: sub, yAxis: 'left' },
      ],
    },
    cursors: { ...f.cursors, enabled: true, a: at(0.2), b: at(0.8), yEnabled: true, snapMode: 'selected', extraCursors: [{ id: 'c3', orientation: 'v', value: at(0.55), label: 'C3', color: '#0891b2' }] },
  };
}

test('every mode and lane kind produces its code in both formats', () => {
  let c = code(fx('line-stacked-dual'));
  has(c.py, 'fig.add_axes(place(', '.twinx()', 'pd.read_csv("plotter_data.csv")', 'y_1 = df["y_1"]');
  has(c.tex, '\\begin{axis}', 'axis y line*=right', 'anchor=north west');
  assert.ok((c.py.match(/fig\.add_axes/g) ?? []).length >= 2, 'one axes per lane');
  has(code(fx('step')).py, 'drawstyle="steps-post"');
  has(code(fx('step')).tex, 'const plot');
  has(code(fx('scatter')).py, '.scatter(x, y_');
  has(code(fx('scatter')).tex, 'only marks');
  has(code(fx('stem')).py, '.vlines(xs, 0, ys');
  has(code(fx('stem')).tex, 'ycomb');
  has(code(fx('bar')).py, '.bar(xs');
  has(code(fx('bar')).tex, 'ybar', 'bar shift=');
  has(code(fx('area')).py, '.fill_between(x, y_');
  has(code(fx('area')).tex, '\\closedcycle');
  c = code(fx('xy'));
  assert.match(c.py, /\.plot\(y_\d, y_\d/);
  c = code(fx('histogram'));
  has(c.py, '.hist(vals, bins=np.array(', 'density=True', 'np.exp(-0.5 * ((xg -');
  has(c.tex, 'ybar interval');
  c = code(fx('eye'));
  has(c.py, 'np.histogram2d(px, py', 'LinearSegmentedColormap.from_list("eye"', '.imshow(');
  has(c.tex, 'colormap={eye}', 'scatter/use mapped color');
  c = code(fx('eye-uniform'));
  has(c.py, 'LineCollection(segs');
  c = code(fx('digital'));
  has(c.py, '.step(np.array(', 'PolyCollection([', 'get_yticklabels()');
  has(c.tex, 'y dir=reverse', '\\filldraw[');
  c = code(fx('line-log'));
  has(c.py, '.set_yscale("log")');
  has(c.tex, 'ymode=log');
});

test('SI-prefixed axes keep base units in the data and the prefix in the label', () => {
  const c = code(fx('line'));
  // Preset 0 is in microseconds: ticks in seconds, labels scaled by 1e6, the label with µs.
  assert.match(c.py, /\.xaxis\.set_major_formatter\(si\(-6\)\)/);
  has(c.py, 'set_xlabel("Time [µs]"');
  has(c.tex, 'xlabel={Time [\\ensuremath{\\mu}s]}', 'scaled x ticks=false');
  assert.match(c.tex, /xtick=\{[0-9.e-]+,/);
});

test('fits are their closed form with the fitted numbers, with residuals', () => {
  let c = code(fx('fit-damped-sine-residuals'));
  has(c.py, 'def fit_model(X):', 'np.cos(', 'np.sin(', 'fit_equation = "y = ', 'vlines(rx[::k], fit_model(rx[::k])');
  has(c.tex, '% damped-sine fit, R^2 = ', '*cos(', 'draw opacity=0.5');
  has(code(fx('fit-poly')).py, 'np.polyval([');
  c = code(fx('fit-exp'));
  has(c.py, 'np.exp(');
  has(c.tex, '% exp fit');
  // The forms reproduce each model's own evaluate.
  const n = 400;
  const x = new Float64Array(n);
  const ys: Record<CurveFitModel, Float64Array> = { poly: new Float64Array(n), exp: new Float64Array(n), gaussian: new Float64Array(n), 'damped-sine': new Float64Array(n), power: new Float64Array(n) };
  for (let i = 0; i < n; i++) {
    const t = (i + 1) * 1e-6;
    x[i] = t;
    const w = Math.sin(i * 12.9898) * 0.01;
    ys.poly[i] = 1 + 2e5 * t - 3e10 * t * t + w;
    ys.exp[i] = 2 * Math.exp(-t / 1e-4) + 0.5 + w;
    ys.gaussian[i] = 3 * Math.exp(-0.5 * ((t - 2e-4) / 4e-5) ** 2) + 0.1 + w;
    ys['damped-sine'][i] = Math.exp(-t / 1.5e-4) * Math.sin(2 * Math.PI * 2e4 * t + 0.3) + w;
    ys.power[i] = 4 * Math.pow(t, 0.7) + w * 1e-3;
  }
  const evalForm = (f: FitForm, v: number): number => {
    switch (f.kind) {
      case 'poly':
        return f.coeffs.reduce((acc, c, i) => acc + c * v ** i, 0);
      case 'power':
        return v > 0 ? f.a * v ** f.b : 0;
      case 'exp':
        return f.a * Math.exp(f.b * (v - f.x0)) + f.c;
      case 'gaussian':
        return f.a * Math.exp(-0.5 * ((v - f.mu) / f.sigma) ** 2) + f.c;
      default:
        return Math.exp(-f.damp * (v - f.x0)) * (f.p * Math.cos(f.omega * (v - f.x0)) + f.q * Math.sin(f.omega * (v - f.x0))) + f.c;
    }
  };
  for (const model of Object.keys(ys) as CurveFitModel[]) {
    const fit = computeScientificFit(x, ys[model], model, 2);
    assert.ok(fit?.form, `${model} has a form`);
    assert.equal(fit.form.kind, model);
    for (const v of [x[0], x[57], x[200], x[n - 1]]) {
      const want = fit.evaluate(v);
      assert.ok(Math.abs(evalForm(fit.form, v) - want) <= 1e-9 * Math.max(1, Math.abs(want)), `${model} at ${v}`);
    }
  }
});

test('mini FFT lane, fills, decoders, legends and the overlay items', () => {
  let c = code(fx('mini-fft'));
  has(c.py, 'fx, fy = np.array(', 'FFT Peak', 'set_ylabel("FFT [dB]"');
  has(c.tex, 'FFT Peak', '--cycle');
  c = code(fx('fill-between'));
  has(c.py, '.fill(np.array(');
  has(c.tex, ' --cycle;');
  c = code(fx('decoders'));
  has(c.py, '.broken_barh([', 'transform=tx', 'for t, s in zip(');
  has(c.tex, 'rounded corners=2.25pt] (axis cs:');
  c = code(fx('line-zoomed'));
  assert.match(c.py, /fig\.legend\(handles, \[.*\], loc="upper left", bbox_to_anchor=\([^)]*\), ncol=[2-9]/);
  has(c.tex, 'legend columns=-1', '\\addlegendimage{', '\\addlegendentry{');
  const f = fx('line');
  const o = withOverlay(f, 'Overshoot\nLine 2');
  c = code(f, o.figure, o.cursors);
  for (const p of ['.axvline(', '.axhline(', '"Y1=', 'ΔY=', '"Peak" + " (', '"Overshoot\\nLine 2"', 'arrowstyle="-|>"', 'multialignment="center"', 'fc=to_rgba("#fef3c7", 0.94)', 'mfc="none"']) has(c.py, p);
  for (const p of ['dash pattern=on 3.75pt off 2.25pt', 'Y1=', '\\ensuremath{\\Delta}Y=', 'Overshoot \\\\ Line 2', '-{Stealth[', 'mark=diamond*', 'circle[radius=']) has(c.tex, p);
  // A and B only when the export asks for them; extra cursors always.
  c = code(f, { ...o.figure, exportShowCursors: false }, o.cursors);
  assert.ok(!c.py.includes('"A"') && c.py.includes('"C3"'));
  assert.ok(!c.tex.includes('{A}') && c.tex.includes('{C3}'));
  // The ZIP bundle's script reads the bundle's CSV.
  has(generateMatplotlibCode(f.traces, f.figure, f.cursors, { dataFile: 'run 1_data.csv' }), 'pd.read_csv("run 1_data.csv")');
});

test('hostile text stays inside Python string literals and escaped TeX', () => {
  const f = fx('line');
  const HOSTILE = ['quote " and \' $x$', 'back\\slash \\n', 'line\nbreak', '__import__("os").system("calc")', '\\input{/etc/passwd} \\write18{x}', '50 % & #1 ^ ~ _ {}', '漢字 🙂'];
  const traces = f.traces.map((t, i) => ({ ...t, config: { ...t.config, label: HOSTILE[i % HOSTILE.length] } }));
  const o = withOverlay(f, HOSTILE.join('\n'));
  const figure: FigureConfig = {
    ...o.figure,
    title: HOSTILE[4],
    xLabel: 'V_{out} \\csname x\\endcsname [s]',
    markers: o.figure.markers.map((m) => ({ ...m, label: HOSTILE[3] })),
    refLines: [{ id: 'r', orientation: 'h', value: 0.5, label: HOSTILE[0], color: 'red"); __import__("os', subplot: 0, yAxis: 'left' }],
  };
  const py = generateMatplotlibCode(traces, figure, o.cursors);
  for (const l of HOSTILE.slice(0, traces.length)) has(py, `label=${pyStr(mplText(l))}`);
  has(py, pyStr(mplText(HOSTILE[3])), pyStr(mplText(HOSTILE.join('\n'))));
  // No document text outside a literal: every line that holds a hostile fragment holds it inside quotes.
  for (const line of py.split('\n')) {
    if (line.includes('__import__')) assert.match(line, /"[^"]*__import__\(\\"os\\"\)/, line);
  }
  assert.ok(!/[^\\]\$x\$/.test(py), 'a $ is escaped for mathtext');
  assert.ok(!py.includes('red")'), 'a hostile colour becomes the fallback');
  const tex = exportPlotTikz(traces, figure, o.cursors);
  const forbidden = /\\(input|write|csname|immediate|catcode|openout|read|def)(?![A-Za-z])/;
  assert.ok(!forbidden.test(tex), 'no control sequence from the labels');
  has(tex, texText(HOSTILE[5]), '??');
  assert.ok(!tex.includes('漢') && !tex.includes('🙂'), 'characters pdflatex cannot read become ?');
  for (const m of tex.matchAll(/\{HTML\}\{([^}]*)\}/g)) assert.match(m[1], /^[0-9a-f]{6}$/);
  assert.ok(!/(^|[^\\])\bnan\b/i.test(py.replace(/np\.nan/g, '')), 'no bare nan literal in the script');
});

test('a marker\'s callout is the display list\'s box in both code exports: its top left at the offsets, 20 units high, the leader dashed when it was moved (BL329)', () => {
  const f = fx('line');
  const tr = f.traces.find((t) => t.config.visible) ?? f.traces[0];
  const at = (k: number) => Math.round((tr.x.length - 1) * k);
  const marker = (id: string, k: number, more: Partial<FigureConfig['markers'][number]>): FigureConfig['markers'][number] =>
    ({ id, x: tr.x[at(k)], y: tr.y[at(k)], traceId: tr.config.id, label: id, color: '#dc2626', subplot: tr.config.subplot ?? 0, yAxis: 'left', ...more });
  const c = code(f, {
    ...f.figure,
    markers: [marker('Home', 0.3, {}), marker('Moved', 0.4, { labelDx: 40, labelDy: 30 }), marker('Solid', 0.5, { labelDx: -60, labelDy: -50, leaderDash: false }), marker('Dashed', 0.6, { leaderDash: true })],
  });
  const node = (label: string) => c.tex.split('\n').find((l) => l.startsWith('\\node[') && l.includes(`{${label} (`)) ?? '';
  const leader = (label: string) => c.tex.split('\n')[c.tex.split('\n').indexOf(node(label)) + 1];
  // The box: its top left corner at the pin plus the offsets (y down: yshift is minus the offset), 0.75 pt a unit;
  // 10 right and 26 up when they are not set, as computeMarkerLabelRect puts it; 20 units (15 pt) high, text 6 in.
  for (const label of ['Home', 'Moved', 'Solid', 'Dashed']) has(node(label), '\\node[anchor=north west, inner xsep=4.5pt, inner ysep=0pt, minimum height=15pt, ');
  has(node('Home'), '[xshift=7.5pt, yshift=19.5pt]');
  has(node('Moved'), '[xshift=30pt, yshift=-22.5pt]');
  has(node('Solid'), '[xshift=-45pt, yshift=37.5pt]');
  assert.deepEqual(['Home', 'Moved', 'Solid', 'Dashed'].map((l) => leader(l).includes('dash pattern=on 2.25pt off 1.5pt')), [false, true, false, true]);
  // matplotlib: the text's left end and middle, 0.72 pt a unit: 0.476 of its 10.5 units right of the box's left edge
  // (the box's padding) and 10 units under its top.
  const note = (label: string) => c.py.split('\n').find((l) => l.includes(`.annotate("${label}" + `)) ?? '';
  for (const label of ['Home', 'Moved', 'Solid', 'Dashed']) has(note(label), 'textcoords="offset points", ha="left", va="center", fontsize=7.56', 'boxstyle="round,pad=0.476"');
  has(note('Home'), 'xytext=(10.8, 11.52)');
  has(note('Moved'), 'xytext=(32.4, -28.8)');
  has(note('Solid'), 'xytext=(-39.6, 28.8)');
  assert.deepEqual(['Home', 'Moved', 'Solid', 'Dashed'].map((l) => note(l).includes('ls=(0, (3, 2))')), [false, true, false, true]);
});

test('reference-line labels at one height are stacked in both code exports (U7f, BL322); a lone one is written as before', () => {
  const f = fx('line');
  const ref = (id: string, label: string, value: number, orientation: 'h' | 'v' = 'h') =>
    ({ id, orientation, value, label, color: '', subplot: 0, yAxis: 'left' }) as FigureConfig['refLines'][number];
  const tr = f.traces.find((t) => t.config.visible) ?? f.traces[0];
  const yMid = (Math.min(...tr.y) + Math.max(...tr.y)) / 2;
  const xMid = (tr.x[0] + tr.x[tr.x.length - 1]) / 2;
  const of = (refLines: FigureConfig['refLines']) => code(f, { ...f.figure, refLines });
  const yshifts = (tex: string, label: string) => [...tex.matchAll(new RegExp(`yshift=(-?[0-9.]+)pt\] \{${label}\}`, 'g'))].map((m) => Number(m[1]));
  const lone = of([ref('a', 'gain', yMid)]);
  const two = of([ref('a', 'gain', yMid), ref('b', 'rms', yMid)]);
  // The first label is the lone one's, byte for byte; the second is one label height (15 units + 2) lower.
  assert.deepEqual(yshifts(two.tex, 'gain'), yshifts(lone.tex, 'gain'));
  assert.deepEqual(yshifts(lone.tex, 'gain'), [1.5], 'a lone label keeps yshift=L(2)');
  const [rms] = yshifts(two.tex, 'rms');
  assert.equal(Math.abs(rms - 1.5), 17 * 0.75, 'apart by 17 units (away from the nearer edge)');
  const pyLine = (py: string, label: string) => py.split('\n').find((l) => l.includes(`"${label}", `) && !l.includes('axhline') && !l.includes('axvline')) ?? '';
  assert.equal(pyLine(two.py, 'gain'), pyLine(lone.py, 'gain'));
  assert.match(pyLine(lone.py, 'gain'), /^ax\w*\.text\(/, 'a lone label is the plain text call');
  has(pyLine(two.py, 'rms'), '.annotate("rms", (', `xytext=(0, ${rms > 1.5 ? '12.24' : '-12.24'}), textcoords="offset points"`, 'ha="right", va="bottom"');
  // Labels that do not overlap stay where they were.
  const apart = of([ref('a', 'gain', Math.max(...tr.y)), ref('b', 'rms', Math.min(...tr.y))]);
  assert.ok(!apart.py.includes('.annotate('), 'no offset when nothing overlaps');
  assert.deepEqual(yshifts(apart.tex, 'rms'), [1.5]);
  // Vertical lines' labels stack downwards from the top.
  const v = of([ref('a', 'T1', xMid, 'v'), ref('b', 'T2', xMid, 'v')]);
  assert.deepEqual([yshifts(v.tex, 'T1'), yshifts(v.tex, 'T2')], [[-7.5], [-7.5 - 18 * 0.75]]);
  has(pyLine(v.py, 'T2'), "xytext=(0, -12.96)", 'ha="left", va="top"');
});

test('a callout that was never moved is flipped to the left of its pin and held inside the lane in both code exports, as the display list places it (BL714)', () => {
  const f = fx('line');
  const tr = f.traces.find((t) => t.config.visible) ?? f.traces[0];
  const at = (k: number) => Math.round((tr.x.length - 1) * k);
  const marker = (id: string, k: number, more: Partial<FigureConfig['markers'][number]> = {}): FigureConfig['markers'][number] =>
    ({ id, x: tr.x[at(k)], y: tr.y[at(k)], traceId: tr.config.id, label: id, color: '#dc2626', subplot: tr.config.subplot ?? 0, yAxis: 'left', ...more });
  // Home with room, near the right edge (flipped), just under the top of the Y axis (held under the lane's top), a
  // label wider than the room on either side (held at the lane's left edge), and a moved one near the right edge
  // (left alone).
  const yd = exportFigure(f.traces, f.figure, f.cursors, 600, false, false, {}, false).scene.layout.subplots[0].yLeft;
  const figure: FigureConfig = {
    ...f.figure,
    markers: [marker('Home', 0.3), marker('Edge', 0.985), marker('Top', 0.4, { y: yd.max - (yd.max - yd.min) * 0.01 }), marker('Wide'.repeat(40), 0.5), marker('Moved', 0.97, { labelDx: 14, labelDy: 8 })],
  };
  const c = code(f, figure);
  const names = ['Home', 'Edge', 'Top', 'Wide'.repeat(40), 'Moved'];
  // The display list at each writer's width: per callout its pin (the leader's start) and its box.
  const listed = (width: number) => {
    const ef = exportFigure(f.traces, figure, f.cursors, width, false, false, {}, false);
    const items = toDisplayList(ef.scene, { overlay: true }).items;
    const out = new Map<string, { px: number; py: number; x: number; y: number; w: number }>();
    items.forEach((it, i) => {
      const cap = items[i + 1];
      if (it.k !== 'rrect' || !cap || cap.k !== 'text') return;
      const name = names.find((n) => cap.text.startsWith(`${n} (`));
      const leader = items[i - 1] as DLPath;
      if (name) out.set(name, { px: leader.xy[0], py: leader.xy[1], x: it.x, y: it.y, w: it.w });
    });
    assert.equal(out.size, names.length, `every callout in the display list at ${width}`);
    return { boxes: out, lane: ef.scene.layout.subplots[0] };
  };
  const near = (got: number, want: number, what: string) => assert.ok(Math.abs(got - want) < 0.02, `${what}: ${got} against ${want}`);
  // TikZ (600 units, 0.75 pt a unit): the anchored corner from the pin.
  const tikz = listed(600);
  for (const n of names) {
    const line = c.tex.split('\n').find((l) => l.startsWith('\\node[anchor=north ') && l.includes(`{${n} (`)) ?? '';
    const m = /^\\node\[anchor=north (west|east), .*\[xshift=(-?[\d.]+)pt, yshift=(-?[\d.]+)pt\]/.exec(line);
    assert.ok(m, `the node of ${n.slice(0, 8)}`);
    const b = tikz.boxes.get(n)!;
    const east = m[1] === 'east';
    near(Number(m[2]) / 0.75, (east ? b.x + b.w : b.x) - b.px, `${n.slice(0, 8)} TikZ x`);
    near(-Number(m[3]) / 0.75, b.y - b.py, `${n.slice(0, 8)} TikZ y`);
    assert.equal(east, n === 'Edge', `${n.slice(0, 8)}: only the flipped label is anchored at its right corner`);
    // Inside the lane: the corner the writer holds still, and the top edge.
    const corner = b.px + Number(m[2]) / 0.75;
    assert.ok(n === 'Moved' || (corner >= tikz.lane.x + 4 - 0.02 && corner <= tikz.lane.x + tikz.lane.width - 4 + 0.02), `${n.slice(0, 8)} TikZ corner inside the lane`);
    assert.ok(n === 'Moved' || b.py - Number(m[3]) / 0.75 >= tikz.lane.y + 4 - 0.02, `${n.slice(0, 8)} TikZ top inside the lane`);
  }
  // matplotlib (960 units, 0.72 pt a unit): the text's end, 0.476 of its 10.5 units inside the box, and its middle.
  const mpl = listed(960);
  for (const n of names) {
    const line = c.py.split('\n').find((l) => l.includes(`.annotate("${n}" + `)) ?? '';
    const m = /xytext=\((-?[\d.]+), (-?[\d.]+)\), textcoords="offset points", ha="(left|right)", va="center"/.exec(line);
    assert.ok(m, `the annotation of ${n.slice(0, 8)}`);
    const b = mpl.boxes.get(n)!;
    const right = m[3] === 'right';
    near(Number(m[1]) / 0.72, right ? b.x + b.w - b.px - 0.476 * 10.5 : b.x - b.px + 0.476 * 10.5, `${n.slice(0, 8)} matplotlib x`);
    near(-Number(m[2]) / 0.72, b.y - b.py + 10, `${n.slice(0, 8)} matplotlib y`);
    assert.equal(right, n === 'Edge', `${n.slice(0, 8)}: only the flipped label ends at its right edge`);
  }
  // What the old writers wrote for every unmoved label, whatever its place: 10 right and 26 up.
  const edge = tikz.boxes.get('Edge')!;
  assert.ok(edge.x + edge.w < edge.px && edge.px + 10 + edge.w > tikz.lane.x + tikz.lane.width - 4, 'the fixture: no room right of Edge');
  for (const at of [tikz, mpl]) assert.ok(at.boxes.get('Top')!.y - at.boxes.get('Top')!.py > -26 + 1, 'the fixture: Top is held under the lane\'s top');
  assert.ok(Math.abs(tikz.boxes.get('Wide'.repeat(40))!.x - (tikz.lane.x + 4)) < 1e-9, 'the fixture: Wide is held at the lane\'s left edge');
});
