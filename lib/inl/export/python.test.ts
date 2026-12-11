// Step P6a of docs/inl-dnl/milestones-4.md (D55): the matplotlib writer: sizes at a preset, escaping, the CSV form.
import assert from 'node:assert/strict';
import test from 'node:test';
import { presetSetup } from '../../plotter/exportPresets';
import { goldenCases } from '../plot/goldenCases';
import { figureSpec } from './pyspec/index';
import { resultsSpec } from './pyspec/results';
import type { PyFigure, PyLine } from './pyspec/types';
import { EMBED_LIMIT, pyName, pythonScript } from './python';

const inlSpec = (style?: object): PyFigure => {
  const g = goldenCases().find((c) => c.name === 'inl-owner-all')!;
  const k = g.input!(style ? { style: style as never } : undefined);
  if (k.family !== 'results') throw new Error('results');
  return resultsSpec(k.input);
};

test('sizes: IEEE one column 3.5 × 2.5 in at 600 DPI with 8 pt text and 1 pt lines; the Default 10 in wide at the chart\'s aspect', () => {
  const f = pythonScript(inlSpec(), presetSetup('ieee-single'));
  assert.deepEqual([f.widthIn, f.heightIn, f.dpi, f.pngW, f.pngH, f.ptPerUnit], [3.5, 2.5, 600, 2100, 1500, 0.8]);
  assert.equal(f.linePt, 1 / 1.5);
  assert.match(f.script, /W_IN, H_IN = 3\.5, 2\.5\n/);
  assert.match(f.script, /"font\.size": 8,/);
  assert.match(f.script, /"lines\.linewidth": 1,/);
  assert.match(f.script, /"font\.serif": \["STIXGeneral", "DejaVu Serif"\]/);
  assert.match(f.script, /fig\.savefig\(os\.path\.join\(HERE, "inl_figure\.png"\), dpi=DPI\)/);
  const d = pythonScript(inlSpec(), presetSetup('screen'));
  assert.equal(d.widthIn, 10);
  assert.ok(Math.abs(d.heightIn - 10 / (640 / 320)) < 1e-12);
  // P6b-1: the Default's tick text a fortieth of its width (18 pt on 10 in).
  assert.equal(d.ptPerUnit, 1.8);
  assert.match(d.script, /"font.size": 18,/);
  const t = pythonScript(inlSpec(), presetSetup('thesis-a4'));
  assert.match(t.script, /"font\.serif": \["cmr10", "DejaVu Serif"\],\n {4}"mathtext\.fontset": "cm"/);
});

test('a hostile name stays text: quotes, a dollar, a backslash and a newline are escaped in one literal', () => {
  const name = 'He said "hi" & it\'s $x$ \\n\nline two';
  const f = pythonScript(inlSpec({ traces: { inl: { label: name } } }), presetSetup('ieee-single'), { stem: '../evil "x"', title: 'a\nb' });
  const lit = String.raw`label="He said \"hi\" & it\'s \\$x\\$ \\n\nline two"`;
  assert.ok(f.script.includes(lit), 'the label literal');
  assert.equal(f.stem, 'evil_x_');
  assert.ok(f.script.startsWith('# a b, as matplotlib code.\n'));
  // No line of the script starts outside the known statements because of the name.
  assert.ok(!f.script.split('\n').some((l) => l.startsWith('line two')));
});

test('a colour that is no colour falls back; array names are Python identifiers', () => {
  const f = pythonScript(inlSpec({ traces: { inl: { colour: 'red"); import os; ("' } } }), presetSetup('ieee-single'));
  assert.ok(!f.script.includes('import os; ('));
  assert.equal(pyName('stepCode'), 'step_code');
  assert.equal(pyName('poly:2'), 'poly_2');
  assert.equal(pyName('lambda'), 'lambda_data');
  assert.equal(pyName('fig'), 'fig_data');
  assert.equal(pyName('2x'), 'v_2x');
  assert.equal(pyName('ax_main'), 'ax_main_data');
});

test('the CSV form: the columns read back equal the spec\'s arrays; past EMBED_LIMIT it is chosen by itself', () => {
  const spec = inlSpec();
  const f = pythonScript(spec, presetSetup('ieee-single'), { embedLimit: 0, stem: 'x' });
  assert.equal(f.csvName, 'x_data.csv');
  assert.match(f.script, /D = read_data\(os\.path\.join\(HERE, "x_data\.csv"\)\)/);
  assert.ok(!/^\w+ = np\.array\(/m.test(f.script));
  const rows = f.csv!.trimEnd().split('\r\n').map((r) => r.split(','));
  const cols = new Map(rows[0].map((n, j) => [n, rows.slice(1).map((r) => r[j]).filter((c) => c !== '' && c !== undefined).map((c) => (c === 'nan' ? NaN : Number(c)))]));
  const inl = spec.panels[0].series.find((s) => s.trace === 'inl') as PyLine;
  assert.deepEqual(cols.get('codes'), [...inl.x]);
  assert.deepEqual(cols.get('inl'), [...inl.y]);
  // A figure whose data pass the limit goes to the CSV without being asked.
  const n = 70_000;
  const big: PyFigure = { ...spec, panels: [{ ...spec.panels[0], series: [{ ...inl, id: 's0', x: Array.from({ length: n }, (_, i) => i), y: Array.from({ length: n }, (_, i) => Math.sin(i) / 3), breaks: [], src: undefined }] }], notes: [] };
  const b = pythonScript(big, presetSetup('ieee-single'));
  assert.ok(b.csv && b.script.length < EMBED_LIMIT);
  const e = pythonScript({ ...big, panels: [{ ...big.panels[0], series: [{ ...(big.panels[0].series[0] as PyLine), x: [0, 1], y: [0, 1] }] }] }, presetSetup('ieee-single'));
  assert.equal(e.csv, null);
});

test('P6b-1: helpers only where used, the grid of the pair side by side, the legend placed clear of the data', () => {
  const spec = (name: string) => figureSpec(goldenCases().find((c) => c.name === name)!.input!());
  const inl = pythonScript(inlSpec(), presetSetup('ieee-single')).script;
  assert.ok(!inl.includes('def mesh(') && !inl.includes('class Clock'));
  const has = (script: string, ...parts: string[]) => parts.forEach((p) => assert.ok(script.includes(p), p));
  has(inl, '\nDATA = {"s', '\nLEGEND = place_legend(ax_main, handles, labels, "best")\n', '\nPANELS = [ax_main]\n', '\nfit_labels()\n');
  const runs = pythonScript(spec('compare-runs-overlay'), presetSetup('ieee-single')).script;
  has(runs, '\ndef mesh(', '\nmesh(\n    ax_map,\n', 'ax_map.set_yticks(');
  const side = pythonScript(spec('compare-pair-side'), presetSetup('ieee-single')).script;
  has(side, '\ngs = fig.add_gridspec(2, 3, height_ratios=[', '\nax_cm = fig.add_subplot(gs[1, 0:3])\n');
  const drift = pythonScript(spec('compare-drift-code'), presetSetup('ieee-single')).script;
  has(drift, '\nclass Clock(ticker.Locator):', 'ax_main.xaxis.set_major_formatter(clock(False))', 'ax_main.set_title("Code 31", loc="left"');
  const sweep = pythonScript(spec('overview-logs'), presetSetup('ieee-single')).script;
  has(sweep, '.fill_between(', 'set_major_formatter(seconds())', '\nfig, (ax_log_a, ax_log_b, ax_log_c) = plt.subplots(3, 1, sharex=True');
});

test('P7: a marker\'s label in its automatic place has a dashed leader; a dragged one sits at its offset with a solid leader', () => {
  const spec = inlSpec();
  const base = { panel: spec.panels[0].id, kind: 'marker' as const, x: 20, y: 0.1, colour: '#a21caf', size: 11 };
  const f = pythonScript({ ...spec, notes: [{ ...base, text: 'leader in place' }, { ...base, text: 'leader dragged', dx: 30, dy: -40 }] }, presetSetup('ieee-single'), {});
  // Each call from its text to its gid (the writer breaks long calls over lines).
  const callOf = (text: string) => {
    const i = f.script.indexOf(`"${text}"`);
    return f.script.slice(i, f.script.indexOf('gid=', i)).replace(/\s+/g, ' ');
  };
  const auto = callOf('leader in place');
  const moved = callOf('leader dragged');
  assert.match(auto, /arrowstyle="-".*linestyle=\(0, \(/);
  assert.match(moved, /arrowstyle="-".*linestyle="-"/);
  assert.ok(!/linestyle=\(0/.test(moved));
});
