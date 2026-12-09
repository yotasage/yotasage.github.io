// The send bar's escapes (S5p, D100): text → bytes and bytes → the same escaped text, so that
// `encodeSend(escapeBytes(b)).bytes` equals `b` for any bytes. Escapes: `\r \n \t \\ \0 \e` (ESC), `\xHH` (one raw
// byte, so `\xFF` sends 0xFF, not its UTF-8 form), `\uHHHH` and `\u{H…}` (a code point as UTF-8; a surrogate pair
// written as two `\u` escapes is joined). Anything else after a backslash is an error with its place, so the field can
// mark it ("C:\temp" needs `\\` or Escapes off). Literal text is sent as UTF-8; a lone surrogate as U+FFFD, as
// TextEncoder does. Framework-free.

import { LINE_END_BYTES, type LineEnd } from '../profiles';

export type EscapeErrorCode =
  /** `\` followed by a letter that is no escape. */
  | 'unknown'
  /** `\x` without two hex digits. */
  | 'hex'
  /** `\u` without four hex digits or a closed `{…}`. */
  | 'unicode'
  /** `\u{…}` past U+10FFFF. */
  | 'range'
  /** A `\u` surrogate half without its other half. */
  | 'surrogate'
  /** A backslash at the very end. */
  | 'trailing';

export interface EscapeError {
  code: EscapeErrorCode;
  /** UTF-16 offsets in the text: [at, end) is the escape to mark. */
  at: number;
  end: number;
}

export type Encoded = { bytes: Uint8Array; error?: undefined } | { bytes?: undefined; error: EscapeError };

const hexVal = (c: number): number =>
  c >= 48 && c <= 57 ? c - 48 : c >= 65 && c <= 70 ? c - 55 : c >= 97 && c <= 102 ? c - 87 : -1;

/** Reads `n` hex digits at `i`; −1 when one is missing. */
function hexAt(s: string, i: number, n: number): number {
  if (i + n > s.length) return -1;
  let v = 0;
  for (let k = 0; k < n; k++) {
    const h = hexVal(s.charCodeAt(i + k));
    if (h < 0) return -1;
    v = v * 16 + h;
  }
  return v;
}

function putCodePoint(out: Uint8Array, o: number, cp: number): number {
  if (cp < 0x80) out[o++] = cp;
  else if (cp < 0x800) {
    out[o++] = 0xc0 | (cp >> 6);
    out[o++] = 0x80 | (cp & 63);
  } else if (cp < 0x10000) {
    out[o++] = 0xe0 | (cp >> 12);
    out[o++] = 0x80 | ((cp >> 6) & 63);
    out[o++] = 0x80 | (cp & 63);
  } else {
    out[o++] = 0xf0 | (cp >> 18);
    out[o++] = 0x80 | ((cp >> 12) & 63);
    out[o++] = 0x80 | ((cp >> 6) & 63);
    out[o++] = 0x80 | (cp & 63);
  }
  return o;
}

const SIMPLE: Readonly<Record<string, number>> = { r: 13, n: 10, t: 9, '\\': 92, '0': 0, e: 27 };

/** A `\u` escape at `i` (the backslash): [code point or −1, end offset]. */
function readU(s: string, i: number): [number, number] {
  if (s.charCodeAt(i + 2) === 123 /* { */) {
    let j = i + 3, v = 0;
    while (j < s.length && j < i + 10) {
      const c = s.charCodeAt(j);
      if (c === 125 /* } */) break;
      const h = hexVal(c);
      if (h < 0) return [-1, j + 1];
      v = v * 16 + h;
      j++;
    }
    if (j === i + 3 || s.charCodeAt(j) !== 125) return [-1, Math.min(j + 1, s.length)];
    return [v > 0x10ffff ? -2 : v, j + 1];
  }
  const v = hexAt(s, i + 2, 4);
  return [v, v < 0 ? Math.min(i + 6, s.length) : i + 6];
}

/**
 * The bytes to send for `text`: escapes read when `escapes` is on, then the line end. An error names the first bad
 * escape and nothing is sent.
 */
export function encodeSend(text: string, escapes = true, lineEnd: LineEnd = 'none'): Encoded {
  const n = text.length;
  const end = LINE_END_BYTES[lineEnd];
  const out = new Uint8Array(n * 3 + end.length);
  let o = 0;
  for (let i = 0; i < n; ) {
    const c = text.charCodeAt(i);
    if (c === 92 && escapes) {
      if (i + 1 >= n) return { error: { code: 'trailing', at: i, end: n } };
      const e = text[i + 1];
      const simple = SIMPLE[e];
      if (simple !== undefined) {
        out[o++] = simple;
        i += 2;
        continue;
      }
      if (e === 'x') {
        const v = hexAt(text, i + 2, 2);
        if (v < 0) return { error: { code: 'hex', at: i, end: Math.min(i + 4, n) } };
        out[o++] = v;
        i += 4;
        continue;
      }
      if (e === 'u') {
        let [cp, j] = readU(text, i);
        if (cp === -2) return { error: { code: 'range', at: i, end: j } };
        if (cp < 0) return { error: { code: 'unicode', at: i, end: j } };
        if (cp >= 0xdc00 && cp <= 0xdfff) return { error: { code: 'surrogate', at: i, end: j } };
        if (cp >= 0xd800 && cp <= 0xdbff) {
          const [lo, j2] = text.charCodeAt(j) === 92 && text[j + 1] === 'u' ? readU(text, j) : [-1, j];
          if (lo < 0xdc00 || lo > 0xdfff) return { error: { code: 'surrogate', at: i, end: j } };
          cp = 0x10000 + ((cp - 0xd800) << 10) + (lo - 0xdc00);
          j = j2;
        }
        o = putCodePoint(out, o, cp);
        i = j;
        continue;
      }
      const cp2 = text.codePointAt(i + 1) ?? 0;
      return { error: { code: 'unknown', at: i, end: i + (cp2 > 0xffff ? 3 : 2) } };
    }
    if (c < 0x80) {
      out[o++] = c;
      i++;
      continue;
    }
    let cp = c;
    if (c >= 0xd800 && c <= 0xdbff) {
      const d = text.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) {
        cp = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00);
        i++;
      } else cp = 0xfffd;
    } else if (c >= 0xdc00 && c <= 0xdfff) cp = 0xfffd;
    o = putCodePoint(out, o, cp);
    i++;
  }
  for (let k = 0; k < end.length; k++) out[o++] = end.charCodeAt(k);
  return { bytes: out.slice(0, o) };
}

const NAMED: Readonly<Record<number, string>> = { 13: '\\r', 10: '\\n', 9: '\\t', 92: '\\\\', 0: '\\0', 27: '\\e' };
const hex2 = (b: number) => (b < 16 ? '0' : '') + b.toString(16).toUpperCase();
const hex4 = (u: number) => u.toString(16).toUpperCase().padStart(4, '0');
/** Code points shown as an escape: controls, format characters (zero-width, BOM, bidi), line and paragraph
 * separators, private use and unassigned ones, so nothing invisible hides in the text. */
const HIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Co}\p{Cn}]/u;

function escapeCodePoint(cp: number): string {
  const named = NAMED[cp];
  if (named !== undefined) return named;
  if (cp < 0x20 || cp === 0x7f) return `\\x${hex2(cp)}`;
  const ch = String.fromCodePoint(cp);
  if (cp < 0x7f) return ch;
  if (!HIDDEN.test(ch)) return ch;
  return cp > 0xffff ? `\\u{${cp.toString(16).toUpperCase()}}` : `\\u${hex4(cp)}`;
}

/**
 * Bytes as escaped text that reads back to the same bytes: valid UTF-8 as its characters (hidden ones escaped), every
 * byte that is not part of valid UTF-8 (WHATWG's rules: no overlongs, surrogates or code points past U+10FFFF) as
 * `\xHH`.
 */
export function escapeBytes(b: Uint8Array): string {
  let out = '';
  let run = 0; // start of a run of plain printable ASCII
  const n = b.length;
  let i = 0;
  const flush = (to: number) => {
    for (let s = run; s < to; s += 8192) out += String.fromCharCode.apply(null, b.subarray(s, Math.min(to, s + 8192)) as unknown as number[]);
  };
  while (i < n) {
    const c = b[i];
    if (c >= 0x20 && c < 0x7f && c !== 92) {
      i++;
      continue;
    }
    flush(i);
    let cp = -1, len = 1;
    if (c < 0x80) cp = c;
    else if (c >= 0xc2 && c <= 0xdf) {
      if (i + 1 < n && (b[i + 1] & 0xc0) === 0x80) {
        cp = ((c & 31) << 6) | (b[i + 1] & 63);
        len = 2;
      }
    } else if (c >= 0xe0 && c <= 0xef) {
      const lo = c === 0xe0 ? 0xa0 : 0x80, hi = c === 0xed ? 0x9f : 0xbf;
      if (i + 2 < n && b[i + 1] >= lo && b[i + 1] <= hi && (b[i + 2] & 0xc0) === 0x80) {
        cp = ((c & 15) << 12) | ((b[i + 1] & 63) << 6) | (b[i + 2] & 63);
        len = 3;
      }
    } else if (c >= 0xf0 && c <= 0xf4) {
      const lo = c === 0xf0 ? 0x90 : 0x80, hi = c === 0xf4 ? 0x8f : 0xbf;
      if (i + 3 < n && b[i + 1] >= lo && b[i + 1] <= hi && (b[i + 2] & 0xc0) === 0x80 && (b[i + 3] & 0xc0) === 0x80) {
        cp = ((c & 7) << 18) | ((b[i + 1] & 63) << 12) | ((b[i + 2] & 63) << 6) | (b[i + 3] & 63);
        len = 4;
      }
    }
    out += cp < 0 ? `\\x${hex2(c)}` : escapeCodePoint(cp);
    i += len;
    run = i;
  }
  flush(n);
  return out;
}

/** A string (a line as the store holds it) as escaped text; a lone surrogate becomes `\uFFFD`, as it would be sent. */
export function escapeText(s: string): string {
  let out = '';
  let run = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0x20 && c < 0x7f && c !== 92) continue;
    if (i > run) out += s.slice(run, i);
    let cp = c;
    if (c >= 0xd800 && c <= 0xdbff) {
      const d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) {
        cp = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00);
        i++;
      } else cp = 0xfffd;
    } else if (c >= 0xdc00 && c <= 0xdfff) cp = 0xfffd;
    out += cp === 0xfffd && c !== 0xfffd ? '\\uFFFD' : escapeCodePoint(cp);
    run = i + 1;
  }
  return run === 0 ? s : out + s.slice(run);
}

/**
 * The send bar's default line end (ux.md): from the line ends the device sends (S2's detected `lineEnd`: 'lf', 'crlf',
 * 'cr', 'lfcr'), CRLF for a Raspberry Pi board (vendor 0x2E8A), else the profile's.
 */
export function defaultSendEnd(detected: string | null, fallback: LineEnd, usbVendorId?: number): LineEnd {
  if (usbVendorId === 0x2e8a) return 'crlf';
  switch (detected) {
    case 'lf':
      return 'lf';
    case 'crlf':
    case 'lfcr':
      return 'crlf';
    case 'cr':
      return 'cr';
    default:
      return fallback;
  }
}
