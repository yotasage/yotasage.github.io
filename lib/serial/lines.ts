// Bytes to lines for one source (S2, D3, D15, D32, D36). Framework-free; runs in the worker (S4).
//
// One pass over each chunk: printable ASCII is copied straight into the open line (the hot loop below); every other
// byte goes through `byte()`: UTF-8 / Latin-1 / ASCII decoding with D3 marks (decode.ts), escape sequences and SGR
// (ansi.ts), line ends, `\r` overwrite, backspace, tab, erase in line and the clear codes. The open line is a buffer of
// code points with a style id each, written at a cursor (so `\r` and backspace overwrite as a terminal does); closing
// it hands it to the store, which encodes it once. No allocation per byte or per line.
//
// Line ends (D15, D36): 'auto' (the default) takes LF, CRLF, LFCR or CR from the stream (`detected`, for the chip):
// an LF always ends a line; before any LF a CR followed by something else ends lines (CR mode), and an LF right after
// such a CR switches to CRLF; once an LF was seen, a lone CR moves the cursor to the line's start (overwrite). A fixed
// choice ends lines only at its own end and shows a stray LF as a mark (`␊`). A line's time is the receive time of the
// chunk with its first byte that puts something in the line (a character or a mark); escape sequences and the second
// byte of a two-byte line end do not start a line.

import {
  ESC_CONSUMED, ESC_CSI_DONE, ESC_DONE, ESC_GROUND, EscParser, Pen, type StyleTable,
} from './ansi';
import { BAD_REPLAY, ByteDecoder, MAX_MARK, MORE, writeByteMark, writeControlMark, type TextEncodingName } from './decode';
import { CLEAR, CUT, ERROR, GAP, MARKS, PAUSED, type LineStore } from './store';

export type LineEndMode = 'auto' | 'lf' | 'crlf' | 'lfcr' | 'cr';
export type DetectedLineEnd = 'lf' | 'crlf' | 'lfcr' | 'cr';

export interface LineOptions {
  encoding: TextEncodingName;
  lineEnd: LineEndMode;
  /** Close a line without an end after this many ms without bytes (D15); 0 = never. */
  pauseMs: number;
  /** Interpret escape sequences (else ESC shows as `⟨1B⟩` and the rest as text). */
  ansi: boolean;
  /** A lone CR moves to the line's start (else it shows as `␍`). */
  overwrite: boolean;
  /** Form feed, `ESC[2J` and `ESC[3J` add a "screen cleared" separator line (D32; else FF is a mark `␌` and the
   * sequences are dropped). */
  clearSeparator: boolean;
  /** Longest line in characters; a longer one is cut (flag CUT) and goes on in the next line. */
  maxLine: number;
}

export const MAX_LINE = 16384;

export const DEFAULT_LINE_OPTIONS: LineOptions = {
  encoding: 'utf-8',
  lineEnd: 'auto',
  pauseMs: 250,
  ansi: true,
  overwrite: true,
  clearSeparator: false,
  maxLine: MAX_LINE,
};

/** The open line as the view shows it at the bottom (D15's live partial line). */
export interface PartialLine {
  text: string;
  /** UTF-16 offsets and style ids, as LineStore.runs. */
  runAt: Uint16Array;
  runStyle: Uint16Array;
  time: number;
  flags: number;
}

const MODE_AUTO = 0, MODE_LF = 1, MODE_CRLF = 2, MODE_LFCR = 3, MODE_CR = 4;
const MODES: Record<LineEndMode, number> = { auto: MODE_AUTO, lf: MODE_LF, crlf: MODE_CRLF, lfcr: MODE_LFCR, cr: MODE_CR };

// What the previous byte did, for the two-byte line ends.
const PREV_NONE = 0;
/** An LF just ended a line. */
const PREV_LF = 1;
/** A CR moved to the line's start (LF-family modes). */
const PREV_CR = 2;
/** A CR just ended a line (CR mode). */
const PREV_CR_END = 3;

export class LineSplitter {
  readonly store: LineStore;
  readonly styles: StyleTable;
  options: LineOptions;
  /** The line end seen in the stream ('auto'), or null before the first. */
  detected: DetectedLineEnd | null = null;
  // Counters (for S5's error counters and the harness).
  bytes = 0;
  marks = 0;
  badBytes = 0;
  clears = 0;

  private readonly pen = new Pen();
  private readonly esc = new EscParser();
  private readonly dec: ByteDecoder;
  private mode: number;
  private max: number;
  private readonly cps: Uint32Array;
  private readonly sty: Uint16Array;
  private col = 0;
  private len = 0;
  private started = false;
  private startTime = 0;
  private lineFlags = 0;
  private nextFlags = 0;
  private style = 0;
  private markStyle = 0;
  private prev = PREV_NONE;
  /** A CR whose meaning waits for the next byte: auto before the first line end, or overwrite off. */
  private crWait = false;
  private crTime = 0;
  /** Auto: the last LF was followed by a CR; how many line ends in a row were LF CR. */
  private lfThenCr = false;
  private lfcrStreak = 0;
  /** Receive time of the last chunk. */
  lastTime = 0;

  constructor(store: LineStore, options: Partial<LineOptions> = {}) {
    this.store = store;
    this.styles = store.styles;
    this.options = { ...DEFAULT_LINE_OPTIONS, ...options };
    this.dec = new ByteDecoder(this.options.encoding);
    this.mode = MODES[this.options.lineEnd];
    this.max = clampLine(this.options.maxLine);
    this.cps = new Uint32Array(MAX_LINE + MAX_MARK + 2);
    this.sty = new Uint16Array(MAX_LINE + MAX_MARK + 2);
    this.markStyle = this.styles.marked(0);
  }

  /** Escape sequences dropped from the text so far. */
  get dropped(): number {
    return this.esc.dropped;
  }

  setOptions(options: Partial<LineOptions>): void {
    const next = { ...this.options, ...options };
    if (next.encoding !== this.options.encoding) {
      this.flushDecoder(this.lastTime);
      this.dec.reset(next.encoding);
    }
    if (!next.ansi && this.esc.state !== ESC_GROUND) this.esc.reset();
    if (next.lineEnd !== this.options.lineEnd) {
      this.mode = MODES[next.lineEnd];
      this.detected = null;
      this.prev = PREV_NONE;
    }
    this.options = next;
    this.max = clampLine(next.maxLine);
    if (this.crWait && next.overwrite && this.mode !== MODE_AUTO) this.crWait = false;
  }

  /** The next line gets the GAP flag (lines may be missing: a reconnect, an overrun). */
  markGap(): void {
    this.nextFlags |= GAP;
  }

  /** The open line (or else the next) gets the ERROR flag (a framing or parity error, a break). */
  markError(): void {
    if (this.started) this.lineFlags |= ERROR;
    else this.nextFlags |= ERROR;
  }

  /** One chunk as read, with its receive time (ms, D8). Closed lines go to the store at once. */
  push(bytes: Uint8Array, t: number): void {
    const n = bytes.length;
    this.bytes += n;
    this.lastTime = t;
    let i = 0;
    while (i < n) {
      let b = bytes[i];
      if (b >= 0x20 && b < 0x7f && !this.crWait && this.esc.state === ESC_GROUND && this.dec.need === 0) {
        // The hot loop: a run of printable ASCII.
        if (!this.started) {
          this.started = true;
          this.startTime = t;
        }
        this.prev = PREV_NONE;
        const cps = this.cps, sty = this.sty, s = this.style, max = this.max;
        let col = this.col, len = this.len;
        for (;;) {
          if (col >= max) {
            this.col = col;
            this.len = col > len ? col : len;
            this.cut(t);
            col = 0;
            len = 0;
          }
          cps[col] = b;
          sty[col] = s;
          col++;
          if (++i >= n) break;
          b = bytes[i];
          if (b < 0x20 || b >= 0x7f) break;
        }
        this.col = col;
        this.len = col > len ? col : len;
        continue;
      }
      this.byte(b, t);
      i++;
    }
  }

  /** When the pause will close the open line (ms on the chunks' clock), or Infinity. */
  pauseDue(): number {
    if (this.options.pauseMs <= 0) return Infinity;
    return this.len > 0 || this.crWait || this.dec.need > 0 ? this.lastTime + this.options.pauseMs : Infinity;
  }

  /** Closes the open line if the pause has passed by `now`; true when a line was closed. */
  idle(now: number): boolean {
    if (this.pauseDue() > now) {
      if (this.started && this.len === 0 && this.options.pauseMs > 0 && now - this.lastTime >= this.options.pauseMs) {
        this.started = false; // only escape sequences or a cleared line: the next byte starts it afresh
      }
      return false;
    }
    const before = this.store.end;
    this.endOfData(PAUSED);
    return this.store.end !== before;
  }

  /** End of the stream (the port closed): the open line is closed as by the pause. */
  flush(): void {
    this.endOfData(PAUSED);
    if (this.esc.state !== ESC_GROUND) {
      this.esc.reset();
      this.esc.dropped++;
    }
  }

  private endOfData(flags: number): void {
    const t = this.lastTime;
    if (this.crWait) this.resolveCr(t);
    this.flushDecoder(t);
    if (this.len > 0) this.close(t, flags);
    else this.started = false;
  }

  /** The open line, or null when it has no characters. */
  partial(): PartialLine | null {
    if (this.len === 0) return null;
    const units: number[] = [];
    const at: number[] = [];
    const st: number[] = [];
    let cur = 0;
    for (let k = 0; k < this.len; k++) {
      const s = this.sty[k];
      if (s !== cur) {
        at.push(units.length);
        st.push(s);
        cur = s;
      }
      const c = this.cps[k];
      if (c > 0xffff) units.push(0xd800 + ((c - 0x10000) >> 10), 0xdc00 + ((c - 0x10000) & 0x3ff));
      else units.push(c);
    }
    let text = '';
    for (let k = 0; k < units.length; k += 4096) text += String.fromCharCode.apply(null, units.slice(k, k + 4096));
    return { text, runAt: Uint16Array.from(at), runStyle: Uint16Array.from(st), time: this.startTime, flags: this.lineFlags };
  }

  // --- the slow path ---------------------------------------------------------------------------------------------

  private byte(b: number, t: number): void {
    if (this.crWait && b !== 0x0a && b !== 0x0d) this.resolveCr(t);
    if (this.esc.state !== ESC_GROUND) {
      const r = this.esc.step(b);
      if (r === ESC_CONSUMED || r === ESC_DONE) return;
      if (r === ESC_CSI_DONE) {
        this.csi(t);
        return;
      }
      // ESC_EXEC or ESC_REPLAY: the byte is handled as usual.
    }
    if (b >= 0x80 || this.dec.need > 0) {
      this.decode(b, t);
      return;
    }
    if (b >= 0x20 && b !== 0x7f) {
      this.prev = PREV_NONE;
      this.put(b, t);
      return;
    }
    switch (b) {
      case 0x0a:
        this.lf(t);
        return;
      case 0x0d:
        this.cr(t);
        return;
      case 0x1b:
        this.prev = PREV_NONE;
        if (this.options.ansi) this.esc.begin();
        else this.markControl(b, t);
        return;
      case 0x08:
        this.prev = PREV_NONE;
        if (this.col > 0) this.col--;
        return;
      case 0x09:
        this.prev = PREV_NONE;
        this.put(9, t);
        return;
      case 0x0c:
        this.prev = PREV_NONE;
        if (this.options.clearSeparator) this.clearScreen(t);
        else this.markControl(b, t);
        return;
      default:
        this.prev = PREV_NONE;
        this.markControl(b, t);
    }
  }

  private decode(b: number, t: number): void {
    const r = this.dec.step(b);
    if (r >= 0) {
      this.prev = PREV_NONE;
      if (r >= 0x80 && r < 0xa0) this.markControl(r, t);
      else this.put(r, t);
      return;
    }
    if (r === MORE) {
      this.prev = PREV_NONE;
      if (!this.started) {
        this.started = true;
        this.startTime = t;
      }
      return;
    }
    this.markBytes(this.dec.bytes, this.dec.count, t);
    if (r === BAD_REPLAY) this.byte(b, t);
  }

  private flushDecoder(t: number): void {
    const n = this.dec.flush();
    if (n > 0) this.markBytes(this.dec.bytes, n, t);
  }

  private lf(t: number): void {
    if (this.crWait) {
      // CR LF: in auto before the first end this is CRLF; with overwrite off the CR was part of the end.
      this.crWait = false;
      if (this.mode === MODE_AUTO) this.detected = 'crlf';
      if (this.mode !== MODE_CR) {
        this.close(t, 0);
        this.prev = PREV_LF;
        return;
      }
    }
    switch (this.mode) {
      case MODE_AUTO:
        if (this.prev === PREV_CR_END) {
          this.detected = 'crlf';
          this.prev = PREV_NONE;
          return;
        }
        if (this.prev === PREV_CR) this.detected = 'crlf';
        else {
          // LFCR only after two line ends in a row were LF CR (a progress bar's CR after an LF is not one).
          if (!this.lfThenCr) this.lfcrStreak = 0;
          if (this.lfcrStreak < 2) this.detected = 'lf';
        }
        this.lfThenCr = false;
        break;
      case MODE_CRLF:
        if (this.prev !== PREV_CR) {
          this.prev = PREV_NONE;
          this.markControl(0x0a, t);
          return;
        }
        break;
      case MODE_CR:
        this.prev = PREV_NONE;
        this.markControl(0x0a, t);
        return;
      default:
        break;
    }
    this.close(t, 0);
    this.prev = PREV_LF;
  }

  private cr(t: number): void {
    const auto = this.mode === MODE_AUTO;
    if (this.mode === MODE_CR || (auto && this.detected === 'cr')) {
      this.close(t, 0);
      this.prev = PREV_CR_END;
      return;
    }
    if (this.prev === PREV_LF && (this.mode === MODE_LFCR || this.mode === MODE_LF || (auto && this.detected !== 'crlf'))) {
      // LF CR: the CR is the end's second byte.
      if (auto) {
        this.lfThenCr = true;
        if (++this.lfcrStreak >= 2) this.detected = 'lfcr';
      }
      this.prev = PREV_NONE;
      return;
    }
    if (this.crWait) return; // CR CR: still waiting
    if (auto && this.detected === null) {
      this.crWait = true;
      this.crTime = t;
      if (this.options.overwrite) this.col = 0;
      this.prev = PREV_CR;
      return;
    }
    if (this.options.overwrite) {
      this.col = 0;
      this.prev = PREV_CR;
    } else {
      this.crWait = true;
      this.crTime = t;
      this.prev = PREV_CR;
    }
  }

  /** The byte after a waiting CR is neither CR nor LF. */
  private resolveCr(t: number): void {
    this.crWait = false;
    if (this.mode === MODE_AUTO && this.detected === null) {
      // A lone CR before any LF: the stream ends lines with CR.
      this.detected = 'cr';
      this.close(this.crTime, 0);
      this.prev = PREV_NONE;
      return;
    }
    this.markControl(0x0d, t);
    this.prev = PREV_NONE;
  }

  private csi(t: number): void {
    const e = this.esc;
    if (e.priv || e.intermediate) {
      e.dropped++;
      return;
    }
    switch (e.final) {
      case 0x6d: // m: SGR
        this.pen.apply(e.params, e.sub, e.count);
        this.style = this.styles.intern(this.pen.fg, this.pen.bg, this.pen.attrs);
        this.markStyle = this.styles.marked(this.style);
        return;
      case 0x4b: {
        // K: erase in line. 0: to the end; 1: from the start through the cursor (spaces); 2: the whole line.
        const p = e.param(0, 0);
        if (p === 0) {
          if (this.len > this.col) this.len = this.col;
        } else if (p === 1) {
          const end = Math.min(this.col + 1, this.len);
          for (let k = 0; k < end; k++) {
            this.cps[k] = 0x20;
            this.sty[k] = this.style;
          }
        } else if (p === 2) {
          this.len = 0;
          this.col = 0;
        } else e.dropped++;
        return;
      }
      case 0x4a: {
        // J: erase in display; 2 and 3 clear the screen (D32).
        const p = e.param(0, 0);
        if ((p === 2 || p === 3) && this.options.clearSeparator) this.clearScreen(t);
        else e.dropped++;
        return;
      }
      default:
        e.dropped++;
    }
  }

  private clearScreen(t: number): void {
    if (this.len > 0) this.close(t, 0);
    else this.started = false;
    this.store.appendCodes(this.cps, this.sty, 0, t, t, CLEAR | this.nextFlags);
    this.nextFlags = 0;
    this.clears++;
  }

  // --- writing into the open line --------------------------------------------------------------------------------

  private put(cp: number, t: number): void {
    if (!this.started) {
      this.started = true;
      this.startTime = t;
    }
    if (this.col >= this.max) this.cut(t);
    const col = this.col;
    this.cps[col] = cp;
    this.sty[col] = this.style;
    this.col = col + 1;
    if (col + 1 > this.len) this.len = col + 1;
  }

  private room(n: number, t: number): void {
    if (!this.started) {
      this.started = true;
      this.startTime = t;
    }
    if (this.col + n > this.max) this.cut(t);
  }

  private wrote(n: number): void {
    const s = this.markStyle, end = this.col + n;
    for (let k = this.col; k < end; k++) this.sty[k] = s;
    this.col = end;
    if (end > this.len) this.len = end;
    this.lineFlags |= MARKS;
    this.marks++;
  }

  private markControl(cp: number, t: number): void {
    this.room(7, t);
    this.wrote(writeControlMark(cp, this.cps, this.col));
  }

  private markBytes(bytes: Uint8Array, count: number, t: number): void {
    this.badBytes += count;
    this.room(count * 3 + 1, t);
    this.wrote(writeByteMark(bytes, count, this.cps, this.col));
  }

  private cut(t: number): void {
    this.close(t, CUT);
    this.started = true;
    this.startTime = t;
  }

  private close(t: number, flags: number): void {
    const start = this.started ? this.startTime : t;
    this.store.appendCodes(this.cps, this.sty, this.len, start, t, this.lineFlags | this.nextFlags | flags);
    this.len = 0;
    this.col = 0;
    this.started = false;
    this.lineFlags = 0;
    this.nextFlags = 0;
  }
}

function clampLine(n: number): number {
  return Math.max(16, Math.min(MAX_LINE, Math.floor(n) || MAX_LINE));
}
