// The terminal view's selection (S2b, D14, D75): a model of its own over the line store, because the rows in the DOM
// are only the ones in sight. Framework-free.
//
// A position is (line, column): the line number of the store (stable for its life) and a UTF-16 offset into the
// line's text, as the DOM's text offsets are. `LINE_END` stands for the end of a line whose text is not at hand (it is
// clamped when read). The selection is an anchor range (a point for a click, a word for a double-click, a line for a
// triple-click) and a focus; dragging or shift-clicking moves the focus in the same unit, so a word selection grows
// by words. New lines change nothing (numbers are stable); when old lines are dropped the part above the oldest kept
// line is cut and `clipped` set, and a selection wholly dropped becomes empty. On lines with the WIDE flag columns
// snap to grapheme boundaries (a surrogate pair or a letter with its combining marks is never split) and moving up
// or down keeps the cell column (East Asian wide characters and emoji are two cells).

import { WIDE } from '../store';
import type { RowSource } from './source';

/** A column past any line's end. */
export const LINE_END = 0x7fffffff;

export type SelectUnit = 'char' | 'word' | 'line';

export type SelectMove =
  | 'left' | 'right' | 'wordLeft' | 'wordRight' | 'up' | 'down' | 'home' | 'end' | 'pageUp' | 'pageDown'
  | 'docStart' | 'docEnd';

/** An optional list of the rows a filtered view shows (FilterView.visible): moves and select-all skip hidden lines. */
export interface RowList {
  readonly length: number;
  at(i: number): number;
  lowerBound(x: number): number;
}

export class Selection {
  unit: SelectUnit = 'char';
  /** Part of the selection was dropped with old lines. */
  clipped = false;
  // Anchor range [a, b] and focus f.
  aLine = -1;
  aCol = 0;
  bLine = -1;
  bCol = 0;
  fLine = -1;
  fCol = 0;
  // Ordered result [s, e) (kept by update()).
  sLine = -1;
  sCol = 0;
  eLine = -1;
  eCol = 0;
  /** Changes with every change (the page repaints the highlight when it moves). */
  version = 0;
  // rowRange()'s answer.
  rs = 0;
  re = 0;
  /** The line's end (its line break) is selected. */
  reol = false;

  /** Nothing selected (no anchor, or a collapsed range). */
  get empty(): boolean {
    return this.sLine < 0 || (this.sLine === this.eLine && this.sCol === this.eCol);
  }
  /** There is an anchor (a click happened): keys can extend from the focus. */
  get active(): boolean {
    return this.aLine >= 0;
  }

  clear(): void {
    this.aLine = this.bLine = this.fLine = this.sLine = this.eLine = -1;
    this.unit = 'char';
    this.clipped = false;
    this.version++;
  }

  /** A click (detail 1, 2, 3 → char, word, line) at (line, col). */
  click(src: RowSource, line: number, col: number, unit: SelectUnit = 'char'): void {
    this.unit = unit;
    this.clipped = false;
    const t = lineText(src, line);
    if (unit === 'line') {
      this.aLine = this.bLine = line;
      this.aCol = 0;
      this.bCol = t === null ? LINE_END : t.length;
    } else if (unit === 'word' && t !== null) {
      const c = snap(t, col, isWide(src, line), -1);
      const [a, b] = wordAt(t, c);
      this.aLine = this.bLine = line;
      this.aCol = a;
      this.bCol = b;
    } else {
      const c = t === null ? col : snap(t, col, isWide(src, line), -1);
      this.aLine = this.bLine = line;
      this.aCol = this.bCol = c;
    }
    this.fLine = this.bLine;
    this.fCol = this.bCol;
    this.update();
  }

  /** A drag or shift-click to (line, col): the focus moves in the current unit. */
  extend(src: RowSource, line: number, col: number): void {
    if (this.aLine < 0) return this.click(src, line, col);
    const t = lineText(src, line);
    const before = cmp(line, col, this.aLine, this.aCol) < 0;
    if (this.unit === 'line') col = before ? 0 : t === null ? LINE_END : t.length;
    else if (t !== null) {
      col = snap(t, Math.min(col, t.length), isWide(src, line), before ? -1 : 1);
      if (this.unit === 'word') {
        const [a, b] = wordAt(t, before ? col : Math.max(0, col - 1));
        col = before ? a : Math.max(b, col);
      }
    }
    this.fLine = line;
    this.fCol = col;
    this.update();
  }

  /** Select all kept lines (or all lines a filtered view shows). */
  selectAll(src: RowSource, rows?: RowList): void {
    if (src.size === 0 || (rows && rows.length === 0)) return this.clear();
    this.unit = 'char';
    this.clipped = false;
    this.aLine = this.bLine = rows ? rows.at(0) : src.dropped;
    this.aCol = this.bCol = 0;
    this.fLine = rows ? rows.at(rows.length - 1) : src.dropped + src.size - 1;
    this.fCol = LINE_END;
    this.update();
  }

  /** Shift + a key: moves the focus. `pageRows`: rows a page moves. */
  key(src: RowSource, move: SelectMove, pageRows = 1, rows?: RowList): void {
    if (this.aLine < 0) return;
    let line = this.fLine, col = this.fCol;
    const t = lineText(src, line);
    const len = t === null ? 0 : t.length;
    if (col > len) col = len;
    const wide = t !== null && isWide(src, line);
    switch (move) {
      case 'left':
      case 'wordLeft':
        if (col === 0) {
          const p = step(src, line, -1, rows);
          if (p >= 0) {
            line = p;
            col = textLength(src, p);
          }
        } else if (move === 'left') col = wide ? graphemeEdge(t!, col, -1) : col - 1;
        else col = wordEdge(t!, col, -1);
        break;
      case 'right':
      case 'wordRight':
        if (col >= len) {
          const p = step(src, line, 1, rows);
          if (p >= 0) {
            line = p;
            col = 0;
          }
        } else if (move === 'right') col = wide ? graphemeEdge(t!, col, 1) : col + 1;
        else col = wordEdge(t!, col, 1);
        break;
      case 'up':
      case 'down':
      case 'pageUp':
      case 'pageDown': {
        const dir = move === 'up' || move === 'pageUp' ? -1 : 1;
        let k = move === 'up' || move === 'down' ? 1 : Math.max(1, pageRows);
        const cell = t === null ? col : wide ? cellOf(t, col) : col;
        let p = line;
        for (; k > 0; k--) {
          const q = step(src, p, dir, rows);
          if (q < 0) break;
          p = q;
        }
        if (p === line) col = dir < 0 ? 0 : len;
        else {
          line = p;
          const u = lineText(src, p);
          col = u === null ? cell : isWide(src, p) ? colAtCell(u, cell) : Math.min(cell, u.length);
        }
        break;
      }
      case 'home':
        col = 0;
        break;
      case 'end':
        col = t === null ? LINE_END : len;
        break;
      case 'docStart':
        line = rows ? (rows.length ? rows.at(0) : line) : src.dropped;
        col = 0;
        break;
      case 'docEnd':
        line = rows ? (rows.length ? rows.at(rows.length - 1) : line) : src.dropped + src.size - 1;
        col = LINE_END;
        break;
    }
    this.fLine = line;
    this.fCol = col;
    this.update();
  }

  /** Old lines were dropped (the oldest kept line is now `first`): cuts the selection. Returns true if it changed. */
  drop(first: number): boolean {
    if (this.aLine < 0 || (this.aLine >= first && this.bLine >= first && this.fLine >= first)) return false;
    if (this.eLine < first) {
      this.clear();
      this.clipped = true;
      return true;
    }
    if (this.aLine < first) {
      this.aLine = first;
      this.aCol = 0;
    }
    if (this.bLine < first) {
      this.bLine = first;
      this.bCol = 0;
    }
    if (this.fLine < first) {
      this.fLine = first;
      this.fCol = 0;
    }
    this.clipped = true;
    this.update();
    return true;
  }

  /** Is (line, col) inside the selection? */
  contains(line: number, col: number): boolean {
    if (this.empty) return false;
    return cmp(line, col, this.sLine, this.sCol) >= 0 && cmp(line, col, this.eLine, this.eCol) < 0;
  }

  /** The selected part of line n, whose text has `len` UTF-16 units: false if none; else `rs`, `re` and `reol`. */
  rowRange(n: number, len: number): boolean {
    if (this.empty || n < this.sLine || n > this.eLine) return false;
    const s = n === this.sLine ? Math.min(this.sCol, len) : 0;
    const e = n === this.eLine ? Math.min(this.eCol, len) : len;
    const eol = n < this.eLine;
    if (s >= e && !eol) return false;
    this.rs = s;
    this.re = e;
    this.reol = eol;
    return true;
  }

  private update(): void {
    // Ordered: the focus before the anchor range's start, or after its end.
    if (cmp(this.fLine, this.fCol, this.aLine, this.aCol) < 0) {
      this.sLine = this.fLine;
      this.sCol = this.fCol;
      this.eLine = this.bLine;
      this.eCol = this.bCol;
    } else {
      this.sLine = this.aLine;
      this.sCol = this.aCol;
      if (cmp(this.fLine, this.fCol, this.bLine, this.bCol) < 0) {
        this.eLine = this.bLine;
        this.eCol = this.bCol;
      } else {
        this.eLine = this.fLine;
        this.eCol = this.fCol;
      }
    }
    this.version++;
  }
}

export function cmp(l1: number, c1: number, l2: number, c2: number): number {
  return l1 !== l2 ? l1 - l2 : c1 - c2;
}

const SHIFT_MOVES: Record<string, SelectMove> = {
  ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Home: 'home', End: 'end',
  PageUp: 'pageUp', PageDown: 'pageDown',
};
const CTRL_SHIFT_MOVES: Record<string, SelectMove> = { ArrowLeft: 'wordLeft', ArrowRight: 'wordRight', Home: 'docStart', End: 'docEnd' };

/** The move of Shift + `key` (with Ctrl or ⌘ when `mod`: by words, to the first or last line), or undefined. */
export function shiftMove(key: string, mod: boolean): SelectMove | undefined {
  return (mod ? CTRL_SHIFT_MOVES : SHIFT_MOVES)[key];
}

/** Moves that start, with nothing selected, from the end of the bottom line in sight; the others from the top line's
 * start (D140). */
export function movesBack(m: SelectMove): boolean {
  return m === 'left' || m === 'wordLeft' || m === 'up' || m === 'pageUp' || m === 'home' || m === 'docStart';
}

/** A value the selection picks (S5c1, "Log this value"): its line, the line's text and [start, end). */
export interface Pick {
  line: number;
  text: string;
  start: number;
  end: number;
}

/**
 * The value a selection picks (D142): a selection within one line (a selection ending at the next line's start counts
 * as its line's), without white space at its ends, when it holds a character and its line's text is at hand; else
 * null.
 */
export function pickOf(src: RowSource, s: Selection): Pick | null {
  if (s.empty) return null;
  const line = s.sLine;
  let end = s.eCol;
  if (s.eLine === line + 1 && s.eCol === 0) end = LINE_END;
  else if (s.eLine !== line) return null;
  if (!src.has(line)) return null;
  const text = src.text(line);
  let a = Math.min(s.sCol, text.length), b = Math.min(end, text.length);
  while (a < b && text.charCodeAt(a) <= 0x20) a++;
  while (b > a && text.charCodeAt(b - 1) <= 0x20) b--;
  return a < b ? { line, text, start: a, end: b } : null;
}

function lineText(src: RowSource, n: number): string | null {
  return src.has(n) ? src.text(n) : null;
}

function textLength(src: RowSource, n: number): number {
  return src.has(n) ? src.text(n).length : LINE_END;
}

function isWide(src: RowSource, n: number): boolean {
  return (src.flags(n) & WIDE) !== 0;
}

/** The next line in direction `dir` (in the filtered rows when given); −1 at the edge. */
function step(src: RowSource, n: number, dir: 1 | -1, rows?: RowList): number {
  if (rows) {
    const j = rows.lowerBound(n);
    const i = dir > 0 ? (j < rows.length && rows.at(j) === n ? j + 1 : j) : j - 1;
    return i >= 0 && i < rows.length ? rows.at(i) : -1;
  }
  const p = n + dir;
  return p >= src.dropped && p < src.dropped + src.size ? p : -1;
}

// --- words ----------------------------------------------------------------------------------------------------------

/** Characters that end a word: white space, brackets, quotes, separators and D3's mark brackets and pictures. Dots,
 * minus, colons and slashes stay inside, so `31.25`, `-4.5e-3`, `12:34:56` and paths select whole. */
export function isWordChar(c: number): boolean {
  if (c <= 0x20) return false;
  if (c < 0x80) return SEP_ASCII[c] === 0;
  if (c === 0x27e8 || c === 0x27e9 || (c >= 0x2400 && c <= 0x2421) || c === 0xa0 || c === 0x3000) return false;
  return true;
}

const SEP_ASCII = new Uint8Array(128);
for (const ch of '()[]{}<>\'"`,;=|!?&*^~$#@') SEP_ASCII[ch.charCodeAt(0)] = 1;
SEP_ASCII[0x7f] = 1;

/** The word around column c: [start, end). A click on a separator selects that one character (a run of spaces as a
 * whole). */
export function wordAt(t: string, c: number): [number, number] {
  const n = t.length;
  if (n === 0) return [0, 0];
  if (c >= n) c = n - 1;
  if (c < 0) c = 0;
  const k = kind(t.charCodeAt(c));
  if (k === 2) return [c, c + 1 < n && isLow(t.charCodeAt(c + 1)) && isHigh(t.charCodeAt(c)) ? c + 2 : c + 1];
  let a = c, b = c + 1;
  while (a > 0 && kind(t.charCodeAt(a - 1)) === k) a--;
  while (b < n && kind(t.charCodeAt(b)) === k) b++;
  return [a, b];
}

/** 0 word, 1 white space, 2 a separator. */
function kind(c: number): number {
  return c === 0x20 || c === 0x09 ? 1 : isWordChar(c) ? 0 : 2;
}

/** Ctrl+arrow: to the start of this or the previous word (−1), to the end of this or the next word (+1). */
export function wordEdge(t: string, c: number, dir: 1 | -1): number {
  const n = t.length;
  if (dir < 0) {
    while (c > 0 && !isWordChar(t.charCodeAt(c - 1))) c--;
    while (c > 0 && isWordChar(t.charCodeAt(c - 1))) c--;
    return c;
  }
  while (c < n && !isWordChar(t.charCodeAt(c))) c++;
  while (c < n && isWordChar(t.charCodeAt(c))) c++;
  return c;
}

// --- wide characters ------------------------------------------------------------------------------------------------

const isHigh = (c: number) => c >= 0xd800 && c <= 0xdbff;
const isLow = (c: number) => c >= 0xdc00 && c <= 0xdfff;

let segmenter: Intl.Segmenter | null = null;

/** The grapheme boundary next to column c in direction dir (−1 the one before, +1 the one after). */
export function graphemeEdge(t: string, c: number, dir: 1 | -1): number {
  if (dir < 0 && c <= 0) return 0;
  if (dir > 0 && c >= t.length) return t.length;
  segmenter ??= new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  const seg = segmenter.segment(t).containing(dir < 0 ? c - 1 : c);
  if (!seg) return dir < 0 ? c - 1 : c + 1;
  return dir < 0 ? seg.index : seg.index + seg.segment.length;
}

/** Column c moved to a grapheme boundary on a WIDE line (dir −1 to the start of the cluster it splits, +1 to its
 * end); ASCII lines only clamp. */
export function snap(t: string, c: number, wide: boolean, dir: 1 | -1): number {
  if (c <= 0) return 0;
  if (c >= t.length) return t.length;
  if (!wide) return c;
  const s = graphemeEdge(t, c, 1);
  const start = graphemeEdge(t, s, -1);
  if (start === c) return c;
  return dir < 0 ? start : s;
}

/** Terminal cells of a code point: 0 for combining marks, joiners and variation selectors, 2 for East Asian wide and
 * full-width characters and emoji, else 1. */
export function cellWidth(cp: number): number {
  if (cp < 0x300) return 1;
  if (
    (cp >= 0x300 && cp <= 0x36f) || (cp >= 0x1ab0 && cp <= 0x1aff) || (cp >= 0x1dc0 && cp <= 0x1dff) ||
    (cp >= 0x200b && cp <= 0x200f) || (cp >= 0x20d0 && cp <= 0x20ff) || (cp >= 0xfe00 && cp <= 0xfe0f) ||
    (cp >= 0xfe20 && cp <= 0xfe2f) || (cp >= 0xe0100 && cp <= 0xe01ef)
  ) return 0;
  if (
    (cp >= 0x1100 && cp <= 0x115f) || (cp >= 0x2e80 && cp <= 0xa4cf && cp !== 0x303f) ||
    (cp >= 0xac00 && cp <= 0xd7a3) || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0xfe30 && cp <= 0xfe4f) ||
    (cp >= 0xff00 && cp <= 0xff60) || (cp >= 0xffe0 && cp <= 0xffe6) || (cp >= 0x1f300 && cp <= 0x1f64f) ||
    (cp >= 0x1f900 && cp <= 0x1f9ff) || (cp >= 0x1fa70 && cp <= 0x1faff) || (cp >= 0x20000 && cp <= 0x3fffd)
  ) return 2;
  return 1;
}

/** The cell column of UTF-16 column c. */
export function cellOf(t: string, c: number): number {
  let cells = 0;
  for (let i = 0; i < c && i < t.length; ) {
    const cp = t.codePointAt(i)!;
    cells += cellWidth(cp);
    i += cp > 0xffff ? 2 : 1;
  }
  return cells;
}

/** The UTF-16 column at cell x (fractional cells round to the nearer edge of the character there). */
export function colAtCell(t: string, x: number): number {
  let cells = 0;
  for (let i = 0; i < t.length; ) {
    const cp = t.codePointAt(i)!;
    const w = cellWidth(cp);
    const len = cp > 0xffff ? 2 : 1;
    if (w > 0 && x < cells + w) return x - cells < w / 2 ? i : nextBase(t, i + len);
    cells += w;
    i += len;
  }
  return t.length;
}

/** The column after any zero-width code points following i. */
function nextBase(t: string, i: number): number {
  while (i < t.length) {
    const cp = t.codePointAt(i)!;
    if (cellWidth(cp) !== 0) break;
    i += cp > 0xffff ? 2 : 1;
  }
  return i;
}
