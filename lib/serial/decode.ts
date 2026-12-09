// Bytes to characters for the serial monitor (S2, D3). Framework-free; runs in the worker (S4) and in Node.
//
// The line splitter (lines.ts) handles printable ASCII inline and calls in here only for bytes over 0x7F (or while a
// UTF-8 sequence is open). Decoding is a byte state machine of our own rather than TextDecoder, because a byte that is
// not valid text must become a visible mark of its own bytes (D3: `⟨FF⟩`, never U+FFFD alone) and the splitter writes
// code points straight into the open line (D35). The UTF-8 rules are the WHATWG Encoding Standard's: the same bytes are
// valid characters as for TextDecoder, and each maximal invalid subpart (where TextDecoder emits one U+FFFD) becomes
// one mark holding its bytes, e.g. `⟨E2 82⟩`, `⟨FF⟩`.

export type TextEncodingName = 'utf-8' | 'latin1' | 'ascii';

/** `step` results below zero; zero and above are a complete code point. */
export const MORE = -1;
/** `bytes[0..count)` are a bad subpart; the byte just given belongs to it (already consumed). */
export const BAD = -2;
/** `bytes[0..count)` are a bad subpart; the byte just given is NOT part of it and must be given again. */
export const BAD_REPLAY = -3;

export const MARK_OPEN = 0x27e8; // ⟨
export const MARK_CLOSE = 0x27e9; // ⟩
/** Control Pictures: U+2400 + C0 code (␀ … ␟), and ␡ for DEL. */
export const CONTROL_PICTURES = 0x2400;
export const DEL_PICTURE = 0x2421;

const HEX = [48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 65, 66, 67, 68, 69, 70];

/** The streaming decoder for one source. Keeps an open UTF-8 sequence across chunks. */
export class ByteDecoder {
  encoding: TextEncodingName;
  /** Bytes of the open sequence, or of the bad subpart after BAD / BAD_REPLAY. */
  readonly bytes = new Uint8Array(4);
  count = 0;
  /** Continuation bytes still needed (UTF-8 only); nonzero means a sequence is open. */
  need = 0;
  private cp = 0;
  private lo = 0x80;
  private hi = 0xbf;

  constructor(encoding: TextEncodingName = 'utf-8') {
    this.encoding = encoding;
  }

  /** One byte (any value; ASCII is returned as is when no sequence is open). */
  step(b: number): number {
    if (this.encoding !== 'utf-8') {
      if (b < 0x80 || (this.encoding === 'latin1' && b >= 0xa0)) return b;
      this.bytes[0] = b;
      this.count = 1;
      return BAD; // ASCII: every byte over 0x7F; Latin-1: the C1 controls 0x80–0x9F
    }
    if (this.need === 0) {
      if (b < 0x80) return b;
      if (b >= 0xc2 && b <= 0xdf) {
        this.need = 1;
        this.cp = b & 0x1f;
      } else if (b >= 0xe0 && b <= 0xef) {
        if (b === 0xe0) this.lo = 0xa0;
        else if (b === 0xed) this.hi = 0x9f;
        this.need = 2;
        this.cp = b & 0x0f;
      } else if (b >= 0xf0 && b <= 0xf4) {
        if (b === 0xf0) this.lo = 0x90;
        else if (b === 0xf4) this.hi = 0x8f;
        this.need = 3;
        this.cp = b & 0x07;
      } else {
        this.bytes[0] = b;
        this.count = 1;
        return BAD;
      }
      this.bytes[0] = b;
      this.count = 1;
      return MORE;
    }
    if (b < this.lo || b > this.hi) {
      this.need = 0;
      this.lo = 0x80;
      this.hi = 0xbf;
      return BAD_REPLAY;
    }
    this.lo = 0x80;
    this.hi = 0xbf;
    this.cp = (this.cp << 6) | (b & 0x3f);
    this.bytes[this.count++] = b;
    if (--this.need === 0) {
      this.count = 0;
      return this.cp;
    }
    return MORE;
  }

  /** Ends an open sequence (end of stream, a pause, or an encoding change): returns how many bytes in `bytes` are a
   * bad subpart now (0 when none was open). */
  flush(): number {
    if (this.need === 0) return 0;
    this.need = 0;
    this.lo = 0x80;
    this.hi = 0xbf;
    return this.count;
  }

  reset(encoding: TextEncodingName = this.encoding): void {
    this.encoding = encoding;
    this.need = 0;
    this.count = 0;
    this.lo = 0x80;
    this.hi = 0xbf;
  }
}

/** Writes the mark `⟨B1 B2 …⟩` for `count` bytes into `out` at `at`; returns the number of code points written
 * (3 × count + 1). */
export function writeByteMark(bytes: ArrayLike<number>, count: number, out: Uint32Array, at: number): number {
  let p = at;
  out[p++] = MARK_OPEN;
  for (let k = 0; k < count; k++) {
    if (k > 0) out[p++] = 0x20;
    const b = bytes[k];
    out[p++] = HEX[b >> 4];
    out[p++] = HEX[b & 15];
  }
  out[p++] = MARK_CLOSE;
  return p - at;
}

/** The mark of a control character that is not interpreted (D3): ␀ … ␟ for C0, ␡ for DEL, `⟨1B⟩` for ESC (D3 names
 * it so), `⟨C2 85⟩`-style byte marks for C1 code points. Writes into `out` at `at`; returns the number written. */
export function writeControlMark(cp: number, out: Uint32Array, at: number): number {
  if (cp === 0x1b) return writeByteMark([0x1b], 1, out, at);
  if (cp < 0x20) {
    out[at] = CONTROL_PICTURES + cp;
    return 1;
  }
  if (cp === 0x7f) {
    out[at] = DEL_PICTURE;
    return 1;
  }
  // C1 (U+0080–U+009F): its UTF-8 bytes.
  return writeByteMark([0xc0 | (cp >> 6), 0x80 | (cp & 0x3f)], 2, out, at);
}

/** Longest mark in code points: a maximal bad subpart has at most 3 bytes, `⟨F0 9F 98⟩`. */
export const MAX_MARK = 10;

/** For tests and copying "as raw bytes": the bytes a decoded text stands for, marks turned back into their bytes and
 * control pictures into their controls. Text that only looks like a mark is read as one too, so this is exact only
 * where the caller knows the marks (by their style). */
export function bytesOfMarkedText(text: string): Uint8Array {
  const out: number[] = [];
  const enc = new TextEncoder();
  for (let i = 0; i < text.length; ) {
    const c = text.codePointAt(i)!;
    if (c === MARK_OPEN) {
      const close = text.indexOf('⟩', i);
      for (const h of text.slice(i + 1, close).split(' ')) out.push(parseInt(h, 16));
      i = close + 1;
      continue;
    }
    if (c >= CONTROL_PICTURES && c < CONTROL_PICTURES + 0x20) out.push(c - CONTROL_PICTURES);
    else if (c === DEL_PICTURE) out.push(0x7f);
    else for (const b of enc.encode(String.fromCodePoint(c))) out.push(b);
    i += c > 0xffff ? 2 : 1;
  }
  return Uint8Array.from(out);
}
