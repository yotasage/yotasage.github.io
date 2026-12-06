// Security checks of docs/plotter/security.md §7 that run in Node: export escaping through lib/plotter/escape.ts
// (X1 Python, X2 TikZ with a pdflatex -no-shell-escape compile when pdflatex is on PATH, X3 SVG, X4 PDF, X5 CSV/TSV),
// workspace validation (I1, L2: F30, F45), archive limits (I2, F34) in a guarded child process whose memory is
// measured, and the I4/I5 grep. The limits of every reader at and past each cap (I3) are in check-limits.mjs.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { join } from 'node:path';
import * as importedCode from '../../../lib/plotter/exportCode.ts';
import * as importedExporters from '../../../lib/plotter/exporters.ts';
import * as importedPdf from '../../../lib/plotter/exportPdf.ts';
import * as importedPresets from '../../../lib/plotter/presets.ts';
import * as importedSvg from '../../../lib/plotter/exportSvg.ts';
import * as importedWorkspace from '../../../lib/plotter/workspace.ts';
import { HOSTILE_COLOUR, hostileWorkspaces, traversalNpz } from './fixtures/hostile.mjs';
import { expect, guard, HERE, manifest, note, OUT, ROOT, section, skip } from './lib.mjs';

const code = importedCode.default ?? importedCode;
const exporters = importedExporters.default ?? importedExporters;
const pdfMod = importedPdf.default ?? importedPdf;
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
      // Only references inside the file: fragments, and the PNG data URIs of embedded images (the eye's raster, E2a).
      if (/^(xlink:)?href$/i.test(an) && !/^(#|data:image\/png;base64,[A-Za-z0-9+/=]*$)/.test(av.slice(1, -1))) problems.push(`external ${an}`);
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
  const hostileFigure = () => {
    const fig = figure();
    fig.title = 'title "q" \\ \n line';
    fig.markers = [{ id: 'm1', x: 1e-5, y: 0.5, label: 'M") ; __import__("os")', color: HOSTILE_COLOUR, subplot: 0 }];
    fig.annotations = [
      { id: 'a1', kind: 'textbox', x: 2e-5, y: 0, text: 'box "x"\nline2 \\', color: '#123456', bgColor: 'white" onload="x', textAlign: 'evil", x="', fontWeight: 'bold', fontSize: 9, subplot: 0 },
      { id: 'a2', kind: 'arrow', x: 3e-5, y: 0, x2: 4e-5, y2: 0.5, text: 'arrow\'s', color: HOSTILE_COLOUR, subplot: 0 },
    ];
    fig.refLines = [{ id: 'r1', orientation: 'h', value: 0.2, label: 'ref "\\"', color: HOSTILE_COLOUR, subplot: 0 }];
    fig.spans = [{ id: 's1', orientation: 'v', min: 1e-5, max: 2e-5, label: 'span\n"x"', color: HOSTILE_COLOUR, subplot: 0 }];
    return fig;
  };
  const BAD_CALLS = ['__import__', 'exec', 'eval', 'open', 'compile', 'system'];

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
    expect('X1 hostile labels: the script parses and its strings equal the labels',
      a.ok ? LABELS.filter((l) => !a.strings.includes(l)).map((l) => `label ${JSON.stringify(l)} not a string constant`) : [`does not parse: ${a.error}`]);
    const b = parse(code.generateMatplotlibCode(makeTraces(['v'], HOSTILE_COLOUR), figure()), 'x1-colour.py');
    const bad = b.ok ? [...b.calls, ...b.attrs].filter((c) => BAD_CALLS.includes(c)) : [];
    expect('X1 hostile colour: the script parses and calls nothing it should not',
      b.ok ? bad.map((c) => `the colour injects a call to ${c}()`) : [`does not parse: ${b.error}`]);
    const fig = hostileFigure();
    const c = parse(code.generateMatplotlibCode(makeTraces(LABELS, HOSTILE_COLOUR), fig, { enabled: true, a: 0, b: 1e-4 }), 'x1-figure.py');
    const want = [...LABELS, fig.title, 'box "x"\nline2 \\', 'arrow\'s', 'ref "\\"', 'span\n"x"', 'M") ; __import__("os")'];
    const badC = c.ok ? [...c.calls, ...c.attrs].filter((n) => BAD_CALLS.includes(n)) : [];
    expect('X1 hostile markers, text boxes, arrows, reference lines and spans: parses, keeps the texts, calls nothing it should not',
      c.ok ? [...want.filter((l) => !c.strings.includes(l)).map((l) => `text ${JSON.stringify(l)} not a string constant`), ...badC.map((n) => `injected call ${n}()`)] : [`does not parse: ${c.error}`],
      `${c.strings?.length ?? 0} string constants`);
  });

  await guard('X2', () => {
    const FORBIDDEN = /\\(input|include|write|openout|catcode|csname|immediate|def|read|openin|special|directlua|usepackage)(?![A-Za-z])/g;
    const plain = code.exportPlotTikz(makeTraces(['plain']), figure());
    const baseHits = (plain.match(FORBIDDEN) ?? []).length;
    const labels = ['\\input{/etc/passwd}', '\\immediate\\write18{calc}', 'a^b~c', '\\catcode`\\@=11', '5 µs ± 1 Ω, 50 % & #1 $x$ <a|b>', 'line\n\nbreak'];
    const fig = hostileFigure();
    fig.title = labels[0];
    fig.xLabel = 'V_{out} 10^{-3} \\csname x\\endcsname';
    fig.showLegend = true;
    const tex = code.exportPlotTikz(makeTraces(labels, HOSTILE_COLOUR), fig);
    const hits = (tex.match(FORBIDDEN) ?? []).length - baseHits;
    const loose = ['^', '~'].filter((ch) => tex.includes(`a${ch}`) || tex.includes(`${ch}c`));
    expect('X2 hostile labels in TikZ: no forbidden control sequence, ^ and ~ escaped',
      [hits > 0 ? `${hits} forbidden control sequence(s) from labels` : '', loose.length ? `${loose.join(' ')} left raw` : '',
        /\{HTML\}\{[0-9a-f]{6}\}/.test(tex) && !/\{HTML\}\{(?![0-9a-f]{6}\})/.test(tex) ? '' : 'a colour is not six hex digits']);
    const ver = spawnSync('pdflatex', ['--version'], { encoding: 'utf8', timeout: 20_000, windowsHide: true });
    if (ver.status !== 0) { skip('X2 pdflatex -no-shell-escape compiles the hostile TikZ', 'pdflatex not found'); return; }
    const dir = join(TMP, 'x2-tex');
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'x2.tex'), tex);
    const r = spawnSync('pdflatex', ['-no-shell-escape', '-interaction=nonstopmode', '-halt-on-error', 'x2.tex'],
      { cwd: dir, encoding: 'utf8', timeout: 240_000, windowsHide: true });
    const log = existsSync(join(dir, 'x2.log')) ? readFileSync(join(dir, 'x2.log'), 'latin1') : '';
    const err = /^! .*$/m.exec(log)?.[0];
    expect('X2 pdflatex -no-shell-escape compiles the hostile TikZ without errors and reads no other file',
      [r.error ? `pdflatex: ${r.error.message}` : '', r.status === 0 ? '' : `exit ${r.status}${err ? `: ${err}` : ''}`,
        existsSync(join(dir, 'x2.pdf')) ? '' : 'no PDF', /passwd/.test(log) ? 'the log mentions passwd' : ''],
      `${(ver.stdout.split('\n')[0] || '').trim()}`);
  });

  await guard('X3', () => {
    const colourSvg = svgMod.exportPlotSvg(makeTraces(['v'], HOSTILE_COLOUR.replace('"); ', '" onload="alert(1)" x="')), figure(), { enabled: false, a: 0, b: 1 }, 960, false, false);
    expect('X3 hostile colour: SVG well-formed, no script, event attribute or external href', svgProblems(colourSvg));
    const fig = figure();
    fig.title = '</text><script>alert(1)</script>';
    fig.xLabel = '" onmouseover="alert(1)';
    const labelSvg = svgMod.exportPlotSvg(makeTraces(['</text><script>alert(2)</script>', 'a & b < c', '" onclick="x', 'nul\u0000esc\u001b']), fig, { enabled: false, a: 0, b: 1 }, 960, false, false);
    expect('X3 hostile labels and title: SVG well-formed, no script, event attribute or external href', svgProblems(labelSvg));
    const numTraces = makeTraces(['n']);
    numTraces[0].config.lineWidth = '1" onload="alert(3)';
    numTraces[0].config.opacity = '1" onclick="x';
    const hf = hostileFigure();
    hf.annotations[0].fontSize = '9" onload="alert(4)';
    hf.annotations[0].color = 'url(https://example.invalid/x)';
    const numSvg = svgMod.exportPlotSvg(numTraces, hf, { enabled: true, a: 0, b: 1e-4 }, 960, false, false);
    expect('X3 hostile numbers and colours of markers, text boxes, arrows, reference lines and spans: SVG well-formed, no script, event attribute or external href',
      [...svgProblems(numSvg), /example\.invalid/.test(numSvg) ? 'external url() kept' : '']);
  });

  await guard('X4', async () => {
    const pdfLib = await import('@cantoo/pdf-lib');
    const fig = hostileFigure();
    fig.title = '/JavaScript (app.alert(1)) /Launch /URI (http://example.invalid) >> endobj';
    const bytes = await pdfMod.exportPlotPdf(makeTraces(['/S /JavaScript /JS (x)', ') Tj /URI (y) (', '\\) /Launch'], HOSTILE_COLOUR), fig, { enabled: false, a: 0, b: 1 }, { pdfLib });
    const raw = Buffer.from(bytes).toString('latin1');
    // Every stream (content and object streams) inflated, so a name inside a compressed object stream is seen too.
    const parts = [raw];
    for (const m of raw.matchAll(/stream\r?\n/g)) {
      const start = m.index + m[0].length;
      const end = raw.indexOf('endstream', start);
      if (end < 0) continue;
      try { parts.push(inflateSync(Buffer.from(raw.slice(start, end), 'latin1')).toString('latin1')); } catch { /* not Flate */ }
    }
    const all = parts.join('\n');
    const names = [...new Set(all.match(/\/(JavaScript|JS|Launch|URI|OpenAction|AA|SubmitForm|ImportData|GoToR|EmbeddedFile)(?![A-Za-z])/g) ?? [])];
    expect('X4 hostile labels in PDF: no /JavaScript, /Launch, /URI or other action we did not write; text written as pdf-lib strings',
      [raw.startsWith('%PDF-') ? '' : 'not a PDF', names.length ? `found ${names.join(' ')}` : '', /example\.invalid/.test(all) ? 'the title reached the file as plain text' : ''],
      `${bytes.length} bytes, ${parts.length - 1} streams inflated`);
  });

  await guard('X5', () => {
    const csv = exporters.exportTracesDelimited(makeTraces(['=HYPERLINK("http://example.invalid")', '+1+1', '@SUM(A1)', '-2', '-cmd|x', 'plain']), ',', false);
    const header = csv.split('\n')[0];
    const want = 'X,"\'=HYPERLINK(""http://example.invalid"")",\'+1+1,\'@SUM(A1),-2,\'-cmd|x,plain';
    expect('X5 CSV: header cells starting = + - @ that are not numbers get a leading \' (and quoting where needed)', [header === want ? '' : `header ${header}`], header);
    const tsv = exporters.exportTracesDelimited(makeTraces(['\t=1+1', '=A1']), '\t', false);
    const th = tsv.split('\n')[0];
    expect('X5 TSV: the same for tab-separated files', [th === 'X\t"\'\t=1+1"\t\'=A1' ? '' : `header ${JSON.stringify(th)}`], JSON.stringify(th));
  });

  section('workspace validation');
  for (const c of hostileWorkspaces()) {
    await guard(c.name, () => {
      let problem;
      let detail = 'loaded, cleaned';
      try {
        const loaded = workspace.deserializeSession(c.json);
        problem = c.clean(workspace.deserializeWorkspace(c.json));
        detail = `loaded, ${loaded.repairs.count} values repaired`;
      } catch (e) {
        // A refusal must be the plain WorkspaceError, never a TypeError from reading a broken file.
        problem = e?.name === 'WorkspaceError' ? '' : `threw ${e?.name}: ${e?.message}`;
        detail = `refused (${e?.code}): ${e?.message}`;
      }
      if (c.name === 'newer-schema') expect(`I1 ${c.name}: refused with the newer-version message`, [/newer version/.test(detail) ? '' : detail], detail);
      else expect(`I1 ${c.name}: refused or cleaned on load (F30)`, [problem], detail);
    });
  }
  await guard('F45', () => {
    // S1a's files carry a minimal figure (title, mode, a legend field): every field the page reads is filled in.
    const ws = workspace.deserializeWorkspace(hostileWorkspaces().find((c) => c.name === 'hostile-colour').json);
    const f = ws.figure;
    const missing = ['refLines', 'spans', 'markers', 'annotations'].filter((k) => !Array.isArray(f[k]))
      .concat(['eye', 'histogram', 'regression'].filter((k) => !f[k] || typeof f[k] !== 'object'))
      .concat(['xScale', 'theme', 'subplotMode', 'legendPos'].filter((k) => typeof f[k] !== 'string'));
    expect('I1 a minimal figure is filled from the defaults (F45)', missing.map((k) => `${k} missing`));
  });
  await guard('L2 prototype', () => {
    const before = Object.prototype.polluted;
    workspace.deserializeSession(hostileWorkspaces().find((c) => c.name === 'proto-keys').json);
    expect('L2 loading own __proto__ keys leaves Object.prototype untouched', [Object.prototype.polluted !== before ? 'Object.prototype was changed' : '']);
  });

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
    expect('I2 gen-npz-bomb (claims 50 GB) refused before allocation (F34)',
      [r.outcome === 'refused' ? '' : `${r.outcome}: ${r.message}${r.attempted ? ` (tried ${(r.attempted / 2 ** 30).toFixed(1)} GiB)` : ''}`], r.message);
    const mb = r.grewBytes === undefined ? NaN : r.grewBytes / 2 ** 20;
    expect('I2 the peak memory of the reading process grows by under 100 MB while refusing the bomb', [mb < 100 ? '' : `grew ${mb.toFixed(1)} MB`], `grew ${mb.toFixed(1)} MB (peak resident memory)`);
  });
  await guard('npz traversal', () => {
    const f = join(TMP, 'traversal.npz');
    writeFileSync(f, traversalNpz());
    const r = child(f);
    expect('I2 path-traversal .npz entry (../../evil/x.npy) refused (F34)', [r.outcome === 'refused' ? '' : `${r.outcome}: ${r.message}`], r.message);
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
    const dirs = ['lib/plotter', 'lib/waveforms', 'components/Plotter', 'components/Fft'];
    for (const d of dirs) if (existsSync(join(ROOT, d))) walk(join(ROOT, d));
    expect('I4/I5: no eval, new Function, innerHTML or dangerouslySetInnerHTML in plotter code', hits, dirs.join(', '));
  });
}
