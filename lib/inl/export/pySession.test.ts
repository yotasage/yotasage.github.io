/**
 * K18c (BL452): the session script (pySession.ts): every chart's own script inside a function of its own, the helpers
 * once, the report's numbers as Python strings, the check line per chart and the options. check-py.mjs runs it in
 * Python and compares each chart's check line with its own script's.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { presetSetup } from '../../plotter/exportPresets';
import { goldenCases } from '../plot/goldenCases';
import { figureSpec } from './pyspec/index';
import { pythonScript } from './python';
import { sessionScript, type SessionChart, type SessionNumbers } from './pySession';

const HOSTILE = 'He said "hi" \\ \'q\' $x$\nline two """';
const chart = (name: string, kind = name): SessionChart => {
  const g = goldenCases().find((c) => c.name === name)!;
  return { kind, title: `A · ${name}`, file: pythonScript(figureSpec(g.input!()), presetSetup('thesis-a4'), { stem: `A_${kind}_matplotlib`, title: name, embedLimit: Number.MAX_SAFE_INTEGER }) };
};
const numbers: SessionNumbers = {
  title: 'Report', subtitle: 'made', url: 'https://yotasage.github.io/inl-dnl/main', source: 'A',
  files: [{ name: HOSTILE, log: 'A', size: '1 MB', readings: '9', times: 't', sha256: 'ab12' }],
  setup: [HOSTILE], summary: [['Max |INL|', '−0.1 LSB at 3']], notes: [], interval: 'i', method: 'm',
  words: { files: 'Files', setup: 'Setup', summary: 'Summary', method: 'Method', noHash: 'none' },
};

test('every chart in a function of its own with its own statements, the helpers once, the order kept', () => {
  const charts = [chart('inl-owner-all', 'inl'), chart('compare-runs-diff', 'runs'), chart('compare-drift-code', 'drift'), chart('inl-owner-all', 'inl')];
  const py = sessionScript(charts, numbers, 'A_all_charts_matplotlib');
  assert.deepEqual([...py.matchAll(/^def (chart_\w+)\(\):$/gm)].map((m) => m[1]), ['chart_inl', 'chart_runs', 'chart_drift', 'chart_inl_']);
  assert.equal((py.match(/^    global fig, PANELS, DATA, GUIDES, OVER, LEGEND, W_IN, H_IN, DPI$/gm) ?? []).length, 4);
  for (const name of ['split', 'si', 'tag', 'points_of', 'place_legend', 'check', 'mesh', 'seconds', 'print_report', 'main']) assert.equal((py.match(new RegExp(`^def ${name}\\(`, 'gm')) ?? []).length, 1, name);
  assert.equal((py.match(/^class Clock/gm) ?? []).length, 1, 'the time helper once (the drift chart has a time axis)');
  // Each chart's body is its own script's body, indented.
  for (const c of charts) for (const line of c.file.parts.body.filter((l) => l.trim())) assert.ok(py.includes(`\n    ${line}\n`), line);
  assert.match(py, /CHARTS = \[\n    \("inl", "A · inl-owner-all", chart_inl\),\n    \("runs", /);
  assert.equal((py.match(/^    check\(\)$/gm) ?? []).length, 4);
  assert.match(py, /fig\.savefig\(os\.path\.join\(HERE, "A_runs_matplotlib\.pdf"\)\)/);
});

test('the report numbers are Python strings and the options are there', () => {
  const py = sessionScript([chart('inl-owner-all', 'inl')], numbers, 'A_all_charts_matplotlib');
  assert.ok(py.includes('"setup": [\n        "He said \\"hi\\" \\\\ \\\'q\\\' $x$\\nline two \\"\\"\\"",'), 'the hostile text escaped');
  assert.ok(py.includes('("Max |INL|", "−0.1 LSB at 3"),'));
  assert.ok(py.includes('"sha256": "ab12"'));
  for (const o of ['"--list" in argv', '"--only" in argv', '"--show" in argv', 'with plt.rc_context():', 'sys.stdout.reconfigure(encoding="utf-8", errors="replace")']) assert.ok(py.includes(o), o);
  assert.ok(py.startsWith('#!/usr/bin/env python3\n# INL & DNL analyser: every chart of A'));
  assert.ok(!py.includes('read_data('), 'the data are embedded');
});
