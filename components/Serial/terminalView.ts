// The terminal view's DOM renderer (S5a1, D14, D70–D78, D82): S2b's ViewWindow, FramePacer, Selection and buildRows
// over a source's page mirror, drawn as a recycled pool of row elements in an opaque sticky layer of a native
// scroller whose spacer is capped (D71). One frame per animation frame, only when something changed: rows arrived
// (paced by D73 while following fast), a scroll, a resize, the selection, a row block the mirror fetched. Text goes in
// only by `textContent`; a row element is rewritten only when its model's key changes, and when the window moves by
// fewer rows than it draws the pool is rotated so the rows that stay keep their elements. Selection and find are CSS
// Custom Highlight API ranges over the spans' text nodes (no DOM changes). The renderer stays behind this class's
// small surface (`setSource`, `schedule`, `hit`, `resize` by its own observer), so a canvas renderer could replace it.
// What a row element holds is written by RowPainter (terminalRows.ts, S6a's split, D267).

import type { LineList, Matcher } from '../../lib/serial/find';
import type { ColorRuleSet } from '../../lib/serial/page/colorRules';
import type { SourceMirror } from '../../lib/serial/mirror';
import { copyRange, type CopyOptions, type CopyResult, type Range as LineRange } from '../../lib/serial/view/copy';
import { ExpandedRows } from '../../lib/serial/view/expand';
import { buildRows, ROW_PLACEHOLDER, ROW_TEXT, StyleKeys, type RowContext, type RowModel } from '../../lib/serial/view/rows';
import { CUT, WIDE } from '../../lib/serial/store';
import { colAtCell, LINE_END, movesBack, pickOf, Selection, shiftMove, type Pick, type RowList, type SelectMove } from '../../lib/serial/view/select';
import { TimeFormatter, type TimeStyle } from '../../lib/serial/view/time';
import { FramePacer, ViewWindow } from '../../lib/serial/view/window';
import { cellAt, colsFor, LineCells, lineCells } from '../../lib/serial/view/wrap';
import { PickButton } from './pickButton';
import { TermLayout, type LayoutState } from './terminalLayout';
import { RowPainter, type RowEl, type TermWords } from './terminalRows';

export type { TermWords } from './terminalRows';

export interface TermParts {
  viewport: HTMLElement;
  scroller: HTMLElement;
  layer: HTMLElement;
  rows: HTMLElement;
  spacer: HTMLElement;
  pill: HTMLButtonElement;
  empty: HTMLElement;
  measure: HTMLElement;
  /** S5c1: the "Log this value" button by a selection within one line (placed by the view, clicked through the page). */
  logBtn?: HTMLElement;
}

/** What a copy of the selection reads (S5c1, copySelection.ts). */
export interface CopySpec {
  m: SourceMirror;
  range: LineRange;
  rows: RowList | undefined;
  opts: CopyOptions;
}

interface SrcState extends LayoutState {
  sel: Selection;
  seenEnd: number;
  first: number;
  ver: number;
  keys: StyleKeys;
  stylesRef: object;
  /** S5b, D128: a filter's visible lines; rows are then its running index (`rows.dropped + i`), else line numbers.
   * `rows` is the list with the stretches a click on a "N lines hidden" bar opened (S5c1, D143). */
  list: LineList | null;
  rows: ExpandedRows | null;
  lineOf: ((row: number) => number) | undefined;
  seenRows: number;
  /** S6d1: with a map, the base row (line or list entry) where following stopped, for the pill's count; −1 while
   * following. */
  leftBase: number;
  /** S6d1: the widest line drawn without wrap, in cells (the sideways scroll's width). */
  maxCells: number;
}

/** The rows' side padding (`.row`: --pl-space-2 left, --pl-space-3 right). */
const PAD_L = 8, PAD_R = 12;

/** The harness's probe (B-LATENCY): when present, the time from a chunk's arrival to the frame that showed its line. */
interface Probe {
  lat: number[];
  last: number;
}

const OVERSCAN = 4;

/** How long after a resize the scroller's own scroll events keep a following view at the end (S5c3). */
const RESIZE_GRACE_MS = 300;

export class TerminalView {
  private src: SrcState | null = null;
  private readonly states = new Map<string, SrcState>();
  private readonly pool: RowEl[] = [];
  private readonly models: RowModel[] = [];
  private count = 0;
  private prevFrom = -1;
  private raf = 0;
  private dirty = true;
  private readonly pacer = new FramePacer();
  private fontPx = 13;
  private rowH = 18;
  private cw = 7.8;
  private fmt: TimeFormatter | null = null;
  private look = '';
  private find: Matcher | null = null;
  private current = -1;
  private pillN = -2;
  private emptyShown: boolean | null = null;
  private touchPan = false;
  /** The scroller's position as the view last wrote or saw it. */
  private wrote = -1;
  /** S5c3: when the scroller last changed size while the view followed (the scroll events a resize brings follow on). */
  private resizedAt = -Infinity;
  private drag: { x: number; y: number; raf: number } | null = null;
  private readonly ro: ResizeObserver;
  private readonly mc: MessageChannel | null = null;
  private probeT = 0;
  private lastT = 0;
  private ema = 0;
  private vsync = Infinity;
  private drawMs = 0;
  /** Paints and skipped frames (the harness reads them). */
  readonly stats = { painted: 0, skipped: 0, rewritten: 0 };
  onFreezeKey: (() => void) | null = null;
  onCopyKey: (() => void) | null = null;
  onSelect: (() => void) | null = null;
  /** S5c1: a right-click on the rows (the page opens the terminal's menu there). */
  onContext: ((x: number, y: number) => void) | null = null;
  /** S5c1: the page shows "Log this value" (the floating button is placed only while this is set). */
  picks = false;
  /** The last value "Log this value" sent (the harness reads it). */
  logged: (Pick & { source: string }) | null = null;
  private readonly pk: PickButton;
  /** S5b: sees the terminal's keys first ("Type in terminal", Ctrl+B, typing into the send bar); true = handled. */
  keyHook: ((e: KeyboardEvent) => boolean) | null = null;
  /** The rows' DOM (terminalRows.ts, D267). */
  private readonly painter: RowPainter;
  /** S6d1: wrapped rows and bar rows (terminalLayout.ts, D310–D313). */
  private readonly lay = new TermLayout();
  private wrapOn = false;
  /** The sideways scroll without wrap (px) and the time column's width the wrap width was worked out for. */
  private sx = 0;
  private twSeen = -1;
  private xw = '';
  /** Each drawn row's top (px from the viewport's top) and whether a bar takes its first visual row. */
  private readonly tops: number[] = [];
  private readonly bars: boolean[] = [];

  constructor(private readonly p: TermParts) {
    const s = p.scroller;
    this.painter = new RowPainter(p.rows, p.viewport, this.stats);
    this.pk = new PickButton(p.logBtn ?? null, p.viewport, s);
    s.addEventListener('scroll', this.onScroll, { passive: true });
    s.addEventListener('wheel', this.onWheel, { passive: false });
    s.addEventListener('keydown', this.onKey);
    s.addEventListener('touchstart', this.onTouch, { passive: true });
    s.addEventListener('touchend', this.onTouchEnd, { passive: true });
    s.addEventListener('touchcancel', this.onTouchEnd, { passive: true });
    p.layer.addEventListener('mousedown', this.onDown);
    p.layer.addEventListener('click', this.onBar);
    p.layer.addEventListener('contextmenu', this.onMenu);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(s);
    if ((globalThis as { __serialProbe?: Probe }).__serialProbe) {
      this.mc = new MessageChannel();
      this.mc.port1.onmessage = () => {
        const pr = (globalThis as { __serialProbe?: Probe }).__serialProbe;
        if (pr) pr.lat.push(performance.timeOrigin + performance.now() - this.probeT);
      };
    }
    this.setFont(this.fontPx);
    if (typeof document !== 'undefined' && document.fonts) void document.fonts.ready.then(() => this.measure());
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    if (this.drag) cancelAnimationFrame(this.drag.raf);
    this.ro.disconnect();
    const s = this.p.scroller;
    s.removeEventListener('scroll', this.onScroll);
    s.removeEventListener('wheel', this.onWheel);
    s.removeEventListener('keydown', this.onKey);
    s.removeEventListener('touchstart', this.onTouch);
    s.removeEventListener('touchend', this.onTouchEnd);
    s.removeEventListener('touchcancel', this.onTouchEnd);
    this.p.layer.removeEventListener('mousedown', this.onDown);
    this.p.layer.removeEventListener('click', this.onBar);
    this.p.layer.removeEventListener('contextmenu', this.onMenu);
    this.mc?.port1.close();
    this.painter.dispose();
  }

  // --- settings ------------------------------------------------------------------------------------------------------

  setSource(m: SourceMirror | null): void {
    if (!m) {
      this.src = null;
    } else {
      let st = this.states.get(m.id);
      if (!st || st.m !== m) {
        st = {
          m, win: new ViewWindow({ rowHeight: this.rowH, viewport: this.p.scroller.clientHeight, overscan: OVERSCAN, dpr: devicePixelRatio || 1 }),
          sel: new Selection(), seenEnd: 0, first: m.first, ver: -1, keys: new StyleKeys(m.styles), stylesRef: m.styles,
          list: null, rows: null, lineOf: undefined, seenRows: 0, cells: new LineCells(), map: null, leftBase: -1, maxCells: 0,
        };
        if (this.lay.wants(st)) st.map = this.lay.newMap(st);
        this.states.set(m.id, st);
      } else {
        st.win.resize(this.p.scroller.clientHeight, this.rowH, devicePixelRatio || 1);
      }
      this.src = st;
    }
    this.prevFrom = -1;
    this.invalidate();
  }

  /** Forgets a closed source's view state. */
  forget(id: string): void {
    this.states.delete(id);
  }

  setFont(px: number): void {
    this.fontPx = px;
    this.rowH = Math.round(px * 1.4);
    const r = this.p.viewport.style;
    r.setProperty('--se-fs', `${px}px`);
    r.setProperty('--se-rh', `${this.rowH}px`);
    this.measure();
    this.resize();
  }

  setTime(style: TimeStyle | null): void {
    this.fmt = style && style.form !== 'off' ? new TimeFormatter(style) : null;
    this.look = style ? `${style.form}|${style.decimals ?? 3}|${style.date ? 1 : 0}|${style.start ?? 0}` : '';
    this.painter.resetTimeWidth();
    this.updateCols();
    this.invalidate();
  }

  /** S6d1 (D310): long lines wrap at the view's width (on), or the terminal scrolls sideways (off). */
  setWrap(on: boolean): void {
    if (on === this.wrapOn) return;
    this.wrapOn = on;
    const vp = this.p.viewport;
    if (on) vp.dataset.wrap = '';
    else delete vp.dataset.wrap;
    if (on && this.p.scroller.scrollLeft !== 0) this.p.scroller.scrollLeft = 0;
    this.setSx(0);
    this.updateCols();
  }

  get wrapping(): boolean {
    return this.wrapOn;
  }

  /** The cells a wrapped row holds for the view's width now; a change lays every source out again. */
  private updateCols(): void {
    this.twSeen = this.painter.tw;
    const cols = this.wrapOn ? colsFor(this.p.scroller.clientWidth - this.textLeft() - PAD_R, this.cw) : 0;
    // a wrapped row's text column is exactly `cols` cells (+ half a pixel for the glyphs' rounding), so the browser
    // breaks the line where the view counts its rows
    const xw = `${cols * this.cw + 0.5}px`;
    if (xw !== this.xw) this.p.viewport.style.setProperty('--se-xw', (this.xw = xw));
    if (cols === this.lay.cols) return;
    this.lay.cols = cols;
    for (const st of this.states.values()) this.remap(st);
    this.invalidate();
  }

  /** The text column's left edge in a row (px): padding, the time column when shown, the direction mark. */
  private textLeft(): number {
    return PAD_L + (this.fmt ? (this.painter.tw + 1.5) * this.cw : 0) + 2 * this.cw;
  }

  /** Makes or drops a source's map for the layout now (wrap, width, filter), keeping its top line in place. */
  private remap(st: SrcState): void {
    this.lay.relayout(st, () => {
      if (!this.lay.wants(st)) st.map = null;
      else if (!st.map) st.map = this.lay.newMap(st);
      else st.map.invalidateAll();
    });
    this.prevFrom = -1;
  }

  private setSx(px: number): void {
    if (px === this.sx) return;
    this.sx = px;
    this.p.viewport.style.setProperty('--se-sx', `${px}px`);
  }

  setWords(w: TermWords): void {
    this.painter.words = w;
    this.pillN = -2;
    for (const r of this.pool) r.key = '';
    this.invalidate();
  }

  /** Find highlights (S5b sets the matcher; `current` is the line find stepped to). */
  setFind(q: Matcher | null, current = -1): void {
    this.find = q;
    this.current = current;
    this.invalidate();
  }

  /** Colour rules (S5b, D129): drawn over the rows' own colours; null for none. */
  setRules(set: ColorRuleSet | null): void {
    if (set === this.painter.rules) return;
    this.painter.rules = set;
    for (const r of this.pool) r.key = '';
    this.invalidate();
  }

  /**
   * A filter's visible lines for the shown source (S5b, D128), or null for every line. The rows become the list's
   * running index; the line at the top stays at the top unless the view follows.
   */
  setRows(list: LineList | null): void {
    const st = this.src;
    if (!st || st.list === list) return;
    const top = this.topLine(), following = st.win.following, frozen = st.win.frozen;
    const rl = list ? new ExpandedRows(list) : null;
    st.list = list;
    st.rows = rl;
    st.lineOf = rl ? (row: number) => (row - rl.dropped < rl.length ? rl.at(row - rl.dropped) : st.m.end) : undefined;
    st.seenRows = rl ? rl.dropped + rl.length : 0;
    st.win = new ViewWindow({ rowHeight: this.rowH, viewport: this.p.scroller.clientHeight, overscan: OVERSCAN, dpr: devicePixelRatio || 1 });
    st.win.frozen = frozen;
    st.map = this.lay.wants(st) ? this.lay.newMap(st) : null;
    st.leftBase = -1;
    const [lo, hi] = this.lay.vbounds(st);
    st.win.sync(lo, hi);
    if (!following && top >= 0) {
      st.win.pause();
      st.win.scrollToRow(this.rowOf(st, top), 'start');
    }
    this.prevFrom = -1;
    this.invalidate();
  }

  /** The window's row of a line (with a filter: of the first visible line at or after it; wrapped: its first row). */
  private rowOf(st: SrcState, line: number): number {
    const rl = st.rows;
    return this.lay.toV(st, rl ? rl.dropped + rl.lowerBound(line) : line);
  }

  /** Brings a line's rows into sight (S6d1: 'end' and 'nearest' by its last visual row too, so a wrapped line or a
   * line under its bar shows whole). */
  private reveal(st: SrcState, line: number, align: 'start' | 'center' | 'end' | 'nearest'): void {
    const rl = st.rows, b = rl ? rl.dropped + rl.lowerBound(line) : line;
    const v = this.lay.toV(st, b), last = v + this.lay.kAt(st, b) - 1;
    if (align === 'end' || align === 'nearest') st.win.scrollToRow(last, align);
    if (align !== 'end') st.win.scrollToRow(v, align);
  }

  /** The line a window row shows (−1 for none). */
  private lineAtRow(st: SrcState, row: number): number {
    if (row < 0) return -1;
    const b = this.lay.toBase(st, row);
    return st.lineOf ? st.lineOf(b) : b;
  }

  /** The line at the top of the view (−1 with none). */
  topLine(): number {
    const st = this.src;
    return st ? this.lineAtRow(st, st.win.rowAt(0)) : -1;
  }

  /** The line at the bottom of the view (−1 with none). */
  bottomLine(): number {
    const st = this.src;
    if (!st) return -1;
    const line = this.lineAtRow(st, st.win.rowAt(Math.max(0, st.win.viewport - 1)));
    return line < 0 ? -1 : Math.min(line, st.m.end - 1);
  }

  /** The selection's focus line, or −1 (Ctrl+B marks it, S5b). */
  cursorLine(): number {
    const st = this.src;
    return !st || st.sel.empty ? -1 : st.sel.fLine;
  }

  /** Brings a line into sight and stops following (find, bookmarks). */
  scrollToLine(line: number, align: 'start' | 'center' | 'end' | 'nearest' = 'center'): void {
    const st = this.src;
    if (!st) return;
    st.win.pause();
    this.reveal(st, line, align);
    this.invalidate();
  }

  /** Paints again (a bookmark set, a query's list grown). */
  refresh(): void {
    this.invalidate();
  }

  setFrozen(on: boolean): void {
    const st = this.src;
    if (!st) return;
    st.win.frozen = on;
    if (!on) st.win.sync(st.win.lo, st.win.hi);
    this.invalidate();
  }

  get frozen(): boolean {
    return this.src?.win.frozen ?? false;
  }

  get following(): boolean {
    return this.src?.win.following ?? true;
  }

  // --- actions -------------------------------------------------------------------------------------------------------

  /** Goes to the newest line and follows it (End, the pill); lets a frozen view go. */
  follow(): void {
    const st = this.src;
    if (!st) return;
    if (st.win.frozen) this.onFreezeKey?.();
    st.win.frozen = false;
    st.win.follow();
    this.invalidate();
  }

  selectAll(): void {
    const st = this.src;
    if (!st) return;
    st.sel.selectAll(st.m, st.rows ?? undefined);
    st.win.pause();
    this.invalidate();
    this.onSelect?.();
  }

  clearSelection(): void {
    const st = this.src;
    if (!st || st.sel.empty) return;
    st.sel.clear();
    this.invalidate();
    this.onSelect?.();
  }

  get hasSelection(): boolean {
    return !!this.src && !this.src.sel.empty;
  }

  /** The selection's text from the mirror as Ctrl+C copies it (rows not held are left out and counted in `missing`). */
  copy(): CopyResult | null {
    const c = this.copySpec('shown');
    return c && copyRange(c.m, c.range, c.opts, c.rows);
  }

  /**
   * What a copy of the selection reads (D141): `shown` with the times when the time column shows them, `none` without,
   * `times` with them (the absolute time when the column is off), `escapes` without times and marks as escapes.
   */
  copySpec(mode: 'shown' | 'none' | 'times' | 'escapes'): CopySpec | null {
    const st = this.src;
    if (!st || st.sel.empty) return null;
    const s = st.sel;
    const time = mode === 'shown' ? this.fmt : mode === 'times' ? this.fmt ?? new TimeFormatter({ form: 'absolute', decimals: 3 }) : null;
    const opts: CopyOptions = { marks: mode === 'escapes' ? 'escapes' : 'shown', attrs: st.m.styles.attrs, clearText: `--- ${this.painter.words.cleared} ---` };
    if (time) opts.time = time;
    return { m: st.m, range: { sLine: s.sLine, sCol: s.sCol, eLine: s.eLine, eCol: s.eCol }, rows: st.rows ?? undefined, opts };
  }

  /** The time column's words for the menu: shown or not. */
  get timesShown(): boolean {
    return this.fmt !== null;
  }

  /** The value the selection picks (D142) with its source, or null. */
  valuePick(): (Pick & { source: string }) | null {
    const st = this.src;
    const pk = st ? pickOf(st.m, st.sel) : null;
    return pk && st ? { source: st.m.id, ...pk } : null;
  }

  /** Shift+key with nothing selected: the selection starts at a caret on the line in sight (D140). */
  private caret(st: SrcState, move: SelectMove): boolean {
    const back = movesBack(move);
    const line = back ? this.bottomLine() : this.topLine();
    if (line < 0 || line >= st.m.end) return false;
    st.sel.click(st.m, line, back ? (st.m.has(line) ? st.m.text(line).length : LINE_END) : 0);
    return true;
  }


  /** Something changed: paint at the next frame (batches call this). */
  schedule = (): void => {
    if (this.raf === 0) this.raf = requestAnimationFrame(this.frame);
  };

  private invalidate(): void {
    this.dirty = true;
    this.schedule();
  }

  // --- the frame -----------------------------------------------------------------------------------------------------

  private readonly frame = (now: number): void => {
    this.raf = 0;
    // The page's pace (D83): the frame interval's running mean against the shortest seen (this screen's vsync).
    const dt = now - this.lastT;
    this.lastT = now;
    if (dt > 1 && dt < 100) {
      if (dt < this.vsync) this.vsync = Math.max(4, dt);
      this.ema = this.ema === 0 ? dt : this.ema * 0.8 + dt * 0.2;
    }
    const st = this.src;
    if (!st) {
      this.draw(null);
      return;
    }
    const m = st.m, win = st.win;
    if (m.styles !== st.stylesRef) {
      st.keys = new StyleKeys(m.styles);
      st.stylesRef = m.styles;
      this.painter.newStyles();
    }
    if (m.end < st.seenEnd) {
      // a restarted worker numbers lines from 0 again
      st.seenEnd = 0;
      st.sel.clear();
      st.cells.clear();
      if (st.map) st.map = this.lay.newMap(st);
    }
    let added = m.end - st.seenEnd;
    st.seenEnd = m.end;
    const [lo, hi] = this.lay.vbounds(st);
    if (st.rows) {
      // rows are the filter's: what arrived is what it lets through (the list grows by query updates)
      const n = st.rows.dropped + st.rows.length;
      added = Math.max(0, n - st.seenRows);
      st.seenRows = n;
      if (lo !== win.lo || hi !== win.hi) this.dirty = true;
    }
    if (lo !== win.lo || hi !== win.hi) win.sync(lo, hi);
    if (m.first > st.first) {
      st.first = m.first;
      st.cells.drop(m.first);
      st.rows?.dropBefore(m.first);
      if (st.sel.drop(m.first)) this.dirty = true;
    }
    // A change that brought no new line (a row block fetched, the open line, flags) paints at once.
    if (m.version !== st.ver && added === 0) this.dirty = true;
    st.ver = m.version;
    // D73's pacing (at most every second frame while following faster than a screen a frame) engages only while the
    // page is slow: frames are missed or a paint's own work passes 5 ms (D83). A fast PC paints every frame, so a line
    // is on screen one frame after its batch (B-LATENCY).
    const slow = this.drawMs > 5 || this.ema > this.vsync * 1.3;
    const skips = this.pacer.skips;
    if (!this.pacer.frame(added, win.screenRows, slow && win.following && !win.frozen, this.dirty)) {
      if (this.pacer.skips > skips) {
        this.stats.skipped++;
        this.schedule();
      }
      return;
    }
    this.dirty = false;
    const t0 = performance.now();
    this.draw(st);
    this.drawMs = performance.now() - t0;
  };

  private draw(st: SrcState | null): void {
    const p = this.p;
    if (!st) {
      for (const r of this.pool) r.el.hidden = true;
      this.pk.hide();
      this.count = 0;
      p.spacer.style.height = '0px';
      this.pillState(0, true);
      this.emptyState(false);
      return;
    }
    this.stats.painted++;
    const m = st.m, win = st.win, lay = this.lay, map = st.map, rowH = this.rowH;
    const f = win.frame();
    let from = f.from, to = f.to, y = f.y;
    if (map) {
      // S6d1: the window's rows are visual rows; the rows drawn are base rows, each k rows tall. Rows about to be drawn
      // whose k changed (a line measured as its block arrived, a bar come or gone at the top) are laid out again
      // first, the top line kept in place.
      for (let tries = 0; ; tries++) {
        from = lay.toBase(st, f.from);
        to = f.to > f.from ? lay.toBase(st, f.to - 1) + 1 : from;
        if (tries >= 2 || !lay.check(st, from, to)) break;
        lay.relayout(st, () => undefined);
        win.frame();
      }
      y = f.y - (f.from - lay.toV(st, from)) * rowH;
    }
    const vh = win.viewport;
    const sp = `${Math.max(0, Math.round(f.spacer - vh))}px`;
    if (p.spacer.style.height !== sp) p.spacer.style.height = sp;
    if (Math.abs(p.scroller.scrollTop - f.scrollTop) >= 1) p.scroller.scrollTop = this.wrote = f.scrollTop;

    const ctx: RowContext = { time: this.fmt, find: this.find, current: this.current, selection: st.sel.empty ? null : st.sel, look: this.look };
    const blo = lay.bounds(st)[0];
    const n = st.lineOf ? buildRows(m, from, to, ctx, this.models, st.lineOf, blo) : buildRows(m, from, to, ctx, this.models);
    let placeholders = false;
    for (let i = 0; i < n; i++) {
      const md = this.models[i];
      if (md.line === m.end && m.partial) this.painter.partialRow(md, m, this.fmt, this.look);
      else if (md.kind === ROW_PLACEHOLDER) placeholders = true;
    }

    // Rotate the pool so rows that stay in sight keep their elements (a scroll by a few rows rewrites only those).
    while (this.pool.length < n) this.pool.push(this.painter.newRow());
    const d = from - this.prevFrom;
    if (this.prevFrom >= 0 && d !== 0 && Math.abs(d) < this.count) {
      const rowsEl = p.rows;
      if (d > 0) {
        const moved = this.pool.splice(0, d);
        const after = this.pool[this.count - d]?.el ?? null;
        for (const r of moved) rowsEl.insertBefore(r.el, after);
        this.pool.splice(this.count - d, 0, ...moved);
      } else {
        const k = -d;
        const moved = this.pool.splice(this.count - k, k);
        const before = this.pool[0].el;
        for (const r of moved) rowsEl.insertBefore(r.el, before);
        this.pool.unshift(...moved);
      }
    }
    this.prevFrom = from;
    const wide = !this.wrapOn;
    let ty = y;
    for (let i = 0; i < n; i++) {
      const r = this.pool[i], md = this.models[i];
      if (r.el.hidden) r.el.hidden = false;
      if (r.key !== md.key) {
        this.painter.write(r, md, st.keys);
        // without wrap the terminal scrolls sideways as far as the widest line drawn (D310)
        if (wide && md.kind === ROW_TEXT) {
          const c = lineCells(md.text, (md.flags & WIDE) !== 0, (md.flags & CUT) !== 0);
          if (c > st.maxCells) st.maxCells = c;
        }
      }
      const k = map ? lay.kAt(st, from + i) : 1;
      if (r.k !== k) {
        r.k = k;
        r.el.style.height = k === 1 ? '' : `calc(var(--se-rh) * ${k})`;
      }
      this.tops[i] = ty;
      this.bars[i] = !!map && lay.bar(st, from + i);
      ty += k * rowH;
    }
    for (let i = n; i < this.count; i++) {
      this.pool[i].el.hidden = true;
      this.pool[i].key = '';
    }
    this.count = n;
    const sw = wide ? `${Math.ceil(this.textLeft() + st.maxCells * this.cw + PAD_R)}px` : '';
    if (p.spacer.style.width !== sw) p.spacer.style.width = sw;
    const lineOf = st.lineOf, top = !lineOf || from - 1 < blo;
    this.painter.hiddenBars(this.pool, this.models, n, lineOf, top, lineOf ? (top ? m.first - 1 : lineOf(from - 1)) : 0, m.end);
    p.rows.style.transform = `translateY(${y}px)`;
    this.painter.highlights(this.pool, this.models, n, this.current);
    if (p.logBtn) {
      this.pk.place(st.m, st.sel, this.picks && !this.drag, n, rowH, this.cw, lay.cols, this.sx, `${this.painter.tw}|${this.cw}|${lay.cols}`,
        (i) => (this.pool[i].line === this.models[i].line ? this.pool[i].x : null), (i) => this.models[i].line, (i) => this.tops[i] + (this.bars[i] ? rowH : 0));
    }
    let newRows = f.newRows;
    if (map) {
      // the pill counts lines (base rows), not wrapped rows
      const bhi = lay.bounds(st)[1];
      if (f.following) st.leftBase = -1;
      else if (st.leftBase < 0) st.leftBase = f.newRows > 0 ? lay.toBase(st, win.hi - f.newRows) : bhi;
      newRows = f.following ? 0 : Math.max(0, bhi - st.leftBase);
    }
    this.pillState(newRows, f.following);
    this.emptyState(m.size === 0 && !m.partial);
    if (placeholders) this.schedule();
    if (this.wrapOn && this.painter.tw !== this.twSeen) this.updateCols();

    const probe = (globalThis as { __serialProbe?: Probe }).__serialProbe;
    if (probe && this.mc) {
      const last = Math.min(to, m.end) - 1;
      if (last > probe.last && m.has(last)) {
        probe.last = last;
        this.probeT = m.time(last);
        this.mc.port2.postMessage(0);
      }
    }
  }

  /** A click on a bar's button: the lines it hides are shown in place (D143). */
  private readonly onBar = (e: MouseEvent): void => {
    const b = (e.target as Element | null)?.closest?.('[data-hidbtn]');
    const st = this.src, rl = st?.rows;
    if (!b || !st || !rl) return;
    const r = this.pool.find((x) => x.hb === b);
    if (!r || r.line < 0) return;
    const i = rl.lowerBound(r.line);
    const before = rl.length;
    if (i <= 0 || !rl.open(rl.at(i - 1) + 1, r.line)) return;
    st.seenRows = rl.dropped + rl.length;
    const map = st.map;
    // S6d1: the bar's row and every row after it are laid out again (the lines shown in place of the bar)
    if (map) this.lay.relayout(st, () => map.invalidate(rl.dropped + i));
    if (st.leftBase >= 0) st.leftBase += rl.length - before;
    st.win.grew(rl.length - before);
    this.prevFrom = -1;
    for (const x of this.pool) x.hid = -1;
    this.invalidate();
  };

  private pillState(n: number, following: boolean): void {
    const v = following ? -1 : n;
    if (v === this.pillN) return;
    this.pillN = v;
    const pill = this.p.pill;
    pill.hidden = v <= 0;
    if (v > 0) pill.textContent = this.painter.words.newLines(v);
  }

  private emptyState(on: boolean): void {
    if (on === this.emptyShown) return;
    this.emptyShown = on;
    this.p.empty.hidden = !on;
  }

  // --- measuring -----------------------------------------------------------------------------------------------------

  private measure(): void {
    const ms = this.p.measure;
    ms.textContent = 'MMMMMMMMMMMMMMMMMMMM';
    const w = ms.getBoundingClientRect().width / 20;
    if (w > 0) this.cw = w;
  }

  private resize(): void {
    const s = this.p.scroller, h = s.clientHeight;
    const dpr = devicePixelRatio || 1;
    // the layer is the scroller's size (its content box may be wider: lines not wrapped scroll sideways)
    const vs = this.p.viewport.style;
    vs.setProperty('--se-vw', `${s.clientWidth}px`);
    vs.setProperty('--se-vh', `${h}px`);
    if (this.src?.win.following && !this.src.win.frozen) this.resizedAt = performance.now();
    for (const st of this.states.values()) st.win.resize(h, this.rowH, dpr);
    this.prevFrom = -1;
    this.updateCols();
    this.invalidate();
  }

  /** The (line, column) under a point of the window (clamped to the kept lines). */
  hit(clientX: number, clientY: number): { line: number; col: number } | null {
    const st = this.src;
    if (!st || st.m.size === 0) return null;
    const m = st.m;
    const top = this.p.layer.getBoundingClientRect().top;
    const vr = st.win.rowAt(clientY - top);
    if (vr < 0) return null;
    // S6d1: a wrapped line's part row, below its bar when one takes its first row (−1: on the bar)
    const row = this.lay.toBase(st, vr);
    const part = st.map ? vr - this.lay.toV(st, row) - (this.lay.bar(st, row) ? 1 : 0) : 0;
    const rl = st.rows;
    let line: number;
    if (rl) {
      const i = row - rl.dropped;
      if (rl.length === 0) return null;
      if (i >= rl.length) return { line: rl.at(rl.length - 1), col: LINE_END };
      line = rl.at(Math.max(0, i));
    } else {
      if (row >= m.end) return { line: m.end - 1, col: LINE_END };
      line = Math.max(m.first, row);
    }
    // The text's edge is a drawn row's, past the time column: until the next frame after a resize (prevFrom −1) the
    // layer's edge took the line's last word (D215).
    let r = this.prevFrom >= 0 ? this.pool[row - this.prevFrom] : undefined;
    if (!r || r.el.hidden || r.line !== line) {
      r = undefined;
      let any: RowEl | undefined;
      for (let i = 0; i < this.count; i++) {
        const q = this.pool[i];
        if (q.el.hidden) continue;
        if (q.line === line) {
          r = q;
          break;
        }
        if (!any && (q.t.textContent || !this.fmt)) any = q;
      }
      r ??= any;
    }
    const left = r ? r.x.getBoundingClientRect().left : this.p.layer.getBoundingClientRect().left;
    // without wrap the text column is scrolled sideways by sx (its box stays where it is)
    const cells = (clientX - left + (this.lay.cols > 0 ? 0 : this.sx)) / this.cw;
    if (part < 0 || (part === 0 && cells < 0) || !m.has(line)) return { line, col: 0 };
    return { line, col: colAtCell(m.text(line), cellAt(part, cells, this.lay.cols)) };
  }

  // --- events --------------------------------------------------------------------------------------------------------

  private readonly onScroll = (): void => {
    const st = this.src, top = this.p.scroller.scrollTop, left = this.p.scroller.scrollLeft;
    // S6d1: a sideways scroll (lines not wrapped) moves the text column only, the time column stays (--se-sx)
    if (left !== this.sx && !this.wrapOn) {
      this.setSx(left);
      this.invalidate();
    }
    // The echo of the view's own write comes after the frame: a jump made meanwhile (find, scrollToLine, a key) would
    // be taken back to it, and while following that is the end (S5c1).
    if (Math.abs(top - this.wrote) < 1) return;
    this.wrote = top;
    // the scroll the browser makes for a size change comes before the ResizeObserver's call: take the size first
    if (st && Math.abs(this.p.scroller.clientHeight - st.win.viewport) >= 1) this.resize();
    // S5c3: a scroll the browser makes as the scroller changes size (the values strip, a bar or the window) is not
    // the visitor leaving the end: a view that followed goes on following (else the fire hose stops on screen); one
    // paused meanwhile (a jump, a click) stays where it was put (D216)
    if (st && st.win.following && performance.now() - this.resizedAt < RESIZE_GRACE_MS) {
      if (st.win.follow()) this.invalidate();
      return;
    }
    if (st && st.win.onScroll(top, this.touchPan)) this.invalidate();
  };

  private readonly onWheel = (e: WheelEvent): void => {
    const st = this.src;
    if (!st || e.ctrlKey) return;
    if (st.win.wheel(e.deltaY, e.deltaMode)) {
      e.preventDefault();
      this.invalidate();
    }
  };

  private readonly onTouch = (): void => {
    this.touchPan = true;
  };

  private readonly onTouchEnd = (): void => {
    this.touchPan = false;
  };

  /** A press on the rows (mouse events: a pointerdown's `detail` is always 0, and the click count picks the unit). */
  private readonly onDown = (e: MouseEvent): void => {
    const st = this.src;
    if (!st || e.button !== 0) return;
    if ((e.target as Element | null)?.closest?.('[data-hidbtn]')) {
      // D269: a press on a bar keeps the focus on the terminal (the bar's button would take it, and the browser may
      // scroll the focused button into view as the rows it sits in are drawn again); its click opens the lines
      e.preventDefault();
      this.p.scroller.focus({ preventScroll: true });
      return;
    }
    const h = this.hit(e.clientX, e.clientY);
    this.p.scroller.focus({ preventScroll: true });
    if (!h) return;
    e.preventDefault();
    if (e.shiftKey && st.sel.active) st.sel.extend(st.m, h.line, h.col);
    else st.sel.click(st.m, h.line, h.col, e.detail >= 3 ? 'line' : e.detail === 2 ? 'word' : 'char');
    st.win.pause();
    this.invalidate();
    this.drag = { x: e.clientX, y: e.clientY, raf: 0 };
    const move = (ev: MouseEvent) => {
      if (!this.drag) return;
      this.drag.x = ev.clientX;
      this.drag.y = ev.clientY;
      this.extendTo();
      this.autoScroll();
    };
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      if (this.drag) cancelAnimationFrame(this.drag.raf);
      this.drag = null;
      this.invalidate();
      this.onSelect?.();
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };

  private extendTo(): void {
    const st = this.src, d = this.drag;
    if (!st || !d) return;
    const h = this.hit(d.x, d.y);
    if (h) {
      st.sel.extend(st.m, h.line, h.col);
      this.invalidate();
    }
  }

  /** While a drag is above or below the view, it scrolls, faster the further out. */
  private autoScroll(): void {
    const d = this.drag, st = this.src;
    if (!d || !st || d.raf) return;
    const tick = () => {
      d.raf = 0;
      if (this.drag !== d) return;
      const b = this.p.layer.getBoundingClientRect();
      const over = d.y < b.top ? d.y - b.top : d.y > b.bottom ? d.y - b.bottom : 0;
      if (over === 0) return;
      st.win.scrollBy(Math.sign(over) * Math.min(4 * this.rowH, Math.max(2, Math.abs(over) / 2)));
      this.extendTo();
      d.raf = requestAnimationFrame(tick);
    };
    d.raf = requestAnimationFrame(tick);
  }

  /** A right-click: outside the selection it selects the word under it (D144); then the page's menu opens there. */
  private readonly onMenu = (e: MouseEvent): void => {
    const st = this.src;
    if (!st || !this.onContext) return;
    e.preventDefault();
    this.p.scroller.focus({ preventScroll: true });
    const h = this.hit(e.clientX, e.clientY);
    if (h && !st.sel.contains(h.line, h.col)) {
      st.sel.click(st.m, h.line, h.col, 'word');
      if (!st.sel.empty) st.win.pause();
      this.invalidate();
      this.onSelect?.();
    }
    this.onContext(e.clientX, e.clientY);
  };

  private readonly onKey = (e: KeyboardEvent): void => {
    if (this.keyHook?.(e)) return;
    const st = this.src;
    if (!st) return;
    const win = st.win, mod = e.ctrlKey || e.metaKey;
    // A page is the rows wholly in sight but one (D268): with screenRows (part rows counted) a page of 670 px at 18 px
    // moved 37 rows while 36 were whole, past the line at the top, and PgUp kept no line of the screen before.
    const page = Math.max(1, Math.floor(win.viewport / win.rowHeight) - 1);
    if (e.shiftKey && !e.altKey) {
      const move = shiftMove(e.key, mod);
      if (move && (st.sel.active || this.caret(st, move))) {
        e.preventDefault();
        st.sel.key(st.m, move, page, st.rows ?? undefined);
        win.pause();
        this.reveal(st, st.sel.fLine, 'nearest');
        this.invalidate();
        this.onSelect?.();
        return;
      }
    }
    if (mod && !e.altKey && (e.key === 'a' || e.key === 'A')) {
      e.preventDefault();
      this.selectAll();
      return;
    }
    if (mod && !e.altKey && (e.key === 'c' || e.key === 'C' || e.key === 'Insert')) {
      // one copy (copySelection.ts), not the browser's as well
      e.preventDefault();
      this.onCopyKey?.();
      return;
    }
    if (mod || e.altKey) return;
    let dy = 0;
    switch (e.key) {
      case 'End':
        e.preventDefault();
        this.follow();
        return;
      case 'Home':
        e.preventDefault();
        win.scrollToRow(win.lo, 'start');
        this.invalidate();
        return;
      case 'PageDown':
        dy = page * win.rowHeight;
        break;
      case 'PageUp':
        dy = -page * win.rowHeight;
        break;
      case 'ArrowDown':
        dy = win.rowHeight;
        break;
      case 'ArrowUp':
        dy = -win.rowHeight;
        break;
      case 'ArrowLeft':
      case 'ArrowRight':
        // S6d1: lines not wrapped scroll sideways by 8 characters
        if (this.wrapOn) return;
        e.preventDefault();
        this.p.scroller.scrollLeft += (e.key === 'ArrowLeft' ? -8 : 8) * this.cw;
        return;
      case ' ':
        e.preventDefault();
        this.onFreezeKey?.();
        return;
      case 'Escape':
        if (!st.sel.empty) {
          e.preventDefault();
          this.clearSelection();
        }
        return;
      default:
        return;
    }
    e.preventDefault();
    if (win.scrollBy(dy)) this.invalidate();
  };
}


