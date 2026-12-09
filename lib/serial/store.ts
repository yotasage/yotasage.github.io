// The line store of one source (S2, D8, D31, D35). Framework-free; lives in the worker (S4).
//
// Lines are numbered from 0 for the life of the store; numbers never change when old lines are dropped. They are kept
// in blocks of BLOCK_LINES (4096) lines: block k holds lines k·4096 … k·4096+4095, so finding a line is one division.
// A block holds the lines' text as UTF-8, each line followed by '\n' (no stored line contains a raw LF or CR: those
// are line ends or D3 marks), so a run of lines decodes to one string with TextDecoder and search runs over whole
// blocks (find.ts). Per line: the byte offset of its text, the PC receive time of the chunk that carried its first byte
// (ms on the clock of D8), the time to its end (Float32 ms), flags, and its style runs (UTF-16 offset in the line,
// style id from the StyleTable); a line in the default style has no runs. Device times (D8's optional second time)
// are allocated per block on first use.
//
// The limits (D31) are a line count and a text byte count (UTF-8 bytes with the '\n' of each line), the oldest lines
// dropped first; memory is about 22 bytes a line plus the text (notes-S2.md has the measured numbers).

import { StyleTable } from './ansi';

export const BLOCK_LINES = 4096;

// Line flags (Uint16).
/** The visitor's bookmark (ux.md). */
export const BOOKMARK = 1;
/** Lines may be missing before this one (a reconnect, an overrun). */
export const GAP = 2;
/** The line holds D3 marks (control characters or bytes that are not text). */
export const MARKS = 4;
/** Closed by the pause (D15), without a line end. */
export const PAUSED = 8;
/** Closed at the longest line; the text goes on in the next line. */
export const CUT = 16;
/** A "screen cleared" separator (D32); its text is empty. */
export const CLEAR = 32;
/** Sent by the page (an echo of the send bar). */
export const SENT = 64;
/** A note of the tool's own (connected, disconnected, …). */
export const NOTE = 128;
/** The text has characters outside ASCII (set by the store). */
export const WIDE = 256;
/** An error came with the line (framing, parity, break). */
export const ERROR = 512;

export interface StoreLimits {
  /** Most lines kept. */
  lines: number;
  /** Most text bytes kept (UTF-8, with one '\n' per line). */
  bytes: number;
}

export const DEFAULT_LIMITS: StoreLimits = { lines: 1_000_000, bytes: 256 * 1024 * 1024 };

/** One block of lines. Read-only outside the store (find.ts scans it). */
export class Block {
  /** Lines in the block so far. */
  count = 0;
  text: Uint8Array;
  /** Byte offset of line i's text; start[i + 1] − 1 is its '\n'. */
  readonly start = new Uint32Array(BLOCK_LINES + 1);
  readonly time = new Float64Array(BLOCK_LINES);
  readonly span = new Float32Array(BLOCK_LINES);
  readonly flags = new Uint16Array(BLOCK_LINES);
  /** Runs of line i are runFirst[i] … runFirst[i + 1] − 1. */
  readonly runFirst = new Uint32Array(BLOCK_LINES + 1);
  runAt: Uint16Array;
  runStyle: Uint16Array;
  dev: Float64Array | null = null;
  /** Lines with the WIDE flag. */
  wide = 0;

  constructor(readonly no: number, textCapacity: number, runCapacity: number) {
    this.text = new Uint8Array(textCapacity);
    this.runAt = new Uint16Array(runCapacity);
    this.runStyle = new Uint16Array(runCapacity);
  }

  /** First line number in the block. */
  get base(): number {
    return this.no * BLOCK_LINES;
  }
}

const utf8 = new TextDecoder('utf-8');
const EMPTY_U16 = new Uint16Array(0);

export interface LineRuns {
  /** UTF-16 offsets where a style starts. */
  at: Uint16Array;
  /** The style from there to the next run (0 = default). */
  style: Uint16Array;
}

export class LineStore {
  readonly styles: StyleTable;
  limits: StoreLimits;
  /** Oldest kept line. */
  first = 0;
  /** Number of the next line (= lines ever added). */
  end = 0;
  /** Text bytes of the kept lines. */
  bytes = 0;
  private blocks: (Block | null)[] = [];
  private head = 0;
  private codeScratch = new Uint32Array(256);
  private styleScratch = new Uint16Array(256);

  constructor(limits: Partial<StoreLimits> = {}, styles: StyleTable = new StyleTable()) {
    this.styles = styles;
    this.limits = { ...DEFAULT_LIMITS, ...limits };
  }

  get size(): number {
    return this.end - this.first;
  }

  /** Lines dropped by the limits or Clear. */
  get dropped(): number {
    return this.first;
  }

  setLimits(limits: Partial<StoreLimits>): void {
    this.limits = { ...this.limits, ...limits };
    this.enforce();
  }

  has(n: number): boolean {
    return n >= this.first && n < this.end;
  }

  /** The block holding line n (which must be kept). */
  blockOf(n: number): Block {
    return this.blocks[this.head + Math.floor(n / BLOCK_LINES) - this.blocks[this.head]!.no]!;
  }

  // --- adding lines ------------------------------------------------------------------------------------------------

  private tail(): Block {
    const last = this.blocks.length > 0 ? this.blocks[this.blocks.length - 1] : null;
    if (last && last.count < BLOCK_LINES) return last;
    // Size the new block after the last full one (+1/8), so it rarely grows and is rarely trimmed.
    const textCap = last ? Math.max(4096, last.start[last.count] + (last.start[last.count] >> 3)) : 65536;
    const runCap = last ? Math.max(64, last.runFirst[last.count] + (last.runFirst[last.count] >> 3)) : 256;
    const b = new Block(Math.floor(this.end / BLOCK_LINES), textCap, runCap);
    if (this.blocks.length === this.head) {
      this.blocks.length = 0;
      this.head = 0;
    }
    this.blocks.push(b);
    return b;
  }

  /**
   * Adds a line from code points `cps[0..len)` with their style ids `sty[0..len)`. `time` is the PC receive time of the
   * chunk with the line's first byte, `endTime` that of its end; returns the line's number. The line splitter's path.
   */
  appendCodes(cps: Uint32Array, sty: Uint16Array, len: number, time: number, endTime: number, flags: number): number {
    const b = this.tail();
    const i = b.count;
    let p = b.start[i];
    if (p + len * 4 + 1 > b.text.length) {
      const t = new Uint8Array(Math.max(b.text.length * 2, p + len * 4 + 1));
      t.set(b.text.subarray(0, p));
      b.text = t;
    }
    let r = b.runFirst[i];
    if (r + len > b.runAt.length) this.growRuns(b, r + len);
    const text = b.text, runAt = b.runAt, runStyle = b.runStyle;
    let u16 = 0, cur = 0, wide = 0;
    for (let k = 0; k < len; k++) {
      const c = cps[k];
      const s = sty[k];
      if (s !== cur) {
        runAt[r] = u16;
        runStyle[r] = s;
        r++;
        cur = s;
      }
      if (c < 0x80) {
        text[p++] = c;
        u16++;
      } else {
        wide = 1;
        if (c < 0x800) {
          text[p++] = 0xc0 | (c >> 6);
          text[p++] = 0x80 | (c & 0x3f);
          u16++;
        } else if (c < 0x10000) {
          text[p++] = 0xe0 | (c >> 12);
          text[p++] = 0x80 | ((c >> 6) & 0x3f);
          text[p++] = 0x80 | (c & 0x3f);
          u16++;
        } else {
          text[p++] = 0xf0 | (c >> 18);
          text[p++] = 0x80 | ((c >> 12) & 0x3f);
          text[p++] = 0x80 | ((c >> 6) & 0x3f);
          text[p++] = 0x80 | (c & 0x3f);
          u16 += 2;
        }
      }
    }
    text[p++] = 0x0a;
    if (wide) {
      flags |= WIDE;
      b.wide++;
    } else flags &= ~WIDE;
    b.time[i] = time;
    b.span[i] = endTime - time;
    b.flags[i] = flags;
    b.start[i + 1] = p;
    b.runFirst[i + 1] = r;
    if (b.dev) b.dev[i] = NaN;
    b.count = i + 1;
    this.bytes += p - b.start[i];
    if (b.count === BLOCK_LINES) this.trim(b);
    const n = this.end++;
    if (this.end - this.first > this.limits.lines || this.bytes > this.limits.bytes) this.enforce();
    return n;
  }

  /** Adds a line of plain text (a sent line, a note): controls become D3 marks so the text stays one line. */
  appendText(text: string, time: number, flags = 0, style = 0): number {
    const max = text.length * 4 + 8;
    if (this.codeScratch.length < max) {
      this.codeScratch = new Uint32Array(max);
      this.styleScratch = new Uint16Array(max);
    }
    const cps = this.codeScratch, sty = this.styleScratch;
    const markStyle = this.styles.marked(style);
    let n = 0;
    for (let i = 0; i < text.length; ) {
      const c = text.codePointAt(i)!;
      i += c > 0xffff ? 2 : 1;
      if ((c < 0x20 && c !== 9) || c === 0x7f) {
        cps[n] = c === 0x7f ? 0x2421 : 0x2400 + c;
        sty[n++] = markStyle;
        flags |= MARKS;
      } else {
        cps[n] = c;
        sty[n++] = style;
      }
    }
    return this.appendCodes(cps, sty, n, time, time, flags);
  }

  private growRuns(b: Block, need: number): void {
    const n = Math.max(b.runAt.length * 2, need);
    const a = new Uint16Array(n), s = new Uint16Array(n);
    a.set(b.runAt);
    s.set(b.runStyle);
    b.runAt = a;
    b.runStyle = s;
  }

  /** A full block gives back its spare capacity. */
  private trim(b: Block): void {
    const used = b.start[b.count];
    if (b.text.length - used > (used >> 4) + 256) b.text = b.text.slice(0, used);
    const runs = b.runFirst[b.count];
    if (b.runAt.length - runs > (runs >> 4) + 16) {
      b.runAt = b.runAt.slice(0, runs);
      b.runStyle = b.runStyle.slice(0, runs);
    }
  }

  // --- dropping ----------------------------------------------------------------------------------------------------

  private enforce(): void {
    if (this.end - this.first > this.limits.lines) this.dropTo(this.end - Math.max(0, Math.floor(this.limits.lines)));
    while (this.bytes > this.limits.bytes && this.first < this.end) {
      // Drop whole stretches within a block at a time.
      const b = this.blockOf(this.first);
      const i = this.first - b.base;
      let k = i;
      let over = this.bytes - this.limits.bytes;
      while (k < b.count && over > 0) {
        over -= b.start[k + 1] - b.start[k];
        k++;
      }
      this.dropTo(b.base + k);
    }
  }

  /** Drops every line before `n`. */
  private dropTo(n: number): void {
    n = Math.min(n, this.end);
    while (this.first < n) {
      const b = this.blockOf(this.first);
      const i = this.first - b.base;
      const k = Math.min(b.count, n - b.base);
      this.bytes -= b.start[k] - b.start[i];
      for (let j = i; j < k; j++) if (b.flags[j] & WIDE) b.wide--;
      this.first = b.base + k;
      if (k === BLOCK_LINES) {
        this.blocks[this.head++] = null;
        if (this.head > 64 && this.head * 2 > this.blocks.length) {
          this.blocks = this.blocks.slice(this.head);
          this.head = 0;
        }
      } else break;
    }
  }

  /** Drops every line (the Clear button); numbers go on from `end`. */
  clear(): void {
    this.dropTo(this.end);
  }

  // --- reading -----------------------------------------------------------------------------------------------------

  text(n: number): string {
    const b = this.blockOf(n);
    const i = n - b.base;
    return utf8.decode(b.text.subarray(b.start[i], b.start[i + 1] - 1));
  }

  /** UTF-8 bytes of line n's text (without its '\n'). */
  byteLength(n: number): number {
    const b = this.blockOf(n);
    const i = n - b.base;
    return b.start[i + 1] - b.start[i] - 1;
  }

  /** Lines [from, to) joined with '\n' (a selection's copy; one decode per block). */
  textRange(from: number, to: number): string {
    from = Math.max(from, this.first);
    to = Math.min(to, this.end);
    if (to <= from) return '';
    const parts: string[] = [];
    for (let n = from; n < to; ) {
      const b = this.blockOf(n);
      const i = n - b.base;
      const k = Math.min(b.count, to - b.base);
      parts.push(utf8.decode(b.text.subarray(b.start[i], b.start[k])));
      n = b.base + k;
    }
    const s = parts.length === 1 ? parts[0] : parts.join('');
    return s.slice(0, -1);
  }

  time(n: number): number {
    const b = this.blockOf(n);
    return b.time[n - b.base];
  }

  endTime(n: number): number {
    const b = this.blockOf(n);
    return b.time[n - b.base] + b.span[n - b.base];
  }

  /** The oldest kept line's time (D31: the status line shows it once lines were dropped); NaN when empty. */
  oldestTime(): number {
    return this.first < this.end ? this.time(this.first) : NaN;
  }

  flags(n: number): number {
    const b = this.blockOf(n);
    return b.flags[n - b.base];
  }

  setFlags(n: number, mask: number, on: boolean): void {
    const b = this.blockOf(n);
    const i = n - b.base;
    b.flags[i] = on ? b.flags[i] | mask : b.flags[i] & ~mask;
  }

  /** The next kept line at or after `from` (dir 1) or at or before it (dir −1) with any of `mask`; −1 if none. */
  findFlag(from: number, mask: number, dir: 1 | -1): number {
    if (dir > 0) {
      for (let n = Math.max(from, this.first); n < this.end; ) {
        const b = this.blockOf(n);
        const f = b.flags;
        for (let i = n - b.base; i < b.count; i++) if (f[i] & mask) return b.base + i;
        n = b.base + b.count;
      }
    } else {
      for (let n = Math.min(from, this.end - 1); n >= this.first; ) {
        const b = this.blockOf(n);
        const f = b.flags;
        const lo = Math.max(0, this.first - b.base);
        for (let i = n - b.base; i >= lo; i--) if (f[i] & mask) return b.base + i;
        n = b.base - 1;
      }
    }
    return -1;
  }

  /** D8's device time of line n (set by a logger's rule); NaN when none. */
  deviceTime(n: number): number {
    const b = this.blockOf(n);
    return b.dev ? b.dev[n - b.base] : NaN;
  }

  setDeviceTime(n: number, t: number): void {
    const b = this.blockOf(n);
    if (!b.dev) {
      b.dev = new Float64Array(BLOCK_LINES);
      b.dev.fill(NaN);
    }
    b.dev[n - b.base] = t;
  }

  /** Style runs of line n (views into the store: read them before the next append). */
  runs(n: number): LineRuns {
    const b = this.blockOf(n);
    const i = n - b.base;
    const r0 = b.runFirst[i], r1 = b.runFirst[i + 1];
    if (r0 === r1) return { at: EMPTY_U16, style: EMPTY_U16 };
    return { at: b.runAt.subarray(r0, r1), style: b.runStyle.subarray(r0, r1) };
  }

  /** Memory held by the store's typed arrays, in bytes (for the status line and the bench). */
  memory(): number {
    let m = 0;
    for (let k = this.head; k < this.blocks.length; k++) {
      const b = this.blocks[k]!;
      m += b.text.byteLength + b.runAt.byteLength + b.runStyle.byteLength + (b.dev ? b.dev.byteLength : 0);
      m += (BLOCK_LINES + 1) * 8 + BLOCK_LINES * 14;
    }
    return m;
  }
}
