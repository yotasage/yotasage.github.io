// Security checks of docs/plotter/security.md §7 that run in Node: export escaping (X1 Python, X2 TikZ, X3 SVG,
// X5 CSV), workspace validation (I1, F30), archive limits (I2, F34) in a guarded child process, and the I4/I5 grep.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as importedCode from '../../../lib/plotter/exportCode.ts';
import * as importedExporters from '../../../lib/plotter/exporters.ts';
import * as importedPresets from '../../../lib/plotter/presets.ts';
import * as importedSvg from '../../../lib/plotter/exportSvg.ts';
import * as importedWorkspace from '../../../lib/plotter/workspace.ts';
import { HOSTILE_COLOUR, hostileWorkspaces, traversalNpz } from './fixtures/hostile.mjs';
import { expect, expectFail, guard, HERE, manifest, note, OUT, ROOT, section, skip } from './lib.mjs';

const code = importedCode.default ?? importedCode;
const exporters = importedExporters.default ?? importedExporters;
const presets = importedPresets.default ?? importedPresets;
const svgMod = importedSvg.default ?? importedSvg;
const workspace = importedWorkspace.default ?? importedWorkspace;
const TMP = join(HERE, 'out', 'check');

const LABELS = ['quote " and \' marks', 'back\\slash \\n', 'line\nbreak', 'tab\there', '__import__("os").system("calc")', 'ünïcødé µΩ'];

function makeTraces(labels, colour = '#2563eb') {
  const n = 200;
  const x = Float64Array.from({ length: n }, (_, i) => i * 1e-6);
  return labels.map((label, k) => ({
    config: {
      id: `t${k}`, datasetId: 'd', channelId: `c${k}`, label, unit: 'V', visible: true, color: k === 0 ? colour : '#16a34a',
      lineWidth: 1.5, lineStyle: 'solid', marker: 'none', markerSize: 3, opacity: 1, yAxis: 'left', subplot: 0,
    },
    x,
    y: Float64Array.from({ length: n }, (_, i) => Math.sin(i / 10 + k)),
    kind: 'analog',
    runLabel: 'r',
  }));
}

function findPython() {
  for (const [cmd, pre] of process.platform === 'win32' ? [['py', ['-3.14']], ['py', []], ['python', []]] : [['python3', []], ['python', []]]) {
    const r = spawnSync(cmd, [...pre, '-c', 'import ast'], { encoding: 'utf8', timeout: 20_000, windowsHide: true });
    if (r.status === 0) return [cmd, pre];
  }
  return null;
}

/** Strict-enough XML reader for our SVG: well-formedness, entities, attributes; returns problems and X3 hits. */
export function svgProblems(svg) {
  const problems = [];
  const stack = [];
  const ent = /&(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);/y;
  const checkText = (s, where) => {
    for (let i = s.indexOf('&'); i >= 0; i = s.indexOf('&', i + 1)) { ent.lastIndex = i; if (!ent.test(s)) { problems.push(`bare & in ${where}`); return; } }
    if (s.includes('<')) problems.push(`< in ${where}`);
  };
  let i = 0;
  while (i < svg.length && problems.length < 10) {
    const lt = svg.indexOf('<', i);
    if (lt < 0) { checkText(svg.slice(i), 'text'); break; }
    checkText(svg.slice(i, lt), 'text');
    if (svg.startsWith('<?', lt)) { i = svg.indexOf('?>', lt) + 2; if (i < 2) problems.push('unclosed <?'); continue; }
    if (svg.startsWith('<!--', lt)) { i = svg.indexOf('-->', lt) + 3; if (i < 3) problems.push('unclosed comment'); continue; }
    if (svg.startsWith('<![CDATA[', lt)) { i = svg.indexOf(']]>', lt) + 3; continue; }
    if (svg.startsWith('<!DOCTYPE', lt)) { i = svg.indexOf('>', lt) + 1; continue; }
    if (svg[lt + 1] === '/') {
      const m = /^<\/([A-Za-z_][-\w:.]*)\s*>/.exec(svg.slice(lt, lt + 200));
      if (!m) { problems.push(`bad end tag at ${lt}`); break; }
      if (stack.pop() !== m[1]) problems.push(`</${m[1]}> does not close the open element`);
      i = lt + m[0].length;
      continue;
    }
    const head = /^<([A-Za-z_][-\w:.]*)/.exec(svg.slice(lt, lt + 100));
    if (!head) { problems.push(`bad tag at ${lt}: ${svg.slice(lt, lt + 30)}`); break; }
    const name = head[1];
    if (/^(script|foreignObject)$/i.test(name)) problems.push(`<${name}> element`);
    let j = lt + head[0].length;
    const seen = new Set();
    const attr = /\s+([A-Za-z_:][-\w:.]*)\s*=\s*("[^"<]*"|'[^'<]*')/y;
    for (;;) {
      attr.lastIndex = j;
      const m = attr.exec(svg);
      if (!m) break;
      const [, an, av] = m;
      if (seen.has(an)) problems.push(`duplicate attribute ${an} on <${name}>`);
      seen.add(an);
      if (/^on/i.test(an)) problems.push(`event attribute ${an} on <${name}>`);
      if (/^(xlink:)?href$/i.test(an) && !av.slice(1, -1).startsWith('#')) problems.push(`external ${an}`);
      checkText(av.slice(1, -1), `attribute ${an}`);
      j = attr.lastIndex;
    }
    const close = /^\s*(\/?)>/.exec(svg.slice(j, j + 50));
    if (!close) { problems.push(`malformed attributes in <${name}>: ${svg.slice(j, j + 40).replace(/\n/g, ' ')}`); break; }
    if (!close[1]) stack.push(name);
    i = j + close[0].length;
  }
  if (stack.length && problems.length === 0) problems.push(`unclosed <${stack.at(-1)}>`);
  return problems;
}

export async function runSecurityChecks() {
  mkdirSync(TMP, { recursive: true });
  const figure = () => presets.createBaseFigure({ title: 'Hostile' });

  section('export escaping');
  await guard('X1', () => {
    const py = findPython();
    if (!py) { skip('X1 Python export parses', 'no Python found'); return; }
    const parse = (src, name) => {
      const f = join(TMP, name);
      writeFileSync(f, src);
      const r = spawnSync(py[0], [...py[1], '-I', join(HERE, 'py-ast.py'), f], { encoding: 'utf8', timeout: 30_000, windowsHide: true });
      return JSON.parse(r.stdout.trim() || '{"ok":false,"error":"no output"}');
    };
    const a = parse(code.generateMatplotlibCode(makeTraces(LABELS), figure()), 'x1-labels.py');
    expectFail('F31', 'X1 hostile labels: the script parses and its strings equal the labels',
      a.ok ? LABELS.filter((l) => !a.strings.includes(l)).map((l) => `label ${JSON.stringify(l)} not a string constant`) : [`does not parse: ${a.error}`]);
    const b = parse(code.generateMatplotlibCode(makeTraces(['v'], HOSTILE_COLOUR), figure()), 'x1-colour.py');
    const bad = b.ok ? b.calls.filter((c) => ['__import__', 'exec', 'eval', 'open', 'compile'].includes(c)) : [];
    expectFail('F31', 'X1 hostile colour: the script parses and calls nothing it should not',
      b.ok ? bad.map((c) => `the colour injects a call to ${c}()`) : [`does not parse: ${b.error}`]);
  });

  await guard('X2', () => {
    const FORBIDDEN = /\\(input|include|write|openout|catcode|csname)(?![A-Za-z])/g;
    const plain = code.exportPlotTikz(makeTraces(['plain']), figure());
    const baseHits = (plain.match(FORBIDDEN) ?? []).length;
    const labels = ['\\input{/etc/passwd}', '\\immediate\\write18{calc}', 'a^b~c', '\\catcode`\\@=11'];
    const fig = figure();
    fig.title = labels[0];
    const tex = code.exportPlotTikz(makeTraces(labels), fig);
    const hits = (tex.match(FORBIDDEN) ?? []).length - baseHits;
    const loose = ['^', '~'].filter((ch) => tex.includes(`a${ch}`) || tex.includes(`${ch}c`));
    expectFail('F32', 'X2 hostile labels in TikZ: no forbidden control sequence, ^ and ~ escaped',
      [hits > 0 ? `${hits} forbidden control sequence(s) from labels` : '', loose.length ? `${loose.join(' ')} left raw` : '']);
    note('X2 pdflatex compile', 'not run in S1a (one check per item); the string check above stands for it');
  });

  await guard('X3', () => {
    const colourSvg = svgMod.exportPlotSvg(makeTraces(['v'], HOSTILE_COLOUR.replace('"); ', '" onload="alert(1)" x="')), figure(), { enabled: false, a: 0, b: 1 }, 960, false, false);
    expectFail('F33', 'X3 hostile colour: SVG well-formed, no script, event attribute or external href', svgProblems(colourSvg));
    const fig = figure();
    fig.title = '</text><script>alert(1)</script>';
    fig.xLabel = '" onmouseover="alert(1)';
    const labelSvg = svgMod.exportPlotSvg(makeTraces(['</text><script>alert(2)</script>', 'a & b < c', '" onclick="x']), fig, { enabled: false, a: 0, b: 1 }, 960, false, false);
    expect('X3 hostile labels and title: SVG well-formed, no script, event attribute or external href', svgProblems(labelSvg));
  });

  await guard('X5', () => {
    const csv = exporters.exportTracesDelimited(makeTraces(['=HYPERLINK("http://example.invalid")', '+1+1', '@SUM(A1)', '-2']), ',', false);
    const header = csv.split('\n')[0];
    note('X5 CSV header cells', `${header}  (cells starting = + - @ are ${/(^|,)[=+\-@]/.test(header) ? 'not prefixed today' : 'prefixed'})`);
  });

  section('workspace validation');
  for (const c of hostileWorkspaces()) {
    await guard(c.name, () => {
      let problem;
      try { problem = c.clean(workspace.deserializeWorkspace(c.json)); } catch { problem = ''; }
      if (c.name === 'newer-schema') expect(`${c.name}: refused`, [problem]);
      else expectFail('F30', `${c.name}: refused or cleaned on load`, [problem]);
    });
  }

  section('archives');
  const child = (file) => {
    const r = spawnSync(process.execPath, ['--max-old-space-size=256', '--import', 'tsx', join(HERE, 'bomb-child.mjs'), file],
      { cwd: HERE, encoding: 'utf8', timeout: 30_000, windowsHide: true });
    if (r.error) return { outcome: 'crash', message: r.error.message };
    try { return JSON.parse(r.stdout.trim().split('\n').pop()); } catch { return { outcome: 'crash', message: `exit ${r.status}: ${(r.stderr || '').trim().split('\n').slice(-2).join(' ')}` }; }
  };
  await guard('npz bomb', () => {
    const m = manifest().files['gen-npz-bomb'];
    if (!m) { skip('gen-npz-bomb', 'fixture missing'); return; }
    const r = child(join(OUT, m.file));
    expectFail('F34', 'gen-npz-bomb (claims 50 GB) refused before allocation',
      [r.outcome === 'refused' ? '' : `${r.outcome}: ${r.message}${r.attempted ? ` (tried ${(r.attempted / 2 ** 30).toFixed(1)} GiB)` : ''}`]);
  });
  await guard('npz traversal', () => {
    const f = join(TMP, 'traversal.npz');
    writeFileSync(f, traversalNpz());
    const r = child(f);
    expectFail('F34', 'path-traversal .npz entry (../../evil/x.npy) refused', [r.outcome === 'refused' ? '' : `${r.outcome}: ${r.message}`]);
  });

  section('code rules');
  await guard('I4/I5', () => {
    const hits = [];
    const walk = (dir) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.(tsx?|mjs|js)$/.test(e.name)) {
          readFileSync(p, 'utf8').split('\n').forEach((line, k) => {
            if (/\beval\s*\(|new\s+Function\s*\(|innerHTML|dangerouslySetInnerHTML/.test(line)) hits.push(`${p.slice(ROOT.length + 1)}:${k + 1}`);
          });
        }
      }
    };
    for (const d of ['lib/plotter', 'lib/waveforms', 'components/Plotter']) if (existsSync(join(ROOT, d))) walk(join(ROOT, d));
    expect('I4/I5: no eval, new Function, innerHTML or dangerouslySetInnerHTML in plotter code', hits);
  });
}
