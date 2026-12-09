// "Type in terminal" (S5p, D101): a key press → the bytes a terminal sends (PuTTY-like, xterm sequences), or null
// when the key is not for the device (F1–F12 are the macros', Ctrl+Shift+C and Ctrl+Shift+V copy and paste, Meta and
// lone modifiers are the system's). Ctrl+C sends 0x03. Ctrl+Alt with a printable key is AltGr on Windows (`@` on a
// Norwegian keyboard is AltGr+2): the character as typed is sent. Framework-free; the page passes the KeyboardEvent.

import { LINE_END_BYTES, type LineEnd } from '../profiles';

export interface KeyLike {
  key: string;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  metaKey?: boolean;
}

export interface KeyOptions {
  /** What Enter sends (default CR, as PuTTY). */
  enter?: LineEnd;
  /** Backspace as DEL 0x7F (default, PuTTY and xterm) or BS 0x08. */
  backspace?: 'del' | 'bs';
  /** Cursor keys in application mode (`ESC O A`), as a device that sent `ESC[?1h` asks. */
  appCursor?: boolean;
}

const enc = new TextEncoder();
const bytes = (s: string) => enc.encode(s);

/** xterm's modifier parameter: 1 + Shift 1 + Alt 2 + Ctrl 4 (1 = none). */
const modParam = (k: KeyLike) => 1 + (k.shiftKey ? 1 : 0) + (k.altKey ? 2 : 0) + (k.ctrlKey ? 4 : 0);

const CURSOR: Readonly<Record<string, string>> = { ArrowUp: 'A', ArrowDown: 'B', ArrowRight: 'C', ArrowLeft: 'D', Home: 'H', End: 'F' };
const TILDE: Readonly<Record<string, number>> = { Insert: 2, Delete: 3, PageUp: 5, PageDown: 6 };
/** Ctrl with a symbol or digit, as xterm maps them. */
const CTRL_SYMBOL: Readonly<Record<string, number>> = {
  '@': 0, ' ': 0, '2': 0, '[': 0x1b, '3': 0x1b, '\\': 0x1c, '4': 0x1c, ']': 0x1d, '5': 0x1d, '^': 0x1e, '6': 0x1e,
  _: 0x1f, '-': 0x1f, '/': 0x1f, '7': 0x1f, '?': 0x7f, '8': 0x7f,
};

export function keyBytes(k: KeyLike, o: KeyOptions = {}): Uint8Array | null {
  if (k.metaKey) return null;
  const key = k.key;
  const alt = !!k.altKey, ctrl = !!k.ctrlKey;
  // one character (a code point; `key` of a printable key)
  if (key.length === 1 || (key.length === 2 && key.codePointAt(0)! > 0xffff)) {
    if (ctrl && alt) return bytes(key); // AltGr
    if (ctrl) {
      if (k.shiftKey && (key === 'C' || key === 'c' || key === 'V' || key === 'v')) return null;
      const c = key.toLowerCase().charCodeAt(0);
      let code = -1;
      if (c >= 97 && c <= 122) code = c - 96;
      else if (key in CTRL_SYMBOL) code = CTRL_SYMBOL[key];
      return code < 0 ? null : Uint8Array.of(code);
    }
    const b = bytes(key);
    if (!alt) return b;
    const out = new Uint8Array(b.length + 1);
    out[0] = 0x1b;
    out.set(b, 1);
    return out;
  }
  const m = modParam(k);
  switch (key) {
    case 'Enter':
      return bytes(alt ? `\x1b${LINE_END_BYTES[o.enter ?? 'cr']}` : LINE_END_BYTES[o.enter ?? 'cr']);
    case 'Backspace': {
      const b = o.backspace === 'bs' ? 0x08 : 0x7f;
      return alt ? Uint8Array.of(0x1b, b) : Uint8Array.of(ctrl ? b ^ 0x77 /* Ctrl+BS: the other one */ : b);
    }
    case 'Tab':
      return bytes(k.shiftKey ? '\x1b[Z' : '\t');
    case 'Escape':
      return Uint8Array.of(0x1b);
  }
  const cur = CURSOR[key];
  if (cur !== undefined) {
    if (m > 1) return bytes(`\x1b[1;${m}${cur}`);
    return bytes(o.appCursor ? `\x1bO${cur}` : `\x1b[${cur}`);
  }
  const t = TILDE[key];
  if (t !== undefined) return bytes(m > 1 ? `\x1b[${t};${m}~` : `\x1b[${t}~`);
  return null;
}
