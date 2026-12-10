// The terminal view's input (S6e's split of terminalView.ts, D331): the scroll (sideways without wrap, the echo of the
// view's own write, a resize's scroll while following), the wheel, touch, a press and drag that selects
// (with the scroll while the drag is above or below the rows), the right-click that selects the word under it before
// the page's menu opens, and the keys (selection by Shift+key from a caret, select all, copy, End, Home, the pages and
// rows, sideways without wrap, Space to freeze, Escape). TerminalView makes one and keeps the bars' clicks and the
// hit test; what this needs of the view's own state comes through `InputHost`, and the page's hooks
// (`keyHook`, `onSelect`, `onContext`, `onCopyKey`, `onFreezeKey`) are read from the view when they are called.

import { LINE_END, movesBack, shiftMove, type SelectMove } from '../../lib/serial/view/select';
import type { SrcState, TermParts, TerminalView } from './terminalView';

/** The view's private state the input reads (getters, so it is always the current one). */
export interface InputHost {
  src(): SrcState | null;
  rowH(): number;
  cw(): number;
  wrapOn(): boolean;
  /** The sideways scroll without wrap (px). */
  sx(): number;
  setSx(px: number): void;
  resize(): void;
  invalidate(): void;
  reveal(st: SrcState, line: number, align: 'start' | 'center' | 'end' | 'nearest'): void;
}

/** How long after a resize the scroller's own scroll events keep a following view at the end (S5c3). */
const RESIZE_GRACE_MS = 300;

export class TermInput {
  /** The scroller's position as the view last wrote or saw it. */
  wrote = -1;
  /** S5c3: when the scroller last changed size while the view followed (the scroll events a resize brings follow on). */
  resizedAt = -Infinity;
  /** A finger is on the scroller (the window takes its scroll as a pan). */
  touchPan = false;
  private drag: { x: number; y: number; raf: number } | null = null;

  constructor(private readonly p: TermParts, private readonly v: TerminalView, private readonly h: InputHost) {
    const s = p.scroller;
    s.addEventListener('scroll', this.onScroll, { passive: true });
    s.addEventListener('wheel', this.onWheel, { passive: false });
    s.addEventListener('keydown', this.onKey);
    s.addEventListener('touchstart', this.onTouch, { passive: true });
    s.addEventListener('touchend', this.onTouchEnd, { passive: true });
    s.addEventListener('touchcancel', this.onTouchEnd, { passive: true });
    p.layer.addEventListener('mousedown', this.onDown);
    p.layer.addEventListener('contextmenu', this.onMenu);
  }

  dispose(): void {
    if (this.drag) cancelAnimationFrame(this.drag.raf);
    const s = this.p.scroller;
    s.removeEventListener('scroll', this.onScroll);
    s.removeEventListener('wheel', this.onWheel);
    s.removeEventListener('keydown', this.onKey);
    s.removeEventListener('touchstart', this.onTouch);
    s.removeEventListener('touchend', this.onTouchEnd);
    s.removeEventListener('touchcancel', this.onTouchEnd);
    this.p.layer.removeEventListener('mousedown', this.onDown);
    this.p.layer.removeEventListener('contextmenu', this.onMenu);
  }

  /** A drag that selects is under way ("Log this value" waits for its end). */
  get dragging(): boolean {
    return this.drag !== null;
  }

  private readonly onScroll = (): void => {
    const h = this.h, st = h.src(), sc = this.p.scroller, top = sc.scrollTop, left = sc.scrollLeft;
    // S6d1: a sideways scroll (lines not wrapped) moves the text column only, the time column stays (--se-sx)
    if (left !== h.sx() && !h.wrapOn()) {
      h.setSx(left);
      h.invalidate();
    }
    // The echo of the view's own write comes after the frame: a jump made meanwhile (find, scrollToLine, a key) would
    // be taken back to it, and while following that is the end (S5c1).
    if (Math.abs(top - this.wrote) < 1) return;
    this.wrote = top;
    // the scroll the browser makes for a size change comes before the ResizeObserver's call: take the size first
    if (st && Math.abs(sc.clientHeight - st.win.viewport) >= 1) h.resize();
    // S5c3: a scroll the browser makes as the scroller changes size (the values strip, a bar or the window) is not
    // the visitor leaving the end: a view that followed goes on following (else the fire hose stops on screen); one
    // paused meanwhile (a jump, a click) stays where it was put (D216)
    if (st && st.win.following && performance.now() - this.resizedAt < RESIZE_GRACE_MS) {
      if (st.win.follow()) h.invalidate();
      return;
    }
    if (st && st.win.onScroll(top, this.touchPan)) h.invalidate();
  };

  private readonly onWheel = (e: WheelEvent): void => {
    const st = this.h.src();
    if (!st || e.ctrlKey) return;
    if (st.win.wheel(e.deltaY, e.deltaMode)) {
      e.preventDefault();
      this.h.invalidate();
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
    const st = this.h.src();
    if (!st || e.button !== 0) return;
    if ((e.target as Element | null)?.closest?.('[data-hidbtn]')) {
      // D269: a press on a bar keeps the focus on the terminal (the bar's button would take it, and the browser may
      // scroll the focused button into view as the rows it sits in are drawn again); its click opens the lines
      e.preventDefault();
      this.p.scroller.focus({ preventScroll: true });
      return;
    }
    const h = this.v.hit(e.clientX, e.clientY);
    this.p.scroller.focus({ preventScroll: true });
    if (!h) return;
    e.preventDefault();
    if (e.shiftKey && st.sel.active) st.sel.extend(st.m, h.line, h.col);
    else st.sel.click(st.m, h.line, h.col, e.detail >= 3 ? 'line' : e.detail === 2 ? 'word' : 'char');
    st.win.pause();
    this.h.invalidate();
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
      this.h.invalidate();
      this.v.onSelect?.();
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };

  private extendTo(): void {
    const st = this.h.src(), d = this.drag;
    if (!st || !d) return;
    const h = this.v.hit(d.x, d.y);
    if (h) {
      st.sel.extend(st.m, h.line, h.col);
      this.h.invalidate();
    }
  }

  /** While a drag is above or below the view, it scrolls, faster the further out. */
  private autoScroll(): void {
    const d = this.drag, st = this.h.src();
    if (!d || !st || d.raf) return;
    const tick = () => {
      d.raf = 0;
      if (this.drag !== d) return;
      const b = this.p.layer.getBoundingClientRect();
      const over = d.y < b.top ? d.y - b.top : d.y > b.bottom ? d.y - b.bottom : 0;
      if (over === 0) return;
      st.win.scrollBy(Math.sign(over) * Math.min(4 * this.h.rowH(), Math.max(2, Math.abs(over) / 2)));
      this.extendTo();
      d.raf = requestAnimationFrame(tick);
    };
    d.raf = requestAnimationFrame(tick);
  }

  /** A right-click: outside the selection it selects the word under it (D144); then the page's menu opens there. */
  private readonly onMenu = (e: MouseEvent): void => {
    const st = this.h.src(), v = this.v;
    if (!st || !v.onContext) return;
    e.preventDefault();
    this.p.scroller.focus({ preventScroll: true });
    const h = v.hit(e.clientX, e.clientY);
    if (h && !st.sel.contains(h.line, h.col)) {
      st.sel.click(st.m, h.line, h.col, 'word');
      if (!st.sel.empty) st.win.pause();
      this.h.invalidate();
      v.onSelect?.();
    }
    v.onContext(e.clientX, e.clientY);
  };

  /** Shift+key with nothing selected: the selection starts at a caret on the line in sight (D140). */
  private caret(st: SrcState, move: SelectMove): boolean {
    const back = movesBack(move);
    const line = back ? this.v.bottomLine() : this.v.topLine();
    if (line < 0 || line >= st.m.end) return false;
    st.sel.click(st.m, line, back ? (st.m.has(line) ? st.m.text(line).length : LINE_END) : 0);
    return true;
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    const v = this.v;
    if (v.keyHook?.(e)) return;
    const st = this.h.src();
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
        this.h.reveal(st, st.sel.fLine, 'nearest');
        this.h.invalidate();
        v.onSelect?.();
        return;
      }
    }
    if (mod && !e.altKey && (e.key === 'a' || e.key === 'A')) {
      e.preventDefault();
      v.selectAll();
      return;
    }
    if (mod && !e.altKey && (e.key === 'c' || e.key === 'C' || e.key === 'Insert')) {
      // one copy (copySelection.ts), not the browser's as well
      e.preventDefault();
      v.onCopyKey?.();
      return;
    }
    if (mod || e.altKey) return;
    let dy = 0;
    switch (e.key) {
      case 'End':
        e.preventDefault();
        v.follow();
        return;
      case 'Home':
        e.preventDefault();
        win.scrollToRow(win.lo, 'start');
        this.h.invalidate();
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
        if (this.h.wrapOn()) return;
        e.preventDefault();
        this.p.scroller.scrollLeft += (e.key === 'ArrowLeft' ? -8 : 8) * this.h.cw();
        return;
      case ' ':
        e.preventDefault();
        v.onFreezeKey?.();
        return;
      case 'Escape':
        if (!st.sel.empty) {
          e.preventDefault();
          v.clearSelection();
        }
        return;
      default:
        return;
    }
    e.preventDefault();
    if (win.scrollBy(dy)) this.h.invalidate();
  };
}
