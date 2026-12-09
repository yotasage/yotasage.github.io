// The drawing model of the terminal view's rows (S2b, D14, D77–D78). Framework-free: the page (S5a) turns a RowModel
// into one recycled row element (a time span, a direction mark, a span per style run, text only by `textContent`) and
// the selection and find ranges into CSS Custom Highlight API ranges over the spans' text nodes.
//
// Models are reused (`buildRows` fills an array of them in place) and hold typed arrays, so a frame allocates only the
// line's text and time strings. A model carries the row's `key` (line number and what was drawn from it): the page
// rewrites a row element only when its key changes. Style ids map to class keys once per id (`StyleKeys`): tokens the
// page maps to its CSS module's classes (`f0`–`f15` and `g0`–`g15` theme colours, `fbg`/`gfg` for inverse video on
// default colours, `b` bold, `d` dim, `i` italic, `u` underline, `k` blink, `h` hidden, `s` strike, `m` a D3 mark) and,
// for 256-palette and 24-bit colours, CSS colour text for an inline style.

import { BLINK, BOLD, DIM, HIDDEN, INVERSE, ITALIC, MARK, STRIKE, TRUE_COLOUR, UNDERLINE, xterm256 } from '../ansi';
import type { Matcher } from '../find';
import { BOOKMARK, CLEAR, CUT, ERROR, GAP, MARKS, NOTE, PAUSED, SENT, WIDE } from '../store';
import type { Selection } from './select';
import type { RowSource } from './source';
import type { TimeFormatter } from './time';

/** Row kinds. */
export const ROW_TEXT = 0;
/** A "screen cleared" separator (D32). */
export const ROW_CLEAR = 1;
/** Not loaded yet (a mirror): drawn as an empty, dim row. */
export const ROW_PLACEHOLDER = 2;

/** Row class tokens (the page maps them to its classes). */
export const ROW_TOKENS = {
  bookmark: 'bm', gap: 'gap', sent: 'sent', note: 'note', error: 'err', cut: 'cut', paused: 'paused', clear: 'clear',
  marks: 'marks', wide: 'wide', current: 'cur', placeholder: 'ph',
} as const;

export interface StyleSource {
  readonly fg: ArrayLike<number>;
  readonly bg: ArrayLike<number>;
  readonly attrs: ArrayLike<number>;
}

export interface StyleKey {
  /** Space-separated class tokens ('' for the default style). */
  cls: string;
  /** CSS colours for an inline style ('' when a token or the default gives it). */
  fg: string;
  bg: string;
}

const DEFAULT_KEY: StyleKey = { cls: '', fg: '', bg: '' };

/** Class keys per style id, made once (the style table only grows). */
export class StyleKeys {
  private keys: StyleKey[] = [DEFAULT_KEY];

  constructor(private readonly styles: StyleSource) {}

  get(id: number): StyleKey {
    const k = this.keys[id];
    return k ?? (this.keys[id] = styleKey(this.styles.fg[id], this.styles.bg[id], this.styles.attrs[id]));
  }
}

const css = (rgb: number) => `#${(rgb & 0xffffff).toString(16).padStart(6, '0')}`;

/** The key of one style (ansi.ts colours: 0 default, 1–256 palette index + 1, TRUE_COLOUR + rgb). */
export function styleKey(fg: number, bg: number, attrs: number): StyleKey {
  if (attrs & INVERSE) [fg, bg] = [bg, fg];
  const t: string[] = [];
  let fgc = '', bgc = '';
  if (fg >= TRUE_COLOUR) fgc = css(fg - TRUE_COLOUR);
  else if (fg > 16) fgc = css(xterm256(fg - 1));
  else if (fg > 0) t.push(`f${fg - 1}`);
  else if (attrs & INVERSE) t.push('fbg');
  if (bg >= TRUE_COLOUR) bgc = css(bg - TRUE_COLOUR);
  else if (bg > 16) bgc = css(xterm256(bg - 1));
  else if (bg > 0) t.push(`g${bg - 1}`);
  else if (attrs & INVERSE) t.push('gfg');
  if (attrs & BOLD) t.push('b');
  if (attrs & DIM) t.push('d');
  if (attrs & ITALIC) t.push('i');
  if (attrs & UNDERLINE) t.push('u');
  if (attrs & BLINK) t.push('k');
  if (attrs & HIDDEN) t.push('h');
  if (attrs & STRIKE) t.push('s');
  if (attrs & MARK) t.push('m');
  return t.length || fgc || bgc ? { cls: t.join(' '), fg: fgc, bg: bgc } : DEFAULT_KEY;
}

export interface RowModel {
  line: number;
  kind: number;
  /** Line text ('' for CLEAR and placeholders). */
  text: string;
  /** Time column text ('' when off). */
  time: string;
  /** Direction mark: '▸' sent, '·' note, '' received. */
  dir: string;
  /** Store flags. */
  flags: number;
  /** Row class tokens (ROW_TOKENS), space-separated. */
  cls: string;
  /** For a GAP row: ms from the line before's end to this line's start (NaN when unknown or no gap). */
  gapMs: number;
  /** Spans: [spanStart[i], spanEnd[i]) in style spanStyle[i]; they cover the text. */
  spans: number;
  spanStart: Uint16Array;
  spanEnd: Uint16Array;
  spanStyle: Uint16Array;
  /** Find occurrences: [match[2i], match[2i+1]). */
  matches: number;
  match: Uint16Array;
  /** Selected part (selStart ≥ 0) and whether the line end is selected. */
  selStart: number;
  selEnd: number;
  selEol: boolean;
  /** Changes when anything drawn from the line changes (not the selection or find, which are highlights). */
  key: string;
}

export function newRow(): RowModel {
  return {
    line: -1, kind: ROW_PLACEHOLDER, text: '', time: '', dir: '', flags: 0, cls: '', gapMs: NaN,
    spans: 0, spanStart: new Uint16Array(16), spanEnd: new Uint16Array(16), spanStyle: new Uint16Array(16),
    matches: 0, match: new Uint16Array(32), selStart: -1, selEnd: -1, selEol: false, key: '',
  };
}

export interface RowContext {
  /** Time column (null or form 'off': none). */
  time?: TimeFormatter | null;
  /** The find query whose occurrences are highlighted. */
  find?: Matcher | null;
  /** The line find stepped to (gets the 'cur' token). */
  current?: number;
  selection?: Selection | null;
  /** Most occurrences listed per row (default 256). */
  maxMatches?: number;
  /** A key part for settings that change how rows look (time form, …): rows are redrawn when it changes. */
  look?: string;
}

const LOOK_EMPTY = '';
const globals = new WeakMap<Matcher, RegExp>();

/** Fills model m for line n; `prev` is the line drawn before it (for the delta time), −1 if none. */
export function buildRow(src: RowSource, n: number, prev: number, ctx: RowContext, m: RowModel): RowModel {
  m.line = n;
  m.spans = 0;
  m.matches = 0;
  m.selStart = -1;
  m.selEnd = -1;
  m.selEol = false;
  m.gapMs = NaN;
  if (!src.has(n)) {
    m.kind = ROW_PLACEHOLDER;
    m.text = m.time = m.dir = '';
    m.flags = 0;
    m.cls = ROW_TOKENS.placeholder;
    m.key = `p${n}`;
    return m;
  }
  const f = src.flags(n);
  m.flags = f;
  const t = ctx.time;
  m.time = t && t.form !== 'off' ? t.row(src, n, prev) : '';
  m.dir = f & SENT ? '▸' : f & NOTE ? '·' : '';
  let cls = '';
  if (f & BOOKMARK) cls += ' bm';
  if (f & GAP) {
    cls += ' gap';
    if (src.has(n - 1)) m.gapMs = src.time(n) - src.endTime(n - 1);
  }
  if (f & SENT) cls += ' sent';
  if (f & NOTE) cls += ' note';
  if (f & ERROR) cls += ' err';
  if (f & CUT) cls += ' cut';
  if (f & PAUSED) cls += ' paused';
  if (f & MARKS) cls += ' marks';
  if (f & WIDE) cls += ' wide';
  if (ctx.current === n) cls += ' cur';
  if (f & CLEAR) {
    m.kind = ROW_CLEAR;
    m.text = '';
    m.cls = (cls + ' clear').slice(1);
    m.key = `${n}|${f}|${m.time}|${ctx.look ?? LOOK_EMPTY}|${ctx.current === n ? 1 : 0}`;
    return m;
  }
  m.kind = ROW_TEXT;
  m.cls = cls.length ? cls.slice(1) : '';
  const text = src.text(n);
  m.text = text;
  const len = text.length;
  // Spans from the runs.
  const r = src.runs(n), at = r.at, st = r.style, nr = at.length;
  if (len > 0) {
    if (nr === 0) push(m, 0, len, 0);
    else {
      if (at[0] > 0) push(m, 0, Math.min(at[0], len), 0);
      for (let i = 0; i < nr; i++) {
        const a = at[i];
        if (a >= len) break;
        const b = i + 1 < nr ? Math.min(at[i + 1], len) : len;
        if (b > a) push(m, a, b, st[i]);
      }
    }
  }
  // Find occurrences in this line.
  const q = ctx.find;
  if (q && len > 0) {
    let g = globals.get(q);
    if (!g) globals.set(q, (g = new RegExp(q.global.source, q.global.flags)));
    const max = ctx.maxMatches ?? 256;
    g.lastIndex = 0;
    let x: RegExpExecArray | null;
    while (m.matches < max && (x = g.exec(text)) !== null) {
      const e = x.index + x[0].length;
      if (e === x.index) {
        g.lastIndex = e + 1;
        continue;
      }
      pushMatch(m, x.index, e);
    }
  }
  // The selected part.
  const sel = ctx.selection;
  if (sel && sel.rowRange(n, len)) {
    m.selStart = sel.rs;
    m.selEnd = sel.re;
    m.selEol = sel.reol;
  }
  m.key = `${n}|${f}|${m.time}|${ctx.look ?? LOOK_EMPTY}|${ctx.current === n ? 1 : 0}`;
  return m;
}

function push(m: RowModel, a: number, b: number, s: number): void {
  const k = m.spans;
  if (k === m.spanStart.length) {
    m.spanStart = grow(m.spanStart);
    m.spanEnd = grow(m.spanEnd);
    m.spanStyle = grow(m.spanStyle);
  }
  m.spanStart[k] = a;
  m.spanEnd[k] = b;
  m.spanStyle[k] = s;
  m.spans = k + 1;
}

function pushMatch(m: RowModel, a: number, b: number): void {
  const k = m.matches * 2;
  if (k + 2 > m.match.length) m.match = grow(m.match);
  m.match[k] = a;
  m.match[k + 1] = b;
  m.matches++;
}

function grow(a: Uint16Array): Uint16Array {
  const b = new Uint16Array(a.length * 2);
  b.set(a);
  return b;
}

/** Fills `out` (grown as needed) with the models of rows [from, to): `lineOf(row)` gives a row's line (identity by
 * default; a filtered view's list otherwise), `lo` is the first row of the view (the delta time of row `from` refers
 * to row `from − 1` when it exists). Rows not loaded become placeholders and are asked for with one `want()` call.
 * Returns the number of models filled. */
export function buildRows(
  src: RowSource, from: number, to: number, ctx: RowContext, out: RowModel[], lineOf?: (row: number) => number, lo = -Infinity,
): number {
  let prev = from - 1 >= lo ? (lineOf ? lineOf(from - 1) : from - 1) : -1;
  let wantLo = Infinity, wantHi = -Infinity;
  const k = Math.max(0, to - from);
  while (out.length < k) out.push(newRow());
  for (let i = 0; i < k; i++) {
    const n = lineOf ? lineOf(from + i) : from + i;
    const m = buildRow(src, n, prev, ctx, out[i]);
    if (m.kind === ROW_PLACEHOLDER) {
      if (n < wantLo) wantLo = n;
      if (n > wantHi) wantHi = n;
    }
    prev = n;
  }
  if (wantHi >= wantLo && src.want) src.want(wantLo, wantHi + 1);
  return k;
}
