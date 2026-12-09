// The terminal view's window (S2b, D14, D71–D73): scroll position ↔ rows with a fixed row height and a capped spacer,
// overscan, follow mode, dropped rows at the top, and the frame pacer. Framework-free; the page (S5a) owns the DOM.
//
// Rows are numbered by the page: `lo` … `hi − 1` (for the whole store the line numbers, `dropped` … `dropped + size − 1`;
// for a filtered view the running index of the visible list, counting entries dropped from its front). The window keeps
// the CONTENT offset `off`: pixels from row `lo`'s top to the viewport's top, exact in a double at any count.
//
// The scroller holds a spacer of min(rows × rowHeight, cap) pixels (D71: browsers clamp or drop taller elements; Firefox
// drops one over about 17.9 M px). Below the cap the scroll position is the content offset. Above it the scroll range
// maps proportionally onto the content range, so both ends are exact; the scroll position the window asks for is
// `scrollTop`, and a scroll event within a pixel of it is the browser echoing it (rounded), which changes nothing. Any
// other scroll event is a thumb drag (absolute, proportional) unless the page says it is relative (a touch pan), which
// moves the content by the same pixels. Wheel steps above the cap are the window's (`wheel()`): they move the content
// by their own pixels, never by the scaled amount.
//
// Follow mode sticks the view to the end as rows arrive; any move that leaves the end stops it and counts the rows
// that arrive after ("312 new lines ↓"); a move back to the end resumes it. Freeze holds the view still. Rows dropped
// at the top move the content offset up by their height, so the rows in sight stay where they are.

/** Spacer cap in CSS px (D71): under Firefox's about 17.9 M px and Edge's 33.5 M px, with room for zoom. */
export const SPACER_CAP = 15_000_000;

export interface WindowOptions {
  /** Row height in CSS px. */
  rowHeight: number;
  /** Viewport height in CSS px. */
  viewport: number;
  /** Spacer cap in CSS px (default SPACER_CAP). */
  cap?: number;
  /** Rows drawn beyond each edge of the viewport (default 4). */
  overscan?: number;
  /** Device pixel ratio: row positions are snapped to device pixels (default 1). */
  dpr?: number;
}

/** What to draw (one object, reused by `frame()`). */
export interface Frame {
  /** Rows to draw: [from, to) (overscan included). */
  from: number;
  to: number;
  /** First and one past the last row in sight. */
  first: number;
  last: number;
  /** Top of row `from` relative to the viewport's top (px, ≤ 0; snapped to device pixels). */
  y: number;
  /** Spacer height and scroll position the scroller should have (px). */
  spacer: number;
  scrollTop: number;
  following: boolean;
  /** Rows that arrived since following stopped (0 while following). */
  newRows: number;
}

export class ViewWindow {
  rowHeight: number;
  viewport: number;
  readonly cap: number;
  overscan: number;
  dpr: number;
  lo = 0;
  hi = 0;
  following = true;
  /** Freeze (Space): the view does not move while rows arrive, dropping aside. */
  frozen = false;
  /** The scroll position the window wants the scroller to have. */
  scrollTop = 0;
  /** Content offset: px from row `lo`'s top to the viewport's top. */
  private off = 0;
  /** `hi` when following stopped. */
  private leftAt = 0;
  private readonly out: Frame = {
    from: 0, to: 0, first: 0, last: 0, y: 0, spacer: 0, scrollTop: 0, following: true, newRows: 0,
  };

  constructor(o: WindowOptions) {
    this.rowHeight = o.rowHeight;
    this.viewport = o.viewport;
    this.cap = o.cap ?? SPACER_CAP;
    this.overscan = o.overscan ?? 4;
    this.dpr = o.dpr ?? 1;
  }

  get rows(): number {
    return this.hi - this.lo;
  }
  get contentHeight(): number {
    return (this.hi - this.lo) * this.rowHeight;
  }
  get spacer(): number {
    return Math.min(this.contentHeight, this.cap);
  }
  /** The spacer is capped and positions map proportionally. */
  get scaled(): boolean {
    return this.contentHeight > this.cap;
  }
  get maxOffset(): number {
    return Math.max(0, this.contentHeight - this.viewport);
  }
  get maxScroll(): number {
    return Math.max(0, this.spacer - this.viewport);
  }
  /** Content px per scroll px (1 below the cap). */
  get ratio(): number {
    const ms = this.maxScroll;
    return this.scaled && ms > 0 ? this.maxOffset / ms : 1;
  }
  /** Content offset (px). */
  get offset(): number {
    return this.off;
  }
  /** The fractional row at the viewport's top. */
  get topRow(): number {
    return this.lo + this.off / this.rowHeight;
  }
  get atEnd(): boolean {
    return this.off >= this.maxOffset - 0.5;
  }
  get newRows(): number {
    return this.following ? 0 : Math.max(0, this.hi - this.leftAt);
  }
  /** Rows that fit in the viewport (whole or part). */
  get screenRows(): number {
    return Math.ceil(this.viewport / this.rowHeight);
  }

  /** New row range. Rows dropped at the top keep the rows in sight still; while following the view stays at the end.
   * Returns true when the scroll position changed. */
  sync(lo: number, hi: number): boolean {
    // Rows dropped at the top: the same rows stay in sight (place() clamps at 0 when the top row itself went). Rows added
    // at the top (a filter scanning back, D136: lo lower, hi not) keep them in sight as well.
    if (lo > this.lo || (lo < this.lo && hi >= this.hi)) this.off -= (lo - this.lo) * this.rowHeight;
    this.lo = lo;
    this.hi = Math.max(hi, lo);
    return this.place();
  }

  /** A new row range numbered afresh, with the fractional row `top` at the viewport's top (S6d1, D311: rows laid out
   * again, as wrapped rows changing height or wrap turned on or off); following stays at the end. */
  reframe(lo: number, hi: number, top: number): boolean {
    this.lo = lo;
    this.hi = Math.max(hi, lo);
    this.off = (top - lo) * this.rowHeight;
    return this.place();
  }

  /** Rows were put inside the range (S5c1: lines a filter hides shown again): they are not new rows for the pill. */
  grew(n: number): void {
    this.leftAt += n;
  }

  /** New viewport or row height (font size, D30): the row at the top stays at the top; following stays at the end. */
  resize(viewport: number, rowHeight = this.rowHeight, dpr = this.dpr): boolean {
    const top = this.off / this.rowHeight;
    this.viewport = viewport;
    this.rowHeight = rowHeight;
    this.dpr = dpr;
    this.off = top * rowHeight;
    return this.place();
  }

  /** A scroll event at `top` px. `relative`: the move is a pan by its own pixels (touch), not a thumb position.
   * Returns true when the view changed; the page then sets the scroller to `scrollTop` if it differs by ≥ 1 px. */
  onScroll(top: number, relative = false): boolean {
    const d = top - this.scrollTop;
    if (Math.abs(d) < 1) return false;
    let off: number;
    if (!this.scaled) off = top;
    else if (relative) off = this.off + d;
    else off = top >= this.maxScroll - 0.5 ? this.maxOffset : top * this.ratio;
    this.move(off);
    return true;
  }

  /** Moves the content by `dy` px (keys, wheel above the cap). */
  scrollBy(dy: number): boolean {
    if (dy === 0) return false;
    this.move(this.off + dy);
    return true;
  }

  /** A wheel event: handled (true, the page calls preventDefault) only above the cap, where the scroller's own step
   * would be scaled. `mode`: WheelEvent.deltaMode (0 px, 1 lines, 2 pages). */
  wheel(deltaY: number, mode = 0): boolean {
    if (!this.scaled) return false;
    const px = mode === 1 ? deltaY * this.rowHeight : mode === 2 ? deltaY * this.viewport : deltaY;
    this.move(this.off + px);
    return true;
  }

  /** Brings row r into sight: 'start', 'center', 'end', or 'nearest' (moves only if not wholly in sight). */
  scrollToRow(r: number, align: 'start' | 'center' | 'end' | 'nearest' = 'nearest'): boolean {
    const h = this.rowHeight, V = this.viewport;
    const y = (Math.min(Math.max(r, this.lo), Math.max(this.lo, this.hi - 1)) - this.lo) * h;
    let off = this.off;
    if (align === 'start') off = y;
    else if (align === 'end') off = y + h - V;
    else if (align === 'center') off = y + h / 2 - V / 2;
    else if (y < this.off) off = y;
    else if (y + h > this.off + V) off = y + h - V;
    if (off === this.off) return false;
    this.move(off);
    return true;
  }

  /** Stops following (a selection, a find) without moving. */
  pause(): void {
    if (this.following) {
      this.following = false;
      this.leftAt = this.hi;
    }
  }

  /** Follows again and goes to the end (End, the "new lines" pill). */
  follow(): boolean {
    this.following = true;
    return this.place();
  }

  /** The row at `y` px from the viewport's top (−1 when there are no rows). */
  rowAt(y: number): number {
    if (this.hi <= this.lo) return -1;
    const r = this.lo + Math.floor((this.off + y) / this.rowHeight);
    return r < this.lo ? this.lo : r >= this.hi ? this.hi - 1 : r;
  }

  /** What to draw now (the same object each call). */
  frame(): Frame {
    const f = this.out, h = this.rowHeight, lo = this.lo, hi = this.hi;
    const first = Math.min(hi, lo + Math.floor(this.off / h));
    const last = Math.min(hi, lo + Math.ceil((this.off + this.viewport) / h));
    f.first = first;
    f.last = last;
    f.from = Math.max(lo, first - this.overscan);
    f.to = Math.min(hi, last + this.overscan);
    const y = (f.from - lo) * h - this.off;
    f.y = Math.round(y * this.dpr) / this.dpr;
    f.spacer = this.spacer;
    f.scrollTop = this.scrollTop;
    f.following = this.following;
    f.newRows = this.newRows;
    return f;
  }

  private move(off: number): void {
    const max = this.maxOffset;
    off = off < 0 ? 0 : off > max ? max : off;
    if (off >= max - 0.5 && max >= 0) {
      if (!this.following && !this.frozen) this.following = true;
    } else if (this.following) {
      this.following = false;
      this.leftAt = this.hi;
    }
    this.off = off;
    this.place();
  }

  /** Clamps the offset, applies following, and sets `scrollTop`. */
  private place(): boolean {
    const max = this.maxOffset;
    if (this.following && !this.frozen) this.off = max;
    else this.off = this.off < 0 ? 0 : this.off > max ? max : this.off;
    const r = this.ratio;
    const st = this.off >= max && this.scaled ? this.maxScroll : this.off / r;
    const changed = st !== this.scrollTop;
    this.scrollTop = st;
    return changed;
  }
}

/** Decides per animation frame whether to paint (D73). While following, when more rows arrive in one frame than fit
 * on the screen, at most every second frame is painted (nobody reads 250 lines a frame, and a slow PC gets its time
 * back); anything else that changed (a scroll, a resize, the selection, find) paints at once. */
export class FramePacer {
  private skipped = false;
  painted = 0;
  skips = 0;

  /** `added`: rows that arrived since the previous call; `dirty`: anything else the view shows changed. */
  frame(added: number, screenRows: number, following: boolean, dirty = false): boolean {
    if (!dirty && added === 0 && !this.skipped) return false;
    if (following && !dirty && !this.skipped && added > screenRows) {
      this.skipped = true;
      this.skips++;
      return false;
    }
    this.skipped = false;
    this.painted++;
    return true;
  }
}
