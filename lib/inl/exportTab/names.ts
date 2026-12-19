/**
 * E1 (D90): the Export tab's file names. A pattern with the tokens `{session}`, `{source}`, `{chart}`, `{code}`,
 * `{preset}` and `{date}` (default `{session}_{source}_{chart}`) gives each file's stem; `safeStem` makes it a name
 * every system takes (no path separators, no characters Windows refuses, no control characters, no reserved device
 * names such as CON or LPT1, no dot or space at either end, at most 100 characters without splitting a character),
 * and `uniqueNames` keeps the names of one set (a ZIP, a batch) apart, ignoring case as Windows does (`_2`, `_3`, …).
 * K18 (BL497): a minus sign or en dash with its spaces becomes a plain hyphen (a pair's "A − B" is "A-B").
 * `zipPath` puts a file in its format's folder (`pdf/`, `svg/`, …) or at the top for a flat ZIP.
 * Part of the tab's shell (D95).
 */
import type { FormatId, ZipLayout } from './doc';

export const NAME_TOKENS = ['session', 'source', 'chart', 'code', 'preset', 'date'] as const;
export type NameToken = (typeof NAME_TOKENS)[number];
export type NameValues = Partial<Record<NameToken, string | number | null>>;

/** The longest stem (the extension and a `_NN` suffix come on top). */
export const STEM_MAX = 100;

const TOKEN = /\{([^{}]*)\}/g;

/** The tokens of `pattern` that are not known (shown beside the field); empty when the pattern is good. */
export function unknownTokens(pattern: string): string[] {
  const out: string[] = [];
  for (const m of pattern.matchAll(TOKEN)) if (!(NAME_TOKENS as readonly string[]).includes(m[1]) && !out.includes(m[1])) out.push(m[1]);
  return out;
}

/** `d` as a local ISO date (`2026-12-10`). */
export const localDate = (d: Date): string =>
  `${String(d.getFullYear()).padStart(4, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Windows' reserved device names (with or without an extension), the superscript-digit COM/LPT included.
const RESERVED = /^(con|prn|aux|nul|conin\$|conout\$|clock\$|com[0-9¹²³]|lpt[0-9¹²³])$/i;
// Controls, the characters Windows refuses, and the invisible ones (separators U+2028–9, zero widths and direction
// marks U+200B–F, embeddings U+202A–E, isolates U+2066–9, the BOM; built from their codes).
const cc = (a: number, b?: number): string => (b === undefined ? String.fromCharCode(a) : `${String.fromCharCode(a)}-${String.fromCharCode(b)}`);
const BAD = new RegExp(`[\\u0000-\\u001f\\u007f-\\u009f<>:"/\\\\|?*${cc(0x2028, 0x2029)}${cc(0x200b, 0x200f)}${cc(0x202a, 0x202e)}${cc(0x2066, 0x2069)}${cc(0xfeff)}]`, 'g');

/** `text` as a safe file stem (see the file's header); `fallback` when nothing is left. */
export function safeStem(text: string, fallback = 'figure'): string {
  // K18 (BL497): a pair's "A − B" (the minus sign, or an en dash, with its spaces) is written "A-B".
  let s = String(text).normalize('NFC').replace(/\s*[\u2212\u2013]\s*/g, '-').replace(BAD, '_').replace(/\s+/g, '_').replace(/_+/g, '_');
  s = s.replace(/^[._\-\s]+|[._\s]+$/g, '');
  if (s.length > STEM_MAX) {
    // Cut at a code point (never between a surrogate pair's halves), then tidy the end again.
    const cps = Array.from(s);
    let out = '';
    for (const c of cps) {
      if (out.length + c.length > STEM_MAX) break;
      out += c;
    }
    s = out.replace(/[._\s]+$/g, '');
  }
  if (!s) return fallback;
  const head = s.split('.')[0];
  return RESERVED.test(head) ? `_${s}` : s;
}

/** The stem of a file from `pattern` and the values (a missing or empty value leaves its token out). */
export function fileStem(pattern: string, values: NameValues, fallback = 'figure'): string {
  const filled = pattern.replace(TOKEN, (all, name: string) => {
    if (!(NAME_TOKENS as readonly string[]).includes(name)) return '';
    const v = values[name as NameToken];
    return v === null || v === undefined ? '' : safeStem(String(v), '');
  });
  return safeStem(filled, fallback);
}

/** A namer for one set: each call gives `stem.ext`, or `stem_2.ext`, `stem_3.ext`, … when the name (any case) is taken. */
export function uniqueNames(): (stem: string, ext: string) => string {
  const used = new Set<string>();
  return (stem: string, ext: string): string => {
    const e = ext.replace(/[^a-z0-9.]/gi, '').replace(/^\.+/, '');
    const base = safeStem(stem);
    const dot = e ? `.${e}` : '';
    let name = base + dot;
    for (let k = 2; used.has(name.toLowerCase()); k++) name = `${base}_${k}${dot}`;
    used.add(name.toLowerCase());
    return name;
  };
}

/** The folder of each format in a ZIP with folders. */
export const FORMAT_FOLDERS: Readonly<Record<FormatId, string>> = { pdf: 'pdf', svg: 'svg', png: 'png', jpg: 'jpg', python: 'python', tikz: 'tikz', csv: 'csv' };

/** A file's path in the ZIP. */
export const zipPath = (layout: ZipLayout, format: FormatId, fileName: string): string => (layout === 'flat' ? fileName : `${FORMAT_FOLDERS[format]}/${fileName}`);

/** The ZIP's own name. */
export const zipName = (session: string): string => `${safeStem(session, 'inl')}_figures.zip`;
