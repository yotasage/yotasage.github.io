/**
 * Every escaping and validation function the plotter's exporters use for values that come from the document
 * (docs/plotter/security.md §3, X1–X5). A label, colour or number from a workspace file reaches a Python script,
 * a TeX file, an SVG, a PDF or a CSV only through one of these; no exporter builds such strings any other way.
 */

import type { FigureConfig, ResolvedTrace } from './types';
import { FALLBACK_COLOUR, colourHex, finiteOr, oneOf, safeColour } from './colour';

export { FALLBACK_COLOUR, colourHex, colourHex6, colourRgb01, finiteOr, oneOf, parseColour, safeColour, type Rgba } from './colour';

// ---------------------------------------------------------------------------------------------- Python (X1)

const hex2 = (n: number) => n.toString(16).padStart(2, '0');
const hex4 = (n: number) => n.toString(16).padStart(4, '0');

/**
 * A double-quoted Python string literal whose value is exactly `value`: escapes `\`, both quotes, line breaks, every
 * C0/C1 control character, U+2028/U+2029, the BOM and lone surrogates.
 */
export function pyStr(value: unknown): string {
  const s = typeof value === 'string' ? value : value == null ? '' : String(value);
  let out = '"';
  for (const ch of s) {
    const c = ch.codePointAt(0) as number;
    if (ch === '\\') out += '\\\\';
    else if (ch === '"') out += '\\"';
    else if (ch === "'") out += "\\'";
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else if (c < 0x20 || (c >= 0x7f && c <= 0x9f)) out += `\\x${hex2(c)}`;
    else if (c === 0x2028 || c === 0x2029 || c === 0xfeff || (c >= 0xd800 && c <= 0xdfff)) out += `\\u${hex4(c)}`;
    else out += ch;
  }
  return out + '"';
}

/** A Python number: finite numbers as decimals, NaN and infinities as `float(...)`, anything else as `fallback`. */
export function pyNum(value: unknown, fallback = 0): string {
  if (typeof value !== 'number') return pyNum(fallback, 0);
  if (Number.isNaN(value)) return 'float("nan")';
  if (value === Infinity) return 'float("inf")';
  if (value === -Infinity) return '-float("inf")';
  return String(value);
}

/** A Python colour literal (validated, then quoted). */
export function pyColour(value: unknown, fallback: string): string {
  return pyStr(colourHex(value, fallback));
}

// ---------------------------------------------------------------------------------------------- TeX (X2)

const TEX_CHARS: Record<string, string> = {
  '\\': '\\textbackslash{}',
  '{': '\\{',
  '}': '\\}',
  $: '\\$',
  '&': '\\&',
  '#': '\\#',
  '^': '\\textasciicircum{}',
  _: '\\_',
  '%': '\\%',
  '~': '\\textasciitilde{}',
  '<': '\\textless{}',
  '>': '\\textgreater{}',
  '|': '\\textbar{}',
  'µ': '\\ensuremath{\\mu}',
  'μ': '\\ensuremath{\\mu}',
  'Ω': '\\ensuremath{\\Omega}',
  'Ω': '\\ensuremath{\\Omega}',
  'Δ': '\\ensuremath{\\Delta}',
  'α': '\\ensuremath{\\alpha}',
  'β': '\\ensuremath{\\beta}',
  'γ': '\\ensuremath{\\gamma}',
  'θ': '\\ensuremath{\\theta}',
  'λ': '\\ensuremath{\\lambda}',
  'π': '\\ensuremath{\\pi}',
  'σ': '\\ensuremath{\\sigma}',
  'τ': '\\ensuremath{\\tau}',
  'φ': '\\ensuremath{\\phi}',
  'ω': '\\ensuremath{\\omega}',
  '°': '\\ensuremath{^\\circ}',
  '±': '\\ensuremath{\\pm}',
  '·': '\\ensuremath{\\cdot}',
  '×': '\\ensuremath{\\times}',
  '²': '\\ensuremath{^2}',
  '³': '\\ensuremath{^3}',
  '−': '\\ensuremath{-}',
  '≤': '\\ensuremath{\\leq}',
  '≥': '\\ensuremath{\\geq}',
  '≈': '\\ensuremath{\\approx}',
  '∞': '\\ensuremath{\\infty}',
  '≠': '\\ensuremath{\\neq}',
  '√': '\\ensuremath{\\surd}',
  '∠': '\\ensuremath{\\angle}',
  '→': '\\ensuremath{\\rightarrow}',
  '←': '\\ensuremath{\\leftarrow}',
  '∑': '\\ensuremath{\\Sigma}',
  '∫': '\\ensuremath{\\int}',
  '∂': '\\ensuremath{\\partial}',
};
// The rest of the Greek letters pdflatex has math commands for (TeX has no own capitals for those that look Latin).
for (const [ch, name] of Object.entries({
  ε: 'epsilon', ζ: 'zeta', η: 'eta', ι: 'iota', κ: 'kappa', ν: 'nu', ξ: 'xi', ρ: 'rho', υ: 'upsilon', χ: 'chi',
  ψ: 'psi', Γ: 'Gamma', Θ: 'Theta', Λ: 'Lambda', Ξ: 'Xi', Π: 'Pi', Σ: 'Sigma', Υ: 'Upsilon', Φ: 'Phi', Ψ: 'Psi',
})) TEX_CHARS[ch] = `\\ensuremath{\\${name}}`;
// BL707: the rest of what the tools' own words and labels use (fonts/registry.ts LABEL_CHARS): the Greek capitals TeX
// draws with Latin letters, arrows, and characters pdflatex's UTF-8 input does not read.
Object.assign(TEX_CHARS, {
  'δ': '\\ensuremath{\\delta}', 'ς': '\\ensuremath{\\varsigma}', 'ο': 'o', '\u2206': '\\ensuremath{\\Delta}',
  'Α': 'A', 'Β': 'B', 'Ε': 'E', 'Ζ': 'Z', 'Η': 'H', 'Ι': 'I', 'Κ': 'K', 'Μ': 'M', 'Ν': 'N', 'Ο': 'O', 'Ρ': 'P', 'Τ': 'T', 'Χ': 'X',
  '↑': '\\ensuremath{\\uparrow}', '↓': '\\ensuremath{\\downarrow}', '↔': '\\ensuremath{\\leftrightarrow}',
  '\u2010': '-', '\u2011': '-', '\u2009': '\\,', '\u202f': '\\,',
  // Characters pdflatex's UTF-8 input knows but its default font encoding (OT1) has no glyph or command for: each one
  // stopped the compile. Guillemets and primes from the math fonts, the letters as their plain look-alikes.
  '«': '\\ensuremath{\\ll}', '»': '\\ensuremath{\\gg}', '‹': '\\ensuremath{<}', '›': '\\ensuremath{>}', '‚': ',', '„': ',,',
  '′': '\\ensuremath{\'}', '″': '\\ensuremath{\'\'}',
  'Ð': 'D', 'ð': 'd', 'Þ': 'Th', 'þ': 'th', 'Ą': 'A', 'ą': 'a', 'Đ': 'D', 'đ': 'd', 'Ę': 'E', 'ę': 'e', 'Ħ': 'H', 'ħ': 'h', 'Į': 'I', 'į': 'i',
  'ĸ': 'k', 'Ŀ': 'L', 'ŀ': 'l', 'ŉ': 'n', 'Ŋ': 'N', 'ŋ': 'n', 'Ŧ': 'T', 'ŧ': 't', 'Ų': 'U', 'ų': 'u', 'ſ': 's',
});

/**
 * Unicode sub- and superscript characters and the plain character each one stands for (BL707). The TeX and PDF writers
 * draw them as real sub- and superscripts of that character where their fonts have no glyph for the character itself.
 */
const SCRIPT_CHARS = new Map<string, { base: string; sub: boolean }>();
{
  const sub = ['₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑₒₓₕₖₗₘₙₚₛₜᵢⱼ', '0123456789+−=()aeoxhklmnpstij'];
  const sup = ['⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻ', '0123456789+−=()abcdefghijklmnoprstuvwxyz'];
  [...sub[0]].forEach((c, i) => SCRIPT_CHARS.set(c, { base: [...sub[1]][i], sub: true }));
  [...sup[0]].forEach((c, i) => SCRIPT_CHARS.set(c, { base: [...sup[1]][i], sub: false }));
}

/** The plain character a Unicode sub- or superscript character stands for, and which of the two it is. */
export function scriptChar(ch: string): { base: string; sub: boolean } | undefined {
  return SCRIPT_CHARS.get(ch);
}

// Characters beyond Latin-1 and Latin Extended-A that pdflatex's default UTF-8 input reads; any other one would stop
// the compile ("not set up for use with LaTeX"), so it becomes `?`. (TEX_CHARS writes ‚ „ ′ ″ another way.)
const TEX_UNICODE_OK = new Set('–—‘’“”…•€™‰†‡');

/**
 * Plain text for TeX: every special character (`\\ { } $ & # ^ _ % ~`, and `< > |`, which OT1 fonts misprint) becomes
 * a command that prints it, common engineering symbols become math commands, line breaks become spaces and other
 * control characters are dropped, so no label can start a control sequence of its own. Unicode sub- and superscripts
 * (f₁, 10⁻¹²) become `\\textsubscript{}` and `\\textsuperscript{}` of their plain characters, a run of them in one
 * command (BL707; a lone ¹, ² or ³ stays as it was written before). Characters pdflatex cannot read without extra
 * packages (CJK, emoji, most symbols) become `?`.
 */
export function texText(value: unknown): string {
  const s = typeof value === 'string' ? value : value == null ? '' : String(value);
  let out = '';
  // The open run of sub- or superscript characters: its body, its kind, and whether it is only ¹, ² and ³ so far.
  let run = '';
  let runRaw = '';
  let runSub = false;
  let latin1 = true;
  const close = () => {
    if (!runRaw) return;
    if (latin1) for (const c of runRaw) out += TEX_CHARS[c] ?? c;
    else out += `\\text${runSub ? 'sub' : 'super'}script{${run}}`;
    run = runRaw = '';
    latin1 = true;
  };
  for (const ch of s) {
    const sc = SCRIPT_CHARS.get(ch);
    if (sc) {
      if (runRaw && sc.sub !== runSub) close();
      runSub = sc.sub;
      runRaw += ch;
      run += TEX_CHARS[sc.base] ?? sc.base;
      if (ch !== '¹' && ch !== '²' && ch !== '³') latin1 = false;
      continue;
    }
    close();
    const mapped = TEX_CHARS[ch];
    if (mapped !== undefined) out += mapped;
    else if (ch === '\n' || ch === '\r' || ch === '\t') out += ' ';
    else {
      const c = ch.codePointAt(0) as number;
      if (c < 0x20 || (c >= 0x7f && c <= 0x9f) || (c >= 0xd800 && c <= 0xdfff)) continue;
      out += c > 0x17f && !TEX_UNICODE_OK.has(ch) ? '?' : ch;
    }
  }
  close();
  return out;
}

/**
 * Matplotlib text (X1; the result still goes through `pyStr`): a literal `$` is escaped (`\$`), so no label starts
 * mathtext, which would stop the script at draw time on anything mathtext cannot parse.
 */
export function mplText(value: unknown): string {
  const s = typeof value === 'string' ? value : value == null ? '' : String(value);
  return s.replace(/\$/g, '\\$');
}

/** Rich text runs (from `parseScientificRichText`) as Matplotlib text: plain runs through `mplText`, sub- and
 *  superscripts of letters, digits and `. , + - =` as mathtext (`$_{\mathregular{out}}$`), any other one as typed. */
export function mplRuns(runs: ReadonlyArray<{ text: string; script: 'normal' | 'sub' | 'sup' }>): string {
  return runs
    .map((r) => {
      if (r.script === 'normal' || !/^[A-Za-z0-9.,+=-]+$/.test(r.text)) return r.script === 'normal' ? mplText(r.text) : mplText(`${r.script === 'sub' ? '_' : '^'}{${r.text}}`);
      return `$${r.script === 'sub' ? '_' : '^'}{\\mathregular{${r.text}}}$`;
    })
    .join('');
}

/** Rich text runs (from `parseScientificRichText`) as TeX: each run escaped, sub- and superscripts as text commands. */
export function texRuns(runs: ReadonlyArray<{ text: string; script: 'normal' | 'sub' | 'sup' }>): string {
  return runs
    .map((r) =>
      r.script === 'sub'
        ? `\\textsubscript{${texText(r.text)}}`
        : r.script === 'sup'
          ? `\\textsuperscript{${texText(r.text)}}`
          : texText(r.text)
    )
    .join('');
}

// ---------------------------------------------------------------------------------------------- XML / SVG (X3)

// Characters XML 1.0 does not allow at all (C0 controls other than tab, LF, CR; lone surrogates; U+FFFE/U+FFFF).
const XML_INVALID = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/** Text content for XML: the five markup characters as entities, characters XML cannot hold dropped. */
export function xmlText(value: unknown): string {
  const s = typeof value === 'string' ? value : value == null ? '' : String(value);
  return s
    .replace(XML_INVALID, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** An attribute value for XML: as `xmlText`, and tab and line breaks as character references so they survive. */
export function xmlAttr(value: unknown): string {
  return xmlText(value).replace(/\t/g, '&#9;').replace(/\n/g, '&#10;').replace(/\r/g, '&#13;');
}

// ---------------------------------------------------------------------------------------------- PDF (X4)

/**
 * Text for pdf-lib's standard Helvetica (WinAnsi): a few symbols spelled out (a thin space as a space, the Unicode
 * hyphens as `-`), anything else outside printable ASCII as `?`. pdf-lib then encodes the string itself (hex string in the content stream), so nothing is spliced by hand.
 */
export function pdfText(value: unknown): string {
  const s = typeof value === 'string' ? value : value == null ? '' : String(value);
  return s
    .replace(/µ|μ/g, 'u')
    .replace(/—|–|\u2010|\u2011/g, '-')
    .replace(/\u2009|\u202f/g, ' ')
    .replace(/°/g, ' deg')
    .replace(/²/g, '^2')
    .replace(/·/g, '*')
    .replace(/[^\x20-\x7E]/g, '?');
}

// ---------------------------------------------------------------------------------------------- CSV (X5)

const NUMERIC_RE = /^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?\s*$/;

/**
 * One CSV/TSV cell: a cell that starts with `=`, `+`, `-`, `@`, tab or carriage return and is not a number gets a
 * leading `'` (so spreadsheets do not run it as a formula), then the cell is quoted (inner quotes doubled) when it
 * holds the delimiter, a quote or a line break.
 */
export function csvCell(value: unknown, delimiter: string): string {
  let s = typeof value === 'string' ? value : value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s) && !NUMERIC_RE.test(s)) s = `'${s}`;
  if (s.includes(delimiter) || /["\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

// ---------------------------------------------------------------------------------------------- whole inputs

/**
 * Copies of the traces and figure with every colour validated and every number an exporter writes as it is made
 * finite (or dropped back to its default), and the annotation enums checked. Each exporter calls this first, so a
 * hostile workspace cannot reach an attribute or a script through a field typed as a number or a colour; text is
 * still escaped where it is written.
 */
export function cleanForExport(
  traces: ResolvedTrace[],
  figure: FigureConfig
): { traces: ResolvedTrace[]; figure: FigureConfig } {
  const opt = (v: unknown) => (v === undefined || v === null ? undefined : finiteOr(v, undefined));
  const col = (v: unknown) => (v ? safeColour(v, '') : v);
  // The trace's own properties copied as they are: a spread would call a resolved trace's `x` and `y` getters and
  // make a float64 copy of every sample (80 MB and tens of ms per 10M-sample trace; E2d).
  const cleanTraces = traces.map((t) => {
    const c = Object.defineProperties({}, Object.getOwnPropertyDescriptors(t)) as ResolvedTrace;
    c.config = {
      ...t.config,
      color: safeColour(t.config.color, FALLBACK_COLOUR),
      lineWidth: finiteOr(t.config.lineWidth, 1.5),
      opacity: finiteOr(t.config.opacity, 1),
      markerSize: finiteOr(t.config.markerSize, 3),
    };
    return c;
  });
  const cleanFigure: FigureConfig = {
    ...figure,
    markers: (figure.markers ?? []).map((m) => ({
      ...m,
      x: finiteOr(m.x, 0),
      y: finiteOr(m.y, 0),
      color: col(m.color) as string,
      labelDx: opt(m.labelDx),
      labelDy: opt(m.labelDy),
    })),
    annotations: (figure.annotations ?? []).map((a) => ({
      ...a,
      x: finiteOr(a.x, 0),
      y: finiteOr(a.y, 0),
      x2: opt(a.x2),
      y2: opt(a.y2),
      color: col(a.color) as string,
      bgColor: col(a.bgColor) as string | undefined,
      fontSize: opt(a.fontSize),
      bgOpacity: opt(a.bgOpacity),
      borderWidth: opt(a.borderWidth),
      padding: opt(a.padding),
      fontWeight: a.fontWeight === undefined ? undefined : oneOf(a.fontWeight, ['normal', 'bold'] as const, 'bold'),
      textAlign: a.textAlign === undefined ? undefined : oneOf(a.textAlign, ['left', 'center', 'right'] as const, 'left'),
    })),
    refLines: (figure.refLines ?? []).map((r) => ({ ...r, value: finiteOr(r.value, 0), color: col(r.color) as string })),
    spans: (figure.spans ?? []).map((s) => ({
      ...s,
      min: finiteOr(s.min, 0),
      max: finiteOr(s.max, 0),
      color: col(s.color) as string,
      opacity: opt(s.opacity),
    })),
  };
  return { traces: cleanTraces, figure: cleanFigure };
}
