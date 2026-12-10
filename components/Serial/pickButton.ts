// The "Log this value" button by a value the terminal's selection picks (S5c1, D142): placed by the view after each
// paint under the value's row (over it at the bottom edge), at the value's end, hidden while dragging, when the
// selection picks nothing or its row is not drawn. The pick is worked out once per selection change; the button's x
// needs one layout read per pick or time-column change, the paint after that sets only a transform.
import type { RowSource } from '../../lib/serial/view/source';
import { cellOf, pickOf, type Pick, type Selection } from '../../lib/serial/view/select';
import { partOf } from '../../lib/serial/view/wrap';

export class PickButton {
  private ver = -1;
  private sel: Selection | null = null;
  private pick: Pick | null = null;
  private x = NaN;
  private key = '';

  constructor(private readonly b: HTMLElement | null, private readonly viewport: HTMLElement, private readonly scroller: HTMLElement) {}

  hide(): void {
    if (this.b && !this.b.hidden) this.b.hidden = true;
  }

  /**
   * After a paint: `n` rows drawn, `cols` the cells of a wrapped row (0: not wrapped, scrolled sideways by `sx` px),
   * `look` a key of what moves the text column (time width, cell width, cols), `textOf(i)` row i's text span when it
   * shows its model's line, `lineOf(i)` row i's line, `topOf(i)` the top of row i's first text row (S6d1: rows are
   * k rows tall, a bar may take the first; the button goes by the part row the value ends in).
   */
  place(src: RowSource, sel: Selection, on: boolean, n: number, rowH: number, cw: number, cols: number, sx: number, look: string,
    textOf: (i: number) => HTMLElement | null, lineOf: (i: number) => number, topOf: (i: number) => number): void {
    const b = this.b;
    if (!b) return;
    if (this.sel !== sel || this.ver !== sel.version) {
      this.sel = sel;
      this.ver = sel.version;
      this.pick = pickOf(src, sel);
      this.x = NaN;
    }
    const pk = on ? this.pick : null;
    let i = -1;
    if (pk) for (let k = 0; k < n; k++) if (lineOf(k) === pk.line) i = k;
    const el = i >= 0 ? textOf(i) : null;
    if (!pk || !el) return this.hide();
    if (this.x !== this.x || look !== this.key) {
      // the text column's left edge (one layout read per pick or look)
      this.x = el.getBoundingClientRect().left - this.viewport.getBoundingClientRect().left;
      this.key = look;
    }
    const end = cellOf(pk.text, pk.end), part = partOf(end, cols);
    if (b.hidden) b.hidden = false;
    const w = b.offsetWidth || 120, h = b.offsetHeight || 24, vh = this.scroller.clientHeight;
    const x = Math.max(4, Math.min(this.x + (end - part * cols) * cw - (cols > 0 ? 0 : sx) + 4, this.scroller.clientWidth - w - 4));
    const y = topOf(i) + part * rowH;
    let top = y + rowH + 2;
    if (top + h > vh) top = y - h - 2;
    b.style.transform = `translate(${Math.round(x)}px, ${Math.round(top)}px)`;
  }
}
