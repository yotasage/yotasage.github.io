/**
 * Every escaping and validation function the plotter's exporters use for values that come from the document
 * (docs/plotter/security.md §3, X1–X5). A label, colour or number from a workspace file reaches a Python script,
 * a TeX file, an SVG, a PDF or a CSV only through one of these; no exporter builds such strings any other way.
 */

import type { FigureConfig, ResolvedTrace } from './types';

/** The colour a trace gets when its own is not a colour (hostile or broken workspace). */
export const FALLBACK_COLOUR = '#2563eb';

// ---------------------------------------------------------------------------------------------- colours

export interface Rgba {
  r: number;
  g: number;
  b: number;
  /** 0..1 */
  a: number;
}

const NAMED: Record<string, [number, number, number]> = {
  black: [0, 0, 0],
  white: [255, 255, 255],
  red: [255, 0, 0],
  green: [0, 128, 0],
  blue: [0, 0, 255],
  gray: [128, 128, 128],
  grey: [128, 128, 128],
  orange: [255, 165, 0],
  purple: [128, 0, 128],
  yellow: [255, 255, 0],
  cyan: [0, 255, 255],
  magenta: [255, 0, 255],
};

const HEX_RE = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/;
const NUM = '(\\d{1,3}(?:\\.\\d+)?|\\.\\d+)';
const RGB_RE = new RegExp(`^rgba?\\(\\s*${NUM}\\s*,\\s*${NUM}\\s*,\\s*${NUM}\\s*(?:,\\s*${NUM}(%?)\\s*)?\\)$`);

/**
 * Reads `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, `rgb(r, g, b)`, `rgba(r, g, b, a)` and a few CSS names; anything
 * else (including every string with a quote, bracket of another kind or space outside `rgb()`) is `null`.
 */
export function parseColour(value: unknown): Rgba | null {
  if (typeof value !== 'string' || value.length > 64) return null;
  const s = value.trim().toLowerCase();
  let m = HEX_RE.exec(s);
  if (m) {
    const h = m[1];
    if (h.length <= 4) {
      const d = (i: number) => parseInt(h[i] + h[i], 16);
      return { r: d(0), g: d(1), b: d(2), a: h.length === 4 ? d(3) / 255 : 1 };
    }
    const d = (i: number) => parseInt(h.slice(i, i + 2), 16);
    return { r: d(0), g: d(2), b: d(4), a: h.length === 8 ? d(6) / 255 : 1 };
  }
  m = RGB_RE.exec(s);
  if (m) {
    const c = (v: string) => Math.max(0, Math.min(255, Math.round(Number(v))));
    let a = m[4] === undefined ? 1 : Number(m[4]) / (m[5] ? 100 : 1);
    a = Math.max(0, Math.min(1, a));
    return { r: c(m[1]), g: c(m[2]), b: c(m[3]), a };
  }
  const n = Object.prototype.hasOwnProperty.call(NAMED, s) ? NAMED[s] : undefined;
  return n ? { r: n[0], g: n[1], b: n[2], a: 1 } : null;
}

/** The colour as written when it is one `parseColour` reads (safe in XML attributes as it is), else `fallback`. */
export function safeColour(value: unknown, fallback: string): string {
  return parseColour(value) ? (value as string).trim() : fallback;
}

const hex2 = (n: number) => n.toString(16).padStart(2, '0');

/** `#rrggbb`, or `#rrggbbaa` when not opaque (what Matplotlib reads); `fallback` (also a colour) when invalid. */
export function colourHex(value: unknown, fallback: string): string {
  const c = parseColour(value) ?? parseColour(fallback) ?? { r: 0, g: 0, b: 0, a: 1 };
  const base = `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}`;
  return c.a >= 1 ? base : base + hex2(Math.round(c.a * 255));
}

/** Six hex digits without `#`, for xcolor's `HTML` model. */
export function colourHex6(value: unknown, fallback: string): string {
  return colourHex(value, fallback).slice(1, 7);
}

/** RGB in 0..1 for pdf-lib; `fallback` when the value is no colour. */
export function colourRgb01(value: unknown, fallback: [number, number, number]): [number, number, number] {
  const c = parseColour(value);
  return c ? [c.r / 255, c.g / 255, c.b / 255] : fallback;
}

// ---------------------------------------------------------------------------------------------- numbers, enums

/** `value` when it is a finite number, else `fallback`. */
export function finiteOr<T>(value: unknown, fallback: T): number | T {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** `value` when it is one of `allowed`, else `fallback`. */
export function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

// ---------------------------------------------------------------------------------------------- Python (X1)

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

// Characters beyond Latin-1 and Latin Extended-A that pdflatex's default UTF-8 input reads; any other one would stop
// the compile ("not set up for use with LaTeX"), so it becomes `?`.
const TEX_UNICODE_OK = new Set('–—‘’‚“”„…•€™‰†‡′″');

/**
 * Plain text for TeX: every special character (`\ { } $ & # ^ _ % ~`, and `< > |`, which OT1 fonts misprint) becomes
 * a command that prints it, common engineering symbols become math commands, line breaks become spaces and other
 * control characters are dropped, so no label can start a control sequence of its own. Characters pdflatex cannot
 * read without extra packages (CJK, emoji, most symbols) become `?`.
 */
export function texText(value: unknown): string {
  const s = typeof value === 'string' ? value : value == null ? '' : String(value);
  let out = '';
  for (const ch of s) {
    const mapped = TEX_CHARS[ch];
    if (mapped !== undefined) out += mapped;
    else if (ch === '\n' || ch === '\r' || ch === '\t') out += ' ';
    else {
      const c = ch.codePointAt(0) as number;
      if (c < 0x20 || (c >= 0x7f && c <= 0x9f) || (c >= 0xd800 && c <= 0xdfff)) continue;
      out += c > 0x17f && !TEX_UNICODE_OK.has(ch) ? '?' : ch;
    }
  }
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
 * Text for pdf-lib's standard Helvetica (WinAnsi): a few symbols spelled out, anything outside printable ASCII as
 * `?`. pdf-lib then encodes the string itself (hex string in the content stream), so nothing is spliced by hand.
 */
export function pdfText(value: unknown): string {
  const s = typeof value === 'string' ? value : value == null ? '' : String(value);
  return s
    .replace(/µ|μ/g, 'u')
    .replace(/—|–/g, '-')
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
