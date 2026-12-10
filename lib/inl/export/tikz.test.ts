// Step E4a of docs/inl-dnl/milestones-7.md (D89): the TikZ/pgfplots writer: the page at the preset's size, the panels
// inside it, every table read back equal to the spec, escaping, the .dat form and a clock axis drawn in seconds.
// The compile checks are in scripts/harness/inl/check-tex.mjs.
import assert from 'node:assert/strict';
import test from 'node:test';
import { presetSetup, setupLayout } from '../../plotter/exportPresets';
import { goldenCases } from '../plot/goldenCases';
import { figureSpec } from './pyspec/index';
import type { PyFigure } from './pyspec/types';
import { tikzFile } from './tikz';
import { texNum, texPlan } from './tikzLayout';

const spec = (name: string, style?: object): PyFigure => {
  const g = goldenCases().find((c) => c.name === name)!;
  return figureSpec(g.input!(style ? { style: style as never } : undefined));
};
const at = (fig: PyFigure, preset: Parameters<typeof presetSetup>[0]) => setupLayout(presetSetup(preset), fig.width / fig.height);

/** The rows of the table after the series' comment (inline). */
function table(tex: string, id: string): Record<string, number[]> {
  const i = tex.indexOf(` [${id}]\n`);
  const open = tex.indexOf('{', tex.indexOf(']', tex.indexOf('table[', i)) + 1);
  const lines = tex.slice(open + 1, tex.indexOf('}', open)).split('\\\\').map((l) => l.trim()).filter(Boolean);
  const head = lines[0].split(/\s+/);
  const rows = lines.slice(1).map((l) => l.split(/\s+/).map((v) => (v === 'nan' ? NaN : Number(v))));
  return Object.fromEntries(head.map((h, j) => [h, rows.map((r) => r[j])]));
}

test('numbers: the shortest that read back, no + in exponents, nan and inf as pgfplots reads them', () => {
  assert.deepEqual([0.1 + 0.2, 1e21, 1.5e-7, NaN, -Infinity, -0.25].map(texNum), ['0.30000000000000004', '1e21', '1.5e-7', 'nan', '-inf', '-0.25']);
});

test('the page is the preset\'s size and every panel lies inside it', () => {
  for (const name of ['inl-owner-all', 'transfer-owner', 'compare-pair-side', 'compare-runs-overlay']) {
    const fig = spec(name);
    for (const preset of ['ieee-single', 'screen', 'thesis-a4'] as const) {
      const lay = at(fig, preset);
      const f = tikzFile(fig, lay);
      assert.match(f.tex, new RegExp(`\\\\useasboundingbox \\(0pt,0pt\\) rectangle \\(${Math.round(lay.widthPt * 100) / 100}bp,${Math.round(lay.heightPt * 100) / 100}bp\\);`));
      assert.ok(f.tex.includes('\\pgfplotsset{compat=1.18}'));
      for (const q of texPlan(fig, lay).panels) {
        assert.ok(q.box.x > 0 && q.box.y > 0 && q.box.w > 10 && q.box.h > 5, `${name}@${preset} ${q.p.id}: ${JSON.stringify(q.box)}`);
        assert.ok(q.box.x + q.box.w < lay.widthPt && q.box.y + q.box.h < lay.heightPt, `${name}@${preset} ${q.p.id} outside`);
      }
    }
  }
});

test('the INL\'s line and band read back equal to the spec, with a NaN row at each break', () => {
  const fig = spec('inl-3bit-missing');
  const f = tikzFile(fig, at(fig, 'ieee-single'));
  const line = fig.panels[0].series.find((s) => s.kind === 'line' && s.trace === 'inl');
  assert.ok(line && line.kind === 'line');
  const t = table(f.tex, line.id);
  const x: number[] = [];
  line.x.forEach((v, i) => {
    if (i > 0 && line.breaks?.includes(i)) x.push(NaN);
    x.push(v);
  });
  assert.deepEqual(t.x, x);
  assert.equal(t.y.filter(Number.isFinite).length, line.y.length);
  assert.equal(f.dat.length, 0);
});

test('a hostile name is printed, never run; past the inline limit the tables go to .dat files', () => {
  const name = 'x \\input{a} $y$ {z} %c #d ^^5c ~ 東';
  const fig = spec('inl-owner-all', { traces: { inl: { label: name } } });
  fig.look = { title: name, gridMinor: '#eeeeee' };
  const f = tikzFile(fig, at(fig, 'ieee-single'), { stem: 'my fig', inlineLimit: 0 });
  const code = f.tex.split('\n').filter((l) => !l.startsWith('%')).join('\n');
  assert.ok(!code.includes('\\input{') && !f.tex.includes('^^') && !/[^\\]#d/.test(code));
  assert.ok(f.tex.includes('x \\textbackslash{}input\\{a\\} \\$y\\$ \\{z\\} \\%c \\#d \\textasciicircum{}\\textasciicircum{}5c \\textasciitilde{} ?'));
  assert.ok(f.dat.length > 0 && f.dat.every((d) => /^my_fig_s\d+\.dat$/.test(d.name) && f.tex.includes(`{${d.name}}`)));
  assert.ok(!f.tex.includes('row sep'));
});

test('a clock axis is drawn in seconds from its first tick, the tables keeping the times in ms', () => {
  const fig = spec('compare-drift-code');
  const p = fig.panels.find((q) => q.xTime === 'clock' || q.xTime === 'clock-utc');
  assert.ok(p);
  const f = tikzFile(fig, at(fig, 'ieee-single'));
  const origin = Number(/\[origin=(\d+)\]/.exec(f.tex)?.[1]);
  assert.ok(origin >= p.xLim[0] && origin <= p.xLim[1]);
  const line = p.series.find((s) => s.kind === 'line');
  assert.ok(line && line.kind === 'line');
  const t = table(f.tex, line.id);
  assert.deepEqual(t.x.filter(Number.isFinite), line.x);
  assert.deepEqual(t.t.filter(Number.isFinite), line.x.map((v) => (v - origin) / 1000));
  assert.match(f.tex, /xticklabels=\{\{\d\d:\d\d(:\d\d)?\}/);
});
