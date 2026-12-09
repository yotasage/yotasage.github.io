// Group `style` (U4c-2, P50, docs/fft/notes-U4c-2.md): the FFT page keeps its looks in its CSS modules on the studio's
// `--pl-*` tokens and its lists on the plotter's PlSelect. A static read of components/Fft/ (no build, no browser):
// - no native `<select>` (or `<option>`);
// - no JSX `style` prop but one whose keys are all CSS custom properties (`'--x'`, set from data and read by the
//   module's CSS), or a value named in STYLE_VALUES (the shared shell's custom properties);
// - `el.style.<prop> =` written outside React only by the plot's overlays, per frame, for their place, size and the
//   plot theme's colours (OVERLAY_WRITES: file and the properties it may write); `style.setProperty('--…')` anywhere;
// - every font size a text token fits (11–12.8 px, 0.69–0.8 rem) in the FFT's style modules uses the token.
// The scanners are exported and checked on planted text first, so a scanner that finds nothing fails too.
// `node check-style.mjs` runs the group alone.

import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../..');
const DIR = 'components/Fft';

/** JSX `style={…}` values that are not object literals but are known to hold only custom properties. */
const STYLE_VALUES = new Map([['FftShell.tsx', ['L.style']]]); // components/Plotter/useShellLayout: --sh-left/right/dock/rail

/** Files that write overlay geometry and colours straight to their elements (outside React, per pointer move). */
const OVERLAY_WRITES = new Map([
  ['usePlotHover.ts', ['transform', 'width', 'height', 'color', 'background', 'font']],
  ['usePlotCursors.ts', ['transform', 'width', 'height', 'color', 'background', 'font']],
  ['usePlotMarkers.ts', ['transform']],
  ['usePlotPointer.ts', ['left', 'top', 'width', 'height']],
  ['PlotStage.tsx', ['width', 'height']],
]);

/** Problems in one source file's text ("line: what"). */
export function sourceStyleProblems(name, text) {
  const out = [];
  const lineOf = (i) => text.slice(0, i).split('\n').length;
  for (const m of text.matchAll(/<(select|option)\b/g)) out.push(`${lineOf(m.index)}: native <${m[1]}>`);
  for (const m of text.matchAll(/\bstyle=\{/g)) {
    // The prop's value: from the brace to its match.
    let depth = 0;
    let end = m.index + 6;
    for (; end < text.length; end++) {
      if (text[end] === '{') depth++;
      else if (text[end] === '}' && --depth === 0) break;
    }
    const value = text.slice(m.index + 7, end).trim();
    if ((STYLE_VALUES.get(name) ?? []).includes(value)) continue;
    const objects = [...value.matchAll(/\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}/g)].map((o) => o[1]);
    if (objects.length === 0 && value !== 'undefined') { out.push(`${lineOf(m.index)}: style={${value.slice(0, 60)}} (not an object of custom properties)`); continue; }
    for (const body of objects) {
      // Top-level keys of the literal: a quoted '--name' each, nothing else (no spread, no plain property).
      let flat = body.replace(/`[^`]*`/g, '``');
      for (let prev = ''; prev !== flat;) { prev = flat; flat = flat.replace(/\([^()]*\)/g, '()'); }
      const keys = flat.split(',').map((part) => part.split(':')[0].trim()).filter(Boolean);
      const bad = keys.filter((k) => !/^(['"])--[\w-]+\1$/.test(k));
      if (bad.length) out.push(`${lineOf(m.index)}: inline style ${bad.join(', ')}`);
    }
  }
  const allowed = OVERLAY_WRITES.get(name) ?? [];
  for (const m of text.matchAll(/\.style\.(\w+)\s*=(?!=)/g)) {
    if (!allowed.includes(m[1])) out.push(`${lineOf(m.index)}: .style.${m[1]} written`);
  }
  for (const m of text.matchAll(/\.style\.(cssText|setProperty\(\s*['"`](?!--))/g)) out.push(`${lineOf(m.index)}: .style.${m[1]}`);
  return out;
}

const FONT_TOKEN_FITS = (v) => {
  const px = /^([\d.]+)px$/.exec(v)?.[1];
  const rem = /^([\d.]+)rem$/.exec(v)?.[1];
  const size = px ? Number(px) : rem ? Number(rem) * 16 : NaN;
  return size >= 11 && size <= 12.8;
};

/** Font sizes a `--pl-text-*` token fits that are written as numbers, in one CSS module's text. */
export function cssSizeProblems(text) {
  const out = [];
  text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')).split('\n').forEach((line, i) => {
    const m = /^\s*font-size:\s*([^;]+);/.exec(line);
    if (m && FONT_TOKEN_FITS(m[1].trim())) out.push(`${i + 1}: font-size ${m[1].trim()} (a --pl-text-* token fits)`);
  });
  return out;
}

export function fftStyleProblems() {
  const problems = [];
  const files = readdirSync(join(ROOT, DIR)).filter((f) => /\.(tsx|ts)$/.test(f) && !/\.test\.ts$/.test(f));
  for (const f of files) for (const p of sourceStyleProblems(f, readFileSync(join(ROOT, DIR, f), 'utf8'))) problems.push(`${DIR}/${f}:${p}`);
  const css = readdirSync(join(ROOT, 'styles')).filter((f) => /^Fft.*\.module\.css$/.test(f));
  for (const f of css) for (const p of cssSizeProblems(readFileSync(join(ROOT, 'styles', f), 'utf8'))) problems.push(`styles/${f}:${p}`);
  return { problems, files: files.length, css: css.length };
}

/** The planted text the scanners must catch (each line one problem) and the forms they must let through. */
const PLANTED = [
  ['<select value={a}><option>x</option></select>', 2],
  ["<th style={{ textAlign: 'right' }}>fs</th>", 1],
  ["<span style={{ '--sw': c, background: c }} />", 1],
  ['<div style={styleOf(x)} />', 1],
  ["el.style.right = '4px';", 1],
  ["el.style.setProperty('right', '4px');", 1],
  ["<span style={{ '--sw': swatch(k) } as CSSProperties} />", 0],
  ["<div style={{ '--area-l': `${a.left}px`, '--area-w': `${Math.max(0, w)}px` } as CSSProperties} />", 0],
  ["<span style={e.shown ? ({ '--sw': e.color } as CSSProperties) : undefined} />", 0],
  ["el.style.setProperty('--lg-top', `${y}px`); el.dataset.hand = 'grab';", 0],
];

export async function runStyleChecks(row) {
  const planted = PLANTED.map(([src, want]) => [src, want, sourceStyleProblems('planted.tsx', src).length]);
  const missed = planted.filter(([, want, got]) => want !== got);
  const cssPlanted = cssSizeProblems('.a {\n  font-size: 0.74rem;\n}\n.b {\n  font-size: var(--pl-text-s);\n  font-size: 1.05rem;\n  font-size: 12px;\n}').length;
  row({ budget: 'P50', fixture: 'scanners on planted text', value: planted.length - missed.length + (cssPlanted === 2 ? 1 : 0), truth: planted.length + 1, diff: missed.length, ok: missed.length === 0 && cssPlanted === 2,
    detail: missed.length || cssPlanted !== 2 ? `missed: ${missed.map(([s, w, g]) => `${s.slice(0, 40)} want ${w} got ${g}`).join('; ')}; css ${cssPlanted}/2` : `${planted.length} JSX/DOM forms (6 caught, 4 let through) and the CSS sizes` });
  const { problems, files, css } = fftStyleProblems();
  const of = (re) => problems.filter((p) => re.test(p));
  const groups = [
    ['no native <select> in components/Fft', /native </],
    ['no inline style but custom properties in components/Fft', /inline style|style=\{/],
    ['style written outside React only by the overlays (OVERLAY_WRITES)', /\.style\./],
    ['font sizes a --pl-text-* token fits use it (styles/Fft*)', /font-size/],
  ];
  for (const [name, re] of groups) {
    const hit = of(re);
    row({ budget: 'P50', fixture: name, value: hit.length, truth: 0, diff: hit.length, ok: hit.length === 0, detail: hit.length ? hit.slice(0, 4).join(' | ') : `${files} source files, ${css} style modules` });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { problems, files, css } = fftStyleProblems();
  for (const p of problems) console.log(p);
  console.log(problems.length ? `FAIL: ${problems.length} problem(s)` : `PASS: ${files} files in ${DIR} and ${css} style modules keep to P50's rule`);
  process.exit(problems.length ? 1 : 0);
}
