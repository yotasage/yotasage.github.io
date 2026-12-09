// The "Log this value" button by a value the terminal's selection picks (S5c1, D142): placed by the view after each
// paint under the value's row (over it at the bottom edge), at the value's end, hidden while dragging, when the
// selection picks nothing or its row is not drawn. The pick is worked out once per selection change; the button's x
// needs one layout read per pick or time-column change, the paint after that sets only a transform.
import type { RowSource } from '../../lib/serial/view/source';
import { cellOf, pickOf, type Pick, type Selection } from '../../lib/serial/view/select';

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
   * After a paint: `y` the rows' offset, `n` rows drawn, `textOf(i)` row i's text span when it shows its model's
   * line, `lineOf(i)` row i's line.
   */
  place(src: RowSource, sel: Selection, on: boolean, y: number, n: number, rowH: number, cw: number, tw: number,
    textOf: (i: number) => HTMLElement | null, lineOf: (i: number) => number): void {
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
    const key = `${tw}|${cw}`;
    if (this.x !== this.x || key !== this.key) {
      this.x = el.getBoundingClientRect().left - this.viewport.getBoundingClientRect().left + cellOf(pk.text, pk.end) * cw;
      this.key = key;
    }
    if (b.hidden) b.hidden = false;
    const w = b.offsetWidth || 120, h = b.offsetHeight || 24, vh = this.scroller.clientHeight;
    const x = Math.max(4, Math.min(this.x + 4, this.scroller.clientWidth - w - 4));
    let top = y + (i + 1) * rowH + 2;
    if (top + h > vh) top = y + i * rowH - h - 2;
    b.style.transform = `translate(${Math.round(x)}px, ${Math.round(top)}px)`;
  }
}
