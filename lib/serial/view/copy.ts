// Copying from the terminal view and saving it (S2b, ux.md, D28, D76). Framework-free: runs on the page over the rows
// it holds, or in the worker over the whole store (a long selection, "Save the terminal").
//
// A copy is the selected text, lines joined by the chosen line end, optionally with each line's time (a D8 form, see
// time.ts) and its direction mark (`▸ ` sent, `· ` note). D3 marks (runs whose style has the MARK attribute) are
// copied as shown (`␍`, `⟨FF⟩`), left out, or as escapes the send bar reads back (`\r`, `\n`, `\t`, `\xHH`, with every
// other backslash doubled). A "screen cleared" line (D32) and a gap (lines may be missing before a line) get words
// when the options give them. With plain options over a LineStore, a selection is copied with one TextDecoder call per
// block (`textRange`). Rows not loaded in a page mirror are left out and counted (`missing`).
//
// "Save the terminal" (D28) is `TextSave`: the whole store, a range or a filtered view's lines, with a header, built in
// slices with a deadline (find.ts's `runSliced` drives it) into string parts for a Blob.

import { MARK } from '../ansi';
import type { Progress } from '../find';
import { BLOCK_LINES, CLEAR, GAP, MARKS, NOTE, SENT } from '../store';
import type { RowList } from './select';
import type { RowSource } from './source';
import { TimeFormatter, type TimeStyle } from './time';

export type MarkCopy = 'shown' | 'hidden' | 'escapes';

export interface CopyOptions {
  /** Times before each line (default none). */
  time?: TimeStyle | TimeFormatter;
  /** D3 marks (default 'shown'). */
  marks?: MarkCopy;
  /** Line end (default '\n'). */
  eol?: '\n' | '\r\n';
  /** `▸ ` and `· ` before sent lines and notes (default false). */
  direction?: boolean;
  /** Style attributes (StyleTable.attrs): needed for marks 'hidden' and 'escapes'. */
  attrs?: ArrayLike<number>;
  /** Text of a "screen cleared" line (default: its empty text). */
  clearText?: string;
  /** A line written before a line with GAP (ms between the line before's end and its start; NaN if unknown). */
  gapText?: (ms: number) => string;
}

export interface Range {
  sLine: number;
  sCol: number;
  eLine: number;
  eCol: number;
}

export interface CopyResult {
  text: string;
  /** Lines written. */
  lines: number;
  /** Lines in the range that were not loaded (left out). */
  missing: number;
}

/** English words for a save (the page passes its own language's). */
export const SAVE_WORDS = {
  clearText: '--- screen cleared ---',
  gapText: (ms: number) => (ms === ms ? `--- lines may be missing here (${(ms / 1000).toFixed(1)} s) ---` : '--- lines may be missing here ---'),
};

interface TextRangeSource {
  textRange?(from: number, to: number): string;
}

/** The text of a selection (or any range). `rows`: a filtered view's lines (hidden lines are not copied). */
export function copyRange(src: RowSource, r: Range, o: CopyOptions = {}, rows?: RowList): CopyResult {
  if (r.sLine < 0 || r.eLine < r.sLine) return { text: '', lines: 0, missing: 0 };
  const lo = Math.max(r.sLine, src.dropped), hi = Math.min(r.eLine, src.dropped + src.size - 1);
  if (hi < lo) return { text: '', lines: 0, missing: 0 };
  const sCol = r.sLine < lo ? 0 : r.sCol;
  const eCol = r.eLine > hi ? 0x7fffffff : r.eCol;
  const tr = (src as TextRangeSource).textRange;
  const fmt = timeOf(o.time);
  const plain = !rows && !fmt && !o.direction && (o.eol ?? '\n') === '\n' && (o.marks ?? 'shown') === 'shown' &&
    o.clearText === undefined && !o.gapText;
  if (plain && typeof tr === 'function' && allLoaded(src, lo, hi)) {
    const s = tr.call(src, lo, hi + 1);
    const nl = s.indexOf('\n');
    const firstLen = nl < 0 ? s.length : nl;
    const lastStart = s.lastIndexOf('\n') + 1;
    const end = lastStart + Math.min(eCol, s.length - lastStart);
    return { text: s.slice(Math.min(sCol, firstLen), end), lines: hi - lo + 1, missing: 0 };
  }
  const w = new LineWriter(src, o, fmt, !rows);
  const out: string[] = [];
  let missing = 0;
  const emit = (n: number) => {
    if (!src.has(n)) {
      missing++;
      return;
    }
    w.line(n, n === lo ? sCol : 0, n === hi ? eCol : 0x7fffffff, out);
  };
  if (rows) {
    for (let i = rows.lowerBound(lo); i < rows.length; i++) {
      const n = rows.at(i);
      if (n > hi) break;
      emit(n);
    }
  } else for (let n = lo; n <= hi; n++) emit(n);
  return { text: out.join(w.eol), lines: out.length, missing };
}

/**
 * copyRange in steps (S5c1, D141): the same text, written a stretch of lines at a time, so a long selection over a
 * page mirror can fetch the rows it does not hold between steps (copyLong.ts). `nextLine()` is the next line to write
 * (−1 when done); `step(upTo)` writes the lines up to `upTo` (inclusive). A line not at hand is counted in `lost` when
 * the store dropped it meanwhile, else in `missing`.
 */
export class RangeCopy {
  readonly out: string[] = [];
  missing = 0;
  lost = 0;
  /** Lines dealt with so far (written, lost or missing; gap lines not counted). */
  done = 0;
  /** Lines of the range (a filtered view's: those it shows), counted when made. */
  readonly total: number;
  readonly lo: number;
  readonly hi: number;
  private next: number;
  private readonly sCol: number;
  private readonly eCol: number;
  private readonly w: LineWriter;

  constructor(private readonly src: RowSource, r: Range, o: CopyOptions = {}, private readonly rows?: RowList) {
    this.lo = Math.max(r.sLine, src.dropped);
    this.hi = Math.min(r.eLine, src.dropped + src.size - 1);
    this.sCol = r.sLine < this.lo ? 0 : r.sCol;
    this.eCol = r.eLine > this.hi ? 0x7fffffff : r.eCol;
    this.next = r.sLine < 0 || this.hi < this.lo ? this.hi + 1 : this.lo;
    this.w = new LineWriter(src, o, timeOf(o.time), false);
    this.total = this.next > this.hi ? 0 : rows ? Math.max(0, rows.lowerBound(this.hi + 1) - rows.lowerBound(this.lo)) : this.hi - this.lo + 1;
  }

  /** The next line to write, or −1 when every line is written. */
  nextLine(): number {
    if (this.next > this.hi) return -1;
    const rows = this.rows;
    if (!rows) return this.next;
    const i = rows.lowerBound(this.next);
    const n = i < rows.length ? rows.at(i) : Infinity;
    return n > this.hi ? -1 : n;
  }

  step(upTo: number): void {
    const src = this.src, rows = this.rows, stop = Math.min(upTo, this.hi);
    const one = (n: number) => {
      this.done++;
      if (src.has(n)) this.w.line(n, n === this.lo ? this.sCol : 0, n === this.hi ? this.eCol : 0x7fffffff, this.out);
      else if (n < src.dropped) this.lost++;
      else this.missing++;
    };
    if (rows) {
      for (let i = rows.lowerBound(this.next); i < rows.length; i++) {
        const n = rows.at(i);
        if (n > stop) break;
        one(n);
      }
    } else for (let n = this.next; n <= stop; n++) one(n);
    if (stop + 1 > this.next) this.next = stop + 1;
  }

  result(): CopyResult & { lost: number } {
    return { text: this.out.join(this.w.eol), lines: this.out.length, missing: this.missing, lost: this.lost };
  }
}

function allLoaded(src: RowSource, lo: number, hi: number): boolean {
  return src.has(lo) && src.has(hi);
}

function timeOf(t: TimeStyle | TimeFormatter | undefined): TimeFormatter | null {
  if (!t) return null;
  const f = t instanceof TimeFormatter ? t : new TimeFormatter(t);
  return f.form === 'off' ? null : f;
}

/** Writes lines as copied text (shared by copyRange and TextSave). */
class LineWriter {
  readonly eol: string;
  private readonly marks: MarkCopy;
  private readonly attrs: ArrayLike<number> | null;
  private prev = -1;
  // Lines read ahead with one textRange call per block (sequential reads of a LineStore).
  private readonly range: ((from: number, to: number) => string) | null;
  private cache: string[] = [];
  private cacheLo = 0;

  constructor(private readonly src: RowSource, private readonly o: CopyOptions, private readonly fmt: TimeFormatter | null,
    sequential = false) {
    this.eol = o.eol ?? '\n';
    this.marks = o.marks ?? 'shown';
    this.attrs = o.attrs ?? null;
    const tr = (src as TextRangeSource).textRange;
    this.range = sequential && typeof tr === 'function' ? tr.bind(src) : null;
  }

  private text(n: number): string {
    if (!this.range) return this.src.text(n);
    let i = n - this.cacheLo;
    if (i < 0 || i >= this.cache.length) {
      const end = Math.min(this.src.dropped + this.src.size, (Math.floor(n / BLOCK_LINES) + 1) * BLOCK_LINES);
      this.cache = this.range(n, end).split('\n');
      this.cacheLo = n;
      i = 0;
    }
    return this.cache[i];
  }

  /** Pushes line n's part [from, to) (and its gap line) to out. */
  line(n: number, from: number, to: number, out: string[]): void {
    const src = this.src, o = this.o;
    const f = src.flags(n);
    if (f & GAP && o.gapText) {
      out.push(o.gapText(src.has(n - 1) ? src.time(n) - src.endTime(n - 1) : NaN));
    }
    let text: string;
    if (f & CLEAR && o.clearText !== undefined) text = o.clearText;
    else {
      text = this.text(n);
      if (from > 0 || to < text.length) text = text.slice(Math.min(from, text.length), Math.min(to, text.length));
      if (this.marks !== 'shown') text = this.convert(n, f, text, from);
    }
    let head = '';
    if (this.fmt) head = `${this.fmt.row(src, n, this.prev)} `;
    if (o.direction) head += f & SENT ? '▸ ' : f & NOTE ? '· ' : '';
    this.prev = n;
    out.push(head ? head + text : text);
  }

  /** Marks left out or as escapes; `text` is the line's part starting at column `from`. */
  private convert(n: number, f: number, text: string, from: number): string {
    const esc = this.marks === 'escapes';
    if (!(f & MARKS) || !this.attrs) return esc && text.includes('\\') ? text.replace(/\\/g, '\\\\') : text;
    const r = this.src.runs(n), attrs = this.attrs;
    const at = r.at, st = r.style, len = text.length, to = from + len;
    let out = '';
    let i = 0;
    // The run holding `from`.
    while (i + 1 < at.length && at[i + 1] <= from) i++;
    let pos = from;
    if (at.length === 0 || at[0] > from) {
      const end = Math.min(to, at.length ? at[0] : to);
      out += plain(text.slice(0, end - from), esc);
      pos = end;
      i = 0;
    }
    for (; pos < to && i < at.length; i++) {
      const end = Math.min(to, i + 1 < at.length ? at[i + 1] : to);
      if (end <= pos) continue;
      const part = text.slice(pos - from, end - from);
      if (attrs[st[i]] & MARK) out += esc ? markEscapes(part) : '';
      else out += plain(part, esc);
      pos = end;
    }
    return out;
  }
}

function plain(s: string, esc: boolean): string {
  return esc && s.includes('\\') ? s.replace(/\\/g, '\\\\') : s;
}

const HEX = '0123456789ABCDEF';

/** A mark run's text as the escapes of the bytes it stands for (decode.ts writes the marks). */
export function markEscapes(s: string): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 0x27e8) {
      // ⟨B1 B2 …⟩
      const close = s.indexOf('⟩', i);
      const end = close < 0 ? s.length : close;
      for (const h of s.slice(i + 1, end).split(' ')) if (h) out += `\\x${h.toUpperCase()}`;
      i = end;
    } else if (c >= 0x2400 && c < 0x2420) out += ctrlEscape(c - 0x2400);
    else if (c === 0x2421) out += '\\x7F';
    else out += c === 0x5c ? '\\\\' : s[i];
  }
  return out;
}

function ctrlEscape(b: number): string {
  return b === 13 ? '\\r' : b === 10 ? '\\n' : b === 9 ? '\\t' : `\\x${HEX[b >> 4]}${HEX[b & 15]}`;
}

// --- save the terminal (D28) ----------------------------------------------------------------------------------------

export interface SaveOptions extends CopyOptions {
  /** Written first (end it with a line end), e.g. from saveHeader(). */
  header?: string;
  /** A filtered view's lines (else every kept line). */
  rows?: RowList;
  /** Line range [from, to) (default: the lines kept when the save starts). */
  from?: number;
  to?: number;
}

export interface SaveHeaderInfo {
  title?: string;
  port?: string;
  /** Time of the save (ms since the epoch). */
  saved: number;
  lines: number;
  /** Lines dropped before the first saved one (D31). */
  dropped: number;
  /** The oldest saved line's time (ms), NaN if none. */
  oldest: number;
  timeForm: string;
  filtered?: boolean;
}

/** A header of `# ` lines (English; the page may write its own). */
export function saveHeader(h: SaveHeaderInfo, eol: '\n' | '\r\n' = '\n'): string {
  const f = new TimeFormatter({ form: 'absolute', date: true });
  const out = [`# ${h.title ?? 'Serial monitor'}`];
  if (h.port) out.push(`# Port: ${h.port}`);
  out.push(`# Saved: ${f.absolute(h.saved)}`);
  out.push(`# Lines: ${h.lines}${h.filtered ? ' (filtered view)' : ''}; times: ${h.timeForm}`);
  if (h.dropped > 0) out.push(`# ${h.dropped} older lines were dropped before ${h.oldest === h.oldest ? f.absolute(h.oldest) : 'these'}`);
  return out.join(eol) + eol;
}

/** Builds the saved text in slices: call `step(deadline)` (or runSliced) until done; then `new Blob(save.parts)`. */
export class TextSave {
  readonly parts: string[] = [];
  /** Lines written. */
  written = 0;
  /** Lines dropped by the store before they were written (a save over a busy port in the worker). */
  lost = 0;
  /** Lines not loaded (a mirror). */
  missing = 0;
  private next: number;
  private readonly end: number;
  private readonly total: number;
  private readonly w: LineWriter;
  private readonly eol: string;

  constructor(private readonly src: RowSource, private readonly o: SaveOptions = {}) {
    this.w = new LineWriter(src, o, timeOf(o.time), !o.rows);
    this.eol = this.w.eol;
    const lo = Math.max(o.from ?? src.dropped, src.dropped);
    this.end = Math.min(o.to ?? src.dropped + src.size, src.dropped + src.size);
    this.next = lo;
    this.total = o.rows ? Math.max(0, o.rows.lowerBound(this.end) - o.rows.lowerBound(lo)) : Math.max(0, this.end - lo);
    if (o.header) this.parts.push(o.header);
  }

  get done(): boolean {
    const rows = this.o.rows;
    if (!rows) return this.next >= this.end;
    const i = rows.lowerBound(this.next);
    return i >= rows.length || rows.at(i) >= this.end;
  }

  step(deadline = Infinity, maxLines = Infinity): Progress {
    const src = this.src, rows = this.o.rows;
    const out: string[] = [];
    // A filtered list loses its front as the store drops lines (between steps): find our place again.
    let idx = rows ? rows.lowerBound(this.next) : 0;
    const stop = rows ? rows.lowerBound(this.end) : 0;
    let budget = maxLines;
    for (;;) {
      for (let k = 0; k < 4096 && budget > 0; k++, budget--) {
        let n: number;
        if (rows) {
          if (idx >= stop) break;
          n = rows.at(idx++);
        } else {
          n = this.next;
          if (n >= this.end) break;
        }
        if (n < src.dropped) {
          const skip = rows ? 1 : src.dropped - n;
          this.lost += Math.min(skip, this.end - n);
          this.next = n + skip;
          continue;
        }
        this.next = n + 1;
        if (!src.has(n)) {
          this.missing++;
          continue;
        }
        this.w.line(n, 0, 0x7fffffff, out);
        this.written++;
      }
      if (out.length >= 65536) this.flush(out);
      if (budget <= 0 || (rows ? idx >= stop : this.next >= this.end) || performance.now() >= deadline) break;
    }
    this.flush(out);
    return { scanned: this.written + this.lost + this.missing, total: this.total, matches: this.written, done: this.done };
  }

  private flush(out: string[]): void {
    if (out.length === 0) return;
    this.parts.push(out.join(this.eol) + this.eol);
    out.length = 0;
  }
}
