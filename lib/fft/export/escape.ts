// Escaping for the FFT tool's text exports, E2a (notes-E2-research.md §3): `texRich` and `mdText` on the plotter's
// escapes (lib/plotter/escape.ts), used by the results writers (resultsText.ts) and the Export dialog's caption Copy.
// CSV cells go through the plotter's `csvCell`, XML through its `xmlText`. E2c-1 removed the older `escapeXml`,
// `escapeLatex`, `sanitizeCsvCell` and `pyStringLiteral`, whose last callers moved onto these.

import { texRuns, xmlText } from '../../plotter/escape';

type Run = { text: string; script: 'normal' | 'sub' | 'sup' };

/** Unicode sub- and superscripts and what they stand for (the page writes f₁, f₀, 10⁻³, m²). */
const SUB: Record<string, string> = {};
const SUP: Record<string, string> = {};
[...'₀₁₂₃₄₅₆₇₈₉'].forEach((c, i) => (SUB[c] = String(i)));
[...'⁰¹²³⁴⁵⁶⁷⁸⁹'].forEach((c, i) => (SUP[c] = String(i)));
Object.assign(SUB, { '₊': '+', '₋': '-', '₌': '=', '₍': '(', '₎': ')', 'ₐ': 'a', 'ₑ': 'e', 'ₒ': 'o', 'ₓ': 'x', 'ₕ': 'h', 'ₖ': 'k', 'ₗ': 'l', 'ₘ': 'm', 'ₙ': 'n', 'ₚ': 'p', 'ₛ': 's', 'ₜ': 't', 'ᵢ': 'i', 'ⱼ': 'j' });
Object.assign(SUP, { '⁺': '+', '⁻': '-', '⁼': '=', '⁽': '(', '⁾': ')', 'ⁿ': 'n', 'ⁱ': 'i' });

/** `s` as runs: the Unicode sub- and superscripts as `sub`/`sup` runs of their plain characters. */
function scriptRuns(s: string): Run[] {
  const runs: Run[] = [];
  for (const ch of s) {
    const script = SUB[ch] !== undefined ? 'sub' : SUP[ch] !== undefined ? 'sup' : 'normal';
    const text = script === 'sub' ? SUB[ch] : script === 'sup' ? SUP[ch] : ch;
    const last = runs[runs.length - 1];
    if (last && last.script === script) last.text += text;
    else runs.push({ script, text });
  }
  return runs;
}

/**
 * Text for TeX with the page's typography kept: the plotter's `texText` per run (every special character a command,
 * line breaks spaces, what pdflatex cannot read `?`), Unicode sub- and superscripts as `\textsubscript{}` and
 * `\textsuperscript{}` (`f₁` → `f\textsubscript{1}`; `texText` alone writes `?`), and the thin space that groups
 * thousands (U+2009, U+202F) as TeX's thin space `\,`.
 */
export function texRich(value: unknown): string {
  const s = typeof value === 'string' ? value : value == null ? '' : String(value);
  return s
    .split(/[\u2009\u202F]/)
    .map((piece) => texRuns(scriptRuns(piece)))
    .join('\\,');
}

/**
 * Text for a Markdown line or table cell: HTML's special characters as entities (no raw HTML reaches a renderer, the
 * plotter's `xmlText`), CommonMark's inline markup characters (\ ` * _ [ ] | ~) backslash-escaped (no emphasis,
 * code, link or strike-through starts, no table cell is split) and line breaks as spaces (no row or heading breaks).
 */
export function mdText(value: unknown): string {
  return xmlText(value)
    .replace(/[\\`*_[\]|~]/g, '\\$&')
    .replace(/\s*[\r\n]+\s*/g, ' ');
}
