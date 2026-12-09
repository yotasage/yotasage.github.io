// Group `words` (U6a-1, P41, D25, docs/fft/notes-U6a-1.md): every word the FFT page shows comes from the words files
// (lib/ui/i18n/fft*.ts, English and Norwegian), never from an English literal in the code. A static read (no build, no
// browser) of components/Fft/ (JSX) and lib/fft/plot/ (the canvas's labels) that finds English literal text in:
// - JSX text (`<th>Order</th>`);
// - the shown attributes (SHOWN_ATTRS: title, aria-label, placeholder, alt, data-label…), as a literal or as a string
//   inside their expression (`aria-label={`Delete ${n}`}`, `title={a ? 'Open' : 'Close'}`);
// - a JSX child expression's strings (`{open ? 'Hide' : 'Show'}`);
// - object properties that are shown (SHOWN_PROPS: label, title, header, text, name…) and arrays of header words
//   (a `const` whose name says head, label, title or column);
// - canvas text calls (fillText, strokeText).
// Strings never count when they are a words key ('fft.x.y'), the key argument of t(), an argument of another call (a
// formatter's unit, a selector), or one side of a comparison. A string is English when one of its words (two letters
// or more) is not in ALLOW: units, symbols and proper names that read the same in English and Norwegian, kept short.
// The Theory's files are U6a-2's (THEORY: XFAIL). The scanner is checked on planted text first, so a scanner that
// finds nothing fails too. `node check-words.mjs` lists every hit.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../..');
// Babel's parser as Next.js ships it (TypeScript 7 has no JS API): the harness reads, it never builds with it.
const { parse } = createRequire(join(ROOT, 'package.json'))('next/dist/compiled/babel/parser');

/** The folders read: the page's components (JSX) and the canvas's figure builders (labels). */
const DIRS = ['components/Fft', 'lib/fft/plot'];
/** U6a-2 moves the Theory's prose into words files; until then these files fail as XFAIL. */
export const THEORY = new Set(['components/Fft/TheoryPanel.tsx']);

/**
 * Words that read the same in English and Norwegian: units, symbols, metric and format names, key names. A word of
 * one letter (N, M, A, B, f) never counts.
 */
export const ALLOW = new Set([
  'FFT', 'dB', 'dBc', 'dBFS', 'dBV', 'dBm', 'Hz', 'kHz', 'MHz', 'GHz', 'rms', 'pk', 'Vpk', 'mV', 'µV',
  'SNR', 'SNDR', 'SINAD', 'SFDR', 'THD', 'ENOB', 'NSD', 'ASD', 'PSD', 'IMD', 'OIP', 'IIP', 'NZ', 'OSR', 'ENBW', 'NBW', 'FoM',
  'CSV', 'JSON', 'PNG', 'SVG', 'PDF', 'TikZ', 'LaTeX', 'Markdown', 'Matplotlib',
  'EN', 'NB', 'HC', 'Ctrl', 'Esc', 'Shift', 'Alt', 'fs',
]);
/** HD2, H10, BH4…: a letter code with its number. */
const CODE = /^[A-Z]{1,3}\d+$/;
/** A metric's id ('M-FUND', 'M-SFDR-NH'): a code, never shown as words. */
const ID = /^[A-Z][A-Z0-9]*(-[A-Z0-9]+)+$/;

export const SHOWN_ATTRS = new Set(['title', 'aria-label', 'aria-description', 'aria-roledescription', 'aria-valuetext', 'placeholder', 'alt', 'label', 'data-label', 'caption', 'heading', 'hint', 'note', 'text']);
export const SHOWN_PROPS = new Set(['label', 'title', 'header', 'heading', 'caption', 'text', 'tooltip', 'placeholder', 'ariaLabel', 'hint', 'note', 'name', 'legend', 'xLabel', 'yLabel', 'sub', 'unitLabel']);
const HEAD_ARRAY = /head|label|title|column|cols/i;
const KEY = /^[a-z][A-Za-z0-9]*(\.[A-Za-z0-9_*${}-]+)+$/;
const T_CALLS = new Set(['t', 'tr', 'translate', 'P', 'WHY']);
const CANVAS_CALLS = new Set(['fillText', 'strokeText']);

/** The English words of a string (those not allowed), or [] when it shows no English. */
export function englishWords(s) {
  if (KEY.test(s.trim()) || ID.test(s.trim())) return [];
  const words = s.match(/[A-Za-zÀ-ÿ][A-Za-z0-9À-ÿ]*(?:['’-][A-Za-z0-9À-ÿ]+)*/g) ?? [];
  return words.filter((w) => w.length > 1 && !ALLOW.has(w) && !CODE.test(w) && !w.split('-').every((p) => p.length < 2 || ALLOW.has(p) || CODE.test(p)));
}

const SKIP_KEYS = new Set(['loc', 'start', 'end', 'extra', 'leadingComments', 'trailingComments', 'innerComments', 'range']);
const children = (n) => {
  const out = [];
  for (const k of Object.keys(n)) {
    if (SKIP_KEYS.has(k)) continue;
    const c = n[k];
    if (Array.isArray(c)) for (const x of c) x && typeof x.type === 'string' && out.push([x, k]);
    else if (c && typeof c.type === 'string') out.push([c, k]);
  }
  return out;
};
const calleeName = (c) => (c.type === 'Identifier' ? c.name : c.type === 'MemberExpression' && !c.computed ? c.property.name : '');
const COMPARE = new Set(['===', '!==', '==', '!=', 'in', 'instanceof']);

/** The strings an expression shows: through conditionals, `||`/`??`, `+` and templates; not into calls, comparisons or nested JSX. */
function shownStrings(n, out) {
  if (!n) return out;
  switch (n.type) {
    case 'StringLiteral': out.push([n.value, n.loc.start.line]); break;
    case 'TemplateLiteral':
      for (const q of n.quasis) out.push([q.value.cooked ?? '', q.loc.start.line]);
      for (const e of n.expressions) shownStrings(e, out);
      break;
    case 'ConditionalExpression': shownStrings(n.consequent, out); shownStrings(n.alternate, out); break;
    case 'LogicalExpression': shownStrings(n.right, out); if (n.operator !== '&&') shownStrings(n.left, out); break;
    case 'BinaryExpression': if (n.operator === '+') { shownStrings(n.left, out); shownStrings(n.right, out); } break;
    case 'TSAsExpression': case 'TSNonNullExpression': case 'ParenthesizedExpression': case 'JSXExpressionContainer': shownStrings(n.expression, out); break;
    case 'ArrayExpression': for (const e of n.elements) shownStrings(e, out); break;
    default: break;
  }
  return out;
}

/** English literal text in one source file: ["line: kind \"text\" (words)"]. */
export function wordsProblems(name, text) {
  let ast;
  try {
    ast = parse(text, { sourceType: 'module', plugins: ['jsx', 'typescript'] });
  } catch (e) {
    return [`0: parse error ${e.message}`];
  }
  const hits = [];
  const add = (kind, s, line) => {
    const w = englishWords(s);
    if (w.length) hits.push(`${line}: ${kind} ${JSON.stringify(s.trim().slice(0, 60))} (${w.slice(0, 3).join(', ')})`);
  };
  const visit = (n) => {
    if (n.type === 'ImportDeclaration' || n.type === 'ExportAllDeclaration' || n.type.startsWith('TS') && n.type !== 'TSAsExpression' && n.type !== 'TSNonNullExpression' && n.type !== 'TSSatisfiesExpression') return;
    if (n.type === 'JSXText') add('JSX text', n.value, n.loc.start.line);
    else if (n.type === 'JSXElement') {
      for (const c of n.children) if (c.type === 'JSXExpressionContainer') for (const [s, l] of shownStrings(c.expression, [])) add('JSX child', s, l);
    } else if (n.type === 'JSXAttribute' && n.value) {
      const attr = n.name.type === 'JSXIdentifier' ? n.name.name : '';
      if (SHOWN_ATTRS.has(attr)) for (const [s, l] of shownStrings(n.value, [])) add(attr, s, l);
    } else if (n.type === 'ObjectProperty' && !n.computed) {
      const k = n.key.name ?? n.key.value;
      if (SHOWN_PROPS.has(k)) for (const [s, l] of shownStrings(n.value, [])) add(`prop ${k}`, s, l);
    } else if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && HEAD_ARRAY.test(n.id.name)) {
      let init = n.init;
      while (init && (init.type === 'TSAsExpression' || init.type === 'TSSatisfiesExpression')) init = init.expression;
      if (init?.type === 'ArrayExpression' && init.elements.every((e) => e?.type === 'StringLiteral')) for (const e of init.elements) add(`array ${n.id.name}`, e.value, e.loc.start.line);
    } else if (n.type === 'CallExpression' && CANVAS_CALLS.has(calleeName(n.callee)) && n.arguments[0]) {
      for (const [s, l] of shownStrings(n.arguments[0], [])) add('canvas text', s, l);
    }
    for (const [c] of children(n)) visit(c);
  };
  visit(ast.program);
  return hits;
}

const listFiles = (dir) =>
  readdirSync(join(ROOT, dir)).flatMap((f) => {
    const rel = `${dir}/${f}`;
    if (statSync(join(ROOT, rel)).isDirectory()) return listFiles(rel);
    return /\.(tsx|ts)$/.test(f) && !/\.test\.ts$/.test(f) ? [rel] : [];
  });

/** Every hit in the page's files: { problems (outside the Theory), theory (its hits), files }. */
export function fftWordsProblems() {
  const files = DIRS.flatMap(listFiles);
  const problems = [];
  const theory = [];
  for (const f of files) for (const p of wordsProblems(f, readFileSync(join(ROOT, f), 'utf8'))) (THEORY.has(f) ? theory : problems).push(`${f}:${p}`);
  return { problems, theory, files: files.length };
}

/** Planted text and how many hits each must give (the last ones must be let through). */
const PLANTED = [
  ['<th>Order</th>', 1],
  ['<input placeholder="Setup name…" />', 1],
  ['<button aria-label={`Delete ${name}`} />', 1],
  ["<b title={open ? 'Hide plot' : 'Show plot'} />", 2],
  ["<td data-label=\"Ideal freq\">{x}</td>", 1],
  ["<span>{done ? 'Ready' : t('fft.wait')}</span>", 1],
  ["const HEADERS = ['Dataset', 'fs', 'Window'];", 2],
  ["const o = { label: 'Full Nyquist' };", 1],
  ["ctx.fillText('Spectrum', 4, 4);", 1],
  ["<th>{t('fft.h.order')}</th>", 0],
  ['<span>SNR (dB) · THD (dBc) · HD2 · 21.4 MHz · Ctrl+K</span>', 0],
  ["<div className=\"wide\" data-testid=\"fft-x\" title={t('fft.x', { n: fmtSi(v, 'Hz', 3) })} />", 0],
  ["<b>{mode === 'auto' ? t('fft.a') : null}</b>", 0],
  ["const o = { id: 'harmonics', label: 'fft.dock.harmonics' };", 0],
];

export async function runWordsChecks(row) {
  const planted = PLANTED.map(([src, want]) => [src, want, wordsProblems('planted.tsx', src).length]);
  const missed = planted.filter(([, want, got]) => want !== got);
  row({ budget: 'P41', fixture: 'words scanner on planted text', value: planted.length - missed.length, truth: planted.length, diff: missed.length, ok: missed.length === 0,
    detail: missed.length ? `missed: ${missed.map(([s, w, g]) => `${s.slice(0, 40)} want ${w} got ${g}`).join('; ')}` : `${planted.length} forms (${PLANTED.filter((p) => p[1]).length} caught, ${PLANTED.filter((p) => !p[1]).length} let through)` });
  const { problems, theory, files } = fftWordsProblems();
  row({ budget: 'P41', fixture: 'no English literal text in components/Fft and lib/fft/plot', value: problems.length, truth: 0, diff: problems.length, ok: problems.length === 0,
    detail: problems.length ? problems.slice(0, 4).join(' | ') : `${files} source files, ${ALLOW.size} allowed words` });
  row({ budget: 'P41', fixture: "the Theory's prose in the words files", value: theory.length, truth: 0, diff: theory.length, ok: theory.length === 0, xfail: 'U6a-2',
    detail: theory.length ? `${theory.length} English strings in ${[...THEORY].join(', ')}` : 'none left' });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { problems, theory, files } = fftWordsProblems();
  for (const p of problems) console.log(p);
  if (process.argv.includes('--theory')) for (const p of theory) console.log(`XFAIL ${p}`);
  console.log(problems.length ? `FAIL: ${problems.length} English string(s) outside the Theory (${theory.length} in it)` : `PASS: ${files} files, no English literal text outside the Theory (${theory.length} in it, U6a-2)`);
  process.exit(problems.length ? 1 : 0);
}

