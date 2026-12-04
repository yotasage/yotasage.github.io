// Step B3a of docs/plotter/milestones.md: the escaping functions of lib/plotter/escape.ts (security.md X1–X5).
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cleanForExport,
  colourHex,
  colourHex6,
  colourRgb01,
  csvCell,
  FALLBACK_COLOUR,
  finiteOr,
  oneOf,
  parseColour,
  pdfText,
  pyNum,
  pyStr,
  safeColour,
  texRuns,
  texText,
  xmlAttr,
  xmlText,
} from './escape';
import { createBaseFigure } from './presets';
import type { ResolvedTrace } from './types';

const HOSTILE = [
  'red"); __import__("os").system("calc") #',
  "quote \" and ' marks",
  'back\\slash \\n',
  'line\nbreak\r\nCRLF',
  'tab\there',
  '\u0000nul\u0007bell\u001bescape\u007fdel\u0085nel',
  'sep\u2028\u2029bom\ufeff',
  'ünïcødé µΩ 😀',
  '',
];

/** Reads a Python double-quoted literal written by pyStr back to its value (the escapes pyStr can write). */
function readPy(lit: string): string {
  assert.ok(lit.startsWith('"') && lit.endsWith('"'), lit);
  const body = lit.slice(1, -1);
  assert.ok(!/[\n\r]/.test(body), 'raw line break inside the literal');
  let out = '';
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '"') assert.fail(`unescaped quote at ${i} in ${lit}`);
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    const e = body[++i];
    if (e === 'n') out += '\n';
    else if (e === 'r') out += '\r';
    else if (e === 't') out += '\t';
    else if (e === '\\' || e === '"' || e === "'") out += e;
    else if (e === 'x') {
      out += String.fromCharCode(parseInt(body.slice(i + 1, i + 3), 16));
      i += 2;
    } else if (e === 'u') {
      out += String.fromCharCode(parseInt(body.slice(i + 1, i + 5), 16));
      i += 4;
    } else assert.fail(`unknown escape \\${e}`);
  }
  return out;
}

test('pyStr writes a literal whose value is the input, for hostile strings', () => {
  for (const s of HOSTILE) assert.equal(readPy(pyStr(s)), s);
  assert.equal(pyStr(undefined), '""');
  assert.equal(pyStr(12), '"12"');
  // nothing but printable characters outside escapes
  assert.ok(!/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(pyStr(HOSTILE.join(''))));
});

test('pyNum writes only finite decimals or float(...)', () => {
  assert.equal(pyNum(1.5), '1.5');
  assert.equal(pyNum(-2e-9), '-2e-9');
  assert.equal(pyNum(NaN), 'float("nan")');
  assert.equal(pyNum(Infinity), 'float("inf")');
  assert.equal(pyNum(-Infinity), '-float("inf")');
  assert.equal(pyNum('0]); import os #', 3), '3');
  assert.equal(pyNum(undefined), '0');
});

test('colours: valid forms read, anything else falls back', () => {
  assert.deepEqual(parseColour('#abc'), { r: 0xaa, g: 0xbb, b: 0xcc, a: 1 });
  assert.deepEqual(parseColour('#11223380'), { r: 0x11, g: 0x22, b: 0x33, a: 0x80 / 255 });
  assert.deepEqual(parseColour('rgba(16, 185, 129, 0.14)'), { r: 16, g: 185, b: 129, a: 0.14 });
  assert.deepEqual(parseColour(' RED '), { r: 255, g: 0, b: 0, a: 1 });
  for (const bad of [HOSTILE[0], '#12345', '#ggg', 'rgb(1,2)', 'url(#x)', 'red" onload="x', 'constructor', '__proto__', 5, null, {}]) {
    assert.equal(parseColour(bad), null, String(bad));
    assert.equal(safeColour(bad, '#000000'), '#000000');
  }
  assert.equal(safeColour('#2563eb', 'x'), '#2563eb');
  assert.equal(colourHex('#abc', '#000'), '#aabbcc');
  assert.equal(colourHex('rgba(255,0,0,0.5)', '#000'), '#ff000080');
  assert.equal(colourHex(HOSTILE[0], '#10b981'), '#10b981');
  assert.equal(colourHex6('#2563EB', '#000'), '2563eb');
  assert.deepEqual(colourRgb01('#ff0000', [0.1, 0.1, 0.1]), [1, 0, 0]);
  assert.deepEqual(colourRgb01('nope', [0.1, 0.1, 0.1]), [0.1, 0.1, 0.1]);
});

test('finiteOr and oneOf', () => {
  assert.equal(finiteOr(2, 1), 2);
  assert.equal(finiteOr('2', 1), 1);
  assert.equal(finiteOr(NaN, 1), 1);
  assert.equal(oneOf('center', ['left', 'center'] as const, 'left'), 'center');
  assert.equal(oneOf('x" onload="y', ['left', 'center'] as const, 'left'), 'left');
});

test('texText leaves no special character raw and starts no control sequence of its own', () => {
  const out = texText('\\input{/etc/passwd} $x$ & # ^ _ % ~ < > | a\nb');
  assert.equal(
    out,
    '\\textbackslash{}input\\{/etc/passwd\\} \\$x\\$ \\& \\# \\textasciicircum{} \\_ \\% \\textasciitilde{} \\textless{} \\textgreater{} \\textbar{} a b'
  );
  for (const s of HOSTILE) {
    const t = texText(s);
    // every backslash starts one of our commands
    const commands = t.match(/\\[A-Za-z]+|\\./g) ?? [];
    for (const c of commands) assert.match(c, /^\\(text[a-z]+|ensuremath|mu|Omega|[{}$&#_%])$/, `${c} in ${t}`);
    assert.ok(!/[\u0000-\u001f\u007f]/.test(t));
  }
  assert.equal(texText('5 µs, 10 Ω'), '5 \\ensuremath{\\mu}s, 10 \\ensuremath{\\Omega}');
});

test('texRuns writes sub- and superscripts as text commands with escaped bodies', () => {
  assert.equal(
    texRuns([
      { text: 'V', script: 'normal' },
      { text: 'out_1', script: 'sub' },
      { text: '\\x', script: 'sup' },
    ]),
    'V\\textsubscript{out\\_1}\\textsuperscript{\\textbackslash{}x}'
  );
});

test('xmlText and xmlAttr escape markup and drop characters XML cannot hold', () => {
  assert.equal(xmlText('</text><script>&"\''), '&lt;/text&gt;&lt;script&gt;&amp;&quot;&apos;');
  assert.equal(xmlText('a\u0000b\u001bc\ud800d'), 'abcd');
  assert.equal(xmlText('😀'), '😀');
  assert.equal(xmlAttr('a\tb\nc'), 'a&#9;b&#10;c');
  assert.equal(xmlText(undefined), '');
});

test('pdfText keeps only printable ASCII', () => {
  assert.equal(pdfText('5 µs ±1°\u0000'), '5 us ?1 deg?');
});

test('csvCell prefixes formula starts that are not numbers and quotes what needs it', () => {
  assert.equal(csvCell('=HYPERLINK("http://x")', ','), '"\'=HYPERLINK(""http://x"")"');
  assert.equal(csvCell('+1+1', ','), "'+1+1");
  assert.equal(csvCell('@SUM(A1)', ','), "'@SUM(A1)");
  assert.equal(csvCell('-cmd', ','), "'-cmd");
  assert.equal(csvCell('\tx', '\t'), '"\'\tx"');
  assert.equal(csvCell('\rx', ','), '"\'\rx"');
  assert.equal(csvCell('-2', ','), '-2');
  assert.equal(csvCell('+1.5e-3', ','), '+1.5e-3');
  assert.equal(csvCell('a,b', ','), '"a,b"');
  assert.equal(csvCell('a,b', '\t'), 'a,b');
  assert.equal(csvCell('Voltage (V)', ','), 'Voltage (V)');
});

test('cleanForExport validates colours and numbers without touching the inputs', () => {
  const figure = createBaseFigure({ title: 'T' });
  figure.markers = [{ id: 'm', x: '1); import os #' as unknown as number, y: 2, label: 'M', color: 'red" onload="x', subplot: 0 } as never];
  figure.annotations = [
    { id: 'a', kind: 'textbox', x: 0, y: 0, text: 't', color: '#123456', subplot: 0, fontSize: '9" x="' as unknown as number, textAlign: 'evil' as never } as never,
  ];
  figure.refLines = [{ id: 'r', orientation: 'h', value: 1, label: 'r', color: 'javascript:x', subplot: 0 } as never];
  const traces: ResolvedTrace[] = [
    {
      config: { id: 't', datasetId: 'd', channelId: 'c', label: 'L', unit: '', visible: true, color: 'x"', lineWidth: '2"' as unknown as number, lineStyle: 'solid', marker: 'none', markerSize: 3, opacity: 1, yAxis: 'left', subplot: 0 },
      x: new Float64Array([0, 1]),
      y: new Float64Array([0, 1]),
      kind: 'analog',
      runLabel: 'r',
    },
  ];
  const c = cleanForExport(traces, figure);
  assert.equal(c.traces[0].config.color, FALLBACK_COLOUR);
  assert.equal(c.traces[0].config.lineWidth, 1.5);
  assert.equal(c.figure.markers[0].x, 0);
  assert.equal(c.figure.markers[0].color, '');
  assert.equal(c.figure.annotations[0].color, '#123456');
  assert.equal(c.figure.annotations[0].fontSize, undefined);
  assert.equal(c.figure.annotations[0].textAlign, 'left');
  assert.equal(c.figure.refLines[0].color, '');
  assert.equal(traces[0].config.color, 'x"');
  assert.equal(figure.markers[0].color, 'red" onload="x');
});
