// The terminal view's DOM renderer (S5a1, D14, D70–D78, D82): S2b's ViewWindow, FramePacer, Selection and buildRows
// over a source's page mirror, drawn as a recycled pool of row elements in an opaque sticky layer of a native
// scroller whose spacer is capped (D71). One frame per animation frame, only when something changed: rows arrived
// (paced by D73 while following fast), a scroll, a resize, the selection, a row block the mirror fetched. Text goes in
// only by `textContent`; a row element is rewritten only when its model's key changes, and when the window moves by
// fewer rows than it draws the pool is rotated so the rows that stay keep their elements. Selection and find are CSS
// Custom Highlight API ranges over the spans' text nodes (no DOM changes). The renderer stays behind this class's
// small surface (`setSource`, `schedule`, `hit`, `resize` by its own observer), so a canvas renderer could replace it.

import type { LineList, Matcher } from '../../lib/serial/find';
import { newRuleSpans, type ColorRuleSet } from '../../lib/serial/page/colorRules';
import type { SourceMirror } from '../../lib/serial/mirror';
import { copyRange, type CopyOptions, type CopyResult, type Range as LineRange } from '../../lib/serial/view/copy';
import { ExpandedRows } from '../../lib/serial/view/expand';
import { buildRows, ROW_CLEAR, ROW_PLACEHOLDER, ROW_TEXT, StyleKeys, type RowContext, type RowModel } from '../../lib/serial/view/rows';
import { colAtCell, LINE_END, movesBack, pickOf, Selection, shiftMove, type Pick, type RowList, type SelectMove } from '../../lib/serial/view/select';
import { TimeFormatter, type TimeStyle } from '../../lib/serial/view/time';
import { FramePacer, ViewWindow } from '../../lib/serial/view/window';
import { PickButton } from './pickButton';
import css from '../../styles/SerialTerminal.module.css';
import sendCss from '../../styles/SerialSend.module.css';
import selCss from '../../styles/SerialSelect.module.css';

export interface TermWords {
  cleared: string;
  gap: (ms: number) => string;
  newLines: (n: number) => string;
  /** S5b: the "N lines hidden" bar above a row a filter left a gap before. */
  hidden?: (n: number) => string;
  /** S5c1: the bar's tooltip ("Show these lines"). */
  showHidden?: string;
}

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

interface SpanEl extends HTMLSpanElement {
  c?: string;
  s?: string;
}

interface RowEl {
  el: HTMLDivElement;
  t: HTMLSpanElement;
  d: HTMLSpanElement;
  x: HTMLSpanElement;
  spans: SpanEl[];
  used: number;
  /** Span starts (UTF-16 columns) as drawn, for the highlight ranges. */
  starts: number[];
  key: string;
  line: number;
  seol: boolean;
  /** Lines a filter hides just above this row (S5b), as drawn. */
  hid: number;
  /** The bar's button (S5c1: a click shows those lines), made on first use. */
  hb: HTMLButtonElement | null;
}

interface SrcState {
  m: SourceMirror;
  win: ViewWindow;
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
}

/** The harness's probe (B-LATENCY): when present, the time from a chunk's arrival to the frame that showed its line. */
interface Probe {
  lat: number[];
  last: number;
}

const HL = typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight === 'function';
const PARTIAL_KEY = 'o';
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
  private tw = 0;
  private find: Matcher | null = null;
  private current = -1;
  private words: TermWords = { cleared: 'screen cleared', gap: () => '', newLines: (n) => `${n} new lines ↓` };
  private readonly rowCls = new Map<string, string>();
  private styleCls: string[] = [];
  private pillN = -2;
  private emptyShown: boolean | null = null;
  private hlWas = false;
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
  private rules: ColorRuleSet | null = null;
  private readonly rspans = newRuleSpans();

  constructor(private readonly p: TermParts) {
    const s = p.scroller;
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
    if (HL) for (const n of ['serial-sel', 'serial-find', 'serial-cur']) CSS.highlights.delete(n);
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
          list: null, rows: null, lineOf: undefined, seenRows: 0,
        };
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
    this.tw = 0;
    this.p.viewport.style.setProperty('--se-tw', '0');
    this.invalidate();
  }

  setWords(w: TermWords): void {
    this.words = w;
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
    if (set === this.rules) return;
    this.rules = set;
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
    const [lo, hi] = this.bounds(st);
    st.win.sync(lo, hi);
    if (!following && top >= 0) {
      st.win.pause();
      st.win.scrollToRow(this.rowOf(st, top), 'start');
    }
    this.prevFrom = -1;
    this.invalidate();
  }

  /** The row range [lo, hi) of a source: its lines, or its filter's list (and the open line in either). */
  private bounds(st: SrcState): [number, number] {
    const m = st.m, open = m.partial ? 1 : 0, rl = st.rows;
    return rl ? [rl.dropped, rl.dropped + rl.length + open] : [m.first, m.end + open];
  }

  /** The row of a line (with a filter: of the first visible line at or after it). */
  private rowOf(st: SrcState, line: number): number {
    const rl = st.rows;
    return rl ? rl.dropped + rl.lowerBound(line) : line;
  }

  /** The line at the top of the view (−1 with none). */
  topLine(): number {
    const st = this.src;
    if (!st) return -1;
    const row = st.win.rowAt(0);
    return row < 0 ? -1 : st.lineOf ? st.lineOf(row) : row;
  }

  /** The line at the bottom of the view (−1 with none). */
  bottomLine(): number {
    const st = this.src;
    if (!st) return -1;
    const row = st.win.rowAt(Math.max(0, st.win.viewport - 1));
    return row < 0 ? -1 : Math.min(st.lineOf ? st.lineOf(row) : row, st.m.end - 1);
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
    st.win.scrollToRow(this.rowOf(st, line), align);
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
    const opts: CopyOptions = { marks: mode === 'escapes' ? 'escapes' : 'shown', attrs: st.m.styles.attrs, clearText: `--- ${this.words.cleared} ---` };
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
      this.styleCls = [];
    }
    if (m.end < st.seenEnd) {
      // a restarted worker numbers lines from 0 again
      st.seenEnd = 0;
      st.sel.clear();
    }
    let added = m.end - st.seenEnd;
    st.seenEnd = m.end;
    const [lo, hi] = this.bounds(st);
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
    const m = st.m, win = st.win;
    const f = win.frame();
    const vh = win.viewport;
    const sp = `${Math.max(0, Math.round(f.spacer - vh))}px`;
    if (p.spacer.style.height !== sp) p.spacer.style.height = sp;
    if (Math.abs(p.scroller.scrollTop - f.scrollTop) >= 1) p.scroller.scrollTop = this.wrote = f.scrollTop;

    const ctx: RowContext = { time: this.fmt, find: this.find, current: this.current, selection: st.sel.empty ? null : st.sel, look: this.look };
    const n = st.lineOf ? buildRows(m, f.from, f.to, ctx, this.models, st.lineOf, win.lo) : buildRows(m, f.from, f.to, ctx, this.models);
    let placeholders = false;
    for (let i = 0; i < n; i++) {
      const md = this.models[i];
      if (md.line === m.end && m.partial) this.partialRow(md, m);
      else if (md.kind === ROW_PLACEHOLDER) placeholders = true;
    }

    // Rotate the pool so rows that stay in sight keep their elements (a scroll by a few rows rewrites only those).
    while (this.pool.length < n) this.pool.push(this.newRowEl());
    const d = f.from - this.prevFrom;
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
    this.prevFrom = f.from;
    for (let i = 0; i < n; i++) {
      const r = this.pool[i], md = this.models[i];
      if (r.el.hidden) r.el.hidden = false;
      if (r.key !== md.key) this.write(r, md, st);
    }
    for (let i = n; i < this.count; i++) {
      this.pool[i].el.hidden = true;
      this.pool[i].key = '';
    }
    this.count = n;
    this.hiddenBars(st, f.from, n);
    p.rows.style.transform = `translateY(${f.y}px)`;
    this.highlights(st, n);
    if (p.logBtn) this.pk.place(st.m, st.sel, this.picks && !this.drag, f.y, n, this.rowH, this.cw, this.tw, (i) => this.pool[i].line === this.models[i].line ? this.pool[i].x : null, (i) => this.models[i].line);
    this.pillState(f.newRows, f.following);
    this.emptyState(m.size === 0 && !m.partial);
    if (placeholders) this.schedule();

    const probe = (globalThis as { __serialProbe?: Probe }).__serialProbe;
    if (probe && this.mc) {
      const last = Math.min(f.to, m.end) - 1;
      if (last > probe.last && m.has(last)) {
        probe.last = last;
        this.probeT = m.time(last);
        this.mc.port2.postMessage(0);
      }
    }
  }

  /** The open line (no line end yet, e.g. a prompt) as the last row. */
  private partialRow(md: RowModel, m: SourceMirror): void {
    const pr = m.partial!;
    md.kind = ROW_TEXT;
    md.text = pr.text;
    md.flags = pr.flags;
    md.dir = '';
    md.cls = 'open';
    md.time = this.fmt && this.fmt.form === 'absolute' ? this.fmt.absolute(pr.time) : '';
    md.spans = 0;
    const len = pr.text.length, at = pr.runAt, sty = pr.runStyle;
    const push = (a: number, b: number, s: number) => {
      const k = md.spans;
      if (k >= md.spanStart.length) return;
      md.spanStart[k] = a;
      md.spanEnd[k] = b;
      md.spanStyle[k] = s;
      md.spans = k + 1;
    };
    if (len > 0) {
      if (at.length === 0) push(0, len, 0);
      else {
        if (at[0] > 0) push(0, Math.min(at[0], len), 0);
        for (let i = 0; i < at.length && at[i] < len; i++) push(at[i], i + 1 < at.length ? Math.min(at[i + 1], len) : len, sty[i]);
      }
    }
    md.matches = 0;
    md.selStart = -1;
    md.selEol = false;
    md.key = `${PARTIAL_KEY}${md.line}|${pr.text}|${md.time}|${this.look}`;
  }

  private newRowEl(): RowEl {
    const el = document.createElement('div');
    const t = document.createElement('span');
    const d = document.createElement('span');
    const x = document.createElement('span');
    t.className = css.t;
    d.className = css.d;
    x.className = css.x;
    el.append(t, d, x);
    el.className = css.row;
    this.p.rows.appendChild(el);
    return { el, t, d, x, spans: [], used: 0, starts: [], key: '', line: -1, seol: false, hid: 0, hb: null };
  }

  private rowClass(tokens: string): string {
    let c = this.rowCls.get(tokens);
    if (c === undefined) {
      c = css.row;
      if (tokens) for (const t of tokens.split(' ')) if (css[`r_${t}`]) c += ` ${css[`r_${t}`]}`;
      this.rowCls.set(tokens, c);
    }
    return c;
  }

  private spanClass(st: SrcState, id: number): string {
    let c = this.styleCls[id];
    if (c === undefined) {
      const k = st.keys.get(id);
      c = '';
      if (k.cls) for (const t of k.cls.split(' ')) if (css[`s_${t}`]) c += c ? ` ${css[`s_${t}`]}` : css[`s_${t}`];
      this.styleCls[id] = c;
    }
    return c;
  }

  private write(r: RowEl, md: RowModel, st: SrcState): void {
    this.stats.rewritten++;
    r.key = md.key;
    r.line = md.line;
    r.seol = false;
    r.el.className = this.rowClass(md.cls);
    r.hid = -1;
    if (r.t.textContent !== md.time) r.t.textContent = md.time;
    if (md.time.length > this.tw) {
      this.tw = md.time.length;
      this.p.viewport.style.setProperty('--se-tw', `${this.tw}ch`);
    }
    if (r.d.textContent !== md.dir) r.d.textContent = md.dir;
    if (md.cls.includes('gap')) r.el.dataset.gap = this.words.gap(md.gapMs);
    else if (r.el.dataset.gap !== undefined) delete r.el.dataset.gap;
    let k = 0;
    if (md.kind === ROW_CLEAR) {
      k = 1;
      this.span(r, 0, '', '', this.words.cleared);
      r.starts[0] = 0;
    } else if (md.kind === ROW_TEXT) {
      const text = md.text;
      // Colour rules (D129) split the row's spans; a rule's colour replaces the device's for its target.
      const set = this.rules, rs = set ? set.apply(text, md, this.rspans) : null;
      const sp = rs ?? md;
      k = sp.spans;
      for (let i = 0; i < k; i++) {
        const id = sp.spanStyle[i];
        const kk = id === 0 ? null : st.keys.get(id);
        let fg = kk?.fg ?? '', bg = kk?.bg ?? '';
        if (rs) {
          if (rs.fg[i]) fg = set!.colours[rs.fg[i] - 1];
          if (rs.bg[i]) bg = set!.colours[rs.bg[i] - 1];
        }
        const inline = fg || bg ? `${fg ? `color:${fg};` : ''}${bg ? `background:${bg};` : ''}` : '';
        this.span(r, i, id === 0 ? '' : this.spanClass(st, id), inline, text.slice(sp.spanStart[i], sp.spanEnd[i]));
        r.starts[i] = sp.spanStart[i];
      }
    }
    for (let i = k; i < r.used; i++) r.spans[i].remove();
    r.used = k;
    r.starts.length = k;
  }

  private span(r: RowEl, i: number, cls: string, style: string, text: string): void {
    let s = r.spans[i];
    if (!s) {
      s = document.createElement('span') as SpanEl;
      s.c = '';
      s.s = '';
      r.spans[i] = s;
    }
    if (i >= r.used) r.x.appendChild(s);
    if (s.c !== cls) {
      s.className = cls;
      s.c = cls;
    }
    if (s.s !== style) {
      s.style.cssText = style;
      s.s = style;
    }
    s.textContent = text;
  }

  /**
   * The "N lines hidden" bars of a filtered view (D128): a hairline with its count above a row after hidden lines, the
   * count a button that shows them (D143; not the bar above the list's first line, which may still grow upward).
   */
  private hiddenBars(st: SrcState, from: number, n: number): void {
    const lineOf = st.lineOf, m = st.m;
    const top = !lineOf || from - 1 < st.win.lo;
    let prev = lineOf ? (top ? m.first - 1 : lineOf(from - 1)) : 0;
    for (let i = 0; i < n; i++) {
      const r = this.pool[i], line = this.models[i].line;
      const h = lineOf && line < m.end ? Math.max(0, line - prev - 1) : 0;
      // a bar is opened only between two shown lines (a list grows at its ends)
      const shut = i === 0 && top;
      prev = line;
      const v = h > 0 && shut ? -h - 1 : h;
      if (v === r.hid) continue;
      r.hid = v;
      r.el.classList.toggle(sendCss.hid, h > 0);
      let b = r.hb;
      if (h > 0) {
        if (!b) {
          b = r.hb = document.createElement('button');
          b.type = 'button';
          b.className = selCss.hidBtn;
          b.dataset.hidbtn = '';
          b.tabIndex = -1;
        }
        if (!b.isConnected) r.el.appendChild(b);
        b.textContent = r.el.dataset.hid = this.words.hidden ? this.words.hidden(h) : String(h);
        b.disabled = shut;
        b.title = shut ? '' : this.words.showHidden ?? '';
      } else {
        if (b?.isConnected) b.remove();
        delete r.el.dataset.hid;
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
    st.win.grew(rl.length - before);
    this.prevFrom = -1;
    for (const x of this.pool) x.hid = -1;
    this.invalidate();
  };

  /** Selection and find as highlight ranges over the drawn rows' text nodes. */
  private highlights(st: SrcState, n: number): void {
    if (!HL) return;
    const sel: Range[] = [], fnd: Range[] = [], cur: Range[] = [];
    const seolCls = css.r_seol;
    for (let i = 0; i < n; i++) {
      const md = this.models[i], r = this.pool[i];
      if (r.seol !== md.selEol && md.kind === ROW_TEXT) {
        r.seol = md.selEol;
        r.el.classList.toggle(seolCls, md.selEol);
      }
      if (md.kind !== ROW_TEXT || r.used === 0) continue;
      if (md.selStart >= 0 && md.selEnd > md.selStart) sel.push(this.range(r, md.selStart, md.selEnd));
      for (let j = 0; j < md.matches; j++) (md.line === this.current ? cur : fnd).push(this.range(r, md.match[2 * j], md.match[2 * j + 1]));
    }
    const any = sel.length + fnd.length + cur.length > 0;
    if (!any && !this.hlWas) return;
    this.hlWas = any;
    CSS.highlights.set('serial-sel', new Highlight(...sel));
    CSS.highlights.set('serial-find', new Highlight(...fnd));
    CSS.highlights.set('serial-cur', new Highlight(...cur));
  }

  private range(r: RowEl, a: number, b: number): Range {
    const rg = new Range();
    const [na, oa] = this.at(r, a);
    const [nb, ob] = this.at(r, b);
    rg.setStart(na, oa);
    rg.setEnd(nb, ob);
    return rg;
  }

  /** The text node and offset of UTF-16 column c in a drawn row. */
  private at(r: RowEl, c: number): [Node, number] {
    let i = r.used - 1;
    while (i > 0 && r.starts[i] > c) i--;
    const node = r.spans[i].firstChild ?? r.spans[i];
    const len = node.nodeType === 3 ? (node as Text).length : 0;
    return [node, Math.max(0, Math.min(len, c - r.starts[i]))];
  }

  private pillState(n: number, following: boolean): void {
    const v = following ? -1 : n;
    if (v === this.pillN) return;
    this.pillN = v;
    const pill = this.p.pill;
    pill.hidden = v <= 0;
    if (v > 0) pill.textContent = this.words.newLines(v);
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
    const h = this.p.scroller.clientHeight;
    const dpr = devicePixelRatio || 1;
    if (this.src?.win.following && !this.src.win.frozen) this.resizedAt = performance.now();
    for (const st of this.states.values()) st.win.resize(h, this.rowH, dpr);
    this.prevFrom = -1;
    this.invalidate();
  }

  /** The (line, column) under a point of the window (clamped to the kept lines). */
  hit(clientX: number, clientY: number): { line: number; col: number } | null {
    const st = this.src;
    if (!st || st.m.size === 0) return null;
    const m = st.m;
    const top = this.p.layer.getBoundingClientRect().top;
    const row = st.win.rowAt(clientY - top);
    if (row < 0) return null;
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
    const cells = (clientX - left) / this.cw;
    if (cells < 0 || !m.has(line)) return { line, col: 0 };
    return { line, col: colAtCell(m.text(line), cells) };
  }

  // --- events --------------------------------------------------------------------------------------------------------

  private readonly onScroll = (): void => {
    const st = this.src, top = this.p.scroller.scrollTop;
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
    if (!st || e.button !== 0 || (e.target as Element | null)?.closest?.('[data-hidbtn]')) return;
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
    const page = Math.max(1, win.screenRows - 1);
    if (e.shiftKey && !e.altKey) {
      const move = shiftMove(e.key, mod);
      if (move && (st.sel.active || this.caret(st, move))) {
        e.preventDefault();
        st.sel.key(st.m, move, page, st.rows ?? undefined);
        win.pause();
        win.scrollToRow(this.rowOf(st, st.sel.fLine), 'nearest');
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


